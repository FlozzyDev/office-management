import { Button, Card, Checkbox, Input, TabButtons } from "@/components";
import { SpaceOwnerCard, UserSearchInput, type UserSummary } from "@/components/ui";
import { BookingPolicyForm, type ResolvedBookingPolicy } from "@/features/places/components/detail";
import { useAmenities } from "@/hooks/useAmenities";
import { useSetupStatus } from "@/hooks/useSetupStatus";
import {
	type Assignment,
	type BookingPolicyFields,
	type Space,
	type SpaceGroup,
	type SpaceType,
	type SpaceTypeCategory,
	type UpdateSpaceRequest,
	spaceGroupsApi,
	spacesApi,
	usersApi,
} from "@/lib/api";
import { AssignmentsEditor } from "../admin/AssignmentsEditor";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ImagePlus, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { SpaceGoogleCalendarIntegration } from "../detail/SpaceGoogleCalendarIntegration";
import { SpaceQRCodeTab } from "../detail/SpaceQRCodeTab";

type EditSpaceTab = "details" | "policy" | "assignments" | "qr-code" | "integrations";

interface EditSpacePanelProps {
	space: Space;
	spaceType: SpaceType | undefined;
	/** Building-level effective policy for this space's type (WITHOUT the
	 *  space's custom layer) — the Policy tab shows it read-only while the
	 *  space follows the building, and seeds a fresh customization. */
	buildingPolicy?: Required<BookingPolicyFields> | null;
	onCancel: () => void;
}

/**
 * EditSpacePanel — admin-only inline panel that swaps into the same
 * right-column slot as the read-only space view, mirroring how
 * ReservationDetailPanel takes over from SpaceInfo when a reservation
 * is selected. No portal, no centered modal — just different content
 * inside the same floating chrome.
 *
 * Tabs:
 *   - Details: label, name, capacity (when the type allows it),
 *     image (Meeting Room + Area of Interest only), tag, amenities.
 *   - Policy: custom-policy toggle at the top; the building's settings
 *     shown read-only while following, editable when customized.
 *   - Assignments: owner picker + a "coming soon" slot for assignments.
 */
