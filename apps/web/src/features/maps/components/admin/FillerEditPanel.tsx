/**
 * FillerEditPanel — admin mode floating panel for a selected wall-filler.
 *
 * Wall fillers are decorative polygons drawn from Walls → Filler. They have
 * no name and no other config — just a type chip, an "Edit Wall Filler Shape"
 * toggle that enters/exits section vertex edit mode, and a delete button.
 *
 * Delete is gated behind a confirm modal, matching the pattern used for
 * spaces / icons / objects.
 */

import { Button, DetailPanel, DetailSection } from "@/components";
import { ConfirmModal } from "@/components/modals/ConfirmModal";
import { Pencil, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useFillerUIStore } from "../../store/filler-ui-store";
import { useSectionEditStore } from "../../store/section-edit-store";
import { useSelectionStore } from "../../store/selection-store";

interface FillerEditPanelProps {
	fillerId: string;
	onClose: () => void;
}

export function FillerEditPanel({ fillerId, onClose }: FillerEditPanelProps) {
	const editingSectionId = useSectionEditStore((s) => s.editingSectionId);
	const isEditingShape = editingSectionId === fillerId;
	const [confirmOpen, setConfirmOpen] = useState(false);
	const pendingDeleteFillerId = useFillerUIStore((s) => s.pendingDeleteFillerId);

	const handleToggleShapeEdit = useCallback(() => {
		const store = useSectionEditStore.getState();
		if (isEditingShape) {
			store.exitSectionEditMode();
		} else {
			store.enterSectionEditMode(fillerId);
		}
	}, [fillerId, isEditingShape]);

	const handleDeleteClick = useCallback(() => {
		setConfirmOpen(true);
	}, []);

	// Bridge the keyboard Delete intent — useAdminKeyboard sets
	// pendingDeleteFillerId; we open the same confirm modal here.
	useEffect(() => {
		if (pendingDeleteFillerId === fillerId) {
			setConfirmOpen(true);
			useFillerUIStore.getState().clearPendingDelete();
		}
	}, [pendingDeleteFillerId, fillerId]);

	const handleDeleteConfirm = useCallback(() => {
		const store = useSectionEditStore.getState();
		store.deleteSection(fillerId);
		useSelectionStore.getState().clearSelection();
		setConfirmOpen(false);
	}, [fillerId]);

	const handleDeleteCancel = useCallback(() => {
		setConfirmOpen(false);
		useFillerUIStore.getState().clearPendingDelete();
	}, []);

	return (
		<>
			<DetailPanel title="Wall Filler" onClose={onClose} closeStyle="back" width="w-full">
				<DetailSection title="Details">
					<div>
						<span className="block text-xs font-medium text-muted-foreground mb-1">Type</span>
						<span className="inline-block text-sm text-foreground py-1.5 px-3 bg-muted rounded-full">
							Wall Filler
						</span>
					</div>
				</DetailSection>

				<DetailSection title="Actions">
					<div className="space-y-2">
						<Button
							variant={isEditingShape ? "pop" : "secondary"}
							className="w-full"
							onClick={handleToggleShapeEdit}
						>
							<Pencil className="w-4 h-4 mr-2" />
							{isEditingShape ? "Done Editing Shape" : "Edit Wall Filler Shape"}
						</Button>
						<Button variant="danger" className="w-full" onClick={handleDeleteClick}>
							<Trash2 className="w-4 h-4 mr-2" />
							Delete
						</Button>
					</div>
				</DetailSection>
			</DetailPanel>

			<ConfirmModal
				isOpen={confirmOpen}
				onClose={handleDeleteCancel}
				onConfirm={handleDeleteConfirm}
				title="Delete wall filler?"
				message="This filler will be removed from the map. You can undo with Ctrl+Z before saving."
				confirmLabel="Delete"
				variant="danger"
			/>
		</>
	);
}
