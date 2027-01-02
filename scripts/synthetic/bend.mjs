// Home & Me synthetic HDB plans, part 4: gives a drawn flat an outer wall that is not straight. The reader cannot hold such a wall, so the page must ask.
// Works on the picture: a corner of a room is cut off by a slanted wall, or a wall with a window bulges out as a round or three-sided bay.
import { dice } from './make.mjs';

const DARK = 110;
/** Give sample { flat, style, pic } one such wall. Returns { kind, glass, box, wall }, glass when the wall is a window, box in mm of the flat and wall, the middle of the wall, in pixels, or null when the flat has no fitting place. pic is changed. */
export function bend({ flat, style, pic }, seed) {
  const d = dice(seed * 17 + 3), { rgba, W, H, mmPerPx: mm, origin } = pic, X = (v) => v / mm + origin[0], Y = (v) => v / mm + origin[1], rects = flat.rooms.flatMap((r) => r.rects), covered = (x, y) => [...rects, ...flat.solid, ...flat.ledges, ...flat.louvres].some((q) => x > q[0] - 60 && x < q[2] + 60 && y > q[1] - 60 && y < q[3] + 60);
  const at = (x, y) => (Math.round(y) * W + Math.round(x)) * 4, paint = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const p = at(x, y); for (let k = 0; k < 3; k++) rgba[p + k] = c[k]; }, seen = (x, y) => { const p = at(x, y); return [rgba[p], rgba[p + 1], rgba[p + 2]]; };
  const wall = style === 'grey' ? [148, 148, 148] : [4, 4, 4], thick = 130 / mm, hollow = style === 'sheet';
  /** A band of wall or window along a chain of points, in pixels. */
  const band = (chain, glass) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let far = 1e9; for (let i = 1; i < chain.length; i++) { const [a, b] = [chain[i - 1], chain[i]], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); far = Math.min(far, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } if (far > thick / 2) continue; const rim = far > thick / 2 - 1.1 || (glass && far < 0.6); paint(x, y, glass || hollow ? (rim ? [60, 60, 60] : [255, 255, 255]) : wall); } };
  const places = [];
  for (const r of flat.rooms) if (['living', 'main', 'bedroom', 'kitchen', 'balcony'].includes(r.kind)) for (const q of r.rects) for (const [cx, cy, sx, sy] of [[q[0], q[1], 1, 1], [q[2], q[1], -1, 1], [q[0], q[3], 1, -1], [q[2], q[3], -1, -1]]) {
    const a = d.mm(900, 1900), b = d.mm(900, 1900); if (q[2] - q[0] < a + 900 || q[3] - q[1] < b + 900) continue; if ([[cx + sx * a * 0.5, cy - sy * 350], [cx - sx * 350, cy + sy * b * 0.5], [cx - sx * 350, cy - sy * 350], [cx + sx * a, cy - sy * 350], [cx - sx * 350, cy + sy * b]].some(([x, y]) => covered(x, y))) continue;
    if (flat.openings.some((o) => { const [x, y] = o.dir === 'x' ? [(o.from + o.to) / 2, o.at] : [o.at, (o.from + o.to) / 2]; return Math.hypot(x - cx, y - cy) < Math.max(a, b) + 1000; })) continue; places.push({ kind: 'slant', cx, cy, sx, sy, a, b, cost: 0 });
  }
  for (const w of flat.windows) { const len = w.to - w.from; if (len < 1700 || covered(...(w.dir === 'x' ? [(w.from + w.to) / 2, w.at + w.out * 700] : [w.at + w.out * 700, (w.from + w.to) / 2]))) continue; places.push({ kind: d.chance(0.5) ? 'round' : 'bay', w, len }); }
  if (!places.length) return null; const p = d.pick(places);
  if (p.kind === 'slant') {
    const e = 330, A = [X(p.cx + p.sx * p.a), Y(p.cy - p.sy * 60)], B = [X(p.cx - p.sx * 60), Y(p.cy + p.sy * p.b)], side = (x, y) => (B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0]), C = side(X(p.cx - p.sx * e), Y(p.cy - p.sy * e));
    for (let y = Math.min(Y(p.cy - p.sy * e), Y(p.cy + p.sy * p.b)); y <= Math.max(Y(p.cy - p.sy * e), Y(p.cy + p.sy * p.b)); y++) for (let x = Math.min(X(p.cx - p.sx * e), X(p.cx + p.sx * p.a)); x <= Math.max(X(p.cx - p.sx * e), X(p.cx + p.sx * p.a)); x++) if (side(x, y) * C > 0) paint(x, y, [255, 255, 255]);
    const glass = d.chance(0.4); band([A, B], glass); return { kind: 'slant', glass, wall: [A, B], box: [Math.min(p.cx, p.cx + p.sx * p.a), Math.min(p.cy, p.cy + p.sy * p.b), Math.max(p.cx, p.cx + p.sx * p.a), Math.max(p.cy, p.cy + p.sy * p.b)] };
  }
  const { w, len } = p, out = Math.min(d.mm(450, 800), len * 0.3), pt = (t, s) => (w.dir === 'x' ? [X(w.from + t), Y(w.at + w.out * s)] : [X(w.at + w.out * s), Y(w.from + t)]), chain = []; if (p.kind === 'bay') chain.push(pt(0, 60), pt(len * 0.25, out), pt(len * 0.75, out), pt(len, 60)); else { const R = (len * len / 4 + out * out) / (2 * out); for (let i = 0; i <= 24; i++) { const t = (len * i) / 24; chain.push(pt(t, 60 + Math.sqrt(Math.max(0, R * R - (t - len / 2) ** 2)) - (R - out))); } }
  const floor = seen(...pt(len / 2, -250)).some((v) => v < DARK) ? [255, 255, 255] : seen(...pt(len / 2, -250)), poly = [...chain, pt(len, -20), pt(0, -20)], within = (x, y) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [a, b] = [poly[i], poly[j]]; if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) on = !on; } return on; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (within(x, y)) paint(x, y, floor); band(chain, true);
  return { kind: p.kind, glass: true, wall: chain, box: w.dir === 'x' ? [w.from, Math.min(w.at, w.at + w.out * out), w.to, Math.max(w.at, w.at + w.out * out)] : [Math.min(w.at, w.at + w.out * out), w.from, Math.max(w.at, w.at + w.out * out), w.to] };
}
