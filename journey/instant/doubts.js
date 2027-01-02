// Home & Me instant design: what the reader is not sure of, and what the customer says about it. Nothing uncertain goes on without an
// answer. What was missed without a trace cannot be listed here: for that the page shows the counts and asks the customer to compare.
// Pure functions on a flat in the "hnm-flat-v1" form.
import { drawBent } from './bent-edit.js';
import { onFloor, wallEdges } from './bends.js';
import { edgesOf, KINDS } from './read-plan.js';
import { resize } from './edit.js';

/** Bedrooms in an HDB flat, by the size the customer picked. A three-generation flat is sold with the larger sizes. */
const USUAL = { '2-room': [1, 1], '3-room': [2, 2], '4-room': [3, 3], '5-room': [3, 4], Executive: [3, 4] };
const inside = (r, x, y) => onFloor(r, x, y);
const BEDS = ['main', 'bedroom'], LIT = ['living', 'main', 'bedroom'], AIRED = ['bath', 'kitchen', 'yard'];
/** Has this room a wall with no other room behind it? */
const facesOut = (flat, r) => wallEdges(r).some((e) => { const m = (e.from + e.to) / 2; return e.to - e.from > 600 && ![150, 350].some((k) => flat.rooms.some((o) => o !== r && inside(o, ...(e.dir === 'x' ? [m, e.at + e.out * k] : [e.at + e.out * k, m])))); });

/** Bedrooms found, and the usual number when the two differ: { found, usual }, or null. flat.size is what the customer picked; without it nothing is asked. */
function bedrooms(flat) {
  const usual = USUAL[flat.size], found = flat.rooms.filter((r) => BEDS.includes(r.kind)).length; return !usual || flat.beds === found || (found >= usual[0] && found <= usual[1]) ? null : { found, usual: usual[0] };
}

/** Were two of the four kinds of room that every flat has not found? */
export const kindsLacking = (flat) => [['living'], ['kitchen'], ['bath'], BEDS].filter((l) => !flat.rooms.some((r) => l.includes(r.kind))).length > 1;

/** Is only a part of the flat on the picture? Then a room ends at the edge of the picture and not at a wall, or two of the four kinds of room that every
 *  flat has were not found. span: width and height of the picture in mm. */
export function cutOff(flat, span) { return kindsLacking(flat) || flat.rooms.some((r) => edgesOf(r.rects).some((e) => e.to - e.from > 900 && Math.min(e.at, span[e.dir === 'x' ? 1 : 0] - e.at) < 60)); }

/** Rooms of a whole flat at the least, by the size the customer picked, and the largest that each room is ever built, in square metres. */
const FEWEST = { '2-room': 3, '3-room': 4, '4-room': 5, '5-room': 5, Executive: 5 }, LARGEST = { main: 30, bedroom: 24, kitchen: 26, bath: 10, yard: 12, shelter: 6 };
/** Can this be only a piece of a flat, such as one room taken for all of it, or more than one flat? Spread over the whole floor area, a piece gets walls or rooms far too
 *  large, or too few rooms. Two homes have two kitchens, or leave many walls with no room beside them. */
export const looksPart = (flat) => !flat.whole && (flat.walls > 450 || flat.strays > 0.2 || flat.cut || ['living', 'kitchen'].some((k) => flat.rooms.filter((r) => r.kind === k).length > 1) || flat.rooms.length < (FEWEST[flat.size] || 3) || flat.rooms.some((r) => r.area > (LARGEST[r.kind] || Infinity)));

