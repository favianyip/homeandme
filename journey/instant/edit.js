// Home & Me instant design: the small corrections a customer can make to a plan that was read.
// Pure functions on a flat in the "hnm-flat-v1" form, or "hnm-flat-v2" when it has slanted or round walls. Each one changes the flat it is given.
import { formatOf, handOf, lay, onFloor, outward, wallEdges } from './bends.js';
import { asOne, boxBent, cutBent, narrower, piece, shared, slantedFaces } from './bent-edit.js';
import { applySplit, areaOf, cutsOf, mainPart, mergeRects, splitRects } from './read-plan.js';
import { beside, far, long, mix } from './shapes.js';

/** Rooms that are closed off by a wall with a door. */
const CLOSED = ['main', 'bedroom', 'study', 'bath', 'shelter', 'store', 'yard'];
const other = (o, id) => (o.a === id ? o.b : o.a);
const roomOf = (flat, o) => flat.rooms.find((r) => r.id === o.room || r.id === o.a) || flat.rooms.find((r) => r.id === o.b);
const middle = (o) => (o.path ? mix(o.path[0], o.path.at(-1), 0.5) : o.dir === 'x' ? [(o.from + o.to) / 2, o.at] : [o.at, (o.from + o.to) / 2]), wideness = (o) => (o.path ? long(o.path) : o.to - o.from);
/** Do two doors or windows lie over each other, by at least `lap` mm in walls no more than `by` apart? */
const meets = (o, p, by, lap) => (o.path || p.path ? far(middle(o), middle(p)) < (wideness(o) + wideness(p)) / 2 : o.dir === p.dir && Math.abs(o.at - p.at) <= by && Math.min(o.to, p.to) - Math.max(o.from, p.from) >= lap);
/** A wide opening becomes a door in the middle of it. */
function narrow(flat, o) { if (o.path) { lay(o, narrower(o.path, 850), roomOf(flat, o)); return; } const m = (o.from + o.to) / 2, w = Math.min(425, (o.to - o.from) / 2); o.from = m - w; o.to = m + w; }

/** Rename a room. An open side turns into a wall with a door when the new room needs one, and back again. */
export function setKind(flat, id, kind) {
  const room = flat.rooms.find((r) => r.id === id); room.kind = kind;
  for (const o of flat.openings) {
    if (o.a !== id && o.b !== id) continue; const kinds = [kind, (flat.rooms.find((r) => r.id === other(o, id)) || {}).kind], shut = kinds.some((k) => CLOSED.includes(k));
    if (o.wide && shut) { o.side = o.path || [o.from, o.to]; narrow(flat, o); o.wide = false; } else if (o.side && !shut) { if (o.side[0].length) lay(o, o.side, roomOf(flat, o)); else [o.from, o.to] = o.side; delete o.side; o.wide = true; }
  }
  return flat;
}

/** Take away something that is not part of the flat, such as an air-con ledge or a neighbour's room. */
export function removeRoom(flat, id) { flat.rooms = flat.rooms.filter((r) => r.id !== id); flat.openings = flat.openings.filter((o) => o.a !== id && o.b !== id); flat.windows = flat.windows.filter((w) => w.room !== id); flat.format = formatOf(flat); return flat; }

/** Rooms that stand next to this one, with at most a wall between them. */
export function neighbours(flat, id) { const room = flat.rooms.find((r) => r.id === id); return flat.rooms.filter((r) => r !== room && oneOf(room, r)); }
/** The strips of straight wall between two rooms. */
export function between(a, b) {
  const out = [], eb = wallEdges(b);
  for (const e of wallEdges(a)) for (const f of eb) {
    if (e.dir !== f.dir || e.out === f.out) continue; const gap = (f.at - e.at) * e.out, from = Math.max(e.from, f.from), to = Math.min(e.to, f.to); if (gap < -2 || gap > 350 || to - from < 500) continue;
    const lo = Math.min(e.at, f.at), hi = Math.max(e.at, f.at); out.push(e.dir === 'x' ? [from, lo, to, hi] : [lo, from, hi, to]);
  }
  return out;
}

