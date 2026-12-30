// Home & Me synthetic HDB plans, part 3: marks the plan reader against flats whose answers are known.
import { readPlan } from '../../journey/instant/read-plan.js';
import { makeFlat, TYPES } from './make.mjs';
import { drawFlat, STYLES } from './draw.mjs';

const area = (rects) => rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0);
const shared = (A, B) => A.reduce((t, a) => t + B.reduce((s, b) => s + Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), 0), 0);
/** Names that mean the same for the customer: a passage is part of the living room, the only bedroom is the main one. */
const same = (truth, read, only) => truth === read || (only && [truth, read].every((k) => k === 'main' || k === 'bedroom')) || (truth === 'living' && read === 'hall');

/** Which flat and which drawing belong to a number: every type meets every style. */
export function sample(n) { const types = Object.keys(TYPES), i = n % (types.length * STYLES.length), type = types[i % types.length], style = STYLES[Math.floor(i / types.length)]; const flat = makeFlat(n + 1, type); return { flat, style, pic: drawFlat(flat, style, n + 1) }; }

/** Compare a reading with the true flat. Everything is brought to the true scale through the picture. */
export function mark(flat, pic, read) {
  const res = { rooms: flat.rooms.length, found: 0, named: 0, extra: 0, front: false, doors: 0, doorsFound: 0, windows: 0, windowsFound: 0, scale: 0, right: false, notes: [] };
  if (!read.ok) { res.notes.push('not read'); res.doors = flat.openings.length; res.windows = flat.windows.length; return res; }
  const k = pic.mmPerPx / read.mmPerPx, back = (q) => [(q[0] / read.mmPerPx - pic.origin[0]) * pic.mmPerPx, (q[1] / read.mmPerPx - pic.origin[1]) * pic.mmPerPx, (q[2] / read.mmPerPx - pic.origin[0]) * pic.mmPerPx, (q[3] / read.mmPerPx - pic.origin[1]) * pic.mmPerPx]; res.scale = 1 / k;
  const got = read.rooms.map((r) => ({ ...r, rects: r.rects.map(back) })), only = flat.rooms.filter((r) => r.kind === 'main' || r.kind === 'bedroom').length === 1, pair = new Map(), used = new Set();
  for (const t of flat.rooms) {
    // a passage read as a room of its own is right too: floors named hall count towards the living room
    const best = got.map((g) => ({ g, in: shared(t.rects, g.rects) })).sort((a, b) => b.in - a.in)[0]; if (!best) continue;
    let cover = best.in, size = area(best.g.rects); if (t.kind === 'living') for (const g of got) if (g !== best.g && (g.kind === 'hall' || g.kind === 'study')) { const s = shared(t.rects, g.rects); if (s > area(g.rects) * 0.6) { cover += s; size += area(g.rects); used.add(g.id); pair.set('+' + g.id, t.id); } }
    const both = cover / (area(t.rects) + size - cover); if (both < 0.6) { res.notes.push(`${t.kind} not found`); continue; }
    res.found++; used.add(best.g.id); pair.set('+' + best.g.id, t.id); if (same(t.kind, best.g.kind, only)) res.named++; else res.notes.push(`${t.kind} read as ${best.g.kind}`);
  }
  for (const g of got) if (!used.has(g.id) && area(g.rects) > 1.2e6 && !flat.rooms.some((t) => shared(t.rects, g.rects) > area(g.rects) * 0.5 && ![...pair.values()].includes(t.id))) { res.extra++; res.notes.push(`${g.kind} made up`); }
  const link = (a, b) => [a, b].sort().join('|'), ways = new Set(read.openings.map((o) => link(o.a === 'out' ? 'out' : pair.get('+' + o.a), o.b === 'out' ? 'out' : pair.get('+' + o.b))));
  for (const o of flat.openings) { res.doors++; if (ways.has(link(o.a, o.b))) res.doorsFound++; else res.notes.push(`no way ${[o.a, o.b].map((i) => (i === 'out' ? 'in' : flat.rooms.find((r) => r.id === i).kind)).join('-')}`); }
  const outs = read.openings.filter((o) => o.a === 'out' || o.b === 'out'), lived = flat.rooms.find((r) => r.kind === 'living').id; res.front = outs.length > 0 && outs.every((o) => pair.get('+' + (o.a === 'out' ? o.b : o.a)) === lived);
  const panes = read.windows.map((w) => { const q = back(w.dir === 'x' ? [w.from, w.at, w.to, w.at] : [w.at, w.from, w.at, w.to]); return { room: pair.get('+' + w.room), dir: w.dir, at: w.dir === 'x' ? q[1] : q[0], from: w.dir === 'x' ? q[0] : q[1], to: w.dir === 'x' ? q[2] : q[3] }; });
  for (const w of flat.windows) { res.windows++; if (panes.some((p) => p.room === w.room && p.dir === w.dir && Math.abs(p.at - w.at) < 350 && Math.min(p.to, w.to) - Math.max(p.from, w.from) > (w.to - w.from) * 0.5)) res.windowsFound++; else res.notes.push(`no window ${flat.rooms.find((r) => r.id === w.room).kind}`); }
  res.right = res.found === res.rooms && res.named === res.rooms && !res.extra && res.front && res.doorsFound === res.doors;
  return res;
}

/** Read sample n and mark it. words: hand over the printed names, as a PDF does. */
export function trial(n, words = false, reader = readPlan) { const { flat, style, pic } = sample(n), t = Date.now(), read = reader(pic.rgba, pic.W, pic.H, { sqm: flat.sqm, words: words ? pic.words : [] }); return { n, type: flat.type, style, ms: Date.now() - t, ...mark(flat, pic, read) }; }
