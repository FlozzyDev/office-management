import { Button } from "@/components";
import type { Place } from "@/lib/api";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
	ORGANIZATION_NODE_ID,
	buildHierarchy,
	flattenTree,
	getCanvasSize,
	getConnectionLines,
} from "../../utils/hierarchy";
import { PlaceNode } from "./PlaceNode";

interface HierarchyTreeProps {
	places: Place[];
	/** Organization name for the root node */
	organizationName?: string;
	/** Organization logo URL (rendered as the org card's image when set). */
	organizationLogoUrl?: string | null;
	selectedPlaceId: string | null;
	/** Grid size in pixels (default: 20). Used by `getCardDimensions` to size cards. */
	gridSize?: number;
	onSelectPlace: (placeId: string | null) => void;
	onCanvasClick: () => void;
	/** Optional callback to determine if a node is clickable. Defaults to all clickable. */
	isNodeClickable?: (place: Place) => boolean;
	/** User's favorite place ID (shows star on the node) */
	favoritePlaceId?: string;
	/** IDs of places that are effectively disabled — cards will render in
	 *  a yellow/warning style. Pass an empty Set or omit to disable. */
	disabledIds?: Set<string>;
	/** Reserve N px on the right for an overlay panel — keeps centering visually correct. */
	rightInset?: number;
	/** When set, the empty state shows a "Create Site" button wired to this
	 *  handler. Omit for users without manage_places. */
	onCreateSite?: () => void;
}

/**
 * True once the web fonts have loaded. Card widths are measured from the
 * name text, so a layout made before that is measured in a fallback font.
 */
export function useFontsReady(): boolean {
	const [ready, setReady] = useState(
		() => typeof document === "undefined" || !document.fonts || document.fonts.status === "loaded",
	);
	useEffect(() => {
		if (ready || !document.fonts) return;
		let alive = true;
		document.fonts.ready.then(() => alive && setReady(true));
		return () => {
			alive = false;
		};
	}, [ready]);
	return ready;
}

/**
 * HierarchyTree — static layout of the org → site → building → floor
 * hierarchy. The tree is laid out by `buildHierarchy()` (computes per-card
 * x/y coordinates and the total canvas size); we render that as a plain
 * absolutely-positioned block whose size grows with the content. The page
 * itself scrolls if the tree outgrows the viewport — no pan / zoom canvas.
 *
 * Connection lines between parent and child cards are SVG bezier curves
 * drawn from the `getConnectionLines()` output. The selected card's parent
 * line is highlighted in sage.
 */
