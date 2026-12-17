import type { Place } from "@/lib/api";
import { cn, prefersReducedMotion } from "@/lib/utils";
import { getTodayHoursDisplay, isWithinWorkingHours } from "@/lib/working-days";
import { useEffect, useMemo, useState } from "react";
import { AnalogClock } from "./toolbar/AnalogClock";

interface SitePulseCardProps {
	places: Place[];
	selectedPlaceId: string | null;
	organizationName: string;
	className?: string;
}

function pluralize(count: number, noun: string): string {
	return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

/**
 * "Site pulse" — floating glass card on /maps showing the site's clock,
 * live time, open/closed status, and hierarchy counts. Pure display
 * (pointer-events-none) so it never steals clicks from the tree.
 */
export function SitePulseCard({
	places,
	selectedPlaceId,
	organizationName,
	className,
}: SitePulseCardProps) {
	// Resolve which site to show: the selected place's ancestor Site,
	// falling back to the org's first site (most orgs have exactly one).
	const site = useMemo(() => {
		const byId = new Map(places.map((place) => [place._id, place]));
		let current = selectedPlaceId ? byId.get(selectedPlaceId) : undefined;
		while (current && current.type !== "Site") {
			current = current.parent_id ? byId.get(current.parent_id) : undefined;
		}
		return current ?? places.find((place) => place.type === "Site");
	}, [places, selectedPlaceId]);

	const config = site?.working_hours_config;
	const timezone = config?.timezone;

	// 1s tick drives the digital time AND re-evaluates open/closed
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		const interval = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(interval);
	}, []);

	const timeString = useMemo(
		() =>
			new Intl.DateTimeFormat("en-US", {
				hour: "numeric",
				minute: "2-digit",
				...(timezone ? { timeZone: timezone } : {}),
			}).format(now),
		[now, timezone],
	);

	const isOpen = config ? isWithinWorkingHours(config) : false;

	const counts = useMemo(() => {
		let sites = 0;
		let buildings = 0;
		let floors = 0;
		for (const place of places) {
			if (place.type === "Site") sites++;
			else if (place.type === "Building") buildings++;
			else if (place.type === "Floor") floors++;
		}
		return { sites, buildings, floors };
	}, [places]);

	return (
		<div
			className={cn(
				"absolute top-4 left-4 z-20 pointer-events-none select-none",
				"bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl shadow-lg shadow-black/5",
				"p-3 flex items-center gap-3 transition-opacity duration-200",
				!prefersReducedMotion() && "animate-pop",
				className,
			)}
			data-testid="site-pulse-card"
		>
			<AnalogClock timezone={timezone} size={56} />
			<div className="flex flex-col gap-0.5 min-w-0 pr-1">
				<span className="eyebrow truncate">{site?.name ?? organizationName}</span>
				<span className="text-lg font-semibold text-foreground tabular-nums leading-none">
					{timeString}
				</span>
				{config && (
					<span className={`text-[11px] font-medium ${isOpen ? "text-pop-700" : "text-gray-500"}`}>
						{isOpen ? "Open" : "Closed"} · {getTodayHoursDisplay(config)}
					</span>
				)}
				<span className="text-[11px] text-muted-foreground">
					{pluralize(counts.sites, "site")} · {pluralize(counts.buildings, "building")} ·{" "}
					{pluralize(counts.floors, "floor")}
				</span>
			</div>
		</div>
	);
}
