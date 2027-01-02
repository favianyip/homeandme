// Home & Me instant design: the page. Floor plan in, furnished 3D flat out, all on the customer's own device.
import { KINDS } from './read-plan.js';
import { outlineOf } from './bends.js';
import { boxAround } from './shapes.js';
import { printedArea } from './area.js';
import { openPlan, picturePage } from './pages.js';
import { cutOff, doubts, guessed, kindsLacking, merged, question, settle, showStraight } from './doubts.js';
import { addDoor, addRoom, addWindow, boxRoom, cutRoom, joinRooms, linkRooms, missing, needed, neighbours, removeRoom, resize, setKind, setMainDoor, setWide } from './edit.js';
import { growRoom } from './grow.js';
import { named } from './lettering.js';
import { smallPdf } from './small-pdf.js';
import { wordsOn } from './words.js';
import { LOOKS } from './looks.js';
import { sampleFlat } from './sample.js';
import { withBends } from './squared.js';
import { confirmed } from './confirmed.js';
import { advice } from './walkways.js';

const $ = (id) => document.getElementById(id), J = window.HNM_JOURNEY, FLOW = window.HNM_FLOW, KEEP = 'hnm_instant_v1';
const SHORT = { living: 'Living', main: 'Main bedroom', kitchen: 'Kitchen', bedroom: 'Bedroom', study: 'Study', bath: 'Bathroom', yard: 'Yard', balcony: 'Balcony' };
const TINT = { living: '#e8c98f', kitchen: '#e2a58b', main: '#9fb8c9', bedroom: '#b7cbd6', bath: '#8fc3bd', shelter: '#b9b3ab', yard: '#c3cf9f', study: '#cdb8d6', balcony: '#a9cf9f', hall: '#efe0bd', store: '#cfc7bd' };
// what each theme does in the 3D model
const NOTES = ['Sofa facing a long, low TV console, with open floor between.', 'A full-height feature wall on another side, a curved sofa, a small table at the window where it fits, and open kitchen shelves.', 'A dining corner with a fixed bench, a small lounge, and a breakfast bar or island where it fits.', 'A slim TV with shelves or a desk beside it, the sofa set free of the window, and tall kitchen cupboards.'];
// on the way to Send the customer confirms the rooms here; opened by itself this page is only a 3D preview
const STEP = !!(FLOW.LIVE && FLOW.PLAN && FLOW.load().planSaved);
const S = { file: null, pages: [], page: 0, found: new Map(), crop: null, flat: null, picture: null, chosen: null, past: [], look: 'scandinavian', theme: 1, view: null };

/* ---------- moving between the steps ---------- */
function stage(name) { S.stage = name; $('railBox').hidden = $('byTeam').hidden = !STEP || name === 'design'; for (const el of document.querySelectorAll('[data-stage]')) el.hidden = el.dataset.stage !== name; window.scrollTo(0, 0); const h = document.querySelector(`[data-stage="${name}"] h1`); if (h) h.focus({ preventScroll: true }); if (name !== 'design' && S.view) S.view.sleep(); }
function busy(text) { $('busyText').textContent = text || ''; $('busy').hidden = !text; }
const paint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
function problem(text) { busy(''); stage('start'); $('startErr').textContent = text; $('startErr').hidden = !text; }
const keep = () => { try { sessionStorage.setItem(KEEP, JSON.stringify({ stage: S.stage, flat: S.flat, look: S.look, theme: S.theme, plan: S.plan, page: S.page, shot: S.shot })); } catch (e) { if (S.shot) { S.shot = ''; keep(); } /* no room for the picture, or private mode: carry on */ } };

/* ---------- the reader works in the background ---------- */
// an old file beside new ones right after an update stops the reader as well: fresh.js loads all of them anew, once
const FRESH = window.HNM_FRESH || { started() {}, works() {}, again: () => false };
let worker = null, asked = 0; const waiting = new Map();
function ask(job, canvas, options) {
  if (!worker) { worker = new Worker(new URL('./reader.js', import.meta.url), { type: 'module' }); worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w.no(new Error(data.error)); else { FRESH.works(); w.ok(data.result); } }; worker.onerror = () => { if (FRESH.again()) return; for (const w of waiting.values()) w.no(new Error('reader')); waiting.clear(); worker = null; }; }
  const { width: W, height: H } = canvas, rgba = pixels(canvas), id = ++asked; return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ id, job, rgba, W, H, options }, [rgba.buffer]); });
}

