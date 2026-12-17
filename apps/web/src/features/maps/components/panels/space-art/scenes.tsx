/**
 * Placeholder-art scenes — one hand-drawn SVG vignette per SpaceTypeCategory.
 *
 * Each scene is a pure <g> painted inside SpacePlaceholderArt's shared
 * 380×190 frame (cream paper + grid + tint wash). Same dialect as the
 * help demos (AreaDrawDemo etc.): flat COZY palette fills, 2px rounded
 * strokes, no gradients. Idle motion is garnish only — the static markup
 * IS the complete scene, so the global reduced-motion clamp freezes each
 * loop into a finished illustration (`space-art-*` keyframes in
 * styles/_animations.css).
 *
 * CSS-transform caveat: a CSS animation's `transform` REPLACES an SVG
 * `transform` attribute on the same element, so every animated part is a
 * nested <g> — outer <g> holds the positioning transform, inner <g>
 * carries the animation class.
 */

// Shared COZY neutrals (accents live in SPACE_ART_ACCENTS)
const WOOD = "#CFC2AB";
const WOOD_DARK = "#B9A98C";
const CREAM = "#FFFDF6";
const SHADOW = "#E9E2D2";
const INK = "#8A8478";
const SAGE = "#5C9069";
const BLUE = "#5B8FA8";
const PURPLE = "#8B6BAE";
const AMBER = "#DAA14A";
const TERRACOTTA = "#A85E45";

/** Desk with a smiling monitor, potted plant, and steaming coffee. */
export function WorkspaceScene() {
	return (
		<g>
			{/* ground shadow */}
			<ellipse cx="190" cy="166" rx="140" ry="10" fill={SHADOW} />

			{/* desk */}
			<rect
				x="120"
				y="98"
				width="170"
				height="10"
				rx="5"
				fill={WOOD}
				stroke={WOOD_DARK}
				strokeWidth="2"
			/>
			<rect x="132" y="108" width="7" height="54" rx="3" fill={WOOD_DARK} />
			<rect x="271" y="108" width="7" height="54" rx="3" fill={WOOD_DARK} />

			{/* monitor */}
			<rect x="196" y="88" width="8" height="10" fill={INK} />
			<rect x="186" y="94" width="28" height="5" rx="2.5" fill={INK} />
			<rect
				x="168"
				y="48"
				width="64"
				height="42"
				rx="8"
				fill={CREAM}
				stroke={SAGE}
				strokeWidth="2.5"
			/>
			{/* screen face — eyes blink, smile stays */}
			<circle cx="190" cy="64" r="2.5" fill={SAGE} className="space-art-blink" />
			<circle cx="210" cy="64" r="2.5" fill={SAGE} className="space-art-blink" />
			<path
				d="M192 74 Q200 80 208 74"
				fill="none"
				stroke={SAGE}
				strokeWidth="2.5"
				strokeLinecap="round"
			/>

			{/* coffee mug + steam */}
			<rect x="248" y="84" width="16" height="14" rx="3" fill={TERRACOTTA} />
			<path
				d="M264 87 q7 3.5 0 8"
				fill="none"
				stroke={TERRACOTTA}
				strokeWidth="2.5"
				strokeLinecap="round"
			/>
			<path
				d="M253 79 q2.5 -4 0 -8"
				fill="none"
				stroke={WOOD_DARK}
				strokeWidth="2"
				strokeLinecap="round"
				className="space-art-steam"
			/>
			<path
				d="M259 79 q-2.5 -4 0 -8"
				fill="none"
				stroke={WOOD_DARK}
				strokeWidth="2"
				strokeLinecap="round"
				className="space-art-steam-late"
			/>

			{/* potted plant on the desk, next to the monitor */}
			<ellipse cx="148" cy="66" rx="5" ry="12" fill={SAGE} />
			<ellipse cx="148" cy="70" rx="5" ry="11" fill={SAGE} transform="rotate(-28 148 80)" />
			<ellipse cx="148" cy="70" rx="5" ry="11" fill={SAGE} transform="rotate(28 148 80)" />
			<path d="M139 84 L157 84 L154 98 L142 98 Z" fill={TERRACOTTA} />
			<rect x="136" y="80" width="24" height="5" rx="2.5" fill={TERRACOTTA} />
		</g>
	);
}

