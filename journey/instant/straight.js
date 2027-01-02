// Home & Me instant design: makes a scan or a phone photo of a floor plan look like the sheet it was taken from.
// Shadows are lifted to white paper, and a sheet that was scanned crooked or photographed at an angle is straightened.
// Pure functions on pixels. A clean, straight drawing comes out as null: nothing to do.

/** Every spot against the paper around it: a shadow or yellow light is no longer darker than the lines need. */
export function flatten(rgba, W, H) {
  const cell = Math.max(8, Math.round(Math.max(W, H) / 60)), C = Math.ceil(W / cell), R = Math.ceil(H / cell), tone = new Float32Array(C * R * 3);
  for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) for (let k = 0; k < 3; k++) {
    const seen = []; for (let y = j * cell; y < Math.min(H, (j + 1) * cell); y += 2) for (let x = i * cell; x < Math.min(W, (i + 1) * cell); x += 2) seen.push(rgba[(y * W + x) * 4 + k]);
    seen.sort((a, b) => a - b); tone[(j * C + i) * 3 + k] = seen[Math.floor(seen.length * 0.9)];
  }
  // timber is no yellow light: a cell much warmer than the lightest paper takes the light of the paper round it, or its floor would come out white and its walls pale
  const warm = (n) => tone[n * 3] / Math.max(1, tone[n * 3 + 2]), light = [...Array(C * R).keys()].sort((a, b) => tone[b * 3 + 2] - tone[a * 3 + 2]).slice(0, Math.ceil(C * R * 0.2)).map(warm).sort((a, b) => a - b), usual = light[light.length >> 1];
  for (let left = [...Array(C * R).keys()].filter((n) => warm(n) > usual * 1.15), own = new Set(left); left.length && left.length < C * R;) {
    const got = []; for (const n of left) { const i = n % C, near = [i > 0 && n - 1, i < C - 1 && n + 1, n >= C && n - C, n < C * (R - 1) && n + C].filter((m) => m !== false && !own.has(m)); if (near.length) got.push([n, [0, 1, 2].map((k) => near.reduce((t, m) => t + tone[m * 3 + k], 0) / near.length)]); }
    for (const [n, c] of got) { own.delete(n); for (const k of [0, 1, 2]) tone[n * 3 + k] = c[k]; } left = left.filter((n) => own.has(n));
  }
  // a cell full of wall takes the paper of its neighbours
  const wide = (from) => { const to = from.slice(); for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) for (let k = 0; k < 3; k++) { let m = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < C && y < R) m = Math.max(m, from[(y * C + x) * 3 + k]); } to[(j * C + i) * 3 + k] = m; } return to; };
  const soft = (from) => { const to = from.slice(); for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) for (let k = 0; k < 3; k++) { let m = 0, n = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < C && y < R) { m += from[(y * C + x) * 3 + k]; n++; } } to[(j * C + i) * 3 + k] = m / n; } return to; };
  const paper = soft(wide(tone)), out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < H; y++) { const v = Math.min(R - 1.001, Math.max(0, y / cell - 0.5)), j = Math.floor(v), q = v - j, j1 = Math.min(R - 1, j + 1);
    for (let x = 0; x < W; x++) { const u = Math.min(C - 1.001, Math.max(0, x / cell - 0.5)), i = Math.floor(u), p = u - i, i1 = Math.min(C - 1, i + 1), at = (y * W + x) * 4;
      for (let k = 0; k < 3; k++) { const t = (paper[(j * C + i) * 3 + k] * (1 - p) + paper[(j * C + i1) * 3 + k] * p) * (1 - q) + (paper[(j1 * C + i) * 3 + k] * (1 - p) + paper[(j1 * C + i1) * 3 + k] * p) * q; out[at + k] = Math.min(255, (rgba[at + k] * 262) / Math.max(40, t)); }
      out[at + 3] = 255; } }
  return out;
}

/** A picture made on a computer has pure white paper; a photo has hardly any. Its greys and colours are drawn, not shadows. */
const drawn = (rgba) => { let white = 0; for (let i = 0; i < rgba.length; i += 28) if (Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) >= 250) white++; return white > (rgba.length / 28) * 0.12; };

