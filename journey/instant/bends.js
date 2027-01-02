// Home & Me instant design: slanted and round walls.
// A room is still made of right-angled pieces, room.rects, and every rule for furniture and walking space works on those. In a room with
// a slanted or round wall they are the right-angled floor that fits INSIDE the true walls. What lies between them and the true wall is
//   room.bends = [{ wall: [[x, y], ...], back: [[x, y], ...] }]
// wall runs along the true wall (two points for a slant, many short steps for a curve) and back returns along the edge of rects.
// A door or window in such a wall keeps dir, at, from and to as its nearest straight place and gets path: [[x, y], ...], where it truly is.
// A flat with any of this is "hnm-flat-v2": a program that does not know bends must stop there, not draw the wall straight.
// A flat without them is "hnm-flat-v1" and goes through the same sums as before.
import { edgesOf, mainPart } from './read-plan.js';
import { boxAround, chain, corners, crossing, far, long, mix, nearest, size, triangles, within } from './shapes.js';

export const STRAIGHT = 'hnm-flat-v1', BENT = 'hnm-flat-v2';
const inRects = (rects, x, y) => rects.some((q) => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]);
export const bent = (flat) => flat.rooms.some((r) => r.bends && r.bends.length) || [...(flat.openings || []), ...(flat.windows || [])].some((o) => o.path);
export const formatOf = (flat) => (bent(flat) ? BENT : STRAIGHT);

/* ---------- asking ---------- */

/** The floor between rects and the true walls, as polygons. */
export const patches = (room) => (room.bends || []).map((b) => [...b.wall, ...b.back]);
export const onFloor = (room, x, y) => inRects(room.rects, x, y) || patches(room).some((p) => within([p], x, y));
/** The straight walls of a room, in the form of edgesOf. Where rects only meet a bend there is floor, not a wall. */
export function wallEdges(room) {
  let list = edgesOf(room.rects); for (const b of room.bends || []) {
    const back = [b.wall.at(-1), ...b.back, b.wall[0]]; for (let i = 0; i + 1 < back.length; i++) {
      const [p, q] = [back[i], back[i + 1]], dir = p[1] === q[1] ? 'x' : p[0] === q[0] ? 'y' : ''; if (!dir) continue; const k = dir === 'x' ? 0 : 1, at = p[1 - k], [m, n] = [p[k], q[k]].sort((u, v) => u - v);
      list = list.flatMap((e) => (e.dir !== dir || e.at !== at || e.to <= m || e.from >= n ? [e] : [{ ...e, to: m }, { ...e, from: n }].filter((c) => c.to - c.from > 0.5)));
    }
  } return list;
}
const asLine = (e) => (e.dir === 'x' ? [[e.from, e.at], [e.to, e.at]] : [[e.at, e.from], [e.at, e.to]]);
/** All walls of a room as lines from point to point. */
export const wallLines = (room) => [...wallEdges(room).map(asLine), ...(room.bends || []).flatMap((b) => b.wall.slice(1).map((p, i) => [b.wall[i], p]))];
/** The true outline of a room: one closed line, and one more for every room it goes round. */
export const outlineOf = (room) => chain([...wallEdges(room).map(asLine), ...(room.bends || []).map((b) => b.wall)]);
/** The way out of the room, square to the line from a to b on its wall or in the middle of it. */
export function outward(room, a, b) { const l = far(a, b) || 1, n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], m = mix(a, b, 0.5); for (let d = 20; d < 400; d += 20) for (const k of [1, -1]) if (onFloor(room, m[0] + n[0] * d * k, m[1] + n[1] * d * k)) return [-n[0] * k, -n[1] * k]; return n; }
/** Which hand is outside, walking along this line? */
export const handOf = (room, [a, b]) => { const n = outward(room, a, b); return n[0] * (b[1] - a[1]) + n[1] * (a[0] - b[0]) > 0 ? 1 : -1; };
/** The stretches of a door or window in a bend: [[a, b], ...]. */
export const steps = (o) => (o.path ? o.path.slice(1).map((p, i) => [o.path[i], p]) : []);
export const trueArea = (room) => +((room.rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) + patches(room).reduce((t, p) => t + size(p), 0)) / 1e6).toFixed(2);

/* ---------- making ---------- */

