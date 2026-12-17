/**
 * SpacePlaceholderArt — per-category placeholder illustration for the
 * space-details hero when no photo is uploaded.
 *
 * Shared frame (cream paper → faint grid → soft category-tint wash →
 * scene → accent confetti) around one hand-drawn vignette per
 * SpaceTypeCategory (scenes.tsx). Rendered at aspect-[2/1] by SpaceHero;
 * `preserveAspectRatio="slice"` lets the 380×190 canvas crop gracefully
 * at other ratios. Decorative only — `aria-hidden`, the panel title
 * carries the name.
 */

import type { SpaceTypeCategory } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ComponentType } from "react";
import { OfficeScene, ParkingScene, RoomScene, WorkspaceScene, ZoneScene } from "./scenes";

/**
 * Category accent colors — mirror the canvas section colors
 * (SPACE_TYPE_FILL_COLORS in src/lib/sections/colors.ts; workspace and
 * parking share the sage fallback there too). Exported for the panel's
 * category eyebrow text.
 */
export const SPACE_ART_ACCENTS: Record<SpaceTypeCategory, string> = {
	workspace: "#5C9069",
	spot: "#5C9069",
	room: "#5B8FA8",
	office: "#8B6BAE",
	parking: "#5C9069",
	aoi: "#DAA14A",
};

const SCENES: Record<SpaceTypeCategory, ComponentType> = {
	workspace: WorkspaceScene,
	spot: WorkspaceScene,
	room: RoomScene,
	office: OfficeScene,
	parking: ParkingScene,
	aoi: ZoneScene,
};

// Faint graph-paper grid — one line every 38px on the 380×190 canvas.
const GRID_VERTICALS = [38, 76, 114, 152, 190, 228, 266, 304, 342];
const GRID_HORIZONTALS = [38, 76, 114, 152];

interface SpacePlaceholderArtProps {
	category: SpaceTypeCategory;
	className?: string;
}

export function SpacePlaceholderArt({ category, className }: SpacePlaceholderArtProps) {
	const accent = SPACE_ART_ACCENTS[category];
	const Scene = SCENES[category];
	const washId = `space-art-wash-${category}`;

	return (
		<svg
			viewBox="0 0 380 190"
			preserveAspectRatio="xMidYMid slice"
			className={cn("w-full h-full", className)}
			aria-hidden="true"
		>
			<defs>
				<radialGradient id={washId} cx="50%" cy="85%" r="75%">
					<stop offset="0%" stopColor={accent} stopOpacity="0.14" />
					<stop offset="100%" stopColor={accent} stopOpacity="0" />
				</radialGradient>
			</defs>

			{/* paper */}
			<rect width="380" height="190" fill="#fbf8f0" />

			{/* faint grid */}
			<g stroke="#ece5d4" strokeWidth="1">
				{GRID_VERTICALS.map((x) => (
					<line key={`v${x}`} x1={x} y1="0" x2={x} y2="190" />
				))}
				{GRID_HORIZONTALS.map((y) => (
					<line key={`h${y}`} x1="0" y1={y} x2="380" y2={y} />
				))}
			</g>

			{/* category tint wash — grounds the scene */}
			<rect width="380" height="190" fill={`url(#${washId})`} />

			<Scene />

			{/* accent confetti */}
			<circle cx="30" cy="26" r="3" fill={accent} opacity="0.35" />
			<circle cx="352" cy="20" r="2.5" fill={accent} opacity="0.3" />
			<circle cx="336" cy="34" r="2" fill={accent} opacity="0.25" />
		</svg>
	);
}
