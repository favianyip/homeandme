// Home & Me synthetic HDB plans, part 1: invents flats. Every flat is made from room sizes and rules drawn here;
// no plan of HDB or of a customer is copied. The answer (rooms, doors, windows in mm) comes with every flat,
// so the plan reader can be marked without anybody measuring by hand.

/** Small repeatable random source: the same seed always gives the same flat. */
export function dice(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, chance: (p) => next() < p, mm: (a, b) => Math.round((a + next() * (b - a)) / 25) * 25, pick: (l) => l[Math.floor(next() * l.length)] };
}

const P = 100;                                                                   // a partition wall
const overlap = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
const areaOf = (rects) => rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6;

/** An empty flat and the few verbs the recipes below use. Coordinates in mm, x right, y down. */
function sheet() {
  const f = { rooms: [], openings: [], windows: [], solid: [], ledges: [], louvres: [], glazed: [], cupboards: [] };
  const room = (kind, ...rects) => { const r = { id: 'r' + (f.rooms.length + 1), kind, rects: rects.filter((q) => q[2] - q[0] > 1 && q[3] - q[1] > 1) }; f.rooms.push(r); return r.id; };
  /** A way between two rooms. wall: how thick the wall is there; how: swing, fold, slide or none; into: which side the leaf opens to. */
  const way = (a, b, dir, at, from, to, how = 'swing', wall = P, into = 1, hinge = 0) => f.openings.push({ a, b, dir, at, from, to, wide: how === 'none', how, wall, into, hinge });
  const win = (id, dir, at, out, from, to) => { if (to - from >= 500) f.windows.push({ room: id, dir, at, out, from, to }); };
  return { f, room, way, win };
}

/* ---------- recipes ---------- */

