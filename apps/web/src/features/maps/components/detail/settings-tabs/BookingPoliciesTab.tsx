import { Button } from "@/components";
import type { ResolvedBookingPolicy } from "@/features/places/components/detail/BookingPolicyForm";
import { BuildingPolicyEditor } from "@/features/places/components/detail";
import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import { placesApi } from "@/lib/api";
import type { Place } from "@/lib/api";
import { mergeBookingPolicies } from "@app/core-domain";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface BookingPoliciesTabProps {
	place: Place;
}

/**
 * BookingPoliciesTab — per-space-type booking policies for a Building.
 *
 * The forms show the EFFECTIVE policy pre-filled (defaults → space-type
 * base → this building's saved policy). Saving writes the COMPLETE policy
 * object for every edited type into `space_type_policies` — no partial
 * override tracking. AOIs are excluded (never bookable).
 */
export function BookingPoliciesTab({ place }: BookingPoliciesTabProps) {
	const queryClient = useQueryClient();

	// Edits per space type id — a key existing means "user touched this type"
	const [drafts, setDrafts] = useState<Record<string, ResolvedBookingPolicy>>({});

	const { spaceTypes } = useSpaceTypes();
	const editableTypes = useMemo(() => spaceTypes.filter((t) => t.category !== "aoi"), [spaceTypes]);

	// Effective policy per type: unsaved draft > saved building policy > type base > defaults
	const effectivePolicies = useMemo(() => {
		const result: Record<string, ResolvedBookingPolicy> = {};
		for (const t of editableTypes) {
			result[t._id] =
				drafts[t._id] ??
				(mergeBookingPolicies(
					t.booking_policy,
					place.space_type_policies?.[t._id],
				) as ResolvedBookingPolicy);
		}
		return result;
	}, [editableTypes, drafts, place.space_type_policies]);

	const hasChanges = Object.keys(drafts).length > 0;

	const savePoliciesMutation = useMutation({
		mutationFn: (policies: Record<string, ResolvedBookingPolicy>) =>
			placesApi.update(place._id, {
				space_type_policies: { ...place.space_type_policies, ...policies },
			}),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["places"] });
			queryClient.invalidateQueries({ queryKey: ["place", place._id] });
			setDrafts({});
			toast.success("Booking policies saved");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to save policies");
		},
	});

	const handleChange = (spaceTypeId: string, policy: ResolvedBookingPolicy) => {
		setDrafts((prev) => ({ ...prev, [spaceTypeId]: policy }));
	};

	const handleSave = () => {
		savePoliciesMutation.mutate(drafts);
	};

	const handleDiscard = () => {
		setDrafts({});
	};

	return (
		<>
			<BuildingPolicyEditor
				spaceTypes={editableTypes}
				effectivePolicies={effectivePolicies}
				onChange={handleChange}
				isLoading={savePoliciesMutation.isPending}
			/>

			{/* Save/Discard Footer — sticky so it's visible without scrolling past all accordions */}
			{hasChanges && (
				<div className="sticky bottom-0 border-t border-border bg-background px-6 py-4 -mx-6 mt-6 z-10">
					<div className="max-w-3xl mx-auto flex items-center justify-end gap-3">
						<Button
							variant="outline"
							onClick={handleDiscard}
							disabled={savePoliciesMutation.isPending}
						>
							Discard
						</Button>
						<Button variant="pop" onClick={handleSave} isLoading={savePoliciesMutation.isPending}>
							Save Changes
						</Button>
					</div>
				</div>
			)}
		</>
	);
}
