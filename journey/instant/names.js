// Home & Me instant design: how much does a set of room names look like a home? Every rule is a small number that
// can be read and changed here: sizes, windows, doors, what may open into what, and how many of each a flat has.
// The names that score best together win, so one odd room cannot push all the others off their place. The same
// score decides between two readings of a plan.

/** Usual floor area of a room in m²: [smallest, usual from, usual to, largest]. */
const SIZE = {
  living: [11, 17, 38, 52], kitchen: [3.4, 5, 12, 17], main: [8.5, 11, 17, 23], bedroom: [6, 7.5, 13.5, 17], bath: [1.4, 2.6, 5, 7],
  shelter: [1.1, 1.6, 3.7, 5], yard: [1, 1.6, 4.6, 7], study: [2.5, 4, 8, 10], balcony: [2, 3, 8, 12], hall: [0.5, 1, 7, 12], store: [0.5, 0.8, 3.6, 5],
};
const SMALL_LIVING = [8, 11, 25, 34];   // two-room flats
/** What it says about two rooms when one opens into the other. Pairs that are not listed hardly ever do. */
const OPENS = {
  'hall-living': 0.8, 'kitchen-living': 0.8, 'living-main': 0.3, 'bedroom-living': 0.3, 'bath-living': 0, 'living-shelter': 0.6, 'balcony-living': 1, 'living-study': 0, 'living-store': 0,
  'bedroom-hall': 0.6, 'hall-main': 0.6, 'bath-hall': 0.6, 'hall-kitchen': 0.3, 'hall-shelter': 0.3, 'hall-store': 0.2, 'hall-study': 0, 'hall-hall': 0,
  'kitchen-yard': 1.6, 'bath-kitchen': 0.1, 'kitchen-shelter': 0.2, 'kitchen-store': 0, 'bath-main': 1.6, 'bath-bedroom': -0.8, 'bath-yard': -0.6, 'main-study': -0.8, 'balcony-main': -0.4, 'main-store': -1, 'balcony-bedroom': -0.8, 'living-yard': -1.5, 'hall-yard': -1.5, 'shelter-yard': -0.6, 'store-yard': -0.6, 'balcony-kitchen': -1.4, 'bedroom-kitchen': -1.2, 'kitchen-main': -1.4,
};
const LIVED = ['living', 'main', 'bedroom', 'study', 'hall'], TILED = ['kitchen', 'bath', 'shelter', 'yard'];
const PIPED = ['bath', 'kitchen', 'yard'];
const ALL = Object.keys(SIZE), key = (a, b) => (a < b ? a + '-' + b : b + '-' + a);

/** 1 inside the usual sizes, falling to 0 at the limits and on below them. */
const fit = ([a, b, c, d], v) => (v < b ? 1 - Math.log(b / v) / Math.log(b / a) : v > c ? 1 - Math.log(v / c) / Math.log(d / c) : 1);

/** Two floors with only a wall between them. */
const share = (a, b) => { const x = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), y = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return (x > 600 && y > -520) || (y > 600 && x > -520); };

/** Facts about each room that do not depend on its name. wet, said and wide are maps by room id: tiled floor, printed name,
 *  clear width in mm. */
export function factsOf(flat, { wet = new Map(), said = new Map(), wide = new Map(), sure = false } = {}) {
  const spot = new Map(flat.rooms.map((q, i) => [q.id, i])), rooms = flat.rooms.map((q) => ({ area: Math.max(0.3, q.area), thick: q.thick || 0, wet: wet.get(q.id), said: said.get(q.id), sure, wide: wide.get(q.id) || 0, light: 0, out: false, broad: 0, next: [], near: [] })), links = [];
  flat.rooms.forEach((p, i) => flat.rooms.forEach((q, j) => { if (j > i && p.rects && q.rects && p.rects.some((a) => q.rects.some((b) => share(a, b)))) { rooms[i].near.push(j); rooms[j].near.push(i); } }));
  for (const w of flat.windows) if (spot.has(w.room)) rooms[spot.get(w.room)].light += w.to - w.from;
  for (const o of flat.openings) {
    const a = spot.get(o.a), b = spot.get(o.b), broad = o.to - o.from > 1400;
    if (o.a === 'out' || o.b === 'out') { const q = rooms[a ?? b]; if (q) q.out = true; continue; }
    if (a === undefined || b === undefined || a === b) continue;
    if (broad) { rooms[a].broad++; rooms[b].broad++; }
    if (!rooms[a].next.includes(b)) { rooms[a].next.push(b); rooms[b].next.push(a); links.push([a, b, o.to - o.from > 2000]); }
  }
  return { sqm: flat.sqm, rooms, links };
}

