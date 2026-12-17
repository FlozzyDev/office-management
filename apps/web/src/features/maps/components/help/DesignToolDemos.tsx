/**
 * Looping demos for the three DESIGN sub-tools (feature-help cards).
 *
 * Pure CSS keyframes in _animations.css
 * over hand-authored SVG; static markup = the completed diagram so the
 * reduced-motion clamp leaves a finished still. The object demo's couch
 * uses the real asset palette (upholstery #E3DDD1/#CBC4B4, frame
 * #8A8578); icons and labels pop in with the same placement-pop feel as
 * the canvas.
 */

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

/** Icons: click the map, an amenity marker pops in with its name. */
export function DesignIconsDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: click the map to drop an amenity icon with its name label"
			>
				<DemoPaper />

				{/* the icon tile — pops in on click */}
				<g className="design-icons-demo-icon">
					<rect
						x="90"
						y="36"
						width="28"
						height="28"
						rx="7"
						fill="#ffffff"
						stroke="#5C9069"
						strokeWidth="2"
					/>
					{/* simple restroom-person glyph */}
					<circle cx="104" cy="45" r="3.5" fill="#5C9069" />
					<rect x="99" y="50" width="10" height="10" rx="4.5" fill="#5C9069" />
				</g>

				{/* name label under the icon */}
				<g className="design-icons-demo-label">
					<rect
						x="85"
						y="70"
						width="38"
						height="12"
						rx="6"
						fill="#ffffff"
						stroke="#e5e0d5"
						strokeWidth="1"
					/>
					<text x="104" y="78.5" textAnchor="middle" fontSize="7" fontWeight="600" fill="#6b665c">
						Restroom
					</text>
				</g>

				{/* click pulse */}
				<circle
					cx="104"
					cy="50"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="design-icons-demo-pulse"
				/>

				{/* the cursor placing the icon */}
				<g className="design-icons-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Click to drop an icon — a marker that helps people find restrooms, exits, and more.
			</p>
		</div>
	);
}

/** Objects: click the map, a piece of furniture pops in. */
export function DesignObjectsDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: click the map to place a piece of furniture"
			>
				<DemoPaper />

				{/* top-down couch in the real asset palette — pops in on click */}
				<g className="design-objects-demo-couch">
					<rect
						x="80"
						y="44"
						width="48"
						height="30"
						rx="7"
						fill="#E3DDD1"
						stroke="#8A8578"
						strokeWidth="1.5"
					/>
					{/* back cushion strip */}
					<rect x="83" y="47" width="42" height="8" rx="4" fill="#CBC4B4" />
					{/* armrests */}
					<rect x="82" y="46" width="7" height="26" rx="3.5" fill="#CBC4B4" />
					<rect x="119" y="46" width="7" height="26" rx="3.5" fill="#CBC4B4" />
				</g>

				{/* click pulse */}
				<circle
					cx="104"
					cy="59"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="design-objects-demo-pulse"
				/>

				{/* the cursor placing the couch */}
				<g className="design-objects-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Click to place furniture and decor — rotate and resize it after placing.
			</p>
		</div>
	);
}

/** Labels: click anywhere and type — the text appears on the map. */
export function DesignLabelsDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: click the map and type to drop a text label"
			>
				<DemoPaper />

				{/* the label pill — pops in on click, then the text types out */}
				<g className="design-labels-demo-pill">
					<rect
						x="66"
						y="49"
						width="76"
						height="20"
						rx="10"
						fill="#ffffff"
						stroke="#e5e0d5"
						strokeWidth="1"
					/>
					<text x="104" y="62.5" textAnchor="middle" fontSize="10" fontWeight="600" fill="#4a463f">
						Sales Wing
					</text>
					{/* typing cover — shrinks right-to-left in steps to reveal the
					    text like it's being typed. Markup is scaleX(0) (revealed)
					    for the reduced-motion static state. */}
					<rect
						x="72"
						y="52"
						width="66"
						height="14"
						fill="#ffffff"
						style={{ transform: "scaleX(0)" }}
						className="design-labels-demo-cover"
					/>
				</g>

				{/* click pulse */}
				<circle
					cx="104"
					cy="59"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="design-labels-demo-pulse"
				/>

				{/* the cursor clicking the empty spot */}
				<g className="design-labels-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Click anywhere and type — name zones like “Sales Wing” right on the map.
			</p>
		</div>
	);
}
