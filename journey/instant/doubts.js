// Home & Me instant design: what the reader is not sure of, and what the customer says about it. Nothing uncertain goes on without an
// answer. What was missed without a trace cannot be listed here: for that the page shows the counts and asks the customer to compare.
// Pure functions on a flat in the "hnm-flat-v1" form.
const BEDS = ['main', 'bedroom'], LIT = ['living', 'main', 'bedroom'];

/** Every open question, rooms first: { what: 'room' | 'dark' | 'door' | 'window', why, room } or { ..., at: place in its list }. */
export function doubts(flat) {
  const kind = (id) => (flat.rooms.find((r) => r.id === id) || {}).kind, list = [], next = (r) => flat.openings.filter((o) => o.a === r.id || o.b === r.id).map((o) => kind(o.a === r.id ? o.b : o.a));
  for (const r of flat.rooms) {
    if (r.sure) continue; const ways = next(r);
    if (r.unsure) list.push({ what: 'room', why: r.unsure, room: r.id });
    else if (['kitchen', 'bath'].includes(r.kind) && ways.some((k) => BEDS.includes(k)) && ways.length > 1) list.push({ what: 'room', why: 'through', room: r.id });   // people do not walk through these to a bedroom
  }
  for (const r of flat.rooms) if (LIT.includes(r.kind) && !r.dark && !flat.windows.some((w) => w.room === r.id) && !next(r).includes('balcony')) list.push({ what: 'dark', room: r.id });
  flat.openings.forEach((o, at) => { if (o.unsure) list.push({ what: 'door', at }); }); flat.windows.forEach((w, at) => { if (w.unsure) list.push({ what: 'window', at, room: w.room }); });
  return list;
}

/** The customer says it is as shown. */
export function settle(flat, d) {
  if (d.what === 'door') delete flat.openings[d.at].unsure; else if (d.what === 'window') delete flat.windows[d.at].unsure; else { const r = flat.rooms.find((q) => q.id === d.room); if (d.what === 'dark') r.dark = true; else { r.sure = true; delete r.unsure; } }
}

/** What the reader makes of the printed names: a room without one, or with two, may have the wrong borders. marks: { kind, x, y } in mm. */
export function doubtNames(flat, marks) {
  for (const r of flat.rooms) {
    const said = new Set(marks.filter((m) => m.kind !== 'air' && r.rects.some((q) => m.x > q[0] && m.x < q[2] && m.y > q[1] && m.y < q[3])).map((m) => m.kind));
    if (said.size > 1) r.unsure = 'two'; else if (!said.size && r.kind !== 'hall') r.unsure = 'unnamed'; else if (said.size && !said.has(r.kind)) r.unsure = 'other';
  }
}
