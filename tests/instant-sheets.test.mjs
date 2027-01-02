// 1 Jan 2027: black and white sheets read by their printed names, photos of a plan, and the corrections a customer can make.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

import { printedArea } from '../journey/instant/area.js';
import { readPlan } from '../journey/instant/read-plan.js';
import { openWays, printedRooms, soundDoors, splitNamedRooms, yardDoors } from '../journey/instant/by-words.js';
import { addRoom, linkRooms, missing, setMainDoor } from '../journey/instant/edit.js';
import { doubtNames, oneOfEach, takeNames } from '../journey/instant/doubts.js';
import { growRoom } from '../journey/instant/grow.js';
import { bedrooms, lettersOnly, paintOver, readWords, spelled } from '../journey/instant/lettering.js';
import { freeBalcony, freePassage } from '../journey/instant/run-on.js';
import { picturePdf } from '../journey/instant/small-pdf.js';
import { cornersOf, flatten, pull, straighten } from '../journey/instant/straight.js';
import { sample, trial } from '../scripts/synthetic/score.mjs';

const at = (t, x, y) => ({ t, x, y }), room = (id, kind, ...rects) => ({ id, kind, rects, area: rects.reduce((n, q) => n + ((q[2] - q[0]) * (q[3] - q[1])) / 1e6, 0) });

test('words that stand together name one room, and a place outside the flat is not a room', () => {
  const marks = printedRooms([at('MAIN', 100, 100), at('BEDROOM', 100, 120), at('BEDROOM', 300, 100), at('KITCHEN/', 500, 100), at('DINING', 500, 120), at('BATH/', 700, 100), at('WC', 700, 120), at('BATH/', 700, 190), at('WC', 700, 210), at('LIVING', 100, 400), at('ACCESS', 100, 600), at('BALCONY', 170, 600), at('2900', 50, 50)], 15);
  assert.deepEqual(marks.map((m) => m.kind), ['main', 'bedroom', 'kitchen', 'bath', 'bath', 'living', 'air']);
});

test('two bathrooms side by side keep their own names, also when a toilet hides part of one', () => {
  const baths = (words) => printedRooms(words, 15).filter((m) => m.kind === 'bath').map((m) => Math.round(m.x));
  assert.deepEqual(baths([at('BATH', 797, 365), at('WC', 723, 387), at('WC', 797, 403)]), [797, 723]);
  assert.deepEqual(baths([at('WC', 300, 382), at('C', 806, 382), at('C', 500, 100)]), [300, 806]);
});

test('a name that is nearly right is put right, and noise is dropped', () => {
  for (const [text, want] of [['BEDR00M', 'BEDROOM'], ['KITCHFN/', 'KITCHEN'], ['Wwe', 'WC'], ['8ATH', 'BATH'], ['MAlN', 'MAIN']]) assert.equal(spelled({ text, confidence: 30 }), want);
  assert.equal(spelled({ text: '~=', confidence: 12 }), '');
});

test('where two looks at the letters differ, the room name wins', async () => {
  const looks = [[['vad', 55, 100, 100], ['STORE', 90, 300, 100]], [['KITCHEN', 90, 70, 70], ['STQRE', 50, 210, 70]]], word = ([text, confidence, x, y]) => ({ text, confidence, bbox: { x0: x - 5, x1: x + 5, y0: y - 3, y1: y + 3 } });
  const reader = { setParameters: async () => {}, recognize: async () => ({ data: { blocks: [{ paragraphs: [{ lines: [{ words: looks.shift().map(word) }] }] }] } }) };
  const found = await readWords(reader, new Uint8Array(1e6).fill(255), 1000, 1000, () => null); assert.deepEqual(found.map((w) => w.t).sort(), ['KITCHEN', 'STORE']);
});

test('only marks of the size of letters are left for the text reader', () => {
  const W = 1000, H = 800, g = new Uint8Array(W * H).fill(255), box = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) g.fill(0, y * W + x0, y * W + x1); };
  box(50, 50, 950, 60); box(300, 300, 302, 314); box(300, 307, 308, 309); box(308, 300, 310, 314);   // a wall and a letter H
  const out = lettersOnly(g, W, H); assert.equal(out[55 * W + 500], 255); assert.equal(out[305 * W + 301], 0);
  box(500, 300, 600, 308); box(450, 302, 500, 303);   // a short wall with the leaf of a sliding door
  assert.equal(lettersOnly(g, W, H)[304 * W + 550], 255);
});

