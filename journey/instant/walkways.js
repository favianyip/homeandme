// Home & Me instant design: the way from the main door to every room, and how wide it is once the flat is furnished.
// Pure functions in millimetres on a "hnm-flat-v1" flat. The width at a spot is the biggest circle that fits there, clear
// of walls and of every standing piece (chairs and plants too). A walkway is as wide as its narrowest spot.
import { onFloor, outward, wallEdges, wallLines } from './bends.js';
import { boxAround, far, nearest } from './shapes.js';

/** The least a walkway may be, and what to aim for where there is room. */
export const CLEAR = 900, AIM = 1000;

const STEP = 50, PRIVATE = ['main', 'bedroom', 'study', 'bath'];
const away = (q, x, y) => { const a = x < q[0] ? q[0] - x : x > q[2] ? x - q[2] : 0, b = y < q[1] ? q[1] - y : y > q[3] ? y - q[3] : 0; return Math.sqrt(a * a + b * b); };
const boxOf = (p) => { const s = p.turn % 180 === 0, w = (s ? p.w : p.d) / 2, d = (s ? p.d : p.w) / 2; return [p.x - w, p.y - d, p.x + w, p.y + d]; };

/** The floor between the TV and the sofa. People watching should not have others walking through. */
export function watching(items) {
  const tv = items.find((i) => i.type === 'tv') || items.find((i) => i.type === 'library' && i.tv), sofa = items.find((i) => i.type === 'sofa' && tv && i.room === tv.room); if (!sofa) return null;
  const a = boxOf(tv), b = boxOf(sofa), k = tv.turn % 180 === 0 ? 0 : 1, q = [0, 0, 0, 0], n = 1 - k;
  q[k] = Math.max(a[k], b[k]); q[k + 2] = Math.min(a[k + 2], b[k + 2]); q[n] = Math.min(a[n + 2], b[n + 2]); q[n + 2] = Math.max(a[n], b[n]); return q;
}

/** The order people walk in: for each room, the door they come in by and the doors they go on through. */
export function routes(flat) {
  const doorsOf = (id) => flat.openings.filter((o) => o.a === id || o.b === id), kind = (id) => (flat.rooms.find((r) => r.id === id) || {}).kind;
  const main = flat.openings.filter((o) => o.a === 'out' || o.b === 'out').sort((p, q) => rank(q) - rank(p))[0], home = flat.rooms.find((r) => r.kind === 'living') || flat.rooms[0], ways = new Map();
  function rank(o) { return { living: 2, hall: 1 }[kind(o.a === 'out' ? o.b : o.a)] || 0; }
  const first = main ? (main.a === 'out' ? main.b : main.a) : home && home.id, line = [], up = new Map(); if (!first) return ways;
  const enter = (id, by) => { ways.set(id, { by, on: [] }); line.push(id); }; enter(first, main || doorsOf(first)[0]);
  while (line.length) { const id = line.shift(), here = ways.get(id); for (const o of doorsOf(id)) { const to = o.a === id ? o.b : o.a; if (o === here.by && main) continue; if (to === 'out' || ways.has(to) || !kind(to)) continue; here.on.push({ door: o, to, quiet: false }); up.set(to, id); enter(to, o); } }
  for (const r of flat.rooms) if (PRIVATE.includes(r.kind)) for (let id = r.id; up.has(id); id = up.get(id)) ways.get(up.get(id)).on.find((w) => w.to === id).quiet = true;
  return ways;
}

