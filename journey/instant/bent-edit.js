// Home & Me instant design: corrections by hand in a flat with slanted or round walls. edit.js decides what a correction means; this does the
// sums where a wall is not straight. A room without such a wall never comes here.
import { bendWall, faces, handOf, lay, onFloor, outlineOf, outward, place, shape, slice, wallEdges } from './bends.js';
import { beside, crossing, far, long, mix, nearest, size, within } from './shapes.js';

const WALL = 350, LEAST = 500;   // mm: the thickest wall between two rooms, and the shortest stretch they share

/** How far it is from this spot, going `way`, to the floor of the room. null when that is more than a wall. */
const depth = (room, [x, y], way) => { for (let d = 0; d <= WALL; d += 5) if (onFloor(room, x + way[0] * (d + 1), y + way[1] * (d + 1))) return d; return null; };

/** The stretches of a line from s0 to s1 where `ask` gives an answer, their ends to the millimetre: [{ from, to, mean }]. */
function stretches(s0, s1, ask) {
  const out = [], edge = (bad, good) => { while (Math.abs(good - bad) > 0.5) { const m = (good + bad) / 2; if (ask(m) === null) bad = m; else good = m; } return good; }; let run = null;
  for (let s = s0 + 1, last = null; ; s = Math.min(s1 - 1, s + 40)) { const v = ask(s); if (v !== null && !run) run = { from: last === null ? s0 : edge(last, s), sum: 0, n: 0 }; if (v !== null) { run.sum += v; run.n++; } if (v === null && run) { out.push({ ...run, to: edge(s, last) }); run = null; } last = s; if (s >= s1 - 1) break; }
  if (run) out.push({ ...run, to: s1 }); return out.map(({ from, to, sum, n }) => ({ from, to, mean: sum / n }));
}
function facing(a, b) {
  const out = []; for (const bend of a.bends || []) for (const f of faces(bend.wall)) {
    const hand = handOf(a, f), ask = (s) => { const l = slice(f, Math.max(0, s - 20), Math.min(long(f), s + 20)); return l.length < 2 ? null : depth(b, mix(l[0], l.at(-1), 0.5), outward(a, l[0], l.at(-1))); };
    for (const { from, to, mean } of stretches(0, long(f), ask)) if (to - from >= LEAST) out.push(beside(slice(f, from, to), mean / 2, hand).map((p) => p.map(Math.round)));
  } return out;
}
/** The slanted or round wall two rooms share, as lines along the middle of it. */
export function shared(a, b) { const one = facing(a, b); return one.length ? one : facing(b, a); }
/** The slanted and round walls of a room, on its own side: one line for every face. */
export const slantedFaces = (room) => (room.bends || []).flatMap((b) => faces(b.wall));
/** The piece of a line nearest to p that is `width` long and keeps `edge` free at both ends: { path, far }. */
export function piece(line, p, width, edge) {
  const l = long(line), half = Math.min(width, l - 2 * edge) / 2, s = Math.min(l - half - edge, Math.max(half + edge, place(line, p).s)), path = slice(line, s - half, s + half); return { path, far: Math.min(...path.slice(1).map((q, i) => nearest(path[i], q, p).far)) };
}
/** The middle part of a door on a line, at most `width` long. */
export const narrower = (path, width) => { const l = long(path), w = Math.min(width, l / 2); return slice(path, (l - w) / 2, (l + w) / 2); };

/** A closed line without the same point twice. */
const clean = (l) => l.filter((p, i) => far(p, l[(i + 1) % l.length]) > 0.5);

/* ---------- joining ---------- */

