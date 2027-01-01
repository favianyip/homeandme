// Home & Me instant design: reads a plan by the names printed on it. An official HDB sheet writes a name in every room, so each
// name is one room. Walls on such a sheet are thin double lines that run on through doorways, so the doors are found by their swing.
import { addRoom } from './edit.js';
import { growRoom } from './grow.js';
import { applySplit, cutsOf, edgesOf, roomAt, splitRects } from './read-plan.js';

const KINDS = [['air', /^ACCESS|AIR.?CON|^LEDGE|CHUTE|REFUSE|CORRIDOR|^LIFT|^VOID/i], ['main', /MAIN|MASTER/i], ['shelter', /SHELTER|HOUSE-?\s*HOLD|^HS$/i], ['bath', /BATH|W\.?C\b|TOILET/i], ['yard', /YARD|UTILITY/i], ['kitchen', /KITCHEN/i], ['living', /LIVING/i], ['dining', /DINING/i], ['study', /STUDY/i], ['balcony', /BALCONY/i], ['store', /STORE/i], ['bedroom', /BED/i]];
const kindOf = (t) => (KINDS.find(([, re]) => re.test(t)) || [])[0];
/** Words that stand together name one room: MAIN + BEDROOM, BATH / WC, KITCHEN / DINING, ACCESS BALCONY. The first of a pair wins. */
const SAME = { 'main-bedroom': 1, 'bath-bath': 1, 'kitchen-dining': 1, 'living-dining': 1, 'air-balcony': 1, 'air-air': 1, 'kitchen-yard': 1, 'shelter-shelter': 1, 'living-living': 1, 'main-main': 1 };

/** Printed room names: { kind, x, y } in pixels. mm: millimetres per pixel. */
export function printedRooms(words, mm) {
  const marks = []; const all = words.map((w) => ({ t: w.t, kind: kindOf(w.t), x: w.x, y: w.y, n: 1, said: [w.t] })).filter((w) => w.kind && w.kind !== 'study');
  for (const w of all) {
    const far = (o) => Math.hypot(o.x - w.x, o.y - w.y) * mm, air = (o) => o.kind === 'air' || w.kind === 'air'; if (marks.some((o) => o.said.includes(w.t) && far(o) < 400)) continue;
    const m = marks.filter((o) => !o.said.includes(w.t) && (SAME[o.kind + '-' + w.kind] || SAME[w.kind + '-' + o.kind]) && Math.abs(o.x - w.x) * mm < (air(o) ? 2600 : 1300) && Math.abs(o.y - w.y) * mm < 560).sort((p, q) => far(p) - far(q))[0];
    if (!m) { marks.push({ ...w }); continue; } if (!SAME[m.kind + '-' + w.kind]) m.kind = w.kind; m.x = (m.x * m.n + w.x) / (m.n + 1); m.y = (m.y * m.n + w.y) / (m.n + 1); m.n++; m.said.push(w.t);
  }
  // dining on its own: part of the living room, unless that is printed elsewhere. Older flats have KITCHEN / DINING in one room
  const has = (kind) => marks.some((m) => m.kind === kind), alone = has('living') ? (has('kitchen') ? '' : 'kitchen') : 'living'; for (const m of marks) if (m.kind === 'dining') m.kind = alone;
  return marks.filter((m) => m.kind);
}

/** How well a finished reading agrees with the printed names: +1 for a room with its own name, -1 for a name without a room of its own. */
export function agreement(flat, marks, mm) {
  const met = new Map(); let lost = 0;
  for (const m of marks) { const x = m.x * mm, y = m.y * mm, room = flat.rooms.find((q) => q.rects.some((r) => x > r[0] - 60 && x < r[2] + 60 && y > r[1] - 60 && y < r[3] + 60)); if (m.kind === 'air') { if (room && !marks.some((o) => o.kind !== 'air' && room.rects.some((r) => o.x * mm > r[0] && o.x * mm < r[2] && o.y * mm > r[1] && o.y * mm < r[3]))) lost++; } else if (!room) lost++; else met.set(room.id, (met.get(room.id) || new Set()).add(m.kind + (m.kind === 'living' ? '' : Math.round(m.x) + ':' + Math.round(m.y)))); }
  let own = 0; for (const s of met.values()) { own++; lost += s.size - 1; } return own - lost;
}

