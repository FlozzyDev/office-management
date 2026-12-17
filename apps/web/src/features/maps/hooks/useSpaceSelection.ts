/**
 * useSpaceSelection - Space/section/visual selection logic for MapViewerPage.
 *
 * Manages:
 * - Multi-select state via selection-store (selectedItemIds, selectedItemType)
 * - Section and visual (icon/object) selection via selection-store
 * - Detail panel close
 */

import type { Reservation, Space, SpaceType } from "@/lib/api";
import { useCallback, useMemo } from "react";
import { useSelectionStore } from "../store/selection-store";
import type {
	IconInstance,
	LabelInstance,
	ObjectInstance,
	SectionWithSpace,
	SpaceAvailabilityStatus,
	SpaceScheduleInfo,
	SpaceVisualInstance,
} from "../types";
import {
	doesReservationOverlapRange,
	isReservationActiveAt,
	parseDateTime,
} from "../utils/map-viewer-helpers";

export interface UseSpaceSelectionParams {
	spaces: Space[];
	sections: SectionWithSpace[];
	icons: IconInstance[];
	objects: ObjectInstance[];
	labels: LabelInstance[];
	spaceVisuals: SpaceVisualInstance[];
	spaceTypes: SpaceType[];
	reservations: Reservation[];
	spaceAvailability: Map<string, SpaceAvailabilityStatus>;
	spaceScheduleInfo: Map<string, SpaceScheduleInfo>;
	isEditMode: boolean;
	setTimelinePanelOpen: (open: boolean) => void;
	setSelectedReservation: (r: Reservation | null) => void;
}

