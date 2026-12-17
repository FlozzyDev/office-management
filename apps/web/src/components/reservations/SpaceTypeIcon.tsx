interface SpaceTypeIconProps {
	typeName: string;
	className?: string;
}

/**
 * Icon representing a space type (Desk, Meeting Room, Phone Booth, etc.)
 */
export function SpaceTypeIcon({ typeName, className }: SpaceTypeIconProps) {
	const normalizedType = typeName.toLowerCase();

	// Desk icon
	if (normalizedType.includes("desk")) {
		return (
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				className={className}
				aria-hidden="true"
			>
				<rect x="2" y="6" width="20" height="8" rx="1" />
				<path d="M4 14v4" />
				<path d="M20 14v4" />
			</svg>
		);
	}

	// Meeting Room icon
	if (normalizedType.includes("meeting") || normalizedType.includes("room")) {
		return (
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				className={className}
				aria-hidden="true"
			>
				<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
				<circle cx="9" cy="7" r="4" />
				<path d="M23 21v-2a4 4 0 0 0-3-3.87" />
				<path d="M16 3.13a4 4 0 0 1 0 7.75" />
			</svg>
		);
	}

	// Common Area icon
	if (normalizedType.includes("common") || normalizedType.includes("lounge")) {
		return (
			<svg
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				className={className}
				aria-hidden="true"
			>
				<path d="M20 9v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9" />
				<path d="M9 22V12h6v10" />
				<path d="M2 10.6L12 2l10 8.6" />
			</svg>
		);
	}

	// Default calendar/booking icon
	return (
		<svg
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
			aria-hidden="true"
		>
			<rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
			<line x1="16" y1="2" x2="16" y2="6" />
			<line x1="8" y1="2" x2="8" y2="6" />
			<line x1="3" y1="10" x2="21" y2="10" />
		</svg>
	);
}