/** The newer slab flat: bedrooms in a row, a hall under them, two bathrooms, kitchen and yard behind, living room at one end. */
function slab(d, beds, { study = false, yard = true, resale = false, second = false } = {}) {
  const { f, room, way, win } = sheet(), thick = d.mm(150, 300);
  const mw = d.mm(2850, 3250), bw = Array.from({ length: beds - 1 }, () => d.mm(2550, 2950)), bd = d.mm(2850, 3450), hh = d.mm(950, 1200);
  const lw = study ? d.mm(5200, 6300) : yard ? d.mm(3150, 4000) : d.mm(2850, 3300), reach = d.chance(0.4) ? d.mm(300, 700) : 0;   // the main bedroom may run on a little under the next one
  let x = mw + P; const cols = bw.map((w) => { const c = [x, x + w]; x += w + P; return c; }), Lx = x, Lr = Lx + lw, top = d.chance(0.55) && !second ? d.mm(300, 1100) : 0;
  const hall = bd + P, low = hall + hh, mainR = mw + reach;
  const bath2L = mainR + P + d.mm(-250, 150), w2 = d.mm(1450, 1850), bath1R = bath2L - P, w1 = d.mm(1500, 2150), bh = d.mm(1500, 1850), bt = low + P;
  const main = room('main', [0, 0, mw, bd + P], [0, bd + P, mainR, low]);
  const small = cols.map(([a, b]) => room('bedroom', [a, 0, b, bd]));
  const bath1 = room('bath', [Math.max(0, bath1R - w1), bt, bath1R, bt + bh]), bath2 = room('bath', [bath2L, bt, bath2L + w2, bt + bh]);
  const closed = resale || d.chance(0.35), kx = bath2L + w2 + d.pick([P, 200, 300]), kw = d.mm(2100, 3000), kR = kx + kw, kTop = low + (closed ? P : d.pick([0, 0, d.mm(300, 900)])), yw = d.mm(1150, 1650);
  const yTop = bt + bh + P, kBot = Math.max(yTop + d.mm(1500, 2100), kTop + d.mm(2500, 3200)), yR = kx - P;
  const yL = Math.max(yR - yw, bath1R - 600);
  const kitchen = yard ? room('kitchen', [kx, kTop, kR, kBot]) : room('kitchen', [kx, kTop, kR, yTop], [Math.max(yR - d.mm(300, 900), bath2L), yTop, kR, kBot]);
  const left = second || d.chance(0.2), sw = d.mm(1450, 1850), sh = d.mm(1950, 2500), st = resale ? P : 200, corridor = d.mm(1250, 1900);
  const shTop = Math.max(low + d.mm(900, 1900), kTop + 1100), side = d.pick([P, 200, 300]);
  // the living room is measured so that the way in from the front door always fits beside the shelter
  const Lright = second ? Lr : Math.max(Lr, kR + side + corridor + st + sw), Eleft = left ? kR + 200 + sw + st : kR + side, Eright = left ? Lright : Lright - sw - st, doorY = shTop + sh + d.mm(-150, 250);
  const living = room('living', [mainR + P, hall, Lx, low], [Lx, top, Lright, hall], [Lx, hall, Lright, low], ...(!closed && kTop > low ? [[kx, low, kR, kTop]] : []), [kR + (left ? 200 : side), low, Lright, shTop - st], [Eleft, shTop - st, Eright, doorY]);
  const shelter = room(resale ? 'store' : 'shelter', left ? [kR + 200, shTop, kR + 200 + sw, shTop + sh] : [Lright - sw, shTop, Lright, shTop + sh]);
  if (!resale) f.solid.push(left ? [kR - 20, shTop - st, kR + 200 + sw + st, shTop + sh + 200] : [Lright - sw - st, shTop - st, Lright + 200, shTop + sh + 200]);
  // doors
  way(main, living, 'y', mainR + P / 2, hall + 80, hall + 80 + Math.min(850, hh - 130), 'swing', P, -1, d.pick([0, 1]));
  small.forEach((id, i) => { const [a, b] = cols[i], lo = Math.max(a, mainR + P) + 80, atEnd = d.chance(0.5) || lo + 850 > b; const s = atEnd ? b - 900 : lo; way(id, living, 'x', bd + P / 2, s, s + 800, 'swing', P, -1, d.pick([0, 1])); });
  const m1 = Math.max(120, bath1R - w1 + 100), m2 = Math.min(mainR, bath1R) - 80; { const w = Math.min(750, m2 - m1), s = d.mm(m1, m2 - w); way(bath1, main, 'x', low + P / 2, s, s + w, d.pick(['fold', 'swing']), P, 1); }
  { const lo = Math.max(bath2L, mainR + P) + 80, hi = bath2L + w2 - 80, w = Math.min(750, hi - lo), s = d.mm(lo, hi - w); way(bath2, living, 'x', low + P / 2, s, s + w, d.pick(['fold', 'swing']), P, 1); }
  { const a = left ? kR + 200 + sw + st / 2 : Lright - sw - st / 2, s = shTop + d.mm(150, sh - 1000); way(shelter, living, 'y', a, s, s + 750, 'swing', st, left ? 1 : -1, d.pick([0, 1])); }
  const front = Math.min(1100, Eright - Eleft - 160), fs = d.mm(Eleft + 80, Eright - 80 - front); way('out', living, 'x', doorY + 100, fs, fs + front, 'main', 220, -1, d.pick([0, 1]));
  if (closed) { const s = d.mm(kx + 100, kR - 1000); way(kitchen, living, 'x', low + P / 2, s, s + (resale ? 850 : d.pick([900, 1500])), resale ? 'swing' : 'slide', P, 1); }
  else way(kitchen, living, 'x', kTop, kx, kR, 'none', 0);
  if (yard) {
    const yardId = room('yard', [yL, yTop, yR, kBot]), glass = !resale && d.chance(0.8), len = kBot - yTop, w = d.pick([700, 750, 800]), s = yTop + d.mm(150, Math.max(200, len - w - 150));
    way(yardId, kitchen, 'y', kx - P / 2, s, s + w, glass ? 'fold' : d.pick(['fold', 'swing']), P, -1); if (glass) f.glazed.push({ dir: 'y', at: kx - P / 2, from: yTop, to: kBot, wall: P });
    if (glass && kx - (bath2L + w2) > P) f.solid.push([bath2L + w2, low, kx, yTop]);
    { const e = d.pick([0, 0, 150]); win(yardId, 'y', yL, -1, yTop + e, kBot - e); } f.louvres.push([yL - 900, yTop, yL, kBot]);
    if (yard && bath1R > yL + 60) f.solid.push([Math.min(yL, bath1R), yTop - P, bath1R + P, yTop]);
  } else { const r = f.rooms.find((q) => q.id === kitchen).rects[1]; win(kitchen, 'y', r[0], -1, r[1] + 150, r[3] - 200); f.louvres.push([r[0] - 700, r[1], r[0], r[3]]); }
  // windows and the balcony
  win(main, 'x', 0, -1, d.mm(250, 700), mw - d.mm(200, 500)); small.forEach((id, i) => win(id, 'x', 0, -1, cols[i][0] + d.mm(200, 500), cols[i][1] - d.mm(200, 500)));
  win(bath1, 'x', bt + bh, 1, bath1R - w1 + d.mm(400, 600), bath1R - w1 + d.mm(1050, 1250));
  if (resale && d.chance(0.6) || d.chance(0.12)) { const bh2 = d.mm(1000, 1400), balcony = room('balcony', [Lx + 200, top - P - bh2, Lright - 300, top - P]); f.rooms[f.rooms.length - 1].thin = true; const s = Lx + d.mm(500, 800); way(balcony, living, 'x', top - P / 2, s, Math.min(Lright - 500, s + d.mm(1600, 2300)), 'slide', P, 1); }
  else if (study || lw > 4200) { const mid = (Lx + Lright) / 2; win(living, 'x', top, -1, Lx + 300, mid - 200); win(living, 'x', top, -1, mid + 200, Lright - 300); } else win(living, 'x', top, -1, Lx + d.mm(250, 600), Lright - d.mm(250, 600));
  if (second) { // three generations: a second main bedroom with its own bathroom on the far side
    const a = Lright + P, b = a + d.mm(2850, 3200), m2 = room('main', [a, top, b, low]), t = room('bath', [a, bt, a + d.mm(1500, 1900), bt + bh]); const s = hall + d.mm(-300, 0); way(m2, living, 'y', Lright + P / 2, s, s + 850, 'swing', P, 1, d.pick([0, 1])); const s2 = a + d.mm(120, 600); way(t, m2, 'x', low + P / 2, s2, s2 + 750, d.pick(['fold', 'swing']), P, 1); win(m2, 'x', top, -1, a + 400, b - 400); win(t, 'x', bt + bh, 1, a + 500, a + 1150);
  }
  f.ledges.push([Math.max(-100, bath1R - w1 - 200), bt + bh + 130, bath1R - (yard ? 700 : 100), bt + bh + 900]);
  // structure: party walls, and columns between the bedrooms
  f.solid.push([-thick, -thick, 0, low + (d.chance(0.5) ? 0 : 150)]); if (!second) f.solid.push([Lright, top - d.mm(150, 500), Lright + thick, top + d.mm(1500, 3500)]);
  for (const [a] of cols) if (d.chance(0.6)) f.solid.push([a - d.mm(300, 700), -d.mm(200, 330), a + d.mm(200, 500), 0]);
  f.solid.push([kx - (yard ? yw : 0), kBot, kR + 200, kBot + d.mm(150, 260)], [kR, Math.max(kTop, low), kR + 200, kBot + 200]);
  if (d.chance(0.5)) f.cupboards.push(left ? [Eright - 350, doorY - 900, Eright, doorY - 50] : [Eleft, doorY - 900, Eleft + 350, doorY - 50]);
  return f;
}

