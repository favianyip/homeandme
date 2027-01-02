// The Rooms page in a flat with slanted or round walls: every correction by hand keeps the true walls, and none of them makes or loses floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bendWall, bent, formatOf, onFloor, outlineOf, trueArea } from '../journey/instant/bends.js';
import { drawBent, shared } from '../journey/instant/bent-edit.js';
import { confirmed } from '../journey/instant/confirmed.js';
import { doubts, question, settle, showStraight } from '../journey/instant/doubts.js';
import { addDoor, addWindow, boxRoom, cutRoom, joinRooms, linkRooms, neighbours, removeRoom, resize, setKind, setMainDoor, setWide } from '../journey/instant/edit.js';
import { buildWalls } from '../journey/instant/layout.js';
import { beside, boxAround, far, long, mix, within } from '../journey/instant/shapes.js';
import { SHAPES, bentFlat, plainFlat } from './helpers/bent-flats.mjs';

const copy = (v) => JSON.parse(JSON.stringify(v)), byId = (f, id) => f.rooms.find((r) => r.id === id);
const flats = (shape, from = 6100, most = 8) => { const out = []; for (let k = from; out.length < most && k < from + 40; k++) { const t = bentFlat(k, shape); if (t) out.push({ ...t, seed: k }); } return out; };
/** The spots of a grid over these rooms where one of them has floor. */
function floor(rooms) {
  const q = boxAround(rooms.flatMap((r) => outlineOf(r).flat())), on = new Set(); for (let x = Math.floor(q[0] / 50) * 50 + 21; x < q[2]; x += 50) for (let y = Math.floor(q[1] / 50) * 50 + 23; y < q[3]; y += 50) if (rooms.some((r) => onFloor(r, x, y))) on.add(x + ',' + y); return on;
}
const lost = (a, b) => [...a].filter((p) => !b.has(p)).length;
/** The true outline closes and holds the same floor as rects and bends together. */
function whole(r, why) { const l = outlineOf(r); assert.ok(l, why + ': the outline is open'); assert.ok(Math.abs(trueArea(r) - r.area) < 0.4, `${why}: ${trueArea(r)} m2 is called ${r.area}`); for (const q of r.rects) assert.ok(within(l, (q[0] + q[2]) / 2, (q[1] + q[3]) / 2), why + ': floor outside the walls'); }
const solid = (walls, x, y, z = 2500) => walls.some((b) => b[4] <= z && b[5] > z && x > b[0] && x < b[2] && y > b[1] && y < b[3] && (!b[7] || within([b[7]], x, y)));

