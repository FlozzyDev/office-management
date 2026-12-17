import {
	SECTION_VERTEX_HANDLE_RADIUS,
	calculateCentroidFromVertices,
	calculatePolygonAreaFromVertices,
	generateId,
	getSectionFillColor,
} from "@app/map-core";
import type { EditableSection, SectionVertex } from "@app/map-core";
import { getFloorMetrics } from "../components/canvas/pixi/floor-metrics";
import { useCallback, useState } from "react";
import { detectSectionAtPoint } from "../lib/detection";
import type { FoundationNode } from "@app/map-core";
import {
	collapseNearbyVertices,
	insetPolygon,
	mergeOverlappingHandleVertices,
	simplifyPolygon,
} from "../lib/geometry";
import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { useSectionEditStore } from "../store/section-edit-store";
import { getDraft } from "../store/map-draft-store";

interface UseSectionFillToolParams {
	isEditMode: boolean;
	foundation: FoundationNode | null;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
	onSectionCreated?: (sectionId: string) => void;
}

interface UseSectionFillToolReturn {
	handleFillClick: (clientX: number, clientY: number) => void;
	isFillingSection: boolean;
}

export function useSectionFillTool({
	isEditMode,
	foundation,
	getWorldPosition,
	onSectionCreated,
}: UseSectionFillToolParams): UseSectionFillToolReturn {
	const [isFillingSection, setIsFillingSection] = useState(false);

	const handleFillClick = useCallback(
		(clientX: number, clientY: number) => {
			// Use the live admin foundation if editing, otherwise the trace foundation
			const editFoundation = getDraft().foundation;
			const activeFoundation = editFoundation ?? foundation;
			if (!isEditMode || !activeFoundation) return;

			showClickRipple(clientX, clientY);

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return;

			setIsFillingSection(true);

			void detectAndCreateSection(activeFoundation, worldPos, onSectionCreated).finally(() => {
				setTimeout(() => setIsFillingSection(false), 300);
			});
		},
		[isEditMode, foundation, getWorldPosition, onSectionCreated],
	);

	return { handleFillClick, isFillingSection };
}

// ── Rasterize Foundation to ImageData ───────────────────────────────────────

interface RasterResult {
	imageData: ImageData;
	width: number;
	height: number;
	/** Offset: world coordinate of the raster origin */
	originX: number;
	originY: number;
	strokeWidth: number;
}

/**
 * Render the foundation walls onto an offscreen canvas and return the ImageData.
 * White background + dark wall strokes — same format detectSectionAtPoint expects.
 */
function rasterizeFoundation(foundation: FoundationNode): RasterResult | null {
	if (!foundation.vertices?.length || !foundation.edges?.length) return null;

	// Compute bounds from vertices
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	const vertexMap = new Map<string, { x: number; y: number }>();

	for (const v of foundation.vertices) {
		vertexMap.set(v.id, { x: v.x, y: v.y });
		if (v.x < minX) minX = v.x;
		if (v.y < minY) minY = v.y;
		if (v.x > maxX) maxX = v.x;
		if (v.y > maxY) maxY = v.y;
	}

	const exteriorThickness = getFloorMetrics().wallThickness.exterior;

	// Padding for the off-screen rasterization canvas.
	const padding = exteriorThickness * 2;
	const originX = minX - padding;
	const originY = minY - padding;
	const width = Math.ceil(maxX - minX + padding * 2);
	const height = Math.ceil(maxY - minY + padding * 2);

	if (width <= 0 || height <= 0 || width > 8000 || height > 8000) return null;

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	// White background
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, width, height);

	// Draw walls as dark strokes. Every wall is rasterized at the floor's
	// exterior thickness — slightly conservative for interior walls, which
	// is the right failure mode: less risk of fill leaking through thin gaps.
	const rasterStrokeWidth = exteriorThickness;
	ctx.strokeStyle = "#000000";
	ctx.lineWidth = rasterStrokeWidth;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";

	for (const edge of foundation.edges) {
		const from = vertexMap.get(edge.from);
		const to = vertexMap.get(edge.to);
		if (!from || !to) continue;

		ctx.beginPath();
		ctx.moveTo(from.x - originX, from.y - originY);
		ctx.lineTo(to.x - originX, to.y - originY);
		ctx.stroke();
	}

	const imageData = ctx.getImageData(0, 0, width, height);
	return {
		imageData,
		width,
		height,
		originX,
		originY,
		strokeWidth: rasterStrokeWidth,
	};
}

// ── Detection Pipeline ──────────────────────────────────────────────────────

