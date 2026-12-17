import { getTimezoneLabel } from "@/components/ui/TimezoneSelect";
import type { Place } from "@/lib/api";

/** Special ID for the Organization root node */
export const ORGANIZATION_NODE_ID = "__organization__";

/**
 * Tree node representing a place in the hierarchy
 */
export interface PlaceTreeNode {
	place: Place;
	children: PlaceTreeNode[];
	level: -1 | 0 | 1 | 2; // Organization=-1, Site=0, Building=1, Floor=2
	x: number; // Calculated x position
	y: number; // Calculated y position
	width: number; // Subtree width for layout
	cardWidth: number; // Type-specific card width
	cardHeight: number; // Type-specific card height
	/** Card height before the name's extra lines; fonts and the media area scale from it. */
	baseHeight: number;
	/** The name, split into the lines it is drawn on. */
	nameLines: string[];
	nameFontPx: number;
	isOrganization?: boolean; // True for the root organization node
}

/**
 * Get card dimensions based on place type and grid size.
 * Heights bumped by 1 grid unit (vs. the original layout) so the image /
 * placeholder-icon area on top has visible breathing room.
 * - Organization: 12 × 7
 * - Site:         10 × 6
 * - Building:     8 × 5
 * - Floor:        6 × 4
 */
function getCardDimensions(type: string, gridSize: number): { width: number; height: number } {
	switch (type) {
		case "Organization":
			return { width: gridSize * 12, height: gridSize * 7 };
		case "Site":
			return { width: gridSize * 10, height: gridSize * 6 };
		case "Building":
			return { width: gridSize * 8, height: gridSize * 5 };
		case "Floor":
			return { width: gridSize * 6, height: gridSize * 4 };
		default:
			return { width: gridSize * 10, height: gridSize * 6 };
	}
}

/** Text and media sizes of a card, from its type and base height. */
export function getCardTextSizes(
	type: string,
	baseHeight: number,
): { name: number; badge: number; sub: number; media: number } {
	return {
		name: Math.max(11, Math.round(baseHeight * (type === "Organization" ? 0.16 : 0.14))),
		badge: Math.max(9, Math.round(baseHeight * 0.08)),
		sub: Math.max(9, Math.round(baseHeight * 0.085)),
		media: Math.round((baseHeight * 1.4) / 2.4),
	};
}

/** Line height of the name, as a multiple of its font size. */
export const NAME_LINE_HEIGHT = 1.25;
/** Horizontal room the label area keeps clear of the card edge (both sides). */
const NAME_PADDING = 20;
/** A card widens up to this multiple of its base width before the name takes more lines. */
const MAX_WIDEN = 1.5;
const PREFERRED_LINES = 2;

let measureContext: CanvasRenderingContext2D | null | undefined;

/** Width of `text` in the card's name font. Estimated where no canvas exists. */
function measureName(text: string, fontPx: number): number {
	if (measureContext === undefined) {
		const canMeasure =
			typeof document !== "undefined" &&
			typeof navigator !== "undefined" &&
			!/jsdom/i.test(navigator.userAgent);
		measureContext = canMeasure ? document.createElement("canvas").getContext("2d") : null;
	}
	if (!measureContext) return text.length * fontPx * 0.6;
	const family = getComputedStyle(document.body).fontFamily || "sans-serif";
	measureContext.font = `600 ${fontPx}px ${family}`;
	return measureContext.measureText(text).width;
}

function wrapName(words: string[], fontPx: number, room: number): string[] {
	const lines: string[] = [];
	let line = "";
	for (const word of words) {
		const next = line ? `${line} ${word}` : word;
		if (line && measureName(next, fontPx) > room) {
			lines.push(line);
			line = word;
		} else {
			line = next;
		}
	}
	if (line) lines.push(line);
	return lines.length > 0 ? lines : [""];
}

/**
 * Size a card to its name: at least the type's size and the longest word,
 * wider (up to `MAX_WIDEN`) while the name would take more than two lines,
 * then taller by one line of text per extra line.
 */
