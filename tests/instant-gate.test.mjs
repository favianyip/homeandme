import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { readGate } from '../journey/instant/by-words.js';
import { readPlan, sheetInk } from '../journey/instant/read-plan.js';
import { mark, sample } from '../scripts/synthetic/score.mjs';

// a home of 6 x 4 m at 20 mm per pixel, with a door of 0.9 m in its bottom wall, and round it a white margin
const W = 400, H = 340, M = 40, mm = 20;
function picture({ gate, leaf: thick = 1 }) {
  const g = new Uint8Array(W * H).fill(255), dot = (x, y) => { g[Math.round(y) * W + Math.round(x)] = 0; }, line = 40 + 200, hinge = 260, r = 45;
  for (let x = 40; x <= 340; x++) { dot(x, 40); dot(x, line); } for (let y = 40; y <= line; y++) { dot(40, y); dot(340, y); }
  const leaf = (x, turn, side, len) => { for (let k = 0; k <= len; k += 0.5) for (let w = 0; w < thick; w++) dot(x + w, line + side * k); for (let d = 0; d <= 90; d += 0.5) dot(x + turn * len * Math.cos((d * Math.PI) / 180), line + side * len * Math.sin((d * Math.PI) / 180)); };
  leaf(hinge, -1, -1, r); if (gate === 'one') leaf(hinge, -1, 1, r); if (gate === 'two') { leaf(hinge, -1, 1, 22); leaf(hinge - r, 1, 1, 22); } if (gate === 'same side') leaf(hinge - r, 1, -1, r);
  return g;
}
const sheet = (look) => sheetInk(picture(look), W, H);
const home = (kind = 'living') => ({ rooms: [{ id: 'r1', kind, area: 24, rects: [[0, 0, 6000, 4000]] }], openings: [], windows: [] });
const read = (flat, look, kind = 'living') => readGate(flat, sheet(look), W, H, M, mm, [{ kind, x: 150, y: 100 }]);

test('a door with its gate across the same gap is the main door', () => {
  for (const gate of ['one', 'two']) {
    const flat = home(); assert.equal(read(flat, { gate }), true); assert.equal(flat.openings.length, 1);
    const [o] = flat.openings; assert.deepEqual([o.a, o.b, o.dir], ['out', 'r1', 'x']); assert.ok(Math.abs(o.at - 4000) < 120, 'in the outer wall'); assert.ok(Math.abs(o.from - 3500) < 150 && Math.abs(o.to - 4400) < 150, 'across the gap');
  }
});

test('a door without a gate, or with both leaves on one side, is not taken for the main door', () => {
  for (const gate of ['', 'same side']) { const flat = home(); assert.equal(read(flat, { gate }), false); assert.equal(flat.openings.length, 0); }
});

test('a gate on a bathroom or between two named rooms is not the main door', () => {
  assert.equal(read(home('bath'), { gate: 'one' }, 'bath'), false);
  const flat = home(); flat.rooms.push({ id: 'r2', kind: 'kitchen', area: 12, rects: [[0, 4100, 6000, 6000]] });
  assert.equal(readGate(flat, sheet({ gate: 'one' }), W, H, M, mm, [{ kind: 'living', x: 150, y: 100 }, { kind: 'kitchen', x: 150, y: 250 }]), false);
});

test('the sheet the reader makes for itself shows the same lines and ink as the two looks this test was first written with', () => {
  for (const gate of ['one', 'two', '', 'same side']) {
    const g = picture({ gate }), made = sheetInk(g, W, H), ink = (x, y) => g[y * W + x] < 190;
    const thin = (x, y) => { const p = y * W + x; for (const d of [1, W]) for (const e of [-1, 0, 1]) { const v = g[p + e * d]; if (v < 225 && g[p + (e - 2) * d] - v > 12 && g[p + (e + 2) * d] - v > 12) return true; } return false; };
    for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) if (made.drawn(x, y) !== thin(x, y) || made.ink(x, y) !== ink(x, y)) assert.fail(`differs at ${x}, ${y}`);
  }
});

test('a sheet without the mask for thick door leaves still shows a main door drawn with thin ones', () => {
  for (const gate of ['one', 'two']) { const { slim, ...older } = sheet({ gate }), flat = home(); assert.equal(readGate(flat, older, W, H, M, mm, [{ kind: 'living', x: 150, y: 100 }]), true); assert.equal(flat.openings.length, 1); }
});

test('a door leaf drawn four pixels thick is seen with that mask', () => {
  const flat = home(); assert.equal(read(flat, { gate: 'one', leaf: 4 }), true);
});

test('the older way of calling, with two looks at the sheet, gives the same door for every gate', () => {
  for (const gate of ['one', 'two', '', 'same side']) { const made = sheet({ gate }), now = home(), before = home(), marks = [{ kind: 'living', x: 150, y: 100 }]; assert.equal(readGate(before, made.drawn, made.ink, W, H, M, mm, marks), readGate(now, made, W, H, M, mm, marks)); assert.deepEqual(before, now); }
});

test('a caller that hands over no sheet is told so, and does not get a plan without a main door', () => {
  for (const wrong of [undefined, {}, { line: new Uint8Array(9), any: new Uint8Array(9) }]) assert.throws(() => readGate(home(), wrong, W, H, M, mm, []), TypeError);
});

test('the whole reader, given only the picture and the printed names as the upload page gives them, finds the main door with its gate', () => {
  const { flat, pic } = sample(5020), o = flat.openings.find((q) => q.a === 'out' || q.b === 'out'), at = (x, y) => [x / pic.mmPerPx + pic.origin[0], y / pic.mmPerPx + pic.origin[1]], rgba = pic.rgba.slice(), wide = o.to - o.from;
  const dot = (along, across) => { const [x, y] = o.dir === 'x' ? at(along, across) : at(across, along); rgba.set([0, 0, 0, 255], (Math.round(y) * pic.W + Math.round(x)) * 4); }, room = flat.rooms.find((r) => r.id === (o.a === 'out' ? o.b : o.a)), out = room.rects.some((r) => r[o.dir === 'x' ? 3 : 2] > o.at + 300) ? -1 : 1;
  for (let k = 0; k < wide; k += 4) dot(o.from, o.at + out * (130 + k)); for (let d = 0; d < 90; d += 0.3) dot(o.from + wide * Math.cos((d * Math.PI) / 180), o.at + out * (130 + wide * Math.sin((d * Math.PI) / 180)));
  for (const picture of [pic.rgba, rgba]) assert.equal(mark(flat, pic, readPlan(picture, pic.W, pic.H, { sqm: flat.sqm, words: pic.words })).front, true);
});

test('every script of the page can be read by a browser', () => {
  const folder = new URL('../journey/instant/', import.meta.url); for (const f of readdirSync(folder).filter((n) => n.endsWith('.js'))) assert.equal(spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(new URL(f, folder)) }).status, 0, f);
});
