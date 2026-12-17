import { useState, useRef, useCallback } from "react";
import { cn } from "@/lib/utils";
import { useStableEventListener } from "@/hooks";
import { SizeToggleGroup } from "./SizeToggleGroup";
import type { CardMode } from "@/types/card";

interface FloatingToolbarProps {
	selectedCount: number;
	currentMode: CardMode;
	onModeChange: (mode: CardMode) => void;
	position: { x: number; y: number };
	onPositionChange?: (position: { x: number; y: number }) => void;
	isReadOnly?: boolean;
	className?: string;
}

export function FloatingToolbar({
	selectedCount,
	currentMode,
	onModeChange,
	position,
	onPositionChange,
	isReadOnly = false,
	className,
}: FloatingToolbarProps) {
	const [isDragging, setIsDragging] = useState(false);
	const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
	const toolbarRef = useRef<HTMLDivElement>(null);
	const isDraggingRef = useRef(false);

	const handleDragStart = useCallback(
		(e: React.MouseEvent) => {
			// Start drag from the drag handle
			e.preventDefault();
			setIsDragging(true);
			isDraggingRef.current = true;
			setDragOffset({
				x: e.clientX - position.x,
				y: e.clientY - position.y,
			});
		},
		[position.x, position.y],
	);

	const handleMouseMove = useCallback(
		(e: MouseEvent) => {
			if (!isDraggingRef.current) return;

			const newX = e.clientX - dragOffset.x;
			const newY = e.clientY - dragOffset.y;

			// Update position if callback provided
			onPositionChange?.({ x: newX, y: newY });
		},
		[dragOffset.x, dragOffset.y, onPositionChange],
	);

	const handleMouseUp = useCallback(() => {
		if (!isDraggingRef.current) return;
		setIsDragging(false);
		isDraggingRef.current = false;
	}, []);

	// Use stable event listeners to prevent listener accumulation
	// when dragOffset or onPositionChange changes during drag
	useStableEventListener(document, "mousemove", handleMouseMove, {
		enabled: isDragging,
	});
	useStableEventListener(document, "mouseup", handleMouseUp, {
		enabled: isDragging,
	});

	return (
		<div
			ref={toolbarRef}
			className={cn(
				"fixed z-50",
				"flex items-center gap-2 pl-2 pr-3 py-2",
				"bg-background border border-border rounded-xl",
				"shadow-lg",
				!isDragging && "animate-in fade-in slide-in-from-bottom-2 duration-150",
				isDragging && "cursor-grabbing",
				className,
			)}
			style={{
				left: position.x,
				top: position.y,
			}}
			role="toolbar"
			aria-label="Selected card actions"
		>
			{/* Drag handle */}
			<button
				type="button"
				onMouseDown={handleDragStart}
				className={cn(
					"flex items-center justify-center w-5 h-5 rounded",
					"text-muted-foreground/50 hover:text-muted-foreground",
					"cursor-grab active:cursor-grabbing",
					"transition-colors",
				)}
				aria-label="Drag to reposition toolbar"
			>
				<svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor" aria-hidden="true">
					<circle cx="2" cy="2" r="1.5" />
					<circle cx="8" cy="2" r="1.5" />
					<circle cx="2" cy="7" r="1.5" />
					<circle cx="8" cy="7" r="1.5" />
					<circle cx="2" cy="12" r="1.5" />
					<circle cx="8" cy="12" r="1.5" />
				</svg>
			</button>

			{selectedCount > 1 && (
				<span className="text-sm text-muted-foreground font-medium">{selectedCount} selected</span>
			)}

			<SizeToggleGroup value={currentMode} onChange={onModeChange} disabled={isReadOnly} />
		</div>
	);
}
