import { useState } from "react";
import { AdminSettingsSection } from "@/components";
import type { SpaceType } from "@/lib/api";
import { BookingPolicyForm, type ResolvedBookingPolicy } from "./BookingPolicyForm";

interface BuildingPolicyEditorProps {
	/** Space types to show (AOIs are filtered out by the caller — never bookable) */
	spaceTypes: SpaceType[];
	/** Fully resolved effective policy per space type id */
	effectivePolicies: Record<string, ResolvedBookingPolicy>;
	/** Called with the space type id and the full updated policy */
	onChange: (spaceTypeId: string, policy: ResolvedBookingPolicy) => void;
	/** Whether save is in progress */
	isLoading?: boolean;
}

/**
 * BuildingPolicyEditor — per-SpaceType booking policies for a Building.
 *
 * One accordion row per space type. Each form shows the EFFECTIVE policy
 * pre-filled (no override UI); edits report up and the parent saves the
 * complete policy into `Building.space_type_policies`.
 */
export function BuildingPolicyEditor({
	spaceTypes,
	effectivePolicies,
	onChange,
	isLoading = false,
}: BuildingPolicyEditorProps) {
	const [expandedType, setExpandedType] = useState<string | null>(null);

	if (spaceTypes.length === 0) {
		return (
			<div className="text-center py-8 text-muted-foreground">
				<p>Space types are still loading.</p>
			</div>
		);
	}

	return (
		<div className="space-y-4">
			<AdminSettingsSection
				title="Booking Policies"
				description="Booking rules for each space type in this building — these apply to all floors and spaces within it. Individual spaces can be given their own policy from the map."
			>
				<div className="space-y-2">
					{spaceTypes.map((spaceType) => {
						const isExpanded = expandedType === spaceType._id;
						const policy = effectivePolicies[spaceType._id];
						if (!policy) return null;

						return (
							<div key={spaceType._id} className="border border-border rounded-lg overflow-hidden">
								<button
									type="button"
									onClick={() => setExpandedType(isExpanded ? null : spaceType._id)}
									className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/50 transition-colors"
								>
									<div className="flex items-center gap-3">
										<span className="w-8 h-8 rounded-lg bg-primary-100 flex items-center justify-center text-sm font-medium text-primary-700">
											{spaceType.prefix}
										</span>
										<div className="text-left">
											<div className="font-medium text-foreground">{spaceType.name}</div>
											{spaceType.description && (
												<div className="text-xs text-muted-foreground">{spaceType.description}</div>
											)}
										</div>
									</div>
									<svg
										className={`w-4 h-4 text-muted-foreground transition-transform ${
											isExpanded ? "rotate-180" : ""
										}`}
										fill="none"
										viewBox="0 0 24 24"
										stroke="currentColor"
										aria-hidden="true"
									>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											strokeWidth={2}
											d="M19 9l-7 7-7-7"
										/>
									</svg>
								</button>

								{isExpanded && (
									<div className="px-4 pb-4 border-t border-border bg-muted/30">
										<div className="pt-4">
											<BookingPolicyForm
												policy={policy}
												onChange={(next) => onChange(spaceType._id, next)}
												isLoading={isLoading}
											/>
										</div>
									</div>
								)}
							</div>
						);
					})}
				</div>
			</AdminSettingsSection>
		</div>
	);
}
