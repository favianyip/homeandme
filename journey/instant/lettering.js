// Home & Me instant design: prepares a scanned plan for reading the words printed on it. Walls, doors and sinks confuse a text
// reader, so only marks of the size of letters stay on the sheet.
import { pieces } from './read-plan.js';

/** Room names, and the words that say a space is not part of the flat. */
export const NAMES = /KITCHEN|LIVING|DINING|BED|MAIN|MASTER|BATH|W\.?C|TOILET|STORE|SHELTER|YARD|UTILITY|BALCONY|STUDY/i;
export const named = (words) => words.filter((w) => NAMES.test(w.t)).length;

const SPELL = ['KITCHEN', 'LIVING', 'DINING', 'BEDROOM', 'BATH', 'MASTER', 'TOILET', 'STORE', 'SHELTER', 'HOUSEHOLD', 'YARD', 'SERVICE', 'UTILITY', 'BALCONY', 'STUDY', 'ACCESS', 'CORRIDOR', 'CHUTE', 'AIRCON', 'LEDGE'];
const away = (a, b) => { let row = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])); row = next; } return row[b.length]; };
/** A word as the text reader saw it, { text, confidence }, put right when it is nearly a room name. Empty when it is only noise. */
export function spelled({ text, confidence }) {
  const t = text.toUpperCase().replace(/[^A-Z]/g, ''); if (/^I?W+[CGE]+$/.test(t)) return 'WC'; if (/^(.?ATH|BATH?.?|A?THI|B?A?T?HI?WC)$/.test(t) || (/^BA.?$/.test(t) && confidence > 60) || /^.{0,3}H\s?\/(WC)?$/i.test(text.trim())) return 'BATH'; if (/^MA(I|[IL1T]?N)$/.test(t)) return 'MAIN'; if (/^BEDR/.test(t)) return 'BEDROOM'; if (/^(HOU|HOUS|.OUSE|HOLD|OLD)$/.test(t)) return 'HOUSEHOLD'; if (/^.?.?TCH/.test(t)) return 'KITCHEN';
  const part = t.length < 3 || t === 'ROOM' ? [] : SPELL.filter((n) => n !== 'MASTER' && t.length * 2 >= n.length && (n.startsWith(t) || n.endsWith(t) || (t.length > 3 && n.includes(t)))); if (part.length === 1) return part[0];   // a door or a wall hides the rest
  const near = t.length < 4 ? null : SPELL.map((n) => [away(t, n), n]).sort((a, b) => a[0] - b[0])[0];
  return near && near[0] <= near[1].length / 3.4 ? near[1] : confidence > 40 ? text : '';
}

/** How light the picture is around each dot: the average over r dots on every side. */
function around(gray, W, H, r) {
  const sum = new Float64Array((W + 1) * (H + 1)); for (let y = 0; y < H; y++) for (let x = 0, row = 0; x < W; x++) { row += gray[y * W + x]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row; }
  return (i) => { const x = i % W, y = (i / W) | 0, a = Math.max(0, x - r), b = Math.min(W, x + r + 1), c = Math.max(0, y - r), d = Math.min(H, y + r + 1); return (sum[d * (W + 1) + b] - sum[c * (W + 1) + b] - sum[d * (W + 1) + a] + sum[c * (W + 1) + a]) / ((b - a) * (d - c)); };
}

