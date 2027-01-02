// Home & Me instant design: the walls of a flat with slanted or round walls. buildWalls in layout.js makes the right-angled ones as always;
// this puts the slanted and round ones beside them. A piece that is not a box has its footprint as an eighth value:
// [x0, y0, x1, y1, z0, z1, kind, [[x, y], ...]], where the first four values are the box around it.
import { onFloor, outlineOf, outward, patches, wallEdges } from './bends.js';
import { beside, boxAround, corners, divide, far, mix, nearest, size, triangles, without } from './shapes.js';

/** The strips along the straight walls of a bent room, `skin` thick. Where a bend begins they stop, and the slanted wall goes on. */
export function strips(room, skin) {
  const ends = room.bends.flatMap((b) => [b.wall[0], b.wall.at(-1)]), past = (p) => (ends.some((q) => far(p, q) < 1) ? 0 : skin);
  return wallEdges(room).map((e) => { const x = e.dir === 'x', a = e.from - past(x ? [e.from, e.at] : [e.at, e.from]), b = e.to + past(x ? [e.to, e.at] : [e.at, e.to]), lo = Math.min(e.at, e.at + e.out * skin), hi = Math.max(e.at, e.at + e.out * skin); return x ? [a, lo, b, hi] : [lo, a, hi, b]; });
}

/** Which hand is outside, walking along this line? */
const handOf = (room, [a, b]) => { const n = outward(room, a, b); return n[0] * (b[1] - a[1]) + n[1] * (a[0] - b[0]) > 0 ? 1 : -1; };
/** A band along a door or window, from `inner` inside its line to `outer` outside it: one piece for every step. */
export function band(room, path, inner, outer) { const h = handOf(room, path), a = beside(path, -inner, h), b = beside(path, outer, h); return path.slice(1).map((_, i) => [a[i], a[i + 1], b[i + 1], b[i]]); }

/** The slanted and round walls of one room, and the corner pieces where a straight wall meets them. */
function slanted(room, skin) {
  const straight = wallEdges(room), isStraight = (p, q) => straight.some((e) => { const k = e.dir === 'x' ? 0 : 1, m = (p[k] + q[k]) / 2; return p[1 - k] === e.at && q[1 - k] === e.at && m > e.from && m < e.to; }), out = [];
  const ends = room.bends.flatMap((b) => [b.wall[0], b.wall.at(-1)]);
  for (const whole of outlineOf(room)) {
    // a bend can begin with a piece of straight wall, in line with the straight wall before it
    const line = whole.flatMap((p, i) => { const q = whole[(i + 1) % whole.length]; return [p, ...ends.filter((e) => far(e, p) > 1 && far(e, q) > 1 && nearest(p, q, e).far < 0.5).sort((a, b) => far(p, a) - far(p, b))]; });
    const n = line.length, hand = handOf(room, line), tip = beside(line, skin, hand, true), even = line.map((p, i) => isStraight(p, line[(i + 1) % n]));
    line.forEach((p, i) => {
      const j = (i + 1) % n, q = line[j]; if (!even[i]) { out.push([p, q, tip[j], tip[i]]); return; }
      const side = beside([p, q], skin, hand); if (!even[(i + n - 1) % n]) out.push([p, side[0], tip[i]]); if (!even[j]) out.push([q, side[1], tip[j]]);
    });
  }
  return out;
}
/** How deep the wall around a doorway is: [towards the room, away from it]. A way out is only as deep as the outer wall. */
function depth(flat, room, o, skin) {
  const i = (o.path.length - 1) >> 1, n = outward(room, o.path[i - (o.path.length % 2)] || o.path[0], o.path[i + 1] || o.path[1]), m = mix(o.path[0], o.path.at(-1), 0.5), reach = (w) => { for (let d = 0; d <= 420; d += 5) if (flat.rooms.some((r) => onFloor(r, m[0] + n[0] * d * w, m[1] + n[1] * d * w))) return d; return null; }, a = reach(-1) ?? 0; return [a, reach(1) ?? Math.max(0, skin - a)];
}

/** A leftover of cutting, thinner than 1.5 mm: it would stand in front of the real wall as a sheet of paper. */
const film = (pts) => { const q = boxAround(pts); return size(pts) < 1.5 * Math.hypot(q[2] - q[0], q[3] - q[1]); };

/**
 * boxes: the right-angled walls; cuts: the boxes of the doors and windows in them, [{ kind, box, sill, head, wide }].
 * Gives the same list with the floor of the bends taken out, the slanted and round walls put in, and their own doors and windows opened.
 */
export function bentWalls(flat, boxes, cuts, { SKIN, DOOR, CEILING }) {
  const byId = (id) => flat.rooms.find((r) => r.id === id), floors = flat.rooms.flatMap((r) => patches(r).flatMap((p) => triangles(p) || [])), taken = [...flat.rooms.flatMap((r) => r.rects.map(corners)), ...floors, ...boxes.filter((b) => b[4] === 0 && b[5] === CEILING).map(corners)], open = cuts.map((c) => ({ ...c, quad: corners(c.box) }));
  let list = []; for (const b of boxes) { const c = corners(b), left = without(c, floors); if (left.length === 1 && left[0] === c) list.push({ box: b, pts: c, z0: b[4], z1: b[5], kind: b[6] }); else for (const pts of left) list.push({ pts, z0: b[4], z1: b[5], kind: b[6] }); }
  for (const room of flat.rooms) if (room.bends) for (const q of slanted(room, SKIN)) for (const pts of without(q, taken)) { taken.push(pts); list.push({ pts, z0: 0, z1: CEILING, kind: 'wall' }); }
  for (const o of flat.openings) if (o.path) { const room = byId(o.a) || byId(o.b), [a, b] = depth(flat, room, o, SKIN); o.gap = [o.at - (a + b) / 2, o.at + (a + b) / 2]; o.reach = [a, b]; for (const quad of band(room, o.path, a + 6, b + 6)) open.push({ kind: 'door', quad, wide: o.wide }); }
  // the side of a bay is narrow, but its glass is as high as the front's
  for (const w of flat.windows) if (w.path) { const room = byId(w.room), small = room.kind === 'bath'; Object.assign(w, { sill: small ? 1400 : 900, head: small ? 2100 : 2350, depth: SKIN }); for (const quad of band(room, w.path, 4, SKIN + 60)) open.push({ kind: 'window', quad, sill: w.sill, head: w.head }); }
  for (const c of open) {
    const q = boxAround(c.quad); list = list.flatMap((p) => {
      const b = boxAround(p.pts); if ((p.box && c.box) || b[0] >= q[2] || q[0] >= b[2] || b[1] >= q[3] || q[1] >= b[3]) return [p]; const cut = divide(p.pts, c.quad); if (!cut.in) return [p];
      const keep = (z0, z1, kind) => (Math.min(z1, p.z1) > Math.max(z0, p.z0) ? [{ pts: cut.in, z0: Math.max(z0, p.z0), z1: Math.min(z1, p.z1), kind }] : []), still = c.kind === 'window' ? [...keep(0, c.sill, 'sill'), ...keep(c.head, CEILING, 'over')] : c.wide ? [] : keep(DOOR, CEILING, 'over'); return [...cut.out.map((pts) => ({ ...p, box: undefined, pts })), ...still];
    });
  }
  const mm = (v) => Math.round(v * 10) / 10; return list.filter((p) => p.box || !film(p.pts)).map((p) => p.box || [...boxAround(p.pts).map(mm), p.z0, p.z1, p.kind, p.pts.map((v) => v.map(mm))]);
}
