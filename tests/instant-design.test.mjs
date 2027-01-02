// 25 Dec 2026: the instant design page. A floor plan becomes a furnished 3D flat on the customer's own device.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

import { distanceTo, edgesOf, findPlans, pieces, readPlan, within } from '../journey/instant/read-plan.js';
import { buildWalls, furnish, rectOf, viewpoints } from '../journey/instant/layout.js';
import { cutRoom, joinRooms, removeRoom, resize, setKind } from '../journey/instant/edit.js';
import { confirmed, MOST } from '../journey/instant/confirmed.js';
import { LOOKS } from '../journey/instant/looks.js';
import { sampleFlat } from '../journey/instant/sample.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const OWN = readdirSync(new URL('../journey/instant/', import.meta.url)).filter((f) => f.endsWith('.js'));
const site = { window: {} }; site.window.window = site.window; vm.runInNewContext(read('journey/products.js'), { window: site.window, document: undefined });
const J = site.window.HNM_JOURNEY;

/** Draw the sample flat as a plain black and white plan: solid walls, door gaps, thin window lines. */
function drawPlan(flat, mm = 11) {
  const W = 1000, H = 900, M = 30, rgba = new Uint8ClampedArray(W * H * 4).fill(255), box = (q, v) => { for (let y = Math.round(q[1] / mm) + M; y < Math.round(q[3] / mm) + M; y++) for (let x = Math.round(q[0] / mm) + M; x < Math.round(q[2] / mm) + M; x++) { const p = (y * W + x) * 4; rgba[p] = rgba[p + 1] = rgba[p + 2] = v; } };
  for (const r of flat.rooms) for (const q of r.rects) box([q[0] - 200, q[1] - 200, q[2] + 200, q[3] + 200], 30); for (const r of flat.rooms) for (const q of r.rects) box(q, 255);
  for (const o of flat.openings) box(o.dir === 'x' ? [o.from, o.at - 210, o.to, o.at + 210] : [o.at - 210, o.from, o.at + 210, o.to], 255);
  for (const w of flat.windows) { const a = w.out < 0 ? w.at - 205 : w.at, b = w.out < 0 ? w.at : w.at + 205; box(w.dir === 'x' ? [w.from, a, w.to, b] : [a, w.from, b, w.to], 255); for (const t of [a + 20, (a + b) / 2, b - 20]) box(w.dir === 'x' ? [w.from, t - 8, w.to, t + 8] : [t - 8, w.from, t + 8, w.to], 30); }
  return { rgba, W, H };
}

test('a drawn plan is found, traced and named', () => {
  const { rgba, W, H } = drawPlan(sampleFlat()), found = findPlans(rgba, W, H); assert.equal(found.length, 1); assert.ok(found[0].sure);
  const flat = readPlan(rgba, W, H, { sqm: 90 }); assert.ok(flat.ok); const n = (k) => flat.rooms.filter((r) => r.kind === k).length;
  assert.equal(n('living'), 1); assert.equal(n('kitchen'), 1); assert.equal(n('main') + n('bedroom'), 2); assert.ok(flat.openings.some((o) => o.a === 'out'), 'front door'); assert.ok(flat.windows.length >= 4);
});
test('a half folded toilet door and a door-and-a-half entrance are read at their full width', () => {
  const flat = sampleFlat(), { rgba, W, H } = drawPlan(flat), mm = 11, M = 30, dot = (x, y) => { const p = (Math.round(y / mm + M) * W + Math.round(x / mm + M)) * 4; rgba[p] = rgba[p + 1] = rgba[p + 2] = 30; };
  const line = (x0, y0, x1, y1) => { for (let t = 0; t <= 1; t += 0.004) dot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t); }, arc = (x, y, r, from, to) => { for (let t = 0; t <= 1; t += 0.004) dot(x + r * Math.cos(from + (to - from) * t), y + r * Math.sin(from + (to - from) * t)); };
  for (const [a, b] of [['r2', 'r4'], ['r5', 'r1']]) { const o = flat.openings.find((q) => q.a === a && q.b === b), v = (o.to - o.from) * 0.63; line(o.from, o.at, o.from + v / 2, o.at + 320); line(o.from + v / 2, o.at + 320, o.from + v, o.at); }   // the V covers 504 of 800 mm
  const front = flat.openings.find((o) => o.a === 'out'), y = front.at - 50, big = 760, small = front.to - front.from - big; line(front.from, y, front.from, y - big); arc(front.from, y, big, -Math.PI / 2, 0); line(front.to, y, front.to, y - small); arc(front.to, y, small, -Math.PI / 2, -Math.PI);
  const got = readPlan(rgba, W, H, { sqm: 90 }), kind = (id) => (got.rooms.find((r) => r.id === id) || {}).kind, wide = (o) => o.to - o.from, baths = got.openings.filter((o) => [o.a, o.b].some((id) => kind(id) === 'bath'));
  assert.equal(baths.length, 2); for (const o of baths) assert.ok(wide(o) > 720 && wide(o) < 880, `toilet door ${wide(o)}`); const main = got.openings.filter((o) => o.a === 'out' || o.b === 'out'); assert.equal(main.length, 1); assert.ok(wide(main[0]) > 900 && wide(main[0]) < 1100, `main door ${wide(main[0])}`);
});
test('printed names win, but a kitchen printed inside the living room does not rename it', () => {
  const { rgba, W, H } = drawPlan(sampleFlat()), at = (x, y) => ({ x: x / 11 + 30, y: y / 11 + 30 });
  const flat = readPlan(rgba, W, H, { sqm: 90, words: [{ t: 'STUDY', ...at(1, 1) }, { t: 'LIVING / DINING', ...at(8000, 3000) }, { t: 'KITCHEN', ...at(8000, 5000) }] }); assert.equal(flat.rooms.filter((r) => r.kind === 'living').length, 1);
});
test('the black shelter in a flat with pale grey walls is not taken for the flat', () => {
  const W = 1000, H = 800, rgba = new Uint8ClampedArray(W * H * 4).fill(255), box = (x0, y0, x1, y1, t, v) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (x < x0 + t || x >= x1 - t || y < y0 + t || y >= y1 - t) rgba.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 3); };
  box(150, 120, 850, 680, 9, 192); box(150, 120, 500, 400, 9, 192); box(500, 120, 850, 400, 9, 192); box(600, 520, 760, 680, 16, 10);
  const found = findPlans(rgba, W, H, { hard: 'grow' }); assert.equal(found.length, 1); assert.ok(found[0].w > 690 && found[0].h > 550, JSON.stringify(found));
});

