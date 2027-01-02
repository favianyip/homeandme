// Home & Me instant design: reads a floor plan picture into rooms, walls, doors and windows.
// Pure functions on pixels: no page, no network. Everything runs on the customer's own device.
//
// How it reads a plan:
//   1. wall ink: thick dark strokes. Three ways of looking are tried (solid black walls, walls drawn as
//      two thin lines, pale walls) and the reading that looks most like a home is kept.
//   2. windows: gaps in a wall run that carry long thin lines are closed, and remembered as windows.
//   3. rooms: open floor cut wherever it narrows to a doorway, using the distance to the nearest wall.
//   4. straight edges: room outlines are snapped to shared wall lines, then turned into millimetres
//      with the one number every owner knows, the floor area of the flat.
// The result is the "hnm-flat-v1" description used by layout.js, scene.js and the render engine.

import { freeBalcony, freePassage } from './run-on.js';
import { closeWays, fillHollow, findWays, sheetWalls, swings } from './doorways.js';
import { factsOf, settle } from './names.js';
import { doubtNames, oneOfEach, takeNames } from './doubts.js';
import { printedScale } from './area.js';
import { addNamedRooms, agreement, besideDoor, clearSwings, dropStray, findSwings, oneDoorPerBath, joinUnnamed, openWays, printedRooms, readGate, readFaintDoors, readSheetDoors, readSheetWindows, splitNamedRooms, soundDoors, fillCorners, yardDoors } from './by-words.js';
import { roomsByLines } from './by-lines.js';
import { addPassages, reachWalls, secondBath } from './grow.js';

export const FORMAT = 'hnm-flat-v1';

/* ---------- small image tools ---------- */

let gaps = new Uint16Array(0);   // working space, used again by every call
/** Rows to the nearest pixel equal to `on` in the same column, at most `most`. Masks hold only 0 and 1. */
function columnGaps(mask, W, H, on, most) {
  if (gaps.length !== W * H) gaps = new Uint16Array(W * H);
  const gap = gaps.fill(most);
  for (let p = 0; p < W; p++) if (mask[p] === on) gap[p] = 0;
  for (let p = W, up = 0; p < gap.length; p++, up++) { if (mask[p] === on) gap[p] = 0; else { const d = gap[up]; if (d < most) gap[p] = d + 1; } }
  for (let p = gap.length - W - 1, down = gap.length - 1; p >= 0; p--, down--) { const d = gap[down] + 1; if (d < gap[p]) gap[p] = d; }
  return gap;
}

/** Euclidean distance (px) from every pixel to the nearest pixel where mask is 1. */
export function distanceTo(mask, W, H) {
  const INF = 1e9, NONE = 65535, FAR = 1e8, gap = columnGaps(mask, W, H, 1, NONE), out = new Float32Array(W * H);
  const f = new Float64Array(W), v = new Int32Array(W), z = new Float64Array(W + 1);
  for (let row = 0; row < out.length; row += W) {
    for (let x = 0; x < W; x++) { const d = gap[row + x]; f[x] = d === NONE ? FAR : d * d; }
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < W; q++) {
      const fq = f[q] + q * q; let s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (fq - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < W; q++) { while (z[k + 1] < q) k++; const d = q - v[k]; out[row + q] = Math.sqrt(d * d + f[v[k]]); }
  }
  return out;
}

/** Same answer as distanceTo(...) <= r, many times faster: a column gap g reaches sqrt(r² - g²) pixels to each side.
 *  Marks with `yes` every pixel within r of a pixel whose mask is `on`, and the rest with the opposite. */
export function within(mask, W, H, r, on, yes) {
  let most = Math.floor(r * r) + 2; while (most > 0 && Math.fround(Math.sqrt(most)) > r) most--;
  const R = Math.floor(Math.sqrt(most)), side = new Int32Array(R + 2).fill(-W - 1); for (let g = 0; g <= R; g++) side[g] = Math.floor(Math.sqrt(most - g * g));
  const gap = columnGaps(mask, W, H, on, R + 1), out = new Uint8Array(W * H).fill(1 - yes);
  for (let row = 0, end = W; row < out.length; row = end, end += W) {
    let first = row; while (first < end && gap[first] > R) first++;
    if (first === end) continue;
    let last = end - 1; while (gap[last] > R) last--;
    for (let p = first, reach = -1; p < end && (p <= last || reach >= p); p++) { const to = p + side[gap[p]]; if (to > reach) reach = to; if (reach >= p) out[p] = yes; }
    for (let p = last, reach = end; p >= row && (p >= first || reach <= p); p--) { const to = p - side[gap[p]]; if (to < reach) reach = to; if (reach <= p) out[p] = yes; }
  }
  return out;
}
const grow = (m, W, H, r) => within(m, W, H, r, 1, 1);
const shrink = (m, W, H, r) => within(m, W, H, r, 0, 0);
const open = (m, W, H, r) => grow(shrink(m, W, H, r), W, H, r);
const close = (m, W, H, r) => shrink(grow(m, W, H, r), W, H, r);

/** Connected pieces of a mask (4-neighbour): labels from 1, with box and pixel count.
 *  Works on whole stretches of a row at a time: a stretch joins every stretch it touches in the row above. */
export function pieces(mask, W, H) {
  const lab = new Int32Array(W * H), list = [null], from = [], to = [], root = [];
  const top = (i) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  let above = 0;
  for (let y = 0; y < H; y++) {
    const row = y * W, end = row + W, here = from.length;
    for (let p = row; p < end;) {
      if (!mask[p]) { p++; continue; }
      const a = p; while (p < end && mask[p]) p++;
      const i = from.length; from.push(a); to.push(p); root.push(i);
      while (above < here && to[above] <= a - W) above++;
      for (let k = above; k < here && from[k] < p - W; k++) { const u = top(k), v = top(i); if (u < v) root[v] = u; else root[u] = v; }
    }
    above = here;
  }
  const ids = new Int32Array(from.length);
  for (let i = 0; i < from.length; i++) {
    const r = top(i), y = (from[i] / W) | 0, x0 = from[i] - y * W, x1 = to[i] - 1 - y * W;
    if (!ids[r]) { ids[r] = list.length; list.push({ id: list.length, n: 0, x0: W, y0: H, x1: 0, y1: 0 }); }
    const c = list[ids[r]]; c.n += to[i] - from[i];
    if (x0 < c.x0) c.x0 = x0; if (x1 > c.x1) c.x1 = x1; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
    lab.fill(c.id, from[i], to[i]);
  }
  return { lab, list };
}

export function toGray(rgba, W, H) {
  const g = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const j = i * 4, a = rgba[j + 3] / 255;
    // coloured floors are lifted towards white (never fully, so they are not taken for paper): walls are drawn in black or grey
    const R = rgba[j], G = rgba[j + 1], B = rgba[j + 2], tint = Math.max(R, G, B) - Math.min(R, G, B);
    g[i] = Math.min(tint > 9 ? 238 : 255, Math.round((R * 0.3 + G * 0.59 + B * 0.11 + Math.max(0, tint - 28) * 1.2) * a + 255 * (1 - a)));
  }
  return g;
}

/* ---------- where is the plan on the page ---------- */

/** Boxes on a page that look like floor plans, best first. Input: a page about 1000 px wide. `hard` looks further, for plans with
 *  grey or thin walls. It also takes tables and leaflets for plans, so ask for all it finds only when no page gives a sure box without
 *  it. 'grow' keeps to the boxes of the first look, and only swaps one that holds a part of a plan for the whole of it. */
export function findPlans(rgba, W, H, { hard = false } = {}) {
  const g = toGray(rgba, W, H), size = (b) => b.w * b.h, inside = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) / size(a);
  const grey = (i) => { const r = rgba[i * 4], v = rgba[i * 4 + 1], u = rgba[i * 4 + 2]; return g[i] < 185 && Math.max(r, v, u) - Math.min(r, v, u) < 30; }; // a wall, not a timber floor
  // two halves of one plan hang together by thin lines, such as a window; two plans side by side do not
  const webs = {}; const linked = (halves, b, ink = 200) => {
    const web = webs[ink] ||= pieces(grow(g.map((v) => (v < ink ? 1 : 0)), W, H, 1.5), W, H).list.filter((c) => c && c.n > W).map((c) => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 })).filter((c) => c.w < W * 0.95 || c.h < H * 0.95);
    return web.some((c) => inside(b, c) > 0.6 && halves.every((o) => inside(o, c) > 0.6));
  };
  // black walls first; then plans whose walls are partly grey, and sheets that draw a wall as two thin lines
  let out = plansIn((i) => g[i] < 90, 1.2, rgba, W, H);
  const only = hard === 'grow' && out.some((o) => o.sure);
  if (hard) for (const [ink, least] of [[grey, 1.2], [(i) => g[i] < 170, 0]]) for (const b of plansIn(ink, least, rgba, W, H, true)) {
    const mine = out.filter((o) => inside(o, b) > 0.8), covered = out.some((o) => inside(b, o) > 0.7);
    if (covered || (mine.filter((o) => o.sure || size(o) > size(b) * 0.2).length > 1 && !linked(mine, b)) || (mine.some((o) => o.sure) && size(b) < 1.3 * Math.max(...mine.map(size)))) continue; // two plans side by side stay two
    if (only && (!mine.some((o) => o.sure) || size(b) < 1.5 * Math.max(...mine.map(size)) || !linked(mine, b))) continue;
    out = [...out.filter((o) => !mine.includes(o)), b];
  }
  // a window on one side and the main door on the other can part one flat in two: boxes that touch, on one piece of drawing, are one plan
  if (hard === 'grow') for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const p = out[i], q = out[j], x = Math.min(p.x, q.x), y = Math.min(p.y, q.y), b = { x, y, w: Math.max(p.x + p.w, q.x + q.w) - x, h: Math.max(p.y + p.h, q.y + q.h) - y, score: p.score + q.score, sure: true };
    if (p.sure && q.sure && inside({ x: p.x - W * 0.02, y: p.y - W * 0.02, w: p.w + W * 0.04, h: p.h + W * 0.04 }, q) > 0 && linked([p, q], b, 246)) { out = [...out.filter((o) => o !== p && o !== q), b]; i = -1; break; }
  }
  // a black and white sheet with one flat: what hangs together by its lines is the plan, a dark lift or chute on it is not
  if (hard === 'grow' && uncoloured(rgba)) {
    const all = pieces(grow(g.map((v) => (v < 200 ? 1 : 0)), W, H, 1.5), W, H).list.filter((c) => c && c.n > 9 * (c.x1 - c.x0 + c.y1 - c.y0)).map((c) => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 })), whole = all.sort((a, b) => size(b) - size(a))[0];
    if (whole && size(whole) > W * H * 0.1 && !out.some((o) => o.sure && size(o) > size(whole) * 0.35)) return [{ ...whole, score: 1, sure: true }];
  }
  // pale grey walls: the black walls of a shelter or a kitchen are not the plan when many of its walls lie outside them
  if (hard === 'grow' && out.some((o) => o.sure)) {
    const solid = Uint8Array.from(g, (v, i) => (v < 200 && Math.max(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) - Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) < 30 ? 1 : 0));
    for (const b of drawings(g, W, H)) {
      const mine = out.filter((o) => inside(o, b) > 0.6); if (!mine.some((o) => o.sure) || mine.some((o) => size(o) > size(b) * 0.85) || mine.filter((o) => size(o) > size(b) * 0.1).length > 1 || !drawn(rgba, W, b)) continue;
      const thick = open(solid, W, H, Math.max(b.w, b.h) * 0.003);   // on the plan of a whole storey the walls are thinner than this
      let all = 0, left = 0;
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (thick[y * W + x]) { all++; if (!mine.some((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h)) left++; }
      if (left > all * 0.12 && all > size(b) * 0.02) { const pad = Math.round(Math.max(b.w, b.h) * 0.05), x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad); out = [...out.filter((o) => !mine.includes(o)), { x, y, w: Math.min(W, b.x + b.w + pad) - x, h: Math.min(H, b.y + b.h + pad) - y, score: 1, sure: true }]; }
    }
  }
  return out.sort((a, b) => b.sure - a.sure || b.score - a.score);
}
/** Joins boxes { x0, y0, x1, y1 } that lie within reach of each other, until none do. */
function joinNear(parts, reach, join) {
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < parts.length && !again; i++) for (let j = i + 1; j < parts.length; j++) {
      const p = parts[i], q = parts[j], r = reach(p, q);
      if (p.x0 > q.x1 + r || q.x0 > p.x1 + r || p.y0 > q.y1 + r || q.y0 > p.y1 + r) continue;
      parts[i] = { ...join(p, q), x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1) };
      parts.splice(j, 1); again = true; break;
    }
  }
  return parts;
}
/** How far apart two parts of one plan can lie: a front door is about a tenth of a flat. */
const apart = (W, door) => (p, q) => Math.max(W * 0.035, Math.min(Math.max(p.x1 - p.x0, p.y1 - p.y0), Math.max(q.x1 - q.x0, q.y1 - q.y0)) * door);
/** What hangs together by its lines on a page, without words and a border around the page. */
function drawings(g, W, H) {
  const list = pieces(grow(g.map((v) => (v < 200 ? 1 : 0)), W, H, 1.5), W, H).list.filter((c) => c && Math.max(c.x1 - c.x0, c.y1 - c.y0) > W * 0.12 && (c.x1 - c.x0 < W * 0.95 || c.y1 - c.y0 < H * 0.95));
  const big = (c) => Math.min(c.x1 - c.x0, c.y1 - c.y0) > W * 0.2, near = apart(W, 0.13);   // two large drawings with nothing between them are two homes
  return joinNear(list, (p, q) => (big(p) && big(q) ? -Infinity : near(p, q)), () => ({})).map((c) => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 }));
}
function plansIn(ink0, least, rgba, W, H, further = false) {
  const dark = new Uint8Array(W * H);
  for (let i = 0; i < dark.length; i++) dark[i] = ink0(i) ? 1 : 0;
  const thick = least ? open(dark, W, H, least) : dark;
  const near = grow(thick, W, H, Math.max(5, W * 0.011));
  const { lab, list } = pieces(near, W, H);
  const ink = new Float64Array(list.length), rows = list.map(() => new Set()), cols = list.map(() => new Set());
  // a plan has long straight strokes both ways; words and photos do not
  for (const horiz of [true, false]) {
    const L = Math.round(W * 0.02), A = horiz ? H : W, B = horiz ? W : H;
    for (let a = 0; a < A; a++) {
      let run = 0;
      for (let b = 0; b <= B; b++) {
        const p = horiz ? a * W + b : b * W + a;
        if (b < B && thick[p]) { run++; continue; }
        if (run >= L) { const q = horiz ? a * W + b - 1 : (b - 1) * W + a; ink[lab[q]] += run; (horiz ? rows : cols)[lab[q]].add(a); }
        run = 0;
      }
    }
  }
  // doorways and windows break the outline into parts: join the parts that overlap or almost touch
  const frame = (c) => further && c.x1 - c.x0 > W * 0.85 && c.y1 - c.y0 > H * 0.85 && rows[c.id].size + cols[c.id].size < 16; // a border around the page
  const parts = list.filter((c) => c && !frame(c) && rows[c.id].size + cols[c.id].size >= 3 && ink[c.id] / Math.max(1, (c.x1 - c.x0) * (c.y1 - c.y0)) < 0.8)
    .map((c) => ({ x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1, ink: ink[c.id], r: rows[c.id].size, c: cols[c.id].size }));
  joinNear(parts, apart(W, 0.11), (p, q) => ({ ink: p.ink + q.ink, r: p.r + q.r, c: p.c + q.c }));
  // small parts left out above, such as the end of a wall, still belong to the plan they touch
  for (const p of parts) for (const c of list) if (c && !frame(c) && c.n > W * 0.5 && ink[c.id] > 0 && c.x0 <= p.x1 + W * 0.03 && c.x1 >= p.x0 - W * 0.03 && c.y0 <= p.y1 && c.y1 >= p.y0) { p.x0 = Math.min(p.x0, c.x0); p.x1 = Math.max(p.x1, c.x1); p.y0 = Math.min(p.y0, c.y0); p.y1 = Math.max(p.y1, c.y1); }
  const out = [];
  for (const c of parts) {
    const w = c.x1 - c.x0, h = c.y1 - c.y0, box = w * h, fill = c.ink / box;
    if (w < W * 0.09 || h < W * 0.09 || (w > W * 0.98 && h > H * 0.98)) continue;
    if (c.r < 5 || c.c < 5 || fill > 0.6 || fill < 0.02) continue;
    const pad = Math.round(Math.max(w, h) * 0.05), x = Math.max(0, c.x0 - pad), y = Math.max(0, c.y0 - pad);
    out.push({ x, y, w: Math.min(W, c.x1 + pad) - x, h: Math.min(H, c.y1 + pad) - y, score: Math.sqrt(box) * Math.min(1, fill * 8) });
    out[out.length - 1].sure = drawn(rgba, W, out[out.length - 1]);
  }
  return out;
}
/** A drawing is mostly pale paper in few colours. Photos and artist's impressions are neither. */
function drawn(rgba, W, b) {
  const seen = new Set(); let pale = 0, n = 0;
  for (let y = Math.ceil(b.y); y < b.y + b.h - 1; y += 2) for (let x = Math.ceil(b.x); x < b.x + b.w - 1; x += 2) { const p = (y * W + x) * 4, r = rgba[p], g = rgba[p + 1], u = rgba[p + 2]; n++; if (Math.min(r, g, u) > 200) pale++; seen.add(((r >> 3) << 10) | ((g >> 3) << 5) | (u >> 3)); }
  return pale / n > 0.5 && seen.size < 900;
}

