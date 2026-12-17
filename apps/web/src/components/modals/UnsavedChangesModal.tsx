import { Button } from "../ui/Button";

interface UnsavedChangesModalProps {
	isOpen: boolean;
	onDiscard: () => void;
	onCancel: () => void;
}

/**
 * Reusable confirmation modal for unsaved changes.
 * Shows when user tries to navigate away with pending changes.
 */
export function UnsavedChangesModal({ isOpen, onDiscard, onCancel }: UnsavedChangesModalProps) {
	if (!isOpen) return null;

	return (
		// biome-ignore lint/a11y/useSemanticElements: react-managed conditional render, native <dialog> requires imperative show()/showModal() API
		<div
			role="dialog"
			aria-modal="true"
			className="fixed inset-0 z-50 flex items-center justify-center"
		>
			{/* Backdrop */}
			<div
				className="absolute inset-0 bg-black/50"
				onClick={onCancel}
				onKeyDown={(e) => e.key === "Escape" && onCancel()}
				role="button"
				tabIndex={0}
				aria-label="Cancel"
			/>

			{/* Modal */}
			<div className="relative bg-card rounded-2xl shadow-xl p-6 w-full max-w-sm mx-4">
				<h2 className="text-lg font-semibold text-foreground mb-2">Unsaved Changes</h2>
				<p className="text-sm text-muted-foreground mb-6">
					You have unsaved changes. Are you sure you want to leave? Your changes will be lost.
				</p>

				<div className="flex gap-3">
					<Button variant="secondary" className="flex-1" onClick={onCancel}>
						Keep Editing
					</Button>
					<Button variant="danger" className="flex-1" onClick={onDiscard}>
						Discard Changes
					</Button>
				</div>
			</div>
		</div>
	);
}
