// What the customer can put right on the Rooms page, and that the 3D flat and the request follow it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutOff, doubtNames, doubts, guessed, looksPart, question, settle } from '../journey/instant/doubts.js';
import { addDoor, addWindow, boxRoom, cutRoom, joinRooms, linkRooms, needed, resize, setMainDoor, setWide } from '../journey/instant/edit.js';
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

test('the bedroom count is asked only when it differs from the usual one, and nothing is added for it', () => {
  const ask = (f) => doubts(f).find((d) => d.what === 'beds'), beds = (f) => doubts(f).filter((d) => d.what === 'beds').length, f = flat(); assert.equal(beds(f), 0, 'no size picked, no count to compare'); f.size = '2-room'; assert.equal(beds(f), 0); f.size = '4-room'; assert.equal(beds(f), 1); assert.match(question(f, ask(f)).text, /usually has 3 bedrooms. We found 1 bedroom/);
  const rooms = f.rooms.length; settle(f, ask(f)); assert.equal(beds(f), 0); assert.equal(f.rooms.length, rooms); f.rooms[1].kind = 'bedroom'; assert.equal(beds(f), 1, 'another count is asked again');
  const g = flat(); g.size = '5-room'; for (const k of [4, 5, 6]) g.rooms.push(room('r' + k * 2, 'bedroom', [9000 * k, 0, 9000 * k + 3000, 3000])); assert.equal(beds(g), 0, 'a three-generation flat has four');
});

test('two bedrooms read as one are asked about, and so is a printed name without a room', () => {
  const f = flat(), name = (kind, x, y) => ({ kind, x, y }); doubtNames(f, [name('living', 2000, 6000), name('living', 6000, 6000), name('kitchen', 1500, 2000), name('main', 4000, 500), name('bath', 7000, 2000)]); assert.ok(f.rooms.every((r) => !r.unsure)); assert.deepEqual(f.lost, []);
  doubtNames(f, [name('living', 2000, 6000), name('kitchen', 1500, 2000), name('main', 4000, 500), name('main', 4000, 3000), name('bath', 7000, 2000), name('store', 9000, 2000)]); assert.equal(f.rooms[2].unsure, 'two'); assert.deepEqual(f.lost, [{ kind: 'store', x: 9000, y: 2000 }]);
  const d = doubts(f).find((q) => q.what === 'lost'); assert.match(question(f, d).text, /names a store/); f.rooms.push(room('r9', 'store', [8200, 1000, 9800, 3000])); assert.ok(!doubts(f).some((q) => q.what === 'lost'));
});

test('a plan that runs off the picture is not taken for a whole flat', () => { const f = flat(); for (const r of f.rooms) r.rects = r.rects.map(([a, b, c, d]) => [a + 300, b + 300, c + 300, d + 300]); assert.ok(!cutOff(f, [8600, 8600])); assert.ok(cutOff(f, [8310, 8600]));
  f.rooms = f.rooms.filter((r) => r.kind !== 'living'); assert.ok(!cutOff(f, [8600, 8600]), 'one missing room can be added by hand'); f.rooms = f.rooms.filter((r) => r.kind !== 'main'); assert.ok(cutOff(f, [8600, 8600])); });

test('a line drawn by hand divides a room wherever it is drawn, also when it stops short of the walls', () => {
  const wide = () => ({ ...flat(), rooms: [room('r1', 'living', [3, 4107, 7998, 8003])], openings: [], windows: [] });
  for (const [p, q] of [[[200, 6001], [7700, 6020]], [[4003, 4300], [4010, 7800]], [[2500, 5555], [5000, 5560]]]) { const f = wide(), fresh = cutRoom(f, p, q); assert.ok(fresh, JSON.stringify([p, q])); assert.equal(f.rooms.length, 2); }
  // round a corner: the line closes only the kitchen end of an L
  const f = wide(); f.rooms[0].rects = [[0, 0, 8000, 4000], [5003, 4000, 8000, 9000]]; assert.ok(cutRoom(f, [5300, 6000], [7700, 6000])); assert.equal(f.rooms.length, 2);
  const g = wide(); assert.equal(cutRoom(g, [20000, 500], [20000, 900]), null); assert.equal(g.rooms.length, 1);
});

test('a box drawn by hand takes a bedroom out of the living room that goes round it', () => {
  const f = flat(); f.rooms[0].rects = [[0, 4100, 8000, 8000]]; f.windows = [{ room: 'r1', dir: 'y', at: 8000, out: 1, from: 6500, to: 7500 }]; const fresh = boxRoom(f, [5003, 5508], [7900, 7950]); assert.deepEqual(fresh.rects, [[5003, 5508, 8000, 8000]]);
  assert.equal(f.windows[0].room, fresh.id); assert.equal(Math.round(f.rooms.reduce((t, r) => t + r.area, 0) * 10), Math.round(flat().rooms.reduce((t, r) => t + r.area, 0) * 10)); assert.ok(!f.openings.some((o) => o.a === undefined || o.at === undefined)); assert.equal(boxRoom(flat(), [0, 4100], [8000, 8000]), null);
});

test('a box takes a shelter out of the living room although its wall is not flush with the room beside it', () => {
  const f = flat(); f.rooms[0].rects = [[0, 4100, 8000, 6000], [0, 6000, 5900, 8000], [6100, 6000, 8000, 8125], [5900, 6000, 6100, 8000]]; const fresh = boxRoom(f, [6160, 5960], [8040, 8055]); assert.ok(fresh); assert.ok(Math.abs(fresh.rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6 - 4) < 0.5);
});