test('invented sheets with printed names are read with their main door', () => {
  let doors = 0, rooms = 0, named = 0; for (const n of [5014, 5016]) { const r = trial(n, true); doors += Number(r.front); rooms += r.rooms; named += r.named; }
  assert.ok(doors === 2, `${doors} of 2 main doors`); assert.ok(named / rooms > 0.9, `${named} of ${rooms} rooms`);
});

test('a room that holds two different names is divided at the doorway between them', () => {
  const flat = { rooms: [room('r1', 'kitchen', [0, 0, 3000, 3000], [0, 3000, 900, 3100], [0, 3100, 1600, 4600])], openings: [], windows: [] };
  splitNamedRooms(flat, [{ kind: 'kitchen', x: 150, y: 150 }, { kind: 'yard', x: 80, y: 380 }], 10);
  assert.deepEqual(flat.rooms.map((r) => r.kind).sort(), ['kitchen', 'yard']); assert.equal(flat.openings.length, 1);
});

test('the page knows what is still missing, and the customer can put it right', () => {
  const flat = { rooms: [room('r1', 'living', [0, 0, 4000, 5000]), room('r2', 'kitchen', [4100, 0, 6500, 3000]), room('r3', 'bath', [4100, 3100, 6500, 5000])], openings: [], windows: [{ room: 'r1', dir: 'x', at: 0, from: 1000, to: 3000, out: -1 }] };
  assert.equal(missing(flat), 'bedroom');
  const wall = (x, y) => (x > -2100 && x < 4100 && y > 5000 && y < 9100) && !(x > 0 && x < 3000 && y > 5100 && y < 8500), box = growRoom(flat, wall, 1500, 7000, 20, [12000, 12000]); assert.ok(box);
  assert.ok(Math.abs(box[2] - box[0] - 3000) < 120 && Math.abs(box[3] - box[1] - 3400) < 120, String(box)); addRoom(flat, [box], 'bedroom'); linkRooms(flat);
  const met = new Set(['r1']); for (let n = 0; n < 4; n++) for (const o of flat.openings) if (met.has(o.a) || met.has(o.b)) { met.add(o.a); met.add(o.b); } assert.equal(met.size, 4, 'every room has a way in');
  assert.equal(missing(flat), 'door'); assert.equal(setMainDoor(flat, 2000, 2500), false, 'the middle of a room is no place for a door');
  assert.equal(setMainDoor(flat, 2000, -100), true); assert.equal(missing(flat), ''); assert.equal(flat.windows.length, 0, 'a door and a window do not share one place');
  setMainDoor(flat, -50, 2000); assert.equal(flat.openings.filter((o) => o.a === 'out' || o.b === 'out').length, 1, 'a flat has one main door');
});

test('a plan photographed at an angle is pulled straight, and a straight one is left alone', () => {
  const { pic } = sample(5016), { W, H } = pic, grey = (px) => Uint8Array.from({ length: W * H }, (_, i) => px[i * 4]), off = (px) => { const c = cornersOf(grey(px), W, H); return c ? Math.max(...c.map(([x, y], i) => Math.hypot(x - [0, W, W, 0][i], y - [0, 0, H, H][i]))) : 0; };
  assert.ok(off(pic.rgba) < 3); const photo = pull(pic.rgba, W, H, [[-30, 20], [W + 10, -35], [W + 40, H + 15], [15, H + 40]]); assert.ok(off(photo) > 25); assert.ok(off(straighten(photo, W, H)) < 8);
});

test('a photo or a large brochure leaves as a PDF that opens', () => {
  const pdf = Buffer.from(picturePdf([{ jpeg: new Uint8Array([255, 216, 255, 217]), w: 800, h: 600 }, { jpeg: new Uint8Array([255, 216, 255, 217]), w: 600, h: 800 }])), s = pdf.toString('latin1');
  assert.match(s, /^%PDF-1\.4/); assert.match(s, /\/Count 2/); assert.match(s, /%%EOF\n$/); const table = +s.match(/startxref\n(\d+)/)[1]; assert.equal(s.slice(table, table + 4), 'xref');
  s.slice(table).match(/\d{10} 00000 n/g).forEach((line, i) => assert.ok(s.slice(+line.slice(0, 10)).startsWith(`${i + 1} 0 obj`)));
});

