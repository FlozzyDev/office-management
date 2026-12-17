import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLogs, reservations, spaceAmenities, spaces } from "../src/db/schema";
import { spaceRepository } from "../src/repos/spaces";
import {
	AOI_TYPE,
	DESK_TYPE,
	MEMBER,
	ROOM_TYPE,
	seedAmenity,
	seedSpace,
	seedSpaceGroup,
	seedTree,
	seedUser,
} from "./fixtures";
import { OWNER, api, db, json } from "./helpers";

function booking(space: any, userId: string, over: Record<string, unknown> = {}) {
	return {
		icalUid: crypto.randomUUID(),
		spaceId: space._id,
		spaceTypeId: space.space_type_id,
		placeId: space.place_id,
		createdBy: userId,
		title: "Desk",
		isAllDay: false,
		date: "2099-01-05",
		startDatetime: new Date("2099-01-05T15:00:00Z"),
		endDatetime: new Date("2099-01-05T16:00:00Z"),
		status: "confirmed" as const,
		organizerUserId: userId,
		organizerEmail: OWNER,
		checkInRequired: false,
		checkInStatus: "not_required",
		...over,
	};
}

describe("spaces", () => {
	it("creates a space with a generated label and defaults", async () => {
		const { floor } = await seedTree();
		const res = await api("/api/spaces", {
			body: { place_id: floor._id, space_type_id: DESK_TYPE },
		});
		expect(res.status).toBe(201);
		const space = await json(res);
		expect(space).toMatchObject({
			place_id: floor._id,
			space_type_id: DESK_TYPE,
			label: "D-001",
			groupId: null,
			capacity: null,
			slots: 1,
			amenity_ids: [],
			assignments: [],
			is_reservable: true,
			is_active: true,
			restrict_to_assignments: false,
			qr_version: 0,
		});
		expect(space._id).toMatch(/^[0-9a-f]{24}$/);
		expect(space.deletion).toBeUndefined();
		expect((await seedSpace(floor._id)).label).toBe("D-002");
	});

	it("rejects an unknown type, a place that is not a floor and an unknown amenity", async () => {
		const { floor, building } = await seedTree();
		const post = (body: Record<string, unknown>) => api("/api/spaces", { body });
		expect((await post({ place_id: floor._id, space_type_id: "nope" })).status).toBe(400);
		expect((await post({ place_id: building._id, space_type_id: DESK_TYPE })).status).toBe(400);
		expect(
			(await post({ place_id: floor._id, space_type_id: DESK_TYPE, amenity_ids: ["nope"] })).status,
		).toBe(400);
		expect((await post({ place_id: floor._id })).status).toBe(400);
	});

	it("never makes an area of interest reservable or grouped", async () => {
		const { floor } = await seedTree();
		const group = await seedSpaceGroup(floor._id, "Pod");
		const aoi = await seedSpace(floor._id, {
			space_type_id: AOI_TYPE,
			is_reservable: true,
			groupId: group._id,
		});
		expect(aoi.is_reservable).toBe(false);
		expect(aoi.groupId).toBeNull();
		const patched = await json(
			await api(`/api/spaces/${aoi._id}`, {
				method: "PATCH",
				body: { is_reservable: true, groupId: group._id },
			}),
		);
		expect(patched.is_reservable).toBe(false);
		expect(patched.groupId).toBeNull();

		const desk = await seedSpace(floor._id, { groupId: group._id });
		const turned = await json(
			await api(`/api/spaces/${desk._id}`, { method: "PATCH", body: { space_type_id: AOI_TYPE } }),
		);
		expect(turned).toMatchObject({ is_reservable: false, groupId: null });
	});

	it("lists by place, by id and filters in search", async () => {
		const { site, floor } = await seedTree();
		const floor2 = await json(
			await api("/api/places", {
				body: { name: "2", type: "Floor", parent_id: floor.parent_id },
			}),
		);
		const a = await seedSpace(floor._id, { label: "North 1" });
		const b = await seedSpace(floor._id, { label: "North 2", is_active: false });
		const room = await seedSpace(floor2._id, { label: "Boardroom", space_type_id: ROOM_TYPE });
		expect(site.type).toBe("Site");

		expect(await json(await api("/api/spaces"))).toHaveLength(3);
		const byQuery = await json(await api(`/api/spaces?place_id=${floor._id}`));
		expect(byQuery.map((s: any) => s._id)).toEqual([a._id, b._id]);
		const byPath = await json(await api(`/api/spaces/by-place/${floor2._id}`));
		expect(byPath.map((s: any) => s._id)).toEqual([room._id]);
		expect((await json(await api(`/api/spaces/${a._id}`))).label).toBe("North 1");
		expect((await api("/api/spaces/000000000000000000000000")).status).toBe(404);

		const search = async (qs: string) =>
			(await json(await api(`/api/spaces/search?${qs}`))).map((s: any) => s.label);
		expect(await search("q=north")).toEqual(["North 1", "North 2"]);
		expect(await search("q=north&is_active=true")).toEqual(["North 1"]);
		expect(await search(`space_type_id=${ROOM_TYPE}`)).toEqual(["Boardroom"]);
		expect(await search("q=100%25")).toEqual([]);
	});

	it("updates fields and records what changed", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const res = await api(`/api/spaces/${space._id}`, {
			method: "PATCH",
			body: {
				name: "Corner desk",
				capacity: 2,
				slots: 3,
				label_lines: ["Corner", "desk"],
				template_id: "tpl",
				booking_policy: { allowed_booking_modes: "all_day_only", check_in_required: true },
			},
		});
		expect(res.status).toBe(200);
		const updated = await json(res);
		expect(updated).toMatchObject({
			name: "Corner desk",
			capacity: 2,
			slots: 3,
			label_lines: ["Corner", "desk"],
			template_id: "tpl",
			booking_policy: { allowed_booking_modes: "all_day_only", check_in_required: true },
		});
		const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, "space.updated"));
		expect(entry?.changes).toEqual(
			expect.arrayContaining([{ field: "capacity", from: null, to: 2 }]),
		);

		const cleared = await json(
			await api(`/api/spaces/${space._id}`, {
				method: "PATCH",
				body: { booking_policy: null, template_id: null },
			}),
		);
		expect(cleared.booking_policy).toBeUndefined();
		expect(cleared.template_id).toBeUndefined();
		expect(
			(await api("/api/spaces/000000000000000000000000", { method: "PATCH", body: {} })).status,
		).toBe(404);
	});

	it("stores owner, assignments and override, and gives dates back as dates", async () => {
		const { floor } = await seedTree();
		const owner = await seedUser(OWNER);
		const space = await seedSpace(floor._id);
		const res = await api(`/api/spaces/${space._id}`, {
			method: "PATCH",
			body: {
				restrict_to_assignments: true,
				space_owner: {
					user_id: owner._id,
					scheduled_releases: [{ start_date: "2026-07-01T00:00:00.000Z" }],
				},
				assignments: [
					{
						assignment_id: "a1",
						start_date: "2026-01-01T00:00:00.000Z",
						end_date: "2026-02-01T00:00:00.000Z",
						user_ids: [owner._id],
						user_group_ids: [],
						user_department_ids: [],
					},
				],
				assignment_override: {
					label: "Event",
					start_date: "2026-03-01T00:00:00.000Z",
					assignments: [],
				},
			},
		});
		expect(res.status).toBe(200);
		const body = await json(res);
		expect(body.space_owner.scheduled_releases[0].start_date).toBe("2026-07-01T00:00:00.000Z");
		expect(body.assignments[0].end_date).toBe("2026-02-01T00:00:00.000Z");

		const entity = await spaceRepository.getById(db, space._id);
		expect(entity?.assignments[0]?.start_date).toBeInstanceOf(Date);
		expect(entity?.assignment_override?.start_date).toBeInstanceOf(Date);
		expect(entity?.space_owner?.scheduled_releases[0]?.start_date).toBeInstanceOf(Date);
		expect(entity?.space_owner?.restriction_disabled).toBe(false);
		const [row] = await db.select().from(spaces).where(eq(spaces.id, space._id));
		expect(row?.ownerUserId).toBe(owner._id);

		const removed = await json(
			await api(`/api/spaces/${space._id}`, {
				method: "PATCH",
				body: { space_owner: null, assignment_override: null },
			}),
		);
		expect(removed.space_owner).toBeUndefined();
		expect(removed.assignment_override).toBeUndefined();

		const bad = await api(`/api/spaces/${space._id}`, {
			method: "PATCH",
			body: { assignment_override: { start_date: "not a date", assignments: [] } },
		});
		expect(bad.status).toBe(400);
	});

	it("keeps amenities in a join table", async () => {
		const { floor } = await seedTree();
		const monitor = await seedAmenity("Monitor");
		const power = await seedAmenity("Power");
		const space = await seedSpace(floor._id, { amenity_ids: [monitor._id, power._id] });
		expect(space.amenity_ids).toEqual([monitor._id, power._id]);
		expect(await db.select().from(spaceAmenities)).toHaveLength(2);

		const updated = await json(
			await api(`/api/spaces/${space._id}`, {
				method: "PATCH",
				body: { amenity_ids: [power._id] },
			}),
		);
		expect(updated.amenity_ids).toEqual([power._id]);
		expect((await json(await api(`/api/spaces/${space._id}`))).amenity_ids).toEqual([power._id]);

		await api(`/api/amenities/${power._id}`, { method: "DELETE" });
		expect((await json(await api(`/api/spaces/${space._id}`))).amenity_ids).toEqual([]);
	});

	it("orders spaces per floor and type and repositions with one write", async () => {
		const { floor } = await seedTree();
		const a = await seedSpace(floor._id, { label: "A" });
		const b = await seedSpace(floor._id, { label: "B" });
		const c = await seedSpace(floor._id, { label: "C" });
		expect(a.orderKey < b.orderKey && b.orderKey < c.orderKey).toBe(true);
		const room = await seedSpace(floor._id, { label: "R", space_type_id: ROOM_TYPE });
		expect(room.orderKey).toBe(a.orderKey);

		const labels = async () =>
			(await json(await api(`/api/spaces/search?space_type_id=${DESK_TYPE}`))).map(
				(s: any) => s.label,
			);
		const move = (id: string, newPosition: number) =>
			api(`/api/spaces/${id}/reposition`, { method: "PATCH", body: { newPosition } });

		expect((await move(c._id, 1)).status).toBe(200);
		expect(await labels()).toEqual(["C", "A", "B"]);
		expect((await move(c._id, 3)).status).toBe(200);
		expect(await labels()).toEqual(["A", "B", "C"]);
		expect((await move(a._id, 2)).status).toBe(200);
		expect(await labels()).toEqual(["B", "A", "C"]);
		expect((await move(a._id, 4)).status).toBe(400);
		expect((await move(a._id, 0)).status).toBe(400);
	});

	it("repositions around the key of a deleted space", async () => {
		const { floor } = await seedTree();
		const a = await seedSpace(floor._id, { label: "A" });
		const b = await seedSpace(floor._id, { label: "B" });
		const c = await seedSpace(floor._id, { label: "C" });
		await api(`/api/spaces/${b._id}`, { method: "DELETE" });
		const d = await seedSpace(floor._id, { label: "D" });
		expect(d.orderKey > c.orderKey).toBe(true);

		const res = await api(`/api/spaces/${d._id}/reposition`, {
			method: "PATCH",
			body: { newPosition: 2 },
		});
		expect(res.status).toBe(200);
		const moved = await json(res);
		expect(moved.orderKey > a.orderKey && moved.orderKey < b.orderKey).toBe(true);
	});

	it("answers 409 when an order key is already taken", async () => {
		const { floor } = await seedTree();
		const a = await seedSpace(floor._id);
		const b = await seedSpace(floor._id);
		const res = await api(`/api/spaces/${b._id}`, {
			method: "PATCH",
			body: { orderKey: a.orderKey },
		});
		expect(res.status).toBe(409);
		const ok = await api(`/api/spaces/${b._id}`, { method: "PATCH", body: { orderKey: "Zz" } });
		expect((await json(ok)).orderKey).toBe("Zz");
	});

	it("moves a space that changes type to the end of the new type", async () => {
		const { floor } = await seedTree();
		const room = await seedSpace(floor._id, { space_type_id: ROOM_TYPE });
		const desk = await seedSpace(floor._id);
		expect(desk.orderKey).toBe(room.orderKey);
		const res = await api(`/api/spaces/${desk._id}`, {
			method: "PATCH",
			body: { space_type_id: ROOM_TYPE },
		});
		expect(res.status).toBe(200);
		expect((await json(res)).orderKey > room.orderKey).toBe(true);
	});

	it("bulk creates 99 spaces with chunked inserts", async () => {
		const { floor } = await seedTree();
		const monitor = await seedAmenity("Monitor");
		const power = await seedAmenity("Power");
		const first = await seedSpace(floor._id);
		const res = await api("/api/spaces/bulk", {
			body: {
				place_id: floor._id,
				space_type_id: DESK_TYPE,
				prefix: "F1D",
				startingNumber: 8,
				quantity: 99,
				capacity: 1,
				amenity_ids: [monitor._id, power._id],
			},
		});
		expect(res.status).toBe(201);
		const created = await json(res);
		expect(created).toHaveLength(99);
		expect(created[0].label).toBe("F1D008");
		expect(created[98].label).toBe("F1D106");
		expect(created[0].amenity_ids).toEqual([monitor._id, power._id]);
		const keys = created.map((s: any) => s.orderKey);
		expect(new Set(keys).size).toBe(99);
		expect([...keys].sort()).toEqual(keys);
		expect(keys[0] > first.orderKey).toBe(true);
		expect(await db.select().from(spaceAmenities)).toHaveLength(198);
		const listed = await json(await api(`/api/spaces/by-place/${floor._id}`));
		expect(listed).toHaveLength(100);
		expect(listed[100 - 1].amenity_ids).toHaveLength(2);
	});

	it("limits bulk quantity and forces areas of interest to not reservable", async () => {
		const { floor } = await seedTree();
		const bulk = (body: Record<string, unknown>) =>
			api("/api/spaces/bulk", {
				body: { place_id: floor._id, prefix: "K", startingNumber: 1, ...body },
			});
		expect((await bulk({ space_type_id: DESK_TYPE, quantity: 100 })).status).toBe(400);
		expect((await bulk({ space_type_id: DESK_TYPE, quantity: 0 })).status).toBe(400);
		const aois = await json(
			await bulk({ space_type_id: AOI_TYPE, quantity: 2, is_reservable: true }),
		);
		expect(aois.map((s: any) => s.is_reservable)).toEqual([false, false]);
	});

	it("soft deletes a space and cancels its future reservations", async () => {
		const { floor } = await seedTree();
		const owner = await seedUser(OWNER);
		const group = await seedSpaceGroup(floor._id, "Pod");
		const space = await seedSpace(floor._id, { groupId: group._id });
		const other = await seedSpace(floor._id);
		// One row per statement: a reservation has too many columns for a multi-row insert.
		for (const row of [
			booking(space, owner._id),
			booking(space, owner._id, {
				isAllDay: true,
				startDatetime: null,
				endDatetime: null,
				date: "2099-02-01",
			}),
			booking(space, owner._id, {
				date: "2020-01-05",
				startDatetime: new Date("2020-01-05T15:00:00Z"),
				endDatetime: new Date("2020-01-05T16:00:00Z"),
			}),
			booking(space, owner._id, { status: "cancelled", cancellationReason: "user" }),
			booking(other, owner._id),
		]) {
			await db.insert(reservations).values(row);
		}

		const impact = await json(await api(`/api/spaces/${space._id}/deletion-impact`));
		expect(impact).toEqual({
			spaceLabel: space.label,
			activeReservations: 2,
			hasGoogleSync: false,
		});

		const res = await api(`/api/spaces/${space._id}`, { method: "DELETE" });
		expect(res.status).toBe(200);
		expect(await json(res)).toEqual({ success: true, cancelledReservations: 2 });

		expect((await api(`/api/spaces/${space._id}`)).status).toBe(404);
		expect(await json(await api(`/api/spaces/by-place/${floor._id}`))).toHaveLength(1);
		expect((await api(`/api/spaces/${space._id}`, { method: "DELETE" })).status).toBe(404);
		const [row] = await db.select().from(spaces).where(eq(spaces.id, space._id));
		expect(row).toMatchObject({ deletedBy: owner._id, deletionReason: "admin", groupId: null });
		expect(row?.deletedAt).toBeInstanceOf(Date);
		expect((await json(await api(`/api/space-groups/${group._id}`))).memberIds).toEqual([]);

		const rows = await db.select().from(reservations);
		const mine = rows.filter((r) => r.spaceId === space._id);
		expect(mine.filter((r) => r.cancellationReason === "space_deleted")).toHaveLength(2);
		expect(mine.find((r) => r.date === "2020-01-05")?.status).toBe("confirmed");
		expect(mine.find((r) => r.cancellationReason === "space_deleted")?.cancelledBy).toBe(owner._id);
		expect(rows.find((r) => r.spaceId === other._id)?.status).toBe("confirmed");

		// The next space does not reuse the deleted one's key or label count.
		const next = await seedSpace(floor._id);
		expect(next.orderKey > other.orderKey).toBe(true);
	});

	it("stores and removes a space image", async () => {
		const { floor } = await seedTree();
		const space = await seedSpace(floor._id);
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
		const form = new FormData();
		form.set("file", new File([png], "a.png", { type: "image/png" }));
		const res = await api(`/api/spaces/${space._id}/image`, { method: "POST", body: form });
		expect(res.status).toBe(200);
		const { url } = await json(res);
		expect((await json(await api(`/api/spaces/${space._id}`))).image_url).toBe(url);
		expect((await api(url)).status).toBe(200);

		expect((await api(`/api/spaces/${space._id}/image`, { method: "DELETE" })).status).toBe(200);
		expect((await json(await api(`/api/spaces/${space._id}`))).image_url).toBeUndefined();
		expect((await api(url)).status).toBe(404);
		expect((await api(`/api/spaces/${space._id}/image`, { method: "DELETE" })).status).toBe(404);
	});

	it("reports organization counts to admins only", async () => {
		const { floor } = await seedTree();
		await seedSpace(floor._id);
		const deleted = await seedSpace(floor._id);
		await api(`/api/spaces/${deleted._id}`, { method: "DELETE" });
		await seedUser(MEMBER);
		expect(await json(await api("/api/organization/stats"))).toEqual({
			sites: 1,
			buildings: 1,
			floorplans: 0,
			spaces: 1,
			activeUsers: 2,
		});
		expect((await api("/api/organization/stats", { as: MEMBER })).status).toBe(403);
	});

	it("lists the fixed space types", async () => {
		const types = await json(await api("/api/space-types", { as: MEMBER }));
		expect(types.map((t: any) => t.category)).toEqual([
			"workspace",
			"spot",
			"room",
			"office",
			"parking",
			"aoi",
		]);
		expect(types[0]).toMatchObject({ _id: DESK_TYPE, prefix: "D", is_single_capacity: true });
		expect(types[5].booking_policy).toBeUndefined();
		expect((await json(await api(`/api/space-types/${ROOM_TYPE}`))).name).toBe("Meeting Room");
		expect((await api("/api/space-types/nope")).status).toBe(404);
	});
});
