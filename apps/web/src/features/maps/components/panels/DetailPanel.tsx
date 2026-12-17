import { Button, Input } from "@/components";
import type {
	BookingPolicyFields,
	IconTemplate,
	ObjectTemplate,
	Reservation,
	Space,
	SpaceType,
} from "@/lib/api";
import { cn } from "@/lib/utils";
import { type SpaceSlotUsage, snapToNearestWall } from "@app/map-core";
import { useEffect, useId, useState } from "react";
import { MIN_WINDOW_LENGTH_PX, setWindowLength, windowLength } from "../../lib/window-geometry";
import { useEditorUIStore } from "../../store/editor-ui-store";
import { useSelectionStore } from "../../store/selection-store";
import { useWindowEditStore } from "../../store/window-edit-store";
import { SpaceInfo } from "./space-info";
import type {
	IconInstance,
	ObjectInstance,
	SpaceAvailabilityStatus,
	SpaceScheduleInfo,
	SpaceVisualInstance,
} from "../../types";
import { getDraft, useMapDraftStore } from "../../store/map-draft-store";

interface DetailPanelProps {
	isEditMode: boolean;
	spaces: Space[];
	spaceVisuals: SpaceVisualInstance[];
	spaceTypes: SpaceType[];
	icons: IconInstance[];
	objects: ObjectInstance[];
	iconTemplates: Map<string, IconTemplate>;
	objectTemplates: Map<string, ObjectTemplate>;
	spaceAvailability: Map<string, SpaceAvailabilityStatus>;
	/** Why a space is restricted for this viewer ("Assigned to Sales") */
	restrictionLabels?: Map<string, string>;
	/**
	 * Booking policy resolved for the currently-selected space (space-type
	 * defaults merged with building + per-space custom layers). Null when
	 * nothing is selected or the space has no type. The Reserve button itself
	 * lives in the timeline now — this panel only surfaces the policy as info.
	 */
	resolvedPolicy?: Required<BookingPolicyFields> | null;
	/** Building-level effective policy (WITHOUT the space's custom layer) —
	 *  what "Use building policy" shows in the edit panel's Policy tab. */
	buildingPolicy?: Required<BookingPolicyFields> | null;
	/** Per-space schedule info (current/next reservation) — powers the
	 *  auto-release countdown for pending check-ins. */
	spaceScheduleInfo?: Map<string, SpaceScheduleInfo>;
	/** Slots taken and open per space, and the bookings holding them, for the time viewed */
	spaceSlotUsage?: Map<string, SpaceSlotUsage>;
	spaceSlotHolders?: Map<string, Reservation[]>;
	timezone?: string;
	onClose: () => void;
	onDelete?: (id: string, type: "space" | "icon" | "object" | "filler" | "label") => void;
}