test('the upload page takes photos and large files, and the request itself still carries only a small PDF', () => {
  const box = { window: {}, setTimeout, clearTimeout }; vm.runInNewContext(readFileSync(new URL('../journey/send.js', import.meta.url), 'utf8'), box); const { pickProblem, planProblem } = box.window.HNM_SEND, file = (name, type, size) => ({ name, type, size });
  assert.equal(pickProblem(file('plan.jpg', 'image/jpeg', 8e6)), ''); assert.equal(pickProblem(file('brochure.pdf', 'application/pdf', 4e7)), ''); assert.match(pickProblem(file('a.pdf', 'application/pdf', 9e7)), /60 MB/); assert.match(pickProblem(file('a.docx', 'application/msword', 100)), /cannot be read/);
  assert.ok(planProblem(file('plan.jpg', 'image/jpeg', 8e6))); assert.ok(planProblem(file('brochure.pdf', 'application/pdf', 4e7))); assert.equal(planProblem(file('plan.pdf', 'application/pdf', 2e5)), '');
});

test('the floor area printed above a plan is read for that plan only, also from unsure letters', () => {
  const line = (text, x, y) => text.split(' ').map((t, i) => at(t, x + i * 20, y)), words = [...line('Approx. Floor Area 40sqm', 100, 80), ...line('Approx Foor Ar 93 gm', 600, 80), ...line('Floor Area 110 sqm', 100, 900)];
  const box = (x, y) => ({ x, y, w: 300, h: 300 });
  assert.equal(printedArea(words, box(100, 100)), 40); assert.equal(printedArea(words, box(600, 100)), 93); assert.equal(printedArea(words, box(100, 920)), 110);
  assert.equal(printedArea(words, box(600, 500)), 0); assert.equal(printedArea(line('LIVING 3000', 100, 80), box(100, 100)), 0);
});

test('a straight plan with grey walls is not pulled crooked', () => { const { rgba, W, H } = sample(30000).pic; assert.equal(straighten(rgba, W, H), null); });

test('a coloured brochure plan is never cleaned like a photo', () => {
  const W = 300, H = 300, pic = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 60; y < 240; y++) for (let x = 40; x < 260; x++) pic.set(x < 46 || x > 253 || y < 66 || y > 233 ? [20, 20, 20, 255] : [190, 178, 155, 255], (y * W + x) * 4);
  const out = straighten(pic, W, H); assert.ok(!out || out[(150 * W + 150) * 4] < 200);
});

test('a customer confirms the rooms and the main door before the design is made', () => {
  const page = readFileSync(new URL('../journey/instant.html', import.meta.url), 'utf8'); for (const id of ['doorAsk', 'doorYes', 'doorNo', 'nameNo']) assert.ok(page.includes(`id="${id}"`));
});

test('a doorway is kept once, and never in the middle of a room', () => {
  const way = (a, b, dir, at, from, to) => ({ a, b, dir, at, from, to }), flat = { rooms: [room('r1', 'bedroom', [0, 0, 3000, 3000]), room('r2', 'hall', [3100, 0, 4200, 3000])], openings: [way('r1', 'r2', 'y', 3030, 500, 1400), way('r2', 'r1', 'y', 3080, 560, 1380), way('r1', 'r2', 'x', 1500, 800, 1700), way('out', 'r2', 'x', 3050, 3200, 4100)] };
  soundDoors(flat); assert.deepEqual(flat.openings.map((o) => [o.a, o.at]), [['r1', 3030], ['out', 3050]]);
});

test('the floor beyond a doorway belongs to the room it leads to', () => {
  const flat = { rooms: [room('r1', 'main', [0, 0, 3000, 5000]), room('r2', 'living', [-4000, 3200, -100, 9000])], openings: [{ a: 'r1', b: 'r2', dir: 'x', at: 4400, from: 1000, to: 1900 }], windows: [] };
  flat.rooms[0].rects = [[0, 0, 3000, 4000], [1000, 4000, 3000, 5000]]; flat.rooms[1].rects.push([-100, 5100, 3000, 9000]);
  soundDoors(flat); assert.equal(flat.openings.length, 1); assert.equal(flat.rooms[0].area, 12.8); assert.ok(flat.rooms[1].rects.some((q) => q[1] === 4400 && q[3] === 5000));
});