/** A part of a room that was cut off: it has no name of its own and is wide open to a room that has one. */
export function joinUnnamed(r, marks, M) {
  const own = new Set(), { rooms, count } = r.cut; for (const m of marks) { const l = rooms[Math.round(m.y + M) * r.W + Math.round(m.x + M)]; if (l) own.add(l); }
  for (const q of r.gaps.filter((g) => g.len * r.mm > 1500 && own.has(g.a) !== own.has(g.b)).sort((a, b) => b.len - a.len)) {
    const [a, b] = own.has(q.a) ? [q.a, q.b] : [q.b, q.a]; if (!r.ids.has(a) || !r.ids.has(b)) continue;
    for (let i = 0; i < rooms.length; i++) if (rooms[i] === b) rooms[i] = a; count.set(a, count.get(a) + count.get(b)); count.delete(b); r.ids.delete(b); r.gaps = r.gaps.filter((g) => g !== q).map((g) => ({ ...g, a: g.a === b ? a : g.a, b: g.b === b ? a : g.b })).filter((g) => g.a !== g.b);
    r.rooms = r.rooms.filter((o) => o.id !== b).map((o) => (o.id === a ? { ...o, area: count.get(a) * r.mm * r.mm } : o));
  }
  return r;
}

/** Doors found by their swing: a quarter circle with its centre on the edge of a room, and the open leaf drawn as a straight line.
 *  edges: { horiz, at, lo, hi } in pixels. Gives { edge, horiz, at, lo, hi, sure, lines, twin }, best first. */
function swingDoors(edges, drawn, mm) {
  const found = [], px = (v) => v / mm, small = px(620), large = px(1060), off = Math.round(px(260)), dots = []; for (let d = 9; d < 84; d += 5) dots.push([Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]);
  // the leaf is looked for first, because most places have none
  const leaf = (e, t, a, side, r) => { let n = 0; for (let k = 0.2; k < 0.95; k += 0.15) for (const w of [0, 1, -1, 2, -2]) if (e.horiz ? drawn(t + w, a + side * r * k) : drawn(a + side * r * k, t + w)) { n++; break; } return n > 3; };
  for (const e of edges) for (let t = Math.round(e.lo - px(450)); t <= e.hi + px(450); t++) for (let o = -off; o <= off; o++) for (const side of [-1, 1]) if (leaf(e, t, e.at + o, side, small)) for (const turn of [-1, 1]) for (let r = small; r <= large; r++) {
    const end = t + turn * r, lo = Math.min(t, end), hi = Math.max(t, end); if (lo < e.lo - px(450) || hi > e.hi + px(450) || Math.min(hi, e.hi) - Math.max(lo, e.lo) < r * 0.5) continue; let hit = 0, miss = 0;
    for (const [c, s] of dots) { const b = t + turn * r * c, a = e.at + o + side * r * s; if (e.horiz ? drawn(b, a) : drawn(a, b)) hit++; else if (++miss > 2) break; }
    if (miss < 3 && leaf(e, t, e.at + o, side, r)) found.push({ edge: e, horiz: e.horiz, at: e.at, lo, hi, hinge: e.horiz ? [t, e.at + o] : [e.at + o, t], tip: e.horiz ? [end, e.at + o + side * r] : [e.at + o + side * r, end], sure: hit - miss - Math.abs(o) / off * 2 });
  }
  const kept = []; for (const f of found.sort((a, b) => b.sure - a.sure)) if (!kept.some((k) => k.horiz === f.horiz && Math.abs(k.at - f.at) < px(600) && Math.min(k.hi, f.hi) - Math.max(k.lo, f.lo) > 0)) kept.push(f);
  // one swing fits two walls that meet at its hinge: the door is mostly in the one with fewer lines drawn through it
  const lines = (f) => { let n = 0; for (let k = 0.25; k < 0.8; k += 0.1) { let was = false; for (let o = -off; o <= off; o++) { const t = f.lo + (f.hi - f.lo) * k, a = f.at + o, now = f.horiz ? drawn(t, a) : drawn(a, t); if (now && !was) n++; was = now; } } return n; }, close = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < px(260);
  for (const f of kept) { f.lines = lines(f); f.twin = kept.find((k) => k.horiz !== f.horiz && close(k.hinge, f.hinge) && close(k.tip, f.tip)) || null; }
  return kept;
}

/** The room on the other side of a wall. */
const behind = (flat) => (dir, at, mid, out, not) => { for (let k = 60; k <= 660; k += 60) { const q = dir === 'x' ? roomAt(flat, mid, at + out * k) : roomAt(flat, at + out * k, mid); if (q && q.id !== not) return q; } return null; };

