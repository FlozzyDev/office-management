import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { users } from "../src/db/schema";
import { seedTree } from "./fixtures";
import { OWNER, api, db, json } from "./helpers";
import { ADMIN, MANAGER, MEMBER, VISITOR, png, roleId, seedPeople } from "./people-fixtures";

describe("GET /api/me", () => {
	it("returns the profile, role, permissions and preferences", async () => {
		const tree = await seedTree("America/Boise");
		const me = await json(await api("/api/me"));
		await db.update(users).set({ assignedSiteId: tree.site._id }).where(eq(users.id, me._id));
		const body = await json(await api("/api/me"));
		expect(body.user).toMatchObject({ email: OWNER, status: "active", groupIds: [] });
		expect(body._id).toBe(body.user._id);
		expect(body.role).toMatchObject({ name: "Owner", isOwner: true });
		expect(body.permissions).toContain("manage_users");
		expect(body.timezone).toBe("America/Boise");
		expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		expect(body.user.avatar).toEqual({ type: "generated" });
	});

	it("updates the name, theme and week start of the signed-in user only", async () => {
		await seedPeople();
		const res = await api("/api/me", {
			as: MEMBER,
			method: "PATCH",
			body: { firstName: "Mia", lastName: "Stone" },
		});
		expect(res.status).toBe(200);
		expect((await json(res)).user).toMatchObject({ name: "Mia Stone", firstName: "Mia" });
		await api("/api/me/theme", { as: MEMBER, method: "PATCH", body: { themeMode: "dark" } });
		await api("/api/me/week-start-day", {
			as: MEMBER,
			method: "PATCH",
			body: { weekStartDay: "sunday" },
		});
		const me = await json(await api("/api/me", { as: MEMBER }));
		expect(me.user).toMatchObject({ themeMode: "dark", weekStartDay: "sunday" });
		const owner = await json(await api("/api/me"));
		expect(owner.user.themeMode).toBeUndefined();
		expect(
			(await api("/api/me/theme", { method: "PATCH", body: { themeMode: "pink" } })).status,
		).toBe(400);
	});

	it("ignores fields a member must not set on their own profile", async () => {
		const people = await seedPeople();
		await api("/api/me", {
			as: MEMBER,
			method: "PATCH",
			body: { name: "M", roleId: await roleId("Owner"), status: "suspended", email: "x@y.z" },
		});
		const [row] = await db.select().from(users).where(eq(users.id, people.member));
		expect(row?.roleId).toBe(await roleId("Member"));
		expect(row?.email).toBe(MEMBER);
		expect(row?.status).toBe("active");
	});
});

describe("onboarding", () => {
	it("marks only the caller as onboarded", async () => {
		await seedPeople();
		const res = await api("/api/me/complete-onboarding", { as: MEMBER, method: "POST" });
		expect(await json(res)).toEqual({ success: true });
		expect((await json(await api("/api/me", { as: MEMBER }))).user.onboardingCompleted).toBe(true);
		expect((await json(await api("/api/me"))).user.onboardingCompleted).toBe(false);
	});
});