test('the strokes of a slanted line are not letters, a letter beside them is', () => {
  const W = 1000, H = 1000, g = new Uint8Array(W * H).fill(255), dot = (x, y) => { g[y * W + x] = g[y * W + x + 1] = 0; };
  for (let x = 100; x < 400; x++) { const y = 200 + Math.round((x - 100) * 0.5); if (x % 12 > 1) dot(x, y); } for (let y = 500; y < 512; y++) dot(500, y);
  const out = lettersOnly(g, W, H), left = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (out[y * W + x] < 165) n++; return n; }; assert.equal(left(120, 180, 380, 360), 0); assert.ok(left(495, 495, 510, 515) > 10);
});

test('the passage to the bedrooms is cut off an open kitchen, and a small kitchen stays whole', () => {
  const home = (kitchen) => ({ sqm: 70, mmPerPx: 10, windows: [], rooms: [{ id: 'r1', kind: 'living', area: 24, rects: [[0, 4000, 8000, 7000]] }, { id: 'r2', kind: 'kitchen', area: 0, rects: kitchen }, { id: 'r3', kind: 'main', area: 12, rects: [[0, 0, 3000, 3900]] }], openings: [{ a: 'r3', b: 'r2', dir: 'y', at: 3050, from: 2800, to: 3600 }, { a: 'r1', b: 'r2', dir: 'x', at: 3950, from: 3200, to: 4100 }] });
  const open = home([[3100, 0, 4200, 3900], [4200, 1400, 7000, 3900]]); freePassage(open);
  assert.deepEqual(open.rooms.find((r) => r.kind === 'hall').rects, [[3100, 0, 4200, 3900]]); assert.deepEqual(open.rooms.find((r) => r.kind === 'kitchen').rects, [[4200, 1400, 7000, 3900]]);
  const small = home([[3100, 0, 4200, 3900], [4200, 2900, 7000, 3900]]); freePassage(small); assert.equal(small.rooms.length, 3);
});

test('a balcony behind a wall with a glass door is a room of its own; a row of sofas in the living room is not', () => {
  const home = () => ({ sqm: 70, mmPerPx: 10, windows: [], rooms: [{ id: 'r1', kind: 'living', area: 30, rects: [[0, 0, 5000, 6000]] }], openings: [{ a: 'out', b: 'r1', dir: 'x', at: 6000, from: 2000, to: 3000 }] });
  const front = (y) => Math.abs(y - 1300) < 60, door = (x) => x > 1500 && x < 3500, flat = home();
  freeBalcony(flat, (x, y) => front(y) && door(x), (x, y) => (front(y) && !door(x) ? 10 : 200)); assert.deepEqual(flat.rooms.map((r) => r.kind), ['living', 'balcony']);
  const way = flat.openings[1]; assert.ok(Math.abs(way.from - 1500) < 60 && Math.abs(way.to - 3500) < 60, 'the door is the glass, not the wall');
  const sofas = home(); freeBalcony(sofas, (x, y) => front(y), () => 200); assert.equal(sofas.rooms.length, 1);
});

test('letters on a coloured floor are painted over with that floor', () => {
  const W = 40, H = 40, rgba = new Uint8ClampedArray(W * H * 4).fill(255), letters = new Uint8Array(W * H).fill(255); for (let p = 0; p < W * H; p++) rgba.set([190, 160, 110], p * 4);
  for (let y = 12; y < 26; y++) { letters[y * W + 20] = 0; rgba.set([0, 0, 0], (y * W + 20) * 4); } paintOver(rgba, letters, W, H); assert.deepEqual([...rgba.slice((18 * W + 20) * 4, (18 * W + 20) * 4 + 3)], [190, 160, 110]);
});