for (const shape of SHAPES.slice(1)) {
  test(`dividing a room keeps its true walls: ${shape}`, () => {
    let done = 0; for (const t of flats(shape)) for (const upright of [true, false]) for (const part of [0.3, 0.5, 0.7]) {
      const f = copy(t.flat), r = byId(f, t.room), was = floor([r]), q = boxAround(outlineOf(r).flat()), x = q[0] + (q[2] - q[0]) * part, y = q[1] + (q[3] - q[1]) * part, line = upright ? [[x, q[1]], [x + 40, q[3]]] : [[q[0], y], [q[2], y + 40]], m = mix(...line, 0.5); if (!onFloor(r, ...m)) continue;
      const first = copy(f), fresh = cutRoom(f, ...line), why = `${t.seed} ${upright} ${part}`; if (!fresh) { assert.deepEqual(f, first, why); continue; } done++; const now = [r, fresh]; now.forEach((v) => whole(v, why));
      assert.ok(lost(was, floor(now)) + lost(floor(now), was) <= 4, `${why}: floor was lost or made`); const its = floor([fresh]); assert.ok(![...floor([r])].some((p) => its.has(p)), why + ': two rooms on one spot'); assert.equal(f.format, formatOf(f));
      const o = f.openings.at(-1), walls = buildWalls(f), mid = (o.from + o.to) / 2; for (const s of [o.from + 60, mid, o.to - 60]) assert.ok(!solid(walls, ...(o.dir === 'x' ? [s, o.at] : [o.at, s])), why + ': a wall was built on the line');
      joinRooms(f, fresh.id, r.id); whole(byId(f, r.id), why + ' joined again'); const one = floor([byId(f, r.id)]); assert.ok(lost(was, one) <= 4 && lost(one, was) <= 80, why + ': joined again it is another room');   // a thin wall between its own two arms goes too, as it does between straight rooms
    } assert.ok(done >= 10, `only ${done} lines divided a room`);
  });
}
test('a box takes a room out of a bent room, the bend in it or beside it', () => {
  let done = 0, held = 0; for (const shape of ['corner', 'bay', 'round', 'slant']) for (const t of flats(shape)) for (const corner of [0, 1, 2, 3]) {
    const f = copy(t.flat), r = byId(f, t.room), was = floor(f.rooms), q = boxAround(outlineOf(r).flat()), w = (q[2] - q[0]) * 0.55, h = (q[3] - q[1]) * 0.45, p = [corner % 2 ? q[2] - w : q[0] - 200, corner > 1 ? q[3] - h : q[1] - 200], first = copy(f), fresh = boxRoom(f, p, [p[0] + w + 200, p[1] + h + 200]), why = `${shape} ${t.seed} ${corner}`;
    if (!fresh) { assert.deepEqual(f, first, why); continue; } done++; if (fresh.bends) held++; f.rooms.forEach((v) => whole(v, why)); const now = floor(f.rooms); assert.ok(lost(was, now) + lost(now, was) <= 4, why);
  } assert.ok(done > 20 && held > 5, `${done} boxes, ${held} with a bend`);
});
test('rooms on both sides of a slanted wall: neighbours, a door, an open side, joined', () => {
  let n = 0; for (const t of flats('inner', 7000, 12)) {
    const f = copy(t.flat), line = f.rooms.flatMap((a, i) => f.rooms.slice(i + 1).flatMap((b) => shared(a, b).map((l) => ({ a, b, l }))))[0]; assert.ok(line, `${t.seed}: no shared slanted wall`); const { a, b, l } = line; n++;
    f.openings = f.openings.filter((o) => ![o.a, o.b].every((id) => [a.id, b.id].includes(id))); const d = addDoor(f, ...mix(l[0], l.at(-1), 0.5)); assert.deepEqual([d.a, d.b].sort(), [a.id, b.id].sort()); assert.ok(d.path && long(d.path) > 700 && long(d.path) < 870, `${t.seed}`);
    let walls = buildWalls(f); const c = mix(d.path[0], d.path.at(-1), 0.5); assert.ok(!solid(walls, ...c, 1000)); assert.ok(solid(walls, ...c, 2500), 'the wall above the door stays'); setWide(f, d, true); walls = buildWalls(f); assert.ok(long(d.path) > 900); assert.ok(!solid(walls, ...mix(d.path[0], d.path.at(-1), 0.5))); setWide(f, d, false); assert.ok(long(d.path) < 870);
    f.openings = f.openings.filter((o) => o !== d); if (neighbours(f, a.id).includes(b)) { const was = floor([a, b]), [one, two] = [copy(a), copy(b)]; joinRooms(f, b.id, a.id); const r = byId(f, a.id); whole({ ...r, area: trueArea(r) }, `${t.seed}`); assert.equal(lost(was, floor([r])), 0, `${t.seed}: floor lost`); assert.ok(r.area - one.area - two.area < 2.5 && r.area > one.area + two.area, `${t.seed}: ${one.area} and ${two.area} became ${r.area}`); assert.ok(onFloor(r, ...mix(l[0], l.at(-1), 0.5))); }
  } assert.ok(n >= 6, `${n} flats`);
});
test('a window and a main door can be put in a slanted or round outer wall', () => {
  for (const shape of ['corner', 'bay', 'round', 'slant']) for (const t of flats(shape)) {
    const f = copy(t.flat), i = (t.path.length - 1) >> 1, m = mix(t.path[i], t.path[i + 1], 0.5), near = (path) => path.some((_, j) => j && far(mix(path[j - 1], path[j], 0.5), m) < 1500), r = t.room; if (t.path.some((p, j) => j && (p[0] === t.path[j - 1][0] || p[1] === t.path[j - 1][1]) && j === i + 1)) continue;
    f.windows = f.windows.filter((w) => w.room !== r); const w = addWindow(f, ...m); assert.ok(w && w.path && near(w.path), `${shape} ${t.seed}: window`); assert.equal(w.room, r); assert.ok(!solid(buildWalls(f), ...mix(w.path[0], w.path[1], 0.5), 1500)); addWindow(f, ...m); assert.equal(f.windows.filter((v) => v.room === r).length, 1, 'the second takes the place of the first');
    assert.ok(setMainDoor(f, ...m)); const d = f.openings.at(-1); assert.ok(d.path && near(d.path), `${shape} ${t.seed}: door`); assert.equal(f.windows.filter((v) => v.room === r).length, 0, 'no window where the door is'); assert.equal(f.openings.filter((o) => o.a === 'out' || o.b === 'out').length, 1);
  }
});
test('a new size moves every measure alike, also what was seen on the plan', () => {
  const t = flats('bay')[0], f = copy(t.flat); f.bent = [{ box: [0, 0, 100, 200], line: [[0, 0], [100, 200]] }]; f.straight = copy(f.bent); f.unread = [{ box: [0, 0, 100, 200], at: [50, 100], rects: [[0, 0, 100, 200]] }]; const was = copy(f); resize(f, f.sqm * 4);
  const same = (a, b, by) => assert.ok(Math.abs(a - 2 * b) <= by, `${a} is not twice ${b}`), all = (v) => JSON.stringify(v).match(/-?\d+(\.\d+)?/g).map(Number); for (const k of ['bent', 'straight', 'unread']) all(f[k]).forEach((v, i) => same(v, all(was[k])[i], 1));
  f.rooms.forEach((r, i) => { for (const k of ['rects', 'bends']) if (r[k]) all(r[k]).forEach((v, j) => same(v, all(was.rooms[i][k])[j], 1)); }); f.windows.forEach((w, i) => w.path && all(w.path).forEach((v, j) => same(v, all(was.windows[i].path)[j], 1))); f.rooms.forEach((r) => whole({ ...r, area: trueArea(r) }, r.id)); buildWalls(f);
});
test('other names and a room taken away', () => {
  for (const t of flats('inner', 7000, 6)) { const f = copy(t.flat), o = f.openings.find((v) => v.path); if (!o) continue; setWide(f, o, true); delete o.side; const long0 = long(o.path), other = byId(f, o.a).kind === 'living' ? o.b : o.a; for (const id of [o.a, o.b]) byId(f, id).kind = 'living'; setKind(f, other, 'bath'); assert.ok(!o.wide && long(o.path) < 870); setKind(f, other, 'hall'); assert.ok(o.wide && Math.abs(long(o.path) - long0) < 2); }
  const t = flats('corner')[0], f = copy(t.flat); removeRoom(f, t.room); assert.equal(f.format, 'hnm-flat-v1'); assert.ok(!bent(f));
});
test('a room with only a slanted wall to its neighbour still gets a way in', () => {
  let n = 0; for (const t of flats('inner', 7000, 12)) { const f = copy(t.flat), o = f.openings.find((v) => v.path); if (!o) continue; f.openings = f.openings.filter((v) => v !== o); linkRooms(f); const met = new Set(['out']); for (let k = 0; k < met.size;) { k = met.size; for (const v of f.openings) if (met.has(v.a) !== met.has(v.b)) { met.add(v.a); met.add(v.b); } } assert.equal(met.size, f.rooms.length + 1, `${t.seed}`); n++; } assert.ok(n > 3);
});
test('a wall seen on the plan is drawn where it is, from its outer face', () => {
  let n = 0, all = 0; for (const shape of ['corner', 'bay', 'round']) for (const t of flats(shape, 6200, 12)) {
    const f = plainFlat(t.seed), r = byId(t.flat, t.room), hand = onFloor(r, ...mix(...beside(t.path.slice(0, 2), 60, 1), 0.5)) ? -1 : 1, way = hand > 0 ? t.path : t.path.slice().reverse(), first = copy(f); all++;
    const made = drawBent(f, { line: beside(way, 150, 1).map((p) => p.map(Math.round)) }); if (!made) { assert.deepEqual(f, first); continue; } assert.equal(made.id, t.room, `${shape} ${t.seed}`); n++; assert.ok(Math.abs(made.area - r.area) < 0.35, `${shape} ${t.seed}: ${made.area} m2, drawn ${r.area}`); assert.equal(f.format, 'hnm-flat-v2');
  } assert.ok(n >= all * 0.9, `${n} of ${all}`);
});
test('a corrected bent flat goes out with the request and comes back the same', () => {
  const t = flats('round')[0], f = copy(t.flat); setMainDoor(f, ...mix(t.path[0], t.path.at(-1), 0.5)); const back = JSON.parse(JSON.stringify(f)); assert.deepEqual(buildWalls(back), buildWalls(f)); const sent = confirmed(f); assert.equal(sent.format, 'hnm-flat-v2'); assert.ok(sent.rooms.some((r) => r.bends)); assert.ok(sent.openings.some((o) => o.path));
});
test('a wall the customer chose to see straight goes with the request, and a flat without one sends the same text as before', () => {
  const t = flats('corner')[0], f = plainFlat(t.seed), plain = JSON.stringify(confirmed(f)), b = boxAround(t.path).map(Math.round); f.straight = []; assert.equal(JSON.stringify(confirmed(f)), plain); f.straight = [{ box: b, line: t.path }];
  const sent = confirmed(f); assert.deepEqual(sent.straight, [{ room: t.room, box: b, line: t.path }]); delete sent.straight; assert.equal(JSON.stringify(sent), plain); const g = copy(t.flat); g.straight = copy(f.straight); assert.equal(confirmed(g).format, 'hnm-flat-v2'); assert.equal(confirmed(g).straight.length, 1);
});
test('walls at about 45 degrees and very short slants keep their place', () => {
  const room = (w, h) => ({ rooms: [{ id: 'r1', kind: 'living', rects: [[0, 0, w, h]], area: (w * h) / 1e6 }], openings: [], windows: [] });
  for (let a = 500; a < 2400; a += 90) for (const b of [a - 13, a - 1, a, a + 1, a + 13]) { const f = room(5000, 6000), r = bendWall(f, 'r1', [[0, b], [a, 0]]); assert.ok(r, `${a} by ${b}`); assert.ok(Math.abs(trueArea(r) - 30 + (a * b) / 2e6) < 0.02, `${a} by ${b}`); }
  for (const d of [690, 795, 879]) for (const [e, g] of [[d + 20, d + 130], [d, d], [d + 1, d - 1]]) assert.ok(bendWall(room(6150, 5750), 'r1', [[440, 0], [440 + e, -d], [5840 - g, -d], [5840, 0]]), `bay ${d} ${e} ${g}`);
  const thin = bendWall(room(7000, 6000), 'r1', [[0, 6000], [200, 0]]); assert.ok(Math.abs(trueArea(thin) - 41.4) < 0.02);
});
test('a wall shown straight keeps no window that the plan does not have', () => {
  const box = [6716, 1585, 8455, 3479], flat = (as) => ({ ...plainFlat(flats('corner')[0].seed), bent: [{ box, line: [[6716, 1585], [8455, 3479]], as }], windows: [{ room: 'r2', dir: 'x', at: 1706, from: 5204, to: 6684 }, { room: 'r2', dir: 'x', at: 1706, from: 6844, to: 8208 }, { room: 'r2', dir: 'y', at: 8268, from: 1766, to: 3266 }] });
  const shown = (as) => { const f = flat(as); showStraight(f, { at: 0 }); assert.equal(f.straight.length, 1); return f.windows.map((w) => !!w.unsure); };
  assert.deepEqual(shown('wall'), [false]); assert.deepEqual(shown('glass'), [false, false, false]); assert.deepEqual(shown(''), [false, true, true]);
});
test('the question about a slanted or round wall: drawn as it is, or shown straight, and both can be told apart afterwards', () => {
  const t = flats('bay', 6200)[0], out = (way) => beside(way, 150, 1).map((p) => p.map(Math.round)), r = byId(t.flat, t.room), line = onFloor(r, ...mix(...beside(t.path.slice(0, 2), 60, 1), 0.5)) ? out(t.path.slice().reverse()) : out(t.path), f = plainFlat(t.seed); f.bent = [{ box: boxAround(line), line }]; const d = doubts(f)[0]; assert.equal(d.what, 'bent');
  const q = question(f, d); assert.deepEqual([q.yes, q.no], ['Show it as drawn', 'Show it straight']); const g = copy(f); settle(f, d); assert.equal(f.format, 'hnm-flat-v2'); assert.equal(f.bent.length, 0); assert.ok(!f.straight); showStraight(g, d); assert.equal(g.bent.length, 0); assert.equal(confirmed(g).format, 'hnm-flat-v1'); assert.equal(confirmed(g).straight.length, 1);
  const h = plainFlat(t.seed); h.bent = [{ box: [-9e4, -9e4, -8e4, -8e4], line: [[-9e4, -8e4], [-8e4, -9e4]] }]; const o = question(h, doubts(h)[0]); assert.equal(o.yes, 'Show it straight'); assert.ok(!o.no && o.team); settle(h, doubts(h)[0]); assert.equal(h.straight.length, 1); assert.ok(!bent(h));
});
test('every room of a right-angled flat has a closed outline to draw', () => { for (let k = 6000; k < 6060; k++) for (const r of plainFlat(k).rooms) assert.ok(outlineOf(r), `${k} ${r.id}`); });