/** The smallest flats: living room and bedroom side by side, bathroom and kitchen behind each other, the shelter by the door. */
function small(d, big) {
  const { f, room, way, win } = sheet(), lw = d.mm(2700, 3300), bw = d.mm(2650, 3150), up = d.mm(-1200, 600), st = 200, thick = d.mm(200, 320);
  const Lb = d.mm(2700, 3400), bx = lw + P, bot = Lb + d.mm(-300, 400), nook = big ? d.mm(1250, 1600) : 0, sw = d.mm(1350, 1600), sh = big ? d.mm(2000, 2500) : d.mm(1450, 1800), shTop = Lb + nook + st, corridor = Math.max(1150, lw - sw - st), Lr = sw + st + corridor;
  const kitchenBeside = big && d.chance(0.45);
  const bedR = bx + bw, bathT = bot + P + (big ? nook + P : 0), tw = d.mm(1650, 2150), th = d.mm(1550, 1850), kT = bathT + th + d.pick([P, 200]), kh = d.mm(2000, 2500), kw = d.mm(2350, 3000);
  const wet = Math.max(Lr, lw) + P, doorY = kitchenBeside ? bathT + th : Math.max(shTop + sh + 300, kT + d.mm(900, 1700));
  const living = room('living', [0, 0, lw, shTop - st], [Math.min(sw + st, lw), Math.min(shTop - st, bot), Math.max(Lr, lw), shTop - st], [sw + st, shTop - st, Math.max(Lr, lw), doorY], ...(big ? [[Math.max(Lr, lw), bot + P, bedR + d.mm(0, 200), bot + P + nook]] : []));
  const bed = room('bedroom', [Math.max(bx, wet), up, bedR, bot], ...(bx < wet ? [[bx, up, wet, bot]] : []));
  const shelter = room('shelter', [0, shTop, sw, shTop + sh]), bath = room('bath', [wet, bathT, wet + tw, bathT + th]);
  const sLiving = Math.max(up, 0) + d.mm(900, 1200); way(bed, living, 'y', lw + P / 2, sLiving, Math.min(sLiving + d.mm(850, 1300), Math.min(bot, shTop - st) - 60), d.pick(['slide', 'swing']), P, 1);
  way(shelter, living, 'y', sw + st / 2, shTop + d.mm(100, sh - 950), 0, 'swing', st, 1, d.pick([0, 1])); { const o = f.openings[f.openings.length - 1]; o.to = o.from + 750; }
  { const s = bathT + d.mm(120, th - 850); way(bath, living, 'y', wet - P / 2, s, s + 700, 'fold', P, 1); }
  let kitchen; if (kitchenBeside) { // the kitchen takes the outside of the living room instead
    kitchen = room('kitchen', [-P - kw * 0.8, d.mm(300, 700), -P, shTop - st - P]); const r = f.rooms[f.rooms.length - 1].rects[0], s = d.mm(r[1] + 200, r[3] - 1500); way(kitchen, living, 'y', -P / 2, s, s + d.mm(1100, 1400), 'none', P); win(kitchen, 'x', r[1], -1, r[0] + 200, r[2] - 200); f.louvres.push([r[0], r[1] - 700, r[2], r[1]]); f.solid.push([r[0] - 150, r[1], r[0], r[3]]);
  } else {
    kitchen = room('kitchen', [wet, kT, wet + kw, kT + kh]); const lo = kT + 60, hi = Math.min(doorY, kT + kh) - 60, w = Math.min(d.mm(850, 1300), hi - lo); way(kitchen, living, 'y', wet - P / 2, lo, lo + w, 'none', P); win(kitchen, 'y', wet + kw, 1, kT + 200, kT + kh - 500); f.louvres.push([wet + kw, kT + 100, wet + kw + 650, kT + kh - 400]);
    f.solid.push([wet - P, kT + kh, wet + kw + 50, kT + kh + 200], [wet - P, doorY, wet, kT + kh + 200]); if (d.chance(0.6)) f.cupboards.push([wet + kw - 800, kT + kh - 330, wet + kw, kT + kh]);
  }
  { const a = sw + st, b = Math.max(Lr, lw), w = Math.min(1050, b - a - 100), s = d.mm(a + 50, b - 50 - w); way('out', living, 'x', doorY + 80, s, s + w, 'main', 200, -1, d.pick([0, 1])); }
  win(living, 'x', 0, -1, d.mm(300, 600), lw - d.mm(300, 500)); win(bed, 'x', up, -1, Math.max(bx, wet) + d.mm(200, 500), bedR - d.mm(200, 500)); if (big) win(living, 'y', f.rooms[0].rects[3][2], 1, bot + P + 300, bot + P + nook - 250);
  win(bath, 'y', wet + tw, 1, bathT + 400, bathT + 1000); f.ledges.push([wet + tw + 130, bathT, Math.max(bedR + thick, wet + tw + 800), bathT + th]);
  f.solid.push([-200, shTop - st, sw + st, shTop + sh + 200], [bedR, up - thick, bedR + thick, bot + 100], [lw, up - thick, bx + (up < 0 ? thick - P : 0), Math.max(up, 0) + 200], [wet - P, bathT + th, wet + Math.max(tw, 1200), kT]);
  if (!kitchenBeside) f.solid.push([-d.mm(200, 900), -d.mm(200, 300), 250, 0]);
  return f;
}

