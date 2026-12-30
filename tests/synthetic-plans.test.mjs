// 28 Dec 2026: invented HDB plans with known answers test the rules that read a floor plan.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { closeWays, findWays, swings } from '../journey/instant/doorways.js';
import { factsOf, settle } from '../journey/instant/names.js';
import { makeFlat, TYPES } from '../scripts/synthetic/make.mjs';
import { STYLES } from '../scripts/synthetic/draw.mjs';
import { sample, trial } from '../scripts/synthetic/score.mjs';

const overlap = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;

test('invented flats make sense: right size, no rooms on top of each other, every room can be reached', () => {
  for (const type of Object.keys(TYPES)) for (let seed = 1; seed <= 12; seed++) {
    const f = makeFlat(seed, type), all = f.rooms.flatMap((r) => r.rects.map((q) => [r.id, q])), met = new Set(['out']);
    assert.match(f.note, /Not an HDB plan/); assert.ok(f.sqm > 30 && f.sqm < 160, `${type} ${f.sqm}`);
    for (const [i, a] of all) for (const [j, b] of all) if (i < j) assert.ok(!overlap(a, b), `${type} ${seed}: ${i} on ${j}`);
    for (let more = true; more;) { more = false; for (const o of f.openings) if (met.has(o.a) !== met.has(o.b)) { met.add(o.a).add(o.b); more = true; } }
    for (const r of f.rooms) assert.ok(met.has(r.id), `${type} ${seed}: no way to the ${r.kind}`);
  }
});

test('the same number always gives the same plan', () => { const a = sample(7), b = sample(7); assert.deepEqual(a.flat, b.flat); assert.deepEqual(a.pic.rgba, b.pic.rgba); assert.equal(STYLES.length, 5); });

test('a doorway is found and closed, a passage without one is left open', () => {
  const W = 300, H = 200, wall = new Uint8Array(W * H), g = new Uint8Array(W * H).fill(255), box = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { wall[y * W + x] = 1; g[y * W + x] = 0; } };
  box(0, 0, 300, 8); box(0, 192, 300, 200); box(0, 0, 8, 200); box(292, 0, 300, 200); box(146, 0, 154, 60); box(146, 100, 154, 200);   // two rooms, a 40 px gap between them at 20 mm a pixel
  const ways = findWays(wall, g, W, H, 20); assert.equal(ways.length, 1); assert.ok(!ways[0].horiz && Math.abs(ways[0].len - 40) <= 1);
  const shut = closeWays(wall, ways, W); for (let y = 60; y < 100; y++) assert.equal(shut[y * W + 150], 1);
});

test('names are chosen together, so a home has one kitchen and its yard behind it', () => {
  for (const type of ['2-room', '4-room', '5-room']) for (let seed = 1; seed <= 6; seed++) {
    const f = makeFlat(seed, type); for (const r of f.rooms) { r.area = r.rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6; r.thick = r.kind === 'shelter' ? 0.9 : 0.4; }
    const { kinds } = settle(factsOf(f), null), beds = (k) => k === 'main' || k === 'bedroom'; f.rooms.forEach((r, i) => { if (!beds(r.kind)) assert.equal(kinds[i], r.kind, `${type} ${seed}`); else assert.ok(beds(kinds[i]), `${type} ${seed}: ${r.kind} read as ${kinds[i]}`); });
  }
});

test('the reader still reads invented brochure plans', () => {
  // numbers of the first plans in the clean brochure style; a change that breaks the reader breaks most of them
  const marks = [0, 1, 3, 48].map((n) => trial(n)); const sum = (k) => marks.reduce((t, r) => t + r[k], 0);
  assert.ok(sum('found') >= sum('rooms') * 0.95, `found ${sum('found')} of ${sum('rooms')}`); assert.ok(sum('named') >= sum('rooms') * 0.9, `named ${sum('named')} of ${sum('rooms')}`);
});

test('a door swing is told from a plain gap', () => {
  const W = 200, H = 200, ink = new Uint8Array(W * H), put = (x, y) => { ink[Math.round(y) * W + Math.round(x)] = 1; }, gap = { horiz: true, lo: 60, hi: 110, from: 100, last: 108 };
  const drawn = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (ink[(Math.round(y) + j) * W + Math.round(x) + i]) return true; return false; };
  assert.equal(swings(gap, drawn, W, H), false); for (let d = 0; d <= 90; d++) put(60 + 50 * Math.cos((d * Math.PI) / 180), 100 - 50 * Math.sin((d * Math.PI) / 180)); assert.equal(swings(gap, drawn, W, H), true);
});

test('black and white sheets and older flats are read too', () => {
  // sheet: walls drawn as two lines. resale 3-room: the main door stands beside a window, both bathrooms open to the kitchen
  const sheets = [21, 65, 68].map((n) => trial(n)), resale = [6, 33, 60].map((n) => trial(n)), part = (l, a, b) => l.reduce((t, r) => t + Number(r[a]), 0) / l.reduce((t, r) => t + r[b], 0);
  assert.ok(part(sheets, 'found', 'rooms') >= 0.85, 'rooms on sheets'); assert.ok(part(resale, 'named', 'rooms') >= 0.9, 'names in resale flats'); assert.ok(resale.filter((r) => r.front).length >= 2, 'main door of resale flats');
});
test('the whole plan is found on the page in every drawing style, grey walls and black and white sheets too', async () => {
  const { findPlans } = await import('../journey/instant/read-plan.js'); let whole = 0; const count = 15;
  for (let n = 300; n < 345; n += 3) { // three flats in each of the five styles
    const { flat, pic } = sample(n), all = flat.rooms.flatMap((r) => r.rects), at = (v, k) => v / pic.mmPerPx + pic.origin[k], t = [at(Math.min(...all.map((q) => q[0])), 0), at(Math.min(...all.map((q) => q[1])), 1), at(Math.max(...all.map((q) => q[2])), 0), at(Math.max(...all.map((q) => q[3])), 1)], [b] = findPlans(pic.rgba, pic.W, pic.H, { hard: 'grow' });
    if (b && b.x <= t[0] + 8 && b.y <= t[1] + 8 && b.x + b.w >= t[2] - 8 && b.y + b.h >= t[3] - 8) whole++;
  }
  assert.ok(whole >= 13, `${whole} of ${count} plans found whole`);
});