/** Every open question, rooms first: { what: 'part' | 'size' | 'bent' | 'beds' | 'lost' | 'unread' | 'room' | 'dark' | 'door' | 'window', why, room } or { ..., at: place in its list }. */
export function doubts(flat) {
  const kind = (id) => (flat.rooms.find((r) => r.id === id) || {}).kind, list = [], next = (r) => flat.openings.filter((o) => o.a === r.id || o.b === r.id).map((o) => kind(o.a === r.id ? o.b : o.a));
  if (looksPart(flat)) list.push({ what: 'part' });
  if (flat.printed) list.push({ what: 'size' });
  (flat.bent || []).forEach((q, at) => list.push({ what: 'bent', at }));   // rooms are made of straight pieces: a slanted or round wall cannot be shown
  if (bedrooms(flat)) list.push({ what: 'beds' });
  (flat.lost || []).forEach((m, at) => { if (!flat.rooms.some((r) => inside(r, m.x, m.y))) list.push({ what: 'lost', at }); });
  (flat.unread || []).forEach((q, at) => { if (!flat.rooms.some((r) => inside(r, ...q.at))) list.push({ what: 'unread', at }); });
  for (const r of flat.rooms) {
    if (r.sure) continue; const ways = next(r);
    if (r.unsure) list.push({ what: 'room', why: r.unsure, room: r.id });
    else if (['kitchen', 'bath'].includes(r.kind) && ways.some((k) => BEDS.includes(k)) && ways.length > 1) list.push({ what: 'room', why: 'through', room: r.id });   // people do not walk through these to a bedroom
  }
  for (const r of flat.rooms) if (!r.dark && !flat.windows.some((w) => w.room === r.id) && !next(r).some((k) => k === 'balcony' || k === 'yard') && (LIT.includes(r.kind) || (AIRED.includes(r.kind) && facesOut(flat, r)))) list.push({ what: 'dark', room: r.id });
  flat.openings.forEach((o, at) => { if (o.unsure) list.push({ what: 'door', at }); }); flat.windows.forEach((w, at) => { if (w.unsure) list.push({ what: 'window', at, room: w.room }); });
  return list;
}

/** Can this slanted or round wall be drawn as it is on the plan? */
const drawable = (flat, d) => !!drawBent(structuredClone(flat), flat.bent[d.at]);
/** A slanted or round wall that is shown straight stays on the list flat.straight, for the person who checks the request. The reader can take the false straight wall for a window: a solid wall has none, and where the plan is not clear the customer is asked. */
export function showStraight(flat, d) {
  const [wall] = flat.bent.splice(d.at, 1), [x0, y0, x1, y1] = wall.box, here = (w) => { const along = (w.from + w.to) / 2, [x, y] = w.dir === 'x' ? [along, w.at] : [w.at, along]; return x > x0 && x < x1 && y > y0 && y < y1; };
  (flat.straight ??= []).push(wall); if (wall.as === 'wall') flat.windows = flat.windows.filter((w) => !here(w)); else if (wall.as === '') for (const w of flat.windows) if (here(w)) w.unsure = true;
}
/** The floor area when the sizes printed on the plan are right. */
const bySizes = (flat) => Math.round(flat.sqm * flat.printed.f ** 2);
/** The customer says it is as shown, or that the sizes printed on the plan are right, or for a slanted or round wall: draw it as it is. */
export function settle(flat, d) {
  if (d.what === 'size') { if (flat.printed.clash) delete flat.printed; else resize(flat, bySizes(flat)); } else if (d.what === 'part') flat.whole = true; else if (d.what === 'beds') flat.beds = bedrooms(flat)?.found; else if (d.what === 'bent') { if (drawBent(flat, flat.bent[d.at])) flat.bent.splice(d.at, 1); else showStraight(flat, d); } else if (['lost', 'unread'].includes(d.what)) flat[d.what].splice(d.at, 1);
  else if (d.what === 'door') delete flat.openings[d.at].unsure; else if (d.what === 'window') delete flat.windows[d.at].unsure; else { const r = flat.rooms.find((q) => q.id === d.room); if (d.what === 'dark') r.dark = true; else { r.sure = true; delete r.unsure; } }
}

