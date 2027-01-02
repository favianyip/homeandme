// Home & Me instant design: what straight rooms cannot hold, or do not cover. Rooms are made of upright rectangles, so a slanted or round
// outer wall comes out straight, and floor the reader found no room for leaves no trace. Both are found here on the picture itself, so the
// page can ask. Pure functions on pixels and a flat in the "hnm-flat-v1" form.
import { pieces, within } from './read-plan.js';

const CHORD = 560, BOW = 50, SLOPE = 0.2, LEAST = 620, BULGE = 1700, GAP = 700;   // mm: a piece of wall, how far it may bow, its slope, the length that counts, the flat top of a bay, and half the widest gap in a wall
const reach = (q, x, y) => Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - y, 0, y - q[3]));

/** The paper around the flat: what is reached from the edge of the picture without crossing a line. With a size, only a disc of that size (px) is let
 *  through, so gaps in the outer wall do not count. */
function paper(rgba, W, H, flat, disc = 0) {
  const mm = flat.mmPerPx, N = W * H, edge = []; for (let x = 0; x < W; x += 3) edge.push(x, N - W + x); for (let y = 0; y < H; y += 3) edge.push(y * W, y * W + W - 1);
  const mid = [0, 1, 2].map((k) => edge.map((p) => rgba[p * 4 + k]).sort((a, b) => a - b)[edge.length >> 1]), shut = new Uint8Array(N), spots = (q) => { const l = []; for (let y = Math.max(0, Math.round(q[1] / mm)); y <= Math.min(H - 1, q[3] / mm); y++) for (let x = Math.max(0, Math.round(q[0] / mm)); x <= Math.min(W - 1, q[2] / mm); x++) l.push(y * W + x); return l; };
  for (let p = 0; p < N; p++) if (Math.max(...mid.map((v, k) => Math.abs(rgba[p * 4 + k] - v))) > 26) shut[p] = 1;
  const ink = Uint8Array.from(shut);
  const close = (o) => { for (const p of spots(o.dir === 'x' ? [o.from - 30, o.at - 70, o.to + 30, o.at + 70] : [o.at - 70, o.from - 30, o.at + 70, o.to + 30])) shut[p] = 1; };
  const flood = () => { if (disc) return rolled(shut, W, H, disc); const out = new Uint8Array(N), todo = edge.filter((p) => !shut[p]); for (const p of todo) out[p] = 1; while (todo.length) { const p = todo.pop(), x = p % W; for (const q of [x ? p - 1 : p, x < W - 1 ? p + 1 : p, p - W, p + W]) if (q >= 0 && q < N && !out[q] && !shut[q]) { out[q] = 1; todo.push(q); } } return out; };
  for (const o of flat.openings) if (o.a === 'out' || o.b === 'out') close(o);
  // where the paper runs into a room, its windows are closed first, and then the whole room as it was read: a false window may also lie across a slanted corner
  const wet = (out) => flat.rooms.filter((r) => { const l = r.rects.flatMap(spots); return l.reduce((t, p) => t + out[p], 0) > l.length * 0.3; }); let out = flood(), open = wet(out);
  if (open.length) { for (const w of flat.windows) if (open.some((r) => r.id === w.room)) close(w); for (const o of flat.openings) if (open.some((r) => r.id === o.a || r.id === o.b)) close(o); out = flood(); open = wet(out); }
  if (open.length) { for (const r of open) for (const q of r.rects) for (const p of spots(q)) shut[p] = 1; out = flood(); }
  return { out, ink, rgba };
}

/** Where a disc of r pixels can roll when it comes from outside the picture. */
function rolled(shut, W, H, r) {
  const m = Math.ceil(r) + 2, w = W + 2 * m, h = H + 2 * m, ink = new Uint8Array(w * h); for (let y = 0; y < H; y++) ink.set(shut.subarray(y * W, (y + 1) * W), (y + m) * w + m);
  const free = within(ink, w, h, r, 1, 0), { lab } = pieces(free, w, h), from = lab[0], centre = new Uint8Array(w * h); for (let p = 0; p < lab.length; p++) if (lab[p] === from) centre[p] = 1;
  const big = within(centre, w, h, r, 1, 1), out = new Uint8Array(W * H); for (let y = 0; y < H; y++) out.set(big.subarray((y + m) * w + m, (y + m) * w + m + W), y * W); return out;
}