export function EditSpacePanel({
	space,
	spaceType,
	buildingPolicy,
	onCancel,
}: EditSpacePanelProps) {
	// Area of Interest spaces don't model owners or assignments — the
	// concept doesn't apply to non-bookable region overlays. Hide the
	// second tab entirely and never render the assignments editor.
	const isAreaOfInterest = spaceType?.category === "aoi";
	const isMeetingRoom = spaceType?.category === "room";

	// The Integrations tab only shows on meeting rooms when calendar sync is
	// configured; otherwise the per-space link UI has nothing to point at.
	const orgHasCalendarSync = useSetupStatus().data?.googleCalendar ?? false;
	const showIntegrationsTab = isMeetingRoom && orgHasCalendarSync;

	const [activeTab, setActiveTab] = useState<EditSpaceTab>("details");

	const tabOptions = useMemo(() => {
		const tabs: { value: EditSpaceTab; label: string }[] = [{ value: "details", label: "Details" }];
		if (!isAreaOfInterest) {
			// AOIs are never reservable, so booking policy doesn't apply
			tabs.push({ value: "policy", label: "Policy" });
			tabs.push({ value: "assignments", label: "Assignments" });
		}
		tabs.push({ value: "qr-code", label: "QR Code" });
		if (showIntegrationsTab) {
			tabs.push({ value: "integrations", label: "Integrations" });
		}
		return tabs;
	}, [isAreaOfInterest, showIntegrationsTab]);

	// Working copy — committed via spacesApi.update on Save, discarded
	// on Cancel.
	const [draft, setDraft] = useState<UpdateSpaceRequest>({
		label: space.label ?? "",
		name: space.name ?? "",
		description: space.description ?? "",
		capacity: space.capacity ?? null,
		groupId: space.groupId,
		amenity_ids: space.amenity_ids ?? [],
		space_owner: space.space_owner,
		is_reservable: space.is_reservable,
		assignments: space.assignments ?? [],
		restrict_to_assignments: space.restrict_to_assignments ?? false,
		// undefined = untouched; object = custom policy; null = clear (follow building)
		booking_policy: space.booking_policy,
	});

	const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
	const [imagePreview, setImagePreview] = useState<string | null>(space.image_url ?? null);
	const [imageError, setImageError] = useState<string | null>(null);
	const [showUnsavedModal, setShowUnsavedModal] = useState(false);

	useEffect(() => {
		if (!pendingImageFile) {
			setImagePreview(space.image_url ?? null);
			return;
		}
		const url = URL.createObjectURL(pendingImageFile);
		setImagePreview(url);
		return () => URL.revokeObjectURL(url);
	}, [pendingImageFile, space.image_url]);

	const queryClient = useQueryClient();

	const saveMutation = useMutation({
		mutationFn: async () => {
			if (pendingImageFile) {
				await spacesApi.uploadImage(space._id, pendingImageFile);
			}
			return spacesApi.update(space._id, draft);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["spaces"] });
			setShowUnsavedModal(false);
			onCancel();
		},
	});

	// Dirty = the working draft has diverged from the persisted space, OR a
	// new image is queued. Drives the Save button enable state and the
	// unsaved-changes prompt on close.
	const isDirty = useMemo(
		() => isDraftDirty(draft, space) || pendingImageFile !== null,
		[draft, space, pendingImageFile],
	);

	// Closing the panel: clean → close immediately; dirty → prompt the user
	// before discarding their work.
	const handleCancel = useCallback(() => {
		if (saveMutation.isPending) return;
		if (isDirty) {
			setShowUnsavedModal(true);
			return;
		}
		onCancel();
	}, [isDirty, saveMutation.isPending, onCancel]);

	// Enter saves whenever the Save button would be enabled (dirty + not in
	// flight). Skipped when a textarea is focused so newlines still work, and
	// when a modifier is held so shortcut combos pass through. Also fires
	// while the unsaved-changes modal is showing so Enter triggers Save there.
	useEffect(() => {
		if (!isDirty) return;
		if (saveMutation.isPending) return;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Enter") return;
			if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
			const target = e.target as HTMLElement;
			if (target.tagName === "TEXTAREA" || target.isContentEditable) return;
			e.preventDefault();
			saveMutation.mutate();
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isDirty, saveMutation.isPending, saveMutation.mutate]);

	return (
		<>
			<div className="flex flex-col flex-1 min-h-0">
				{/* Header — back arrow + title, mirrors ReservationDetailPanel's
				    "Reservation" header. */}
				<div className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 flex-shrink-0">
					<button
						type="button"
						onClick={handleCancel}
						className="p-1 -ml-1 text-gray-400 hover:text-gray-600 rounded-lg transition-colors"
						aria-label="Back to space details"
						title="Back"
					>
						<ChevronLeft className="w-4 h-4" />
					</button>
					<h3 className="text-sm font-semibold text-gray-900">Edit Space</h3>
				</div>

				{/* Tabs */}
				{tabOptions.length > 1 && (
					<div className="px-4 pt-3 flex-shrink-0">
						<TabButtons<EditSpaceTab>
							options={tabOptions}
							activeTab={activeTab}
							onChange={setActiveTab}
						/>
					</div>
				)}

				{/* Body — scrolls independently so the footer stays glued to the bottom. */}
				<div className="px-4 py-4 flex-1 overflow-y-auto">
					{activeTab === "details" && (
						<DetailsForm
							space={space}
							spaceType={spaceType}
							draft={draft}
							setDraft={setDraft}
							pendingImageFile={pendingImageFile}
							setPendingImageFile={setPendingImageFile}
							imagePreview={imagePreview}
							imageError={imageError}
							setImageError={setImageError}
						/>
					)}
					{!isAreaOfInterest && activeTab === "policy" && (
						<PolicyTab
							spaceTypeName={spaceType?.name}
							buildingPolicy={buildingPolicy ?? null}
							draftPolicy={draft.booking_policy ?? null}
							savedCustomPolicy={space.booking_policy ?? null}
							onChange={(next) => setDraft((d) => ({ ...d, booking_policy: next }))}
						/>
					)}
					{!isAreaOfInterest && activeTab === "assignments" && (
						<AssignmentsForm
							ownerUserId={draft.space_owner?.user_id}
							onSetOwner={(userId) =>
								setDraft((d) => ({
									...d,
									space_owner: userId
										? {
												user_id: userId,
												restriction_disabled: d.space_owner?.restriction_disabled ?? false,
												scheduled_releases: d.space_owner?.scheduled_releases ?? [],
											}
										: undefined,
								}))
							}
							assignments={draft.assignments ?? []}
							onAssignmentsChange={(assignments) => setDraft((d) => ({ ...d, assignments }))}
							restrictToAssignments={draft.restrict_to_assignments ?? false}
							onRestrictChange={(restrict) =>
								setDraft((d) => ({ ...d, restrict_to_assignments: restrict }))
							}
						/>
					)}
					{activeTab === "qr-code" && <SpaceQRCodeTab spaceId={space._id} />}
					{activeTab === "integrations" && showIntegrationsTab && (
						<SpaceGoogleCalendarIntegration
							spaceId={space._id}
							placeId={space.place_id}
							spaceName={space.label || space.name || "Space"}
							googleCalendarSync={space.google_calendar_sync}
							onUpdate={() => {
								/* invalidation handled inside the integration component */
							}}
						/>
					)}
				</div>

				{/* Footer — pinned to the bottom of the panel chrome via the
				    flex-1 body above. Save is disabled until the draft diverges
				    from the persisted space. */}
				<div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-gray-100 flex-shrink-0 bg-white/80">
					{saveMutation.isError && (
						<p className="mr-auto text-xs text-red-600">Save failed. Try again.</p>
					)}
					<Button
						variant="outline"
						size="sm"
						onClick={handleCancel}
						disabled={saveMutation.isPending}
					>
						Cancel
					</Button>
					<Button
						variant="primary"
						size="sm"
						onClick={() => saveMutation.mutate()}
						disabled={saveMutation.isPending || !isDirty}
					>
						{saveMutation.isPending ? (
							<>
								<Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
								Saving…
							</>
						) : (
							"Save"
						)}
					</Button>
				</div>
			</div>

			<UnsavedChangesModal
				isOpen={showUnsavedModal}
				isSaving={saveMutation.isPending}
				onGoBack={() => setShowUnsavedModal(false)}
				onIgnore={() => {
					setShowUnsavedModal(false);
					onCancel();
				}}
				onSave={() => saveMutation.mutate()}
			/>
		</>
	);
}