test('a room the customer calls two rooms in one stops the way on until it is divided, and both halves are asked again', () => {
  const f = flat(), r = f.rooms[0]; r.said = true; r.unsure = 'split'; const d = doubts(f).find((q) => q.why === 'split'); assert.equal(d.room, r.id); assert.match(question(f, d).text, /two rooms in one/); assert.ok(question(f, d).team);
  const fresh = boxRoom(f, [5003, 5508], [7900, 7950]); assert.ok(!doubts(f).some((q) => q.why === 'split')); assert.ok(guessed(f).includes(r) && guessed(f).includes(fresh));
});

test('a kitchen read together with the passage to the bedrooms is divided into a kitchen and a hallway, whichever half is larger', () => {
  for (const wall of [2000, 3000]) { const f = flat(); f.rooms[2].kind = 'bedroom'; f.openings[2] = { a: 'r2', b: 'r3', dir: 'y', at: 3050, from: 200, to: 1000 }; assert.ok(cutRoom(f, [200, wall - 400], [2800, wall - 400])); const at = (y) => f.rooms.find((r) => r.rects.some((q) => q[0] === 0 && q[1] < y && q[3] > y)).kind; assert.deepEqual([at(100), at(3900)], ['hall', 'kitchen']); }
});

test('floor without a room and a slanted wall are asked about, never passed over', () => {
  const f = flat(); f.unread = [{ box: [8200, 0, 9800, 3000], at: [9000, 1500], rects: [[8200, 0, 9800, 3000]] }]; f.bent = [{ box: [7000, 7000, 8000, 8000], line: [[7000, 7000], [8000, 8000]] }]; const open = () => doubts(f).filter((d) => ['unread', 'bent'].includes(d.what));
  assert.deepEqual(open().map((d) => d.what), ['bent', 'unread']); assert.ok(open().every((d) => question(f, d).team)); assert.match(question(f, open()[0]).text, /slanted or round/); assert.equal(question(f, open()[0]).no, undefined);
  settle(f, open()[0]); assert.equal(f.straight.length, 1); assert.deepEqual(f.straight[0].box, [7000, 7000, 8000, 8000]); assert.deepEqual(open().map((d) => d.what), ['unread']); f.rooms.push(room('r9', 'store', f.unread[0].box)); assert.equal(open().length, 0); f.rooms.pop(); settle(f, open()[0]); assert.equal(open().length, 0);
  const g = flat(); g.unread = [{ box: [0, 0, 1000, 1000], at: [500, 500], rects: [[0, 0, 1000, 1000]] }]; g.bent = [{ box: [0, 0, 2000, 1000], line: [[0, 0], [2000, 1000]] }]; g.sqm = 80; resize(g, 20); assert.ok(Math.abs(g.unread[0].box[2] - 500) < 30 && Math.abs(g.bent[0].line[1][0] - 1000) < 60 && Math.abs(g.bent[0].box[2] - 1000) < 60);
});

test('a passage as wide as its way into the living room stays open: no wall above it and no door', () => {
  const f = { sqm: 40, mmPerPx: 10, rooms: [room('r1', 'living', [4100, 0, 8000, 6000]), room('r2', 'hall', [0, 0, 4000, 1200]), room('r3', 'main', [0, 1300, 4000, 6000])], openings: [{ a: 'out', b: 'r1', dir: 'x', at: 6050, from: 5000, to: 5950 }, { a: 'r2', b: 'r1', dir: 'y', at: 4050, from: 10, to: 1190 }, { a: 'r2', b: 'r3', dir: 'x', at: 1250, from: 1000, to: 1850 }], windows: [] };
  assert.ok(wallAt(f, 4050, 600, 2400)); linkRooms(f); assert.ok(!wallAt(f, 4050, 600, 2400)); assert.equal(f.openings[2].wide, undefined);
  setWide(f, f.openings[1], false); linkRooms(f); assert.equal(f.openings[1].wide, false, 'a door the customer asked for stays'); assert.ok(wallAt(f, 4050, 600, 2400));
});

test('one room taken for the whole flat is asked about first', () => {
  const f = { ...flat(), size: '2-room', walls: 120 }; assert.ok(!looksPart(f)); assert.ok(looksPart({ ...f, walls: 800 }), 'walls as thick as a room'); assert.ok(looksPart({ ...f, size: '4-room' }), 'four rooms are no 4-room flat');
  f.rooms[1].area = 40; assert.ok(looksPart(f), 'a kitchen of 40 square metres'); assert.equal(doubts(f)[0].what, 'part'); assert.ok(question(f, doubts(f)[0]).no); settle(f, doubts(f)[0]); assert.ok(!doubts(f).some((d) => d.what === 'part'));
});

test('a main door against a closed shaft is asked about, one to the outside or in a recess is not', () => {
  const room = (id, kind, ...rects) => ({ id, kind, rects, area: 10 }), home = (...more) => ({ sqm: 60, openings: [], windows: [], rooms: [room('r1', 'living', [0, 0, 4000, 4000]), ...more] }), put = (f) => { assert.ok(setMainDoor(f, 4000, 2000)); return f.openings[0].unsure; };
  assert.equal(put(home()), undefined);
  assert.equal(put(home(room('r2', 'bedroom', [5600, 0, 8000, 4000], [4000, -2000, 8000, -100], [4000, 4100, 8000, 6000]))), 'shut');
  assert.equal(put(home(room('r2', 'bedroom', [5600, 0, 8000, 4000], [4000, 4100, 8000, 6000]))), undefined);
  assert.equal(put(home(room('r2', 'bedroom', [4400, 0, 8000, 4000]))), 'shut');
});
