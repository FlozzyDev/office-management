/**
 * Section Polygon Rendering for PixiJS
 *
 * Dual-mode rendering:
 * - Normal mode: Renders from TraceSection[] via boundary_path (read-only viewer)
 *   Uses container caching to avoid destroying/recreating PIXI.Text labels on
 *   every selection or availability change.
 * - Admin mode: Renders from EditableSection[] via rings data (interactive editing)
 *   No caching — rebuilds every frame since geometry changes during editing.
 */

import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import { useSectionEditStore } from "@/features/maps/store/section-edit-store";
import { checkpointDraft } from "@/features/maps/store/map-draft-store";
import { useSelectionStore } from "@/features/maps/store/selection-store";
import type { EditableSection, SectionType } from "@app/map-core";
import {
	SECTION_VERTEX_HANDLE_RADIUS,
	calculateGeometricCentroid,
	flatPointsToVertices,
	getPolygonHeightAtX,
	getPolygonWidthAtY,
	getSectionFillColor,
	holdLabelInZone,
	polygonExtent,
	zoneLabelNameSize,
	zoneNameLines,
} from "@app/map-core";
import {
	SECTION_DASH_ALPHA,
	SECTION_DASH_GAP,
	SECTION_DASH_LENGTH,
	SECTION_DASH_WIDTH,
	SECTION_FILL_ALPHA,
	type SectionOccupancy,
	buildSectionOccupancy,
	occupancyHashToken,
} from "@app/map-core";
import * as PIXI from "pixi.js";
import { getMergeTargetVertexId } from "../../../../hooks/useSectionVertexEditing";
import type {
	SectionWithSpace,
	SpaceAvailabilityStatus,
	SpaceScheduleInfo,
} from "../../../../types";
import { AVAILABILITY_COLORS, getSectionTypeColors } from "../../../../types";
import { registerTapCandidate } from "../tap-gesture";
import { clearContainer } from "../utils/clear-container";
import type { SpacePortraitData } from "../utils/portrait-renderer";
import { parsePathToPoints, ringToPoints } from "../utils/section-geometry";
import {
	type LabelInteractionConfig,
	type SizedLabelResult,
	computeSizedLabel,
	renderLabelLines,
} from "./section-label-sizing";
import { renderSectionOccupancy } from "./section-occupancy-renderer";

let zoneLabelLayer: PIXI.RenderLayer | null = null;

/** The render layer that draws zone labels above the furniture (null on teardown). */
export function setZoneLabelLayer(layer: PIXI.RenderLayer | null): void {
	zoneLabelLayer = layer;
}

// ── Dashed edge constants (values live in @app/map-core) ───────────────────

const DASH_LENGTH = SECTION_DASH_LENGTH;
const GAP_LENGTH = SECTION_DASH_GAP;
const DASH_WIDTH = SECTION_DASH_WIDTH;
const DASH_ALPHA = SECTION_DASH_ALPHA;

// ── Module-level admin state ───────────────────────────────────────────────────

let currentAdminMode = false;
let currentSelectedSectionId: string | null = null;
let currentSelectedSpaceId: string | null = null;
let currentEditingSectionId: string | null = null;
let currentSelectedVertexIds: Set<string> = new Set();

/**
 * Update section admin state — call before rendering.
 * Handlers read these at runtime to support mode switching
 * without recreating containers.
 */
export function setSectionAdminState(
	adminMode: boolean,
	selectedId: string | null,
	editingSectionId: string | null = null,
	selectedVertexIds: Set<string> = new Set(),
	selectedSpaceId: string | null = null,
): void {
	currentAdminMode = adminMode;
	currentSelectedSectionId = selectedId;
	currentSelectedSpaceId = selectedSpaceId;
	currentEditingSectionId = editingSectionId;
	currentSelectedVertexIds = selectedVertexIds;
}

// ── Viewer mode section container cache ─────────────────────────────────────────

interface CachedSectionEntry {
	container: PIXI.Container;
	/** Hash of section geometry/label data that rarely changes */
	dataHash: string;
	/** Tracks current availability status to detect color changes */
	availabilityKey: string;
	/** Tracks the map orientation the label was rendered with */
	mapOrientation: number;
}

const sectionContainerCache = new Map<string, CachedSectionEntry>();

/**
 * Clear the viewer mode section container cache.
 * Call on unmount to free GPU memory.
 */
export function clearSectionCache(): void {
	for (const entry of sectionContainerCache.values()) {
		entry.container.destroy({ children: true });
	}
	sectionContainerCache.clear();
}

// ── Admin mode section cache ───────────────────────────────────────────────────
//
// Mirrors the viewer cache but with finer granularity: the polygon graphics
// can be redrawn in place (cheap) while the label container persists across
// renders (so the drag handler's closure state survives). Centroid-only label
// movement is a pure `position.set()` — no PIXI rebuild.

interface AdminSectionEntry {
	/** Per-section sub-container holding polygon + label as siblings */
	sectionContainer: PIXI.Container;
	/** The polygon Graphics object — reused across renders, redrawn in place */
	polygonGraphics: PIXI.Graphics;
	/** The label PIXI.Container — persists across renders unless content hash changes */
	labelContainer: PIXI.Container | null;
	/** Direct ref to the select ring inside labelContainer for visibility toggling */
	labelSelectRing: PIXI.Graphics | null;
	/** Size of the label block as drawn; a stored centre is held inside the zone with it. */
	labelBlock: { width: number; height: number } | null;
	/** Hash of label content fields. When this changes, rebuild the label container. */
	labelDataHash: string;
	/** Hash of polygon geometry + colors + selection. When this changes, redraw the polygon Graphics in place. */
	polygonGeometryHash: string;
	/** Last applied effective label position (for cheap diff before position.set) */
	lastEffectiveX: number;
	lastEffectiveY: number;
	/** Last applied map orientation (for cheap diff before re-rotating the cached label) */
	mapOrientation: number;
	/** Latest section reference — read by polygon click handlers via closure on the entry */
	currentSection: EditableSection;
	/** Latest space availability map — captured each render so the hover
	 *  handler can re-paint the polygon (with a lightened color) without
	 *  reaching back into the renderAdminModeSections scope. */
	currentSpaceAvailability: Map<string, SpaceAvailabilityStatus>;
	/** Transient hover state. Persisted on the entry so the cache-driven
	 *  redraw paths can re-apply the lightened color after a hash change
	 *  while the cursor is still inside the polygon. */
	isHovered: boolean;
}

/** How much to lighten the polygon fill on hover (0 = no change, 1 = white).
 *  Mirrors the value used by the fillers renderer so hover cues match. */
const HOVER_LIGHTEN_AMOUNT = 0.25;