/** The older resale flat: living room and a bedroom along the corridor, the kitchen at the back with bathroom and WC off it. */
function older(d) {
  const { f, room, way, win } = sheet(), wL = d.mm(3000, 3700), wB = d.mm(2600, 3100), pass = d.mm(900, 1100), kD = d.mm(2600, 3400), wet = d.mm(1450, 1700), dL = d.mm(4000, 5200);
  const kT = wet + P, top = kT + kD + P, mainB = top + pass + d.mm(-150, 0), x1 = wL + P, x2 = x1 + wB, bot = top + dL;
  const bathW = d.mm(1450, 1750), kitchen = room('kitchen', [0, kT, wL, kT + kD], [bathW * 2 + 2 * P < wL ? bathW * 2 + 2 * P : wL, 0, wL, kT]), living = room('living', [0, top, wL, bot]);
  const t1 = room('bath', [0, 0, bathW, wet]), t2 = room('bath', [bathW + P, 0, Math.min(bathW * 2 + P, wL), wet]);
  const main = room('main', [x1, d.mm(0, 600), x2, mainB]), bed = room('bedroom', [x1, mainB + P, x2, bot]);
  way(t1, kitchen, 'x', wet + P / 2, 300, 1000, 'swing', P, -1); { const w = Math.min(700, wL - bathW - 2 * P - 120); way(t2, kitchen, 'x', wet + P / 2, bathW + P + 100, bathW + P + 100 + w, 'swing', P, -1); }
  { const s = d.mm(200, wL - 1100); const wide = d.pick([800, 850, 1500]), leaf = d.pick(['swing', 'none']); way(kitchen, living, 'x', top - P / 2, s, s + wide, wide > 900 ? 'none' : leaf, P, -1); }
  way(main, living, 'y', wL + P / 2, top + 60, Math.min(top + 860, mainB - 60), 'swing', P, 1); way(bed, living, 'y', wL + P / 2, mainB + P + 80, mainB + P + 880, 'swing', P, 1, 1);
  const s = d.mm(200, 900); way('out', living, 'x', bot + P / 2, s, s + 950, 'main', 150, -1); win(living, 'x', bot, 1, s + 1250, wL - 200); win(bed, 'x', bot, 1, x1 + 400, x2 - 400); win(main, 'x', f.rooms[4].rects[0][1], -1, x1 + 400, x2 - 400);
  win(t1, 'x', 0, -1, 400, 1050); win(kitchen, 'y', 0, -1, kT + 500, kT + kD - 700);
  f.solid.push([-200, -200, 0, bot + 150]); if (d.chance(0.6)) f.solid.push([x2, f.rooms[4].rects[0][1] - 150, x2 + 200, bot + 150]);
  return f;
}

