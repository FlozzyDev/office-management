/**
 * IconEditPanel — admin mode floating panel for floor icons.
 *
 * Name (multi-line — newlines become label lines), type, label controls
 * (visibility, size, wrap width, background pill + preset color), delete.
 * Every change goes to the map draft: name, visibility and colour on the
 * icon, label styling on the icon's position (onUpdateLabelSettings).
 */

import { Button, Checkbox, DetailPanel, DetailSection, TabButtons } from "@/components";
import type { IconTemplate } from "@/lib/api";
import { type MapMetrics, iconTierForSize } from "@app/map-core";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { ICON_COLOR_DEFAULT, ICON_COLOR_PRESETS } from "../../lib/icon-colors";
import { setIconTier } from "../../lib/draft-structure";
import { updateIcon } from "../../lib/map-draft";
import { editDraft } from "../../store/map-draft-store";
import { ICON_LABEL_DEFAULT_VISIBLE, type IconInstance } from "../../types";
import { LabelBackgroundSwatches } from "./LabelBackgroundSwatches";
import { SizeFields } from "./SizeFields";

const FONT_SIZE_PRESETS = [9, 11, 13, 16, 20, 24];

/** Width presets in world px; 0 = no wrap ("Auto"). */
const WIDTH_PRESETS: Array<{ value: number; name: string }> = [
	{ value: 0, name: "Auto" },
	{ value: 64, name: "Narrow (64px)" },
	{ value: 96, name: "Medium (96px)" },
	{ value: 128, name: "Wide (128px)" },
];

export interface IconLabelSettings {
	labelHasBackground?: boolean;
	labelBackgroundColor?: string;
	labelFontSize?: number;
	labelMaxWidth?: number;
}

interface IconEditPanelProps {
	icon: IconInstance;
	template?: IconTemplate;
	onClose: () => void;
	onDelete: (iconId: string) => void;
	metrics: MapMetrics;
	onSizeChange: (iconId: string, size: { width: number; height: number }) => void;
	/** Put label styling on the icon's position in the draft. */
	onUpdateLabelSettings?: (iconId: string, settings: IconLabelSettings) => void;
}

