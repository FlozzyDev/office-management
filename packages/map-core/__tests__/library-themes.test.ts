/**
 * Every themeable piece of the seeded library, in every finish: all of its
 * themed parts take the finish and no base grey is left on anything that is
 * not marked neutral.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OBJECT_GREY_BASE, OBJECT_THEMES } from "@app/core-domain";
import { describe, expect, it } from "vitest";
import { applyObjectTheme } from "../svg";

const SEED_DIR = join(__dirname, "..", "..", "..");

interface ManifestItem {
	id: string;
	kind: string;
	file: string;
	themeable?: boolean;
}

const manifest: ManifestItem[] = JSON.parse(
	readFileSync(join(SEED_DIR, "library", "index.json"), "utf8"),
);
const themeable = manifest.filter((item) => item.kind === "object" && item.themeable !== false);
const finishes = OBJECT_THEMES.filter((theme) => theme.id !== "grey");
const baseGreys = new Set([
	OBJECT_GREY_BASE.primary.toLowerCase(),
	OBJECT_GREY_BASE.secondary.toLowerCase(),
]);

interface Tag {
	classes: string[];
	fill?: string;
	stroke?: string;
}

function tags(svg: string): Tag[] {
	return (svg.match(/<[a-zA-Z][^>]*>/g) ?? []).map((tag) => ({
		classes: (tag.match(/\sclass="([^"]*)"/)?.[1] ?? "").split(/\s+/).filter(Boolean),
		fill: tag.match(/\sfill="([^"]*)"/)?.[1],
		stroke: tag.match(/\sstroke="([^"]*)"/)?.[1],
	}));
}

describe("library finishes", () => {
	it("covers the whole manifest", () => {
		expect(themeable.length).toBeGreaterThan(100);
		expect(finishes.length).toBeGreaterThanOrEqual(4);
	});

	it("no piece styles colour through CSS, which the recolour cannot reach", () => {
		const styled = themeable
			.filter((item) => /<style|\sstyle="/.test(readFileSync(join(SEED_DIR, item.file), "utf8")))
			.map((item) => item.id);
		expect(styled).toEqual([]);
	});

	it("a fill role is never put on a part drawn only as a stroke", () => {
		const wrong: string[] = [];
		for (const item of themeable) {
			for (const tag of tags(readFileSync(join(SEED_DIR, item.file), "utf8"))) {
				const fillRole = tag.classes.includes("themeable") || tag.classes.includes("themeable-2");
				if (fillRole && tag.stroke && (!tag.fill || tag.fill === "none")) wrong.push(item.id);
			}
		}
		expect(wrong).toEqual([]);
	});

	it.each(finishes.map((theme) => [theme.id, theme] as const))(
		"%s recolours every themed part of every piece and leaves no base grey",
		(_id, theme) => {
			const problems: string[] = [];
			for (const item of themeable) {
				const source = readFileSync(join(SEED_DIR, item.file), "utf8");
				const themed = applyObjectTheme(source, theme.id);
				if (themed === source) problems.push(`${item.id}: nothing recoloured`);
				for (const tag of tags(themed)) {
					const has = (role: string) => tag.classes.includes(role);
					if (has("themeable") && tag.fill !== theme.primary) {
						problems.push(`${item.id}: themeable fill ${tag.fill}`);
					}
					if (has("themeable-2") && tag.fill !== theme.secondary) {
						problems.push(`${item.id}: themeable-2 fill ${tag.fill}`);
					}
					if (has("themeable-2-stroke") && tag.stroke !== theme.secondary) {
						problems.push(`${item.id}: themeable-2-stroke stroke ${tag.stroke}`);
					}
					if (has("neutral")) continue;
					for (const colour of [tag.fill, tag.stroke]) {
						if (colour && baseGreys.has(colour.toLowerCase())) {
							problems.push(`${item.id}: base grey ${colour} left on [${tag.classes.join(" ")}]`);
						}
					}
				}
			}
			expect(problems).toEqual([]);
		},
	);
});