/** Living room at one end, the shelter in the middle of the flat with the kitchen behind it. */
function core(d, beds) {
  const { f, room, way, win } = sheet(), lw = d.mm(3000, 3600), bd = d.mm(2850, 3300), hh = d.mm(950, 1150), bw = Array.from({ length: beds - 1 }, () => d.mm(2550, 2850)), mw = d.mm(2850, 3200), st = 200, thick = d.mm(200, 300);
  let x = lw + P; const cols = bw.map((w) => { const c = [x, x + w]; x += w + P; return c; }), mL = x, mR = mL + mw, hall = bd + P, low = hall + hh, turn = d.chance(0.4) ? d.mm(300, 600) : 0, hallR = mL - P - turn;
  const sL = lw + st, sW = d.mm(1700, 2300), sT = low + st, sH = d.mm(1400, 1700), sB = sT + sH, kT = sB + st, b2L = sL + sW + st, w2 = d.mm(1500, 1750), bt = low + P, bh = d.mm(1550, 1800), b1L = b2L + w2 + P, w1 = d.mm(1550, 2000);
  const living = room('living', [0, 0, lw, hall], [0, hall, hallR, low], [0, low, lw, kT]), main = room('main', [mL, 0, mR, hall], [hallR + P, hall, mR, low]), small = cols.map(([a, b]) => room('bedroom', [a, 0, b, bd]));
  const shelter = room('shelter', [sL, sT, sL + sW, sB]), bath2 = room('bath', [b2L, bt, b2L + w2, bt + bh]), bath1 = room('bath', [b1L, bt, b1L + w1, bt + bh]);
  const kL = lw - d.mm(1100, 1500), kh = d.mm(2100, 2700), withYard = beds > 2, kR = Math.max(sL + sW + (withYard ? 0 : 1400), kL + 3000), kitchen = room('kitchen', [kL, kT, kR, kT + kh]);
  if (kT < bt + bh + P && kR > b2L - P) return null;
  way(kitchen, living, 'x', kT, kL, lw, 'none', 0); way(main, living, 'y', hallR + P / 2, hall + 80, hall + 80 + Math.min(850, hh - 130), 'swing', P, 1);
  small.forEach((id, i) => { const s = cols[i][0] + d.mm(80, bw[i] - 900); way(id, living, 'x', bd + P / 2, s, s + 800, 'swing', P, -1, d.pick([0, 1])); }); { const s = sL + d.mm(150, sW - 900); way(shelter, living, 'x', low + st / 2, s, s + 750, 'swing', st, -1); }
  { const hi = Math.min(b2L + w2, hallR) - 60, w = Math.min(720, hi - b2L - 60); way(bath2, living, 'x', low + P / 2, hi - w, hi, 'fold', P, 1); } { const lo = Math.max(b1L, hallR + P) + 80; way(bath1, main, 'x', low + P / 2, lo, lo + 720, 'fold', P, 1); }
  { const s = d.mm(100, Math.max(125, kL - 1150)); way('out', living, 'x', kT + 100, s, s + 1000, 'main', 200, -1); }
  if (withYard) { const yR = kR + P + d.mm(1200, 1500), yard = room('yard', [kR + P, Math.max(kT, bt + bh + P), yR, kT + kh]), g = f.rooms[f.rooms.length - 1].rects[0], s = g[1] + d.mm(150, g[3] - g[1] - 950); way(yard, kitchen, 'y', kR + P / 2, s, s + 750, 'fold', P, 1); f.glazed.push({ dir: 'y', at: kR + P / 2, from: g[1], to: g[3], wall: P }); { const e = d.pick([0, 0, 150]); win(yard, 'y', yR, 1, g[1] + e, g[3] - e); } f.louvres.push([yR, g[1], yR + 800, g[3]]); }
  else { win(kitchen, 'y', kR, 1, kT + 300, kT + kh - 300); f.louvres.push([kR, kT + 200, kR + 600, kT + kh - 200]); }
  win(living, 'x', 0, -1, d.mm(300, 600), lw - 400); win(main, 'x', 0, -1, mL + 400, mR - d.mm(300, 500)); small.forEach((id, i) => win(id, 'x', 0, -1, cols[i][0] + 400, cols[i][1] - 400)); win(bath1, 'x', bt + bh, 1, b1L + 400, b1L + 1050);
  f.solid.push([lw, low, sL + sW + st, kT], [-thick, -300, 0, d.mm(1500, 3000)], [mR, -200, mR + thick, low + 150], [kL - 200, kT + kh, kR + 150, kT + kh + 220]); for (const [a] of cols) if (d.chance(0.5)) f.solid.push([a - 400, -300, a + 300, 0]); f.ledges.push([b1L, bt + bh + 130, b1L + w1 + 200, bt + bh + 900]);
  return f;
}

