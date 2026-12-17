import { cn } from "@/lib/utils";
import { RotateCcw } from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";

/**
 * The sandbox is a miniature of the real map builder, built in "world pixels"
 * on the map's actual grid unit (CELL_SIZE = 16, mirrored from
 * @app/core-domain). The room's exterior wall uses the real wall color +
 * 2-cell thickness, the pieces are the real visual templates (desk
 * space, couch object, plant object, kitchen icon), and dragging snaps to the
 * same hidden 16px grid the app uses.
 *
 * Interaction mirrors the editor: a press only SELECTS; a drag starts once
 * the pointer has travelled DRAG_THRESHOLD_PX. A dragged piece keeps the point
 * it was grabbed by (it never re-centers on the cursor), lifts to 80% while a
 * full-size footprint shows the cells it will land on, then settles with a
 * dust poof — drag-effects.ts, entity-animations.ts and poof.ts in the web
 * app are the originals. Desks/couches get the map's rotation handle: offset
 * sage circle, 30° snap, degree readout that fades after release. Footprints
 * are rotation-aware. Everything renders in percentages of the world box, so
 * the whole scene scales with the column.
 */
const CELL = 16;
const WORLD_W = 640; // 40 cells
const WORLD_H = 416; // 26 cells

/** Exterior wall — centerline rect + real 2-cell thickness (EXTERIOR_WALL_PX). */
const WALL = { x: 64, y: 48, w: 512, h: 320, thickness: 32, color: "#CFC2AB" };

/** Room interior in cell coordinates (x1/y1 exclusive): the wall's inner edge
 * runs x 80..560, y 64..352 in world px. */
const ROOM = { x0: 5, y0: 4, x1: 35, y1: 22 };

/** Width one repeat of the floor tile spans, in world px. The tile is the web
 * app's "planks.oak" floor pattern (features/maps/lib/floor-patterns.ts),
 * authored at world scale: 96 px = one 1.5 m plank, six 1-cell rows. */
const FLOOR_TEXTURE_TILE = 96;

/** Rotation handle geometry — mirrors entity-handles.ts defaults. */
const ROTATION_OFFSET = 12;
const ROTATION_SNAP_DEG = 30;

/** Screen px the pointer must travel before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 4;

/** Drag lift — mirrors DRAG_SCALE / LIFT_TWEEN_MS in the web app drag-effects.ts. */
const DRAG_SCALE = 0.8;
const LIFT_TRANSITION = "scale 120ms ease-out, filter 120ms ease-out";
/** Released pieces glide from where they were let go into their snapped cell. */
const SETTLE_TRANSITION =
	"left 160ms ease-out, top 160ms ease-out, translate 160ms ease-out, scale 120ms ease-out, filter 120ms ease-out";

/** Dust poof — mirrors the web app poof.ts (7 warm circles, 350ms, ease-out cubic). */
const POOF_COLORS = ["#d8d0bd", "#cbc4b4", "#e3ddd1"];
const POOF_PARTICLES = 7;
const POOF_ANIMATION = "sandbox-poof 350ms cubic-bezier(0.33, 1, 0.68, 1) forwards";

type PieceKey = "desk" | "couch" | "plant" | "kitchen";

interface PieceDef {
	key: PieceKey;
	label: string;
	img: string;
	/** Render size in world px (real template dimensions). */
	w: number;
	h: number;
	/** Icons stay upright on the real map; only objects/spaces rotate. */
	rotatable: boolean;
}

const PIECE_DEFS: Record<PieceKey, PieceDef> = {
	desk: {
		key: "desk",
		label: "Desk",
		img: "/sandbox/desk.svg",
		w: 96,
		h: 80,
		rotatable: true,
	},
	couch: {
		key: "couch",
		label: "Couch",
		img: "/sandbox/couch.svg",
		w: 160,
		h: 112,
		rotatable: true,
	},
	plant: {
		key: "plant",
		label: "Plant",
		img: "/sandbox/plant.svg",
		w: 48,
		h: 48,
		rotatable: false,
	},
	kitchen: {
		key: "kitchen",
		label: "Kitchen",
		img: "/sandbox/kitchen.svg",
		w: 48,
		h: 48,
		rotatable: false,
	},
};

const CHIPS: PieceKey[] = ["desk", "desk", "couch", "plant", "kitchen"];

/** Axis-aligned bounding box of the piece at a given rotation, in world px. */
function rotatedDims(key: PieceKey, rotation: number) {
	const def = PIECE_DEFS[key];
	const rad = (rotation * Math.PI) / 180;
	const cos = Math.abs(Math.cos(rad));
	const sin = Math.abs(Math.sin(rad));
	return { w: def.w * cos + def.h * sin, h: def.w * sin + def.h * cos };
}

