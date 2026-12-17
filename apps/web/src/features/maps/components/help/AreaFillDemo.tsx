/**
 * Looping Fill-tool demo — a cursor clicks inside a walled room and the
 * area floods outward to the walls, then the created boundary pops in.
 * Shown inside the "Fill Tool" feature-help card on the Areas tab.
 *
 * Pure CSS (`area-fill-demo-*` keyframes
 * in _animations.css) over hand-authored SVG. The flood is a sage circle
 * scaling up inside a static clipPath of the room region. Static markup =
 * the COMPLETED state (flooded room + dashed boundary, cursor hidden), so
 * the global prefers-reduced-motion clamp leaves a finished diagram.
 */
export function AreaFillDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: click inside a walled room and it fills to its boundaries"
			>
				<defs>
					{/* the enclosed left room — the flood circle is clipped to it */}
					<clipPath id="area-fill-demo-room">
						<rect x="40" y="26" width="80" height="68" />
					</clipPath>
				</defs>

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

				{/* the flood — a sage circle growing from the click point,
				    clipped to the room so it stops at the walls */}
				<g clipPath="url(#area-fill-demo-room)">
					<circle
						cx="80"
						cy="60"
						r="95"
						fill="rgba(92, 144, 105, 0.28)"
						className="area-fill-demo-flood"
					/>
				</g>

				{/* sketched walls: outer building + one interior wall — the fill
				    stops at the interior wall, not the whole building */}
				<rect
					x="40"
					y="26"
					width="128"
					height="68"
					rx="2"
					fill="none"
					stroke="#3f6b4b"
					strokeWidth="2.5"
				/>
				<line x1="120" y1="26" x2="120" y2="94" stroke="#3f6b4b" strokeWidth="2.5" />

				{/* the created area boundary — pops in after the flood */}
				<rect
					x="44"
					y="30"
					width="72"
					height="60"
					rx="3"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					strokeDasharray="6 4"
					className="area-fill-demo-boundary"
				/>

				{/* click pulse ring */}
				<circle
					cx="80"
					cy="60"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="area-fill-demo-pulse"
				/>

				{/* the cursor moving in for the click */}
				<g className="area-fill-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				One click inside a walled room fills it to the boundaries — done.
			</p>
		</div>
	);
}
