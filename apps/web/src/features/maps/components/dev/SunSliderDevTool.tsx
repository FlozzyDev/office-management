/**
 * Sun Slider — dev-only time-of-day scrubber for the dynamic shadow system.
 *
 * Visibility:
 *   - Frontend-only (no API calls, no mutations).
 *   - Only in `import.meta.env.DEV` builds.
 *
 * Behavior:
 *   - Reads the workday's open/close to draw a highlighted band on the
 *     slider track. Slider range is 24h (0–1440 minutes) so off-hours
 *     transitions and the new night-mode overlay are testable.
 *   - When the user moves the slider, an epoch ms is pushed into the
 *     `useShadowClockOverrideStore` — the existing dynamic-shadows hook
 *     re-reads from `getShadowClockNow()` each RAF frame and rebuilds.
 *   - The "Live" pill clears the override and returns to real-time. A
 *     secondary "Now" button keeps the override on but snaps the cursor
 *     back to the current minute (useful for nudging without losing the
 *     override-active flag).
 *
 * The override math is timezone-aware: the slider's "3 PM" means 3 PM in
 * the place's timezone, not the developer's browser timezone. That keeps
 * the visual match between slider label and rendered shadow state correct
 * when QAing places in distant timezones.
 */

import type { WorkingHoursConfig } from "@/lib/api";
import {
	DAYLIGHT_TWILIGHT_MINUTES,
	getTodayInTimezone,
	getWorkingHoursForDate,
} from "@/lib/working-days";
import { useEffect, useState } from "react";
import {
	setShadowClockOverride,
	useShadowClockOverrideStore,
} from "../canvas/pixi/dynamic-shadows-clock";

interface SunSliderDevToolProps {
	workingHoursConfig: WorkingHoursConfig | undefined;
}

const MINUTES_IN_DAY = 1440;

// ─── Timezone helpers ────────────────────────────────────────────────────────

function getMinutesOfDayInTz(date: Date, tz: string | undefined): number {
	if (!tz) return date.getHours() * 60 + date.getMinutes();
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: tz,
		hour: "numeric",
		minute: "numeric",
		hour12: false,
	}).formatToParts(date);
	const h = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "0");
	const m = Number.parseInt(parts.find((p) => p.type === "minute")?.value ?? "0");
	return h * 60 + m;
}

/**
 * Resolve "today H:M in tz" to an absolute epoch ms. Build a UTC guess from
 * today's Y/M/D in tz and the desired H:M, then ask Intl what tz reports
 * for that UTC moment, and shift by the difference. Handles DST correctly.
 */
function epochMsForTimeOfDayInTz(minutes: number, tz: string | undefined): number {
	if (!tz) {
		const d = new Date();
		d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
		return d.getTime();
	}
	const today = getTodayInTimezone(tz);
	const utcGuess = Date.UTC(
		today.getFullYear(),
		today.getMonth(),
		today.getDate(),
		Math.floor(minutes / 60),
		minutes % 60,
	);
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: tz,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false,
	}).formatToParts(new Date(utcGuess));
	const get = (t: string) => Number.parseInt(parts.find((p) => p.type === t)?.value ?? "0");
	const tzAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
	const offset = tzAsUtc - utcGuess;
	return utcGuess - offset;
}

function parseHHMM(hhmm: string): number {
	const [h, m] = hhmm.split(":").map((s) => Number.parseInt(s, 10));
	return h * 60 + m;
}

function formatTimeLabel(minutes: number): string {
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	const h12 = ((h + 11) % 12) + 1;
	const ampm = h < 12 ? "AM" : "PM";
	return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function formatHourTick(hour: number): string {
	if (hour === 0 || hour === 24) return "12a";
	if (hour === 12) return "12p";
	return hour < 12 ? `${hour}a` : `${hour - 12}p`;
}

// ─── Inline glyphs ───────────────────────────────────────────────────────────
// Tiny inline SVG so the dev tool doesn't pull in extra icon imports.

function SunGlyph({ className }: { className?: string }) {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
		>
			<circle cx="12" cy="12" r="4" />
			<path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
		</svg>
	);
}

