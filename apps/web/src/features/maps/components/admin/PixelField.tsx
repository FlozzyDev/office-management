/**
 * A whole-pixel number field held inside a range. The typed value is applied
 * on blur or Enter and snaps back into the range.
 */

import { Input } from "@/components";
import { type Range, clampToRange } from "@app/map-core";
import { useEffect, useId, useState } from "react";

interface PixelFieldProps {
	label: string;
	value: number;
	range: Range;
	onCommit: (value: number) => void;
	/** Shown after the label in place of "px". */
	unit?: string;
	testId?: string;
}

export function PixelField({
	label,
	value,
	range,
	onCommit,
	unit = "px",
	testId,
}: PixelFieldProps) {
	const id = useId();
	const [text, setText] = useState(String(value));

	useEffect(() => {
		setText(String(value));
	}, [value]);

	const commit = () => {
		const typed = Number(text);
		const next = text.trim() && Number.isFinite(typed) ? clampToRange(typed, range) : value;
		setText(String(next));
		if (next !== value) onCommit(next);
	};

	return (
		<div className="flex-1 min-w-0">
			<label htmlFor={id} className="block text-xs font-medium text-muted-foreground mb-1">
				{label} ({unit})
			</label>
			<Input
				id={id}
				type="number"
				inputMode="numeric"
				min={range.min}
				max={range.max}
				value={text}
				onChange={(e) => setText(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => {
					if (e.key === "Enter") commit();
				}}
				className="text-sm"
				data-testid={testId}
			/>
		</div>
	);
}