/** Grey picture, W x H, with only the letters left on white paper. rgba: the same picture in colour. A small solid block is not a letter but the end of a wall. */
export function lettersOnly(gray, W, H, rgba = null) {
  const long = Math.max(W, H), ink = new Uint8Array(W * H), out = new Uint8Array(W * H).fill(255); const under = around(gray, W, H, Math.round(long * 0.008)), side = Math.max(2, Math.round(long * 0.0025)), timber = (i) => rgba && Math.max(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) - Math.min(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]) > 12, thin = (i) => [1, W].some((d) => [d, -d].every((n) => gray[i + n * side] > gray[i] + 50));
  for (let i = 0; i < ink.length; i++) ink[i] = gray[i] < 105 || (gray[i] < 165 && (!timber(i) || gray[i] < under(i) * 0.85 || thin(i))) ? 1 : 0;   // a dark timber floor is not ink; a grey wall and a pale thin line are
  // a short straight stroke between two lines that run along it and past it is the broken line of a window; the I of LIVING stands between letters as tall as itself
  const run = (x, y, dx, dy, n) => { for (let k = 0; k < n; k++) if (!ink[(y + k * dy) * W + x + k * dx]) return false; return true; }, deep = Math.round(long * 0.011);
  const pane = (c, w, h) => { const flat = w > h, [n, thin] = flat ? [w, h] : [h, w]; if (thin > long * 0.003 || n < thin * 3 || n < long * 0.006) return false; const beside = (side) => { for (let k = 2; k <= deep; k++) { const x = flat ? c.x0 : side < 0 ? c.x0 - k : c.x1 + k, y = flat ? (side < 0 ? c.y0 - k : c.y1 + k) : c.y0; const more = Math.round(n * 0.4), [u, v] = flat ? [x - more, y] : [x, y - more]; if (u >= 0 && v >= 0 && u < W && v < H && run(u, v, flat ? 1 : 0, flat ? 0 : 1, n + more * 2)) return true; } return false; }; return beside(-1) && beside(1); };
  const { lab, list } = pieces(ink, W, H), sums = new Float64Array(list.length * 5); for (let i = 0; i < lab.length; i++) if (lab[i]) { const s = lab[i] * 5, x = i % W, y = (i / W) | 0; sums[s] += x; sums[s + 1] += y; sums[s + 2] += x * x; sums[s + 3] += y * y; sums[s + 4] += x * y; }
  /** A slanted line is drawn in steps and falls into short strokes: thin and straight, with more ink where it would run on, at both ends. */
  const slanted = (c, id, w, h) => {
    if (Math.min(w, h) < 4) return false; const s = id * 5, n = c.n, x = sums[s] / n, y = sums[s + 1] / n, a = sums[s + 2] / n - x * x, b = sums[s + 3] / n - y * y, k = sums[s + 4] / n - x * y, t = 0.5 * Math.atan2(2 * k, a - b), dx = Math.cos(t), dy = Math.sin(t), thin = Math.sqrt(Math.max(0, (a + b) / 2 - Math.hypot((a - b) / 2, k))), half = Math.hypot(w, h) / 2; if (thin > 1.3 || Math.min(Math.abs(dx), Math.abs(dy)) < 0.15) return false;
    return [1, -1].every((side) => { for (let d = half; d < half + Math.max(6, long * 0.004); d++) for (const o of [0, 1, -1]) { const q = Math.round(y + side * dy * d + o * dx) * W + Math.round(x + side * dx * d - o * dy); if (q >= 0 && q < lab.length && lab[q] && lab[q] !== id) return true; } return false; });
  };
  // a wall that touches a thin line, such as the leaf of a sliding door, is no letter either: it is filled over a longer stretch than any stroke
  const filled = [[W, H, 1, W], [H, W, W, 1]].map(([n, m, step, next]) => { const rows = new Uint16Array(list.length); for (let v = 0; v < m; v++) for (let u = 0, run = 0; u <= n; u++) { if (u < n && ink[v * next + u * step]) { run++; continue; } if (run > long * 0.03) rows[lab[v * next + (u - 1) * step]]++; run = 0; } return rows; }), wall = (id) => filled.some((rows) => rows[id] > long * 0.0035);
  const keep = list.map((c, id) => { if (!c) return false; const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1; if (pane(c, w, h) || slanted(c, id, w, h) || wall(id)) return false; const word = h > long * 0.007 && h < long * 0.022 && w < long * 0.16 && c.n > w * h * 0.16;   // letters that ran together
    return Math.max(w, h) >= Math.max(5, long * 0.0038) && (word || Math.max(w, h) <= long * 0.03) && !(Math.min(w, h) > long * 0.0035 && c.n > w * h * 0.75); });
  // a fat I is as solid as the end of a wall, but stands beside a letter of its own height
  const high = (c) => c.y1 - c.y0 + 1, bars = list.map((c, id) => (c && !keep[id] && high(c) > long * 0.007 && high(c) < long * 0.03 && high(c) > (c.x1 - c.x0 + 1) * 2 ? id : 0)).filter(Boolean);
  for (const id of bars) { const c = list[id], h = high(c); if (list.some((o, n) => o && keep[n] && Math.abs(o.y0 - c.y0) < h * 0.15 && Math.abs(o.y1 - c.y1) < h * 0.15 && Math.max(o.x0 - c.x1, c.x0 - o.x1) < h * 0.6)) keep[id] = true; }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!keep[lab[i]]) continue; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const n = i + b * W + a; if (!lab[n] || keep[lab[n]]) out[n] = gray[n]; } }
  return out;
}