/** The outline of a piece, pixel by pixel, clockwise. */
function outline(on, W, H, start) {
  const turn = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]], is = (x, y) => x >= 0 && y >= 0 && x < W && y < H && on[y * W + x], list = []; let [x, y] = start, d = 0;
  for (let n = 0; n < 8 * (W + H); n++) { list.push([x, y]); let k = 0; for (; k < 8; k++) { const t = (d + 6 + k) % 8; if (is(x + turn[t][0], y + turn[t][1])) { x += turn[t][0]; y += turn[t][1]; d = t; break; } } if (k === 8 || (x === start[0] && y === start[1])) break; }
  return list;
}

/** Is there a wall behind this run of the outline? A wall or a window has some depth: two lines, or one thick one. The swing of a gate is a single thin line with no room behind it. Looked at in the middle of the run, away from the post and the leaf. */
function solid(run, { out, ink }, W, H, flat) {
  const mm = flat.mmPerPx, room = (p) => flat.rooms.some((r) => r.rects.some((q) => reach(q, (p % W) * mm, ((p / W) | 0) * mm) < 60)); let deep = 0, all = 0; for (let n = 4; n < 9; n++) {
    const i = Math.round((run.length - 1) * (n / 12)), a = run[Math.max(0, i - 6)], b = run[Math.min(run.length - 1, i + 6)], q = run[i], c = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = [-(b[1] - a[1]) / c, (b[0] - a[0]) / c], at = (k) => Math.round(q[1] + side[1] * k) * W + Math.round(q[0] + side[0] * k);
    let first = -1, last = -1; for (let k = 0; k * mm < 260; k++) { const p = at(k); if (p < 0 || p >= W * H || (k > 4 && out[p])) break; if (ink[p]) { if (first < 0) first = k; last = k; } } all++; const thick = last - first + 1, back = at(Math.round(700 / mm)); if (thick > Math.max(100 / mm, 6) || (thick > Math.max(58 / mm, 4.2) && back >= 0 && back < W * H && room(back))) deep++;
  }
  return deep > all * 0.5;
}

/** How thick the wall behind this run is, in mm: from the outline to where the colour of the floor begins. 0 where that is not clear. */
function thickness(run, { rgba }, W, H, flat) {
  const mm = flat.mmPerPx, found = []; for (let n = 2; n < 11; n++) {
    const i = Math.round((run.length - 1) * (n / 12)), a = run[Math.max(0, i - 6)], b = run[Math.min(run.length - 1, i + 6)], q = run[i], c = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = [-(b[1] - a[1]) / c, (b[0] - a[0]) / c];
    const seen = (d) => { const x = Math.round(q[0] + (side[0] * d) / mm), y = Math.round(q[1] + (side[1] * d) / mm), p = (y * W + x) * 4; return x < 0 || y < 0 || x >= W || y >= H ? [0, 0, 0] : [rgba[p], rgba[p + 1], rgba[p + 2]]; }, deep = [280, 310, 340, 370, 400].map(seen), floor = [0, 1, 2].map((k) => deep.map((v) => v[k]).sort((u, v) => u - v)[2]);
    let last = 0; for (let d = 0; d < 260; d += mm / 2) if (seen(d).some((v, k) => Math.abs(v - floor[k]) > 40)) last = d; found.push(last + mm / 2);
  }
  found.sort((a, b) => a - b); return found[6] - found[2] < 50 && found[4] > 60 && found[4] < 250 ? Math.round(found[4]) : 0;
}

/** What the wall behind this run is drawn as: 'wall' when it is filled, 'glass' when a thin line runs along the middle between its two faces, '' when that is not clear. thick in mm. */
function drawnAs(run, { rgba }, W, H, mm, thick) {
  const votes = { wall: 0, glass: 0, '': 0 }; for (let n = 2; n < 11; n++) {
    const i = Math.round((run.length - 1) * (n / 12)), a = run[Math.max(0, i - 6)], b = run[Math.min(run.length - 1, i + 6)], c = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, deep = (thick || 130) / mm, seen = []; for (let d = 0; d <= deep; d += 0.5) { const x = Math.round(run[i][0] - ((b[1] - a[1]) / c) * d), y = Math.round(run[i][1] + ((b[0] - a[0]) / c) * d); seen.push(x >= 0 && y >= 0 && x < W && y < H && rgba[(y * W + x) * 4 + 1] < 175); }
    const core = seen.slice(Math.round(seen.length * 0.2), Math.round(seen.length * 0.8)), dark = core.filter(Boolean).length, first = core.indexOf(false), last = core.lastIndexOf(false); votes[dark > core.length * 0.8 ? 'wall' : dark && core.slice(first, last).includes(true) ? 'glass' : '']++;
  }
  return votes.wall > 6 ? 'wall' : votes.glass > 6 ? 'glass' : '';
}

