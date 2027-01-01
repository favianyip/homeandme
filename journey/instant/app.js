// Home & Me instant design: the page. Floor plan in, furnished 3D flat out, all on the customer's own device.
import { KINDS, edgesOf } from './read-plan.js';
import { printedArea } from './area.js';
import { openPlan, picturePage } from './pages.js';
import { addRoom, cutRoom, joinRooms, linkRooms, missing, neighbours, removeRoom, resize, setKind, setMainDoor } from './edit.js';
import { growRoom } from './grow.js';
import { named } from './lettering.js';
import { smallPdf } from './small-pdf.js';
import { wordsOn } from './words.js';
import { LOOKS } from './looks.js';
import { sampleFlat } from './sample.js';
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
const keep = () => { try { sessionStorage.setItem(KEEP, JSON.stringify({ flat: S.flat, look: S.look, theme: S.theme, plan: S.plan })); } catch (e) { /* private mode: carry on */ } };

/* ---------- the reader works in the background ---------- */
let worker = null, asked = 0; const waiting = new Map();
function ask(job, canvas, options) {
  if (!worker) { worker = new Worker(new URL('./reader.js', import.meta.url), { type: 'module' }); worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w.no(new Error(data.error)); else w.ok(data.result); }; worker.onerror = () => { for (const w of waiting.values()) w.no(new Error('reader')); waiting.clear(); worker = null; }; }
  const { width: W, height: H } = canvas, rgba = pixels(canvas), id = ++asked; return new Promise((ok, no) => { waiting.set(id, { ok, no }); worker.postMessage({ id, job, rgba, W, H, options }, [rgba.buffer]); });
}