const spin = (l) => l.reduce((t, p, i) => { const q = l[(i + 1) % l.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
/** What is left of outline a when the side that stands against room b goes: from the end of that side round to its start, or null when it has no such
 *  side or more than one. A short piece in between, such as the end of a wall, goes too. */
function against(a, loop, b) {
  const runs = []; let all = 0; loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length], l = far(p, q), way = outward(a, p, q); for (const r of stretches(0, l, (t) => depth(b, mix(p, q, t / l), way))) if (r.to - r.from > 60) runs.push({ from: all + r.from, to: all + r.to }); all += l;
  });
  if (!runs.length) return null; const gaps = runs.map((r, i) => ({ from: r.to, to: i + 1 < runs.length ? runs[i + 1].from : runs[0].from + all })).sort((u, v) => v.to - v.from - (u.to - u.from)); if (gaps[1] && gaps[1].to - gaps[1].from > 1500) return null;
  return slice([...loop, ...loop, loop[0]], gaps[0].from, gaps[0].to);
}
/** One room made of two with a slanted wall between them, as { rects, bends, area }, or null. */
function merged(a, b) {
  const la = outlineOf(a), lb = outlineOf(b); if (!la || !lb) return null; for (const l of [...la, ...lb]) if (spin(l) < 0) l.reverse();
  for (const [i, p] of la.entries()) for (const [j, q] of lb.entries()) {
    const one = against(a, p, b), two = one && against(b, q, a); if (!two) continue;
    // the line across the wall is square to it, although both ends were measured on their own
    const meet = (u, v) => { for (const k of [0, 1]) if (Math.abs(u[k] - v[k]) < 4) v[k] = u[k]; }; meet(one.at(-1), two[0]); meet(one[0], two.at(-1)); 
    const ring = clean([...one, ...two]), loops = [ring, ...la.filter((_, n) => n !== i), ...lb.filter((_, n) => n !== j)], made = {}; if (!simple(ring) || !shape(made, loops)) return null; return made;
  } return null;
}
/** Does this outline cross itself nowhere? */
const simple = (l) => !l.some((p, i) => l.some((r, j) => j > i + 1 && !(i === 0 && j === l.length - 1) && crossing(p, l[i + 1], r, l[(j + 1) % l.length])));
/** The floor of two rooms as one, { rects, bends, area }, or null when they have no wall that can go. fill: the straight pieces of wall between them; side: do they share straight wall at all? */
export function asOne(a, b, fill, side) {
  const slanted = shared(a, b).length; if (!side && !slanted) return null; const one = merged(a, b); if (one || slanted) return one;
  // more than one stretch of wall between them, with another room or a post in between: only straight pieces can go then
  const both = { rects: [...a.rects, ...b.rects, ...fill], bends: [...(a.bends || []), ...(b.bends || [])], area: +(a.area + b.area).toFixed(2) }; return side && outlineOf(both) ? both : null;
}

/* ---------- dividing ---------- */