test('an empty page gives a plain "no", not an error', () => {
  const rgba = new Uint8ClampedArray(400 * 300 * 4).fill(255); assert.deepEqual(findPlans(rgba, 400, 300), []); assert.equal(readPlan(rgba, 400, 300, {}).ok, false);
});

test('the quick picture tools agree with counting it out the slow way', () => {
  const W = 37, H = 29; let s = 5; const mask = Uint8Array.from({ length: W * H }, () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return (s >> 16) % 23 ? 0 : 1; });
  const ink = [...mask.keys()].filter((p) => mask[p]), slow = Float32Array.from(mask, (_, p) => Math.sqrt(Math.min(...ink.map((q) => (p % W - q % W) ** 2 + (((p / W) | 0) - ((q / W) | 0)) ** 2)))); assert.deepEqual(distanceTo(mask, W, H), slow);
  for (const r of [1, 1.2, 2.5, 5, 7.07, 40]) { const near = Uint8Array.from(slow, (d) => (d <= r ? 1 : 0)); assert.deepEqual(within(mask, W, H, r, 1, 1), near, `within ${r}`); assert.deepEqual(within(mask.map((v) => 1 - v), W, H, r, 0, 0), near.map((v) => 1 - v), `clear of ${r}`); }
  assert.ok(within(new Uint8Array(W * H), W, H, 5, 1, 1).every((v) => v === 0), 'an empty page has nothing near');
  // a U and a ring: arms that only meet further down are still one piece, counted from the top of the page
  const art = ['1010111', '1010101', '1110111'], { list, lab } = pieces(Uint8Array.from(art.join(''), Number), 7, 3); assert.deepEqual(list.slice(1).map((c) => [c.n, c.x0, c.y0, c.x1, c.y1]), [[7, 0, 0, 2, 2], [8, 4, 0, 6, 2]]); assert.equal(lab[2], 1); assert.equal(lab[8], 0);
});

test('every theme furnishes the flat without blocking doors or standing pieces inside each other', () => {
  for (const theme of [1, 2, 3, 4]) {
    const flat = sampleFlat(); buildWalls(flat); const items = furnish(flat, theme), types = new Set(items.map((i) => i.type));
    for (const t of ['sofa', 'dining', 'bed', 'wardrobe', 'counter', 'wc', 'vanity']) assert.ok(types.has(t), `theme ${theme}: ${t}`);
    const solid = items.filter((i) => !i.flat && !['chair', 'stool', 'bench'].includes(i.type)).map((i) => [i.type, rectOf(i)]);
    for (let a = 0; a < solid.length; a++) for (let b = a + 1; b < solid.length; b++) { const [p, q] = [solid[a][1], solid[b][1]]; assert.ok(Math.min(p[2], q[2]) - Math.max(p[0], q[0]) < 30 || Math.min(p[3], q[3]) - Math.max(p[1], q[1]) < 30, `theme ${theme}: ${solid[a][0]} meets ${solid[b][0]}`); }
    const views = viewpoints(flat, items); for (const kind of ['living', 'main', 'kitchen', 'bath']) assert.ok(views.some((v) => v.kind === kind), `a view of the ${kind}`);
  }
});