/** Large right-angled pieces that together cover the chosen squares of a grid, the largest first. */
function largest(X, Y, on) {
  const nx = X.length - 1, ny = Y.length - 1, left = on.slice(), out = []; for (;;) {
    let best = null; for (let top = 0; top < ny; top++) { const col = new Uint8Array(nx).fill(1); for (let low = top; low < ny; low++) { let from = -1, any = false; for (let i = 0; i <= nx; i++) { if (i < nx && !left[low * nx + i]) col[i] = 0; const ok = i < nx && col[i]; if (ok && from < 0) from = i; if (ok) any = true; if (!ok && from >= 0) { const s = (X[i] - X[from]) * (Y[low + 1] - Y[top]); if (!best || s > best.s) best = { s, q: [from, top, i, low + 1] }; from = -1; } } if (!any) break; } }
    if (!best) return out; const [a, b, c, d] = best.q; out.push([X[a], Y[b], X[c], Y[d]]); for (let j = b; j < d; j++) for (let i = a; i < c; i++) left[j * nx + i] = 0;
  }
}
/** Give a room this true outline: works out the right-angled floor inside it and the bends around that. false when it cannot be done. */
export function shape(room, loops) {
  // where a slant runs through the very corner of a piece, as one of 45 degrees can, no room is left for a bend: then such pieces are left out
  for (const apart of [0, 3]) for (const fine of [250, 125, 60]) if (fit(room, loops, fine, apart)) { room.area = trueArea(room); return true; } return false;
}
const level = (a, b) => a[0] === b[0] || a[1] === b[1];
function fit(room, loops, fine, apart) {
  const lines = loops.flatMap((l) => l.map((p, i) => [p, l[(i + 1) % l.length]])), slants = lines.filter(([a, b]) => !level(a, b)), xs = lines.filter((l) => level(...l)).flatMap((l) => l.map((p) => p[0])), ys = lines.filter((l) => level(...l)).flatMap((l) => l.map((p) => p[1]));
  if (!slants.length) { xs.push(...loops.flat().map((p) => p[0])); ys.push(...loops.flat().map((p) => p[1])); }
  // one frame around every run of slants, divided finely: the corners of a curve are not worth a line of their own
  const runs = []; for (const s of slants) { const r = runs.at(-1); if (r && far(r.at(-1), s[0]) < 1) r.push(s[1]); else runs.push([...s]); }
  for (const r of runs) { const q = boxAround(r); for (const [list, a, b] of [[xs, q[0], q[2]], [ys, q[1], q[3]]]) { const n = Math.ceil((b - a) / fine); for (let i = 0; i <= n; i++) list.push(Math.round(a + ((b - a) * i) / Math.max(1, n))); } }
  const uniq = (l) => [...new Set(l)].sort((a, b) => a - b), X = uniq(xs), Y = uniq(ys), nx = X.length - 1, on = new Uint8Array(nx * (Y.length - 1));
  for (let j = 0; j + 1 < Y.length; j++) for (let i = 0; i < nx; i++) { const q = [X[i], Y[j], X[i + 1], Y[j + 1]]; on[j * nx + i] = within(loops, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2) && !slants.some((s) => through(s, q) || (apart && corners(q).some((c) => nearest(...s, c).far < apart && s.every((e) => far(e, c) > 20)))) ? 1 : 0; }
  const rects = largest(X, Y, on); if (!rects.length || mainPart(rects).length !== rects.length) return false;
  const edges = edgesOf(rects), rim = chain(edges.map(asLine)), bends = []; if (!rim) return false;
  const along = (a, b) => level(a, b) && edges.some((e) => { const k = e.dir === 'x' ? 0 : 1, m = (a[k] + b[k]) / 2; return a[1 - k] === e.at && b[1 - k] === e.at && m > e.from && m < e.to; });
  for (const l of loops) {
    const pts = l.flatMap((p, i) => { const q = l[(i + 1) % l.length]; if (!level(p, q)) return [p]; const k = p[1] === q[1] ? 0 : 1, cuts = (k ? Y : X).filter((v) => v > Math.min(p[k], q[k]) && v < Math.max(p[k], q[k])); if (p[k] > q[k]) cuts.reverse(); return [p, ...cuts.map((v) => (k ? [p[0], v] : [v, p[1]]))]; });
    const n = pts.length, met = pts.map((p, i) => along(p, pts[(i + 1) % n])), first = met.indexOf(true);
    if (first < 0) { // round on every side: cut the ring open
      const ring = rim.find((r) => r.some((p) => within([l], ...p))); if (!ring || loops.length > 1) return false; let near = null; pts.forEach((p, i) => ring.forEach((q, j) => { const d = far(p, q); if (!near || d < near.d) near = { d, i, j }; }));
      const wall = [...pts.slice(near.i), ...pts.slice(0, near.i), pts[near.i]], turned = [...ring.slice(near.j), ...ring.slice(0, near.j), ring[near.j]], bend = [turned, turned.slice().reverse()].map((back) => ({ wall, back })).find((b) => good([...b.wall, ...b.back], size(l) - size(ring))); if (!bend) return false; bends.push(bend); continue;
    }
    for (let s = 1; s <= n; s++) { const i = (first + s) % n; if (met[i] || !met[(i + n - 1) % n]) continue; const wall = [pts[i]]; let j = i; while (!met[j]) { j = (j + 1) % n; wall.push(pts[j]); } const back = backOf(rim, wall, rects, loops); if (!back) return false; bends.push({ wall: plain(wall), back }); }
  }
  room.rects = rects; if (bends.length) room.bends = bends; else delete room.bends; return true;
}
const plain = (w) => w.filter((p, i) => !i || i === w.length - 1 || ![0, 1].some((k) => w[i - 1][k] === p[k] && p[k] === w[i + 1][k]));
const good = (pts, want) => { const t = triangles(pts); return !!t && Math.abs(t.reduce((v, q) => v + size(q), 0) - want) < 2000; };
/** Does this line pass through the inside of the box? */
function through([a, b], q) { let t0 = 0, t1 = 1; for (const k of [0, 1]) { const d = b[k] - a[k], lo = q[k] + 0.5 - a[k], hi = q[k + 2] - 0.5 - a[k]; if (!d) { if (lo > 0 || hi < 0) return false; continue; } const [u, v] = [lo / d, hi / d].sort((m, n) => m - n); t0 = Math.max(t0, u); t1 = Math.min(t1, v); } return t0 < t1; }
/** From the end of a bend back to its start, along the edge of the right-angled floor. */
function backOf(rim, wall, rects, loops) {
  for (const r of rim) {
    const pts = r.slice(); for (const p of [wall[0], wall.at(-1)]) { if (pts.some((q) => far(p, q) < 0.5)) continue; const i = pts.findIndex((q, j) => nearest(q, pts[(j + 1) % pts.length], p).far < 0.5); if (i >= 0) pts.splice(i + 1, 0, p); }
    const a = pts.findIndex((q) => far(q, wall.at(-1)) < 0.5), b = pts.findIndex((q) => far(q, wall[0]) < 0.5); if (a < 0 || b < 0) continue; const n = pts.length, go = (d) => { const out = []; for (let i = (a + d + n) % n; i !== b; i = (i + d + n) % n) out.push(pts[i]); return out; };
    for (const back of [go(1), go(-1)].sort((p, q) => p.length - q.length)) { const t = triangles([...wall, ...back]); if (t && t.length && t.every((q) => { const x = (q[0][0] + q[1][0] + q[2][0]) / 3, y = (q[0][1] + q[1][1] + q[2][1]) / 3; return size(q) < 100 || (!inRects(rects, x, y) && within(loops, x, y)); })) return back; }
  } return null;
}