/** Oval meeting table, chairs, chatting speech bubbles, wall clock. */
export function RoomScene() {
	return (
		<g>
			{/* ground shadow */}
			<ellipse cx="190" cy="158" rx="150" ry="10" fill={SHADOW} />

			{/* far-side chairs (behind the table) */}
			<circle cx="108" cy="94" r="11" fill={BLUE} stroke="#fbf8f0" strokeWidth="2" />
			<circle cx="272" cy="94" r="11" fill={BLUE} stroke="#fbf8f0" strokeWidth="2" />

			{/* table */}
			<ellipse cx="190" cy="126" rx="100" ry="30" fill={WOOD} stroke={WOOD_DARK} strokeWidth="2" />

			{/* near-side chairs */}
			<circle cx="118" cy="160" r="11" fill={BLUE} stroke="#fbf8f0" strokeWidth="2" />
			<circle cx="262" cy="160" r="11" fill={BLUE} stroke="#fbf8f0" strokeWidth="2" />

			{/* conversation bubbles */}
			<g className="space-art-bob">
				<rect x="132" y="38" width="52" height="30" rx="10" fill={BLUE} />
				<path d="M150 67 L162 67 L148 78 Z" fill={BLUE} />
				<circle cx="148" cy="53" r="2.5" fill={CREAM} />
				<circle cx="158" cy="53" r="2.5" fill={CREAM} />
				<circle cx="168" cy="53" r="2.5" fill={CREAM} />
			</g>
			<g className="space-art-bob-late">
				<rect
					x="196"
					y="24"
					width="48"
					height="28"
					rx="10"
					fill={CREAM}
					stroke={BLUE}
					strokeWidth="2"
				/>
				{/* speech tail (mirrors the blue bubble's, pointing down-right).
				    Open path: fill closes the triangle along the bubble edge but
				    the stroke only runs the two drawn sides — no seam line. */}
				<path
					d="M223 51 L240 63 L235 51"
					fill={CREAM}
					stroke={BLUE}
					strokeWidth="2"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
				<circle cx="211" cy="38" r="2.5" fill={BLUE} />
				<circle cx="220" cy="38" r="2.5" fill={BLUE} />
				<circle cx="229" cy="38" r="2.5" fill={BLUE} />
			</g>

			{/* wall clock — minute hand does a slow lap. Top-LEFT corner: the
			    hero's edit/close controls float over the top-right. */}
			<circle cx="48" cy="46" r="16" fill={CREAM} stroke={BLUE} strokeWidth="2.5" />
			<line x1="48" y1="46" x2="53" y2="41" stroke={BLUE} strokeWidth="2.5" strokeLinecap="round" />
			<g transform="translate(48 46)">
				<g className="space-art-clock-hand">
					<line x1="0" y1="0" x2="0" y2="-11" stroke={BLUE} strokeWidth="2" strokeLinecap="round" />
				</g>
			</g>
			<circle cx="48" cy="46" r="2" fill={BLUE} />
		</g>
	);
}