export function DetailPanel({
	isEditMode,
	spaces,
	spaceTypes,
	icons,
	objects,
	iconTemplates,
	objectTemplates,
	spaceAvailability,
	restrictionLabels,
	resolvedPolicy,
	buildingPolicy,
	spaceScheduleInfo,
	spaceSlotUsage,
	spaceSlotHolders,
	timezone,
	onClose,
	onDelete,
}: DetailPanelProps) {
	const selection = useSelectionStore((s) => s.selection);
	const isSpaceEditPanelOpen = useEditorUIStore((s) => s.isSpaceEditPanelOpen);

	if (selection.type === "none") return null;
	// Areas no longer have their own selection — clicking an area selects its
	// linked Space (entities/space) and the panel shows the Space's details.
	// The "section" branch is unreachable in practice; defensive return.
	if (selection.type === "section") return null;
	// In admin mode, dedicated floating panels (SpaceEditPanel, IconEditPanel,
	// ObjectEditPanel, DoorEditPanel) own entity + door rendering. This panel
	// is viewer-mode only for entities so users can browse details.
	if (isEditMode && selection.type === "entities") return null;
	if (isEditMode && selection.type === "door") return null;

	// When EditSpacePanel is mounted (single space + cog open) the wrapper
	// switches to flex-col layout so EditSpacePanel can pin its Save/Cancel
	// footer to the bottom. All other panels keep the simpler scrolling layout.
	const isSpaceEditOpen =
		isSpaceEditPanelOpen &&
		selection.type === "entities" &&
		selection.itemType === "space" &&
		selection.ids.length === 1;

	return (
		<div
			data-testid="map-detail-panel"
			data-fit-inset="right"
			className={cn(
				"absolute top-[84px] right-4 z-20 w-[380px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-14rem)] bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl shadow-lg shadow-black/5",
				isSpaceEditOpen ? "flex flex-col overflow-hidden" : "overflow-y-auto",
			)}
		>
			{selection.type === "entities" && selection.ids.length > 1 && (
				<div className="p-4 space-y-3">
					<PanelHeader
						title={`${selection.ids.length} items selected`}
						subtitle={selection.itemType}
						onClose={onClose}
					/>
					{isEditMode && onDelete && (
						<>
							<div className="border-t border-gray-100" />
							<DeleteButton
								onClick={() => {
									for (const id of selection.ids) {
										onDelete(id, selection.itemType);
									}
								}}
							/>
						</>
					)}
				</div>
			)}

			{selection.type === "entities" &&
				selection.ids.length === 1 &&
				selection.itemType === "space" && (
					<SpaceInfo
						spaceId={selection.ids[0]}
						spaces={spaces}
						spaceTypes={spaceTypes}
						availability={spaceAvailability.get(selection.ids[0]) ?? null}
						restrictionLabel={restrictionLabels?.get(selection.ids[0]) ?? null}
						resolvedPolicy={resolvedPolicy ?? null}
						buildingPolicy={buildingPolicy ?? null}
						scheduleInfo={spaceScheduleInfo?.get(selection.ids[0]) ?? null}
						slotUsage={spaceSlotUsage?.get(selection.ids[0]) ?? null}
						slotHolders={spaceSlotHolders?.get(selection.ids[0])}
						timezone={timezone}
						onClose={onClose}
					/>
				)}

			{selection.type === "entities" &&
				selection.ids.length === 1 &&
				selection.itemType === "icon" && (
					<IconInfo
						iconId={selection.ids[0]}
						icons={icons}
						iconTemplates={iconTemplates}
						isEditMode={isEditMode}
						onClose={onClose}
						onDelete={onDelete ? () => onDelete(selection.ids[0], "icon") : undefined}
					/>
				)}

			{selection.type === "entities" &&
				selection.ids.length === 1 &&
				selection.itemType === "object" && (
					<ObjectInfo
						objectId={selection.ids[0]}
						objects={objects}
						objectTemplates={objectTemplates}
						isEditMode={isEditMode}
						onClose={onClose}
						onDelete={onDelete ? () => onDelete(selection.ids[0], "object") : undefined}
					/>
				)}

			{selection.type === "door" && <DoorInfo onClose={onClose} />}

			{selection.type === "window" && (
				<WindowInfo windowId={selection.windowId} onClose={onClose} />
			)}
		</div>
	);
}

// ── Shared ──────────────────────────────────────────────────────────

function PanelHeader({
	title,
	subtitle,
	onClose,
}: {
	title: string;
	subtitle?: string;
	onClose: () => void;
}) {
	return (
		<div className="flex items-start justify-between">
			<div className="min-w-0">
				<h3 className="text-sm font-semibold text-gray-900 truncate">{title}</h3>
				{subtitle && <p className="text-xs text-gray-500 truncate">{subtitle}</p>}
			</div>
			<button
				type="button"
				onClick={onClose}
				className="p-1 text-gray-400 hover:text-gray-600 rounded-lg transition-colors shrink-0"
				aria-label="Close"
			>
				<svg
					className="w-4 h-4"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M6 18L18 6M6 6l12 12"
					/>
				</svg>
			</button>
		</div>
	);
}

function DeleteButton({ onClick }: { onClick: () => void }) {
	return (
		<Button
			variant="outline"
			size="sm"
			className="w-full text-red-600 border-red-200 hover:bg-red-50"
			onClick={onClick}
		>
			Delete
		</Button>
	);
}

