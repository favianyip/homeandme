// Home & Me instant design: walls for the 3D model, and a furniture plan for every room.
// Pure functions in millimetres. Input: a flat in the "hnm-flat-v1" form (read-plan.js).
// Every piece is { type, room, x, y, w, d, h, turn, ... }: x,y is the centre on the floor, w runs along the wall,
// d comes out from it, and turn (0, 90, 180, 270) is the way its front looks: 0 = +y, 90 = +x, 180 = -y, 270 = -x.
import { edgesOf, clearWidth } from './read-plan.js';
import { bent, outward, steps, wallEdges } from './bends.js';
import { band, bentWalls, strips } from './bent-walls.js';
import { boxAround, far, long, mix } from './shapes.js';
import { AIM, CLEAR, Floor, routes, watching } from './walkways.js';

export const CEILING = 2600, DOOR = 2100, SKIN = 110;
/** Full-height curtains hang here, this far out from the window wall. No furniture stands in them. */
const LACE = 130, CURTAINED = ['living', 'main', 'bedroom', 'study'];

const inRects = (rects, x, y) => rects.some((q) => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]);
const meet = (a, b, gap = 0) => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;
const uniq = (l) => [...new Set(l)].sort((a, b) => a - b);

/* ---------- walls ---------- */

/** A doorway read on the wrong side of a corner would leave a wall across the way: move it to where the two rooms really meet. */
function straighten(flat) {
  const lined = (id, o) => { const r = flat.rooms.find((q) => q.id === id); return !r || edgesOf(r.rects).some((e) => e.dir === o.dir && Math.abs(e.at - o.at) < 400 && Math.min(e.to, o.to) - Math.max(e.from, o.from) > (o.to - o.from) / 2); };
  for (const o of flat.openings) {
    if (o.path || (lined(o.a, o) && lined(o.b, o))) continue; const [a, b] = [o.a, o.b].map((id) => flat.rooms.find((q) => q.id === id)); if (!a || !b) continue; let best = null;
    for (const e of edgesOf(a.rects)) for (const f of edgesOf(b.rects)) { const from = Math.max(e.from, f.from), to = Math.min(e.to, f.to); if (e.dir === f.dir && e.out !== f.out && Math.abs(e.at - f.at) < 300 && to - from > 700 && (!best || to - from > best.to - best.from)) best = { dir: e.dir, at: (e.at + f.at) / 2, from, to }; }
    if (best) { const m = (best.from + best.to) / 2, w = Math.min(best.to - best.from, Math.max(800, o.to - o.from)) / 2; Object.assign(o, best, { from: m - w, to: m + w }); }
  }
}

/** Solid boxes [x0,y0,x1,y1,z0,z1,kind] for walls, the part above doors, and the wall under and over windows. */
export function buildWalls(flat) {
  straighten(flat); const all = flat.rooms.flatMap((r) => r.rects), xs = [], ys = [];
  for (const q of all) { xs.push(q[0] - SKIN, q[0], q[2], q[2] + SKIN); ys.push(q[1] - SKIN, q[1], q[3], q[3] + SKIN); }
  for (const r of flat.rooms) if (r.bends) for (const q of strips(r, SKIN)) { xs.push(q[0], q[2]); ys.push(q[1], q[3]); }
  const cuts = [], heads = [];
  const inside = (x, y) => inRects(all, x, y);
  for (const o of flat.openings) {
    if (o.path) continue; const m = (o.from + o.to) / 2, at = (t) => (o.dir === 'x' ? inside(m, t) : inside(t, m));
    let c = null; for (let k = 0; k <= 420 && c === null; k += 10) { if (!at(o.at + k)) c = o.at + k; else if (!at(o.at - k)) c = o.at - k; }
    if (c === null) { // the two rooms touch: the doorway has no thickness of its own on the plan
      o.gap = [o.at - 45, o.at + 45]; if (!o.wide && o.to - o.from < 1500) heads.push(o.dir === 'x' ? [o.from, o.at - 45, o.to, o.at + 45] : [o.at - 45, o.from, o.at + 45, o.to]); continue;
    }
    let a = c, b = c; while (c - a < 700 && !at(a - 5)) a -= 5; while (b - c < 700 && !at(b + 5)) b += 5;
    if (o.a === 'out' || o.b === 'out') { if (at(b + 5)) a = b - SKIN; else b = a + SKIN; } // only as deep as the outer wall
    const box = o.dir === 'x' ? [o.from, a - 6, o.to, b + 6] : [a - 6, o.from, b + 6, o.to];
    cuts.push({ kind: 'door', box, o }); o.gap = [a, b];
    xs.push(box[0], box[2]); ys.push(box[1], box[3]);
  }
  for (const w of flat.windows) {
    if (w.path) continue; const a = w.at - (w.out < 0 ? 420 : 4), b = w.at + (w.out < 0 ? 4 : 420), box = w.dir === 'x' ? [w.from, a, w.to, b] : [a, w.from, b, w.to];
    const small = w.to - w.from < 900 || (flat.rooms.find((r) => r.id === w.room) || {}).kind === 'bath';
    cuts.push({ kind: 'window', box, w, sill: small ? 1400 : 900, head: small ? 2100 : 2350 });
    w.sill = small ? 1400 : 900; w.head = small ? 2100 : 2350;
    if (w.dir === 'x') xs.push(w.from, w.to); else ys.push(w.from, w.to);
  }
  const X = uniq(xs.map(Math.round)), Y = uniq(ys.map(Math.round)), nx = X.length - 1, ny = Y.length - 1, cell = [];
  const near = flat.rooms.flatMap((r) => (r.bends ? strips(r, SKIN) : r.rects.map((q) => [q[0] - SKIN, q[1] - SKIN, q[2] + SKIN, q[3] + SKIN])));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = (X[i] + X[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2; cell.push(inside(x, y) ? 1 : inRects(near, x, y) ? 2 : 0); }
  // closed-in leftovers (ducts, thick columns) are solid too
  const out = new Uint8Array(nx * ny), st = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if ((!i || !j || i === nx - 1 || j === ny - 1) && !cell[j * nx + i]) { out[j * nx + i] = 1; st.push([i, j]); }
  while (st.length) { const [i, j] = st.pop(); for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (a >= 0 && b >= 0 && a < nx && b < ny && !cell[b * nx + a] && !out[b * nx + a]) { out[b * nx + a] = 1; st.push([a, b]); } }
  const spans = { full: [], over: [], win: [] };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = j * nx + i; if (cell[p] === 1 || out[p]) continue;
    const box = [X[i], Y[j], X[i + 1], Y[j + 1]], x = (box[0] + box[2]) / 2, y = (box[1] + box[3]) / 2;
    const cut = cuts.find((c) => inRects([c.box], x, y));
    if (!cut) spans.full.push(box); else if (cut.kind === 'window') spans.win.push([box, cut]); else if (!cut.o.wide) spans.over.push(box);   // an open side has no wall above it either
  }
  const boxes = heads.map((q) => [...q, DOOR, CEILING, 'over']);
  for (const q of join(spans.full)) boxes.push([...q, 0, CEILING, 'wall']);
  for (const q of join(spans.over)) boxes.push([...q, DOOR, CEILING, 'over']);
  for (const q of touching(flat)) boxes.push([...q, 0, CEILING, 'wall']);
  const byCut = new Map(); for (const [b, c] of spans.win) { if (!byCut.has(c)) byCut.set(c, []); byCut.get(c).push(b); }
  for (const [c, list] of byCut) for (const q of join(list)) { boxes.push([...q, 0, c.sill, 'sill'], [...q, c.head, CEILING, 'over']); const w = c.w; w.depth = Math.max(w.depth || 0, w.dir === 'x' ? q[3] - q[1] : q[2] - q[0]); }
  return bent(flat) ? bentWalls(flat, boxes, cuts.map((c) => ({ ...c, wide: c.o && c.o.wide })), { SKIN, DOOR, CEILING }) : boxes;
}
/** Where two rooms touch without a wall on the plan, a thin one is put in, except at doors and open sides. */
function touching(flat) {
  const list = flat.rooms.map(wallEdges), out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (const e of list[i]) for (const f of list[j]) {
    if (e.dir !== f.dir || e.out === f.out || Math.abs(e.at - f.at) > 2) continue; let runs = [[Math.max(e.from, f.from), Math.min(e.to, f.to)]];
    for (const o of flat.openings) if (o.dir === e.dir && Math.abs(o.at - e.at) < 200) runs = runs.flatMap(([p, q]) => (o.to <= p || o.from >= q ? [[p, q]] : [[p, o.from], [o.to, q]]));
    for (const [p, q] of runs) if (q - p > 20) out.push(e.dir === 'x' ? [p, e.at - 30, q, e.at + 30] : [e.at - 30, p, e.at + 30, q]);
  }
  return out;
}
function join(list) {
  const pass = (l, a0, a1, b0, b1) => { l = l.map((c) => c.slice()).sort((p, q) => p[b0] - q[b0] || p[b1] - q[b1] || p[a0] - q[a0]); const o = []; for (const c of l) { const t = o[o.length - 1]; if (t && t[b0] === c[b0] && t[b1] === c[b1] && Math.abs(t[a1] - c[a0]) < 1) t[a1] = c[a1]; else o.push(c); } return o; };
  return pass(pass(list, 0, 2, 1, 3), 1, 3, 0, 2);
}

