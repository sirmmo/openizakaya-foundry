// Seats on the venue scene. Every seat is a Region (Foundry v12+) named after it, one circle the
// size of the seat's spot (ofm-scene/1 `spots`: centre and radius in grid units), flagged
// flags.openizakaya.seat = <n>, visible on the Regions layer only (the GM's). A token whose centre
// ends inside a seat's circle takes that seat; one that leaves every circle stands. Pure: the host
// passes in what Foundry gives it.
import { MODULE_ID } from './const.mjs';

/** A spot's circle in pixels: (x + offset) × grid size, as ofm-map-canvas places walls and lights. */
export function spotToPixels(spot, { gridPx = 100, offset = { x: 0, y: 0 } } = {}) {
  return { seat: spot.seat, area: spot.area || null, name: spot.name || `${spot.seat}`, x: Math.round(spot.x * gridPx + offset.x), y: Math.round(spot.y * gridPx + offset.y), r: Math.round((spot.r ?? 0.5) * gridPx) };
}

/** The Region documents' data for a description's spots (pixels). */
export function seatRegions(spots, { gridPx = 100, offset = { x: 0, y: 0 }, idOf = null, label = (s) => s.name, color = '#d9a640', visibility = 0 } = {}) {
  return spots.map((s0) => {
    const s = spotToPixels(s0, { gridPx, offset });
    return {
      ...(idOf ? { _id: idOf(`region-seat-${s.seat}`) } : {}),
      name: label(s),
      color,
      shapes: [{ type: 'circle', x: s.x, y: s.y, radius: s.r, hole: false }],
      elevation: { bottom: null, top: null },
      behaviors: [],
      visibility, // CONST.REGION_VISIBILITY.LAYER: drawn on the Regions layer only
      locked: false,
      flags: { [MODULE_ID]: { seat: s.seat, area: s.area } },
    };
  });
}

/** The seat spots of a scene, in pixels: its regions flagged with a seat (else the scene's own flag). */
export function spotsOfScene(scene) {
  const regions = scene?.regions?.contents ?? scene?.regions ?? [];
  const out = [];
  for (const r of regions) {
    const seat = r.flags?.[MODULE_ID]?.seat ?? r.getFlag?.(MODULE_ID, 'seat');
    if (!Number.isInteger(seat)) continue;
    const sh = (r.shapes || [])[0];
    if (!sh) continue;
    let x, y, rad;
    if (sh.type === 'circle') { x = sh.x; y = sh.y; rad = sh.radius; }
    else if (sh.type === 'ellipse') { x = sh.x; y = sh.y; rad = Math.min(sh.radiusX, sh.radiusY); }
    else if (sh.type === 'rectangle') { x = sh.x + sh.width / 2; y = sh.y + sh.height / 2; rad = Math.min(sh.width, sh.height) / 2; }
    else continue;
    out.push({ seat, x, y, r: rad });
  }
  if (out.length) return out;
  return (scene?.flags?.[MODULE_ID]?.spots || []).filter((s) => Number.isInteger(s.seat));
}

/** The seat whose spot holds a point (the nearest when circles overlap), else null. */
export function seatAt(spots, p) {
  let best = null, bestD = Infinity;
  for (const s of spots) {
    const d = Math.hypot(p.x - s.x, p.y - s.y);
    if (d <= s.r && d < bestD) { best = s.seat; bestD = d; }
  }
  return best;
}

/** A token's centre in pixels (its x, y are its top-left corner; width, height in grid spaces). */
export function tokenCentre(t, gridPx) {
  return { x: t.x + ((t.width ?? 1) * gridPx) / 2, y: t.y + ((t.height ?? 1) * gridPx) / 2 };
}

/** Where to put a token so that its centre is on a seat's spot. */
export function tokenAtSeat(spots, seat, t, gridPx) {
  const s = spots.find((x) => x.seat === seat);
  if (!s) return null;
  return { x: Math.round(s.x - ((t.width ?? 1) * gridPx) / 2), y: Math.round(s.y - ((t.height ?? 1) * gridPx) / 2) };
}

/**
 * The command a token's move stands for, or null.
 * move: { pc?, who?, from: seat|null, to: seat|null, byGM }
 *   a player character's token: seat {pc, seat}, or seat {pc, seat: null} when it leaves a seat;
 *   a regular's or walk-in's token (flags.openizakaya.who), moved by the GM: move {who, seat}.
 * A player moving a token that is not their party character's gives nothing.
 */
export function commandForMove({ pc = null, who = null, from = null, to = null, byGM = false }) {
  if (from === to) return null;
  if (pc) return { c: 'seat', pc, seat: to };
  if (who && byGM) return { c: 'move', who, seat: to };
  return null;
}
