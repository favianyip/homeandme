// 27 Dec 2026: every instant design keeps a clear way from the main door to every room.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { setKind } from '../journey/instant/edit.js';
import { buildWalls, furnish, rectOf } from '../journey/instant/layout.js';
import { sampleFlat } from '../journey/instant/sample.js';
import { CLEAR, advice, walkways, watching } from '../journey/instant/walkways.js';

const NAMES = { main: 'Main bedroom', bedroom: 'Bedroom', living: 'Living room' }, THEMES = [1, 2, 3, 4], meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const room = (id, kind, ...rects) => ({ id, kind, area: rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6, rects });
/** A made-up two-room flat of 45 square metres. */
const smallFlat = () => ({
  format: 'hnm-flat-v1', ok: true, sqm: 45, mmPerPx: 10, origin: [0, 0],
  rooms: [room('a', 'living', [3200, 100, 6200, 5300], [3200, 5300, 4900, 7900]), room('b', 'main', [100, 100, 3100, 3300]), room('c', 'bath', [100, 3400, 3100, 5000]), room('d', 'kitchen', [100, 5100, 3100, 7900]), room('e', 'shelter', [5000, 5400, 6200, 7200])],
  openings: [['b', 'a', 'y', 3150, 2300, 3150], ['c', 'a', 'y', 3150, 4000, 4750], ['d', 'a', 'y', 3150, 5600, 7000, true], ['e', 'a', 'y', 4950, 6200, 6950], ['out', 'a', 'x', 7950, 3600, 4600]].map(([a, b, dir, at, from, to, wide = false]) => ({ a, b, dir, at, from, to, wide })),
  windows: [['b', 100, -1, 600, 2600], ['a', 100, -1, 3700, 5700], ['d', 7900, 1, 700, 2300]].map(([r, at, out, from, to]) => ({ room: r, dir: 'x', at, out, from, to })),
});

