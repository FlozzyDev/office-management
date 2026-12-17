/**
 * useEntityDrag - gesture ends for records on the canvas. The renderer has
 * already put the final position or size in its override map; these copy it
 * into the map draft as one undo step.
 */

import { useCallback } from "react";
import { setSizeOverride } from "../../components/canvas/pixi/entity-size";
import { commitOverrides } from "../../lib/draft-overrides";

export function useEntityDrag() {
	const handlePositionChange = useCallback(() => commitOverrides(), []);
	const handleGroupPositionChange = useCallback(() => commitOverrides(), []);

	const handleSizeChange = useCallback((id: string, size: { width: number; height: number }) => {
		setSizeOverride(id, size);
		commitOverrides(`size:${id}`);
	}, []);

	return { handlePositionChange, handleGroupPositionChange, handleSizeChange };
}