/** The corners of a run of points: no point of the run is further than `off` from the line through them. */
function corners(run, off) {
  const a = run[0], b = run[run.length - 1], c = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let far = 0, at = 0; run.forEach((q, i) => { const d = Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / c; if (d > far) { far = d; at = i; } });
  return far <= off || run.length < 3 ? [a, b] : [...corners(run.slice(0, at + 1), off).slice(0, -1), ...corners(run.slice(at), off)];
}

/** Slanted and round pieces of the outline of the flat: { box, line, thick, as } in mm. The line runs along the outer face of the wall; thick is how thick the wall is, 0 where that is not clear; as is 'wall', 'glass' or '', see drawnAs. */
function slants(sheet, W, H, flat) {
  const mm = flat.mmPerPx, { out, ink } = sheet, drawn = within(ink, W, H, 2.5, 1, 1), fat = Math.max(1.5, 55 / mm), step = Math.max(4, Math.round(CHORD / mm)), found = [];
  // thin lines that stick out, such as measures, are shaved off; what is left and touches the rooms is the flat
  const { lab, list } = pieces(within(within(out, W, H, fat, 1, 0), W, H, fat, 1, 1), W, H), mine = new Set(flat.rooms.flatMap((r) => r.rects).map((q) => lab[Math.min(H - 1, Math.round((q[1] + q[3]) / 2 / mm)) * W + Math.min(W - 1, Math.round((q[0] + q[2]) / 2 / mm))])); mine.delete(0);
  for (const id of mine) {
    const on = Uint8Array.from(lab, (v) => (v === id ? 1 : 0)), first = on.indexOf(1), line = outline(on, W, H, [first % W, (first / W) | 0]), n = line.length, hit = new Uint8Array(n), pt = (i) => line[i % n]; if (n < step * 3) continue;
    for (let i = 0; i < n; i++) {
      const a = pt(i); let j = i + 1; while (j < i + n && Math.hypot(pt(j)[0] - a[0], pt(j)[1] - a[1]) < step) j++; const b = pt(j), dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); if (j - i > step * 1.6 || Math.min(Math.abs(dx), Math.abs(dy)) < len * SLOPE) continue;
      let bow = 0, air = 0; for (let k = i; k <= j; k++) { const q = pt(k); bow = Math.max(bow, Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / len); air += 1 - drawn[q[1] * W + q[0]]; } if (bow * mm < BOW && air < (j - i) * 0.1) for (let k = i; k <= j; k++) hit[k % n] = 1;
    }
    const at = hit.indexOf(0); if (at < 0) continue; for (let i = 0, last = -1e9; i < n; i++) { const k = (at + i) % n; if (!hit[k]) continue; if (i - last > 1 && (i - last) * mm < BULGE) for (let m = last + 1; m < i; m++) hit[(at + m) % n] = 1; last = i; }   // the top of a bay runs straight
    for (let i = 0; i < n;) {
      if (!hit[(at + i) % n]) { i++; continue; } const run = []; while (i < n && hit[(at + i) % n]) run.push(pt(at + i++)); const a = run[0], b = run[run.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) * mm < LEAST || !solid(run, sheet, W, H, flat)) continue;
      const xs = run.map((q) => q[0] * mm), ys = run.map((q) => q[1] * mm), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; if (Math.min(box[2] - box[0], box[3] - box[1]) > 220) { const thick = thickness(run, sheet, W, H, flat); found.push({ box: box.map(Math.round), line: corners(run, 22 / mm).map((q) => q.map((v) => Math.round(v * mm))), thick, as: drawnAs(run, sheet, W, H, mm, thick) }); }
    }
  }
  return found;
}