/** One room that is two: read so from the printed names, or said by the customer. Only dividing it, or saying it is one room after all, settles this. */
export const merged = (r) => r.unsure === 'two' || r.unsure === 'split';
const ROOMS = { again: 'It took us a second look at your plan to find this', two: 'Two room names are printed in this', unnamed: 'We found no name on your plan for this', other: 'Your plan seems to print another name in this', letters: 'There are letters we could not read in this', area: 'The printed size does not fit the walls we read for this', through: 'This' };
/** The question in words: { text, yes, no, move }. no and move are left out where they make no sense. */
export function question(flat, d) {
  const name = (id) => (id === 'out' ? 'outside' : 'the ' + KINDS[(flat.rooms.find((r) => r.id === id) || {}).kind || 'living'].toLowerCase());
  if (d.what === 'part') return { text: 'The rooms or walls we read have sizes that do not fit a whole flat. Do the coloured rooms cover all of your flat, and nothing else?', yes: 'Yes, all of it', no: 'No, choose again', team: true };
  if (d.what === 'size') return flat.printed.clash ? { text: `The sizes printed on your plan do not agree with each other. Is your flat about ${flat.sqm} square metres?`, yes: 'Yes, it is', team: true } : { text: `By the sizes printed on your plan, your flat is about ${bySizes(flat)} square metres, not ${flat.sqm}. Shall we use the printed sizes?`, yes: 'Yes, use them', no: `No, keep ${flat.sqm}`, team: true };
  if (d.what === 'beds') { const { found, usual } = bedrooms(flat), n = (c) => `${c || 'no'} bedroom${c === 1 ? '' : 's'}`; return { text: `${/^[AEIOU]/.test(flat.size) ? 'An' : 'A'} ${flat.size} flat usually has ${n(usual)}. We found ${n(found)}. Is that right?`, yes: `Yes, ${n(found)}`, no: 'No, correct it', team: true }; }
  if (d.what === 'lost') return { text: `Your plan names a ${KINDS[flat.lost[d.at].kind].toLowerCase()} at the circle, but we found no room there. Is it part of your flat?`, yes: 'No, it is not', no: 'Yes, add it', team: true };
  if (d.what === 'unread') return { text: 'We could not read the part of your plan in the dashed box. Is it floor inside your flat?', yes: 'No, it is not', no: 'Yes, add it as a room', team: true };
  if (d.what === 'bent' && drawable(flat, d)) return { text: 'A wall in the dashed box is slanted or round. We can draw it as it is on your plan. Please compare it afterwards.', yes: 'Show it as drawn', no: 'Show it straight', team: true };
  if (d.what === 'bent') return { text: 'A wall in the dashed box is slanted or round. Our 3D can only show it straight, so the room will look different there. Our designer can draw it as it is.', yes: 'Show it straight', team: true };
  if (d.what === 'dark') return { text: `We found no window in ${name(d.room)}. Does it have one?`, yes: 'It has no window', no: 'Mark its window' };
  if (d.what === 'window') return { text: `Is there a window in ${name(d.room)}, at the dashed line?`, yes: 'Yes, there is', no: 'No, take it away', move: true };
  if (d.what === 'door') { const o = flat.openings[d.at]; return o.a === 'out' || o.b === 'out' ? { text: `${o.unsure === 'shut' ? 'We see no way out of your flat from there. ' : ''}Is this your main door, at the dashed line?`, yes: 'Yes, it is', no: 'No, I will mark it' } : { text: `Is there a door or opening between ${name(o.a)} and ${name(o.b)}, at the dashed line?`, yes: 'Yes, there is', no: 'No, take it away', move: true }; }
  const kind = KINDS[flat.rooms.find((r) => r.id === d.room).kind].toLowerCase(); if (d.why === 'split') return { text: `You told us this ${kind} is two rooms in one. Please divide it.`, yes: 'It is one room', no: 'Divide it', team: true }; return { text: d.why === 'through' ? `The only other way to a bedroom seems to run through this ${kind}. Are its name, walls and doors right?` : `${ROOMS[d.why]} ${kind}. Are its name and its walls right?`, yes: 'Yes, it is right', no: 'Correct it', team: true };
}

/** Rooms whose name is only our guess: not printed on the plan where we could read it, and not yet confirmed by the customer. */
export const guessed = (flat) => flat.rooms.filter((r) => !r.said && !r.sure);

/** A plan whose rooms were found by their walls, with the names that could be read on it. A room with one name takes it: BEDROOM can be what was read of MAIN BEDROOM. Only a shelter
 *  that is printed as a store is asked about, because its thick walls say it too. */
export function takeNames(flat, marks) {
  for (const r of flat.rooms) { const said = new Set(marks.filter((m) => m.kind !== 'air' && inside(r, m.x, m.y)).map((m) => m.kind)), [kind] = said; if (said.size === 1 && kind !== r.kind && !(kind === 'bedroom' && r.kind === 'main') && !(kind === 'store' && r.kind === 'shelter')) r.kind = kind; }
}

