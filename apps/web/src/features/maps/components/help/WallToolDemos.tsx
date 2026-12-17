/**
 * Looping demos for the five WALLS sub-tools (feature-help cards).
 *
 * Pure CSS keyframes in _animations.css
 * over hand-authored SVG; static markup = the completed diagram so the
 * reduced-motion clamp leaves a finished still.
 *
 * The scenes mirror the REAL tool rendering: walls are tan (#CFC2AB,
 * DEFAULT_WALL_COLOR) with exterior exactly 2× the interior thickness
 * (EXTERIOR_WALL_PX vs INTERIOR_WALL_PX), doors are amber pills that
 * match the wall thickness, and windows are pale-blue glass strips
 * (WINDOW_COLOR/WINDOW_BORDER_COLOR) with a center mullion.
 */

const WALL = "#CFC2AB";
const EXT_W = 8; // demo-scale exterior thickness (2× interior, like the app)
const INT_W = 4;

function DemoPaper() {
	return (
		<>
			<rect width="208" height="120" rx="8" fill="#fbf8f0" />
			<g stroke="#ece5d4" strokeWidth="1">
				<line x1="0" y1="30" x2="208" y2="30" />
				<line x1="0" y1="60" x2="208" y2="60" />
				<line x1="0" y1="90" x2="208" y2="90" />
				<line x1="52" y1="0" x2="52" y2="120" />
				<line x1="104" y1="0" x2="104" y2="120" />
				<line x1="156" y1="0" x2="156" y2="120" />
			</g>
		</>
	);
}

/** Exterior walls: thick, and MUST close back into a loop. */
export function ExteriorWallsDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: click corner to corner around the building and close the loop"
			>
				<DemoPaper />

				{/* the exterior shell — four separate segments, each SNAPPING in
				    right after its corner click (square caps so butt-jointed
				    segments still read as mitered corners). The old single-path
				    continuous draw looked like freehand dragging — misleading,
				    the pen places vertices. */}
				<line
					x1="52"
					y1="32"
					x2="156"
					y2="32"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinecap="square"
					pathLength={100}
					strokeDasharray="100"
					className="ext-walls-demo-seg1"
				/>
				<line
					x1="156"
					y1="32"
					x2="156"
					y2="88"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinecap="square"
					pathLength={100}
					strokeDasharray="100"
					className="ext-walls-demo-seg2"
				/>
				<line
					x1="156"
					y1="88"
					x2="52"
					y2="88"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinecap="square"
					pathLength={100}
					strokeDasharray="100"
					className="ext-walls-demo-seg3"
				/>
				<line
					x1="52"
					y1="88"
					x2="52"
					y2="32"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinecap="square"
					pathLength={100}
					strokeDasharray="100"
					className="ext-walls-demo-seg4"
				/>

				{/* vertex dots — pop at each click */}
				<circle
					cx="52"
					cy="32"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="ext-walls-demo-v1"
				/>
				<circle
					cx="156"
					cy="32"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="ext-walls-demo-v2"
				/>
				<circle
					cx="156"
					cy="88"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="ext-walls-demo-v3"
				/>
				<circle
					cx="52"
					cy="88"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="ext-walls-demo-v4"
				/>

				{/* closure pulse — fires when the loop closes on the first vertex */}
				<circle
					cx="52"
					cy="32"
					r="8"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="ext-walls-demo-close-pulse"
				/>

				{/* the cursor clicking each corner */}
				<g className="ext-walls-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Exterior walls are thick and must close — click around the building and end where you
				started.
			</p>
		</div>
	);
}

/** Interior walls: thinner, connect onto the exterior shell. */
export function InteriorWallsDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: draw thinner interior walls that connect to the exterior shell"
			>
				<DemoPaper />

				{/* existing exterior shell (context, always visible) */}
				<path
					d="M52,32 L156,32 L156,88 L52,88 Z"
					fill="none"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinejoin="miter"
				/>

				{/* interior walls — thinner, each segment snaps in after the
				    cursor clicks its two endpoints (click-then-form, matching
				    the exterior demo) */}
				<line
					x1="104"
					y1="32"
					x2="104"
					y2="88"
					stroke={WALL}
					strokeWidth={INT_W}
					strokeLinecap="square"
					pathLength={100}
					strokeDasharray="100"
					className="int-walls-demo-seg1"
				/>
				<line
					x1="104"
					y1="60"
					x2="156"
					y2="60"
					stroke={WALL}
					strokeWidth={INT_W}
					strokeLinecap="square"
					pathLength={100}
					strokeDasharray="100"
					className="int-walls-demo-seg2"
				/>

				{/* junction dots where the new walls attach */}
				<circle
					cx="104"
					cy="32"
					r="3"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="int-walls-demo-v1"
				/>
				<circle
					cx="104"
					cy="88"
					r="3"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="int-walls-demo-v2"
				/>
				<circle
					cx="104"
					cy="60"
					r="3"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="int-walls-demo-v3"
				/>
				<circle
					cx="156"
					cy="60"
					r="3"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="int-walls-demo-v4"
				/>

				{/* the cursor drawing both segments */}
				<g className="int-walls-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Interior walls are thinner and connect onto the exterior — split the space into rooms.
			</p>
		</div>
	);
}

