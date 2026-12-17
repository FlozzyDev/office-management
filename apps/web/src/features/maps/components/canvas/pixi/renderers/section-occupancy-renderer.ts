/**
 * Section Occupancy Renderer — PIXI drawing for area portraits/avatar rows.
 *
 * Mounts ONE child container (label "sectionOccupancy") into the viewer
 * section container, positioned at the label anchor and counter-rotated so
 * it stays upright at any map orientation. `eventMode = "none"` throughout —
 * pointer events fall through to the polygon Graphics, preserving the
 * existing select/hover behavior.
 *
 * The view-model (what to show) lives in section-occupancy.ts; this module
 * only draws it. Portrait-kind occupancy reuses the desk portrait system
 * verbatim (renderPortrait + DESK_PORTRAIT_STATES).
 */

import * as PIXI from "pixi.js";
import {
	PORTRAIT_COLORS,
	ATTENDEE_RADIUS,
	computeMeetingRowLayout,
	ORGANIZER_RADIUS,
	ORGANIZER_RING_WIDTH,
	type SectionOccupancy,
} from "@app/map-core";
import type { DeskLayout } from "@app/map-core";
import {
	renderPortrait,
	renderUserAvatar,
	type SpacePortraitData,
} from "../utils/portrait-renderer";

/** Synthetic layout centered on (0,0) — renderPortrait only reads `.portrait`. */
const AREA_PORTRAIT_LAYOUT: Pick<DeskLayout, "portrait"> = {
	portrait: { x: -21, y: -21, width: 42, height: 42, rx: 21 },
};

/** Vertical gap between the row and the top of the label text block. */
const LABEL_GAP = 8;
/** White separation-ring width around attendee circles (the stacked-chips look). */
const ATTENDEE_RING = 2;
/** Overflow chip fill — warm gray, matches the label pill default. */
const CHIP_FILL = 0xe8e5dd;
const CHIP_TEXT_COLOR = 0x4a463f;
const LABEL_FONT_FAMILY = "Nunito, DM Sans, Inter, sans-serif";

/**
 * Render the occupancy visual for one section.
 *
 * @param anchor           World position of the label center (override-aware)
 *                         or the polygon centroid when no label rendered.
 * @param labelTotalHeight Height of the rendered label text block (0 = none).
 * @param usableWidth      Polygon width at the anchor × padding factor —
 *                         drives the meeting row's degrade rule.
 */
export function renderSectionOccupancy(
	sectionContainer: PIXI.Container,
	occupancy: SectionOccupancy,
	anchor: { x: number; y: number },
	labelTotalHeight: number,
	mapOrientation: number,
	usableWidth: number,
): void {
	const occ = new PIXI.Container();
	occ.label = "sectionOccupancy";
	occ.eventMode = "none";
	occ.position.set(anchor.x, anchor.y);
	occ.rotation = -(mapOrientation * Math.PI) / 180;
	sectionContainer.addChild(occ);

	if (occupancy.kind === "portrait") {
		renderPortraitNode(occ, occupancy.portraitData, labelTotalHeight);
		return;
	}

	renderMeetingRow(occ, occupancy, labelTotalHeight, usableWidth);
}

function rowCenterY(labelTotalHeight: number, rowHeight: number): number {
	return -(labelTotalHeight / 2 + LABEL_GAP + rowHeight / 2);
}

function renderPortraitNode(
	occ: PIXI.Container,
	portraitData: SpacePortraitData,
	labelTotalHeight: number,
): void {
	const rowHeight = ORGANIZER_RADIUS * 2 + 4; // 42px portrait + desk ring width
	// counterRotation 0 — the occupancy container is already counter-rotated.
	renderPortrait(
		occ,
		AREA_PORTRAIT_LAYOUT,
		portraitData,
		0,
		rowCenterY(labelTotalHeight, rowHeight),
		0,
		1,
	);
}

function renderMeetingRow(
	occ: PIXI.Container,
	occupancy: Extract<SectionOccupancy, { kind: "meeting" }>,
	labelTotalHeight: number,
	usableWidth: number,
): void {
	const rowHeight = ORGANIZER_RADIUS * 2 + ORGANIZER_RING_WIDTH;
	const y = rowCenterY(labelTotalHeight, rowHeight);
	const layout = computeMeetingRowLayout(
		occupancy.visibleAttendees.length,
		occupancy.overflowCount,
		usableWidth,
	);

	// Each circle gets its own sub-container so the async avatar texture
	// always lands inside its owner — z-order between overlapping circles
	// stays deterministic regardless of load completion order.

	// Overflow chip first (bottom of the overlap stack).
	if (layout.chipX !== null) {
		const chip = makeCircleContainer(occ, layout.chipX, y);
		const g = new PIXI.Graphics();
		g.circle(0, 0, ATTENDEE_RADIUS + ATTENDEE_RING);
		g.fill({ color: 0xffffff });
		g.circle(0, 0, ATTENDEE_RADIUS);
		g.fill({ color: CHIP_FILL });
		chip.addChild(g);

		// Oversampled text (fontSize ×4, scale 0.25) — same crispness trick as
		// the section labels.
		const text = new PIXI.Text({
			text: `(${occupancy.overflowCount})`,
			style: {
				fontFamily: LABEL_FONT_FAMILY,
				fontSize: 11 * 4,
				fontWeight: "700",
				fill: CHIP_TEXT_COLOR,
			},
			resolution: 2,
		});
		text.scale.set(0.25);
		text.anchor.set(0.5);
		text.eventMode = "none";
		chip.addChild(text);
	}

	// Attendees in reverse order so earlier attendees stack ON TOP where the
	// circles overlap (reading order = stacking order).
	for (let i = occupancy.visibleAttendees.length - 1; i >= 0; i--) {
		const attendee = occupancy.visibleAttendees[i];
		const x = layout.attendeeXs[i];
		if (x === undefined) continue;
		const circle = makeCircleContainer(occ, x, y);
		const backing = new PIXI.Graphics();
		backing.circle(0, 0, ATTENDEE_RADIUS + ATTENDEE_RING);
		backing.fill({ color: 0xffffff });
		circle.addChild(backing);
		// radius includes the renderer's FILL_INSET so the visible avatar
		// lands at exactly ATTENDEE_RADIUS.
		renderUserAvatar(circle, 0, 0, ATTENDEE_RADIUS + 2, attendee.avatarUrl, 1, 0, true);
	}

	// Organizer last — top of the stack, thicker orange ring.
	const organizer = makeCircleContainer(occ, layout.organizerX, y);
	renderUserAvatar(organizer, 0, 0, ORGANIZER_RADIUS, occupancy.organizer.avatarUrl, 1, 0, true);
	const ring = new PIXI.Graphics();
	ring.circle(0, 0, ORGANIZER_RADIUS);
	ring.stroke({ color: PORTRAIT_COLORS.orange, width: ORGANIZER_RING_WIDTH });
	ring.label = "portraitRing";
	organizer.addChild(ring);
}

function makeCircleContainer(parent: PIXI.Container, x: number, y: number): PIXI.Container {
	const c = new PIXI.Container();
	c.eventMode = "none";
	c.position.set(x, y);
	parent.addChild(c);
	return c;
}
