// Home & Me instant design: reads a plan by the names printed on it. An official HDB sheet writes a name in every room, so each
// name is one room. Walls on such a sheet are thin double lines that run on through doorways, so the doors are found by their swing.
import { addRoom, between } from './edit.js';
import { growRoom } from './grow.js';
import { applySplit, areaOf, cutsOf, edgesOf, mainPart, roomAt, splitRects } from './read-plan.js';

const KINDS = [['air', /^ACCESS|AIR.?CON|^LEDGE|CHUTE|REFUSE|CORRIDOR|^LIFT|^VOID/i], ['main', /MAIN|MASTER/i], ['shelter', /SHELTER|HOUSE-?\s*HOLD|^HS$/i], ['bath', /BATH|W\.?C\b|TOILET/i], ['kitchen', /KITCHEN/i], ['yard', /YARD|UTILITY|^SERVICE$/i], ['living', /LIVING/i], ['dining', /DINING/i], ['study', /STUDY/i], ['balcony', /BALCONY/i], ['store', /STORE/i], ['bedroom', /BED/i]];
const kindOf = (t) => (KINDS.find(([, re]) => re.test(t)) || [])[0];
/** Words that stand together name one room: MAIN + BEDROOM, BATH / WC, KITCHEN / DINING, ACCESS BALCONY. The first of a pair wins. */
const SAME = { 'main-bedroom': 1, 'bath-bath': 1, 'kitchen-dining': 1, 'living-dining': 1, 'air-balcony': 1, 'air-air': 1, 'kitchen-yard': 1, 'shelter-shelter': 1, 'living-living': 1, 'main-main': 1, 'yard-yard': 1, 'yard-balcony': 1 };

