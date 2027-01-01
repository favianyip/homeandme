// Home & Me instant design: one more room from one point inside it. Used where the sheet prints a name and no room was found, and
// where the customer taps a room that is missing.
import { edgesOf, mergeRects } from './read-plan.js';

/** The box around a point, grown until each side meets a wall or another room: [x0, y0, x1, y1] in mm, or null. A box too small for a
 *  room stopped at a shower screen: then only a wall, drawn with two lines or solid, may stop it.
 *  dark(x, y): ink at this place, in mm. step: one pixel in mm. size: [width, height] of the picture in mm. least: the smallest such
 *  room in square metres. */
export function growRoom(flat, dark, x, y, step, size, least = 0.9) {
  const at = [flat, dark, x, y, step, size], area = (b) => (b ? ((b[2] - b[0]) * (b[3] - b[1])) / 1e6 : 0), first = grow(...at, false); if (area(first) >= least) return first;
  const wider = grow(...at, true); return area(wider) > area(first) ? wider : first;
}

function grow(flat, dark, x, y, step, size, double) {
  const taken = (a, b) => flat.rooms.some((q) => q.rects.some((r) => a > r[0] && a < r[2] && b > r[1] && b < r[3])); if (taken(x, y)) return null;
  const box = [x - 200, y - 200, x + 200, y + 200];
  /** A line along most of this side, or floor that belongs to another room. */
  const shut = (side) => {
    const across = side % 2, lo = box[1 - across], hi = box[3 - across], out = side < 2 ? -1 : 1, at = box[side] + out * step, mid = (lo + hi) / 2, half = Math.max(hi - lo, 900) / 2; let ink = 0, n = 0, met = 0, m = 0; const on = (t, k) => (across ? dark(t, at + out * k * step) : dark(at + out * k * step, t)), second = (t) => { for (let k = 3; k * step < 280; k++) if (on(t, k)) return true; return false; };
    if (at < 0 || at > size[across]) return true;
    for (let t = mid - half; t <= mid + half; t += step) { n++; if ((on(t, 0) || on(t, 1)) && (!double || second(t))) ink++; if (t > lo && t < hi) { m++; if (across ? taken(t, at) : taken(at, t)) met++; } }
    return ink > n * 0.55 || met > m * 0.25;
  };
  for (let go = true; go;) { go = false; for (let side = 0; side < 4; side++) if (!shut(side)) { box[side] += side < 2 ? -step : step; go = true; } if (box[2] - box[0] > 7500 || box[3] - box[1] > 7500) return null; }
  const w = box[2] - box[0], h = box[3] - box[1]; return Math.min(w, h) < 650 || w * h < 0.9e6 || box[0] <= step || box[1] <= step || box[2] >= size[0] - step || box[3] >= size[1] - step ? null : box.map(Math.round);
}

/** Rooms that stop short of their wall, because a measuring line or a step is drawn through them, are carried on to it.
 *  ink(x, y): ink at this place, in mm. */
export function reachWalls(flat, ink, step) {
  const taken = (x, y) => flat.rooms.some((q) => q.rects.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3]));
  for (const room of flat.rooms) for (const e of edgesOf(room.rects)) {
    if (e.to - e.from < 900 || !room.kind || room.kind === 'hall') continue; const at = (t, o) => (e.dir === 'x' ? [t, e.at + e.out * o] : [e.at + e.out * o, t]);
    const row = (o) => { let n = 0, dark = 0; for (let t = e.from + 60; t < e.to - 60; t += step) { n++; if (ink(...at(t, o))) dark++; } return dark / n; };
    let reach = 0; for (let o = step; o < 1600; o += step) { let met = 0, n = 0; for (let t = e.from + 60; t < e.to; t += 60) { n++; if (taken(...at(t, o))) met++; } if (met > n * 0.1) break; if (row(o) > 0.25) { reach = o; break; } }
    if (reach < 200) continue;
    // both sides of the new strip are shut, by a wall or by another room
    const shut = [[e.from, -1], [e.to, 1]].every(([t, s]) => { let n = 0, ok = 0; for (let o = step; o < reach; o += step) { n++; for (let k = -60; k < 330; k += step / 2) if (ink(...at(t + s * k, o)) || (k > 20 && taken(...at(t + s * k, o)))) { ok++; break; } } return ok > n * 0.7; }); if (!shut) continue;
    const a = Math.min(e.at, e.at + e.out * reach), b = Math.max(e.at, e.at + e.out * reach), strip = (e.dir === 'x' ? [e.from, a, e.to, b] : [a, e.from, b, e.to]).map(Math.round); room.rects = mergeRects([...room.rects, strip]); room.area = +(room.area + ((strip[2] - strip[0]) * (strip[3] - strip[1])) / 1e6).toFixed(2);
    for (const w of [...flat.windows, ...flat.openings]) if ((w.room === room.id || w.a === room.id || w.b === room.id) && w.dir === e.dir && Math.abs(w.at - e.at) < 200 && w.from > e.from - 100 && w.to < e.to + 100) w.at = Math.round(e.at + e.out * reach);
  }
}