/* ---------- placing furniture ---------- */

const rectOf = (p) => { const s = p.turn % 180 === 0, w = s ? p.w : p.d, d = s ? p.d : p.w; return [p.x - w / 2, p.y - d / 2, p.x + w / 2, p.y + d / 2]; };
export { rectOf };

/** The same floor without any part counted twice. */
function apart(rects) {
  const out = []; for (const q of rects) {
    let left = [q]; for (const o of out.slice()) left = left.flatMap((p) => { if (!meet(p, o)) return [p]; const a = Math.max(p[1], o[1]), b = Math.min(p[3], o[3]); return [[p[0], p[1], p[2], a], [p[0], b, p[2], p[3]], [p[0], a, o[0], b], [o[2], a, p[2], b]].filter((k) => k[2] - k[0] > 0 && k[3] - k[1] > 0); }); out.push(...left);
  } return out;
}
/** One room being furnished: knows its floor, its doors, what already stands in it and which ways through must stay open. */
class Room {
  constructor(flat, room, way, before = []) {
    this.before = before; this.flat = flat; this.room = room; this.rects = apart(room.rects); this.items = []; this.keep = [];
    this.edges = wallEdges(room); this.windows = flat.windows.filter((w) => w.room === room.id);
    this.doors = flat.openings.filter((o) => o.a === room.id || o.b === room.id);
    for (const o of this.doors) {
      if (o.path) { this.keep.push(...band(room, o.path, (o.wide ? 650 : 850) + o.reach[0], 50).map(boxAround)); continue; }
      const wide = o.wide || o.to - o.from > 1500, reach = wide ? 650 : 850, g = o.gap || [o.at, o.at];
      this.keep.push(o.dir === 'x' ? [o.from - 40, g[0] - reach, o.to + 40, g[1] + reach] : [g[0] - reach, o.from - 40, g[1] + reach, o.to + 40]);
    }
    this.lace = CURTAINED.includes(room.kind) ? this.windows.filter((w) => (w.path ? long(w.path) : w.to - w.from) > 700).flatMap((w) => { if (w.path) return band(room, w.path, LACE, 0).map(boxAround); const [a, b] = [w.at, w.at - w.out * LACE].sort((p, q) => p - q); return [w.dir === 'x' ? [w.from - LACE, a, w.to + LACE, b] : [a, w.from - LACE, b, w.to + LACE]]; }) : [];
    const b = [Math.min(...this.rects.map((q) => q[0])), Math.min(...this.rects.map((q) => q[1])), Math.max(...this.rects.map((q) => q[2])), Math.max(...this.rects.map((q) => q[3]))];
    this.box = b; this.level = CLEAR; this.ways = [];
    if (way && way.on.length && MAKE[room.kind] !== nothing) { this.floor = new Floor(room); this.ways = way.on.filter((w) => w.door !== way.by).map((w) => ({ ...w, by: way.by, walls: this.floor.width(this.floor.walls, way.by, w.door) })); }
  }
  /** Do all ways through this room stay at least `level` wide (or as wide as the bare walls allow) with these boxes added? */
  open(boxes = [], level = this.level) {
    if (!this.ways.length || !level) return true; const key = this.items.length;
    if (!this.now || this.now.key !== key || this.now.items !== this.items) { const plain = this.floor.space(this.items.filter((i) => !i.flat).map(rectOf)), quiet = watching(this.items); this.now = { key, items: this.items, plain, hush: quiet ? this.floor.space([quiet], plain) : plain }; }
    return this.ways.every((w) => { const enough = Math.min(level, w.walls); return !enough || this.floor.passes(w.quiet ? this.now.hush : this.now.plain, boxes, w.by, w.door, enough); });
  }
  holds(r) {
    let a = 0; for (const q of this.rects) a += Math.max(0, Math.min(q[2], r[2]) - Math.max(q[0], r[0])) * Math.max(0, Math.min(q[3], r[3]) - Math.max(q[1], r[1]));
    return a >= (r[2] - r[0]) * (r[3] - r[1]) - 400;
  }
  free(r, { door = true, gap = 0, lace = true } = {}) { return this.holds(r) && !(lace && this.lace.some((q) => meet(r, q))) && !this.items.some((i) => !i.flat && meet(r, rectOf(i), gap)) && !(door && this.keep.some((k) => meet(r, k))); }
  isWindow(e, from, to) { return this.windows.some((w) => w.dir === e.dir && Math.abs(w.at - e.at) < 80 && Math.min(w.to, to) - Math.max(w.from, from) > 100); }
  isOpen(e, from, to) { return this.doors.some((o) => o.dir === e.dir && Math.abs(((o.gap || [o.at, o.at])[e.out > 0 ? 0 : 1]) - e.at) < 260 && Math.min(o.to, to) - Math.max(o.from, from) > 60); }
  /** Every place a w x d piece can stand with its back to a wall; front = floor to leave clear before it. */
  *along(w, d, { front = 0, step = 50, off = 0 } = {}) {
    for (const e of this.edges) {
      if (e.to - e.from < w) continue;
      const ends = []; for (let t = e.from + w / 2; t <= e.to - w / 2 + 0.5; t += step) ends.push(t); ends.push(e.to - w / 2, (e.from + e.to) / 2);
      for (const t of ends) {
        const n = -e.out, window = this.isWindow(e, t - w / 2, t + w / 2), c = e.at + n * ((window && this.lace.length ? Math.max(off, LACE + 5) : off) + d / 2), turn = e.dir === 'x' ? (n > 0 ? 0 : 180) : n > 0 ? 90 : 270;
        const p = { x: e.dir === 'x' ? t : c, y: e.dir === 'x' ? c : t, w, d, turn }, r = rectOf(p);
        const f = r.slice(); if (front) { if (turn === 0) f[3] += front; if (turn === 180) f[1] -= front; if (turn === 90) f[2] += front; if (turn === 270) f[0] -= front; }
        if (!this.free(r) || (front && !this.free(f, { door: false, lace: false }))) continue;
        yield { ...p, edge: e, from: t - w / 2, to: t + w / 2, window, slack: Math.min(t - w / 2 - e.from, e.to - t - w / 2), centre: Math.abs(t - (e.from + e.to) / 2) };
      }
    }
  }
  /** The best-scoring place along the walls that keeps the ways open. `with` gives boxes that come along, such as a chair;
   *  `fits` is a last question about a place. */
  best(w, d, opt, score) {
    const list = []; for (const p of this.along(w, d, opt)) { const s = score(p); if (s > -1e8) list.push([s, p]); }
    const hit = list.sort((a, b) => b[0] - a[0]).find(([, p]) => this.open([rectOf(p), ...(opt.with ? opt.with(p) : [])]) && (!opt.fits || opt.fits(p))); return hit ? hit[1] : null;
  }
  /** For pieces a room cannot do without: keep the ways open if at all possible, otherwise as wide as they can be. */
  must(find) { let p = null; for (const level of [CLEAR, 800, 700, 600, 0]) { this.level = level; p = find(); if (p) break; } this.level = CLEAR; return p; }
  /** The unbroken stretch of wall around one point of an edge, between doors, windows and corners. */
  solid(e, mid, glass = false) {
    let [from, to] = [e.from, e.to]; const cuts = [...this.doors.filter((o) => o.dir === e.dir && Math.abs(((o.gap || [o.at, o.at])[e.out > 0 ? 0 : 1]) - e.at) < 260), ...(glass ? [] : this.windows.filter((w) => w.dir === e.dir && Math.abs(w.at - e.at) < 80))];
    for (const c of cuts) { if (c.to <= mid) from = Math.max(from, c.to + 60); else if (c.from >= mid) to = Math.min(to, c.from - 60); else return [mid, mid]; } return [from, to];
  }
  fits(p, opt) { return this.free(rectOf(p), opt) && this.open([rectOf(p)]); }
  add(type, p, more = {}) { const { x, y, w, d, turn } = p; const it = { type, room: this.room.id, x: Math.round(x), y: Math.round(y), w: Math.round(w), d: Math.round(d), h: 800, turn, ...more }; this.items.push(it); return it; }
  /** How much of this place did the same piece take in the earlier layouts of this home? 0 is a new place. */
  used(type, p) {
    const r = rectOf(p), size = (q) => (q[2] - q[0]) * (q[3] - q[1]); let n = 0;
    this.before.forEach((items, k) => { for (const i of items) if (i.type === type) { const q = rectOf(i), both = Math.max(0, Math.min(q[2], r[2]) - Math.max(q[0], r[0])) * Math.max(0, Math.min(q[3], r[3]) - Math.max(q[1], r[1])); n += (k ? 1 : 1.6) * (both / Math.min(size(q), size(r)) + (i.turn === p.turn ? 0.4 : 0)); } });
    return n;
  }
  /** The pieces this room had in the first layout. Pipes stay put, so bathrooms and the kitchen counter are the same in all four. */
  same(...types) { for (const { type, room, only, ...i } of this.before[0] || []) if (types.includes(type)) this.items.push({ type, room, ...i }); return this.items.length > 0; }
  doorDistance(p) { return this.doors.length ? Math.min(...this.doors.map((o) => { const m = (o.from + o.to) / 2; return Math.hypot((o.dir === 'x' ? m : o.at) - p.x, (o.dir === 'x' ? o.at : m) - p.y); })) : 3000; }
  windowDistance(p) { return this.windows.length ? Math.min(...this.windows.map((o) => { const m = (o.from + o.to) / 2; return Math.hypot((o.dir === 'x' ? m : o.at) - p.x, (o.dir === 'x' ? o.at : m) - p.y); })) : 3000; }
}
/** A point relative to a piece: right = along its width, fwd = out of its front. */
export function rel(p, right, fwd) { const a = p.turn * Math.PI / 180, fx = Math.round(Math.sin(a)), fy = Math.round(Math.cos(a)); return { x: p.x + fx * fwd + fy * right, y: p.y + fy * fwd - fx * right }; }