/**
 * Lighten a packed RGB color toward white by `amount` ∈ [0, 1].
 * Used for hover feedback in place of alpha changes so the polygon stays
 * fully opaque on hover.
 */
function lightenHex(hex: number, amount: number): number {
	const r = (hex >> 16) & 0xff;
	const g = (hex >> 8) & 0xff;
	const b = hex & 0xff;
	const nr = Math.min(255, Math.round(r + (255 - r) * amount));
	const ng = Math.min(255, Math.round(g + (255 - g) * amount));
	const nb = Math.min(255, Math.round(b + (255 - b) * amount));
	return (nr << 16) | (ng << 8) | nb;
}

const adminSectionCache = new Map<string, AdminSectionEntry>();

/**
 * Clear the admin mode section container cache.
 * Call on unmount and when transitioning from admin to viewer mode.
 */
export function clearAdminSectionCache(): void {
	for (const entry of adminSectionCache.values()) {
		entry.sectionContainer.destroy({ children: true });
	}
	adminSectionCache.clear();
}

/**
 * Build a hash of the section data that affects label CONTENT (not position).
 * When this changes, the label PIXI.Container is destroyed and rebuilt.
 *
 * Includes the polygon's extent in coarse steps so a resize picks up new
 * font sizing, while small vertex nudges do not churn the label.
 *
 * Does NOT include raw vertex positions, the geometric centroid, or label.x/y.
 * Position changes are handled by a separate cheap path (`labelContainer.position.set`).
 */
function buildAdminLabelDataHash(
	section: EditableSection,
	bookedAllDay: boolean,
	mapOrientation: number,
): string {
	const spaceLabel = zoneNameLines(
		section.spaceLabel ?? section.name ?? "",
		section.spaceLabelLines,
	).join("\n");
	const fontSize = zoneLabelNameSize(section.label) ?? "auto";
	const override = section.label?.positionOverride ? "1" : "0";
	const extent = polygonExtent(section.rings[0] ?? []);
	const extentBucket = `${Math.round(extent.width / 8)}x${Math.round(extent.height / 8)}`;
	const bg = section.label?.hasBackground ? (section.label.backgroundColor ?? "1") : "0";
	return `${spaceLabel}|${section.spaceTypeName ?? ""}|${section.spaceTypeCategory ?? ""}|${section.spaceCapacity ?? ""}|${fontSize}|${override}|${extentBucket}|${bookedAllDay ? "1" : "0"}|${bg}|${section.labelUnderIconSize ?? ""}|${isSideways(mapOrientation) ? "s" : ""}`;
}

/** True at 90° and 270°: a zone's sides swap on screen, so its label is laid out again. */
const isSideways = (mapOrientation: number): boolean => Math.abs(mapOrientation) % 180 === 90;

/**
 * Build a hash of polygon geometry + visual state. When this changes, the
 * polygon Graphics is cleared and re-stroked in place. The label container
 * is NOT touched on a polygon-only redraw, so the drag closure state survives
 * vertex edits.
 */
function buildAdminPolygonGeometryHash(section: EditableSection, availabilityKey: string): string {
	// Hash rings as a flat coord stream. Selection isn't in the hash anymore
	// because the polygon no longer changes appearance on selection — the
	// bold ring lives in the overlay layer.
	const ringStrings: string[] = [];
	for (const ring of section.rings) {
		const coords: string[] = [];
		for (const v of ring) {
			coords.push(`${v.x.toFixed(2)},${v.y.toFixed(2)}`);
		}
		ringStrings.push(coords.join(";"));
	}
	return `${ringStrings.join("|")}|${section.fill ?? ""}|${section.sectionType}|${availabilityKey}`;
}

/**
 * Compute the effective label center for a section: the manual override if
 * set, otherwise the area-weighted geometric centroid. Falls back to vertex
 * average for degenerate polygons (handled inside `calculateGeometricCentroid`).
 */
function computeAdminLabelCenter(section: EditableSection): {
	x: number;
	y: number;
} {
	if (section.label?.positionOverride && section.label.x != null && section.label.y != null) {
		return { x: section.label.x, y: section.label.y };
	}
	const outerRing = section.rings[0];
	if (outerRing && outerRing.length >= 3) {
		const [cx, cy] = calculateGeometricCentroid(outerRing);
		return { x: cx, y: cy };
	}
	if (section.centroid) {
		return { x: section.centroid[0], y: section.centroid[1] };
	}
	return { x: 0, y: 0 };
}

/**
 * Compute fill/stroke colors and alpha for an admin-mode polygon based on
 * section type and linked space availability. Selection doesn't enter here —
 * the bold selection ring is drawn separately into the `overlay` layer (above
 * walls) by section-selection-overlay.ts, so the polygon itself doesn't swap
 * colors on selection. Single source of truth shared by
 * `drawAdminPolygonGraphics` and the create path.
 */
function computeAdminPolygonStyle(
	section: EditableSection,
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
): {
	fillColor: number;
	fillAlpha: number;
	strokeColor: number;
	strokeAlpha: number;
	strokeWidth: number;
} {
	const hexColor =
		section.fill ?? getSectionFillColor(section.sectionType, section.spaceTypeCategory);
	const fillColorNum = Number.parseInt(hexColor.replace("#", ""), 16);
	const baseAlpha = SECTION_FILL_ALPHA;

	let usedFillColor = fillColorNum;
	let usedAlpha = baseAlpha;
	if (section.sectionType === "space-area" && section.spaceId) {
		const availability = spaceAvailability.get(section.spaceId);
		if (availability) {
			const colors = AVAILABILITY_COLORS[availability];
			usedFillColor = parseRgbaToHex(colors.fill);
			usedAlpha = parseRgbaAlpha(colors.fill);
		}
	}

	return {
		fillColor: usedFillColor,
		fillAlpha: usedAlpha,
		strokeColor: usedFillColor,
		strokeAlpha: DASH_ALPHA,
		strokeWidth: DASH_WIDTH,
	};
}

/**
 * Clear and re-stroke the admin polygon Graphics in place. Mirrors the
 * viewer's `redrawSectionGraphics` pattern but reads from EditableSection
 * rings rather than a parsed boundary path.
 *
 * The Graphics object's event handlers are NOT touched — they read the
 * latest section data via the cache entry's `currentSection` ref.
 */