/** The largest upright rectangles on the floor of a missed room, three at most, each joined to the ones before: in mm. */
function blocks(free, c, W, H, mm) {
  const step = Math.max(1, Math.round(40 / mm)), pad = Math.ceil(700 / mm), x0 = Math.max(0, c.x0 - pad), y0 = Math.max(0, c.y0 - pad), cols = Math.floor((Math.min(W - 1, c.x1 + pad) - x0) / step), rows = Math.floor((Math.min(H - 1, c.y1 + pad) - y0) / step), on = new Uint8Array(cols * rows), got = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) on[j * cols + i] = free(x0 + i * step, y0 + j * step) ? 1 : 0;
  while (got.length < 3) {
    let best = null, size = 0; const tall = new Int32Array(cols), joins = (q) => !got.length || got.some((g) => Math.min(g[2], q[2]) - Math.max(g[0], q[0]) >= 0 && Math.min(g[3], q[3]) - Math.max(g[1], q[1]) >= 0 && Math.max(Math.min(g[2], q[2]) - Math.max(g[0], q[0]), Math.min(g[3], q[3]) - Math.max(g[1], q[1])) * step * mm > 600);
    for (let j = 0; j < rows; j++) { for (let i = 0; i < cols; i++) tall[i] = on[j * cols + i] ? tall[i] + 1 : 0; for (let i = 0; i < cols; i++) { let low = tall[i]; for (let k = i; k >= 0 && low; k--) { low = Math.min(low, tall[k]); const w = i - k + 1; if (w * low > size && Math.min(w, low) * step * mm >= 600) { const q = [k, j - low + 1, i + 1, j + 1]; if (joins(q)) { best = q; size = w * low; } } } } }
    if (!best || size * (step * mm) ** 2 < 0.6e6) break; got.push(best); for (let j = best[1]; j < best[3]; j++) on.fill(0, j * cols + best[0], j * cols + best[2]);
  }
  return got.map((q) => [x0 + q[0] * step, y0 + q[1] * step, x0 + q[2] * step, y0 + q[3] * step].map((v) => Math.round(v * mm)));
}

/** Every grey or black stroke (dark), and those thick enough for a wall (wall). */
function solidInk(rgba, W, H, mm) {
  const dark = new Uint8Array(W * H), r = Math.max(1, 28 / mm); for (let p = 0; p < W * H; p++) dark[p] = rgba[p * 4] * 0.3 + rgba[p * 4 + 1] * 0.59 + rgba[p * 4 + 2] * 0.11 < 165 && Math.max(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]) - Math.min(rgba[p * 4], rgba[p * 4 + 1], rgba[p * 4 + 2]) < 24 ? 1 : 0;
  return { dark, wall: within(within(dark, W, H, r, 0, 0), W, H, r, 1, 1) };
}
/** The share of the walls in the picture that stand away from every room: a second home beside the one that was read, or most of this one. */
function strays({ wall }, W, H, flat) {
  const mm = flat.mmPerPx, at = new Uint8Array(W * H), side = (v, most) => Math.max(0, Math.min(most, Math.round(v / mm))); let all = 0, away = 0;
  for (const r of flat.rooms) for (const q of r.rects) for (let y = side(q[1] - 600, H); y < side(q[3] + 600, H); y++) at.fill(1, y * W + side(q[0] - 600, W), y * W + side(q[2] + 600, W));
  for (let p = 0; p < wall.length; p++) if (wall[p]) { all++; if (!at[p]) away++; }
  return all ? +(away / all).toFixed(2) : 0;
}

/** Was the picture cut through the flat? Then walls end on one straight side of the drawing with open space between them, and nothing closes that side: no wall, no window. */
function cutOpen({ wall }, rgba, W, H, mm) {
  const tone = (x, y) => { const p = (Math.max(0, Math.min(H - 1, y)) * W + Math.max(0, Math.min(W - 1, x))) * 4; return rgba[p] * 0.3 + rgba[p + 1] * 0.59 + rgba[p + 2] * 0.11; };
  const { lab, list } = pieces(wall, W, H), long = list.map((c) => c && Math.max(c.x1 - c.x0, c.y1 - c.y0) * mm > 700), is = (x, y) => x >= 0 && y >= 0 && x < W && y < H && long[lab[y * W + x]], of = list.filter((c, i) => c && long[i]); if (!of.length) return false;
  const px = (v) => Math.max(1, Math.round(v / mm)), box = [Math.min(...of.map((c) => c.x0)), Math.min(...of.map((c) => c.y0)), Math.max(...of.map((c) => c.x1)), Math.max(...of.map((c) => c.y1))];
  return [[0, 1], [1, 1], [0, -1], [1, -1]].some(([k, way]) => {   // along x or along y, seen from the low or the high side
    const end = way > 0 ? box[1 - k] : box[3 - k], at = (t, deep) => (k ? [end + way * deep, t] : [t, end + way * deep]), runs = [];
    for (let t = box[k], from = -1; t <= box[k + 2] + 1; t++) { let on = false; for (let d = 0; d < px(70) && !on; d++) on = is(...at(t, d)); if (on && from < 0) from = t; if (!on && from >= 0) { runs.push([from, t]); from = -1; } }
    const stub = ([a, b]) => { if ((b - a) * mm > 600) return false; const m = (a + b) >> 1; let n = 0; for (let d = 0; d < px(700); d++) if (is(...at(m, d))) n++; return n > px(700) * 0.9; };
    return runs.some((r, i) => { const q = runs[i + 1]; if (!q || (q[0] - r[1]) * mm < 1500 || !stub(r) || !stub(q)) return false; let shut = 0, all = 0; for (let t = r[1] + px(60); t < q[0] - px(60); t += px(60)) { all++; for (let d = -px(100); d < px(600); d++) if (tone(...at(t, d)) + 10 < Math.min(tone(...at(t, d - 4)), tone(...at(t, d + 4)))) { shut++; break; }   // any line, a pale window too
      } return shut < all * 0.3; });
  });
}