function largestRect(rects) {
  const xs = uniq(rects.flatMap((q) => [q[0], q[2]])), ys = uniq(rects.flatMap((q) => [q[1], q[3]])), out = [];
  const area = (r) => rects.reduce((t, q) => t + Math.max(0, Math.min(q[2], r[2]) - Math.max(q[0], r[0])) * Math.max(0, Math.min(q[3], r[3]) - Math.max(q[1], r[1])), 0);
  for (let a = 0; a < xs.length; a++) for (let b = a + 1; b < xs.length; b++) for (let c = 0; c < ys.length; c++) for (let d = c + 1; d < ys.length; d++) { const r = [xs[a], ys[c], xs[b], ys[d]], s = (r[2] - r[0]) * (r[3] - r[1]); if (area(r) >= s * 0.995) out.push({ r, s }); }
  return out.sort((p, q) => q.s - p.s);
}

/* ---------- rooms ---------- */

function living(R, theme, alone = false) {
  const list = largestRect(R.rects), sun = (r) => R.windows.filter((w) => (w.dir === 'x' ? Math.min(Math.abs(r[1] - w.at), Math.abs(r[3] - w.at)) < 60 && Math.min(r[2], w.to) - Math.max(r[0], w.from) > 700 : Math.min(Math.abs(r[0] - w.at), Math.abs(r[2] - w.at)) < 60 && Math.min(r[3], w.to) - Math.max(r[1], w.from) > 700)).length;
  const zone = (list.filter((q) => Math.min(q.r[2] - q.r[0], q.r[3] - q.r[1]) >= 2300).sort((a, b) => (sun(b.r) ? 1.8 : 1) * Math.min(b.s, 2.2e7) - (sun(a.r) ? 1.8 : 1) * Math.min(a.s, 2.2e7))[0] || list[0]).r;
  let pairs = seating(R, theme, zone); const wide = list[0].r; // the whole floor of the room gives more walls for a TV than its sunny part
  if (wide !== zone) { const more = seating(R, theme, wide), one = more.filter((p) => p.alone); pairs = [...pairs.filter((p) => !p.alone), ...more.filter((p) => !p.alone)]; if (theme > 1) pairs.sort((p, q) => q.sc - p.sc); pairs.push(...one); }
  arrange(R, theme, alone ? pairs.filter((p) => p.alone) : pairs);
  const front = R.doors.find((o) => o.a === 'out' || o.b === 'out');
  if (front) {
    const m = (front.from + front.to) / 2, at = front.dir === 'x' ? [m, front.at] : [front.at, m];
    for (const w of [1200, 900, 700]) { const p = R.best(w, 350, { front: 700 }, (q) => (q.window || Math.hypot(q.x - at[0], q.y - at[1]) > 2900 ? -1e9 : -Math.hypot(q.x - at[0], q.y - at[1]))); if (p) { R.add('shoe', p, { h: 2300 }); break; } }
  }
  if (theme === 4) beside(R); else if (R.room.area > 34) desk(R, 1300);
  if (theme === 2) picture(R);
  R.zone = zone;
}

/** Layout 4: shelves to the ceiling on one side of the slim TV and a desk on the other, or whichever of the two fits. */
function beside(R) {
  const tv = R.items.find((i) => i.type === 'tv'), ways = []; if (!tv) { desk(R, 1500); return; }
  const next = (side, w, d) => ({ ...rel(tv, side * (tv.w / 2 + 60 + w / 2), -tv.d / 2 + d / 2), w, d, turn: tv.turn }), wall = R.edges.filter((e) => e.dir === (tv.turn % 180 ? 'y' : 'x'));
  const ok = (p) => !R.windows.some((v) => v.dir === (tv.turn % 180 ? 'y' : 'x') && Math.abs(v.at - (tv.turn % 180 ? tv.x : tv.y)) < 200 && meet(rectOf(p), v.dir === 'x' ? [v.from, v.at - 200, v.to, v.at + 200] : [v.at - 200, v.from, v.at + 200, v.to])) && !R.doors.some((o) => o.dir === (tv.turn % 180 ? 'y' : 'x') && meet(rectOf(p), rectOfDoor(o)));
  const seat = (p) => ({ ...rel(p, 0, 420), w: 460, d: 500, turn: (p.turn + 180) % 360 }), fits = (list) => list.every((p) => R.free(rectOf(p))) && R.open(list.map(rectOf));
  for (const side of [1, -1]) {
    const desks = [1500, 1200, 1000].map((w) => next(side, w, 550)).filter((p) => ok(p) && R.free(rectOf(p)) && R.free(rectOf(seat(p)))), books = (k) => [2100, 1800, 1500, 1200, 900, 700].map((w) => next(k, w, 350)).filter((p) => ok(p) && R.free(rectOf(p)));
    for (const p of [...desks.slice(0, 2), null]) for (const q of [...books(-side).slice(0, 3), null]) if (p || q) ways.push([(p ? 3 + p.w / 900 : 0) + (q ? 2 + q.w / 800 : 0), p, q]);
  }
  const hit = ways.sort((a, b) => b[0] - a[0]).find(([, p, q]) => fits([p, p && seat(p), q].filter(Boolean)));
  if (hit && hit[1]) { R.add('desk', hit[1], { h: 740 }); R.add('chair', seat(hit[1]), { h: 800 }); }
  if (hit && hit[2]) R.add('library', hit[2], { h: 2400 });
  if (!hit || !hit[1]) desk(R, 1500);
}
const rectOfDoor = (o) => { const g = o.gap || [o.at, o.at]; return o.dir === 'x' ? [o.from, g[0] - 150, o.to, g[1] + 150] : [g[0] - 150, o.from, g[1] + 150, o.to]; };