test('customers can correct what was read', () => {
  let f = sampleFlat(); setKind(f, 'r6', 'bedroom'); assert.equal(f.openings.find((o) => o.a === 'r6' && o.b === 'r1').wide, false, 'a bedroom gets a wall and a door'); setKind(f, 'r6', 'kitchen'); assert.equal(f.openings.find((o) => o.a === 'r6' && o.b === 'r1').wide, true);
  removeRoom(f, 'r7'); assert.ok(!f.rooms.some((r) => r.id === 'r7') && !f.windows.some((w) => w.room === 'r7') && !f.openings.some((o) => o.a === 'r7'));
  f = sampleFlat(); const total = f.rooms.reduce((t, r) => t + r.area, 0); joinRooms(f, 'r7', 'r6'); assert.equal(f.rooms.length, 7); assert.ok(edgesOf(f.rooms.find((r) => r.id === 'r6').rects).length > 4);
  f = sampleFlat(); const fresh = cutRoom(f, [6500, 5500], [10200, 5600]); assert.ok(fresh); assert.equal(f.rooms.length, 9); assert.ok(Math.abs(f.rooms.reduce((t, r) => t + r.area, 0) - total) < 0.1);
  f = sampleFlat(); resize(f, 45); assert.ok(Math.abs(f.rooms.reduce((t, r) => t + r.area, 0) - total / 2) < 0.5);
});

test('every design on the site has its 3D finishes, and no others exist', () => { assert.deepEqual(Object.keys(LOOKS).sort(), [...J.STYLES.map((s) => s.id)].sort()); });

test('the page is honest, and the plan stays on the device', () => {
  const page = read('journey/instant.html'); assert.match(page, /No person has checked it/); assert.match(page, /class="stage__mark">Instant design, not checked by a person</); assert.match(read('journey/instant/app.js'), /marked\(await S\.view\.picture/); assert.match(page, /It is not uploaded/); assert.match(page, /sizes come from your plan and are approximate/);
  for (const f of OWN) { const js = read('journey/instant/' + f); assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:\/\/(?!www\.w3\.org)/, f); }
});
test('everything the page loads is on the public list', () => {
  const list = read('deploy/public-pages.txt'); for (const f of [...OWN, 'instant.css', 'vendor/three.js', 'vendor/pdf.mjs', 'vendor/pdf.worker.mjs', 'vendor/wasm/jbig2.wasm', 'vendor/wasm/openjpeg.wasm', 'vendor/wasm/qcms_bg.wasm']) { assert.ok(list.includes('journey/instant/' + f + '\n'), f); assert.ok(existsSync(new URL('../journey/instant/' + f, import.meta.url)), f); }
});

test('the 3D view opens with the design, theme and floor plan already chosen in the request', () => {
  assert.match(read('journey/themes.html'), /'instant\.html#style=' \+ styleId \+ '&theme=' \+ \(cur \+ 1\)/);
  const app = read('journey/instant/app.js'); assert.match(app, /wish = link\('style'\), nth = \+link\('theme'\)/); assert.match(app, /past\.planSaved\) FLOW\.loadPlan\(\)/); assert.match(app, /'check\.html' : 'upload\.html'/);
});

test('the rooms the customer confirmed are small, complete and free of anything else', () => {
  const flat = { ...sampleFlat(), ok: true, score: 12, sqm: 90 }; flat.rooms[0].note = 'free text'; const out = confirmed(flat);
  assert.deepEqual(Object.keys(out), ['format', 'rooms', 'openings', 'windows']); assert.equal(out.rooms.length, flat.rooms.length); assert.equal(out.openings.length, flat.openings.length);
  assert.ok(!JSON.stringify(out).includes('free text')); assert.ok(JSON.stringify(out).length < MOST);
  for (const o of out.openings) for (const id of [o.a, o.b]) assert.ok(id === 'out' || out.rooms.some((r) => r.id === id));
  assert.equal(confirmed(null), null); assert.equal(confirmed({ rooms: [] }), null);
  assert.equal(confirmed({ rooms: Array.from({ length: 400 }, (_, i) => ({ id: `r${i}`, kind: 'store', rects: [[0, 0, 1000, 1000]] })) }), null, 'too large: the request goes without rooms');
});