/** Floor inside the outer walls that no room covers: { box, at, rects } in mm, at being a point on that floor and rects its shape. It has lines nearly all round, and walls or rooms for more than half. Where
 *  floors are coloured, white is a pipe shaft, a ledge or furniture. */
function bare({ out, ink }, { dark, wall }, rgba, W, H, flat, near) {
  const mm = flat.mmPerPx, room = new Uint8Array(W * H), DEEP = 320, list = [];
  const tint = (q) => { let n = 0, all = 0; for (let y = Math.max(0, Math.round(q[1] / mm)); y < Math.min(H, q[3] / mm); y += 2) for (let x = Math.max(0, Math.round(q[0] / mm)); x < Math.min(W, q[2] / mm); x += 2) { all++; n += ink[y * W + x]; } return n / (all || 1); }, shades = flat.rooms.map((r) => tint(r.rects[0])).sort((a, b) => a - b), tinted = shades[shades.length >> 1] > 0.5;
  // a strip along a window, too narrow for a balcony, is the ledge or the rack outside it
  const ledge = (q) => { const k = q[2] - q[0] < q[3] - q[1] ? 0 : 1, m = 1 - k; return q[k + 2] - q[k] < 950 && flat.windows.some((w) => (w.dir === 'y') === (k === 0) && w.at > q[k] - 400 && w.at < q[k + 2] + 400 && Math.min(w.to, q[m + 2]) - Math.max(w.from, q[m]) > 0.45 * (q[m + 2] - q[m])); };
  const inside = (x, y) => flat.rooms.some((r) => r.rects.some((q) => reach(q, x, y) < 200)), swings = flat.openings.filter((o) => o.a === 'out' || o.b === 'out').flatMap((o) => { const m = (o.from + o.to) / 2, side = [1, -1].map((s) => (o.dir === 'x' ? [m, o.at + s * 500] : [o.at + s * 500, m])), free = side.filter((q) => !inside(...q)); return free.length === 1 ? free : []; });   // where the gate swings, in front of the main door
  for (const r of flat.rooms) for (const q of r.rects) for (let y = Math.max(0, Math.floor(q[1] / mm)); y < Math.min(H, q[3] / mm); y++) room.fill(1, y * W + Math.max(0, Math.floor(q[0] / mm)), y * W + Math.min(W, Math.ceil(q[2] / mm)));
  const stop = new Uint8Array(W * H); for (let p = 0; p < W * H; p++) stop[p] = out[p] || room[p] || wall[p] ? 1 : 0;
  const { lab, list: parts } = pieces(within(stop, W, H, DEEP / mm, 1, 0), W, H), far = Math.round((DEEP + 260) / mm);
  for (const c of parts.slice(1)) {
    const k = DEEP / mm, box = [(c.x0 - k) * mm, (c.y0 - k) * mm, (c.x1 + k) * mm, (c.y1 + k) * mm]; if ((box[2] - box[0]) * (box[3] - box[1]) < 1.2e6 || !near(box) || ledge(box) || ((box[2] - box[0]) * (box[3] - box[1]) < 3e6 && swings.some(([x, y]) => reach(box, x, y) === 0))) continue;
    let all = 0, shut = 0, solid = 0, at = null, off = 1e9; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (lab[y * W + x] === c.id) { const aside = Math.hypot(x - (c.x0 + c.x1) / 2, y - (c.y0 + c.y1) / 2); if (aside < off) { off = aside; at = [x * mm, y * mm].map(Math.round); } for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (lab[(y + dy) * W + x + dx] === c.id) continue; all++; let line = 0; for (let n = 1; n <= far; n++) { const X = x + dx * n, Y = y + dy * n; if (X < 0 || Y < 0 || X >= W || Y >= H) break; const p = Y * W + X; if (wall[p] || room[p]) { solid++; line = 1; break; } line |= dark[p]; } shut += line; } }
    if (shut > all * 0.68 && solid > all * 0.5 && !(tinted && tint(box) < 0.5)) list.push({ box: box.map(Math.round), at, rects: blocks((x, y) => !stop[y * W + x], c, W, H, mm) });
  }
  return list;
}