/* ---------- 1. the file ---------- */
const sendable = (file) => /\.pdf$/i.test(file.name) && file.size <= 10 * 1024 * 1024;   // what a request can carry
const size = () => +(document.querySelector('[name=size]:checked') || {}).value || 0;
async function take(file) {
  if (!file) return; $('startErr').hidden = true; S.file = file; S.plan = file.name;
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
async function plansOn(i, hard) { if (S.found.has(i) && !hard) return S.found.get(i); const p = S.pages[i], pic = await p.draw([0, 0, p.w, p.h], p.h > p.w ? (1000 * p.h) / p.w : 1000), k = p.w / pic.width; let list = (await ask('find', pic, { hard })).map((b) => ({ x: b.x * k, y: b.y * k, w: b.w * k, h: b.h * k, score: b.score, sure: b.sure })); if (list.some((b) => b.sure)) list = list.filter((b) => b.sure); S.found.set(i, list); return list; }

/* ---------- 2. which plan ---------- */
async function showPage() {
  stage('pick'); const p = S.pages[S.page], list = S.found.get(S.page) || [], pic = await p.draw([0, 0, p.w, p.h], 1600), c = $('sheetPic'); c.width = pic.width; c.height = pic.height; c.getContext('2d').drawImage(pic, 0, 0);
  $('pickLead').textContent = list.length ? 'Tap your flat, or drag a box around it.' : 'Drag a box around your flat, close to its outer walls.'; $('boxes').replaceChildren(...list.map((b, i) => { const el = document.createElement('button'); el.type = 'button'; el.setAttribute('aria-label', 'Floor plan ' + (i + 1)); Object.assign(el.style, { left: (b.x / p.w) * 100 + '%', top: (b.y / p.h) * 100 + '%', width: (b.w / p.w) * 100 + '%', height: (b.h / p.h) * 100 + '%' }); el.onclick = () => { if (!S.dragged) read(b); }; return el; }));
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
function canvasFrom(rgba, W, H) { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0); return c; }
function scaled(from, long) { const k = long / Math.max(from.width, from.height), c = document.createElement('canvas'), g = (c.width = Math.round(from.width * k), c.height = Math.round(from.height * k), c.getContext('2d', { willReadFrequently: true })); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); return c; }
function turned(from, quarter) { if (!quarter) return from; const c = document.createElement('canvas'), odd = quarter % 2, g = (c.width = odd ? from.height : from.width, c.height = odd ? from.width : from.height, c.getContext('2d')); g.translate(c.width / 2, c.height / 2); g.rotate((quarter * Math.PI) / 2); g.drawImage(from, -from.width / 2, -from.height / 2); return c; }
/** A scan, a photo or a sheet with drawn letters: straight, the right way up, and with its words read. */
async function legible(p, box) {
  let pic = await p.draw(box, 2000); const straight = await ask('straighten', pic); if (straight) pic = canvasFrom(straight, pic.width, pic.height); let best = null;
  for (const quarter of [0, 1, 3]) {
    const way = turned(pic, quarter), { letters, sheet } = await ask('letters', way), words = await wordsOn(letters, way.width, way.height), n = named(words); if (!best || n > best.n + 2) best = { n, words, way, sheet }; if (n > 2 || !letters.some((v) => v < 250)) break;
  }
  const k = 1000 / Math.max(pic.width, pic.height); return { picture: best.way, sheet: scaled(best.sheet ? canvasFrom(best.sheet, best.way.width, best.way.height) : best.way, 1000), words: best.words.map((w) => ({ t: w.t, x: w.x * k, y: w.y * k })) };
}
/** The floor area above a plan in a brochure that holds its words as a picture. */
async function pictured(p, b) {
  if (p.image || S.pages.length < 2) return 0;
  try { const box = [Math.max(0, b.x - b.w * 0.1), Math.max(0, b.y - b.h * 0.35), b.w * 2, b.h * 0.4], top = await p.draw(box, 1400), k = Math.max(box[2], box[3]) / 1400, { letters } = await ask('letters', top); return printedArea((await wordsOn(letters, top.width, top.height)).map((w) => ({ t: w.t, x: box[0] + w.x * k, y: box[1] + w.y * k })), b); } catch (e) { return 0; }
}
async function read(b) {
  busy('Reading your rooms'); await paint(); const p = S.pages[S.page], m = Math.max(b.w, b.h) * 0.02, box = [Math.max(0, b.x - m), Math.max(0, b.y - m), 0, 0]; box[2] = Math.min(p.w, b.x + b.w + m) - box[0]; box[3] = Math.min(p.h, b.y + b.h + m) - box[1];
  const k = 1000 / Math.max(box[2], box[3]), printed = await p.words().catch(() => []), sqm = printedArea(printed, b) || await pictured(p, b) || size(), words = printed.map((w) => ({ t: w.t, x: (w.x - box[0]) * k, y: (w.y - box[1]) * k })).filter((w) => w.x > 0 && w.y > 0 && w.x < box[2] * k && w.y < box[3] * k); let flat = null, got = null;
  try { got = named(words) > 2 ? { picture: await p.draw(box, 1400), sheet: await p.draw(box), words } : await legible(p, box); flat = await ask('read', got.sheet, { sqm, words: got.words }); } catch (e) { flat = null; }
  if (!flat || !flat.ok || flat.rooms.length < 2) { busy(''); await showPage(); $('pickLead').textContent = 'We could not read the rooms there. Drag a box close to the outer walls of your flat, or try a clearer copy of the plan.'; return; }
  S.flat = linkRooms(flat); S.crop = box; S.picture = got.picture; S.ink = got.sheet; S.past = []; S.doorSure = false; busy(''); showRooms();
}
function showRooms() {
  stage('rooms'); $('doorAsk').hidden = true; const c = $('tracePic'), f = S.flat; $('sqm').value = f.sqm; $('repick').hidden = !S.pages.length; $('undo').hidden = !S.past.length; $('add').parentElement.hidden = !S.ink; pickTool('');
  if (S.picture) { c.width = S.picture.width; c.height = S.picture.height; c.getContext('2d').drawImage(S.picture, 0, 0); const k = f.mmPerPx * 1000 / Math.max(S.picture.width, S.picture.height); S.span = [S.picture.width * k, S.picture.height * k]; } else { const all = f.rooms.flatMap((r) => r.rects); S.span = [Math.max(...all.map((q) => q[2])) + 200, Math.max(...all.map((q) => q[3])) + 200]; c.width = S.span[0] / 10; c.height = S.span[1] / 10; }
  drawRooms(); needs();
}
/** One outline around all the rectangles of a room. */
function outline(rects) { const left = edgesOf(rects).map((e) => (e.dir === 'x' ? [[e.from, e.at], [e.to, e.at]] : [[e.at, e.from], [e.at, e.to]])), same = (a, b) => Math.abs(a[0] - b[0]) < 2 && Math.abs(a[1] - b[1]) < 2; let d = ''; while (left.length) { const [a, b] = left.pop(); let end = b; d += `M${a}L${b}`; for (;;) { const i = left.findIndex((s) => same(s[0], end) || same(s[1], end)); if (i < 0) break; const s = left.splice(i, 1)[0]; end = same(s[0], end) ? s[1] : s[0]; d += 'L' + end; } d += 'Z'; } return d; }
function drawRooms() {
  const svg = $('traceMap'), f = S.flat, NS = 'http://www.w3.org/2000/svg', u = Math.max(...S.span) / 100, el = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; return e; }; svg.setAttribute('viewBox', `0 0 ${S.span[0]} ${S.span[1]}`); svg.replaceChildren();
  for (const r of f.rooms) { const p = el('path', { d: outline(r.rects), fill: TINT[r.kind] || '#ccc', 'fill-rule': 'evenodd', 'stroke-width': u * 0.5, 'data-room': r.id, role: 'button', tabindex: 0, 'aria-pressed': String(r.id === S.chosen), 'aria-label': KINDS[r.kind] || 'Room' }); p.addEventListener('click', () => choose(r.id)); p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(r.id); } }); svg.append(p); }
  const line = (o, a) => el('line', { ...(o.dir === 'x' ? { x1: o.from, x2: o.to, y1: o.at, y2: o.at } : { y1: o.from, y2: o.to, x1: o.at, x2: o.at }), 'pointer-events': 'none', ...a });
  for (const o of f.openings) { const main = o.a === 'out' || o.b === 'out'; svg.append(line(o, { stroke: main ? '#a3261c' : '#fff', 'stroke-width': u * (main ? 1.4 : 0.9), ...(main ? { 'data-door': '' } : {}) })); }
  for (const w of f.windows) svg.append(line(w, { stroke: '#2f7fb5', 'stroke-width': u * 0.9 }));
  for (const r of f.rooms) { const q = r.rects.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0], wide = q[2] - q[0], name = (KINDS[r.kind] || 'Room').split(' '), long = Math.max(...name.map((n) => n.length)), size = Math.min(u * 3.1, wide / (long * 0.6)), x = (q[0] + q[2]) / 2, y = (q[1] + q[3]) / 2 - ((name.length - 1) * size) / 2 + size * 0.35; name.forEach((n, i) => { const t = el('text', { x, y: y + i * size * 1.05 }, n); t.style.fontSize = size + 'px'; svg.append(t); }); }
  const r = f.rooms.find((q) => q.id === S.chosen); $('fix').hidden = !r; if (r) { $('kind').value = r.kind; const n = neighbours(f, r.id); $('join').hidden = !n.length; }
}
const LACKS = { living: 'We did not find your living room.', kitchen: 'We did not find your kitchen.', bath: 'We did not find a bathroom.', bedroom: 'We did not find a bedroom.', door: 'We did not find your main door. Tap the wall where it is.' };
/** Says the first thing the flat still needs, and how to put it right. Nothing when it is complete. */
function needs(press) { const m = missing(S.flat); $('need').textContent = m ? LACKS[m] + (m === 'door' ? '' : ' Tap the room on your plan to name it, or add it below.') : ''; $('need').hidden = !m; if (m === 'door' && S.tool !== 'door' && (press || !S.tool)) pickTool('door'); return m; }
function choose(id) { if (S.tool) return; S.chosen = S.chosen === id ? null : id; drawRooms(); if (S.chosen) $('kind').focus({ preventScroll: true }); }
function change(fn) { S.past.push(JSON.stringify(S.flat)); fn(); linkRooms(S.flat); $('undo').hidden = false; drawRooms(); needs(); }
const TOOLS = { cut: ['if two rooms were read as one.', 'Draw a line where the rooms meet.'], add: ['if one has no colour.', 'Tap the middle of the room that has no colour.'], door: ['if the red line is in the wrong place.', 'Tap the wall where your main door is.'] };
function pickTool(name) { S.tool = name; $('trace').classList.toggle('is-cut', name === 'cut'); $('trace').classList.toggle('is-tap', name === 'add' || name === 'door'); for (const [k, [idle, doing]] of Object.entries(TOOLS)) { $(k).setAttribute('aria-pressed', String(k === name)); $(k + 'Note').textContent = k === name ? doing : idle; } }
const spot = (e) => { const r = $('traceMap').getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * S.span[0], ((e.clientY - r.top) / r.height) * S.span[1]]; };
function cutting() {
  const svg = $('traceMap'); let from = null, line = null;
  svg.addEventListener('pointerdown', (e) => { if (S.tool !== 'cut') return; e.preventDefault(); from = spot(e); line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); line.setAttribute('stroke', '#a3261c'); line.setAttribute('stroke-width', Math.max(...S.span) / 160); svg.append(line); svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => { if (!from) return; const q = spot(e), flat = Math.abs(q[0] - from[0]) > Math.abs(q[1] - from[1]); for (const [k, v] of Object.entries({ x1: from[0], y1: from[1], x2: flat ? q[0] : from[0], y2: flat ? from[1] : q[1] })) line.setAttribute(k, v); });
  svg.addEventListener('pointerup', (e) => { if (!from) return; const a = from, q = spot(e); from = null; line.remove(); if (Math.hypot(q[0] - a[0], q[1] - a[1]) < 300) return; const before = JSON.stringify(S.flat), fresh = cutRoom(S.flat, a, q); if (!fresh) { S.flat = JSON.parse(before); $('cutNote').textContent = 'That line does not divide a room. Draw it from wall to wall.'; return; } S.past.push(before); $('undo').hidden = false; pickTool(''); S.chosen = fresh.id; drawRooms(); needs(); });
}
/** One tap on the plan: the main door goes into the wall there, or the room around it is added. */
function tapping() {
  $('traceMap').addEventListener('click', (e) => {
    if (S.tool !== 'add' && S.tool !== 'door') return; const [x, y] = spot(e);
    if (S.tool === 'door') { let done; change(() => { done = setMainDoor(S.flat, x, y); }); if (done) { pickTool(''); } else { S.flat = JSON.parse(S.past.pop()); $('doorNote').textContent = 'There is no outer wall there. Tap closer to the edge of your flat.'; } needs(); return; }
    const c = S.ink, mm = S.flat.mmPerPx, data = pixels(c), dark = (a, b) => { const i = Math.round(a / mm), j = Math.round(b / mm), n = (j * c.width + i) * 4; return i >= 0 && j >= 0 && i < c.width && j < c.height && data[n] + data[n + 1] + data[n + 2] < 510; };
    const box = growRoom(S.flat, dark, x, y, mm, S.span); if (!box) { $('addNote').textContent = 'No room with walls all round there. Tap the middle of a room that has no colour.'; return; }
    const lack = missing(S.flat); change(() => { S.chosen = addRoom(S.flat, box, lack && lack !== 'door' ? lack : 'bedroom').id; }); pickTool(''); drawRooms(); needs();
  });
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
  if (own || again) { const planSaved = again || await carry([S.pages[S.page]]), rooms = confirmed(S.flat); Object.assign(more, { planName: S.plan, planSaved, rooms, roomsByTeam: !rooms }); keep(); } FLOW.patch(more); const had = FLOW.load(); location.href = had.name && had.wa && had.email && had.planName ? 'check.html' : 'upload.html';
}

