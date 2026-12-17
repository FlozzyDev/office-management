/**
 * Resource-timeline math lives in @app/map-core (`timeline.ts`). This
 * file is a re-export shim for the existing import sites and tests.
 */
export {
	type DisplayRange,
	type OccupancyStatus,
	assignTimelineLanes,
	computeOccupancyStatus,
	formatMinutesAs12Hour,
	formatMinutesAsTime,
	formatReservationTime,
	generateHourLabels,
	getCurrentTimePosition,
	getDisplayRange,
	getMinutesFromDate,
	getMinutesFromDatetime,
	getNowMinutesInTimezone,
	getReservationPosition,
	getTimeFromPosition,
	parseTimeToMinutes,
} from "@app/map-core";
