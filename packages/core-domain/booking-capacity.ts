/**
 * Booking capacity arithmetic shared by the API (is this resource full?) and
 * the map (how many slots are open?).
 *
 * Intervals are half-open, `[start, end)`, in any one numeric unit (epoch
 * milliseconds in practice). `-Infinity` / `Infinity` stand for "the whole day".
 */

export interface TimeInterval {
	start: number;
	end: number;
}

/**
 * The highest number of intervals in force at the same instant inside the
 * window. Two bookings that only touch (one ends as the next starts) use one
 * slot between them, so three back-to-back bookings have a peak of 1.
 */
export function peakConcurrency(
	intervals: ReadonlyArray<TimeInterval>,
	window: TimeInterval,
): number {
	const starts: number[] = [];
	const ends: number[] = [];
	for (const interval of intervals) {
		const start = Math.max(interval.start, window.start);
		const end = Math.min(interval.end, window.end);
		if (start < end) {
			starts.push(start);
			ends.push(end);
		}
	}
	starts.sort(compareNumbers);
	ends.sort(compareNumbers);

	let peak = 0;
	let current = 0;
	let endIndex = 0;
	for (const start of starts) {
		while (endIndex < ends.length && ends[endIndex] <= start) {
			current--;
			endIndex++;
		}
		current++;
		if (current > peak) peak = current;
	}
	return peak;
}

/** Slots still free once `used` are taken. Never negative: a resource whose
 *  `slots` was lowered below its bookings is simply full. */
export function openSlots(slots: number, used: number): number {
	return Math.max(0, slots - used);
}

function compareNumbers(a: number, b: number): number {
	if (a === b) return 0;
	return a < b ? -1 : 1;
}