/** The part of a line between two distances along it. */
export function slice(path, s0, s1) { const out = []; let s = 0; for (let i = 0; i + 1 < path.length; i++) { const l = far(path[i], path[i + 1]), a = Math.max(0, s0 - s), b = Math.min(l, s1 - s); if (b - a > 0.5) { if (!out.length) out.push(mix(path[i], path[i + 1], a / l)); out.push(mix(path[i], path[i + 1], b / l)); } s += l; } if (out.length > 2 && far(out[0], out[1]) < 60) out.shift(); if (out.length > 2 && far(out.at(-1), out.at(-2)) < 60) out.pop(); return out.map((p) => p.map(Math.round)); }
export const place = (path, p) => { let best = null, s = 0; for (let i = 0; i + 1 < path.length; i++) { const n = nearest(path[i], path[i + 1], p), l = far(path[i], path[i + 1]); if (!best || n.far < best.far - 0.01) best = { s: s + n.at * l, far: n.far }; s += l; } return best; };
/** A line in pieces, divided where it turns a clear corner. The short steps of a curve stay together. */
export function faces(path) { const out = [[path[0]]]; for (let i = 1; i < path.length; i++) { out.at(-1).push(path[i]); if (i + 1 < path.length) { const a = Math.atan2(path[i][1] - path[i - 1][1], path[i][0] - path[i - 1][0]), b = Math.atan2(path[i + 1][1] - path[i][1], path[i + 1][0] - path[i][0]); if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > 0.35) out.push([path[i]]); } } return out; }
/** Put a door or window on this line. On a straight wall it is an ordinary one again. */
export function lay(o, path, room) {
  const q = boxAround(path), dir = q[2] - q[0] >= q[3] - q[1] ? 'x' : 'y', k = dir === 'x' ? 0 : 1, i = (path.length - 1) >> 1, n = outward(room, path[Math.max(0, i - (path.length % 2 ? 1 : 0))], path[i + 1]); Object.assign(o, { dir, at: Math.round((q[1 - k] + q[3 - k]) / 2), from: Math.round(q[k]), to: Math.round(q[k + 2]) }); if (o.room) o.out = n[1 - k] >= 0 ? 1 : -1; delete o.gap; delete o.depth;
  if (path.length === 2 && level(...path)) delete o.path; else o.path = path; return o;
}
const ends = (o) => o.path || (o.dir === 'x' ? [[o.from, o.at], [o.to, o.at]] : [[o.at, o.from], [o.at, o.to]]);