export const TYPES = {
  '2-room': (d) => small(d, false), '2-room large': (d) => small(d, true), '3-room': (d) => (d.chance(0.25) ? core(d, 2) : slab(d, 2, { yard: false })), '4-room': (d) => (d.chance(0.25) ? core(d, 3) : slab(d, 3)), '5-room': (d) => slab(d, 3, { study: true }),
  '3-generation': (d) => slab(d, 3, { second: true }), 'resale 3-room': (d) => older(d), 'resale 4-room': (d) => slab(d, 3, { resale: true }), 'resale 5-room': (d) => slab(d, 3, { resale: true, study: true }),
};

/* ---------- checks and turning ---------- */

/** What makes an invented flat unusable. An empty list means it is sound. */
export function faults(f) {
  const bad = [];
  for (const r of f.rooms) { if (!r.rects.length) bad.push(r.kind + ' is empty'); for (const q of r.rects) if (q[2] - q[0] < 60 || q[3] - q[1] < 60) bad.push(r.kind + ' has a sliver'); }
  for (const r of f.rooms) for (const s of f.rooms) if (r.id < s.id) for (const a of r.rects) for (const b of s.rects) if (overlap(a, b)) bad.push(`${r.kind} lies over ${s.kind}`);
  const by = new Map(f.rooms.map((r) => [r.id, r])), inside = (id, x, y) => by.get(id).rects.some((q) => x >= q[0] - 1 && x <= q[2] + 1 && y >= q[1] - 1 && y <= q[3] + 1);
  for (const o of f.openings) {
    if (!(o.to - o.from >= 540)) bad.push('a door is too narrow');
    const m = (o.from + o.to) / 2, k = o.wall / 2 + 30, pts = [-k, k].map((s) => (o.dir === 'x' ? [m, o.at + s] : [o.at + s, m])), ids = [o.a, o.b].filter((i) => i !== 'out');
    for (const id of ids) if (!pts.some(([x, y]) => inside(id, x, y))) bad.push(`the door of ${by.get(id).kind} does not touch it`);
    if (ids.length === 1 && pts.some(([x, y]) => f.rooms.some((r) => r.id !== ids[0] && inside(r.id, x, y)))) bad.push('the front door opens into another room');
  }
  for (const w of f.windows) { const m = (w.from + w.to) / 2, [x, y] = w.dir === 'x' ? [m, w.at - w.out * 40] : [w.at - w.out * 40, m]; if (!inside(w.room, x, y)) bad.push(`a window of ${by.get(w.room).kind} misses it`); for (const t of [w.from, m, w.to]) { const [a, b] = w.dir === 'x' ? [t, w.at + w.out * 300] : [w.at + w.out * 300, t]; if (f.rooms.some((r) => inside(r.id, a, b))) bad.push(`a window of ${by.get(w.room).kind} looks into a room`); } }
  const got = new Set(['out']); for (let again = true; again;) { again = false; for (const o of f.openings) if (got.has(o.a) !== got.has(o.b)) { got.add(o.a); got.add(o.b); again = true; } }
  for (const r of f.rooms) if (!got.has(r.id)) bad.push(r.kind + ' cannot be reached');
  return bad;
}

