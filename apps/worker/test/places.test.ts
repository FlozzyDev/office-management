import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLogs, places, spaces } from "../src/db/schema";
import { SPACE_TYPE_IDS } from "../src/db/bootstrap";
import { api, db, json } from "./helpers";

const MEMBER = "member@example.com";

async function create(body: Record<string, unknown>, as?: string) {
	return api("/api/places", { body, as });
}

async function tree() {
	const site = await json(
		await create({
			name: "HQ",
			type: "Site",
			parent_id: null,
			working_hours_config: { timezone: "America/Boise", inherits: false },
		}),
	);
	const building = await json(
		await create({ name: "North", type: "Building", parent_id: site._id }),
	);
	const floor = await json(await create({ name: "1", type: "Floor", parent_id: building._id }));
	return { site, building, floor };
}

describe("places", () => {
	it("creates a site, building and floor and lists them", async () => {
		const { site, building, floor } = await tree();
		expect(site.type).toBe("Site");
		expect(building.parent_id).toBe(site._id);
		const all = await json(await api("/api/places"));
		expect(all.map((p: any) => p._id).sort()).toEqual([site._id, building._id, floor._id].sort());
		const floors = await json(await api("/api/places?type=Floor"));
		expect(floors).toHaveLength(1);
	});

	it("copies the site timezone to new children", async () => {
		const { building, floor } = await tree();
		expect(building.working_hours_config.timezone).toBe("America/Boise");
		expect(floor.working_hours_config.timezone).toBe("America/Boise");
	});

	it("pushes a timezone change down the tree", async () => {
		const { site, floor } = await tree();
		const res = await api(`/api/places/${site._id}/working-hours`, {
			method: "PUT",
			body: { timezone: "Europe/London" },
		});
		expect(res.status).toBe(200);
		const after = await json(await api(`/api/places/${floor._id}`));
		expect(after.working_hours_config.timezone).toBe("Europe/London");
	});

	it("rejects an unknown timezone", async () => {
		const res = await create({
			name: "X",
			type: "Site",
			parent_id: null,
			working_hours_config: { timezone: "Mars/Base", inherits: false },
		});
		expect(res.status).toBe(400);
	});

	it("rejects the wrong parent type", async () => {
		const { site } = await tree();
		expect((await create({ name: "F", type: "Floor", parent_id: site._id })).status).toBe(400);
		expect((await create({ name: "S", type: "Site", parent_id: site._id })).status).toBe(400);
		expect((await create({ name: "B", type: "Building", parent_id: null })).status).toBe(400);
	});

	it("returns the hierarchy root first", async () => {
		const { site, building, floor } = await tree();
		const chain = await json(await api(`/api/places/${floor._id}/hierarchy`));
		expect(chain.map((p: any) => p._id)).toEqual([site._id, building._id, floor._id]);
	});

	it("resolves working hours from the nearest place that sets them", async () => {
		const { site, floor } = await tree();
		const schedule = Object.fromEntries(
			["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].map((d) => [
				d,
				{ isOpen: d !== "sunday", start: "08:00", end: "18:00" },
			]),
		);
		await api(`/api/places/${site._id}/working-hours`, {
			method: "PUT",
			body: { inherits: false, schedule },
		});
		const hours = await json(await api(`/api/places/${floor._id}/working-hours`));
		expect(hours.inheritedFrom).toMatchObject({ _id: site._id, type: "Site" });
		expect(hours.config.schedule.monday).toEqual({ isOpen: true, start: "08:00", end: "18:00" });
		expect(hours.config.timezone).toBe("America/Boise");
	});

	it("adds and removes a closure date", async () => {
		const { site } = await tree();
		const added = await json(
			await api(`/api/places/${site._id}/exceptions`, {
				body: { date: "2026-12-25", type: "closed", description: "Holiday" },
			}),
		);
		expect(added.working_hours_config.exceptions).toHaveLength(1);
		const removed = await json(
			await api(`/api/places/${site._id}/exceptions/2026-12-25`, { method: "DELETE" }),
		);
		expect(removed.working_hours_config.exceptions).toHaveLength(0);
	});

	it("does not let a floor set its own hours", async () => {
		const { floor } = await tree();
		const res = await api(`/api/places/${floor._id}/exceptions`, {
			body: { date: "2026-12-25", type: "closed", description: "x" },
		});
		expect(res.status).toBe(422);
	});

	it("reorders siblings", async () => {
		const { site } = await tree();
		const b2 = await json(await create({ name: "South", type: "Building", parent_id: site._id }));
		await api(`/api/places/${b2._id}/reposition`, { method: "PATCH", body: { newPosition: 1 } });
		const children = await json(await api(`/api/places/${site._id}/children`));
		expect(children.map((p: any) => p.name)).toEqual(["South", "North"]);
	});

	it("counts live spaces per type on a floor", async () => {
		const { floor } = await tree();
		await db.insert(spaces).values([
			{ placeId: floor._id, spaceTypeId: SPACE_TYPE_IDS.desk, orderKey: "a0", label: "D1" },
			{ placeId: floor._id, spaceTypeId: SPACE_TYPE_IDS.desk, orderKey: "a1", label: "D2" },
			{
				placeId: floor._id,
				spaceTypeId: SPACE_TYPE_IDS.desk,
				orderKey: "a2",
				label: "D3",
				deletedAt: new Date(),
			},
		]);
		const place = await json(await api(`/api/places/${floor._id}`));
		expect(place.spaceTypeCounts).toEqual({ [SPACE_TYPE_IDS.desk]: 2 });
	});

	it("refuses to delete a place that still has children or spaces", async () => {
		const { site, building, floor } = await tree();
		expect((await api(`/api/places/${site._id}`, { method: "DELETE" })).status).toBe(409);
		await db.insert(spaces).values({
			placeId: floor._id,
			spaceTypeId: SPACE_TYPE_IDS.desk,
			orderKey: "a0",
			label: "D1",
		});
		expect((await api(`/api/places/${floor._id}`, { method: "DELETE" })).status).toBe(409);
		await db.update(spaces).set({ deletedAt: new Date() }).where(eq(spaces.placeId, floor._id));
		expect((await api(`/api/places/${floor._id}`, { method: "DELETE" })).status).toBe(200);
		expect((await api(`/api/places/${floor._id}`)).status).toBe(404);
		expect((await api(`/api/places/${building._id}`, { method: "DELETE" })).status).toBe(200);
		const [row] = await db.select().from(places).where(eq(places.id, floor._id));
		expect(row?.deletedAt).toBeInstanceOf(Date);
	});

	it("writes an audit entry with the actor and what changed", async () => {
		const { site } = await tree();
		await api(`/api/places/${site._id}`, { method: "PATCH", body: { name: "Headquarters" } });
		const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, "place.updated"));
		expect(entry).toMatchObject({
			action: "place.updated",
			actorEmail: "owner@example.com",
			resourceId: site._id,
		});
		expect(entry?.changes).toEqual([{ field: "name", from: "HQ", to: "Headquarters" }]);
	});

	it("lets a member read but not change places", async () => {
		const { site } = await tree();
		expect((await api("/api/places", { as: MEMBER })).status).toBe(200);
		expect((await create({ name: "X", type: "Site", parent_id: null }, MEMBER)).status).toBe(403);
		expect(
			(await api(`/api/places/${site._id}`, { method: "PATCH", body: { name: "x" }, as: MEMBER }))
				.status,
		).toBe(403);
		expect((await api(`/api/places/${site._id}`, { method: "DELETE", as: MEMBER })).status).toBe(
			403,
		);
	});

	it("stores an uploaded picture privately and serves it back", async () => {
		const { site } = await tree();
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
		const form = new FormData();
		form.set("file", new File([png], "a.png", { type: "image/png" }));
		const res = await api(`/api/places/${site._id}/image`, { method: "POST", body: form });
		expect(res.status).toBe(200);
		const { url } = await json(res);
		expect(url).toMatch(new RegExp(`^/api/files/places/${site._id}\\?v=`));
		const file = await api(url);
		expect(file.headers.get("content-type")).toBe("image/png");
		expect(new Uint8Array(await file.arrayBuffer())).toEqual(png);
		expect((await api(url, { as: null })).status).toBe(503);
	});

	it("rejects a file whose bytes do not match its type", async () => {
		const { site } = await tree();
		const form = new FormData();
		form.set("file", new File([new Uint8Array([1, 2, 3, 4])], "a.png", { type: "image/png" }));
		expect(
			(await api(`/api/places/${site._id}/image`, { method: "POST", body: form })).status,
		).toBe(400);
	});
});