// ── Dirty check ─────────────────────────────────────────────────────

function isDraftDirty(draft: UpdateSpaceRequest, space: Space): boolean {
	if ((draft.label ?? "") !== (space.label ?? "")) return true;
	if ((draft.name ?? "") !== (space.name ?? "")) return true;
	if ((draft.description ?? "") !== (space.description ?? "")) return true;
	if ((draft.capacity ?? null) !== (space.capacity ?? null)) return true;
	if ((draft.groupId ?? undefined) !== (space.groupId ?? undefined)) return true;
	if ((draft.is_reservable ?? true) !== (space.is_reservable ?? true)) return true;
	// Per-space custom policy: null and undefined both mean "follows building"
	if (
		JSON.stringify(draft.booking_policy ?? null) !== JSON.stringify(space.booking_policy ?? null)
	) {
		return true;
	}
	const draftAmenities = [...(draft.amenity_ids ?? [])].sort();
	const spaceAmenities = [...(space.amenity_ids ?? [])].sort();
	if (draftAmenities.length !== spaceAmenities.length) return true;
	for (let i = 0; i < draftAmenities.length; i++) {
		if (draftAmenities[i] !== spaceAmenities[i]) return true;
	}
	const draftOwner = draft.space_owner?.user_id ?? null;
	const spaceOwner = space.space_owner?.user_id ?? null;
	if (draftOwner !== spaceOwner) return true;
	// Assignments: structural compare is enough (editor rebuilds the array)
	if (JSON.stringify(draft.assignments ?? []) !== JSON.stringify(space.assignments ?? [])) {
		return true;
	}
	if ((draft.restrict_to_assignments ?? false) !== (space.restrict_to_assignments ?? false)) {
		return true;
	}
	return false;
}

