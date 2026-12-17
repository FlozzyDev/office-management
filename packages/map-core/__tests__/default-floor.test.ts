import { describe, expect, it } from "vitest";
import { defaultFloorCandidates, floorHasBuiltMap } from "../default-floor";

interface P {
	_id: string;
	type: string;
	name: string;
	parent_id: string | null;
	orderKey?: string;
	is_hidden?: boolean;
}

function place(_id: string, type: P["type"], parent_id: string | null, extra: Partial<P> = {}): P {
	return { _id, type, name: _id, parent_id, ...extra };
}

/** site1 → { b1 → [f1a, f1b], b2 → [f2a] }, site2 → { b3 → [f3a] } */
const ORG: P[] = [
	place("site2", "Site", null, { orderKey: "b" }),
	place("site1", "Site", null, { orderKey: "a" }),
	place("b2", "Building", "site1", { orderKey: "b" }),
	place("b1", "Building", "site1", { orderKey: "a" }),
	place("b3", "Building", "site2", { orderKey: "a" }),
	place("f1b", "Floor", "b1", { orderKey: "b" }),
	place("f1a", "Floor", "b1", { orderKey: "a" }),
	place("f2a", "Floor", "b2", { orderKey: "a" }),
	place("f3a", "Floor", "b3", { orderKey: "a" }),
];

const ids = (list: P[]) => list.map((p) => p._id);

describe("defaultFloorCandidates", () => {
	it("walks site → building → floor in orderKey order", () => {
		expect(ids(defaultFloorCandidates(ORG))).toEqual(["f1a", "f1b", "f2a", "f3a"]);
	});

	it("moves the starred favorite to the front", () => {
		expect(ids(defaultFloorCandidates(ORG, "f2a"))).toEqual(["f2a", "f1a", "f1b", "f3a"]);
	});

	it("ignores a favorite that no longer exists (deleted floor)", () => {
		expect(ids(defaultFloorCandidates(ORG, "gone"))).toEqual(["f1a", "f1b", "f2a", "f3a"]);
	});

	it("excludes hidden floors, and floors under a hidden building or site", () => {
		const org = ORG.map((p) => {
			if (p._id === "f1a") return { ...p, is_hidden: true };
			if (p._id === "b2") return { ...p, is_hidden: true };
			if (p._id === "site2") return { ...p, is_hidden: true };
			return p;
		});
		expect(ids(defaultFloorCandidates(org))).toEqual(["f1b"]);
		// A hidden favorite is not a candidate either — callers fall through.
		expect(ids(defaultFloorCandidates(org, "f1a"))).toEqual(["f1b"]);
	});

	it("is empty when the org has no visible floors", () => {
		expect(defaultFloorCandidates([])).toEqual([]);
		expect(defaultFloorCandidates([place("site1", "Site", null)])).toEqual([]);
	});

	it("falls back to the name when orderKey is missing", () => {
		const org = [
			place("s", "Site", null),
			place("b", "Building", "s"),
			place("Floor 2", "Floor", "b"),
			place("Floor 1", "Floor", "b"),
		];
		expect(ids(defaultFloorCandidates(org))).toEqual(["Floor 1", "Floor 2"]);
	});
});

describe("floorHasBuiltMap", () => {
	const edges = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));

	it("needs at least three wall edges or placed spaces", () => {
		expect(floorHasBuiltMap(null, 0)).toBe(false);
		expect(floorHasBuiltMap({ foundation: { edges: edges(2) } }, 0)).toBe(false);
		expect(floorHasBuiltMap({ foundation: { edges: edges(3) } }, 0)).toBe(true);
		expect(floorHasBuiltMap({ foundation: null }, 1)).toBe(true);
		expect(floorHasBuiltMap({}, 0)).toBe(false);
	});
});