function drawAdminPolygonGraphics(
	graphics: PIXI.Graphics,
	section: EditableSection,
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	isHovered = false,
): void {
	graphics.clear();

	const outerRing = section.rings[0];
	if (!outerRing || outerRing.length < 3) return;

	const style = computeAdminPolygonStyle(section, spaceAvailability);
	// Hover affordance: lighten the fill + stroke color (alpha stays put).
	const fillColor = isHovered ? lightenHex(style.fillColor, HOVER_LIGHTEN_AMOUNT) : style.fillColor;
	const strokeColor = isHovered
		? lightenHex(style.strokeColor, HOVER_LIGHTEN_AMOUNT)
		: style.strokeColor;

	const outerPoints = ringToPoints(outerRing);
	graphics.poly(outerPoints);
	graphics.fill({ color: fillColor, alpha: style.fillAlpha });

	// Holes (subtract from visual via white "punch")
	for (let i = 1; i < section.rings.length; i++) {
		const holeRing = section.rings[i];
		if (holeRing.length >= 3) {
			const holePoints = ringToPoints(holeRing);
			graphics.poly(holePoints);
			graphics.fill({ color: 0xffffff, alpha: 1 });
		}
	}

	drawDashedPolygon(graphics, outerPoints, DASH_LENGTH, GAP_LENGTH);
	graphics.stroke({
		color: strokeColor,
		width: style.strokeWidth,
		alpha: style.strokeAlpha,
	});
}

/**
 * Build a fresh interactive label container for an admin-mode section using
 * the simplified centroid path. Returns the new container (detached, ready
 * to be added to its parent) along with a direct ref to the select ring so
 * the cache update path can toggle visibility without walking children.
 *
 * Returns null if the section has no label text or polygon is degenerate.
 */
function buildAdminLabelContainer(
	section: EditableSection,
	centerX: number,
	centerY: number,
	mapOrientation: number,
	spaceAvailability: Map<string, SpaceAvailabilityStatus> | undefined,
	statusLine: string | undefined,
): {
	container: PIXI.Container;
	selectRing: PIXI.Graphics | null;
	block: { width: number; height: number };
} | null {
	const labelText = section.spaceLabel ?? section.name;
	if (!labelText) return null;

	const isNotReservable =
		section.spaceTypeCategory === "aoi" ||
		(section.spaceId && spaceAvailability?.get(section.spaceId) === "not_reservable");

	const interaction: LabelInteractionConfig = {
		sectionId: section.id,
		onSelect: (id) => {
			// Clicking a label is treated the same as clicking the polygon: the
			// linked Space becomes the active selection. Arm this label for drag
			// so the second click + hold starts a reposition gesture. select()
			// clears labelSelectedSectionId, so the arm-step has to come after.
			const store = useSelectionStore.getState();
			if (section.spaceId) {
				store.select({
					type: "entities",
					ids: [section.spaceId],
					itemType: "space",
				});
			}
			store.setLabelSelectedSection(id);
		},
		onDragEnd: (id, x, y) => {
			checkpointDraft();
			useSectionEditStore.getState().updateSectionLabel(id, {
				x,
				y,
				positionOverride: true,
			});
		},
	};

	// renderLabelLines adds the label container to a parent. Use a temporary
	// holder so we can detach it and return it for the caller to re-parent.
	const tempHolder = new PIXI.Container();

	const result = computeSizedLabel({
		name: labelText,
		nameLines: zoneNameLines(labelText, section.spaceLabelLines),
		typeName: section.spaceTypeName,
		capacity: isNotReservable ? undefined : section.spaceCapacity,
		statusLine,
		vertices: section.rings[0] ?? [],
		centerX,
		centerY,
		underIconSize: section.labelUnderIconSize,
		nameFontSize: zoneLabelNameSize(section.label),
		orientation: mapOrientation,
	});
	if (!result) {
		tempHolder.destroy({ children: true });
		return null;
	}
	renderLabelLines(
		tempHolder,
		result,
		centerX,
		centerY,
		mapOrientation,
		interaction,
		section.label?.hasBackground ? { color: section.label.backgroundColor } : undefined,
	);

	const labelContainer = tempHolder.children[0] as PIXI.Container | undefined;
	if (!labelContainer) {
		tempHolder.destroy({ children: true });
		return null;
	}
	tempHolder.removeChild(labelContainer);
	tempHolder.destroy({ children: true });

	const selectRing =
		(labelContainer.children.find((c) => c.label === "labelSelectRing") as
			| PIXI.Graphics
			| undefined) ?? null;

	return {
		container: labelContainer,
		selectRing,
		block: { width: result.width, height: result.height },
	};
}

/**
 * Attach admin-mode polygon click/hover handlers that read the LATEST section
 * data from the cache entry's `currentSection` ref. This means we can update
 * the section data on each render (e.g., spaceId changed) without reattaching
 * handlers — the closure resolves the section at click time.
 */
function attachAdminEntryHandlers(
	graphics: PIXI.Graphics,
	entry: AdminSectionEntry,
	onSelect: (sectionId: string | null, linkedSpaceId: string | null) => void,
): void {
	graphics.on("pointerdown", () => {
		if (useAdminCanvasStore.getState().layerLocked.areas) return;
		const s = entry.currentSection;
		onSelect(s.id, s.spaceId ?? null);
	});
	graphics.on("pointerover", () => {
		if (useAdminCanvasStore.getState().layerLocked.areas) return;
		if (entry.isHovered) return;
		entry.isHovered = true;
		drawAdminPolygonGraphics(graphics, entry.currentSection, entry.currentSpaceAvailability, true);
	});
	graphics.on("pointerout", () => {
		if (useAdminCanvasStore.getState().layerLocked.areas) return;
		if (!entry.isHovered) return;
		entry.isHovered = false;
		drawAdminPolygonGraphics(graphics, entry.currentSection, entry.currentSpaceAvailability, false);
	});
}

/**
 * Update label rotation in a cached section container when map orientation changes.
 * Finds the label container child and applies the new counter-rotation.
 */
function updateSectionLabelRotation(
	sectionContainer: PIXI.Container,
	mapOrientation: number,
): void {
	for (const child of sectionContainer.children) {
		// The occupancy container may have no Text child (portrait-only), so
		// match it explicitly rather than via the has-Text heuristic below.
		if (child.label === "sectionOccupancy") {
			child.rotation = -(mapOrientation * Math.PI) / 180;
			continue;
		}
		if (child instanceof PIXI.Container && child.label !== "sectionGraphics") {
			// Label containers are PIXI.Containers (not Graphics) that aren't the sectionGraphics
			// They contain PIXI.Text children
			const hasTextChild = (child as PIXI.Container).children.some((c) => c instanceof PIXI.Text);
			if (hasTextChild) {
				child.rotation = -(mapOrientation * Math.PI) / 180;
			}
		}
	}
}

/**
 * Build a hash string for section data that affects geometry and labels.
 * When this changes, the container must be fully rebuilt.
 */