/** How uneven the paper is: the share of the sheet whose paper is much darker than the brightest paper on it. */
export function uneven(rgba, W, H) {
  const cell = Math.max(8, Math.round(Math.max(W, H) / 30)), tones = [];
  for (let y0 = 0; y0 + cell <= H; y0 += cell) for (let x0 = 0; x0 + cell <= W; x0 += cell) { const seen = []; for (let y = y0; y < y0 + cell; y += 3) for (let x = x0; x < x0 + cell; x += 3) { const i = (y * W + x) * 4; seen.push((rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3); } seen.sort((a, b) => a - b); tones.push(seen[Math.floor(seen.length * 0.9)]); }
  tones.sort((a, b) => a - b); const top = tones[Math.floor(tones.length * 0.97)]; return top < 238 ? 1 : tones.filter((t) => t < top - 14 && t > 90).length / tones.length;
}

/** How sharply the lines stand out when they lean this much (radians): level ones, or upright ones. more: how much more they lean at the far side of the sheet than in its
 *  middle, and less at the near side, as on a photo taken from one side. Judged on all lines at once: one half of a sheet often holds too few. */
function sharp(spots, level, [w, h], angle, more = 0) {
  const span = Math.ceil(Math.max(w, h) * 1.6), bins = new Float64Array(span * 2), side = 2 / (level ? h : w);
  for (const [x, y] of spots) bins[Math.round((level ? y - x * Math.tan(angle + more * y * side) : x + y * Math.tan(angle + more * x * side)) + span / 2)]++;
  let s = 0; for (const n of bins) s += n * n; return s;
}
/** The lean, in radians, at which the lines are sharpest: [angle, more]. `plain` stays unless another is clearly better: a few strokes or a grey pattern prove nothing. */
function lean(score, most, plain, gain, tilt = 0) {
  const deg = Math.PI / 180; let best = plain, top = score(...plain) * gain;
  for (const [step, reach] of [[0.5, most], [0.1, 0.5], [0.03, 0.1]]) { const [a, m] = best, far = tilt && Math.min(tilt, reach * 2); for (let e = -far; e <= far + 1e-9; e += step * 2) for (let d = -reach; d <= reach + 1e-9; d += step) { const at = [a + d * deg, m + e * deg], s = score(...at); if (s > top) { top = s; best = at; } } }
  return best;
}

/** The four corners on the picture that become the corners of a straight sheet, or null when it is straight already. own: how much
 *  sharper the lines of one direction must be at a lean of their own. A photo is seen from a side; a scan, or a drawing made on a computer, is turned at most.
 *  paper: the lean of the sheet's own edges, where they are all seen; they tell more than the lines. */
export function cornersOf(gray, W, H, own = 1.05, most = 12, paper = null) {
  const k = 700 / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k), spots = [];
  // edges only: a large dark patch says nothing about direction
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const at = (a, b) => gray[Math.min(H - 1, Math.round(b / k)) * W + Math.min(W - 1, Math.round(a / k))], v = at(x, y); if (v < 190 && (at(x - 2, y) > v + 50 || at(x + 2, y) > v + 50 || at(x, y - 2) > v + 50 || at(x, y + 2) > v + 50)) spots.push([x - w / 2, y - h / 2]); }
  if (spots.length < 300 && !paper) return null; const one = lean((a) => sharp(spots, true, [w, h], a) + sharp(spots, false, [w, h], a), most, [0, 0], 1.02);   // a sheet that was only turned
  const whole = paper || [true, false].map((level) => lean((a, m) => sharp(spots, level, [w, h], a, m), 4, one, own, 4)), ends = ([a, m]) => [a - m / 2, a + m / 2], deg = 180 / Math.PI;
  let [top, low] = ends(whole[0]), [left, right] = ends(whole[1]);
  // on a flat scan everything leans the same way; small differences are noise
  if (Math.abs(top - low) * deg < 0.5 && Math.abs(left - right) * deg < 0.5) { const turn = Math.abs(whole[0][0] - whole[1][0]) * deg < 0.4 ? (whole[0][0] + whole[1][0]) / 2 : null; top = low = turn ?? whole[0][0]; left = right = turn ?? whole[1][0]; }
  if (Math.max(...[top, low, left, right].map(Math.abs)) * deg < 0.12) return null;
  // lines through the middle of each half, leaning as measured, set out to the edges of the sheet
  const across = (y0, a) => ({ y0, a: Math.tan(a) }), up = (x0, a) => ({ x0, a: -Math.tan(a) }), slope = (a, b, t) => a + (b - a) * t;
  const row = (t) => { const y = (t - 0.5) * h; return across(y, slope(top, low, (t - 0.25) * 2)); }, col = (t) => { const x = (t - 0.5) * w; return up(x, slope(left, right, (t - 0.25) * 2)); };
  const meet = (r, c) => { const y = (r.y0 + r.a * c.x0) / (1 - r.a * c.a); return [(c.x0 + c.a * y + w / 2) / k, (y + h / 2) / k]; };
  return [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => meet(row(v), col(u)));
}

