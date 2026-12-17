/**
 * SpaceGroupColorSwatches — the ONE color picker for space-group tag colors.
 *
 * Renders the fixed preset palette (SPACE_GROUP_COLOR_PRESETS from
 * @app/core-domain — the API validates against the same list) as swatch
 * buttons. No freeform picker, so maps can't drift into clashing colors.
 */

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { SPACE_GROUP_COLOR_PRESETS } from "@app/core-domain";

interface SpaceGroupColorSwatchesProps {
	/** Currently selected hex */
	value?: string;
	onChange: (hex: string) => void;
	disabled?: boolean;
}

export function SpaceGroupColorSwatches({
	value,
	onChange,
	disabled,
}: SpaceGroupColorSwatchesProps) {
	const selected = value?.toUpperCase();
	return (
		<div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Group color">
			{SPACE_GROUP_COLOR_PRESETS.map((preset) => {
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