/** Rotation-aware footprint in grid cells (the rotated AABB, ceiled). */
function footprint(key: PieceKey, rotation: number) {
	const d = rotatedDims(key, rotation);
	// Epsilon guards float fuzz (e.g. 96·cos(90°) ≈ 6e-15 extra).
	return { cw: Math.ceil(d.w / CELL - 1e-6), ch: Math.ceil(d.h / CELL - 1e-6) };
}

interface PlacedPiece {
	chip: number;
	key: PieceKey;
	/** Footprint anchor (top-left of the rotated AABB) in cell coordinates. */
	cx: number;
	cy: number;
	/** Degrees, snapped to 30° steps. */
	rotation: number;
	/** Where the user dragged the label, in world px from the piece's center.
	 * Unset = the template's default slot (see defaultLabelOffset). */
	labelOffset?: LabelOffset;
}

interface LabelOffset {
	dx: number;
	dy: number;
}

/** Map-label look — mirrors the web app text-label.ts: bold warm-gray text, no
 * pill by default, font-scaled padding (0.5em / 0.3em) for the hover ring.
 * Sizes are world px: desk labels 10 (DESK_LAYOUTS), icon names 11. */
const LABEL_FONT_SIZE: Partial<Record<PieceKey, number>> = { desk: 10, kitchen: 11 };
const LABEL_LINE_HEIGHT = 1.2;
const ICON_LABEL_GAP = 4;
/** The standard desk's label slot (48, 62) relative to the template center (48, 40). */
const DESK_LABEL_SLOT_DY = 22;

/** Desks are numbered in tray order ("Desk 1", "Desk 2"); the icon carries its
 * name. Furniture objects have no label on the real map either. */
function labelText(piece: PlacedPiece): string | null {
	if (piece.key === "kitchen") return PIECE_DEFS.kitchen.label;
	if (piece.key !== "desk") return null;
	const deskNumber = CHIPS.slice(0, piece.chip + 1).filter((key) => key === "desk").length;
	return `Desk ${deskNumber}`;
}

/** Default label slot: a desk's label sits on the desk body and turns with the
 * desk (the text itself stays upright); an icon's name hangs below it. */
function defaultLabelOffset(piece: PlacedPiece): LabelOffset {
	if (piece.key === "desk") {
		const rad = (piece.rotation * Math.PI) / 180;
		return { dx: -DESK_LABEL_SLOT_DY * Math.sin(rad), dy: DESK_LABEL_SLOT_DY * Math.cos(rad) };
	}
	const fontSize = LABEL_FONT_SIZE[piece.key] ?? 11;
	const labelHeight = fontSize * LABEL_LINE_HEIGHT;
	return { dx: 0, dy: PIECE_DEFS[piece.key].h / 2 + labelHeight / 2 + ICON_LABEL_GAP };
}

/** A press on a tray chip or a placed piece. `active` flips once the pointer
 * has travelled DRAG_THRESHOLD_PX — until then it is only a click. */
interface PressState {
	chip: number;
	key: PieceKey;
	startX: number;
	startY: number;
	x: number;
	y: number;
	active: boolean;
}

interface ChipDrag extends PressState {
	kind: "chip";
	/** Screen px per world px, so the carried piece renders at true map size. */
	worldScale: number;
}

interface MoveDrag extends PressState {
	kind: "move";
	rotation: number;
}

interface RotateDrag {
	kind: "rotate";
	chip: number;
	startPointerDeg: number;
	startRotation: number;
}

/** Dragging a label re-seats it relative to its piece — free-form, no grid. */
interface LabelDrag {
	kind: "label";
	chip: number;
	startX: number;
	startY: number;
	startOffset: LabelOffset;
	active: boolean;
}

type DragState = ChipDrag | MoveDrag | RotateDrag | LabelDrag;

interface SnapTarget {
	cx: number;
	cy: number;
	valid: boolean;
}

interface PoofParticle {
	id: number;
	/** Drift in world px. */
	dx: number;
	dy: number;
	radius: number;
	color: string;
}

interface Poof {
	id: number;
	x: number;
	y: number;
	particles: PoofParticle[];
}

function fits(
	key: PieceKey,
	rotation: number,
	cx: number,
	cy: number,
	placed: PlacedPiece[],
	excludeChip?: number,
): boolean {
	const { cw, ch } = footprint(key, rotation);
	if (cx < ROOM.x0 || cy < ROOM.y0 || cx + cw > ROOM.x1 || cy + ch > ROOM.y1) return false;
	for (const other of placed) {
		if (other.chip === excludeChip) continue;
		const o = footprint(other.key, other.rotation);
		if (cx < other.cx + o.cw && cx + cw > other.cx && cy < other.cy + o.ch && cy + ch > other.cy) {
			return false;
		}
	}
	return true;
}

