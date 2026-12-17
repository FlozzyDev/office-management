import {
	type MapCommitIssue,
	MapCommitSchema,
	type MapCommitSummary,
	type Space,
} from "@app/core-domain";
import type { Db } from "../db";
import { newId } from "../db/ids";
import { floorMapRepository } from "../repos/floor-map";
import { futureReservationsForSpaces } from "../repos/reservations-hooks";
import {
	type FloorMap,
	type FloorMapPlan,
	collectNewIds,
	planFloorMapCommit,
} from "./floor-map-plan";
import {
	type ShellMap,
	type ShellSpaceTypes,
	type ShellTemplate,
	shellMapProblems,
	shellMapToRecords,
} from "./shell-map";

/** A space the save deleted, with what went with it. */
export interface DeletedSpaceResult {
	spaceId: string;
	label: string;
	cancelledCount: number;
	affectedUsers: { userId: string; email: string; count: number }[];
	reservationIds: string[];
}

export type MapCommitResult =
	| {
			status: "saved";
			summary: MapCommitSummary;
			deletedSpaces: DeletedSpaceResult[];
			/** What the floor held before the save */
			previous: FloorMap;
			/** Statements in the write batch */
			statements: number;
	  }
	| { status: "not_found" }
	| { status: "invalid"; issues: MapCommitIssue[] };

async function deletedSpaceResults(db: Db, deleted: Space[], now: Date) {
	const reservations = await futureReservationsForSpaces(
		db,
		deleted.map((space) => space._id),
		now,
	);
	return deleted.map((space): DeletedSpaceResult => {
		const own = reservations.filter((r) => r.spaceId === space._id);
		const users = new Map<string, DeletedSpaceResult["affectedUsers"][number]>();
		for (const r of own) {
			if (r.source === "google_calendar") continue;
			const user = users.get(r.organizerUserId);
			if (user) user.count++;
			else
				users.set(r.organizerUserId, {
					userId: r.organizerUserId,
					email: r.organizerEmail,
					count: 1,
				});
		}
		return {
			spaceId: space._id,
			label: space.label,
			cancelledCount: own.length,
			affectedUsers: [...users.values()],
			reservationIds: own.map((r) => r.id),
		};
	});
}

function summarize(plan: FloorMapPlan, deletedSpaces: DeletedSpaceResult[]): MapCommitSummary {
	const counts = (kind: { create: unknown[]; update: unknown[]; delete: unknown[] }) => ({
		created: kind.create.length,
		updated: kind.update.length,
		deleted: kind.delete.length,
	});
	return {
		spaces: counts(plan.spaces),
		objects: counts(plan.objects),
		icons: counts(plan.icons),
		labels: counts(plan.labels),
		cancelledReservations: deletedSpaces.reduce((sum, space) => sum + space.cancelledCount, 0),
		affectedUsers: new Set(deletedSpaces.flatMap((s) => s.affectedUsers.map((u) => u.userId))).size,
	};
}

/**
 * Saves a whole floor. The body is checked against the commit schema, the
 * floor and the library; any problem refuses the save. The writes then go in
 * one batch, so the floor is never left half saved.
 */
export async function commitFloorMap(
	db: Db,
	floorId: string,
	body: unknown,
	savedBy: string,
	options: { clearBackground?: boolean } = {},
): Promise<MapCommitResult> {
	const stored = await floorMapRepository.load(db, floorId);
	if (!stored) return { status: "not_found" };

	const parsed = MapCommitSchema.safeParse(body);
	if (!parsed.success) {
		return {
			status: "invalid",
			issues: parsed.error.issues.map((issue) => ({
				code: "invalid_body",
				message: issue.message,
				path: issue.path.join("."),
			})),
		};
	}

	const now = new Date();
	const refs = await floorMapRepository.refs(db, floorId, collectNewIds(parsed.data, stored));
	const planned = planFloorMapCommit(parsed.data, stored, refs, now);
	if (!planned.ok) return { status: "invalid", issues: planned.issues };
	const { plan } = planned;

	const deletedSpaces =
		plan.spaces.delete.length > 0 ? await deletedSpaceResults(db, plan.spaces.delete, now) : [];
	const statements = await floorMapRepository.write(db, floorId, {
		plan,
		lastOrderKeys: refs.lastOrderKeys,
		savedBy,
		now,
		clearBackground: options.clearBackground,
	});
	return {
		status: "saved",
		summary: summarize(plan, deletedSpaces),
		deletedSpaces,
		previous: stored,
		statements,
	};
}

export interface ShellImportContext {
	templatesByKey: Map<string, ShellTemplate>;
	spaceTypes: ShellSpaceTypes;
}

/** The library and space types an import converts against. Reusable across floors. */
export async function loadShellImportContext(db: Db): Promise<ShellImportContext | string[]> {
	const [templatesByKey, byCategory] = await Promise.all([
		floorMapRepository.templatesByKey(db),
		floorMapRepository.spaceTypesByCategory(db),
	]);
	const missing: string[] = [];
	const pick = (category: string) => {
		const type = byCategory.get(category);
		if (!type) missing.push(`there is no "${category}" space type`);
		return type ?? { id: "", name: "" };
	};
	const spaceTypes = {
		meetingRoom: pick("room"),
		office: pick("office"),
		areaOfInterest: pick("aoi"),
		spot: pick("spot"),
	};
	return missing.length > 0 ? missing : { templatesByKey, spaceTypes };
}

export type ShellMapImportResult =
	| {
			status: "imported";
			/** Ids of what the import created, each list in map order */
			ids: { spaces: string[]; objects: string[]; icons: string[] };
			summary: MapCommitSummary;
			deletedSpaces: DeletedSpaceResult[];
			/** Stored pictures the replaced records pointed at; the caller removes the files */
			orphanedImageUrls: string[];
			statements: number;
	  }
	| { status: "not_found" }
	| { status: "invalid"; problems: string[] };

/**
 * Replaces a floor with a shell map. The map converts to an ordinary save
 * that carries only new ids, so everything the floor held is deleted by it.
 */
export async function importShellMap(
	db: Db,
	floorId: string,
	map: unknown,
	importedBy: string,
	shared?: ShellImportContext,
): Promise<ShellMapImportResult> {
	const context = shared ?? (await loadShellImportContext(db));
	if (Array.isArray(context)) return { status: "invalid", problems: context };
	const problems = shellMapProblems(map, context.templatesByKey);
	if (problems.length > 0) return { status: "invalid", problems };

	const records = shellMapToRecords(
		map as ShellMap,
		context.templatesByKey,
		context.spaceTypes,
		newId,
	);
	const result = await commitFloorMap(db, floorId, records, importedBy, { clearBackground: true });
	if (result.status === "not_found") return result;
	if (result.status === "invalid") {
		return {
			status: "invalid",
			problems: result.issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)),
		};
	}

	const { previous } = result;
	return {
		status: "imported",
		ids: {
			spaces: records.spaces.map((space) => space._id),
			objects: records.objects.map((object) => object._id),
			icons: records.icons.map((icon) => icon._id),
		},
		summary: result.summary,
		deletedSpaces: result.deletedSpaces,
		orphanedImageUrls: [
			previous.trace?.background_image_url,
			...(previous.trace?.sections ?? []).map((section) => section.image_url),
			...previous.spaces.map((space) => space.image_url),
		].filter((url): url is string => Boolean(url)),
		statements: result.statements,
	};
}
