/**
 * Looping Draw-tool demo — a cursor clicks corner to corner, tracing a
 * custom area boundary that closes and fills sage. Shown inside the
 * "Draw Tool" feature-help card on the Areas tab.
 *
 * Pure CSS (`area-draw-demo-*` keyframes
 * in _animations.css) over hand-authored SVG. Static markup = the
 * COMPLETED area (outline + fill + vertices, cursor hidden), so the
 * global prefers-reduced-motion clamp (instant one-shot run) leaves a
 * finished "example" diagram.
 */
export function AreaDrawDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: click corner to corner to outline an area, then close the shape"
			>
				{/* paper + faint grid */}
				<rect width="208" height="120" rx="8" fill="#fbf8f0" />
				<g stroke="#ece5d4" strokeWidth="1">
					<line x1="0" y1="30" x2="208" y2="30" />
					<line x1="0" y1="60" x2="208" y2="60" />
					<line x1="0" y1="90" x2="208" y2="90" />
					<line x1="52" y1="0" x2="52" y2="120" />
					<line x1="104" y1="0" x2="104" y2="120" />
					<line x1="156" y1="0" x2="156" y2="120" />
				</g>

				{/* area fill — fades in once the boundary closes */}
				<path
					d="M48,34 L162,28 L156,90 L52,84 Z"
					fill="rgba(92, 144, 105, 0.18)"
					className="area-draw-demo-fill"
				/>

				{/* the boundary — draws itself corner to corner */}
				<path
					d="M48,34 L162,28 L156,90 L52,84 Z"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					strokeLinejoin="round"
					pathLength={100}
					strokeDasharray="100"
					className="area-draw-demo-outline"
				/>

				{/* vertex dots — pop in as each corner is clicked */}
				<circle
					cx="48"
					cy="34"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="area-draw-demo-v1"
				/>
				<circle
					cx="162"
					cy="28"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="area-draw-demo-v2"
				/>
				<circle
					cx="156"
					cy="90"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="area-draw-demo-v3"
				/>
				<circle
					cx="52"
					cy="84"
					r="3.5"
					fill="#5C9069"
					stroke="#fbf8f0"
					strokeWidth="1.5"
					className="area-draw-demo-v4"
				/>

				{/* the cursor clicking each corner */}
				<g className="area-draw-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Click corner to corner to outline the area, then close the shape to create it.
			</p>
		</div>
	);
}