/* ---------- reading ---------- */

const WAYS = [
  { name: 'solid', dark: 105, hollow: false },
  { name: 'sheet-lines', dark: 170, sheet: true },
  { name: 'lines', dark: 150, hollow: true },
  { name: 'pale', dark: 170, hollow: false },
  { name: 'pale-lines', dark: 205, hollow: true },
];

/** The ways that suit a sheet with printed names: its walls are solid or double lines. */
/** How much one name in its own room counts when two readings of a coloured plan are compared. */
const NAME_WORTH = 2;
const NAMED = ['solid', 'lines', 'pale-lines'];

function wallMask(g, W, H, way, mm) {
  const px = (v) => v / mm;
  let ink = new Uint8Array(W * H);
  for (let i = 0; i < g.length; i++) ink[i] = g[i] < way.dark ? 1 : 0;
  if (way.hollow) {
    // words and digits first: small separate marks would otherwise close into blobs
    const { lab, list } = pieces(ink, W, H);
    ink = ink.map((v, i) => (v && Math.max(list[lab[i]].x1 - list[lab[i]].x0, list[lab[i]].y1 - list[lab[i]].y0) < px(560) ? 0 : v));
  }
  let m = way.sheet ? sheetWalls(ink, g, W, H, mm, pieces, distanceTo) : way.hollow ? fillHollow(close(ink, W, H, px(75)), W, H, mm) : ink;
  m = open(m, W, H, Math.max(1, px(way.hollow || way.sheet ? 38 : 26)));
  if (!way.hollow && !way.sheet) {
    // the frame line of a window is grey and thin where the walls of the same plan are black and thick: no wall, however it was softened
    const thick = open(m, W, H, px(33)), rest = m.map((v, i) => (v && !thick[i] ? 1 : 0)), tone = new Uint32Array(256); let n = 0, usual = 0; for (let i = 0; i < m.length; i++) if (thick[i]) { tone[g[i]]++; n++; }
    for (let t = 0; usual < 255 && (t += tone[usual]) < n / 2;) usual++;
    const thin = pieces(rest, W, H), sum = new Float64Array(thin.list.length); for (let i = 0; i < m.length; i++) if (rest[i]) sum[thin.lab[i]] += g[i];
    for (let i = 0; i < m.length; i++) if (rest[i]) { const c = thin.list[thin.lab[i]]; if (Math.max(c.x1 - c.x0, c.y1 - c.y0) > px(300) && sum[c.id] / c.n > (usual + way.dark) / 2) m[i] = 0; }
  }
  const { lab, list } = pieces(m, W, H), filled = new Int32Array(list.length); if (way.sheet) for (let i = 0; i < m.length; i++) if (m[i] && !ink[i]) filled[lab[i]]++;
  // a pier between a door and a window: small, but solid and in line with longer walls on both sides
  const pier = new Uint8Array(list.length), big = (c) => c && Math.max(c.x1 - c.x0, c.y1 - c.y0) >= px(450);
  if (!way.sheet) for (const c of list) if (c && !big(c)) {
    const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1; if (Math.min(w, h) < px(80) || c.n < w * h * 0.85) continue; const x = (c.x0 + c.x1) >> 1, y = (c.y0 + c.y1) >> 1;
    const meets = (dx, dy) => { for (let k = 1; k < px(3600); k++) { const i = x + dx * k, j = y + dy * k; if (i < 0 || j < 0 || i >= W || j >= H) return false; const l = lab[j * W + i]; if (!l || !big(list[l])) continue; let n = 0; while (n < px(240) && lab[(j + dy * n) * W + i + dx * n] === l) n++; return n >= px(240); }   // the wall runs on, it is not one that is crossed
      return false; };
    if ((meets(1, 0) && meets(-1, 0)) || (meets(0, 1) && meets(0, -1))) pier[c.id] = 1;
  }
  for (let i = 0; i < m.length; i++) if (m[i] && !pier[lab[i]]) { const c = list[lab[i]]; const w = c.x1 - c.x0, h = c.y1 - c.y0, long = Math.max(w, h); if (way.sheet ? long < px(90) || (long < px(800) && Math.min(w, h) > px(200)) || (long < px(600) && filled[c.id] < c.n * 0.4) : long < px(450)) m[i] = 0; }   // on a sheet, a sink is a small square of double lines
  return { wall: m, ink };
}

/** All ink but the measures beside a plan: their long lines, and the ticks and numbers along them. Kept for each sheet, because every way to read it asks the same. */
const drawnOn = new WeakMap();
function drawnOnly(g, W, H, mm, paper) {
  if (drawnOn.has(g)) return drawnOn.get(g);
  const clean = withoutMeasures(g, W, H, mm), ink = new Uint8Array(W * H); for (let p = 0; p < ink.length; p++) ink[p] = clean[p] < paper - 30 ? 1 : 0;
  const { lab, list } = pieces(ink, W, H); for (let p = 0; p < ink.length; p++) if (ink[p]) { const c = list[lab[p]]; if (Math.max(c.x1 - c.x0, c.y1 - c.y0) * mm < 450) ink[p] = 0; }
  drawnOn.set(g, ink); return ink;
}

/** Paper outside the flat: what a wide disc can reach from the edge of the page without crossing any line. An empty room is not outside. */
function openAir(wall, g, W, H, mm, paper) {
  const r = 640 / mm;
  const drawn = drawnOnly(g, W, H, mm, paper), ink = new Uint8Array(W * H); for (let p = 0; p < ink.length; p++) ink[p] = wall[p] || drawn[p] ? 1 : 0;
  const tight = grow(ink, W, H, r), free = new Uint8Array(W * H), st = []; const go = (p) => { if (!free[p] && !tight[p]) { free[p] = 1; st.push(p); } };
  for (let x = 0; x < W; x++) { go(x); go((H - 1) * W + x); } for (let y = 0; y < H; y++) { go(y * W); go(y * W + W - 1); }
  while (st.length) { const p = st.pop(), x = p % W; if (x) go(p - 1); if (x < W - 1) go(p + 1); if (p >= W) go(p - W); if (p < W * (H - 1)) go(p + W); }
  return grow(free, W, H, r);
}

/** Close the gaps in the outer wall. A gap with long thin lines is a window; a short gap is the front door.
 *  Only gaps with clear paper on one side count, so furniture drawn between two walls is left alone. */
function sealOuter(wall, g, W, H, mm, strict) {
  const px = (v) => v / mm, sealed = new Uint8Array(W * H), out = wall.slice(), paper = paperTone(g, W, H);
  const band = Math.round(px(150)), near = Math.round(px(520)), far = Math.round(px(1500)), hop = Math.max(2, Math.round(px(45)));
  const open = strict ? openAir(wall, g, W, H, mm, paper) : null;
  for (const horiz of [true, false]) {
    const A = horiz ? H : W, B = horiz ? W : H, da = horiz ? W : 1, db = horiz ? 1 : W;   // steps across and along the wall run
    // running counts, made only for the lines that are asked about, so any stretch is counted in one step:
    // inked: spots p, p - 2, p - 4 ... along the run with ink on them or just before them; built: walls across the run
    const inked = new Uint16Array(W * H), inkDone = new Uint8Array(A), built = new Uint16Array(W * H), builtDone = new Uint8Array(B);
    const inkRow = (a) => { if (inkDone[a]) return; inkDone[a] = 1; for (let b = 0, p = a * da; b < B; b++, p += db) inked[p] = (b > 1 ? inked[p - 2 * db] : 0) + (g[p] < paper - 30 || g[p - da] < paper - 30 ? 1 : 0); };
    const wallsAcross = (b, r0, r1) => { if (!builtDone[b]) { builtDone[b] = 1; for (let r = 0, p = b * db, n = 0; r < A; r++, p += da) built[p] = n += wall[p]; } const p = b * db; return built[r1 * da + p] - (r0 ? built[(r0 - 1) * da + p] : 0); };
    const clearSide = (a, from, to, side) => {
      const last = Math.min(A - 1, Math.max(0, a + side * near)), lo = Math.min(a, last), hi = Math.max(a, last);
      for (let t = from; t <= to; t += hop * 3) {
        if (wallsAcross(t, lo, hi)) return false;
        for (let o = near + hop * 2; o <= px(2600); o += hop * 2) { const r = a + side * o; if (r < 0 || r >= A) break; if (wall[r * da + t * db]) return false; }
      }
      const n = (Math.floor((to - from) / hop) + 1) * (Math.floor((far - near) / hop) + 1); let bad = 0, air = 0;
      for (let t = from; t <= to; t += hop) for (let o = near; o <= far; o += hop) {
        const r = a + side * o;
        if (r < 0 || r >= A) { air++; continue; }
        const p = r * da + t * db; if (wall[p]) return false; if (!open || open[p]) air++; if (Math.abs(g[p] - paper) > 9 && ++bad >= n * 0.12) return false;
      }
      return bad < n * 0.12 && air > n * 0.5;
    };
    for (let a = 0; a < A; a++) {
      let end = -1;
      for (let b = 0; b < B; b++) {
        if (!wall[a * da + b * db]) continue;
        const gap = b - end - 1;
        if (end >= 0 && gap > px(350) && gap < px(7000)) {
          const from = end + 1 + Math.round(gap * 0.12), to = b - 1 - Math.round(gap * 0.12);
          const up = clearSide(a, from, to, -1), down = clearSide(a, from, to, 1);
          if (up || down) {
            let lines = 0, inLine = false;
            for (let o = -band; o <= band; o++) {
              const r = a + o; if (r < 1 || r >= A) continue;
              const n = Math.ceil((b - end - 3) / 2), hit = (inkRow(r), inked[r * da + (end + 2 * n) * db] - inked[r * da + end * db]);
              const is = n > 0 && hit / n > 0.88;
              if (is && !inLine) lines++;
              inLine = is;
            }
            const door = gap < px(1450) && gap > px(700) && !(up && down);
            if (lines >= 2 || door) for (let t = end + 1; t < b; t++) { const p = a * da + t * db; out[p] = 1; sealed[p] = lines >= 2 && !(door && lines < 3) ? 1 : 2; }
          }
        }
        end = b;
      }
    }
  }
  return { wall: out, sealed };
}

