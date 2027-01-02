// Home & Me instant design: the floor area printed beside a plan. Brochures write it above every flat, and it is surer than the size
// the customer chose, because one page often shows flats of several sizes.

/** words: [{ t, x, y }] of the page, box: { x, y, w, h } of the plan, in the same measure. Gives square metres, or 0. */
export function printedArea(words, box) {
  const lines = []; for (const w of [...words].sort((a, b) => a.y - b.y || a.x - b.x)) { const l = lines.find((q) => Math.abs(q[0].y - w.y) < box.h * 0.012); if (l) l.push(w); else lines.push([w]); }
  const found = []; for (const l of lines) {
    let text = ''; const spots = []; for (const w of l.sort((a, b) => a.x - b.x)) { for (let i = 0; i <= w.t.length; i++) spots.push(w); text += w.t + ' '; }
    // loose on purpose: in a brochure that holds its words as a picture, "Floor Area 40sqm" may come back as "Foor Ar 40 gm"
    for (const m of text.matchAll(/\bar(?:ea?)?\b\D{0,12}(\d{2,3})\s*(?:s\s*[qga]|[qg])\.?\s*m/gi)) { const a = spots[m.index], b = spots[m.index + m[0].length - 1]; found.push({ sqm: +m[1], x: (a.x + b.x) / 2, y: a.y }); }
  }
  const far = (f) => Math.hypot(Math.max(box.x - f.x, 0, f.x - box.x - box.w), Math.max(box.y - f.y, 0, f.y - box.y - box.h)), best = found.filter((f) => f.sqm >= 28 && f.sqm <= 180).sort((a, b) => far(a) - far(b))[0];
  return best && far(best) < Math.max(box.w, box.h) * 0.5 ? best.sqm : 0;
}

const middle = (list) => list.slice().sort((a, b) => a - b)[list.length >> 1];
/** The values of which most agree, within 4%: their middle and how many there are. Null when fewer than three do, or fewer than half. */
function agreed(list) {
  const best = list.map((v) => list.filter((o) => Math.abs(o / v - 1) < 0.04)).sort((a, b) => b.length - a.length)[0]; return best && best.length > 2 && best.length * 2 >= list.length ? { f: middle(best), n: best.length } : null;
}
/** How much longer everything is by the numbers printed on the plan than as it was read: { f, n, by, clash, odd }, or null when they say nothing sure. Two kinds of numbers are used, each only when at least
 *  three of them agree: the measures along an edge, where the middles of two neighbours lie half of both apart, and the area printed in a room. clash: the two kinds do not agree with each other. odd: rooms whose printed area
 *  does not fit the walls that were read, once everything has that scale.
 *  words: { t, x, y } in pixels of the picture the flat was read from. */
export function printedScale(flat, words) {
  const mm = flat.mmPerPx, steps = [], row = words.filter((w) => /^\d{3,4}$/.test(w.t) && +w.t >= 300).sort((a, b) => a.x - b.x);
  for (const a of row) { const b = row.find((o) => o.x > a.x && Math.abs(o.y - a.y) < 8 && !words.some((w) => w !== a && w !== o && w.x > a.x && w.x < o.x && Math.abs(w.y - a.y) < 12)); if (b && +a.t % 25 === 0 && +b.t % 25 === 0) steps.push((+a.t + +b.t) / 2 / ((b.x - a.x) * mm)); }
  // 8.95 is now and then read as 895: a room's size without its point, where it can be no measure of a wall
  const sized = (r) => words.filter((w) => r.rects.some((q) => w.x * mm > q[0] && w.x * mm < q[2] && w.y * mm > q[1] && w.y * mm < q[3])).flatMap((w) => { const point = /^\d{1,2}\.\d{1,2}$/.test(w.t) && +w.t > 1, lost = /^\d{3,4}$/.test(w.t) && +w.t % 25 > 0 && +w.t / 100 > r.area * 0.5 && +w.t / 100 < r.area * 2; return point || lost ? [{ t: point ? w.t : (+w.t / 100).toFixed(2), lost }] : []; });
  const areas = flat.rooms.flatMap((r) => { const here = sized(r); return here.length === 1 ? [{ id: r.id, ...here[0], area: r.area, f: Math.sqrt(+here[0].t / r.area) }] : []; });
  const along = agreed(steps), inside = agreed(areas.filter((q) => !q.lost).map((q) => q.f)); if (!along && !inside) return null; const { f, n } = along || inside, clash = !!along && !!inside && Math.abs(along.f / inside.f - 1) > 0.06;
  return { f, n, by: along && inside ? 'both' : along ? 'measures' : 'areas', clash, odd: clash ? [] : areas.filter((q) => ['', 1, 2, 3, 4].every((d) => Math.abs(+(d + q.t) / (q.area * f * f) - 1) > 0.15)).map((q) => q.id) };   // the text reader drops a first digit now and then
}