/** Doors: click a wall, a door pill snaps onto it. */
export function DoorsDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: click a wall to place a door that snaps onto it"
			>
				<DemoPaper />

				{/* walls: exterior shell + one interior divider */}
				<path
					d="M52,32 L156,32 L156,88 L52,88 Z"
					fill="none"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinejoin="miter"
				/>
				<line x1="104" y1="32" x2="104" y2="88" stroke={WALL} strokeWidth={INT_W} />

				{/* the door — amber pill spanning the wall, pops in on click */}
				<rect
					x="101"
					y="50"
					width="6"
					height="20"
					rx="3"
					fill="#f59e0b"
					className="doors-demo-door"
				/>

				{/* click pulse on the wall */}
				<circle
					cx="104"
					cy="60"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="doors-demo-pulse"
				/>

				{/* the cursor moving to the wall */}
				<g className="doors-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Click any wall and a door snaps onto it, sized to match the wall's thickness.
			</p>
		</div>
	);
}

/** Windows: press on a wall, drag along it to set the length. */
export function WindowsDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: press on a wall and drag along it to stretch a window"
			>
				<DemoPaper />

				{/* exterior shell */}
				<path
					d="M52,32 L156,32 L156,88 L52,88 Z"
					fill="none"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinejoin="miter"
				/>

				{/* the window — glass strip stretching with the drag */}
				<g className="windows-demo-glass">
					<rect
						x="76"
						y="28"
						width="60"
						height="8"
						fill="#b8d4e8"
						fillOpacity="0.9"
						stroke="#5b7fa6"
						strokeWidth="1"
					/>
					<line
						x1="76"
						y1="32"
						x2="136"
						y2="32"
						stroke="#5b7fa6"
						strokeWidth="0.75"
						opacity="0.5"
					/>
				</g>

				{/* press pulse at the anchor point */}
				<circle
					cx="76"
					cy="32"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="windows-demo-pulse"
				/>

				{/* the cursor pressing then dragging along the wall */}
				<g className="windows-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Press on a wall and drag along it — the window stretches to the length you want.
			</p>
		</div>
	);
}

/**
 * Wall filler: picks up where the Interior Walls demo ends — same
 * building, same dividers. The top-right room gets outlined and filled
 * with the wall color so the whole section reads as one solid block of
 * wall (the point of filler: greying out sections / thickening walls).
 */
export function WallFillerDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: outline a walled-off section and it fills solid in the wall color"
			>
				<DemoPaper />

				{/* the Interior Walls demo's finished building (context) */}
				<path
					d="M52,32 L156,32 L156,88 L52,88 Z"
					fill="none"
					stroke={WALL}
					strokeWidth={EXT_W}
					strokeLinejoin="miter"
				/>
				<path d="M104,32 L104,88 M104,60 L156,60" fill="none" stroke={WALL} strokeWidth={INT_W} />

				{/* the filler — fills the top-right room solid, merging it with
				    the surrounding walls into one wall-colored block. Rendered
				    after the walls because filler sits ON TOP in the app. */}
				<rect x="104" y="32" width="52" height="28" fill={WALL} className="filler-demo-patch" />

				{/* pen outline around the section (draws, then fades once filled) */}
				<path
					d="M104,32 L156,32 L156,60 L104,60 Z"
					fill="none"
					stroke="#5C9069"
					strokeWidth="1.5"
					strokeDasharray="100"
					pathLength={100}
					opacity="0"
					className="filler-demo-outline"
				/>

				{/* vertex dots for the pen shape */}
				<circle
					cx="104"
					cy="32"
					r="2.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1"
					opacity="0"
					className="filler-demo-v1"
				/>
				<circle
					cx="156"
					cy="32"
					r="2.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1"
					opacity="0"
					className="filler-demo-v2"
				/>
				<circle
					cx="156"
					cy="60"
					r="2.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1"
					opacity="0"
					className="filler-demo-v3"
				/>
				<circle
					cx="104"
					cy="60"
					r="2.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1"
					opacity="0"
					className="filler-demo-v4"
				/>

				{/* the cursor clicking the four corners */}
				<g className="filler-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Outline a walled-off section and it fills in the wall color — the whole block reads as one
				solid wall.
			</p>
		</div>
	);
}