const only = (m, value) => { const o = new Uint8Array(m.length); for (let i = 0; i < o.length; i++) o[i] = m[i] === value ? 1 : 0; return o; };

/** The tone of the paper round the drawing. */
function paperTone(g, W, H) {
  const n = new Uint32Array(256);
  for (let i = 0; i < g.length; i += 7) n[g[i]]++;
  let best = 255; for (let v = 200; v < 256; v++) if (n[v] > n[best]) best = v;
  return best;
}

/** The outside of the flat, 1 for each spot. */
function outsideOf(wall, W, H, mm) {
  const px = (v) => v / mm;
  // the outside: everything a 2.5 m wide disc can reach from the edge of the sheet, so it cannot pass a
  // balcony, a service yard or a missing window line
  const wide = grow(wall, W, H, px(1250)); for (let i = 0; i < wide.length; i++) wide[i] = 1 - wide[i];
  const reach = pieces(wide, W, H), edge = new Uint8Array(reach.list.length);
  for (let x = 0; x < W; x++) { edge[reach.lab[x]] = 1; edge[reach.lab[(H - 1) * W + x]] = 1; }
  for (let y = 0; y < H; y++) { edge[reach.lab[y * W]] = 1; edge[reach.lab[y * W + W - 1]] = 1; }
  edge[0] = 0;
  for (let i = 0; i < wide.length; i++) wide[i] = edge[reach.lab[i]];
  const beyond = grow(wide, W, H, px(1250)); for (let i = 0; i < beyond.length; i++) if (wall[i]) beyond[i] = 0;
  return beyond;
}

/** The floor inside the flat, and how far each spot is from a wall. The same for every doorway width that is tried. */
function floorOf(wall, W, H, mm) {
  const beyond = outsideOf(wall, W, H, mm); wall = wall.slice(); for (let i = 0; i < beyond.length; i++) if (beyond[i]) wall[i] = 1;
  return { wall, beyond, dist: distanceTo(wall, W, H) };
}

/** Cut open floor into rooms where it narrows to a doorway; every room keeps its floor up to the walls. */
function cutRooms({ wall, beyond, dist }, W, H, mm, neck) {
  const px = (v) => v / mm, narrow = px(neck);
  const core = new Uint8Array(W * H);
  for (let i = 0; i < core.length; i++) core[i] = dist[i] > narrow ? 1 : 0;
  const { lab, list } = pieces(core, W, H);
  const labels = list.length, size = new Int32Array(labels), first = new Int32Array(labels).fill(W * H);
  for (const c of list) if (c && c.n >= px(180) * px(180)) size[c.id] = c.n;
  // flood downhill: the floor furthest from walls first, so rooms meet exactly at the doorway. Each level is a queue:
  // `next` links a spot to the one that joined after it
  const out = lab, steps = Math.ceil(narrow) + 2, head = new Int32Array(steps).fill(-1), tail = new Int32Array(steps).fill(-1), next = new Int32Array(W * H).fill(-1);
  const join = (p, most) => { const b = Math.min(most, Math.floor(dist[p])); if (head[b] < 0) head[b] = p; else next[tail[b]] = p; tail[b] = p; };
  for (let i = 0; i < out.length; i++) if (out[i] && !size[out[i]]) out[i] = 0;
  for (let i = 0; i < out.length; i++) {
    const l = out[i]; if (!l) continue; if (i < first[l]) first[l] = i;
    const x = i % W; if ((x > 0 && !out[i - 1]) || (x < W - 1 && !out[i + 1]) || (i >= W && !out[i - W]) || (i < W * (H - 1) && !out[i + W])) join(i, steps - 1);
  }
  for (let b = steps - 1; b >= 0; b--) for (let p = head[b]; p >= 0; p = next[p]) {
    const x = p % W, l = out[p];
    for (let side = 0; side < 4; side++) {
      const n = side === 0 ? (x > 0 ? p - 1 : -1) : side === 1 ? (x < W - 1 ? p + 1 : -1) : side === 2 ? p - W : p + W;
      if (n < 0 || n >= out.length || wall[n] || out[n]) continue;
      out[n] = l; size[l]++; if (n < first[l]) first[l] = n; join(n, b);
    }
  }
  // floor of every room in pixels, in the order the rooms are met from the top of the page
  const count = new Map(Array.from(size.keys()).filter((l) => size[l]).sort((p, q) => first[p] - first[q]).map((l) => [l, size[l]]));
  return { rooms: out, labels, count, dist, wall, beyond };
}

/** Where two floors touch with no wall between: a doorway or a wide opening. */
function findGaps(rooms, wall, W, H, mm) {
  const px = (v) => v / mm, touch = new Map();
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const p = y * W + x, a = rooms[p]; if (!a) continue;
    for (let n = p + 1, k = 0; k < 2; k++, n = p + W) {
      const b = rooms[n]; if (!b || b === a) continue;
      const key = a < b ? a + ':' + b : b + ':' + a;
      if (!touch.has(key)) touch.set(key, []);
      touch.get(key).push([x, y]);
    }
  }
  const gaps = [];
  for (const [key, pts] of touch) {
    const [a, b] = key.split(':').map(Number);
    // the same two rooms can meet at more than one place
    const groups = [];
    for (const p of pts) {
      const near = groups.filter((gr) => gr.some((q) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) <= px(120)));
      if (!near.length) groups.push([p]);
      else { near[0].push(p); for (const o of near.slice(1)) { near[0].push(...o); groups.splice(groups.indexOf(o), 1); } }
    }
    for (const gr of groups) {
      if (gr.length < px(250)) continue;
      // try the straight cut through each touching point, both ways, and keep the shortest
      let best = null;
      for (let i = 0; i < gr.length; i += Math.max(1, Math.floor(gr.length / 40))) {
        const [x, y] = gr[i];
        for (const horiz of [true, false]) {
          let lo = horiz ? x : y, hi = lo; const lim = horiz ? W : H, at = (t) => (horiz ? y * W + t : t * W + x);
          while (lo > 0 && !wall[at(lo - 1)] && hi - lo < px(5000)) lo--;
          while (hi < lim - 1 && !wall[at(hi + 1)] && hi - lo < px(5000)) hi++;
          const len = hi - lo + 1;
          if (len >= px(300) && (!best || len < best.len)) best = { horiz, at: horiz ? y : x, lo, hi, len };
        }
      }
      if (best) gaps.push({ a, b, ...best });
    }
  }
  return gaps;
}

/** Shared wall lines: every straight stretch of room edge votes for a coordinate. */
function snapLines(rooms, W, H, mm, vertical, solid) {
  const px = (v) => v / mm, N = vertical ? W : H, M = vertical ? H : W;
  const start = new Float64Array(N + 1), stop = new Float64Array(N + 1), need = px(280), round = solid && px(52) >= 2 ? Math.floor(px(52)) : 0;   // the corners of a solid wall are rounded off. solid: 1 for each spot of wall
  const dn = vertical ? 1 : W, dm = vertical ? W : 1;
  for (let n = 0; n <= N; n++) {
    let run = 0, kind = 0;
    for (let m = 0; m <= M; m++) {
      let k = 0;
      if (m < M) { const i = n * dn + m * dm, p = n > 0 ? rooms[i - dn] : 0, q = n < N ? rooms[i] : 0; if (p !== q) k = q && !p ? 1 : p && !q ? 2 : p && q ? 3 : 0; }
      if (k && k === kind) { run++; continue; }
      if (kind && run < need && run + 2 * round >= need && (kind === 3 || [1, 2].some((o) => solid[(kind === 1 ? n - o : n + o - 1) * dn + (m - (run >> 1)) * dm]))) {   // along a wall, not where a yard lies open
        const side = (b, d) => {
          let k = 0; for (; k < round; k++) { const t = b + d * k; if (t < 0 || t >= M) break; let met = false; for (const o of round < 3 ? [-1, 1] : [-2, -1, 1, 2]) { const i = (n + o) * dn + t * dm, p = n + o > 0 && n + o <= N ? rooms[i - dn] : 0, q = n + o >= 0 && n + o < N ? rooms[i] : 0; if (p !== q && (q && !p ? 1 : p && !q ? 2 : 3) === kind) { met = true; break; } } if (!met) break; }
          return k;
        };
        run += side(m - run - 1, -1) + side(m, 1);
      }
      if (run >= need) { if (kind & 1) start[n] += run; if (kind & 2) stop[n] += run; }
      run = k ? 1 : 0; kind = k;
    }
  }
  const pick = (votes) => {
    const r = Math.max(1, Math.round(px(60))), s = new Float64Array(N + 1), got = [];
    for (let i = 0; i <= N; i++) for (let o = -r; o <= r; o++) if (votes[i + o]) s[i] += votes[i + o];
    const order = [...s.keys()].filter((i) => s[i] >= need).sort((a, b) => s[b] - s[a] || votes[b] - votes[a]);
    for (const i of order) {
      if (got.some((j) => Math.abs(i - j) < px(170))) continue;
      let sum = 0, w = 0;
      for (let o = -r; o <= r; o++) if (votes[i + o]) { sum += votes[i + o] * (i + o); w += votes[i + o]; }
      got.push(w ? sum / w : i);
    }
    return got;
  };
  const all = [...pick(start), ...pick(stop)].sort((a, b) => a - b), lines = [];
  for (const v of all) { if (lines.length && v - lines[lines.length - 1] < px(45)) lines[lines.length - 1] = (lines[lines.length - 1] + v) / 2; else lines.push(v); }
  return lines;
}

/** Straight-edged rooms on a shared grid of wall lines. cells[j][i] = room id or 0. */
function squareUp(all, labels, ids, W, H, mm, solid = null) {
  const own = new Uint8Array(labels), rooms = all.slice(), tally = new Int32Array(labels); for (const l of ids) own[l] = 1; for (let i = 0; i < rooms.length; i++) if (!own[rooms[i]]) rooms[i] = 0;
  const xs = snapLines(rooms, W, H, mm, true, solid), ys = snapLines(rooms, W, H, mm, false, solid), cells = [];
  for (let j = 0; j + 1 < ys.length; j++) {
    const row = [];
    for (let i = 0; i + 1 < xs.length; i++) {
      const met = []; let n = 0;
      const y0 = Math.round(ys[j]), y1 = Math.max(y0 + 1, Math.round(ys[j + 1])), x0 = Math.round(xs[i]), x1 = Math.max(x0 + 1, Math.round(xs[i + 1]));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (x >= W || y >= H) continue; n++; const l = rooms[y * W + x]; if (l && !tally[l]++) met.push(l); }
      let id = 0, most = 0; for (const l of met) { if (tally[l] > most) { most = tally[l]; id = l; } tally[l] = 0; }
      row.push(most > n * 0.5 ? id : 0);
    }
    cells.push(row);
  }
  return { xs, ys, cells };
}

function scoreRead(r) {
  const n = r.rooms.length;
  if (n < 3) return n;
  const areas = r.rooms.map((q) => q.area), total = areas.reduce((a, b) => a + b, 0), big = Math.max(...areas);
  let s = 10 + r.bonus;
  s -= Math.abs(Math.min(0, n - (r.sqm < 52 ? 4 : 6))) * 1.2 + Math.max(0, n - 13) * 0.8;
  s -= Math.max(0, big / total - (r.sqm < 52 ? 0.85 : 0.6)) * 14;
  s += Math.min(6, r.gaps.filter((q) => q.len * r.mm > 550 && q.len * r.mm < 1150).length) * 0.6;
  s += Math.min(5, r.windows) * 0.4;
  s += Math.min(1, total / (r.sqm * 1e6 * 0.78)) * 4;
  return s;
}

/** Everything a reading needs that does not depend on the doorway width. */
function outline(wall, g, W, H, mm, strict, panes) {
  const seal = sealOuter(wall, g, W, H, mm, strict); let windows = 0;
  // the window between a bathroom and the air-con ledge: the ledge is walled too, so it does not look like the outside
  for (const s of panes) for (let i = s.from; i <= s.last; i++) for (let t = s.lo; t <= s.hi; t++) { const p = s.horiz ? i * W + t : t * W + i; if (!seal.wall[p]) seal.wall[p] = seal.sealed[p] = 1; }
  for (const c of pieces(only(seal.sealed, 1), W, H).list) if (c && Math.max(c.x1 - c.x0, c.y1 - c.y0) * mm > 450) windows++;
  return { wall, seal, windows, floor: floorOf(seal.wall, W, H, mm) };
}

/** Rooms as the separate pieces of floor left when every doorway and window is closed. What a drawing leaves open is read both
 *  ways: whether a wide bare opening parts two rooms, and whether a space open to the outside is a yard or a porch. */
function readWays(wall, all, W, H, way, sqm, mm) {
  const bare = all.filter((s) => s.bare).sort((a, b) => a.len - b.len), out = [];
  const shut = bare.length ? [bare, [], ...(bare.length > 1 ? bare.slice(0, 3).map((s) => [s]) : [])] : [[]];
  for (const parted of shut) { const ways = all.filter((s) => !s.bare || parted.includes(s)), wall1 = closeWays(wall, ways, W), open = outsideOf(wall1, W, H, mm); for (const porch of [false, true]) { const r = readShut(wall, wall1, open, W, H, way, sqm, mm, ways, porch); if (r) out.push(r); } }
  return out;
}

