// Home & Me instant design: the small corrections a customer can make to a plan that was read.
// Pure functions on a flat in the "hnm-flat-v1" form. Each one changes the flat it is given.
import { applySplit, areaOf, cutsOf, edgesOf, mainPart, mergeRects, splitRects } from './read-plan.js';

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
/** The strips of wall between two rooms. */
export function between(a, b) {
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

/** Both halves of a divided room need an answer of their own: what was said about the whole no longer counts. The new one is first taken for a room the flat still lacks.
 *  Where only one half leads to a bedroom, the kitchen was read together with the passage, and that half is the passage. */
function divide(flat, room, parts, cut, kind) {
  const fresh = applySplit(flat, room, parts, cut); const lack = missing(flat); fresh.kind = lack && lack !== 'door' ? lack : kind;
  const leads = (r) => flat.openings.some((o) => flat.rooms.some((q) => ['main', 'bedroom'].includes(q.kind) && q !== fresh && ((o.a === r.id && o.b === q.id) || (o.b === r.id && o.a === q.id)))); if (room.kind === 'kitchen' && !(lack && lack !== 'door') && leads(room) !== leads(fresh)) { const [way, rest] = leads(room) ? [room, fresh] : [fresh, room]; way.kind = 'hall'; rest.kind = 'kitchen'; }
  for (const k of ['said', 'sure', 'unsure', 'dark']) delete room[k]; return fresh;
}

/** Divide a room along a line drawn by hand, from p to q. Returns the new room, or null when the line does not cut it. */
export function cutRoom(flat, p, q) {
  const dir = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? 'x' : 'y', x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, at = dir === 'x' ? y : x, along = dir === 'x' ? x : y, inside = (r, a, t) => r.rects.some((k) => (dir === 'x' ? t >= k[0] && t <= k[2] && a >= k[1] && a <= k[3] : a >= k[0] && a <= k[2] && t >= k[1] && t <= k[3]));
  const room = flat.rooms.find((r) => inside(r, at, along)); if (!room) return null;
  // a corner near the line is where a wall would be built
  const near = cutsOf(room.rects).filter((c) => c.dir === dir && Math.abs(c.at - at) < 350 && c.from <= along && c.to >= along).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
  let cut = near; if (!cut) { let a = along, b = along; while (inside(room, at, a - 10) && along - a < 30000) a -= 10; while (inside(room, at, b + 10) && b - along < 30000) b += 10; // the steps stop just short of the wall: the cut runs right up to it, or the two halves would still meet in the gap
    const i = dir === 'x' ? 0 : 1, wall = (v) => room.rects.flatMap((r) => [r[i], r[i + 2]]).sort((m, n) => Math.abs(m - v) - Math.abs(n - v))[0]; cut = { dir, at: Math.round(at), from: wall(a), to: wall(b) }; }
  const parts = splitRects(room.rects, cut); if (!parts) return null; return divide(flat, room, parts, cut, 'kitchen');
}

/** Take the part of a room inside a box drawn by hand out as a room of its own: for a room that another one goes round. Its sides move to walls close by. */
export function boxRoom(flat, p, q) {
  const box = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])], over = (r) => [Math.max(r[0], box[0]), Math.max(r[1], box[1]), Math.min(r[2], box[2]), Math.min(r[3], box[3])], real = (r) => r[2] - r[0] > 1 && r[3] - r[1] > 1;
  const room = flat.rooms.map((r) => ({ r, in: areaOf(r.rects.map(over).filter(real)) })).sort((a, b) => b.in - a.in)[0].r; for (const i of [0, 1, 2, 3]) { const near = room.rects.flatMap((r) => [r[i % 2], r[(i % 2) + 2]]).sort((a, b) => Math.abs(a - box[i]) - Math.abs(b - box[i]))[0]; if (Math.abs(near - box[i]) < 350) box[i] = near; }
  // where two walls do not quite line up, a sliver of floor can stay behind on the far side: it belongs to neither
  const whole = areaOf(room.rects), inner = mainPart(room.rects.map(over).filter(real)), outer = mainPart(room.rects.flatMap((r) => { const o = over(r); return real(o) ? [[r[0], r[1], r[2], o[1]], [r[0], o[3], r[2], r[3]], [r[0], o[1], o[0], o[3]], [o[2], o[1], r[2], o[3]]].filter(real) : [r]; }));
  if (areaOf(inner) < 1 || areaOf(outer) < 1 || areaOf(inner) + areaOf(outer) < whole - 0.6) return null;
  const fresh = divide(flat, room, [mergeRects(inner), mergeRects(outer)], {}, 'bedroom'); flat.openings.pop(); return fresh;
}