/** Two rooms as one floor: { rects, area } and, with a slanted or round wall, { bends }. null when they do not stand side by side. */
function oneOf(a, b) {
  const fill = between(a, b); if (a.bends || b.bends) return asOne(a, b, fill.filter((q) => q[2] > q[0] && q[3] > q[1]), fill.length); return fill.length ? { rects: [...a.rects, ...b.rects, ...fill.filter((q) => q[2] > q[0] && q[3] > q[1])], area: +(a.area + b.area).toFixed(2) } : null;
}

/** Make two rooms one. The wall between them goes. */
export function joinRooms(flat, id, into) {
  const a = flat.rooms.find((r) => r.id === into), b = flat.rooms.find((r) => r.id === id), one = oneOf(a, b); if (!one) return flat; delete a.bends; Object.assign(a, one); flat.rooms = flat.rooms.filter((r) => r !== b);
  flat.openings = flat.openings.filter((o) => !((o.a === id && o.b === into) || (o.b === id && o.a === into))); for (const o of flat.openings) { if (o.a === id) o.a = into; if (o.b === id) o.b = into; } for (const w of flat.windows) if (w.room === id) w.room = into; flat.format = formatOf(flat); return flat;
}

/** Both halves of a divided room need an answer of their own: what was said about the whole no longer counts. The new one is first taken for a room the flat still lacks.
 *  Where only one half leads to a bedroom, the kitchen was read together with the passage, and that half is the passage. */
function divide(flat, room, parts, cut, kind) {
  const fresh = applySplit(flat, room, parts.map((p) => p.rects || p), cut); for (const p of parts) if (p.rects) { const r = p.rects === fresh.rects ? fresh : room; r.area = p.area; if (p.bends) r.bends = p.bends; else delete r.bends; } flat.format = formatOf(flat); const lack = missing(flat); fresh.kind = lack && lack !== 'door' ? lack : kind;
  const leads = (r) => flat.openings.some((o) => flat.rooms.some((q) => ['main', 'bedroom'].includes(q.kind) && q !== fresh && ((o.a === r.id && o.b === q.id) || (o.b === r.id && o.a === q.id)))); if (room.kind === 'kitchen' && !(lack && lack !== 'door') && leads(room) !== leads(fresh)) { const [way, rest] = leads(room) ? [room, fresh] : [fresh, room]; way.kind = 'hall'; rest.kind = 'kitchen'; }
  for (const k of ['said', 'sure', 'unsure', 'dark']) delete room[k]; return fresh;
}

/** Divide a room along a line drawn by hand, from p to q. Returns the new room, or null when the line does not cut it. */
export function cutRoom(flat, p, q) {
  const dir = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? 'x' : 'y', x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, at = dir === 'x' ? y : x, along = dir === 'x' ? x : y, inside = (r, a, t) => r.rects.some((k) => (dir === 'x' ? t >= k[0] && t <= k[2] && a >= k[1] && a <= k[3] : a >= k[0] && a <= k[2] && t >= k[1] && t <= k[3]));
  const room = flat.rooms.find((r) => inside(r, at, along) || (r.bends && onFloor(r, x, y))); if (!room) return null; if (room.bends) { const made = cutBent(room, dir, at, along); return made && divide(flat, room, made.parts, made.cut, 'kitchen'); }
  // a corner near the line is where a wall would be built
  const near = cutsOf(room.rects).filter((c) => c.dir === dir && Math.abs(c.at - at) < 350 && c.from <= along && c.to >= along).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
  let cut = near; if (!cut) { let a = along, b = along; while (inside(room, at, a - 10) && along - a < 30000) a -= 10; while (inside(room, at, b + 10) && b - along < 30000) b += 10; // the steps stop just short of the wall: the cut runs right up to it, or the two halves would still meet in the gap
    const i = dir === 'x' ? 0 : 1, wall = (v) => room.rects.flatMap((r) => [r[i], r[i + 2]]).sort((m, n) => Math.abs(m - v) - Math.abs(n - v))[0]; cut = { dir, at: Math.round(at), from: wall(a), to: wall(b) }; }
  const parts = splitRects(room.rects, cut); if (!parts) return null; return divide(flat, room, parts, cut, 'kitchen');
}