/** Mirror and turn a whole flat, so that nothing in the reader can lean on one orientation. */
function turned(f, mirror, quarter) {
  const all = [...f.rooms.flatMap((r) => r.rects), ...f.louvres, ...f.ledges], X = Math.max(...all.map((q) => q[2])), one = (q) => { let [a, b, c, e] = q; if (mirror) [a, c] = [X - c, X - a]; for (let i = 0; i < quarter; i++) [a, b, c, e] = [-e, a, -b, c]; return [a, b, c, e]; };
  const seg = (o) => { const p = one(o.dir === 'x' ? [o.from, o.at, o.to, o.at] : [o.at, o.from, o.at, o.to]), dir = p[1] === p[3] ? 'x' : 'y'; return { ...o, dir, at: dir === 'x' ? p[1] : p[0], from: dir === 'x' ? p[0] : p[1], to: dir === 'x' ? p[2] : p[3] }; };
  // which side of a wall something is on, carried along by moving a point next to it
  const side = (o, s) => { const m = (o.from + o.to) / 2, p = one(o.dir === 'x' ? [m, o.at + s, m, o.at + s] : [o.at + s, m, o.at + s, m]), n = seg(o); return (n.dir === 'x' ? p[1] : p[0]) > n.at ? 1 : -1; };
  return { ...f, rooms: f.rooms.map((r) => ({ ...r, rects: r.rects.map(one) })), openings: f.openings.map((o) => ({ ...seg(o), into: side(o, o.into) })), windows: f.windows.map((w) => ({ ...seg(w), out: side(w, w.out) })), solid: f.solid.map(one), ledges: f.ledges.map(one), louvres: f.louvres.map(one), cupboards: f.cupboards.map(one), glazed: f.glazed.map(seg) };
}

