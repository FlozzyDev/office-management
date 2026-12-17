import { env } from "cloudflare:workers";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_MAPS } from "../src/db/demo";
import { newId } from "../src/db/ids";
import { reservations, spaces } from "../src/db/schema";
import { type BookRequest, type BookResult, floorRoom } from "../src/do/floor-room";
import { DESK_TYPE, type Tree, seedLibrary, seedTree } from "./fixtures";
import { api, db, json } from "./helpers";

let tree: Tree;

beforeEach(async () => {
	await seedLibrary();
	tree = await seedTree();
});

const emptyMap = { trace: null, positions: {}, objects: [], icons: [], labels: [] };

const desk = (label: string) => ({ _id: newId(), space_type_id: DESK_TYPE, label });

const save = (spaceList: unknown[]) =>
	api(`/api/maps/${tree.floor._id}`, {
		method: "PUT",
		body: { ...emptyMap, spaces: spaceList },
	});

function deskBooking(spaceId: string, user: string): BookRequest {
	const date = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
	return {
		spaceId,
		windows: [{ date, isAllDay: true }],
		organizerUserId: user,
		write: {
			kind: "insert",
			reservations: [
				{
					id: newId(),
					icalUid: crypto.randomUUID(),
					spaceId,
					spaceTypeId: DESK_TYPE,
					placeId: tree.floor._id,
					createdBy: user,
					title: "Desk",
					isAllDay: true,
					date,
					status: "confirmed",
					organizerUserId: user,
					organizerEmail: `${user}@example.com`,
					checkInRequired: false,
					checkInStatus: "not_required",
				},
			],
		},
	};
}

describe("map writes on one floor", () => {
	it("runs simultaneous saves one after the other, all succeeding", async () => {
		const saves = Array.from({ length: 6 }, (_, i) => save([desk(`A-${i}`), desk(`B-${i}`)]));
		const results = await Promise.all(saves);
		expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);

		const live = (await json(await api(`/api/maps/${tree.floor._id}`))).spaces;
		expect(live).toHaveLength(2);
		const keys = (await db.select({ key: spaces.orderKey }).from(spaces)).map((r) => r.key);
		expect(new Set(keys).size).toBe(12);
	});

	it("runs a save and an import at the same time", async () => {
		const [saved, imported] = await Promise.all([
			save([desk("D-1")]),
			api(`/api/maps/${tree.floor._id}/import`, { body: SAMPLE_MAPS[0]?.map }),
		]);
		expect(saved.status).toBe(200);
		expect(imported.status).toBe(200);
	});

	it("leaves no live booking on a space a save deleted", async () => {
		const room = floorRoom(env, tree.floor._id);
		for (let round = 0; round < 6; round++) {
			const keep = desk(`K-${round}`);
			const gone = desk(`G-${round}`);
			expect((await save([keep, gone])).status).toBe(200);

			const book = () => room.book(deskBooking(gone._id, `user${round}`));
			let booking: Promise<BookResult>;
			let removal: Promise<Response>;
			if (round % 2 === 0) {
				booking = book();
				removal = save([keep]);
			} else {
				removal = save([keep]);
				booking = book();
			}
			const [booked, removed] = await Promise.all([booking, removal]);
			expect(removed.status).toBe(200);
			expect(["booked", "space_unavailable"]).toContain(booked.status);
		}

		const onDeleted = await db
			.select({ id: reservations.id })
			.from(reservations)
			.innerJoin(spaces, eq(spaces.id, reservations.spaceId))
			.where(and(isNotNull(spaces.deletedAt), ne(reservations.status, "cancelled")));
		expect(onDeleted).toEqual([]);
	});
});
