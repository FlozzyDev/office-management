/**
 * LabelBackgroundSwatches — the ONE fixed-swatch color picker.
 *
 * Defaults to the label-background palette (lib/label-colors.ts) and is
 * used by every label panel (space, icon, freestanding, section) so all
 * label backgrounds come from the same six colors. Other fixed palettes
 * (e.g. the icon default-color picker) pass their own `presets` — same
 * picker, different swatch set, no freeform color input anywhere.
 */

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { LABEL_BACKGROUND_DEFAULT, LABEL_BACKGROUND_PRESETS } from "../../lib/label-colors";

interface LabelBackgroundSwatchesProps {
	/** Currently selected hex (absent = the palette's first entry) */
	value?: string;
	onChange: (hex: string) => void;
	disabled?: boolean;
	/** Swatch palette override — defaults to the label-background presets */
	presets?: Array<{ key: string; name: string; hex: string }>;
	/** Radiogroup label override */
	ariaLabel?: string;
}

export function LabelBackgroundSwatches({
	value,
	onChange,
	disabled,
	presets = LABEL_BACKGROUND_PRESETS,
	ariaLabel = "Label background color",
}: LabelBackgroundSwatchesProps) {
	const fallback = presets === LABEL_BACKGROUND_PRESETS ? LABEL_BACKGROUND_DEFAULT : presets[0].hex;
	const selected = (value ?? fallback).toUpperCase();
	return (
		<div className="flex items-center gap-1.5" role="radiogroup" aria-label={ariaLabel}>
			{presets.map((preset) => {
				const isActive = preset.hex.toUpperCase() === selected;
				return (
					<Tooltip key={preset.key}>
						<TooltipTrigger asChild>
							<button
								type="button"
								role="radio"
								aria-checked={isActive}
								aria-label={preset.name}
								disabled={disabled}
								onClick={() => onChange(preset.hex)}
								className={`w-6 h-6 rounded-full border transition-all ${
									isActive
										? "border-pop-500 ring-2 ring-pop-500/30 scale-110"
										: "border-gray-200 hover:border-pop-300"
								} ${disabled ? "opacity-40 cursor-not-allowed" : ""}`}
								style={{ backgroundColor: preset.hex }}
							/>
						</TooltipTrigger>
						<TooltipContent>{preset.name}</TooltipContent>
					</Tooltip>
				);
			})}
		</div>
	);
}
