# @app/map-core

The map's platform-independent rules: geometry, palette, status rules and
time math. The web app (PixiJS canvas) draws from them and the Worker uses the
time and availability rules, so both sides make the *same decisions*.

## The rule

**Pure TypeScript only — no `pixi.js`, no `react`, no DOM APIs, no `@/…`
app aliases.** The only dependency is `@app/core-domain` (working-hours
schedule defaults, booking-policy defaults, object themes, date parsing). If a function needs a `Container`,
a `Graphics`, a hook, or `window`, it does not belong here — keep the pure part
here and leave a thin renderer wrapper in the consuming app.

Corollary: everything here must be unit-testable with plain Vitest in a `node`
environment. No jsdom, no canvas mock.

## Files

| Path | Contents |
|------|----------|
| `index.ts` | Public barrel — the only entry point consumers import |
| `types.ts` | Structural `…Like` shapes (`ReservationLike`, `UserLike`, `SpaceWithPositionLike`, `LayoutPositionData`, `SpaceVisualInstance`, `SpaceAvailabilityStatus`, …) |
| `footprint.ts` | `resolveFootprint(position, template)` — **the one rule for a placed desk/object/icon's drawn size**, in map pixels: the position's own `width`/`height` when it has them, else the template's. `FALLBACK_FOOTPRINT` is the box for a piece whose template is not loaded. The web renderer and `content-bounds.ts` both call it. `rotatedBoundsSize(width, height, rotationDeg)` — the axis-aligned box of a rotated piece (an exact swap at quarter turns), used by the builder's alignment guides. There is no grid and no cell unit: a position is the piece's centre `x/y` in map pixels and nothing else |
| `metrics.ts` | `MapMetrics` — the numbers a floor is drawn and edited with: `wallThickness` per wall type, `doorLength` (`default`, `small`, `medium`, `large`), `seatNodeSize`, `iconTiers`, `zoneNameSizeLimits` (8 to 84 px, from `zone-labels.ts`), `sizeLimits`. `DEFAULT_MAP_METRICS` (walls 24 / 12, doors 48 / 60 / 72 with 60 as the default, seat node 37, multi 48; desks and objects 0.5× to 2.5× of the template, icons 24 to 160 px). `buildMapMetrics(trace)` takes `wall_thickness` from the trace per wall type and the rest from the defaults. `resolveDoorLength(metrics, door)` — the door's own `length`, else the default. Size limits: `getWidthRange`, `clampSize` / `clampSizeByHeight` (proportional, whole pixels), `widthFromCornerDrag`. Limits for everything a user can size: `wallThicknessLimits`, `doorLengthLimits`, `rectLimits`, `stairLimits` with `clampToRange`, `clampWallThickness`, `clampDoorLength`, `doorLengthPreset`. Icons: `iconTierForSize` (which of 40 / 64 / 96 a size is), `iconLabelFontSize`, `iconLabelGap` |
| `wall-snap.ts` | `snapToNearestWall` (closest point on the closest wall, within a threshold) and `placeOnWall(snap, halfLength, midpointTolerance)` — where a door or other wall item sits: a whole pixel along the wall, kept `halfLength` inside both ends, centred when within the tolerance of the midpoint or when the wall is shorter than the item |
| `shapes.ts` | `Shape` (polygon, polyline, circle, text with fill and stroke as strings): what a renderer is handed for every drawn element that is not a wall or a library piece. Box helpers (`boxCorners`, `fromLocal`, `toLocal`, `pointInBox`, `arcPoints`, `roundedBoxPoints`) and `shapesKey` for a redraw check |
| `stairs.ts` | Stairs of four kinds (switchback, straight, curved, spiral): `buildStairsShapes`, `hitTestStairs`, `stairHandles`, `dragStairHandle`, `moveStair`, `clampStair`, `createStair`, `changeStairKind` |
| `rects.ts` | Counters, cabinets, panels: `buildRectShapes` (all outlines, then all fills, so rectangles that touch read as one piece), `hitTestRects`, `rectHandles`, `resizeRect`, `rotationFromHandle`, `clampRect`, `rectFromDrag` |
| `wall-items.ts` | Doors, openings and windows as boxes along a wall: `doorBox`, `windowBox`, `hitTestDoors`, `hitTestWindows`, `wallLengthAt`, `reconcileWallItems` (drop or retype items after a wall edit), `buildDoorDetailShapes` (double-door line, opening outline) |
| `floor-patterns.ts` | Floor materials as vector patterns: `FLOOR_PATTERNS` (5 patterns, 3 to 4 colourways each), `FLOOR_PATTERN_CATEGORIES`, `resolveFloorPatternKey(key)`, `buildFloorPatternSvg(resolved)` (one seamless tile of `tileW` x `tileH`), `floorPatternDataUri`, `floorPatternKeyOf`. The web app rasterises the tile into a Pixi tiling texture |
| `edit-shapes.ts` | Builder overlays as shapes: `buildRectEditShapes`, `buildStairEditShapes`, `buildRectPreviewShapes`, `buildWallSelectionShapes`, `hitTestHandles` |
| `zone-labels.ts` | `layoutZoneLabel(request)` (lines, font sizes, offsets and halo of a zone label from the zone's extent, or under an icon; `nameLines` draws the name on several lines, fitted by its widest line and counted line by line in the height; `nameFontSize` replaces the fit with a size the user set, held to `ZONE_LABEL_NAME_SIZE_LIMITS` and the same at every rotation, the other lines in proportion), `zoneLabelNameSize(label)` (a stored label's `fontSize` when `sizeOverride` is set, else undefined for Auto), `zoneTitleLines(text)` / `zoneTitleName(lines)` / `zoneNameLines(name, storedLines)` (typed title to at most `ZONE_TITLE_MAX_LINES` trimmed lines, the one-line name, and the lines to draw: stored lines only while they spell the name), `polygonArea`, `polygonExtent`, `anchorZoneLabels(zones, icons, orientation)` (an icon inside a zone carries the zone's label under it, as seen on a turned map), `extentOnScreen` (a zone's box at a map rotation; the label is fitted to it), `holdLabelInZone` (keeps a stored label centre inside the zone on a turned map), `zoneLabelRoom(polygon, centre, { underIcon, orientation })` (the room handed to `layoutZoneLabel`: the zone's width and height through the centre, or its whole box under an icon, as seen on screen) |
| `draw-snap.ts` | Where a drawn wall or area vertex lands, in whole pixels. `constrainSegmentAngle(from, to)` projects onto the nearest multiple of 45°. `alignToVertices(point, vertices, tolerance)` lines the point up in x and/or y with the nearest vertex in reach and reports the guides. `snapDrawPoint(point, { anchor, vertices, tolerance, constrainAngle })` combines them: with an anchor and the angle rule on, the point stays on its 45° ray and slides along it to align; otherwise it aligns per axis. The caller supplies the tolerance in map pixels (the builder derives it from the zoom) |
| `sections/` | `types` (SectionType, EditableSection, TraceSectionData), `geometry` (pointInPolygon, centroids, areas, `getPolygonWidthAtY`/`HeightAtX`, …), `colors` (`getSectionFillColor`), `converters` (TraceSection ↔ EditableSection) |
| `foundation/types.ts` | `FoundationNode`, `FoundationEdge`, `DoorInstance` (position + `wallType`, optional `length`, `double`, `kind: "door" \| "opening"`), `WindowInstance`, `SectionNode`, `isFoundationNode`, … |
| `foundation/walls.ts` | **`buildWallPolylines`** + chain building, door/window gap splitting, vertex/edge maps |
| `colors.ts` | `SECTION_TYPE_COLORS`, `getSectionTypeColors`, `AVAILABILITY_COLORS`, `SPACE_TYPE_FILL_COLORS`, selection-ring palette, `hexToNumber` |
| `constants.ts` | Wall colour and gap-snap threshold, door colour, window, section dash (12 / 8, width 3), `SECTION_FILL_ALPHA` and label-font constants. Wall thickness and door length are not here; they come from `MapMetrics` |
| `desk-layouts.ts` | Layout of a bookable piece: a box plus one seat anchor (the template's `seat_anchor`, pixels from the box centre; absent = the centre). `getEffectiveLayout(template, { flip })` builds it (flip mirrors the seat and label spots left to right), `computePortraitPosition`, `getDefaultLabelPosition`, `getLabelPositionForRotation`. The seat node is one fixed size on every piece and never scales with it |
| `portraits.ts` | `SpacePortraitData`, `DESK_PORTRAIT_STATES`, `PORTRAIT_COLORS`, `resolvePortraitState` |
| `section-occupancy.ts` | `buildSectionOccupancy`, `occupancyHashToken`, `computeMeetingRowLayout` |
| `availability.ts` | `computeSpaceAvailability` (a space is booked only when no slot is open), `computeSpaceSlotUsage` (`Map<spaceId, { total, used, open }>`, types `SpaceSlotUsage`, `SpaceSlotsInput`), `reservationsInView`, `availabilityToPortraitStatus` |
| `reservations.ts` | `parseDateTime`, `isReservationActiveAt` (timed = inside the slot OR `check_in_status === "checked_in"` before the end — early check-in puts the person on the node), `doesReservationOverlapRange` |
| `default-floor.ts` | **Which floor a map opens on** — `defaultFloorCandidates(places, favoritePlaceId)`: visible floors (own `is_hidden` false and no hidden building/site above) in site → building → floor `orderKey` order, starred favorite first; an unknown/deleted/hidden favorite just isn't there. `floorHasBuiltMap(trace, spacesCount)`: walls ≥3 edges, or placed spaces. A resolution rule, never persisted |
| `check-in.ts` | **The one "may I press Check In / Check Out?" rule** for every surface (dashboard, map timeline, check-in pages): `getCheckInWindow` (opens `check_in_window_minutes` before start — the `/my` enrichment or a merged resolved policy, default 60 — closes at end, all-day = open all day; `not_required` = optional and gets the same window as `pending`), `canCheckInNow`, `canCheckOutNow` (checked in + not ended), `getEffectiveCheckOutAt` (recorded check-out, else the reservation end once it has passed — nothing auto-checks-out server-side), `getReservationStart/End`. The web app's `components/reservations/check-in-eligibility.ts` re-exports it |
| `time.ts` | Timezone helpers, working-hours resolution, `generateOfficeTimeOptions`, `getDaylightState` |
| `avatars.ts` | `getUserDisplayName`, `getInitialsAvatarUrl`, `resolveUserAvatarUrl`, `resolveParticipantAvatarUrl` |
| `spaces.ts` | `parseSpacesWithPosition(spaces, layoutPositions)` — a space is drawn when it names a library piece (`template_id`) and the floor layout holds a position for it. The layout position is the only place a space's position is stored; it carries `x`/`y`, `rotation`, optional `width`/`height` and `flip` |
| `svg.ts` | Template-markup string surgery: `getSvgNativeSize`, `stripLabelFromSvg`, `extractLabelInfo`, `ensureSvgXmlns`, `prepareSpaceVisualSvg`, `applyObjectTheme`, `applyIconTint` |
| `content-bounds.ts` | `calculateContentBounds` |
| `timeline.ts` | Resource-timeline math (`getDisplayRange` office-hours±1h window, `getReservationPosition`, `computeOccupancyStatus`, `fullyBookedIntervals(intervals, slots)` (where every slot is held), `assignTimelineLanes`, `getCurrentTimePosition`, hour labels/formatting) — consumed by the web app's DOM timeline (through `features/maps/components/timeline/utils.ts`) |

## `svg.ts` — string transforms only

Template art is stored as raw SVG markup and has to be rewritten before it
becomes a texture (namespace injected, label and portrait stripped, theme and
tint colours written onto the role elements). Every function in `svg.ts` is a
**pure string transform: regex in, string out**, with no `DOMParser`, no
`document` and no canvas, so it is unit-tested in plain Node.

Two invariants worth keeping:

- **`ensureSvgXmlns` is not optional.** An SVG without
  `xmlns="http://www.w3.org/2000/svg"` silently fails to load as an `<img>`
  source. Every rasterizer calls it; some authored templates omit the
  attribute.
- **Recolor = presentation attributes, never a `<style>` block.**
  `applyObjectTheme` / `applyIconTint` rewrite `fill=` / `stroke=` on every
  element whose `class` carries a role. Object themes: `themeable` (fill,
  primary colour), `themeable-2` (fill, secondary colour) and
  `themeable-2-stroke` (stroke, secondary colour). Icon tint: `tint` (fill)
  and `tint-stroke` (stroke). Attributes cannot leak across DOM-inlined
  palette swatches the way a `<style>` block would. Author art with the role
  class ON the painted element (or on a `<g>` whose children carry no paint of
  their own); `neutral` and `accent-*` are never touched.

## `buildWallPolylines` — the renderer contract

Walls are the one place where "pure" and "drawing" used to be tangled. The
split is:

```ts
buildWallPolylines(node, doors, doorLengthPx, { edgeColor, wallThickness })
  → WallStrokeRun[]   // { type, widthPx, color, lineCap, polylines: [{ points, closed }], fills? }
```

One run = one stroke call. A renderer walks the runs issuing
`moveTo` / `lineTo` / optional `closePath` / `stroke` with **round joins and
the run's `lineCap`** and nothing else. All the reasoning happens here (tested in
`__tests__/walls.test.ts`):

- **Rounded walls** — every corner inside a polyline is a round
  join (radius `widthPx / 2`) and wall bodies carry `lineCap: "round"`, so
  convex corners and free ends are rounded. Inside (concave)
  corners stay sharp: a stroke join only rounds the outside of a turn, and
  filleting the inside would need outline polygons instead of strokes.
  Highlight overlays carry `lineCap: "butt"` so a selected / active-type edge
  ends flat at its vertex instead of bulging a half-width semicircle onto its
  neighbour. Renderers never choose a cap themselves.

- **Same-type chain building** — a chain passes through every vertex whose
  same-type degree is 2, so a corner is always interior to one polyline and
  gets a real miter. A notch at a corner means the corner is NOT inside a
  polyline; fix the geometry here, never by stamping squares in a renderer.
- **Closed loops keep their corner** — an uncut loop is `closed` (closePath);
  a loop a door cut open is re-joined across its arbitrary start vertex (last
  polyline + first polyline) so that vertex is never a pair of butt caps.
- **Highlights are overlays** — `options.edgeColor` colors are painted as
  EXTRA runs on top of the chain's continuous base run; the base is never
  split, so the miter under a selected edge survives.
- **Interior ends are fitted to the exterior wall they land on** — trimmed so
  the butt end lies inside the exterior body (reach
  `(ext/2 − (w/2)·|cos θ|)/sin θ`, smallest over the edges at that vertex), or,
  when the interior wall CONTINUES an exterior wall's line, offset by
  `(ext − int)/2` toward the inside so it sits flush with the exterior inner
  face (the step is on the outside only). **The
  offset belongs to the whole straight line** (`computeInteriorShifts`): it
  walks from the exterior vertex through every collinear vertex whatever its
  degree and records one displacement per vertex, and every interior chain
  resolves its points through that map — so the line has no jog at the
  T-junctions that split it into chains, and the walls that T into it meet it
  at the shifted position. "Inside" is probed
  beside the exterior edge's MIDPOINT (at a junction both sides of the vertex
  can be inside) against `options.floorPolygon` (the trace's `floor_polygon`), else the closed exterior loop, else the exterior-vertex
  centroid.
- **Door-gap splitting** per segment.
- **Junction caps** (`computeJunctionCaps`, emitted as a run with `polylines:
  []` and `fills: Point[][]` after each type's chains) — where THREE OR MORE
  same-type walls meet, chain ends would leave a pie-shaped notch between
  two of them (round caps cover it; the fill makes sure).
  The cap is the CAD-style join: edges sorted by
  angle around the node, the two faces bounding each gap intersected (miter
  point `h/sin(φ/2)` on the bisector; a gap ≥ 180° or sharper than
  `CAP_MITER_LIMIT` just passes through the face points at the node). **A
  renderer must FILL `run.fills` in `run.color`** (Pixi `poly` + `fill`). Degree-2 vertices need none (mitered by
  the stroke); mixed interior/exterior nodes are handled by the interior
  fitting, not by caps.

Interior runs are emitted **before** exterior runs so exterior strokes paint
over them at shared geometry — every interior overlap into an exterior body is
hidden by that order, which is what lets the fitting above be conservative.
Colors are lowercased hex strings; PixiJS consumers pass them through
`hexToNumber`.

## Structural types, not app types

map-core never imports an app's API client. Where it needs a domain object it
declares the minimal shape it reads (`ReservationLike`, `UserLike`,
`OccupancySectionLike`, `BoundsIconLike`, `WorkingHoursConfigLike`, …). The
web app's richer types satisfy these structurally, so call sites pass
their own types unchanged.

`WorkingHoursConfigLike` in particular is deliberately looser than both
consumers: the API client has `exceptions?: DateException[]` while
core-domain's Zod-inferred type has `exceptions: DateException[]`. A structural
shape accepts both.

## Colors are strings (except portraits)

Every palette value is a hex string (or an `rgba(...)` string where a fill
needs alpha) so CSS can consume it directly and PixiJS can convert with
`hexToNumber`. The one exception is `portraits.ts`, whose
`PortraitStateConfig` carries `0xRRGGBB` numbers — every consumer feeds those
straight into a stroke/fill call.

## Consumers

- `apps/web` — PixiJS canvas. The maps feature imports from `@app/map-core`
  directly. A few thin re-export files remain for older import sites:
  `@/lib/svg-utils`, `features/maps/utils/map-viewer-helpers`,
  `features/maps/components/timeline/utils` and
  `components/reservations/check-in-eligibility`.
- `apps/worker` — time and schedule rules (`src/lib/time.ts`,
  `src/services/reservations/schedule.ts`).

## Tests

```bash
pnpm --filter @app/map-core test
pnpm --filter @app/map-core typecheck
```

`__tests__/` holds `converters.test.ts`, `section-occupancy.test.ts`,
`check-in.test.ts`, `default-floor.test.ts`, `svg.test.ts`, `reservations.test.ts` (active-now predicate incl. early
check-in), `footprint.test.ts` (drawn size, rotated bounds), `metrics.test.ts` (defaults,
per-floor thickness, door length, size limits), `draw-snap.test.ts` (the 45°
rule, vertex alignment, both together), `wall-snap.test.ts` (clamping to the
wall ends, the midpoint snap),
`desk-layouts.test.ts` (seat node, flip, label spots, `parseSpacesWithPosition`),
`zone-label-layout.test.ts` (sizes per zone extent, small zones, under an icon, halo, names on several lines, a set name size, title text),
`slots.test.ts` (slot usage, occupancy with slots, timeline lanes, open-count glyph, desk
label fit, slot limits),
`drawn-elements.test.ts` (shape lists per stair kind, merged counters, door gaps per
length, double door, opening, wall-item hit tests and cleanup, handles, limits, icon
tiers, zone label anchors), `library-themes.test.ts` (every finish recolours every themed
part of every piece in `library/`)
and `walls.test.ts` (the wall-join rules above: corners, cut loops,
junction caps, highlights, interior trims and the flush offset — add a
multi-junction case here before touching `walls.ts`).
Vitest runs in the `node` environment — a test that needs a DOM belongs in the
consuming app.
