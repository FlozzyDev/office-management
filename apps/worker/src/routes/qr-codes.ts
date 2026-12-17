import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit } from "../lib/audit";
import { HttpError, badRequest, notFound } from "../lib/errors";
import { body, query } from "../lib/validate";
import { placeRepository } from "../repos/places";
import { spaceTypeRepository } from "../repos/space-types";
import { spaceRepository } from "../repos/spaces";
import { composeQrPrintSvg, spaceQr } from "../services/qr";

function qrConfig(c: Context<AppEnv>) {
	return {
		secret: c.env.QR_SIGNING_SECRET,
		baseUrl: c.env.APP_URL || new URL(c.req.url).origin,
	};
}

// A code lets its holder check in at the space, so even reading one is a
// management action.
export const qrCodesRoutes = new Hono<AppEnv>();

qrCodesRoutes.get("/space/:spaceId", can("manage_spaces"), async (c) => {
	const { format } = query(c, z.object({ format: z.string().optional() }));
	if (format && format !== "svg") throw badRequest("Only the svg format is available");
	const space = await spaceRepository.getById(c.get("db"), c.req.param("spaceId"));
	if (!space) throw notFound("Space not found");
	const qr = await spaceQr(qrConfig(c), space);
	return c.json({
		...qr,
		svgDownloadData: composeQrPrintSvg(qr.svgData, space.label, qr.shortCode),
		space: {
			_id: space._id,
			label: space.label,
			name: space.name,
			space_type_id: space.space_type_id,
			place_id: space.place_id,
		},
	});
});

// Builds codes for the bookable spaces under a place; it changes nothing.
qrCodesRoutes.post("/bulk", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const { placeId } = await body(c, z.object({ placeId: z.string() }));
	const place = await placeRepository.getById(db, placeId);
	if (!place) throw notFound("Place not found");

	let floorIds: string[];
	if (place.type === "Floor") {
		floorIds = [placeId];
	} else {
		const children = await placeRepository.getChildren(db, placeId);
		const floors =
			place.type === "Building"
				? children
				: await placeRepository.getChildrenByParentIds(
						db,
						children.map((b) => b._id),
					);
		floorIds = floors.filter((p) => p.type === "Floor").map((p) => p._id);
	}
	if (floorIds.length === 0)
		return c.json({ codes: [], message: "No floors found under this place" });

	const spaces = (await spaceRepository.getByPlaceIds(db, floorIds)).filter(
		(s) => s.is_reservable && s.is_active,
	);
	if (spaces.length === 0) return c.json({ codes: [], message: "No bookable spaces found" });

	const typeNames = new Map((await spaceTypeRepository.getAll(db)).map((t) => [t._id, t.name]));
	const config = qrConfig(c);
	const codes = [];
	for (const space of spaces) {
		const qr = await spaceQr(config, space);
		codes.push({
			spaceId: space._id,
			spaceName: space.name ?? space.label,
			spaceLabel: space.label,
			spaceType: typeNames.get(space.space_type_id) ?? "Unknown",
			placeId: space.place_id,
			...qr,
		});
	}
	return c.json({ codes, placeName: place.name, placeType: place.type });
});

qrCodesRoutes.post("/space/:spaceId/regenerate", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const spaceId = c.req.param("spaceId");
	const config = qrConfig(c);
	// Checked first: without a secret the printed code would be retired for nothing.
	if (!config.secret) throw new HttpError(503, "QR code generation is currently unavailable");
	const space = await spaceRepository.incrementQrVersion(db, spaceId);
	if (!space) throw notFound("Space not found");
	const qr = await spaceQr(config, space);
	await audit(c, {
		action: "space.qr_regenerated",
		category: "places",
		resource: { type: "space", id: spaceId, name: space.label },
	});
	return c.json({ success: true, ...qr, newVersion: space.qr_version });
});
