import type { Space, SpaceType } from "@/lib/api";

/**
 * Escape special regex characters in prefix
 */
function escapeRegex(str: string): string {
	return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Generate the next available labels for a space type on a floor
 * Implements gap-filling: finds lowest unused numbers
 */
export function generateNextLabels(
	spaceType: SpaceType,
	existingSpaces: Space[],
	count = 1,
): string[] {
	const prefix = spaceType.prefix;

	// Get existing labels for this type
	const existingLabels = existingSpaces
		.filter((s) => s.space_type_id === spaceType._id && s.label)
		.map((s) => s.label as string);

	// Extract numbers from existing labels
	const usedNumbers = new Set<number>();
	const labelRegex = new RegExp(`^${escapeRegex(prefix)}(\\d+)$`);

	for (const label of existingLabels) {
		const match = label.match(labelRegex);
		if (match) {
			usedNumbers.add(Number.parseInt(match[1], 10));
		}
	}

	// Find next available numbers (gap-filling)
	const newLabels: string[] = [];
	let candidate = 1;

	while (newLabels.length < count) {
		if (!usedNumbers.has(candidate)) {
			// Determine padding width based on expected total
			const maxNumber = Math.max(candidate, existingSpaces.length + count);
			const padWidth = Math.max(2, String(maxNumber).length);

			const label = `${prefix}${String(candidate).padStart(padWidth, "0")}`;
			newLabels.push(label);
			usedNumbers.add(candidate);
		}
		candidate++;
	}

	return newLabels;
}

/**
 * Validate a label format matches the expected pattern
 */
export function validateLabel(label: string, spaceType: SpaceType): boolean {
	const labelRegex = new RegExp(`^${escapeRegex(spaceType.prefix)}\\d+$`);
	return labelRegex.test(label);
}

/**
 * Generate default name from label (for display)
 * Example: "D01" → "Desk 1", "MR05" → "Meeting Room 5"
 */
export function generateDefaultName(label: string, spaceType: SpaceType): string {
	const prefix = spaceType.prefix;
	const numberPart = label.replace(prefix, "");
	const number = Number.parseInt(numberPart, 10);
	return `${spaceType.name} ${number}`;
}
