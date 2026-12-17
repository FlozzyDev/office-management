/**
 * SpaceInfo — viewer-mode details for a single selected space (desks,
 * meeting rooms, offices, parking, Areas of Interest — area clicks select
 * the linked Space and land here too).
 *
 * Layout: full-bleed hero (photo or per-category placeholder art) →
 * title block → always-present facts card → people (owner/assignments) →
 * amenities → booking policy. Admin cog swaps the whole body for
 * EditSpacePanel in the same chrome (mirroring how ReservationDetailPanel
 * takes over the slot).
 *
 * Only reachable in viewer mode — DetailPanel returns null for entity
 * selections while edit mode is active, so there are no edit-mode
 * branches here.
 */

import { usePermissions } from "@/hooks/usePermissions";
import type { BookingPolicyFields, Reservation, Space, SpaceType } from "@/lib/api";
import type { SpaceSlotUsage } from "@app/map-core";
import { useEffect } from "react";
import { useEditorUIStore } from "../../../store/editor-ui-store";
import type { SpaceAvailabilityStatus, SpaceScheduleInfo } from "../../../types";
import { EditSpacePanel } from "../EditSpacePanel";
import { SPACE_ART_ACCENTS } from "../space-art";
import { AutoReleaseCountdown } from "./AutoReleaseCountdown";
import { SpaceAmenitiesSection } from "./SpaceAmenitiesSection";
import { SpaceBookingPolicy } from "./SpaceBookingPolicy";
import { SpaceFactsCard } from "./SpaceFactsCard";
import { SpaceFavoriteStar } from "./SpaceFavoriteStar";
import { AVAILABILITY_PILL, SpaceHero } from "./SpaceHero";
import { SpacePeopleSection } from "./SpacePeopleSection";
import { SpaceSlotsSection } from "./SpaceSlotsSection";

interface SpaceInfoProps {
	spaceId: string;
	spaces: Space[];
	spaceTypes: SpaceType[];
	availability: SpaceAvailabilityStatus | null;
	restrictionLabel: string | null;
	resolvedPolicy: Required<BookingPolicyFields> | null;
	/** Building-level effective policy (no space custom layer) — feeds the
	 *  edit panel's Policy tab "Use building policy" view. */
	buildingPolicy: Required<BookingPolicyFields> | null;
	/** Current/next reservation info — powers the auto-release countdown. */
	scheduleInfo: SpaceScheduleInfo | null;
	/** Slots of this space for the time being viewed */
	slotUsage?: SpaceSlotUsage | null;
	/** The bookings that hold those slots */
	slotHolders?: Reservation[];
	timezone?: string;
	onClose: () => void;
}

export function SpaceInfo({
	spaceId,
	spaces,
	spaceTypes,
	availability,
	restrictionLabel,
	resolvedPolicy,
	buildingPolicy,
	scheduleInfo,
	slotUsage,
	slotHolders,
	timezone,
	onClose,
}: SpaceInfoProps) {
	const space = spaces.find((s) => s._id === spaceId);
	const { hasPermission } = usePermissions();
	const isEditing = useEditorUIStore((s) => s.isSpaceEditPanelOpen);
	const openSpaceEditPanel = useEditorUIStore((s) => s.openSpaceEditPanel);
	const closeSpaceEditPanel = useEditorUIStore((s) => s.closeSpaceEditPanel);

	// Switching to a different space resets the edit panel — the in-flight
	// draft was for the previous space and would clobber the new one's data.
	// biome-ignore lint/correctness/useExhaustiveDependencies: spaceId is the trigger, not a closure value
	useEffect(() => {
		closeSpaceEditPanel();
	}, [spaceId, closeSpaceEditPanel]);

	if (!space) return null;

	const spaceType = spaceTypes.find((t) => t._id === space.space_type_id);
	const category = spaceType?.category ?? "workspace";
	const accent = SPACE_ART_ACCENTS[category];

	const availabilityKey: SpaceAvailabilityStatus | null = !space.is_reservable
		? "not_reservable"
		: availability;
	// Areas of Interest never show an availability pill — an AOI was never
	// a booking target, so "Not Reservable" would read as an error.
	const availPill =
		category !== "aoi" && availabilityKey ? AVAILABILITY_PILL[availabilityKey] : null;

	// "Unavailable" means the viewer can't book this space (owner restriction
	// or space/group assignment). Prefer the server-computed label ("Assigned
	// to Sales") so the red badge isn't a black box.
	const unavailableReason =
		availabilityKey === "unavailable"
			? (restrictionLabel ?? (space.space_owner?.user_id ? "Space Assigned" : null))
			: null;

	// Title-block secondary line: show the alternate identifier when both label
	// and name exist and differ (e.g. label "D-001" + name "Desk near window").
	const showSecondary = !!(space.label && space.name && space.label !== space.name);

	// Swap the entire SpaceInfo body for the edit form when an admin clicks the
	// cog (or hits the "e" hotkey). Same right-column slot, same chrome — only
	// the content changes, mirroring how ReservationDetailPanel takes over from
	// the read-only space view.
	if (isEditing) {
		return (
			<EditSpacePanel
				space={space}
				spaceType={spaceType}
				buildingPolicy={buildingPolicy}
				onCancel={closeSpaceEditPanel}
			/>
		);
	}

	return (
		<div>
			<SpaceHero
				space={space}
				category={category}
				availPill={availPill}
				unavailableReason={unavailableReason}
				canEdit={hasPermission("manage_spaces")}
				onEdit={openSpaceEditPanel}
				onClose={onClose}
			/>

			<div className="px-4 pb-4 pt-4 space-y-4">
				{/* Auto-release countdown — the current reservation hasn't been
				    checked in and the clock is running */}
				<AutoReleaseCountdown reservation={scheduleInfo?.currentReservation ?? null} />

				{/* Title block — category eyebrow in the accent color, large name
				    with the favorite star inline */}
				<div>
					<p className="text-xs font-semibold uppercase tracking-wider" style={{ color: accent }}>
						{spaceType?.name ?? "Space"}
					</p>
					<div className="flex items-center gap-1.5 mt-0.5">
						<h3 className="text-lg font-semibold text-gray-900 truncate">
							{space.label || space.name || "Space"}
						</h3>
						<SpaceFavoriteStar space={space} />
					</div>
					{showSecondary && <p className="text-sm text-gray-500 mt-0.5 truncate">{space.name}</p>}
				</div>

				{/* Informational description (AOIs) — PLAIN TEXT: rendered through
				    React's default escaping, never as HTML. whitespace-pre-line
				    keeps author line breaks without allowing markup. */}
				{space.description && (
					<p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
						{space.description}
					</p>
				)}

				{space.is_reservable && slotUsage && slotUsage.total > 1 && (
					<SpaceSlotsSection usage={slotUsage} holders={slotHolders ?? []} timezone={timezone} />
				)}

				{/* At a glance — always present so the panel never feels empty */}
				<SpaceFactsCard space={space} spaceType={spaceType} category={category} />

				{/* Owner + assignments */}
				<SpacePeopleSection
					space={space}
					isWorkspace={category === "workspace" || category === "spot"}
				/>

				{/* Amenities */}
				<SpaceAmenitiesSection amenityIds={space.amenity_ids} />

				{/* Booking policy (reservable spaces only) */}
				{space.is_reservable && resolvedPolicy && (
					<SpaceBookingPolicy policy={resolvedPolicy} spaceTypeName={spaceType?.name} />
				)}
			</div>
		</div>
	);
}
