// What the customer can put right on the Rooms page, and that the 3D flat and the request follow it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { doubts, question, settle } from '../journey/instant/doubts.js';
import { addDoor, addWindow, joinRooms, needed, setMainDoor, setWide } from '../journey/instant/edit.js';
import { buildWalls } from '../journey/instant/layout.js';
import { confirmed } from '../journey/instant/confirmed.js';

const room = (id, kind, rect) => ({ id, kind, rects: [rect], area: ((rect[2] - rect[0]) * (rect[3] - rect[1])) / 1e6 });
/** An invented flat: living below, kitchen and bedroom above, a bath right of the bedroom. */
const flat = () => ({
  sqm: 50, mmPerPx: 10, rooms: [room('r1', 'living', [0, 4100, 8000, 8000]), room('r2', 'kitchen', [0, 0, 3000, 4000]), room('r3', 'main', [3100, 0, 6000, 4000]), room('r4', 'bath', [6100, 0, 8000, 4000])],
  openings: [{ a: 'out', b: 'r1', dir: 'x', at: 8050, from: 500, to: 1450 }, { a: 'r1', b: 'r2', dir: 'x', at: 4050, from: 1000, to: 1850 }, { a: 'r1', b: 'r3', dir: 'x', at: 4050, from: 3600, to: 4450 }, { a: 'r3', b: 'r4', dir: 'y', at: 6050, from: 2500, to: 3250 }],
  windows: [{ room: 'r1', dir: 'x', at: 8000, out: 1, from: 4000, to: 6000 }, { room: 'r2', dir: 'x', at: 0, out: -1, from: 800, to: 2000 }, { room: 'r3', dir: 'x', at: 0, out: -1, from: 3900, to: 5100 }, { room: 'r4', dir: 'x', at: 0, out: -1, from: 6600, to: 7200 }],
});
/** Is there wall at this spot, this high up? */
const wallAt = (f, x, y, z) => buildWalls(structuredClone(f)).some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3] && z > b[4] && z < b[5]);

test('an added door opens the wall of the 3D flat, and a removed one closes it', () => {
  const f = flat(); assert.ok(wallAt(f, 7000, 4050, 1000)); const door = addDoor(f, 7000, 4300); assert.deepEqual([door.a, door.b, door.dir], ['r1', 'r4', 'x']); assert.ok(!wallAt(f, 7000, 4050, 1000)); assert.ok(wallAt(f, 7000, 4050, 2400));
  f.openings.splice(f.openings.indexOf(door), 1); assert.ok(wallAt(f, 7000, 4050, 1000)); assert.equal(addDoor(f, 20000, 20000), null);
});

test('an added window opens the outer wall of the 3D flat, and a removed one closes it', () => {
  const f = flat(); assert.ok(wallAt(f, -50, 2000, 1500)); const w = addWindow(f, -200, 2000); assert.equal(w.room, 'r2'); assert.ok(!wallAt(f, -50, 2000, 1500)); f.windows.pop(); assert.ok(wallAt(f, -50, 2000, 1500));
  assert.equal(addWindow(f, 3050, 2000), null, 'the wall between two rooms takes no window');
});

test('a moved main door leaves no second one', () => { const f = flat(); assert.ok(setMainDoor(f, 8000, 6000)); assert.deepEqual(f.openings.filter((o) => o.a === 'out').map((o) => o.dir), ['y']); });

test('a door can become an open side and a door again', () => {
  const f = flat(), o = f.openings[1]; setWide(f, o, true); assert.ok(o.wide && o.from === 0 && o.to === 3000); setWide(f, o, false); assert.ok(!o.wide && o.to - o.from === 850);
});

test('a room that was split by a measuring line is joined again', () => { const f = flat(); joinRooms(f, 'r4', 'r3'); assert.ok(!wallAt(f, 6050, 1000, 1000)); assert.ok(f.openings.every((o) => o.a !== o.b && o.a !== 'r4' && o.b !== 'r4')); });

test('the only way into a room is never taken away without a question', () => { const f = flat(); assert.ok(needed(f, f.openings[3])); addDoor(f, 7000, 4050); assert.ok(!needed(f, f.openings[3])); });

test('everything unsure is asked in words, and an answer ends the question', () => {
  const f = flat(); assert.deepEqual(doubts(f), []); f.openings[1].unsure = true; f.windows[2].unsure = true; f.windows.pop(); f.rooms[1].unsure = 'two';
  const list = doubts(f); assert.deepEqual(list.map((d) => d.what), ['room', 'dark', 'door', 'window']); for (const d of list) { const q = question(f, d); assert.ok(q.text && q.yes && q.no && !/undefined/.test(JSON.stringify(q))); }
  assert.match(question(f, list[1]).text, /no window in the bathroom/); for (let n = 0; doubts(f).length; n++) { assert.ok(n < 9); settle(f, doubts(f)[0]); }
});

test('the request carries added openings and none of the page notes', () => {
  const f = flat(); addDoor(f, 7000, 4050); addWindow(f, -200, 2000); f.openings[0].unsure = true; const sent = confirmed(f); assert.equal(sent.openings.length, 5); assert.equal(sent.windows.length, 4 + 1 - 0); assert.ok(!JSON.stringify(sent).includes('unsure'));
});