/**
 * The area outline from a traced boundary: simplified, inset, sub-pixel
 * jitter collapsed, vertex pairs whose handles would overlap merged (the
 * tracer's wrap-around leaves two close vertices in the top-left corner),
 * and every corner on a whole pixel.
 */
export function outlineFromBoundary(
	rawVertices: Array<{ x: number; y: number }>,
): Array<{ x: number; y: number }> {
	const simplified = simplifyPolygon(rawVertices);
	const insetted = insetPolygon(simplified, 2);
	const collapsed = collapseNearbyVertices(insetted);
	return mergeOverlappingHandleVertices(collapsed, SECTION_VERTEX_HANDLE_RADIUS).map((v) => ({
		x: Math.round(v.x),
		y: Math.round(v.y),
	}));
}

async function detectAndCreateSection(
	foundation: FoundationNode,
	worldPos: { x: number; y: number },
	onSectionCreated?: (sectionId: string) => void,
): Promise<void> {
	const raster = rasterizeFoundation(foundation);
	if (!raster) {
		console.warn("[Fill] Could not rasterize foundation");
		return;
	}

	// Convert world position to raster-local coordinates
	const localX = worldPos.x - raster.originX;
	const localY = worldPos.y - raster.originY;

	const detected = detectSectionAtPoint(
		raster.imageData,
		raster.width,
		raster.height,
		localX,
		localY,
		{
			gridResolution: 1,
			minSectionSize: 100,
			strokeWidth: raster.strokeWidth,
		},
	);

	if (!detected) {
		console.warn("[Fill] No enclosed region found at click point");
		return;
	}

	// Parse boundary path to vertices, offset back to world coordinates
	const rawVertices = parseBoundaryPathToVertices(
		detected.boundaryPath,
		raster.originX,
		raster.originY,
	);

	if (rawVertices.length < 3) {
		console.warn("[Fill] Detected section has too few vertices");
		return;
	}

	const vertices = outlineFromBoundary(rawVertices);

	if (vertices.length < 3) return;

	// Assign vertex IDs
	const outerRing: SectionVertex[] = vertices.map((v) => ({
		id: generateId(),
		x: v.x,
		y: v.y,
	}));

	const canvasState = useAdminCanvasStore.getState();
	const sectionType = "space-area" as const;

	const centroid = calculateCentroidFromVertices(outerRing);
	const area = calculatePolygonAreaFromVertices(outerRing);

	const fillColor = getSectionFillColor(sectionType);

	const newSection: EditableSection = {
		id: `section_${generateId()}`,
		rings: [outerRing],
		fill: fillColor,
		sectionType,
		source: "detected",
		centroid,
		area,
	};

	const store = useSectionEditStore.getState();
	store.addSection(newSection);

	onSectionCreated?.(newSection.id);
	canvasState.setActiveTool("select");
}

// ── Boundary Path Parsing ───────────────────────────────────────────────────

/**
 * Parse a boundary path string (M/L/Z commands) to vertex array,
 * offset by origin to convert from raster-local to world coordinates.
 */
function parseBoundaryPathToVertices(
	pathStr: string,
	offsetX: number,
	offsetY: number,
): Array<{ x: number; y: number }> {
	const vertices: Array<{ x: number; y: number }> = [];
	const regex = /([ML])\s*([-\d.]+)\s+([-\d.]+)/g;

	for (const match of pathStr.matchAll(regex)) {
		vertices.push({
			x: Number.parseFloat(match[2]) + offsetX,
			y: Number.parseFloat(match[3]) + offsetY,
		});
	}

	return vertices;
}

// ── Click Ripple Visual Feedback ────────────────────────────────────────────

function showClickRipple(clientX: number, clientY: number): void {
	const el = document.createElement("div");
	const size = 40;
	el.style.cssText = `
		position: fixed;
		left: ${clientX - size / 2}px;
		top: ${clientY - size / 2}px;
		width: ${size}px;
		height: ${size}px;
		border-radius: 50%;
		border: 2px solid #5C9069;
		background: rgba(92, 144, 105, 0.15);
		pointer-events: none;
		z-index: 9999;
		animation: fillRipple 0.4s ease-out forwards;
	`;

	if (!document.getElementById("fill-ripple-style")) {
		const style = document.createElement("style");
		style.id = "fill-ripple-style";
		style.textContent = `
			@keyframes fillRipple {
				0% { transform: scale(0.3); opacity: 1; }
				100% { transform: scale(1.5); opacity: 0; }
			}
		`;
		document.head.appendChild(style);
	}

	document.body.appendChild(el);
	setTimeout(() => el.remove(), 450);
}