function fitCardToName(
	type: string,
	name: string,
	gridSize: number,
	subtitle?: string,
): { width: number; height: number; baseHeight: number; nameLines: string[]; nameFontPx: number } {
	const base = getCardDimensions(type, gridSize);
	const sizes = getCardTextSizes(type, base.height);
	const nameFontPx = sizes.name;
	const words = name.trim().split(/\s+/).filter(Boolean);
	const longestWord = Math.max(0, ...words.map((word) => measureName(word, nameFontPx)));
	const subtitleWidth = subtitle ? measureName(subtitle, sizes.sub) : 0;
	let width = Math.max(base.width, Math.ceil(Math.max(longestWord, subtitleWidth)) + NAME_PADDING);
	const widest = Math.max(width, Math.round(base.width * MAX_WIDEN));
	let nameLines = wrapName(words, nameFontPx, width - NAME_PADDING);
	// the narrowest width that brings the name to the fewest lines it can reach
	const step = Math.max(4, Math.round(gridSize / 2));
	for (
		let wider = width + step;
		nameLines.length > PREFERRED_LINES && wider < widest + step;
		wider += step
	) {
		const candidate = Math.min(widest, wider);
		const lines = wrapName(words, nameFontPx, candidate - NAME_PADDING);
		if (lines.length < nameLines.length) {
			width = candidate;
			nameLines = lines;
		}
	}
	// label area: 4 px above and below, the badge (4 px taller than its text), 2 px gaps
	const subLine = type === "Site" ? 2 + sizes.sub * NAME_LINE_HEIGHT : 0;
	const label =
		8 + sizes.badge + 4 + 2 + nameLines.length * nameFontPx * NAME_LINE_HEIGHT + subLine;
	const height = Math.max(base.height, Math.ceil(sizes.media + label));
	return { width, height, baseHeight: base.height, nameLines, nameFontPx };
}

type Level = PlaceTreeNode["level"];

/** Every card on a level takes the height of the tallest one, so rows stay level. */
function evenLevelHeights(root: PlaceTreeNode): Map<Level, number> {
	const heights = new Map<Level, number>();
	for (const node of flattenTree([root])) {
		heights.set(node.level, Math.max(heights.get(node.level) ?? 0, node.cardHeight));
	}
	for (const node of flattenTree([root])) {
		node.cardHeight = heights.get(node.level) ?? node.cardHeight;
	}
	return heights;
}

/**
 * Get layout constants based on grid size
 */
function getLayoutConstants(gridSize: number) {
	return {
		siblingGap: Math.round(gridSize * 1.2),
		levelGap: gridSize * 4,
		padding: gridSize * 2,
	};
}

/**
 * Build a hierarchical tree structure from a flat list of places.
 * Creates an Organization root node that all sites connect to.
 * Also calculates x,y positions for each node.
 * @param places - Flat list of places
 * @param gridSize - Grid size in pixels (default 20)
 * @param organizationName - Name for the root organization node
 * @param organizationLogoUrl - Optional org logo URL; if provided it's
 *   stamped onto the synthetic org node's `display_picture` so PlaceNode
 *   renders it directly.
 */
export function buildHierarchy(
	places: Place[],
	gridSize = 20,
	organizationName = "Organization",
	organizationLogoUrl?: string | null,
): PlaceTreeNode[] {
	const { siblingGap, padding } = getLayoutConstants(gridSize);
	const orgCard = fitCardToName("Organization", organizationName, gridSize);
	const orgWidth = orgCard.width;

	// 1. Find all sites (root nodes - no parent)
	const sites = places.filter((p) => p.type === "Site" && !p.parent_id);

	// 2. Build tree recursively for each site
	const siteTrees = sites.map((site) => buildNode(site, places, 0, gridSize));

	// 3. Calculate total width of all site trees
	const totalSiteWidth = siteTrees.reduce(
		(sum, tree) => sum + tree.width + siblingGap,
		-siblingGap,
	);

	// 4. Create the Organization root node
	const orgNode: PlaceTreeNode = {
		place: {
			_id: ORGANIZATION_NODE_ID,
			name: organizationName,
			type: "Organization" as Place["type"],
			parent_id: undefined,
			display_picture: organizationLogoUrl ?? undefined,
		} as Place,
		children: siteTrees,
		level: -1,
		x: 0,
		y: 0,
		width: Math.max(orgWidth, totalSiteWidth),
		cardWidth: orgWidth,
		cardHeight: orgCard.height,
		baseHeight: orgCard.baseHeight,
		nameLines: orgCard.nameLines,
		nameFontPx: orgCard.nameFontPx,
		isOrganization: true,
	};

	// 5. Calculate positions (org node at top, sites below)
	calculatePositions(orgNode, padding, padding, gridSize, evenLevelHeights(orgNode));

	return [orgNode];
}

/**
 * Recursively build a tree node and its children
 */