/* ---------- 1. the file ---------- */
const sendable = (file) => /\.pdf$/i.test(file.name) && file.size <= 10 * 1024 * 1024;   // what a request can carry
const size = () => +(document.querySelector('[name=size]:checked') || {}).value || 0;
const sizeName = () => (document.querySelector('[name=size]:checked')?.parentElement.textContent || '').trim();
async function take(file) {
  S.notWhole = false; if (!file) return; $('startErr').hidden = true; S.file = file; S.plan = file.name;
  if (!size()) { $('sizeErr').hidden = false; $('drop').querySelector('.dz-title').textContent = file.name; document.querySelector('[name=size]').focus(); return; }
  busy('Opening your plan'); await paint();
  try { S.pages = await openPlan(file); } catch (e) { return problem({ type: 'Please choose a PDF, JPG or PNG of your floor plan.', size: 'That file is larger than 60 MB. Please choose a smaller one.' }[e.code] || 'We could not open that file. Please try another copy of your floor plan.'); }
  // a photo or scan is made straight and clean before anything is looked for on it
  if (S.pages[0].image) try { busy('Straightening your plan'); await paint(); const p = S.pages[0], pic = await p.draw([0, 0, p.w, p.h], Math.min(3000, Math.max(p.w, p.h, 2000))), clean = await ask('straighten', pic); if (clean) S.pages = [picturePage(canvasFrom(clean, pic.width, pic.height))]; } catch (e) { /* read as it is */ }
  S.found.clear(); S.crop = null; busy(S.pages.length > 1 ? 'Looking for floor plans' : 'Finding your flat'); let best = null;
  // a page with several drawn plans is where flat layouts are shown, so it opens first. Only when no page has a sure plan does the search go further
  const look = async (hard, from = 0, to = S.pages.length) => { for (let i = from; i < Math.min(to, S.pages.length); i++) { const list = await plansOn(i, hard), rank = [list.filter((q) => q.sure).length, list.length ? list[0].score : 0]; if (list.length && (!best || rank[0] > best.rank[0] || (rank[0] === best.rank[0] && rank[1] > best.rank[1]))) best = { rank, page: i }; } };
  try { if (S.pages.length === 1) await look('grow'); else { await look(false, 0, 24); if (!best || !best.rank[0]) await look(false, 24); if (!best || !best.rank[0]) await look(true, 0, 24); else await plansOn(best.page, 'grow'); } } catch (e) { /* the customer can still draw the box */ }
  S.page = best ? best.page : 0; const list = S.found.get(S.page) || [];
  if (S.pages.length === 1 && list.length === 1 && list[0].sure) return read(list[0]); busy(''); showPage();
}
/** Plans on one page, in the page's own measure. */
async function plansOn(i, hard) { if (S.found.has(i) && !hard) return S.found.get(i); const p = S.pages[i], pic = await p.draw([0, 0, p.w, p.h], p.h > p.w ? (1000 * p.h) / p.w : 1000), k = p.w / pic.width; let list = (await ask('find', pic, { hard })).map((b) => ({ x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k, score: b.score, sure: b.sure })); const sure = list.filter((b) => b.sure), most = Math.max(...sure.map((b) => b.w * b.h)); if (sure.length && !(hard === 'grow' && sure.length === 1 && list.some((b) => !b.sure && b.w * b.h > most * 0.3))) list = sure; S.found.set(i, list); return list; }

