// Home & Me instant design: finds the ways through walls. A doorway, a window and an open passage are all the same
// thing on a plan: a gap beside the end of a wall, only as deep as that wall, with more room on both sides. Some
// windows and glass partitions have no wall end beside them; those show as two or more lines from wall to wall.
// Closing every such gap leaves each room as one separate piece of floor.

/** Free stretches between two walls whose ends stay in place over several lines of pixels: { lo, hi, from, last }.
 *  least and most: how long a stretch may be, in pixels. */
export function stretches(wall, W, H, horiz, least, most, slack) {
  const A = horiz ? H : W, B = horiz ? W : H, ready = []; let live = [];
  for (let a = 0; a < A; a++) {
    const now = []; let end = -1;
    for (let b = 0, p = horiz ? a * W : a, step = horiz ? 1 : W; b < B; b++, p += step) { if (!wall[p]) continue; const n = b - end - 1; if (end >= 0 && n >= least && n <= most) now.push([end + 1, b - 1]); end = b; }
    const next = [];
    for (const s of live) { const k = now.findIndex((r) => Math.abs(r[0] - s.lo) <= slack && Math.abs(r[1] - s.hi) <= slack); if (k >= 0) { s.last = a; now.splice(k, 1); next.push(s); } else if (a - s.last <= 1) next.push(s); else ready.push(s); }
    for (const [lo, hi] of now) next.push({ lo, hi, from: a, last: a });
    live = next;
  }
  return [...ready, ...live];
}

/** Walls drawn as two thin lines with nothing between: fill them. */
export function fillHollow(ink, W, H, mm) {
  const out = ink.slice(), px = (v) => v / mm;
  for (const horiz of [true, false]) for (const s of stretches(ink, W, H, horiz, 2, px(300), 1)) if (s.last - s.from + 1 >= px(420)) for (let a = s.from; a <= s.last; a++) for (let b = s.lo; b <= s.hi; b++) out[horiz ? a * W + b : b * W + a] = 1;
  return out;
}

/** Walls on a black and white sheet: two lines with clear paper between them. That paper is shut in on all sides and narrow
 *  everywhere, unlike a room. Two such strips side by side are the panes of a window, and one with a door swinging from its
 *  end is a doorway with its threshold drawn: both are left open. label: finds the connected parts of a mask; far: distance. */
