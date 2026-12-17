/**
 * Section labels: sizing through map-core `layoutZoneLabel`, drawing as
 * PIXI.Text. The layout decides lines, sizes and halo; this file measures
 * text for it and draws the result.
 */

import {
	LABEL_FONT_FAMILY,
	type ZoneLabelHalo,
	type ZoneLabelRole,
	getPolygonHeightAtX,
	getPolygonWidthAtY,
	extentOnScreen,
	layoutZoneLabel,
	polygonExtent,
} from "@app/map-core";
import * as PIXI from "pixi.js";

const NAME_WEIGHT = "700";
const SMALL_WEIGHT = "600";

let measureCtx: CanvasRenderingContext2D | null = null;

function measureTextWidth(text: string, fontSize: number, weight: string): number {
	if (!measureCtx) {
		const canvas = document.createElement("canvas");
		canvas.width = 1;
		canvas.height = 1;
		measureCtx = canvas.getContext("2d");
		if (!measureCtx) return text.length * fontSize * 0.56;
	}
	measureCtx.font = `${weight} ${fontSize}px ${LABEL_FONT_FAMILY}`;
	return measureCtx.measureText(text).width;
}

const LINE_FILL: Record<ZoneLabelRole, number> = {
	type: 0x555555,
	name: 0x2a2925,
	title: 0x8a6520,
	capacity: 0x555555,
	status: 0xa85e45,
};

export interface SizedLine {
	text: string;
	fontSize: number;
	fill: number;
	bold?: boolean;
}

export interface SizedLabelResult {
	lines: SizedLine[];
	lineGap: number;
	/** Size of the text block, as drawn. */
	width: number;
	height: number;
	halo?: ZoneLabelHalo;
	/** Where the label goes when it is not at the centre it was sized for. */
	labelCenter?: { x: number; y: number };
}

export interface SectionLabelRequest {
	name: string;
	/** The name as drawn, one entry per line. */
	nameLines?: string[];
	typeName?: string;
	capacity?: number | null;
	/** "Booked all day" */
	statusLine?: string;
	/** Title of the meeting in force */
	titleLine?: string;
	vertices: Array<{ x: number; y: number }>;
	centerX: number;
	centerY: number;
	/** Set when the label hangs under the icon that stands for the zone. */
	underIconSize?: number;
	/** The name size the stored label asks for, when it has one. */
	nameFontSize?: number;
	/** The map's view rotation. The label is level on screen, so at 90° and 270° the zone's sides swap. */
	orientation?: number;
}

/** The label of a section sized to fit its polygon, or null when it has no room for one. */
export function computeSizedLabel(request: SectionLabelRequest): SizedLabelResult | null {
	const { vertices } = request;
	if (!request.name || vertices.length < 3) return null;
	const room = extentOnScreen(
		request.underIconSize !== undefined
			? polygonExtent(vertices)
			: {
					width: getPolygonWidthAtY(vertices, request.centerY),
					height: getPolygonHeightAtX(vertices, request.centerX),
				},
		request.orientation,
	);
	const layout = layoutZoneLabel({
		name: request.name,
		nameLines: request.nameLines,
		typeName: request.typeName,
		capacity: request.capacity,
		title: request.titleLine,
		status: request.statusLine,
		width: room.width,
		height: room.height,
		underIconSize: request.underIconSize,
		nameFontSize: request.nameFontSize,
		measure: (text, fontSize) => measureTextWidth(text, fontSize, NAME_WEIGHT),
	});
	if (!layout) return null;
	return {
		lines: layout.lines.map((line) => ({
			text: line.text,
			fontSize: line.fontSize,
			fill: LINE_FILL[line.role],
			bold: line.bold,
		})),
		lineGap: layout.lineGap,
		width: layout.width,
		height: layout.height,
		halo: layout.halo,
	};
}

// ── PIXI.Text rendering ────────────────────────────────────────────────────────

/**
 * Optional config to make a label interactive (hover, click, drag).
 * Only used in admin mode for section labels.
 */
export interface LabelInteractionConfig {
	sectionId: string;
	/** Called when drag ends with the new position */
	onDragEnd: (sectionId: string, x: number, y: number) => void;
	/** Called when label is clicked */
	onSelect: (sectionId: string) => void;
}