const pctX = (v: number) => `${(v / WORLD_W) * 100}%`;
const pctY = (v: number) => `${(v / WORLD_H) * 100}%`;

/** Render rect of a piece: natural size centered in its rotated footprint,
 * then rotated via the CSS `rotate` property (kept separate from `translate`
 * and `scale` so the drag lift can animate each independently). */
function pieceStyle(key: PieceKey, cx: number, cy: number, rotation: number) {
	const def = PIECE_DEFS[key];
	const { cw, ch } = footprint(key, rotation);
	return {
		left: pctX(cx * CELL + (cw * CELL - def.w) / 2),
		top: pctY(cy * CELL + (ch * CELL - def.h) / 2),
		width: pctX(def.w),
		height: pctY(def.h),
		rotate: `${rotation}deg`,
	};
}

/** Center of a piece's rotated footprint in world px. */
function pieceCenter(key: PieceKey, cx: number, cy: number, rotation: number) {
	const { cw, ch } = footprint(key, rotation);
	return { x: cx * CELL + (cw * CELL) / 2, y: cy * CELL + (ch * CELL) / 2 };
}

const isPastThreshold = (
	d: Pick<PressState, "active" | "startX" | "startY">,
	clientX: number,
	clientY: number,
) => d.active || Math.hypot(clientX - d.startX, clientY - d.startY) > DRAG_THRESHOLD_PX;

