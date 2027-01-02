// Home & Me instant design: rooms that run on into each other, with no wall between them to stop at. A kitchen with an open side takes in
// the passage to the bedrooms, and a living room takes in the balcony behind a glass door as wide as the room.
// Pure functions on a flat in the "hnm-flat-v1" form, in mm.
import { applySplit, areaOf, clearWidth, cutsOf, edgesOf, splitRects } from './read-plan.js';

const far = (rects, x, y) => Math.min(...rects.map((q) => Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - y, 0, y - q[3]))));
const at = (o) => (o.dir === 'x' ? [(o.from + o.to) / 2, o.at] : [o.at, (o.from + o.to) / 2]);
/** Both parts of a room behind a straight cut, each with the doors in it, for every cut of this length. */
function* halves(flat, room, least, most) {
  const doors = flat.openings.filter((o) => o.a === room.id || o.b === room.id).map((o) => ({ o, to: flat.rooms.find((r) => r.id === (o.a === room.id ? o.b : o.a))?.kind || 'out' }));
  for (const cut of cutsOf(room.rects)) {
    const len = cut.to - cut.from; if (len < least || len > most) continue; const parts = splitRects(room.rects, cut); if (!parts) continue;
    const ways = [[], []]; for (const d of doors) ways[far(parts[0], ...at(d.o)) <= far(parts[1], ...at(d.o)) ? 0 : 1].push(d);
    for (const i of [0, 1]) yield { cut, len, parts, part: parts[i], ways: ways[i], rest: parts[1 - i], others: ways[1 - i] };
  }
}

/** People reach a bedroom through a passage, not through a kitchen: the floor in front of the bedroom doors is cut off the kitchen, where that leaves
 *  a whole kitchen and a passage with a way of its own to the living room. */
export function freePassage(flat) {
  const beds = (l) => l.filter((d) => d.to === 'main' || d.to === 'bedroom').length, lived = (l) => l.some((d) => d.to === 'living' || d.to === 'hall');
  for (const room of flat.rooms.filter((r) => r.kind === 'kitchen')) {
    let best = null;
    for (const h of halves(flat, room, 900, 5200)) {
      if (!beds(h.ways) || beds(h.others) || !lived(h.ways) || h.others.some((d) => d.to === 'bath') || areaOf(h.rest) < 4 || clearWidth(h.rest) < 1500 || areaOf(h.part) < 1) continue;
      const s = areaOf(h.rest) - h.len / 1000; if (!best || s > best.s) best = { s, ...h };
    }
    if (!best) continue; const fresh = applySplit(flat, room, best.parts, best.cut), hall = far(fresh.rects, ...at(best.ways[0].o)) <= far(room.rects, ...at(best.ways[0].o)) ? fresh : room;
    fresh.kind = 'kitchen'; hall.kind = 'hall';
  }
}

/** A balcony lies at the front of the flat, and a wall with a glass door runs between it and the living room. line(x, y): is there a thin line
 *  here? tone(x, y): how light it is, 0 to 255; a wall is darker than the floors beside it. The door is where the front is no wall. A
 *  front without any wall is a sofa or a cupboard, and floor as white as the paper is an air-con ledge. */
export function freeBalcony(flat, line, tone) {
  if (flat.rooms.some((r) => r.kind === 'balcony')) return;
  for (const room of flat.rooms.filter((r) => r.kind === 'living')) {
    let best = null;
    for (const e of edgesOf(room.rects)) {
      if (e.to - e.from < 1500 || e.to - e.from > 7000 || [0.2, 0.5, 0.8].some((k) => { const m = e.from + (e.to - e.from) * k, a = e.at + e.out * 350; return flat.rooms.some((r) => far(r.rects, ...(e.dir === 'x' ? [m, a] : [a, m])) < 1); })) continue;
      for (let deep = 900; deep <= 2200; deep += 20) {
        const cut = { dir: e.dir, at: e.at - e.out * deep, from: e.from, to: e.to }, on = (f, t, d = 0) => (cut.dir === 'x' ? f(t, cut.at + d) : f(cut.at + d, t)), bare = []; let n = 0, all = 0;
        for (let t = cut.from + 60; t < cut.to - 60; t += 40) { all++; const floor = Math.min(on(tone, t, -300), on(tone, t, 300)), wall = [-30, 0, 30].every((d) => on(tone, t, d) < floor - 40); if (wall || on(line, t)) n++; if (!wall) bare.push(t); }
        if (n / all < 0.85 || bare.length > all * 0.85 || (best && n / all <= best.seen)) continue;
        const parts = splitRects(room.rects, cut); if (!parts) continue; const part = parts.find((p) => far(p, ...(e.dir === 'x' ? [(e.from + e.to) / 2, e.at - e.out * 100] : [e.at - e.out * 100, (e.from + e.to) / 2])) < 1), area = areaOf(part);
        if (area < 1.8 || area > 12 || area > room.area * 0.35 || flat.openings.some((o) => (o.a === room.id || o.b === room.id) && far(part, ...at(o)) < 250)) continue;
        const light = []; for (let t = cut.from + 100; t < cut.to; t += 100) for (let d = 150; d < deep - 100; d += 100) light.push(on(tone, t, e.out * d)); if (light.sort((a, b) => a - b)[light.length >> 1] > 244) continue;
        best = { seen: n / all, cut, parts, bare };
      }
    }
    if (!best) continue; const fresh = applySplit(flat, room, best.parts, best.cut), door = flat.openings[flat.openings.length - 1], { bare } = best; fresh.kind = 'balcony';
    if (bare.length > 15) Object.assign(door, { from: bare[0] - 20, to: bare[bare.length - 1] + 20, wide: false });
  }
}
