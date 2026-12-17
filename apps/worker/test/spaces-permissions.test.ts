import { describe, expect, it } from "vitest";
import { MEMBER, seedAmenity, seedSpace, seedSpaceGroup, seedTree } from "./fixtures";
import { api } from "./helpers";

describe("spaces permissions", () => {
	it("answers 403 on every write route for a plain member", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const group = await seedSpaceGroup(floor._id, "Pod");
		const amenity = await seedAmenity("Monitor");
		const form = new FormData();
		form.set("file", new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "a.png"));

		const writes: [string, string, unknown?][] = [
			["POST", "/api/spaces", { place_id: floor._id, space_type_id: space.space_type_id }],
			["POST", "/api/spaces/bulk", {}],
			["PATCH", `/api/spaces/${space._id}`, { name: "x" }],
			["PATCH", `/api/spaces/${space._id}/reposition`, { newPosition: 1 }],
			["POST", `/api/spaces/${space._id}/image`, form],
			["DELETE", `/api/spaces/${space._id}/image`],
			["DELETE", `/api/spaces/${space._id}`],
			["GET", `/api/spaces/${space._id}/deletion-impact`],
			["POST", "/api/space-groups", { place_id: floor._id, name: "x" }],
			["PATCH", `/api/space-groups/${group._id}`, { name: "x" }],
			["DELETE", `/api/space-groups/${group._id}`],
			["POST", `/api/space-groups/${group._id}/members`, { spaceIds: [space._id] }],
			["PUT", `/api/space-groups/${group._id}/members`, { spaceIds: [] }],
			["DELETE", `/api/space-groups/${group._id}/members/${space._id}`],
			["POST", "/api/amenities", { name: "x" }],
			["PATCH", `/api/amenities/${amenity._id}`, { name: "x" }],
			["DELETE", `/api/amenities/${amenity._id}`],
			["GET", `/api/qr-codes/space/${space._id}`],
			["POST", "/api/qr-codes/bulk", { placeId: floor._id }],
			["POST", `/api/qr-codes/space/${space._id}/regenerate`],
			["GET", "/api/organization/stats"],
		];
		for (const [method, path, body] of writes) {
			const res = await api(path, { method, body, as: MEMBER });
			expect(res.status, `${method} ${path}`).toBe(403);
		}

		// Nothing changed.
		expect((await (await api(`/api/spaces/${space._id}`)).json()) as any).toMatchObject({
			label: space.label,
			qr_version: 0,
		});
		expect(await (await api("/api/amenities")).json()).toHaveLength(1);
		expect(await (await api("/api/space-groups")).json()).toHaveLength(1);
	});

	it("lets a member use every read route", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const group = await seedSpaceGroup(floor._id, "Pod");
		const amenity = await seedAmenity("Monitor");
		const reads = [
			"/api/spaces",
			"/api/spaces/search?q=d",
			`/api/spaces/by-place/${floor._id}`,
			`/api/spaces/by-place/${floor._id}/viewer-access`,
			`/api/spaces/${space._id}`,
			"/api/space-types",
			`/api/space-types/${space.space_type_id}`,
			"/api/space-groups",
			`/api/space-groups/${group._id}`,
			`/api/space-groups/${group._id}/members`,
			"/api/amenities",
			"/api/amenities/search?q=m",
			`/api/amenities/${amenity._id}`,
		];
		for (const path of reads) {
			expect((await api(path, { as: MEMBER })).status, path).toBe(200);
		}
		const byIds = await api("/api/amenities/by-ids", { as: MEMBER, body: { ids: [amenity._id] } });
		expect(byIds.status).toBe(200);
	});

	it("turns away a signed-out caller", async () => {
		for (const path of ["/api/spaces", "/api/space-types", "/api/amenities", "/api/space-groups"]) {
			expect((await api(path, { as: null })).status, path).toBe(503);
		}
	});
});