function MoonGlyph({ className }: { className?: string }) {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
		>
			<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
		</svg>
	);
}

// ─── Component ───────────────────────────────────────────────────────────────

export function SunSliderDevTool({ workingHoursConfig }: SunSliderDevToolProps) {
	const overrideEpochMs = useShadowClockOverrideStore((s) => s.overrideEpochMs);
	const [realTimeNow, setRealTimeNow] = useState(() => new Date());

	// Tick the displayed real-time clock once a second WHILE the override is
	// inactive, so the slider thumb follows live time. Pause the interval
	// when an override is set — the slider thumb stays where the user put it.
	useEffect(() => {
		if (overrideEpochMs !== null) return;
		const id = setInterval(() => setRealTimeNow(new Date()), 1000);
		return () => clearInterval(id);
	}, [overrideEpochMs]);

	// Production builds drop the import via the call-site `import.meta.env.DEV`
	// gate in MapPage, so this branch is belt-and-suspenders.
	if (!import.meta.env.DEV) return null;

	const tz = workingHoursConfig?.timezone;
	const displayDate = overrideEpochMs !== null ? new Date(overrideEpochMs) : realTimeNow;
	const displayMinutes = getMinutesOfDayInTz(displayDate, tz);

	const todayHours = workingHoursConfig
		? getWorkingHoursForDate(getTodayInTimezone(tz), workingHoursConfig)
		: null;
	const openMin = todayHours ? parseHHMM(todayHours.start) : null;
	const closeMin = todayHours ? parseHHMM(todayHours.end) : null;
	const isOpen =
		openMin !== null && closeMin !== null && displayMinutes >= openMin && displayMinutes < closeMin;

	const handleChange = (m: number) => {
		setShadowClockOverride(epochMsForTimeOfDayInTz(m, tz));
	};
	const handleClear = () => {
		setShadowClockOverride(null);
	};
	const handleJumpToNow = () => {
		const realMin = getMinutesOfDayInTz(new Date(), tz);
		setShadowClockOverride(epochMsForTimeOfDayInTz(realMin, tz));
	};

	const isOverriding = overrideEpochMs !== null;

	// Build the segment list for the track. The 24-hour day is broken into
	// up to five zones in canonical order:
	//
	//   night → dawn twilight → open hours → dusk twilight → night
	//
	// Each segment is positioned as a left/width % of the full 24h range.
	// The corresponding canvas state (cream → cream/blue grey blend → cream;
	// shadows on/off; night overlay on/off) lines up 1:1 with these bands,
	// so the dev can scrub the thumb and watch the canvas crossfade match.
	type TrackBand = {
		key: string;
		leftPct: number;
		widthPct: number;
		className: string;
	};
	const trackBands: TrackBand[] = [];
	if (openMin !== null && closeMin !== null && closeMin > openMin) {
		const twilight = DAYLIGHT_TWILIGHT_MINUTES;
		const dawnStart = Math.max(0, openMin - twilight);
		const duskEnd = Math.min(MINUTES_IN_DAY, closeMin + twilight);
		const pct = (m: number) => (m / MINUTES_IN_DAY) * 100;
		const push = (key: string, startMin: number, endMin: number, className: string) => {
			if (endMin <= startMin) return;
			trackBands.push({
				key,
				leftPct: pct(startMin),
				widthPct: pct(endMin) - pct(startMin),
				className,
			});
		};
		// Pre-dawn night
		push("night-am", 0, dawnStart, "bg-blue-300/80");
		// Dawn twilight — desaturated bridge between night-blue and amber
		push("dawn", dawnStart, openMin, "bg-blue-200/70");
		// Open hours — same amber as before
		push("open", openMin, closeMin, "bg-orange-200");
		// Dusk twilight
		push("dusk", closeMin, duskEnd, "bg-blue-200/70");
		// Post-dusk night
		push("night-pm", duskEnd, MINUTES_IN_DAY, "bg-blue-300/80");
	}

	// Hour ticks every 6 hours (12a, 6a, 12p, 6p, 12a) — light visual
	// rhythm so the dev can drop the thumb on a specific quarter of the day
	// without counting pixels.
	const tickHours = [0, 6, 12, 18, 24];

	return (
		<div className="absolute top-[84px] right-4 z-30 w-80 rounded-2xl border border-gray-100 bg-white/95 p-3.5 shadow-md shadow-primary-500/10 backdrop-blur-sm">
			{/* Header: dev label + status pill + Live button */}
			<div className="mb-3 flex items-center justify-between gap-2">
				<div className="flex items-center gap-2">
					<span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gray-600">
						Dev
					</span>
					<span className="text-sm font-semibold text-gray-900">Time of Day</span>
				</div>
				<button
					type="button"
					onClick={handleClear}
					disabled={!isOverriding}
					className="rounded-full bg-pop-100 px-2.5 py-0.5 text-xs font-medium text-pop-700 transition-opacity hover:bg-pop-200 disabled:opacity-30"
					title="Restore real-time clock"
				>
					Live
				</button>
			</div>

			{/* Big time + open/closed badge */}
			<div className="mb-3 flex items-baseline justify-between">
				<span className="text-2xl font-medium tabular-nums text-gray-900">
					{formatTimeLabel(displayMinutes)}
				</span>
				<div
					className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${
						isOpen ? "bg-orange-100 text-orange-700" : "bg-blue-100 text-blue-700"
					}`}
					title={todayHours ? `Open ${todayHours.start}–${todayHours.end}` : "Closed today"}
				>
					{isOpen ? <SunGlyph className="h-3 w-3" /> : <MoonGlyph className="h-3 w-3" />}
					<span>{isOpen ? "Open" : "Night"}</span>
				</div>
			</div>

			{/* Slider with band + ticks */}
			<div className="relative">
				<div className="relative h-6">
					{/* Track segments — night / twilight / open / twilight / night.
					    Drawn before the input so they sit under the thumb. */}
					{trackBands.map((band) => (
						<div
							key={band.key}
							className={`pointer-events-none absolute top-1/2 h-1.5 -translate-y-1/2 ${band.className}`}
							style={{
								left: `${band.leftPct}%`,
								width: `${band.widthPct}%`,
								// Round only the outer ends of the bar so adjacent
								// segments butt up flush without visible seams.
								borderTopLeftRadius: band.leftPct < 0.5 ? 999 : 0,
								borderBottomLeftRadius: band.leftPct < 0.5 ? 999 : 0,
								borderTopRightRadius: band.leftPct + band.widthPct > 99.5 ? 999 : 0,
								borderBottomRightRadius: band.leftPct + band.widthPct > 99.5 ? 999 : 0,
							}}
						/>
					))}
					<input
						type="range"
						min={0}
						max={MINUTES_IN_DAY}
						step={1}
						value={displayMinutes}
						onChange={(e) => handleChange(Number(e.target.value))}
						className="relative w-full appearance-none bg-transparent accent-pop-500"
						aria-label="Time of day"
					/>
				</div>
				{/* Hour tick labels — 5 evenly spaced markers for the 24h range */}
				<div className="pointer-events-none mt-0.5 flex justify-between px-0.5 text-[10px] tabular-nums text-gray-400">
					{tickHours.map((h) => (
						<span key={h}>{formatHourTick(h)}</span>
					))}
				</div>
			</div>

			{/* Footer hint + jump-to-now */}
			<div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-2 text-[11px] text-gray-500">
				<span>
					{todayHours ? (
						<>
							Open {todayHours.start}–{todayHours.end}
						</>
					) : (
						"Closed today"
					)}
				</span>
				<button
					type="button"
					onClick={handleJumpToNow}
					className="rounded-full px-2 py-0.5 font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
					title="Snap the override to the current minute"
				>
					Now
				</button>
			</div>
		</div>
	);
}
