interface SpaceGridSquareProps {
	number: number;
	isSelected: boolean;
	onClick: () => void;
	gridSize: number;
}

/**
 * SpaceGridSquare - Small numbered grid square representing an individual space
 * Shows a number that matches the left panel list
 */
export function SpaceGridSquare({ number, isSelected, onClick, gridSize }: SpaceGridSquareProps) {
	// Size is 1 grid unit
	const size = gridSize;

	return (
		<button
			type="button"
			onClick={(e) => {
				e.stopPropagation();
				onClick();
			}}
			className={`
				flex items-center justify-center
				rounded-sm
				text-xs font-medium
				transition-all duration-150
				hover:scale-105
				${
					isSelected
						? "bg-brand-pop text-pop-contrast shadow-md ring-2 ring-brand-pop ring-offset-1 ring-offset-background"
						: "bg-card text-muted-foreground border border-border hover:border-muted-foreground hover:shadow-sm"
				}
			`}
			style={{
				width: size,
				height: size,
				fontSize: size * 0.45,
			}}
		>
			{number}
		</button>
	);
}