export function sheetWalls(ink, W, H, mm, label, far) {
  const px = (v) => v / mm, paper = new Uint8Array(W * H), out = ink.slice(); for (let i = 0; i < paper.length; i++) paper[i] = ink[i] ? 0 : 1;
  const { lab, list } = label(paper, W, H), deep = new Float32Array(list.length), dist = far(ink, W, H); for (let i = 0; i < lab.length; i++) if (dist[i] > deep[lab[i]]) deep[lab[i]] = dist[i];
  const strips = list.filter((c) => c && deep[c.id] * mm > 12 && deep[c.id] * mm < 175 && Math.max(c.x1 - c.x0, c.y1 - c.y0) * mm > 40);
  for (const c of strips) { c.w = c.x1 - c.x0 + 1; c.h = c.y1 - c.y0 + 1; c.full = c.n > c.w * c.h * 0.82; c.across = c.w >= c.h; c.long = Math.max(c.w, c.h); c.thick = Math.min(c.w, c.h); }
  const bars = strips.filter((c) => c.full && c.long > c.thick * 1.6), skip = new Set();
  for (const a of bars) for (const b of bars) {
    if (a.id >= b.id || a.across !== b.across) continue; const [m, n, f, t] = a.across ? ['y0', 'y1', 'x0', 'x1'] : ['x0', 'x1', 'y0', 'y1'];
    const apart = Math.max(a[m], b[m]) - Math.min(a[n], b[n]), both = Math.min(a[t], b[t]) - Math.max(a[f], b[f]);
    if (apart > 0 && apart <= Math.max(4, px(45)) && both > Math.max(a.long, b.long) * 0.85) { skip.add(a.id); skip.add(b.id); }
  }
  const run = (c) => c.n / (2 * deep[c.id]), ring = (c) => !c.full && c.long * mm < 1000 && run(c) > 1.4 * (c.w + c.h);   // the rim of a basin runs all the way round
  const drawn = (x, y) => { x = Math.round(x); y = Math.round(y); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (ink[(y + j) * W + x + i]) return true; return false; };
  for (const c of bars) if (c.long * mm > 560 && c.long * mm < 1400 && swings(c.across ? { horiz: true, lo: c.x0, hi: c.x1, from: c.y0, last: c.y1 } : { horiz: false, lo: c.y0, hi: c.y1, from: c.x0, last: c.x1 }, drawn, W, H)) skip.add(c.id);
  const wall = new Uint8Array(list.length), left = strips.filter((c) => deep[c.id] * mm > 24 && !skip.has(c.id) && !ring(c)); for (const c of left) if (run(c) > px(900) || (!c.full && run(c) > px(500))) wall[c.id] = 1;
  // shorter pieces: the end of a wall between a corner and a door or a window. A cistern or a cupboard stands with its long side to a wall
  const thick = new Uint8Array(W * H), m = Math.max(3, Math.round(px(40))); for (let i = W + 1; i < out.length - W - 1; i++) thick[i] = wall[lab[i]] || skip.has(lab[i]) || dark(ink, i, W, Math.max(2, Math.round(px(35)))) ? 1 : 0;
  const at = (i, j) => (i |= 0, j |= 0, i > 0 && j > 0 && i < W && j < H && thick[j * W + i]);
  for (const c of left) if (!wall[c.id] && c.full && c.thick * mm < 330) {
    /** Share of this side with wall right beyond its line. */
    const side = (i, j) => { let hit = 0; for (let k = 0.1; k < 1; k += 0.1) { const x = i ? (i < 0 ? c.x0 : c.x1) : c.x0 + c.w * k, y = j ? (j < 0 ? c.y0 : c.y1) : c.y0 + c.h * k; if (at(x + i * m, y + j * m) || at(x + 2 * i * m, y + 2 * j * m)) hit++; } return hit / 9; };
    const ends = c.across ? [side(-1, 0), side(1, 0)] : [side(0, -1), side(0, 1)], flanks = c.across ? [side(0, -1), side(0, 1)] : [side(-1, 0), side(1, 0)], long = c.long > c.thick * 1.35;
    if (long ? Math.max(...flanks) < 0.6 && (c.long * mm > 480 || Math.max(...ends) > 0.5) : Math.min(...ends) > 0.5 || Math.min(...flanks) > 0.5 || (c.thick * mm < 170 && Math.max(...ends, ...flanks) > 0.5)) wall[c.id] = 1;
  }
  for (let i = 0; i < out.length; i++) if (wall[lab[i]]) out[i] = 1;
  return out;
}

/** Solid ink here, not a line: dark for r pixels every way. */
const dark = (ink, i, W, r) => { for (let k = 1; k <= r; k++) if (!ink[i - k] || !ink[i + k] || !ink[i - k * W] || !ink[i + k * W]) return false; return ink[i] === 1; };

/** A quarter circle runs from one end of this gap, or from close to it, to a door leaf standing at the other end. */
export function swings({ horiz, lo, hi, from, last }, drawn, W, H) {
  const n = hi - lo + 1, A = horiz ? H : W;
  for (const side of [-1, 1]) for (const turn of [-1, 1]) for (let k = 0.7; k <= 1.06; k += 0.03) for (const shift of [0, 0.05]) for (const face of [side < 0 ? from : last, (from + last) / 2]) {
    const r = n * k, hinge = turn > 0 ? lo + n * shift : hi - n * shift; if (face + side * r < 3 || face + side * r > A - 4) continue; let hit = 0, all = 0;
    for (let d = 12; d < 84; d += 6) { all++; const a = face + side * r * Math.sin((d * Math.PI) / 180), b = hinge + turn * r * Math.cos((d * Math.PI) / 180); if (horiz ? drawn(b, a) : drawn(a, b)) hit++; else if (all - hit > 2) break; }
    if (all - hit <= 2) return true;
  }
  return false;
}

/** Every way through a wall: { horiz, at, lo, hi, len, from, last, lines, leaf }. lines: how many lines run along it from end to end;
 *  leaf: a door is drawn in it, swinging or folding; arc: the quarter circle of a wide swinging door is drawn beside it. */