/** Take the part of a room inside a box drawn by hand out as a room of its own: for a room that another one goes round. Its sides move to walls close by. */
export function boxRoom(flat, p, q) {
  const box = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])], over = (r) => [Math.max(r[0], box[0]), Math.max(r[1], box[1]), Math.min(r[2], box[2]), Math.min(r[3], box[3])], real = (r) => r[2] - r[0] > 1 && r[3] - r[1] > 1;
  const room = flat.rooms.map((r) => ({ r, in: areaOf(r.rects.map(over).filter(real)) })).sort((a, b) => b.in - a.in)[0].r; if (room.bends) { const parts = boxBent(room, box); if (!parts) return null; const fresh = divide(flat, room, parts, {}, 'bedroom'); flat.openings.pop(); return fresh; } for (const i of [0, 1, 2, 3]) { const near = room.rects.flatMap((r) => [r[i % 2], r[(i % 2) + 2]]).sort((a, b) => Math.abs(a - box[i]) - Math.abs(b - box[i]))[0]; if (Math.abs(near - box[i]) < 350) box[i] = near; }
  // where two walls do not quite line up, a sliver of floor can stay behind on the far side: it belongs to neither
  const whole = areaOf(room.rects), inner = mainPart(room.rects.map(over).filter(real)), outer = mainPart(room.rects.flatMap((r) => { const o = over(r); return real(o) ? [[r[0], r[1], r[2], o[1]], [r[0], o[3], r[2], r[3]], [r[0], o[1], o[0], o[3]], [o[2], o[1], r[2], o[3]]].filter(real) : [r]; }));
  if (areaOf(inner) < 1 || areaOf(outer) < 1 || areaOf(inner) + areaOf(outer) < whole - 0.6) return null;
  const fresh = divide(flat, room, [mergeRects(inner), mergeRects(outer)], {}, 'bedroom'); flat.openings.pop(); return fresh;
}

/** Give the plan its true size again when the customer corrects the floor area. */
export function resize(flat, sqm) {
  const k = Math.sqrt(sqm / flat.sqm), n = (v) => Math.round(v * k), line = (l) => l.map((p) => p.map(n)); for (const r of flat.rooms) { r.rects = r.rects.map((q) => q.map(n)); if (r.bends) r.bends = r.bends.map((b) => ({ wall: line(b.wall), back: line(b.back) })); r.area = +(r.area * k * k).toFixed(2); } for (const o of [...flat.openings, ...flat.windows]) { o.at = n(o.at); o.from = n(o.from); o.to = n(o.to); delete o.gap; delete o.reach; if (o.path) o.path = line(o.path); if (o.side) o.side = o.side[0].length ? line(o.side) : o.side.map(n); }
  for (const m of flat.lost || []) { m.x = n(m.x); m.y = n(m.y); } for (const u of flat.unread || []) { u.box = u.box.map(n); u.at = u.at.map(n); u.rects = line(u.rects); } for (const b of [...(flat.bent || []), ...(flat.straight || [])]) { b.box = b.box.map(n); b.line = line(b.line); if (b.thick) b.thick = n(b.thick); } flat.mmPerPx *= k; flat.sqm = sqm; delete flat.printed; return flat;
}

const inside = (r, x, y) => r.rects.some((q) => x > q[0] && x < q[2] && y > q[1] && y < q[3]), OUT = (o) => o.a === 'out' || o.b === 'out';

