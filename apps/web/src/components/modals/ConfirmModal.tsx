import { type ReactNode, useEffect } from "react";
import { Card, Button } from "@/components";

interface ConfirmModalProps {
	isOpen: boolean;
	onClose: () => void;
	onConfirm: () => void;
	title: string;
	message: ReactNode;
	confirmLabel?: string;
	cancelLabel?: string;
	variant?: "danger" | "warning" | "default";
	isLoading?: boolean;
	/** Optional extra content rendered under the message (e.g. a reason field) */
	children?: ReactNode;
}

export function ConfirmModal({
	isOpen,
	onClose,
	onConfirm,
	title,
	message,
	confirmLabel = "Confirm",
	cancelLabel = "Cancel",
	variant = "danger",
	isLoading = false,
	children,
}: ConfirmModalProps) {
	// Enter confirms, Escape cancels. Mirrors the OS-level "default button"
	// behavior so power users can backspace → enter to delete an entity.
	// The confirm action is invoked through the same handler the button uses,
	// so any loading guards there apply equally to keyboard activation.
	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (isLoading) return;
			if (e.key === "Enter") {
				// Let Enter insert newlines when typing in a child textarea
				// (e.g. a reason field) instead of confirming the modal
				if (e.target instanceof HTMLTextAreaElement) return;
				e.preventDefault();
				e.stopPropagation();
				onConfirm();
			} else if (e.key === "Escape") {
				e.preventDefault();
				e.stopPropagation();
				onClose();
			}
		};
		// Capture phase so we win against feature-level keydown handlers
		// (e.g. useAdminKeyboard) that might otherwise consume Enter first.
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [isOpen, isLoading, onConfirm, onClose]);

	if (!isOpen) return null;

	const getConfirmButtonVariant = () => {
		switch (variant) {
			case "danger":
				return "danger";
			case "warning":
				return "secondary";
			default:
				return "primary";
		}
	};

	const getIconColor = () => {
		switch (variant) {
			case "danger":
				return "text-destructive";
			case "warning":
				return "text-warning";
			default:
				return "text-brand-pop";
		}
	};

	const getIconBgColor = () => {
		switch (variant) {
			case "danger":
				return "bg-red-100";
			case "warning":
				return "bg-orange-100";
			default:
				return "bg-brand-pop/10";
		}
	};

	return (
		// biome-ignore lint/a11y/useSemanticElements: react-managed conditional render, native <dialog> requires imperative show()/showModal() API
		<div
			role="dialog"
			aria-modal="true"
			className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
		>
			<Card className="w-full max-w-md mx-4 p-6">
				<div className="flex items-start gap-4">
					<div className={`p-3 rounded-full ${getIconBgColor()}`}>
						{variant === "danger" ? (
							<svg
								className={`w-6 h-6 ${getIconColor()}`}
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								aria-hidden="true"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
								/>
							</svg>
						) : variant === "warning" ? (
							<svg
								className={`w-6 h-6 ${getIconColor()}`}
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								aria-hidden="true"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
								/>
							</svg>
						) : (
							<svg
								className={`w-6 h-6 ${getIconColor()}`}
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								aria-hidden="true"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
								/>
							</svg>
						)}
					</div>
					<div className="flex-1">
						<h3 className="text-lg font-semibold text-foreground">{title}</h3>
						<div className="mt-2 text-sm text-muted-foreground">{message}</div>
						{children && <div className="mt-3">{children}</div>}
					</div>
				</div>
				<div className="flex gap-3 mt-6">
					<Button
						type="button"
						variant="secondary"
						className="flex-1"
						onClick={onClose}
						disabled={isLoading}
					>
						{cancelLabel}
					</Button>
					<Button
						type="button"
						variant={getConfirmButtonVariant()}
						className="flex-1"
						onClick={onConfirm}
						isLoading={isLoading}
					>
						{confirmLabel}
					</Button>
				</div>
			</Card>
		</div>
	);
}