/** Give the plan its true size again when the customer corrects the floor area. */
export function resize(flat, sqm) {
  const k = Math.sqrt(sqm / flat.sqm), n = (v) => Math.round(v * k); for (const r of flat.rooms) { r.rects = r.rects.map((q) => q.map(n)); r.area = +(r.area * k * k).toFixed(2); } for (const o of [...flat.openings, ...flat.windows]) { o.at = n(o.at); o.from = n(o.from); o.to = n(o.to); delete o.gap; if (o.side) o.side = o.side.map(n); }
  for (const m of flat.lost || []) { m.x = n(m.x); m.y = n(m.y); } for (const u of flat.unread || []) { u.box = u.box.map(n); u.at = u.at.map(n); u.rects = u.rects.map((q) => q.map(n)); } for (const b of [...(flat.bent || []), ...(flat.straight || [])]) { b.box = b.box.map(n); b.line = b.line.map((q) => q.map(n)); } flat.mmPerPx *= k; flat.sqm = sqm; delete flat.printed; return flat;
}

const inside = (r, x, y) => r.rects.some((q) => x > q[0] && x < q[2] && y > q[1] && y < q[3]), OUT = (o) => o.a === 'out' || o.b === 'out';

/** What the flat still needs before it can be built: 'living', 'kitchen', 'bath', 'bedroom', 'door', or '' when it is complete. */
export function missing(flat) {
  const has = (...kinds) => flat.rooms.some((r) => kinds.includes(r.kind)); if (!has('living')) return 'living'; if (!has('kitchen')) return 'kitchen'; if (!has('bath')) return 'bath'; if (!has('main', 'bedroom')) return 'bedroom'; return flat.openings.some(OUT) ? '' : 'door';
}

/** The main door, put in the outer wall nearest to this spot. false when there is no outer wall near it. */
export function setMainDoor(flat, x, y, width = 950) {
  const wall = outerWall(flat, x, y, width, 800); if (!wall) return false; const door = { a: 'out', b: wall.room.id, dir: wall.dir, at: wall.at, from: wall.from, to: wall.to }; flat.openings = flat.openings.filter((o) => !OUT(o)); flat.openings.push(door);
  flat.windows = flat.windows.filter((w) => w.room !== door.b || w.dir !== door.dir || Math.abs(w.at - door.at) > 300 || Math.min(w.to, door.to) - Math.max(w.from, door.from) < 50); return true;
}

/** A door between two rooms, put in the wall nearest to this spot. It takes the place of a door of that pair that was only a guess. */
export function addDoor(flat, x, y, width = 850) {
  let best = null; for (const [n, a] of flat.rooms.entries()) for (const b of flat.rooms.slice(n + 1)) for (const q of between(a, b)) {
    const dir = q[2] - q[0] > q[3] - q[1] ? 'x' : 'y', [from, to, lo, hi] = dir === 'x' ? [q[0], q[2], q[1], q[3]] : [q[1], q[3], q[0], q[2]], [across, along] = dir === 'x' ? [y, x] : [x, y], half = Math.min(width, to - from - 60) / 2, mid = Math.min(to - half - 30, Math.max(from + half + 30, along)), far = Math.hypot(across - (lo + hi) / 2, along - mid);
    if (far < 900 && (!best || far < best.far)) best = { far, a: a.id, b: b.id, dir, at: Math.round((lo + hi) / 2), from: Math.round(mid - half), to: Math.round(mid + half) };
  }
  if (!best) return null; const { far, ...door } = best, meets = (o) => o.dir === door.dir && Math.abs(o.at - door.at) < 300 && Math.min(o.to, door.to) > Math.max(o.from, door.from);
  flat.openings = flat.openings.filter((o) => !([o.a, o.b].includes(door.a) && [o.a, o.b].includes(door.b) && (o.unsure || meets(o)))); flat.openings.push(door); return door;
}