/** The four TV walls: a long console, a full-height feature wall, a short one for the small lounge, and a slim screen with nothing under it. */
const SCREEN = { 1: [[2400, 2000, 1700, 1400, 1100], 420], 2: [[2400, 2000, 1700, 1400, 1100], 420], 3: [[1500, 1200, 1000], 360], 4: [[1300, 1000], 100] };
/** Every way the TV and the sofa can face each other across the zone, best first. Layouts 2 to 4 look for places the earlier ones did not use. */
function seating(R, theme, zone) {
  const inZone = (p) => p.x > zone[0] && p.x < zone[2] && p.y > zone[1] && p.y < zone[3], out = [], [widths, deep] = SCREEN[theme];
  for (const wide of widths) for (const t of R.along(wide, deep, { step: theme === 1 ? 50 : 100 })) {
    if (t.window || !inZone(t)) continue;
    const s = t.turn % 180 === 0 ? zone[3] - zone[1] : zone[2] - zone[0];
    const sofaW = theme === 3 ? 1900 : s > 3300 && wide > 1900 ? 2300 : wide > 1300 || (theme === 4 && wide > 1200 && s > 3000) ? 2000 : 1700, sofaD = 920;
    const deepest = s - (R.lace.length ? LACE + 5 : 0); // a sofa with its back to the window stands clear of the curtains
    for (const far of [...(s > 3700 ? [Math.min(s, 4100), 3000] : [s]), ...(deepest < s ? [Math.min(deepest, 4100)] : []), ...(theme === 2 || theme === 4 ? [2500, 2700].filter((v) => s - v >= CLEAR) : [])]) { // in a long room the sofa may also stand free, with the table behind it
      const gapBack = s - far, c = rel(t, 0, -deep / 2 + far - sofaD / 2), sofa = { x: c.x, y: c.y, w: sofaW, d: sofaD, turn: (t.turn + 180) % 360 };
      if (far < 2350 || !R.free(rectOf(sofa)) || meet(rectOf(sofa), rectOf(t), 900)) continue;
      const flip = t.turn === 0 || t.turn === 90 ? 1 : -1;
      const sc = wide / (theme === 1 ? 100 : 250) + (theme === 4 ? Math.min(t.slack, 1800) / 300 : -t.centre / 300) - (theme === 1 ? Math.abs(far - 3300) / 300 : Math.max(0, far - 3600) / 300) - Math.max(0, R.windowDistance(t) - 2200) / 400 - (theme === 4 ? (gapBack < CLEAR ? 3 : 0) : gapBack / 400) - (far === 3000 && theme !== 4 ? 3 : 0) + (theme === 1 ? flip * 5 : -5 * R.used('tv', t) - 4 * R.used('sofa', sofa));
      out.push({ sc, wide, t, sofa, far, back: gapBack < 120 });
    }
  }
  // last choice, where no two walls face each other clear of the way: a sofa on its own
  for (const wide of [1900, 1600]) for (const s of R.along(wide, 900, { front: 700 })) if (inZone(s) && !R.isOpen(s.edge, s.from, s.to)) out.push({ sc: -20 - s.slack / 300 - R.windowDistance(s) / 1000 - (s.window ? 1 : 0) - 4 * R.used('sofa', s), wide, t: s, sofa: s, far: 3000, back: !s.window, alone: true });
  return out.sort((a, b) => !!a.alone - !!b.alone || (theme === 1 ? b.wide - a.wide : 0) || b.sc - a.sc);
}

/** TV, sofa and dining table, with a clear way past them. When the first choice blocks the way, the cheapest change wins: move
 *  or turn the table, slide the sofa and TV together, leave out side pieces, take a smaller table, then use another wall. */
function arrange(R, theme, pairs) {
  const others = []; for (const p of pairs) if (!others.some((o) => o.wide === p.wide && o.far === p.far && o.t.edge === p.t.edge && Math.hypot(o.t.x - p.t.x, o.t.y - p.t.y) < 400)) others.push(p);
  const most = theme === 3 || R.room.area > 30 ? 6 : R.room.area > 15 ? 4 : 2, sizes = [6, 4, 2, 1].filter((n) => n <= most); let fit = 0;
  const attempt = (pair, n, extras, level) => {
    R.items = []; R.level = level; if (pair) seat(R, theme, pair, extras); if (!R.open()) return false;
    if (n && !dining(R, theme, pair, n)) return false; if (pair && !extras) sides(R, theme, pair); return true;
  };
  if (theme === 2 && most >= 4) { // the table goes to the window, and the TV and sofa where they leave it that place
    let best = null, tries = 0;
    for (const p of others) {
      if (p.alone || tries > 30 || (best && p.sc <= best.sc)) continue;
      R.items = []; R.level = CLEAR; seat(R, theme, p, false); if (!R.open()) continue; tries += 1; if (windowTable(R)) best = p;
    }
    if (best) { R.items = []; seat(R, theme, best, false); windowTable(R); sides(R, theme, best); return true; }
  }
  if (theme === 4 && most >= 4) { // the slim TV goes where the table fits on a side wall, with shelves and a desk beside the screen if possible
    let best = null, tries = 0; const has = (k) => (R.items.some((i) => i.type === k) ? 1 : 0);
    for (const p of others) {
      if (p.alone || tries > 30 || (best && p.sc + 6 <= best.sc)) continue;
      R.items = []; R.level = CLEAR; seat(R, theme, p, false); if (!R.open()) continue; tries += 1; if (!sideTable(R)) continue;
      beside(R); const sc = p.sc + 4 * has('library') + 2 * has('desk'); if (!best || sc > best.sc) best = { sc, p };
    }
    if (best) { R.items = []; seat(R, theme, best.p, false); sideTable(R); sides(R, theme, best.p); return true; }
  }
  // start from the best seating that leaves floor for a table, and the largest table that goes with it
  let first = pairs[0] || null; for (const p of [first, ...others.slice(1).filter((p) => p.alone === first.alone)]) { fit = sizes.find((n) => attempt(p, n, true, 0)) || 0; if (fit) { first = p; break; } }
  const slides = first ? pairs.filter((p) => p.wide === first.wide && p.far === first.far && p.t.edge === first.t.edge).map((p) => [Math.hypot(p.t.x - first.t.x, p.t.y - first.t.y), p]).filter(([d]) => d <= 1000).sort((a, b) => a[0] - b[0]).filter(([d], i, l) => !i || Math.floor(d / 100) > Math.floor(l[i - 1][0] / 100)).map(([, p]) => p) : [null];
  const smaller = [...sizes, 0].filter((n) => n < fit), any = (list, n, extras, levels = [AIM, CLEAR]) => levels.some((v) => list.some((p) => attempt(p, n, extras, v)));
  const some = [fit, ...smaller].filter(Boolean), facing = others.filter((p) => !p.alone); // a TV and a table on another wall come before giving up either
  const done = any([first], fit, true) || any(slides, fit, true) || any(slides, fit, false) || some.slice(1).some((n) => any(slides, n, false)) || some.some((n) => any(facing, n, false, [CLEAR])) || (first && any(slides, 0, false)) || (first && [fit, ...smaller].some((n) => any(others, n, false, [CLEAR])))
    || [800, 700, 600].some((v) => [fit, ...smaller].some((n) => any(others.length ? others : [null], n, false, [v]))) || attempt(first, fit, true, 0);
  R.level = CLEAR; return done;
}

