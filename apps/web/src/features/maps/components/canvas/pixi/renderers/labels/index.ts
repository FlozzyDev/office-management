/**
 * Standalone text-label renderer — public surface.
 */

export {
	setLabelAdminModeState,
	setSelectedLabelIds,
	setLabelGroupPositionChangeCallback,
	getAllPositionOverrides,
	clearAllPositionOverrides,
	setPositionOverride,
	clearPositionOverride,
	clearLabelContainerCache,
} from "./state";

export { renderLabels } from "./render";
