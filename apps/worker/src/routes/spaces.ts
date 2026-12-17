import type { Space } from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import type { Db } from "../db";
import { audit, buildChanges } from "../lib/audit";
import { badRequest, conflict, notFound } from "../lib/errors";
import { deleteFileByUrl, putFile, readImage } from "../lib/files";
import { body, query } from "../lib/validate";
import { amenityRepository } from "../repos/amenities";
import { placeRepository } from "../repos/places";
import { spaceGroupRepository } from "../repos/space-groups";
import { spaceTypeRepository } from "../repos/space-types";
import { isUniqueViolation, spaceRepository } from "../repos/spaces";
import { floorViewerAccess } from "../services/space-access";
import { deleteSpaceCascade, getSpaceDeletionImpact } from "../services/space-deletion";
import {
	AssignmentBody,
	AssignmentOverrideBody,
	BookingPolicyBody,
	SpaceOwnerBody,
} from "./space-schemas";

const SPACE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const CreateBody = z.object({
	place_id: z.string(),
	space_type_id: z.string(),
	name: z.string().optional(),
	description: z.string().max(500).optional(),
	label: z.string().optional(),
	label_lines: z.array(z.string()).optional(),
	groupId: z.string().nullable().optional(),
	restrict_to_assignments: z.boolean().optional(),
	capacity: z.number().int().positive().nullable().optional(),
	slots: z.number().int().min(1).optional(),
	amenity_ids: z.array(z.string()).optional(),
	is_reservable: z.boolean().optional(),
	space_owner: SpaceOwnerBody.optional(),
	assignments: z.array(AssignmentBody).optional(),
	assignment_override: AssignmentOverrideBody.optional(),
	is_active: z.boolean().optional(),
	template_id: z.string().optional(),
});

const BulkBody = z.object({
	place_id: z.string(),
	space_type_id: z.string(),
	prefix: z.string(),
	startingNumber: z.number().int().min(1),
	quantity: z.number().int().min(1).max(99),
	capacity: z.number().int().positive().nullable().optional(),
	slots: z.number().int().min(1).optional(),
	amenity_ids: z.array(z.string()).optional(),
	is_reservable: z.boolean().optional(),
	is_active: z.boolean().optional(),
});

const UpdateBody = CreateBody.omit({ place_id: true })
	.extend({
		orderKey: z.string().min(1),
		space_owner: SpaceOwnerBody.nullable(),
		assignment_override: AssignmentOverrideBody.nullable(),
		template_id: z.string().nullable(),
		booking_policy: BookingPolicyBody.nullable(),
	})
	.partial();

const flag = z.enum(["true", "false"]).optional();

async function checkFloor(db: Db, placeId: string): Promise<void> {
	const floor = await placeRepository.getById(db, placeId);
	if (!floor || floor.type !== "Floor") throw badRequest("A space belongs to a floor");
}

async function checkAmenities(db: Db, ids: string[] | undefined): Promise<void> {
	if (!ids?.length) return;
	const unique = [...new Set(ids)];
	if ((await amenityRepository.getByIds(db, unique)).length !== unique.length)
		throw badRequest("Unknown amenity");
}

async function checkGroup(db: Db, groupId: string | null | undefined, placeId: string) {
	if (!groupId) return;
	const group = await spaceGroupRepository.getById(db, groupId);
	if (!group || group.place_id !== placeId)
		throw badRequest("The group is not on this space's floor");
}

export const spacesRoutes = new Hono<AppEnv>();

spacesRoutes.get("/", can("view_maps"), async (c) => {
	const { place_id } = query(c, z.object({ place_id: z.string().optional() }));
	const db = c.get("db");
	return c.json(
		place_id ? await spaceRepository.getByPlaceId(db, place_id) : await spaceRepository.getAll(db),
	);
});

spacesRoutes.get("/search", can("view_maps"), async (c) => {
	const q = query(
		c,
		z.object({
			q: z.string().optional(),
			space_type_id: z.string().optional(),
			is_reservable: flag,
			is_active: flag,
		}),
	);
	return c.json(
		await spaceRepository.search(c.get("db"), q.q ?? "", {
			spaceTypeId: q.space_type_id,
			isReservable: q.is_reservable === undefined ? undefined : q.is_reservable === "true",
			isActive: q.is_active === undefined ? undefined : q.is_active === "true",
		}),
	);
});

spacesRoutes.get("/by-place/:placeId", can("view_maps"), async (c) =>
	c.json(await spaceRepository.getByPlaceId(c.get("db"), c.req.param("placeId"))),
);

// The verdicts are for the signed-in user, on the given day (YYYY-MM-DD).
spacesRoutes.get("/by-place/:placeId/viewer-access", can("view_maps"), async (c) => {
	const { date } = query(c, z.object({ date: z.string().optional() }));
	const parsed = date ? new Date(date) : new Date();
	const day = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
	const access = await floorViewerAccess(
		c.get("db"),
		c.req.param("placeId"),
		c.get("actor").user.id,
		day,
	);
	return c.json({ access });
});

spacesRoutes.get("/:id", can("view_maps"), async (c) => {
	const space = await spaceRepository.getById(c.get("db"), c.req.param("id"));
	if (!space) throw notFound("Space not found");
	return c.json(space);
});

spacesRoutes.get("/:id/deletion-impact", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const space = await spaceRepository.getById(db, c.req.param("id"));
	if (!space) throw notFound("Space not found");
	const impact = await getSpaceDeletionImpact(db, space);
	return c.json({
		spaceLabel: impact.spaceLabel,
		activeReservations: impact.activeReservations,
		hasGoogleSync: impact.hasGoogleSync,
	});
});

