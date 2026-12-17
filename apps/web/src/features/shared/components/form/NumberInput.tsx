/**
 * NumberInput - Editable number input with label and save-on-blur
 */

import { useState, useEffect, useId } from "react";

interface NumberInputProps {
	label: string;
	value: number;
	onChange: (value: number) => void;
	min?: number;
	max?: number;
	step?: number;
	suffix?: string;
	disabled?: boolean;
}

export function NumberInput({
	label,
	value,
	onChange,
	min,
	max,
	step = 1,
	suffix,
	disabled = false,
}: NumberInputProps) {
	const inputId = useId();
	const [localValue, setLocalValue] = useState(value.toString());

	// Sync external value changes
	useEffect(() => {
		setLocalValue(value.toString());
	}, [value]);

	const handleBlur = () => {
		const parsed = Number.parseFloat(localValue);
		if (!Number.isNaN(parsed)) {
			let clamped = parsed;
			if (min !== undefined) clamped = Math.max(min, clamped);
			if (max !== undefined) clamped = Math.min(max, clamped);
			if (clamped !== value) {
				onChange(clamped);
			}
		} else {
			// Reset to original value if invalid
			setLocalValue(value.toString());
		}
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter") {
			(e.target as HTMLInputElement).blur();
		}
	};

	return (
		<div className="flex items-center gap-2">
			<label htmlFor={inputId} className="text-xs text-muted-foreground w-12 shrink-0">
				{label}
			</label>
			<input
				id={inputId}
				type="number"
				value={localValue}
				onChange={(e) => setLocalValue(e.target.value)}
				onBlur={handleBlur}
				onKeyDown={handleKeyDown}
				min={min}
				max={max}
				step={step}
				disabled={disabled}
				className="flex-1 rounded-lg border border-border px-2 py-1.5 text-sm bg-background disabled:opacity-50 disabled:cursor-not-allowed"
			/>
			{suffix && <span className="text-xs text-muted-foreground shrink-0">{suffix}</span>}
		</div>
	);
}
