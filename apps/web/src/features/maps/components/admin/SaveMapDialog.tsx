/**
 * SaveMapDialog — the one confirm step between the map draft and the database.
 * Opens for "Save Map" and for leaving the builder with unsaved changes.
 */

import { Button } from "@/components";
import { useEffect } from "react";
import type { SaveMapDialogState } from "../../hooks/admin-mode/useAdminModeToggle";
import { describeDraftChanges } from "../../lib/draft-payload";

interface SaveMapDialogProps {
	dialog: SaveMapDialogState | null;
	onSave: () => void;
	onDiscard: () => void;
	onKeepEditing: () => void;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function SaveMapDialog({ dialog, onSave, onDiscard, onKeepEditing }: SaveMapDialogProps) {
	const isOpen = dialog !== null;
	const saving = dialog?.saving ?? false;

	// Keys stay in the dialog: the builder's shortcuts (Delete, Ctrl+Z, tool
	// keys) must not act on the map behind it.
	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			e.stopPropagation();
			if (e.key === "Escape" && !saving) {
				e.preventDefault();
				onKeepEditing();
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [isOpen, saving, onKeepEditing]);

	if (!dialog) return null;

	const lines = describeDraftChanges(dialog.summary);
	const deletedSpaces = dialog.summary.deletedSpaceIds.length;
	const totals = dialog.impact?.totals;
	const leaving = dialog.mode === "leave";

	return (
		// biome-ignore lint/a11y/useSemanticElements: react-managed conditional render, native <dialog> requires imperative show()/showModal() API
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="save-map-dialog-title"
			data-testid="save-map-dialog"
			className="fixed inset-0 z-50 flex items-center justify-center"
		>
			<div className="absolute inset-0 bg-black/50" aria-hidden="true" />

			<div className="relative bg-card rounded-2xl shadow-xl p-6 w-full max-w-md mx-4">
				<h2 id="save-map-dialog-title" className="text-lg font-semibold text-foreground mb-2">
					{leaving ? "Save your changes?" : "Save this map?"}
				</h2>
				<p className="text-sm text-muted-foreground mb-3">
					{leaving
						? "You have changes that are not saved yet."
						: "Nothing is stored until you save."}
				</p>

				<ul data-testid="save-map-summary" className="text-sm text-foreground space-y-1 mb-4">
					{lines.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>

				{deletedSpaces > 0 && (
					<div
						data-testid="save-map-impact"
						className="text-sm rounded-xl border border-red-200 bg-red-50 text-red-800 p-3 mb-4"
					>
						{dialog.impactLoading && "Checking reservations on the removed spaces…"}
						{!dialog.impactLoading && !totals && (
							<>
								Saving removes {plural(deletedSpaces, "stored space", "stored spaces")}. Their
								reservations will be cancelled.
							</>
						)}
						{totals && totals.activeReservations > 0 && (
							<>
								Saving removes {plural(totals.spaces, "space", "spaces")} and cancels{" "}
								{plural(totals.activeReservations, "reservation", "reservations")} for{" "}
								{plural(totals.affectedUsers, "person", "people")}.
								{totals.googleSyncedSpaces > 0 &&
									` ${plural(totals.googleSyncedSpaces, "space is", "spaces are")} synced with Google Calendar.`}
							</>
						)}
						{totals && totals.activeReservations === 0 && (
							<>
								Saving removes {plural(totals.spaces, "space", "spaces")}. No reservations are
								affected.
							</>
						)}
					</div>
				)}

				{dialog.error && (
					<div
						role="alert"
						data-testid="save-map-error"
						className="text-sm rounded-xl border border-red-200 bg-red-50 text-red-800 p-3 mb-4"
					>
						<p>{dialog.error.message}</p>
						{dialog.error.details.length > 0 && (
							<ul className="list-disc pl-5 mt-1">
								{dialog.error.details.map((detail) => (
									<li key={detail}>{detail}</li>
								))}
							</ul>
						)}
					</div>
				)}

				<div className="flex gap-3">
					<Button variant="secondary" className="flex-1" onClick={onKeepEditing} disabled={saving}>
						Keep editing
					</Button>
					<Button variant="danger" className="flex-1" onClick={onDiscard} disabled={saving}>
						Discard
					</Button>
					<Button
						variant="primary"
						className="flex-1"
						onClick={onSave}
						disabled={saving || dialog.impactLoading}
					>
						{saving ? "Saving…" : "Save"}
					</Button>
				</div>
			</div>
		</div>
	);
}