/** A flat has one kitchen and one service yard. Where the plan prints that name in one room, another room without any name was named wrongly: beside the yard it is a bathroom, and a second kitchen is the way past it. */
export function oneOfEach(flat, marks) {
  const has = (r, kind) => marks.some((m) => (kind ? m.kind === kind : m.kind !== 'air') && inside(r, m.x, m.y));
  for (const [kind, other] of [['yard', 'bath'], ['kitchen', 'hall']]) if (flat.rooms.some((r) => r.kind === kind && has(r, kind))) for (const r of flat.rooms) if (r.kind === kind && !has(r) && r.area > 2.2 && r.area < 7) r.kind = other;
}

/** Whole words that stand on a plan without naming a room. */
const KNOWN = /^(AIR|C?ON|LEDGE|SUGGESTED|PARTITION|STUDY|DRY|WET|OPTIONAL|ENTRANCE|ENTRY|FOYER|LOBBY|WARDROBE|FRIDGE|DUCT|RISER|ONLY)$/;
/** What the reader makes of the printed names: a room without one, or with two, may have the wrong borders. marks: { kind, x, y } in mm. all: a name can
 *  be expected in every room. Without that only what was read counts, and a kitchen named in the living room can be a dry kitchen.
 *  bits: what is left of words that gave no name, { t, x, y }: three capitals together, away from every name, may be a name that a door or a wall runs through. DINING stands beside LIVING.
 *  A nook is only called a study because of its shape, so without that word it is always asked. */
export function doubtNames(flat, marks, all = true, bits = []) {
  const bare = flat.rooms.filter((r) => r.kind !== 'hall' && !marks.some((m) => m.kind !== 'air' && inside(r, m.x, m.y))).length, each = all || (bare < 3 && flat.rooms.length - bare > 4);   // nearly every room has its name: then one without is odd
  flat.lost = marks.filter((m) => m.kind !== 'air' && !flat.rooms.some((r) => inside(r, m.x, m.y))).map(({ kind, x, y }) => ({ kind, x: Math.round(x), y: Math.round(y) }));
  for (const r of flat.rooms) {
    delete r.said; const here = marks.filter((m) => m.kind !== 'air' && inside(r, m.x, m.y)), said = new Set(here.map((m) => m.kind));
    // the same name twice, well apart: two bedrooms or two bathrooms in one
    const twice = here.some((m, i) => [...BEDS, 'bath'].includes(m.kind) && here.slice(i + 1).some((o) => o.kind === m.kind && Math.hypot(o.x - m.x, o.y - m.y) > 1300));
    const dry = !all && said.size === 2 && said.has('living') && said.has('kitchen') && flat.rooms.some((o) => o.kind === 'kitchen');
    if ((said.size > 1 && !dry) || twice) r.unsure = 'two'; else if ((each || (r.kind === 'study' && !bits.some((b) => b.t === 'STUDY' && inside(r, b.x, b.y)))) && !said.size && r.kind !== 'hall') r.unsure = 'unnamed'; else if (said.size && !said.has(r.kind) && !(!all && said.has('bedroom') && r.kind === 'main')) r.unsure = 'other'; else if (said.size) r.said = true;
    const rest = bits.filter((b) => /^[A-Z]+$/.test(b.t) && !KNOWN.test(b.t) && inside(r, b.x, b.y) && marks.every((m) => Math.hypot(m.x - b.x, m.y - b.y) > 1200 && !(m.kind === 'living' && Math.abs(m.y - b.y) < 250))); if (!r.unsure && rest.some((b) => rest.reduce((n, o) => n + (Math.hypot(o.x - b.x, o.y - b.y) < 1000 ? o.t.length : 0), 0) > 2)) r.unsure = 'letters';
  }
  // the edge of an air-con ledge runs along the wall like the lines of a window
  if (all) for (const w of flat.windows) for (const m of marks) if (m.kind === 'air') { const [across, along] = w.dir === 'x' ? [m.y, m.x] : [m.x, m.y], far = (across - w.at) * w.out; if (far > 0 && far < 1600 && along > w.from - 600 && along < w.to + 600) w.unsure = true; }
}