/** A smaller copy: the average over the pixels that fall on each new one. */
function shrink(gray, W, H, k) {
  const w = Math.round(W * k), h = Math.round(H * k), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0, n = 0; for (let b = Math.floor(y / k); b < Math.max(Math.floor(y / k) + 1, (y + 1) / k) && b < H; b++) for (let a = Math.floor(x / k); a < Math.max(Math.floor(x / k) + 1, (x + 1) / k) && a < W; a++) { v += gray[b * W + a]; n++; } out[y * w + x] = v / n; }
  return { gray: out, w, h };
}

/** Paint the floor over the letters of a coloured picture: each dot takes the lightest of the four nearest dots beside the letters. */
export function paintOver(rgba, letters, W, H) {
  const own = new Uint8Array(W * H), from = rgba.slice(), light = (p) => from[p * 4] + from[p * 4 + 1] + from[p * 4 + 2];
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) if (letters[y * W + x] < 250) for (let a = -2; a < 3; a++) own.fill(1, (y + a) * W + x - 2, (y + a) * W + x + 3);   // with their soft edge
  for (let p = 0; p < own.length; p++) if (own[p]) {
    let best = -1; const x = p % W; for (const [step, room] of [[-1, x], [1, W - 1 - x], [-W, Math.floor(p / W)], [W, H - 1 - Math.floor(p / W)]]) for (let d = 1; d <= Math.min(room, 60); d++) { const q = p + step * d; if (own[q]) continue; if (best < 0 || light(q) > light(best)) best = q; break; }
    if (best >= 0) for (let k = 0; k < 3; k++) rgba[p * 4 + k] = from[best * 4 + k];
  }
}

