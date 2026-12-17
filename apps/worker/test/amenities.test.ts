import { describe, expect, it } from "vitest";
import { spaceAmenities } from "../src/db/schema";
import { MEMBER, seedAmenity, seedSpace, seedTree } from "./fixtures";
import { api, db, json } from "./helpers";

describe("amenities", () => {
	it("creates, reads, updates and deletes", async () => {
		const res = await api("/api/amenities", {
			body: { name: "Monitor", description: "External display" },
		});
		expect(res.status).toBe(201);
		const monitor = await json(res);
		expect(monitor).toMatchObject({ name: "Monitor", description: "External display" });
		expect((await seedAmenity("Whiteboard")).description).toBe("");

		const all = await json(await api("/api/amenities"));
		expect(all.map((a: any) => a.name)).toEqual(["Monitor", "Whiteboard"]);
		expect((await json(await api(`/api/amenities/${monitor._id}`))).name).toBe("Monitor");

		const patched = await api(`/api/amenities/${monitor._id}`, {
			method: "PATCH",
			body: { description: "27 inch" },
		});
		expect(await json(patched)).toMatchObject({ name: "Monitor", description: "27 inch" });

		expect((await api(`/api/amenities/${monitor._id}`, { method: "DELETE" })).status).toBe(200);
		expect((await api(`/api/amenities/${monitor._id}`)).status).toBe(404);
		expect((await api(`/api/amenities/${monitor._id}`, { method: "DELETE" })).status).toBe(404);
		expect(
			(await api(`/api/amenities/${monitor._id}`, { method: "PATCH", body: { name: "X" } })).status,
		).toBe(404);
	});

	it("answers 409 for a name that is already used", async () => {
		const monitor = await seedAmenity("Monitor");
		const power = await seedAmenity("Power Outlet");
		expect((await api("/api/amenities", { body: { name: " monitor " } })).status).toBe(409);
		expect((await api("/api/amenities", { body: { name: "" } })).status).toBe(400);
		const rename = await api(`/api/amenities/${power._id}`, {
			method: "PATCH",
			body: { name: "MONITOR" },
		});
		expect(rename.status).toBe(409);
		const same = await api(`/api/amenities/${monitor._id}`, {
			method: "PATCH",
			body: { name: "Monitor" },
		});
		expect(same.status).toBe(200);
	});

	it("searches by name and looks up by ids", async () => {
		const monitor = await seedAmenity("Monitor");
		const dual = await seedAmenity("Dual monitors");
		await seedAmenity("Whiteboard");
		const found = await json(await api("/api/amenities/search?q=MONITOR", { as: MEMBER }));
		expect(found.map((a: any) => a.name)).toEqual(["Dual monitors", "Monitor"]);
		expect(await json(await api("/api/amenities/search?q=_"))).toEqual([]);

		const res = await api("/api/amenities/by-ids", {
			as: MEMBER,
			body: { ids: [dual._id, monitor._id, "missing"] },
		});
		expect(res.status).toBe(200);
		expect((await json(res)).map((a: any) => a._id).sort()).toEqual([monitor._id, dual._id].sort());
		expect(await json(await api("/api/amenities/by-ids", { body: { ids: [] } }))).toEqual([]);
	});

	it("drops the links to spaces when an amenity is deleted", async () => {
		const { floor } = await seedTree();
		const monitor = await seedAmenity("Monitor");
		const power = await seedAmenity("Power");
		await seedSpace(floor._id, { amenity_ids: [monitor._id, power._id] });
		await seedSpace(floor._id, { amenity_ids: [monitor._id] });
		expect(await db.select().from(spaceAmenities)).toHaveLength(3);
		await api(`/api/amenities/${monitor._id}`, { method: "DELETE" });
		const left = await db.select().from(spaceAmenities);
		expect(left.map((l) => l.amenityId)).toEqual([power._id]);
	});
});