/** What the flat still needs before it can be built: 'living', 'kitchen', 'bath', 'bedroom', 'door', or '' when it is complete. */
export function missing(flat) {
  const has = (...kinds) => flat.rooms.some((r) => kinds.includes(r.kind)); if (!has('living')) return 'living'; if (!has('kitchen')) return 'kitchen'; if (!has('bath')) return 'bath'; if (!has('main', 'bedroom')) return 'bedroom'; return flat.openings.some(OUT) ? '' : 'door';
}

/** Whether nobody can walk from the main door to the outside: a shaft or a closed space lies behind it. Looked at every 100 mm, with room for a person. */
function shutIn(flat, door) {
  const step = 100, body = 300, ends = door.path || (door.dir === 'x' ? [[door.from, door.at], [door.to, door.at]] : [[door.at, door.from], [door.at, door.to]]), a = ends[0], b = ends.at(-1), m = middle(door), l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [(a[1] - b[1]) / l, (b[0] - a[0]) / l];
  const home = flat.rooms.find((r) => r.id === door.b), side = onFloor(home, m[0] + n[0] * 250, m[1] + n[1] * 250) ? -1 : 1, all = flat.rooms.flatMap((r) => r.rects), far = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min(...all.map((q) => q[k])) - 1000 : Math.max(...all.map((q) => q[k])) + 1000));
  const taken = (x, y) => [[0, 0], [body, 0], [-body, 0], [0, body], [0, -body]].some(([u, v]) => flat.rooms.some((r) => onFloor(r, x + u, y + v))), queue = [], seen = new Set();
  for (let out = 400; out <= 700 && !queue.length; out += step) { const p = m.map((v, k) => Math.round(v + side * n[k] * out)); if (!taken(...p)) { queue.push(p); seen.add(p.join()); } }
  while (queue.length) {
    const [x, y] = queue.pop(); if (x < far[0] || y < far[1] || x > far[2] || y > far[3]) return false;
    for (const p of [[x + step, y], [x - step, y], [x, y + step], [x, y - step]]) if (!seen.has(p.join()) && !taken(...p)) { seen.add(p.join()); queue.push(p); }
  } return true;
}

/** The main door, put in the outer wall nearest to this spot. false when there is no outer wall near it. */
export function setMainDoor(flat, x, y, width = 950) {
  const wall = outerWall(flat, x, y, width, 800); if (!wall) return false; const door = wall.path ? lay({ a: 'out', b: wall.room.id }, beside(wall.path, 60, handOf(wall.room, wall.path)).map((p) => p.map(Math.round)), wall.room) : { a: 'out', b: wall.room.id, dir: wall.dir, at: wall.at, from: wall.from, to: wall.to }; flat.openings = flat.openings.filter((o) => !OUT(o)); if (shutIn(flat, door)) door.unsure = 'shut'; flat.openings.push(door);
  flat.windows = flat.windows.filter((w) => w.room !== door.b || !meets(w, door, 300, 50)); return true;
}

/** A door between two rooms, put in the wall nearest to this spot. It takes the place of a door of that pair that was only a guess. */
export function addDoor(flat, x, y, width = 850) {
  let best = null; for (const [n, a] of flat.rooms.entries()) for (const b of flat.rooms.slice(n + 1)) for (const q of between(a, b)) {
    const dir = q[2] - q[0] > q[3] - q[1] ? 'x' : 'y', [from, to, lo, hi] = dir === 'x' ? [q[0], q[2], q[1], q[3]] : [q[1], q[3], q[0], q[2]], [across, along] = dir === 'x' ? [y, x] : [x, y], half = Math.min(width, to - from - 60) / 2, mid = Math.min(to - half - 30, Math.max(from + half + 30, along)), off = Math.hypot(across - (lo + hi) / 2, along - mid);
    if (off < 900 && (!best || off < best.off)) best = { off, a: a.id, b: b.id, dir, at: Math.round((lo + hi) / 2), from: Math.round(mid - half), to: Math.round(mid + half) };
  }
  for (const [n, a] of flat.rooms.entries()) for (const b of flat.rooms.slice(n + 1)) for (const line of shared(a, b)) { const p = piece(line, [x, y], width, 30); if (p.far < 900 && (!best || p.far < best.off)) best = { off: p.far, ...lay({ a: a.id, b: b.id }, p.path, a) }; }
  if (!best) return null; const { off, ...door } = best;
  flat.openings = flat.openings.filter((o) => !([o.a, o.b].includes(door.a) && [o.a, o.b].includes(door.b) && (o.unsure || meets(o, door, 299, 1)))); flat.openings.push(door); return door;
}