/** Printed room names: { kind, x, y } in pixels. mm: millimetres per pixel. */
export function printedRooms(words, mm, study = false) {
  const ledge = (w) => words.some((o) => /LEDGE|AIR/i.test(o.t) && Math.abs(o.x - w.x) * mm < 1300 && Math.abs(o.y - w.y) * mm < 500);   // A/C alone is what a door leaves of BATH/WC
  // a toilet drawn over the W leaves only the C, on the same line as the WC of another bathroom
  const restOfWc = (w) => w.t === 'C' && words.some((o) => /^W\.?C\.?$/i.test(o.t) && Math.abs(o.y - w.y) * mm < 60);
  // BATH and WC of one room stand under each other or on one line: those of two bathrooms side by side do neither
  const together = (o, w) => o.kind !== 'bath' || w.kind !== 'bath' || Math.abs(o.x - w.x) * mm < 450 || Math.abs(o.y - w.y) * mm < 250;
  const marks = []; const all = words.map((w) => ({ t: w.t, kind: kindOf(w.t) || ((w.t === 'A/C' && !ledge(w)) || restOfWc(w) ? 'bath' : undefined), x: w.x, y: w.y, n: 1, said: [w.t] })).filter((w) => w.kind && (study || w.kind !== 'study'));
  for (const w of all) {
    const far = (o) => Math.hypot(o.x - w.x, o.y - w.y) * mm, air = (o) => o.kind === 'air' || w.kind === 'air'; if (marks.some((o) => o.said.includes(w.t) && far(o) < 400)) continue;
    const m = marks.filter((o) => !o.said.includes(w.t) && (SAME[o.kind + '-' + w.kind] || SAME[w.kind + '-' + o.kind]) && together(o, w) && Math.abs(o.x - w.x) * mm < (air(o) ? 2600 : Math.abs(o.y - w.y) * mm < 200 && (o.kind === 'main' || w.kind === 'main') ? 1600 : 1300) && Math.abs(o.y - w.y) * mm < (o.kind === 'bath' ? 900 : 560)).sort((p, q) => far(p) - far(q))[0];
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
function swingDoors(edges, drawn, ink, mm) {
  const found = [], px = (v) => v / mm, small = px(620), large = px(1060), off = Math.round(px(260)), dots = []; for (let d = 9; d < 84; d += 5) dots.push([Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]);
  // the leaf is looked for first, because most places have none
  const leaf = (e, t, a, side, r) => { let n = 0; for (let k = 0.2; k < 0.95; k += 0.15) for (const w of [0, 1, -1, 2, -2]) if (e.horiz ? drawn(t + w, a + side * r * k) : drawn(a + side * r * k, t + w)) { n++; break; } return n > 3; };
  for (const e of edges) for (let t = Math.round(e.lo - px(450)); t <= e.hi + px(450); t++) for (let o = -off; o <= off; o++) for (const side of [-1, 1]) if (leaf(e, t, e.at + o, side, small)) for (const turn of [-1, 1]) for (let r = small; r <= large; r++) {
    const end = t + turn * r, lo = Math.min(t, end), hi = Math.max(t, end); if (lo < e.lo - px(450) || hi > e.hi + px(450) || Math.min(hi, e.hi) - Math.max(lo, e.lo) < r * 0.5) continue; let hit = 0, miss = 0;
    for (const [c, s] of dots) { const b = t + turn * r * c, a = e.at + o + side * r * s; if (e.horiz ? drawn(b, a) : drawn(a, b)) hit++; else if (++miss > 2) break; }
    if (miss < 3 && leaf(e, t, e.at + o, side, r)) found.push({ edge: e, horiz: e.horiz, at: e.at, lo, hi, hinge: e.horiz ? [t, e.at + o] : [e.at + o, t], tip: e.horiz ? [end, e.at + o + side * r] : [e.at + o + side * r, end], sure: hit - miss - Math.abs(o) / off * 2 });
  }
  const kept = []; for (const f of found.sort((a, b) => b.sure - a.sure)) if (!kept.some((k) => k.horiz === f.horiz && Math.abs(k.at - f.at) < px(600) && Math.min(k.hi, f.hi) - Math.max(k.lo, f.lo) > 0)) kept.push(f);
  // one swing fits two walls that meet at its hinge: the door is mostly in the one with fewer lines drawn through it, and never in solid wall
  const lines = (f) => { let n = 0; for (let k = 0.25; k < 0.8; k += 0.1) { let was = false, run = 0; for (let o = -off; o <= off; o++) { const t = f.lo + (f.hi - f.lo) * k, a = f.at + o, now = f.horiz ? drawn(t, a) : drawn(a, t); if (now && !was) n++; was = now; run = (f.horiz ? ink(t, a) : ink(a, t)) ? run + 1 : 0; if (run === Math.round(px(130))) n += 5; } } return n; }, close = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < px(260);
  for (const f of kept) { f.lines = lines(f); f.twin = kept.find((k) => k.horiz !== f.horiz && close(k.hinge, f.hinge) && close(k.tip, f.tip)) || null; }
  return kept;
}

/** The room on the other side of a wall. */
const behind = (flat) => (dir, at, mid, out, not) => { for (let k = 60; k <= 660; k += 60) { const q = dir === 'x' ? roomAt(flat, mid, at + out * k) : roomAt(flat, at + out * k, mid); if (q && q.id !== not) return q; } return null; };

/** Doors on a sheet with printed names: the swing says where each door is, and the main door is the one that leads out of the flat.
 *  gate: the main door is known already, and so it is when the sheet was read by its lines and has one. only: the rooms that still need a door, when the others have theirs. */
export function readSheetDoors(flat, drawn, ink, M, mm, marks, gate, only) {
  const known = gate || flat.way === 'names' ? flat.openings.findIndex((o) => o.a === 'out') : -1, front = known >= 0 && flat.openings.splice(known, 1)[0];
  const p = (v) => v / mm + M, doors = [];
  const edges = flat.rooms.flatMap((room) => edgesOf(room.rects).map((e) => ({ room, out: e.out, horiz: e.dir === 'x', at: p(e.at), lo: p(e.from), hi: p(e.to) })));
  const beyond = behind(flat);
  for (const d of swingDoors(edges, drawn, ink, mm)) {
    const { room, out } = d.edge, dir = d.horiz ? 'x' : 'y', at = (d.at - M) * mm, from = (d.lo - M) * mm, to = (d.hi - M) * mm; doors.push({ room, other: beyond(dir, at, (from + to) / 2, out, room.id), dir, at, from, to, sure: d.sure, of: d });
  }
  doors.sort((a, b) => b.sure - a.sure); const kindAt = (q) => marks.filter((m) => q.rects.some((c) => m.x * mm > c[0] && m.x * mm < c[2] && m.y * mm > c[1] && m.y * mm < c[3])).map((m) => m.kind), near = (d) => flat.openings.some((o) => o.dir === d.dir && Math.abs(o.at - d.at) < 450 && Math.min(o.to, d.to) - Math.max(o.from, d.from) > 100);
  const add = (d, a, b) => flat.openings.push({ a, b, dir: d.dir, at: Math.round(d.at), from: Math.round(d.from), to: Math.round(d.to), swing: d.sure });
  const usual = flat.openings.filter((o) => (o.a === 'out' || o.b === 'out') && ['living', 'hall'].includes((flat.rooms.find((q) => q.id === o.a || q.id === o.b) || {}).kind)).map((o) => ({ ...o }))[0];
  // a way to nowhere is a way into the room behind it, or no way at all: the swing below finds the main door, and only without one the first look counts
  for (const o of flat.openings) if (o.a === 'out' || o.b === 'out') { const own = o.a === 'out' ? o.b : o.a, next = [-1, 1].map((s) => beyond(o.dir, o.at, (o.from + o.to) / 2, s, own)).find(Boolean); o.a = own; o.b = next ? next.id : ''; }
  flat.openings = flat.openings.filter((o) => o.b);
  const rank = (d) => { const k = kindAt(d.room), wide = d.to - d.from, hall = marks.filter((m) => m.kind === 'air').some((m) => { const a = d.dir === 'x' ? m.y * mm : m.x * mm, b = d.dir === 'x' ? m.x * mm : m.y * mm; return Math.abs(a - d.at) < 2200 && b > d.from - 3500 && b < d.to + 3500; }); return d.sure * 0.2 + (k.includes('living') ? 3 : k.includes('balcony') ? 2 : k.length ? -5 : 1) + (wide > 780 ? 1 : wide < 700 ? -2 : 0) + (hall ? 1.5 : 0); };
  const way = !front && doors.filter((d) => !d.other && rank(d) > 2).sort((a, b) => rank(b) - rank(a))[0]; if (front) flat.openings.push(front); else if (way) add(way, 'out', way.room.id); else if (usual) flat.openings.push(usual);
  for (const d of doors) if (d.other && !near(d) && !(front && besideDoor(d, front)) && (!only || only.includes(d.room) || only.includes(d.other)) && !(d.of.twin && (d.of.twin === way?.of || (d.of.twin.lines < d.of.lines && doors.some((t) => t.of === d.of.twin && t.other))))) add(d, d.room.id, d.other.id);
}

/** Every door drawn open on a sheet (sheetInk of read-plan.js): a leaf and its quarter circle. { horiz, side, turn, t, a, r, sure, swing }: shut, the leaf runs
 *  along the line a from its hinge t to t + turn * r. Any ink counts under words printed over a swing. */
export function findSwings(sheet, W, H, mm, [least, most] = [720, 1080]) {
  const { line, slim = line, any } = sheet || {}; if (!line || !any || line.length !== W * H) throw new TypeError('findSwings needs the sheet made by sheetInk');   // a wrong sheet must not pass for a plan without doors
  const px = (v) => Math.round(v / mm), small = px(least), large = px(most), dots = [], seen = [];
  for (let d = 9; d < 84; d += 5) dots.push([Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]);
  for (const horiz of [true, false]) {
    const da = horiz ? W : 1, dt = horiz ? 1 : W, arcs = new Map(), on = (mask, t, a) => mask[horiz ? Math.round(a) * W + t : t * W + Math.round(a)], leaf = (t, a, side, r, most = 0) => { for (let k = 0.25; k < 0.95; k += 0.15) { const y = a + side * r * k; if (!on(slim, t, y) && !on(slim, t + 1, y) && !on(slim, t - 1, y) && (--most < 0 || (!on(any, t, y) && !on(any, t + 1, y) && !on(any, t - 1, y)))) return false; } return true; };
    const ring = (at0, side, turn, r) => { let arc = arcs.get(r * 4 + side + 2 + (turn > 0 ? 1 : 0)); if (!arc) arcs.set(r * 4 + side + 2 + (turn > 0 ? 1 : 0), arc = dots.map(([c, s]) => Math.round(side * r * s) * da + Math.round(turn * r * c) * dt)); let miss = 0, fine = 0; for (const o of arc) { if (line[at0 + o]) fine++; else if (!any[at0 + o] && ++miss > 2) return -1; } return fine > dots.length / 2 ? miss : -1; };
    const swing = (t, a, side, turn, r) => { t = Math.round(t); a = Math.round(a); if (t - r < 2 || a - r < 2 || t + r > (horiz ? W : H) - 3 || a + r > (horiz ? H : W) - 3) return 0; const miss = ring(a * da + t * dt, side, turn, r); return miss >= 0 && leaf(t, a, side, r, 2) ? 1 - miss / dots.length : 0; };
    // most places have no leaf: asked first, in one step for each point along it
    const steps = [-1, 1].map((side) => [0.25, 0.4, 0.55, 0.7, 0.85].map((k) => Math.round(side * small * k) * da)), stands = (p, side) => { for (const o of steps[side < 0 ? 0 : 1]) if (!slim[p + o] && !slim[p + o + dt] && !slim[p + o - dt]) return false; return true; };
    for (let a = small; a < (horiz ? H : W) - small; a++) for (let t = small; t < (horiz ? W : H) - small; t++) for (const side of [-1, 1]) if (stands(a * da + t * dt, side)) for (const turn of [-1, 1]) for (let r = small; r <= large; r++) {
      const sure = swing(t, a, side, turn, r), same = sure && seen.find((q) => q.horiz === horiz && q.side === side && q.turn === turn && Math.hypot(q.t - t, q.a - a) < px(150) && Math.abs(q.r - r) < px(80)); if (!sure || (same && same.sure >= sure)) continue;
      if (same) Object.assign(same, { t, a, r, sure }); else seen.push({ horiz, side, turn, t, a, r, sure, swing });
    }
  }
  return seen;
}

/** Only the swings that stand clear: a door's quarter circle has empty floor on both sides, letters and hatching have not. Of several
 *  that cover the same floor the best stays, with its twin: the same swing read from its other wall. */
export function clearSwings(swings, { any }, W) {
  const kept = [], box = (s) => { const b = [Math.min(s.t, s.t + s.turn * s.r), Math.min(s.a, s.a + s.side * s.r)]; const [x, y] = s.horiz ? b : b.reverse(); return [x, y, x + s.r, y + s.r]; };
  for (const s of swings) { let n = 0, free = 0; for (const k of [0.55, 0.7, 0.82, 1.15, 1.25]) for (let d = 15; d < 80; d += 8) { const t = s.t + s.turn * s.r * k * Math.cos((d * Math.PI) / 180), a = s.a + s.side * s.r * k * Math.sin((d * Math.PI) / 180), p = s.horiz ? Math.round(a) * W + Math.round(t) : Math.round(t) * W + Math.round(a); n++; if (!any[p]) free++; } s.clear = s.sure + free / n; s.free = free / n; }
  for (const s of swings.filter((q) => q.sure > 0.86 && q.free > 0.78).sort((a, b) => b.clear - a.clear)) {
    const b = box(s); if (kept.some((o) => { const c = box(o), over = Math.max(0, Math.min(b[2], c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[3], c[3]) - Math.max(b[1], c[1])); return over > 0.35 * Math.min(s.r, o.r) ** 2 && !twins(s, o); })) continue; kept.push(s);
  }
  return kept;
}
const tips = (s) => (s.horiz ? [s.t, s.a, s.t + s.turn * s.r, s.a + s.side * s.r] : [s.a, s.t, s.a + s.side * s.r, s.t + s.turn * s.r]);
/** How wide the narrow second leaf is that meets this one, in pixels: the doorway is as wide as both. 0 when there is none. */
export function secondLeaf({ side, turn, t, a, r, swing }, mm) {
  let extra = 0, clear = 0.85; const px = (v) => Math.round(v / mm), off = Math.max(2, px(40));
  for (let q = px(200); q <= px(520); q++) for (let e = -off; e <= off; e++) for (let o = -off; o <= off; o++) { const s = swing(t + turn * (r + q) + e, a + o, side, -turn, q); if (s > clear) { clear = s; extra = q + e * turn; } }
  return extra;
}

/** One quarter circle read twice: from each of the two walls that meet at its hinge. */
export const twins = (s, o) => { const p = tips(s), q = tips(o); return s.horiz !== o.horiz && p.every((v, i) => Math.abs(v - q[i]) < s.r * 0.3); };

/** A main door is drawn with its gate: a leaf that swings one way and, across the same gap, a second leaf or two half leaves that swing
 *  the other way. Words such as UP or DROP may be printed over a swing, and a leaf may lie along a wall, so any ink counts there, but
 *  half of it must be a thin line.
 *  Gives { horiz, at, lo, hi, sure } in pixels, best first. */
function gatedDoors(sheet, W, H, mm) {
  const near = Math.max(2, Math.round(90 / mm)), px = (v) => Math.round(v / mm), found = [], step = Math.max(1, Math.round(10 / mm)), seen = findSwings(sheet, W, H, mm);
  for (const { horiz, side, turn, t, a, r, sure, swing } of seen) {
    let best = null; const keep = (s, level) => { if (s && (!best || s > best.s)) best = { s, level }; };
    for (let o = -near * 2; o <= px(420); o += step) for (let d = -near; d <= near; d += step) {
      const level = a - side * o; for (let q = r - near; q <= r + near; q += step) keep(swing(t + d, level, -side, turn, q), level);
      for (let q = (r >> 1) - near; q <= (r >> 1) + near; q += step) { const one = swing(t + d, level, -side, turn, q); if (one) for (let e = -near; e <= near; e += step) keep(Math.min(one, swing(t + turn * r + e, level, -side, -turn, q)), level); }
    }
    if (!best) continue;
    const end = t + turn * (r + secondLeaf({ side, turn, t, a, r, swing }, mm));
    found.push({ horiz, at: (a + best.level) / 2, lo: Math.min(t, end), hi: Math.max(t, end), sure: sure + best.s });
  }
  return found.sort((a, b) => b.sure - a.sure);
}

/** A door that is only the open leaf of the main door, standing at a right angle to it. */
export const besideDoor = (o, main) => o.dir !== main.dir && o.at > main.from - 200 && o.at < main.to + 200 && Math.abs((o.from + o.to) / 2 - main.at) < main.to - main.from;

/** The main door by its gate. It opens into the living room, a hall or a balcony, and on its other side is no room with a name. Floor
 *  that ran out through the doorway is taken off the home. Gives true when it was found. The sheet may also be handed over as the two
 *  looks (drawn, ink) it was before: for some minutes after a change goes live a browser can hold an older read-plan.js. */
export function readGate(flat, sheet, ...rest) {
  if (typeof sheet === 'function') { const [ink, W, H] = rest, mask = (look) => Uint8Array.from({ length: W * H }, (_, p) => (look(p % W, Math.floor(p / W)) ? 1 : 0)); return readGate(flat, { line: mask(sheet), any: mask(ink) }, ...rest.slice(1)); }
  const [W, H, M, mm, marks] = rest;
  const named = (rects) => marks.filter((m) => rects.some((c) => m.x * mm > c[0] && m.x * mm < c[2] && m.y * mm > c[1] && m.y * mm < c[3])).map((m) => m.kind), size = (rects) => rects.reduce((n, c) => n + (c[2] - c[0]) * (c[3] - c[1]), 0) / 1e6;
  let best = null;
  for (const d of gatedDoors(sheet, W, H, mm).filter((q) => q.sure > 1.9)) {
    const i = d.horiz ? 1 : 0, at = (d.at - M) * mm, from = (d.lo - M) * mm, to = (d.hi - M) * mm;
    // the floor on one side of the door: the room there, and the part of it that lies past the line of the door
    const floor = (s) => { for (let k = 100; k <= 1500; k += 100) { const t = (from + to) / 2, room = d.horiz ? roomAt(flat, t, at + s * k) : roomAt(flat, at + s * k, t); if (room) return { room, rects: clip(room.rects, i, at, s, from, to) }; } return null; };
    const sides = [floor(-1), floor(1)], names = (q) => (!q ? [] : marks.length ? named(q.rects) : q.room.area > 6 || q.room.kind === 'hall' ? [q.room.kind] : []), home = (q) => { const k = names(q); return !q ? 0 : k.includes('living') ? 3 : k.includes('balcony') ? 2 : k.length || size(q.rects) < 1 ? 0 : 1; }, out = (q) => { const k = names(q); return !q || k.includes('air') || (!k.length && size(q.rects) < 6); };
    for (const s of [0, 1]) { const worth = home(sides[s]) && out(sides[1 - s]) ? d.sure * 20 + home(sides[s]) * 0.5 + (to - from > 780 ? 2 : 0) : 0; if (worth && (!best || worth > best.worth)) best = { worth, room: sides[s].room, past: sides[1 - s], s: s ? 1 : -1, i, at, from, to, dir: d.horiz ? 'x' : 'y' }; }
  }
  if (!best) return false; const { room, past, s, i, at, from, to, dir } = best;
  if (past && past.room !== room) flat.rooms = flat.rooms.filter((q) => q !== past.room);
  else if (past) {
    // a door set back from the front: the floor beside it runs on to the outer wall. Floor deeper than that is the corridor
    const beyond = clip(room.rects, i, at, -s, -1e6, 1e6), shallow = beyond.every((c) => (s > 0 ? at - c[i] : c[i + 2] - at) < 700), side = !shallow ? [] : beyond.flatMap((c) => [[c[1 - i], Math.min(c[3 - i], from - 60)], [Math.max(c[1 - i], to + 60), c[3 - i]]].filter(([a, b]) => b - a > 400).map(([a, b]) => (i ? [a, c[1], b, c[3]] : [c[0], a, c[2], b]).map(Math.round)));
    room.rects = mainPart([...clip(room.rects, i, at, s, from, to), ...side]); room.area = +size(room.rects).toFixed(2);
  }
  const mid = (from + to) / 2, here = (o) => (o.dir === dir ? Math.abs(o.at - at) < 450 && Math.min(o.to, to) - Math.max(o.from, from) > 100 : o.at > from - 200 && o.at < to + 200 && Math.abs((o.from + o.to) / 2 - at) < to - from);
  flat.openings = flat.openings.filter((o) => o.a !== 'out' && o.b !== 'out' && !here(o) && [o.a, o.b].every((id) => flat.rooms.some((q) => q.id === id))); flat.windows = flat.windows.filter((w) => !here(w) && flat.rooms.some((q) => q.id === w.room));
  flat.openings.push({ a: 'out', b: room.id, dir, at: Math.round(at), from: Math.round(from), to: Math.round(to) }); return true;
}

/** The part of a room on one side (s) of a line, as one piece that touches the stretch from - to where there is any. i: 1 for a level line. */
function clip(rects, i, at, s, from, to) {
  const parts = rects.map((c) => { const q = c.slice(); if (s > 0) q[i] = Math.max(q[i], Math.round(at)); else q[i + 2] = Math.min(q[i + 2], Math.round(at)); return q; }).filter((q) => q[i + 2] - q[i] > 1);
  const got = parts.filter((q) => q[1 - i] < to && q[3 - i] > from); for (let n = -1; n !== got.length;) { n = got.length; for (const q of parts) if (!got.includes(q) && got.some((c) => mainPart([c, q]).length > 1)) got.push(q); } return got;
}

/** Where a wall is drawn between two names in one space: { cut, parts, door }, or null. A wall is ink over most of the width, or a nib at
 *  both ends of it. */
function wallBetween(rects, m, odd, ink, M, mm) {
  let best = null; const box = boxOf(rects), step = Math.max(mm, 20);
  for (const i of [0, 1]) for (let p = box[i] + 600; p < box[i + 2] - 600; p += mm / 2) {
    const on = (t) => [0, mm, -mm].some((o) => (i ? ink(t / mm + M, (p + o) / mm + M) : ink((p + o) / mm + M, t / mm + M))), within = (t) => rects.some((r) => (i ? t > r[0] && t < r[2] && p > r[1] && p < r[3] : p > r[0] && p < r[2] && t > r[1] && t < r[3]));
    let from = null; for (let t = box[1 - i]; t <= box[3 - i] + step; t += step) {
      if (within(t)) { if (from === null) from = t; continue; } if (from === null) continue; const to = t; let all = 0, dark = 0, run = null, gap = [0, 0]; const line = [];
      for (let u = from + step / 2; u < to; u += step) { const now = on(u); line.push(now); all++; if (now) { dark++; run = null; } else { run ??= u; if (u - run > gap[1] - gap[0]) gap = [run, u]; } }
      const nib = Math.ceil(250 / step), ends = [line.slice(1, nib), line.slice(-nib, -1)].every((l) => l.every(Boolean)), much = dark / all;
      if (to - from > 1000 && (much > 0.62 || (ends && much > 0.3 && gap[1] - gap[0] > (to - from) * 0.4)) && (!best || much > best.much + 0.02)) { const cut = { dir: i ? 'x' : 'y', at: Math.round(p), from: Math.round(from - step), to: Math.round(to) }, parts = splitRects(rects, cut); if (parts && parts.some((q) => holds(q, m, mm) && !holds(q, odd, mm)) && parts.some((q) => holds(q, odd, mm) && !holds(q, m, mm) && (odd.kind !== 'study' || areaOf(q) < 14))) best = { much, cut, parts, door: gap[1] - gap[0] > 600 ? gap : null }; }
      from = null;
    }
  }
  return best;
}

const boxOf = (r) => [Math.min(...r.map((q) => q[0])), Math.min(...r.map((q) => q[1])), Math.max(...r.map((q) => q[2])), Math.max(...r.map((q) => q[3]))];
const holds = (rects, m, mm) => rects.some((r) => m.x * mm > r[0] && m.x * mm < r[2] && m.y * mm > r[1] && m.y * mm < r[3]);

const ONCE = ['living', 'kitchen', 'main', 'shelter'];
/** The door in a glass partition, [from, to] along a cut, or null. Such glass is drawn as a bright strip between two thin lines; where the strip stops for the width of a door, there is the door. */
function doorInGlass(cut, tone, M, mm) {
  const across = cut.dir === 'x', far = Math.round(130 / mm), step = Math.max(mm, 15), stretch = []; let all = 0, glass = 0;
  for (let t = cut.from + 60; t < cut.to - 60; t += step) {
    const line = []; for (let o = -far; o <= far; o++) line.push(across ? tone(t / mm + M, cut.at / mm + o + M) : tone(cut.at / mm + o + M, t / mm + M));
    const pane = line.some((v, i) => i > 1 && i < line.length - 2 && v > Math.min(...line.slice(Math.max(0, i - 4), i)) + 42 && v > Math.min(...line.slice(i + 1, i + 5)) + 42); all++; if (pane || Math.min(...line) < 90) { glass++; stretch.push(null); } else stretch.push(t);
  }
  let best = null, from = null; for (const t of [...stretch, null]) { if (t !== null) { from ??= t; best = !best || t - from > best[1] - best[0] ? [from, t] : best; } else from = null; }
  return best && glass > all * 0.25 && best[1] - best[0] > 550 && best[1] - best[0] < 1300 ? best : null;
}

/** The way from the kitchen to its yard is a door, often in a glass partition. Read as wide as the yard, it is looked for once more; where it is not found the customer is asked. */
export function yardDoors(flat, tone, M, mm) {
  for (const o of flat.openings) {
    const kinds = [o.a, o.b].map((id) => (flat.rooms.find((r) => r.id === id) || {}).kind); if (o.path || o.to - o.from < 1200 || !kinds.includes('yard') || !kinds.includes('kitchen')) continue;
    const door = doorInGlass(o, tone, M, mm); if (door) Object.assign(o, { from: Math.round(door[0]), to: Math.round(door[1]), wide: false }); else o.unsure = true;
  }
}

/** Two different names in one room: it is divided at the wall drawn between them, or else at its narrowest place, where the door
 *  between the two was missed. Two named rooms that are open to each other over their full width are looked at as one. tone: how light the picture is at a dot. */
export function splitNamedRooms(flat, marks, mm, ink = () => false, M = 0, tone = null) {
  const list = marks.filter((m) => m.kind !== 'air'), divide = (room, m, odd, { cut, parts, door }) => {
    const fresh = applySplit(flat, room, parts, cut), way = flat.openings[flat.openings.length - 1]; if (door) Object.assign(way, { from: Math.round(door[0]), to: Math.round(door[1]), wide: door[1] - door[0] > 1250 }); for (const q of [room, fresh]) q.kind = holds(q.rects, m, mm) ? m.kind : odd.kind;
  };
  for (const o of flat.openings.filter((q) => q.to - q.from > 1800)) {
    const [a, b] = [o.a, o.b].map((id) => flat.rooms.find((q) => q.id === id)), [m, odd] = [a, b].map((q) => q && list.find((k) => k.kind === q.kind && holds(q.rects, k, mm))); if (!m || !odd || m.kind === odd.kind || ![m, odd].every((k) => ['living', 'kitchen', 'yard', 'balcony'].includes(k.kind))) continue;
    const i = o.dir === 'x' ? 1 : 0, near = (q) => [q[i], q[i + 2]], gap = a.rects.flatMap((p) => b.rects.map((q) => { const lo = Math.min(near(p)[1], near(q)[1]), hi = Math.max(near(p)[0], near(q)[0]), from = Math.max(p[1 - i], q[1 - i]), to = Math.min(p[3 - i], q[3 - i]); return hi - lo < 500 && hi >= lo && to - from > 900 ? (i ? [from, lo, to, hi] : [lo, from, hi, to]) : null; })).filter(Boolean);
    const both = [...a.rects, ...b.rects, ...gap.filter((q) => q[2] > q[0] && q[3] > q[1])], found = gap.length && wallBetween(both, m, odd, ink, M, mm); if (!found || Math.abs(found.cut.at - o.at) < 400 || found.cut.dir !== o.dir) continue;
    a.rects = both; flat.rooms = flat.rooms.filter((q) => q !== b); flat.openings = flat.openings.filter((q) => q !== o).map((q) => ({ ...q, a: q.a === b.id ? a.id : q.a, b: q.b === b.id ? a.id : q.b })); flat.windows.forEach((w) => { if (w.room === b.id) w.room = a.id; }); divide(a, m, odd, found);
  }
  for (let go = 0; go < 6; go++) {
    let done = true; for (const room of [...flat.rooms]) for (const m of list) for (const odd of list) {
      if (room.kind !== m.kind || odd.kind === m.kind || (ONCE.includes(odd.kind) && flat.rooms.some((q) => q.kind === odd.kind)) || !holds(room.rects, m, mm) || !holds(room.rects, odd, mm)) continue; const wall = wallBetween(room.rects, m, odd, ink, M, mm); let best = wall && wall.much > 0.62 ? wall : null;
      if (!best) for (const cut of cutsOf(room.rects)) { const parts = cut.to - cut.from < ([m, odd].some((k) => k.kind === 'yard') ? 2400 : 1600) && (!best || cut.to - cut.from < best.cut.to - best.cut.from) && splitRects(room.rects, cut); if (parts && parts.some((p) => holds(p, m, mm) && !holds(p, odd, mm)) && parts.some((p) => holds(p, odd, mm) && !holds(p, m, mm))) best = { cut, parts }; }
      if (best ||= wall) { if (tone && !best.door) best.door = doorInGlass(best.cut, tone, M, mm); const open = !best.door; divide(room, m, odd, best); if (open) flat.openings[flat.openings.length - 1].unsure = true; done = false; }   // open over its full width, or a door that was not seen: the customer knows
    }
    if (done) break;
  }
}

/** Floor that stands apart from the home and has no name is not part of it: a wall stub or a bin outside. Nor is a shared corridor. */
export function dropStray(flat, marks, mm) {
  const far = (q) => flat.rooms.every((o) => o === q || q.rects.every((r) => o.rects.every((c) => Math.max(c[0] - r[2], r[0] - c[2], c[1] - r[3], r[1] - c[3]) > 500)));
  const stray = flat.rooms.filter((q) => !marks.some((m) => m.kind !== 'air' && holds(q.rects, m, mm)) && (marks.some((m) => m.kind === 'air' && holds(q.rects, m, mm)) || (q.area < 4 && far(q)))).map((q) => q.id); if (!stray.length) return;
  flat.rooms = flat.rooms.filter((q) => !stray.includes(q.id)); flat.openings = flat.openings.filter((o) => !stray.includes(o.a) && !stray.includes(o.b)); flat.windows = flat.windows.filter((w) => !stray.includes(w.room));
}

/** A small room with a bite out of its corner where a door leaf or a basin is drawn: the corner belongs to it, unless it is solid wall. */
export function fillCorners(flat, ink, M, mm) {
  for (const room of flat.rooms) {
    if (!['bath', 'store', 'shelter', 'yard'].includes(room.kind)) continue; const r = room.rects, box = boxOf(r);
    let all = 0, open = 0, dark = 0; for (let y = box[1] + 20; y < box[3]; y += 40) for (let x = box[0] + 20; x < box[2]; x += 40) { all++; const q = roomAt(flat, x, y); if (q === room) continue; open++; if (q || ink(x / mm + M, y / mm + M)) dark++; }
    if (open && open < all * 0.1 && dark < open * 0.5) { room.rects = [box]; room.area = +(((box[2] - box[0]) * (box[3] - box[1])) / 1e6).toFixed(2); }
  }
}

/** A doorway drawn inside a room: the small floor beyond it belongs to the room it leads to. */
function pastDoors(flat) {
  const close = (p, q) => p.some((a) => q.some((b) => Math.max(a[0], b[0]) - Math.min(a[2], b[2]) < 300 && Math.max(a[1], b[1]) - Math.min(a[3], b[3]) < 300 && Math.max(Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])) > 300));
  for (const o of flat.openings) {
    const [a, b] = [o.a, o.b].map((id) => flat.rooms.find((q) => q.id === id)), i = o.dir === 'x' ? 0 : 1, mid = (o.from + o.to) / 2; if (!a || !b) continue;
    for (const [room, next] of [[a, b], [b, a]]) {
      const r = room.rects.find((q) => q[1 - i] < o.at - 50 && q[3 - i] > o.at + 50 && q[i] < mid && q[i + 2] > mid), parts = r && splitRects(room.rects, { dir: o.dir, at: o.at, from: r[i], to: r[i + 2] }); if (!parts) continue;
      const [less, rest] = parts.sort((p, q) => areaOf(p) - areaOf(q)); if (areaOf(less) > 2 || areaOf(less) < 0.4 || !close(less, next.rects)) continue;
      room.rects = rest; room.area = +areaOf(rest).toFixed(2); next.rects = [...next.rects, ...less]; next.area = +areaOf(next.rects).toFixed(2); break;
    }
  }
}