/** A panel on the wall behind a piece, from corner to corner, or up to the next door or window. */
function along(R, p, least, half) {
  const [a, b] = R.solid(p.edge, p.edge.dir === 'x' ? p.x : p.y, p.window), w = b - a, m = (a + b) / 2, off = p.edge.at - p.edge.out * half;
  if (p.window || w < p.w) return { ...rel(p, 0, -p.d / 2 + half), w: Math.min(p.edge.to - p.edge.from, least) }; return p.edge.dir === 'x' ? { x: m, y: off, w } : { x: off, y: m, w };
}
function seat(R, theme, pair, extras) {
  const { t, sofa } = pair, mid = pair.far - (pair.alone ? 420 : t.d) - sofa.d;
  if (!pair.alone) {
    if (theme === 2) R.add('feature-wall', { ...along(R, t, t.w + 900, 30), d: 60, turn: t.turn }, { h: CEILING, flat: true });
    R.add('tv', t, theme === 4 ? { h: 1500, slim: true } : { h: theme === 2 ? 300 : 420, float: true, feature: theme === 2 });
  }
  R.add('sofa', sofa, { h: 800, curved: theme === 2 });
  const rug = rel(sofa, 0, sofa.d / 2 + mid / 2 - 200); R.add('rug', { ...rug, w: sofa.w + 300, d: Math.min(1700, mid + 500), turn: sofa.turn }, { h: 12, flat: true, round: theme === 2 });
  if (theme !== 2) R.add('art', { ...rel(sofa, 0, -sofa.d / 2 + 20), w: 1200, d: 30, turn: sofa.turn }, { h: 800, z: 1250, flat: true, only: pair.back });
  if (extras) sides(R, theme, pair, true);
}
/** Coffee table, lamp, plant and armchairs. Unless `all` is set, only those that leave the ways open. */
function sides(R, theme, pair, all = false) {
  const { sofa } = pair, mid = pair.far - (pair.alone ? 420 : pair.t.d) - sofa.d, fits = (p, opt) => (all ? R.free(rectOf(p), opt) : R.fits(p, opt));
  if (mid > 1150) { const p = { ...rel(sofa, 0, sofa.d / 2 + 380 + 280), w: theme === 2 ? 800 : 1050, d: theme === 2 ? 800 : 560, turn: sofa.turn }; if (all || R.fits(p)) R.add('coffee', p, { h: 360, round: theme === 2 }); }
  for (const side of [1, -1]) {
    const p = { ...rel(sofa, side * (sofa.w / 2 + 230), -sofa.d / 2 + 230), w: 400, d: 400, turn: sofa.turn };
    if (fits(p, { gap: -5 })) R.add(side > 0 ? 'side-lamp' : 'plant', p, { h: side > 0 ? 1550 : 1300 });
  }
  if (theme <= 2) for (const side of [1, -1]) {
    const p = { ...rel(sofa, side * (sofa.w / 2 + 330), sofa.d / 2 + 600), w: 720, d: 720, turn: (sofa.turn + (side > 0 ? 270 : 90)) % 360 };
    if (fits(p, { gap: 60 })) { R.add('armchair', p, { h: 760 }); if (theme === 1) break; }
  }
}

/** The table and everything around it for n people (1 is a small table with two chairs), or false when there is no place that keeps the ways open. */
function dining(R, theme, pair, n) {
  const links = R.doors.filter((o) => { const id = o.a === R.room.id ? o.b : o.a, k = R.flat.rooms.find((r) => r.id === id); return k && k.kind === 'kitchen'; });
  const goal = (o) => [o.dir === 'x' ? (o.from + o.to) / 2 : o.at, o.dir === 'x' ? o.at : (o.from + o.to) / 2], aim = links.length ? goal(links[0]) : null, quiet = watching(R.items);
  const len = n === 6 ? 1700 : n === 4 ? 1300 : n === 2 ? 750 : 550, dep = n > 2 ? 820 : n === 2 ? 700 : 600, step = n === 1 ? 50 : 100, list = [];
  const work = R.items.filter((i) => ['counter', 'fridge', 'washer'].includes(i.type)).map((i) => rectOf({ ...i, ...rel(i, 0, 350), d: i.d + 700 })); // floor to stand on while cooking
  for (const turn of [0, 90]) for (let x = R.box[0] + 300; x < R.box[2]; x += step) for (let y = R.box[1] + 300; y < R.box[3]; y += step) {
    const p = { x, y, w: len, d: dep, turn }, r = rectOf(n <= 2 ? { ...p, w: len + (n === 1 ? 800 : 900) } : { ...p, d: dep + 1000 }); if (!R.free(r, { gap: 120 }) || (quiet && meet(r, quiet)) || work.some((k) => meet(r, k))) continue;
    const wall = Math.min(...[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => { for (let k = 0; k < 1500; k += 100) if (!R.holds([x + a * ((r[2] - r[0]) / 2 + k) - 5, y + b * ((r[3] - r[1]) / 2 + k) - 5, x + a * ((r[2] - r[0]) / 2 + k) + 5, y + b * ((r[3] - r[1]) / 2 + k) + 5])) return k; return 1500; }));
    list.push([-(aim ? Math.hypot(aim[0] - x, aim[1] - y) : 0) - Math.abs(wall - 250) * 0.8 - (pair ? Math.max(0, 2600 - Math.hypot(pair.sofa.x - x, pair.sofa.y - y)) * 0.6 : 0), p]);
  }
  const seats = (t) => {
    const at = (type, right, fwd, face, w = 460, d = 500, h = 800) => [type, { ...rel(t, right, fwd), w, d, turn: (t.turn + face) % 360 }, { h }];
    if (n <= 2) return [at('chair', -len / 2 - 150, 0, 90), at('chair', len / 2 + 150, 0, 270)];
    const k = n / 2, side = (fwd, face) => Array.from({ length: k }, (_, i) => at('chair', (i - (k - 1) / 2) * (len / k), fwd, face)); return [...side(-dep / 2 - 120, 0), ...(theme === 3 ? [at('bench', 0, dep / 2 + 160, 0, len - 100, 380, 450)] : side(dep / 2 + 120, 180))];
  };
  if (theme === 3 && n > 2 && corner(R, len, dep, aim, quiet, work, seats)) return true;
  if (theme > 1) for (const q of list) q[0] -= 1500 * R.used('dining', q[1]);
  const tv = theme === 4 && R.items.find((i) => i.type === 'tv'), out = tv && rel({ ...tv, x: 0, y: 0 }, 0, 1); // layout 4 keeps the wall beside the TV for shelves and a desk
  if (tv) for (const q of list) if ((q[1].x - tv.x) * out.x + (q[1].y - tv.y) * out.y < 1900) q[0] -= 3000;
  const hit = list.sort((a, b) => b[0] - a[0]).find(([, p]) => R.open([rectOf(p), ...seats(p).map(([, q]) => rectOf(q))])); if (!hit) return false;
  const t = R.add('dining', hit[1], { h: 750, seats: Math.max(2, n), round: n <= 2 || (theme === 2 && n === 4) }); for (const c of seats(t)) R.add(...c);
  R.add('pendant', { x: t.x, y: t.y, w: theme === 2 ? 700 : n === 6 ? 1100 : 450, d: 300, turn: t.turn }, { h: 300, z: 1550, flat: true, long: n === 6 && theme !== 2 }); return true;
}

/** Layout 2: a table for three at the window, clear of the curtains: two chairs look out, one sits at the end. */
function windowTable(R) {
  const quiet = watching(R.items), work = R.items.filter((i) => ['counter', 'fridge', 'washer'].includes(i.type)).map((i) => rectOf({ ...i, ...rel(i, 0, 350), d: i.d + 700 }));
  for (const len of [1400, 1200]) for (const end of [1, -1]) {
    const seats = (t) => [[-len / 4, 480, 180], [len / 4, 480, 180], [end * (len / 2 + 200), 0, end > 0 ? 270 : 90]].map(([right, fwd, face]) => ({ ...rel(t, right, fwd), w: 460, d: 500, turn: (t.turn + face) % 360 }));
    const t = R.best(len, 750, { step: 100, with: (p) => seats(p).map(rectOf), fits: (p) => [p, ...seats(p)].every((q) => { const r = rectOf(q); return R.free(r) && !(quiet && meet(r, quiet)) && !work.some((k) => meet(r, k)); }) }, (p) => (!p.window || R.isOpen(p.edge, p.from, p.to) ? -1e9 : -p.slack));
    if (!t) continue;
    R.add('dining', t, { h: 750, seats: 3, wall: true }); for (const c of seats(t)) R.add('chair', c, { h: 800 });
    R.add('pendant', { ...rel(t, 0, 0), w: 700, d: 300, turn: t.turn }, { h: 300, z: 1550, flat: true }); return true;
  }
  return false;
}
/** The longest wall left bare gets a panel with one round picture. */
function picture(R) {
  let best = null; const busy = R.items.filter((i) => !i.flat || i.type === 'feature-wall').map(rectOf);
  for (const e of R.edges) for (let t = e.from + 600; t <= e.to - 600; t += 200) for (const w of [2400, 2000, 1600, 1200]) {
    const [a, b] = R.solid(e, t), q = e.dir === 'x' ? [t - w / 2, Math.min(e.at, e.at - e.out * 500), t + w / 2, Math.max(e.at, e.at - e.out * 500)] : [Math.min(e.at, e.at - e.out * 500), t - w / 2, Math.max(e.at, e.at - e.out * 500), t + w / 2];
    if (t - w / 2 < a || t + w / 2 > b || (best && w <= best.w) || busy.some((r) => meet(r, q)) || R.lace.some((r) => meet(r, q))) continue;
    const n = -e.out; best = { x: e.dir === 'x' ? t : e.at + n * 15, y: e.dir === 'x' ? e.at + n * 15 : t, w, d: 30, turn: e.dir === 'x' ? (n > 0 ? 0 : 180) : n > 0 ? 90 : 270 };
  }
  if (best) R.add('art-panel', best, { h: CEILING, flat: true });
}