function readShut(wall, shut, open, W, H, way, sqm, mm, ways, porch) {
  const free = new Uint8Array(W * H);
  // a yard or a balcony may have nothing drawn on its open side: the outside is only what a 2.5 m wide disc can reach
  for (let i = 0; i < free.length; i++) free[i] = shut[i] || open[i] ? 0 : 1;
  const { lab, list } = pieces(free, W, H), sealed = new Uint8Array(W * H), beyond = new Uint8Array(W * H), count = new Map(), air = new Set([0]), rim = new Int32Array(list.length), gape = new Int32Array(list.length);
  for (let i = W; i < free.length - W; i++) { const l = lab[i]; if (!l) continue; for (const n of [i - 1, i + 1, i - W, i + W]) if (!lab[n]) { rim[l]++; if (open[n]) gape[l]++; } }
  for (const c of list) if (c) { if (c.x0 === 0 || c.y0 === 0 || c.x1 === W - 1 || c.y1 === H - 1 || gape[c.id] > rim[c.id] * 0.55 || Math.min(c.x1 - c.x0, c.y1 - c.y0) * mm < 620) air.add(c.id); else if (c.n * mm * mm > 0.5e6) count.set(c.id, c.n); else if (gape[c.id]) air.add(c.id); }
  // what lies on either side of a gap, by the pieces met along it
  const beside = (s, side) => { const met = new Map(); for (let t = s.lo + 1; t < s.hi; t += 2) for (let o = 2; o < 8; o += 2) { const a = side < 0 ? s.from - o : s.last + o, p = s.horiz ? a * W + t : t * W + a, l = lab[p]; if (p >= 0 && (l || open[p])) { met.set(l, (met.get(l) || 0) + 1); break; } } return [...met].sort((p, q) => q[1] - p[1]).map(([l]) => l)[0] ?? -1; };
  // spaces beside the flat that are not rooms. An air-con ledge: small, open to the outside, behind one window. When porch is
  // set also a space open to the outside that is only reached by a common door, and a small one behind a gap with no door in it
  const met = new Map(); for (const s of ways) for (const l of new Set([beside(s, -1), beside(s, 1)])) if (count.has(l)) met.set(l, [...(met.get(l) || []), s]);
  const airy = (s) => air.has(beside(s, -1)) || air.has(beside(s, 1)), aside = [];
  for (const [l, by] of met) {
    if (count.get(l) * mm * mm < 0.7e6 && by.some((s) => s.lines > 1 && !s.leaf && !s.arc && s.len * mm > 1500)) { aside.push([l, true]); continue; }   // too small for a room, behind a long window: a ledge
    const small = count.get(l) * mm * mm < 2.4e6, outer = gape[l] * mm > 300 || by.some(airy), inner = by.filter((s) => !airy(s));
    if (small && outer && inner.length === 1 && !inner[0].leaf && inner[0].len * mm < 1000) aside.push([l, true]);
    else if ((gape[l] * mm > 300 && by.every((s) => s.bare || (s.len * mm < 1500 && s.lines < 3))) || (small && (outer || by.every((s) => !s.leaf)))) aside.push([l, false]);
  }
  if (porch && !aside.some(([, sure]) => !sure)) return null;   // the same as without
  for (const [l, sure] of aside) if (sure || porch) { count.delete(l); air.add(l); }
  const gapsAll = [], panes = []; let windows = 0;
  const paint = (s, v) => { for (let i = s.from; i <= s.last; i++) for (let t = s.lo; t <= s.hi; t++) sealed[s.horiz ? i * W + t : t * W + i] = v; };
  for (const s of ways) {
    const a = beside(s, -1), b = beside(s, 1), out = air.has(a) || air.has(b), len = s.len * mm; if (out && air.has(a) && air.has(b)) continue;
    // 1 is a window, 2 a gap with a door leaf, 3 either a window or the front door: settled when the front door is found
    if (out) { const v = len < 700 || len > 1650 || (s.lines > 2 && !s.leaf && !s.arc) ? 1 : s.leaf || s.arc ? 2 : 3; paint(s, v); if (v === 1) windows++; continue; }
    if (a === b || !count.has(a) || !count.has(b)) continue;
    const gap = { a, b, horiz: s.horiz, at: s.at, lo: s.lo, hi: s.hi, len: s.len, lines: s.lines, leaf: s.leaf }; (len < 680 || (!s.leaf && s.lines >= 2 && len < 1500) ? panes : gapsAll).push(Object.assign(gap, { s }));
  }
  // a very short gap, or two lines in a short one, between two rooms: a window from a bathroom to the yard, or a door when nothing else leads there
  const root = new Map([...count.keys()].map((l) => [l, l])), top = (l) => { while (root.get(l) !== l) l = root.get(l); return l; }; for (const q of gapsAll) root.set(top(q.a), top(q.b));
  for (const q of panes.slice()) if (top(q.a) !== top(q.b)) { root.set(top(q.a), top(q.b)); gapsAll.push(q); panes.splice(panes.indexOf(q), 1); }
  const rooms = new Int32Array(W * H); for (let i = 0; i < rooms.length; i++) { const l = lab[i]; if (count.has(l)) rooms[i] = l; else if (open[i] || (l && air.has(l))) beyond[i] = 1; }
  const cut = { rooms, labels: list.length, count, wall: shut, beyond }, r = oneHome({ way: way.name, bonus: way.name === 'solid' ? 4 : way.hollow ? 0 : 1, mm, sqm, W, H, wall, seal: { wall: shut, sealed }, cut, windows }, gapsAll);
  let floor = 0, lost = 0; for (const [l, n] of count) { floor += n; if (!r.ids.has(l) && gape[l] < rim[l] * 0.1) lost += n; }
  r.lost = lost / floor;
  for (let i = 0; i < rooms.length; i++) if (rooms[i] && !r.ids.has(rooms[i])) beyond[i] = 1;
  r.ways = true; r.score = scoreRead(r); return r;
}

function readOnce(W, H, way, sqm, mm, { wall, seal, floor, windows }, neck) {
  const cut = cutRooms(floor, W, H, mm, neck);
  const gapsAll = findGaps(cut.rooms, cut.wall, W, H, mm);
  const r = oneHome({ way: way.name, bonus: way.name === 'solid' ? 4 : way.hollow ? 0 : 1, mm, sqm, W, H, wall, seal, cut, windows }, gapsAll);
  r.score = scoreRead(r); return r;
}

/** Titles and rules beside the drawing are not walls: marks that lie wholly outside the box of the largest drawing are wiped off. */
function dropCaptions(g, W, H) {
  const ink = new Uint8Array(W * H); for (let i = 0; i < ink.length; i++) ink[i] = g[i] < 190 ? 1 : 0;
  const { lab, list } = pieces(ink, W, H), size = (c) => (c ? (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1) : 0), main = list.reduce((a, b) => (size(b) > size(a) ? b : a), null); if (size(main) < W * H * 0.3) return;
  // only a side that holds nothing but letters and thin lines: a part of the flat drawn apart from the rest stays
  const thin = Math.max(W, H) * 0.035, paper = paperTone(g, W, H), off = new Uint8Array(list.length);
  for (const out of [(c) => c.x1 < main.x0, (c) => c.x0 > main.x1, (c) => c.y1 < main.y0, (c) => c.y0 > main.y1]) { const l = list.filter((c) => c && out(c)); if (l.every((c) => Math.min(c.x1 - c.x0, c.y1 - c.y0) < thin)) for (const c of l) off[c.id] = 1; }
  for (let i = 0; i < ink.length; i++) if (off[lab[i]]) g[i] = paper;
}

/** A sheet drawn in black, grey and white. */
export function uncoloured(rgba) { let bright = 0; for (let i = 0; i < rgba.length; i += 28) if (Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) - Math.min(rgba[i], rgba[i + 1], rgba[i + 2]) > 24) bright++; return bright < (rgba.length / 28) * 0.02; }

/** Names worth reading by: an uncoloured sheet that writes one in nearly every room. */
function printed(words, rgba, W, H, sqm) {
  const marks = printedRooms(words, Math.sqrt((sqm * 1.5e6) / (W * H))); if (marks.filter((m) => m.kind !== 'air').length < (sqm < 52 ? 4 : 5)) return [];
  return uncoloured(rgba) ? marks : [];
}

/** One home = the floors joined by doorways, without going through the outside; keep the largest. */
function oneHome(r, gapsAll) {
  const { count } = r.cut, seen = new Set(); let home = [], homeArea = 0;
  for (const s of count.keys()) {
    if (seen.has(s)) continue;
    const group = [s]; seen.add(s);
    for (let i = 0; i < group.length; i++) for (const q of gapsAll) {
      const o = q.a === group[i] ? q.b : q.b === group[i] ? q.a : 0;
      if (o && count.has(o) && !seen.has(o)) { seen.add(o); group.push(o); }
    }
    const area = group.reduce((t, l) => t + count.get(l), 0);
    if (area > homeArea) { home = group; homeArea = area; }
  }
  const ids = new Set(home); r.ids = ids;
  r.rooms = home.map((l) => ({ id: l, area: count.get(l) * r.mm * r.mm })); r.gaps = gapsAll.filter((q) => ids.has(q.a) && ids.has(q.b));
  return r;
}

/** Millimetres per pixel: the footprint with its walls against the floor area. */
function scaleOf({ cut, ids, W, H, mm, sqm }) {
  const own = new Uint8Array(cut.labels), inside = new Uint8Array(W * H); let n = 0; for (const l of ids) own[l] = 1;
  for (let i = 0; i < inside.length; i++) inside[i] = own[cut.rooms[i]];
  const foot = close(inside, W, H, 260 / mm); for (let i = 0; i < foot.length; i++) n += foot[i];
  return n ? Math.sqrt((sqm * 0.985e6) / n) : mm;
}

/** The picture without its measuring lines: one thin line on its own, longer than a wall between two rooms, often right across them. */
function withoutMeasures(g, W, H, mm) {
  const out = g.slice(), long = 3600 / mm, wide = Math.round(280 / mm), dark = (p) => g[p] < 205;
  for (const [n, len, d, e] of [[W, H, W, 1], [H, W, 1, W]]) for (let a = 4; a < n - 4; a++) for (let from = -1, last = -1, b = 0; b <= len; b++) {
    const p = a * e + b * d; if (b < len && dark(p)) { if (from < 0) from = b; last = b; continue; } if (from < 0 || (b < len && b - last < 4)) continue;
    const beside = (k) => { let c = 0; for (let t = from; t <= last; t++) if (dark(a * e + t * d + k * e)) c++; return c > (last - from) * 0.4; };
    if (last - from > long) { let alone = true; for (let k = 3; k <= wide && alone; k++) for (const s of [k, -k]) if (a + s > 0 && a + s < n && beside(s)) { alone = false; break; } if (alone) for (let t = from; t <= last; t++) if (!dark(a * e + t * d - 4 * e) || !dark(a * e + t * d + 4 * e)) for (const s of [-1, 0, 1]) out[a * e + t * d + s * e] = 255; }   // what it crosses stays
    from = -1;
  }
  return out;
}

/** The ground a flat stands on with the walls between its rooms, in square millimetres. */
function footOf(flat) {
  const S = 50, all = flat.rooms.flatMap((q) => q.rects), x0 = Math.min(...all.map((r) => r[0])) - 500, y0 = Math.min(...all.map((r) => r[1])) - 500, w = Math.ceil((Math.max(...all.map((r) => r[2])) + 500 - x0) / S), h = Math.ceil((Math.max(...all.map((r) => r[3])) + 500 - y0) / S), on = new Uint8Array(w * h); let n = 0;
  for (const r of all) for (let y = Math.floor((r[1] - y0) / S); y < (r[3] - y0) / S; y++) for (let x = Math.floor((r[0] - x0) / S); x < (r[2] - x0) / S; x++) on[y * w + x] = 1;
  for (const v of close(on, w, h, 260 / S)) n += v; return n * S * S;
}

function rescale(flat, f) {
  flat.mmPerPx *= f; for (const q of flat.rooms) { q.rects = q.rects.map((r) => r.map((v) => Math.round(v * f))); q.area = +(q.area * f * f).toFixed(2); }
  for (const o of [...flat.openings, ...flat.windows]) for (const k of ['at', 'from', 'to']) o[k] = Math.round(o[k] * f);
}

