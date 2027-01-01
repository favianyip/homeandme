import test from 'node:test';
import assert from 'node:assert/strict';
import { readGate } from '../journey/instant/by-words.js';

// a home of 6 x 4 m at 20 mm per pixel, with a door of 0.9 m in its bottom wall, and round it a white margin
const W = 400, H = 340, M = 40, mm = 20;
function sheet({ gate }) {
  const g = new Uint8Array(W * H).fill(255), dot = (x, y) => { g[Math.round(y) * W + Math.round(x)] = 0; }, line = 40 + 200, hinge = 260, r = 45;
  for (let x = 40; x <= 340; x++) { dot(x, 40); dot(x, line); } for (let y = 40; y <= line; y++) { dot(40, y); dot(340, y); }
  const leaf = (x, turn, side, len) => { for (let k = 0; k <= len; k += 0.5) dot(x, line + side * k); for (let d = 0; d <= 90; d += 0.5) dot(x + turn * len * Math.cos((d * Math.PI) / 180), line + side * len * Math.sin((d * Math.PI) / 180)); };
  leaf(hinge, -1, -1, r); if (gate === 'one') leaf(hinge, -1, 1, r); if (gate === 'two') { leaf(hinge, -1, 1, 22); leaf(hinge - r, 1, 1, 22); } if (gate === 'same side') leaf(hinge - r, 1, -1, r);
  const thin = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 3 || y < 3 || x > W - 4 || y > H - 4) return false; const p = y * W + x; for (const d of [1, W]) for (const e of [-1, 0, 1]) { const v = g[p + e * d]; if (v < 225 && g[p + (e - 2) * d] - v > 12 && g[p + (e + 2) * d] - v > 12) return true; } return false; };
  return [thin, (x, y) => g[Math.round(y) * W + Math.round(x)] < 190];
}
const home = (kind = 'living') => ({ rooms: [{ id: 'r1', kind, area: 24, rects: [[0, 0, 6000, 4000]] }], openings: [], windows: [] });
const read = (flat, look, kind = 'living') => readGate(flat, ...sheet(look), W, H, M, mm, [{ kind, x: 150, y: 100 }]);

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
  assert.equal(readGate(flat, ...sheet({ gate: 'one' }), W, H, M, mm, [{ kind: 'living', x: 150, y: 100 }, { kind: 'kitchen', x: 150, y: 250 }]), false);
});