function buildSectionDataHash(
	section: SectionWithSpace,
	bookedAllDay: boolean,
	occupancyToken: string,
	mapOrientation: number,
): string {
	const spaceLabel = zoneNameLines(
		section.space?.label ?? section.name ?? "",
		section.space?.label_lines,
	).join("\n");
	const fontSize = zoneLabelNameSize(section.label) ?? "auto";
	const labelX = section.label?.x ?? "";
	const labelY = section.label?.y ?? "";
	const override = section.label?.positionOverride ? "1" : "0";
	const bg = section.label?.hasBackground ? (section.label.backgroundColor ?? "1") : "0";
	return `${section.type}|${section.boundary_path ?? ""}|${section.space_type_name ?? ""}|${spaceLabel}|${section.space_capacity ?? ""}|${section.linked_space_id ?? ""}|${fontSize}|${labelX}|${labelY}|${override}|${bookedAllDay ? "1" : "0"}|${bg}|${occupancyToken}|${section.labelUnderIconSize ?? ""}|${section.space_type_category ?? ""}|${section.space?.is_reservable ?? ""}|${mapOrientation}`;
}

/**
 * Build a key representing the current availability state for a section.
 */
function buildAvailabilityKey(
	section: SectionWithSpace,
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
): string {
	if ((section.type as SectionType) === "space-area" && section.linked_space_id) {
		return spaceAvailability.get(section.linked_space_id) ?? "none";
	}
	return "none";
}

/**
 * Redraw the Graphics object within a cached section container.
 * This redraws fill and stroke without touching the label PIXI.Text objects.
 */
function redrawSectionGraphics(
	sectionContainer: PIXI.Container,
	section: SectionWithSpace,
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
): void {
	// Find the tagged graphics child
	const graphics = sectionContainer.children.find((c) => c.label === "sectionGraphics") as
		| PIXI.Graphics
		| undefined;
	if (!graphics) return;

	const sectionType = section.type as SectionType;
	const isSpaceSection = sectionType === "space-area";

	// Get base colors from type
	const baseColors = getSectionTypeColors(sectionType, section.space_type_category);

	// For Space Section Visuals, use availability colors if available
	let colors = baseColors;
	if (isSpaceSection && section.linked_space_id) {
		const availability = spaceAvailability.get(section.linked_space_id);
		if (availability) {
			colors = AVAILABILITY_COLORS[availability];
		}
	}

	const fillColor = parseRgbaToHex(colors.fill);
	const fillAlpha = parseRgbaAlpha(colors.fill);

	// Preserve any in-flight hover state stashed on the Graphics by the
	// viewer-mode pointerover handler — otherwise an availability flip mid-hover
	// would snap the polygon back to its base color.
	const flaggable = graphics as PIXI.Graphics & { _isHovered?: boolean };
	const effectiveFill = flaggable._isHovered
		? lightenHex(fillColor, HOVER_LIGHTEN_AMOUNT)
		: fillColor;

	// Clear and redraw the graphics. Selection is no longer rendered here —
	// the bold selection ring lives in the `overlay` layer (above walls),
	// driven by section-selection-overlay.ts. The polygon keeps its
	// availability colors regardless of selection state.
	graphics.clear();

	if (section.boundary_path) {
		const points = parsePathToPoints(section.boundary_path);
		if (points.length > 0) {
			graphics.poly(points);
			graphics.fill({ color: effectiveFill, alpha: fillAlpha });

			drawDashedPolygon(graphics, points, DASH_LENGTH, GAP_LENGTH);
			graphics.stroke({
				color: effectiveFill,
				width: DASH_WIDTH,
				alpha: DASH_ALPHA,
			});
		}
	}
}

/**
 * Create a new section container with Graphics + label for viewer mode.
 */