/** Read a plan. rgba: the picture, W x H. sqm: the flat's floor area. words: [{t,x,y}] in the same pixels. second: this is the second look, with the size printed on the plan. */
export function readPlan(rgba, W, H, { sqm = 90, words = [], trace = null, second = false } = {}) {
  const g = toGray(rgba, W, H);
  // white margin so the outside surrounds the plan even when it was cropped tight
  const M = Math.round(Math.max(W, H) * 0.09), W2 = W + 2 * M, H2 = H + 2 * M, g2 = new Uint8Array(W2 * H2).fill(paperTone(g, W, H));
  dropCaptions(g, W, H); for (let y = 0; y < H; y++) g2.set(g.subarray(y * W, y * W + W), (y + M) * W2 + M);
  let lines = null; const sheet = () => (lines ||= sheetInk(g2, W2, H2));
  const seen = new Map(), wallsAt = (way, mm) => { const key = way.name + mm; if (!seen.has(key)) seen.set(key, wallMask(g2, W2, H2, way, mm).wall); return seen.get(key); };
  const gaps = new Map(), waysAt = (way, mm) => { const key = way.name + mm; if (!gaps.has(key)) gaps.set(key, findWays(wallsAt(way, mm), g2, W2, H2, mm)); return gaps.get(key); };
  // of several readings the one that makes the most sense as a home is kept
  const name = (l) => { const got = l.filter((t) => t.rooms.length > 1).map((t) => (marks.length ? joinUnnamed(t, marks, M) : t)).map((t) => finish(t, g2, M, words, marks, rgba, W, H)).filter(Boolean); for (const f of got) { f.agrees = marks.length ? agreement(f, marks, f.mmPerPx) : 0; f.worth = f.likeness + f.score * 0.3 + (f.swung ? 0.6 : 0) + f.agrees * 4 + (marks.length ? 0 : fitsNames(f) * NAME_WORTH); if (trace) trace(f); if (!home || f.worth > home.worth) home = f; } };
  // on a coloured plan the names that could be read speak for the reading with a room of its own for each, and no room that is not named
  const fitsNames = (f) => { const said = printedRooms(words, f.mmPerPx); if (said.filter((m) => m.kind !== 'air').length < 4) return 0; const at = (r) => said.some((m) => m.kind !== 'air' && r.rects.some((q) => m.x * f.mmPerPx > q[0] - 60 && m.x * f.mmPerPx < q[2] + 60 && m.y * f.mmPerPx > q[1] - 60 && m.y * f.mmPerPx < q[3] + 60)); return agreement(f, said, f.mmPerPx) - f.rooms.filter((r) => r.kind !== 'hall' && !at(r)).length; };
  const marks = printed(words, rgba, W, H, sqm), names = marks.filter((m) => m.kind !== 'air').length, full = () => !marks.length || !!home && home.agrees >= names - (names < 6 ? 1 : 2);
  const enough = sqm < 52 ? 9.5 : sqm < 78 ? 17 : 20;   // a full home with every room in a usual place scores this much
  let best = null, home = null;
  if (marks.length) {
    // a sheet with printed names is read by its lines first; each round the rooms found give a better scale
    const first = Math.sqrt((sqm * 1.5e6) / (W * H)), wide = clearSwings(findSwings(sheet(), W2, H2, first, [400, 1300]), sheet(), W2), usual = wide.length > 3 ? 850 / wide.map((d) => d.r).sort((a, b) => a - b)[wide.length >> 1] : first;
    for (const start of [usual, first]) {
      let mm = start, last = null; if (home && home.agrees >= names) break;
      for (let round = 0; round < 5; round++) {
        const r = roomsByLines(g2, wide, W2, H2, M, mm, sqm, marks); if (!r) break; last = r;
        const scale = scaleOf(r); if (Math.abs(scale / mm - 1) < 0.03) break; mm = Math.min(mm * 1.35, Math.max(mm * 0.74, scale));
      }
      if (last) { last.score = scoreRead(last); name([last]); }
    }
  }
  // rooms drawn without furniture look as empty as the paper outside: a plan that makes no sense is read again, stricter
  for (const [way, strict] of WAYS.filter((w) => !marks.length || NAMED.includes(w.name)).flatMap((w) => [[w, false], [w, true]])) {
    if (home && full() && (home.way === 'names' || home.likeness > enough || (home.way === 'solid' && way.name !== 'solid' && home.score > 20 && home.likeness > enough * 0.25))) break;
    if (strict && best && best.score > 19) continue;
    // first scale guess from the box of all thick ink
    let mm = 0, tries = [];
    for (let round = 0; round < 3; round++) {
      if (!mm) {
        const m = wallsAt(way, 12000 / Math.max(W, H));
        let x0 = W2, x1 = 0, y0 = H2, y1 = 0;
        for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) if (m[y * W2 + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 - x0 < 60 || y1 - y0 < 60) break;
        mm = Math.sqrt((sqm * 1.32e6) / ((x1 - x0) * (y1 - y0)));
      }
      const wall = wallsAt(way, mm), lines = outline(wall, g2, W2, H2, mm, strict, waysAt(way, mm).filter((s) => s.lines > 1 && !s.leaf && s.len * mm < 1000)), r = readOnce(W2, H2, way, sqm, mm, lines, 500);
      const scale = scaleOf(r), settled = r.rooms.length < 2 || Math.abs(scale / mm - 1) < 0.06; tries = [r];
      if (settled || round === 2) {
        if (!strict && (!marks.length || way.name === 'solid')) {
          // the scale above may come from a home with rooms missing: read once more when the rooms found now disagree
          let shut = readWays(wall, waysAt(way, mm), W2, H2, way, sqm, mm); const top = shut.reduce((a, b) => (b.score > a.score ? b : a)), real = top.rooms.length > 3 ? scaleOf(top) : mm;
          if (Math.abs(real / mm - 1) > 0.07 && real / mm > 0.5 && real / mm < 1.6) shut = readWays(wallsAt(way, real), waysAt(way, real), W2, H2, way, sqm, real);
          name(shut); if (home && home.likeness > enough && full()) break;
        }
        // doorways are drawn from 0.8 m to 1.3 m wide: keep the cut that gives the most home-like rooms
        if (r.rooms.length > 1) for (const neck of [430, 580, 660]) tries.push(readOnce(W2, H2, way, sqm, mm, lines, neck));
        break;
      }
      mm = Math.min(mm * 1.35, Math.max(mm * 0.74, scale));
    }
    for (const t of tries) if (!best || t.score > best.score) best = t;
    if (home && home.likeness > enough && full()) break;
    const cuts = tries.sort((a, b) => b.score - a.score).slice(0, 2); name(cuts.filter((t) => t.score > best.score - 6));
  }
  if (home) {
    let mm = home.mmPerPx; const { ink, drawn: line } = sheet(), named = marks.length && home.way !== 'solid';
    if (marks.length) {
      const clean = withoutMeasures(g2, W2, H2, mm), wall = (x, y) => clean[Math.round(y) * W2 + Math.round(x)] < 190, inMm = (x, y) => wall(x / mm + M, y / mm + M);
      const before = footOf(home); addNamedRooms(home, g2, W2, H2, M, mm, marks); dropStray(home, marks, mm); splitNamedRooms(home, printedRooms(words, mm, true), mm, wall, M); reachWalls(home, inMm, mm); secondBath(home, inMm, mm); addPassages(home, inMm, mm);
      const f = Math.sqrt(before / footOf(home)); if (f < 0.96) { rescale(home, f); mm = home.mmPerPx; }   // rooms were missing when the scale was taken
    }
    // solid walls stop at a doorway: their doors and windows are seen already
    if (named) fillCorners(home, ink, M, mm);
    const gate = (marks.length || !home.openings.some((o) => o.a === 'out' || o.b === 'out')) && readGate(home, sheet(), W2, H2, M, mm, marks);
    if (home.way === 'names') { const main = home.openings.find((o) => o.a === 'out'); if (main) home.openings = home.openings.filter((o) => o === main || !besideDoor(o, main)); }
    const shut = (q) => q.kind !== 'hall' && !home.openings.some((o) => o.a === q.id || o.b === q.id);
    if (named || (gate && marks.length && home.rooms.some(shut))) readSheetDoors(home, line, ink, M, mm, marks, gate, named && home.way !== 'names' ? null : home.rooms.filter(shut));
    if (home.way === 'names') readFaintDoors(home, ink, M, mm);
    if (named) readSheetWindows(home, ink, (x, y) => g2[Math.round(y) * W2 + Math.round(x)], M, mm, home.way === 'names' ? findSwings(sheet(), W2, H2, mm, [330, 700]) : []);
  }
  if (home) { const { mmPerPx: mm } = home, { drawn } = sheet(), tone = (x, y) => g2[Math.round(y) * W2 + Math.round(x)], at = (f) => (x, y) => f(x / mm + M, y / mm + M);
    // the strokes of a wardrobe can read as BATH: such a word alone, in a bedroom that has its name, says nothing
    const inRoom = (r, m) => r.rects.some((q) => m.x * mm > q[0] && m.x * mm < q[2] && m.y * mm > q[1] && m.y * mm < q[3]), printed = printedRooms(words, mm), wardrobe = (m) => m.kind === 'bath' && m.n < 2 && home.rooms.some((r) => inRoom(r, m) && printed.some((o) => ['main', 'bedroom'].includes(o.kind) && inRoom(r, o)));
    const said = marks.length ? marks : printed.filter((m) => !wardrobe(m)), names = said.filter((m) => m.kind !== 'air').length > 3 && said.map((m) => ({ kind: m.kind, x: m.x * mm, y: m.y * mm }));
    if (names && !marks.length) { addNamedRooms(home, g2, W2, H2, M, mm, said); takeNames(home, names); splitNamedRooms(home, home.rooms.some((r) => r.kind === 'kitchen') ? said.filter((m) => m.kind !== 'living') : said, mm, (x, y) => tone(x, y) < 170, M, tone); oneOfEach(home, names); } else if (names) takeNames(home, names);
    freePassage(home); if (!marks.length) { freeBalcony(home, at(drawn), at(tone)); yardDoors(home, tone, M, mm); } soundDoors(home); oneDoorPerBath(home); onlyPanes(home, tone, M, mm); wallsStay(home, tone, M, mm); openWays(home, sheet(), W2, H2, M, mm); if (names) doubtNames(home, names, marks.length > 0, words.map((w) => ({ t: w.t, x: w.x * mm, y: w.y * mm })));
    // sizes printed on the plan never win by themselves: where they say something else than what was read, the customer is asked
    const size = printedScale(home, words); if (size && (size.clash || Math.abs(size.f - 1) > 0.03)) home.printed = { f: +size.f.toFixed(4), by: size.by, clash: size.clash };
    for (const id of size ? size.odd : []) { const room = home.rooms.find((q) => q.id === id); room.unsure ||= 'area'; }
    // what is a door and what a window goes by its size: with a wrong size the plan is read once more with the printed one. The customer is asked about the size all the same
    const { printed: told } = home; if (told && !told.clash && !second && Math.abs(told.f - 1) > 0.06) {
      const f = readPlan(rgba, W, H, { sqm: sqm * told.f ** 2, words, trace, second: true }), off = f.printed ? f.printed.f : 1;
      if (f.ok && f.worth > home.worth - 1 && !(f.printed && f.printed.clash)) { rescale(f, 1 / told.f); f.sqm = home.sqm; f.printed = { ...told, f: +(told.f * off).toFixed(4) }; for (const m of f.lost || []) { m.x = Math.round(m.x / told.f); m.y = Math.round(m.y / told.f); } return f; }
    }
  }
  return home || { ok: false, reason: 'no-rooms' };
}

function finish(r, g, M, words, marks, rgba, W0, H0) {
  const { W, H } = r, mm = scaleOf(r);
  const grid = squareUp(r.cut.rooms, r.cut.labels, r.ids, W, H, r.mm, r.way === 'solid' && r.wall);
  const flat = { format: FORMAT, ok: true, sqm: r.sqm, way: r.way, ways: !!r.ways, score: +r.score.toFixed(1), mmPerPx: mm, origin: [M, M], rooms: [], openings: [], windows: [] };
  const X = grid.xs.map((v) => Math.round((v - M) * mm)), Y = grid.ys.map((v) => Math.round((v - M) * mm));
  const byId = new Map();
  grid.cells.forEach((row, j) => row.forEach((id, i) => {
    if (!id) return;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push([X[i], Y[j], X[i + 1], Y[j + 1]]);
  }));
  // a room's floor is one piece: drop crumbs that are not joined to its main part
  const colour = (px, py) => { const x = Math.round(px - M), y = Math.round(py - M); if (x < 0 || y < 0 || x >= W0 || y >= H0) return null; const k = (y * W0 + x) * 4; return [rgba[k], rgba[k + 1], rgba[k + 2]]; };
  let k = 1; const names = new Map();
  for (const [id, cells] of byId) {
    const rects = mergeRects(mainPart(cells)); const area = rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6;
    if (area < 0.7) continue;
    const name = 'r' + k++; names.set(id, name);
    flat.rooms.push({ id: name, kind: '', area: +area.toFixed(2), rects });
  }
  for (const q of r.gaps) {
    const A = names.get(q.a), B = names.get(q.b); if (!A && !B) continue;
    const w = q.len * mm, c = ((q.lo + q.hi) / 2 - M) * mm;
    if ((!A || !B) && (w < 600 || w > 1900)) continue;            // to the outside only a front door counts
    flat.openings.push({ a: A || 'out', b: B || 'out', dir: q.horiz ? 'x' : 'y', at: Math.round((q.at - M) * mm), from: Math.round(c - w / 2), to: Math.round(c + w / 2), ...(q.bare && { bare: true }) });
  }
  // a short gap between two rooms that people can reach another way is a window or a hatch, not a door
  const joined = (skip) => { const met = new Set([flat.rooms[0]?.id]); for (let n = 0; n < met.size;) { n = met.size; for (const o of flat.openings) if (o !== skip && o.a !== 'out' && o.b !== 'out' && met.has(o.a) !== met.has(o.b)) { met.add(o.a); met.add(o.b); } } return met.size; };
  for (const o of flat.openings.slice()) if (o.to - o.from < 610 && o.a !== 'out' && o.b !== 'out' && joined(o) === joined()) flat.openings.splice(flat.openings.indexOf(o), 1);
  readFrontDoor(flat, r, g, M, mm);
  readWindows(flat, r, g, M, mm);
  if (!flat.rooms.length) return null;
  const wet = marks.length ? new Map() : tiledFloors(flat, colour, M, mm);
  if (!wet.size && !marks.length) splitByFloor(flat, colour, M, mm);
  readThickness(flat, r, M, mm);
  nameRooms(flat, words, mm, wet, marks);
  if (r.kinds) for (const [id, kind] of r.kinds) { const q = flat.rooms.find((z) => z.id === names.get(id)); if (q) q.kind = kind; }   // each of these rooms was found by its printed name
  flat.likeness = +(flat.likeness - (r.lost || 0) * 40).toFixed(2);   // floor shut in by walls with no way in: a door was missed
  return flat;
}

export function mainPart(cells) {
  const touch = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) >= 0 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) >= 0 && (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 || Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1);
  const left = new Set(cells), groups = [];
  while (left.size) {
    const s = left.values().next().value, gr = [s]; left.delete(s);
    for (let i = 0; i < gr.length; i++) for (const c of [...left]) if (touch(gr[i], c)) { left.delete(c); gr.push(c); }
    groups.push(gr);
  }
  const size = (gr) => gr.reduce((t, c) => t + (c[2] - c[0]) * (c[3] - c[1]), 0);
  return groups.sort((a, b) => size(b) - size(a))[0] || [];
}