/** Layout 4: the long side of the table against a wall beside the seating, two chairs before it and one at each end. */
function sideTable(R) {
  const tv = R.items.find((i) => i.type === 'tv'), quiet = watching(R.items), work = R.items.filter((i) => ['counter', 'fridge', 'washer'].includes(i.type)).map((i) => rectOf({ ...i, ...rel(i, 0, 350), d: i.d + 700 }));
  for (const len of [1500, 1300]) {
    const seats = (t) => [[-len / 4, 480, 180], [len / 4, 480, 180], [-len / 2 - 200, 0, 90], [len / 2 + 200, 0, 270]].map(([right, fwd, face]) => ({ ...rel(t, right, fwd), w: 460, d: 500, turn: (t.turn + face) % 360 }));
    const t = R.best(len, 750, { step: 100, with: (p) => seats(p).map(rectOf), fits: (p) => [p, ...seats(p)].every((q) => { const r = rectOf(q); return R.free(r) && !(quiet && meet(r, quiet)) && !work.some((k) => meet(r, k)); }) },
      (p) => (p.window || R.isOpen(p.edge, p.from, p.to) || p.turn % 180 === tv.turn % 180 ? -1e9 : -1500 * R.used('dining', p) - Math.hypot(tv.x - p.x, tv.y - p.y) / 10));
    if (!t) continue;
    R.add('dining', t, { h: 750, seats: 4, wall: true }); for (const c of seats(t)) R.add('chair', c, { h: 800 });
    R.add('pendant', { ...rel(t, 0, 0), w: 450, d: 300, turn: t.turn }, { h: 300, z: 1550, flat: true }); return true;
  }
  return false;
}

/** Layout 3: a fixed bench along a wall, the table before it and chairs on the other side. */
function corner(R, len, dep, aim, quiet, work, seats) {
  const set = (b) => { const t = { ...rel(b, 0, 225 + dep / 2 - 20), w: len, d: dep, turn: b.turn }; return [t, seats(t).filter(([type]) => type === 'chair')]; };
  const b = R.best(len + 100, 450, { step: 100, with: (p) => { const [t, c] = set(p); return [rectOf(t), ...c.map(([, q]) => rectOf(q))]; }, fits: (p) => { const [t, c] = set(p); return [t, ...c.map(([, q]) => q)].every((q) => { const r = rectOf(q); return R.free(r) && !(quiet && meet(r, quiet)) && !work.some((k) => meet(r, k)); }); } },
    (p) => (p.window || R.isOpen(p.edge, p.from, p.to) ? -1e9 : -(aim ? Math.hypot(aim[0] - p.x, aim[1] - p.y) : 0) - Math.min(p.slack, 600) - 1500 * R.used('dining', set(p)[0])));
  if (!b) return false; const [t, c] = set(b); R.add('bench', b, { h: 900, back: true }); R.add('dining', t, { h: 750, seats: c.length * 2 }); for (const q of c) R.add(...q);
  R.add('pendant', { x: t.x, y: t.y, w: len > 1500 ? 1100 : 450, d: 300, turn: t.turn }, { h: 300, z: 1550, flat: true, long: len > 1500 }); return true;
}

function desk(R, w) {
  const seat = (p) => ({ ...rel(p, 0, 420), w: 460, d: 500, turn: (p.turn + 180) % 360 });
  for (const len of [w, 1100, 900]) { const p = R.best(len, 550, { front: 750, with: (q) => [rectOf(seat(q))] }, (q) => (R.windowDistance(q) > 5200 ? -1e9 : -R.windowDistance(q) / 10 - q.slack / 6 + R.doorDistance(q) / 20 - (q.window ? 40 : 0))); if (p) { R.add('desk', p, { h: 740 }); R.add('chair', seat(p), { h: 800 }); return p; } }
  return null;
}

function bedroom(R, theme, main) {
  const sizes = main ? [[1800, 2050], [1520, 2050], [1070, 2000]] : R.room.area > 8 ? [[1520, 2050], [1070, 2000], [920, 1980]] : [[1070, 2000], [920, 1980]];
  const closet = (w) => R.best(w, 600, { front: 550 }, (q) => (q.window || R.isOpen(q.edge, q.from, q.to) ? -1e9 : -q.slack / 4 + (q.edge === (bed && bed.edge) ? -50 : 0) + R.windowDistance(q) / 60 - 60 * R.used('wardrobe', q)));
  // a double bed is reached from both sides, or it is a single bed; the main bedrooms of layouts 1, 3 and 4 turn to another wall
  const strips = (p, k = 600) => [1, -1].map((s) => rectOf({ ...rel(p, s * (p.w / 2 + k / 2), 25 + p.d / 2 - 650), w: k, d: 1200, turn: p.turn })), wide = (p) => strips(p).filter((r) => R.free(r, { door: false, lace: false })).length + strips(p, 500).filter((r) => R.free(r, { door: false, lace: false })).length >= 3;
  const heads = (p) => R.before.reduce((t, items, k) => t + (items.some((i) => i.type === 'bed' && i.turn === p.turn) ? (main && (theme === 3 || (theme === 4 && k !== 1)) ? 14 : main ? 7 : 5) : 0), 0);
  let strict = true;
  const stand = (p) => {
    if (R.isOpen(p.edge, p.from, p.to) || (strict && p.w > 1300 && !wide(p))) return -1e9;
    const sides = p.slack < 60 && p.w < 1400 ? 1 : Math.min(p.slack, 500) / 250, wantWindow = theme === 2 ? 2.5 : theme === 3 && main ? -0.5 : -4;
    return sides * 3 + (p.window ? wantWindow : 0) - p.centre / 900 + R.doorDistance(p) / 1500 - heads(p);
  };
  // a bed that leaves space for a wardrobe comes first, then any bed that fits
  const beside = (w) => (p) => { R.items.push({ ...p, type: 'bed' }); const hit = R.along(w, 600, { front: 550, step: 100 }), sides = p.w > 1300 ? strips(p, 500) : [], ok = [...hit].some((q) => !q.window && !sides.some((r) => meet(r, rectOf(q))) && !R.isOpen(q.edge, q.from, q.to) && R.open([rectOf(q)])); R.items.pop(); return ok; };
  const bed = R.must(() => {
    const double = sizes.filter(([w]) => w > 1400), loose = main ? [[900, double, false]] : [];
    for (const [min, some, tight = true, front = 550] of [[1400, double], [900, double], ...loose, [900, sizes], [0, sizes], [0, sizes, false], [0, sizes, false, 0]]) for (const [w, d] of some) { strict = tight; const p = R.best(w, d, { front, fits: front ? min && beside(min) : (q) => strips(q, 500).some((r) => R.free(r, { door: false, lace: false })) }, stand); if (p) return p; }
    return null;
  });
  let towers = false;
  if (bed) {
    if (bed.w > 1300) R.keep.push(...strips(bed, 500));
    R.add('bed', bed, { h: bed.window ? 850 : 1050, platform: theme === 3, double: bed.w > 1300 });
    if (bed.w > 1300) for (const side of [1, -1]) { const c = rel(bed, side * (bed.w / 2 + 230), -bed.d / 2 + 210), p = { ...c, w: 420, d: 400, turn: bed.turn }; if (R.fits(p, { gap: -5 })) R.add('bedside', p, { h: 480 }); }
    if (theme === 2 || theme === 4) R.add('head-wall', { ...along(R, bed, bed.w + 1100, 15), d: 30, turn: bed.turn }, { h: bed.window ? 900 : 1300, flat: true });
    if (bed.w > 1300 && main) R.add('rug', { ...rel(bed, 0, bed.d / 2 - 350), w: bed.w + 900, d: 1500, turn: bed.turn }, { h: 10, flat: true });
  }
  if (theme === 4 && bed && !bed.window) for (const w of [900, 750, 600]) { // the bed stands between two wardrobe towers
    const T = [1, -1].map((s) => ({ ...rel(bed, s * (bed.w / 2 + 20 + w / 2), -bed.d / 2 + 300), w, d: 600, turn: bed.turn })), tables = R.items.filter((i) => i.type === 'bedside'); R.items = R.items.filter((i) => i.type !== 'bedside');
    if (T.every((p) => R.free(rectOf(p)) && R.free(rectOf({ ...p, ...rel(p, 0, 275), d: 1150 }), { door: false }) && !R.windows.some((v) => meet(rectOf(p), v.dir === 'x' ? [v.from, v.at - 90, v.to, v.at + 90] : [v.at - 90, v.from, v.at + 90, v.to]))) && R.open(T.map(rectOf))) { for (const p of T) R.add('wardrobe', p, { h: 2400, doors: Math.max(1, Math.round(w / 450)) }); towers = true; break; }
    R.items.push(...tables);
  }
  const cupboard = () => { for (const w of [main ? 2700 : 2100, 2100, 1800, 1500, 1200, 900]) { const p = closet(w); if (p) return R.add('wardrobe', p, { h: 2400, doors: Math.max(2, Math.round(w / 450)) }); } return null; };
  if (!towers && !cupboard()) { const tables = R.items.filter((i) => i.type === 'bedside'); R.items = R.items.filter((i) => i.type !== 'bedside'); cupboard(); for (const p of tables) if (R.fits(p, { gap: -5 })) R.items.push(p); } // a wardrobe matters more than a bedside table
  if ((theme >= 3 || !main) && R.room.area > 7.5) desk(R, 1200);
  fill(R);
}