test('a slanted wall drawn as glass gets a window over its full length, also where the reader saw only a part of it', () => {
  const r = { id: 'r1', kind: 'main', area: 12, rects: [[0, 0, 4000, 3000]] }, part = { room: 'r1', dir: 'y', at: 0, from: 700, to: 1200, out: -1 };
  for (const as of ['glass', 'wall', '']) {
    const f = { format: 'hnm-flat-v1', rooms: [copy(r)], openings: [], windows: [{ ...part }] }; assert.ok(drawBent(f, { line: [[-106, 1394], [1394, -106]], thick: 150, as }));
    const on = f.windows.filter((w) => w.path), long = (w) => Math.hypot(w.path.at(-1)[0] - w.path[0][0], w.path.at(-1)[1] - w.path[0][1]);
    assert.equal(on.length, as === 'wall' ? 0 : 1); if (as === 'glass') assert.ok(long(on[0]) > 1500 && !on[0].unsure, `${long(on[0])} mm`); if (as === '') assert.ok(long(on[0]) > 1500 && on[0].unsure);
  }
  // the window goes on along the straight wall beside it: that piece stays
  const f = { format: 'hnm-flat-v1', rooms: [copy(r)], openings: [], windows: [{ ...part, dir: 'x', from: 700, to: 2600 }] }; assert.ok(drawBent(f, { line: [[-106, 1394], [1394, -106], [1900, -106]], thick: 150, as: 'glass' }));
  assert.ok(f.windows.length > 1, JSON.stringify(f.windows)); assert.ok(Math.max(...f.windows.map((w) => (w.path ? w.path.at(-1)[0] : w.to))) > 1800);
});