test('a name that was read names the room, asks about a room that is missing, a printed shelter is no store, and a shelter printed as a store is asked about', () => {
  const flat = () => ({ sqm: 90, mmPerPx: 10, openings: [], windows: [], rooms: [room('r1', 'living', [0, 0, 5000, 5000]), room('r2', 'bedroom', [5000, 0, 8000, 3000]), room('r3', 'store', [5000, 3000, 7000, 5000]), room('r4', 'main', [0, 5000, 4000, 8000])] });
  const mark = (kind, x, y) => ({ kind, x, y }), said = [mark('living', 2500, 2500), mark('kitchen', 2500, 4500), mark('kitchen', 6000, 1000), mark('shelter', 6000, 4000), mark('bedroom', 2000, 6000), mark('bath', 9000, 1000)], f = flat();
  takeNames(f, said); assert.deepEqual(f.rooms.map((r) => r.kind), ['living', 'kitchen', 'shelter', 'main']);
  const thick = flat(); thick.rooms[2].kind = 'shelter'; const other = said.map((m) => (m.kind === 'shelter' ? { ...m, kind: 'store' } : m)); takeNames(thick, other); assert.equal(thick.rooms[2].kind, 'shelter'); doubtNames(thick, other, false); assert.equal(thick.rooms[2].unsure, 'other');
  doubtNames(f, said, false); assert.deepEqual(f.lost.map((m) => m.kind), ['bath']); assert.deepEqual(f.rooms.map((r) => r.unsure), [undefined, undefined, undefined, undefined]);
});

test('a photo keeps the colour of a timber floor and the grey wall on it', () => {
  const W = 600, H = 400, px = new Uint8ClampedArray(W * H * 4).fill(255), lit = (x) => 0.95 - 0.25 * (x / W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const wood = x > 150 && x < 450 && y > 80 && y < 320, wall = wood && Math.abs(x - 300) < 4; px.set((wall ? [148, 148, 148] : wood ? [201, 170, 122] : [250, 250, 248]).map((v) => v * lit(x)), (y * W + x) * 4); }
  const out = flatten(px, W, H), at = (x, y) => [...out.slice((y * W + x) * 4, (y * W + x) * 4 + 3)]; assert.ok(at(300, 200)[1] < 175, 'the wall stays grey'); assert.ok(at(220, 200)[0] - at(220, 200)[2] > 50, 'the floor stays brown'); assert.ok(at(560, 200)[1] > 235, 'the paper is white');
});

test('a photo is made straight by the edges of the paper, and a name that is half hidden is still read', async () => {
  const { straighten } = await import('../journey/instant/straight.js'), { spelled } = await import('../journey/instant/lettering.js'), W = 900, H = 700, px = new Uint8ClampedArray(W * H * 4);
  // a white sheet on a brown table, seen from one side: its top edge falls to the right and its bottom edge rises
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = (x - 60) / 780, top = 50 + u * 16, low = 650 - u * 16, paper = x > 60 && x < 840 && y > top && y < low, v = (y - top) / (low - top), line = paper && u > 0.1 && u < 0.9 && [0.15, 0.5, 0.85].some((k) => Math.abs(v - k) < 0.006); px.set(paper ? (line ? [30, 30, 30, 255] : [232, 232, 230, 255]) : [120, 85, 60, 255], (y * W + x) * 4); }
  const out = straighten(px, W, H), at = (x, from, to) => { let best = 255, row = 0; for (let y = from; y < to; y++) if (out[(y * W + x) * 4] < best) { best = out[(y * W + x) * 4]; row = y; } return row; };
  for (const [from, to] of [[90, 210], [540, 620]]) assert.ok(Math.abs(at(200, from, to) - at(700, from, to)) <= 3, `${at(200, from, to)} ${at(700, from, to)}`);
  assert.deepEqual(['ARD', 'VICE', 'LIVI', 'TER'].map((text) => spelled({ text, confidence: 90 })), ['YARD', 'SERVICE', 'LIVING', 'TER']);
});

test('letters that gave no name are asked about, except DINING beside LIVING', () => {
  const room = (id, kind, x) => ({ id, kind, rects: [[x, 0, x + 4000, 4000]], area: 16 }), f = { rooms: [room('r1', 'living', 0), room('r2', 'kitchen', 4000)], windows: [], openings: [] }, said = [{ kind: 'living', x: 800, y: 800 }, { kind: 'kitchen', x: 4800, y: 800 }];
  doubtNames(f, said, true, [{ t: 'DIN', x: 2400, y: 800 }, { t: 'CE', x: 7200, y: 2800 }, { t: 'Y', x: 6900, y: 3000 }]); assert.deepEqual(f.rooms.map((r) => r.unsure), [undefined, 'letters']);
});

