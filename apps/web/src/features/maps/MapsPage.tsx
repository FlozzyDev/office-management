import { Button, DetailPanel, Spinner } from "@/components";
import { HierarchyTree, useFontsReady } from "@/features/places/components";
import { CreatePlaceModal } from "@/features/places/components/modals/CreatePlaceModal";
import {
	ORGANIZATION_NODE_ID,
	buildHierarchy,
	getCanvasSize,
} from "@/features/places/utils/hierarchy";
import { usePermissions } from "@/hooks";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { usePlaces } from "@/hooks/usePlaces";
import { useThemeContext } from "@/components/providers";
import type { CreatePlaceRequest, Place } from "@/lib/api";
import { readLayoutTokenPx } from "@/lib/layout-tokens";
import { prefersReducedMotion } from "@/lib/utils";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUserFavorites } from "../dashboard/hooks";
import { MapsDetailPanel, SitePulseCard } from "./components";
import { OrgHierarchyList } from "./components/detail/OrgHierarchyList";
import { getEffectiveDisabledState } from "./utils/place-status";

/** Asset used as the org card image when the org has no uploaded logo. */
const DEFAULT_ORG_LOGO = "/logo/org_icon_default.png";

/** Reference grid the layout math is calibrated against. */
const REFERENCE_GRID = 20;
/** Clamp range so cards stay legible (lower) and don't get cartoonish (upper). */
const MIN_GRID = 14;
const MAX_GRID = 32;
/** HierarchyTree's own padding around the tree, both sides. */
const TREE_PADDING = 64;

/**
 * Auto-fit grid size: scales the whole tree to fit inside the available
 * viewport area (minus top nav, minus the floating right panel). Because
 * every card / gap / padding scales linearly with `gridSize`, computing
 * the canvas size at a reference grid size and dividing through gives us
 * the exact fit factor.
 */
