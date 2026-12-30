// Home & Me instant design: the small corrections a customer can make to a plan that was read.
// Pure functions on a flat in the "hnm-flat-v1" form. Each one changes the flat it is given.
import { applySplit, cutsOf, edgesOf, splitRects } from './read-plan.js';

/** Rooms that are closed off by a wall with a door. */
const CLOSED = ['main', 'bedroom', 'study', 'bath', 'shelter', 'store', 'yard'];
const other = (o, id) => (o.a === id ? o.b : o.a);

/** Rename a room. An open side turns into a wall with a door when the new room needs one, and back again. */
export function setKind(flat, id, kind) {
  const room = flat.rooms.find((r) => r.id === id); room.kind = kind;
  for (const o of flat.openings) {
    if (o.a !== id && o.b !== id) continue; const kinds = [kind, (flat.rooms.find((r) => r.id === other(o, id)) || {}).kind], shut = kinds.some((k) => CLOSED.includes(k));
    if (o.wide && shut) { const m = (o.from + o.to) / 2, w = Math.min(425, (o.to - o.from) / 2); o.side = [o.from, o.to]; o.from = m - w; o.to = m + w; o.wide = false; } else if (o.side && !shut) { [o.from, o.to] = o.side; delete o.side; o.wide = true; }
  }
  return flat;
}

/** Take away something that is not part of the flat, such as an air-con ledge or a neighbour's room. */
export function removeRoom(flat, id) { flat.rooms = flat.rooms.filter((r) => r.id !== id); flat.openings = flat.openings.filter((o) => o.a !== id && o.b !== id); flat.windows = flat.windows.filter((w) => w.room !== id); return flat; }

/** Rooms that stand next to this one, with at most a wall between them. */
export function neighbours(flat, id) { const room = flat.rooms.find((r) => r.id === id); return flat.rooms.filter((r) => r !== room && between(room, r).length); }
function between(a, b) {
  const out = [], eb = edgesOf(b.rects);
  for (const e of edgesOf(a.rects)) for (const f of eb) {
    if (e.dir !== f.dir || e.out === f.out) continue; const gap = (f.at - e.at) * e.out, from = Math.max(e.from, f.from), to = Math.min(e.to, f.to); if (gap < -2 || gap > 350 || to - from < 500) continue;
    const lo = Math.min(e.at, f.at), hi = Math.max(e.at, f.at); out.push(e.dir === 'x' ? [from, lo, to, hi] : [lo, from, hi, to]);
  }
  return out;
}

/** Make two rooms one. The wall between them goes. */
export function joinRooms(flat, id, into) {
  const a = flat.rooms.find((r) => r.id === into), b = flat.rooms.find((r) => r.id === id), fill = between(a, b).filter((q) => q[2] > q[0] && q[3] > q[1]); a.rects = [...a.rects, ...b.rects, ...fill]; a.area = +(a.area + b.area).toFixed(2); flat.rooms = flat.rooms.filter((r) => r !== b);
  flat.openings = flat.openings.filter((o) => !((o.a === id && o.b === into) || (o.b === id && o.a === into))); for (const o of flat.openings) { if (o.a === id) o.a = into; if (o.b === id) o.b = into; } for (const w of flat.windows) if (w.room === id) w.room = into; return flat;
}

/** Divide a room along a line drawn by hand, from p to q. Returns the new room, or null when the line does not cut it. */
export function cutRoom(flat, p, q) {
  const dir = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? 'x' : 'y', x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, at = dir === 'x' ? y : x, along = dir === 'x' ? x : y, inside = (r, a, t) => r.rects.some((k) => (dir === 'x' ? t >= k[0] && t <= k[2] && a >= k[1] && a <= k[3] : a >= k[0] && a <= k[2] && t >= k[1] && t <= k[3]));
  const room = flat.rooms.find((r) => inside(r, at, along)); if (!room) return null;
  // a corner near the line is where a wall would be built
  const near = cutsOf(room.rects).filter((c) => c.dir === dir && Math.abs(c.at - at) < 350 && c.from <= along && c.to >= along).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
  let cut = near; if (!cut) { let a = along, b = along; while (inside(room, at, a - 10) && along - a < 30000) a -= 10; while (inside(room, at, b + 10) && b - along < 30000) b += 10; cut = { dir, at: Math.round(at), from: Math.round(a), to: Math.round(b) }; }
  const parts = splitRects(room.rects, cut); if (!parts) return null; const fresh = applySplit(flat, room, parts, cut); fresh.kind = 'kitchen'; return fresh;
}

/** Give the plan its true size again when the customer corrects the floor area. */
export function resize(flat, sqm) {
  const k = Math.sqrt(sqm / flat.sqm), n = (v) => Math.round(v * k); for (const r of flat.rooms) { r.rects = r.rects.map((q) => q.map(n)); r.area = +(r.area * k * k).toFixed(2); } for (const o of [...flat.openings, ...flat.windows]) { o.at = n(o.at); o.from = n(o.from); o.to = n(o.to); delete o.gap; if (o.side) o.side = o.side.map(n); }
  flat.mmPerPx *= k; flat.sqm = sqm; return flat;
}