export function useSpaceSelection(params: UseSpaceSelectionParams) {
	const {
		spaces,
		sections,
		icons,
		objects,
		labels,
		spaceVisuals,
		spaceTypes,
		reservations,
		spaceAvailability,
		spaceScheduleInfo,
		isEditMode,
		setTimelinePanelOpen,
		setSelectedReservation,
	} = params;

	// ── Read selection from unified store ────────────────────────────────
	const selection = useSelectionStore((s) => s.selection);
	const selectedVisualId = useSelectionStore((s) => s.selectedVisualId);
	const hoveredVisualId = useSelectionStore((s) => s.hoveredVisualId);

	// ── Derive legacy fields from selection union ────────────────────────
	const selectedItemIds = selection.type === "entities" ? selection.ids : [];
	const selectedItemType = selection.type === "entities" ? selection.itemType : null;
	const selectedSectionId = selection.type === "section" ? selection.sectionId : null;

	// Setters that write through to the store (for consumers that pass them down)
	const setSelectedItemIds = useCallback(
		(idsOrUpdater: string[] | ((prev: string[]) => string[])) => {
			const store = useSelectionStore.getState();
			const currentSelection = store.selection;
			const currentIds = currentSelection.type === "entities" ? currentSelection.ids : [];
			const currentType =
				currentSelection.type === "entities" ? currentSelection.itemType : "space";
			const newIds = typeof idsOrUpdater === "function" ? idsOrUpdater(currentIds) : idsOrUpdater;
			if (newIds.length === 0) {
				store.clearSelection();
			} else {
				store.select({
					type: "entities",
					ids: newIds,
					itemType: currentType as "space" | "icon" | "object" | "filler" | "label",
				});
			}
		},
		[],
	);

	const setSelectedItemType = useCallback(
		(
			typeOrUpdater:
				| ("space" | "icon" | "object" | "filler" | "label" | null)
				| ((
						prev: "space" | "icon" | "object" | "filler" | "label" | null,
				  ) => "space" | "icon" | "object" | "filler" | "label" | null),
		) => {
			const store = useSelectionStore.getState();
			const currentSelection = store.selection;
			const currentType = currentSelection.type === "entities" ? currentSelection.itemType : null;
			const newType =
				typeof typeOrUpdater === "function" ? typeOrUpdater(currentType) : typeOrUpdater;
			if (!newType) {
				store.clearSelection();
			} else if (currentSelection.type === "entities") {
				store.select({
					type: "entities",
					ids: currentSelection.ids,
					itemType: newType,
				});
			}
		},
		[],
	);

	const setSelectedSectionId = useCallback((id: string | null) => {
		if (id) {
			useSelectionStore.getState().select({ type: "section", sectionId: id });
		} else {
			const current = useSelectionStore.getState().selection;
			if (current.type === "section") {
				useSelectionStore.getState().clearSelection();
			}
		}
	}, []);

	const setSelectedVisualId = useCallback((id: string | null) => {
		useSelectionStore.getState().selectVisual(id);
	}, []);

	const setHoveredVisualId = useCallback((id: string | null) => {
		useSelectionStore.getState().setHoveredVisualId(id);
	}, []);

	// ── Computed: single selected space ID ──────────────────────────────
	const selectedSpaceId = useMemo(
		() =>
			selectedItemType === "space" && selectedItemIds.length === 1 ? selectedItemIds[0] : null,
		[selectedItemIds, selectedItemType],
	);

	// ── Derived selected items ──────────────────────────────────────────
	const selectedSpace = useMemo((): Space | null => {
		if (!selectedSpaceId) return null;
		return spaces.find((s) => s._id === selectedSpaceId) || null;
	}, [spaces, selectedSpaceId]);

	const selectedSpaceVisual = useMemo(() => {
		if (!selectedSpaceId) return undefined;
		return spaceVisuals.find((v) => v.spaceId === selectedSpaceId);
	}, [spaceVisuals, selectedSpaceId]);

	const selectedSection = useMemo((): SectionWithSpace | null => {
		if (!selectedSectionId) return null;
		return sections.find((s) => s.section_id === selectedSectionId) || null;
	}, [sections, selectedSectionId]);

	const selectedVisual = useMemo((): {
		poi: IconInstance | ObjectInstance;
		type: "icon" | "object";
	} | null => {
		if (!selectedVisualId) return null;
		const icon = icons.find((i) => i.id === selectedVisualId);
		if (icon) return { poi: icon, type: "icon" };
		const obj = objects.find((o) => o.id === selectedVisualId);
		if (obj) return { poi: obj, type: "object" };
		return null;
	}, [selectedVisualId, icons, objects]);

	// Standalone label currently selected (for the LabelEditPanel). Coexists
	// with the entity selection (itemType "label"); keyed off selectedVisualId
	// like icons/objects.
	const selectedLabel = useMemo((): LabelInstance | null => {
		if (!selectedVisualId) return null;
		return labels.find((l) => l.id === selectedVisualId) ?? null;
	}, [selectedVisualId, labels]);

	const selectedSpaceType = useMemo(() => {
		if (!selectedSpace?.space_type_id) return null;
		return spaceTypes.find((st) => st._id === selectedSpace.space_type_id) ?? null;
	}, [selectedSpace?.space_type_id, spaceTypes]);

	const selectedSpaceReservations = useMemo(() => {
		if (!selectedSpace) return [];
		return reservations.filter((r) => r.space_id === selectedSpace._id);
	}, [selectedSpace, reservations]);

	const selectedSpaceAvailability = useMemo(() => {
		if (!selectedSpace) return undefined;
		return spaceAvailability.get(selectedSpace._id);
	}, [selectedSpace, spaceAvailability]);

	const isSelectedSpaceAllDayBooked = useMemo(() => {
		return selectedSpaceReservations.some((r) => r.status !== "cancelled" && r.is_all_day);
	}, [selectedSpaceReservations]);

	// ── Hovered space details ───────────────────────────────────────────
	const getHoveredSpaceDetails = useCallback(
		(
			hoveredSpaceId: string | null,
			viewMode: "live" | "schedule",
			selectedDate: string,
			selectedTimeStart: string | null,
			selectedTimeEnd: string | null,
			siteTimezone: string | undefined,
		) => {
			if (!hoveredSpaceId)
				return {
					hoveredSpace: null,
					hoveredSpaceAvailability: undefined,
					hoveredSpaceActiveReservation: null,
					hoveredSpaceScheduleInfo: undefined,
					hoveredSpaceIsArea: false,
				};

			const hoveredSpace = spaces.find((s) => s._id === hoveredSpaceId) || null;
			const hoveredSpaceAvailability = hoveredSpace
				? spaceAvailability.get(hoveredSpace._id)
				: undefined;
			const hoveredSpaceScheduleInfo = hoveredSpace
				? spaceScheduleInfo.get(hoveredSpace._id)
				: undefined;
			const hoveredSpaceIsArea = hoveredSpace
				? sections.some((s) => s.linked_space_id === hoveredSpace._id)
				: false;

			let hoveredSpaceActiveReservation: Reservation | null = null;
			if (hoveredSpace) {
				const spaceReservations = reservations.filter(
					(r) => r.space_id === hoveredSpace._id && r.status === "confirmed",
				);
				if (spaceReservations.length > 0) {
					const now = new Date();

					if (selectedTimeStart && selectedTimeEnd && viewMode !== "live") {
						// Range mode: find first reservation overlapping the range
						const rangeStart = parseDateTime(selectedDate, selectedTimeStart, siteTimezone);
						const rangeEnd = parseDateTime(selectedDate, selectedTimeEnd, siteTimezone);
						for (const reservation of spaceReservations) {
							if (doesReservationOverlapRange(reservation, rangeStart, rangeEnd, siteTimezone)) {
								hoveredSpaceActiveReservation = reservation;
								break;
							}
						}
					} else {
						const checkTime =
							viewMode === "live"
								? now
								: selectedTimeStart
									? parseDateTime(selectedDate, selectedTimeStart, siteTimezone)
									: now;

						for (const reservation of spaceReservations) {
							if (isReservationActiveAt(reservation, checkTime, siteTimezone)) {
								hoveredSpaceActiveReservation = reservation;
								break;
							}
						}
					}

					if (!hoveredSpaceActiveReservation) {
						// Tooltip shows current or next-upcoming only — never an arbitrary
						// past reservation. spaceScheduleInfo computes both for the same
						// check-time used above.
						hoveredSpaceActiveReservation =
							hoveredSpaceScheduleInfo?.currentReservation ??
							hoveredSpaceScheduleInfo?.nextReservation ??
							null;
					}
				}
			}

			return {
				hoveredSpace,
				hoveredSpaceAvailability,
				hoveredSpaceActiveReservation,
				hoveredSpaceScheduleInfo,
				hoveredSpaceIsArea,
			};
		},
		[spaces, sections, spaceAvailability, spaceScheduleInfo, reservations],
	);

	// ── Internal space selection ─────────────────────────────────────────
	const actuallySelectSpace = useCallback(
		(spaceId: string | null, addToSelection = false) => {
			setSelectedReservation(null);

			if (spaceId) {
				if (addToSelection && isEditMode) {
					useSelectionStore.getState().addToEntitySelection(spaceId, "space");
					setTimelinePanelOpen(false);
				} else {
					useSelectionStore.getState().select({
						type: "entities",
						ids: [spaceId],
						itemType: "space",
					});

					const space = spaces.find((s) => s._id === spaceId);
					if (space?.is_reservable && !isEditMode) {
						setTimelinePanelOpen(true);
					} else {
						setTimelinePanelOpen(false);
					}
				}
			} else {
				useSelectionStore.getState().clearSelection();
				setTimelinePanelOpen(false);
			}
		},
		[spaces, isEditMode, setSelectedReservation, setTimelinePanelOpen],
	);

	// ── Public space selection handler ───────────────────────────────────
	const handleSelectSpace = useCallback(
		(spaceId: string | null, addToSelection = false) => {
			if (
				!addToSelection &&
				spaceId &&
				selectedItemIds.length === 1 &&
				selectedItemIds[0] === spaceId
			)
				return;

			actuallySelectSpace(spaceId, addToSelection);
		},
		[selectedItemIds, actuallySelectSpace],
	);

	// ── Clear selection ─────────────────────────────────────────────────
	const handleClearSelection = useCallback(() => {
		useSelectionStore.getState().clearSelection();
		setTimelinePanelOpen(false);
	}, [setTimelinePanelOpen]);

	// ── Section selection ───────────────────────────────────────────────
	const handleSelectSection = useCallback((sectionId: string | null) => {
		if (!sectionId) {
			const current = useSelectionStore.getState().selection;
			if (current.type === "section") {
				useSelectionStore.getState().clearSelection();
			}
			return;
		}

		useSelectionStore.getState().select({ type: "section", sectionId });
	}, []);

	// ── Visual (icon/object) selection ──────────────────────────────────
	const handleSelectVisual = useCallback(
		(poiId: string | null, addToSelection = false) => {
			if (!poiId) {
				if (
					selectedItemType === "icon" ||
					selectedItemType === "object" ||
					selectedItemType === "label"
				) {
					useSelectionStore.getState().clearSelection();
				}
				useSelectionStore.getState().selectVisual(null);
				return;
			}

			const type: "icon" | "object" | "label" = icons.some((i) => i.id === poiId)
				? "icon"
				: labels.some((l) => l.id === poiId)
					? "label"
					: "object";

			if (addToSelection && isEditMode) {
				useSelectionStore.getState().addToEntitySelection(poiId, type);
				useSelectionStore.getState().selectVisual(null);
			} else {
				useSelectionStore.getState().select({
					type: "entities",
					ids: [poiId],
					itemType: type,
				});
				useSelectionStore.getState().selectVisual(poiId);
			}
		},
		[isEditMode, selectedItemType, icons, labels],
	);

	// ── Close detail panel ──────────────────────────────────────────────
	const handleCloseDetail = useCallback(() => {
		useSelectionStore.getState().clearSelection();
		setSelectedReservation(null);
		setTimelinePanelOpen(false);
	}, [setSelectedReservation, setTimelinePanelOpen]);

	return {
		// Multi-select state
		selectedItemIds,
		setSelectedItemIds,
		selectedItemType,
		setSelectedItemType,
		selectedSpaceId,

		// Legacy selection
		selectedSectionId,
		setSelectedSectionId,
		selectedVisualId,
		setSelectedVisualId,
		hoveredVisualId,
		setHoveredVisualId,

		// Derived data
		selectedSpace,
		selectedSpaceVisual,
		selectedSection,
		selectedVisual,
		selectedLabel,
		selectedSpaceType,
		selectedSpaceReservations,
		selectedSpaceAvailability,
		isSelectedSpaceAllDayBooked,

		// Handlers
		handleSelectSpace,
		handleSelectSection,
		handleSelectVisual,
		handleClearSelection,
		handleCloseDetail,
		getHoveredSpaceDetails,
	};
}
