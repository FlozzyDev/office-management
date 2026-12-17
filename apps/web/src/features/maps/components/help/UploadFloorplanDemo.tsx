/**
 * Looping Upload-Floorplan demo — a floorplan sheet drops into a dashed
 * upload zone and settles as a tracing underlay. Shown inside the
 * "Upload Floorplan" feature-help card on the Map tab.
 *
 * Pure CSS (`upload-fp-demo-*` keyframes
 * in _animations.css) over hand-authored SVG. Static markup = the landed
 * sheet (drop zone hidden), so the reduced-motion clamp leaves a
 * finished diagram.
 */
export function UploadFloorplanDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: drop a floorplan image and it lands as a tracing guide"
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

				{/* dashed drop zone + arrow — visible until the sheet lands */}
				<g opacity="0" className="upload-fp-demo-zone">
					<rect
						x="48"
						y="24"
						width="112"
						height="72"
						rx="6"
						fill="rgba(92, 144, 105, 0.05)"
						stroke="#5C9069"
						strokeWidth="2"
						strokeDasharray="6 4"
					/>
					<path
						d="M104 48 v14 m-6,-6 l6,6 l6,-6"
						fill="none"
						stroke="#5C9069"
						strokeWidth="2.5"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</g>

				{/* the floorplan sheet — drops in from above and settles */}
				<g className="upload-fp-demo-sheet">
					<rect
						x="56"
						y="30"
						width="96"
						height="60"
						rx="3"
						fill="#ffffff"
						stroke="#d8d2c4"
						strokeWidth="1.5"
					/>
					{/* sketched plan lines on the sheet */}
					<g stroke="#b5b1a9" strokeWidth="1.5" fill="none">
						<rect x="64" y="38" width="80" height="44" rx="1" />
						<line x1="100" y1="38" x2="100" y2="62" />
						<line x1="100" y1="62" x2="144" y2="62" />
					</g>
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Drop in a floorplan image — it sits behind everything as a tracing guide.
			</p>
		</div>
	);
}