/** Make an opening between two rooms as wide as the wall it is in, with no door, or a door again. */
export function setWide(flat, o, wide) {
  const [a, b] = [o.a, o.b].map((id) => flat.rooms.find((r) => r.id === id)), m = (o.from + o.to) / 2;
  if (!wide) { narrow(flat, o); Object.assign(o, { from: Math.round(o.from), to: Math.round(o.to), wide: false }); delete o.side; return; }
  if (o.path) { const line = shared(a, b).map((l) => ({ l, far: piece(l, middle(o), 100, 0).far })).sort((p, q) => p.far - q.far)[0]; if (line && line.far < 200) lay(o, line.l, a); o.wide = true; return; }
  const q = between(a, b).map((k) => (o.dir === 'x' ? [k[0], k[2], k[1], k[3]] : [k[1], k[3], k[0], k[2]])).find((k) => m > k[0] && m < k[1] && o.at > k[2] - 200 && o.at < k[3] + 200); if (q) Object.assign(o, { from: q[0], to: q[1] }); o.wide = true;
}

/** A window in the outer wall nearest to this spot. */
export function addWindow(flat, x, y, width = 1200) {
  const wall = outerWall(flat, x, y, width, 700); if (!wall) return null; const { room, dir, at, out, from, to } = wall, made = wall.path ? lay({ room: room.id }, wall.path, room) : { room: room.id, dir, at, out, from, to };
  flat.windows = flat.windows.filter((w) => w.room !== room.id || !meets(w, made, 300, 0)); flat.windows.push(made); return made;
}

/** The stretch of outer wall nearest to this spot that is wide enough: { room, dir, at, out, from, to }, or { room, path } in a slanted or round wall, or null. */
function outerWall(flat, x, y, width, least) {
  let best = null; for (const r of flat.rooms) for (const e of wallEdges(r)) {
    if (e.to - e.from < least) continue; const across = e.dir === 'x' ? y : x, along = e.dir === 'x' ? x : y, half = Math.min(width, e.to - e.from - 100) / 2, mid = Math.min(e.to - half - 50, Math.max(e.from + half + 50, along)), off = Math.hypot(across - e.at, along - mid);
    if (off > 1200 || (best && off >= best.off) || [150, 350].some((k) => flat.rooms.some((q) => q !== r && (e.dir === 'x' ? inside(q, mid, e.at + e.out * k) : inside(q, e.at + e.out * k, mid))))) continue; best = { off, room: r, dir: e.dir, at: e.at, out: e.out, from: Math.round(mid - half), to: Math.round(mid + half) };
  }
  for (const r of flat.rooms) for (const line of slantedFaces(r)) {
    if (long(line) < least) continue; const p = piece(line, [x, y], width, 50), [a, b] = narrower(p.path, 40), m = mix(a, b, 0.5), n = outward(r, a, b);
    if (p.far < 1200 && (!best || p.far < best.off) && ![150, 350].some((k) => flat.rooms.some((q) => q !== r && onFloor(q, m[0] + n[0] * k, m[1] + n[1] * k)))) best = { off: p.far, room: r, path: p.path };
  }
  return best;
}

/** Would this room still be reached without this door? */
export function needed(flat, door) {
  const met = new Set([door.a]); for (let n = 0; n < met.size;) { n = met.size; for (const o of flat.openings) if (o !== door && !OUT(o) && met.has(o.a) !== met.has(o.b)) { met.add(o.a); met.add(o.b); } } return !met.has(door.b);
}

