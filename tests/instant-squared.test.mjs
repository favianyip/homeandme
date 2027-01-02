// A slanted or round wall can hide its room from the reader. The plan is then read once more with a square corner or a straight wall in its place.
import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmed } from '../journey/instant/confirmed.js';
import { drawBent } from '../journey/instant/bent-edit.js';
import { doubts, question } from '../journey/instant/doubts.js';
import { oddShapes } from '../journey/instant/odd-shapes.js';
import { readPlan } from '../journey/instant/read-plan.js';
import { squareOff, withBends } from '../journey/instant/squared.js';
import { bend } from '../scripts/synthetic/bend.mjs';
import { sample } from '../scripts/synthetic/score.mjs';
import { plainFlat } from './helpers/bent-flats.mjs';

async function read(seed, straight) {
  const s = sample(seed); if (!straight) bend(s, seed); const { rgba, W, H, words } = s.pic, copy = () => Uint8ClampedArray.from(rgba), options = { sqm: s.flat.sqm, words }, first = readPlan(copy(), W, H, options); let again = 0;
  const flat = await withBends(structuredClone(first), (f) => oddShapes(copy(), W, H, f, words), ({ bent, mm }) => { again++; const p = copy(); squareOff(p, W, H, bent, mm); return readPlan(p, W, H, options); }); return { first, flat, again, rooms: s.flat.rooms.length };
}
for (const [seed, what] of [[30008, 'bay'], [31041, 'cut corner']]) test(`the room behind a ${what} is found the second time, and its wall is drawn`, async () => {
  const { first, flat, again, rooms } = await read(seed); assert.equal(again, 1); assert.ok(flat.rooms.length > first.rooms.length || flat.rooms.length === rooms); assert.equal(flat.bent.length, 1);
  const asked = doubts(flat).filter((d) => d.why === 'again'); assert.ok(asked.length, 'a room that only the second reading found is asked about'); assert.match(question(flat, asked[0]).text, /second look/); assert.ok(question(flat, asked[0]).team);
  const seen = flat.bent[0]; assert.equal(seen.as, 'glass'); assert.ok(drawBent(flat, seen)); const windows = flat.windows.filter((w) => w.path || w.unsure); assert.ok(windows.length, 'a wall that looks like a window is asked about'); assert.equal(flat.format, 'hnm-flat-v2');
});
test('a plan with straight walls is read once, and nothing in it changes', async () => { for (const seed of [30008, 31041]) { const { first, flat, again } = await read(seed, true); assert.equal(again, 0); for (const k of Object.keys(first)) assert.deepEqual(flat[k], first[k], k); assert.deepEqual(flat.bent, []); } });
for (const [seed, as, what] of [[36006, 'wall', 'has no window, and the one the reader put there is gone'], [31028, '', 'is not clear, so its window is asked about']]) test(`a filled or hollow slanted wall ${what}`, async () => {
  const { flat } = await read(seed), seen = flat.bent[0]; assert.equal(seen.as, as); assert.ok(drawBent(flat, seen)); const on = flat.windows.filter((w) => w.path); assert.equal(on.length > 0, as === ''); assert.ok(on.every((w) => w.unsure));
});
test('a second reading that does not solve the wall is not used', async () => {
  const seen = { line: [[0, 900], [900, 0]], box: [0, 0, 900, 900], thick: 130 }, first = { ok: true, mmPerPx: 10, rooms: [], openings: [], windows: [] }; const flat = await withBends(first, () => ({ bent: [seen], unread: [] }), () => ({ ok: true, mmPerPx: 10, rooms: [], openings: [], windows: [] })); assert.equal(flat, first); assert.deepEqual(flat.bent, [seen]);
});
test('what the customer said about the whole drawing goes with the request, only when it is so', () => {
  const f = plainFlat(6000), plain = JSON.stringify(confirmed(f)); for (const k of ['joined', 'whole']) { assert.equal(JSON.stringify(confirmed({ ...f, [k]: false })), plain); const { [k]: said, ...rest } = confirmed({ ...f, [k]: true }); assert.equal(said, true); assert.equal(JSON.stringify(rest), plain); }
});
