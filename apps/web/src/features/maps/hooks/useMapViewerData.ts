/**
 * useMapViewerData - All React Query data fetching for MapViewerPage.
 *
 * Centralizes every useQuery call so the page component stays focused on
 * wiring hooks together and rendering JSX.
 */

import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import {
	floorIconsApi,
	floorLabelsApi,
	floorObjectsApi,
	iconTemplatesApi,
	layoutsApi,
	objectTemplatesApi,
	placesApi,
	reservationsApi,
	spaceVisualObjectsApi,
	spacesApi,
	spaceGroupsApi,
	tracesApi,
	usersApi,
} from "@/lib/api";
import type {
	FloorIcon,
	FloorLabel,
	FloorObject,
	IconTemplate,
	ObjectTemplate,
	Space,
	SpaceVisualObject,
	User,
} from "@/lib/api";
import type { WorkingHoursConfig } from "@/lib/api";
import { DEFAULT_WORKING_HOURS_CONFIG } from "@app/core-domain";
import {
	DEFAULT_DOOR_COLOR,
	buildMapMetrics,
	availabilityToPortraitStatus,
	computeSpaceAvailability,
	computeSpaceSlotUsage,
	reservationsInView,
	resolveParticipantAvatarUrl,
	resolveUserAvatarUrl,
} from "@app/map-core";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import type { MapViewMode } from "../components";
import type { SpacePortraitData } from "../components/canvas/pixi/utils/portrait-renderer";
import type {
	DoorInstance,
	PlaceHierarchy,
	SectionWithSpace,
	SpaceScheduleInfo,
	WindowInstance,
} from "../types";
import { computeOccupancyStatus, getDisplayRange } from "../components/timeline/utils";
import {
	parseFloorIconsWithLayout,
	parseFloorLabelsWithLayout,
	parseFloorObjectsWithLayout,
	parseSpacesWithPosition,
} from "../types";
import { linkedSpaceVisuals } from "../lib/linked-space-visuals";
import { useEditorUIStore } from "../store/editor-ui-store";
import { useMapDraftStore } from "../store/map-draft-store";
import {
	anchorStoredSections,
	draftZonesForAnchor,
	findZoneLabelAnchors,
	hideAnchoredIconNames,
	storedZonesForAnchor,
} from "../lib/zone-label-anchors";
import type { TraceRect, TraceStair } from "@/lib/api/places";
import {
	doesReservationOverlapRange,
	isReservationActiveAt,
	parseDateTime,
} from "../utils/map-viewer-helpers";

export interface UseMapViewerDataParams {
	placeId: string | undefined;
	viewMode: MapViewMode;
	selectedDate: string;
	selectedTimeStart: string | null;
	selectedTimeEnd: string | null;
	siteTimezone: string | undefined;
	effectiveDate: string;
}

const EMPTY_SPACES: Space[] = [];
const EMPTY_STAIRS: TraceStair[] = [];
const EMPTY_RECTS: TraceRect[] = [];
const EMPTY_ICONS: FloorIcon[] = [];
const EMPTY_OBJECTS: FloorObject[] = [];
const EMPTY_LABELS: FloorLabel[] = [];