/** Built-in cupboards run on to the corner or the next piece, so no narrow gap is left beside them. */
function fill(R) {
  for (const i of R.items.filter((q) => q.type === 'wardrobe' || q.type === 'larder')) for (const side of [1, -1]) {
    const rest = R.items; for (let k = 600; k >= 20; k -= 20) {
      const p = { ...i, ...rel(i, (side * k) / 2, 0), w: i.w + k }, r = rectOf(p), front = rectOf({ ...p, ...rel(p, 0, 275), d: p.d + 550 }); R.items = rest.filter((q) => q !== i);
      const flat = p.turn % 180 === 0, e = R.edges.find((q) => q.dir === (flat ? 'x' : 'y') && Math.abs((flat ? r[q.out > 0 ? 3 : 1] : r[q.out > 0 ? 2 : 0]) - q.at) < 30 && q.from <= (flat ? r[0] : r[1]) + 2 && q.to >= (flat ? r[2] : r[3]) - 2);
      const ok = e && !R.isWindow(e, flat ? r[0] : r[1], flat ? r[2] : r[3]) && !R.isOpen(e, flat ? r[0] : r[1], flat ? r[2] : r[3]) && R.free(r) && R.free(front, { door: false, lace: false }) && R.open([r]); R.items = rest;
      if (ok) { Object.assign(i, { x: Math.round(p.x), y: Math.round(p.y), w: p.w, doors: Math.max(i.doors, Math.round(p.w / 480)) }); break; }
    }
  }
}

function kitchen(R, theme) {
  const run = (len, opt, sc) => R.best(len, 600, opt, (p) => (R.isOpen(p.edge, p.from, p.to) ? -1e9 : sc(p)));
  if (R.same('fridge', 'counter', 'washer')) { extra(R, theme); return; }
  const baths = R.doors.filter((o) => { const r = R.flat.rooms.find((q) => q.id === (o.a === R.room.id ? o.b : o.a)); return r && r.kind === 'bath'; }), near = (p) => (baths.some((o) => meet(rectOf(p), rectOfDoor(o), 750)) ? 400 : 0); // a fridge does not stand beside a bathroom door
  const cold = R.must(() => R.best(680, 680, { front: 500 }, (p) => (p.window ? -1e9 : -near(p) -p.slack + R.windowDistance(p) / 15 - R.doorDistance(p) / 40)));
  if (cold) R.add('fridge', cold, { h: 1850 });
  const top = Math.max(...R.edges.map((e) => e.to - e.from));
  const first = R.must(() => { for (let len = Math.min(4200, Math.floor(top / 50) * 50); len >= 1200; len -= 100) { const p = run(len, { front: 700, step: 25 }, (q) => -q.slack - (q.window ? 30 : 0)); if (p) return p; } return null; });
  if (first) {
    R.add('counter', first, { h: 900, hob: true, sink: !0, upper: !first.window });
    for (let len = 2600; len >= 700; len -= 100) {
      const p = run(len, { front: 500, step: 25 }, (q) => { const touch = meet(rectOf(q), rectOf(first), 15); return touch && q.edge.dir !== first.edge.dir ? 100 - q.slack : -1e9; });
      if (p) { R.add('counter', p, { h: 900, upper: !p.window, corner: true }); break; }
    }
  }
  const washer = R.flat.rooms.some((r) => r.kind === 'yard') ? null : R.best(620, 620, { front: 400 }, (p) => -p.slack / 3 - R.windowDistance(p) / 10 - (p.window ? 5 : 0));
  if (washer) R.add('washer', washer, { h: 860 });
}

/** What makes the four kitchens differ while the pipes stay: open shelves, an island or breakfast bar, or a wall of tall cupboards. */
function extra(R, theme) {
  const first = R.items.find((i) => i.type === 'counter' && i.sink); if (!first) return;
  if (theme === 2) for (const i of R.items) if (i.type === 'counter' && i.upper) { i.upper = false; i.shelf = true; }
  const plain = (p) => !p.window && !R.isOpen(p.edge, p.from, p.to), away = (p) => ((p.turn + 180) % 360 === first.turn ? 600 : 0) - p.slack / 4;
  if (theme === 3) {
    for (const [w, d] of [[1600, 750], [1200, 650]]) {
      const c = rel(first, 0, 300 + 1000 + d / 2), p = { ...c, w, d, turn: (first.turn + 180) % 360 };
      const pad = rectOf({ ...p, w: w + 700, d: d + 1300 }); if (R.holds(pad) && R.free(rectOf(p), { gap: 600 }) && R.open([pad])) { R.add('island', p, { h: 900 }); for (const k of [-0.5, 0.5]) R.add('stool', { ...rel(p, k * 700, -d / 2 - 150), w: 380, d: 380, turn: p.turn }, { h: 660 }); return; }
    }
    for (const w of [1500, 1200, 900]) { const p = R.best(w, 450, { front: 800 }, (q) => (plain(q) ? away(q) - R.windowDistance(q) / 10 : -1e9)); if (p) { R.add('bar', p, { h: 1000 }); return; } }
  }
  if (theme === 4) for (const w of [1800, 1500, 1200, 900, 600]) { const p = R.best(w, 560, { front: 1000 }, (q) => (plain(q) ? away(q) : -1e9)); if (p) { R.add('larder', p, { h: 2400, doors: Math.max(1, Math.round(w / 450)) }); fill(R); return; } }
}

function bath(R) {
  if (R.same('wc', 'shower', 'vanity')) return;
  const wc = R.must(() => R.best(400, 680, { front: 450 }, (p) => (R.isOpen(p.edge, p.from, p.to) ? -1e9 : -R.windowDistance(p) / 30 + R.doorDistance(p) / 60 - Math.abs(p.slack - 220) / 12))); if (wc) R.add('wc', wc, { h: 780 });
  // the shower takes the end furthest from the door
  let wet = null; for (const [w, d] of [[1200, 850], [900, 850], [800, 750]]) { wet = R.best(w, d, {}, (p) => (p.slack > 30 ? -1e9 : R.doorDistance(p))); if (wet) break; }
  if (wet) R.add('shower', wet, { h: 2000 });
  for (const w of [1100, 900, 700, 550]) { const p = R.best(w, 460, { front: 450 }, (q) => (q.window || R.isOpen(q.edge, q.from, q.to) ? -1e9 : -R.doorDistance(q) / 20 - q.slack / 40)); if (p) { R.add('vanity', p, { h: 850 }); break; } }
}

