import { useEffect, useState } from "react";

interface AnalogClockProps {
	/** IANA timezone (e.g., "America/New_York"). Defaults to local timezone. */
	timezone?: string;
	/** Diameter in px. */
	size?: number;
}

/**
 * Small analog clock face. Updates every second. Sage/cream COZY1.0 palette.
 * Hour-tick ring; hour, minute, second hands.
 *
 * Reads h/m/s in the supplied IANA timezone via Intl.DateTimeFormat parts.
 */
export function AnalogClock({ timezone, size = 88 }: AnalogClockProps) {
	const [now, setNow] = useState(() => new Date());

	useEffect(() => {
		const timer = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(timer);
	}, []);

	const { hours, minutes, seconds } = getTimeParts(now, timezone);
	const hourAngle = ((hours % 12) + minutes / 60) * 30; // 360 / 12
	const minuteAngle = (minutes + seconds / 60) * 6; // 360 / 60
	const secondAngle = seconds * 6;

	const r = 50;
	const cx = 50;
	const cy = 50;

	return (
		<svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" className="shrink-0">
			{/* White outer ring with medium-gray border */}
			<circle cx={cx} cy={cy} r={r - 1} fill="#FFFFFF" stroke="#9CA3AF" strokeWidth={1} />
			{/* Light warm-brown face */}
			<circle cx={cx} cy={cy} r={r - 6} fill="#B5A088" />

			{/* Hour ticks (12 ticks, longer at 12/3/6/9) */}
			{Array.from({ length: 12 }, (_, i) => {
				const angle = i * 30;
				const isCardinal = i % 3 === 0;
				const inner = isCardinal ? 35 : 39;
				const outer = 42;
				const x1 = cx + inner * Math.sin((angle * Math.PI) / 180);
				const y1 = cy - inner * Math.cos((angle * Math.PI) / 180);
				const x2 = cx + outer * Math.sin((angle * Math.PI) / 180);
				const y2 = cy - outer * Math.cos((angle * Math.PI) / 180);
				return (
					<line
						key={i}
						x1={x1}
						y1={y1}
						x2={x2}
						y2={y2}
						stroke="#FFFFFF"
						strokeWidth={isCardinal ? 1.8 : 1.1}
						strokeLinecap="round"
					/>
				);
			})}

			{/* Hour hand */}
			<line
				x1={cx}
				y1={cy}
				x2={cx}
				y2={cy - 22}
				stroke="#FFFFFF"
				strokeWidth={3}
				strokeLinecap="round"
				transform={`rotate(${hourAngle} ${cx} ${cy})`}
			/>
			{/* Minute hand */}
			<line
				x1={cx}
				y1={cy}
				x2={cx}
				y2={cy - 32}
				stroke="#FFFFFF"
				strokeWidth={2.2}
				strokeLinecap="round"
				transform={`rotate(${minuteAngle} ${cx} ${cy})`}
			/>
			{/* Second hand */}
			<line
				x1={cx}
				y1={cy + 5}
				x2={cx}
				y2={cy - 34}
				stroke="#FFFFFF"
				strokeWidth={1}
				strokeLinecap="round"
				transform={`rotate(${secondAngle} ${cx} ${cy})`}
			/>

			<circle cx={cx} cy={cy} r={2.2} fill="#FFFFFF" />
		</svg>
	);
}

function getTimeParts(date: Date, timezone?: string) {
	if (!timezone) {
		return {
			hours: date.getHours(),
			minutes: date.getMinutes(),
			seconds: date.getSeconds(),
		};
	}
	const fmt = new Intl.DateTimeFormat("en-US", {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
		timeZone: timezone,
	});
	const parts = fmt.formatToParts(date);
	const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "0");
	const h = get("hour");
	return {
		hours: h === 24 ? 0 : h,
		minutes: get("minute"),
		seconds: get("second"),
	};
}