export function useMapViewerData(params: UseMapViewerDataParams) {
	const {
		placeId,
		viewMode,
		selectedDate,
		selectedTimeStart,
		selectedTimeEnd,
		siteTimezone,
		effectiveDate,
	} = params;

	// ── Place ───────────────────────────────────────────────────────────
	const {
		data: place,
		isLoading: placeLoading,
		error: placeError,
	} = useQuery({
		queryKey: ["place", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return placesApi.getById(placeId);
		},
		enabled: !!placeId,
		gcTime: 10 * 60 * 1000, // 10 minutes
	});

	// ── Place hierarchy (parent chain) ──────────────────────────────────
	const { data: hierarchy = [] } = useQuery({
		queryKey: ["placeHierarchy", placeId],
		queryFn: async (): Promise<PlaceHierarchy> => {
			if (!placeId) return [];
			const places = await placesApi.getHierarchy(placeId);
			return places.map((p) => ({
				_id: p._id,
				name: p.name,
				type: p.type,
			}));
		},
		enabled: !!placeId,
		gcTime: 10 * 60 * 1000, // 10 minutes
	});

	// ── Trace ───────────────────────────────────────────────────────────
	const { data: trace } = useQuery({
		queryKey: ["trace", placeId],
		queryFn: async () => {
			if (!placeId) throw new Error("No placeId");
			const result = await tracesApi.getByPlaceId(placeId);
			// API returns { error: "Trace not found" } on 404 — treat as null
			if (result && "error" in result) return null;
			return result;
		},
		enabled: !!place && place.type === "Floor",
		retry: false,
		// Trace docs are large; edits invalidate this key on save, so a long
		// staleTime just prevents floor-switch/tab-focus refetches.
		staleTime: 30 * 60 * 1000,
		gcTime: 60 * 60 * 1000,
	});

	// ── Spaces ──────────────────────────────────────────────────────────
	const { data: storedSpaces = EMPTY_SPACES } = useQuery({
		queryKey: ["spaces", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return spacesApi.listByPlace(placeId);
		},
		enabled: !!place && place.type === "Floor",
	});

	// ── Space Groups ────────────────────────────────────────────────────
	const { data: spaceGroups = [] } = useQuery({
		queryKey: ["spaceGroups", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return spaceGroupsApi.listByPlace(placeId);
		},
		enabled: !!place && place.type === "Floor",
	});

	// ── Viewer access (server-computed, per user + date) ────────────────
	// Deliberately a SEPARATE query from the spaces list: this payload is
	// per-viewer/per-date, while the spaces query is shared entity data with
	// strict canvas cache-invalidation rules.
	const { data: viewerAccessData } = useQuery({
		queryKey: ["spaceViewerAccess", placeId, effectiveDate],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return spacesApi.getViewerAccess(placeId, effectiveDate);
		},
		enabled: !!place && place.type === "Floor",
		staleTime: 60 * 1000,
	});
	const viewerAccess = viewerAccessData?.access;

	// ── Default layout ──────────────────────────────────────────────────
	const { data: storedLayout } = useQuery({
		queryKey: ["layout", "default", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return layoutsApi.getDefaultForFloor(placeId);
		},
		enabled: !!place && place.type === "Floor",
	});

	// ── Floor icons & objects ───────────────────────────────────────────
	const { data: storedIcons = EMPTY_ICONS } = useQuery({
		queryKey: ["floorIcons", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return floorIconsApi.listByFloor(placeId);
		},
		enabled: !!place && place.type === "Floor",
		staleTime: 30 * 60 * 1000, // 30 minutes
		gcTime: 60 * 60 * 1000, // 1 hour
	});

	const { data: storedObjects = EMPTY_OBJECTS } = useQuery({
		queryKey: ["floorObjects", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return floorObjectsApi.listByFloor(placeId);
		},
		enabled: !!place && place.type === "Floor",
		staleTime: 30 * 60 * 1000, // 30 minutes
		gcTime: 60 * 60 * 1000, // 1 hour
	});

	const { data: storedLabels = EMPTY_LABELS } = useQuery({
		queryKey: ["floorLabels", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return floorLabelsApi.listByFloor(placeId);
		},
		enabled: !!place && place.type === "Floor",
		staleTime: 30 * 60 * 1000, // 30 minutes
		gcTime: 60 * 60 * 1000, // 1 hour
	});

	// ── Space types ─────────────────────────────────────────────────────
	const { spaceTypes } = useSpaceTypes();

	// ── Map draft ───────────────────────────────────────────────────────
	// While the builder is open, records and positions come from the draft
	// and the stored queries are ignored.
	const isEditMode = useEditorUIStore((s) => s.isEditMode);
	const draft = useMapDraftStore((s) => (isEditMode && s.floorId === placeId ? s.doc : null));
	const spaces = draft ? draft.spaces : storedSpaces;
	const floorIcons = draft ? draft.icons : storedIcons;
	const floorObjects = draft ? draft.objects : storedObjects;
	const floorLabels = draft ? draft.labels : storedLabels;
	const draftPositions = draft?.positions;
	const defaultLayout = useMemo(
		() => (draftPositions ? { _id: "draft", positions: draftPositions } : storedLayout),
		[draftPositions, storedLayout],
	);

	// Settings saved outside the map (groups, amenities, assignments) reach
	// the draft's copy of the spaces when the stored list refreshes.
	useEffect(() => {
		if (isEditMode) useMapDraftStore.getState().syncStoredSpaces(storedSpaces);
	}, [isEditMode, storedSpaces]);

	// ── Templates ───────────────────────────────────────────────────────
	// Template libraries are multi-MB payloads shared across floors — keep them
	// in cache for the session (gcTime) so leaving map pages doesn't re-download.
	const { data: iconTemplatesData = [] } = useQuery({
		queryKey: ["iconTemplates"],
		queryFn: () => iconTemplatesApi.list().catch(() => []),
		staleTime: 30 * 60 * 1000,
		gcTime: 60 * 60 * 1000,
	});

	const { data: objectTemplatesData = [] } = useQuery({
		queryKey: ["objectTemplates"],
		queryFn: () => objectTemplatesApi.list().catch(() => []),
		staleTime: 30 * 60 * 1000,
		gcTime: 60 * 60 * 1000,
	});

	const { data: spaceTemplatesData = [] } = useQuery({
		queryKey: ["spaceVisualObjects"],
		queryFn: () => spaceVisualObjectsApi.list().catch(() => []),
		staleTime: 30 * 60 * 1000,
		gcTime: 60 * 60 * 1000,
	});

	// ── Reservations ────────────────────────────────────────────────────
	const { data: reservations = [] } = useQuery({
		queryKey: ["reservations", "by-place", placeId, effectiveDate],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			if (!effectiveDate) throw new Error("No date");
			return reservationsApi.getByPlace(placeId, effectiveDate, siteTimezone);
		},
		enabled: !!place && place.type === "Floor" && !!effectiveDate,
		refetchInterval: viewMode === "live" ? 30000 : false,
		gcTime: 1000 * 60 * 10,
		staleTime: 1000 * 60 * 5,
	});

	// ── Hierarchy-derived IDs ───────────────────────────────────────────
	const siteId = useMemo(() => {
		const site = hierarchy.find((h) => h.type === "Site");
		return site?._id;
	}, [hierarchy]);

	const buildingId = useMemo(() => {
		const building = hierarchy.find((h) => h.type === "Building");
		return building?._id;
	}, [hierarchy]);

	// ── Site data (for working hours / timezone) ────────────────────────
	const { data: siteData } = useQuery({
		queryKey: ["place", siteId],
		queryFn: () => {
			if (!siteId) throw new Error("No siteId");
			return placesApi.getById(siteId);
		},
		enabled: !!siteId,
	});

	// ── Building data (for booking policy) ──────────────────────────────
	const { data: buildingData } = useQuery({
		queryKey: ["place", buildingId],
		queryFn: () => {
			if (!buildingId) throw new Error("No buildingId");
			return placesApi.getById(buildingId);
		},
		enabled: !!buildingId,
	});

	// ── Working hours config ────────────────────────────────────────────
	// The floor's effective hours: a building can set its own, and the
	// server checks bookings against these. The site's hours stand in until
	// they load.
	const { data: effectiveWorkingHours } = useQuery({
		queryKey: ["working-hours", placeId],
		queryFn: () => {
			if (!placeId) throw new Error("No placeId");
			return placesApi.getWorkingHours(placeId);
		},
		enabled: !!placeId,
	});
	const workingHoursConfig: WorkingHoursConfig = useMemo(
		() =>
			effectiveWorkingHours?.config ??
			siteData?.working_hours_config ??
			DEFAULT_WORKING_HOURS_CONFIG,
		[effectiveWorkingHours?.config, siteData?.working_hours_config],
	);

	// Undefined until real hours load, so the default config's timezone never
	// decides which day the map opens on.
	const computedSiteTimezone =
		effectiveWorkingHours?.config?.timezone ?? siteData?.working_hours_config?.timezone;

	// ── Template maps ───────────────────────────────────────────────────
	const iconTemplates = useMemo(() => {
		const map = new Map<string, IconTemplate>();
		for (const template of iconTemplatesData) {
			map.set(template._id, template);
		}
		return map;
	}, [iconTemplatesData]);

	const objectTemplates = useMemo(() => {
		const map = new Map<string, ObjectTemplate>();
		for (const template of objectTemplatesData) {
			map.set(template._id, template);
		}
		return map;
	}, [objectTemplatesData]);

	const spaceTemplates = useMemo(() => {
		const map = new Map<string, SpaceVisualObject>();
		for (const template of spaceTemplatesData) {
			map.set(template._id, template);
		}
		return map;
	}, [spaceTemplatesData]);

	// ── Space Group color map ───────────────────────────────────────────
	const groupColors = useMemo(() => {
		const colorMap = new Map<string, string>();
		for (const space of spaces) {
			if (space.groupId) {
				const group = spaceGroups.find((g) => g._id === space.groupId);
				if (group?.color) {
					colorMap.set(space._id, group.color);
				}
			}
		}
		return colorMap;
	}, [spaces, spaceGroups]);

	// ── User avatars ────────────────────────────────────────────────────
	const userIdsForAvatars = useMemo(() => {
		const ids = new Set<string>();
		for (const space of spaces) {
			if (space.space_owner?.user_id) {
				ids.add(space.space_owner.user_id);
			}
		}
		for (const reservation of reservations) {
			if (reservation.organizer?.user_id) {
				ids.add(reservation.organizer.user_id);
			}
			if (reservation.created_by) {
				ids.add(reservation.created_by);
			}
		}
		return Array.from(ids);
	}, [spaces, reservations]);

	// The id list (and so the key) changes with every booking; keep the previous
	// roster while the new batch loads so owner portraits and tooltips never
	// blank out mid-update.
	const { data: usersForAvatars = [] } = useQuery({
		queryKey: ["users", "batch", userIdsForAvatars],
		queryFn: () => usersApi.getByIds(userIdsForAvatars),
		enabled: userIdsForAvatars.length > 0,
		staleTime: 5 * 60 * 1000,
		placeholderData: keepPreviousData,
	});

	const userMap = useMemo(() => {
		const map = new Map<string, User>();
		for (const user of usersForAvatars) {
			map.set(user._id, user);
		}
		return map;
	}, [usersForAvatars]);

	// ── Space availability ──────────────────────────────────────────────
	// The rule set itself lives in @app/map-core. While the access query loads, `viewerAccess`
	// is undefined and every space is treated as allowed, so desks don't flash
	// terracotta on first paint.
	const spaceAvailability = useMemo(() => {
		return computeSpaceAvailability({
			spaces,
			reservations,
			viewerAccess,
			mode: viewMode === "live" ? "live" : "schedule",
			date: selectedDate,
			timeStart: selectedTimeStart,
			timeEnd: selectedTimeEnd,
			timezone: siteTimezone,
		});
	}, [
		spaces,
		reservations,
		viewMode,
		selectedDate,
		selectedTimeStart,
		selectedTimeEnd,
		viewerAccess,
		siteTimezone,
	]);

	const spaceSlotUsage = useMemo(() => {
		return computeSpaceSlotUsage({
			spaces,
			reservations,
			mode: viewMode === "live" ? "live" : "schedule",
			date: selectedDate,
			timeStart: selectedTimeStart,
			timeEnd: selectedTimeEnd,
			timezone: siteTimezone,
		});
	}, [
		spaces,
		reservations,
		viewMode,
		selectedDate,
		selectedTimeStart,
		selectedTimeEnd,
		siteTimezone,
	]);

	const spaceSlotHolders = useMemo(() => {
		return reservationsInView({
			reservations,
			mode: viewMode === "live" ? "live" : "schedule",
			date: selectedDate,
			timeStart: selectedTimeStart,
			timeEnd: selectedTimeEnd,
			timezone: siteTimezone,
		});
	}, [reservations, viewMode, selectedDate, selectedTimeStart, selectedTimeEnd, siteTimezone]);

	// Human labels for restricted spaces ("Assigned to Sales") — for tooltip
	// and detail-panel display.
	const restrictionLabels = useMemo(() => {
		const labels = new Map<string, string>();
		if (!viewerAccess) return labels;
		for (const [spaceId, access] of Object.entries(viewerAccess)) {
			if (!access.allowed) {
				const label = access.label ?? access.reason;
				if (label) labels.set(spaceId, label);
			}
		}
		return labels;
	}, [viewerAccess]);

	// ── Forward-looking schedule info (booked-all-day, next free, current reservation) ──
	const spaceScheduleInfo = useMemo(() => {
		const info = new Map<string, SpaceScheduleInfo>();
		const displayRange = getDisplayRange(workingHoursConfig, effectiveDate);
		const now = new Date();
		const checkTime =
			viewMode === "live"
				? now
				: selectedTimeStart
					? parseDateTime(selectedDate, selectedTimeStart, siteTimezone)
					: parseDateTime(selectedDate, "00:00", siteTimezone);

		// Group active reservations by space (one pass).
		const bySpace = new Map<string, typeof reservations>();
		for (const r of reservations) {
			if (r.status === "cancelled") continue;
			const list = bySpace.get(r.space_id);
			if (list) list.push(r);
			else bySpace.set(r.space_id, [r]);
		}

		for (const space of spaces) {
			const spaceReservations = bySpace.get(space._id) ?? [];

			const bookedAllDay =
				spaceReservations.length > 0 &&
				!displayRange.isClosed &&
				computeOccupancyStatus(spaceReservations, displayRange, siteTimezone, space.slots ?? 1) ===
					"booked";

			let currentReservation: SpaceScheduleInfo["currentReservation"] = null;
			let freeAt: Date | null = null;
			let nextReservationStart: Date | null = null;
			let nextReservation: SpaceScheduleInfo["nextReservation"] = null;

			for (const r of spaceReservations) {
				if (isReservationActiveAt(r, checkTime, siteTimezone)) {
					currentReservation = r;
					if (r.end_datetime) freeAt = new Date(r.end_datetime);
					break;
				}
			}

			if (!currentReservation) {
				// Earliest timed reservation that starts after checkTime today.
				for (const r of spaceReservations) {
					if (r.is_all_day) continue;
					if (!r.start_datetime) continue;
					const start = new Date(r.start_datetime);
					if (start > checkTime) {
						if (!nextReservationStart || start < nextReservationStart) {
							nextReservationStart = start;
							nextReservation = r;
						}
					}
				}
			}

			info.set(space._id, {
				bookedAllDay,
				currentReservation,
				nextReservationStart,
				nextReservation,
				freeAt,
			});
		}

		return info;
	}, [
		spaces,
		reservations,
		workingHoursConfig,
		effectiveDate,
		viewMode,
		selectedDate,
		selectedTimeStart,
		siteTimezone,
	]);

	// ── Portrait data ───────────────────────────────────────────────────
	const spacePortraitData = useMemo(() => {
		const map = new Map<string, SpacePortraitData>();
		const now = new Date();

		// For portrait: use start of range as the check time
		const checkTime =
			viewMode === "live" ? now : parseDateTime(selectedDate, selectedTimeStart, siteTimezone);

		const useRangeOverlap =
			selectedTimeStart !== null && selectedTimeEnd !== null && viewMode !== "live";

		for (const space of spaces) {
			const status = spaceAvailability.get(space._id) ?? "available";
			const portraitStatus = availabilityToPortraitStatus(status);

			let activeReservation: (typeof reservations)[number] | undefined;
			if (useRangeOverlap) {
				const rangeStart = parseDateTime(selectedDate, selectedTimeStart, siteTimezone);
				const rangeEnd = parseDateTime(selectedDate, selectedTimeEnd, siteTimezone);
				activeReservation = reservations.find(
					(r) =>
						r.space_id === space._id &&
						r.status !== "cancelled" &&
						doesReservationOverlapRange(r, rangeStart, rangeEnd, siteTimezone),
				);
			} else {
				activeReservation = reservations.find(
					(r) =>
						r.space_id === space._id &&
						r.status !== "cancelled" &&
						isReservationActiveAt(r, checkTime, siteTimezone),
				);
			}

			// A multi resource shows its open slots while it has any, and a group once full.
			const isMulti = (space.slots ?? 1) > 1;
			const openSlots = isMulti ? (spaceSlotUsage.get(space._id)?.open ?? 0) : undefined;
			const hasOpenSlot = openSlots !== undefined && openSlots > 0;
			if (hasOpenSlot) activeReservation = undefined;

			const ownerId = space.space_owner?.user_id;
			const owner = ownerId ? userMap.get(ownerId) : undefined;
			const reservationUserId = activeReservation?.organizer.user_id;

			const ownerAvatarUrl = resolveUserAvatarUrl(owner);
			// The booker's avatar comes from the reservation itself (organizer is
			// enriched server-side), so the node flips on the very refetch that
			// brings the booking — no second users-batch round-trip.
			const reservedUserAvatarUrl = activeReservation
				? resolveParticipantAvatarUrl(activeReservation.organizer)
				: undefined;

			const portraitData: SpacePortraitData = {
				status: portraitStatus,
				checkedIn: activeReservation?.check_in_status === "checked_in",
				ownerId,
				ownerAvatarUrl,
				reservationType: activeReservation ? (isMulti ? "multiple" : "single") : undefined,
				openSlots: hasOpenSlot ? openSlots : undefined,
				reservedUserId: reservationUserId,
				reservedUserAvatarUrl,
				// Owner-restricted OR assignment-restricted (server verdict) —
				// the invisible `unavailable` portrait state hides the "+" for
				// empty-but-restricted desks either way.
				restricted:
					portraitStatus === "unavailable" &&
					(!!ownerId || viewerAccess?.[space._id]?.allowed === false),
			};

			map.set(space._id, portraitData);
		}

		return map;
	}, [
		spaces,
		reservations,
		spaceAvailability,
		spaceSlotUsage,
		userMap,
		viewMode,
		selectedDate,
		selectedTimeStart,
		selectedTimeEnd,
		siteTimezone,
		viewerAccess,
	]);

	// ── Parsed / merged data ────────────────────────────────────────────
	const storedSections = useMemo((): SectionWithSpace[] => {
		if (!trace?.sections) return [];
		return trace.sections.map((section) => {
			const linkedSpace = section.linked_space_id
				? spaces.find((s) => s._id === section.linked_space_id)
				: undefined;
			// Always derive from the Space entity — trace section denormalized values are stale
			const spaceType = linkedSpace
				? spaceTypes.find((t) => t._id === linkedSpace.space_type_id)
				: undefined;
			return {
				...section,
				space: linkedSpace,
				space_type_name: spaceType?.name,
				space_type_category: spaceType?.category,
				space_capacity: linkedSpace?.capacity ?? undefined,
			};
		});
	}, [trace?.sections, spaces, spaceTypes]);

	const parsedIcons = useMemo(() => {
		return parseFloorIconsWithLayout(floorIcons, defaultLayout?.positions);
	}, [floorIcons, defaultLayout?.positions]);

	// A zone's label follows an icon of the same name inside it.
	const draftSections = draft?.sections;
	const mapOrientation = draft?.orientation ?? trace?.orientation ?? 0;
	const zoneLabelAnchors = useMemo(
		() =>
			findZoneLabelAnchors(
				draftSections
					? draftZonesForAnchor(draftSections.values())
					: storedZonesForAnchor(storedSections),
				parsedIcons,
				(icon) => icon.height ?? iconTemplates.get(icon.templateId)?.height ?? 0,
				mapOrientation,
			),
		[draftSections, storedSections, parsedIcons, iconTemplates, mapOrientation],
	);
	const icons = useMemo(
		() => hideAnchoredIconNames(parsedIcons, zoneLabelAnchors),
		[parsedIcons, zoneLabelAnchors],
	);
	const sections = useMemo(
		() => anchorStoredSections(storedSections, zoneLabelAnchors),
		[storedSections, zoneLabelAnchors],
	);

	const objects = useMemo(() => {
		return parseFloorObjectsWithLayout(floorObjects, defaultLayout?.positions);
	}, [floorObjects, defaultLayout?.positions]);

	const labels = useMemo(() => {
		return parseFloorLabelsWithLayout(floorLabels, defaultLayout?.positions);
	}, [floorLabels, defaultLayout?.positions]);

	const spaceVisuals = useMemo(() => {
		const nodeTemplate = spaceTemplatesData.find((t) => t.family === "spot");
		return [
			...parseSpacesWithPosition(spaces, defaultLayout?.positions),
			...linkedSpaceVisuals(
				floorObjects,
				spaces,
				defaultLayout?.positions,
				objectTemplates,
				nodeTemplate?._id,
			),
		];
	}, [spaces, defaultLayout?.positions, floorObjects, objectTemplates, spaceTemplatesData]);

	const doors = useMemo((): DoorInstance[] => {
		if (!trace?.doors) return [];
		// `wall_type` is optional on the persisted record (legacy data may
		// omit it). For the read-only viewer pipeline we default to
		// "exterior" — the editor's hydration path (`getDoorsFromTrace`)
		// recomputes this via wall snap when foundation is in scope.
		return trace.doors.map((door) => ({
			id: door.door_id,
			x: door.x,
			y: door.y,
			wallType: door.wall_type ?? "exterior",
			length: door.length,
			double: door.double,
			kind: door.kind,
		}));
	}, [trace?.doors]);

	const windows = useMemo((): WindowInstance[] => {
		if (!trace?.windows) return [];
		return trace.windows.map((w) => ({
			id: w.window_id,
			x1: w.x1,
			y1: w.y1,
			x2: w.x2,
			y2: w.y2,
			wallType: w.wall_type ?? "exterior",
		}));
	}, [trace?.windows]);

	const doorColor = trace?.door_color ?? DEFAULT_DOOR_COLOR;

	// One metrics object per floor, built from the trace's own wall thickness.
	// While editing, the draft's thickness is the one drawn.
	const wallThickness = draft ? draft.wallThickness : trace?.wall_thickness;
	const storedExterior = wallThickness?.exterior;
	const storedInterior = wallThickness?.interior;
	const metrics = useMemo(
		() =>
			buildMapMetrics({ wall_thickness: { exterior: storedExterior, interior: storedInterior } }),
		[storedExterior, storedInterior],
	);

	const stairs = draft ? draft.stairs : (trace?.stairs ?? EMPTY_STAIRS);
	const rects = draft ? draft.rects : (trace?.rects ?? EMPTY_RECTS);

	// ── Foundation graph ────────────────────────────────────────────────
	// Construct FoundationNode from trace.foundation for rendering.
	// Dep on trace._id + dataUpdatedAt to avoid both:
	//   - Infinite loop (object ref instability)
	//   - Stale data after save (same _id but different content)
	const traceDataKey = `${trace?._id ?? ""}:${trace?.updated_at ?? ""}`;

	// biome-ignore lint/correctness/useExhaustiveDependencies: traceDataKey is a stable string combining id + timestamp
	const foundation = useMemo(() => {
		const f = trace?.foundation;
		if (!f) return null;
		return {
			type: "foundation" as const,
			id: "foundation",
			vertices: f.vertices,
			edges: f.edges.map((e) => ({
				...e,
				type:
					(e as { type?: string }).type === "interior"
						? ("interior" as const)
						: ("exterior" as const),
			})),
			strokeColor: f.strokeColor,
		};
	}, [traceDataKey]);

	// ── Floor polygon ──────────────────────────────────────────────────
	// biome-ignore lint/correctness/useExhaustiveDependencies: traceDataKey is a stable string combining id + timestamp
	const floorPolygon = useMemo(() => {
		const fp = trace?.floor_polygon;
		if (!fp?.length) return null;
		return fp.map(([x, y]) => ({ x, y }));
	}, [traceDataKey]);

	// ── Hierarchy-derived info ──────────────────────────────────────────
	const buildingInfo = useMemo(() => {
		const building = hierarchy.find((h) => h.type === "Building");
		return building ?? null;
	}, [hierarchy]);

	const floorInfo = useMemo(() => {
		const floor = hierarchy.find((h) => h.type === "Floor");
		return floor ?? null;
	}, [hierarchy]);

	return {
		// Place
		place,
		placeLoading,
		placeError,
		hierarchy,

		// Trace
		trace,

		// Spaces & groups
		spaces,
		spaceTypes,
		groupColors,
		spaceGroups,
		restrictionLabels,

		// Layout
		defaultLayout,

		// Templates
		iconTemplates,
		objectTemplates,
		spaceTemplates,

		// Floor instances (raw)
		floorIcons,
		floorObjects,
		floorLabels,

		// Parsed instances
		sections,
		icons,
		objects,
		labels,
		spaceVisuals,
		doors,
		windows,
		doorColor,
		metrics,
		stairs,
		rects,
		zoneLabelAnchors,
		foundation,
		floorPolygon,

		// Reservations
		reservations,

		// Availability & portraits
		spaceAvailability,
		spaceSlotUsage,
		spaceSlotHolders,
		spaceScheduleInfo,
		spacePortraitData,

		// Working hours / timezone
		siteData,
		workingHoursConfig,
		siteTimezone: computedSiteTimezone,

		// Building data
		buildingData,
		buildingInfo,
		floorInfo,

		// User map
		userMap,
	};
}