// ── Unsaved changes modal ───────────────────────────────────────────

interface UnsavedChangesModalProps {
	isOpen: boolean;
	isSaving: boolean;
	onGoBack: () => void;
	onIgnore: () => void;
	onSave: () => void;
}

function UnsavedChangesModal({
	isOpen,
	isSaving,
	onGoBack,
	onIgnore,
	onSave,
}: UnsavedChangesModalProps) {
	if (!isOpen) return null;
	return (
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
			<Card className="w-full max-w-md mx-4 p-6">
				<div className="flex items-start gap-3">
					<button
						type="button"
						onClick={onGoBack}
						disabled={isSaving}
						className="flex items-center gap-1 -ml-1 -mt-1 px-1.5 py-1 text-xs font-medium text-gray-500 hover:text-gray-800 rounded-lg transition-colors disabled:opacity-50"
						aria-label="Go back"
					>
						<ArrowLeft className="w-4 h-4" aria-hidden="true" />
						Go Back
					</button>
				</div>
				<div className="mt-3">
					<h3 className="text-lg font-semibold text-foreground">Unsaved changes</h3>
					<p className="mt-2 text-sm text-muted-foreground">
						You have unsaved changes on this space. Save them before closing, or discard them and
						lose your edits.
					</p>
				</div>
				<div className="flex gap-3 mt-6">
					<Button
						type="button"
						variant="secondary"
						className="flex-1"
						onClick={onIgnore}
						disabled={isSaving}
					>
						Ignore
					</Button>
					<Button
						type="button"
						variant="primary"
						className="flex-1"
						onClick={onSave}
						disabled={isSaving}
						isLoading={isSaving}
					>
						Save
					</Button>
				</div>
			</Card>
		</div>
	);
}

// ── Policy tab ──────────────────────────────────────────────────────

interface PolicyTabProps {
	spaceTypeName: string | undefined;
	/** Building-level effective policy (no space custom layer) */
	buildingPolicy: Required<BookingPolicyFields> | null;
	/** The draft's custom policy — null/absent = following the building */
	draftPolicy: BookingPolicyFields | null;
	/** The space's PERSISTED custom policy — seeds re-enabling the toggle */
	savedCustomPolicy: BookingPolicyFields | null;
	/** null = follow building; object = full custom policy */
	onChange: (policy: ResolvedBookingPolicy | null) => void;
}

/**
 * PolicyTab — per-space booking policy, binary model:
 *
 * The toggle at the top switches between "follows the building policy"
 * (form shown read-only with the building's settings) and "custom settings"
 * (editable, seeded from the saved custom policy or the building values).
 * Committed with the panel's Save button like every other draft field.
 */