export function HierarchyTree({
	places,
	organizationName = "Organization",
	organizationLogoUrl,
	selectedPlaceId,
	gridSize = 20,
	onSelectPlace,
	onCanvasClick,
	isNodeClickable,
	favoritePlaceId,
	disabledIds,
	rightInset = 0,
	onCreateSite,
}: HierarchyTreeProps) {
	const fontsReady = useFontsReady();
	// biome-ignore lint/correctness/useExhaustiveDependencies: fontsReady re-measures the names
	const { nodes, lines, canvasSize } = useMemo(() => {
		const trees = buildHierarchy(places, gridSize, organizationName, organizationLogoUrl);
		return {
			nodes: flattenTree(trees),
			lines: getConnectionLines(trees),
			canvasSize: getCanvasSize(trees, gridSize),
		};
	}, [places, gridSize, organizationName, organizationLogoUrl, fontsReady]);

	// Highlight the line connecting the selected card to its parent.
	const selectedPlace = selectedPlaceId ? places.find((p) => p._id === selectedPlaceId) : null;
	const highlightedLineId = selectedPlaceId
		? selectedPlace?.parent_id
			? `${selectedPlace.parent_id}-${selectedPlaceId}`
			: `${ORGANIZATION_NODE_ID}-${selectedPlaceId}`
		: null;

	// Empty state — no sites yet.
	if (places.length === 0) {
		return (
			<div
				className="h-full w-full overflow-hidden bg-transparent flex items-center justify-center p-8 transition-[padding] duration-300 ease-out"
				style={{ paddingRight: rightInset || undefined }}
			>
				<div className="text-center text-muted-foreground bg-card/80 backdrop-blur-sm rounded-2xl p-8 shadow-sm border border-border max-w-md">
					<svg
						className="w-16 h-16 mx-auto mb-4 text-muted-foreground/50"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={1.5}
							d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
						/>
					</svg>
					<p className="text-lg font-medium text-foreground">No places yet</p>
					<p className="mt-1 text-sm">
						{onCreateSite
							? "Create a site to get started with your hierarchy."
							: "An admin can create a site to get started."}
					</p>
					{onCreateSite && (
						<Button variant="pop" className="mt-6 w-full" onClick={onCreateSite}>
							<Plus className="w-4 h-4 mr-2" aria-hidden="true" />
							Create Site
						</Button>
					)}
				</div>
			</div>
		);
	}

	// Padding around the laid-out tree so cards don't crash into the
	// scrollable area's edges. 32px on every side.
	const PADDING = 32;
	const innerWidth = canvasSize.width + PADDING * 2;
	const innerHeight = canvasSize.height + PADDING * 2;

	return (
		// overflow-auto, NOT hidden: the grid auto-fit clamps at MIN_GRID for
		// legibility, so a big-enough org outgrows the viewport — the tree pane
		// must scroll then (and on phones, scrolling IS the navigation).
		// biome-ignore lint/a11y/useKeyWithClickEvents: background click is decorative
		<div
			className="h-full w-full overflow-auto overscroll-contain bg-transparent transition-[padding] duration-300 ease-out"
			style={{ paddingRight: rightInset || undefined }}
			onClick={(e) => {
				// Deselect when the user clicks the empty area, but not when
				// they clicked a card (cards stop propagation).
				if (e.target === e.currentTarget) onCanvasClick();
			}}
		>
			{/* biome-ignore lint/a11y/useKeyWithClickEvents: background click is decorative */}
			<div
				className="relative mx-auto"
				style={{
					width: innerWidth,
					height: innerHeight,
				}}
				onClick={(e) => {
					if (e.target === e.currentTarget) onCanvasClick();
				}}
				role="presentation"
			>
				{/* Connection lines layer */}
				<svg
					className="absolute inset-0 pointer-events-none"
					width={innerWidth}
					height={innerHeight}
					aria-hidden="true"
				>
					<g transform={`translate(${PADDING}, ${PADDING})`}>
						{lines.map((line) => (
							<ConnectionLine
								key={line.id}
								line={line}
								isHighlighted={line.id === highlightedLineId}
							/>
						))}
					</g>
				</svg>

				{/* Cards layer — same data, just shifted by PADDING. */}
				<div
					className="absolute"
					style={{
						left: PADDING,
						top: PADDING,
						width: canvasSize.width,
						height: canvasSize.height,
					}}
				>
					{nodes.map((node) => {
						const isOrg = node.isOrganization;
						const isClickable = isOrg ? true : isNodeClickable ? isNodeClickable(node.place) : true;
						return (
							<PlaceNode
								key={node.place._id}
								node={node}
								isSelected={node.place._id === selectedPlaceId}
								onClick={() => onSelectPlace(node.place._id)}
								isClickable={isClickable}
								isFavorite={node.place._id === favoritePlaceId}
								isDisabled={disabledIds?.has(node.place._id) ?? false}
							/>
						);
					})}
				</div>
			</div>
		</div>
	);
}

/**
 * Connection line between parent and child nodes. Highlights in sage
 * when this line is the path from the selected card's parent.
 */
function ConnectionLine({
	line,
	isHighlighted,
}: {
	line: { x1: number; y1: number; x2: number; y2: number };
	isHighlighted: boolean;
}) {
	const midY = (line.y1 + line.y2) / 2;
	const path = `
		M ${line.x1} ${line.y1}
		C ${line.x1} ${midY}, ${line.x2} ${midY}, ${line.x2} ${line.y2}
	`;

	return (
		<path
			d={path}
			fill="none"
			stroke={isHighlighted ? "#5C9069" : "#9ca3af"}
			strokeWidth={isHighlighted ? 3 : 2}
			strokeLinecap="round"
			className="transition-all duration-300"
		/>
	);
}
