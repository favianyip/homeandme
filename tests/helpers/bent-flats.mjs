// Invented flats with slanted and round walls. Every one starts as a right-angled invented flat (scripts/synthetic/make.mjs), so the same
// number also gives the right-angled flat to compare with. No real plan is used.
import { dice, makeFlat } from '../../scripts/synthetic/make.mjs';
import { arc, bendWall, outlineOf } from '../../journey/instant/bends.js';

export const SHAPES = ['straight', 'corner', 'bay', 'round', 'slant', 'inner'];
/** An invented flat in the form the page uses. */
export function plainFlat(seed) {
  const f = makeFlat(seed); return { format: 'hnm-flat-v1', ok: true, sqm: f.sqm, mmPerPx: 10, rooms: f.rooms.map(({ id, kind, rects }) => ({ id, kind, rects, area: +(rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6).toFixed(2) })), openings: f.openings.map(({ a, b, dir, at, from, to, wide }) => ({ a, b, dir, at, from, to, wide })), windows: f.windows.map((w) => ({ ...w })) };
}
const has = (r, x, y) => r.rects.some((q) => x > q[0] && x < q[2] && y > q[1] && y < q[3]);
/** { flat, room, path, shape } or null where this flat has no wall that suits the shape. */
export function bentFlat(seed, shape) {
  const flat = plainFlat(seed), d = dice(seed * 7 + SHAPES.indexOf(shape)); if (shape === 'straight') return { flat, shape };
  const free = (x, y) => !flat.rooms.some((r) => has(r, x, y)), tries = [], rooms = flat.rooms.filter((r) => ['living', 'main', 'bedroom', 'kitchen'].includes(r.kind));
  for (const r of rooms) {
    if (shape === 'corner') for (const line of outlineOf(r)) line.forEach((v, i) => { // an outer corner with outside all round it
      const n = line.length, [a, b] = [line[(i + n - 1) % n], line[(i + 1) % n]], u = [Math.sign(a[0] - v[0]), Math.sign(a[1] - v[1])], w = [Math.sign(b[0] - v[0]), Math.sign(b[1] - v[1])], la = Math.hypot(a[0] - v[0], a[1] - v[1]), lb = Math.hypot(b[0] - v[0], b[1] - v[1]), k = [u[0] + w[0], u[1] + w[1]];
      if (!has(r, v[0] + k[0] * 50, v[1] + k[1] * 50) || ![1, -1].every((s) => free(v[0] - k[0] * 300 * (s > 0 ? 1 : 0) + (s > 0 ? 0 : u[0] * 700 - w[0] * 300), v[1] - k[1] * 300 * (s > 0 ? 1 : 0) + (s > 0 ? 0 : u[1] * 700 - w[1] * 300))) || !free(v[0] + w[0] * 700 - u[0] * 300, v[1] + w[1] * 700 - u[1] * 300)) return;
      const p = d.mm(700, Math.min(1700, la * 0.45)), q = d.mm(700, Math.min(1700, lb * 0.45)); if (la > 1800 && lb > 1800) tries.push({ r, path: [[v[0] + u[0] * p, v[1] + u[1] * p], [v[0] + w[0] * q, v[1] + w[1] * q]] });
    });
    if (shape === 'bay' || shape === 'round' || shape === 'slant') for (const w of flat.windows.filter((x) => x.room === r.id && x.to - x.from > 1200)) {
      const at = (t, o) => (w.dir === 'x' ? [Math.round(t), Math.round(w.at + w.out * o)] : [Math.round(w.at + w.out * o), Math.round(t)]), a = w.from - 100, b = w.to + 100, deep = d.mm(400, 800);
      if (![0.1, 0.5, 0.9].every((t) => [200, 600, deep + 200].every((o) => free(...at(a + (b - a) * t, o))))) continue;
      if (shape === 'bay') tries.push({ r, path: [at(a, 0), at(a + deep * 0.8, deep), at(b - deep * 0.8, deep), at(b, 0)] });
      if (shape === 'round') { const p = at(a, 0), q = at(b, 0), up = [arc(p, q, deep), arc(p, q, -deep)].find((l) => { const m = l[l.length >> 1]; return free(...m); }); tries.push({ r, path: up }); }
      if (shape === 'slant') { const q = r.rects.find((k) => (w.dir === 'x' ? Math.min(Math.abs(k[1] - w.at), Math.abs(k[3] - w.at)) < 5 && k[0] <= w.from && k[2] >= w.to : Math.min(Math.abs(k[0] - w.at), Math.abs(k[2] - w.at)) < 5 && k[1] <= w.from && k[3] >= w.to)), i = w.dir === 'x' ? 0 : 1; if (q) tries.push({ r, path: [at(q[i], 0), at(q[i + 2], -d.mm(300, 900))] }); }
    }
    if (shape === 'inner') for (const o of flat.openings.filter((x) => !x.wide && (x.a === r.id || x.b === r.id) && x.a !== 'out' && x.b !== 'out')) { // the wall a door stands in becomes slanted, on both sides
      const other = flat.rooms.find((x) => x.id === (o.a === r.id ? o.b : o.a)); if (other.kind !== 'living' || r.kind === 'living') continue; const k = o.dir === 'x' ? 0 : 1, face = (m) => m.rects.map((q) => [q[1 - k], q[3 - k]].map((v) => ({ v, q }))).flat().filter(({ v, q }) => Math.abs(v - o.at) < 180 && q[k] <= o.from && q[k + 2] >= o.to)[0], mine = face(r), its = face(other); if (!mine || !its) continue;
      const from = Math.max(mine.q[k], its.q[k]), to = Math.min(mine.q[k + 2], its.q[k + 2]), s = Math.sign(mine.v - its.v) || 1, tilt = d.mm(300, 600), pt = (t, v) => (k ? [v, t] : [t, v]); if (to - from > 1500) tries.push({ r, path: [pt(from, mine.v), pt(to, mine.v + s * tilt)], also: { id: other.id, path: [pt(from, its.v), pt(to, its.v + s * tilt), pt(to, its.v)] } });
    }
  }
  while (tries.length) { const t = tries.splice(Math.floor(d.next() * tries.length), 1)[0], made = structuredClone(flat); if (bendWall(made, t.r.id, t.path) && (!t.also || bendWall(made, t.also.id, t.also.path))) return { flat: made, room: t.r.id, path: t.path, shape }; } return null;
}
