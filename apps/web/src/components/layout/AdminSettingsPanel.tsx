import type { ReactNode } from "react";

/**
 * Section within an admin settings UI — provides a title (and optional
 * description) above a block of form fields. Originally part of the
 * `AdminSettingsPanel` modal; the modal has been replaced by the inline
 * settings view in the floating right detail panel, but this section
 * helper is still used by the settings tabs and policy editors.
 */
export function AdminSettingsSection({
	title,
	description,
	children,
}: {
	title: string;
	description?: string;
	children: ReactNode;
}) {
	return (
		<div className="mb-6 last:mb-0">
			<div className="mb-3">
				<h3 className="text-sm font-semibold text-foreground">{title}</h3>
				{description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
			</div>
			{children}
		</div>
	);
}