export function IconEditPanel({
	icon,
	template,
	onClose,
	onDelete,
	metrics,
	onSizeChange,
	onUpdateLabelSettings,
}: IconEditPanelProps) {
	const nameInputId = useId();

	const [name, setName] = useState(icon.name ?? "");

	// Sync local state when switching to a different icon
	// biome-ignore lint/correctness/useExhaustiveDependencies: intentionally syncs on icon.id change
	useEffect(() => {
		setName(icon.name ?? "");
	}, [icon.id]);

	const handleNameBlur = useCallback(() => {
		if (name === (icon.name ?? "") || !name.trim()) return;
		editDraft((draft) => updateIcon(draft, icon.id, { name }));
	}, [name, icon.id, icon.name]);

	const showLabel = icon.showLabel ?? ICON_LABEL_DEFAULT_VISIBLE;
	const handleShowLabelChange = useCallback(
		(checked: boolean) => {
			editDraft((draft) => updateIcon(draft, icon.id, { show_label: checked }));
		},
		[icon.id],
	);

	const hasBackground = icon.labelHasBackground ?? false;
	const labelFontSize = icon.labelFontSize ?? 11;
	const fontSizeOptions = FONT_SIZE_PRESETS.includes(labelFontSize)
		? FONT_SIZE_PRESETS
		: [...FONT_SIZE_PRESETS, labelFontSize].sort((a, b) => a - b);

	// The renderer swaps the tinted texture on the next render pass.
	const handleColorChange = useCallback(
		(hex: string) => {
			editDraft((draft) => updateIcon(draft, icon.id, { color: hex }));
		},
		[icon.id],
	);

	const displayName = icon.name?.split("\n")[0] || template?.name || "Icon";

	return (
		<DetailPanel title={displayName} onClose={onClose} closeStyle="back" width="w-full">
			<DetailSection title="Details">
				<div className="space-y-3">
					<div>
						<label
							htmlFor={nameInputId}
							className="block text-xs font-medium text-muted-foreground mb-1"
						>
							Name (new lines become label lines)
						</label>
						<textarea
							id={nameInputId}
							value={name}
							onChange={(e) => setName(e.target.value)}
							onBlur={handleNameBlur}
							placeholder="Icon name"
							rows={Math.min(4, Math.max(1, name.split("\n").length))}
							className="w-full rounded-xl border border-gray-100 bg-white px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all duration-150"
						/>
					</div>

					{template?.name && (
						<div>
							<span className="block text-xs font-medium text-muted-foreground mb-1">Type</span>
							<div className="text-sm text-foreground py-2 px-3 bg-muted rounded-lg">
								{template.name}
							</div>
						</div>
					)}

					<div>
						<span className="block text-xs font-medium text-muted-foreground mb-1">Color</span>
						<LabelBackgroundSwatches
							value={icon.color ?? ICON_COLOR_DEFAULT}
							onChange={handleColorChange}
							presets={ICON_COLOR_PRESETS}
							ariaLabel="Icon color"
						/>
					</div>
				</div>
			</DetailSection>

			{template && (
				<DetailSection title="Size">
					<div className="mb-3">
						<TabButtons
							options={[
								{ value: "item", label: `Item ${metrics.iconTiers.item}` },
								{ value: "room", label: `Room ${metrics.iconTiers.room}` },
								{ value: "large", label: `Large ${metrics.iconTiers.large}` },
							]}
							activeTab={
								iconTierForSize(
									metrics,
									Math.max(icon.width ?? template.width, icon.height ?? template.height),
								) ?? "custom"
							}
							onChange={(tier) => {
								if (tier === "custom") return;
								editDraft((draft) => setIconTier(draft, icon.id, tier, template));
							}}
						/>
					</div>
					<SizeFields
						id={icon.id}
						kind="icon"
						position={icon}
						template={template}
						metrics={metrics}
						onSizeChange={onSizeChange}
					/>
				</DetailSection>
			)}

			<DetailSection title="Label">
				<div className="space-y-3">
					<Checkbox
						checked={showLabel}
						onChange={handleShowLabelChange}
						label="Show label on map"
						description="Renders the name under the icon. Drag the label to reposition it."
					/>

					<div className="flex items-center gap-2">
						<div className="flex-1">
							<span className="block text-xs font-medium text-muted-foreground mb-1">Size</span>
							<select
								value={labelFontSize}
								onChange={(e) =>
									onUpdateLabelSettings?.(icon.id, { labelFontSize: Number(e.target.value) })
								}
								className="w-full rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all duration-150"
								aria-label="Label font size"
							>
								{fontSizeOptions.map((p) => (
									<option key={p} value={p}>
										{p}px
									</option>
								))}
							</select>
						</div>
						<div className="flex-1">
							<span className="block text-xs font-medium text-muted-foreground mb-1">Width</span>
							<select
								value={icon.labelMaxWidth ?? 0}
								onChange={(e) =>
									onUpdateLabelSettings?.(icon.id, {
										labelMaxWidth: Number(e.target.value) || undefined,
									})
								}
								className="w-full rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all duration-150"
								aria-label="Label width"
							>
								{WIDTH_PRESETS.map((p) => (
									<option key={p.value} value={p.value}>
										{p.name}
									</option>
								))}
							</select>
						</div>
					</div>

					<Checkbox
						checked={hasBackground}
						onChange={(checked) =>
							onUpdateLabelSettings?.(icon.id, { labelHasBackground: checked })
						}
						label="Label background"
						description="A soft pill behind the text keeps it readable over busy floors."
					/>
					{hasBackground && (
						<LabelBackgroundSwatches
							value={icon.labelBackgroundColor}
							onChange={(hex) =>
								onUpdateLabelSettings?.(icon.id, {
									labelHasBackground: true,
									labelBackgroundColor: hex,
								})
							}
						/>
					)}
				</div>
			</DetailSection>

			<DetailSection title="Actions">
				<div className="space-y-2">
					<Button variant="danger" className="w-full" onClick={() => onDelete(icon.id)}>
						<Trash2 className="w-4 h-4 mr-2" />
						Delete
					</Button>
				</div>
			</DetailSection>
		</DetailPanel>
	);
}
