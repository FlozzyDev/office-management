import { cn } from "@/lib/utils";
import { Eye, EyeOff } from "lucide-react";
import { type L1Tab, L1_TABS, useEditorUIStore } from "../../store/editor-ui-store";

interface L1TabsProps {
	/** Whether the trace has a floorplan image uploaded. The eye toggle is
	 * only meaningful when there's an image to hide/show. */
	hasFloorplan?: boolean;
	/** Current persisted value of `trace.background_image_visible`. */
	floorplanVisible?: boolean;
	/** Toggle handler — owns the API call + local canvas state update. */
	onToggleFloorplanVisibility?: () => void;
	/** Current persisted value of `trace.floor_visible`. Drives the EyeOff
	 * badge on the Floor tab and the eye toggle. */
	floorVisible?: boolean;
	/** Toggle handler for the floor visibility (eye on the Floor tab). */
	onToggleFloorVisibility?: () => void;
}

// SVG icons for each L1 tab — simple inline icons
const L1_ICONS: Record<string, React.ReactNode> = {
	floorplan: (
		<svg
			className="w-5 h-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={1.5}
				d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
			/>
		</svg>
	),
	walls: (
		<svg
			className="w-5 h-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={1.5}
				d="M3 6h18M3 6v12M21 6v12M3 18h18M3 12h18"
			/>
		</svg>
	),
	floor: (
		<svg
			className="w-5 h-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={1.5}
				d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
			/>
		</svg>
	),
	areas: (
		<svg
			className="w-5 h-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={1.5}
				d="M4 5a1 1 0 011-1h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z"
			/>
			<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 12h16M12 4v16" />
		</svg>
	),
	spaces: (
		<svg
			className="w-5 h-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={1.5}
				d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"
			/>
		</svg>
	),
	design: (
		<svg
			className="w-5 h-5"
			fill="none"
			viewBox="0 0 24 24"
			stroke="currentColor"
			aria-hidden="true"
		>
			<path
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth={1.5}
				d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
			/>
		</svg>
	),
};

export function L1Tabs({
	hasFloorplan,
	floorplanVisible,
	onToggleFloorplanVisibility,
	floorVisible = true,
	onToggleFloorVisibility,
}: L1TabsProps = {}) {
	const activeL1 = useEditorUIStore((s) => s.activeL1);
	const setActiveL1 = useEditorUIStore((s) => s.setActiveL1);

	return (
		<div className="flex items-center gap-2 px-4 py-3">
			{L1_TABS.map((tab) => {
				const isActive = tab.id === activeL1;
				return (
					<button
						key={tab.id}
						type="button"
						data-testid={`l1-tab-${tab.id}`}
						onClick={() => setActiveL1(tab.id as L1Tab)}
						className={cn(
							"flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border transition-colors duration-150 text-sm uppercase tracking-wide",
							isActive
								? "text-pop-700 bg-pop-50 border-pop-300 font-medium"
								: "text-gray-400 border-gray-200 hover:text-gray-600 hover:border-gray-300",
						)}
					>
						{L1_ICONS[tab.icon]}
						{tab.label}
						{tab.id === "floorplan" &&
							hasFloorplan &&
							onToggleFloorplanVisibility &&
							(floorplanVisible ? (
								<Eye
									className="w-4 h-4 text-gray-300 hover:text-pop-600 transition-colors"
									aria-label="Hide floorplan"
									onClick={(e) => {
										e.stopPropagation();
										onToggleFloorplanVisibility();
									}}
								/>
							) : (
								<EyeOff
									className="w-4 h-4 text-pop-600 hover:text-pop-700 transition-colors"
									aria-label="Show floorplan"
									onClick={(e) => {
										e.stopPropagation();
										onToggleFloorplanVisibility();
									}}
								/>
							))}
						{tab.id === "floor" &&
							onToggleFloorVisibility &&
							(floorVisible ? (
								<Eye
									className="w-4 h-4 text-gray-300 hover:text-pop-600 transition-colors"
									aria-label="Hide floor"
									onClick={(e) => {
										e.stopPropagation();
										onToggleFloorVisibility();
									}}
								/>
							) : (
								<EyeOff
									className="w-4 h-4 text-pop-600 hover:text-pop-700 transition-colors"
									aria-label="Show floor"
									onClick={(e) => {
										e.stopPropagation();
										onToggleFloorVisibility();
									}}
								/>
							))}
					</button>
				);
			})}
		</div>
	);
}
