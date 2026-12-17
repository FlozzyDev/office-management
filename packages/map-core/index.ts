/**
 * @app/map-core — the platform-independent brain of the map.
 *
 * Pure TypeScript only: NO pixi.js, NO react, NO DOM APIs. Consumed by the
 * web app (PixiJS canvas), which owns its drawing code, and by the Worker.
 */

// ── Types ───────────────────────────────────────────────────────────────
export type {
	SpaceTypeCategory,
	Point,
	UserLike,
	ParticipantLike,
	ReservationLike,
	MeetingReservationLike,
	SpaceAvailabilityInput,
	ViewerAccessMap,
	SpaceAvailabilityStatus,
	LayoutPositionData,
	SpaceWithPositionLike,
	SpaceVisualInstance,
} from "./types";

// ── Footprint ───────────────────────────────────────────────────────────
export { resolveFootprint, rotatedBoundsSize, FALLBACK_FOOTPRINT } from "./footprint";
export type { FootprintPosition, FootprintTemplate } from "./footprint";

// ── Metrics ─────────────────────────────────────────────────────────────
export {
	DEFAULT_MAP_METRICS,
	buildMapMetrics,
	resolveDoorLength,
	getWidthRange,
	clampSize,
	clampSizeByHeight,
	widthFromCornerDrag,
	clampToRange,
	clampWallThickness,
	clampDoorLength,
	doorLengthPreset,
	iconTierForSize,
	iconLabelFontSize,
	iconLabelGap,
	iconLabelHalo,
	clampSlots,
	seatNodeSizeFor,
} from "./metrics";
export type {
	IconTier,
	MapMetrics,
	MetricsTraceLike,
	Range,
	SizedKind,
	Size,
	WallType,
} from "./metrics";

// ── Drawn elements: plain shapes, stairs, rectangles, wall items ────────
export * from "./shapes";
export * from "./stairs";
export * from "./rects";
export * from "./wall-items";
export * from "./zone-labels";
export * from "./edit-shapes";
export * from "./floor-patterns";

// ── Wall snapping ───────────────────────────────────────────────────────
export { snapToNearestWall, placeOnWall } from "./wall-snap";
export type { SnapFoundationLike, WallPlacement, WallSnapResult } from "./wall-snap";

// ── Drawing snap ────────────────────────────────────────────────────────
export { alignToVertices, constrainSegmentAngle, snapDrawPoint } from "./draw-snap";
export type { DrawGuide, DrawSnapOptions, DrawSnapResult } from "./draw-snap";

// ── Sections ────────────────────────────────────────────────────────────
export * from "./sections";

export type {
	PathNode,
	Edge,
	VectorNetwork,
	Vertex,
	FoundationVertex,
	FoundationEdge,
	FoundationNode,
	DoorInstance,
	WindowInstance,
	SectionNode,
	DetectedSection,
	BackgroundSection,
	DetectionSettings,
	AlignDirection,
} from "./foundation/types";

export {
	interpolateSegment,
	collectDoorGaps,
	collectWindowGaps,
	applyGapsToSegment,
	splitSegmentAroundDoors,
	splitSegmentAroundDoorsAndWindows,
	buildVertexMap,
	buildEdgeMap,
	buildChainsByType,
	collectExteriorVertices,
	buildWallPolylines,
} from "./foundation/walls";
export type {
	WallSegment,
	VertexMap,
	EdgeMap,
	DoorsByEdgeMap,
	WallChain,
	WallPolyline,
	WallStrokeRun,
	BuildWallPolylinesOptions,
} from "./foundation/walls";

// ── Colors & constants ──────────────────────────────────────────────────
export * from "./colors";
export * from "./constants";

// ── Desk layouts ────────────────────────────────────────────────────────
export {
	SEAT_NODE_SIZE,
	computePortraitPosition,
	getPortraitCenteringOffsets,
	getEffectiveLayout,
	getDefaultLabelPosition,
	getLabelPositionForRotation,
	seatPointOnMap,
	deskLabelFits,
} from "./desk-layouts";
export type {
	DeskLayout,
	EffectiveLayoutOptions,
	LabelPosition,
	LabelPositionKey,
	SeatTemplateLike,
} from "./desk-layouts";

