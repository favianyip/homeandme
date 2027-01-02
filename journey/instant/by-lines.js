// Home & Me instant design: reads a sheet with printed names by its lines. On such a sheet one thin line on the floor can be all that
// parts an open kitchen from the living room, and a wall may be no more than two thin lines. So every long straight line is a border,
// every door is shut along its swing, and the floor left between them is joined up again by the printed names: a part with a name is a
// room, and a part without one belongs to the room it is open to.
import { stretches } from './doorways.js';
import { secondLeaf, twins } from './by-words.js';
import { distanceTo, pieces } from './read-plan.js';

/** Every straight line on the sheet that can be a border, and the short line that caps the end of a wall drawn with two. Words are left
 *  out: their strokes are short and stand apart. */
function straightLines(ink, W, H, mm) {
  const out = new Uint8Array(W * H), { lab, list } = pieces(ink, W, H), big = list.map((c) => !!c && Math.max(c.x1 - c.x0, c.y1 - c.y0) * mm > 600), skip = 3, caps = [];
  for (const [A, B, da, db] of [[H, W, W, 1], [W, H, 1, W]]) for (let a = 1; a < A - 1; a++) for (let from = -1, last = -1, b = 0; b <= B; b++) {
    const p = a * da + b * db; if (b < B && ink[p]) { if (from < 0) from = b; last = b; continue; } if (from < 0 || (b < B && b - last < skip)) continue;
    const long = (last - from) * mm, whole = big[lab[a * da + from * db]], run = [a * da + from * db, a * da + last * db, db, da]; if (long > (whole ? 130 : 330)) for (let i = run[0]; i <= run[1]; i += db) out[i] = 1; else if (whole && long > 35) caps.push(run);
    from = -1;
  }
  const long = out.slice(), meets = (p, along, across) => [-1, 0, 1].some((i) => [-2, -1, 1, 2].filter((j) => long[p + i * along + j * across]).length > 1);
  for (const [p, q, along, across] of caps) if (meets(p, along, across) && meets(q, along, across)) for (let i = p; i <= q; i += along) out[i] = 1;
  return out;
}

/** Gaps as wide as a doorway between two walls. At one end at least a wall stops: solid, or its two lines capped. The other end may
 *  be the side of a wall that runs past. */
function wallGaps(line, W, H, mm) {
  const px = (v) => v / mm, out = [], slack = Math.max(1, Math.round(px(25)));
  for (const horiz of [true, false]) for (const s of stretches(line, W, H, horiz, px(480), px(1350), slack)) {
    const deep = (s.last - s.from + 1) * mm; if (deep < 40 || deep > 330) continue;
    const at = (t, a) => (t < 1 || a < 1 || t > (horiz ? W : H) - 2 || a > (horiz ? H : W) - 2 ? 0 : line[horiz ? a * W + t : t * W + a]), along = (t, side, a) => { let n = 0, hit = 0; for (let k = 1; k <= px(170); k++) { n++; if ([-1, 0, 1].some((o) => at(t + side * k, a + o))) hit++; } return hit > n * 0.8; };
    const stops = (t, side) => along(t, side, (s.from + s.last) >> 1) || (along(t, side, s.from) && along(t, side, s.last)), passes = (t) => { let n = 0, hit = 0; for (let a = s.from - px(220); a <= s.last + px(220); a++) { n++; if ([-1, 0, 1].some((o) => at(t + o, Math.round(a)))) hit++; } return hit > n * 0.85; };
    const ends = [stops(s.lo - 1, -1), stops(s.hi + 1, 1)]; if (ends.some(Boolean) && (ends[0] || passes(s.lo - 1)) && (ends[1] || passes(s.hi + 1))) out.push({ ...s, horiz });
  }
  return out;
}

/** The rooms on a sheet by its lines, in the same form as the other readings, or null. g: the picture without its measuring lines.
 *  swings: the doors drawn on it. marks: the printed names, in pixels from M. */