/** A way between living room, hallway and kitchen that is as wide as the whole side they share has no wall left for a door to hang on: it is open.
 *  What the customer said about it (wide: true or false) stays. */
const OPEN = ['living', 'hall', 'kitchen'];
function openSides(flat) {
  for (const o of flat.openings) {
    if (OUT(o) || o.path || o.wide !== undefined || o.to - o.from < 1000) continue; const [a, b] = [o.a, o.b].map((id) => flat.rooms.find((r) => r.id === id)); if (!a || !b || ![a, b].every((r) => OPEN.includes(r.kind))) continue;
    const i = o.dir === 'x' ? 0 : 1, side = between(a, b).find((q) => o.at > q[1 - i] - 60 && o.at < q[3 - i] + 60 && o.from < q[i + 2] && o.to > q[i]); if (side && o.to - o.from > (side[i + 2] - side[i]) * 0.93) setWide(flat, o, true);
  }
}

/** Every room needs a way in. A room without one gets a door to the neighbour it most likely belongs to, marked unsure: the customer is asked. */
const WAY = { bath: ['main', 'hall', 'kitchen', 'living', 'yard', 'bedroom'], yard: ['kitchen', 'living', 'hall'], kitchen: ['living', 'hall'], balcony: ['living', 'main'] }, MOSTLY = ['hall', 'living', 'kitchen', 'main', 'bedroom', 'yard'];
export function linkRooms(flat) {
  openSides(flat);
  for (let n = 0; n < flat.rooms.length; n++) {
    const door = flat.openings.find(OUT), met = new Set([door ? other(door, 'out') : (flat.rooms.find((r) => r.kind === 'living') || flat.rooms[0]).id]); for (let size = 0; size < met.size;) { size = met.size; for (const o of flat.openings) if (!OUT(o) && met.has(o.a) !== met.has(o.b)) { met.add(o.a); met.add(o.b); } }
    let best = null; for (const r of flat.rooms) if (!met.has(r.id)) for (const q of flat.rooms) if (met.has(q.id)) for (const b of between(r, q)) {
      const dir = b[2] - b[0] > b[3] - b[1] ? 'x' : 'y', from = dir === 'x' ? b[0] : b[1], to = dir === 'x' ? b[2] : b[3], i = (WAY[r.kind] || MOSTLY).indexOf(q.kind), s = (i < 0 ? 9 : i) + (to - from < 900 ? 4 : 0); if (!best || s < best.s) best = { s, a: q.id, b: r.id, dir, at: Math.round(dir === 'x' ? (b[1] + b[3]) / 2 : (b[0] + b[2]) / 2), from, to };
    }
    for (const r of flat.rooms) if (!met.has(r.id)) for (const q of flat.rooms) if (met.has(q.id)) for (const line of shared(r, q)) { const i = (WAY[r.kind] || MOSTLY).indexOf(q.kind), s = (i < 0 ? 9 : i) + (long(line) < 900 ? 4 : 0); if (!best || s < best.s) best = { s, a: q.id, b: r.id, line, room: q }; }
    if (!best) return flat; if (best.line) { flat.openings.push({ ...lay({ a: best.a, b: best.b }, narrower(best.line, 850), best.room), unsure: true }); continue; }
    const { s, ...way } = best, half = Math.min(way.to - way.from - 100, 850) / 2, mid = (way.from + way.to) / 2; flat.openings.push({ ...way, from: Math.round(mid - half), to: Math.round(mid + half), unsure: true });
  }
  return flat;
}

/** A room the reader missed: box is its floor in mm. Gives the new room. */
export function addRoom(flat, rects, kind) {
  const room = { id: 'r' + (Math.max(0, ...flat.rooms.map((r) => +r.id.slice(1) || 0)) + 1), kind, area: +(rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6).toFixed(2), rects }; flat.rooms.push(room); return room;
}
