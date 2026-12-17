import type { Place } from "@/lib/api";
import { describe, expect, it } from "vitest";
import { buildHierarchy, flattenTree } from "../hierarchy";

const place = (id: string, type: Place["type"], name: string, parent?: string) =>
	({ _id: id, type, name, parent_id: parent }) as Place;

const LONG = "Research and Development Annex, Level 12";

const places = [
	place("s", "Site", "Main Site"),
	place("b1", "Building", "Supercalifragilisticexpialidocious Headquarters", "s"),
	place("b2", "Building", "Annex", "s"),
	place("f1", "Floor", LONG, "b1"),
	place("f2", "Floor", "Floor 2", "b1"),
	place("f3", "Floor", "Floor 1 - Open Office", "b2"),
];

describe("buildHierarchy card sizing", () => {
	for (const grid of [14, 20, 32]) {
		it(`keeps every name whole and no two cards overlapping at grid ${grid}`, () => {
			const nodes = flattenTree(buildHierarchy(places, grid, "Org"));
			for (const node of nodes) {
				expect(node.nameLines.join(" ")).toBe(node.place.name);
				for (const line of node.nameLines) {
					expect(line.length * node.nameFontPx * 0.6).toBeLessThanOrEqual(node.cardWidth - 20);
				}
			}
			for (const a of nodes) {
				for (const b of nodes) {
					if (a === b) continue;
					const apart =
						a.x + a.cardWidth <= b.x ||
						b.x + b.cardWidth <= a.x ||
						a.y + a.cardHeight <= b.y ||
						b.y + b.cardHeight <= a.y;
					expect(apart).toBe(true);
				}
			}
		});
	}

	it("grows a card for a long name and keeps its level one height", () => {
		const nodes = flattenTree(buildHierarchy(places, 20, "Org"));
		const long = nodes.find((n) => n.place._id === "f1");
		const short = nodes.find((n) => n.place._id === "f2");
		expect(long?.nameLines.length).toBeGreaterThan(1);
		expect(long?.cardHeight).toBeGreaterThan(long?.baseHeight ?? 0);
		expect(short?.cardHeight).toBe(long?.cardHeight);
		expect(short?.y).toBe(long?.y);
	});
});