describe("avatars, favorites and following", () => {
	it("uploads, replaces with a preset and removes your own avatar", async () => {
		const people = await seedPeople();
		const up = await api("/api/me/avatar", { as: MEMBER, body: png() });
		expect(up.status).toBe(200);
		const { avatar } = await json(up);
		expect(avatar.type).toBe("custom");
		expect(avatar.url).toMatch(new RegExp(`^/api/files/avatars/${people.member}\\?v=`));
		expect((await api(avatar.url, { as: VISITOR })).status).toBe(200);

		const presets = await json(await api("/api/avatar-presets", { as: MEMBER }));
		expect(presets.presets).toHaveLength(20);
		expect(presets.presets[0]).toEqual({
			id: "bear-brown-plain",
			label: "Brown bear",
			url: "/avatars/avatar_bear-brown-plain.png",
		});
		const preset = await json(
			await api("/api/me/avatar/preset", { as: MEMBER, body: { presetId: "owl-white-fedora" } }),
		);
		expect(preset.avatar).toEqual({
			type: "preset",
			presetId: "owl-white-fedora",
			url: "/avatars/avatar_owl-white-fedora.png",
		});
		// The uploaded file is gone once a preset replaces it.
		expect((await api(avatar.url.split("?")[0])).status).toBe(404);
		expect(
			(await api("/api/me/avatar/preset", { as: MEMBER, body: { presetId: "dragon" } })).status,
		).toBe(400);
		await api("/api/me/avatar", { as: MEMBER, method: "DELETE" });
		const me = await json(await api("/api/me", { as: MEMBER }));
		expect(me.user.avatar).toEqual({ type: "generated" });
	});

	it("lets only the person or a user manager change an avatar", async () => {
		const people = await seedPeople();
		const path = `/api/users/${people.visitor}/avatar`;
		expect((await api(path, { as: MEMBER, body: png() })).status).toBe(403);
		expect(
			(await api(`${path}/preset`, { as: MEMBER, body: { presetId: "owl-white-fedora" } })).status,
		).toBe(403);
		expect((await api(path, { as: MEMBER, method: "DELETE" })).status).toBe(403);
		expect((await api(path, { as: VISITOR, body: png() })).status).toBe(200);
		expect((await api(path, { as: MANAGER, method: "DELETE" })).status).toBe(200);
		const [row] = await db.select().from(users).where(eq(users.id, people.visitor));
		expect(row?.avatar).toEqual({ type: "generated" });
	});

	it("rejects files that are not images", async () => {
		await seedPeople();
		const form = new FormData();
		form.set("file", new File(["<svg/>"], "a.png", { type: "image/png" }));
		expect((await api("/api/me/avatar", { as: MEMBER, body: form })).status).toBe(400);
		const big = new FormData();
		const bytes = new Uint8Array(2 * 1024 * 1024 + 1);
		bytes.set([0x89, 0x50, 0x4e, 0x47]);
		big.set("file", new File([bytes], "a.png", { type: "image/png" }));
		expect((await api("/api/me/avatar", { as: MEMBER, body: big })).status).toBe(400);
	});

	it("stores favorites per user", async () => {
		await seedPeople();
		expect(await json(await api("/api/users/me/favorites", { as: MEMBER }))).toEqual({});
		const saved = await json(
			await api("/api/users/me/favorites", {
				as: MEMBER,
				method: "PUT",
				body: { placeId: "p1", spaceId: "s1" },
			}),
		);
		expect(saved).toEqual({ placeId: "p1", spaceId: "s1" });
		expect(await json(await api("/api/users/me/favorites"))).toEqual({});
		const cleared = await json(
			await api("/api/users/me/favorites", { as: MEMBER, method: "PUT", body: {} }),
		);
		expect(cleared).toEqual({});
	});

	it("follows and unfollows other users", async () => {
		const people = await seedPeople();
		const follow = (id: string, method: string, as = MEMBER) =>
			api(`/api/users/me/following/${id}`, { as, method });
		expect(await json(await follow(people.admin, "PUT"))).toEqual({
			followedUserIds: [people.admin],
		});
		await follow(people.admin, "PUT");
		expect(await json(await api("/api/users/me/following", { as: MEMBER }))).toEqual({
			followedUserIds: [people.admin],
		});
		expect((await follow(people.member, "PUT")).status).toBe(400);
		expect((await follow("nope", "PUT")).status).toBe(404);
		expect((await follow(people.admin, "PUT", VISITOR)).status).toBe(403);
		expect(await json(await follow(people.admin, "DELETE"))).toEqual({ followedUserIds: [] });
		expect(await json(await api("/api/users/me/following", { as: ADMIN }))).toEqual({
			followedUserIds: [],
		});
	});
});