/** One invented flat with its answers. type: a key of TYPES, or left out for any. */
export function makeFlat(seed, type = null) {
  const pick = dice(seed), kind = type || pick.pick(Object.keys(TYPES));
  for (let t = 0; t < 400; t++) {
    const d = dice(seed * 1009 + t), raw = TYPES[kind](d); if (!raw) continue; raw.openings.forEach((o) => { if (o.how === 'none') o.wide = true; }); if (faults(raw).length) continue;
    const f = turned(raw, pick.chance(0.5), pick.pick([0, 0, 0, 0, 0, 1, 2, 3])); for (const r of f.rooms) r.area = +areaOf(r.rects).toFixed(2);
    return { id: `synthetic-${seed}`, note: 'Synthetic. Not an HDB plan.', type: kind, sqm: Math.round(areaWithWalls(f)), ...f };
  }
  throw new Error(`no sound ${kind} for seed ${seed}`);
}
/** Floor area the way it is sold: rooms with their walls, without balcony or ledge. */
function areaWithWalls(f) {
  const q = f.rooms.filter((r) => r.kind !== 'balcony').flatMap((r) => r.rects), s = 50, x0 = Math.min(...q.map((r) => r[0])) - 100, y0 = Math.min(...q.map((r) => r[1])) - 100, x1 = Math.max(...q.map((r) => r[2])) + 100, y1 = Math.max(...q.map((r) => r[3])) + 100; let n = 0;
  for (let y = y0 + s / 2; y < y1; y += s) for (let x = x0 + s / 2; x < x1; x += s) if (q.some((r) => x > r[0] - 100 && x < r[2] + 100 && y > r[1] - 100 && y < r[3] + 100)) n++;
  return (n * s * s) / 1e6;
}
