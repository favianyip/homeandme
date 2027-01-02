// Home & Me instant design: small sums with polygons in the plan. A polygon is a list of points [x, y] in millimetres.
// Nothing in here knows what a room or a wall is.

const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
export const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const long = (path) => path.slice(1).reduce((t, p, i) => t + far(path[i], p), 0);
/** Twice the area, with a sign for the way round. */
const turn = (pts) => pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
export const size = (pts) => Math.abs(turn(pts)) / 2;
export const boxAround = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
export const corners = (q) => [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]];
/** A line moved sideways by so many mm, its corners kept whole. hand: 1 or -1, the side it moves to. ring: the last point joins the first. */
export function beside(path, by, hand, ring = false) {
  const n = path.length, way = (i) => { const a = path[i], b = path[(i + 1) % n], l = far(a, b); return [(hand * (b[1] - a[1])) / l, (hand * (a[0] - b[0])) / l]; };
  return path.map((p, i) => { const u = i || ring ? way((i + n - 1) % n) : way(0), v = i < n - 1 || ring ? way(i) : u, d = Math.max(0.3, 1 + u[0] * v[0] + u[1] * v[1]); return [p[0] + ((u[0] + v[0]) / d) * by, p[1] + ((u[1] + v[1]) / d) * by]; });
}
/** Is this spot inside? Several outlines together: a hole counts as outside. */
export function within(loops, x, y) {
  let on = false; for (const l of loops) for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > y !== l[j][1] > y && x < ((l[j][0] - l[i][0]) * (y - l[i][1])) / (l[j][1] - l[i][1]) + l[i][0]) on = !on; return on;
}
/** The spot on the line from a to b that is nearest to p: { at: 0 to 1, point, far }. */
export function nearest(a, b, p) {
  const l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, at = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)) : 0, point = mix(a, b, at); return { at, point, far: far(point, p) };
}
/** Do the lines a-b and c-d cross, not counting a shared end? */
export function crossing(a, b, c, d) { const e = 1e-6, s = cross(a, b, c), t = cross(a, b, d), u = cross(c, d, a), v = cross(c, d, b); return ((s > e && t < -e) || (s < -e && t > e)) && ((u > e && v < -e) || (u < -e && v > e)); }

/** The part of a polygon on one side of the line through a and b. */
function side(pts, a, b, keep) {
  const out = [], v = pts.map((p) => cross(a, b, p) * keep); for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; if (v[i] >= 0) out.push(pts[i]); if ((v[i] > 0 && v[j] < 0) || (v[i] < 0 && v[j] > 0)) out.push(mix(pts[i], pts[j], v[i] / (v[i] - v[j]))); } return out.filter((p, i) => far(p, out[(i + 1) % out.length]) > 0.05);
}
const TINY = 60;   // mm2: less than a grain of sand on the plan
/** Divide a polygon by another one that has no inward corners: { in: one polygon or null, out: the pieces outside it }. */
export function divide(pts, by) {
  const way = Math.sign(turn(by)), out = []; let rest = pts;
  for (let i = 0; i < by.length && rest; i++) { const a = by[i], b = by[(i + 1) % by.length]; if (far(a, b) < 0.01) continue; const off = side(rest, a, b, -way); if (off.length > 2 && size(off) > TINY) out.push(off); rest = side(rest, a, b, way); if (rest.length < 3 || size(rest) < TINY) rest = null; }
  return rest ? { in: rest, out } : { in: null, out: [pts] };
}
/** What is left of a polygon when all of these are taken out of it. */
export function without(pts, list) { let left = [pts]; for (const q of list) { const b = boxAround(q); left = left.flatMap((p) => { const c = boxAround(p); return c[0] < b[2] && b[0] < c[2] && c[1] < b[3] && b[1] < c[3] ? divide(p, q).out : [p]; }); } return left; }

/** Any polygon as triangles. */
export function triangles(pts) {
  const way = Math.sign(turn(pts)), left = pts.slice(), out = [];
  while (left.length > 3) {
    let best = -1, flat = -1; for (let i = 0; i < left.length; i++) {
      const a = left[(i + left.length - 1) % left.length], b = left[i], c = left[(i + 1) % left.length], s = cross(a, b, c) * way; if (Math.abs(s) < 1e-6) { flat = i; break; }
      if (s > 0 && !left.some((p) => far(p, a) > 0.01 && far(p, b) > 0.01 && far(p, c) > 0.01 && cross(a, b, p) * way >= 0 && cross(b, c, p) * way >= 0 && cross(c, a, p) * way >= 0)) { best = i; break; }
    }
    if (flat >= 0) { left.splice(flat, 1); continue; } if (best < 0) return null;
    out.push([left[(best + left.length - 1) % left.length], left[best], left[(best + 1) % left.length]]); left.splice(best, 1);
  }
  if (left.length === 3 && size(left) > 0) out.push(left); return out;
}

/** Lines laid end to end into closed outlines. */
export function chain(lines) {
  const left = lines.slice(), same = (a, b) => far(a, b) < 1.5, out = [];
  while (left.length) { const l = left.pop().slice(); while (!same(l[0], l.at(-1))) { const i = left.findIndex((s) => same(s[0], l.at(-1)) || same(s.at(-1), l.at(-1))); if (i < 0) return null; const s = left.splice(i, 1)[0]; l.push(...(same(s[0], l.at(-1)) ? s : s.slice().reverse()).slice(1)); } l.pop(); out.push(tidy(l)); } return out;
}
/** Without points that lie on a straight line between their neighbours. */
function tidy(l) { return l.filter((p, i) => { const a = l[(i + l.length - 1) % l.length], b = l[(i + 1) % l.length]; return Math.abs(cross(a, b, p)) > 1e-6 * far(a, b) || (p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1]) < 0; }); }