/** One doorway is kept once, and a doorway with the same room on both sides of it is no doorway. */
export function soundDoors(flat) {
  pastDoors(flat);
  const kept = [], within = (o) => { const met = new Set(); for (const k of [0.15, 0.5, 0.85]) for (const d of [-350, -120, 120, 350]) { const t = o.from + (o.to - o.from) * k; met.add(o.dir === 'x' ? roomAt(flat, t, o.at + d) : roomAt(flat, o.at + d, t)); } return met.size === 1 && !met.has(null) && !met.has(undefined); };
  for (const o of flat.openings) if (!within(o) && !kept.some((k) => k.dir === o.dir && [k.a, k.b].includes(o.a) && [k.a, k.b].includes(o.b) && Math.abs(k.at - o.at) < 300 && Math.min(k.to, o.to) > Math.max(k.from, o.from))) kept.push(o);
  flat.openings = kept;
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

/** Rooms that still have no way in: a folding door, a sliding door, or a swing that words are printed over, is looked for along the walls
 *  they share with their neighbours. Less of it is seen than of a clear door, so it is marked unsure and the customer is asked.
 *  A kitchen or a balcony needs its way to the rooms people walk through, also when another door of it was seen. ink(x, y) in pixels. */
export function readFaintDoors(flat, ink, M, mm) {
  const on = (x, y) => { for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (ink(x + i, y + j)) return true; return false; };
  const PAST = { kitchen: ['living', 'hall'], balcony: ['living', 'main', 'bedroom'] };
  // a gap in a wall with no door seen in it: into a room that has a door, the drawn one may be beside it
  const kind = (id) => (flat.rooms.find((r) => r.id === id) || {}).kind, bare = flat.openings.filter((o) => o.bare && [o.a, o.b].some((id) => ['yard', 'bath', 'store', 'shelter', 'main', 'bedroom'].includes(kind(id)))); flat.openings = flat.openings.filter((o) => !bare.includes(o));
  for (const room of flat.rooms) {
    const to = PAST[room.kind], over = bare.filter((o) => o.a === room.id || o.b === room.id), next = flat.rooms.filter((q) => q !== room && (over.length ? over.some((o) => o.a === q.id || o.b === q.id) : !to || to.includes(q.kind))), ways = flat.openings.filter((o) => o.a === room.id || o.b === room.id);
    if (['living', 'hall'].includes(room.kind) || ways.some((o) => !to || next.some((q) => q.id === o.a || q.id === o.b))) continue;
    let best = null; const keep = (door) => { if (!best || door.sure > best.sure) best = door; };
    for (const q of next) for (const b of between(room, q)) {
      const across = b[2] - b[0] > b[3] - b[1], [lo, hi, near, far] = across ? [b[0], b[2], b[1], b[3]] : [b[1], b[3], b[0], b[2]], put = (look) => (t, a) => (across ? look(t / mm + M, a / mm + M) : look(a / mm + M, t / mm + M));
      const wall = { a: room.id, b: q.id, dir: across ? 'x' : 'y', at: Math.round((near + far) / 2) }; for (const look of [foldedOrSwung, slidOpen]) { const way = look(put(look === slidOpen ? ink : on), lo, hi, near, far, mm); if (way) keep({ ...wall, ...way }); }
    }
    if (best) { const { sure, ...door } = best; flat.openings.push({ ...door, unsure: true }); }
  }
  for (const o of bare) if (!flat.openings.some((q) => [q.a, q.b].includes(o.a) && [q.a, q.b].includes(o.b))) flat.openings.push({ ...o, unsure: true });
  for (const o of flat.openings) delete o.bare;
}

/** The zigzag of a folding door, or part of a swing, beside the wall from lo to hi between near and far. at(t, a): a line passes here. */
function foldedOrSwung(at, lo, hi, near, far, mm) {
  let best = null; const seen = (points) => points.reduce((n, [t, a]) => n + at(t, a), 0) / points.length, steps = Array.from({ length: 14 }, (_, i) => (i + 1) / 15);
  for (let wide = 600; wide <= 950; wide += 50) for (let from = lo - 50; from + wide <= hi + 50; from += Math.max(mm, 15)) for (const side of [-1, 1]) for (const face of [side < 0 ? near : far, (near + far) / 2]) {
    const keep = (sure) => { if (sure > 0.68 && (!best || sure > best.sure)) best = { sure, from: Math.round(from), to: Math.round(from + wide) }; };
    for (const tall of [0.36, 0.43, 0.5]) { const halves = [0, 1].map((h) => seen(steps.filter((k) => (k < 0.5 ? 0 : 1) === h).map((k) => [from + k * wide, face + side * (k < 0.5 ? k : 1 - k) * 2 * tall * wide]))); keep(Math.min(...halves) - 0.05); }
    for (const turn of [-1, 1]) { const hinge = turn > 0 ? from : from + wide; if (seen(steps.map((k) => [hinge, face + side * wide * (0.15 + k * 0.8)])) > 0.85) keep(seen(steps.map((k) => [hinge + turn * wide * Math.cos(k * Math.PI / 2), face + side * wide * Math.sin(k * Math.PI / 2)]))); }
  }
  return best;
}

/** The longest stretch where the wall itself stops and no more than one thin line, a sliding panel or a step in the floor, runs on. */
function slidOpen(at, lo, hi, near, far, mm) {
  let best = null, from = null, last = null, walls = 0;
  for (let t = lo; t <= hi + mm; t += mm) {
    let dark = 0, lines = 0, was = false; for (let a = near - 40; a <= far + 40; a += mm) { const now = at(t, a); if (now) { dark += mm; if (!was) lines++; } was = now; }
    const open = t <= hi && lines < 2 && dark < 70; if (open) { from ??= t; last = t; continue; } if (t < hi) walls++; if (from === null || (t <= hi && t - last < 130)) continue;
    if (last - from > 600 && last - from < 3600 && (!best || last - from > best.to - best.from)) best = { sure: 0.7, from: Math.round(from), to: Math.round(last) }; from = null;
  }
  return walls * mm > 150 ? best : null;
}

/** A name on the sheet without a room: the space around the name becomes that room. */
export function addNamedRooms(flat, gray, W, H, M, mm, marks) {
  const dark = (most) => (x, y) => { const i = Math.round(x / mm + M), j = Math.round(y / mm + M); return i >= 0 && j >= 0 && i < W && j < H && gray[j * W + i] < most; };
  for (const m of marks) if (m.kind !== 'air' && !roomAt(flat, m.x * mm, m.y * mm)) {
    const box = [170, 205].reduce((got, most) => got || growRoom(flat, dark(most), m.x * mm, m.y * mm, mm, [(W - 2 * M) * mm, (H - 2 * M) * mm], m.kind === 'bath' ? 1.7 : 0.9), null);   // lines are paler on a photo
    if (!box) continue;
    addRoom(flat, [box], m.kind);
  }
}

/** Windows on a sheet with printed names: where the outer wall is drawn with a pane between its two lines, or with panes that swing out.
 *  leaves: small swings. grey: how light the sheet is at a place; on a small picture the lines of a window touch, yet each is darker than
 *  the paper between them. A living room or a bedroom with no such place keeps a likely one, marked unsure. */
export function readSheetWindows(flat, ink, grey, M, mm, leaves = []) {
  const step = 50, beyond = behind(flat), seen = flat.windows; flat.windows = [];
  for (const room of flat.rooms) {
    const found = [], maybe = [], lit = ['living', 'main', 'bedroom'].includes(room.kind), ways = flat.openings.filter((o) => o.a === room.id || o.b === room.id); for (const e of edgesOf(room.rects)) {
      // the edge of a counter or a sink: the same room runs on to the wall beside it
      const i = e.dir === 'x' ? 1 : 0, nook = !lit && room.rects.some((r) => { const past = e.out > 0 ? r[i + 2] - e.at : e.at - r[i]; return past > 150 && past < 900; }); if (nook) continue;
      const free = [], put = (from, to) => found.push({ room: room.id, dir: e.dir, at: e.at, out: e.out, from: Math.round(from), to: Math.round(to) });
      // the open leaf of a door that lies along a wall is one line more, not a pane, unless it is seen further into the room
      const apart = (t) => { for (let o = 150; o <= 360; o += mm / 2) if (grey(...(e.dir === 'x' ? [t / mm + M, (e.at - e.out * o) / mm + M] : [(e.at - e.out * o) / mm + M, t / mm + M])) < 165) return true; return false; };
      const leaf = (t) => ways.some((o) => o.dir !== e.dir && Math.abs(o.at - t) < 1e4 && besideDoor({ dir: e.dir, at: e.at, from: t, to: t }, o)) && !apart(t);
      let from = null, last = null; const end = () => { if (from !== null && last - from >= (room.kind === 'bath' ? 450 : 550)) put(from, last); from = null; };
      for (let t = e.from + step; t < e.to; t += step) {
        let lines = 0, solid = 0, n = 0, top = 0, dip = 255; for (let o = -140; o <= 330; o += mm / 2) {
          const at = e.dir === 'x' ? [t / mm + M, (e.at + e.out * o) / mm + M] : [(e.at + e.out * o) / mm + M, t / mm + M], v = grey(...at); n++; if (ink(...at)) solid++;
          if (dip < 255 ? v > dip + 20 : false) { lines++; dip = 255; top = v; } else if (v < top - 20 && v < 205) dip = Math.min(dip, v); else top = Math.max(top, v);
        }
        const open = solid < n * 0.5 && !leaf(t) && !beyond(e.dir, e.at, t, e.out, room.id) && !flat.openings.some((o) => o.dir === e.dir && Math.abs(o.at - e.at) < 450 && t > o.from - 100 && t < o.to + 100), pane = open && lines > 2; free.push(open && lines ? solid / n : -9);
        if (pane) { if (from === null) from = t; last = t; } else if (from !== null && t - last > 360) end();   // a bathroom's high window is drawn with a broken line
      }
      end();
      // panes that swing out stand side by side, with nothing but open air before them
      const air = (t) => [300, 700, 1100, 1500].every((o) => !roomAt(flat, ...(e.dir === 'x' ? [t, e.at + e.out * o] : [e.at + e.out * o, t])));
      const panes = leaves.map((s) => ({ side: s.side, horiz: s.horiz, at: ((s.a - M) * mm - e.at) * e.out, lo: (Math.min(s.t, s.t + s.turn * s.r) - M) * mm, hi: (Math.max(s.t, s.t + s.turn * s.r) - M) * mm })).filter((s) => s.horiz === (e.dir === 'x') && s.side === e.out && s.at > -100 && s.at < 450 && s.lo > e.from - 100 && s.hi < e.to + 100 && air((s.lo + s.hi) / 2)).sort((p, q) => p.lo - q.lo);
      const rows = []; for (const q of panes) { const row = rows[rows.length - 1]; if (row && q.lo - row.hi < 250) { row.hi = Math.max(row.hi, q.hi); row.n++; } else rows.push({ lo: q.lo, hi: q.hi, n: 1 }); }
      for (const q of rows) if (q.n > 1 && q.hi - q.lo > 800 && !ways.some((o) => o.dir === e.dir && Math.abs(o.at - e.at) < 450 && o.from < q.hi && o.to > q.lo)) { for (const w of found.filter((w) => w.at === e.at && w.dir === e.dir && w.from < q.hi && w.to > q.lo)) { found.splice(found.indexOf(w), 1); q.lo = Math.min(q.lo, w.from); q.hi = Math.max(q.hi, w.to); } put(Math.max(q.lo, e.from + 60), Math.min(q.hi, e.to - 60)); }
      for (let i = 0; i + 24 <= free.length; i++) maybe.push({ ink: free.slice(i, i + 24).reduce((a, b) => a + b, 0), room: room.id, dir: e.dir, at: e.at, out: e.out, from: Math.round(e.from + (i + 1) * step), to: Math.round(e.from + (i + 24) * step) });
    }
    const before = seen.filter((w) => w.room === room.id);
    // a living room or a bedroom always has one: on a small picture its thin lines run together, and it is the darkest part of the wall
    if (!found.length && lit) { const { ink: dark, ...best } = maybe.sort((a, b) => b.ink - a.ink)[0] || { ink: -1 }; if (flat.way === 'names' && before.length) found.push({ ...before.sort((a, b) => b.to - b.from - a.to + a.from)[0], unsure: true }); else if (dark > 0) found.push(flat.way === 'names' ? { ...best, unsure: true } : best); }
    flat.windows.push(...(found.length || flat.way === 'names' ? found : before));
  }
}

/** Between living room, hallway and kitchen a gap in the wall can have no door at all. Where the plan draws no leaf with its swing and no panel across the gap, the way is open. */
export function openWays(flat, sheet, W, H, M, mm) {
  const kind = (id) => (flat.rooms.find((r) => r.id === id) || {}).kind, free = flat.openings.filter((o) => !o.path && [o.a, o.b].every((id) => ['living', 'hall', 'kitchen'].includes(kind(id))) && o.to - o.from > 700); if (!free.length) return;
  const swings = clearSwings(findSwings(sheet, W, H, mm, [560, 1100]), sheet, W);
  for (const o of free) {
    const width = o.to - o.from, mid = (o.from + o.to) / 2, hung = swings.some((s) => s.horiz === (o.dir === 'x') && Math.abs((s.a - M) * mm - o.at) < 300 && Math.abs((s.t + (s.turn * s.r) / 2 - M) * mm - mid) < width / 2);
    // the leaf alone, standing at one end of the gap: part of its swing can be gone with the letters
    const at = (t, d) => { const [x, y] = o.dir === 'x' ? [t, o.at + d] : [o.at + d, t]; return sheet.drawn(x / mm + M, y / mm + M); }, leaf = [o.from, o.to].some((end) => [1, -1].some((side) => { for (let t = end - 130; t <= end + 130; t += mm) { let n = 0; for (let k = 0.2; k < 0.9; k += 0.05) if (at(t, side * width * k)) n++; if (n > 12 && !at(t, side * width * 1.25) && !at(t, side * width * 1.35)) return true; } return false; }));
    let line = 0, all = 0; for (let t = o.from + width * 0.12; t < o.to - width * 0.12; t += 40) { all++; for (let d = -160; d <= 160; d += mm) { const [x, y] = o.dir === 'x' ? [t, o.at + d] : [o.at + d, t]; if (sheet.drawn(x / mm + M, y / mm + M) || sheet.ink(x / mm + M, y / mm + M)) { line++; break; } } }
    if (o.wide ? line > all * 0.8 : !hung && !leaf && line < all * 0.35) o.wide = !o.wide;   // a side taken as open can have a sliding door drawn along it
  }
}
