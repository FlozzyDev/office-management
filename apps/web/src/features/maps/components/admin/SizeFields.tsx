/**
 * Width and height of a placed desk, object or icon, in pixels.
 *
 * The two fields are tied to the template's aspect ratio and clamped to the
 * limits of the kind. A typed value is applied on blur or Enter; a drag of
 * the canvas handle is followed live.
 */

import { Input } from "@/components";
import {
	type FootprintPosition,
	type MapMetrics,
	type Size,
	type SizedKind,
	clampSize,
	clampSizeByHeight,
	getWidthRange,
} from "@app/map-core";
import { useEffect, useId, useState } from "react";
import { entitySize, setSizePreviewCallback } from "../canvas/pixi/entity-size";

interface SizeFieldsProps {
	id: string;
	kind: SizedKind;
	/** The placed entity: its stored size, when it has one. */
	position: FootprintPosition;
	template: Size;
	metrics: MapMetrics;
	onSizeChange: (id: string, size: Size) => void;
}

export function SizeFields({
	id,
	kind,
	position,
	template,
	metrics,
	onSizeChange,
}: SizeFieldsProps) {
	const widthId = useId();
	const heightId = useId();
	const templateWidth = template.width;
	const templateHeight = template.height;

	const [size, setSize] = useState(() => entitySize(id, position, template));
	const [widthText, setWidthText] = useState(String(size.width));
	const [heightText, setHeightText] = useState(String(size.height));

	const show = (next: Size) => {
		setSize(next);
		setWidthText(String(next.width));
		setHeightText(String(next.height));
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: resync on a new entity, template or stored size
	useEffect(() => {
		show(entitySize(id, position, template));
	}, [id, templateWidth, templateHeight, position.width, position.height]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: show only sets state
	useEffect(() => {
		setSizePreviewCallback((changedId, next) => {
			if (changedId === id) show(next);
		});
		return () => setSizePreviewCallback(undefined);
	}, [id]);

	const commit = (next: Size) => {
		show(next);
		if (next.width !== size.width || next.height !== size.height) onSizeChange(id, next);
	};
	const commitWidth = () => {
		const typed = Number(widthText);
		commit(
			widthText.trim() && Number.isFinite(typed) ? clampSize(metrics, kind, template, typed) : size,
		);
	};
	const commitHeight = () => {
		const typed = Number(heightText);
		commit(
			heightText.trim() && Number.isFinite(typed)
				? clampSizeByHeight(metrics, kind, template, typed)
				: size,
		);
	};

	const range = getWidthRange(metrics, kind, template);
	const min = clampSize(metrics, kind, template, range.min);
	const max = clampSize(metrics, kind, template, range.max);
	const labelClass = "block text-xs font-medium text-muted-foreground mb-1";

	return (
		<div>
			<div className="flex items-end gap-2">
				<div className="flex-1">
					<label htmlFor={widthId} className={labelClass}>
						Width (px)
					</label>
					<Input
						id={widthId}
						type="number"
						inputMode="numeric"
						min={min.width}
						max={max.width}
						value={widthText}
						onChange={(e) => setWidthText(e.target.value)}
						onBlur={commitWidth}
						onKeyDown={(e) => {
							if (e.key === "Enter") commitWidth();
						}}
						className="text-sm"
						data-testid="size-width-input"
					/>
				</div>
				<div className="flex-1">
					<label htmlFor={heightId} className={labelClass}>
						Height (px)
					</label>
					<Input
						id={heightId}
						type="number"
						inputMode="numeric"
						min={min.height}
						max={max.height}
						value={heightText}
						onChange={(e) => setHeightText(e.target.value)}
						onBlur={commitHeight}
						onKeyDown={(e) => {
							if (e.key === "Enter") commitHeight();
						}}
						className="text-sm"
						data-testid="size-height-input"
					/>
				</div>
			</div>
			<p className="mt-1 text-xs text-muted-foreground">
				{min.width}×{min.height} to {max.width}×{max.height} px
			</p>
		</div>
	);
}