/** Divide the true floor of a room along a line from wall to wall: two pieces, or null. */
function halves(room, line, least) {
  const loops = outlineOf(room), spot = (p) => { let best = null; loops.forEach((l, n) => l.forEach((q, i) => { const h = nearest(q, l[(i + 1) % l.length], p); if (!best || h.far < best.far) best = { ...h, n, i }; })); return best; }, a = spot(line[0]), b = spot(line.at(-1)); if (a.far > 3 || b.far > 3 || a.n !== b.n) return null; const way = [a.point.map(Math.round), ...line.slice(1, -1), b.point.map(Math.round)];
  const loop = loops[a.n], n = loop.length, go = (p, q) => { const out = []; if (!(p.i === q.i && p.at < q.at)) for (let i = (p.i + 1) % n, c = 0; c <= n; c++, i = (i + 1) % n) { out.push(loop[i]); if (i === q.i) break; } return out; };
  const one = clean([...way, ...go(b, a)]), two = clean([...way.slice().reverse(), ...go(a, b)]), rest = loops.filter((_, i) => i !== a.n), parts = [one, two].map((l) => ({ loops: [l, ...rest.filter((h) => within([l], ...h[0]))] }));
  for (const p of parts) if (size(p.loops[0]) < least || !shape(p, p.loops)) return null; return parts;
}
/** From wall to wall through this spot, along dir: [from, to], or null. */
function across(loops, dir, at, along) {
  const k = dir === 'x' ? 0 : 1, stops = []; for (const l of loops) l.forEach((p, i) => { const q = l[(i + 1) % l.length], u = p[1 - k], v = q[1 - k]; if (u === v) { if (Math.abs(u - at) < 0.5) stops.push(p[k], q[k]); } else if ((at - u) * (at - v) <= 0) stops.push(p[k] + ((q[k] - p[k]) * (at - u)) / (v - u)); });
  const lo = stops.filter((v) => v < along - 1), hi = stops.filter((v) => v > along + 1); return lo.length && hi.length ? [Math.max(...lo), Math.min(...hi)].map(Math.round) : null;
}
const square = (l, i) => { const a = l[(i + l.length - 1) % l.length], p = l[i], b = l[(i + 1) % l.length]; return [a, b].every((q) => q[0] === p[0] || q[1] === p[1]); };
/** cutRoom for a room with a bend: { parts, cut }. A right-angled corner near the line is where a wall would be built, and no sliver stays beside the end of a bend. */
export function cutBent(room, dir, at, along) {
  const loops = outlineOf(room), k = dir === 'x' ? 0 : 1, near = loops.flatMap((l) => l.filter((p, i) => Math.abs(p[1 - k] - at) < (square(l, i) ? WALL : 60))).sort((p, q) => Math.abs(p[1 - k] - at) - Math.abs(q[1 - k] - at));
  const spot = (v) => (dir === 'x' ? [along, v] : [v, along]), lines = near.flatMap((p) => { const c = onFloor(room, ...spot(p[1 - k])) && across(loops, dir, p[1 - k], along); return c && c.some((v) => Math.abs(v - p[k]) < 2) ? [[p[1 - k], c]] : []; }); const here = across(loops, dir, Math.round(at), along); if (here) lines.push([Math.round(at), here]);
  for (const [v, [from, to]] of lines) { const parts = halves(room, dir === 'x' ? [[from, v], [to, v]] : [[v, from], [v, to]], 0.5e6); if (parts) return { parts, cut: { dir, at: v, from, to } }; } return null;
}
/** boxRoom for a room with a bend: the two pieces, the one in the box first, or null. */
export function boxBent(room, box) {
  const q = box.slice(), loops = outlineOf(room); for (const i of [0, 1, 2, 3]) { const near = wallEdges(room).filter((e) => (e.dir === 'y') === (i % 2 === 0)).map((e) => e.at).sort((a, b) => Math.abs(a - box[i]) - Math.abs(b - box[i]))[0]; if (near !== undefined && Math.abs(near - box[i]) < WALL) q[i] = near; } const whole = q.map(Math.round);
  const ring = [[whole[0], whole[1]], [whole[2], whole[1]], [whole[2], whole[3]], [whole[0], whole[3]]], clear = (p) => within(loops, ...p) && loops.every((l) => l.every((a, i) => nearest(a, l[(i + 1) % l.length], p).far > 1)), pieces = [];
  ring.forEach((a, i) => { const b = ring[(i + 1) % 4], len = far(a, b) || 1; for (const s of stretches(0, len, (t) => (clear(mix(a, b, t / len)) ? 0 : null))) { const p = mix(a, b, s.from / len).map(Math.round), e = mix(a, b, s.to / len).map(Math.round), last = pieces.at(-1); if (last && far(last.at(-1), p) < 3) last.push(e); else pieces.push([p, e]); } });
  if (pieces.length > 1 && far(pieces.at(-1).at(-1), pieces[0][0]) < 3) pieces[0] = [...pieces.pop(), ...pieces[0].slice(1)]; if (pieces.length !== 1) return null; const line = pieces[0]; let parts;
  if (far(line[0], line.at(-1)) < 3) { parts = [{ loops: [ring] }, { loops: [...loops, ring] }]; if (parts.some((p) => !shape(p, p.loops))) return null; } else parts = halves(room, line, 1e6); if (!parts) return null;
  const held = (p) => { let n = 0; for (let x = whole[0] + 50; x < whole[2]; x += 100) for (let y = whole[1] + 50; y < whole[3]; y += 100) if (within(p.loops, x, y)) n++; return n; }; return parts.sort((a, b) => held(b) - held(a)).every((p) => p.area > 1) ? parts : null;
}