/** Door with a warm light spill, desk with lamp + smiling monitor, bookshelf. */
export function OfficeScene() {
	return (
		<g>
			{/* ground shadow + rug */}
			<ellipse cx="190" cy="164" rx="150" ry="9" fill={SHADOW} />
			<ellipse cx="205" cy="168" rx="60" ry="8" fill={PURPLE} opacity="0.25" />

			{/* door + warm light spilling under it */}
			<ellipse cx="86" cy="163" rx="34" ry="8" fill="#F2E4C2" opacity="0.8" />
			<rect
				x="58"
				y="52"
				width="56"
				height="110"
				rx="6"
				fill="none"
				stroke={PURPLE}
				strokeWidth="2.5"
			/>
			<rect
				x="64"
				y="58"
				width="44"
				height="104"
				rx="4"
				fill={WOOD}
				stroke={WOOD_DARK}
				strokeWidth="2"
			/>
			<circle cx="100" cy="112" r="3" fill={PURPLE} />

			{/* desk (center) with lamp + smiling monitor */}
			<circle
				cx="160"
				cy="90"
				r="14"
				fill="#F2E4C2"
				opacity="0.55"
				className="space-art-glow-pulse"
			/>
			<rect
				x="146"
				y="112"
				width="118"
				height="9"
				rx="4.5"
				fill={WOOD}
				stroke={WOOD_DARK}
				strokeWidth="2"
			/>
			<rect x="156" y="121" width="6" height="42" rx="3" fill={WOOD_DARK} />
			<rect x="248" y="121" width="6" height="42" rx="3" fill={WOOD_DARK} />

			{/* lamp on the desk's left end (glow pulses gently) */}
			<line
				x1="160"
				y1="110"
				x2="160"
				y2="88"
				stroke={PURPLE}
				strokeWidth="2.5"
				strokeLinecap="round"
			/>
			<path d="M150 88 L170 88 L165 74 L155 74 Z" fill={PURPLE} />
			<ellipse cx="160" cy="110" rx="9" ry="3" fill={PURPLE} />

			{/* smiling monitor (same friend as the workspace scene, in purple) */}
			<rect x="208" y="102" width="8" height="10" fill={INK} />
			<rect x="198" y="108" width="28" height="5" rx="2.5" fill={INK} />
			<rect
				x="180"
				y="62"
				width="64"
				height="42"
				rx="8"
				fill={CREAM}
				stroke={PURPLE}
				strokeWidth="2.5"
			/>
			<circle cx="202" cy="78" r="2.5" fill={PURPLE} className="space-art-blink" />
			<circle cx="222" cy="78" r="2.5" fill={PURPLE} className="space-art-blink" />
			<path
				d="M204 88 Q212 94 220 88"
				fill="none"
				stroke={PURPLE}
				strokeWidth="2.5"
				strokeLinecap="round"
			/>

			{/* bookshelf (right) — spines in the whole COZY palette */}
			<rect
				x="280"
				y="76"
				width="64"
				height="86"
				rx="4"
				fill={WOOD}
				stroke={WOOD_DARK}
				strokeWidth="2"
			/>
			<line x1="282" y1="119" x2="342" y2="119" stroke={WOOD_DARK} strokeWidth="2" />
			<rect x="286" y="84" width="9" height="32" rx="2" fill={SAGE} />
			<rect x="297" y="84" width="9" height="32" rx="2" fill={AMBER} />
			<rect x="308" y="84" width="9" height="32" rx="2" fill={BLUE} />
			<rect x="319" y="84" width="9" height="32" rx="2" fill={TERRACOTTA} />
			<rect x="288" y="125" width="9" height="32" rx="2" fill={PURPLE} />
			<rect x="299" y="125" width="9" height="32" rx="2" fill={SAGE} />
			<rect x="310" y="125" width="9" height="32" rx="2" fill={AMBER} />
		</g>
	);
}