/** Doors on a sheet with printed names: the swing says where each door is, and the main door is the one that leads out of the flat. */
export function readSheetDoors(flat, drawn, M, mm, marks) {
  const p = (v) => v / mm + M, doors = [];
  const edges = flat.rooms.flatMap((room) => edgesOf(room.rects).map((e) => ({ room, out: e.out, horiz: e.dir === 'x', at: p(e.at), lo: p(e.from), hi: p(e.to) })));
  const beyond = behind(flat);
  for (const d of swingDoors(edges, drawn, mm)) {
    const { room, out } = d.edge, dir = d.horiz ? 'x' : 'y', at = (d.at - M) * mm, from = (d.lo - M) * mm, to = (d.hi - M) * mm; doors.push({ room, other: beyond(dir, at, (from + to) / 2, out, room.id), dir, at, from, to, sure: d.sure, of: d });
  }
  doors.sort((a, b) => b.sure - a.sure); const kindAt = (q) => marks.filter((m) => q.rects.some((c) => m.x * mm > c[0] && m.x * mm < c[2] && m.y * mm > c[1] && m.y * mm < c[3])).map((m) => m.kind), near = (d) => flat.openings.some((o) => o.dir === d.dir && Math.abs(o.at - d.at) < 450 && Math.min(o.to, d.to) - Math.max(o.from, d.from) > 100);
  const add = (d, a, b) => flat.openings.push({ a, b, dir: d.dir, at: Math.round(d.at), from: Math.round(d.from), to: Math.round(d.to), swing: d.sure });
  const usual = flat.openings.filter((o) => (o.a === 'out' || o.b === 'out') && ['living', 'hall'].includes((flat.rooms.find((q) => q.id === o.a || q.id === o.b) || {}).kind)).map((o) => ({ ...o }))[0];
  // a way to nowhere is a way into the room behind it, or no way at all: the swing below finds the main door, and only without one the first look counts
  for (const o of flat.openings) if (o.a === 'out' || o.b === 'out') { const own = o.a === 'out' ? o.b : o.a, next = [-1, 1].map((s) => beyond(o.dir, o.at, (o.from + o.to) / 2, s, own)).find(Boolean); o.a = own; o.b = next ? next.id : ''; }
  flat.openings = flat.openings.filter((o) => o.b);
  const rank = (d) => { const k = kindAt(d.room), wide = d.to - d.from, hall = marks.filter((m) => m.kind === 'air').some((m) => { const a = d.dir === 'x' ? m.y * mm : m.x * mm, b = d.dir === 'x' ? m.x * mm : m.y * mm; return Math.abs(a - d.at) < 2200 && b > d.from - 3500 && b < d.to + 3500; }); return d.sure * 0.2 + (k.includes('living') ? 3 : k.includes('balcony') ? 2 : k.length ? -5 : 1) + (wide > 780 ? 1 : wide < 700 ? -2 : 0) + (hall ? 1.5 : 0); };
  const way = doors.filter((d) => !d.other && rank(d) > 2).sort((a, b) => rank(b) - rank(a))[0]; if (way) add(way, 'out', way.room.id); else if (usual) flat.openings.push(usual);
  for (const d of doors) if (d.other && !near(d) && !(d.of.twin && (d.of.twin === way?.of || (d.of.twin.lines < d.of.lines && doors.some((t) => t.of === d.of.twin && t.other))))) add(d, d.room.id, d.other.id);
}

/** Two different names in one room: it is divided at its narrowest place between them, where the door between the two was missed. */
export function splitNamedRooms(flat, marks, mm) {
  const holds = (rects, m) => rects.some((r) => m.x * mm > r[0] && m.x * mm < r[2] && m.y * mm > r[1] && m.y * mm < r[3]), list = marks.filter((m) => m.kind !== 'air');
  for (const room of [...flat.rooms]) for (const m of list) {
    const odd = list.find((o) => o.kind !== m.kind && holds(room.rects, o)); if (room.kind !== m.kind || !odd || !holds(room.rects, m)) continue; let best = null;
    for (const cut of cutsOf(room.rects)) { const parts = cut.to - cut.from < 1600 && (!best || cut.to - cut.from < best.cut.to - best.cut.from) && splitRects(room.rects, cut); if (parts && parts.some((p) => holds(p, m) && !holds(p, odd)) && parts.some((p) => holds(p, odd) && !holds(p, m))) best = { cut, parts }; }
    if (best) { const fresh = applySplit(flat, room, best.parts, best.cut); for (const q of [room, fresh]) q.kind = holds(q.rects, m) ? m.kind : odd.kind; }
  }
}

/** A small room with a bite out of its corner where a door leaf or a basin is drawn: the corner belongs to it, unless it is solid wall. */
export function fillCorners(flat, ink, M, mm) {
  for (const room of flat.rooms) {
    if (!['bath', 'store', 'shelter', 'yard'].includes(room.kind)) continue; const r = room.rects, box = [Math.min(...r.map((q) => q[0])), Math.min(...r.map((q) => q[1])), Math.max(...r.map((q) => q[2])), Math.max(...r.map((q) => q[3]))];
    let all = 0, open = 0, dark = 0; for (let y = box[1] + 20; y < box[3]; y += 40) for (let x = box[0] + 20; x < box[2]; x += 40) { all++; const q = roomAt(flat, x, y); if (q === room) continue; open++; if (q || ink(x / mm + M, y / mm + M)) dark++; }
    if (open && open < all * 0.1 && dark < open * 0.5) { room.rects = [box]; room.area = +(((box[2] - box[0]) * (box[3] - box[1])) / 1e6).toFixed(2); }
  }
}