/** A passage that no room took: floor shut in by walls and rooms on every side, and open to a room beside it. ink(x, y) in mm. */
export function addPassages(flat, ink, step) {
  const all = flat.rooms.flatMap((q) => q.rects), box = [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...all.map((r) => r[i]))), S = 100, nx = Math.ceil((box[2] - box[0]) / S), ny = Math.ceil((box[3] - box[1]) / S);
  for (let round = 0; round < 3; round++) {
    const at = (x, y) => flat.rooms.find((q) => q.rects.some((r) => x > r[0] && x < r[2] && y > r[1] && y < r[3])), free = new Uint8Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = box[0] + i * S, y = box[1] + j * S; let ok = !at(x + S / 2, y + S / 2); for (let a = 0; ok && a < S; a += step) for (let b = 0; b < S; b += step) if (ink(x + a, y + b)) { ok = false; break; } free[j * nx + i] = ok ? 1 : 0; }
    const seen = new Uint8Array(nx * ny), spots = [];
    for (let k = 0; k < free.length; k++) if (free[k] && !seen[k]) { const l = [k]; seen[k] = 1; let edge = false; for (let n = 0; n < l.length; n++) { const i = l[n] % nx, j = (l[n] - i) / nx; if (!i || !j || i === nx - 1 || j === ny - 1) edge = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (j + b) * nx + i + a; if (i + a >= 0 && i + a < nx && j + b >= 0 && j + b < ny && free[q] && !seen[q]) { seen[q] = 1; l.push(q); } } } if (!edge && l.length > 60) spots.push(l); }
    let added = false; for (const l of spots.sort((a, b) => b.length - a.length)) {
      // the largest box of free floor in it
      const own = new Set(l); let best = null; for (const k of l) { const i = k % nx, j = (k - i) / nx; let w = Infinity; for (let h = 0; own.has((j + h) * nx + i); h++) { let n = 0; while (n < w && i + n < nx && own.has((j + h) * nx + i + n)) n++; w = n; if (w > 6 && h > 5 && (!best || w * (h + 1) > best.n)) best = { n: w * (h + 1), r: [i, j, i + w, j + h + 1] }; } }
      if (!best) continue; const c = best.r.map((v, i) => box[i % 2] + v * S), r = growRoom(flat, ink, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2, step, [1e6, 1e6], 99); if (!r) continue;
      const id = 'r' + (Math.max(0, ...flat.rooms.map((q) => +q.id.slice(1) || 0)) + 1), ways = [];
      for (const e of edgesOf([r])) for (let t = e.from + S / 2, way = null; t < e.to; t += S) {
        let to = null; for (let o = step; o < 350; o += step) { const p = e.dir === 'x' ? [t, e.at + e.out * o] : [e.at + e.out * o, t]; if (ink(...p)) break; const q = at(...p); if (q) { to = ['living', 'kitchen', 'hall'].includes(q.kind) ? q.id : null; break; } }
        if (to && way && way.b === to) way.to = Math.round(t + S / 2); else if (to) ways.push(way = { a: id, b: to, dir: e.dir, at: e.at, from: Math.round(t - S / 2), to: Math.round(t + S / 2), wide: true }); else way = null;
      }
      const open = ways.filter((w) => w.to - w.from > 650); if (!open.length) continue; flat.openings.push(...open); flat.rooms.push({ id, kind: 'hall', area: +(((r[2] - r[0]) * (r[3] - r[1])) / 1e6).toFixed(2), rects: [r] }); added = true; break;
    }
    if (!added) return;
  }
}

/** A flat with three bedrooms has two bathrooms, back to back or side by side. Where only one was found, the space of about its size
 *  on the other side of one of its walls is the second. ink(x, y) in mm. */
export function secondBath(flat, ink, step) {
  const baths = flat.rooms.filter((q) => q.kind === 'bath'), size = (b) => (b[2] - b[0]) * (b[3] - b[1]); if (baths.length !== 1 || flat.rooms.filter((q) => ['main', 'bedroom'].includes(q.kind)).length < 3) return;
  const r = baths[0].rects, b = [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(...r.map((q) => q[i]))), w = b[2] - b[0] + 120, h = b[3] - b[1] + 120, x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2, off = (q) => Math.abs(Math.log(size(q) / size(b)));
  const best = [[w, 0], [-w, 0], [0, h], [0, -h]].map(([p, q]) => growRoom(flat, ink, x + p, y + q, step, [1e6, 1e6], (size(b) * 0.7) / 1e6)).filter((q) => q && off(q) < 0.5).sort((p, q) => off(p) - off(q))[0];
  if (best) flat.rooms.push({ id: 'r' + (Math.max(0, ...flat.rooms.map((q) => +q.id.slice(1) || 0)) + 1), kind: 'bath', area: +(size(best) / 1e6).toFixed(2), rects: [best] });
}