/* ---------- as drawn on the plan ---------- */

/**
 * Give a room the slanted or round wall the reader saw on the plan. seen: { line, thick }, the line along the outer face of the wall with the flat on its right hand, and how thick the wall is.
 * seen.as: 'wall' takes away the windows the reader put there, 'glass' makes them as long as the wall is drawn. Where it is a window the reader did not mark, or not clear, the windows on it are marked unsure, and the customer is asked.
 * Returns the room, or null (and changes nothing) when the wall cannot be placed.
 */
export function drawBent(flat, seen) {
  // the line often begins and ends with a short piece of the straight wall beside it
  const line = seen.line.slice(); while (line.length > 2 && far(line[0], line[1]) < 220) line.shift(); while (line.length > 2 && far(line.at(-1), line.at(-2)) < 220) line.pop();
  const near = (r, p) => Math.min(...outlineOf(r).flatMap((l) => l.map((a, i) => nearest(a, l[(i + 1) % l.length], p).far)), onFloor(r, ...p) ? 0 : 1e9), middle = mix(line[0], line.at(-1), 0.5);
  const rooms = flat.rooms.map((r) => ({ r, far: Math.min(...[line[0], line.at(-1), middle].map((p) => near(r, p))), ends: near(r, line[0]) + near(r, line.at(-1)) })).filter((q) => q.far < 1200).sort((a, b) => a.ends - b.ends);
  for (const { r } of rooms) {
    const loops = outlineOf(r), gap = (p) => near(r, p), thick = seen.thick || Math.min(WALL, Math.max(60, Math.min(...[line[0], line.at(-1)].map((p) => (onFloor(r, ...p) ? WALL : gap(p))).filter((v) => v < WALL), 150)));
    const path = beside(line, thick, -1); for (const end of [0, path.length - 1]) { const p = path[end], q = path[end ? end - 1 : 1], l = far(q, p), way = [(p[0] - q[0]) / l, (p[1] - q[1]) / l], a = [p[0] - way[0] * Math.min(l * 0.9, 600), p[1] - way[1] * Math.min(l * 0.9, 600)], b = [p[0] + way[0] * 900, p[1] + way[1] * 900]; let best = null;
      for (const o of loops) o.forEach((u, i) => { const v = o[(i + 1) % o.length]; if (!crossing(a, b, u, v)) return; const d = (b[0] - a[0]) * (v[1] - u[1]) - (b[1] - a[1]) * (v[0] - u[0]), t = ((u[0] - a[0]) * (v[1] - u[1]) - (u[1] - a[1]) * (v[0] - u[0])) / d, x = mix(a, b, t); if (!best || far(x, p) < far(best, p)) best = x; }); if (best) path[end] = best; }
    if (!bendWall(flat, r.id, path.map((p) => p.map(Math.round)))) continue;
    const here = (w) => { if (w.room !== r.id || !w.path) return false; const m = mix(w.path[0], w.path.at(-1), 0.5); return path.some((p, i) => i && nearest(path[i - 1], p, m).far < 200); }, marked = flat.windows.filter(here);
    if (seen.as === 'wall') flat.windows = flat.windows.filter((w) => !here(w)); else if (!marked.length || seen.as === 'glass') {
      for (const f of faces(path)) if (long(f) > 600) {
        const pane = lay({ room: r.id }, slice(f, 100, long(f) - 100), r), part = marked.filter((w) => f.some((p, i) => i && nearest(f[i - 1], p, mix(w.path[0], w.path.at(-1), 0.5)).far < 50)); if (marked.length && !part.length) continue;
        if (!marked.length) pane.unsure = true; flat.windows = [...flat.windows.filter((w) => !part.includes(w)), pane];
      }
    } else if (!seen.as) for (const w of marked) w.unsure = true;
    return r;
  } return null;
}