/** Friendly car in a parking bay, visiting bird, swaying tree. */
export function ParkingScene() {
	return (
		<g>
			{/* lot */}
			<rect x="0" y="112" width="380" height="78" fill="#E8E4DA" />
			<line x1="0" y1="112" x2="380" y2="112" stroke="#DAD4C6" strokeWidth="2" />

			{/* bay lines */}
			<line
				x1="106"
				y1="122"
				x2="106"
				y2="182"
				stroke={CREAM}
				strokeWidth="4"
				strokeLinecap="round"
				strokeDasharray="10 9"
			/>
			<line
				x1="274"
				y1="122"
				x2="274"
				y2="182"
				stroke={CREAM}
				strokeWidth="4"
				strokeLinecap="round"
				strokeDasharray="10 9"
			/>

			{/* car */}
			<ellipse cx="190" cy="176" rx="62" ry="7" fill="#DAD4C6" />
			<path d="M152 136 Q156 116 176 114 L204 114 Q224 116 228 136 Z" fill={SAGE} />
			<path
				d="M132 168 L132 150 Q132 138 146 136 L234 136 Q248 138 248 150 L248 168 Q248 172 242 172 L138 172 Q132 172 132 168 Z"
				fill={SAGE}
			/>
			<path d="M160 134 Q163 120 178 119 L200 119 Q216 120 220 134 Z" fill={CREAM} />
			<line x1="190" y1="119" x2="190" y2="134" stroke={SAGE} strokeWidth="2" />
			<circle cx="156" cy="172" r="11" fill="#57534E" />
			<circle cx="156" cy="172" r="4.5" fill={CREAM} />
			<circle cx="224" cy="172" r="11" fill="#57534E" />
			<circle cx="224" cy="172" r="4.5" fill={CREAM} />
			<circle cx="243" cy="148" r="3" fill={AMBER} />

			{/* bird perched on the roof */}
			<g transform="translate(196 108)">
				<g className="space-art-hop">
					<path d="M-5 0 L-11 -5 L-5 -2 Z" fill={TERRACOTTA} />
					<circle cx="0" cy="-1" r="5" fill={AMBER} />
					<circle cx="5" cy="-5" r="3.5" fill={AMBER} />
					<path d="M8 -6 L12 -4.5 L8 -3 Z" fill={TERRACOTTA} />
					<circle cx="5.5" cy="-5.8" r="0.9" fill="#57534E" />
				</g>
				<line
					x1="-1.5"
					y1="4"
					x2="-1.5"
					y2="6"
					stroke="#57534E"
					strokeWidth="1.5"
					strokeLinecap="round"
				/>
				<line
					x1="1.5"
					y1="4"
					x2="1.5"
					y2="6"
					stroke="#57534E"
					strokeWidth="1.5"
					strokeLinecap="round"
				/>
			</g>

			{/* tree */}
			<g transform="translate(330 0)">
				<g className="space-art-sway">
					<rect x="-4" y="120" width="8" height="42" rx="3" fill={WOOD_DARK} />
					<circle cx="-16" cy="110" r="16" fill={SAGE} />
					<circle cx="16" cy="110" r="16" fill={SAGE} />
					<circle cx="0" cy="96" r="26" fill={SAGE} />
				</g>
			</g>
		</g>
	);
}

/** Indoor point of interest (Reception, Kitchen…) — counter with a service
 *  bell, a floating map pin, and sparkles calling attention to the spot. */
export function ZoneScene() {
	return (
		<g>
			{/* ground shadow + welcome mat */}
			<ellipse cx="190" cy="166" rx="140" ry="10" fill={SHADOW} />
			<ellipse cx="190" cy="172" rx="42" ry="6" fill={AMBER} opacity="0.3" />

			{/* reception counter */}
			<rect
				x="120"
				y="112"
				width="140"
				height="50"
				rx="6"
				fill={WOOD}
				stroke={WOOD_DARK}
				strokeWidth="2"
			/>
			<line x1="132" y1="120" x2="132" y2="154" stroke={WOOD_DARK} strokeWidth="1.5" />
			<line x1="248" y1="120" x2="248" y2="154" stroke={WOOD_DARK} strokeWidth="1.5" />
			<rect
				x="112"
				y="104"
				width="156"
				height="9"
				rx="4.5"
				fill={WOOD}
				stroke={WOOD_DARK}
				strokeWidth="2"
			/>

			{/* service bell on the counter */}
			<path d="M180 99 a10 10 0 0 1 20 0 Z" fill={AMBER} />
			<circle cx="190" cy="86" r="2.5" fill={AMBER} />
			<rect x="176" y="99" width="28" height="5" rx="2.5" fill={TERRACOTTA} />

			{/* floating map pin hovering above the bell — "this place is worth
			    knowing about" */}
			<g className="space-art-bob">
				<path
					d="M190 30 c-11 0 -19 8 -19 18 c0 12 19 28 19 28 c0 0 19 -16 19 -28 c0 -10 -8 -18 -19 -18 Z"
					fill={AMBER}
				/>
				<circle cx="190" cy="48" r="6.5" fill={CREAM} />
				<circle cx="190" cy="48" r="2.5" fill={TERRACOTTA} />
			</g>

			{/* sparkles */}
			<g className="space-art-shimmer">
				<path
					d="M136 34 L138.5 40 L144 42.5 L138.5 45 L136 51 L133.5 45 L128 42.5 L133.5 40 Z"
					fill={AMBER}
				/>
				<path
					d="M300 56 L301.8 60.2 L306 62 L301.8 63.8 L300 68 L298.2 63.8 L294 62 L298.2 60.2 Z"
					fill={AMBER}
					opacity="0.8"
				/>
			</g>
		</g>
	);
}
