interface CheckboxProps {
	id?: string;
	checked: boolean;
	onChange?: (checked: boolean) => void;
	disabled?: boolean;
	label?: string;
	description?: string;
	readOnly?: boolean;
}

export function Checkbox({
	id,
	checked,
	onChange,
	disabled = false,
	label,
	description,
	readOnly = false,
}: CheckboxProps) {
	const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		if (!readOnly && onChange) {
			onChange(e.target.checked);
		}
	};

	return (
		<label
			className={`flex items-center justify-between ${disabled || readOnly ? "cursor-default" : "cursor-pointer"}`}
		>
			<div className="flex-1">
				{label && <span className="text-sm text-foreground">{label}</span>}
				{description && <p className="text-xs text-muted-foreground">{description}</p>}
			</div>
			<input
				id={id}
				type="checkbox"
				checked={checked}
				onChange={handleChange}
				disabled={disabled}
				readOnly={readOnly}
				className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500 disabled:opacity-50"
			/>
		</label>
	);
}