function createViewerSectionContainer(
	section: SectionWithSpace,
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	onSelect: (sectionId: string | null, linkedSpaceId: string | null) => void,
	onHoverSpace: (spaceId: string | null, mousePosition: { x: number; y: number } | null) => void,
	mapOrientation: number,
	statusLine: string | undefined,
	occupancy: SectionOccupancy | null,
	titleLine: string | undefined,
): PIXI.Container {
	const sectionContainer = new PIXI.Container();
	sectionContainer.label = `section_${section.section_id}`;
	sectionContainer.eventMode = "passive"; // Not interactive itself, but children can be

	const sectionType = section.type as SectionType;
	const isSpaceSection = sectionType === "space-area";

	// Get colors. Selection is no longer rendered here — the bold ring lives
	// in the `overlay` layer (above walls), so the polygon keeps its
	// availability colors regardless of selection.
	const baseColors = getSectionTypeColors(sectionType, section.space_type_category);
	let colors = baseColors;
	if (isSpaceSection && section.linked_space_id) {
		const availability = spaceAvailability.get(section.linked_space_id);
		if (availability) {
			colors = AVAILABILITY_COLORS[availability];
		}
	}

	const fillColor = parseRgbaToHex(colors.fill);
	const fillAlpha = parseRgbaAlpha(colors.fill);

	// Create the graphics object
	const graphics = new PIXI.Graphics();
	graphics.label = "sectionGraphics";

	if (section.boundary_path) {
		const points = parsePathToPoints(section.boundary_path);
		if (points.length > 0) {
			// Hover affordance: lighten the fill + stroke rather than dropping
			// alpha, so the polygon stays fully opaque at all times. Both the
			// initial paint and the availability-driven redraw (further down
			// in `redrawSectionGraphics`) read the same hovered flag stored
			// on the Graphics object.
			const paintViewerPolygon = (isHovered: boolean) => {
				graphics.clear();
				const fc = isHovered ? lightenHex(fillColor, HOVER_LIGHTEN_AMOUNT) : fillColor;
				const sc = isHovered ? lightenHex(fillColor, HOVER_LIGHTEN_AMOUNT) : fillColor;
				graphics.poly(points);
				graphics.fill({ color: fc, alpha: fillAlpha });
				drawDashedPolygon(graphics, points, DASH_LENGTH, GAP_LENGTH);
				graphics.stroke({ color: sc, width: DASH_WIDTH, alpha: DASH_ALPHA });
			};
			paintViewerPolygon(false);

			// Enable interaction on the graphics
			graphics.eventMode = "static";
			graphics.cursor = "pointer";

			graphics.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
				if (e.pointerType === "touch") {
					// Touch defers to a clean tap — pans starting on the area
					// polygon must not open its panel (tap-gesture.ts)
					registerTapCandidate(() => onSelect(section.section_id, section.linked_space_id ?? null));
					return;
				}
				onSelect(section.section_id, section.linked_space_id ?? null);
			});

			const spaceIdForHover = section.linked_space_id ?? null;
			const flaggable = graphics as PIXI.Graphics & { _isHovered?: boolean };
			graphics.on("pointerover", (e: PIXI.FederatedPointerEvent) => {
				if (!flaggable._isHovered) {
					flaggable._isHovered = true;
					paintViewerPolygon(true);
				}
				if (spaceIdForHover) {
					onHoverSpace(spaceIdForHover, { x: e.globalX, y: e.globalY });
				}
			});
			graphics.on("pointermove", (e: PIXI.FederatedPointerEvent) => {
				if (spaceIdForHover) {
					onHoverSpace(spaceIdForHover, { x: e.globalX, y: e.globalY });
				}
			});
			graphics.on("pointerout", () => {
				if (flaggable._isHovered) {
					flaggable._isHovered = false;
					paintViewerPolygon(false);
				}
				if (spaceIdForHover) {
					onHoverSpace(null, null);
				}
			});
		}
	}

	sectionContainer.addChild(graphics);

	// Add label — up to 3 lines: space type name, space label, capacity.
	//
	// Both viewer and admin modes share the same label pipeline now:
	//   1. Parse polygon vertices once.
	//   2. Compute the area-weighted geometric centroid (calculateGeometricCentroid).
	//      This is the same function admin mode uses (sections.ts:208) so a label
	//      placed without a manual override renders at the EXACT SAME pixel in
	//      both modes — no drift between viewer and edit mode.
	//   3. Build raw lines (type / label / capacity) — same as admin mode.
	//   4. Hand off to computeSizedLabel + renderLabelLines.
	//   5. If the section has a manual positionOverride, swap labelCenter to it.
	const spaceLabel = section.space?.label ?? section.name;
	if (section.boundary_path) {
		const flatPoints = parsePathToPoints(section.boundary_path);
		const vertices = flatPointsToVertices(flatPoints);

		if (vertices.length > 0) {
			// calculateGeometricCentroid handles degenerate polygons internally
			// (falls back to vertex average for < 3 vertices or zero signed area).
			const [centerX, centerY] = calculateGeometricCentroid(vertices);

			// Anchor + text-block height for the occupancy visual (portrait /
			// avatar row) rendered above the label. Updated by the label branch
			// below when a label actually renders (override-aware).
			let occupancyAnchor = { x: centerX, y: centerY };
			let labelTotalHeight = 0;

			if (spaceLabel) {
				const showCapacity =
					section.space?.is_reservable !== false && section.space_type_category !== "aoi";

				const applyOverride = (target: SizedLabelResult) => {
					if (
						section.label?.positionOverride &&
						section.label.x != null &&
						section.label.y != null
					) {
						target.labelCenter = holdLabelInZone(
							{ x: section.label.x, y: section.label.y },
							target,
							vertices,
							mapOrientation,
						);
					}
				};

				const captureOccupancyAnchor = (target: SizedLabelResult) => {
					occupancyAnchor = target.labelCenter ?? { x: centerX, y: centerY };
					labelTotalHeight =
						target.lines.reduce((sum, l) => sum + l.fontSize, 0) +
						Math.max(0, target.lines.length - 1) * target.lineGap;
				};

				const result = computeSizedLabel({
					name: spaceLabel,
					nameLines: zoneNameLines(spaceLabel, section.space?.label_lines),
					typeName: section.space_type_name,
					capacity: showCapacity ? section.space_capacity : undefined,
					statusLine,
					titleLine,
					vertices,
					centerX,
					centerY,
					underIconSize: section.labelUnderIconSize,
					nameFontSize: zoneLabelNameSize(section.label),
					orientation: mapOrientation,
				});
				if (result) {
					applyOverride(result);
					captureOccupancyAnchor(result);
					renderLabelLines(
						sectionContainer,
						result,
						centerX,
						centerY,
						mapOrientation,
						undefined,
						section.label?.hasBackground ? { color: section.label.backgroundColor } : undefined,
					);
				}
			}

			// Occupancy visual — portrait node or meeting avatar row, above the
			// label text block. Inert (eventMode "none"), so polygon click/hover
			// behavior is untouched.
			if (occupancy && vertices.length >= 3) {
				const usableWidth =
					(isSideways(mapOrientation)
						? getPolygonHeightAtX(vertices, occupancyAnchor.x)
						: getPolygonWidthAtY(vertices, occupancyAnchor.y)) * 0.85;
				renderSectionOccupancy(
					sectionContainer,
					occupancy,
					occupancyAnchor,
					labelTotalHeight,
					mapOrientation,
					usableWidth,
				);
			}
		}
	}

	return sectionContainer;
}

// ── Main render function ───────────────────────────────────────────────────────

/**
 * Render all sections as PixiJS Graphics.
 *
 * In admin mode, renders from editableSections (rings data) with all types interactive.
 * In normal mode, renders from SectionWithSpace[] via boundary_path.
 *
 * `sectionEditLayer` is the dedicated top-of-stack container for vertex handles of
 * the currently-edited section. Always cleared each frame so stale handles never
 * persist after exit-edit-mode or section switches. When provided, vertex handles
 * are rendered into this layer instead of the section polygon container so walls,
 * doors, icons, and fill sections cannot occlude them.
 */
export function renderSections(
	container: PIXI.Container,
	sections: SectionWithSpace[],
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	spaceScheduleInfo: Map<string, SpaceScheduleInfo>,
	spacePortraitData: Map<string, SpacePortraitData>,
	selectedSectionId: string | null,
	selectedSpaceId: string | null,
	onSelect: (sectionId: string | null, linkedSpaceId: string | null) => void,
	onHoverSpace: (spaceId: string | null, mousePosition: { x: number; y: number } | null) => void,
	mapOrientation = 0,
	foundationStrokeColor = "#000000",
	editableSections?: EditableSection[],
	sectionEditLayer?: PIXI.Container,
): void {
	// Always clear the dedicated vertex-handle layer at the top of each frame.
	// This ensures stale handles disappear when the user exits edit mode or
	// switches sections, since renderSectionVertices() is only called when
	// actively editing.
	if (sectionEditLayer) {
		clearContainer(sectionEditLayer);
	}

	if (currentAdminMode && editableSections) {
		// Mode transition: when entering admin mode, the viewer cache must be
		// cleared because its sub-containers were under `container` and will be
		// orphaned by the admin cache taking over.
		if (sectionContainerCache.size > 0) {
			clearSectionCache();
			// Also clear any remaining direct children of `container` left over
			// from the viewer pass (the viewer cache was already destroyed; this
			clearContainer(container);
		}

		renderAdminModeSections(
			container,
			editableSections,
			spaceAvailability,
			spaceScheduleInfo,
			onSelect,
			mapOrientation,
			foundationStrokeColor,
			sectionEditLayer,
		);
	} else {
		// Mode transition: when entering viewer mode, the admin cache must be
		// cleared because its sub-containers will be replaced by viewer ones.
		if (adminSectionCache.size > 0) {
			clearAdminSectionCache();
			clearContainer(container);
		}

		// Viewer mode: use cached containers
		renderViewerModeSections(
			container,
			sections,
			spaceAvailability,
			spaceScheduleInfo,
			spacePortraitData,
			selectedSectionId,
			selectedSpaceId,
			onSelect,
			onHoverSpace,
			mapOrientation,
			foundationStrokeColor,
		);
	}

	if (zoneLabelLayer) syncZoneLabelLayer(container, zoneLabelLayer);
}