test('sizes printed on the plan are weighed against what was read, and never win by themselves', async () => {
  const { printedScale } = await import('../journey/instant/area.js'), { doubts, question, settle } = await import('../journey/instant/doubts.js');
  const room = (id, kind, x, w) => ({ id, kind, rects: [[x, 0, x + w, 4000]], area: w * 0.004 }), flat = () => ({ sqm: 100, size: '4-room', mmPerPx: 10, rooms: [room('r1', 'living', 0, 5000), room('r2', 'main', 5000, 4000), room('r3', 'bedroom', 9000, 3000), room('r4', 'kitchen', 12000, 3000)], openings: [], windows: [] });
  // everything was read 10% too long; the kitchen is also read too wide. 2000 | 2500 | 3000 | 2500 along the top edge
  const said = (k, x) => ({ t: (k).toFixed(2), x, y: 200 }), areas = [said(16.2, 250), said(12.96, 700), said(9.72, 1050), said(6, 1350)], row = [[2000, 100], [2500, 350], [3000, 655.6], [2500, 961.2]].map(([t, x]) => ({ t: String(t), x, y: -20 }));
  const s = printedScale(flat(), [...areas, ...row]); assert.ok(Math.abs(s.f - 0.9) < 0.005); assert.deepEqual([s.by, s.clash, s.odd], ['both', false, ['r4']]);
  assert.equal(printedScale(flat(), areas.slice(0, 2)), null); assert.equal(printedScale(flat(), [...areas, ...row.map((w) => ({ ...w, x: w.x * 1.3 }))]).clash, true);
  // A size read without its point (7.21 as 721), still tells that a room is too large, but it never sets the scale
  const lost = printedScale(flat(), [...areas.slice(0, 3), { ...areas[3], t: '721' }, ...row]); assert.deepEqual([lost.odd, Math.abs(lost.f - 0.9) < 0.005], [['r4'], true]);
  const f = { ...flat(), printed: { f: 0.9, by: 'both', clash: false } }, d = doubts(f).find((q) => q.what === 'size'); assert.match(question(f, d).text, /about 81 square metres, not 100/); settle(f, d); assert.equal(f.sqm, 81); assert.equal(f.rooms[0].rects[0][2], 4500); assert.ok(!doubts(f).some((q) => q.what === 'size'));
});

test('a window is where its pane is drawn: a wall of two lines is none, and a piece of wall makes two of one', async () => {
  const { onlyPanes } = await import('../journey/instant/read-plan.js'), rooms = [{ id: 'r1', kind: 'living', rects: [[0, 0, 8000, 5000]] }];
  // walls of two lines all round, 100 mm deep; panes at the top from 500 to 2500 and 3000 to 5000, and on the left from 1000 to 3000
  const pane = (x, y) => (y < 0 && ((x > 500 && x < 2500) || (x > 3000 && x < 5000))) || (x < 0 && y > 1000 && y < 3000);
  const tone = (px, py) => { const x = px * 10, y = py * 10, d = Math.max(-x, x - 8000, -y, y - 5000); return Math.abs(d - 20) < 12 || Math.abs(d - 140) < 12 || (pane(x, y) && Math.abs(d - 80) < 12) ? 60 : 255; };
  const w = (dir, at, out, from, to) => ({ room: 'r1', dir, at, out, from, to }), flat = { rooms, openings: [], windows: [w('x', 0, -1, 400, 5100), w('y', 0, -1, 900, 3100), w('y', 8000, 1, 1000, 4000)] };
  onlyPanes(flat, tone, 0, 10); assert.equal(flat.windows.length, 3); for (const [i, from, to] of [[0, 500, 2500], [1, 3000, 5000], [2, 1000, 3000]]) assert.ok(Math.abs(flat.windows[i].from - from) < 80 && Math.abs(flat.windows[i].to - to) < 80, JSON.stringify(flat.windows[i]));
});