export function roomsByLines(g, swings, W, H, M, mm, sqm, marks) {
  const ink = new Uint8Array(W * H); for (let i = 0; i < ink.length; i++) ink[i] = g[i] < 190 ? 1 : 0;
  const line = straightLines(ink, W, H, mm), shut = line.slice(), door = new Uint8Array(W * H), px = (v) => Math.round(v / mm);
  // one swing fits two walls that meet at its hinge: the doorway has wall at both ends, the open leaf only at its hinge. Else it is where fewer lines are drawn, for a wall has two and the leaf is a third. Solid wall is no doorway
  const crossed = (s) => {
    let n = 0; const on = (t, a) => (a > 0 && a < (s.horiz ? H : W) ? ink[s.horiz ? a * W + t : t * W + a] : 0), wide = Math.max(1, px(35));
    for (let k = 0.2; k < 0.85; k += 0.1) for (let o = -px(220), was = 0, run = 0; o <= px(220); o++) { const t = s.t + Math.round(s.turn * s.r * k), a = s.a + o, now = on(t, a); if (now && !was) n++; run = now && on(t - wide, a) && on(t + wide, a) ? run + 1 : 0; if (run === Math.max(5, px(130))) n += 9; was = now; }   // the arrow of a step is no wall
    return n;
  };
  // a shut door lands on a wall; a basin or a pan drawn like a quarter circle does not
  const lands = (s) => [[s.t, -s.turn], [s.t + s.turn * s.r, s.turn]].every(([t0, way]) => {
    const on = (t, a) => line[s.horiz ? a * W + t : t * W + a], n = px(110), far = px(200), full = (from, to, at) => { let hit = 0; for (let k = from; k <= to; k++) if (at(k)) hit++; return hit > (to - from + 1) * 0.7; };
    for (let i = -n; i <= n; i++) if (full(-far, far, (k) => on(t0 + i, s.a + k)) || full(0, far, (k) => on(t0 + way * (k + 1), s.a + i))) return true; return false;
  });
  const wrong = new Set(swings.filter((s) => swings.some((o) => twins(s, o) && (lands(o) === lands(s) ? crossed(o) < crossed(s) : lands(o))))), doors = swings.filter((s) => s.r * mm > 560 && s.r * mm < 1080 && !wrong.has(s) && (s.sure > 0.9 || lands(s)));
  for (const s of doors) {
    const lo = Math.min(s.t, s.t + s.turn * s.r) - px(110), hi = Math.max(s.t, s.t + s.turn * s.r) + px(110);
    // the leaf is often drawn just off the wall: at both ends the line goes a little way across it
    const reach = px(60); for (let b = lo; b <= hi; b++) for (let o = b === lo || b === hi ? -reach : 0; o <= (b === lo || b === hi ? reach : 1); o++) { const p = s.horiz ? (s.a + o) * W + b : b * W + s.a + o; if (!shut[p]) { shut[p] = 1; door[p] = 2; } }
  }
  const ends = wallGaps(line, W, H, mm), swung = (s) => swings.some((o) => o.horiz === s.horiz && Math.abs(o.a - (s.from + s.last) / 2) < px(300) && Math.abs(o.t + (o.turn * o.r) / 2 - (s.lo + s.hi) / 2) < o.r / 2); for (const s of ends) { const kind = swung(s) ? 2 : 1; for (let b = s.lo - px(60); b <= s.hi + px(60); b++) for (const a of [s.from + s.last >> 1, (s.from + s.last >> 1) + 1]) { const p = s.horiz ? a * W + b : b * W + a; if (!shut[p]) { shut[p] = 1; door[p] = kind; } } }
  const free = new Uint8Array(W * H); for (let i = 0; i < free.length; i++) free[i] = shut[i] ? 0 : 1;
  const { lab, list } = pieces(free, W, H), name = list.map(() => []), air = new Set(), root = list.map((_, i) => i), top = (l) => { while (root[l] !== l) l = root[l]; return l; };
  // the floor under a name: the letters themselves may shut in a little of it
  const under = (m) => { const met = new Map(), x = Math.round(m.x + M), y = Math.round(m.y + M), r = px(200); for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) { const l = lab[(y + j) * W + x + i]; if (l) met.set(l, (met.get(l) || 0) + 1); } return [...met].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const outer = (l) => { const c = list[l]; return !c.x0 || !c.y0 || c.x1 === W - 1 || c.y1 === H - 1; };
  for (const m of marks) { const l = under(m); if (!l || outer(l)) continue; if (m.kind === 'air') air.add(l); else name[l].push(m); }
  for (const l of air) if (name[l].length) air.delete(l);
  // how long each two parts lie side by side: across one thin line, across a door that swings there, or across a gap with no swing seen
  const thick = Math.max(3, px(60)), sides = list.map(() => new Map());
  for (const [A, B, da, db] of [[H, W, W, 1], [W, H, 1, W]]) for (let a = 0; a < A; a++) for (let b = 1, p = a * da + db; b < B; b++, p += db) {
    if (lab[p] || !lab[p - db]) continue; let k = b, way = 0; while (k < B && !lab[a * da + k * db]) { way = Math.max(way, door[a * da + k * db]); k++; } if (k === B) break;
    const u = lab[p - db], v = lab[a * da + k * db]; if (u !== v && k - b <= thick) for (const [s, t] of [[u, v], [v, u]]) { const e = sides[s].get(t) || [0, 0, 0]; e[way]++; sides[s].set(t, e); } b = k - 1; p = a * da + b * db;
  }
  const size = list.map((c) => (c ? c.n * mm * mm / 1e6 : 0)), dead = (l) => outer(l) || air.has(l);
  const join = (u, v) => { root[u] = v; size[v] += size[u]; name[v].push(...name[u]); for (const [t, e] of sides[u]) { if (t === v) continue; const now = sides[v].get(t) || [0, 0, 0]; e.forEach((n, i) => { now[i] += n; }); sides[v].set(t, now); sides[t].set(v, now); sides[t].delete(u); } sides[v].delete(u); };
  // the paper inside a wall, a window or a frame is a narrow strip; it is floor only where most of its rim lies in one room, and no
  // floor joins it
  const far = distanceTo(shut, W, H), deep = new Float32Array(list.length); for (let i = 0; i < lab.length; i++) if (far[i] > deep[lab[i]]) deep[lab[i]] = far[i];
  const halls = new Set(), strip = (l) => deep[l] * mm < 165, parts = () => list.filter((c) => c && top(c.id) === c.id && !dead(c.id) && !name[c.id].length && !halls.has(c.id)).sort((a, b) => size[a.id] - size[b.id]);
  for (let go = true, later = []; go; later = []) {
    go = false;
    for (const { id: u } of parts()) {
      const all = (e) => e[0] + e[1] + e[2], near = [...sides[u]].filter(([v]) => !dead(v) && (strip(u) || name[v].length || !strip(v))), edge = [...sides[u]].reduce((n, [v, e]) => n + (dead(v) ? all(e) * mm : 0), 0), most = (list, n) => list.sort(([, a], [, b]) => n(b) - n(a))[0], rim = [...sides[u].values()].reduce((n, e) => n + all(e), 0);
      // floor as big as a passage runs on through an open gap into the living room or into more of the passage, and through a door into a room
      const on = size[u] > 0.8 && most(near.filter(([v, e]) => e[1] * mm > 450 && (!name[v].length || name[v].some((m) => m.kind === 'living'))), (e) => e[1]), ways = near.filter(([, e]) => (e[1] + e[2]) * mm > 450);
      // one half of a bathroom or a yard, behind the line of its shower or its step: never a passage, which leads to three rooms or more
      const half = ways.length < 3 && most(near.filter(([v, e]) => all(e) * mm > 1100 && name[v].some((m) => !['living', 'kitchen', 'balcony'].includes(m.kind))), all);
      if (!on && !half && size[u] > 1 && ways.length > 2) { later.push(u); continue; }
      // paper between the flat and a measuring line beside it
      if (edge > rim * mm * 0.3 && !ways.length) continue;
      const [v, e] = half || on || most(near.filter(([, e]) => (e[0] + e[1]) * mm > 400), (e) => e[0] + e[1]) || most(near, all) || []; if (!v || all(e) * mm < (size[u] < 0.3 ? 40 : 400) || (strip(u) && (edge > 400 || (all(e) < rim * 0.7 && e[1] + e[2] < rim * 0.25)))) continue;
      join(u, v); go = true; break;
    }
    // a name with hardly any floor: a pan, a screen or a word cut its room in pieces
    if (!go) for (const c of list) { const l = c && c.id; if (!l || top(l) !== l || dead(l) || !name[l].length || size[l] > 1.4) continue; const more = [...sides[l]].map(([v, e]) => [v, e[0] + e[1] + e[2]]).filter(([v, n]) => !dead(v) && !name[v].length && !later.includes(v) && deep[v] * mm > 120 && n * mm > 300).sort((a, b) => b[1] - a[1])[0]; if (more) { join(more[0], l); go = true; break; } }
    if (!go) for (const u of later) halls.add(u);
  }
  const rooms = new Int32Array(W * H), count = new Map(), beyond = new Uint8Array(W * H);
  const keep = (l) => l && (name[l].length || halls.has(l)) && !dead(l); for (let i = 0; i < rooms.length; i++) { const l = top(lab[i]); if (keep(l)) { rooms[i] = l; count.set(l, (count.get(l) || 0) + 1); } else if (l) beyond[i] = 1; }
  if (count.size < 2) return null;
  // floor under a line that had the same room on both sides
  for (const [A, B, da, db] of [[H, W, W, 1], [W, H, 1, W]]) for (let a = 0; a < A; a++) for (let b = 1, last = 0, at = 0; b < B; b++) { const l = rooms[a * da + b * db]; if (!l) continue; if (l === last && b - at > 1 && b - at <= thick + 1) for (let t = at + 1; t < b; t++) { const p = a * da + t * db; if (!rooms[p]) { rooms[p] = l; count.set(l, count.get(l) + 1); } } last = l; at = b; }
  const gaps = [], kind = (l) => (halls.has(l) ? 'hall' : name[l][0].kind), at = (horiz, t, a) => rooms[horiz ? a * W + t : t * W + a];
  // a door leads from the floor on one side of its shut leaf to the floor on the other side
  const beside = (s, side) => { for (const k of [0.5, 0.35, 0.65]) for (let o = 2; o < px(420); o++) { const a = s.a + side * o, l = a > 0 && a < (s.horiz ? H : W) && at(s.horiz, s.t + Math.round(s.turn * s.r * k), a); if (l) return l; } return 0; };
  for (const s of doors) {
    const a = beside(s, -1), b = beside(s, 1), mid = s.t + (s.turn * s.r) / 2; if (!a || !b || a === b || crossed(s) > 27 || gaps.some((q) => q.horiz === s.horiz && Math.abs(q.at - s.a) < px(450) && Math.abs((q.lo + q.hi) / 2 - mid) < s.r)) continue;
    gaps.push({ a, b, horiz: s.horiz, at: s.a, lo: Math.min(s.t, s.t + s.turn * s.r), hi: Math.max(s.t, s.t + s.turn * s.r), len: s.r, leaf: true, swings: true });
  }
  // a bedroom or a bathroom with a door that swings has no second way in through a bare gap, but for the door of its own bathroom; and
  // two lines right across a gap are the two faces of a wall
  const doored = (l) => gaps.some((g) => g.swings && (g.a === l || g.b === l)), extra = (a, b) => [[a, b], [b, a]].some(([l, o]) => ['main', 'bedroom', 'bath'].includes(kind(l)) && doored(l) && (kind(o) !== 'bath' || doored(o)));
  for (const s of ends) { const q = { horiz: s.horiz, a: Math.round((s.from + s.last) / 2), t: s.lo, turn: 1, r: s.hi - s.lo }, a = beside(q, -1), b = beside(q, 1); if (a && b && a !== b && (swung(s) || (!extra(a, b) && crossed(q) < 14)) && !gaps.some((g) => g.horiz === s.horiz && Math.abs(g.at - q.a) < px(300) && g.lo < s.hi && g.hi > s.lo)) gaps.push({ a, b, horiz: s.horiz, at: q.a, lo: s.lo, hi: s.hi, len: q.r, leaf: true, bare: !swung(s) }); }
  // the main door, where no gate shows it: the widest leaf with the living room, a hall or a balcony on one side and open air on the
  // other, past the depth of the wall
  const open = (s, side) => { const mid = s.t + Math.round(s.turn * s.r / 2); for (let o = px(330); o < px(800); o++) if (at(s.horiz, mid, s.a + side * o)) return false; return true; }, entry = [];
  for (const s of swings) if (s.r * mm > 700 && s.r * mm < 1080) for (const side of [-1, 1]) {
    const l = beside(s, side); if (!l || !['living', 'hall', 'balcony'].includes(kind(l)) || !open(s, -side)) continue;
    const len = s.r + secondLeaf(s, mm), end = s.t + s.turn * len; entry.push({ a: 0, b: l, horiz: s.horiz, at: s.a, lo: Math.min(s.t, end), hi: Math.max(s.t, end), len, leaf: true });
  }
  if (entry.length) gaps.push(entry.sort((a, b) => b.len - a.len)[0]);
  // one thin line between two rooms people walk through is the edge of an open kitchen or a change of floor, not a wall
  const walked = ['living', 'kitchen', 'hall'];
  for (const horiz of [true, false]) for (let a = 1; a < (horiz ? H : W) - thick - 1; a++) for (let t = 0, from = -1, u = 0, v = 0; t < (horiz ? W : H); t++) {
    const l = at(horiz, t, a), step = horiz ? W : 1, p = horiz ? a * W + t : t * W + a; let k = 1; if (l && !rooms[p + step]) { while (k <= thick && !rooms[p + k * step]) k++; } let lines = 0; if (k > 1 && k <= thick) for (let i = 1; i < k; i++) if (ink[p + i * step] && !ink[p + (i - 1) * step]) lines++; const o = l && lines === 1 ? rooms[p + k * step] : 0, edge = o && o !== l;
    if (from >= 0 && (!edge || l !== u || o !== v)) { if (t - from >= px(700) && walked.includes(kind(u)) && walked.includes(kind(v))) gaps.push({ a: u, b: v, horiz, at: a + 1, lo: from, hi: t - 1, len: t - from }); from = -1; } if (edge && from < 0) { from = t; u = l; v = o; }
  }
  const wall = new Uint8Array(W * H); for (let i = 0; i < wall.length; i++) wall[i] = ink[i] && !rooms[i] ? 1 : 0;
  return { way: 'names', bonus: 4, mm, sqm, W, H, wall, seal: { wall: shut, sealed: new Uint8Array(W * H) }, cut: { rooms, labels: list.length, count, wall: shut, beyond }, windows: 0, kinds: new Map([...count.keys()].map((l) => [l, kind(l)])), ids: new Set(count.keys()), rooms: [...count].map(([id, n]) => ({ id, area: n * mm * mm })), gaps, ways: true };
}