const ZONE_LABEL_NAMES = new Set(["zoneLabel", "interactiveLabel", "sectionOccupancy"]);

/**
 * Keep the zone-label render layer holding exactly the labels (and the
 * occupancy visuals above them) of the sections now in `sectionsLayer`.
 */
function syncZoneLabelLayer(sectionsLayer: PIXI.Container, layer: PIXI.RenderLayer): void {
	for (const attached of [...layer.renderLayerChildren]) {
		if (attached.destroyed || attached.parent?.parent !== sectionsLayer) layer.detach(attached);
	}
	for (const sectionContainer of sectionsLayer.children) {
		for (const child of sectionContainer.children) {
			if (ZONE_LABEL_NAMES.has(child.label)) layer.attach(child);
		}
	}
}

// ── Admin mode rendering (from EditableSection rings) ──────────────────────────

function renderAdminModeSections(
	container: PIXI.Container,
	editableSections: EditableSection[],
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	spaceScheduleInfo: Map<string, SpaceScheduleInfo>,
	onSelect: (sectionId: string | null, linkedSpaceId: string | null) => void,
	mapOrientation: number,
	_foundationStrokeColor: string,
	sectionEditLayer?: PIXI.Container,
): void {
	// Wall-filler sections render in the dedicated `fillers` layer (renderers/fillers.ts)
	// — exclude them here so they don't draw twice with a space-area style.
	const renderable = editableSections.filter(
		(s) => s.sectionType !== "wall-filler" && s.rings[0] && s.rings[0].length >= 3,
	);

	// ── Cleanup pass: destroy cache entries for sections that no longer exist ──
	const liveIds = new Set(renderable.map((s) => s.id));
	for (const [id, entry] of adminSectionCache) {
		if (!liveIds.has(id)) {
			entry.sectionContainer.destroy({ children: true });
			adminSectionCache.delete(id);
		}
	}

	// ── Z-order: unselected first, selected last (so selection sits on top) ──
	const unselected = renderable.filter(
		(s) =>
			currentSelectedSectionId !== s.id && !(s.spaceId && s.spaceId === currentSelectedSpaceId),
	);
	const selected = renderable.filter(
		(s) =>
			currentSelectedSectionId === s.id || (!!s.spaceId && s.spaceId === currentSelectedSpaceId),
	);
	const ordered = [...unselected, ...selected];

	// ── Read selection state once for ring visibility update below ──
	const selectionStore = useSelectionStore.getState();
	const labelSelectedSectionId = selectionStore.labelSelectedSectionId;

	// ── Build/update pass ──
	// Note: section-level `isSelected` is not computed here — selection is
	// communicated entirely by the overlay layer (section-selection-overlay.ts),
	// and z-ordering is handled above by the unselected/selected split.
	for (const section of ordered) {
		const availabilityKey =
			section.sectionType === "space-area" && section.spaceId
				? (spaceAvailability.get(section.spaceId) ?? "none")
				: "none";

		const bookedAllDay =
			section.sectionType === "space-area" && section.spaceId
				? (spaceScheduleInfo.get(section.spaceId)?.bookedAllDay ?? false)
				: false;
		const statusLine = bookedAllDay ? "Booked all day" : undefined;

		const polygonGeometryHash = buildAdminPolygonGeometryHash(section, availabilityKey);
		const labelDataHash = buildAdminLabelDataHash(section, bookedAllDay, mapOrientation);
		let entry = adminSectionCache.get(section.id);
		// A stored label centre is held inside the zone while the map is turned;
		// that needs the size of the label block, known once it is built.
		const storedCenter = computeAdminLabelCenter(section);
		const placeLabel = (block: { width: number; height: number } | null | undefined) =>
			block && section.label?.positionOverride
				? holdLabelInZone(storedCenter, block, section.rings[0] ?? [], mapOrientation)
				: storedCenter;
		let effectiveCenter = placeLabel(entry?.labelBlock);

		if (!entry) {
			// ── Create new entry from scratch ──
			const sectionContainer = new PIXI.Container();
			sectionContainer.label = `admin-section_${section.id}`;
			sectionContainer.eventMode = "passive";

			const polygonGraphics = new PIXI.Graphics();
			polygonGraphics.label = "sectionGraphics";
			polygonGraphics.eventMode = "static";
			polygonGraphics.cursor = "pointer";
			drawAdminPolygonGraphics(polygonGraphics, section, spaceAvailability);
			sectionContainer.addChild(polygonGraphics);

			const labelBuild = buildAdminLabelContainer(
				section,
				storedCenter.x,
				storedCenter.y,
				mapOrientation,
				spaceAvailability,
				statusLine,
			);
			if (labelBuild) {
				effectiveCenter = placeLabel(labelBuild.block);
				labelBuild.container.position.set(effectiveCenter.x, effectiveCenter.y);
				sectionContainer.addChild(labelBuild.container);
			}

			entry = {
				sectionContainer,
				polygonGraphics,
				labelContainer: labelBuild?.container ?? null,
				labelSelectRing: labelBuild?.selectRing ?? null,
				labelBlock: labelBuild?.block ?? null,
				labelDataHash,
				polygonGeometryHash,
				lastEffectiveX: effectiveCenter.x,
				lastEffectiveY: effectiveCenter.y,
				mapOrientation,
				currentSection: section,
				currentSpaceAvailability: spaceAvailability,
				isHovered: false,
			};
			attachAdminEntryHandlers(polygonGraphics, entry, onSelect);
			adminSectionCache.set(section.id, entry);
		} else {
			// ── Update existing entry in place ──
			entry.currentSection = section;
			// Keep the availability reference fresh so the hover handler
			// repaints with the right base color even after a re-render.
			entry.currentSpaceAvailability = spaceAvailability;

			// Polygon: redraw in place if geometry/colors changed (selection no
			// longer affects polygon styling — see overlay layer).
			// `graphics.clear()` + re-stroke is cheap and preserves event handlers.
			// Preserve hover state across the redraw so a mid-hover availability
			// change doesn't snap back to the base color.
			if (entry.polygonGeometryHash !== polygonGeometryHash) {
				drawAdminPolygonGraphics(
					entry.polygonGraphics,
					section,
					spaceAvailability,
					entry.isHovered,
				);
				entry.polygonGeometryHash = polygonGeometryHash;
			}

			// Label content: rebuild only when content actually changed.
			if (entry.labelDataHash !== labelDataHash) {
				if (entry.labelContainer) {
					entry.sectionContainer.removeChild(entry.labelContainer);
					entry.labelContainer.destroy({ children: true });
					entry.labelContainer = null;
					entry.labelSelectRing = null;
				}
				const labelBuild = buildAdminLabelContainer(
					section,
					storedCenter.x,
					storedCenter.y,
					mapOrientation,
					spaceAvailability,
					statusLine,
				);
				entry.labelBlock = labelBuild?.block ?? null;
				if (labelBuild) {
					effectiveCenter = placeLabel(labelBuild.block);
					labelBuild.container.position.set(effectiveCenter.x, effectiveCenter.y);
					entry.sectionContainer.addChild(labelBuild.container);
					entry.labelContainer = labelBuild.container;
					entry.labelSelectRing = labelBuild.selectRing;
				}
				entry.labelDataHash = labelDataHash;
				entry.lastEffectiveX = effectiveCenter.x;
				entry.lastEffectiveY = effectiveCenter.y;
				// A fresh label container was just built with the current
				// orientation baked in — record it so the rotation-only branch
				// below is a no-op until the orientation actually changes.
				entry.mapOrientation = mapOrientation;
			} else if (entry.labelContainer) {
				// Label content unchanged. Update position only if it actually moved
				// AND the user is not currently dragging this label. This is the cheap
				// path that preserves the drag closure state across vertex edits.
				const draggable = entry.labelContainer as PIXI.Container & {
					__isDragging?: boolean;
				};
				if (
					!draggable.__isDragging &&
					(entry.lastEffectiveX !== effectiveCenter.x || entry.lastEffectiveY !== effectiveCenter.y)
				) {
					entry.labelContainer.position.set(effectiveCenter.x, effectiveCenter.y);
					entry.lastEffectiveX = effectiveCenter.x;
					entry.lastEffectiveY = effectiveCenter.y;
				}
			}

			// Cheap rotation-only update — runs whether or not the label
			// content changed. When the user clicks Rotate Left/Right in the
			// MAP → Upload panel, mapOrientation flips by 90° but neither
			// the polygon hash nor the label hash changes, so without this
			// branch the cached label container would keep its old
			// counter-rotation until edit-mode exit + re-entry rebuilds the
			// cache from scratch.
			if (entry.labelContainer && entry.mapOrientation !== mapOrientation) {
				updateSectionLabelRotation(entry.sectionContainer, mapOrientation);
				entry.mapOrientation = mapOrientation;
			}
		}

		// Re-evaluate label selection state from the selection store on every
		// render. Two effects:
		//   1) Toggle the visible select ring on the label.
		//   2) Write `__isSelectedLabel` onto the label container — the click
		//      handler reads this directly to decide first-click-vs-drag, which
		//      avoids any closure or store-read race conditions across renders.
		const isThisLabelSelected = labelSelectedSectionId === section.id;
		if (entry.labelSelectRing) {
			entry.labelSelectRing.visible = isThisLabelSelected;
		}
		if (entry.labelContainer) {
			(
				entry.labelContainer as PIXI.Container & {
					__isSelectedLabel?: boolean;
				}
			).__isSelectedLabel = isThisLabelSelected;
		}

		// Re-add to maintain z-order — re-adding moves the child to the end of
		// the parent's children list, so iterating in [unselected, selected] order
		// puts the selected section on top each render.
		container.addChild(entry.sectionContainer);
	}

	// ── Vertex handles for the editing section live in the dedicated top layer ──
	if (currentEditingSectionId) {
		const editingSection = editableSections.find((s) => s.id === currentEditingSectionId);
		if (editingSection) {
			renderSectionVertices(sectionEditLayer ?? container, editingSection, {
				selectedVertexIds: currentSelectedVertexIds,
				mergeTargetVertexId: getMergeTargetVertexId(),
			});
		}
	}
}

