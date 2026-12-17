/**
 * useMapViewerState - Core UI state for MapViewerPage.
 *
 * Manages view mode, date/time selection, sidebar visibility,
 * zoom, map orientation, hover tooltip, and preview versioning.
 */

import type { WorkingHoursConfig } from "@/lib/api";
import { getDateInTimezone, getLocalDateString, parseLocalDate } from "@/lib/utils";
import { getNextWorkingDay, isWorkingDay } from "@/lib/working-days";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { MapViewMode } from "../components";

export function useMapViewerState() {
	const [searchParams, setSearchParams] = useSearchParams();

	// Track if date was provided via URL param (don't let timezone correction override it)
	const dateFromUrl = useRef(false);
	const hasAutoFixedDate = useRef(false);

	const [selectedDate, setSelectedDate] = useState(() => {
		const dateParam = searchParams.get("date");
		if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
			dateFromUrl.current = true;
			return dateParam;
		}
		return getLocalDateString();
	});

	const [selectedTimeStart, setSelectedTimeStart] = useState<string | null>(null);
	const [selectedTimeEnd, setSelectedTimeEnd] = useState<string | null>(null);
	const [viewMode, setViewMode] = useState<MapViewMode>("live");
	const [zoomPercent, setZoomPercent] = useState(100);
	const [previewVersion, setPreviewVersion] = useState(0);
	// Hover tooltip state
	const [hoveredSpaceId, setHoveredSpaceId] = useState<string | null>(null);
	const [mousePosition, setMousePosition] = useState<{
		x: number;
		y: number;
	} | null>(null);

	// If URL had a date param (e.g. from dashboard "Go to map"), switch to schedule mode
	// and clean up the param so it doesn't stick around on navigation
	useEffect(() => {
		if (!dateFromUrl.current) return;
		dateFromUrl.current = false;
		setViewMode("schedule");
		const newParams = new URLSearchParams(searchParams);
		newParams.delete("date");
		setSearchParams(newParams, { replace: true });
	}, [searchParams, setSearchParams]);

	/**
	 * Correct the initial date once site timezone is loaded.
	 * Skip if the date was explicitly provided via URL param.
	 */
	const correctDateForTimezone = useCallback((siteTimezone: string | undefined) => {
		if (siteTimezone && !hasAutoFixedDate.current) {
			hasAutoFixedDate.current = true;
			if (dateFromUrl.current) return;

			const todayInSiteTz = getDateInTimezone(new Date(), siteTimezone);
			setSelectedDate((prev) => {
				if (prev === getLocalDateString()) return todayInSiteTz;
				return prev;
			});
		}
	}, []);

	/**
	 * Compute the effective date for fetching reservations.
	 * In live mode, always use today in the site timezone.
	 */
	const computeEffectiveDate = useCallback(
		(siteTimezone: string | undefined) => {
			if (viewMode === "live") {
				return siteTimezone ? getDateInTimezone(new Date(), siteTimezone) : getLocalDateString();
			}
			return selectedDate;
		},
		[viewMode, selectedDate],
	);

	// Non-working day helpers
	const selectedDateObj = useMemo(() => parseLocalDate(selectedDate), [selectedDate]);

	const isSelectedDateNonWorking = useCallback(
		(workingHoursConfig: WorkingHoursConfig) => {
			return !isWorkingDay(selectedDateObj, workingHoursConfig);
		},
		[selectedDateObj],
	);

	const handleGoToNextWorkingDay = useCallback(
		(workingHoursConfig: WorkingHoursConfig, siteTimezone: string) => {
			const nextWorking = getNextWorkingDay(selectedDateObj, workingHoursConfig);
			setSelectedDate(getDateInTimezone(nextWorking, siteTimezone));
			// Live mode forces "today" in the site timezone, so jumping to a
			// future working day is invisible there — flip to schedule view.
			setViewMode("schedule");
		},
		[selectedDateObj],
	);

	// Hover handler
	const handleHoverSpace = useCallback(
		(spaceId: string | null, position: { x: number; y: number } | null) => {
			setHoveredSpaceId(spaceId);
			setMousePosition(position);
		},
		[],
	);

	// Increment preview version to force canvas re-render
	const bumpPreviewVersion = useCallback(() => {
		setPreviewVersion((v) => v + 1);
	}, []);

	return {
		// Date / time / mode
		selectedDate,
		setSelectedDate,
		selectedTimeStart,
		setSelectedTimeStart,
		selectedTimeEnd,
		setSelectedTimeEnd,
		viewMode,
		setViewMode,

		// Zoom
		zoomPercent,
		setZoomPercent,

		// Preview
		previewVersion,
		setPreviewVersion,
		bumpPreviewVersion,

		// Hover
		hoveredSpaceId,
		setHoveredSpaceId,
		mousePosition,
		handleHoverSpace,

		// Helpers
		correctDateForTimezone,
		computeEffectiveDate,
		selectedDateObj,
		isSelectedDateNonWorking,
		handleGoToNextWorkingDay,
	};
}