function PolicyTab({
	spaceTypeName,
	buildingPolicy,
	draftPolicy,
	savedCustomPolicy,
	onChange,
}: PolicyTabProps) {
	const isCustom = draftPolicy !== null;

	const handleToggle = (custom: boolean) => {
		if (custom) {
			// Seed from the previously-saved custom policy if there was one,
			// otherwise start from what the building currently applies.
			const seed = savedCustomPolicy ?? buildingPolicy;
			if (seed) onChange({ ...seed } as ResolvedBookingPolicy);
		} else {
			onChange(null);
		}
	};

	const displayed = isCustom ? (draftPolicy as ResolvedBookingPolicy) : buildingPolicy;

	return (
		<div className="space-y-5">
			{/* Custom-policy toggle — the headline control of this tab */}
			<div className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2.5">
				<div className="min-w-0">
					<p className="text-sm font-medium text-gray-800">Custom policy for this space</p>
					<p className="text-xs text-gray-500">
						{isCustom
							? "This space has its own settings — building changes won't affect it."
							: `Following the building policy for ${spaceTypeName ?? "this type"}s.`}
					</p>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={isCustom}
					aria-label="Custom policy for this space"
					onClick={() => handleToggle(!isCustom)}
					className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
						isCustom ? "bg-brand-pop" : "bg-muted-foreground/30"
					}`}
				>
					<span
						className={`inline-block h-4 w-4 transform rounded-full bg-toggle-knob transition-transform ${
							isCustom ? "translate-x-6" : "translate-x-1"
						}`}
					/>
				</button>
			</div>

			{displayed ? (
				<BookingPolicyForm
					policy={displayed}
					onChange={(next) => onChange(next)}
					disabled={!isCustom}
				/>
			) : (
				<p className="text-xs text-gray-500">Policy settings are unavailable for this space.</p>
			)}
		</div>
	);
}

// ── Details form ────────────────────────────────────────────────────

const CATEGORIES_THAT_SHOW_IMAGE = new Set<SpaceTypeCategory>(["room", "aoi"]);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

interface DetailsFormProps {
	space: Space;
	spaceType: SpaceType | undefined;
	draft: UpdateSpaceRequest;
	setDraft: React.Dispatch<React.SetStateAction<UpdateSpaceRequest>>;
	pendingImageFile: File | null;
	setPendingImageFile: (file: File | null) => void;
	imagePreview: string | null;
	imageError: string | null;
	setImageError: (msg: string | null) => void;
}

function DetailsForm({
	space,
	spaceType,
	draft,
	setDraft,
	pendingImageFile,
	setPendingImageFile,
	imagePreview,
	imageError,
	setImageError,
}: DetailsFormProps) {
	const canEditCapacity = !spaceType?.is_single_capacity;
	const showImageUpload = !!spaceType && CATEGORIES_THAT_SHOW_IMAGE.has(spaceType.category);

	const { amenities } = useAmenities();
	const groupsQuery = useQuery({
		queryKey: ["spaceGroups", space.place_id],
		queryFn: () => spaceGroupsApi.listByPlace(space.place_id),
		staleTime: 5 * 60 * 1000,
	});
	const spaceGroups: SpaceGroup[] = groupsQuery.data ?? [];

	const handleImageChange = (file: File) => {
		if (file.size > MAX_IMAGE_BYTES) {
			setImageError("Image must be smaller than 5MB.");
			return;
		}
		if (!file.type.startsWith("image/")) {
			setImageError("File must be an image.");
			return;
		}
		setImageError(null);
		setPendingImageFile(file);
	};

	const toggleAmenity = (id: string) => {
		setDraft((d) => {
			const current = d.amenity_ids ?? [];
			return {
				...d,
				amenity_ids: current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
			};
		});
	};

	return (
		<div className="space-y-5">
			{/* Hero image — Meeting Room / Area of Interest only */}
			{showImageUpload && (
				<div>
					{imagePreview ? (
						<div>
							<img
								src={imagePreview}
								alt={space.label || space.name || "Space"}
								className="w-full aspect-video object-cover rounded-xl border border-gray-100"
							/>
							<div className="mt-2 flex gap-3">
								<label
									htmlFor="edit-space-image-input"
									className="cursor-pointer text-xs font-medium text-pop-700 hover:text-pop-800"
								>
									Replace image
									<input
										id="edit-space-image-input"
										type="file"
										accept="image/*"
										className="sr-only"
										onChange={(e) => {
											const file = e.target.files?.[0];
											if (file) handleImageChange(file);
										}}
									/>
								</label>
								{pendingImageFile && (
									<button
										type="button"
										onClick={() => {
											setPendingImageFile(null);
											setImageError(null);
										}}
										className="text-xs font-medium text-gray-500 hover:text-gray-700"
									>
										Discard new image
									</button>
								)}
							</div>
						</div>
					) : (
						<label
							htmlFor="edit-space-image-input-empty"
							className="flex flex-col items-center justify-center gap-2 w-full aspect-video border-2 border-dashed border-gray-200 rounded-xl cursor-pointer hover:border-pop-500 hover:bg-pop-50/30 transition-colors"
						>
							<ImagePlus className="w-6 h-6 text-gray-400" />
							<span className="text-xs text-gray-500">Click to upload an image</span>
							<span className="text-xs text-gray-400">PNG, JPG up to 5MB</span>
							<input
								id="edit-space-image-input-empty"
								type="file"
								accept="image/*"
								className="sr-only"
								onChange={(e) => {
									const file = e.target.files?.[0];
									if (file) handleImageChange(file);
								}}
							/>
						</label>
					)}
					{imageError && <p className="mt-1.5 text-xs text-red-600">{imageError}</p>}
				</div>
			)}

			{/* BASICS */}
			<section>
				<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
					Basics
				</h4>
				<div className="space-y-3">
					<div>
						<label
							htmlFor="edit-space-label"
							className="block text-xs font-medium text-gray-500 mb-1.5"
						>
							Label
						</label>
						<Input
							id="edit-space-label"
							value={draft.label ?? ""}
							onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
							placeholder="e.g. D-001"
						/>
					</div>
					<div>
						<label
							htmlFor="edit-space-name"
							className="block text-xs font-medium text-gray-500 mb-1.5"
						>
							Name
						</label>
						<Input
							id="edit-space-name"
							value={draft.name ?? ""}
							onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
							placeholder="e.g. Desk near window"
						/>
					</div>
				</div>
			</section>

			{/* DESCRIPTION — AOIs are informational, so they get a free-text
			    description shown to viewers. Plain text only: rendered escaped
			    (never as HTML) and length-capped client + server side. */}
			{spaceType?.category === "aoi" && (
				<section className="border-t border-gray-100 pt-5">
					<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
						Description
					</h4>
					<textarea
						id="edit-space-description"
						value={draft.description ?? ""}
						onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
						maxLength={500}
						rows={4}
						placeholder="What should people know about this area? (e.g. Kitchen — coffee, snacks, and the good sparkling water)"
						className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-sm resize-y focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
						aria-label="Area description"
					/>
					<p className="mt-1 text-[11px] text-gray-400 text-right">
						{(draft.description ?? "").length}/500
					</p>
				</section>
			)}

			{/* RESERVABLE — Areas of Interest are never reservable (server-enforced),
			    so they get an informational note instead of a toggle. */}
			<section className="border-t border-gray-100 pt-5">
				<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
					Reservable
				</h4>
				{spaceType?.category === "aoi" ? (
					<p className="text-xs text-gray-500">
						Areas of Interest are informational — they show on the map but can never be booked.
					</p>
				) : (
					<label className="flex items-center gap-3 cursor-pointer">
						<input
							type="checkbox"
							checked={draft.is_reservable ?? true}
							onChange={(e) => setDraft((d) => ({ ...d, is_reservable: e.target.checked }))}
							className="w-4 h-4 rounded border-gray-200 text-pop-600 focus:ring-pop-500/20"
						/>
						<div className="min-w-0">
							<p className="text-sm text-gray-800">Allow reservations</p>
							<p className="text-xs text-gray-500">
								When off, users can't book this space and it shows as Not Reservable.
							</p>
						</div>
					</label>
				)}
			</section>

			{/* CAPACITY — a reservable-space concept; hidden for AOIs */}
			{spaceType?.category !== "aoi" && (
				<section className="border-t border-gray-100 pt-5">
					<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
						Capacity
					</h4>
					{canEditCapacity ? (
						<Input
							id="edit-space-capacity"
							type="number"
							min={1}
							max={500}
							value={draft.capacity ?? ""}
							onChange={(e) =>
								setDraft((d) => ({
									...d,
									capacity: e.target.value === "" ? null : Number.parseInt(e.target.value, 10),
								}))
							}
							placeholder="e.g. 6"
						/>
					) : (
						<p className="text-sm text-gray-600">
							Fixed at 1 for {spaceType?.name ?? "this space type"}.
						</p>
					)}
				</section>
			)}

			{/* GROUP — groups organize reservable spaces; hidden for AOIs
			    (server also strips group assignments on AOI updates) */}
			{spaceType?.category !== "aoi" && (
				<section className="border-t border-gray-100 pt-5">
					<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
						Group
					</h4>
					{groupsQuery.isLoading ? (
						<p className="text-sm text-gray-500">Loading groups…</p>
					) : spaceGroups.length === 0 ? (
						<p className="text-sm text-gray-500 italic">No groups on this floor yet.</p>
					) : (
						<select
							id="edit-space-group"
							value={draft.groupId ?? ""}
							onChange={(e) => setDraft((d) => ({ ...d, groupId: e.target.value || undefined }))}
							className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-sm focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
						>
							<option value="">No group</option>
							{spaceGroups.map((g) => (
								<option key={g._id} value={g._id}>
									{g.name}
								</option>
							))}
						</select>
					)}
				</section>
			)}

			{/* AMENITIES */}
			<section className="border-t border-gray-100 pt-5">
				<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
					Amenities
				</h4>
				{amenities.length === 0 ? (
					<p className="text-sm text-gray-500 italic">No amenities configured yet.</p>
				) : (
					<div className="flex flex-wrap gap-1.5">
						{amenities.map((amenity) => {
							const selected = draft.amenity_ids?.includes(amenity._id) ?? false;
							return (
								<button
									key={amenity._id}
									type="button"
									onClick={() => toggleAmenity(amenity._id)}
									className={cn(
										"px-3 py-1 rounded-full text-xs font-medium transition-colors border",
										selected
											? "bg-pop-50 text-pop-700 border-pop-200"
											: "bg-white text-gray-600 border-gray-200 hover:border-gray-300",
									)}
								>
									{amenity.name}
								</button>
							);
						})}
					</div>
				)}
			</section>
		</div>
	);
}

// ── Assignments form ────────────────────────────────────────────────

interface AssignmentsFormProps {
	ownerUserId?: string;
	onSetOwner: (userId: string | undefined) => void;
	assignments: Assignment[];
	onAssignmentsChange: (assignments: Assignment[]) => void;
	restrictToAssignments: boolean;
	onRestrictChange: (restrict: boolean) => void;
}

function AssignmentsForm({
	ownerUserId,
	onSetOwner,
	assignments,
	onAssignmentsChange,
	restrictToAssignments,
	onRestrictChange,
}: AssignmentsFormProps) {
	const ownerQuery = useQuery({
		queryKey: ["user", ownerUserId],
		queryFn: () => usersApi.getById(ownerUserId as string),
		enabled: !!ownerUserId,
		staleTime: 60 * 1000,
	});

	const handleSelect = (user: UserSummary) => {
		onSetOwner(user._id);
	};

	return (
		<div className="space-y-5">
			<section>
				<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Owner</h4>
				{ownerUserId ? (
					ownerQuery.isLoading ? (
						<p className="text-sm text-gray-500">Loading owner…</p>
					) : ownerQuery.data ? (
						<SpaceOwnerCard
							user={{
								_id: ownerQuery.data._id,
								firstName: ownerQuery.data.firstName,
								lastName: ownerQuery.data.lastName,
								name: ownerQuery.data.name,
								email: ownerQuery.data.email,
								avatar: ownerQuery.data.avatar,
							}}
							onRemove={() => onSetOwner(undefined)}
						/>
					) : (
						<p className="text-sm text-gray-500">Owner not found.</p>
					)
				) : (
					<>
						<UserSearchInput onSelect={handleSelect} placeholder="Search users…" />
						<p className="mt-2 text-xs text-gray-500">
							The owner has priority access and can release the space on a schedule.
						</p>
					</>
				)}
			</section>

			<section className="border-t border-gray-100 pt-5">
				<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
					Assignments
				</h4>
				<AssignmentsEditor value={assignments} onChange={onAssignmentsChange} />
				<div className="mt-3">
					<Checkbox
						checked={restrictToAssignments}
						onChange={onRestrictChange}
						label="Restrict to assignments"
						description="Only assigned people and teams can reserve this space. Off = assignments are informational only."
					/>
				</div>
			</section>
		</div>
	);
}