spacesRoutes.post("/", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const data = await body(c, CreateBody);
	const spaceType = await spaceTypeRepository.getById(db, data.space_type_id);
	if (!spaceType) throw badRequest("Invalid space type");
	await checkFloor(db, data.place_id);
	await checkAmenities(db, data.amenity_ids);

	const isAoi = spaceType.category === "aoi";
	if (!isAoi) await checkGroup(db, data.groupId, data.place_id);

	let label = data.label;
	if (!label) {
		const count = await spaceRepository.countByPlaceAndType(db, data.place_id, data.space_type_id);
		label = `${spaceType.prefix}-${String(count + 1).padStart(3, "0")}`;
	}

	// An area of interest is never reservable and never in a group.
	const space = await spaceRepository.create(db, {
		...data,
		label,
		is_reservable: isAoi ? false : (data.is_reservable ?? spaceType.is_reservable_default),
		groupId: isAoi ? null : data.groupId,
	});
	await audit(c, {
		action: "space.created",
		category: "places",
		resource: { type: "space", id: space._id, name: space.label },
	});
	return c.json(space, 201);
});

spacesRoutes.post("/bulk", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const { prefix, startingNumber, quantity, ...common } = await body(c, BulkBody);
	const spaceType = await spaceTypeRepository.getById(db, common.space_type_id);
	if (!spaceType) throw badRequest("Invalid space type");
	await checkFloor(db, common.place_id);
	await checkAmenities(db, common.amenity_ids);

	const labels = Array.from(
		{ length: quantity },
		(_, i) => `${prefix}${String(startingNumber + i).padStart(3, "0")}`,
	);
	const created = await spaceRepository.bulkCreate(db, {
		...common,
		labels,
		is_reservable:
			spaceType.category === "aoi"
				? false
				: (common.is_reservable ?? spaceType.is_reservable_default),
	});
	await audit(c, {
		action: "space.created",
		category: "places",
		resource: {
			type: "space",
			id: created[0]?._id,
			name: `${quantity} spaces (${labels[0]}..${labels[labels.length - 1]})`,
		},
	});
	return c.json(created, 201);
});

spacesRoutes.patch("/:id", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const patch = await body(c, UpdateBody);
	const before = await spaceRepository.getById(db, id);
	if (!before) throw notFound("Space not found");

	const typeId = patch.space_type_id ?? before.space_type_id;
	const spaceType = await spaceTypeRepository.getById(db, typeId);
	if (!spaceType) throw badRequest("Invalid space type");
	await checkAmenities(db, patch.amenity_ids);

	// An area of interest is never reservable and never in a group.
	if (spaceType.category === "aoi") {
		if (patch.is_reservable || before.is_reservable) patch.is_reservable = false;
		if (patch.groupId || before.groupId) patch.groupId = null;
	} else {
		await checkGroup(db, patch.groupId, before.place_id);
	}

	let space: Space | null;
	try {
		space = await spaceRepository.update(db, id, patch);
	} catch (error) {
		if (isUniqueViolation(error)) throw conflict("Another space already has this position");
		throw error;
	}
	if (!space) throw notFound("Space not found");
	await audit(c, {
		action: "space.updated",
		category: "places",
		resource: { type: "space", id, name: space.label },
		changes: buildChanges(before as Record<string, unknown>, space as Record<string, unknown>, [
			"name",
			"label",
			"space_type_id",
			"capacity",
			"slots",
			"is_reservable",
			"is_active",
		]),
	});
	return c.json(space);
});

spacesRoutes.patch("/:id/reposition", can("manage_spaces"), async (c) => {
	const { newPosition } = await body(c, z.object({ newPosition: z.number().int().min(1) }));
	const space = await spaceRepository.reposition(c.get("db"), c.req.param("id"), newPosition);
	if (!space) throw badRequest("Space not found or invalid position");
	return c.json(space);
});

spacesRoutes.post("/:id/image", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const form = await c.req.parseBody();
	const image = await readImage(form.file, SPACE_IMAGE_MAX_BYTES);
	const space = await spaceRepository.getById(db, id);
	if (!space) throw notFound("Space not found");
	const url = await putFile(c.env, `spaces/${id}`, image);
	await spaceRepository.update(db, id, { image_url: url });
	await audit(c, {
		action: "space.image_uploaded",
		category: "places",
		resource: { type: "space", id, name: space.label },
	});
	return c.json({ url });
});

spacesRoutes.delete("/:id/image", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const space = await spaceRepository.getById(db, id);
	if (!space?.image_url) throw notFound("No image found");
	await deleteFileByUrl(c.env, space.image_url);
	await spaceRepository.update(db, id, { image_url: null });
	await audit(c, {
		action: "space.image_deleted",
		category: "places",
		resource: { type: "space", id, name: space.label },
	});
	return c.json({ success: true });
});

spacesRoutes.delete("/:id", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const space = await spaceRepository.getById(db, id);
	if (!space) throw notFound("Space not found");
	const result = await deleteSpaceCascade(db, space, c.get("actor").user.id, {
		db,
		env: c.env,
	});
	if (!result.deleted) throw notFound("Space not found");
	await audit(c, {
		action: "space.deleted",
		category: "places",
		resource: { type: "space", id, name: space.label },
	});
	return c.json({ success: true, cancelledReservations: result.cancelledCount });
});
