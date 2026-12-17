/**
 * Icon Rendering for PixiJS
 * Renders icons with interaction support
 *
 * IMPORTANT: Uses container caching to avoid recreating sprites on every render.
 * This is critical for smooth dragging - we reuse existing containers and only
 * update their properties (position, selection state) instead of destroying/recreating.
 */

// State management - Maps, variables, getters/setters
export {
	setIconDuplicateCallback,
	setIconDuplicateBatchCallback,
	setIconAdminModeState,
	setSelectedIconIds,
	setGroupPositionChangeCallback,
	setSelectedIconId,
	getAllPositionOverrides,
	clearAllPositionOverrides,
	setPositionOverride,
	clearIconContainerCache,
	iconLabelOffsetPreviewOverrides,
	setIconLabelOffsetPreview,
	clearIconLabelOffsetPreviews,
	setIconLabelOffsetChangeCallback,
	fireIconLabelOffsetChange,
} from "./state";

// Texture management
export { clearIconTextureCache } from "./textures";

// Rendering
export { renderIcons } from "./render";
