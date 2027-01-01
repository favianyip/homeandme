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
