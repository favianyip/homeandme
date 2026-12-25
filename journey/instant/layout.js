// Home & Me instant design: walls for the 3D model, and a furniture plan for every room.
// Pure functions in millimetres. Input: a flat in the "hnm-flat-v1" form (read-plan.js).
// Every piece is { type, room, x, y, w, d, h, turn, ... }: x,y is the centre on the floor, w runs along the wall,
// d comes out from it, and turn (0, 90, 180, 270) is the way its front looks: 0 = +y, 90 = +x, 180 = -y, 270 = -x.
import { edgesOf, clearWidth } from './read-plan.js';

export const CEILING = 2600, DOOR = 2100, SKIN = 110;

const inRects = (rects, x, y) => rects.some((q) => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]);
const meet = (a, b, gap = 0) => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;
const uniq = (l) => [...new Set(l)].sort((a, b) => a - b);

/* ---------- walls ---------- */

/** Solid boxes [x0,y0,x1,y1,z0,z1,kind] for walls, the part above doors, and the wall under and over windows. */
export function buildWalls(flat) {
  const all = flat.rooms.flatMap((r) => r.rects), xs = [], ys = [];
  for (const q of all) { xs.push(q[0] - SKIN, q[0], q[2], q[2] + SKIN); ys.push(q[1] - SKIN, q[1], q[3], q[3] + SKIN); }
  const cuts = [], heads = [];
  const inside = (x, y) => inRects(all, x, y);
  for (const o of flat.openings) {
    const m = (o.from + o.to) / 2, at = (t) => (o.dir === 'x' ? inside(m, t) : inside(t, m));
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
    const a = w.at - (w.out < 0 ? 420 : 4), b = w.at + (w.out < 0 ? 4 : 420), box = w.dir === 'x' ? [w.from, a, w.to, b] : [a, w.from, b, w.to];
    const small = w.to - w.from < 900 || (flat.rooms.find((r) => r.id === w.room) || {}).kind === 'bath';
    cuts.push({ kind: 'window', box, w, sill: small ? 1400 : 900, head: small ? 2100 : 2350 });
    w.sill = small ? 1400 : 900; w.head = small ? 2100 : 2350;
    if (w.dir === 'x') xs.push(w.from, w.to); else ys.push(w.from, w.to);
  }
  const X = uniq(xs.map(Math.round)), Y = uniq(ys.map(Math.round)), nx = X.length - 1, ny = Y.length - 1, cell = [];
  const near = all.map((q) => [q[0] - SKIN, q[1] - SKIN, q[2] + SKIN, q[3] + SKIN]);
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
    if (!cut) spans.full.push(box); else if (cut.kind === 'door') spans.over.push(box); else spans.win.push([box, cut]);
  }
  const boxes = heads.map((q) => [...q, DOOR, CEILING, 'over']);
  for (const q of join(spans.full)) boxes.push([...q, 0, CEILING, 'wall']);
  for (const q of join(spans.over)) boxes.push([...q, DOOR, CEILING, 'over']);
  for (const q of touching(flat)) boxes.push([...q, 0, CEILING, 'wall']);
  const byCut = new Map(); for (const [b, c] of spans.win) { if (!byCut.has(c)) byCut.set(c, []); byCut.get(c).push(b); }
  for (const [c, list] of byCut) for (const q of join(list)) { boxes.push([...q, 0, c.sill, 'sill'], [...q, c.head, CEILING, 'over']); const w = c.w; w.depth = Math.max(w.depth || 0, w.dir === 'x' ? q[3] - q[1] : q[2] - q[0]); }
  return boxes;
}
/** Where two rooms touch without a wall on the plan, a thin one is put in, except at doors and open sides. */
function touching(flat) {
  const list = flat.rooms.map((r) => edgesOf(r.rects)), out = [];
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

/** One room being furnished: knows its floor, its doors and what already stands in it. */
class Room {
  constructor(flat, room) {
    this.flat = flat; this.room = room; this.rects = room.rects; this.items = []; this.keep = [];
    this.edges = edgesOf(room.rects); this.windows = flat.windows.filter((w) => w.room === room.id);
    this.doors = flat.openings.filter((o) => o.a === room.id || o.b === room.id);
    for (const o of this.doors) {
      const wide = o.wide || o.to - o.from > 1500, reach = wide ? 650 : 850, g = o.gap || [o.at, o.at];
      this.keep.push(o.dir === 'x' ? [o.from - 40, g[0] - reach, o.to + 40, g[1] + reach] : [g[0] - reach, o.from - 40, g[1] + reach, o.to + 40]);
    }
    const b = [Math.min(...this.rects.map((q) => q[0])), Math.min(...this.rects.map((q) => q[1])), Math.max(...this.rects.map((q) => q[2])), Math.max(...this.rects.map((q) => q[3]))];
    this.box = b;
  }
  holds(r) {
    let a = 0; for (const q of this.rects) a += Math.max(0, Math.min(q[2], r[2]) - Math.max(q[0], r[0])) * Math.max(0, Math.min(q[3], r[3]) - Math.max(q[1], r[1]));
    return a >= (r[2] - r[0]) * (r[3] - r[1]) - 400;
  }
  free(r, { door = true, gap = 0 } = {}) { return this.holds(r) && !this.items.some((i) => !i.flat && meet(r, rectOf(i), gap)) && !(door && this.keep.some((k) => meet(r, k))); }
  isWindow(e, from, to) { return this.windows.some((w) => w.dir === e.dir && Math.abs(w.at - e.at) < 80 && Math.min(w.to, to) - Math.max(w.from, from) > 100); }
  isOpen(e, from, to) { return this.doors.some((o) => o.dir === e.dir && Math.abs(((o.gap || [o.at, o.at])[e.out > 0 ? 0 : 1]) - e.at) < 260 && Math.min(o.to, to) - Math.max(o.from, from) > 60); }
  /** Every place a w x d piece can stand with its back to a wall; front = floor to leave clear before it. */
  *along(w, d, { front = 0, step = 50, off = 0 } = {}) {
    for (const e of this.edges) {
      if (e.to - e.from < w) continue;
      const ends = []; for (let t = e.from + w / 2; t <= e.to - w / 2 + 0.5; t += step) ends.push(t); ends.push(e.to - w / 2, (e.from + e.to) / 2);
      for (const t of ends) {
        const n = -e.out, c = e.at + n * (off + d / 2), turn = e.dir === 'x' ? (n > 0 ? 0 : 180) : n > 0 ? 90 : 270;
        const p = { x: e.dir === 'x' ? t : c, y: e.dir === 'x' ? c : t, w, d, turn }, r = rectOf(p);
        const f = r.slice(); if (front) { if (turn === 0) f[3] += front; if (turn === 180) f[1] -= front; if (turn === 90) f[2] += front; if (turn === 270) f[0] -= front; }
        if (!this.free(r) || (front && !this.free(f, { door: false }))) continue;
        yield { ...p, edge: e, from: t - w / 2, to: t + w / 2, window: this.isWindow(e, t - w / 2, t + w / 2), slack: Math.min(t - w / 2 - e.from, e.to - t - w / 2), centre: Math.abs(t - (e.from + e.to) / 2) };
      }
    }
  }
  best(w, d, opt, score) { let b = null, bs = -1e9; for (const p of this.along(w, d, opt)) { const s = score(p); if (s > bs) { bs = s; b = p; } } return bs > -1e8 ? b : null; }
  add(type, p, more = {}) { const { x, y, w, d, turn } = p; const it = { type, room: this.room.id, x: Math.round(x), y: Math.round(y), w: Math.round(w), d: Math.round(d), h: 800, turn, ...more }; this.items.push(it); return it; }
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

function living(R, theme) {
  const list = largestRect(R.rects), sun = (r) => R.windows.filter((w) => (w.dir === 'x' ? Math.min(Math.abs(r[1] - w.at), Math.abs(r[3] - w.at)) < 60 && Math.min(r[2], w.to) - Math.max(r[0], w.from) > 700 : Math.min(Math.abs(r[0] - w.at), Math.abs(r[2] - w.at)) < 60 && Math.min(r[3], w.to) - Math.max(r[1], w.from) > 700)).length;
  const zone = (list.filter((q) => Math.min(q.r[2] - q.r[0], q.r[3] - q.r[1]) >= 2300).sort((a, b) => (sun(b.r) ? 1.8 : 1) * Math.min(b.s, 2.2e7) - (sun(a.r) ? 1.8 : 1) * Math.min(a.s, 2.2e7))[0] || list[0]).r;
  const inZone = (p) => p.x > zone[0] && p.x < zone[2] && p.y > zone[1] && p.y < zone[3];
  // TV and sofa face each other across the zone; theme 2 swaps the two walls
  let pair = null;
  for (const wide of [2400, 2000, 1700, 1400]) {
    for (const t of R.along(wide, 420)) {
      if (t.window || !inZone(t)) continue;
      const s = t.turn % 180 === 0 ? zone[3] - zone[1] : zone[2] - zone[0];
      const sofaW = theme === 3 ? 1900 : s > 3300 && wide > 1900 ? 2300 : 2000, sofaD = 920;
      const far = Math.min(s, 4100), gapBack = s - far, c = rel(t, 0, -210 + far - sofaD / 2), sofa = { x: c.x, y: c.y, w: sofaW, d: sofaD, turn: (t.turn + 180) % 360 };
      if (far < 2350 || !R.free(rectOf(sofa)) || meet(rectOf(sofa), rectOf(t), 900)) continue;
      const flip = t.turn === 0 || t.turn === 90 ? 1 : -1;
      const sc = wide / 100 - t.centre / 300 - Math.abs(far - 3300) / 300 - Math.max(0, R.windowDistance(t) - 2200) / 400 - gapBack / 400 + (theme === 2 || theme === 4 ? -flip : flip) * 5;
      if (!pair || sc > pair.sc) pair = { sc, t, sofa, far, back: gapBack < 120 };
    }
    if (pair) break;
  }
  if (pair) {
    const { t, sofa } = pair, mid = pair.far - 420 - sofa.d;
    if (theme === 2) R.add('feature-wall', { ...rel(t, 0, -210 + 30), w: Math.min(t.edge.to - t.edge.from, t.w + 900), d: 60, turn: t.turn }, { h: CEILING, flat: true });
    if (theme === 4) R.add('library', { ...rel(t, 0, -210 + 175), w: t.w, d: 350, turn: t.turn }, { h: 2400, tv: true });
    else R.add('tv', t, { h: theme === 2 ? 300 : 420, float: true, feature: theme === 2 });
    R.add('sofa', sofa, { h: 800, curved: theme === 2 });
    const rug = rel(sofa, 0, sofa.d / 2 + mid / 2 - 200); R.add('rug', { ...rug, w: sofa.w + 300, d: Math.min(1700, mid + 500), turn: sofa.turn }, { h: 12, flat: true, round: theme === 2 });
    if (mid > 1150) R.add('coffee', { ...rel(sofa, 0, sofa.d / 2 + 380 + 280), w: theme === 2 ? 800 : 1050, d: theme === 2 ? 800 : 560, turn: sofa.turn }, { h: 360, round: theme === 2 });
    for (const side of [1, -1]) {
      const c = rel(sofa, side * (sofa.w / 2 + 230), -sofa.d / 2 + 230), p = { ...c, w: 400, d: 400, turn: sofa.turn };
      if (R.free(rectOf(p), { gap: -5 })) { R.add(side > 0 ? 'side-lamp' : 'plant', p, { h: side > 0 ? 1550 : 1300 }); }
    }
    if (theme <= 2) for (const side of [1, -1]) {
      const c = rel(sofa, side * (sofa.w / 2 + 330), sofa.d / 2 + 600), p = { ...c, w: 720, d: 720, turn: (sofa.turn + (side > 0 ? 270 : 90)) % 360 };
      if (R.free(rectOf(p), { gap: 60 })) { R.add('armchair', p, { h: 760 }); if (theme === 1) break; }
    }
    if (theme !== 2) R.add('art', { ...rel(sofa, 0, -sofa.d / 2 + 20), w: 1200, d: 30, turn: sofa.turn }, { h: 800, z: 1250, flat: true, only: pair.back });
  }
  dining(R, theme, pair);
  const front = R.doors.find((o) => o.a === 'out' || o.b === 'out');
  if (front) {
    const m = (front.from + front.to) / 2, at = front.dir === 'x' ? [m, front.at] : [front.at, m];
    for (const w of [1200, 900, 700]) { const p = R.best(w, 350, { front: 700 }, (q) => (q.window || Math.hypot(q.x - at[0], q.y - at[1]) > 2900 ? -1e9 : -Math.hypot(q.x - at[0], q.y - at[1]))); if (p) { R.add('shoe', p, { h: 2300 }); break; } }
  }
  if (theme === 4) desk(R, 1500); else if (R.room.area > 34) desk(R, 1300);
  R.zone = zone;
}

function dining(R, theme, pair) {
  const seats = theme === 3 || R.room.area > 30 ? 6 : R.room.area > 15 ? 4 : 2, links = R.doors.filter((o) => { const id = o.a === R.room.id ? o.b : o.a, n = R.flat.rooms.find((r) => r.id === id); return n && n.kind === 'kitchen'; });
  const goal = links.length ? (o) => [o.dir === 'x' ? (o.from + o.to) / 2 : o.at, o.dir === 'x' ? o.at : (o.from + o.to) / 2] : null, aim = goal ? goal(links[0]) : null;
  for (const n of uniq([seats, 4, 2]).reverse().filter((v) => v <= seats)) {
    const len = n === 6 ? 1700 : n === 4 ? 1300 : 750, dep = n === 2 ? 700 : 820; let best = null;
    for (const turn of [0, 90]) for (let x = R.box[0] + 300; x < R.box[2]; x += 100) for (let y = R.box[1] + 300; y < R.box[3]; y += 100) {
      const p = { x, y, w: len, d: dep + (n === 2 ? 0 : 1000), turn }, two = n === 2 ? { x, y, w: len + 900, d: dep, turn } : p, r = rectOf(two); if (!R.free(r, { gap: 120 })) continue;
      const wall = Math.min(...[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => { for (let k = 0; k < 1500; k += 100) if (!R.holds([x + a * ((r[2] - r[0]) / 2 + k) - 5, y + b * ((r[3] - r[1]) / 2 + k) - 5, x + a * ((r[2] - r[0]) / 2 + k) + 5, y + b * ((r[3] - r[1]) / 2 + k) + 5])) return k; return 1500; }));
      const s = -(aim ? Math.hypot(aim[0] - x, aim[1] - y) : 0) - Math.abs(wall - 250) * 0.8 - (pair ? Math.max(0, 2600 - Math.hypot(pair.sofa.x - x, pair.sofa.y - y)) * 0.6 : 0);
      if (!best || s > best.s) best = { s, p: { x, y, w: len, d: dep, turn }, r };
    }
    if (!best) continue;
    const t = R.add('dining', best.p, { h: 750, seats: n, round: n === 2 || (theme === 2 && n === 4) });
    const chair = (right, fwd, face) => R.add('chair', { ...rel(t, right, fwd), w: 460, d: 500, turn: (t.turn + face) % 360 }, { h: 800 });
    if (n === 2) { chair(-len / 2 - 150, 0, 90); chair(len / 2 + 150, 0, 270); }
    else { const k = n / 2; for (let i = 0; i < k; i++) { const at = (i - (k - 1) / 2) * (len / k); chair(at, -dep / 2 - 120, 0); if (theme !== 3) chair(at, dep / 2 + 120, 180); } if (theme === 3) R.add('bench', { ...rel(t, 0, dep / 2 + 160), w: len - 100, d: 380, turn: t.turn }, { h: 450 }); }
    R.add('pendant', { x: t.x, y: t.y, w: theme === 2 ? 700 : n === 6 ? 1100 : 450, d: 300, turn: t.turn }, { h: 300, z: 1550, flat: true, long: n === 6 && theme !== 2 });
    return;
  }
}

function desk(R, w) {
  for (const len of [w, 1100, 900]) { const p = R.best(len, 550, { front: 750 }, (q) => (R.windowDistance(q) > 5200 ? -1e9 : -R.windowDistance(q) / 10 - q.slack / 6 + R.doorDistance(q) / 20 - (q.window ? 40 : 0))); if (p) { R.add('desk', p, { h: 740 }); R.add('chair', { ...rel(p, 0, 420), w: 460, d: 500, turn: (p.turn + 180) % 360 }, { h: 800 }); return p; } }
  return null;
}

function bedroom(R, theme, main) {
  const sizes = main ? [[1800, 2050], [1520, 2050], [1070, 2000]] : R.room.area > 8 ? [[1520, 2050], [1070, 2000], [920, 1980]] : [[1070, 2000], [920, 1980]];
  let bed = null;
  for (const [w, d] of sizes) {
    bed = R.best(w, d, { front: 550 }, (p) => {
      if (R.isOpen(p.edge, p.from, p.to)) return -1e9;
      const sides = p.slack < 60 && w < 1400 ? 1 : Math.min(p.slack, 500) / 250, wantWindow = theme === 2 ? 2.5 : -4;
      return sides * 3 + (p.window ? wantWindow : 0) - p.centre / 900 + R.doorDistance(p) / 1500;
    });
    if (bed) break;
  }
  if (bed) {
    R.add('bed', bed, { h: 1050, platform: theme === 3, double: bed.w > 1300 });
    if (bed.w > 1300) for (const side of [1, -1]) { const c = rel(bed, side * (bed.w / 2 + 230), -bed.d / 2 + 210), p = { ...c, w: 420, d: 400, turn: bed.turn }; if (R.free(rectOf(p), { gap: -5 })) R.add('bedside', p, { h: 480 }); }
    if (theme === 2 || theme === 4) R.add('head-wall', { ...rel(bed, 0, -bed.d / 2 + 15), w: Math.min(bed.edge.to - bed.edge.from, bed.w + 1100), d: 30, turn: bed.turn }, { h: bed.window ? 900 : 1300, flat: true });
    if (bed.w > 1300 && main) R.add('rug', { ...rel(bed, 0, bed.d / 2 - 350), w: bed.w + 900, d: 1500, turn: bed.turn }, { h: 10, flat: true });
  }
  for (const w of [main ? 2700 : 2100, 2100, 1800, 1500, 1200, 900]) {
    const p = R.best(w, 600, { front: 550 }, (q) => (q.window || R.isOpen(q.edge, q.from, q.to) ? -1e9 : -q.slack / 4 + (q.edge === (bed && bed.edge) ? -50 : 0) + R.windowDistance(q) / 60));
    if (p) { R.add('wardrobe', p, { h: 2400, doors: Math.max(2, Math.round(w / 450)) }); break; }
  }
  if ((theme >= 3 || !main) && R.room.area > 7.5) desk(R, 1200);
}

function kitchen(R, theme) {
  const run = (len, opt, sc) => R.best(len, 600, opt, (p) => (R.isOpen(p.edge, p.from, p.to) ? -1e9 : sc(p)));
  const cold = R.best(680, 680, { front: 500 }, (p) => (p.window ? -1e9 : -p.slack + R.windowDistance(p) / 15 - R.doorDistance(p) / 40));
  if (cold) R.add('fridge', cold, { h: 1850 });
  let first = null; const top = Math.max(...R.edges.map((e) => e.to - e.from));
  for (let len = Math.min(4200, Math.floor(top / 50) * 50); len >= 1200 && !first; len -= 100) first = run(len, { front: 700, step: 25 }, (p) => -p.slack - (p.window ? 30 : 0));
  if (first) {
    R.add('counter', first, { h: 900, hob: true, sink: !0, upper: !first.window });
    for (let len = 2600; len >= 700; len -= 100) {
      const p = run(len, { front: 500, step: 25 }, (q) => { const touch = meet(rectOf(q), rectOf(first), 15); return touch && q.edge.dir !== first.edge.dir ? 100 - q.slack : -1e9; });
      if (p) { R.add('counter', p, { h: 900, upper: !p.window && theme !== 2, shelf: theme === 2 && !p.window, corner: true }); break; }
    }
    if (theme === 3) for (const [w, d] of [[1600, 750], [1200, 650]]) {
      const c = rel(first, 0, 300 + 1000 + d / 2), p = { ...c, w, d, turn: (first.turn + 180) % 360 };
      const pad = rectOf({ ...p, w: w + 700, d: d + 1300 }); if (R.holds(pad) && R.free(rectOf(p), { gap: 600 })) { R.add('island', p, { h: 900 }); for (const k of [-0.5, 0.5]) R.add('stool', { ...rel(p, k * 700, -d / 2 - 150), w: 380, d: 380, turn: p.turn }, { h: 660 }); break; }
    }
  }
  const washer = R.flat.rooms.some((r) => r.kind === 'yard') ? null : R.best(620, 620, { front: 400 }, (p) => -p.slack / 3 - R.windowDistance(p) / 10 - (p.window ? 5 : 0));
  if (washer) R.add('washer', washer, { h: 860 });
}

function bath(R) {
  const wc = R.best(400, 680, { front: 450 }, (p) => (R.isOpen(p.edge, p.from, p.to) ? -1e9 : -R.windowDistance(p) / 30 + R.doorDistance(p) / 60 - Math.abs(p.slack - 220) / 12)); if (wc) R.add('wc', wc, { h: 780 });
  // the shower takes the end furthest from the door
  let wet = null; for (const [w, d] of [[1200, 850], [900, 850], [800, 750]]) { wet = R.best(w, d, {}, (p) => (p.slack > 30 ? -1e9 : R.doorDistance(p))); if (wet) break; }
  if (wet) R.add('shower', wet, { h: 2000 });
  for (const w of [1100, 900, 700, 550]) { const p = R.best(w, 460, { front: 450 }, (q) => (q.window || R.isOpen(q.edge, q.from, q.to) ? -1e9 : -R.doorDistance(q) / 20 - q.slack / 40)); if (p) { R.add('vanity', p, { h: 850 }); break; } }
}

const MAKE = {
  living, kitchen, bath: (R) => bath(R), main: (R, t) => bedroom(R, t, true), bedroom: (R, t) => bedroom(R, t, false),
  study: (R) => { desk(R, 1400); const p = R.best(900, 320, { front: 500 }, (q) => (q.window ? -1e9 : -q.slack)); if (p) R.add('shelf', p, { h: 2000 }); },
  yard: (R) => { const p = R.best(620, 620, { front: 300 }, (q) => -q.slack); if (p) R.add('washer', p, { h: 860 }); },
  shelter: (R) => { const p = R.best(Math.min(1500, clearWidth(R.rects) - 50), 380, { front: 300 }, (q) => q.w - q.slack); if (p) R.add('shelf', p, { h: 2000 }); },
  store: () => {}, hall: () => {}, balcony: (R) => { const p = R.best(400, 400, {}, (q) => -q.slack); if (p) R.add('plant', p, { h: 1200 }); }, unsure: () => {},
};

/** Furnish the whole flat. theme 1 to 4 follows the four themes on the site: open living, feature wall, dining room, library wall. */
export function furnish(flat, theme = 1) {
  const items = [];
  for (const room of flat.rooms) {
    const R = new Room(flat, room); (MAKE[room.kind] || MAKE.unsure)(R, theme);
    items.push(...R.items.filter((i) => i.only !== false));
    if (room.kind !== 'bath' && room.kind !== 'shelter' && room.kind !== 'store') for (const w of R.windows) if (w.to - w.from > 700 && room.kind !== 'kitchen' && room.kind !== 'yard') {
      const m = (w.from + w.to) / 2, at = w.at - w.out * 60; items.push({ type: 'curtain', room: room.id, x: w.dir === 'x' ? m : at, y: w.dir === 'x' ? at : m, w: w.to - w.from + 260, d: 110, h: 2450, turn: w.dir === 'x' ? (w.out > 0 ? 180 : 0) : w.out > 0 ? 270 : 90, flat: true, blind: theme === 3 && room.kind !== 'living' });
    }
  }
  return items;
}

/** Where a person would stand to photograph each room: {room, kind, n, x, y, tx, ty}. */
export function viewpoints(flat, items) {
  const views = [], order = ['living', 'main', 'kitchen', 'bedroom', 'study', 'bath', 'yard', 'balcony'], seen = {}, half = 0.66, rays = 9;
  for (const kind of order) for (const room of flat.rooms.filter((r) => r.kind === kind)) {
    const mine = items.filter((i) => i.room === room.id && !i.flat), all = room.rects, tall = mine.filter((i) => i.h >= 1200).map(rectOf), solid = mine.filter((i) => i.h > 1000).map(rectOf), low = mine.map(rectOf);
    const heroes = mine.filter((i) => ({ living: ['sofa', 'tv', 'library'], kitchen: ['counter', 'island'], bath: ['vanity', 'wc', 'shower'] }[kind] || ['bed', 'desk']).includes(i.type)), suns = flat.windows.filter((w) => w.room === room.id).map((w) => (w.dir === 'x' ? [(w.from + w.to) / 2, w.at] : [w.at, (w.from + w.to) / 2]));
    const see = (x, y, a) => { const c = Math.cos(a), d = Math.sin(a); let k = 100; for (; k < 6000; k += 100) { const px = x + c * k, py = y + d * k; if (!inRects(all, px, py) || inRects(tall, px, py)) break; } return k; };
    const shown = (x, y, a, i) => { const dx = i.x - x, dy = i.y - y, d = Math.hypot(dx, dy); if (d < 700) return 0; const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a), Math.cos(Math.atan2(dy, dx) - a))); return off < half && see(x, y, Math.atan2(dy, dx)) > d - Math.max(i.w, i.d) / 2 - 150 ? 1 : 0; };
    let best = null;
    for (const q of all) for (let x = q[0] + 150; x <= q[2] - 150; x += 250) for (let y = q[1] + 150; y <= q[3] - 150; y += 250) {
      const spot = [x - 150, y - 150, x + 150, y + 150]; if (solid.some((r) => meet(spot, r, 100))) continue; const over = low.some((r) => meet(spot, r)) ? 900 : 0;
      for (let n = 0; n < 16; n++) {
        const a = (n * Math.PI) / 8, reach = Array.from({ length: rays }, (_, i) => see(x, y, a + (i / (rays - 1) - 0.5) * 2 * half)); if (reach[4] < 1200) continue;
        const open = reach.reduce((t, v) => t + v, 0) / rays, tight = Math.min(reach[0], reach[rays - 1]), found = heroes.reduce((t, i, j) => t + shown(x, y, a, i) * (j ? 700 : 1000), 0), light = suns.some(([wx, wy]) => shown(x, y, a, { x: wx, y: wy, w: 600, d: 600 })) ? 500 : 0;
        const s = open + Math.min(tight, 1600) - reach.filter((v) => v < 1000).length * 350 + found + light - over; if (!best || s > best.s) best = { s, x, y, tx: x + Math.cos(a) * 1000, ty: y + Math.sin(a) * 1000 };
      }
    }
    if (!best) continue;
    seen[kind] = (seen[kind] || 0) + 1; const { x, y, tx, ty } = best; views.push({ room: room.id, kind, n: seen[kind], x, y, tx, ty });
  }
  return views;
}