/** Join grid cells into few large rectangles. */
export function mergeRects(cells) {
  let list = cells.map((c) => c.slice());
  const sweep = (a0, a1, b0, b1) => {
    list.sort((p, q) => p[b0] - q[b0] || p[b1] - q[b1] || p[a0] - q[a0]);
    const out = [];
    for (const c of list) { const l = out[out.length - 1]; if (l && l[b0] === c[b0] && l[b1] === c[b1] && l[a1] === c[a0]) l[a1] = c[a1]; else out.push(c.slice()); }
    list = out;
  };
  sweep(0, 2, 1, 3); sweep(1, 3, 0, 2);
  return list;
}

/* ---------- windows ---------- */

const hits = (rects, x, y) => rects.some((q) => x > q[0] && x < q[2] && y > q[1] && y < q[3]);
export const roomAt = (flat, x, y) => flat.rooms.find((q) => hits(q.rects, x, y)) || null;

/** Straight stretches of a room's outline: {dir, at, from, to, out: +1/-1 = side the wall is on}. */
export function edgesOf(rects) {
  const xs = [...new Set(rects.flatMap((q) => [q[0], q[2]]))].sort((a, b) => a - b), ys = [...new Set(rects.flatMap((q) => [q[1], q[3]]))].sort((a, b) => a - b);
  const inside = (x, y) => hits(rects, x, y), out = [];
  const add = (dir, at, from, to, side) => { const l = out.find((e) => e.dir === dir && e.at === at && e.out === side && e.to === from); if (l) l.to = to; else out.push({ dir, at, from, to, out: side }); };
  for (const x of xs) for (let j = 0; j + 1 < ys.length; j++) { const y = (ys[j] + ys[j + 1]) / 2, L = inside(x - 1, y), R = inside(x + 1, y); if (L !== R) add('y', x, ys[j], ys[j + 1], L ? 1 : -1); }
  for (const y of ys) for (let i = 0; i + 1 < xs.length; i++) { const x = (xs[i] + xs[i + 1]) / 2, U = inside(x, y - 1), D = inside(x, y + 1); if (U !== D) add('x', y, xs[i], xs[i + 1], U ? 1 : -1); }
  return out;
}

/** A thin dark line or its edge passes here. */
/** Where there is ink on the sheet (any, ink), where it is a thin line (line, drawn), and where it is no thicker than the leaf of a door (slim). */
export function sheetInk(g, W, H) {
  const line = new Uint8Array(W * H), slim = new Uint8Array(W * H), any = new Uint8Array(W * H), at = (mask) => (x, y) => mask[Math.round(y) * W + Math.round(x)] === 1;
  const thin = (p, d, k) => { for (let e = -1; e < 2; e++) { const v = g[p + e * d]; if (v < 225 && g[p + (e - k) * d] - v > 12 && g[p + (e + k) * d] - v > 12) return true; } return false; };
  for (let p = 0; p < any.length; p++) any[p] = g[p] < 190 ? 1 : 0;
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) { const p = y * W + x; line[p] = thin(p, 1, 2) || thin(p, W, 2) ? 1 : 0; slim[p] = line[p] || thin(p, 1, 3) || thin(p, W, 3) ? 1 : 0; }
  return { line, slim, any, drawn: at(line), ink: at(any) };
}

const thinLine = (g, W, H) => (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 3 || y < 3 || x > W - 4 || y > H - 4) return false; const p = y * W + x; for (const d of [1, W]) for (const e of [-1, 0, 1]) { const v = g[p + e * d]; if (v < 225 && g[p + (e - 2) * d] - v > 12 && g[p + (e + 2) * d] - v > 12) return true; } return false; };

/** The front door: a short gap in the outer wall that is not a window. */
function readFrontDoor(flat, r, g, M, mm) {
  const { W, H } = r, { sealed } = r.seal, { lab, list } = pieces(sealed.map((v) => (v > 1 ? 1 : 0)), W, H);
  // what looked like a window is asked too, but only a door drawn beside it can make it the main door
  const maybe = pieces(only(sealed, 1), W, H), drawn = thinLine(g, W, H); let best = null;
  for (const [c, pane] of [...list.map((c) => [c, false]), ...maybe.list.map((c) => [c, true])]) {
    if (!c) continue;
    const w = (c.x1 - c.x0 + 1) * mm, h = (c.y1 - c.y0 + 1) * mm, dir = w >= h ? 'x' : 'y', len = Math.max(w, h);
    if (len < 700 || len > (r.ways ? 1650 : 1500) || Math.min(w, h) < 40) continue;
    const arc = swings(dir === 'x' ? { horiz: true, lo: c.x0, hi: c.x1, from: c.y0, last: c.y1 } : { horiz: false, lo: c.y0, hi: c.y1, from: c.x0, last: c.x1 }, drawn, W, H); if (pane && !arc) continue;
    const cx = ((c.x0 + c.x1) / 2 - M) * mm, cy = ((c.y0 + c.y1) / 2 - M) * mm;
    for (const side of [-1, 1]) for (const o of [200, 350, 500]) {
      const room = roomAt(flat, dir === 'x' ? cx : cx + side * o, dir === 'x' ? cy + side * o : cy);
      // the main door goes through the full depth of the outer wall; a window or a meter cupboard sits in part of it
      const deep = Math.min(w, h), s = (deep > 480 ? 0.3 : Math.min(deep, 420) / 420) + (room ? room.area / 60 : 0) + (sealed[(c.y0 + c.y1 >> 1) * W + (c.x0 + c.x1 >> 1)] === 2 ? 0.5 : 0) + (arc ? 0.9 : 0) - (pane ? 0.7 : 0) - (!arc && room && room.area < 5.5 ? 1 : 0); if (room && (!best || s > best.s)) best = { s, arc, room, dir, cx, cy, len, id: pane ? -c.id : c.id };
    }
  }
  // a gap that is not the front door is a window
  for (let i = 0; i < sealed.length; i++) if (sealed[i] === 3 || (r.ways && sealed[i] === 2)) sealed[i] = best && lab[i] === best.id ? 2 : 1;
  if (best && best.id < 0) for (let i = 0; i < sealed.length; i++) if (maybe.lab[i] === -best.id) sealed[i] = 2;
  if (best && !flat.openings.some((o) => o.a === 'out' || o.b === 'out')) { flat.openings.push({ a: 'out', b: best.room.id, dir: best.dir, at: Math.round(best.dir === 'x' ? best.cy : best.cx), from: Math.round((best.dir === 'x' ? best.cx : best.cy) - best.len / 2), to: Math.round((best.dir === 'x' ? best.cx : best.cy) + best.len / 2) }); if (best.arc) flat.swung = true; }   // the swing of the main door was seen: such a reading is worth more
}

function readWindows(flat, r, g, M, mm) {
  const { W, H } = r;
  for (const room of flat.rooms) for (const e of edgesOf(room.rects)) {
    if (e.to - e.from < 700) continue;
    // outside within a wall's reach of this edge?
    const step = 40, marks = [];
    for (let t = e.from + step / 2; t < e.to; t += step) {
      let dark = 0, line = 0, n = 0, clear = true, was = false, run = 0, full = 0;
      for (let o = 20; o <= 420; o += mm) {
        const px = Math.round((e.dir === 'y' ? e.at + e.out * o : t) / mm + M), py = Math.round((e.dir === 'y' ? t : e.at + e.out * o) / mm + M);
        if (px < 0 || py < 0 || px >= W || py >= H) break;
        const p = py * W + px, l = r.cut.rooms[p];
        if (r.ids.has(l) && o > 60) { clear = false; break; }
        if (o <= 260) { n++; if (r.wall[p] && !r.seal.sealed[p]) dark++; const ink = g[p] < 200; if (ink && !was) line++; was = ink; full = Math.max(full, run = ink ? run + 1 : 0); }
      }
      // ink through the full depth is wall, also where the gap was closed a little too far
      const sealed = (() => { for (let o = -60; o <= 260; o += mm) { const px = Math.round((e.dir === 'y' ? e.at + e.out * o : t) / mm + M), py = Math.round((e.dir === 'y' ? t : e.at + e.out * o) / mm + M); if (px >= 0 && py >= 0 && px < W && py < H && (r.seal.sealed[py * W + px] === 1 || (r.cut.beyond[py * W + px] && o < 60))) return true; } return false; })();
      marks.push(clear && full * mm < 150 && (sealed || (r.way.includes('lines') && line >= 3 && dark < n)) ? 1 : 0);
    }
    let from = -1, miss = 0;
    const done = (i) => {
      if (from < 0) return;
      const a = e.from + from * step, b = e.from + (i - miss) * step;
      if (b - a >= 480) flat.windows.push({ room: room.id, dir: e.dir, at: e.at, out: e.out, from: Math.round(Math.max(a, e.from + 60)), to: Math.round(Math.min(b, e.to - 60)) });
      from = -1; miss = 0;
    };
    marks.forEach((v, i) => { if (v) { if (from < 0) from = i; miss = 0; } else if (from >= 0 && ++miss > 3) done(i + 1); });
    done(marks.length);
  }
}

/** How many lines the sheet shows across the wall at this place along an edge, and whether it is filled there. tone: how light the picture is at a dot. */
const acrossWall = (tone, M, mm) => (e, t, back = 60) => {
  let n = 0, top = 255, dip = 255, run = 0, full = 0; for (let o = -back; o <= 260; o += mm / 2) { const at = (e.at + e.out * o) / mm + M, v = e.dir === 'x' ? tone(t / mm + M, at) : tone(at, t / mm + M); full = Math.max(full, run = v < 190 ? run + mm / 2 : 0); if (dip < 255 && v > dip + 15) { n++; dip = 255; top = v; } else if (v < top - 15 && v < 225) dip = Math.min(dip, v); else top = Math.max(top, v); }
  return { n, full };
};
const beside = (o, e, t, by = 150) => o.dir === e.dir && Math.abs(o.at - e.at) < 450 && t > o.from - by && t < o.to + by;
/** The outer edges of a room that are seen at t: nothing of the flat lies behind the wall there. */
const outerAt = (flat, e, t) => !roomAt(flat, ...(e.dir === 'x' ? [t, e.at + e.out * 600] : [e.at + e.out * 600, t]));

/** Across a window the sheet shows more lines than across the wall beside it: its pane. Where most windows show that, each one ends where its pane ends, two
 *  with a piece of wall between them are two, and a stretch without a pane is a wall drawn as two lines. A room with no window gets the pane that is drawn in
 *  its outer wall, and the customer is asked about it. */
export function onlyPanes(flat, tone, M, mm) {
  const step = 60, across = acrossWall(tone, M, mm), lines = (e, t) => across(e, t).n, ways = [...flat.openings, ...flat.windows], usual = [0, 0, 0, 0, 0, 0, 0, 0];
  const plain = (e, t) => outerAt(flat, e, t) && !ways.some((o) => beside(o, e, t)); for (const r of flat.rooms) for (const e of edgesOf(r.rects)) for (let t = e.from + 100; t < e.to - 100; t += step) if (plain(e, t)) usual[Math.min(7, lines(e, t))]++;
  const wall = usual[3] > usual[1] + usual[2] ? 3 : usual[2] > usual[1] * 0.35 ? 2 : 1, seen = flat.windows.map((w) => { const all = []; for (let t = w.from + step / 2; t < w.to; t += step) all.push([t, lines(w, t)]); return { w, all, much: all.filter(([, n]) => n > wall).length / all.length }; });
  if (wall > 2 || seen.filter((q) => q.much > 0.5).length < 2) return;
  const runsOf = (all) => { const runs = []; for (const [t, n] of all) if (n > wall) { const run = runs[runs.length - 1]; if (run && t - run[1] < 200) run[1] = t; else runs.push([t, t]); } return runs; };
  flat.windows = seen.flatMap(({ w, all, much }) => {
    if (much <= 0.5) return wall === 2 && all.filter(([, n]) => n === wall).length > all.length * 0.8 ? [] : [w];
    return runsOf(all).filter(([a, b]) => b - a >= 400).map(([a, b]) => ({ ...w, from: Math.round(Math.max(w.from, a - step / 2)), to: Math.round(Math.min(w.to, b + step / 2)) }));
  });
  for (const r of flat.rooms) if (['living', 'main', 'bedroom', 'kitchen', 'bath', 'yard'].includes(r.kind) && !flat.windows.some((w) => w.room === r.id)) {
    let best = null; for (const e of edgesOf(r.rects)) {
      const all = []; for (let t = e.from + step; t < e.to; t += step) all.push([t, plain(e, t) ? lines(e, t) : 0]);
      for (const [a, b] of runsOf(all)) { const held = [a - 120, b + 120].every((t) => across(e, t).full > 60 || (wall === 2 && lines(e, t) === 2)); if (held && b - a >= (r.kind === 'bath' ? 380 : 650) && b - a < 4500 && (!best || b - a > best.to - best.from)) best = { room: r.id, dir: e.dir, at: e.at, out: e.out, from: Math.round(a - step / 2), to: Math.round(b + step / 2), unsure: true }; }
    }
    if (best) flat.windows.push(best);
  }
}

