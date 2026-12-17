/**
 * Object Rendering for PixiJS
 * Renders objects (furniture, decorations, etc.) with rotation and interaction
 *
 * IMPORTANT: Uses container caching to avoid recreating sprites on every render.
 * This is critical for smooth dragging - we reuse existing containers and only
 * update their properties (position, selection state) instead of destroying/recreating.
 */

// State management - Maps, variables, getters/setters
export {
	setObjectDuplicateCallback,
	setObjectDuplicateBatchCallback,
	setObjectAdminModeState,
	setSelectedObjectIds,
	setObjectGroupPositionChangeCallback,
	clearObjectContainerCache,
	getAllPositionOverrides,
	clearAllPositionOverrides,
	clearPositionOverride,
	setPositionOverride,
} from "./state";

// Texture management
export { clearObjectTextureCache } from "./textures";

// Rendering
export { renderObjects } from "./render";