/** A bathroom has one door, and never opens into another bathroom that has its own: a second way is a basin or a screen. Of two
 *  doors seen the surer swing stays. */
export function oneDoorPerBath(flat) {
  const bath = (id) => (flat.rooms.find((q) => q.id === id) || {}).kind === 'bath', both = (o) => bath(o.a) && bath(o.b), ways = (room) => flat.openings.filter((o) => o.a === room.id || o.b === room.id);
  for (const room of flat.rooms) if (bath(room.id) && ways(room).some((o) => !both(o))) { const shut = ways(room).filter(both); flat.openings = flat.openings.filter((o) => !shut.includes(o)); }
  for (const room of flat.rooms) if (bath(room.id)) {
    const all = ways(room), best = Math.max(0, ...all.map((o) => o.swing || 0)); if (!best) continue;
    // a toilet bowl looks a little like a swing: a clear swing beats a gap in the wall, a doubtful one does not
    const keep = best < 14 && all.some((o) => !o.swing) ? undefined : best; flat.openings = flat.openings.filter((o) => !all.includes(o) || o.swing === keep);
  }
  for (const o of flat.openings) delete o.swing;
}

/** A name on the sheet without a room: the space around the name becomes that room. */
export function addNamedRooms(flat, gray, W, H, M, mm, marks) {
  const dark = (most) => (x, y) => { const i = Math.round(x / mm + M), j = Math.round(y / mm + M); return i >= 0 && j >= 0 && i < W && j < H && gray[j * W + i] < most; };
  for (const m of marks) if (m.kind !== 'air' && !roomAt(flat, m.x * mm, m.y * mm)) {
    const box = [170, 205].reduce((got, most) => got || growRoom(flat, dark(most), m.x * mm, m.y * mm, mm, [(W - 2 * M) * mm, (H - 2 * M) * mm], m.kind === 'bath' ? 1.7 : 0.9), null);   // lines are paler on a photo
    if (!box) continue;
    addRoom(flat, box, m.kind);
  }
}

/** Windows on a sheet with printed names: where the outer wall is drawn with a pane between its two lines. A room with no such place
 *  keeps the windows seen before. */
export function readSheetWindows(flat, ink, M, mm) {
  const step = 50, beyond = behind(flat), seen = flat.windows; flat.windows = [];
  for (const room of flat.rooms) {
    const found = [], maybe = []; for (const e of edgesOf(room.rects)) {
      const free = []; let from = null, last = null; const end = () => { if (from !== null && last - from >= 550) found.push({ room: room.id, dir: e.dir, at: e.at, out: e.out, from: Math.round(from), to: Math.round(last) }); from = null; };
      for (let t = e.from + step; t < e.to; t += step) {
        let lines = 0, solid = 0, n = 0, was = false; for (let o = -140; o <= 330; o += mm / 2) { const now = e.dir === 'x' ? ink(t / mm + M, (e.at + e.out * o) / mm + M) : ink((e.at + e.out * o) / mm + M, t / mm + M); if (now && !was) lines++; was = now; n++; if (now) solid++; }
        const open = solid < n * 0.5 && !beyond(e.dir, e.at, t, e.out, room.id) && !flat.openings.some((o) => o.dir === e.dir && Math.abs(o.at - e.at) < 450 && t > o.from - 100 && t < o.to + 100), pane = open && lines > 2; free.push(open && lines ? solid / n : -9);
        if (pane) { if (from === null) from = t; last = t; } else if (from !== null && t - last > 200) end();
      }
      end();
      for (let i = 0; i + 24 <= free.length; i++) maybe.push({ ink: free.slice(i, i + 24).reduce((a, b) => a + b, 0), room: room.id, dir: e.dir, at: e.at, out: e.out, from: Math.round(e.from + (i + 1) * step), to: Math.round(e.from + (i + 24) * step) });
    }
    // a living room or a bedroom always has one: on a small picture its thin lines run together, and it is the darkest part of the wall
    if (!found.length && ['living', 'main', 'bedroom'].includes(room.kind)) { const { ink: dark, ...best } = maybe.sort((a, b) => b.ink - a.ink)[0] || { ink: -1 }; if (dark > 0) found.push(best); }
    flat.windows.push(...(found.length ? found : seen.filter((w) => w.room === room.id)));
  }
}