/** One room's open floor, for measuring how wide the way is between two of its doors. */
export class Floor {
  constructor(room) {
    const R = [...room.rects, ...(room.bends || []).map((b) => boxAround(b.wall))], x0 = Math.min(...R.map((q) => q[0])), y0 = Math.min(...R.map((q) => q[1])); this.room = room; this.edges = wallEdges(room); this.x0 = x0; this.y0 = y0;
    this.nx = Math.ceil((Math.max(...R.map((q) => q[2])) - x0) / STEP) + 1; this.ny = Math.ceil((Math.max(...R.map((q) => q[3])) - y0) / STEP) + 1;
    this.walls = new Float32Array(this.nx * this.ny); const lines = this.edges.map((e) => (e.dir === 'x' ? [e.from, e.at, e.to, e.at] : [e.at, e.from, e.at, e.to])), slants = room.bends ? wallLines(room).slice(this.edges.length) : [];
    for (let p = 0; p < this.walls.length; p++) { const [x, y] = this.spot(p); if (onFloor(room, x, y)) this.walls[p] = Math.min(...lines.map((q) => away(q, x, y)), ...slants.map(([a, b]) => nearest(a, b, [x, y]).far)); }
    const n = this.nx; this.steps = [1, -1, n, -n, n + 1, n - 1, -n - 1, 1 - n]; this.zones = new Map(); this.seen = new Uint32Array(this.walls.length); this.goal = new Uint32Array(this.walls.length); this.turn = 0;
  }
  spot(p) { return [this.x0 + (p % this.nx) * STEP, this.y0 + Math.floor(p / this.nx) * STEP]; }
  /** Distance from every spot to the nearest wall or piece. Pass an earlier answer as `from` to add pieces to it. */
  space(boxes, from = this.walls) {
    const out = from.slice(); for (let p = 0; p < out.length; p++) if (out[p]) { const [x, y] = this.spot(p); let v = out[p]; for (const q of boxes) { const d = away(q, x, y); if (d < v) v = d; } out[p] = v; } return out;
  }
  /** Spots in front of a door, each with how far it is from the doorway. A doorway set back in the wall counts from where the bare room lets a person stand. */
  before(o) {
    if (this.zones.has(o)) return this.zones.get(o); const list = [];
    const e = this.edges.filter((k) => k.dir === o.dir && Math.min(k.to, o.to) - Math.max(k.from, o.from) > 60).sort((a, b) => Math.abs(a.at - o.at) - Math.abs(b.at - o.at))[0];
    if (o.path) { const [a, b] = [o.path[0], o.path.at(-1)], n = outward(this.room, a, b), l = far(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; for (let p = 0; p < this.walls.length; p++) if (this.walls[p]) { const [x, y] = this.spot(p), t = (x - a[0]) * u[0] + (y - a[1]) * u[1], d = (a[0] - x) * n[0] + (a[1] - y) * n[1]; if (t >= 0 && t <= l && d >= 0 && d < 1200) list.push([p, d]); } }
    else if (e) for (let p = 0; p < this.walls.length; p++) if (this.walls[p]) { const [x, y] = this.spot(p), t = o.dir === 'x' ? x : y, d = ((o.dir === 'x' ? y : x) - e.at) * -e.out; if (t >= o.from && t <= o.to && d >= 0 && d < 1200) list.push([p, d]); }
    const most = Math.min(CLEAR / 2, list.reduce((v, [p]) => Math.max(v, this.walls[p]), 0)) - STEP / 2, near = list.reduce((v, [p, d]) => (this.walls[p] >= most ? Math.min(v, d - this.walls[p]) : v), 450);
    if (near > 0) for (const t of list) t[1] -= near; this.zones.set(o, list); return list;
  }
  /** The width of the best way from door a to door b. */
  width(space, a, b) {
    const at = (o) => this.before(o).filter(([p, d]) => space[p] > 0 && d <= space[p] + STEP * 2).map(([p]) => p), goal = new Set(at(b)), seen = new Uint8Array(space.length), shelf = [];
    const put = (p, v) => { seen[p] = 1; (shelf[v] ||= []).push(p); }, val = (p) => Math.floor(space[p] / 5); for (const p of at(a)) put(p, val(p));
    for (let v = shelf.length - 1; v > 0; v--) for (const l = shelf[v]; l && l.length;) { const p = l.pop(); if (goal.has(p)) return v * 10; for (const s of this.steps) { const q = p + s; if (!seen[q] && space[q] > 0) put(q, Math.min(v, val(q))); } }
    return 0;
  }
  /** Is there a way from door a to door b at least `enough` wide once these boxes are added? Looks only where it walks, so it is quick to ask many times. */
  passes(space, boxes, a, b, enough) {
    const r = enough / 2, seen = this.seen, turn = ++this.turn, line = [], room = (p) => {
      let v = space[p]; if (v < r) return 0; const x = this.x0 + (p % this.nx) * STEP, y = this.y0 + Math.floor(p / this.nx) * STEP;
      for (const q of boxes) { const d = away(q, x, y); if (d < v) { if (d < r) return 0; v = d; } } return v;
    };
    const goal = this.goal; for (const [p, d] of this.before(b)) { const v = room(p); if (v && d <= v + STEP * 2) goal[p] = turn; }
    for (const [p, d] of this.before(a)) { const v = room(p); if (v && d <= v + STEP * 2) { seen[p] = turn; line.push(p); } }
    while (line.length) { const p = line.pop(); if (goal[p] === turn) return true; for (const s of this.steps) { const q = p + s; if (seen[q] !== turn) { seen[q] = turn; if (room(q)) line.push(q); } } }
    return false;
  }
}

/** What the customer should know about getting around, in plain words, or '' when every way is clear. */
export function advice(flat, items, names) {
  const list = walkways(flat, items), cm = (v) => Math.floor(v / 10), name = (w) => (names[w.kind] || 'room').toLowerCase(), narrowest = (l, k) => l.sort((a, b) => a[k] - b[k])[0], say = [];
  const tight = narrowest(list.filter((w) => w.width < Math.min(CLEAR, w.walls) - STEP / 2), 'width'), slim = narrowest(list.filter((w) => w.walls < CLEAR - STEP), 'walls');
  if (tight) say.push(`We could not keep a clear ${cm(CLEAR)} cm way to the ${name(tight)} with this theme. It narrows to about ${cm(tight.width)} cm. Try another theme, or plan for less furniture there.`);
  if (slim) say.push(`On your plan, the way to the ${name(slim)} is only about ${cm(slim.walls)} cm wide before any furniture goes in.`);
  const lacks = (kinds, ...types) => flat.rooms.some((r) => kinds.includes(r.kind)) && !items.some((i) => types.includes(i.type)), out = [lacks(['living'], 'tv', 'library') && 'the TV', lacks(['living'], 'dining') && 'the dining table', flat.rooms.some((r) => ['main', 'bedroom'].includes(r.kind) && !items.some((i) => i.room === r.id && i.type === 'wardrobe')) && 'a wardrobe'].filter(Boolean);
  if (out.length) say.push(`We left out ${out.join(', ').replace(/, ([^,]*)$/, ' and $1')}, because there was no good place that keeps the ways clear.`);
  return say.join(' ');
}

/** For every room past the main door: { room, kind, width, walls }, where walls is how wide the way is with no furniture at all. */
export function walkways(flat, items) {
  const ways = routes(flat), out = [], least = new Map(), quiet = watching(items);
  for (const [id, way] of ways) {
    const room = flat.rooms.find((r) => r.id === id), so = least.get(id) || { width: Infinity, walls: Infinity }; if (least.has(id)) out.push({ room: id, kind: room.kind, ...so }); if (!way.on.length) continue;
    const floor = new Floor(room), boxes = items.filter((i) => i.room === id && !i.flat).map(boxOf), space = floor.space(boxes), hush = quiet && items.some((i) => i.type === 'sofa' && i.room === id) ? floor.space([quiet], space) : space;
    for (const w of way.on) least.set(w.to, w.door === way.by ? so : { width: Math.min(so.width, floor.width(w.quiet ? hush : space, way.by, w.door)), walls: Math.min(so.walls, floor.width(floor.walls, way.by, w.door)) });
  }
  return out;
}