/** Draws the picture again so that these four corners become its corners. */
export function pull(rgba, W, H, corners) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners, dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det, a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, out = new Uint8ClampedArray(rgba.length).fill(255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H, z = g * u + h * v + 1, X = (a * u + b * v + x0) / z - 0.5, Y = (d * u + e * v + y0) / z - 0.5, i = Math.floor(X), j = Math.floor(Y); if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) continue;
    const p = X - i, q = Y - j, n = (j * W + i) * 4, o = (y * W + x) * 4; for (let k = 0; k < 3; k++) out[o + k] = (rgba[n + k] * (1 - p) + rgba[n + 4 + k] * p) * (1 - q) + (rgba[n + W * 4 + k] * (1 - p) + rgba[n + W * 4 + 4 + k] * p) * q;
  }
  return out;
}

/** How the edges of a sheet on a table lean, level ones and upright ones, each as [angle, more]; null unless all four are seen and straight. table: 1 for each spot of it. */
function edgesOfPaper(table, W, H) {
  const side = (level, far) => {
    const long = level ? W : H, deep = level ? H : W, at = []; for (let a = Math.round(long * 0.2); a < long * 0.8; a += 4) { let d = 0; for (; d < deep && table[level ? (far ? H - 1 - d : d) * W + a : a * W + (far ? W - 1 - d : d)]; d++); if (d > 3 && d < deep * 0.4) at.push([a - long / 2, (far ? deep - 1 - d : d) - deep / 2]); }
    const fit = (some) => { const n = some.length, mx = some.reduce((t, q) => t + q[0], 0) / n, my = some.reduce((t, q) => t + q[1], 0) / n, k = some.reduce((t, q) => t + (q[0] - mx) * (q[1] - my), 0) / some.reduce((t, q) => t + (q[0] - mx) ** 2, 0); return [k, my - k * mx]; };
    if (at.length < long * 0.12) return null; let line = fit(at); const near = at.filter(([a, d]) => Math.abs(d - line[0] * a - line[1]) < deep * 0.006); if (near.length < at.length * 0.8) return null;
    line = fit(near); return { angle: Math.atan(line[0]) * (level ? 1 : -1), at: line[1] / (deep / 2) };
  };
  const all = [[true, false], [true, true], [false, false], [false, true]].map(([level, far]) => side(level, far)); if (all.some((q) => !q)) return null;
  return [[all[0], all[1]], [all[2], all[3]]].map(([p, q]) => { const more = (q.angle - p.angle) / (q.at - p.at); return [p.angle - more * p.at, more]; });
}

/** The table around the sheet, or the black edge of a scan: dark all the way to the border of the picture. It becomes white. Returns how the edges of the sheet lean, where they are seen. */
export function wipeTable(rgba, W, H) {
  const seen = new Uint8Array(W * H), line = [], edge = Math.max(3, Math.round(Math.max(W, H) * 0.004)), add = (i) => { if (!seen[i] && Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) < 226) { seen[i] = 1; line.push(i); } };
  for (let x = 0; x < W; x++) { add(x); add((H - 1) * W + x); } for (let y = 0; y < H; y++) { add(y * W); add(y * W + W - 1); }
  for (let n = 0; n < line.length; n++) { const i = line[n], x = i % W; if (x) add(i - 1); if (x < W - 1) add(i + 1); if (i >= W) add(i - W); if (i < W * (H - 1)) add(i + W); }
  if (line.length < W * H * 0.02) return null;   // a line that runs off the sheet is part of the plan
  for (const i of line) { const x = i % W, y = (i - x) / W; for (const [a, b] of [[0, 0], [-edge, 0], [edge, 0], [0, -edge], [0, edge]]) { const p = x + a, q = y + b; if (p >= 0 && q >= 0 && p < W && q < H) rgba.fill(255, (q * W + p) * 4, (q * W + p) * 4 + 4); } }
  return edgesOfPaper(seen, W, H);
}

/** The whole treatment: new pixels, or null when the picture is fine as it is. */
export function straighten(rgba, W, H) {
  let pic = !drawn(rgba) && uneven(rgba, W, H) > 0.12 ? flatten(rgba, W, H) : null; const paper = pic && wipeTable(pic, W, H), now = pic || rgba, gray = new Uint8Array(W * H);
  for (let i = 0; i < gray.length; i++) gray[i] = (now[i * 4] * 77 + now[i * 4 + 1] * 151 + now[i * 4 + 2] * 28) >> 8;
  const corners = cornersOf(gray, W, H, drawn(rgba) ? 1.12 : 1.05, 12, paper); if (corners) pic = pull(now, W, H, corners);
  return pic;
}
