import { generateKeyBetween } from "fractional-indexing";

interface SortableItem {
	_id: string;
	name: string;
	sortIndex?: string;
}

/**
 * Sort items alphabetically by name with natural number sorting.
 * "Floor 2" comes before "Floor 10"
 */
export function sortAlphabetically<T extends SortableItem>(items: T[]): T[] {
	return [...items].sort((a, b) =>
		a.name.localeCompare(b.name, undefined, {
			numeric: true,
			sensitivity: "base",
		}),
	);
}

/**
 * Regenerate sort indices for items after reordering.
 * Creates evenly spaced fractional indices.
 */
export function regenerateSortIndices<T extends SortableItem>(
	items: T[],
): Array<T & { sortIndex: string }> {
	let prevIndex: string | null = null;

	return items.map((item) => {
		const newIndex = generateKeyBetween(prevIndex, null);
		prevIndex = newIndex;
		return { ...item, sortIndex: newIndex };
	});
}

/**
 * Auto-order items: sort alphabetically and regenerate indices.
 */
export function autoOrderItems<T extends SortableItem>(
	items: T[],
): Array<T & { sortIndex: string }> {
	const sorted = sortAlphabetically(items);
	return regenerateSortIndices(sorted);
}

/**
 * Check if items are already sorted alphabetically.
 */
export function isAlreadySorted<T extends SortableItem>(items: T[]): boolean {
	for (let i = 1; i < items.length; i++) {
		const cmp = items[i - 1].name.localeCompare(items[i].name, undefined, {
			numeric: true,
			sensitivity: "base",
		});
		if (cmp > 0) {
			return false;
		}
	}
	return true;
}