// ── Icon ────────────────────────────────────────────────────────────

function IconInfo({
	iconId,
	icons,
	iconTemplates,
	isEditMode,
	onClose,
	onDelete,
}: {
	iconId: string;
	icons: IconInstance[];
	iconTemplates: Map<string, IconTemplate>;
	isEditMode: boolean;
	onClose: () => void;
	onDelete?: () => void;
}) {
	const icon = icons.find((i) => i.id === iconId);
	const template = icon?.templateId ? iconTemplates.get(icon.templateId) : null;

	return (
		<div className="p-4 space-y-3">
			<PanelHeader
				title={template?.name ?? icon?.name ?? "Icon"}
				subtitle="Icon"
				onClose={onClose}
			/>
			{isEditMode && onDelete && (
				<>
					<div className="border-t border-gray-100" />
					<DeleteButton onClick={onDelete} />
				</>
			)}
		</div>
	);
}

// ── Object ──────────────────────────────────────────────────────────

function ObjectInfo({
	objectId,
	objects,
	objectTemplates,
	isEditMode,
	onClose,
	onDelete,
}: {
	objectId: string;
	objects: ObjectInstance[];
	objectTemplates: Map<string, ObjectTemplate>;
	isEditMode: boolean;
	onClose: () => void;
	onDelete?: () => void;
}) {
	const obj = objects.find((o) => o.id === objectId);
	const template = obj?.templateId ? objectTemplates.get(obj.templateId) : null;

	return (
		<div className="p-4 space-y-3">
			<PanelHeader title={template?.name ?? "Object"} subtitle="Object" onClose={onClose} />
			{isEditMode && onDelete && (
				<>
					<div className="border-t border-gray-100" />
					<DeleteButton onClick={onDelete} />
				</>
			)}
		</div>
	);
}

// ── Door ────────────────────────────────────────────────────────────

function DoorInfo({ onClose }: { onClose: () => void }) {
	return (
		<div className="p-4 space-y-3">
			<PanelHeader title="Door" onClose={onClose} />
		</div>
	);
}

// ── Window ──────────────────────────────────────────────────────────

function WindowInfo({ windowId, onClose }: { windowId: string; onClose: () => void }) {
	const w = useMapDraftStore((s) => s.doc.windows.get(windowId));
	const lengthId = useId();
	const length = w ? Math.round(windowLength(w)) : 0;
	const [text, setText] = useState(String(length));

	useEffect(() => {
		setText(String(length));
	}, [length]);

	const commit = () => {
		const typed = Number(text);
		const foundation = getDraft().foundation;
		const mid = w ? { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 } : null;
		const snap = mid && foundation ? snapToNearestWall(mid, foundation, 30) : null;
		const next =
			w && snap && text.trim() && Number.isFinite(typed)
				? setWindowLength(w, { from: snap.segFrom, to: snap.segTo }, typed)
				: null;
		if (!w || !next || Math.round(windowLength(next)) === length) {
			setText(String(length));
			return;
		}
		const store = useWindowEditStore.getState();
		store.pushHistory();
		store.updateWindow(windowId, next.x1, next.y1, next.x2, next.y2, w.wallType);
	};

	return (
		<div className="p-4 space-y-3">
			<PanelHeader title="Window" onClose={onClose} />
			<div>
				<label htmlFor={lengthId} className="block text-xs font-medium text-muted-foreground mb-1">
					Length (px)
				</label>
				<Input
					id={lengthId}
					type="number"
					inputMode="numeric"
					min={MIN_WINDOW_LENGTH_PX}
					value={text}
					onChange={(e) => setText(e.target.value)}
					onBlur={commit}
					onKeyDown={(e) => {
						if (e.key === "Enter") commit();
					}}
					className="text-sm"
					data-testid="window-length-input"
				/>
				<p className="mt-1 text-xs text-muted-foreground">Minimum {MIN_WINDOW_LENGTH_PX} px</p>
			</div>
		</div>
	);
}