function buildNode(
	place: Place,
	allPlaces: Place[],
	level: 0 | 1 | 2,
	gridSize: number,
): PlaceTreeNode {
	const { siblingGap } = getLayoutConstants(gridSize);
	const timezone = place.type === "Site" ? place.working_hours_config?.timezone : undefined;
	const card = fitCardToName(
		place.type,
		place.name,
		gridSize,
		timezone ? getTimezoneLabel(timezone) : undefined,
	);
	const cardWidth = card.width;

	const children = allPlaces
		.filter((p) => p.parent_id === place._id)
		.map((child) => {
			const childLevel = (level + 1) as 0 | 1 | 2;
			return buildNode(child, allPlaces, Math.min(childLevel, 2) as 0 | 1 | 2, gridSize);
		});

	// Calculate subtree width
	const childrenWidth = children.reduce(
		(sum, child) => sum + child.width + siblingGap,
		-siblingGap,
	);
	const width = Math.max(cardWidth, childrenWidth);

	return {
		place,
		children,
		level,
		x: 0,
		y: 0,
		width,
		cardWidth,
		cardHeight: card.height,
		baseHeight: card.baseHeight,
		nameLines: card.nameLines,
		nameFontPx: card.nameFontPx,
	};
}

/**
 * Calculate x,y positions for a node and its children.
 * Positions children centered under the parent.
 */
function calculatePositions(
	node: PlaceTreeNode,
	startX: number,
	startY: number,
	gridSize: number,
	levelHeights: Map<Level, number>,
): void {
	const { siblingGap, levelGap } = getLayoutConstants(gridSize);

	let yOffset = startY;
	for (let level = -1; level < node.level; level++) {
		yOffset += (levelHeights.get(level as Level) ?? 0) + levelGap;
	}
	node.y = yOffset;

	if (node.children.length === 0) {
		// Leaf node: center the card in its allocated width
		node.x = startX + (node.width - node.cardWidth) / 2;
		return;
	}

	// Position children first, centred under a card wider than all of them
	const childrenWidth = node.children.reduce(
		(sum, child) => sum + child.width + siblingGap,
		-siblingGap,
	);
	let childX = startX + Math.max(0, (node.width - childrenWidth) / 2);
	for (const child of node.children) {
		calculatePositions(child, childX, startY, gridSize, levelHeights);
		childX += child.width + siblingGap;
	}

	// Center this node above its children
	const firstChild = node.children[0];
	const lastChild = node.children[node.children.length - 1];
	const childrenCenter = (firstChild.x + lastChild.x + lastChild.cardWidth) / 2;
	node.x = childrenCenter - node.cardWidth / 2;
}

/**
 * Get all nodes in the tree as a flat array
 */
export function flattenTree(trees: PlaceTreeNode[]): PlaceTreeNode[] {
	const result: PlaceTreeNode[] = [];

	function traverse(node: PlaceTreeNode) {
		result.push(node);
		for (const child of node.children) {
			traverse(child);
		}
	}

	for (const tree of trees) {
		traverse(tree);
	}

	return result;
}

/**
 * Get all connection lines between parent and children nodes
 */
export interface ConnectionLine {
	id: string;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export function getConnectionLines(trees: PlaceTreeNode[]): ConnectionLine[] {
	const lines: ConnectionLine[] = [];

	function traverse(node: PlaceTreeNode) {
		const parentCenterX = node.x + node.cardWidth / 2;
		const parentBottomY = node.y + node.cardHeight;

		for (const child of node.children) {
			const childCenterX = child.x + child.cardWidth / 2;
			const childTopY = child.y;

			lines.push({
				id: `${node.place._id}-${child.place._id}`,
				x1: parentCenterX,
				y1: parentBottomY,
				x2: childCenterX,
				y2: childTopY,
			});

			traverse(child);
		}
	}

	for (const tree of trees) {
		traverse(tree);
	}

	return lines;
}

/**
 * Calculate the total canvas size needed for the hierarchy
 */
export function getCanvasSize(
	trees: PlaceTreeNode[],
	gridSize = 20,
): {
	width: number;
	height: number;
} {
	if (trees.length === 0) {
		return { width: 0, height: 0 };
	}

	const { padding } = getLayoutConstants(gridSize);
	const nodes = flattenTree(trees);
	const maxX = Math.max(...nodes.map((n) => n.x + n.cardWidth));
	const maxY = Math.max(...nodes.map((n) => n.y + n.cardHeight));

	return {
		width: maxX + padding,
		height: maxY + padding,
	};
}

/**
 * Get the card dimensions for a given type and grid size
 */
export { getCardDimensions };