const nothing = () => {};
const MAKE = {
  living, kitchen, bath: (R) => bath(R), main: (R, t) => bedroom(R, t, true), bedroom: (R, t) => bedroom(R, t, false),
  study: (R) => { desk(R, 1400); const p = R.best(900, 320, { front: 500 }, (q) => (q.window ? -1e9 : -q.slack)); if (p) R.add('shelf', p, { h: 2000 }); },
  yard: (R) => { const p = R.best(620, 620, { front: 300 }, (q) => -q.slack); if (p) R.add('washer', p, { h: 860 }); },
  shelter: (R) => { const p = R.best(Math.min(1500, clearWidth(R.rects) - 50), 380, { front: 300 }, (q) => q.w - q.slack); if (p) R.add('shelf', p, { h: 2000 }); },
  store: nothing, hall: nothing, balcony: (R) => { const p = R.best(400, 400, {}, (q) => -q.slack); if (p) R.add('plant', p, { h: 1200 }); }, unsure: nothing,
};

/** Furnish the whole flat. theme 1 to 4 follows the four themes on the site: open living, feature wall, dining room, library wall. */
export function furnish(flat, theme = 1) {
  if (flat.openings.some((o) => !o.gap)) buildWalls(flat); // doorways need their depth before furniture goes in
  const key = JSON.stringify([flat.rooms.map((r) => [r.id, r.kind, r.rects, ...(r.bends ? [r.bends] : [])]), flat.openings, flat.windows]); if (kept.key !== key) kept = { key, all: [] };
  while (kept.all.length < theme) kept.all.push(layout(flat, kept.all.length + 1, kept.all)); // each layout looks at the ones before it
  return kept.all[theme - 1].map((i) => ({ ...i }));
}
let kept = { key: '', all: [] };
function layout(flat, theme, older) {
  const items = [], ways = routes(flat), done = [];
  for (const room of flat.rooms) {
    const R = new Room(flat, room, ways.get(room.id), older.map((l) => l.filter((i) => i.room === room.id))); (MAKE[room.kind] || MAKE.unsure)(R, theme); done.push(R);
    if (CURTAINED.includes(room.kind)) for (const w of R.windows) if (w.path) items.push(...hung(room, w)); else if (w.to - w.from > 700) {
      const m = (w.from + w.to) / 2, at = w.at - w.out * LACE / 2; items.push({ type: 'curtain', room: room.id, x: w.dir === 'x' ? m : at, y: w.dir === 'x' ? at : m, w: w.to - w.from + 2 * LACE, d: LACE - 20, h: CEILING, turn: w.dir === 'x' ? (w.out > 0 ? 180 : 0) : w.out > 0 ? 270 : 90, flat: true });
    }
  }
  // no floor for a table beside the sofa and TV: a small one goes in the kitchen, or else in place of the TV
  const table = () => done.some((R) => R.items.some((i) => i.type === 'dining')), of = (k) => done.filter((R) => R.room.kind === k);
  if (!table() && !of('kitchen').some((R) => dining(R, theme, null, 1))) for (const R of of('living')) { const kept = R.items; R.items = []; living(R, theme, true); if (!table()) R.items = kept; }
  return [...done.flatMap((R) => R.items.filter((i) => i.only !== false)), ...items];
}

/** Curtains on a slanted or round window: one for every step of it, with the drapes only at the two ends. */
function hung(room, w) {
  if (long(w.path) <= 700) return []; const last = w.path.length - 2, rail = band(room, w.path, LACE / 2, 0); return steps(w).map(([a, b], i) => {
    const n = outward(room, a, b), [p, q] = rail[i], m = mix(p, q, 0.5); return { type: 'curtain', room: room.id, x: Math.round(m[0]), y: Math.round(m[1]), w: Math.round(far(p, q)), d: LACE - 20, h: CEILING, turn: +((Math.atan2(-n[0], -n[1]) * 180) / Math.PI).toFixed(2), flat: true, ...(last ? { drapes: [...(i ? [] : [p]), ...(i === last ? [q] : [])].map((e) => ((e[0] - m[0]) * -n[1] - (e[1] - m[1]) * -n[0] > 0 ? 1 : -1)) } : {}) };
  });
}

/** Where a person would stand to photograph each room: {room, kind, n, x, y, tx, ty}. */
export function viewpoints(flat, items) {
  const views = [], order = ['living', 'main', 'kitchen', 'bedroom', 'study', 'bath', 'yard', 'balcony'], seen = {}, half = 0.66, rays = 9;
  for (const kind of order) for (const room of flat.rooms.filter((r) => r.kind === kind)) {
    const mine = items.filter((i) => i.room === room.id && !i.flat), all = room.rects, tall = mine.filter((i) => i.h >= 1200).map(rectOf), solid = mine.filter((i) => i.h > 1000).map(rectOf), low = mine.map(rectOf);
    const heroes = mine.filter((i) => ({ living: ['sofa', 'tv', 'library'], kitchen: ['counter', 'island'], bath: ['vanity', 'wc', 'shower'] }[kind] || ['bed', 'desk']).includes(i.type)), suns = flat.windows.filter((w) => w.room === room.id).map((w) => (w.dir === 'x' ? [(w.from + w.to) / 2, w.at] : [w.at, (w.from + w.to) / 2]));
    const see = (x, y, a) => { const c = Math.cos(a), d = Math.sin(a); let k = 100; for (; k < 6000; k += 100) { const px = x + c * k, py = y + d * k; if (!inRects(all, px, py) || inRects(tall, px, py)) break; } return k; };
    const shown = (x, y, a, i) => { const dx = i.x - x, dy = i.y - y, d = Math.hypot(dx, dy); if (d < 700) return 0; const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a), Math.cos(Math.atan2(dy, dx) - a))); return off < half && see(x, y, Math.atan2(dy, dx)) > d - Math.max(i.w, i.d) / 2 - 150 ? 1 : 0; };
    // a TV or a shelf seen along its wall shows nothing: full marks from the front, none from the side
    const facing = (x, y, i) => { if (!['tv', 'library', 'counter'].includes(i.type)) return 1; const f = rel({ x: 0, y: 0, turn: i.turn }, 0, 1), d = Math.hypot(x - i.x, y - i.y) || 1; return Math.max(-0.5, Math.min(1, (((x - i.x) * f.x + (y - i.y) * f.y) / d - 0.2) * 2)); };
    let best = null;
    for (const q of all) for (let x = q[0] + 150; x <= q[2] - 150; x += 250) for (let y = q[1] + 150; y <= q[3] - 150; y += 250) {
      const spot = [x - 150, y - 150, x + 150, y + 150]; if (solid.some((r) => meet(spot, r, 100))) continue; const over = low.some((r) => meet(spot, r)) ? 900 : 0;
      for (let n = 0; n < 16; n++) {
        const a = (n * Math.PI) / 8, reach = Array.from({ length: rays }, (_, i) => see(x, y, a + (i / (rays - 1) - 0.5) * 2 * half)); if (reach[4] < 1200) continue;
        const open = reach.reduce((t, v) => t + v, 0) / rays, tight = Math.min(reach[0], reach[rays - 1]), found = heroes.reduce((t, i, j) => t + shown(x, y, a, i) * facing(x, y, i) * (j ? 700 : 1000), 0), light = suns.some(([wx, wy]) => shown(x, y, a, { x: wx, y: wy, w: 600, d: 600 })) ? 500 : 0;
        const s = open + Math.min(tight, 1600) - reach.filter((v) => v < 1000).length * 350 + found + light - over; if (!best || s > best.s) best = { s, x, y, tx: x + Math.cos(a) * 1000, ty: y + Math.sin(a) * 1000 };
      }
    }
    if (!best) continue;
    seen[kind] = (seen[kind] || 0) + 1; const { x, y, tx, ty } = best; views.push({ room: room.id, kind, n: seen[kind], x, y, tx, ty });
  }
  return views;
}
