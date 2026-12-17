import { profileApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { WeekStartDay } from "@app/core-domain";
import { Calendar } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const OPTIONS: Array<{ value: WeekStartDay; label: string; sublabel: string; abbr: string }> = [
	{ value: "sunday", label: "Sunday", sublabel: "US standard", abbr: "Sun" },
	{ value: "monday", label: "Monday", sublabel: "ISO standard", abbr: "Mon" },
];

export function ProfileWeekStartCard() {
	const { user: authUser } = useAuthStore();
	const setUser = useAuthStore((state) => state.setUser);
	const [isSaving, setIsSaving] = useState(false);

	const current: WeekStartDay = authUser?.weekStartDay ?? "sunday";

	const handleChange = async (day: WeekStartDay) => {
		if (day === current) return;
		setIsSaving(true);
		try {
			await profileApi.update({ weekStartDay: day });
			if (authUser) setUser({ ...authUser, weekStartDay: day });
			toast.success(`Week now starts on ${day === "sunday" ? "Sunday" : "Monday"}`);
		} catch {
			toast.error("Failed to save week start preference");
		} finally {
			setIsSaving(false);
		}
	};

	return (
		<div className="bg-card border border-gray-100 rounded-2xl p-6 shadow-sm">
			<div className="flex items-center gap-2 mb-4">
				<Calendar className="w-5 h-5 text-blue-600" aria-hidden="true" />
				<div>
					<h3 className="text-sm font-semibold text-foreground">Week Start Day</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						Which day your calendar week begins on
					</p>
				</div>
			</div>

			<div className="grid grid-cols-2 gap-3">
				{OPTIONS.map((opt) => {
					const active = current === opt.value;
					return (
						<button
							key={opt.value}
							type="button"
							onClick={() => handleChange(opt.value)}
							disabled={isSaving}
							className={cn(
								"flex items-center gap-3 p-4 rounded-xl border-2 transition-all cursor-pointer text-left",
								active
									? "border-pop-500 bg-pop-50/60"
									: "border-border hover:border-pop-300 hover:bg-pop-50/30",
								isSaving && "opacity-50 cursor-not-allowed",
							)}
						>
							<div
								className={cn(
									"w-10 h-7 rounded-md border flex items-center justify-center",
									active
										? "bg-pop-100 border-pop-300 text-pop-700"
										: "bg-muted border-border text-foreground",
								)}
							>
								<span className="text-xs font-medium">{opt.abbr}</span>
							</div>
							<div>
								<div className="font-medium text-foreground text-sm">{opt.label}</div>
								<div className="text-xs text-muted-foreground">{opt.sublabel}</div>
							</div>
						</button>
					);
				})}
			</div>
		</div>
	);
}