// ── Viewer mode rendering (cached, boundary_path based) ─────────────────────────

function renderViewerModeSections(
	container: PIXI.Container,
	sections: SectionWithSpace[],
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	spaceScheduleInfo: Map<string, SpaceScheduleInfo>,
	spacePortraitData: Map<string, SpacePortraitData>,
	_selectedSectionId: string | null,
	_selectedSpaceId: string | null,
	onSelect: (sectionId: string | null, linkedSpaceId: string | null) => void,
	onHoverSpace: (spaceId: string | null, mousePosition: { x: number; y: number } | null) => void,
	mapOrientation: number,
	_foundationStrokeColor: string,
): void {
	// Sections in the sections layer are space-area only — must have a linked Space
	// to render. Wall-filler sections live in the dedicated fillers layer.
	const interactiveSections = sections.filter(
		(s) => s.type !== "wall-filler" && !!s.linked_space_id,
	);

	// Track which section IDs are still present
	const currentSectionIds = new Set(interactiveSections.map((s) => s.section_id));

	// Remove cached containers for sections that no longer exist
	for (const [id, entry] of sectionContainerCache) {
		if (!currentSectionIds.has(id)) {
			container.removeChild(entry.container);
			entry.container.destroy({ children: true });
			sectionContainerCache.delete(id);
		}
	}

	// Detach all cached containers from the parent so we can re-add in z-order
	for (const entry of sectionContainerCache.values()) {
		if (entry.container.parent === container) {
			container.removeChild(entry.container);
		}
	}

	// Also destroy any non-cached children left in the container (shouldn't happen, but safety)
	for (const child of [...container.children]) {
		child.destroy({ children: true });
	}
	container.removeChildren();

	// Process sections and add to container in order. Selection no longer
	// affects the polygon's own rendering — the bold ring lives in the
	// overlay layer (above walls). We just track availability for the fill,
	// orientation for the label, and the data hash for full rebuilds.
	for (const section of interactiveSections) {
		const scheduleInfo = section.linked_space_id
			? spaceScheduleInfo.get(section.linked_space_id)
			: undefined;
		const bookedAllDay = scheduleInfo?.bookedAllDay ?? false;
		const statusLine = bookedAllDay ? "Booked all day" : undefined;

		const occupancy = buildSectionOccupancy(
			section,
			scheduleInfo,
			section.linked_space_id ? spacePortraitData.get(section.linked_space_id) : undefined,
		);
		const titleLine = occupancy?.kind === "meeting" ? occupancy.title : undefined;

		const dataHash = buildSectionDataHash(
			section,
			bookedAllDay,
			occupancyHashToken(occupancy),
			mapOrientation,
		);
		const availabilityKey = buildAvailabilityKey(section, spaceAvailability);
		const cached = sectionContainerCache.get(section.section_id);

		if (cached && cached.dataHash === dataHash) {
			// Geometry and label data unchanged — redraw only when availability
			// flipped (changes the fill color).
			if (cached.availabilityKey !== availabilityKey) {
				redrawSectionGraphics(cached.container, section, spaceAvailability);
				cached.availabilityKey = availabilityKey;
			}
			// Update label rotation if map orientation changed
			if (cached.mapOrientation !== mapOrientation) {
				updateSectionLabelRotation(cached.container, mapOrientation);
				cached.mapOrientation = mapOrientation;
			}
			// Re-add the cached container (preserves label PIXI.Text objects)
			container.addChild(cached.container);
		} else {
			// Data changed or no cache — create new container
			if (cached) {
				cached.container.destroy({ children: true });
				sectionContainerCache.delete(section.section_id);
			}

			const sectionContainer = createViewerSectionContainer(
				section,
				spaceAvailability,
				onSelect,
				onHoverSpace,
				mapOrientation,
				statusLine,
				occupancy,
				titleLine,
			);

			container.addChild(sectionContainer);

			sectionContainerCache.set(section.section_id, {
				container: sectionContainer,
				dataHash,
				availabilityKey,
				mapOrientation,
			});
		}
	}
}