/** The two sides of one bay, left and right of its straight window, are one piece. */
function joined(list) {
  const got = []; for (const b of list) {
    if (got.some((q) => [0, 1].every((k) => Math.min(q.box[k + 2], b.box[k + 2]) > Math.max(q.box[k], b.box[k])))) continue;   // the inner and the outer face of one wall
    const o = got.find((q) => [0, 1].some((k) => { const m = 1 - k, gap = Math.max(q.box[k], b.box[k]) - Math.min(q.box[k + 2], b.box[k + 2]), same = Math.min(q.box[m + 2], b.box[m + 2]) - Math.max(q.box[m], b.box[m]); return gap < BULGE * 1.5 && same > 0.6 * Math.min(q.box[m + 2] - q.box[m], b.box[m + 2] - b.box[m]) && Math.max(q.box[m + 2] - q.box[m], b.box[m + 2] - b.box[m]) < 1100; }));
    if (!o) { got.push(b); continue; } const ends = (p, q) => Math.hypot(p.line[p.line.length - 1][0] - q.line[0][0], p.line[p.line.length - 1][1] - q.line[0][1]);
    o.line = ends(o, b) < ends(b, o) ? [...o.line, ...b.line] : [...b.line, ...o.line]; o.box = [Math.min(o.box[0], b.box[0]), Math.min(o.box[1], b.box[1]), Math.max(o.box[2], b.box[2]), Math.max(o.box[3], b.box[3])]; if (o.as !== b.as) o.as = '';
  }
  return got;
}

/** What to ask about: bent, slanted or round outer walls as { box, line }, and unread, floor inside the outer walls that no room covers, as { box, at, rects }. All in mm. strays: the share of the walls that no room is near. cut: the picture was cut through the flat.
 *  words: what is printed, { t, x, y } in pixels; an air-con ledge is not floor. */
export function oddShapes(rgba, W, H, flat, words = []) {
  const near = (b) => flat.rooms.some((r) => r.rects.some((q) => Math.max(q[0] - b[2], b[0] - q[2], q[1] - b[3], b[1] - q[3]) < 500)), sheet = paper(rgba, W, H, flat), strokes = solidInk(rgba, W, H, flat.mmPerPx), bent = slants(sheet, W, H, flat);
  // once more with the gaps in the outer wall closed: the paper often runs into the flat, through thin lines or an entrance drawn without a door
  const shut = paper(rgba, W, H, flat, GAP / flat.mmPerPx), apart = (a, b) => Math.min(a[2], b[2]) < Math.max(a[0], b[0]) - 300 || Math.min(a[3], b[3]) < Math.max(a[1], b[1]) - 300, unread = bare(sheet, strokes, rgba, W, H, flat, near);
  for (const b of slants(shut, W, H, flat)) if (bent.every((o) => apart(o.box, b.box))) bent.push(b);
  for (const q of bare(shut, strokes, rgba, W, H, flat, near)) if (!unread.some((o) => q.at[0] > o.box[0] && q.at[0] < o.box[2] && q.at[1] > o.box[1] && q.at[1] < o.box[3])) unread.push(q);
  return { strays: strays(strokes, W, H, flat), cut: cutOpen(strokes, rgba, W, H, flat.mmPerPx), bent: joined(bent), unread: unread.filter((q) => !words.some((w) => /LEDGE|AIR-?\s?CON/i.test(w.t) && reach(q.box, w.x * flat.mmPerPx, w.y * flat.mmPerPx) < 400)) };
}
