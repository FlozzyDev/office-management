/**
 * Toast Notification System
 * A reusable toast component for displaying brief messages
 */

import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react";

// ============================================================================
// Types
// ============================================================================

type ToastType = "success" | "error" | "info";

interface Toast {
	id: string;
	message: string;
	type: ToastType;
	duration: number;
}

interface ToastContextValue {
	showToast: (message: string, type?: ToastType, duration?: number) => void;
}

// ============================================================================
// Context
// ============================================================================

const ToastContext = createContext<ToastContextValue | null>(null);

// ============================================================================
// Hook
// ============================================================================

export function useToast(): ToastContextValue {
	const context = useContext(ToastContext);
	if (!context) {
		throw new Error("useToast must be used within a ToastProvider");
	}
	return context;
}

// ============================================================================
// Provider
// ============================================================================

interface ToastProviderProps {
	children: ReactNode;
}

export function ToastProvider({ children }: ToastProviderProps) {
	const [toasts, setToasts] = useState<Toast[]>([]);

	const showToast = useCallback((message: string, type: ToastType = "success", duration = 2000) => {
		const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
		setToasts((prev) => [...prev, { id, message, type, duration }]);
	}, []);

	const removeToast = useCallback((id: string) => {
		setToasts((prev) => prev.filter((t) => t.id !== id));
	}, []);

	return (
		<ToastContext.Provider value={{ showToast }}>
			{children}
			<ToastContainer toasts={toasts} onRemove={removeToast} />
		</ToastContext.Provider>
	);
}

// ============================================================================
// Toast Container (renders at bottom center)
// ============================================================================

interface ToastContainerProps {
	toasts: Toast[];
	onRemove: (id: string) => void;
}

function ToastContainer({ toasts, onRemove }: ToastContainerProps) {
	if (toasts.length === 0) return null;

	return (
		<div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none">
			{toasts.map((toast) => (
				<ToastItem key={toast.id} toast={toast} onRemove={onRemove} />
			))}
		</div>
	);
}

// ============================================================================
// Individual Toast Item
// ============================================================================

interface ToastItemProps {
	toast: Toast;
	onRemove: (id: string) => void;
}

function ToastItem({ toast, onRemove }: ToastItemProps) {
	const [isVisible, setIsVisible] = useState(false);
	const [isLeaving, setIsLeaving] = useState(false);

	useEffect(() => {
		// Trigger enter animation
		requestAnimationFrame(() => setIsVisible(true));

		// Start exit animation before removal
		const exitTimer = setTimeout(() => {
			setIsLeaving(true);
		}, toast.duration - 200);

		// Remove from DOM after animation
		const removeTimer = setTimeout(() => {
			onRemove(toast.id);
		}, toast.duration);

		return () => {
			clearTimeout(exitTimer);
			clearTimeout(removeTimer);
		};
	}, [toast.id, toast.duration, onRemove]);

	const baseClasses =
		"px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium pointer-events-auto transition-all duration-200";

	const typeClasses = {
		success: "bg-green-700 text-white",
		error: "bg-red-600 text-white",
		info: "bg-blue-600 text-white",
	};

	const visibilityClasses =
		isVisible && !isLeaving ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2";

	return (
		<output
			className={`${baseClasses} ${typeClasses[toast.type]} ${visibilityClasses}`}
			aria-live="polite"
		>
			<div className="flex items-center gap-2">
				{toast.type === "success" && <SuccessIcon />}
				{toast.type === "error" && <ErrorIcon />}
				{toast.type === "info" && <InfoIcon />}
				<span>{toast.message}</span>
			</div>
		</output>
	);
}

// ============================================================================
// Icons
// ============================================================================

function SuccessIcon() {
	return (
		<svg
			className="w-4 h-4"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
		</svg>
	);
}

function ErrorIcon() {
	return (
		<svg
			className="w-4 h-4"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
		</svg>
	);
}

function InfoIcon() {
	return (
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
				d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
			/>
		</svg>
	);
}