/** Groups of letters in which no room name was read, as boxes { x, y, w, h }, widest first: a name may be among them. */
function unreadGroups(letters, W, H, words) {
  const long = Math.max(W, H), r = Math.round(long * 0.006), dark = new Uint8Array(W * H); for (let i = 0; i < dark.length; i++) dark[i] = letters[i] < 165 ? 1 : 0;
  const near = dark.slice(); for (let y = 0; y < H; y++) for (let x = 0, last = -Infinity; x < W; x++) if (dark[y * W + x]) { if (x - last <= r * 2) near.fill(1, y * W + Math.max(0, last), y * W + x); last = x; }   // along the line, so the lines of a name stay apart from what is above
  const list = pieces(near, W, H).list.filter((c) => c && c.y1 - c.y0 > long * 0.005 && c.y1 - c.y0 < long * 0.03 && c.x1 - c.x0 > long * 0.02 && c.x1 - c.x0 < long * 0.2).map((c) => ({ x: c.x0, y: c.y0, w: c.x1 - c.x0 + 1, h: c.y1 - c.y0 + 1 }));
  return list.filter((b) => !words.some((w) => NAMES.test(w.t) && w.x > b.x - r && w.x < b.x + b.w + r && w.y > b.y - r && w.y < b.y + b.h + r)).sort((p, q) => q.w - p.w).slice(0, 24);
}
/** A part of a picture, twice as large, with white round it. */
function enlarge(gray, W, H, b, pad) {
  const w = (b.w + pad * 2) * 2, h = (b.h + pad * 2) * 2, out = new Uint8Array(w * h).fill(255), at = (x, y) => (x < b.x - 1 || y < b.y - 1 || x > b.x + b.w || y > b.y + b.h || x < 0 || y < 0 || x >= W || y >= H ? 255 : gray[y * W + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = b.x - pad + x / 2 - 0.25, v = b.y - pad + y / 2 - 0.25, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j; out[y * w + x] = (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; }
  return { gray: out, w, h };
}

/** Words on a sheet of letters: { t, x, y }. One look misses a clear word now and then, so a smaller copy is read too; where the two
 *  differ, a room name wins over anything else. Groups of letters that gave no name are looked at once more, each by itself and larger. reader: a Tesseract worker. picture(gray, w, h): a form the reader takes. */
export async function readWords(reader, letters, W, H, picture) {
  let found = []; const near = Math.max(W, H) * 0.012;
  for (const [mode, scale] of [['6', 1], ['11', 0.7]]) {
    const p = scale === 1 ? { gray: letters, w: W, h: H } : shrink(letters, W, H, scale); await reader.setParameters({ tessedit_pageseg_mode: mode });
    const { data } = await reader.recognize(await picture(p.gray, p.w, p.h), {}, { blocks: true, text: false });
    for (const w of (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((q) => q.lines.flatMap((l) => l.words)))) {
      const t = spelled(w), x = (w.bbox.x0 + w.bbox.x1) / 2 / scale, y = (w.bbox.y0 + w.bbox.y1) / 2 / scale; if (!t) continue;
      const same = found.filter((f) => Math.abs(f.x - x) < near && Math.abs(f.y - y) < near * 0.8);
      if (!same.length || (NAMES.test(t) && !same.some((f) => NAMES.test(f.t)))) { found = found.filter((f) => !same.includes(f)); found.push({ t, x, y }); }
    }
  }
  await reader.setParameters({ tessedit_pageseg_mode: '7' });
  for (const b of unreadGroups(letters, W, H, found)) {
    const p = enlarge(letters, W, H, b, 12), { data } = await reader.recognize(await picture(p.gray, p.w, p.h), {}, { blocks: true, text: false });
    for (const w of (data.blocks || []).flatMap((q) => q.paragraphs.flatMap((o) => o.lines.flatMap((l) => l.words)))) { const t = spelled(w), x = (w.bbox.x0 + w.bbox.x1) / 4 + b.x - 12, y = (w.bbox.y0 + w.bbox.y1) / 4 + b.y - 12; if (NAMES.test(t) || t === 'SERVICE') found = [...found.filter((f) => Math.abs(f.x - x) >= near || Math.abs(f.y - y) >= near * 0.8), { t, x, y }]; }
  }
  return bedrooms(found, near);
}
/** A door or a line hides part of BEDROOM: what is left of it counts, unless it ends another name, such as LIVING ROOM. */
export function bedrooms(words, near) {
  const part = (w) => /^(ROO|OOM|[BED]{1,3}ROO|[BED]{1,3}ROOM|D?R?OOM)$/i.test(w.t) && !/^ROOM$/i.test(w.t);
  return words.map((w) => (part(w) && !words.some((o) => o !== w && NAMES.test(o.t) && !/MAIN|MASTER/i.test(o.t) && Math.abs(o.y - w.y) < near * 0.5 && Math.abs(o.x - w.x) < near * 9) ? { ...w, t: 'BEDROOM' } : w));
}