/** How well one room suits a name, without looking at the rooms around it. */
function suits(q, kind, sqm) {
  let s = 1.6 * Math.max(-2.5, fit(kind === 'living' && sqm < 52 ? SMALL_LIVING : SIZE[kind], q.area)) - 0.6;
  const bed = kind === 'main' || kind === 'bedroom', dark = q.light < 350;
  if (q.said) s += q.sure ? (q.said === kind ? 9 : -6) : q.said === kind ? 3 : -0.6;   // sure: a sheet with a name in every room
  else if (q.sure && ['living', 'kitchen', 'main', 'bath'].includes(kind)) s -= 3;   // these are always named on such a sheet
  if (q.sure && !q.said && kind === 'hall' && q.area > 6.5) s -= 4;   // a large room whose name could not be read
  if (q.wet !== undefined && (q.wet ? LIVED : TILED).includes(kind)) s -= 5;
  if (bed) s += (dark ? -3 : 0.6) + (q.wide && q.wide < 2050 ? -2.5 : 0) - (sqm < 52 ? 0 : Math.min(1, q.broad) * 1.2);
  if (kind === 'living') s += dark ? -2.4 : 0.6;
  if (kind === 'kitchen') s += (q.light > 350 && q.light < 2300 ? 0.3 : 0) + (q.broad ? 0.4 : 0) + (q.wide > 2900 ? -0.6 : 0);
  if (kind === 'yard') s += (dark ? -0.7 : 0.4) - (sqm < 52 ? 2.4 : sqm < 78 ? 0.9 : 0);
  if (kind === 'study') s += -1.2 + (dark ? -0.6 : 0);
  if (kind === 'shelter') s += (dark ? 0.5 : -2.5) + (q.thick - 0.6) * 4 - (q.thick < 0.52 ? 1.5 : 0);   // a shelter has thick walls all round, a store has not
  if (kind === 'bath') s += q.light > 1300 ? -2.5 : q.thick > 0.8 ? -0.5 : 0;
  if (kind === 'store') s += -0.8 + (dark ? 0 : -1.5);
  if (kind === 'balcony') s += (q.light > 1200 ? 0 : -0.4) + (q.broad ? 1.4 : -3.5) - (q.area < 2 ? 2 : 0);   // its open side may be drawn as a low wall
  if (kind === 'hall') s += -0.3 + (q.light > 700 ? -1.5 : 0) + (q.next.length + q.out > 1 ? 0.5 : -2);
  if (q.out) s += kind === 'living' ? 1.6 : kind === 'hall' ? 1.2 : kind === 'kitchen' ? -2 : -4;
  const ways = q.next.length;
  if (!ways) s -= 2.5; else if (['shelter', 'store', 'yard', 'bath', 'bedroom', 'study', 'balcony'].includes(kind)) s -= (ways - 1) * 1.4; else if (kind === 'main') s -= Math.max(0, ways - 2) * 1.4; else if (kind === 'living') s += Math.min(5, ways) * 0.35;
  return s;
}

/** How many of each a flat of this size has. */
function counted(n, sqm) {
  const beds = n.main + n.bedroom, most = sqm > 108 ? 4 : sqm < 52 ? 1 : sqm < 78 ? 2 : 3, least = most > 3 ? 3 : most, baths = sqm < 58 ? 1 : 2; let s = 0;
  s -= Math.abs(n.living - 1) * 5 + (n.kitchen ? (n.kitchen - 1) * 5 : 4);
  s -= (beds ? 0 : 3) + Math.max(0, least - beds) * 2.6 + Math.max(0, beds - most) * 2.2;
  s -= beds && !n.main ? 2.5 : Math.max(0, n.main - (sqm > 108 && beds > 3 ? 2 : 1)) * 3;
  s -= !n.bath ? 4 : Math.max(0, baths - n.bath) * 1.2 + Math.max(0, n.bath - baths - (sqm > 105 ? 1 : 0)) * 2.4;
  s -= Math.max(0, n.shelter + n.store - 1) * 1.6 + Math.max(0, n.shelter - 1) * 3 + (n.shelter + n.store ? 0 : 0.8);
  s -= Math.max(0, n.yard - 1) * 4 + (sqm > 78 && !n.yard ? 2.6 : 0) + Math.max(0, n.balcony - (sqm < 58 ? 0 : 1)) * 4 + Math.max(0, n.study - 1) * 1.5;
  return s;
}