/** A wide opening between two rooms where the sheet shows wall along most of it: only the stretch without wall is the way through. */
export function wallsStay(flat, tone, M, mm) {
  const step = 40; for (const o of flat.openings) {
    if (o.path || o.a === 'out' || o.b === 'out' || o.to - o.from < 1700) continue; const across = acrossWall(tone, M, mm), free = []; let n = 0, built = 0, from = null;
    for (let t = o.from + step; t < o.to; t += step) { const wall = Math.max(across({ ...o, at: o.at, out: 1 }, t, 200).full, across({ ...o, out: -1 }, t, 200).full) >= 90; n++; if (wall) { built++; from = null; continue; } if (from === null) free.push([from = t, t]); else free[free.length - 1][1] = t; }
    const best = free.sort((a, b) => b[1] - b[0] - a[1] + a[0])[0]; if (built < n * 0.35 || !best || best[1] - best[0] < 500) continue;
    Object.assign(o, { from: Math.round(best[0] - step / 2), to: Math.round(best[1] + step / 2) }); if (o.to - o.from < 1250) o.wide = false;
  }
}

/** How much of a room's outline is thick structural wall: the household shelter is thick all round. flat.walls: the usual thickness of a wall in mm. */
function readThickness(flat, r, M, mm) {
  const deep = [];
  for (const room of flat.rooms) {
    let n = 0, thick = 0;
    for (const e of edgesOf(room.rects)) for (let t = e.from + 40; t < e.to; t += 60) {
      const wall = (o) => { const px = Math.round((e.dir === 'y' ? e.at + e.out * o : t) / mm + M), py = Math.round((e.dir === 'y' ? t : e.at + e.out * o) / mm + M); return px < 0 || py < 0 || px >= r.W || py >= r.H ? null : r.wall[py * r.W + px]; };
      const at = wall(170); if (at === null) continue;
      n++; if (at) thick++;
      if (wall(40)) { let o = 40; while (o < 2000 && wall(o)) o += 20; deep.push(o); }
    }
    room.thick = n ? +(thick / n).toFixed(2) : 0;
  }
  flat.walls = deep.sort((x, y) => x - y)[deep.length >> 1] || 0;
}

/* ---------- open kitchens ---------- */

/** All straight cuts of a room from an inside corner to the facing wall. */
export function cutsOf(rects) {
  const xs = [...new Set(rects.flatMap((q) => [q[0], q[2]]))].sort((a, b) => a - b), ys = [...new Set(rects.flatMap((q) => [q[1], q[3]]))].sort((a, b) => a - b);
  const inside = (x, y) => hits(rects, x, y), cuts = [];
  for (const x of xs) { let from = null; for (let j = 0; j < ys.length; j++) { const ok = j + 1 < ys.length && inside(x - 1, (ys[j] + ys[j + 1]) / 2) && inside(x + 1, (ys[j] + ys[j + 1]) / 2); if (ok && from === null) from = ys[j]; if (!ok && from !== null) { cuts.push({ dir: 'y', at: x, from, to: ys[j] }); from = null; } } }
  for (const y of ys) { let from = null; for (let i = 0; i < xs.length; i++) { const ok = i + 1 < xs.length && inside((xs[i] + xs[i + 1]) / 2, y - 1) && inside((xs[i] + xs[i + 1]) / 2, y + 1); if (ok && from === null) from = xs[i]; if (!ok && from !== null) { cuts.push({ dir: 'x', at: y, from, to: xs[i] }); from = null; } } }
  return cuts;
}

/** Split a room along a straight cut. Returns two lists of rectangles, or null when it does not divide it. */
export function splitRects(rects, cut) {
  const eps = 1, cells = [];
  for (const q of rects) {
    const xs = [q[0], q[2]], ys = [q[1], q[3]];
    for (const o of rects) { for (const x of [o[0], o[2]]) if (x > q[0] && x < q[2]) xs.push(x); for (const y of [o[1], o[3]]) if (y > q[1] && y < q[3]) ys.push(y); }
    (cut.dir === 'y' ? xs : ys).push(cut.at); (cut.dir === 'y' ? ys : xs).push(cut.from, cut.to);
    const u = (l, a, b) => [...new Set(l.filter((v) => v >= a && v <= b))].sort((m, n) => m - n), ux = u(xs, q[0], q[2]), uy = u(ys, q[1], q[3]);
    for (let i = 0; i + 1 < ux.length; i++) for (let j = 0; j + 1 < uy.length; j++) cells.push([ux[i], uy[j], ux[i + 1], uy[j + 1]]);
  }
  const over = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
  const joined = (a, b) => {
    if ((a[2] === b[0] || b[2] === a[0]) && over(a[1], a[3], b[1], b[3]) > eps) { const x = a[2] === b[0] ? a[2] : a[0]; return !(cut.dir === 'y' && x === cut.at && over(Math.max(a[1], b[1]), Math.min(a[3], b[3]), cut.from, cut.to) > eps); }
    if ((a[3] === b[1] || b[3] === a[1]) && over(a[0], a[2], b[0], b[2]) > eps) { const y = a[3] === b[1] ? a[3] : a[1]; return !(cut.dir === 'x' && y === cut.at && over(Math.max(a[0], b[0]), Math.min(a[2], b[2]), cut.from, cut.to) > eps); }
    return false;
  };
  const first = [cells[0]], left = new Set(cells.slice(1));
  for (let i = 0; i < first.length; i++) for (const c of [...left]) if (joined(first[i], c)) { left.delete(c); first.push(c); }
  if (!left.size) return null;
  const rest = [...left]; if (mainPart(rest).length !== rest.length) return null;
  return [mergeRects(first), mergeRects(rest)];
}

export const areaOf = (rects) => rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6;

/** Give the parts of a split room their own ids; doors and windows follow the floor they stand on. */
export function applySplit(flat, room, parts, cut) {
  const n = Math.max(0, ...flat.rooms.map((q) => +q.id.slice(1) || 0)) + 1;
  const [big, small] = areaOf(parts[0]) >= areaOf(parts[1]) ? parts : [parts[1], parts[0]];
  const fresh = { id: 'r' + n, kind: '', area: +areaOf(small).toFixed(2), rects: small };
  room.rects = big; room.area = +areaOf(big).toFixed(2); flat.rooms.push(fresh);
  const nearest = (x, y) => { const d = (rs) => Math.min(...rs.map((q) => Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - y, 0, y - q[3])))); return d(small) < d(big) ? fresh.id : room.id; };
  for (const o of flat.openings) { const m = (o.from + o.to) / 2, id = o.dir === 'x' ? nearest(m, o.at) : nearest(o.at, m); if (o.a === room.id) o.a = id; if (o.b === room.id) o.b = id; }
  for (const w of flat.windows) if (w.room === room.id) { const m = (w.from + w.to) / 2; w.room = w.dir === 'x' ? nearest(m, w.at) : nearest(w.at, m); }
  flat.openings.push({ a: room.id, b: fresh.id, dir: cut.dir, at: cut.at, from: cut.from, to: cut.to, wide: true });
  return fresh;
}

/** An open kitchen has no wall to the living room, but plans print its floor in another colour. */
function splitByFloor(flat, colour, M, mm) {
  const mean = (rects) => {
    const px = [];
    for (const q of rects) for (let x = q[0] + 90; x < q[2] - 60; x += 110) for (let y = q[1] + 90; y < q[3] - 60; y += 110) { const c = colour(x / mm + M, y / mm + M); if (c && Math.min(...c) > 60 && Math.min(...c) < 244) px.push(c); }
    if (px.length < 12) return null;
    return [0, 1, 2].map((k) => { const s = px.map((c) => c[k]).sort((a, b) => a - b); return s[s.length >> 1]; });
  };
  const light = (q) => flat.windows.filter((w) => w.room === q.id).reduce((t, w) => t + w.to - w.from, 0);
  if (flat.sqm < 52 && flat.rooms.some((q) => q.area >= 5 && q.area < 9.6 && light(q) > 900 && clearWidth(q.rects) < 2700)) return;   // it has a kitchen of its own
  for (const room of [...flat.rooms]) {
    if (room.area < 14) continue;
    let best = null;
    for (const cut of cutsOf(room.rects)) {
      const len = cut.to - cut.from; if (len < 900 || len > 5200) continue;
      const parts = splitRects(room.rects, cut); if (!parts) continue;
      const small = Math.min(areaOf(parts[0]), areaOf(parts[1])); if (small < 3.2 || small > 16) continue;
      if (clearWidth(areaOf(parts[0]) < areaOf(parts[1]) ? parts[0] : parts[1]) < 1500) continue;   // a worktop, not a room
      const a = mean(parts[0]), b = mean(parts[1]); if (!a || !b) continue;
      const diff = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (diff < 24) continue;
      const s = diff - len / 150 + small; if (!best || s > best.s) best = { s, cut, parts };
    }
    if (best) applySplit(flat, room, best.parts, best.cut).kind = 'kitchen';
  }
}

/** Coloured plans paint tiled floors (kitchen, bathroom, shelter) a cooler grey than the living room and bedrooms. Returns which
 *  rooms are tiled, by room id, after cutting rooms that hold both kinds of floor. Empty when the plan does not show the difference. */
function tiledFloors(flat, colour, M, mm) {
  // how much more red than blue; a pale cream living room floor counts as warm, whatever the tiles beside it
  const warmth = (rects) => { const l = []; for (const q of rects) for (let x = q[0] + 60; x < q[2] - 40; x += 70) for (let y = q[1] + 60; y < q[3] - 40; y += 70) { const c = colour(x / mm + M, y / mm + M); if (c && Math.min(...c) > 60 && Math.min(...c) < 244) l.push(c[0] >= 228 && c[0] - c[2] >= 6 ? 40 : c[0] - c[2]); } return l.sort((a, b) => a - b); };
  const wet = new Map(), tones = flat.rooms.map((q) => [warmth(q.rects), q.area]).filter(([l]) => l.length > 20).map(([l, area]) => [l[l.length >> 1], area]).sort((a, b) => a[0] - b[0]), middles = tones.map((t) => t[0]), whole = tones.reduce((t, q) => t + q[1], 0);
  // the widest step between two tones parts them. The living room and bedrooms are the larger part of any flat, so a step that leaves only a pale balcony on their side is not it, unless it is the strong brown of timber floors
  let i = 0, warm = whole; for (let k = 1; k < tones.length; k++) { warm -= tones[k - 1][1]; if ((warm > whole * 0.36 || middles[k] > 60) && middles[k] - middles[k - 1] > middles[i] - (middles[i - 1] ?? middles[i])) i = k; }
  if (i < 1 || middles[i] - middles[i - 1] < 6 || middles[i] < 18) return wet;
  const line = (middles[i - 1] + middles[i]) / 2, cool = (rects) => { const l = warmth(rects); return l.length > 12 ? l.filter((v) => v < line).length / l.length : 0.5; };
  for (let k = 0; k < flat.rooms.length; k++) { // rooms cut off here are looked at again in their turn
    const room = flat.rooms[k], all = cool(room.rects); if (room.area < 2.6 || all < 0.15 || all > 0.9) continue; let best = null;
    for (const cut of cutsOf(room.rects)) {
      const len = cut.to - cut.from; if (len < 700 || len > 5200) continue; const parts = splitRects(room.rects, cut); if (!parts) continue;
      const [a, b] = parts.map(cool), areas = parts.map(areaOf), tiled = a > b ? 0 : 1; if (Math.max(a, b) < 0.7 || Math.min(a, b) > 0.35 || areas[tiled] < 1.6 || areas[1 - tiled] < 1) continue;
      const s = Math.abs(a - b) - len / 40000; if (!best || s > best.s) best = { s, cut, parts };
    }
    if (best) applySplit(flat, room, best.parts, best.cut);
  }
  for (const q of flat.rooms) wet.set(q.id, cool(q.rects) > 0.5);
  return wet;
}

/* ---------- names ---------- */

export const KINDS = {
  living: 'Living and dining', kitchen: 'Kitchen', main: 'Main bedroom', bedroom: 'Bedroom', bath: 'Bathroom',
  shelter: 'Household shelter', yard: 'Service yard', study: 'Study', balcony: 'Balcony', hall: 'Hallway', store: 'Store',
};
const WORDS = [['main', /MAIN|MASTER/i], ['shelter', /SHELTER|HOUSE-?\s*HOLD|^HS$/i], ['bath', /BATH|WC|TOILET/i], ['yard', /YARD|UTILITY/i], ['kitchen', /KITCHEN/i], ['living', /LIVING|DINING/i], ['study', /STUDY/i], ['balcony', /BALCONY/i], ['store', /STORE/i], ['bedroom', /BED/i]];

/** Bedrooms in a flat of this size: HDB flat types, by floor area. */
export const bedroomsFor = (sqm) => (sqm < 52 ? 1 : sqm < 78 ? 2 : 3);

const boxOf = (rects) => [Math.min(...rects.map((c) => c[0])), Math.min(...rects.map((c) => c[1])), Math.max(...rects.map((c) => c[2])), Math.max(...rects.map((c) => c[3]))];
/** The widest square that fits: tells a room for a bed from an L-shaped passage. */
export function clearWidth(rects) {
  let best = 0; const b = boxOf(rects);
  for (let x = b[0] + 100; x < b[2]; x += 150) for (let y = b[1] + 100; y < b[3]; y += 150) {
    let r = best / 2 + 50;
    const fits = (h) => [[-h, -h], [h, -h], [-h, h], [h, h], [0, -h], [0, h], [-h, 0], [h, 0]].every(([dx, dy]) => hits(rects, x + dx * 0.98, y + dy * 0.98));
    while (fits(r)) { best = r * 2; r += 50; }
  }
  return best;
}

const TILED = ['kitchen', 'bath', 'shelter', 'yard'], LIVED = ['living', 'main', 'bedroom', 'study', 'hall'];

/** Name every room: printed words first, then floor colour, size, doors, windows, wall thickness and the flat type.
 *  wet: which rooms have a tiled floor, by room id, where the plan shows it (tiledFloors). */