export function renderLabelLines(
	container: PIXI.Container,
	result: SizedLabelResult,
	centerX: number,
	centerY: number,
	mapOrientation: number,
	interaction?: LabelInteractionConfig,
	background?: { color?: string },
): void {
	const labelX = result.labelCenter?.x ?? centerX;
	const labelY = result.labelCenter?.y ?? centerY;

	const labelContainer = new PIXI.Container();
	labelContainer.position.set(labelX, labelY);
	labelContainer.rotation = -(mapOrientation * Math.PI) / 180;
	labelContainer.eventMode = interaction ? "static" : "none";
	labelContainer.label = "zoneLabel";

	const totalHeight =
		result.lines.reduce((sum, l) => sum + l.fontSize, 0) +
		(result.lines.length - 1) * result.lineGap;
	let yOffset = -totalHeight / 2;

	let textMinX = 0;
	let textMaxX = 0;
	const textStartY = yOffset;

	for (const line of result.lines) {
		const textObj = new PIXI.Text({
			text: line.text,
			style: {
				fontFamily: LABEL_FONT_FAMILY,
				fontSize: line.fontSize * 4,
				fill: line.fill,
				fontWeight: line.bold === false ? SMALL_WEIGHT : NAME_WEIGHT,
				align: "center",
				letterSpacing: 0.5,
				...(result.halo
					? {
							stroke: {
								color: result.halo.color,
								alpha: result.halo.alpha,
								width: result.halo.width * 4,
								join: "round" as const,
							},
						}
					: {}),
			},
		});
		textObj.resolution = 2;
		textObj.anchor.set(0.5, 0);
		textObj.position.set(0, yOffset);
		textObj.scale.set(0.25);
		textObj.eventMode = "none";
		labelContainer.addChild(textObj);

		// Track bounds for hit area
		const halfW = textObj.width / 2;
		if (-halfW < textMinX) textMinX = -halfW;
		if (halfW > textMaxX) textMaxX = halfW;

		yOffset += line.fontSize + result.lineGap;
	}

	// Interactive label (admin mode): hover, click, drag
	if (interaction) {
		const padding = 6;
		const boxX = textMinX - padding;
		const boxY = textStartY - padding;
		const boxW = textMaxX - textMinX + padding * 2;
		const boxH = totalHeight + padding * 2;

		labelContainer.hitArea = new PIXI.Rectangle(boxX, boxY, boxW, boxH);
		labelContainer.cursor = "pointer";
		labelContainer.label = "interactiveLabel";

		// Hover ring (hidden by default)
		const hoverRing = new PIXI.Graphics();
		hoverRing.roundRect(boxX, boxY, boxW, boxH, 3);
		hoverRing.stroke({ width: 1, color: 0x5c9069, alpha: 0.5 });
		hoverRing.visible = false;
		hoverRing.eventMode = "none";
		hoverRing.label = "labelHoverRing";
		labelContainer.addChildAt(hoverRing, 0);

		// Selection ring (hidden by default)
		const selectRing = new PIXI.Graphics();
		selectRing.roundRect(boxX, boxY, boxW, boxH, 3);
		selectRing.stroke({ width: 1.5, color: 0x5c9069, alpha: 0.8 });
		selectRing.fill({ color: 0x5c9069, alpha: 0.05 });
		selectRing.visible = false;
		selectRing.eventMode = "none";
		selectRing.label = "labelSelectRing";
		labelContainer.addChildAt(selectRing, 0);

		// Two-click interaction:
		//   1st click → select the area's linked Space (opens its panel, arms the ring)
		//   2nd click + hold → drag the label
		//
		// The "is this label currently the selected one" state lives as a property
		// on the label container itself (`__isSelectedLabel`), written by the admin
		// cache update path on every render based on the selection store. The click
		// handler reads it directly — no closure state to go stale, no store reads
		// that might race with re-renders. The label container is preserved across
		// re-renders by the cache, so this is the same object instance every time.
		const draggable = labelContainer as PIXI.Container & {
			__isDragging?: boolean;
			__isSelectedLabel?: boolean;
		};
		draggable.__isDragging = false;
		draggable.__isSelectedLabel = false;
		let dragStartX = 0;
		let dragStartY = 0;
		let containerStartX = 0;
		let containerStartY = 0;

		labelContainer.on("pointerover", () => {
			if (!draggable.__isDragging) hoverRing.visible = true;
		});
		labelContainer.on("pointerout", () => {
			hoverRing.visible = false;
		});

		labelContainer.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
			e.stopPropagation();

			if (!draggable.__isSelectedLabel) {
				// First click: select the area + show the ring. Do NOT start a drag.
				// The cache update path will write __isSelectedLabel = true on the
				// next render frame in response to the store update.
				interaction.onSelect(interaction.sectionId);
				selectRing.visible = true;
				hoverRing.visible = false;
				labelContainer.cursor = "grab";
				return;
			}

			// Already selected: arm the drag.
			draggable.__isDragging = true;
			hoverRing.visible = false;
			labelContainer.cursor = "grabbing";
			dragStartX = e.globalX;
			dragStartY = e.globalY;
			containerStartX = labelContainer.position.x;
			containerStartY = labelContainer.position.y;
		});

		// Cached PIXI.Point objects to avoid per-frame allocation during drag.
		const dragStartLocal = new PIXI.Point();
		const dragCurrentLocal = new PIXI.Point();
		const dragGlobal = new PIXI.Point();

		labelContainer.on("globalpointermove", (e: PIXI.FederatedPointerEvent) => {
			if (!draggable.__isDragging) return;
			// IMPORTANT: convert global → parent-local instead of dividing by
			// `container.scale`. The `container` parameter is the temporary
			// holder used at build time (sections.ts:395) — it's destroyed
			// after the label is extracted, and its scale is permanently 1,
			// so the old math broke at any zoom level other than 100%.
			//
			// `labelContainer.parent` is the LIVE parent the label was
			// re-attached to in the section container. `parent.toLocal()`
			// walks the full transform chain (viewport pan + zoom + any
			// ancestor rotation) automatically.
			const parent = labelContainer.parent;
			if (!parent) return;

			dragGlobal.set(dragStartX, dragStartY);
			parent.toLocal(dragGlobal, undefined, dragStartLocal);
			dragGlobal.set(e.globalX, e.globalY);
			parent.toLocal(dragGlobal, undefined, dragCurrentLocal);

			const dx = dragCurrentLocal.x - dragStartLocal.x;
			const dy = dragCurrentLocal.y - dragStartLocal.y;
			labelContainer.position.set(containerStartX + dx, containerStartY + dy);
		});

		const onDragEnd = () => {
			if (!draggable.__isDragging) return;
			draggable.__isDragging = false;
			labelContainer.cursor = "grab";
			// Only persist if the label actually moved. Pure clicks should not
			// write `positionOverride: true` to the store, otherwise every click
			// would lock a label that the user didn't intend to reposition.
			const moved =
				labelContainer.position.x !== containerStartX ||
				labelContainer.position.y !== containerStartY;
			if (moved) {
				interaction.onDragEnd(
					interaction.sectionId,
					labelContainer.position.x,
					labelContainer.position.y,
				);
			}
		};

		labelContainer.on("pointerup", onDragEnd);
		labelContainer.on("pointerupoutside", onDragEnd);
	}

	// Optional pill background (section labels — same visual language as the
	// text-label util's pill). Inserted LAST at index 0 so it sits behind the
	// text AND behind the hover/selection rings (which were addChildAt(0)
	// above — adding the opaque pill under them keeps ring feedback visible).
	if (background) {
		const pad = 6;
		const bgX = textMinX - pad;
		const bgY = textStartY - pad;
		const bgW = textMaxX - textMinX + pad * 2;
		const bgH = totalHeight + pad * 2;
		const pill = new PIXI.Graphics();
		const hex = background.color
			? Number.parseInt(background.color.replace("#", ""), 16)
			: 0xe8e5dd;
		pill.roundRect(bgX, bgY, bgW, bgH, Math.max(3, bgH * 0.25));
		pill.fill({ color: Number.isNaN(hex) ? 0xe8e5dd : hex });
		pill.eventMode = "none";
		pill.label = "labelBackground";
		labelContainer.addChildAt(pill, 0);
	}

	container.addChild(labelContainer);
}
