// Home & Me synthetic HDB plans, part 2: draws an invented flat the way real plans are drawn.
//   brochure  coloured floors, black walls, white furniture with thin outlines (sales brochures)
//   pale      the same with a nearly white living room (brochures for flats sold with floor finishes)
//   sheet     black lines on white, hollow partitions, solid structure, dimension lines (the plans owners buy)
//   grey      black structure, grey partitions, wood and tile floors (plans traced by design software)
//   plain     solid black walls on white, no furniture (property listings)
// Pure code, no browser and no fonts: letters are strokes. Everything is drawn at twice the size and averaged down.
import { dice } from './make.mjs';

export const STYLES = ['brochure', 'pale', 'sheet', 'grey', 'plain'];

// one-line capitals on a grid 4 wide and 6 high; a point is two digits, a space lifts the pen
const FONT = {
  A: '062046 1434', B: '00063645443303 0030414233', C: '4130100105163645', D: '00062645412000', E: '40000646 0333', F: '400006 0333', G: '41301001051636454323', H: '0006 4046 0343', I: '2026', J: '4045361605', K: '0006 4003 1346', L: '000646', M: '0600234046',
  N: '06004640', O: '100105163645413010', P: '06003041423303', Q: '100105163645413010 2446', R: '06003041423303 2346', S: '413010010213334445361605', T: '0040 2026', U: '000516364540', V: '002640', W: '0016233640', X: '0046 4006', Y: '0023 4023 2326', Z: '00400646',
  0: '100105163645413010', 1: '112026', 2: '01103041420646', 3: '0110304142334445361605', 4: '36300444', 5: '400003334445361605', 6: '30100105163645443303', 7: '004026', 8: '100102133342413010 1304051636454433', 9: '4333130201103041453616', '/': '4006', '-': '1333', '.': '2526',
};
const NAMES = { living: ['LIVING/ DINING', 'LIVING / DINING'], kitchen: ['KITCHEN'], main: ['MAIN BEDROOM'], bedroom: ['BEDROOM'], bath: ['BATH/ WC', 'BATH/WC'], shelter: ['HOUSE- HOLD SHELTER', 'HOUSEHOLD SHELTER'], store: ['STORE'], yard: ['SERVICE YARD'], balcony: ['BALCONY'] };
const P2 = 150;                                                                  // thicker than a partition
const TILE = ['kitchen', 'bath', 'shelter', 'yard', 'store'];