/**
 * Replace a part of a room's wall by a slanted or round one. path: points in mm; it begins and ends on the walls the room has now, and the
 * shorter change wins: a line across a corner cuts the corner off, a line outside the wall makes a bay. Doors and windows in the old part move
 * to the new wall. Returns the room, or null (and changes nothing) when the line does not fit the room or runs into another one.
 */
export function bendWall(flat, id, path, reach = 400) {
  const room = flat.rooms.find((r) => r.id === id), loops = room && outlineOf(room); if (!loops || path.length < 2) return null;
  const on = (p) => { let best = null; loops.forEach((l, n) => l.forEach((a, i) => { const h = nearest(a, l[(i + 1) % l.length], p); if (!best || h.far < best.far) best = { ...h, n, i }; })); const l = loops[best.n]; for (const j of [best.i, (best.i + 1) % l.length]) if (far(l[j], best.point) < 40) best.point = l[j]; best.point = best.point.map(Math.round); return best; };
  const a = on(path[0]), b = on(path.at(-1)); if (a.far > reach || b.far > reach || a.n !== b.n || far(a.point, b.point) < 200) return null;
  const way = [a.point, ...path.slice(1, -1).map((p) => p.map(Math.round)), b.point], loop = loops[a.n], n = loop.length, apart = (l) => l.filter((p, i) => !i || far(p, l[i - 1]) > 0.5);
  // both ways round from the start of the line to its end
  const go = (p, q) => { const out = [p.point]; if (!(p.i === q.i && p.at <= q.at)) for (let i = (p.i + 1) % n, c = 0; c <= n; c++, i = (i + 1) % n) { out.push(loop[i]); if (i === q.i) break; } out.push(q.point); return apart(out); }, one = go(a, b), two = go(b, a).reverse(), was = size(loop);
  const pick = [[one, two], [two, one]].map(([gone, kept]) => ({ gone, kept, next: [...way, ...kept.slice(1, -1).reverse()] })).sort((p, q) => Math.abs(size(p.next) - was) - Math.abs(size(q.next) - was))[0], { gone, kept, next } = pick;
  for (let i = 0; i + 1 < way.length; i++) { for (let j = 0; j + 1 < kept.length; j++) if (crossing(way[i], way[i + 1], kept[j], kept[j + 1])) return null; for (let j = i + 2; j + 1 < way.length; j++) if (crossing(way[i], way[i + 1], way[j], way[j + 1])) return null; }
  const q = boxAround([...way, ...gone]); let over = 0; for (let x = q[0] + 25; x < q[2]; x += 50) for (let y = q[1] + 25; y < q[3]; y += 50) if (within([next], x, y) && !within([loop], x, y) && flat.rooms.some((r) => r !== room && onFloor(r, x, y))) over++; if (over > 4) return null;
  const made = { ...room }; if (!shape(made, loops.map((l, i) => (i === a.n ? next : l)))) return null;
  const dist = (line, p) => Math.min(...line.slice(1).map((e, i) => nearest(line[i], e, p).far)), moved = [], stay = [];
  for (const list of [flat.openings, flat.windows]) for (const o of list) {
    if (o.room !== id && o.a !== id && o.b !== id) continue; const l = ends(o), m = mix(l[0], l.at(-1), 0.5), off = dist(gone, m); if (off > 350 || off > dist(kept, m)) { if (!o.path) stay.push(o); continue; }
    const s = [l[0], l.at(-1)].map((p) => place(way, p).s).sort((u, v) => u - v); if (s[1] - s[0] < 300) { const c = (s[0] + s[1]) / 2, t = long(way); s[0] = Math.max(0, Math.min(t - 300, c - 150)); s[1] = Math.min(t, s[0] + 300); } moved.push({ o, off, parts: faces(slice(way, ...s)).filter((f) => long(f) >= 300) });
  }
  delete room.bends; Object.assign(room, made);
  for (const { o, off, parts } of moved) {
    if (!parts.length) { o.unsure = true; continue; }
    if (o.room) { lay(o, parts[0], room); for (const f of parts.slice(1)) flat.windows.push(lay({ ...o, path: undefined }, f, room)); continue; }
    const f = parts.sort((u, v) => long(v) - long(u))[0], e = [f[0], f.at(-1)], n2 = outward(room, ...e), m = mix(...e, 0.5); let deep = 0; while (deep < 500 && !flat.rooms.some((r) => r !== room && onFloor(r, m[0] + n2[0] * deep, m[1] + n2[1] * deep))) deep += 5;
    const mid = deep < 500 ? deep / 2 : Math.min(off, 60); lay(o, e.map((p) => p.map((v, k) => Math.round(v + n2[k] * mid))), room);   // a door stands in the middle of its wall
  }
  // one that stays ends where its wall now ends
  for (const o of stay) {
    const e = wallEdges(room).filter((w) => w.dir === o.dir && Math.abs(w.at - o.at) < 350).map((w) => [Math.max(w.from, o.from), Math.min(w.to, o.to)]).sort((u, v) => v[1] - v[0] - (u[1] - u[0]))[0], cut = gone.slice(1).some((p, i) => { const k = o.dir === 'x' ? 0 : 1, g = gone[i]; return g[1 - k] === p[1 - k] && Math.abs(g[1 - k] - o.at) < 350 && Math.min(o.to, Math.max(g[k], p[k])) - Math.max(o.from, Math.min(g[k], p[k])) > 20; });
    if (cut && e && e[1] - e[0] > 300) [o.from, o.to] = e; else if (cut) o.unsure = true;
  }
  flat.format = formatOf(flat); return room;
}
/** A round wall from a to b that swells by `bow` mm in the middle, to the right of the way from a to b (to the left when negative). */
export function arc(a, b, bow, step = 250) {
  const c = far(a, b), h = Math.abs(bow); if (h < 1) return [a, b]; const r = (c * c) / (8 * h) + h / 2, half = h > c / 2 ? Math.PI - Math.asin(Math.min(1, c / 2 / r)) : Math.asin(Math.min(1, c / 2 / r)), n = Math.max(4, Math.ceil((2 * half * r) / step)), u = [(b[0] - a[0]) / c, (b[1] - a[1]) / c], v = [-u[1] * Math.sign(bow), u[0] * Math.sign(bow)];
  return Array.from({ length: n + 1 }, (_, i) => { const t = -half + (2 * half * i) / n, x = c / 2 + r * Math.sin(t), y = h - r + r * Math.cos(t); return i === 0 ? a : i === n ? b : [Math.round(a[0] + u[0] * x + v[0] * y), Math.round(a[1] + u[1] * x + v[1] * y)]; });
}