/* ---------- 2. which plan ---------- */
async function showPage() {
  stage('pick'); const p = S.pages[S.page], list = S.found.get(S.page) || [], pic = await p.draw([0, 0, p.w, p.h], 1600), c = $('sheetPic'); c.width = pic.width; c.height = pic.height; c.getContext('2d').drawImage(pic, 0, 0);
  $('pickLead').textContent = list.length ? 'Tap your flat, or drag a box around it.' : 'Drag a box around your flat, close to its outer walls.'; $('boxes').replaceChildren(...list.map((b, i) => { const el = document.createElement('button'); el.type = 'button'; el.setAttribute('aria-label', 'Floor plan ' + (i + 1)); Object.assign(el.style, { left: (b.x / p.w) * 100 + '%', top: (b.y / p.h) * 100 + '%', width: (b.w / p.w) * 100 + '%', height: (b.h / p.h) * 100 + '%' }); el.onclick = () => { if (!S.dragged) read(b); }; return el; }));
  // one flat whose walls are broken by doors and windows can come out as two or three
  $('allOfIt').hidden = S.pages.length > 1 || list.length < 2; $('allOfIt').firstElementChild.onclick = () => { const x = Math.min(...list.map((b) => b.x)), y = Math.min(...list.map((b) => b.y)); read({ x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y }, true); };
  $('pager').hidden = S.pages.length < 2; $('pageNo').textContent = `Page ${S.page + 1} of ${S.pages.length}`; $('prev').disabled = !S.page; $('next').disabled = S.page === S.pages.length - 1;
}
function lasso() {
  const sheet = $('sheet'), box = $('lasso'); let from = null; const at = (e) => { const r = sheet.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  sheet.addEventListener('pointerdown', (e) => { from = at(e); S.dragged = false; });
  window.addEventListener('pointermove', (e) => { if (!from) return; const q = at(e); if (Math.hypot(q[0] - from[0], q[1] - from[1]) < 0.02 && !S.dragged) return; S.dragged = true; box.hidden = false; Object.assign(box.style, { left: Math.min(q[0], from[0]) * 100 + '%', top: Math.min(q[1], from[1]) * 100 + '%', width: Math.abs(q[0] - from[0]) * 100 + '%', height: Math.abs(q[1] - from[1]) * 100 + '%' }); });
  window.addEventListener('pointerup', (e) => { if (!from) return; const a = from, q = at(e), p = S.pages[S.page]; from = null; box.hidden = true; if (!S.dragged) return; setTimeout(() => { S.dragged = false; }); const b = { x: Math.min(a[0], q[0]) * p.w, y: Math.min(a[1], q[1]) * p.h, w: Math.abs(a[0] - q[0]) * p.w, h: Math.abs(a[1] - q[1]) * p.h }; if (b.w > p.w * 0.06 && b.h > p.h * 0.06) read(b); });
}

/* ---------- 3. the rooms ---------- */
const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
function canvasFrom(rgba, W, H) { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(rgba, W, H), 0, 0); return c; }
function scaled(from, long) { const k = long / Math.max(from.width, from.height), c = document.createElement('canvas'), g = (c.width = Math.round(from.width * k), c.height = Math.round(from.height * k), c.getContext('2d', { willReadFrequently: true })); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); return c; }
function turned(from, quarter) { if (!quarter) return from; const c = document.createElement('canvas'), odd = quarter % 2, g = (c.width = odd ? from.height : from.width, c.height = odd ? from.width : from.height, c.getContext('2d', { willReadFrequently: true })); g.translate(c.width / 2, c.height / 2); g.rotate((quarter * Math.PI) / 2); g.drawImage(from, -from.width / 2, -from.height / 2); return c; }
/** A scan, a photo or a sheet with drawn letters: straight, the right way up, and with its words read. A picture was made straight as a whole when it was opened; doing it again on a part pulls it crooked. */
async function legible(p, box) {
  let pic = await p.draw(box, 2000); const straight = p.image ? null : await ask('straighten', pic); if (straight) pic = canvasFrom(straight, pic.width, pic.height); let best = null;
  for (const quarter of [0, 1, 3]) {
    const way = turned(pic, quarter), { letters, sheet } = await ask('letters', way), words = await wordsOn(letters, way.width, way.height), n = named(words); if (!best || n > best.n + 2) best = { n, words, way, sheet }; if (n > 2 || !letters.some((v) => v < 250)) break;
  }
  const k = 1000 / Math.max(pic.width, pic.height); return { picture: best.way, lettered: scaled(best.way, 1000), sheet: scaled(best.sheet ? canvasFrom(best.sheet, best.way.width, best.way.height) : best.way, 1000), words: best.words.map((w) => ({ t: w.t, x: w.x * k, y: w.y * k })) };
}
/** The floor area above a plan in a brochure that holds its words as a picture. */
async function pictured(p, b) {
  if (p.image || S.pages.length < 2) return 0;
  try { const box = [Math.max(0, b.x - b.w * 0.1), Math.max(0, b.y - b.h * 0.35), b.w * 2, b.h * 0.4], top = await p.draw(box, 1400), k = Math.max(box[2], box[3]) / 1400, { letters } = await ask('letters', top); return printedArea((await wordsOn(letters, top.width, top.height)).map((w) => ({ t: w.t, x: box[0] + w.x * k, y: box[1] + w.y * k })), b); } catch (e) { return 0; }
}
async function read(b, all = false) {
  busy('Reading your rooms'); await paint(); const p = S.pages[S.page], m = Math.max(b.w, b.h) * 0.02, box = [Math.max(0, b.x - m), Math.max(0, b.y - m), 0, 0]; box[2] = Math.min(p.w, b.x + b.w + m) - box[0]; box[3] = Math.min(p.h, b.y + b.h + m) - box[1];
  const k = 1000 / Math.max(box[2], box[3]), printed = await p.words().catch(() => []), sqm = printedArea(printed, b) || await pictured(p, b) || size(), words = printed.map((w) => ({ t: w.t, x: (w.x - box[0]) * k, y: (w.y - box[1]) * k })).filter((w) => w.x > 0 && w.y > 0 && w.x < box[2] * k && w.y < box[3] * k); let flat = null, got = null;
  try { got = named(words) > 2 ? { picture: await p.draw(box, 1400), sheet: await p.draw(box), words } : await legible(p, box); flat = await ask('read', got.sheet, { sqm, words: got.words }); flat = await withBends(flat, (f) => ask('odd', got.lettered || got.sheet, { flat: f, words: got.words }), (options) => ask('again', got.sheet, { ...options, sqm, words: got.words })); } catch (e) { flat = null; }
  const whole = flat && flat.ok && !cutOff(flat, [got.sheet.width * flat.mmPerPx, got.sheet.height * flat.mmPerPx]);
  if (!whole || flat.rooms.length < 2) { busy(''); await showPage(); $('pickLead').textContent = flat && flat.ok && !whole ? (kindsLacking(flat) ? 'We could not read all the rooms on this plan. Drag a box close to the outer walls of your flat, or add a clearer picture. Or our designer can read it for you.' : 'Part of your flat seems to be cut off. Please add a picture that shows the whole plan, with every outer wall. Or our designer can look at it for you.') : 'We could not read the rooms there. Drag a box close to the outer walls of your flat, or add a clear picture of the whole plan. Or our designer can read it for you.'; return; }
  flat.size = sizeName(); if (all) flat.joined = true; S.flat = linkRooms(flat); S.crop = box; S.picture = got.picture; S.ink = got.sheet; S.shot = got.picture.toDataURL('image/jpeg', 0.8); S.past = []; S.doorSure = false; busy(''); showRooms();
}
function showRooms() {
  stage('rooms'); $('doorAsk').hidden = true; S.picked = null; const c = $('tracePic'), f = S.flat; $('sqm').value = f.sqm; $('repick').hidden = !S.pages.length; $('undo').hidden = !S.past.length; $('add').hidden = !S.ink; pickTool('');
  if (S.picture) { c.width = S.picture.width; c.height = S.picture.height; c.getContext('2d').drawImage(S.picture, 0, 0); const k = f.mmPerPx * 1000 / Math.max(S.picture.width, S.picture.height); S.span = [S.picture.width * k, S.picture.height * k]; } else { const all = f.rooms.flatMap((r) => r.rects); S.span = [Math.max(...all.map((q) => q[2])) + 200, Math.max(...all.map((q) => q[3])) + 200]; c.width = S.span[0] / 10; c.height = S.span[1] / 10; }
  drawRooms(); needs(); keep();
}
/** The walls of a room as one closed line, slanted and round ones where they truly are. */
const outline = (r) => outlineOf(r).map((l) => 'M' + l.join('L') + 'Z').join('');
function drawRooms() {
  const svg = $('traceMap'), f = S.flat, NS = 'http://www.w3.org/2000/svg', u = Math.max(...S.span) / 100, el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; return e; }; svg.setAttribute('viewBox', `0 0 ${S.span[0]} ${S.span[1]}`); svg.replaceChildren(); const asked = S.tool ? null : openDoubt();
  for (const r of f.rooms) { const p = el('path', { d: outline(r), fill: TINT[r.kind] || '#ccc', 'fill-rule': 'evenodd', 'stroke-width': u * 0.5, 'data-room': r.id, role: 'button', tabindex: 0, 'aria-pressed': String(r.id === S.chosen), 'aria-label': KINDS[r.kind] || 'Room', ...(asked && !asked.list && r.id === asked.room ? { class: 'is-asked' } : {}) }); p.addEventListener('click', () => choose(r.id)); p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(r.id); } }); svg.append(p); }
  const line = (o, a) => el(o.path ? 'polyline' : 'line', { ...(o.path ? { points: o.path.join(' '), fill: 'none' } : o.dir === 'x' ? { x1: o.from, x2: o.to, y1: o.at, y2: o.at } : { y1: o.from, y2: o.to, x1: o.at, x2: o.at }), 'pointer-events': 'none', ...a });
  for (const list of ['openings', 'windows']) f[list].forEach((o, at) => { const main = o.a === 'out' || o.b === 'out'; if (o.unsure && asked && asked.list === list && asked.at === at) svg.append(line(o, { class: 'is-asked' })); svg.append(line(o, { stroke: o.unsure ? '#a8540a' : main ? '#a3261c' : list === 'windows' ? '#2f7fb5' : '#2f7d4a', 'stroke-width': u * (main ? 1.4 : 1), ...(o.unsure ? { 'stroke-dasharray': `${u * 1.6} ${u * 0.9}` } : {}), ...(main ? { 'data-door': '' } : {}) })); });
  if (asked && asked.what === 'lost') { const m = f.lost[asked.at]; svg.append(el('circle', { cx: m.x, cy: m.y, r: u * 4, class: 'is-lost' })); }
  if (asked && ['unread', 'bent'].includes(asked.what)) { const [x, y, a, b] = f[asked.what][asked.at].box; svg.append(el('rect', { x, y, width: a - x, height: b - y, class: 'is-lost' })); }
  for (const r of f.rooms) { const q = r.rects.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0], wide = q[2] - q[0], name = (KINDS[r.kind] || 'Room').split(' '), long = Math.max(...name.map((n) => n.length)), size = Math.min(u * 3.1, wide / (long * 0.6)), x = (q[0] + q[2]) / 2, y = (q[1] + q[3]) / 2 - ((name.length - 1) * size) / 2 + size * 0.35; name.forEach((n, i) => { const t = el('text', { x, y: y + i * size * 1.05 }, n); t.style.fontSize = size + 'px'; svg.append(t); }); }
  const r = f.rooms.find((q) => q.id === S.chosen); $('fix').hidden = !r;
  // on top of the names, so that a finger finds them
  for (const list of ['openings', 'windows']) f[list].forEach((o, at) => { const pick = () => pickGap(list, at), hit = line(o, { 'pointer-events': 'stroke', 'data-gap': list, role: 'button', tabindex: 0, 'aria-pressed': String(!!S.picked && S.picked.list === list && S.picked.at === at), 'aria-label': gapName(list, o) }); hit.addEventListener('click', pick); hit.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }); svg.append(hit); });
  askOpen(); showGap(); if (r) { $('kind').value = r.kind; const n = neighbours(f, r.id); $('join').hidden = !n.length; }
}

