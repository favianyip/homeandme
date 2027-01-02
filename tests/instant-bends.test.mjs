// Slanted and round walls: the true outline is kept, walls follow it, and a right-angled flat is untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arc, bendWall, bent, formatOf, onFloor, outlineOf, trueArea, wallEdges } from '../journey/instant/bends.js';
import { confirmed, MOST } from '../journey/instant/confirmed.js';
import { buildWalls, furnish, rectOf } from '../journey/instant/layout.js';
import { buildModel } from '../journey/instant/model.js';
import { LOOKS } from '../journey/instant/looks.js';
import { boxAround, nearest, within } from '../journey/instant/shapes.js';
import { walkways } from '../journey/instant/walkways.js';
import { SHAPES, bentFlat, plainFlat } from './helpers/bent-flats.mjs';

const room = () => ({ rooms: [{ id: 'r1', kind: 'living', rects: [[0, 0, 4000, 5000]], area: 20 }], openings: [], windows: [{ room: 'r1', dir: 'x', at: 0, out: -1, from: 800, to: 3200 }] });
const bend = (path) => { const f = room(), r = bendWall(f, 'r1', path); return { f, r }; };
const near = (a, b, by, why) => assert.ok(Math.abs(a - b) <= by, `${why || ''} ${a} is not ${b}`);

test('a wall across a corner, a bay, a round bay and a slightly slanted wall have the right floor area', () => {
  near(bend([[0, 1500], [1500, 0]]).r.area, 20 - 1.125, 0.01); near(bend([[600, 0], [1200, -600], [2800, -600], [3400, 0]]).r.area, 20 + 1.32, 0.01); near(bend([[0, 0], [4000, 350]]).r.area, 20 - 0.7, 0.01);
  near(bend(arc([4000, 0], [4000, 5000], -2500)).r.area, 20 + (Math.PI * 6.25) / 2, 0.05, 'half a circle');
});

test('the right-angled floor of a bent room lies inside its true walls', () => {
  const { r } = bend(arc([500, 0], [3500, 0], 900)), line = outlineOf(r); for (const q of r.rects) for (const [x, y] of [[q[0] + 1, q[1] + 1], [q[2] - 1, q[1] + 1], [q[2] - 1, q[3] - 1], [q[0] + 1, q[3] - 1]]) assert.ok(within(line, x, y)); near(trueArea(r), r.area, 0.001);
});

test('a window goes with its wall: three in a bay, one in a curve, shorter beside a cut corner', () => {
  const bay = bend([[600, 0], [1200, -600], [2800, -600], [3400, 0]]).f.windows; assert.equal(bay.length, 3); assert.equal(bay.filter((w) => w.path).length, 2); assert.deepEqual(bay.find((w) => !w.path), { room: 'r1', dir: 'x', at: -600, out: -1, from: 1200, to: 2800 });
  const curve = bend(arc([500, 0], [3500, 0], -900)).f.windows; assert.equal(curve.length, 1); assert.ok(curve[0].path.length > 5); assert.equal(curve[0].out, -1); assert.equal(bend([[0, 1500], [1500, 0]]).f.windows[0].from, 1500);
});

test('a line that does not fit changes nothing', () => {
  const f = room(), was = JSON.stringify(f); assert.equal(bendWall(f, 'r1', [[2000, 2000], [2500, 2500]]), null); assert.equal(bendWall(f, 'r1', [[0, 1000], [5000, 2500], [0, 4000], [4000, 4500]]), null); assert.equal(JSON.stringify(f), was);
  const g = plainFlat(6002), o = g.openings.find((d) => !d.wide && d.a !== 'out' && d.b !== 'out'), kept = JSON.stringify(g), m = (o.from + o.to) / 2, at = (t, v) => (o.dir === 'x' ? [t, v] : [v, t]);
  for (const id of [o.a, o.b]) for (const s of [1, -1]) { const h = JSON.parse(kept), r = bendWall(h, id, [at(m - 600, o.at), at(m, o.at + s * 900), at(m + 600, o.at)]); if (r) assert.ok(!h.rooms.some((q) => q !== r && onFloor(q, ...at(m, o.at + s * 700)) && onFloor(r, ...at(m, o.at + s * 700))), 'two rooms on one floor'); }
});

test('only a flat with a bend gets the new format name', () => { const f = room(); assert.equal(formatOf(f), 'hnm-flat-v1'); assert.ok(!bent(f)); bendWall(f, 'r1', [[0, 1500], [1500, 0]]); assert.equal(f.format, 'hnm-flat-v2'); });