test('a window drawn in the outer wall of a room without one is asked about, and a drawn wall is never an opening', async () => {
  const { onlyPanes, wallsStay } = await import('../journey/instant/read-plan.js'), rooms = [{ id: 'r1', kind: 'living', rects: [[0, 0, 5000, 4000]] }, { id: 'r2', kind: 'bath', rects: [[0, 4200, 2000, 6000]] }, { id: 'r3', kind: 'bedroom', rects: [[2100, 4200, 6000, 7000]] }];
  // solid walls 150 mm deep round all rooms. Panes: living top and left, bathroom left. A door of 900 mm in the wall between living room and bedroom
  const room = (x, y) => rooms.some(({ rects: [q] }) => x > q[0] && x < q[2] && y > q[1] && y < q[3]), panes = [[1000, 3000, -150, 0], [-150, 0, 1000, 3000], [-150, 0, 4800, 5400]];
  const tone = (px, py) => { const x = (px - 30) * 10, y = (py - 30) * 10; if (room(x, y)) return 255; if (y > 4000 && y < 4200 && x > 2600 && x < 3500) return 255; const q = panes.find((o) => x >= o[0] && x <= o[1] && y >= o[2] && y <= o[3]); if (q) { const d = q[3] - q[2] > q[1] - q[0] ? -x : -y; return [10, 75, 140].some((v) => Math.abs(v - d) < 9) ? 60 : 255; } return rooms.some(({ rects: [r] }) => x > r[0] - 150 && x < r[2] + 150 && y > r[1] - 150 && y < r[3] + 150) ? 100 : 255; };
  const w = (dir, at) => ({ room: 'r1', dir, at, out: -1, from: 1000, to: 3000 }), flat = { rooms, windows: [w('x', 0), w('y', 0)], openings: [{ a: 'r1', b: 'r3', dir: 'x', at: 4100, from: 2100, to: 5000 }] };
  onlyPanes(flat, tone, 30, 10); wallsStay(flat, tone, 30, 10); const [, , bath, ...more] = flat.windows, [o] = flat.openings;
  assert.deepEqual([bath.room, bath.unsure, more.length], ['r2', true, 0]); assert.ok(Math.abs(bath.from - 4800) < 80 && Math.abs(bath.to - 5400) < 80); assert.ok(Math.abs(o.from - 2600) < 80 && Math.abs(o.to - 3500) < 80, `${o.from} ${o.to}`);
});

test('the door to the yard is found in its glass wall; where it is not, the customer is asked', () => {
  const room = (id, kind, x) => ({ id, kind, area: 7, rects: [[x, 0, x + 2000, 3000]] }), flat = () => ({ rooms: [room('r1', 'yard', 0), room('r2', 'kitchen', 2100)], windows: [], openings: [{ a: 'r1', b: 'r2', dir: 'y', at: 2050, from: 0, to: 3000 }] });
  // a bright pane between two thin lines at x 200..210, with a door from y 100 to 180
  const glass = (gap) => (x, y) => { const at = Math.round(x), here = Math.round(y); if (at < 200 || at > 210) return 230; if (gap && here >= 100 && here <= 180) return 235; return at < 203 || at > 207 ? 170 : 255; };
  const door = flat(), none = flat(); yardDoors(door, glass(true), 0, 10); yardDoors(none, glass(false), 0, 10); const [o] = door.openings;
  assert.ok(Math.abs(o.from - 1000) < 60 && Math.abs(o.to - 1800) < 60 && !o.unsure, `${o.from} ${o.to}`); assert.equal(none.openings[0].unsure, true);
});

test('a plan read with a wrong size is read once more with the printed one, and the customer is still asked', () => {
  const { flat, pic } = sample(5003), at = (x, y) => ({ x: x / pic.mmPerPx + pic.origin[0], y: y / pic.mmPerPx + pic.origin[1] }), area = (q) => (q[2] - q[0]) * (q[3] - q[1]) / 1e6;
  const sizes = flat.rooms.filter((r) => !['living', 'hall'].includes(r.kind)).map((r) => { const [q] = r.rects; return { t: r.rects.reduce((n, o) => n + area(o), 0).toFixed(2), ...at((q[0] + q[2]) / 2, (q[1] + q[3]) / 2 + 300) }; });
  const read = (second) => readPlan(pic.rgba, pic.W, pic.H, { sqm: flat.sqm * 1.5, words: [...pic.words, ...sizes], second }), kinds = (f) => f.rooms.map((r) => r.kind).sort(), f = read(false);
  assert.deepEqual(kinds(f), kinds(flat)); assert.notDeepEqual(kinds(read(true)), kinds(flat)); assert.equal(f.sqm, flat.sqm * 1.5); assert.ok(f.printed.f > 0.78 && f.printed.f < 0.86);
});

