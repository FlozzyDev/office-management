import type { ReactNode } from "react";
import { SettingsIcon } from "../icons";

interface DetailPanelProps {
	title: string;
	titleIcon?: ReactNode;
	/** Close handler. If undefined, no close button is shown. */
	onClose?: () => void;
	children: ReactNode;
	width?: string;
	/** Whether content area should scroll. Default true for backwards compatibility. */
	scrollable?: boolean;
	/** Optional handler for settings button. If provided, shows a settings cog icon. */
	onSettings?: () => void;
	/** Style of close button. "close" shows X, "back" shows left arrow. Default "close". */
	closeStyle?: "close" | "back";
	/** Optional handler to collapse the entire sidebar panel */
	onCollapse?: () => void;
	/**
	 * When true, render as a floating card (rounded-2xl, full border,
	 * backdrop blur, soft shadow) instead of the default edge-to-edge
	 * sidebar with a left border. Use when this panel sits over a canvas
	 * with margin from the viewport edges.
	 */
	floating?: boolean;
	/**
	 * Optional handler for a back arrow rendered to the LEFT of the title.
	 * Used to navigate within a panel (e.g. detail → settings → detail)
	 * while keeping the X close button for full dismissal.
	 */
	onBack?: () => void;
}

/**
 * Reusable right-side detail panel component.
 *
 * Based on the MapDetailPanel pattern - provides a consistent shell
 * with header (title + close button) and scrollable content area.
 */
export function DetailPanel({
	title,
	titleIcon,
	onClose,
	children,
	width = "w-[var(--sidebar-detail-w)]",
	scrollable = true,
	onSettings,
	closeStyle = "close",
	onCollapse,
	floating = false,
	onBack,
}: DetailPanelProps) {
	const wrapperClass = floating
		? `${width} max-w-[calc(100vw-2rem)] max-h-full bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl flex flex-col overflow-hidden shadow-lg shadow-black/5`
		: `${width} h-full bg-card border-l border-border flex flex-col overflow-hidden shadow-lg`;
	return (
		<div className={wrapperClass}>
			{/* Header */}
			<div className="flex items-center justify-between px-4 py-3 border-b border-border">
				<div className="flex items-center gap-2">
					{onBack && (
						<button
							type="button"
							onClick={onBack}
							className="p-1.5 hover:bg-muted rounded transition-colors -ml-1.5"
							title="Back"
						>
							<svg
								className="w-4 h-4 text-muted-foreground"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								aria-hidden="true"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M15 19l-7-7 7-7"
								/>
							</svg>
						</button>
					)}
					{onClose && closeStyle === "back" && (
						<button
							type="button"
							onClick={onClose}
							className="p-1.5 hover:bg-muted rounded transition-colors -ml-1.5"
							title="Back to list"
						>
							<svg
								className="w-4 h-4 text-muted-foreground"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								aria-hidden="true"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M15 19l-7-7 7-7"
								/>
							</svg>
						</button>
					)}
					{titleIcon}
					<h2 className="font-semibold text-foreground">{title}</h2>
				</div>
				<div className="flex items-center gap-1">
					{onSettings && (
						<button
							type="button"
							onClick={onSettings}
							className="p-1.5 hover:bg-muted rounded transition-colors"
							title="Admin Settings"
						>
							<SettingsIcon className="w-4 h-4 text-muted-foreground" />
						</button>
					)}
					{onCollapse && (
						<button
							type="button"
							onClick={onCollapse}
							className="p-1.5 hover:bg-muted rounded transition-colors"
							title="Collapse sidebar"
						>
							<svg
								className="w-4 h-4 text-muted-foreground"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								aria-hidden="true"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M15 19l-7-7 7-7"
								/>
							</svg>
						</button>
					)}
					{onClose && closeStyle === "close" && (
						<button
							type="button"
							onClick={onClose}
							className="p-1.5 hover:bg-muted rounded transition-colors"
							title="Close panel"
						>
							<svg
								className="w-4 h-4 text-muted-foreground"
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
					)}
				</div>
			</div>

			{/* Content */}
			<div
				className={`flex-1 flex flex-col ${scrollable ? "overflow-y-auto p-4" : "overflow-hidden"}`}
			>
				{children}
			</div>
		</div>
	);
}

/**
 * Helper component for consistent detail sections within a DetailPanel.
 */
export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="mb-4">
			<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
				{title}
			</h3>
			{children}
		</div>
	);
}

/**
 * Helper component for detail field display within a DetailSection.
 */
export function DetailField({
	label,
	value,
	mono = false,
}: { label: string; value: ReactNode; mono?: boolean }) {
	return (
		<div className="mb-2">
			<dt className="text-xs text-muted-foreground">{label}</dt>
			<dd className={`text-sm text-foreground ${mono ? "font-mono" : ""}`}>{value}</dd>
		</div>
	);
}