function useFitGridSize(places: Place[], organizationName: string, rightInset: number): number {
	const referenceCanvasSize = useMemo(() => {
		if (places.length === 0) return { width: 0, height: 0 };
		const trees = buildHierarchy(places, REFERENCE_GRID, organizationName);
		return getCanvasSize(trees, REFERENCE_GRID);
	}, [places, organizationName]);

	const [viewport, setViewport] = useState(() => ({
		width: typeof window !== "undefined" ? window.innerWidth : 1280,
		height: typeof window !== "undefined" ? window.innerHeight : 720,
	}));
	useEffect(() => {
		const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, []);

	const fontsReady = useFontsReady();
	// biome-ignore lint/correctness/useExhaustiveDependencies: fontsReady re-measures the names
	return useMemo(() => {
		if (referenceCanvasSize.width === 0 || referenceCanvasSize.height === 0) {
			return REFERENCE_GRID;
		}
		const topnavPx = readLayoutTokenPx("--topnav-h");
		const availW = Math.max(0, viewport.width - rightInset);
		const availH = Math.max(0, viewport.height - topnavPx);
		const scale = Math.min(availW / referenceCanvasSize.width, availH / referenceCanvasSize.height);
		let grid = Math.max(MIN_GRID, Math.min(MAX_GRID, Math.floor(REFERENCE_GRID * scale)));
		// Cards are sized to their names and fonts have a floor, so the tree is
		// not exactly linear in the grid: step down until it really fits.
		while (grid > MIN_GRID) {
			const size = getCanvasSize(buildHierarchy(places, grid, organizationName), grid);
			if (size.width + TREE_PADDING <= availW && size.height + TREE_PADDING <= availH) break;
			grid--;
		}
		return grid;
	}, [referenceCanvasSize, viewport, rightInset, places, organizationName, fontsReady]);
}

/**
 * MapsPage Component
 *
 * Hierarchical floor picker for viewing maps. Shows Org → Site → Building
 * → Floor tree as a static layout that grows / shrinks naturally as cards
 * are added or removed (the page scrolls if the tree outgrows the viewport).
 *
 * - Org / Site / Building click → opens the place's detail panel on the right
 * - Non-admin Floor click → navigates to `/maps/:placeId`
 * - Admin Floor click → opens the floor's detail panel (with "View Map" / delete)
 */
export function MapsPage() {
	const navigate = useNavigate();
	const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
	// Settings sub-view of MapsDetailPanel — lifted up so MapsPage can widen
	// the panel inset (and thus the auto-fit grid math) when settings open.
	const [settingsMode, setSettingsMode] = useState(false);

	// Reset settings mode whenever the user navigates to a different place.
	// biome-ignore lint/correctness/useExhaustiveDependencies: selectedPlaceId is the trigger
	useEffect(() => {
		setSettingsMode(false);
	}, [selectedPlaceId]);

	// Create place modal state
	const [createModalOpen, setCreateModalOpen] = useState(false);
	const [createType, setCreateType] = useState<CreatePlaceRequest["type"]>("Site");
	const [createParentId, setCreateParentId] = useState<string | null>(null);

	// Permissions
	const { hasPermission } = usePermissions();
	const canManagePlaces = hasPermission("manage_places");
	const isMobile = useIsMobile();

	// User favorites
	const { favorites, updateFavorites, isUpdating: isUpdatingFavorites } = useUserFavorites();

	const { places, isLoading, error } = usePlaces();

	const { logoUrl, logomark, orgName: organizationName } = useThemeContext();
	// Org card image: prefer logomark, then full logo, then the default org
	// logo asset. Always a string so the org card always renders an image.
	const organizationLogoUrl = logomark || logoUrl || DEFAULT_ORG_LOGO;

	// Effective disabled set — directly disabled places + descendants of any
	// disabled ancestor (cascade). Computed from the full list so the cascade
	// math is correct even when we later filter for non-admin viewers.
	const disabledIds = useMemo(() => {
		const ids = new Set<string>();
		for (const p of places) {
			if (getEffectiveDisabledState(p, places).isDisabled) {
				ids.add(p._id);
			}
		}
		return ids;
	}, [places]);

	// Non-admins must not see disabled cards at all; admins see them tinted.
	const displayPlaces = useMemo(() => {
		if (canManagePlaces) return places;
		return places.filter((p) => !disabledIds.has(p._id));
	}, [places, disabledIds, canManagePlaces]);

	// Find selected place and related data (resolved from the visible set so
	// non-admins can never have a hidden place selected).
	const selectedPlace = displayPlaces.find((p) => p._id === selectedPlaceId);
	const isPanelOpen = selectedPlaceId === ORGANIZATION_NODE_ID || Boolean(selectedPlace);
	// Inset is read fresh each render so it tracks the responsive media-query
	// bumps in `_layout-tokens.css` (panels grow at xl/2xl/3xl).
	const rightInset = isPanelOpen
		? readLayoutTokenPx(settingsMode ? "--maps-panel-inset-settings" : "--maps-panel-inset-detail")
		: 0;
	const gridSize = useFitGridSize(displayPlaces, organizationName, rightInset);
	const selectedParent = selectedPlace
		? (displayPlaces.find((p) => p._id === selectedPlace.parent_id) ?? null)
		: null;
	const selectedChildrenCount = selectedPlace
		? displayPlaces.filter((p) => p.parent_id === selectedPlace._id).length
		: 0;

	// Zoom-forward exit: the tree dives toward the clicked floor card before
	// navigating to its map. Degrades to instant navigation under reduced
	// motion or when the card can't be located.
	const treeWrapRef = useRef<HTMLDivElement>(null);
	const [zoomExit, setZoomExit] = useState<{ x: number; y: number } | null>(null);

	const startZoomNavigate = useCallback(
		(path: string, placeId: string) => {
			if (prefersReducedMotion()) {
				navigate(path);
				return;
			}
			const wrap = treeWrapRef.current;
			const card = wrap?.querySelector(`[data-place-id="${CSS.escape(placeId)}"]`);
			if (!wrap || !card) {
				navigate(path);
				return;
			}
			const wrapRect = wrap.getBoundingClientRect();
			const cardRect = card.getBoundingClientRect();
			setZoomExit({
				x: cardRect.left + cardRect.width / 2 - wrapRect.left,
				y: cardRect.top + cardRect.height / 2 - wrapRect.top,
			});
			// Unconditional timeout = built-in failsafe (no animationend dependency)
			window.setTimeout(() => navigate(path), 260);
		},
		[navigate],
	);

	// Selection handler. For non-admins, Floor clicks short-circuit straight
	// to the floor's map (they have no edit/delete actions worth surfacing).
	// Admins stay on this page and get the floor's detail panel on the right.
	const handleSelectPlace = useCallback(
		(placeId: string | null) => {
			if (placeId) {
				const place = displayPlaces.find((p) => p._id === placeId);
				// Floors navigate directly for non-admins — and for EVERYONE on
				// mobile, where the detail panels (admin surfaces) don't exist.
				if (place?.type === "Floor" && (!canManagePlaces || isMobile)) {
					startZoomNavigate(`/maps/${placeId}`, placeId);
					return;
				}
			}
			// Mobile: no floating detail panels — site/building taps are inert
			if (isMobile) return;
			setSelectedPlaceId(placeId);
		},
		[displayPlaces, canManagePlaces, isMobile, startZoomNavigate],
	);

	// Favorite handler
	const handleSetFavorite = useCallback(
		(placeId: string) => {
			updateFavorites({
				placeId: placeId || undefined,
				spaceId: undefined, // Clear space when changing floor
			});
		},
		[updateFavorites],
	);

	const handleCanvasClick = useCallback(() => {
		setSelectedPlaceId(null);
	}, []);

	// ── Hotkeys ─────────────────────────────────────────────────────────
	// "E" → open the selected place's settings (admin only, real place
	//       selected — the Org card has no settings sub-view). Mirrors the cog.
	// "Esc" → back out one step: close settings if open, otherwise clear the
	//         selection entirely. Available to everyone.
	useEffect(() => {
		const onKeyDown = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement;
			if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
				return;
			if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
			if (createModalOpen) return; // let the modal own its hotkeys

			if (e.code === "KeyE") {
				if (!canManagePlaces) return;
				if (!selectedPlaceId || selectedPlaceId === ORGANIZATION_NODE_ID) return;
				if (settingsMode) return;
				e.preventDefault();
				setSettingsMode(true);
				return;
			}

			if (e.key === "Escape") {
				if (settingsMode) {
					e.preventDefault();
					setSettingsMode(false);
					return;
				}
				if (selectedPlaceId) {
					e.preventDefault();
					setSelectedPlaceId(null);
				}
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [createModalOpen, canManagePlaces, selectedPlaceId, settingsMode]);

	// Create place handlers
	const handleAddSite = useCallback(() => {
		setCreateType("Site");
		setCreateParentId(null);
		setCreateModalOpen(true);
	}, []);

	const handleAddBuilding = useCallback((siteId: string) => {
		setCreateType("Building");
		setCreateParentId(siteId);
		setCreateModalOpen(true);
	}, []);

	const handleAddFloor = useCallback((buildingId: string) => {
		setCreateType("Floor");
		setCreateParentId(buildingId);
		setCreateModalOpen(true);
	}, []);

	if (isLoading) {
		return (
			<div className="flex items-center justify-center h-page">
				<Spinner size="lg" />
			</div>
		);
	}

	if (error) {
		return (
			<div className="flex items-center justify-center h-page">
				<div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
					Failed to load places
				</div>
			</div>
		);
	}

	return (
		<main className="flex flex-col h-page bg-[#f5f0e4]">
			<h1 className="sr-only">Maps</h1>
			{/* Create Place Modal (single instance at page level) */}
			<CreatePlaceModal
				isOpen={createModalOpen}
				onClose={() => setCreateModalOpen(false)}
				places={places}
				type={createType}
				parentId={createParentId}
			/>

			{/* gridSize auto-fits the tree to the available area; when even the
			    MIN_GRID clamp can't fit it (big orgs, phones), the tree pane
			    scrolls internally (HierarchyTree root is overflow-auto — the
			    decorative background stays viewport-fixed out here). The detail
			    panel floats over it on the right. Org click → org detail panel
			    with "Add Site". Site / Building click → MapsDetailPanel. Floor
			    click → non-admins (and everyone on mobile) navigate to
			    /maps/:placeId; desktop admins see the floor's panel. */}
			<div className="relative flex-1 overflow-hidden">
				{/* Living background — pure decoration, zero hit-testing. The page
				    never scrolls (auto-fit tree), so absolute layers behave as
				    viewport-fixed. Glows freeze under prefers-reduced-motion. */}
				<div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
					<div className="absolute inset-0 bg-[#f5f0e4]" />
					<div className="absolute inset-0 bg-graph-paper-lines opacity-70" />
					<div className="maps-glow maps-glow-sage" />
					<div className="maps-glow maps-glow-amber" />
					<div className="maps-glow maps-glow-grove" />
					<div className="absolute inset-0 paper-grain" />
				</div>
				<div
					ref={treeWrapRef}
					className={`h-full w-full ${zoomExit ? "maps-zoom-exit" : ""}`}
					style={zoomExit ? { transformOrigin: `${zoomExit.x}px ${zoomExit.y}px` } : undefined}
				>
					<HierarchyTree
						places={displayPlaces}
						organizationName={organizationName}
						organizationLogoUrl={organizationLogoUrl}
						selectedPlaceId={selectedPlaceId}
						gridSize={gridSize}
						onSelectPlace={handleSelectPlace}
						onCanvasClick={handleCanvasClick}
						favoritePlaceId={favorites.placeId}
						disabledIds={disabledIds}
						rightInset={rightInset}
						onCreateSite={canManagePlaces ? handleAddSite : undefined}
					/>
				</div>
				<SitePulseCard
					places={displayPlaces}
					selectedPlaceId={selectedPlaceId}
					organizationName={organizationName}
					className={`max-sm:hidden ${zoomExit ? "opacity-0" : ""}`}
				/>
				{isPanelOpen && (
					/* Floating panel: top-anchored so it shrinks to content
					   instead of stretching to the bottom. max-h caps growth so
					   long lists scroll within the panel rather than overflowing
					   the viewport. Slides in from the right when it mounts;
					   the canvas re-centers smoothly via the transition-[padding]
					   on HierarchyTree's outer (driven by `rightInset`). */
					<div
						className={`absolute top-4 right-4 max-h-[calc(100%-2rem)] z-20 flex animate-panel-in-right transition-opacity duration-200 ${
							zoomExit ? "opacity-0" : ""
						}`}
					>
						{selectedPlaceId === ORGANIZATION_NODE_ID ? (
							<DetailPanel
								title={organizationName}
								onClose={() => setSelectedPlaceId(null)}
								floating
							>
								<div className="p-4 space-y-4">
									{canManagePlaces && (
										<Button variant="pop" onClick={handleAddSite} className="w-full">
											<Plus className="w-4 h-4 mr-2" aria-hidden="true" />
											Add Site
										</Button>
									)}
									<OrgHierarchyList
										places={displayPlaces}
										onSelectPlace={(id) => handleSelectPlace(id)}
									/>
								</div>
							</DetailPanel>
						) : selectedPlace ? (
							<MapsDetailPanel
								place={selectedPlace}
								parent={selectedParent}
								places={displayPlaces}
								childrenCount={selectedChildrenCount}
								onClose={() => setSelectedPlaceId(null)}
								favoritePlaceId={favorites.placeId}
								onSetFavorite={handleSetFavorite}
								isUpdatingFavorite={isUpdatingFavorites}
								onAddBuilding={canManagePlaces ? handleAddBuilding : undefined}
								onAddFloor={canManagePlaces ? handleAddFloor : undefined}
								onSelectPlace={handleSelectPlace}
								settingsMode={settingsMode}
								onSettingsModeChange={setSettingsMode}
								onViewMap={startZoomNavigate}
							/>
						) : null}
					</div>
				)}
			</div>
		</main>
	);
}