test('a name on a dark timber floor is kept for the text reader, and the floor is not taken for ink', () => {
  const W = 400, H = 300, gray = new Uint8Array(W * H).fill(255), block = (x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y++) gray.fill(v, y * W + x0, y * W + x1); };
  block(40, 40, 360, 260, 158); for (let n = 0; n < 7; n++) { block(120 + n * 9, 140, 122 + n * 9, 147, 60); block(120 + n * 9, 140, 126 + n * 9, 142, 60); }
  const rgba = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) rgba.set([gray[i], gray[i], gray[i] === 158 ? 130 : gray[i], 255], i * 4);
  const kept = lettersOnly(gray, W, H, rgba), dark = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (kept[y * W + x] < 165) n++; return n; };
  assert.ok(dark(115, 135, 190, 152) > 80); assert.equal(dark(200, 160, 350, 250), 0);
});

test('what a door leaves of a name still counts: BEDROOM, HOUSEHOLD, BATH/WC', () => {
  for (const [text, name] of [['OOM', 'OOM'], ['HOUS', 'HOUSEHOLD'], ['THWC', 'BATH'], ['IWC', 'WC'], ['MAI', 'MAIN'], ['ROOM', 'ROOM']]) assert.equal(spelled({ text, confidence: 90 }), name);
  const words = (list) => bedrooms(list.map(([t, x, y]) => ({ t, x, y })), 12).map((w) => w.t);
  assert.deepEqual(words([['OOM', 300, 100], ['KITCHEN', 300, 300]]), ['BEDROOM', 'KITCHEN']); assert.deepEqual(words([['LIVING', 260, 100], ['OOM', 300, 100]]), ['LIVING', 'OOM']);
});

test('a second yard or kitchen without a name of its own is a bathroom or a passage', () => {
  const flat = { rooms: [room('a', 'yard', [0, 0, 2000, 2000]), room('b', 'yard', [0, 3000, 2000, 5000]), room('c', 'kitchen', [3000, 0, 6000, 3000]), room('d', 'kitchen', [3000, 3000, 5000, 5000])] };
  oneOfEach(flat, [{ kind: 'yard', x: 900, y: 900 }, { kind: 'kitchen', x: 4000, y: 900 }]); assert.deepEqual(flat.rooms.map((r) => r.kind), ['yard', 'bath', 'kitchen', 'hall']);
});

test('a fat I between letters is a letter, and the same bar alone is the end of a wall', () => {
  const W = 1000, H = 800, g = new Uint8Array(W * H).fill(255), box = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) g.fill(0, y * W + x0, y * W + x1); };
  box(300, 300, 304, 316); box(300, 312, 310, 316); box(314, 300, 318, 316); box(600, 300, 604, 316);   // L, I, and a bar of its own
  const out = lettersOnly(g, W, H); assert.equal(out[308 * W + 316], 0); assert.equal(out[308 * W + 602], 255);
});

test('a gap without a door or a panel is an open way, and a sliding door along an open side is a door', () => {
  const W = 400, H = 400, blank = () => ({ line: new Uint8Array(W * H), slim: new Uint8Array(W * H), any: new Uint8Array(W * H) }), sheetOf = (panel) => { const s = blank(); if (panel) for (let x = 150; x < 250; x++) s.line[200 * W + x] = s.slim[200 * W + x] = s.any[200 * W + x] = 1; const at = (m) => (x, y) => m[Math.round(y) * W + Math.round(x)] === 1; return { ...s, drawn: at(s.line), ink: at(s.any) }; };
  const flat = (wide) => ({ rooms: [room('k', 'kitchen', [0, 0, 4000, 2000]), room('l', 'living', [0, 2000, 4000, 4000])], openings: [{ a: 'k', b: 'l', dir: 'x', at: 2000, from: 1500, to: 2500, wide }] }), read = (panel, wide) => { const f = flat(wide); openWays(f, sheetOf(panel), W, H, 0, 10); return f.openings[0].wide; };
  assert.equal(read(false), true); assert.ok(!read(true)); assert.equal(read(true, true), false); assert.equal(read(false, true), true);
});
