/**
 * Looping demos for the two FLOOR sub-tools (feature-help cards).
 *
 * Pure CSS keyframes in _animations.css
 * over hand-authored SVG; static markup = the completed diagram so the
 * reduced-motion clamp leaves a finished still. Walls are tan
 * (DEFAULT_WALL_COLOR) like the real renderer; the generated floor is
 * white (the app's untextured default), and the texture demo re-tints it
 * with a wood tone from the material picker.
 */

const WALL = "#CFC2AB";
const WOOD = "#d9c39a";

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

/** Generate: closed exterior walls → floor floods the whole interior. */
export function FloorGenerateDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: with the exterior closed, Generate floods the inside with a floor"
			>
				<defs>
					{/* the building interior — the floor flood is clipped to it */}
					<clipPath id="floor-gen-demo-interior">
						<rect x="56" y="36" width="96" height="48" />
					</clipPath>
				</defs>

				<DemoPaper />

				{/* the floor — floods outward from the center to the walls */}
				<g clipPath="url(#floor-gen-demo-interior)">
					<circle cx="104" cy="60" r="72" fill="#ffffff" className="floor-gen-demo-flood" />
				</g>

				{/* closed exterior shell (drawn over the flood edge) */}
				<path
					d="M52,32 L156,32 L156,88 L52,88 Z"
					fill="none"
					stroke={WALL}
					strokeWidth="8"
					strokeLinejoin="miter"
				/>

				{/* generate spark at the center */}
				<circle
					cx="104"
					cy="60"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="floor-gen-demo-pulse"
				/>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Once the exterior closes, Generate fills everything inside with a floor.
			</p>
		</div>
	);
}

/** Texture: click a material swatch and the whole floor re-tints. */
export function FloorTextureDemo() {
	return (
		<div className="rounded-xl border border-pop-100 bg-pop-50/40 p-3 space-y-2">
			<svg
				viewBox="0 0 208 120"
				className="w-full h-auto"
				role="img"
				aria-label="Example: pick a material swatch and the floor re-tints instantly"
			>
				<DemoPaper />

				{/* building with its generated floor (white default) */}
				<rect x="56" y="30" width="96" height="40" fill="#ffffff" />
				{/* the wood re-tint — fades in when the swatch is clicked */}
				<rect x="56" y="30" width="96" height="40" fill={WOOD} className="floor-tex-demo-wood" />
				<path
					d="M52,26 L156,26 L156,74 L52,74 Z"
					fill="none"
					stroke={WALL}
					strokeWidth="8"
					strokeLinejoin="miter"
				/>

				{/* material swatches (the picker) */}
				<rect
					x="64"
					y="86"
					width="16"
					height="16"
					rx="4"
					fill="#ffffff"
					stroke="#d8d2c4"
					strokeWidth="1.5"
				/>
				<rect
					x="96"
					y="86"
					width="16"
					height="16"
					rx="4"
					fill={WOOD}
					stroke="#d8d2c4"
					strokeWidth="1.5"
				/>
				<rect
					x="128"
					y="86"
					width="16"
					height="16"
					rx="4"
					fill="#b9b2a6"
					stroke="#d8d2c4"
					strokeWidth="1.5"
				/>

				{/* selection rings: starts on white, jumps to wood on click */}
				<rect
					x="61.5"
					y="83.5"
					width="21"
					height="21"
					rx="6"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="floor-tex-demo-ring-white"
				/>
				<rect
					x="93.5"
					y="83.5"
					width="21"
					height="21"
					rx="6"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					className="floor-tex-demo-ring-wood"
				/>

				{/* click pulse on the wood swatch */}
				<circle
					cx="104"
					cy="94"
					r="7"
					fill="none"
					stroke="#5C9069"
					strokeWidth="2"
					opacity="0"
					className="floor-tex-demo-pulse"
				/>

				{/* the cursor picking the wood swatch */}
				<g className="floor-tex-demo-cursor" opacity="0">
					<circle r="5" fill="#5C9069" stroke="#fbf8f0" strokeWidth="1.5" />
				</g>
			</svg>
			<p className="text-[11px] text-gray-600 leading-relaxed">
				Pick a material and the whole floor re-tints instantly — try a few.
			</p>
		</div>
	);
}
