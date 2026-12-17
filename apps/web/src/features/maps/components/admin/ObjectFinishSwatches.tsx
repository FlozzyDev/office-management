/**
 * ObjectFinishSwatches — shared finish (theme) picker row for floor objects.
 *
 * Used by ObjectEditPanel (single object — active always set) and
 * MultiSelectDetailPanel (batch apply — `activeTheme: null` when the
 * selection has mixed finishes, so nothing highlights).
 */

import { type ObjectThemeId, getObjectTheme } from "@app/core-domain";

interface ObjectFinishSwatchesProps {
	themes: ObjectThemeId[];
	/** Highlighted finish; null = mixed selection, no highlight. */
	activeTheme: ObjectThemeId | null;
	disabled?: boolean;
	onPick: (theme: ObjectThemeId) => void;
}

export function ObjectFinishSwatches({
	themes,
	activeTheme,
	disabled,
	onPick,
}: ObjectFinishSwatchesProps) {
	return (
		<div className="flex items-center gap-1.5" aria-label="Object finish">
			{themes.map((themeId) => {
				const theme = getObjectTheme(themeId);
				const isActive = activeTheme === themeId;
				return (
					<button
						key={themeId}
						type="button"
						aria-pressed={isActive}
						disabled={disabled}
						onClick={() => onPick(themeId)}
						className={`flex-1 rounded-lg border px-1 py-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
							isActive
								? "border-pop-500 ring-2 ring-pop-500/30 bg-white"
								: "border-gray-100 bg-white hover:border-pop-300"
						}`}
					>
						<span
							className="block h-4 w-full rounded"
							style={{
								background: `linear-gradient(90deg, ${theme.primary} 50%, ${theme.secondary} 50%)`,
							}}
							aria-hidden="true"
						/>
						<span className="mt-1 block text-[10px] text-gray-600">{theme.label}</span>
					</button>
				);
			})}
		</div>
	);
}
