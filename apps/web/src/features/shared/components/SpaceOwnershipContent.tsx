/**
 * SpaceOwnershipContent - Space ownership editor
 *
 * Standalone editor with its own Save/Cancel buttons; manages mutations
 * internally. Used by Places SpaceDetailPanel.
 */

import { DetailSection } from "@/components/layout/DetailPanel";
import { SpaceOwnerCard, UserSearchInput, type UserSummary } from "@/components/ui";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Input } from "@/components/ui/Input";
import { type ScheduledRelease, type SpaceOwner, spacesApi, usersApi } from "@/lib/api";
import { getLocalDateString } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

interface SpaceOwnershipContentProps {
	spaceId: string;
	spaceOwner?: SpaceOwner;
}

/**
 * Content for the "Space Owner & Assignees" tab.
 */
export function SpaceOwnershipContent({ spaceId, spaceOwner }: SpaceOwnershipContentProps) {
	const queryClient = useQueryClient();

	// Pending space owner change:
	// undefined = no change, null = remove, string = new user ID
	const [pendingSpaceOwnerId, setPendingSpaceOwnerId] = useState<string | null | undefined>(
		undefined,
	);

	// Local state for restriction settings
	const [restrictionDisabled, setRestrictionDisabled] = useState(false);
	const [scheduledReleases, setScheduledReleases] = useState<ScheduledRelease[]>([]);

	// ─── Sync local state when props change ───
	useEffect(() => {
		if (spaceOwner) {
			setRestrictionDisabled(spaceOwner.restriction_disabled);
			setScheduledReleases(spaceOwner.scheduled_releases || []);
		} else {
			setRestrictionDisabled(false);
			setScheduledReleases([]);
		}
	}, [spaceOwner]);

	// ─── Determine current owner ID ───
	const currentOwnerId =
		pendingSpaceOwnerId !== undefined ? pendingSpaceOwnerId : (spaceOwner?.user_id ?? null);

	// ─── Fetch owner user data ───
	const { data: ownerUser } = useQuery({
		queryKey: ["users", currentOwnerId],
		queryFn: () => usersApi.getById(currentOwnerId as string),
		enabled: !!currentOwnerId,
	});

	// Fetch pending space owner user data (when selecting new owner)
	const { data: pendingSpaceOwnerUser } = useQuery({
		queryKey: ["users", pendingSpaceOwnerId],
		queryFn: () => usersApi.getById(pendingSpaceOwnerId as string),
		enabled: !!pendingSpaceOwnerId,
	});

	// ─── Display user resolution ───
	const displaySpaceOwnerUser =
		pendingSpaceOwnerId !== undefined ? pendingSpaceOwnerUser : ownerUser;

	// ─── Mutation ───
	const updateMutation = useMutation({
		mutationFn: (newSpaceOwner: SpaceOwner | null) =>
			spacesApi.update(spaceId, {
				space_owner: newSpaceOwner ?? undefined,
			}),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["space", spaceId] });
			queryClient.invalidateQueries({ queryKey: ["spaces"] });
			setPendingSpaceOwnerId(undefined);
		},
	});

	// ─── Change tracking ───
	const settingsChanged = spaceOwner
		? restrictionDisabled !== spaceOwner.restriction_disabled ||
			JSON.stringify(scheduledReleases) !== JSON.stringify(spaceOwner.scheduled_releases || [])
		: false;

	const hasChanges = pendingSpaceOwnerId !== undefined || settingsChanged;

	// ─── Pending removal detection ───
	const isPendingRemoval = pendingSpaceOwnerId === null;

	// ─── Whether to show settings section ───
	const showSettings = !!spaceOwner && pendingSpaceOwnerId !== null;

	// ─── Handlers ───
	const handleSelectSpaceOwner = (user: UserSummary) => {
		setPendingSpaceOwnerId(user._id);
	};

	const handleRemoveSpaceOwner = () => {
		setPendingSpaceOwnerId(null);
	};

	const handleAddScheduledRelease = () => {
		const today = getLocalDateString();
		setScheduledReleases([...scheduledReleases, { start_date: today }]);
	};

	const handleRemoveScheduledRelease = (index: number) => {
		setScheduledReleases(scheduledReleases.filter((_, i) => i !== index));
	};

	const handleUpdateScheduledRelease = (
		index: number,
		field: "start_date" | "end_date",
		value: string,
	) => {
		const newReleases = [...scheduledReleases];
		if (field === "end_date" && !value) {
			const { end_date, ...rest } = newReleases[index];
			newReleases[index] = rest;
		} else {
			newReleases[index] = { ...newReleases[index], [field]: value };
		}
		setScheduledReleases(newReleases);
	};

	// ─── Save / cancel ───
	const handleSave = () => {
		if (pendingSpaceOwnerId === null) {
			updateMutation.mutate(null);
		} else if (pendingSpaceOwnerId !== undefined) {
			updateMutation.mutate({
				user_id: pendingSpaceOwnerId,
				restriction_disabled: false,
				scheduled_releases: [],
			});
		} else if (settingsChanged && spaceOwner) {
			updateMutation.mutate({
				user_id: spaceOwner.user_id,
				restriction_disabled: restrictionDisabled,
				scheduled_releases: scheduledReleases,
			});
		}
	};

	const handleCancel = () => {
		setPendingSpaceOwnerId(undefined);
		if (spaceOwner) {
			setRestrictionDisabled(spaceOwner.restriction_disabled);
			setScheduledReleases(spaceOwner.scheduled_releases || []);
		}
	};

	return (
		<div className="flex flex-col gap-4 p-4">
			{/* Space Owner Section */}
			<DetailSection title="Space Owner">
				<div className="space-y-3">
					{/* Search is always visible */}
					<UserSearchInput onSelect={handleSelectSpaceOwner} placeholder="Search for users..." />

					{/* Current or pending space owner card */}
					{currentOwnerId && displaySpaceOwnerUser ? (
						<SpaceOwnerCard
							user={displaySpaceOwnerUser}
							onRemove={handleRemoveSpaceOwner}
							isRemoving={updateMutation.isPending}
						/>
					) : isPendingRemoval ? (
						<div className="p-3 rounded-xl border border-dashed border-border text-sm text-muted-foreground">
							Space Owner will be removed when saved
						</div>
					) : currentOwnerId && !displaySpaceOwnerUser ? (
						<div className="p-3 text-sm text-muted-foreground">Loading user...</div>
					) : null}
				</div>
			</DetailSection>

			{/* Space Owner Settings - only show when there's an owner (not pending removal) */}
			{showSettings && (
				<>
					{/* Restriction Toggle */}
					<DetailSection title="Restriction Settings">
						<div className="space-y-3">
							<Checkbox
								checked={restrictionDisabled}
								onChange={setRestrictionDisabled}
								label="Release space for booking"
							/>
							<p className="text-xs text-muted-foreground">
								{restrictionDisabled
									? "Space is currently open for anyone to book."
									: "Space is restricted to the owner only."}
							</p>
						</div>
					</DetailSection>

					{/* Scheduled Releases */}
					<DetailSection title="Scheduled Releases">
						<div className="space-y-3">
							{scheduledReleases.length === 0 ? (
								<p className="text-xs text-muted-foreground">
									No scheduled releases. Add a time window when this space will be available for
									booking.
								</p>
							) : (
								<div className="space-y-2">
									{scheduledReleases.map((release, index) => (
										<div key={index} className="flex items-center gap-2 p-2 rounded-lg bg-muted/50">
											<div className="flex-1 flex items-center gap-2">
												<div className="flex-1">
													<label
														htmlFor={`release-start-${index}`}
														className="block text-xs text-muted-foreground mb-1"
													>
														Start
													</label>
													<Input
														id={`release-start-${index}`}
														type="date"
														value={release.start_date}
														onChange={(e) =>
															handleUpdateScheduledRelease(index, "start_date", e.target.value)
														}
														className="text-xs"
													/>
												</div>
												<div className="flex-1">
													<label
														htmlFor={`release-end-${index}`}
														className="block text-xs text-muted-foreground mb-1"
													>
														End <span className="opacity-50">(optional)</span>
													</label>
													<Input
														id={`release-end-${index}`}
														type="date"
														value={release.end_date || ""}
														onChange={(e) =>
															handleUpdateScheduledRelease(index, "end_date", e.target.value)
														}
														placeholder="Indefinite"
														className="text-xs"
													/>
												</div>
											</div>
											<button
												type="button"
												onClick={() => handleRemoveScheduledRelease(index)}
												className="p-1.5 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-100 transition-colors"
												title="Remove release"
											>
												<X className="w-4 h-4" />
											</button>
										</div>
									))}
								</div>
							)}
							<Button
								variant="secondary"
								size="sm"
								onClick={handleAddScheduledRelease}
								className="w-full"
							>
								<Plus className="w-4 h-4 mr-1" />
								Add Scheduled Release
							</Button>
						</div>
					</DetailSection>
				</>
			)}

			{/* Save/Cancel Buttons */}
			{hasChanges && (
				<div className="flex gap-2 pt-2">
					<Button
						variant="secondary"
						size="sm"
						onClick={handleCancel}
						disabled={updateMutation.isPending}
					>
						Cancel
					</Button>
					<Button
						variant="pop"
						size="sm"
						onClick={handleSave}
						disabled={updateMutation.isPending}
						isLoading={updateMutation.isPending}
					>
						Save Changes
					</Button>
				</div>
			)}
		</div>
	);
}