/* what the reader was not sure of is asked one by one, and every door and window can be tapped */
const roomName = (id) => (id === 'out' ? 'outside' : (KINDS[(S.flat.rooms.find((r) => r.id === id) || {}).kind] || 'room').toLowerCase()), isMain = (o) => o.a === 'out' || o.b === 'out';
const gapName = (list, o) => (list === 'windows' ? `Window in the ${roomName(o.room)}` : isMain(o) ? 'Your main door' : `${o.wide ? 'Wide opening' : 'Door'} between the ${roomName(o.a)} and the ${roomName(o.b)}`);
/** The first open question, with the list its door or window is in. */
function openDoubt() { const d = doubts(S.flat)[0]; return d && { ...d, list: { door: 'openings', window: 'windows' }[d.what] }; }
function askOpen() {
  const d = S.tool || S.chosen || S.picked ? null : openDoubt(); $('unsure').hidden = !d; if (!d) return; const q = question(S.flat, d), left = doubts(S.flat).length;
  $('unsureText').textContent = `${q.text}${left > 1 ? ` (${left} things to check)` : ''}`; $('unsureYes').textContent = q.yes; $('unsureNo').hidden = !q.no; $('unsureNo').textContent = q.no || ''; $('unsureMove').hidden = !q.move; $('unsureTeam').hidden = !(q.team && STEP);
}
const answer = (fn) => { const top = openDoubt(); if (top) fn(top); };
function pickGap(list, at) { if (S.tool) return; S.chosen = null; S.picked = S.picked && S.picked.list === list && S.picked.at === at ? null : { list, at }; $('doorAsk').hidden = true; drawRooms(); }
function showGap() {
  const g = S.picked, o = g && S.flat[g.list][g.at]; $('gap').hidden = !o; if (!o) return; const main = isMain(o);
  $('gapText').textContent = gapName(g.list, o) + '.'; $('gapDrop').hidden = main; $('gapWide').hidden = main || g.list === 'windows'; $('gapWide').textContent = o.wide ? 'It has a door' : 'It is open, without a door';
}
/** Put a door or window somewhere else: the next tap on the plan says where. */
function moveGap(list, at, why = '') { const main = list === 'openings' && isMain(S.flat.openings[at]); S.picked = null; S.chosen = null; pickTool(main ? 'door' : list === 'windows' ? 'window' : 'way'); if (!main) S.moving = { list, at }; if (why) $('toolNote').textContent = why; drawRooms(); }
function dropGap(list, at) {
  const o = S.flat[list][at]; if (list === 'openings' && isMain(o)) return moveGap(list, at); if (list === 'openings' && needed(S.flat, o)) return moveGap(list, at, 'Without it there is no way into one of these rooms. Tap the wall where the door really is.');
  S.picked = null; change(() => S.flat[list].splice(at, 1)); drawRooms();
}
const LACKS = { living: 'We did not find your living room.', kitchen: 'We did not find your kitchen.', bath: 'We did not find a bathroom.', bedroom: 'We did not find a bedroom.', door: 'We did not find your main door. Tap the wall where it is.' };
/** Says the first thing the flat still needs, and how to put it right. Nothing when it is complete. */
function needs(press) { const m = missing(S.flat); $('need').textContent = m ? LACKS[m] + (m === 'door' ? '' : ' Tap the room on your plan to name it, or add it below.') : ''; $('need').hidden = !m; if (m === 'door' && S.tool !== 'door' && (press || !S.tool)) pickTool('door'); return m; }
function choose(id) { if (S.tool === 'join') { const into = S.joining; if (id === into || !neighbours(S.flat, into).some((r) => r.id === id)) { $('toolNote').textContent = 'Tap a room right beside it.'; return; } pickTool(''); S.chosen = into; change(() => joinRooms(S.flat, id, into)); return; } if (S.tool) return; S.picked = null; $('doorAsk').hidden = true; S.chosen = S.chosen === id ? null : id; drawRooms(); if (S.chosen) $('kind').focus({ preventScroll: true }); }
/** Every correction makes a new flat: the 3D page furnishes again when it is given another one. */
function change(fn) { S.past.push(JSON.stringify(S.flat)); S.flat = structuredClone(S.flat); fn(); linkRooms(S.flat); $('undo').hidden = false; S.doorSure = false; $('doorAsk').hidden = true; drawRooms(); needs(); keep(); }
const TOOLS = { way: 'Tap the wall between two rooms where the door is.', window: 'Tap the outer wall where the window is.', door: 'Tap the wall where your main door is.', add: 'Tap the middle of a room that has no colour.', cut: 'Draw a line where the two rooms meet, from wall to wall. Or draw a box from corner to corner over one of them. A room with a bend needs two boxes, then tap one and join them.' };
const IDLE = 'We can miss a door or a window, or take a measuring line or furniture for a wall. Please compare with your plan. Sizes are approximate.';
function pickTool(name) { S.tool = name; S.moving = null; $('trace').classList.toggle('is-cut', name === 'cut'); $('trace').classList.toggle('is-tap', !!name && name !== 'cut'); for (const k of Object.keys(TOOLS)) $(k).setAttribute('aria-pressed', String(k === name)); $('toolNote').textContent = name === 'join' ? 'Tap the room to join it with.' : TOOLS[name] || IDLE; }
const spot = (e) => { const r = $('traceMap').getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * S.span[0], ((e.clientY - r.top) / r.height) * S.span[1]]; };
function cutting() {
  const svg = $('traceMap'); let from = null, line = null; const boxed = (a, b) => Math.min(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) > 900;
  svg.addEventListener('pointerdown', (e) => { if (S.tool !== 'cut') return; e.preventDefault(); from = spot(e); line = document.createElementNS('http://www.w3.org/2000/svg', 'path'); line.setAttribute('fill', 'none'); line.setAttribute('stroke', '#a3261c'); line.setAttribute('stroke-width', Math.max(...S.span) / 160); svg.append(line); svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!from) return; const q = spot(e), flat = Math.abs(q[0] - from[0]) > Math.abs(q[1] - from[1]); line.setAttribute('d', boxed(from, q) ? `M${from}H${q[0]}V${q[1]}H${from[0]}Z` : `M${from}${flat ? `H${q[0]}` : `V${q[1]}`}`); });
  svg.addEventListener('pointerup', (e) => { if (!from) return; const a = from, q = spot(e); from = null; line.remove(); if (Math.hypot(q[0] - a[0], q[1] - a[1]) < 300) return; const before = JSON.stringify(S.flat); S.flat = JSON.parse(before); const fresh = (boxed(a, q) ? boxRoom : cutRoom)(S.flat, a, q); if (!fresh) { S.flat = JSON.parse(before); $('toolNote').textContent = `That does not divide a room. Draw a line from wall to wall, or a box over one of the rooms.${STEP ? ' If it cannot be divided, our designer can read your plan: the link is at the bottom of this page.' : ''}`; return; } S.past.push(before); $('undo').hidden = false; pickTool(''); S.chosen = fresh.id; linkRooms(S.flat); drawRooms(); needs(); keep(); });
}
/** One tap on the plan: the main door goes into the wall there, or the room around it is added. */
function tapping() {
  $('traceMap').addEventListener('click', (e) => {
    if (!['add', 'door', 'way', 'window'].includes(S.tool)) return; const [x, y] = spot(e);
    if (S.tool !== 'add') {
      const put = { door: setMainDoor, way: addDoor, window: addWindow }[S.tool], far = { door: 'There is no outer wall there. Tap closer to the edge of your flat.', way: 'No two rooms meet there. Tap the wall between them.', window: 'There is no outer wall there. Tap closer to the edge of your flat.' }[S.tool];
      const before = JSON.stringify(S.flat), from = S.moving; if (from) S.flat[from.list].splice(from.at, 1); const done = put(S.flat, x, y), now = S.flat; S.flat = JSON.parse(before);
      if (!done) { $('toolNote').textContent = far; return; } pickTool(''); change(() => { S.flat = now; }); return;
    }
    if (!addAt(x, y)) $('toolNote').textContent = 'No room with walls all round there. Tap the middle of a room that has no colour.';
  });
}
/** Adds the room around this point, when there are walls or other rooms all round it. */
function addAt(x, y, shape = null) {
  const c = S.ink, mm = S.flat.mmPerPx, data = pixels(c), dark = (a, b) => { const i = Math.round(a / mm), j = Math.round(b / mm), n = (j * c.width + i) * 4; return i >= 0 && j >= 0 && i < c.width && j < c.height && data[n] + data[n + 1] + data[n + 2] < 510; };
  const box = growRoom(S.flat, dark, x, y, mm, S.span), rects = box ? [box] : shape; if (!rects || !rects.length) return false;
  const lack = missing(S.flat); change(() => { S.chosen = addRoom(S.flat, rects, lack && lack !== 'door' ? lack : 'bedroom').id; }); pickTool(''); drawRooms(); needs(); return true;
}

