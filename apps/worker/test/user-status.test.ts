import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { reservations, userDailyStatus, users } from "../src/db/schema";
import { todayIn } from "../src/lib/time";
import { ROOM_TYPE, seedSpace, seedTree } from "./fixtures";
import { api, db, json } from "./helpers";
import { ADMIN, MEMBER, VISITOR, seedPeople } from "./people-fixtures";

async function book(userId: string, email: string, spaceId: string, date: string, extra = {}) {
	const desk = await json(await api(`/api/spaces/${spaceId}`));
	await db.insert(reservations).values({
		icalUid: `${spaceId}-${date}`,
		spaceId,
		spaceTypeId: desk.space_type_id,
		placeId: desk.place_id,
		createdBy: userId,
		title: "Desk",
		isAllDay: true,
		date,
		status: "confirmed",
		organizerUserId: userId,
		organizerEmail: email,
		checkInRequired: false,
		checkInStatus: "pending",
		...extra,
	});
}

describe("my daily status", () => {
	it("resolves manual, booking, weekday default and empty days in that order", async () => {
		const tree = await seedTree();
		const people = await seedPeople();
		const desk = await seedSpace(tree.floor._id);
		const room = await seedSpace(tree.floor._id, { space_type_id: ROOM_TYPE });
		// 2027-03-01 is a Monday.
		await api("/api/users/me/status/defaults", {
			as: MEMBER,
			method: "PUT",
			body: { monday: "remote", sunday: "disabled" },
		});
		await book(people.member, MEMBER, desk._id, "2027-03-02");
		await book(people.member, MEMBER, room._id, "2027-03-03");
		await book(people.member, MEMBER, desk._id, "2027-03-04", { status: "cancelled" });
		await api("/api/users/me/status/2027-03-05", {
			as: MEMBER,
			method: "PUT",
			body: { status: "ooo" },
		});

		const range = await json(
			await api("/api/users/me/status/range?start=2027-02-28&end=2027-03-05", { as: MEMBER }),
		);
		expect(range.map((d: any) => [d.date, d.status, d.source, d.canEdit])).toEqual([
			["2027-02-28", "disabled", "default", false],
			["2027-03-01", "remote", "default", true],
			["2027-03-02", "in_office", "auto", true],
			["2027-03-03", "na", "auto", true],
			["2027-03-04", "na", "auto", true],
			["2027-03-05", "ooo", "manual", true],
		]);

		const one = await json(await api("/api/users/me/status?date=2027-03-05", { as: MEMBER }));
		expect(one).toMatchObject({ status: "ooo", source: "manual" });
		const cleared = await json(
			await api("/api/users/me/status/2027-03-05", { as: MEMBER, method: "DELETE" }),
		);
		expect(cleared).toMatchObject({ date: "2027-03-05", status: "na" });
	});

	it("validates dates, statuses and the range length", async () => {
		await seedPeople();
		const put = (date: string, status: string) =>
			api(`/api/users/me/status/${date}`, { as: MEMBER, method: "PUT", body: { status } });
		expect((await put("2027-02-31", "remote")).status).toBe(400);
		expect((await put("2027-3-1", "remote")).status).toBe(400);
		expect((await put("2027-03-01", "dancing")).status).toBe(400);
		expect((await api("/api/users/me/status?date=today", { as: MEMBER })).status).toBe(400);
		expect(
			(await api("/api/users/me/status/range?start=2027-01-01&end=2028-06-01", { as: MEMBER }))
				.status,
		).toBe(400);
		expect(
			(
				await api("/api/users/me/status/defaults", {
					as: MEMBER,
					method: "PUT",
					body: { monday: "busy" },
				})
			).status,
		).toBe(400);
	});

	it("only ever writes the caller's own status", async () => {
		const people = await seedPeople();
		await api("/api/users/me/status/2027-03-05", {
			as: MEMBER,
			method: "PUT",
			body: { status: "ooo", userId: people.admin },
		});
		const rows = await db.select().from(userDailyStatus);
		expect(rows.map((r) => r.userId)).toEqual([people.member]);
		await api("/api/users/me/status/defaults", {
			as: MEMBER,
			method: "PUT",
			body: { monday: "remote" },
		});
		const [admin] = await db.select().from(users).where(eq(users.id, people.admin));
		expect(admin?.statusDefaults ?? null).not.toEqual({ monday: "remote" });
		const defaults = await json(await api("/api/users/me/status/defaults", { as: MEMBER }));
		expect(defaults.statusDefaults).toEqual({ monday: "remote" });
	});
});

describe("who's in", () => {
	it("shows active people with their statuses and counts today in the viewer's timezone", async () => {
		// 03:00 UTC on 2027-03-02 is still 2027-03-01 in Boise.
		vi.useFakeTimers({ now: new Date("2027-03-02T03:00:00Z"), toFake: ["Date"] });
		try {
			const tree = await seedTree("America/Boise");
			const people = await seedPeople();
			await db
				.update(users)
				.set({ assignedSiteId: tree.site._id })
				.where(eq(users.id, people.member));
			const today = todayIn("America/Boise");
			expect(today).toBe("2027-03-01");
			await api(`/api/users/me/status/${today}`, {
				as: ADMIN,
				method: "PUT",
				body: { status: "in_office" },
			});
			await db.update(users).set({ status: "suspended" }).where(eq(users.id, people.visitor));

			const res = await json(
				await api(`/api/users/whos-in?start=${today}&end=2027-03-02`, { as: MEMBER }),
			);
			expect(res.days).toEqual(["2027-03-01", "2027-03-02"]);
			expect(res.summary).toEqual({ inOfficeToday: 1 });
			const emails = res.users.map((u: any) => u.email);
			expect(emails).not.toContain(VISITOR);
			expect(res.users.find((u: any) => u.email === MEMBER).isSelf).toBe(true);
			expect(res.users.find((u: any) => u.email === ADMIN).statuses[0]).toEqual({
				date: today,
				status: "in_office",
				source: "manual",
			});
		} finally {
			vi.useRealTimers();
		}
	});

	it("filters by following and my groups, and needs view_users", async () => {
		const people = await seedPeople();
		const range = "start=2027-03-01&end=2027-03-01";
		const empty = await json(
			await api(`/api/users/whos-in?${range}&scope=following`, { as: MEMBER }),
		);
		expect(empty.users).toEqual([]);
		await api(`/api/users/me/following/${people.admin}`, { as: MEMBER, method: "PUT" });
		const following = await json(
			await api(`/api/users/whos-in?${range}&scope=following`, { as: MEMBER }),
		);
		expect(following.users.map((u: any) => u.userId)).toEqual([people.admin]);
		expect(following.users[0].isFollowed).toBe(true);

		const group = await json(await api("/api/user-groups", { body: { name: "Ops" } }));
		await api(`/api/user-groups/${group._id}/members`, {
			body: { userIds: [people.member, people.manager] },
		});
		const mine = await json(
			await api(`/api/users/whos-in?${range}&scope=my_groups`, { as: MEMBER }),
		);
		expect(mine.users.map((u: any) => u.userId).sort()).toEqual(
			[people.member, people.manager].sort(),
		);

		expect((await api(`/api/users/whos-in?${range}`, { as: VISITOR })).status).toBe(403);
		expect(
			(await api("/api/users/whos-in?start=2027-03-01&end=2027-05-01", { as: MEMBER })).status,
		).toBe(400);
	});
});