/** Marks a whole list of names. */
function judge({ rooms, links, sqm }) {
  const alone = rooms.map((q) => Object.fromEntries(ALL.map((k) => [k, suits(q, k, sqm)])));
  const total = (kinds) => {
    const n = Object.fromEntries(ALL.map((k) => [k, 0])); let s = 0, main = 0, bed = 0;
    kinds.forEach((k, i) => { n[k]++; s += alone[i][k]; if (k === 'main') main = Math.max(main, rooms[i].area); if (k === 'bedroom') bed = Math.max(bed, rooms[i].area); });
    for (const [a, b, broad] of links) { const k = key(kinds[a], kinds[b]); s += OPENS[k] ?? -2.6; if (broad && (k === 'hall-living' || k === 'hall-hall')) s -= 3; }   // a passage as wide as a room is the room
    // water pipes run together: a bathroom has another bathroom, the kitchen or the yard behind one of its walls. A bedroom has one bathroom of its own
    let ensuite = false, behind = 0;
    rooms.forEach((q, i) => {
      if (['living', 'kitchen', 'hall', 'shelter'].includes(kinds[i]) && q.next.length && !q.out && q.next.every((j) => kinds[j] === 'main' || kinds[j] === 'bedroom')) s -= 4;   // nobody walks through a bedroom to reach these
      if (kinds[i] === 'bath' && q.near && !q.near.some((j) => PIPED.includes(kinds[j]))) s -= 1.6;
      if (kinds[i] === 'main') ensuite ||= q.next.some((j) => kinds[j] === 'bath'); if (kinds[i] === 'kitchen') { const n = q.next.filter((j) => kinds[j] === 'bath').length; if (n > 1) behind = 1.2 * n; }
      if (kinds[i] === 'main' && q.next.reduce((t, j) => t + (kinds[j] === 'bath'), 0) > 1) s -= 3;
    });
    if (!ensuite) s += behind;   // older flats have both bathrooms behind the kitchen
    if (main && bed > main) s -= Math.min(2, (bed - main) * 0.5);
    return s + counted(n, sqm);
  };
  return { rooms, alone, total };
}

/** Best names for all rooms together: { kinds, score }. start: names to begin from. */
export function settle(facts, start) {
  const { rooms, total, alone } = judge(facts);
  const climb = (from) => {
    let kinds = from.slice(), best = total(kinds);
    for (let again = true; again;) {
      let move = null; const test = (next) => { const s = total(next); if (s > best + 1e-6) { best = s; move = next; } };
      for (let i = 0; i < kinds.length; i++) {
        for (const k of ALL) if (k !== kinds[i]) { const next = kinds.slice(); next[i] = k; test(next); }
        for (let j = 0; j < i; j++) if (kinds[i] !== kinds[j]) { const next = kinds.slice(); next[i] = kinds[j]; next[j] = kinds[i]; test(next); }
      }
      again = move !== null; if (move) kinds = move;
    }
    return { kinds, score: best };
  };
  const first = alone.map((s) => ALL.reduce((p, k) => (s[k] > s[p] ? k : p)));
  const best = [start, first].filter((l) => l && l.every((k) => ALL.includes(k))).map(climb).sort((a, b) => b.score - a.score)[0];
  // printed names choose between names, never between two readings of the plan: more words found is not a better home
  if (rooms.some((q) => q.said)) best.score = judge({ ...facts, rooms: rooms.map((q) => ({ ...q, said: undefined })) }).total(best.kinds);
  return best;
}
