// 27 Dec 2026: small flats. Coloured plans show tiled floors in a cooler grey; that tells kitchen from living room.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { nameRooms, readPlan, roomAt } from '../journey/instant/read-plan.js';

const LIVED = [195, 185, 160], TILED = [212, 211, 202];
// a made-up two-room flat: bedroom and living room side by side, an entrance open to the kitchen, a shelter behind the hall
const ROOMS = [[LIVED, 100, 100, 3100, 3300], [LIVED, 3200, 100, 6200, 3300], [TILED, 100, 3500, 3000, 5000], [LIVED, 3200, 3500, 4600, 8000], [TILED, 4800, 3500, 6200, 5000], [TILED, 100, 5200, 3200, 8000]];
const DOORS = [[3050, 2200, 3250, 3050], [3300, 3250, 4400, 3550], [2950, 3900, 3250, 4700], [4550, 3900, 4850, 4700], [3300, 7950, 4500, 8350]], PANES = [[700, -250, 2500, 100], [3800, -250, 5600, 100], [-250, 6000, 100, 7400]];
function draw(tinted, mm = 9) {
  const M = 60, W = Math.round(6700 / mm) + 2 * M, H = Math.round(8800 / mm) + 2 * M, rgba = new Uint8ClampedArray(W * H * 4).fill(255);
  const box = (q, c) => { for (let y = Math.round((q[1] + 300) / mm) + M; y < Math.round((q[3] + 300) / mm) + M; y++) for (let x = Math.round((q[0] + 300) / mm) + M; x < Math.round((q[2] + 300) / mm) + M; x++) rgba.set(c, (y * W + x) * 4); };
  box([-250, -250, 6550, 8350], [20, 20, 20]); for (const [c, ...q] of ROOMS) box(q, tinted ? c : [255, 255, 255]);
  for (const q of DOORS) box(q, tinted ? LIVED : [255, 255, 255]); box([3300, 8000, 4500, 8350], [255, 255, 255]);
  for (const q of PANES) { box(q, [255, 255, 255]); const across = q[2] - q[0] > q[3] - q[1]; for (const k of [0.1, 0.5, 0.9]) { const t = across ? q[1] + (q[3] - q[1]) * k : q[0] + (q[2] - q[0]) * k; box(across ? [q[0], t - 8, q[2], t + 8] : [t - 8, q[1], t + 8, q[3]], [30, 30, 30]); } }
  return { rgba, W, H, at: (f, x, y) => roomAt(f, ((x + 300) / mm + M) * f.mmPerPx, ((y + 300) / mm + M) * f.mmPerPx) };
}

test('floor colour names the rooms of a small flat, and stray printed words do not undo it', () => {
  const p = draw(true), at = (x, y) => ({ x: (x + 300) / 9 + 60, y: (y + 300) / 9 + 60 });
  for (const words of [[], [{ t: 'LIVING / DINING', ...at(1500, 6500) }, { t: 'BEDROOM', ...at(1500, 4200) }, { t: 'KITCHEN', ...at(4700, 1500) }]]) {
    const f = readPlan(p.rgba, p.W, p.H, { sqm: 42, words }); assert.ok(f.ok); const kind = (x, y) => (p.at(f, x, y) || {}).kind;
    assert.equal(kind(4700, 1500), 'living'); assert.equal(kind(1500, 1500), 'main'); assert.equal(kind(1500, 6500), 'kitchen'); assert.equal(kind(1500, 4200), 'bath'); assert.equal(kind(5500, 4200), 'shelter'); assert.equal(kind(3900, 6500), 'hall');
    const door = f.openings.find((o) => o.a === 'out' || o.b === 'out'); assert.ok(door && (door.a === p.at(f, 3900, 6500).id || door.b === p.at(f, 3900, 6500).id), 'the main door opens into the entrance');
  }
});
test('without colour the names come from words, sizes and doors as before', () => {
  const flat = () => ({ sqm: 45, mmPerPx: 10, windows: [{ room: 'r1', dir: 'x', at: 100, from: 500, to: 2500, out: -1 }, { room: 'r2', dir: 'x', at: 100, from: 3600, to: 5600, out: -1 }], openings: [{ a: 'r1', b: 'r2', dir: 'y', at: 3150, from: 2000, to: 2900 }, { a: 'out', b: 'r2', dir: 'x', at: 6050, from: 4000, to: 5000 }], rooms: [{ id: 'r1', kind: '', area: 9.6, rects: [[100, 100, 3100, 3300]] }, { id: 'r2', kind: '', area: 17.7, rects: [[3200, 100, 6200, 6000]] }] });
  const plain = nameRooms(flat()); assert.equal(plain.rooms.find((r) => r.id === 'r1').kind, 'main'); assert.equal(nameRooms(flat(), [{ t: 'KITCHEN', x: 150, y: 150 }]).rooms.find((r) => r.id === 'r1').kind, 'kitchen');
  assert.equal(nameRooms(flat(), [{ t: 'KITCHEN', x: 150, y: 150 }], 10, new Map([['r1', false], ['r2', false]])).rooms.find((r) => r.id === 'r1').kind, 'main', 'a wooden floor is not a kitchen');
});

test('a brochure that prints two names on one open floor shows two rooms', () => {
  const open = () => ({ mmPerPx: 10, rooms: [{ id: 'r1', kind: '', area: 23, rects: [[0, 0, 5000, 3600], [3000, 3600, 5000, 6100]] }], openings: [], windows: [] }), wet = new Map([['r1', false]]), living = { t: 'LIVING', x: 250, y: 180 };
  const two = nameRooms(open(), [living, { t: 'KITCHEN', x: 400, y: 500 }], 10, wet); assert.equal(two.rooms.length, 2); assert.ok(two.rooms.find((r) => r.kind === 'kitchen').rects.some((q) => q[0] <= 4000 && q[2] >= 4000 && q[1] <= 5000 && q[3] >= 5000), 'the kitchen is where its name is'); assert.ok(two.openings.length, 'open to each other');
  assert.equal(nameRooms(open(), [living], 10, wet).rooms.length, 1);
});

test('a dry kitchen printed in the living room is no second kitchen', () => {
  const home = { mmPerPx: 10, rooms: [{ id: 'r1', kind: '', area: 23, rects: [[0, 0, 5000, 3600], [3000, 3600, 5000, 6100]] }, { id: 'r2', kind: '', area: 7, rects: [[5100, 3600, 7900, 6100]] }, { id: 'r3', kind: '', area: 10, rects: [[5100, 0, 7900, 3500]] }], openings: [{ a: 'r1', b: 'r2', dir: 'y', at: 5050, from: 4000, to: 5000 }, { a: 'r1', b: 'r3', dir: 'y', at: 5050, from: 2000, to: 2900 }], windows: [{ room: 'r3', dir: 'x', at: 0, out: -1, from: 5600, to: 7200 }] };
  const words = [{ t: 'LIVING', x: 250, y: 180 }, { t: 'KITCHEN', x: 400, y: 500 }, { t: 'KITCHEN', x: 650, y: 480 }, { t: 'BEDROOM', x: 650, y: 180 }];
  assert.equal(nameRooms(home, words, 10, new Map([['r1', false], ['r2', true], ['r3', false]])).rooms.length, 3);
});