export function nameRooms(flat, words = [], mm = flat.mmPerPx, wet = new Map(), marks = []) {
  // a kitchen, a bedroom or a living room that is missing, or that is not where its name is printed
  const holds = (q, re) => words.some((w) => re.test(w.t) && hits(q.rects, w.x * mm, w.y * mm)), lacks = (f) => [[/KITCHEN/i, 'kitchen'], [/BED/i, 'main', 'bedroom'], [/LIVI/i, 'living']].filter(([re, ...kinds]) => { const own = f.rooms.filter((q) => kinds.includes(q.kind)); return !own.length || (f.rooms.some((q) => holds(q, re)) && !own.some((q) => holds(q, re))); }).length;
  const bare = structuredClone(flat); giveNames(flat, words, mm, wet, marks);
  if (!wet.size || marks.length) return flat;
  // such a reading, and one that needs the help below, wins only over readings that make less sense by far
  const short = lacks(flat); if (!short) return flat; flat.likeness -= 3 * short;
  const floors = new Map(wet); twoNames(bare, words, mm, floors); giveNames(bare, words, mm, floors, marks); const left = lacks(bare); if (left >= short) return flat;
  return Object.assign(flat, bare, { likeness: bare.likeness - 3 * (left + 1) });
}

function giveNames(flat, words, mm, wet, marks) {
  const { said, stoves } = printedNames(flat, words, marks, mm, wet), plain = structuredClone(flat); for (const q of plain.rooms) q.kind = '';
  guessNames(flat, said, stoves, wet);
  const look = (f) => settle(factsOf(f, { wet, said, sure: marks.length > 0, wide: new Map(f.rooms.map((q) => [q.id, clearWidth(q.rects)])) }), f.rooms.map((q) => q.kind));
  // guessing may have cut an open room in two: keep the cut only when the home makes more sense with it
  let best = look(flat); if (plain.rooms.length !== flat.rooms.length) { const other = look(plain); if (other.score > best.score) { best = other; Object.assign(flat, plain); } }
  flat.rooms.forEach((q, i) => { q.kind = best.kinds[i]; }); flat.likeness = +best.score.toFixed(2);
  return tidyNames(flat);
}

/** A brochure that prints two names on one floor shows two rooms: an open kitchen, or a bed behind a partition too thin to see.
 *  Only for a home that has none of them at its printed name without it: "dry kitchen" is often printed in the living room as well. */
function twoNames(flat, words, mm, wet) {
  for (const [re, low] of [[/KITCHEN/i, 3.5], [/BED/i, 6]]) for (const room of [...flat.rooms]) {
    const on = (rects, r) => words.some((w) => r.test(w.t) && hits(rects, w.x * mm, w.y * mm)), other = /LIVI|DINING/i; if (!on(room.rects, re) || !on(room.rects, other)) continue;
    const apart = (a, b) => a.area >= low && b.area >= low && Math.min(a.area, b.area) <= 15 && [[a, b], [b, a]].some(([p, q]) => on(p.rects, re) && !on(p.rects, other) && on(q.rects, other) && !on(q.rects, re));
    const fresh = splitOff(flat, room, '', apart); if (fresh) for (const q of [room, fresh]) wet.set(q.id, on(q.rects, /KITCHEN/i));
  }
}

/** Printed names by room id, and where the word kitchen stands. */
function printedNames(flat, words, marks, mm, wet) {
  const can = (q, kind) => !wet.has(q.id) || !(wet.get(q.id) ? LIVED : TILED).includes(kind);
  // where one space carries two names the more certain one wins: an open kitchen is cut off its living room further down
  const rank = ['main', 'shelter', 'living', 'bedroom', 'bath', 'kitchen', 'yard', 'balcony', 'store'];
  const said = new Map(), stoves = words.filter((w) => /KITCHEN/i.test(w.t)).map((w) => [w.x * mm, w.y * mm]);
  for (const w of marks.length ? marks.map((m) => ({ ...m, t: m.kind === 'bedroom' ? 'BED' : m.kind })) : words) {
    const hit = WORDS.find(([, re]) => re.test(w.t)); if (!hit) continue;
    const room = roomAt(flat, w.x * mm, w.y * mm); if (!room || hit[0] === 'study' || !can(room, hit[0])) continue;
    const old = said.get(room.id); if (!old || rank.indexOf(hit[0]) < rank.indexOf(old)) said.set(room.id, hit[0]);
  }
  // brochures leave stray words under the picture: an entrance is not a second living room
  if (wet.size && [...said.values()].filter((k) => k === 'living').length > 1) for (const q of flat.rooms) if (said.get(q.id) === 'living' && q.area < 5) said.delete(q.id);
  return { said, stoves };
}

/** A first guess, one rule after another. It also cuts open kitchens and sleeping corners off the living room. */
function guessNames(flat, said, stoves, wet) {
  const can = (q, kind) => !wet.has(q.id) || !(wet.get(q.id) ? LIVED : TILED).includes(kind);
  for (const room of flat.rooms) if (said.has(room.id)) room.kind = said.get(room.id);
  const doors = (q) => flat.openings.filter((o) => o.a === q.id || o.b === q.id), other = (o, q) => (o.a === q.id ? o.b : o.a);
  const light = (q) => flat.windows.filter((w) => w.room === q.id).reduce((t, w) => t + w.to - w.from, 0);
  const todo = () => flat.rooms.filter((q) => !q.kind), of = (k) => flat.rooms.filter((q) => q.kind === k), has = (k) => of(k).length > 0;
  const next = (q) => doors(q).map((o) => flat.rooms.find((z) => z.id === other(o, q))).filter(Boolean);
  // living: the room most others open into, and the front door
  if (!has('living')) {
    const pull = (q) => q.area + next(q).length * 3 + (doors(q).some((o) => other(o, q) === 'out') ? 6 : 0);
    const list = todo().sort((a, b) => pull(b) - pull(a)), q = list.find((z) => can(z, 'living') && (!wet.size || z.area >= 7)) || list[0]; if (q) q.kind = 'living';
  }
  const living = of('living')[0] || flat.rooms[0];
  // shelter: small, dark, thick walls all round; in the smallest flats it is always smaller than the bathroom
  if (!has('shelter')) { const q = todo().filter((z) => z.area > 1.2 && z.area < 4.6 && light(z) < 300 && (wet.get(z.id) || z.thick > 0.55) && can(z, 'shelter') && !next(z).some((n) => n.kind === 'main')).sort((a, b) => (wet.size && flat.sqm < 52 ? a.area - b.area : (b.thick || 0.6) - (a.thick || 0.6)))[0]; if (q) q.kind = 'shelter'; }
  // the smallest flats: one long room behind a sliding partition, with a window for each half
  if (flat.sqm < 52 && living && living.area > 14 && flat.windows.filter((w) => w.room === living.id).length > 1) {
    const half = splitOff(flat, living, 'bedroom', (part, rest) => part.area >= 6 && part.area < 15 && clearWidth(part.rects) > 2300 && lit(flat, living, part.rects) && lit(flat, living, rest.rects));
    const shelter = of('shelter')[0];
    if (half && shelter) { const far = (q) => { const a = boxOf(q.rects), b = boxOf(shelter.rects); return Math.hypot(a[0] + a[2] - b[0] - b[2], a[1] + a[3] - b[1] - b[3]); }; if (far(living) > far(half)) { half.kind = 'living'; living.kind = 'bedroom'; } }
  }
  // bedrooms: a window and room for a bed; as many as the flat type has
  const beds = todo().filter((q) => can(q, 'bedroom') && q.area >= 5.6 && clearWidth(q.rects) >= 2050 && light(q) > 700), want = bedroomsFor(flat.sqm) - of('main').length - of('bedroom').length;
  const likeKitchen = (q) => doors(q).reduce((s, o) => s + (o.to - o.from > 1250 ? 2 : 0), 0) + (next(q).includes(living) ? 0.5 : 0) + (next(q).some((n) => n.area < 4.8 && !n.kind && light(n) > 700) ? 1 : 0) + Math.max(0, 9 - q.area) * 0.35 + (next(q).some((n) => n.kind === 'shelter') ? 1 : 0);
  beds.sort((a, b) => likeKitchen(a) - likeKitchen(b));
  const chosen = beds.slice(0, Math.max(0, want));
  for (const q of chosen) q.kind = 'bedroom';
  if (!has('kitchen')) {
    const spare = beds.slice(Math.max(0, want)).filter((q) => can(q, 'kitchen'));
    if (spare.length) spare[spare.length - 1].kind = 'kitchen';
    else {
      const q = todo().filter((z) => can(z, 'kitchen') && z.area >= 4 && (light(z) > 500 || doors(z).some((o) => o.to - o.from > 1250)) && (flat.sqm < 52 ? z.kind !== 'living' : next(z).includes(living))).sort((a, b) => likeKitchen(b) + b.area - likeKitchen(a) - a.area)[0];
      if (q && (todo().length > 1 || doors(q).some((o) => o.to - o.from > 1250))) q.kind = 'kitchen';
    }
  }
  if (!has('kitchen') && !wet.size) splitOff(flat, living, 'kitchen', (part) => part.area >= 4.5 && part.area <= 15, stoves);
  if (!has('bedroom') && !has('main') && living) splitOff(flat, living, 'bedroom', (part, rest) => part.area >= 7 && part.area < 15 && clearWidth(part.rects) > 2300 && lit(flat, living, part.rects) && lit(flat, living, rest.rects));
  for (const q of beds) if (!q.kind) q.kind = 'bedroom';
  if (!has('main') && has('bedroom')) {
    const own = (q) => next(q).some((n) => n !== living && n.area < 6.5 && n.area > 1.8 && !['kitchen', 'shelter', 'bedroom'].includes(n.kind) && next(n).length === 1);
    const list = of('bedroom').sort((a, b) => b.area - a.area); (list.find(own) || list[0]).kind = 'main';
  }
  const kitchen = of('kitchen')[0];
  for (const q of todo()) {
    const n = next(q);
    if (wet.get(q.id) === false) { q.kind = n.length > 1 || doors(q).some((o) => other(o, q) === 'out') || q.area < 2.2 ? 'hall' : 'study'; continue; }
    if (kitchen && n.length && n.every((z) => z === kitchen)) q.kind = 'yard';
    else if (wet.get(q.id)) q.kind = q.area < 1.5 ? 'store' : 'bath';
    else if (n.length > 1 && (n.length > 2 || q.area < 2.2)) q.kind = 'hall';
    else if (q.area > 6.8) q.kind = 'study';
    else q.kind = q.area < 1.5 ? 'store' : 'bath';
  }
  // a home needs a bathroom: the spare small room with a window but no wet neighbour is a study nook
  const baths = of('bath'), limit = flat.sqm < 52 ? 1 : 2;
  if (baths.length > limit) baths.sort((a, b) => (b.thick || 0) - (a.thick || 0)).slice(limit).forEach((q) => { if (light(q) > 500 && can(q, 'study') && !next(q).some((n) => n.kind === 'main')) q.kind = 'study'; });
}

function tidyNames(flat) {
  const doors = (q) => flat.openings.filter((o) => o.a === q.id || o.b === q.id), of = (k) => flat.rooms.filter((q) => q.kind === k);
  // two pieces of hallway with nothing between them are one
  for (const a of of('hall')) for (const b of of('hall')) {
    if (a === b || !flat.rooms.includes(a) || !flat.rooms.includes(b)) continue;
    if (!edgesOf(a.rects).some((e) => edgesOf(b.rects).some((f) => e.dir === f.dir && e.out !== f.out && Math.abs(e.at - f.at) < 3 && Math.min(e.to, f.to) - Math.max(e.from, f.from) > 600))) continue;
    a.rects = [...a.rects, ...b.rects]; a.area = +(a.area + b.area).toFixed(2); flat.rooms = flat.rooms.filter((q) => q !== b); flat.openings = flat.openings.filter((q) => ![q.a, q.b].every((id) => id === a.id || id === b.id));
    for (const q of flat.openings) { if (q.a === b.id) q.a = a.id; if (q.b === b.id) q.b = a.id; } for (const w of flat.windows) if (w.room === b.id) w.room = a.id;
  }
  // a shelter that was cut off a room by its floor has a door, not an open side
  for (const q of of('shelter')) for (const o of doors(q)) if (o.wide) { const m = (o.from + o.to) / 2, w = Math.min(400, (o.to - o.from) / 2); o.from = m - w; o.to = m + w; o.wide = false; }
  return flat;
}

const lit = (flat, room, rects) => flat.windows.some((w) => w.room === room.id && onEdge(w, rects));
const onEdge = (w, rects) => edgesOf(rects).some((e) => e.dir === w.dir && Math.abs(e.at - w.at) < 60 && Math.min(e.to, w.to) - Math.max(e.from, w.from) > 500);

/** Open plan with nothing drawn between: take the shortest straight cut that leaves a sensible room. */
function splitOff(flat, room, kind, fits, marks = []) {
  let best = null;
  for (const cut of cutsOf(room.rects)) {
    const len = cut.to - cut.from; if (len > 5200) continue;
    const parts = splitRects(room.rects, cut); if (!parts) continue;
    const [a, b] = parts.map((rects) => ({ rects, area: areaOf(rects) })).sort((p, q) => p.area - q.area);
    const doorsIn = flat.openings.filter((o) => (o.a === room.id || o.b === room.id)).filter((o) => { const m = (o.from + o.to) / 2, x = o.dir === 'x' ? m : o.at, y = o.dir === 'x' ? o.at : m; return a.rects.some((q) => x > q[0] - 250 && x < q[2] + 250 && y > q[1] - 250 && y < q[3] + 250); });
    if (!fits(a, b) || (kind === 'kitchen' && doorsIn.length > 1)) continue;
    const s = a.area / (len / 1000) - doorsIn.length * 2 + (marks.some(([x, y]) => hits(a.rects, x, y)) ? 20 : 0); if (!best || s > best.s) best = { s, cut, parts };
  }
  if (!best) return null;
  const fresh = applySplit(flat, room, best.parts, best.cut); fresh.kind = kind; return fresh;
}