/** Solid, open or too thick, compared with the true outline on a grid, 2.5 m up, where only open sides have no wall. */
function faults(flat) {
  const walls = buildWalls(flat).filter((b) => b[4] <= 2500 && b[5] > 2500), loops = flat.rooms.flatMap(outlineOf), lines = loops.flatMap((l) => l.map((p, i) => [p, l[(i + 1) % l.length]])), q = boxAround(loops.flat()), n = { onFloor: 0, open: 0, thick: 0 }, from = (v) => Math.floor((v - 200) / 47) * 47 + 0.3;
  for (let x = from(q[0]); x < q[2] + 200; x += 47) for (let y = from(q[1]); y < q[3] + 200; y += 47) {
    const floor = within(loops, x, y), solid = walls.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3] && (!b[7] || within([b[7]], x, y))); if (floor) { if (solid) n.onFloor++; continue; } const d = Math.min(...lines.map(([a, b]) => nearest(a, b, [x, y]).far)); if (d < 105 && !solid) n.open++; if (d > 160 && solid) n.thick++;
  } return n;
}
for (const shape of SHAPES.slice(1)) test(`walls follow the true outline of invented flats: ${shape}`, () => {
  let made = 0; for (let seed = 6000; seed < 6008; seed++) { const t = bentFlat(seed, shape); if (!t) continue; made++; const a = faults(plainFlat(seed)), b = faults(t.flat); assert.ok(b.onFloor <= a.onFloor + 2 && b.open <= a.open + 3 && b.thick <= a.thick + 8, `${shape} ${seed} ${JSON.stringify([a, b])}`); } assert.ok(made > 5);
});

test('no paper-thin leftovers stand in front of a slanted wall', () => {
  for (const seed of [7005, 7039]) { const t = bentFlat(seed, 'inner'), r = t.flat.rooms.find((q) => q.id === t.room), walls = buildWalls(t.flat), [a, b] = t.path; for (let i = 60; i < 300; i++) { const p = [a[0] + ((b[0] - a[0]) * i) / 360, a[1] + ((b[1] - a[1]) * i) / 360]; for (const y of [4, 8, 12]) if (onFloor(r, p[0], p[1] - y)) assert.ok(!walls.some((w) => w[7] && within([w[7]], p[0], p[1] - y)), `${seed} ${i} ${y}`); } }
});

test('furniture stays inside the true walls, ways are measured to them, and the 3D model is built', () => {
  const materials = new Proxy({}, { get: () => ({}) }); for (const shape of SHAPES.slice(1)) { const t = bentFlat(6002, shape); if (!t) continue; for (const theme of [1, 2, 3, 4]) { const items = furnish(t.flat, theme); for (const i of items.filter((p) => !p.flat)) { const q = rectOf(i), r = t.flat.rooms.find((k) => k.id === i.room); for (const p of [[q[0] + 2, q[1] + 2], [q[2] - 2, q[1] + 2], [q[2] - 2, q[3] - 2], [q[0] + 2, q[3] - 2]]) assert.ok(onFloor(r, ...p), `${shape} ${theme} ${i.type} stands in a wall`); } assert.ok(walkways(t.flat, items).every((w) => w.walls > 0), 'every room is reached'); if (theme === 1) assert.ok(buildModel(t.flat, items, LOOKS.scandinavian, materials).group.children.length > 5); } }
});

test('the steps along a bend are not walls', () => { const { r } = bend([[0, 1500], [1500, 0]]); assert.equal(wallEdges(r).length, 4); });

test('the request carries the bends and the new format name, and a right-angled flat goes out with the same text as before', () => {
  const f = bentFlat(6002, 'round').flat; buildWalls(f); const sent = confirmed(f); assert.equal(sent.format, 'hnm-flat-v2'); assert.ok(sent.rooms.some((r) => r.bends) && sent.windows.some((w) => w.path)); assert.ok(JSON.stringify(sent).length < MOST / 2, 'a curve fits in the request');
  const again = structuredClone(sent); assert.deepEqual(buildWalls(again), buildWalls(f), 'the same walls come out on the other side');
  const plain = { rooms: [{ id: 'r1', kind: 'living', area: 20, rects: [[0, 0, 4000, 5000]] }], openings: [{ a: 'out', b: 'r1', dir: 'x', at: 5050, from: 500, to: 1450, unsure: true }], windows: [{ room: 'r1', dir: 'x', at: 0, out: -1, from: 800, to: 3200, sill: 900, head: 2350, depth: 110 }] };
  assert.equal(JSON.stringify(confirmed(plain)), '{"format":"hnm-flat-v1","rooms":[{"id":"r1","kind":"living","area":20,"rects":[[0,0,4000,5000]]}],"openings":[{"a":"out","b":"r1","dir":"x","at":5050,"from":500,"to":1450}],"windows":[{"room":"r1","dir":"x","at":0,"out":-1,"from":800,"to":3200,"sill":900,"head":2350,"depth":110}]}');
});