test('there is a clear way from the main door to every room, in every theme', () => {
  for (const make of [sampleFlat, smallFlat]) for (const theme of THEMES) {
    const flat = make(), items = furnish(flat, theme), ways = walkways(flat, items); assert.equal(ways.length, flat.rooms.length - 1, 'every room is reached');
    for (const w of ways) assert.ok(w.width >= CLEAR, `theme ${theme}: ${w.width} mm to ${w.kind} ${w.room}`);
  }
});
test('the measuring itself: walls, chairs and the floor between TV and sofa all count', () => {
  const flat = sampleFlat(); buildWalls(flat); const to = (items, id) => walkways(flat, items).find((w) => w.room === id), box = (type, x, y, w, d, turn = 0) => ({ type, room: 'r1', x, y, w, d, h: 800, turn });
  assert.ok(Math.abs(to([], 'r2').width - 1100) <= 50, 'the bare hall is 1.1 m wide');
  const chair = to([box('chair', 5000, 4500, 400, 400)], 'r2').width; assert.ok(chair > 600 && chair <= 700, `a chair in the hall leaves 700 mm, not ${chair}`);
  const across = [box('tv', 6610, 4000, 5700, 420, 90), box('sofa', 9840, 4000, 5700, 920, 270)]; assert.equal(to(across, 'r2').width, 0, 'no way to a bedroom through the TV corner');
});
test('a two-room flat still gets a bed, a wardrobe, a sofa and a table, none of them in a doorway', () => {
  for (const theme of THEMES) {
    const flat = smallFlat(), items = furnish(flat, theme), solid = items.filter((i) => !i.flat); for (const t of ['bed', 'wardrobe', 'sofa', 'dining']) assert.ok(solid.some((i) => i.type === t), `theme ${theme}: ${t}`);
    for (const o of flat.openings) { const door = o.dir === 'x' ? [o.from, o.at - 600, o.to, o.at + 600] : [o.at - 600, o.from, o.at + 600, o.to]; for (const i of solid) assert.ok(!meet(rectOf(i), door), `theme ${theme}: ${i.type} in the doorway of ${o.a}`); }
    const quiet = watching(items), table = solid.find((i) => i.type === 'dining'); assert.ok(!quiet || !meet(rectOf(table), quiet), 'the table is not between TV and sofa');
  }
});
test('correcting a swapped name furnishes both rooms again', () => {
  const flat = smallFlat(); flat.rooms[0].kind = 'main'; flat.rooms[1].kind = 'living'; setKind(flat, 'b', 'main'); setKind(flat, 'a', 'living');
  const items = furnish(flat, 1); assert.ok(items.some((i) => i.type === 'bed' && i.room === 'b')); assert.ok(items.some((i) => i.type === 'sofa' && i.room === 'a')); assert.ok(!items.some((i) => i.type === 'bed' && i.room === 'a'));
});
test('a doorway read on the wrong side of a corner is put where the rooms meet', () => {
  const flat = smallFlat(); Object.assign(flat.openings[0], { dir: 'x', at: 3200, from: 2300, to: 3150 }); buildWalls(flat); assert.equal(flat.openings[0].dir, 'y'); assert.ok(walkways(flat, []).find((w) => w.room === 'b').width >= CLEAR);
});
test('customers are told in plain words when a way is narrow or something was left out', () => {
  const flat = sampleFlat(), items = furnish(flat, 1); assert.equal(advice(flat, items, NAMES), '');
  const blocked = [...items, { type: 'plant', room: 'r1', x: 5000, y: 4850, w: 500, d: 500, h: 900, turn: 0 }]; assert.match(advice(flat, blocked, NAMES), /We could not keep a clear 90 cm way to the .*bedroom.* narrows to about \d+ cm/);
  assert.match(advice(flat, items.filter((i) => i.type !== 'dining'), NAMES), /We left out the dining table/);
  const thin = sampleFlat(); thin.rooms[0].rects[1][3] = 5000; thin.openings.find((o) => o.a === 'r5').at = 5250; assert.match(advice(thin, furnish(thin, 1), NAMES), /is only about 7\d cm wide before any furniture/);
  assert.match(readFileSync(new URL('../journey/instant.html', import.meta.url), 'utf8'), /id="wayNote"/);
});
test('the walkway code is public and sends nothing', () => {
  assert.ok(readFileSync(new URL('../deploy/public-pages.txt', import.meta.url), 'utf8').includes('journey/instant/walkways.js\n')); assert.doesNotMatch(readFileSync(new URL('../journey/instant/walkways.js', import.meta.url), 'utf8'), /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:/);
});
/* 29 Dec 2026: the four themes are four different layouts of one flat. */
test('the four themes put the TV, sofa and table in different places, and the kitchen pipes stay', () => {
  const near = (a, b) => a && b && a.turn === b.turn && Math.hypot(a.x - b.x, a.y - b.y) < 400;
  for (const [make, least] of [[sampleFlat, 2], [smallFlat, 1]]) { // a 3 m wide living room has only two walls for a TV
    const all = THEMES.map((theme) => { const items = furnish(make(), theme); return { items, of: (type) => items.find((i) => i.type === type) }; });
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) assert.ok(['tv', 'sofa', 'dining'].filter((t) => !(near(all[a].of(t), all[b].of(t)) || (!all[a].of(t) && !all[b].of(t)))).length >= least, `themes ${a + 1} and ${b + 1} look alike`);
    for (const p of all) assert.deepEqual(p.items.filter((i) => i.type === 'counter' || i.type === 'wc').map((i) => [i.x, i.y, i.turn]), all[0].items.filter((i) => i.type === 'counter' || i.type === 'wc').map((i) => [i.x, i.y, i.turn]), 'sink, hob and toilet stay in place');
  }
});
test('a double bed outside the main bedroom can be reached from both sides', () => {
  for (const theme of THEMES) { const flat = sampleFlat(), items = furnish(flat, theme); for (const b of items.filter((i) => i.type === 'bed' && i.double && flat.rooms.find((r) => r.id === i.room).kind === 'bedroom')) {
    const r = flat.rooms.find((q) => q.id === b.room).rects, q = rectOf(b), along = b.turn % 180 === 0 ? [q[0] - Math.min(...r.map((k) => k[0])), Math.max(...r.map((k) => k[2])) - q[2]] : [q[1] - Math.min(...r.map((k) => k[1])), Math.max(...r.map((k) => k[3])) - q[3]]; assert.ok(Math.min(...along) >= 499, `theme ${theme}: ${along}`); } }
});
test('layout 4 puts the long side of the table against a side wall, not on the TV wall, where the room allows it', () => {
  const flat = sampleFlat(), items = furnish(flat, 4), tv = items.find((i) => i.type === 'tv'), table = items.find((i) => i.type === 'dining');
  assert.ok(table.wall, 'the table stands against a wall'); assert.notEqual(table.turn % 180, tv.turn % 180);
  const q = rectOf(table), rects = flat.rooms.find((r) => r.id === table.room).rects, at = { 0: [q[1], 1], 90: [q[0], 0], 180: [q[3], 3], 270: [q[2], 2] }[table.turn];
  assert.ok(rects.some((k) => Math.abs(k[at[1]] - at[0]) < 5), 'its back touches the wall');
});
/* 31 Dec 2026: full-height curtains, a table at the window in layout 2, built-in cupboards without gaps. */
test('full-height curtains hang at living room and bedroom windows, and nothing stands in them', () => {
  for (const make of [sampleFlat, smallFlat]) for (const theme of THEMES) {
    const flat = make(), items = furnish(flat, theme), curtains = items.filter((i) => i.type === 'curtain'), wide = flat.windows.filter((w) => w.to - w.from > 700 && ['living', 'main', 'bedroom', 'study'].includes(flat.rooms.find((r) => r.id === w.room).kind));
    assert.equal(curtains.length, wide.length); for (const c of curtains) { assert.equal(c.h, 2600); for (const i of items) if (!i.flat && i.room === c.room) assert.ok(!meet(rectOf(c), rectOf(i)), `theme ${theme}: ${i.type} stands in the curtains`); }
  }
});
test('layout 2 dines at the window, with a picture on the bare wall', () => {
  const flat = sampleFlat(), items = furnish(flat, 2), table = items.find((i) => i.type === 'dining'), q = rectOf(table), win = flat.windows.filter((w) => w.room === table.room);
  assert.equal(table.seats, 3); assert.equal(items.filter((i) => i.type === 'chair' && Math.hypot(i.x - table.x, i.y - table.y) < 1200).length >= 3, true);
  assert.ok(win.some((w) => (w.dir === 'x' ? Math.min(Math.abs(q[1] - w.at), Math.abs(q[3] - w.at)) : Math.min(Math.abs(q[0] - w.at), Math.abs(q[2] - w.at))) < 160), 'the table is at the window');
  const art = items.find((i) => i.type === 'art-panel'); assert.ok(art && art.room === table.room);
});
test('a room drawn as overlapping rectangles is not counted twice, so nothing stands in a wall', () => {
  const flat = smallFlat(); flat.rooms[0].rects = [[3200, 100, 6200, 5300], [3200, 4000, 4900, 7900]];
  const inside = (x, y) => flat.rooms[0].rects.some((k) => x >= k[0] && x <= k[2] && y >= k[1] && y <= k[3]);
  for (const theme of THEMES) for (const i of furnish(flat, theme).filter((k) => k.room === 'a' && !k.flat)) { const q = rectOf(i); for (const [x, y] of [[q[0], q[1]], [q[2], q[1]], [q[0], q[3]], [q[2], q[3]]]) assert.ok(inside(x + (x < i.x ? 5 : -5), y + (y < i.y ? 5 : -5)), `theme ${theme}: ${i.type} stands in a wall`); }
});
