import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { newId } from "../src/db/ids";
import { roles, users } from "../src/db/schema";
import { addDays, todayIn } from "../src/lib/time";
import { MEMBER, bookDesk, seedOffice, seedUser } from "./fixtures";
import { OWNER, api, json } from "./helpers";
import { db } from "./helpers";

const id = "aaaaaaaaaaaaaaaaaaaaaaaa";

const ADMIN_ROUTES: [string, string, object?][] = [
	["GET", "/api/admin/reservations"],
	["GET", "/api/admin/reservations/stats"],
	["GET", "/api/admin/reservations/users/search?q=ab"],
	["GET", "/api/admin/reservations/filter-options"],
	["POST", "/api/admin/reservations/bulk-cancel", { ids: [id] }],
	["PATCH", "/api/admin/reservations/bulk/reassign-space", { ids: [id], space_id: id }],
	["DELETE", "/api/admin/reservations/bulk", { ids: [id] }],
	["POST", `/api/admin/reservations/${id}/validate-reassign-user`, { user_id: id }],
	["POST", `/api/admin/reservations/${id}/reassign-user`, { user_id: id }],
];

async function withoutPermissions(email: string) {
	const user = await seedUser(email);
	const roleId = newId();
	await db.insert(roles).values({ id: roleId, name: "Nothing", permissions: [] });
	await db.update(users).set({ roleId }).where(eq(users.id, user._id));
}

describe("reservation permissions", () => {
	it("refuses every admin route to a member", async () => {
		await seedUser(MEMBER);
		for (const [method, path, body] of ADMIN_ROUTES) {
			const res = await api(path, { method, body, as: MEMBER });
			expect(res.status, `${method} ${path}`).toBe(403);
		}
	});

	it("needs view_maps to read and book_spaces to book", async () => {
		const office = await seedOffice();
		const date = addDays(todayIn("UTC"), 2);
		await withoutPermissions("nobody@example.com");
		const as = "nobody@example.com";
		expect(
			(await api(`/api/reservations/by-place/${office.floor._id}?date=${date}`, { as })).status,
		).toBe(403);
		expect(
			(await api(`/api/reservations/by-space/${office.desk._id}?date=${date}`, { as })).status,
		).toBe(403);
		expect((await bookDesk(office.desk._id, date, as)).status).toBe(403);
		expect(
			(
				await api("/api/reservations/multi-day", {
					as,
					body: { space_id: office.desk._id, is_all_day: true, dates: [date] },
				})
			).status,
		).toBe(403);
		expect((await api("/api/reservations/my", { as })).status).toBe(200);
	});

	it("keeps a member's hands off someone else's booking", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const theirs = await json(await bookDesk(office.desk._id, todayIn("UTC"), OWNER));
		const tries = [
			["PUT", `/api/reservations/${theirs._id}`, { title: "mine now" }, "EDIT_PERMISSION_DENIED"],
			["DELETE", `/api/reservations/${theirs._id}`, undefined, "CANCEL_PERMISSION_DENIED"],
			["POST", `/api/reservations/${theirs._id}/check-in`, {}, "CHECK_IN_PERMISSION_DENIED"],
			["POST", `/api/reservations/${theirs._id}/check-out`, {}, "CHECK_OUT_PERMISSION_DENIED"],
		] as const;
		for (const [method, path, body, code] of tries) {
			const res = await api(path, { method, body, as: MEMBER });
			expect(res.status, `${method} ${path}`).toBe(403);
			expect((await json(res)).error.code).toBe(code);
		}
	});

	it("lets a member do all of it on their own booking", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const mine = await json(await bookDesk(office.desk._id, todayIn("UTC"), MEMBER));
		const path = `/api/reservations/${mine._id}`;
		expect((await api(path, { method: "PUT", body: { title: "Mine" }, as: MEMBER })).status).toBe(
			200,
		);
		expect((await api(`${path}/check-in`, { body: {}, as: MEMBER })).status).toBe(200);
		expect((await api(`${path}/check-out`, { body: {}, as: MEMBER })).status).toBe(200);
		expect((await api(path, { method: "DELETE", as: MEMBER })).status).toBe(200);
	});

	it("lets the person who booked for someone else manage it", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		const booked = await json(
			await bookDesk(office.desk._id, addDays(todayIn("UTC"), 3), OWNER, {
				organizer_user_id: member._id,
			}),
		);
		const res = await api(`/api/reservations/${booked._id}`, { method: "DELETE", as: MEMBER });
		expect(res.status).toBe(200);
	});

	it("lets manage_reservations act on anyone's booking", async () => {
		const office = await seedOffice();
		const theirs = await json(await bookDesk(office.desk._id, addDays(todayIn("UTC"), 3), MEMBER));
		const res = await api(`/api/reservations/${theirs._id}`, {
			method: "PUT",
			body: { title: "Fixed by admin" },
		});
		expect(res.status).toBe(200);
	});
});
