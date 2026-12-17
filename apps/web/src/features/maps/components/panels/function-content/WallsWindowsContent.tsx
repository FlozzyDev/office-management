import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";

export function WallsWindowsContent(_props: FunctionContentProps) {
	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Place Windows</h3>
				<FeatureHelpIcon helpId="windows" label="About Windows" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Click on a wall to anchor a window, then drag along the wall to set its length. Release to
				place it. The window will sit centered on the wall.
			</p>
		</div>
	);
}
