/**
 * Space Visual Rendering - barrel export
 *
 * Re-exports all public APIs so consumers can import from
 * "renderers/spaces" without changing their import paths.
 */

// State management
export {
	setAdminModeState,
	setSelectedSpaceIds,
	setGroupPositionChangeCallback,
	setGroupDotHoverCallback,
	setSpaceDuplicateCallback,
	setSpaceDuplicateBatchCallback,
	fireSpaceRotationPreview,
	setSpaceLabelOffsetChangeCallback,
	fireSpaceLabelOffsetChange,
	clearAllVisualOverrides,
	getAllPositionOverrides,
	clearAllPositionOverrides,
	setPositionOverride,
	setLabelOffsetPreview,
	clearAllLabelOffsetPreviews,
	clearSpaceContainerCache,
} from "./state";

// Texture cache management
export { clearTextureCache } from "./textures";

// Rendering
export { renderSpaceVisuals } from "./render";
