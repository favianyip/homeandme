// Home & Me instant design: a slanted or round outer wall can hide its whole room from the reader, which looks for upright walls only.
// Here the plan is drawn with a square corner or a straight wall in its place, so the room can be read; its true wall is drawn afterwards.
import { drawBent } from './bent-edit.js';
import { far, mix } from './shapes.js';

const THICK = 130;   // mm
const dark = (rgba) => { const seen = []; for (let p = 0; p < rgba.length; p += 28) { const [r, g, b] = [rgba[p], rgba[p + 1], rgba[p + 2]]; if (Math.max(r, g, b) < 165 && Math.max(r, g, b) - Math.min(r, g, b) < 24) seen.push(r + g + b); } seen.sort((a, b) => a - b); return Math.round((seen[Math.floor(seen.length * 0.4)] ?? 0) / 3); };

/** The straight walls in place of this one, outer face first: a square corner where it cuts one off, else one wall from end to end. In mm. */
function straight([a, ...rest]) {
  const b = rest.at(-1), dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]); if (Math.min(dx, dy) < 350) { const m = dx > dy ? 1 : 0, at = (a[m] + b[m]) / 2, flat = (p) => (m ? [p[0], at] : [at, p[1]]); return [flat(a), flat(b)]; }
  const left = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0; return [a, [[a[0], b[1]], [b[0], a[1]]].find(left), b];
}

/** Changes the picture, and gives back the middle of every wall that looks like a window, in pixels: the customer is asked about it. bent: what the reader saw on it, { line, thick } in mm with the flat on the right hand; mm: one pixel. */
export function squareOff(rgba, W, H, bent, mm) {
  const ink = dark(rgba), dab = (x, y, c) => { if (x >= 0 && y >= 0 && x < W && y < H) rgba.fill(c, (y * W + x) * 4, (y * W + x) * 4 + 3); };
  const windows = []; for (const { line, thick } of bent) {
    const deep = (thick || THICK) / mm, old = line.map((p) => p.map((v) => v / mm)), now = straight(line).map((p) => p.map((v) => v / mm)), all = [...old, ...now], from = [0, 1].map((k) => Math.floor(Math.min(...all.map((p) => p[k])) - deep * 2)), to = [0, 1].map((k) => Math.ceil(Math.max(...all.map((p) => p[k])) + deep * 2));
    const on = (chain, x, y, more = 0) => { let best = null; for (let i = 1; i < chain.length; i++) { const a = chain[i - 1], b = chain[i], l = far(a, b), t = ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l, s = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l; if (t >= (i > 1 ? 0 : -more) && t <= l + (i < chain.length - 1 ? 0 : more) && s > -2 && s <= deep + 1 && (!best || s < best.s)) best = { s, end: Math.min(t, l - t) }; } return best; };
    let inks = 0, spots = 0; for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) { const o = on(old, x, y); if (o && o.s >= 0 && o.end > deep * 2 && x >= 0 && y >= 0 && x < W && y < H) { spots++; inks += rgba[(y * W + x) * 4 + 1] < ink + 70; } }
    if (inks < spots * 0.6) windows.push(mix(old[0], old.at(-1), 0.5));
    for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) if (on(old, x, y)) dab(x, y, 255);
    for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) { const o = on(now, x, y, deep); if (o && o.s >= 0) dab(x, y, ink); }   // a little longer than the old wall, so that it joins the walls beside it
  }
  return windows;
}

/** Is it the same room in both readings? On the picture nine tenths of their floor is shared. */
function alike(a, ka, b, kb) { const px = (r, k) => r.rects.map((q) => q.map((v) => v / k)), A = px(a, ka), B = px(b, kb), area = (l) => l.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0), both = A.flatMap((p) => B.map((q) => Math.max(0, Math.min(p[2], q[2]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[1], q[1])))).reduce((t, v) => t + v, 0); return both > 0.9 * Math.max(area(A), area(B)); }

/**
 * The flat with what straight rooms cannot hold: its slanted and round walls, and floor no room covers. odd(flat) looks for those on the picture. Where a wall
 * cannot be drawn, mostly because its room was not read, again({ bent, mm }) reads the plan squared off; that reading is taken only when it solves every wall,
 * and the customer is asked about every room that the two readings do not share.
 */
export async function withBends(flat, odd, again) {
  const look = async (f) => (f.ok ? Object.assign(f, await odd(f)) : f), undrawn = (f) => f.bent.some((b) => !drawBent(structuredClone(f), b)); await look(flat); if (!flat.ok || !undrawn(flat)) return flat;
  const { glass, ...read } = await again({ bent: flat.bent, mm: flat.mmPerPx }), next = await look(read); if (!next.ok || !next.bent.length || undrawn(next) || (next.lost || []).length > (flat.lost || []).length) return flat;
  for (const b of next.bent) { const m = mix(b.line[0], b.line.at(-1), 0.5).map((v) => v / next.mmPerPx); b.glass = glass.some((p) => far(p, m) < 30); }
  for (const r of next.rooms) if (!r.unsure && !flat.rooms.some((o) => o.kind === r.kind && alike(o, flat.mmPerPx, r, next.mmPerPx))) r.unsure = 'again'; return next;
}