// ── Utility functions ──────────────────────────────────────────────────────────

/**
 * Draw a dashed polygon outline using moveTo/lineTo segments.
 * PixiJS Graphics doesn't support native dash arrays, so we manually
 * iterate each edge and alternate between dash and gap segments.
 */
function drawDashedPolygon(
	graphics: PIXI.Graphics,
	points: number[],
	dashLength: number,
	gapLength: number,
): void {
	const vertexCount = points.length / 2;
	if (vertexCount < 2) return;

	for (let i = 0; i < vertexCount; i++) {
		const x1 = points[i * 2];
		const y1 = points[i * 2 + 1];
		const nextIdx = (i + 1) % vertexCount;
		const x2 = points[nextIdx * 2];
		const y2 = points[nextIdx * 2 + 1];

		const dx = x2 - x1;
		const dy = y2 - y1;
		const len = Math.sqrt(dx * dx + dy * dy);
		if (len === 0) continue;

		const ux = dx / len;
		const uy = dy / len;

		let pos = 0;
		let drawing = true;

		while (pos < len) {
			const segEnd = Math.min(pos + (drawing ? dashLength : gapLength), len);

			if (drawing) {
				graphics.moveTo(x1 + ux * pos, y1 + uy * pos);
				graphics.lineTo(x1 + ux * segEnd, y1 + uy * segEnd);
			}

			pos = segEnd;
			drawing = !drawing;
		}
	}
}

/**
 * Parse RGBA color string to hex number
 * Example: "rgba(92, 144, 105, 0.3)" -> 0x5c9069
 */
function parseRgbaToHex(rgba: string): number {
	const match = rgba.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+)?\s*\)/);
	if (!match) return 0xd6d3cc;

	const r = Number.parseInt(match[1], 10);
	const g = Number.parseInt(match[2], 10);
	const b = Number.parseInt(match[3], 10);

	return (r << 16) | (g << 8) | b;
}

/**
 * Parse RGBA color string to get alpha value
 * Example: "rgba(234, 179, 8, 0.3)" -> 0.3
 */
function parseRgbaAlpha(rgba: string): number {
	const match = rgba.match(/rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/);
	if (!match) return 1;
	return Number.parseFloat(match[1]);
}

// ── Vertex handle rendering ────────────────────────────────────────────────────

const HANDLE_RADIUS = SECTION_VERTEX_HANDLE_RADIUS;
const VERTEX_DEFAULT_COLOR = 0xffffff;
const VERTEX_SELECTED_COLOR = 0x5c9069;
const VERTEX_HOLE_COLOR = 0xa3c5ad;
const VERTEX_STROKE_COLOR = 0x8a8680;

export interface VertexRenderOptions {
	selectedVertexIds: Set<string>;
	mergeTargetVertexId?: string | null;
}

/**
 * Render vertex handles for a section in edit mode.
 * Uses batched Graphics (3 draw calls) for performance.
 */
export function renderSectionVertices(
	container: PIXI.Container,
	section: EditableSection,
	options: VertexRenderOptions,
): void {
	// Clear existing vertex handles
	const existingTag = "_sectionVertexHandles";
	for (let i = container.children.length - 1; i >= 0; i--) {
		const child = container.children[i] as PIXI.Container & {
			_tag?: string;
		};
		if (child._tag === existingTag) {
			child.destroy({ children: true });
			container.removeChildAt(i);
		}
	}

	const defaultGraphics = new PIXI.Graphics();
	const selectedGraphics = new PIXI.Graphics();
	const mergeGraphics = new PIXI.Graphics();

	for (let ringIndex = 0; ringIndex < section.rings.length; ringIndex++) {
		const ring = section.rings[ringIndex];
		const isHole = ringIndex > 0;

		// Draw edges first (behind handles)
		for (let i = 0; i < ring.length; i++) {
			const v1 = ring[i];
			const v2 = ring[(i + 1) % ring.length];
			defaultGraphics.moveTo(v1.x, v1.y);
			defaultGraphics.lineTo(v2.x, v2.y);
		}
		defaultGraphics.stroke({
			color: isHole ? 0xa3c5ad : 0x5c9069,
			width: 1.5,
			alpha: 0.6,
		});

		// Draw vertex handles
		for (const vertex of ring) {
			const isMergeTarget = options.mergeTargetVertexId === vertex.id;
			const isSelected = options.selectedVertexIds.has(vertex.id);

			let graphics: PIXI.Graphics;
			let fillColor: number;

			if (isMergeTarget) {
				graphics = mergeGraphics;
				fillColor = 0x3e8a7e;
			} else if (isSelected) {
				graphics = selectedGraphics;
				fillColor = VERTEX_SELECTED_COLOR;
			} else {
				graphics = defaultGraphics;
				fillColor = isHole ? VERTEX_HOLE_COLOR : VERTEX_DEFAULT_COLOR;
			}

			graphics.circle(vertex.x, vertex.y, HANDLE_RADIUS);
			graphics.fill({ color: fillColor });
			graphics.stroke({ width: 1, color: VERTEX_STROKE_COLOR });

			// Merge target: outer indicator ring
			if (isMergeTarget) {
				graphics.circle(vertex.x, vertex.y, HANDLE_RADIUS + 4);
				graphics.stroke({ width: 2, color: 0x3e8a7e });
			}
		}
	}

	// Label and add to container
	(defaultGraphics as PIXI.Graphics & { _tag?: string })._tag = existingTag;
	(selectedGraphics as PIXI.Graphics & { _tag?: string })._tag = existingTag;
	(mergeGraphics as PIXI.Graphics & { _tag?: string })._tag = existingTag;

	defaultGraphics.eventMode = "none";
	selectedGraphics.eventMode = "none";
	mergeGraphics.eventMode = "none";

	container.addChild(defaultGraphics);
	container.addChild(selectedGraphics);
	container.addChild(mergeGraphics);
}