export function findWays(wall, g, W, H, mm) {
  const px = (v) => v / mm, ways = [];
  for (const horiz of [true, false]) {
    const A = horiz ? H : W, B = horiz ? W : H, da = horiz ? W : 1, db = horiz ? 1 : W, at = (a, b) => a * da + b * db, step = Math.max(2, Math.round(px(30))), slack = Math.max(2, Math.round(px(30)));
    /** A thin line passes here: darker than what lies a little to either side. */
    const thin = (a, b, along) => { const d = along ? da : db, p = at(a, b); if (a < 3 || b < 3 || a > A - 4 || b > B - 4) return false; const v = Math.min(g[p], g[p + d]), l = Math.max(g[p - d], g[p - 2 * d]), r = Math.max(g[p + 2 * d], g[p + 3 * d]); return v < 240 && Math.min(l, r) - v > 5 && Math.max(l, r) - v > 14; };
    /** How much of the stretch, as a share, a line at a covers. */
    const cover = (a, lo, hi) => { let hit = 0, n = 0; for (let t = lo + 2; t < hi - 1; t += 2) { n++; if (thin(a, t, true)) hit++; } return n ? hit / n : 0; };
    const found = stretches(wall, W, H, horiz, px(480), px(5600), slack), loose = stretches(wall, W, H, horiz, px(480), px(1200), Math.max(3, Math.round(px(60))));
    const roomy = (a, s) => { // more room on this side than in the gap itself
      if (a < 0 || a >= A) return true; const n = s.hi - s.lo + 1; let best = 0;
      for (const t of [0.5, 0.25, 0.75]) { const m = Math.round(s.lo + n * t); if (wall[at(a, m)]) continue; let lo = m, hi = m; while (lo > 0 && !wall[at(a, lo - 1)]) lo--; while (hi < B - 1 && !wall[at(a, hi + 1)]) hi++; best = Math.max(best, hi - lo + 1); }
      return best - n >= px(45);
    };
    const free = (a, s, side) => { if (a < 0 || a >= A) return true; for (let i = 1; i <= Math.max(2, px(50)); i++) { const t = side < 0 ? s.lo - i : s.hi + i; if (t < 0 || t >= B || wall[at(a, t)]) return false; } return true; };
    /** The gap is held by a wall at this end: one that runs on along it, or that it meets at a corner. The stub of wall
     *  between two doors of a passage is neither, or the passage would be cut in two there. */
    const held = (s, side, depth = 0) => {
      const mid = (s.from + s.last) >> 1; let t = side < 0 ? s.lo - 1 : s.hi + 1, n = 0; for (let i = 0; i <= slack && t >= 0 && t < B && !wall[at(mid, t)]; i++) t += side;
      for (; t >= 0 && t < B && wall[at(mid, t)]; t += side, n++) { if (n > px(260)) return true; let lo = mid, hi = mid; while (lo > 0 && wall[at(lo - 1, t)]) lo--; while (hi < A - 1 && wall[at(hi + 1, t)]) hi++; if (s.from - lo > px(280) || hi - s.last > px(280)) return true; }
      if (depth < 4 && n) for (let k = 0, u = t; k <= px(500) && u >= 0 && u < B; k++, u += side) if (wall[at(mid, u)]) return held({ ...s, lo: side < 0 ? u + 1 : s.lo, hi: side < 0 ? s.hi : u - 1 }, side, depth + 1);   // a cupboard set into the wall right beside the doorway
      const beyond = depth < 4 && found.find((o) => o !== s && o.from <= mid && o.last >= mid && Math.abs((side < 0 ? o.hi : o.lo) - t) <= 2); return !!beyond && held(beyond, side, depth + 1);
    };
    /** A door leaf at right angles to the gap, at one of its ends, or the two halves of a folding door. */
    const leaf = (s, from, last) => {
      const n = s.hi - s.lo + 1; if (n * mm > 1500) return false; const reach = Math.round(px(110));
      for (const side of [-1, 1]) {
        const face = side < 0 ? from : last;
        for (const end of [s.lo, s.hi]) for (let o = -reach; o <= reach; o++) { let hit = 0, all = 0; for (let k = 3; k < n * 0.7; k += 2) { all++; if (thin(face + side * k, end + o, false)) hit++; } if (all && hit / all > 0.55) return true; }
        for (const tall of [0.36, 0.42, 0.5]) { let hit = 0, all = 0; for (let k = 0.12; k < 0.9; k += 2 / n) { const h = (k < 0.5 ? k : 1 - k) * 2 * tall * n; all++; for (const e of [0, -1, 1, -2, 2]) if (thin(Math.round(face + side * (h + e)), Math.round(s.lo + k * n), true) || thin(Math.round(face + side * (h + e)), Math.round(s.lo + k * n), false)) { hit++; break; } } if (all && hit / all > 0.75) return true; }
      }
      return false;
    };
    /** A swinging door across a passage with no wall ends beside it: its leaf along one wall and a quarter circle to the other. */
    const swing = (s) => {
      const n = s.hi - s.lo + 1, any = (a, b) => thin(Math.round(a), Math.round(b), true) || thin(Math.round(a), Math.round(b), false);
      for (let a = s.from; a <= s.last; a++) for (const side of [-1, 1]) for (const turn of [-1, 1]) for (let r = Math.ceil(n * 0.82); r <= n; r++) for (const off of r === n ? [0] : [n - r, (n - r) / 2]) {
        const hinge = turn > 0 ? s.lo + off : s.hi - off; let hit = 0, all = 0;
        for (let d = 8; d < 86; d += 6) { all++; if (any(a + side * r * Math.sin((d * Math.PI) / 180), hinge + turn * r * Math.cos((d * Math.PI) / 180))) hit++; else if (all - hit > 3) break; }
        if (all - hit > 3) continue; let on = 0, of = 0; for (let k = 3; k < r - 2; k += 2) { of++; if (thin(a + side * k, Math.round(hinge), false) || thin(a + side * k, Math.round(hinge) - 1, false)) on++; } if (on / of > 0.7) return a;
      }
      return -1;
    };
    const add = (s, from, last, lines) => ways.push({ horiz, at: (from + last) / 2, lo: s.lo, hi: s.hi, len: s.hi - s.lo + 1, from, last, lines, leaf: leaf(s, from, last), arc: s.hi - s.lo > px(700) && s.hi - s.lo < px(1650) && swings({ horiz, lo: s.lo, hi: s.hi, from, last }, (x, y) => { const a = Math.round(horiz ? y : x), b = Math.round(horiz ? x : y); return thin(a, b, true) || thin(a, b, false); }, W, H) });
    for (const s of found) {
      const deep = (s.last - s.from + 1) * mm, len = (s.hi - s.lo + 1) * mm; if (deep < 40) continue;
      const ends = [-1, 1].filter((side) => free(s.from - step, s, side) && free(s.last + step, s, side));
      const pinch = deep <= 560 && ends.length > 0 && roomy(s.from - step, s) && roomy(s.last + step, s) && held(s, -1) && held(s, 1);
      // lines from wall to wall, gathered into bundles no deeper than a wall
      const rows = []; for (let a = s.from; a <= s.last; a++) { const c = cover(a, s.lo, s.hi); if (c > 0.3) rows.push([a, c]); }
      const lines = []; for (const [a, c] of rows) { const l = lines[lines.length - 1]; if (l && a - l.a1 <= 1) { l.a1 = a; l.c = Math.max(l.c, c); } else lines.push({ a0: a, a1: a, c }); }
      const full = lines.filter((l) => l.c > 0.8);
      if (pinch) { add(s, s.from, s.last, full.length); if (len > 1750 && !full.length && !lines.some((l) => l.c > 0.45)) ways[ways.length - 1].bare = true; continue; }   // a wide opening with nothing drawn in it may be one room

      const before = ways.length;
      for (let i = 0; i < full.length;) {
        let j = i; while (j + 1 < full.length && (full[j + 1].a0 - full[i].a0) * mm < 330) j++;
        const near = lines.some((l) => l !== full[i] && l.c > 0.33 && Math.abs(l.a0 - full[i].a0) * mm > 35 && Math.abs(l.a0 - full[i].a0) * mm < 130);
        if (j > i || (near && len < 3300)) add(s, full[i].a0, Math.max(full[j].a1, full[i].a0 + 1), j - i + 1); i = j + 1;
      }
      if (ways.length === before && len > 620 && len < 1150 && deep > len * 0.3) { const a = swing(s); if (a >= 0) { add(s, Math.max(s.from, a - 2), Math.min(s.last, a + 2), 0); ways[ways.length - 1].leaf = true; } }
    }
    // a doorway with a stepped frame is a little wider on one side: looked for once more, only where nothing was found
    const mine = ways.filter((w) => w.horiz === horiz);
    for (const s of loose) {
      const deep = (s.last - s.from + 1) * mm; if (deep < 150 || deep > 560 || mine.some((w) => w.from <= s.last + 2 && w.last >= s.from - 2 && w.lo <= s.hi && w.hi >= s.lo)) continue;
      if ([-1, 1].some((side) => free(s.from - step, s, side) && free(s.last + step, s, side)) && roomy(s.from - step, s) && roomy(s.last + step, s) && held(s, -1) && held(s, 1)) add(s, s.from, s.last, 0);
    }
  }
  return ways;
}

export function closeWays(wall, ways, W) {
  const out = wall.slice(); for (const s of ways) for (let a = s.from; a <= s.last; a++) for (let b = s.lo; b <= s.hi; b++) out[s.horiz ? a * W + b : b * W + a] = 1; return out;
}