/** Make an opening between two rooms as wide as the wall it is in, with no door, or a door again. */
export function setWide(flat, o, wide) {
  const [a, b] = [o.a, o.b].map((id) => flat.rooms.find((r) => r.id === id)), m = (o.from + o.to) / 2;
  if (!wide) { const w = Math.min(425, (o.to - o.from) / 2); Object.assign(o, { from: Math.round(m - w), to: Math.round(m + w), wide: false }); delete o.side; return; }
  const q = between(a, b).map((k) => (o.dir === 'x' ? [k[0], k[2], k[1], k[3]] : [k[1], k[3], k[0], k[2]])).find((k) => m > k[0] && m < k[1] && o.at > k[2] - 200 && o.at < k[3] + 200); if (q) Object.assign(o, { from: q[0], to: q[1] }); o.wide = true;
}

/** A window in the outer wall nearest to this spot. */
export function addWindow(flat, x, y, width = 1200) {
  const wall = outerWall(flat, x, y, width, 700); if (!wall) return null; const { room, dir, at, out, from, to } = wall;
  flat.windows = flat.windows.filter((w) => w.room !== room.id || w.dir !== dir || Math.abs(w.at - at) > 300 || Math.min(w.to, to) < Math.max(w.from, from)); const made = { room: room.id, dir, at, out, from, to }; flat.windows.push(made); return made;
}

/** The stretch of outer wall nearest to this spot that is wide enough: { room, dir, at, out, from, to }, or null. */
function outerWall(flat, x, y, width, least) {
  let best = null; for (const r of flat.rooms) for (const e of edgesOf(r.rects)) {
    if (e.to - e.from < least) continue; const across = e.dir === 'x' ? y : x, along = e.dir === 'x' ? x : y, half = Math.min(width, e.to - e.from - 100) / 2, mid = Math.min(e.to - half - 50, Math.max(e.from + half + 50, along)), far = Math.hypot(across - e.at, along - mid);
    if (far > 1200 || (best && far >= best.far) || [150, 350].some((k) => flat.rooms.some((q) => q !== r && (e.dir === 'x' ? inside(q, mid, e.at + e.out * k) : inside(q, e.at + e.out * k, mid))))) continue; best = { far, room: r, dir: e.dir, at: e.at, out: e.out, from: Math.round(mid - half), to: Math.round(mid + half) };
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
    if (OUT(o) || o.wide !== undefined || o.to - o.from < 1000) continue; const [a, b] = [o.a, o.b].map((id) => flat.rooms.find((r) => r.id === id)); if (!a || !b || ![a, b].every((r) => OPEN.includes(r.kind))) continue;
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
    if (!best) return flat; const { s, ...way } = best, half = Math.min(way.to - way.from - 100, 850) / 2, mid = (way.from + way.to) / 2; flat.openings.push({ ...way, from: Math.round(mid - half), to: Math.round(mid + half), unsure: true });
  }
  return flat;
}

/** A room the reader missed: box is its floor in mm. Gives the new room. */
export function addRoom(flat, rects, kind) {
  const room = { id: 'r' + (Math.max(0, ...flat.rooms.map((r) => +r.id.slice(1) || 0)) + 1), kind, area: +(rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6).toFixed(2), rects }; flat.rooms.push(room); return room;
}