export function SetupSandbox() {
	const [placed, setPlaced] = useState<PlacedPiece[]>([]);
	const [selected, setSelected] = useState<number | null>(null);
	const [drag, setDrag] = useState<DragState | null>(null);
	const [snap, setSnap] = useState<SnapTarget | null>(null);
	const [poofs, setPoofs] = useState<Poof[]>([]);
	/** Degree readout next to the rotation handle (persists briefly after release). */
	const [angleReadout, setAngleReadout] = useState<{ chip: number; deg: number } | null>(null);
	const worldRef = useRef<HTMLDivElement>(null);
	const readoutFadeRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const poofIdRef = useRef(0);

	// Ref mirrors so window-level pointer listeners read fresh state.
	const placedRef = useRef(placed);
	placedRef.current = placed;
	const dragRef = useRef(drag);
	dragRef.current = drag;

	const usedChips = new Set(placed.map((piece) => piece.chip));
	const placedCount = placed.length;
	const done = placedCount >= CHIPS.length;

	const clientToWorld = useCallback((clientX: number, clientY: number) => {
		const world = worldRef.current;
		if (!world) return null;
		const rect = world.getBoundingClientRect();
		return {
			x: ((clientX - rect.left) / rect.width) * WORLD_W,
			y: ((clientY - rect.top) / rect.height) * WORLD_H,
		};
	}, []);

	/** Dust puff at a world position, sized to the piece that just landed. */
	const spawnPoof = useCallback((x: number, y: number, size: number) => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const baseRadius = Math.max(4, Math.min(14, size * 0.12));
		const drift = Math.max(10, Math.min(36, size * 0.35));
		const particles = Array.from({ length: POOF_PARTICLES }, (_, i): PoofParticle => {
			const angle = (i / POOF_PARTICLES) * Math.PI * 2 + Math.random() * 0.6;
			const dist = drift * (0.6 + Math.random() * 0.6);
			return {
				id: i,
				dx: Math.cos(angle) * dist,
				dy: Math.sin(angle) * dist - size * 0.08,
				radius: baseRadius * (0.7 + Math.random() * 0.6),
				color: POOF_COLORS[i % POOF_COLORS.length],
			};
		});
		poofIdRef.current += 1;
		const id = poofIdRef.current;
		setPoofs((prev) => [...prev, { id, x, y, particles }]);
	}, []);

	const poofFor = useCallback(
		(key: PieceKey, cx: number, cy: number, rotation: number) => {
			const center = pieceCenter(key, cx, cy, rotation);
			spawnPoof(center.x, center.y, Math.max(PIECE_DEFS[key].w, PIECE_DEFS[key].h));
		},
		[spawnPoof],
	);

	const place = useCallback((chip: number, key: PieceKey, cx: number, cy: number) => {
		setPlaced((prev) => {
			if (prev.some((piece) => piece.chip === chip) || !fits(key, 0, cx, cy, prev)) return prev;
			return [...prev, { chip, key, cx, cy, rotation: 0 }];
		});
	}, []);

	/** Keyboard path (Enter/Space on a focused chip): first position that fits.
	 * A mouse click never places — pieces have to be dragged in. */
	const placeInFirstFit = (chip: number) => {
		const key = CHIPS[chip];
		for (let cy = ROOM.y0; cy < ROOM.y1; cy++) {
			for (let cx = ROOM.x0; cx < ROOM.x1; cx++) {
				if (fits(key, 0, cx, cy, placed)) {
					place(chip, key, cx, cy);
					poofFor(key, cx, cy, 0);
					return;
				}
			}
		}
	};

	const reset = () => {
		setPlaced([]);
		setSelected(null);
		setDrag(null);
		setSnap(null);
		setPoofs([]);
		setAngleReadout(null);
	};

	// Escape deselects, mirroring the map editor.
	useEffect(() => {
		if (selected === null) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setSelected(null);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [selected]);

	const dragKind = drag?.kind;
	const dragChip = drag?.chip;
	useEffect(() => {
		if (dragKind === undefined || dragChip === undefined) return;

		/** Cell the dragged piece would land on. A tray chip is carried by its
		 * center; a placed piece keeps its grab point, so its center is its
		 * starting center plus the pointer's travel. */
		const snapFor = (
			d: ChipDrag | MoveDrag,
			clientX: number,
			clientY: number,
		): SnapTarget | null => {
			const rect = worldRef.current?.getBoundingClientRect();
			if (!rect) return null;
			let center: { x: number; y: number };
			let rotation = 0;
			let exclude: number | undefined;
			if (d.kind === "chip") {
				center = {
					x: ((clientX - rect.left) / rect.width) * WORLD_W,
					y: ((clientY - rect.top) / rect.height) * WORLD_H,
				};
			} else {
				const piece = placedRef.current.find((p) => p.chip === d.chip);
				if (!piece) return null;
				const origin = pieceCenter(piece.key, piece.cx, piece.cy, piece.rotation);
				center = {
					x: origin.x + ((clientX - d.startX) / rect.width) * WORLD_W,
					y: origin.y + ((clientY - d.startY) / rect.height) * WORLD_H,
				};
				rotation = piece.rotation;
				exclude = piece.chip;
			}
			const fp = footprint(d.key, rotation);
			const cx = Math.round((center.x - (fp.cw * CELL) / 2) / CELL);
			const cy = Math.round((center.y - (fp.ch * CELL) / 2) / CELL);
			return { cx, cy, valid: fits(d.key, rotation, cx, cy, placedRef.current, exclude) };
		};

		const move = (e: PointerEvent) => {
			const d = dragRef.current;
			if (!d) return;
			if (d.kind === "rotate") {
				const piece = placedRef.current.find((p) => p.chip === d.chip);
				const w = clientToWorld(e.clientX, e.clientY);
				if (!piece || !w) return;
				const center = pieceCenter(piece.key, piece.cx, piece.cy, piece.rotation);
				const pointerDeg = (Math.atan2(w.y - center.y, w.x - center.x) * 180) / Math.PI;
				const rawDeg = d.startRotation + (pointerDeg - d.startPointerDeg);
				const snapped = Math.round(rawDeg / ROTATION_SNAP_DEG) * ROTATION_SNAP_DEG;
				const normalized = ((snapped % 360) + 360) % 360;
				// Re-anchor so the piece pivots around its center: the rotated AABB
				// changes size, so keep the center fixed and clamp into the room.
				setPlaced((prev) =>
					prev.map((p) => {
						if (p.chip !== d.chip || p.rotation === normalized) return p;
						const c = pieceCenter(p.key, p.cx, p.cy, p.rotation);
						const fp = footprint(p.key, normalized);
						let cx = Math.round((c.x - (fp.cw * CELL) / 2) / CELL);
						let cy = Math.round((c.y - (fp.ch * CELL) / 2) / CELL);
						cx = Math.min(Math.max(cx, ROOM.x0), ROOM.x1 - fp.cw);
						cy = Math.min(Math.max(cy, ROOM.y0), ROOM.y1 - fp.ch);
						return { ...p, rotation: normalized, cx, cy };
					}),
				);
				if (readoutFadeRef.current) clearTimeout(readoutFadeRef.current);
				setAngleReadout({ chip: d.chip, deg: normalized });
				return;
			}
			// Still a click until the pointer has really moved.
			if (!isPastThreshold(d, e.clientX, e.clientY)) return;
			if (d.kind === "label") {
				const rect = worldRef.current?.getBoundingClientRect();
				if (!rect) return;
				const labelOffset = {
					dx: d.startOffset.dx + ((e.clientX - d.startX) / rect.width) * WORLD_W,
					dy: d.startOffset.dy + ((e.clientY - d.startY) / rect.height) * WORLD_H,
				};
				setPlaced((prev) => prev.map((p) => (p.chip === d.chip ? { ...p, labelOffset } : p)));
				if (!d.active) {
					setDrag((prev) => (prev?.kind === "label" ? { ...prev, active: true } : prev));
				}
				return;
			}
			setDrag((prev) =>
				prev?.kind === "chip" || prev?.kind === "move"
					? { ...prev, x: e.clientX, y: e.clientY, active: true }
					: prev,
			);
			setSnap(snapFor(d, e.clientX, e.clientY));
		};

		const up = (e: PointerEvent) => {
			const d = dragRef.current;
			setDrag(null);
			setSnap(null);
			if (!d) return;
			if (d.kind === "rotate") {
				// Degree readout lingers, then fades — like the map's overlay.
				if (readoutFadeRef.current) clearTimeout(readoutFadeRef.current);
				readoutFadeRef.current = setTimeout(() => setAngleReadout(null), 2000);
				return;
			}
			// A label's offset is written as it moves; nothing to commit on release.
			if (d.kind === "label") return;
			// A press that never became a drag is a click: selection only.
			if (!isPastThreshold(d, e.clientX, e.clientY)) return;
			const target = snapFor(d, e.clientX, e.clientY);
			if (!target?.valid) return; // move: the piece glides back where it was
			if (d.kind === "chip") {
				place(d.chip, d.key, target.cx, target.cy);
				setSelected(d.chip);
				poofFor(d.key, target.cx, target.cy, 0);
			} else {
				setPlaced((prev) =>
					prev.map((p) => (p.chip === d.chip ? { ...p, cx: target.cx, cy: target.cy } : p)),
				);
				poofFor(d.key, target.cx, target.cy, d.rotation);
			}
		};

		const cancel = () => {
			setDrag(null);
			setSnap(null);
		};

		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		window.addEventListener("pointercancel", cancel);
		return () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			window.removeEventListener("pointercancel", cancel);
		};
	}, [dragKind, dragChip, clientToWorld, place, poofFor]);

	const startChipDrag = (chip: number, e: React.PointerEvent) => {
		if (usedChips.has(chip)) return;
		// Selected in the tray (sage tint) until it is dropped, where the same
		// selection becomes the placed piece's ring.
		setSelected(chip);
		const rect = worldRef.current?.getBoundingClientRect();
		setDrag({
			kind: "chip",
			chip,
			key: CHIPS[chip],
			startX: e.clientX,
			startY: e.clientY,
			x: e.clientX,
			y: e.clientY,
			active: false,
			worldScale: rect ? rect.width / WORLD_W : 1,
		});
	};

	const startMoveDrag = (piece: PlacedPiece, e: React.PointerEvent) => {
		e.stopPropagation();
		setSelected(piece.chip);
		setDrag({
			kind: "move",
			chip: piece.chip,
			key: piece.key,
			rotation: piece.rotation,
			startX: e.clientX,
			startY: e.clientY,
			x: e.clientX,
			y: e.clientY,
			active: false,
		});
	};

	/** A click on a label selects its piece; a drag re-seats the label. */
	const startLabelDrag = (piece: PlacedPiece, e: React.PointerEvent) => {
		e.stopPropagation();
		setSelected(piece.chip);
		setDrag({
			kind: "label",
			chip: piece.chip,
			startX: e.clientX,
			startY: e.clientY,
			startOffset: piece.labelOffset ?? defaultLabelOffset(piece),
			active: false,
		});
	};

	const startRotateDrag = (piece: PlacedPiece, e: React.PointerEvent) => {
		e.stopPropagation();
		const w = clientToWorld(e.clientX, e.clientY);
		if (!w) return;
		const center = pieceCenter(piece.key, piece.cx, piece.cy, piece.rotation);
		const startPointerDeg = (Math.atan2(w.y - center.y, w.x - center.x) * 180) / Math.PI;
		if (readoutFadeRef.current) clearTimeout(readoutFadeRef.current);
		setAngleReadout({ chip: piece.chip, deg: piece.rotation });
		setDrag({ kind: "rotate", chip: piece.chip, startPointerDeg, startRotation: piece.rotation });
	};

	const selectedPiece = placed.find((piece) => piece.chip === selected);
	const isRotating = drag?.kind === "rotate";
	/** The press has turned into a real drag (tray chip or placed piece). */
	const activeDrag = (drag?.kind === "chip" || drag?.kind === "move") && drag.active ? drag : null;
	const draggingLabelChip = drag?.kind === "label" && drag.active ? drag.chip : null;
	const movingChip = activeDrag?.kind === "move" ? activeDrag.chip : null;
	const dragRotation = activeDrag?.kind === "move" ? activeDrag.rotation : 0;
	const dragFootprint = activeDrag ? footprint(activeDrag.key, dragRotation) : null;
	/** Invalid targets are only worth showing while they are still on the canvas. */
	const snapOnCanvas =
		snap !== null &&
		dragFootprint !== null &&
		snap.cx >= 0 &&
		snap.cy >= 0 &&
		snap.cx + dragFootprint.cw <= WORLD_W / CELL &&
		snap.cy + dragFootprint.ch <= WORLD_H / CELL;

	/** Rotation handle position (axis-aligned SE offset from the rotated AABB). */
	const handlePos =
		selectedPiece && movingChip === null
			? (() => {
					const dims = rotatedDims(selectedPiece.key, selectedPiece.rotation);
					const center = pieceCenter(
						selectedPiece.key,
						selectedPiece.cx,
						selectedPiece.cy,
						selectedPiece.rotation,
					);
					return {
						x: center.x + dims.w / 2 + ROTATION_OFFSET,
						y: center.y + dims.h / 2 + ROTATION_OFFSET,
					};
				})()
			: null;

	return (
		<section className="py-[90px]">
			<div className="relative z-[2] mx-auto grid max-w-[1180px] items-center gap-10 px-6 lg:grid-cols-[1.2fr_0.8fr] lg:gap-14">
				<div className="order-2 lg:order-1">
					{/* The world: graph paper with the walled room sitting on top.
					    Pointer-down on the background deselects (Escape is the keyboard path). */}
					<div
						ref={worldRef}
						onPointerDown={() => setSelected(null)}
						className="relative aspect-[640/416] w-full touch-none overflow-hidden rounded-2xl [container-type:inline-size] border-[1.5px] border-cream-border bg-[#fbf8f0] shadow-[0_14px_30px_rgba(120,110,86,0.12)]"
						style={{
							backgroundImage:
								"linear-gradient(to right, #ece5d4 1px, transparent 1px), linear-gradient(to bottom, #ece5d4 1px, transparent 1px)",
							backgroundSize: `${100 / (WORLD_W / CELL)}% ${100 / (WORLD_H / CELL)}%`,
						}}
					>
						{/* Wood floor inside the walls */}
						<div
							className="pointer-events-none absolute"
							style={{
								left: pctX(WALL.x + WALL.thickness / 2),
								top: pctY(WALL.y + WALL.thickness / 2),
								width: pctX(WALL.w - WALL.thickness),
								height: pctY(WALL.h - WALL.thickness),
								backgroundImage: "url(/sandbox/floor.svg)",
								backgroundSize: `${(FLOOR_TEXTURE_TILE / (WALL.w - WALL.thickness)) * 100}% auto`,
							}}
						/>

						{/* Exterior wall — real color + 2-cell thickness */}
						<svg
							viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
							className="pointer-events-none absolute inset-0 h-full w-full drop-shadow-[0_6px_14px_rgba(120,110,86,0.28)]"
							aria-hidden="true"
						>
							<rect
								x={WALL.x}
								y={WALL.y}
								width={WALL.w}
								height={WALL.h}
								fill="none"
								stroke={WALL.color}
								strokeWidth={WALL.thickness}
								rx={4}
							/>
						</svg>

						{/* Drop footprint — the full-size cells the lifted piece will land
						    on (sage), or cannot land on (terracotta). Glides cell to cell. */}
						{activeDrag && snap && dragFootprint && (snap.valid || snapOnCanvas) && (
							<div
								className={cn(
									"pointer-events-none absolute rounded-[3px] ring-2 transition-[left,top] duration-75 ease-out",
									snap.valid ? "bg-sage/15 ring-sage/50" : "bg-[#a85e45]/10 ring-[#a85e45]/40",
								)}
								style={{
									left: pctX(snap.cx * CELL),
									top: pctY(snap.cy * CELL),
									width: pctX(dragFootprint.cw * CELL),
									height: pctY(dragFootprint.ch * CELL),
								}}
							/>
						)}

						{/* Placed pieces — click selects, drag moves */}
						{placed.map((piece) => {
							const moveDrag =
								activeDrag?.kind === "move" && activeDrag.chip === piece.chip ? activeDrag : null;
							const moving = moveDrag !== null;
							return (
								<img
									key={piece.chip}
									src={PIECE_DEFS[piece.key].img}
									alt={`Placed ${PIECE_DEFS[piece.key].label}`}
									draggable={false}
									onPointerDown={(e) => startMoveDrag(piece, e)}
									className={cn(
										"absolute animate-pop touch-none",
										moving
											? "z-[4] cursor-grabbing drop-shadow-[0_12px_18px_rgba(70,60,40,0.3)]"
											: "cursor-grab drop-shadow-[0_3px_6px_rgba(70,60,40,0.25)] hover:scale-[1.04]",
									)}
									style={{
										...pieceStyle(piece.key, piece.cx, piece.cy, piece.rotation),
										...(moveDrag
											? {
													// Follows the pointer 1:1 from wherever it was grabbed.
													translate: `${moveDrag.x - moveDrag.startX}px ${moveDrag.y - moveDrag.startY}px`,
													scale: String(DRAG_SCALE),
													transition: LIFT_TRANSITION,
												}
											: { transition: SETTLE_TRANSITION }),
									}}
								/>
							);
						})}

						{/* Labels — "Desk 1", "Kitchen". Upright, free-form draggable, and they
						    ride along while their piece is being moved. */}
						{placed.map((piece) => {
							const text = labelText(piece);
							if (!text) return null;
							const center = pieceCenter(piece.key, piece.cx, piece.cy, piece.rotation);
							const offset = piece.labelOffset ?? defaultLabelOffset(piece);
							const moveDrag =
								activeDrag?.kind === "move" && activeDrag.chip === piece.chip ? activeDrag : null;
							const draggingLabel = draggingLabelChip === piece.chip;
							return (
								<span
									key={`label-${piece.chip}`}
									onPointerDown={(e) => startLabelDrag(piece, e)}
									className={cn(
										"absolute animate-pop touch-none select-none whitespace-nowrap rounded-[0.35em] px-[0.5em] py-[0.3em] font-bold font-sans text-[#4a4843] leading-[1.2] tracking-[0.045em]",
										draggingLabel
											? "cursor-grabbing ring-2 ring-sage"
											: "cursor-grab ring-sage/60 hover:ring-1",
										moveDrag && "z-[4]",
									)}
									style={{
										left: pctX(center.x + offset.dx),
										top: pctY(center.y + offset.dy),
										// World px → % of the world's width (the world is a size container),
										// floored at 9px so labels stay readable on a phone-width canvas.
										fontSize: `max(9px, ${((LABEL_FONT_SIZE[piece.key] ?? 11) / WORLD_W) * 100}cqw)`,
										translate: moveDrag
											? `calc(-50% + ${moveDrag.x - moveDrag.startX}px) calc(-50% + ${moveDrag.y - moveDrag.startY}px)`
											: "-50% -50%",
										transition: moveDrag || draggingLabel ? "none" : SETTLE_TRANSITION,
									}}
								>
									{text}
								</span>
							);
						})}

						{/* Selection ring (rotates with the piece, like the map's bounding box) */}
						{selectedPiece && movingChip === null && (
							<div
								className="pointer-events-none absolute rounded-[3px] ring-2 ring-sage"
								style={{
									...pieceStyle(
										selectedPiece.key,
										selectedPiece.cx,
										selectedPiece.cy,
										selectedPiece.rotation,
									),
									transition: SETTLE_TRANSITION,
								}}
							/>
						)}

						{/* Rotation handle — axis-aligned offset circle, 30° snap */}
						{selectedPiece && PIECE_DEFS[selectedPiece.key].rotatable && handlePos && (
							<button
								type="button"
								aria-label={`Rotate ${PIECE_DEFS[selectedPiece.key].label} (drag; snaps to 30°)`}
								onPointerDown={(e) => startRotateDrag(selectedPiece, e)}
								className={cn(
									"absolute h-2.5 w-2.5 translate-x-[-50%] translate-y-[-50%] touch-none rounded-full border border-sage transition-transform",
									isRotating ? "scale-150 cursor-grabbing bg-sage" : "cursor-grab bg-white",
								)}
								style={{ left: pctX(handlePos.x), top: pctY(handlePos.y) }}
							/>
						)}

						{/* Degree readout below the handle — lingers 2s after release */}
						{angleReadout && handlePos && angleReadout.chip === selected && (
							<span
								className="pointer-events-none absolute translate-x-[-50%] font-bold font-sans text-[15px] text-sage"
								style={{
									left: pctX(handlePos.x),
									top: `calc(${pctY(handlePos.y)} + 12px)`,
									textShadow:
										"1px 1px 0 rgba(0,0,0,0.55), -1px 1px 0 rgba(0,0,0,0.55), 1px -1px 0 rgba(0,0,0,0.55), -1px -1px 0 rgba(0,0,0,0.55)",
								}}
							>
								{angleReadout.deg}°
							</span>
						)}

						{/* Dust poofs — one-shot, each removes itself when its animation ends */}
						{poofs.map((poof) => (
							<div
								key={poof.id}
								aria-hidden="true"
								className="pointer-events-none absolute inset-0 z-[5]"
								onAnimationEnd={() => setPoofs((prev) => prev.filter((p) => p.id !== poof.id))}
							>
								{poof.particles.map((particle) => (
									<span
										key={particle.id}
										className="absolute aspect-square rounded-full opacity-50"
										style={
											{
												left: pctX(poof.x - particle.radius),
												top: pctY(poof.y - particle.radius),
												width: pctX(particle.radius * 2),
												backgroundColor: particle.color,
												animation: POOF_ANIMATION,
												// Drift as a % of the particle's own size, so it scales with the world.
												"--poof-dx": `${(particle.dx / (particle.radius * 2)) * 100}%`,
												"--poof-dy": `${(particle.dy / (particle.radius * 2)) * 100}%`,
											} as CSSProperties
										}
									/>
								))}
							</div>
						))}

						{/* Reset */}
						<button
							type="button"
							onPointerDown={(e) => e.stopPropagation()}
							onClick={reset}
							disabled={placedCount === 0}
							className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5 rounded-full border border-cream-border bg-white/90 px-3 py-1.5 font-semibold text-[12px] text-text-muted shadow-sm backdrop-blur-sm transition-colors hover:text-text disabled:opacity-40"
						>
							<RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
							Reset
						</button>
					</div>

					{/* Tray — pieces are dragged in. A mouse click does nothing; Enter/Space
					    on a focused chip (click with detail 0) is the keyboard path. */}
					<div className="mt-4 flex flex-wrap gap-3">
						{CHIPS.map((key, i) => {
							const used = usedChips.has(i);
							return (
								<button
									key={`${key}-${i}`}
									type="button"
									disabled={used}
									aria-pressed={!used && selected === i}
									onPointerDown={(e) => startChipDrag(i, e)}
									onClick={(e) => {
										if (e.detail === 0) placeInFirstFit(i);
									}}
									className={cn(
										"flex cursor-grab touch-none select-none items-center gap-2.5 rounded-xl border-[1.5px] border-cream-border bg-white px-3.5 py-2 font-semibold text-[13px] text-text shadow-[0_3px_8px_rgba(120,110,86,0.1)] transition-[scale,background-color,border-color] duration-100 active:scale-[0.97]",
										used && "cursor-default opacity-40 line-through",
										!used && selected === i && "border-sage bg-sage-light",
										activeDrag?.kind === "chip" &&
											activeDrag.chip === i &&
											"cursor-grabbing opacity-60",
									)}
								>
									<img
										src={PIECE_DEFS[key].img}
										alt=""
										draggable={false}
										className="h-7 w-auto max-w-10"
									/>
									{PIECE_DEFS[key].label}
								</button>
							);
						})}
					</div>

					<p
						aria-live="polite"
						className={cn(
							"mt-3.5 font-semibold text-[13px]",
							done ? "text-sage-dark" : "text-text-muted",
						)}
					>
						{done
							? `${CHIPS.length} of ${CHIPS.length} placed. That is the whole editor.`
							: `Drag all ${CHIPS.length} pieces into the room · ${placedCount} of ${CHIPS.length} placed`}
					</p>
				</div>

				<div className="order-1 lg:order-2">
					<span className="eyebrow mb-3 block">Try the editor</span>
					<h2 className="mb-3.5 text-[clamp(28px,3.6vw,42px)]">
						Build your floor plan. Change it whenever.
					</h2>
					<p className="mb-2.5 text-base text-text-muted">
						Upload a picture of your office, trace the walls, and drag in desks and rooms. When the
						office changes, drag things to match. No CAD and nobody to call.
					</p>
					<p className="text-[13px] text-text-muted/80">
						This is a miniature of the real editor. Go ahead, drag something.
					</p>
				</div>
			</div>

			{/* A tray piece being carried in — true map size, lifted to 80% like a
			    dragged piece in the editor. (A placed piece moves itself instead.) */}
			{activeDrag?.kind === "chip" && (
				<img
					src={PIECE_DEFS[activeDrag.key].img}
					alt=""
					draggable={false}
					className="pointer-events-none fixed z-50 max-w-none translate-x-[-50%] translate-y-[-50%] scale-[0.8] drop-shadow-[0_12px_18px_rgba(70,60,40,0.3)]"
					style={{
						left: activeDrag.x,
						top: activeDrag.y,
						width: PIECE_DEFS[activeDrag.key].w * activeDrag.worldScale,
					}}
				/>
			)}
		</section>
	);
}
