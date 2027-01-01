// Home & Me instant design: one more room from one point inside it. Used where the sheet prints a name and no room was found, and
// where the customer taps a room that is missing.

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
