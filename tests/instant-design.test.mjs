// 25 Dec 2026: the instant design page. A floor plan becomes a furnished 3D flat on the customer's own device.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

import { edgesOf, findPlans, readPlan } from '../journey/instant/read-plan.js';
import { buildWalls, furnish, rectOf, viewpoints } from '../journey/instant/layout.js';
import { cutRoom, joinRooms, removeRoom, resize, setKind } from '../journey/instant/edit.js';
import { LOOKS } from '../journey/instant/looks.js';
import { sampleFlat } from '../journey/instant/sample.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const OWN = ['app.js', 'edit.js', 'finishes.js', 'layout.js', 'looks.js', 'model.js', 'pages.js', 'read-plan.js', 'reader.js', 'sample.js', 'view.js'];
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
test('printed names win, but a kitchen printed inside the living room does not rename it', () => {
  const { rgba, W, H } = drawPlan(sampleFlat()), at = (x, y) => ({ x: x / 11 + 30, y: y / 11 + 30 });
  const flat = readPlan(rgba, W, H, { sqm: 90, words: [{ t: 'STUDY', ...at(1, 1) }, { t: 'LIVING / DINING', ...at(8000, 3000) }, { t: 'KITCHEN', ...at(8000, 5000) }] }); assert.equal(flat.rooms.filter((r) => r.kind === 'living').length, 1);
});
test('an empty page gives a plain "no", not an error', () => {
  const rgba = new Uint8ClampedArray(400 * 300 * 4).fill(255); assert.deepEqual(findPlans(rgba, 400, 300), []); assert.equal(readPlan(rgba, 400, 300, {}).ok, false);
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
