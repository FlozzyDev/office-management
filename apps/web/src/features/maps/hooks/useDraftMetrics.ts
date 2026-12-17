import type { MapMetrics } from "@app/map-core";
import { useMemo } from "react";
import { draftMetrics } from "../lib/draft-structure";
import { useMapDraftStore } from "../store/map-draft-store";

/** The size rules of the floor being edited (its draft wall thickness). */
export function useDraftMetrics(): MapMetrics {
	const wallThickness = useMapDraftStore((s) => s.doc.wallThickness);
	return useMemo(() => draftMetrics({ wallThickness }), [wallThickness]);
}
