/**
 * ColorField — the ONE color control for floor-wide map styling (wall color,
 * door color): native color picker + hex text + Reset to the default. Every
 * styling color in the function panel uses this row so switching colors
 * feels the same everywhere.
 */

interface ColorFieldProps {
	label: string;
	value: string;
	defaultValue: string;
	onChange: (hex: string) => void;
}

export function ColorField({ label, value, defaultValue, onChange }: ColorFieldProps) {
	return (
		<div>
			<span className="block text-xs text-gray-500 mb-1.5">{label}</span>
			<div className="flex items-center gap-2">
				<input
					type="color"
					aria-label={label}
					value={value}
					onChange={(e) => onChange(e.target.value)}
					className="w-8 h-8 rounded-lg border border-gray-100 cursor-pointer"
				/>
				<input
					type="text"
					aria-label={`${label} hex`}
					value={value}
					onChange={(e) => onChange(e.target.value)}
					className="flex-1 px-2 py-1 text-xs font-mono border border-gray-100 rounded-lg"
				/>
				<button
					type="button"
					onClick={() => onChange(defaultValue)}
					className="text-xs text-gray-400 hover:text-gray-600"
				>
					Reset
				</button>
			</div>
		</div>
	);
}
