// Home & Me instant design: what the reader is not sure of, and what the customer says about it. Nothing uncertain goes on without an
// answer. What was missed without a trace cannot be listed here: for that the page shows the counts and asks the customer to compare.
// Pure functions on a flat in the "hnm-flat-v1" form.
import { edgesOf, KINDS } from './read-plan.js';

const BEDS = ['main', 'bedroom'], LIT = ['living', 'main', 'bedroom'], AIRED = ['bath', 'kitchen', 'yard'];
/** Has this room a wall with no other room behind it? */
const facesOut = (flat, r) => edgesOf(r.rects).some((e) => { const m = (e.from + e.to) / 2; return e.to - e.from > 600 && ![150, 350].some((k) => flat.rooms.some((o) => o !== r && o.rects.some((q) => { const [x, y] = e.dir === 'x' ? [m, e.at + e.out * k] : [e.at + e.out * k, m]; return x > q[0] && x < q[2] && y > q[1] && y < q[3]; }))); });

/** Every open question, rooms first: { what: 'room' | 'dark' | 'door' | 'window', why, room } or { ..., at: place in its list }. */
export function doubts(flat) {
  const kind = (id) => (flat.rooms.find((r) => r.id === id) || {}).kind, list = [], next = (r) => flat.openings.filter((o) => o.a === r.id || o.b === r.id).map((o) => kind(o.a === r.id ? o.b : o.a));
  for (const r of flat.rooms) {
    if (r.sure) continue; const ways = next(r);
    if (r.unsure) list.push({ what: 'room', why: r.unsure, room: r.id });
    else if (['kitchen', 'bath'].includes(r.kind) && ways.some((k) => BEDS.includes(k)) && ways.length > 1) list.push({ what: 'room', why: 'through', room: r.id });   // people do not walk through these to a bedroom
  }
  for (const r of flat.rooms) if (!r.dark && !flat.windows.some((w) => w.room === r.id) && !next(r).some((k) => k === 'balcony' || k === 'yard') && (LIT.includes(r.kind) || (AIRED.includes(r.kind) && facesOut(flat, r)))) list.push({ what: 'dark', room: r.id });
  flat.openings.forEach((o, at) => { if (o.unsure) list.push({ what: 'door', at }); }); flat.windows.forEach((w, at) => { if (w.unsure) list.push({ what: 'window', at, room: w.room }); });
  return list;
}

/** The customer says it is as shown. */
export function settle(flat, d) {
  if (d.what === 'door') delete flat.openings[d.at].unsure; else if (d.what === 'window') delete flat.windows[d.at].unsure; else { const r = flat.rooms.find((q) => q.id === d.room); if (d.what === 'dark') r.dark = true; else { r.sure = true; delete r.unsure; } }
}

const ROOMS = { two: 'Two room names are printed in this', unnamed: 'We found no name on your plan for this', other: 'Your plan seems to print another name in this', through: 'This' };
/** The question in words: { text, yes, no, move }. no and move are left out where they make no sense. */
export function question(flat, d) {
  const name = (id) => (id === 'out' ? 'outside' : 'the ' + KINDS[(flat.rooms.find((r) => r.id === id) || {}).kind || 'living'].toLowerCase());
  if (d.what === 'dark') return { text: `We found no window in ${name(d.room)}. Does it have one?`, yes: 'It has no window', no: 'Mark its window' };
  if (d.what === 'window') return { text: `Is there a window in ${name(d.room)}, at the dashed line?`, yes: 'Yes, there is', no: 'No, take it away', move: true };
  if (d.what === 'door') { const o = flat.openings[d.at]; return o.a === 'out' || o.b === 'out' ? { text: 'Is this your main door, at the dashed line?', yes: 'Yes, it is', no: 'No, I will mark it' } : { text: `Is there a door or opening between ${name(o.a)} and ${name(o.b)}, at the dashed line?`, yes: 'Yes, there is', no: 'No, take it away', move: true }; }
  const kind = KINDS[flat.rooms.find((r) => r.id === d.room).kind].toLowerCase(); return { text: d.why === 'through' ? `The only other way to a bedroom seems to run through this ${kind}. Are its name, walls and doors right?` : `${ROOMS[d.why]} ${kind}. Are its name and its walls right?`, yes: 'Yes, it is right', no: 'Correct it' };
}

/** What the reader makes of the printed names: a room without one, or with two, may have the wrong borders. marks: { kind, x, y } in mm. */
export function doubtNames(flat, marks) {
  for (const r of flat.rooms) {
    const said = new Set(marks.filter((m) => m.kind !== 'air' && r.rects.some((q) => m.x > q[0] && m.x < q[2] && m.y > q[1] && m.y < q[3])).map((m) => m.kind));
    if (said.size > 1) r.unsure = 'two'; else if (!said.size && r.kind !== 'hall') r.unsure = 'unnamed'; else if (said.size && !said.has(r.kind)) r.unsure = 'other';
  }
  // the edge of an air-con ledge runs along the wall like the lines of a window
  for (const w of flat.windows) for (const m of marks) if (m.kind === 'air') { const [across, along] = w.dir === 'x' ? [m.y, m.x] : [m.x, m.y], far = (across - w.at) * w.out; if (far > 0 && far < 1600 && along > w.from - 600 && along < w.to + 600) w.unsure = true; }
}