/** What goes with the request is a PDF of up to 10 MB. A photo or a larger brochure is made into one here, from the pages that matter. */
async function carry(pages) { let file = S.file; if (!sendable(file)) { busy('Preparing your plan'); await paint(); file = await smallPdf(pages, file.name); S.plan = file.name; } return FLOW.savePlan(file); }
/** The pages of a brochure that show a plan, or its first pages when none was seen. */
const withPlans = () => { const shown = S.pages.filter((_, i) => (S.found.get(i) || []).length); return (shown.length ? shown : S.pages).slice(0, 24); };
/** The reader cannot read every plan: the customer may hand the rooms to our team, knowing that it takes longer. */
async function toTeam() {
  let more = {}; if (S.file && !sendable(S.file)) try { if (!S.pages.length) S.pages = await openPlan(S.file); const planSaved = await carry(S.stage === 'rooms' || S.stage === 'design' ? [S.pages[S.page]] : withPlans()); more = { planName: S.plan, planSaved }; } catch (e) { return problem('We could not open that file. Please try another copy of your floor plan.'); }
  const st = J.styleById(S.look), t = J.THEMES[S.theme - 1]; FLOW.patch({ style: st.id, styleName: st.name, theme: S.theme - 1, themeName: t.n, rooms: null, roomsByTeam: true, ...more }); location.href = 'check.html';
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
$('repick').onclick = showPage; $('build').onclick = () => { const lack = STEP && needs(true), ask = STEP && !lack && !S.doorSure; $('doorAsk').hidden = !ask; if (lack || ask) $(lack ? 'need' : 'doorAsk').scrollIntoView({ block: 'center' }); else showDesign(); };
$('doorYes').onclick = () => { S.doorSure = true; $('doorAsk').hidden = true; showDesign(); }; $('doorNo').onclick = () => { $('doorAsk').hidden = true; pickTool('door'); $('trace').scrollIntoView({ block: 'center' }); }; $('nameNo').onclick = () => { $('doorAsk').hidden = true; $('trace').scrollIntoView({ block: 'center' }); }; $('back').onclick = () => { S.chosen = null; showRooms(); };
for (const k of Object.keys(TOOLS)) $(k).onclick = () => { S.chosen = null; drawRooms(); pickTool(S.tool === k ? '' : k); };
$('undo').onclick = () => { S.flat = JSON.parse(S.past.pop()); S.chosen = null; $('sqm').value = S.flat.sqm; $('undo').hidden = !S.past.length; drawRooms(); needs(); };
$('kind').onchange = (e) => change(() => setKind(S.flat, S.chosen, e.target.value));
$('drop1').onclick = () => change(() => { removeRoom(S.flat, S.chosen); S.chosen = null; });
$('join').onclick = () => { const n = neighbours(S.flat, S.chosen).sort((a, b) => b.area - a.area)[0]; change(() => { joinRooms(S.flat, S.chosen, n.id); S.chosen = n.id; }); };
$('sqm').onchange = (e) => { const v = Math.min(250, Math.max(25, Math.round(+e.target.value) || S.flat.sqm)); change(() => resize(S.flat, v)); showRooms(); };
$('save').onclick = save; $('send').onclick = send; for (const b of document.querySelectorAll('[data-restart]')) b.onclick = () => { S.file = null; $('drop').querySelector('.dz-title').textContent = 'Add your floor plan'; stage('start'); };
$('view').addEventListener('pointerdown', () => { S.touched = true; tip(); });
$('view').addEventListener('keydown', (e) => { const m = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (m && S.view.at) { e.preventDefault(); S.view.turn(...m); } });
// a design and theme chosen on the way here (the link wins over the last visit), and the floor plan already added to the request
const link = (k) => (location.hash.match(new RegExp('(?:^#|&)' + k + '=([a-z0-9-]+)')) || [])[1], past = FLOW.load(), wish = link('style'), nth = +link('theme');
const choose4 = () => { if (LOOKS[wish]) S.look = wish; if (nth >= 1 && nth <= 4) S.theme = nth; };
if (LOOKS[past.style]) { S.look = past.style; if (past.theme >= 0 && past.theme <= 3) S.theme = past.theme + 1; } choose4();
let kept = null; try { kept = JSON.parse(sessionStorage.getItem(KEEP)); } catch (e) { /* start fresh */ }
if (kept && kept.flat && LOOKS[kept.look] && !(past.planSaved && past.planName !== kept.plan)) { Object.assign(S, kept); choose4(); showDesign(); }
else if (past.planSaved) FLOW.loadPlan().then((file) => { if (!file || S.file) return; S.file = file; S.plan = file.name; const z = $('drop'); z.querySelector('.dz-title').textContent = file.name; z.querySelector('.dz-note').textContent = 'Your floor plan is ready. Choose your flat size to start.'; if (size()) take(file); });