/** Draw a flat. Returns { rgba, W, H, mmPerPx, origin, words }: a point at x mm sits at x / mmPerPx + origin[0]. */
export function drawFlat(flat, style, seed = 1, long = 1000) {
  const d = dice(seed * 31 + 7), S = 2, boxes = [...flat.rooms.flatMap((r) => r.rects), ...flat.solid, ...flat.ledges, ...flat.louvres];
  const sized = style === 'sheet' || style === 'grey', pad = sized ? 1500 : d.mm(700, 1300), x0 = Math.min(...boxes.map((q) => q[0])) - pad, y0 = Math.min(...boxes.map((q) => q[1])) - pad, x1 = Math.max(...boxes.map((q) => q[2])) + pad, y1 = Math.max(...boxes.map((q) => q[3])) + pad;
  const mm = Math.max(x1 - x0, y1 - y0) / long, W = Math.round((x1 - x0) / mm), H = Math.round((y1 - y0) / mm), w = W * S, h = H * S, px = (v) => (v / mm) * S, X = (v) => px(v - x0), Y = (v) => px(v - y0);
  const pic = new Uint8ClampedArray(w * h * 3).fill(255), solid = new Uint8Array(w * h);

  /* the pen */
  const dot = (p, c, a) => { p *= 3; for (let k = 0; k < 3; k++) pic[p + k] += (c[k] - pic[p + k]) * a; };
  const area = (q, fn) => { const a = Math.max(0, Math.round(X(q[0]))), b = Math.min(w, Math.round(X(q[2]))), e = Math.min(h, Math.round(Y(q[3]))); for (let y = Math.max(0, Math.round(Y(q[1]))); y < e; y++) for (let x = a; x < b; x++) fn(y * w + x, x, y); };
  const box = (q, c, a = 1) => area(q, (p) => dot(p, c, a));
  const stroke = (xa, ya, xb, yb, c, wide = 1) => { // in picture units, so line widths do not depend on the size of the flat
    const r = (wide * S) / 2, n = Math.max(1, Math.hypot(xb - xa, yb - ya)), ux = (xb - xa) / n, uy = (yb - ya) / n;
    for (let y = Math.max(0, Math.floor(Math.min(ya, yb) - r)); y <= Math.min(h - 1, Math.max(ya, yb) + r); y++) for (let x = Math.max(0, Math.floor(Math.min(xa, xb) - r)); x <= Math.min(w - 1, Math.max(xa, xb) + r); x++) { const t = Math.min(n, Math.max(0, (x + 0.5 - xa) * ux + (y + 0.5 - ya) * uy)), g = Math.hypot(x + 0.5 - xa - ux * t, y + 0.5 - ya - uy * t); if (g <= r) dot(y * w + x, c, 1); }
  };
  const line = (a, b, e, f, c, wide) => stroke(X(a), Y(b), X(e), Y(f), c, wide), rim = (q, c, wide) => { line(q[0], q[1], q[2], q[1], c, wide); line(q[2], q[1], q[2], q[3], c, wide); line(q[2], q[3], q[0], q[3], c, wide); line(q[0], q[3], q[0], q[1], c, wide); };
  const dashed = (a, b, e, f, c, wide) => { const n = Math.ceil(Math.hypot(e - a, f - b) / 130); for (let i = 0; i < n; i += 1) line(a + ((e - a) * i) / n, b + ((f - b) * i) / n, a + ((e - a) * (i + 0.55)) / n, b + ((f - b) * (i + 0.55)) / n, c, wide); };
  const round = (cx, cy, r, from, to, c, wide) => { const n = 18; for (let i = 0; i < n; i++) { const p = from + ((to - from) * i) / n, q = from + ((to - from) * (i + 1)) / n; line(cx + Math.cos(p) * r, cy + Math.sin(p) * r, cx + Math.cos(q) * r, cy + Math.sin(q) * r, c, wide); } };
  const write = (text, cx, cy, size, c, wide, up = false) => { const k = size / 6, step = 5.6 * k; let at = -((text.length * step) - 1.6 * k) / 2; for (const ch of text) { for (const s of (FONT[ch] || '').split(' ')) for (let i = 0; i + 3 < s.length; i += 2) { const [a, b, e, f] = [+s[i] * k + at, +s[i + 1] * k - size / 2, +s[i + 2] * k + at, +s[i + 3] * k - size / 2]; if (up) stroke(cx + b, cy - a, cx + f, cy - e, c, wide); else stroke(cx + a, cy + b, cx + e, cy + f, c, wide); } at += step; } };

  /* walls: 1 partition, 2 structure */
  const rim0 = d.mm(130, 200), put = (q, v) => area(q, (p) => { solid[p] = Math.max(v, solid[p]); }), clear = (q) => area(q, (p) => { solid[p] = 0; });
  for (const r of flat.rooms) for (const q of r.rects) { const e = r.thin ? 60 : rim0; put([q[0] - e, q[1] - e, q[2] + e, q[3] + e], 1); }
  for (const q of flat.solid) put(q, 2); for (const r of flat.rooms) for (const q of r.rects) clear(q);
  const across = (o, a, b, from = o.from, to = o.to) => (o.dir === 'x' ? [from, Math.min(a, b), to, Math.max(a, b)] : [Math.min(a, b), from, Math.max(a, b), to]);
  const depth = (at, s, o) => { const m = (o.from + o.to) / 2; let e = 20; while (e < 460) { const [x, y] = o.dir === 'x' ? [m, at + s * e] : [at + s * e, m], p = Math.round(Y(y)) * w + Math.round(X(x)); if (!solid[p]) break; e += 10; } return e; };
  for (const o of flat.openings) if (o.how === 'none' && !o.wall) o.cut = null; else if (o.a === 'out') { const s = -o.into, a = o.at + (o.into * o.wall) / 2; o.cut = across(o, a, a + s * Math.max(160, depth(a, s, o))); } else o.cut = across(o, o.at - o.wall / 2 - 5, o.at + o.wall / 2 + 5);
  for (const n of flat.windows) n.cut = across(n, n.at, n.at + n.out * depth(n.at, n.out, n));
  for (const o of flat.openings) if (o.cut) clear(o.cut); for (const n of flat.windows) clear(n.cut); for (const g of flat.glazed) clear(across(g, g.at - g.wall / 2 - 5, g.at + g.wall / 2 + 5));
  for (const q of flat.cupboards) { put(q, 2); clear([q[0] + 70, q[1] + 70, q[2] - 70, q[3] - 70]); }

  /* floors */
  const lift = d.mm(-300, 100) / 25, paint = style !== 'sheet' && style !== 'plain', warm = style === 'pale' ? d.pick([[246, 244, 241], [243, 240, 230], [241, 236, 224]]) : d.pick([[195, 185, 160], [202, 192, 176], [184, 170, 146], [190, 178, 150]]).map((v) => v + lift), cool = d.pick([[212, 212, 204], [217, 217, 216], [205, 206, 198], [224, 224, 228]]), bed = style === 'pale' ? d.pick([[184, 170, 146], [190, 178, 150], [204, 194, 178]]) : warm;
  const floorOf = (kind) => { if (style === 'grey') return kind === 'main' || kind === 'bedroom' || kind === 'store' ? [201, 170, 122] : kind === 'bath' ? [222, 219, 212] : kind === 'yard' || kind === 'balcony' ? [203, 201, 195] : [241, 238, 229]; if (kind === 'balcony') return [218, 184, 130]; return kind === 'bath' ? cool.map((v) => v - 10) : TILE.includes(kind) ? cool : kind === 'main' || kind === 'bedroom' ? bed : warm; };
  const kindOf = (id) => (flat.rooms.find((r) => r.id === id) || {}).kind;
  if (paint) {
    for (const r of flat.rooms) for (const q of r.rects) {
      const c = floorOf(r.kind); box(q, c);
      if (style === 'grey') { if (r.kind === 'main' || r.kind === 'bedroom') for (let y = q[1] + 120; y < q[3]; y += 120) box([q[0], y, q[2], y + 14], [176, 144, 98], 0.5); if (r.kind === 'bath') for (let i = 0; i < areaOf(q) * 40; i++) { const a = q[0] + d.next() * (q[2] - q[0] - 40), b = q[1] + d.next() * (q[3] - q[1] - 40); box([a, b, a + 35, b + 35], d.pick([[60, 50, 45], [170, 90, 60], [150, 150, 150]]), 0.8); } }
    }
    for (const o of flat.openings) if (o.cut && o.a !== 'out') box(o.cut, floorOf(TILE.includes(kindOf(o.a)) ? kindOf(o.b) : kindOf(o.a)));
    for (const g of flat.glazed) box(across(g, g.at - g.wall / 2 - 5, g.at + g.wall / 2 + 5), cool);
    if (style !== 'grey') for (const r of flat.rooms) { const b = [Math.min(...r.rects.map((q) => q[0])), Math.min(...r.rects.map((q) => q[1])), Math.max(...r.rects.map((q) => q[2])), Math.max(...r.rects.map((q) => q[3]))]; for (const e of [60, 120, 200]) for (const q of r.rects) { const s = 0.035; if (q[1] === b[1]) box([q[0], q[1], q[2], q[1] + e], [0, 0, 0], s); if (q[0] === b[0]) box([q[0], q[1], q[0] + e, q[3]], [0, 0, 0], s); } }   // soft shade along the walls
  }

  /* walls on the picture */
  const ink = style === 'grey' ? [8, 8, 8] : style === 'plain' ? d.pick([[0, 0, 0], [40, 40, 40]]) : [4, 4, 4], hollow = style === 'sheet', part = style === 'grey' ? [148, 148, 148] : ink;
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const p = y * w + x, v = solid[p]; if (!v) continue; if (v === 2 || !hollow) dot(p, v === 2 ? ink : part, 1); else dot(p, solid[p - 2] !== 1 || solid[p + 2] !== 1 || solid[p - 2 * w] !== 1 || solid[p + 2 * w] !== 1 ? [0, 0, 0] : [255, 255, 255], 1); }

  /* furniture and fittings, kept off the doors */
  const thin = style === 'sheet' ? [0, 0, 0] : [105, 105, 105], fine = style === 'sheet' ? 1 : 0.8, taken = flat.openings.filter((o) => o.cut).map((o) => { const n = o.to - o.from, a = o.dir === 'x' ? [o.from, o.at - n * 0.85, o.to, o.at + n * 0.85] : [o.at - n * 0.85, o.from, o.at + n * 0.85, o.to]; return a; }).concat(flat.cupboards);
  const clash = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 5 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 5;
  /** Stand a piece `along` x `deep` against a wall of the room; returns its box and the side it leans on. */
  const stand = (r, along, deep) => { const q = r.rects.slice().sort((a, b) => areaOf(b) - areaOf(a))[0], tries = []; for (const side of ['n', 's', 'w', 'e']) { const flatWall = side === 'n' || side === 's', len = flatWall ? q[2] - q[0] : q[3] - q[1]; if (len < along || (flatWall ? q[3] - q[1] : q[2] - q[0]) < deep) continue; for (const t of [0, 0.5, 1]) { const s = t * (len - along); tries.push([side, flatWall ? [q[0] + s, side === 'n' ? q[1] : q[3] - deep, q[0] + s + along, side === 'n' ? q[1] + deep : q[3]] : [side === 'w' ? q[0] : q[2] - deep, q[1] + s, side === 'w' ? q[0] + deep : q[2], q[1] + s + along]]); } } for (let i = tries.length - 1; i > 0; i--) { const j = Math.floor(d.next() * (i + 1)); [tries[i], tries[j]] = [tries[j], tries[i]]; } const got = tries.find(([, b]) => !taken.some((t) => clash(t, b))); if (got) taken.push(got[1]); return got ? { side: got[0], box: got[1] } : null; };
  const piece = (q, c = [255, 255, 255]) => { if (style !== 'sheet') box([q[0] + 30, q[1] + 40, q[2] + 40, q[3] + 60], [0, 0, 0], paint ? 0.08 : 0); box(q, c); rim(q, thin, fine); };
  const strip = (p, a, b) => { const q = p.box; return p.side === 'n' ? [q[0], q[1] + a, q[2], q[1] + b] : p.side === 's' ? [q[0], q[3] - b, q[2], q[3] - a] : p.side === 'w' ? [q[0] + a, q[1], q[0] + b, q[3]] : [q[2] - b, q[1], q[2] - a, q[3]]; };
  const furnished = style === 'brochure' || style === 'pale' || (style === 'grey' && d.chance(0.3)), fitted = furnished || style === 'sheet';
  if (fitted) for (const r of flat.rooms) {
    if (furnished && (r.kind === 'main' || r.kind === 'bedroom')) { const wd = stand(r, d.mm(1400, 1700), 560); if (wd) { piece(wd.box); const q = strip(wd, 120, 480), n = 11; for (let i = 1; i < n; i++) { const flatWall = wd.side === 'n' || wd.side === 's'; if (flatWall) line(q[0] + ((q[2] - q[0]) * i) / n, q[1], q[0] + ((q[2] - q[0]) * (i + (i % 3 ? 0 : 0.4))) / n, q[3], [30, 30, 30], 1); else line(q[0], q[1] + ((q[3] - q[1]) * i) / n, q[2], q[1] + ((q[3] - q[1]) * (i + (i % 3 ? 0 : 0.4))) / n, [30, 30, 30], 1); } } const b = stand(r, d.mm(1450, 1650), 1950); if (b) { piece(b.box); const q = strip(b, 40, 430); if (b.side === 'n' || b.side === 's') { const m = (q[0] + q[2]) / 2; piece([q[0] + 60, q[1], m - 40, q[3]]); piece([m + 40, q[1], q[2] - 60, q[3]]); } else { const m = (q[1] + q[3]) / 2; piece([q[0], q[1] + 60, q[2], m - 40]); piece([q[0], m + 40, q[2], q[3] - 60]); } rim(strip(b, 500, 560), thin, fine); } }
    if (furnished && r.kind === 'living') { const s = stand(r, 2000, 820); if (s) { piece(s.box); piece(strip(s, 0, 200)); } const t = stand(r, 1500, 400); if (t) piece(t.box); const q = r.rects.slice().sort((a, b) => areaOf(b) - areaOf(a))[0], c = [(q[0] + q[2]) / 2 - 280, (q[1] + q[3]) / 2 - 450, (q[0] + q[2]) / 2 + 280, (q[1] + q[3]) / 2 + 450]; if (!taken.some((x) => clash(x, c))) { piece(c); taken.push(c); } const e = stand(r, 1250, 1300); if (e) { const b = e.box; for (const k of [0.12, 0.55]) { piece([b[0], b[1] + (b[3] - b[1]) * k, b[0] + 350, b[1] + (b[3] - b[1]) * k + 400]); piece([b[2] - 350, b[1] + (b[3] - b[1]) * k, b[2], b[1] + (b[3] - b[1]) * k + 400]); } piece([b[0] + 260, b[1], b[2] - 260, b[3]]); } }
    if (r.kind === 'kitchen') { for (const [n, extra] of [[d.mm(1700, 2300), 'sink'], [d.mm(1100, 1500), 'hob'], [700, '']]) { const c = stand(r, n, 580); if (!c) continue; if (furnished) piece(c.box); else if (extra === 'sink') { piece(c.box); } const q = c.box, m = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2]; if (extra === 'sink' && (furnished || d.chance(0.7))) { const k = [m[0] - 260, m[1] - 200, m[0] + 260, m[1] + 200]; piece(k); rim([k[0] + 50, k[1] + 50, m[0], k[3] - 50], thin, fine); for (let i = 1; i < 6; i++) line(m[0] + 40 + i * 32, k[1] + 60, m[0] + 40 + i * 32, k[3] - 60, thin, fine); } if (extra === 'hob' && furnished) for (const [a, b, z] of [[-130, 0, 85], [80, -90, 55], [80, 90, 55]]) round(m[0] + a, m[1] + b, z, 0, 6.3, thin, fine); } }
    if (r.kind === 'yard' && furnished) { const c = stand(r, 620, 600); if (c) { piece(c.box); const q = c.box; rim([q[0] + 110, q[1] + 110, q[2] - 110, q[3] - 110], [40, 40, 40], 1); } }
    if (r.kind === 'bath') { const c = stand(r, 400, 660); if (c) { const q = strip(c, 0, 210); piece(q); const u = strip(c, 210, 640), m = [(u[0] + u[2]) / 2, (u[1] + u[3]) / 2]; for (let k = 190; k > 0 && style !== 'sheet'; k -= 12) round(m[0], m[1], k, 0, 6.3, [255, 255, 255], 2); round(m[0], m[1], 195, 0, 6.3, thin, fine); } const b = stand(r, 500, 430); if (b) { piece(b.box); const q = b.box; rim([q[0] + 60, q[1] + 60, q[2] - 60, q[3] - 60], thin, fine); } const q = r.rects[0]; if (d.chance(0.8)) { const k = q[2] - 850 > q[0] ? q[2] - 850 : q[0] + 600; dashed(k, q[1], k, q[3], thin, fine); } }
  }

  /* doors, windows, ledges */
  for (const o of flat.openings) {
    if (!o.cut) { if (d.chance(0.5)) dashed(...(o.dir === 'x' ? [o.from, o.at, o.to, o.at] : [o.at, o.from, o.at, o.to]), thin, fine); continue; }
    const n = o.to - o.from, face = o.at + (o.into * o.wall) / 2, pt = (t, s) => (o.dir === 'x' ? [o.from + t, face + o.into * s] : [face + o.into * s, o.from + t]), seg = (t1, s1, t2, s2, c = thin, wd = fine) => line(...pt(t1, s1), ...pt(t2, s2), c, wd);
    if (o.a === 'out' && style !== 'grey' && d.chance(0.7)) { const q = o.cut; line(...(o.dir === 'x' ? [q[0], q[1], q[2], q[1]] : [q[0], q[1], q[0], q[3]]), thin, fine); line(...(o.dir === 'x' ? [q[0], q[3], q[2], q[3]] : [q[2], q[1], q[2], q[3]]), thin, fine); }
    if (furnished && o.wall > P2 && o.a !== 'out') { box(o.cut, [255, 255, 255]); rim(o.cut, thin, fine); }   // the shelter's steel door frame
    if (style === 'plain' && d.chance(0.25)) continue;
    if (o.how === 'swing' || o.how === 'main') { const main = o.how === 'main', leaf = main ? n * 0.8 : n, hx = o.hinge ? n : 0, dirn = o.hinge ? -1 : 1, [cx, cy] = pt(hx, 0), a0 = o.dir === 'x' ? (o.hinge ? Math.PI : 0) : (o.hinge ? -Math.PI / 2 : Math.PI / 2), a1 = o.dir === 'x' ? (o.into > 0 ? Math.PI / 2 : -Math.PI / 2) : (o.into > 0 ? 0 : Math.PI); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; if (Math.abs(da) > 1.7) da = da > 0 ? da - Math.PI : da + Math.PI; seg(hx, 0, hx, leaf); round(cx, cy, leaf, a0, a0 + da, thin, fine); if (style === 'sheet') seg(hx + dirn * 40, 0, hx + dirn * 40, leaf); if (main) round(...pt(n - hx, 0), n * 0.2, a0 + Math.PI, a0 + Math.PI - da, thin, fine); if (style === 'grey') { const q = o.cut; box(q, [252, 252, 252]); rim(q, [190, 190, 190], 1); } }
    if (o.how === 'fold') { const half = Math.round(o.from) % 2, b = half ? n * 0.63 : n, s = half ? n * 0.39 : n * 0.42; /* HDB also draws it half folded to one side: the V is then narrower than the opening */ seg(0, 0, b / 2, s); seg(b / 2, s, b, 0); if (style === 'grey') rim(o.cut, [190, 190, 190], 1); }
    if (o.how === 'slide') { const m = o.at; for (const [a, b, s] of [[0, 0.55, -18], [0.45, 1, 18]]) line(...(o.dir === 'x' ? [o.from + n * a, m + s, o.from + n * b, m + s] : [m + s, o.from + n * a, m + s, o.from + n * b]), thin, 1.4); }
  }
  for (const g of flat.glazed) { // a glass partition with a folding door in it
    const o = flat.openings.find((q) => q.dir === g.dir && Math.abs(q.at - g.at) < 2 && q.from >= g.from && q.to <= g.to), a = g.at - 32, b = g.at + 32; for (const [s, e] of [[g.from, o ? o.from : g.to], [o ? o.to : g.to, g.to]]) if (e - s > 60) { const q = across(g, a, b, s, e); if (paint) box(q, [255, 255, 255]); rim(q, thin, fine); } if (o) line(...(o.dir === 'x' ? [o.from, o.at, o.to, o.at] : [o.at, o.from, o.at, o.to]), thin, 0.6);
    const post = [g.from, g.to - 70]; for (const s of post) box(across(g, g.at - 50, g.at + 50, s, s + 70), ink);
  }
  for (const n of flat.windows) { const q = n.cut; box(q, [255, 255, 255]); const k = style === 'sheet' ? d.pick([3, 4]) : 3, edge = style === 'sheet' ? [0, 0, 0] : style === 'grey' ? [150, 150, 150] : d.pick([[90, 90, 90], [130, 130, 130]]); for (let i = 0; i < k; i++) { const t = i / (k - 1); if (n.dir === 'x') line(q[0], q[1] + (q[3] - q[1]) * t, q[2], q[1] + (q[3] - q[1]) * t, edge, fine); else line(q[0] + (q[2] - q[0]) * t, q[1], q[0] + (q[2] - q[0]) * t, q[3], edge, fine); } }
  if (style !== 'plain' && style !== 'grey') {
    for (const q of flat.louvres) { rim(q, style === 'sheet' ? thin : [175, 175, 175], fine); const lie = q[2] - q[0] > q[3] - q[1], e = 260; for (let i = 0; i < 5; i++) { const t = 0.2 + i * 0.14; if (lie) line(q[0] + e, q[1] + (q[3] - q[1]) * t, q[2] - e, q[1] + (q[3] - q[1]) * t, thin, 1); else line(q[0] + (q[2] - q[0]) * t, q[1] + e, q[0] + (q[2] - q[0]) * t, q[3] - e, thin, 1); } }
    for (const q of flat.ledges) { rim(q, [150, 150, 150], 1); rim([q[0] + 90, q[1] + 90, q[2] - 90, q[3] - 90], [120, 120, 120], 1); }
  }

  /* names and sizes */
  const words = [], black = [10, 10, 10], size = d.mm(20, 26) * (style === 'sheet' ? 1.15 : 1), heavy = style === 'sheet' ? 1.1 : d.pick([1.6, 2.2]);
  if (style !== 'plain' || d.chance(0.5)) for (const r of flat.rooms) {
    if (style === 'plain' && r.kind === 'store') continue; const q = r.rects.slice().sort((a, b) => areaOf(b) - areaOf(a))[0], label = d.pick(NAMES[r.kind] || ['']), room = px(q[2] - q[0]); let rows = [label]; if (label.length * size * 0.93 > room * 0.92) rows = label.split(' '); const s = Math.min(size, (room * 0.92) / (Math.max(...rows.map((t) => t.length)) * 0.93)); let cy = Y((q[1] + q[3]) / 2 + (r.kind === 'main' || r.kind === 'bedroom' ? (q[3] - q[1]) * 0.15 : 0)) - ((rows.length - 1) * s * 1.5) / 2; const cx = X((q[0] + q[2]) / 2);
    for (const row of rows) { write(row, cx, cy, s, black, heavy); for (const t of row.split(' ')) words.push({ t, x: cx / S, y: cy / S }); cy += s * 1.5; }
    if (style === 'grey') write(r.area.toFixed(2), cx, cy, s, black, heavy);
  }
  if (flat.ledges.length && (style === 'brochure' || style === 'pale' || style === 'sheet')) for (const q of flat.ledges) { const cx = X((q[0] + q[2]) / 2), cy = Y((q[1] + q[3]) / 2); write('AIR-CON', cx, cy - 14, 15, black, 1.4); write('LEDGE', cx, cy + 14, 15, black, 1.4); for (const [t, y] of [['AIR-CON', -14], ['LEDGE', 14]]) words.push({ t, x: cx / S, y: (cy + y) / S }); }
  if (sized) {
    const xs = [...new Set(flat.rooms.flatMap((r) => r.rects.flatMap((q) => [q[0], q[2]])))].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 500), ys = [...new Set(flat.rooms.flatMap((r) => r.rects.flatMap((q) => [q[1], q[3]])))].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 500), yy = y0 + 450, xx = x0 + 450, c = [60, 60, 60];
    line(xs[0], yy, xs[xs.length - 1], yy, c, 0.9); line(xx, ys[0], xx, ys[ys.length - 1], c, 0.9); xs.forEach((v, i) => { line(v, yy - 120, v, yy + 160, c, 0.9); line(v - 60, yy + 60, v + 60, yy - 60, c, 1.2); if (i) write(String(v - xs[i - 1]), X((v + xs[i - 1]) / 2), Y(yy - 170), 15, c, 1); }); ys.forEach((v, i) => { line(xx - 120, v, xx + 160, v, c, 0.9); line(xx - 60, v + 60, xx + 60, v - 60, c, 1.2); if (i) write(String(v - ys[i - 1]), X(xx - 170), Y((v + ys[i - 1]) / 2), 15, c, 1, true); });
  }

  /* down to size, with the wear a real file has: softer scans, a little noise */
  const rgba = new Uint8ClampedArray(W * H * 4), soft = d.chance(0.3), noise = d.chance(0.4) ? d.mm(50, 150) / 25 : 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = (y * W + x) * 4, n = noise ? (d.next() - 0.5) * noise : 0;
    for (let k = 0; k < 3; k++) { let t = 0, c = 0; const e = soft ? 1 : 0; for (let j = -e; j < S + e; j++) for (let i = -e; i < S + e; i++) { const a = x * S + i, b = y * S + j; if (a < 0 || b < 0 || a >= w || b >= h) continue; t += pic[(b * w + a) * 3 + k]; c++; } rgba[p + k] = t / c + n; }
    rgba[p + 3] = 255;
  }
  return { rgba, W, H, mmPerPx: mm, origin: [-x0 / mm, -y0 / mm], words };
}
const areaOf = (q) => ((q[2] - q[0]) * (q[3] - q[1])) / 1e6;
