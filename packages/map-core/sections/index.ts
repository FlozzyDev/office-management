export type {
	SectionType,
	SectionVertex,
	SectionLabel,
	EditableSection,
	TraceSectionData,
} from "./types";
export { SECTION_VERTEX_HANDLE_RADIUS } from "./types";

export {
	generateId,
	distance,
	pointToSegmentDistance,
	pointInPolygon,
	calculateCentroidFromVertices,
	calculateGeometricCentroid,
	calculatePolygonAreaFromVertices,
	calculateSectionArea,
	getPolygonWidthAtY,
	getPolygonHeightAtX,
	flatPointsToVertices,
	parsePathToPoints,
} from "./geometry";

export { getSectionFillColor } from "./colors";

export { traceSectionToEditable, editableToTraceSection } from "./converters";
export type { SpaceInfo } from "./converters";
