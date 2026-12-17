import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";

/**
 * Labels sub-tab (Design → Labels).
 *
 * Labels are not template-based — there's nothing to pick from a palette.
 * The Label tool is toggled from the canvas toolbar (or with the `2` key),
 * exactly like the Door/Window tools, so this panel is purely instructional.
 */
export function DesignLabelsContent(_props: FunctionContentProps) {
	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Labels</h3>
				<FeatureHelpIcon helpId="design-labels" label="About Labels" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				With the Label tool active, click anywhere on the map to add a text label and start typing.
				Switch to Select to move, edit, and restyle existing labels.
			</p>
		</div>
	);
}
