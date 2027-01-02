// Slanted and round walls, and floor no room covers, must be asked about. Invented plans only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPlan } from '../journey/instant/read-plan.js';
import { oddShapes } from '../journey/instant/odd-shapes.js';
import { sample } from '../scripts/synthetic/score.mjs';
import { bend } from '../scripts/synthetic/bend.mjs';

/** Reads invented plan n, bent or as it is: { flat, made, odd }, all in the reader's own mm. */
function look(n, bent) {
  const s = sample(n), made = bent ? bend(s, n) : null, { rgba, W, H, words } = s.pic, kept = Uint8ClampedArray.from(rgba), flat = readPlan(rgba, W, H, { sqm: s.flat.sqm, words }); assert.ok(flat.ok);
  return { flat, made, odd: oddShapes(kept, W, H, flat, words) };
}

for (const [n, kind] of [[8102, 'bay'], [8103, 'round']]) test(`a ${kind} window is found once, with its line along the wall`, () => {
  const { made, odd } = look(n, true); assert.equal(made.kind, kind); assert.equal(odd.bent.length, 1); const { box, line } = odd.bent[0];
  assert.ok(line.length > 3); for (const [x, y] of line) assert.ok(x >= box[0] - 2 && x <= box[2] + 2 && y >= box[1] - 2 && y <= box[3] + 2);
});
test('a slanted corner is found', () => { const { made, odd } = look(8106, true); assert.equal(made.kind, 'slant'); assert.equal(odd.bent.length, 1); });
test('straight plans get no such question, and a room that was not read does', () => {
  const { flat, odd } = look(8000, false); assert.deepEqual(odd, { strays: odd.strays, cut: false, bent: [], unread: [] }); assert.ok(odd.strays < 0.1);
  const s = sample(8000), gone = flat.rooms.find((r) => r.kind === 'main'); flat.rooms = flat.rooms.filter((r) => r !== gone); flat.windows = flat.windows.filter((w) => w.room !== gone.id); flat.openings = flat.openings.filter((o) => o.a !== gone.id && o.b !== gone.id);
  const { unread } = oddShapes(s.pic.rgba, s.pic.W, s.pic.H, flat, s.pic.words), [x0, y0, x1, y1] = gone.rects[0], x = (x0 + x1) / 2, y = (y0 + y1) / 2; const size = (l) => l.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6; assert.ok(unread.some((u) => Math.abs(size(u.rects) - size(gone.rects)) < size(gone.rects) * 0.15));
  assert.ok(unread.some(({ box: q, at }) => x > q[0] && x < q[2] && y > q[1] && y < q[3] && at[0] > x0 && at[0] < x1 && at[1] > y0 && at[1] < y1));
});
test('a plan cut through its rooms, and a second home beside the first, are noticed', () => {
  const W = 900, H = 600, mm = 15, pic = () => new Uint8ClampedArray(W * H * 4).fill(255), bar = (px, x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) px.fill(0, (y * W + x0) * 4, (y * W + x1) * 4); for (let i = 3; i < px.length; i += 4) px[i] = 255; };
  const flat = { mmPerPx: mm, rooms: [{ id: 'r1', kind: 'living', rects: [[1650, 1650, 4950, 4950]] }], openings: [], windows: [] }, home = (px, x) => { bar(px, x, 100, x + 240, 110); bar(px, x, 330, x + 240, 340); bar(px, x, 100, x + 10, 340); };
  const whole = pic(); home(whole, 100); bar(whole, 330, 100, 340, 340); assert.equal(oddShapes(whole, W, H, flat).cut, false); assert.equal(oddShapes(whole, W, H, flat).strays, 0);
  const half = pic(); home(half, 100); assert.equal(oddShapes(half, W, H, flat).cut, true);
  home(whole, 500); bar(whole, 730, 100, 740, 340); assert.ok(oddShapes(whole, W, H, flat).strays > 0.4);
});