// ── Portraits ───────────────────────────────────────────────────────────
export {
	PORTRAIT_COLORS,
	DESK_PORTRAIT_STATES,
	resolvePortraitState,
	resolvePortraitGlyph,
} from "./portraits";
export type {
	SpacePortraitData,
	PortraitGlyph,
	PortraitState,
	PortraitStateConfig,
} from "./portraits";

// ── Section occupancy ───────────────────────────────────────────────────
export {
	MAX_ATTENDEE_AVATARS,
	ORGANIZER_RADIUS,
	ORGANIZER_RING_WIDTH,
	ATTENDEE_RADIUS,
	buildSectionOccupancy,
	occupancyHashToken,
	computeMeetingRowLayout,
} from "./section-occupancy";
export type {
	OccupancyAvatar,
	SectionOccupancy,
	OccupancySectionLike,
	OccupancyScheduleLike,
	MeetingRowLayout,
} from "./section-occupancy";

// ── Time / working hours / daylight ─────────────────────────────────────
export {
	getLocalDateString,
	parseLocalDate,
	getDateInTimezone,
	parseDateTimeInTimezone,
	getTodayInTimezone,
	getHoursMinutesInTz,
	findException,
	isOpenOnDate,
	getHoursForDate,
	isWorkingDay,
	getWorkingHoursForDate,
	generateOfficeTimeOptions,
	getWorkdayProgress,
	getDaylightState,
	DAYLIGHT_TWILIGHT_MINUTES,
} from "./time";
export type {
	DayScheduleLike,
	WeeklyScheduleLike,
	DateExceptionLike,
	WorkingHoursConfigLike,
	TimeOption,
	DaylightState,
} from "./time";

// ── Avatars ─────────────────────────────────────────────────────────────
export {
	getUserDisplayName,
	getInitialsAvatarUrl,
	getUserInitialsAvatarUrl,
	resolveUserAvatarUrl,
	resolveParticipantAvatarUrl,
} from "./avatars";

// ── Reservations ────────────────────────────────────────────────────────
export {
	parseDateTime,
	isReservationActiveAt,
	doesReservationOverlapRange,
} from "./reservations";

// ── Check-in / check-out rules ──────────────────────────────────────────
export {
	getReservationStart,
	getReservationEnd,
	getCheckInWindow,
	canCheckInNow,
	canCheckOutNow,
	getEffectiveCheckOutAt,
} from "./check-in";
export type { CheckInEligibilityInput, CheckInWindowState } from "./check-in";

// ── Default floor (which floor a map opens on) ──────────────────────────
export { defaultFloorCandidates, floorHasBuiltMap } from "./default-floor";
export type { DefaultFloorPlaceLike, BuiltMapTraceLike } from "./default-floor";

// ── Availability ────────────────────────────────────────────────────────
export {
	computeSpaceAvailability,
	computeSpaceSlotUsage,
	reservationsInView,
	availabilityToPortraitStatus,
} from "./availability";
export type {
	ComputeSpaceAvailabilityParams,
	SpaceReservationLike,
	SpaceSlotUsage,
	SpaceSlotsInput,
} from "./availability";

// ── Spaces ──────────────────────────────────────────────────────────────
export { parseSpacesWithPosition } from "./spaces";

// ── SVG string surgery ──────────────────────────────────────────────────
export {
	stripLabelFromSvg,
	getSvgNativeSize,
	extractLabelInfo,
	ensureSvgXmlns,
	prepareSpaceVisualSvg,
	applyObjectTheme,
	applyIconTint,
} from "./svg";
export type { SvgTextAnchor, SvgDominantBaseline, LabelInfo } from "./svg";

// ── Content bounds ──────────────────────────────────────────────────────
export { calculateContentBounds } from "./content-bounds";

// Resource-timeline math (shared by admin's DOM timeline and mobile's RN one)
export * from "./timeline";
export type {
	BoundsIconLike,
	BoundsObjectLike,
	BoundsSectionLike,
	BoundsBackgroundImage,
} from "./content-bounds";