/* ---------- 4. the design ---------- */
async function showDesign() {
  busy('Furnishing your flat'); await paint(); stage('design');
  try { if (!S.view) { const { DesignView } = await import('./view.js'); S.view = new DesignView($('view')); new ResizeObserver(() => S.view.resize()).observe($('view')); } S.view.resize(); S.view.setDesign(S.flat, S.theme, S.look); } catch (e) { console.error(e); busy(''); if (STEP && !S.flat.sample) return send();   // no 3D on this device: the rooms are still confirmed
    stage(S.flat.sample ? 'start' : 'rooms'); (S.flat.sample ? $('startErr') : $('roomsLead')).textContent = 'This browser cannot show 3D pictures. Please try a newer browser or another device.'; $('startErr').hidden = !S.flat.sample; return; }
  rooms(); labels(); keep(); busy('');
}
function rooms() {
  const count = {}; for (const v of S.view.views) count[v.kind] = (count[v.kind] || 0) + 1; const button = (text, id) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-pressed', String((S.view.at || null) === id)); b.onclick = () => { if (id) S.view.enter(id); else S.view.overview(); for (const o of $('views').children) o.setAttribute('aria-pressed', String(o === b)); tip(); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }; return b; };
  $('views').replaceChildren(button('Whole flat', null), ...S.view.views.map((v) => button(SHORT[v.kind] + (count[v.kind] > 1 ? ' ' + v.n : ''), v.room))); tip();
}
const tip = () => { $('tip').textContent = S.touched ? '' : S.view.at ? 'Drag to look around' : 'Drag to turn, pinch or scroll to zoom'; };
function labels() {
  const st = J.styleById(S.look); $('lookName').textContent = st.name; $('lookLine').textContent = st.line || ''; const way = S.view && S.view.items ? advice(S.flat, S.view.items, KINDS) : ''; $('wayNote').textContent = way; $('wayNote').hidden = !way; $('themeNote').textContent = /left out the TV/.test(way) ? '' : NOTES[S.theme - 1];
  for (const b of $('looks').children) b.setAttribute('aria-pressed', String(b.dataset.look === S.look)); for (const l of $('themes').querySelectorAll('input')) l.checked = +l.value === S.theme;
}
async function restyle() { labels(); await paint(); S.view.setDesign(S.flat, S.theme, S.look); labels(); rooms(); keep(); }
function choices() {
  $('looks').replaceChildren(...J.STYLES.filter((s) => LOOKS[s.id]).map((s) => { const L = LOOKS[s.id], b = document.createElement('button'), sw = document.createElement('span'); b.type = 'button'; b.className = 'look'; b.dataset.look = s.id; sw.className = 'look__sw'; sw.setAttribute('aria-hidden', 'true'); for (const c of [L.wall, L.wood, L.sofa, L.floor[1]]) { const i = document.createElement('i'); i.style.background = c; sw.append(i); } b.append(sw, s.name); b.onclick = () => { S.look = s.id; restyle(); }; return b; }));
  $('themes').replaceChildren(...J.THEMES.map((t, i) => { const l = document.createElement('label'), r = document.createElement('input'); l.className = 'chip'; r.type = 'radio'; r.name = 'theme'; r.value = i + 1; r.onchange = () => { S.theme = i + 1; restyle(); }; l.append(r, t.n); return l; }));
  $('kind').replaceChildren(...Object.entries(KINDS).map(([k, n]) => new Option(n, k)));
}
/** A saved picture travels on its own, so it carries the same words as the page. */
async function marked(blob) {
  const image = await createImageBitmap(blob), c = document.createElement('canvas'), g = c.getContext('2d'), words = 'Home & Me instant design, not checked by a person. Sizes are approximate.'; c.width = image.width; c.height = image.height; g.drawImage(image, 0, 0);
  g.font = '500 24px "Hanken Grotesk", system-ui, sans-serif'; g.fillStyle = 'rgba(28, 20, 14, 0.72)'; g.fillRect(0, c.height - 56, c.width, 56); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(words, 24, c.height - 28); return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
}
async function save() {
  const b = $('save'); b.disabled = true; b.textContent = 'Making your picture'; await paint();
  try { const blob = await marked(await S.view.picture(1920, 1200)), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `home-and-me-${S.look}-theme-${S.theme}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } finally { b.disabled = false; b.textContent = 'Save this picture'; }
}
/** Carry the choice into the usual request. A PDF plan goes along; nothing is sent until the customer taps Send there. */
async function send() {
  const st = J.styleById(S.look), t = J.THEMES[S.theme - 1], more = { style: st.id, styleName: st.name, theme: S.theme - 1, themeName: t.n }, own = S.file && FLOW.PLAN;
  // the plan of an earlier visit to this page is already with the request; only its rooms can have changed
  const again = !S.file && !!S.plan && FLOW.load().planName === S.plan;
  if (own || again) { if (own && !sendable(S.file) && !S.pages.length) S.pages = await openPlan(S.file); const planSaved = again || await carry([S.pages[S.page]]), rooms = confirmed(S.flat); Object.assign(more, { planName: S.plan, planSaved, rooms, roomsByTeam: !rooms }); keep(); } FLOW.patch(more); const had = FLOW.load(); location.href = had.name && had.wa && had.email && had.planName ? 'check.html' : 'upload.html';
}

/** What goes with the request is a PDF of up to 10 MB. A photo or a larger brochure is made into one here, from the pages that matter. */
async function carry(pages) { let file = S.file; if (!sendable(file)) { busy('Preparing your plan'); await paint(); file = await smallPdf(pages, file.name); S.plan = file.name; } return FLOW.savePlan(file); }
/** The pages of a brochure that show a plan, or its first pages when none was seen. */
const withPlans = () => { const shown = S.pages.filter((_, i) => (S.found.get(i) || []).length); return (shown.length ? shown : S.pages).slice(0, 24); };
/** The reader cannot read every plan: the customer may hand the rooms to our team, knowing that it takes longer. */
async function toTeam() {
  let more = {}; if (S.file && !sendable(S.file)) try { if (!S.pages.length) S.pages = await openPlan(S.file); const planSaved = await carry(S.stage === 'rooms' || S.stage === 'design' ? [S.pages[S.page]] : withPlans()); more = { planName: S.plan, planSaved }; } catch (e) { return problem('We could not open that file. Please try another copy of your floor plan.'); }
  const st = J.styleById(S.look), t = J.THEMES[S.theme - 1], f = S.stage !== 'pick' && S.flat, asked = S.notWhole ? 'notWhole' : f && openDoubt()?.what === 'part' ? 'part' : f && (f.bent?.length || f.straight?.length || f.format !== 'hnm-flat-v1') ? 'bent' : 'rooms';   // the team is told why
  FLOW.patch({ style: st.id, styleName: st.name, theme: S.theme - 1, themeName: t.n, rooms: null, roomsByTeam: true, asked, ...more }); location.href = 'check.html';
}

/* ---------- start ---------- */
if (STEP) { FLOW.mountRail('rooms'); $('startHead').textContent = 'Now check your rooms.'; $('startLead').textContent = 'Choose your flat size. We read the rooms from your floor plan, and you tell us if they are right. Then we can start on your pictures at once.'; $('build').textContent = 'My rooms are right'; $('send').textContent = 'Continue to send'; $('toTeam').onclick = toTeam; $('sample').parentElement.hidden = true; $('railBox').hidden = $('byTeam').hidden = false; }
// the size may be chosen after the file: then the reading starts by itself
$('sizes').addEventListener('change', () => { $('sizeErr').hidden = true; if (S.file && $('busy').hidden) take(S.file); });
choices(); lasso(); cutting(); tapping();
$('file').addEventListener('change', (e) => { take(e.target.files[0]); e.target.value = ''; });
for (const n of ['dragover', 'dragleave', 'drop']) $('drop').addEventListener(n, (e) => { e.preventDefault(); $('drop').classList.toggle('is-over', n === 'dragover'); if (n === 'drop') take(e.dataTransfer.files[0]); });
$('sample').onclick = () => { S.flat = sampleFlat(); S.file = S.picture = S.ink = null; S.plan = ''; S.pages = []; S.past = []; showDesign(); };
$('prev').onclick = () => { S.page--; showPage(); }; $('next').onclick = () => { S.page++; showPage(); };
$('repick').onclick = showPage; /** Every room once more, each beside its own piece of the customer's plan. A name we only guessed needs an answer of its own. */
function review() {
  const f = S.flat, k = S.picture && S.picture.width / S.span[0], button = (text, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'textlink'; b.textContent = text; b.onclick = fn; return b; }, again = (fn) => { change(fn); confirmRooms(); };
  $('review').replaceChildren(...f.rooms.map((r) => {
    const li = document.createElement('li'), box = document.createElement('div'), name = document.createElement('select'), note = document.createElement('p'), sure = r.said || r.sure; name.setAttribute('aria-label', 'This room is'); name.append(...Object.entries(KINDS).map(([v, t]) => new Option(t, v))); name.value = r.kind;
    if (k) { const all = boxAround(outlineOf(r).flat()), m = Math.max(all[2] - all[0], all[3] - all[1]) * 0.12 + 200, c = document.createElement('canvas'), g = c.getContext('2d'), w = (all[2] - all[0] + 2 * m) * k, h = (all[3] - all[1] + 2 * m) * k, z = 320 / Math.max(w, h); c.width = w * z; c.height = h * z; g.scale(z, z); g.translate((m - all[0]) * k, (m - all[1]) * k); g.drawImage(S.picture, 0, 0); g.scale(k, k); g.lineWidth = 4 / (z * k); g.strokeStyle = '#a3261c'; g.stroke(new Path2D(outline(r))); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'This room on your plan'); li.append(c); }
    name.onchange = () => again(() => { const q = S.flat.rooms.find((o) => o.id === r.id); setKind(S.flat, r.id, name.value); q.sure = true; delete q.unsure; }); note.textContent = r.said ? 'Name read from your plan' : r.sure ? 'Confirmed by you' : 'Our guess. Is it right?';
    box.append(name, note, ...(sure ? [] : [button('Yes, right', () => again(() => settle(S.flat, { what: 'room', room: r.id })))]), button('Two rooms in one', () => { change(() => { const q = S.flat.rooms.find((o) => o.id === r.id); q.unsure = 'split'; delete q.sure; }); pickTool('cut'); drawRooms(); $('trace').scrollIntoView({ block: 'center' }); })); li.append(box); return li;
  }));
  const left = guessed(f).length; $('doorYes').disabled = left > 0; $('reviewLeft').textContent = left ? `${left} room name${left === 1 ? ' is' : 's are'} our guess. Please answer ${left === 1 ? 'it' : 'each one'} first.` : '';
}
function confirmRooms() {
  if (!STEP) return showDesign(); S.chosen = S.picked = null; if (S.tool) pickTool(''); drawRooms(); const lack = needs(true), open = !lack && !!openDoubt(), ask = !lack && !open && !S.doorSure, n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`; $('doorAsk').hidden = !ask;
  $('doorAskText').textContent = `We marked your main door, ${n(S.flat.openings.filter((o) => !isMain(o)).length, 'other door')} or openings and ${n(S.flat.windows.length, 'window')}. We can miss one. Compare with your plan: is every room name right, does each picture show one room only, and is every door and window marked?`;
  if (ask) review(); if (lack || open || ask) $(lack ? 'need' : open ? 'unsure' : 'doorAsk').scrollIntoView({ block: ask ? 'start' : 'center' }); else showDesign();
}
$('build').onclick = confirmRooms; $('askTeam').onclick = toTeam;
$('doorYes').onclick = () => { S.doorSure = true; $('doorAsk').hidden = true; showDesign(); }; for (const [b, tool] of [['doorNo', 'door'], ['wayNo', 'way'], ['windowNo', 'window']]) $(b).onclick = () => { $('doorAsk').hidden = true; pickTool(tool); drawRooms(); $('trace').scrollIntoView({ block: 'center' }); }; $('nameNo').onclick = () => { $('doorAsk').hidden = true; $('trace').scrollIntoView({ block: 'center' }); }; $('back').onclick = () => { S.chosen = null; showRooms(); };
for (const k of Object.keys(TOOLS)) $(k).onclick = () => { S.chosen = S.picked = null; $('doorAsk').hidden = true; pickTool(S.tool === k ? '' : k); drawRooms(); };
$('unsureYes').onclick = () => answer((d) => { change(() => settle(S.flat, d)); if (d.what === 'size') showRooms(); });
$('unsureNo').onclick = () => answer((d) => { if (d.what === 'size') change(() => { delete S.flat.printed; }); else if (d.what === 'part') { S.notWhole = true; if (S.pages.length) showPage(); else problem('Please add your floor plan again, so that you can show us where your flat is on it.'); } else if (d.list) dropGap(d.list, d.at); else if (d.what === 'dark') { pickTool('window'); drawRooms(); } else if (d.what === 'lost') { pickTool('add'); $('toolNote').textContent = 'Tap the middle of that room. If nothing is added there, our designer can read your plan.'; drawRooms(); } else if (d.what === 'unread') { const u = S.flat.unread[d.at]; if (!addAt(...u.at, u.rects)) { pickTool('add'); $('toolNote').textContent = 'We could not add it from here. Tap the middle of that room. If nothing is added there, our designer can read your plan.'; drawRooms(); } } else if (d.what === 'bent') change(() => showStraight(S.flat, d)); else if (d.what === 'beds') { $('unsure').hidden = true; $('toolNote').textContent = 'Tap a room to rename it. Two rooms read as one: Divide a room. A room without colour: Add a room.'; } else { const r = S.flat.rooms.find((q) => q.id === d.room); if (merged(r)) pickTool('cut'); else S.chosen = r.id; drawRooms(); $('unsure').hidden = true; if (S.chosen) $('kind').focus({ preventScroll: true }); } });
$('unsureTeam').onclick = toTeam; $('unsureMove').onclick = () => answer((d) => moveGap(d.list, d.at));
$('gapMove').onclick = () => moveGap(S.picked.list, S.picked.at); $('gapDrop').onclick = () => dropGap(S.picked.list, S.picked.at); $('gapDone').onclick = () => { const g = S.picked; S.picked = null; if (S.flat[g.list][g.at].unsure) change(() => { delete S.flat[g.list][g.at].unsure; }); else drawRooms(); };
$('gapWide').onclick = () => { const g = S.picked; change(() => { const o = S.flat.openings[g.at]; setWide(S.flat, o, !o.wide); delete o.unsure; }); };
$('undo').onclick = () => { S.flat = JSON.parse(S.past.pop()); S.chosen = null; $('sqm').value = S.flat.sqm; S.picked = null; $('undo').hidden = !S.past.length; drawRooms(); needs(); keep(); };
$('kind').onchange = (e) => change(() => { setKind(S.flat, S.chosen, e.target.value); settle(S.flat, { what: 'room', room: S.chosen }); });
$('drop1').onclick = () => change(() => { removeRoom(S.flat, S.chosen); S.chosen = null; });
$('join').onclick = () => { const n = neighbours(S.flat, S.chosen), into = S.chosen; if (n.length === 1) { change(() => joinRooms(S.flat, n[0].id, into)); return; } S.chosen = null; S.joining = into; pickTool('join'); drawRooms(); };
$('sqm').onchange = (e) => { const v = Math.min(250, Math.max(25, Math.round(+e.target.value) || S.flat.sqm)); change(() => resize(S.flat, v)); showRooms(); };
$('save').onclick = save; $('send').onclick = send; for (const b of document.querySelectorAll('[data-restart]')) b.onclick = () => { S.file = null; $('drop').querySelector('.dz-title').textContent = 'Add your floor plan'; stage('start'); };
$('view').addEventListener('pointerdown', () => { S.touched = true; tip(); });
$('view').addEventListener('keydown', (e) => { const m = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (m && S.view.at) { e.preventDefault(); S.view.turn(...m); } });
// a design and theme chosen on the way here (the link wins over the last visit), and the floor plan already added to the request
const link = (k) => (location.hash.match(new RegExp('(?:^#|&)' + k + '=([a-z0-9-]+)')) || [])[1], past = FLOW.load(), wish = link('style'), nth = +link('theme');
const choose4 = () => { if (LOOKS[wish]) S.look = wish; if (nth >= 1 && nth <= 4) S.theme = nth; };
if (LOOKS[past.style]) { S.look = past.style; if (past.theme >= 0 && past.theme <= 3) S.theme = past.theme + 1; } choose4();
let kept = null; try { kept = JSON.parse(sessionStorage.getItem(KEEP)); } catch (e) { /* start fresh */ }
if (kept && kept.flat && LOOKS[kept.look] && !(past.planSaved && past.planName !== kept.plan)) {
  Object.assign(S, kept); choose4(); if (past.planSaved) FLOW.loadPlan().then((file) => { if (file && !S.file && file.name === S.plan) S.file = file; });
  const shown = () => (kept.stage === 'rooms' ? showRooms() : showDesign()), pic = new Image(); pic.onload = () => { S.picture = scaled(pic, Math.max(pic.width, pic.height)); S.ink = scaled(pic, 1000); shown(); }; pic.onerror = shown; if (S.shot) pic.src = S.shot; else shown();
} else if (past.planSaved) FLOW.loadPlan().then((file) => { if (!file || S.file) return; S.file = file; S.plan = file.name; const z = $('drop'); z.querySelector('.dz-title').textContent = file.name; z.querySelector('.dz-note').textContent = 'Your floor plan is ready. Choose your flat size to start.'; if (size()) take(file); });
FRESH.started();
