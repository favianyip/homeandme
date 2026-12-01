// 26 Nov 2026, owner, from the live Designing page at "Plan received 1%": "there is not animaton of 1% its loading i
// cant see weather isit stuck or running.. we need an indicator to fact check on the real progresss and status update.
// but do not inform what our engine is doing". The page shows it is alive (a working line, a light along the bar),
// real facts from its own clock (last check, next check, since when), says so when the service cannot be reached,
// asks more often while things move, and never names a step of the work.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const A = () => { const sb = { window: {} }; vm.runInNewContext(read('journey/alive.js'), sb); return sb.window.HNM_ALIVE; };
const P = () => { const sb = { window: {} }; vm.runInNewContext(read('journey/progress.js'), sb); return sb.window.HNM_PROGRESS; };
const PLAN = '0123456789abcdef';

// what the customer must never read: a step of the engine's work
const BANNED = /floor plan reading|reading your (floor )?plan|3d model|camera|render|engine|layout|laid out/i;

// ------------------------------------------------------------------ a fake page to run the real inline script in
function el(id) {
  const e = {
    id, hidden: id === 'pbar' || id === 'alive' || id === 'aSay', className: '', style: {}, attrs: {}, kids: [], writes: 0,
    _text: '', get textContent() { return this._text; }, set textContent(v) { this.writes += 1; this._text = String(v); },
    classes: new Set(), listeners: {},
    classList: { toggle(c, on) { if (on) e.classes.add(c); else e.classes.delete(c); }, contains(c) { return e.classes.has(c); } },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    appendChild(k) { this.kids.push(k); return k; }, addEventListener(t, f) { this.listeners[t] = f; },
    querySelector() { return null; },
  };
  return e;
}
function page({ reduce = false, storage = 'ok' } = {}) {
  const els = {}, get = (id) => (els[id] = els[id] || el(id));
  const rows = [1, 2, 3, 4, 5].map((n) => { const li = el('row' + n); const st = el('st' + n); li.querySelector = () => st; li.state = st; return li; });
  const timers = new Map(); let nextId = 1;
  const clock = { now: 1_800_000_000_000 };
  const calls = [];                                  // each fetch: { url, resolve, reject }
  const store = {};
  const docListeners = {};
  const sb = {
    Date: { now: () => clock.now },
    AbortController,
    setTimeout(fn, ms) { const id = nextId++; timers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval(fn, ms) { const id = nextId++; timers.set(id, { fn, ms, every: true }); return id; },
    clearInterval(id) { timers.delete(id); },
    fetch(url, opts) { return new Promise((resolve, reject) => calls.push({ url: String(url), opts, resolve, reject })); },
    location: { search: '?plan=' + PLAN },
    history: { replaceState() {} },
    matchMedia: (q) => ({ matches: reduce && /reduce/.test(q) }),
    localStorage: storage === 'ok'
      ? { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }
      : { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } },
    HNM_PAGES: 'https://pages.example/p/',
    HNM_FLOW: { mountRail() {}, load: () => ({}) },
    document: {
      hidden: false,
      getElementById: get,
      querySelectorAll: (sel) => (sel === '#steps li' ? rows : []),
      createElement: (tag) => el(tag),
      addEventListener(t, f) { docListeners[t] = f; },
    },
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(read('journey/progress.js'), sb);
  vm.runInContext(read('journey/alive.js'), sb);
  const html = read('journey/preparing.html');
  const inline = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  vm.runInContext(inline, sb);
  const flush = () => new Promise((r) => setImmediate(r));
  const pollTimer = () => [...timers.entries()].find(([, t]) => !t.every && t.ms !== 12000);
  return {
    els: get, rows, timers, clock, calls, store, sb, docListeners, flush,
    pollDelay: () => (pollTimer() || [0, { ms: 0 }])[1].ms,
    async answer(doc) { const c = calls[calls.length - 1]; c.resolve({ ok: true, json: async () => doc }); await flush(); await flush(); },
    async fail() { const c = calls[calls.length - 1]; c.reject(new Error('offline')); await flush(); await flush(); },
    async nextPoll() { const [id, t] = pollTimer(); clock.now += t.ms; timers.delete(id); t.fn(); await flush(); },
    tick(seconds = 1) {
      for (let i = 0; i < seconds; i += 1) {
        clock.now += 1000;
        for (const t of timers.values()) if (t.every && t.ms === 1000) t.fn();
      }
    },
  };
}
const preparing = (percent, extra = {}) => ({ step: 'preparing', state: 'preparing', version: 1,
  progress: { stage: percent < 10 ? 1 : 3, percent, minutesLeft: null }, ...extra });

// ------------------------------------------------------------------ alive.js on its own
test('the facts line never shows a negative or broken time', () => {
  const H = A();
  const now = 1_800_000_000_000;
  for (const d of [-5000, -1, 0, 1, 999, 4999, 5000, 59_999, 60_000, 3_600_000, 3_661_000, NaN, Infinity]) {
    for (const stored of [true, false]) {
      const line = H.facts({ now, lastAt: now - d, nextAt: now + d, startedAt: now - d, stored });
      assert.doesNotMatch(line, /NaN|Infinity|undefined|-\d|in 0 seconds/, `${d}: ${line}`);
    }
  }
  assert.equal(H.facts({ now, lastAt: now - 2000, nextAt: now + 35_000, startedAt: now - 6 * 60_000, stored: true }),
    'Last checked just now · Next check in 35 seconds · Started 6 minutes ago');
  assert.equal(H.facts({ now, lastAt: now - 25_000, nextAt: now + 35_000, startedAt: now - 6 * 60_000, stored: false }),
    'Last checked 25 seconds ago · Next check in 35 seconds · Watching for 6 minutes');
  // while a check is on its way (or its time has come) it says so, never "in 1 second" for 12 seconds
  assert.match(H.facts({ now, lastAt: now - 15_000, nextAt: now - 3000, startedAt: now - 60_000, stored: true }), /Checking now/);
  assert.match(H.facts({ now, lastAt: 0, nextAt: 0, startedAt: now, stored: true }), /^Checking now/);
  for (const s of [-5, NaN, Infinity, -Infinity, 'x', undefined]) {
    assert.doesNotMatch(H.span(s) + ' ' + H.ago(s), /NaN|Infinity|undefined|-\d/, String(s));
  }
  assert.equal(H.span(1), '1 second');
  assert.equal(H.span(61), '1 minute');
  assert.equal(H.span(3 * 3600 + 60), '3 hours 1 minute');
});

test('two failed checks in a row say the service cannot be reached; one good answer clears it', () => {
  const H = A();
  let m = H.note(null, { ok: true, now: 1000, doc: preparing(1) });
  assert.equal(H.kind(m, 1000), '');
  m = H.note(m, { ok: false, now: 2000 });
  assert.equal(H.kind(m, 2000), '', 'one miss is not news');
  m = H.note(m, { ok: false, now: 3000 });
  assert.equal(H.kind(m, 3000), 'unreachable');
  assert.equal(H.SAY.unreachable, 'We can’t reach our service right now. Trying again.');
  m = H.note(m, { ok: true, now: 4000, doc: preparing(1) });
  assert.equal(H.kind(m, 4000), '');
});

test('"taking a little longer" only after 15 minutes of the same state and percent while preparing', () => {
  const H = A(), MIN = 60_000;
  let m = H.note(null, { ok: true, now: 0, doc: preparing(40) });
  m = H.note(m, { ok: true, now: 15 * MIN, doc: preparing(40) });
  assert.equal(H.kind(m, 15 * MIN), '', 'exactly 15 minutes is not over 15');
  m = H.note(m, { ok: true, now: 16 * MIN, doc: preparing(40) });
  assert.equal(H.kind(m, 16 * MIN), 'slow');
  assert.equal(H.SAY.slow, 'Taking a little longer than usual. Your request is safe.');
  m = H.note(m, { ok: true, now: 17 * MIN, doc: preparing(41) });
  assert.equal(H.kind(m, 17 * MIN), '', 'a moving percent clears it');
  // known-bad: waiting for the person's own theme choice is not slow work; a person checking is not "preparing"
  let w = H.note(null, { ok: true, now: 0, doc: preparing(30, { theme: { state: 'ready', canPick: true } }) });
  w = H.note(w, { ok: true, now: 40 * MIN, doc: preparing(30, { theme: { state: 'ready', canPick: true } }) });
  assert.equal(H.kind(w, 40 * MIN), '');
  const queued = { state: 'preparing', progress: { stage: 1, percent: 2 }, queue: { ahead: 3 } };
  let q = H.note(null, { ok: true, now: 0, doc: queued });
  q = H.note(q, { ok: true, now: 40 * MIN, doc: queued });
  assert.equal(H.kind(q, 40 * MIN), '', 'a long line of homes ahead is not slow work');
  let c = H.note(null, { ok: true, now: 0, doc: { state: 'checking', progress: { stage: 5, percent: 99 } } });
  assert.equal(H.kind(c, 60 * MIN), '');
});

test('checks every 15 s for the first 5 minutes and right after a change, else once a minute', () => {
  const H = A(), MIN = 60_000;
  assert.equal(H.delay(4 * MIN, 0, 0), 15000);
  assert.equal(H.delay(6 * MIN, 0, 0), 60000);
  assert.equal(H.delay(20 * MIN, 0, 19 * MIN), 15000, 'the answer changed a minute ago');
  assert.equal(H.delay(20 * MIN, 0, 17 * MIN), 60000);
});

test('the working line shows only while work goes on; it waits quietly on the theme choice', () => {
  const H = A();
  assert.equal(H.mode({ state: 'received', progress: { stage: 1, percent: 1 } }), 'working');
  assert.equal(H.mode(preparing(55, { theme: { chosen: 2 } })), 'working');
  assert.equal(H.mode({ state: 'checking', progress: { stage: 5, percent: 99 } }), 'working');
  assert.equal(H.mode(preparing(30, { theme: { state: 'ready', canPick: true } })), 'waiting');
  // in line behind other homes ("Waiting for your turn"): nothing moves either
  assert.equal(H.mode({ state: 'preparing', progress: { stage: 1, percent: 2 }, queue: { ahead: 2 } }), 'waiting');
  assert.equal(H.mode({ state: 'preparing', progress: { stage: 1, percent: 2 }, queue: { ahead: 0 } }), 'working');
  for (const doc of [{ state: 'ready' }, { state: 'resubmit', progress: { stage: 1, percent: 1 } },
    { state: 'waitlist' }, { state: 'duplicate' }]) {
    assert.equal(H.mode(doc), '', JSON.stringify(doc));
  }
  assert.equal(H.mode({ state: 'designer' }), 'waiting', 'the team holds it: facts only');
  // a designer prepares it (checking, no progress block): the page still shows it is alive (facts), nothing moves
  assert.equal(H.mode({ state: 'checking', words: 'A designer is preparing this design for you.' }), 'waiting');
  // the working words turn; while a person checks, the line only says so (it never contradicts "The work is done.")
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => H.word(i, 'preparing')),
    ['Working on your home', 'Designing', 'Arranging', 'Refining', 'Checking details', 'Working on your home']);
  assert.deepEqual([0, 1, 2].map((i) => H.word(i, 'checking')), ['Checking details', 'Checking details', 'Checking details']);
});

test('"Started" is remembered per plan; without storage the page says "Watching for"', () => {
  const H = A(), mem = {};
  const store = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
  assert.deepEqual({ ...H.startOf(PLAN, 5000, store) }, { at: 5000, stored: true });
  assert.deepEqual({ ...H.startOf(PLAN, 9000, store) }, { at: 5000, stored: true }, 'the first visit is kept');
  assert.deepEqual({ ...H.startOf('fedcba9876543210', 9000, store) }, { at: 9000, stored: true }, 'per plan');
  mem['hnm_started_' + PLAN] = '99999999';
  assert.deepEqual({ ...H.startOf(PLAN, 9000, store) }, { at: 9000, stored: true }, 'a time in the future is not believed');
  const blocked = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.deepEqual({ ...H.startOf(PLAN, 9000, blocked) }, { at: 9000, stored: false });
  assert.deepEqual({ ...H.startOf(PLAN, 9000, null) }, { at: 9000, stored: false });
  assert.match(H.facts({ now: 9000 + 6 * 60_000, lastAt: 0, nextAt: 0, startedAt: 9000, stored: false }), /Watching for 6 minutes/);
});

test('a screen reader hears a message only when its kind changes', () => {
  const H = A();
  assert.equal(H.announce('', ''), null);
  assert.equal(H.announce('unreachable', 'unreachable'), null);
  assert.equal(H.announce('', 'unreachable'), H.SAY.unreachable);
  assert.equal(H.announce('unreachable', ''), '');
});

// ------------------------------------------------------------------ the real page script, end to end
test('the page: alive at 1%, cannot-reach after two misses, back on the next good answer, quiet once ready', async () => {
  const pg = page();
  assert.equal(pg.calls.length, 1, 'it checks at once');
  assert.match(pg.calls[0].url, /^https:\/\/pages\.example\/p\/0123456789abcdef\/status\.json$/);
  await pg.answer({ step: 'received', state: 'received', version: 1, progress: { stage: 1, percent: 1, minutesLeft: null } });
  const alive = pg.els('alive'), say = pg.els('aSay'), track = pg.els('pTrack'), facts = pg.els('aFacts');
  assert.equal(alive.hidden, false, 'the working line shows at 1%');
  assert.ok(track.classList.contains('is-working'), 'the light moves along the bar');
  assert.equal(say.hidden, true);
  assert.equal(pg.pollDelay(), 15000, 'the first minutes are checked every 15 s');
  pg.tick(3);
  assert.match(facts.textContent, /^Last checked just now · Next check in 12 seconds · Started just now$/);
  // the working word changes every few seconds
  const word0 = pg.els('aWord').textContent;
  pg.tick(5);
  assert.notEqual(pg.els('aWord').textContent, word0);

  await pg.nextPoll(); await pg.fail();
  assert.equal(say.hidden, true, 'one miss is not news');
  await pg.nextPoll(); await pg.fail();
  pg.tick(1);
  assert.equal(say.hidden, false);
  assert.equal(say.textContent, 'We can’t reach our service right now. Trying again.');
  assert.ok(alive.classList.contains('alive--paused'), 'the animation pauses');
  assert.match(facts.textContent, /^Last checked \d+ seconds ago/, '"Last checked" is the last answer, not the last miss');
  assert.ok(!track.classList.contains('is-working'));
  const writes = say.writes;
  pg.tick(10);
  assert.equal(say.writes, writes, 'the message is not re-announced every second');

  await pg.nextPoll(); await pg.answer({ step: 'received', state: 'received', version: 1, progress: { stage: 1, percent: 2 } });
  assert.equal(say.hidden, true, 'a good answer clears it');
  assert.ok(!alive.classList.contains('alive--paused'));
  assert.ok(track.classList.contains('is-working'));

  // waiting on the theme choice: the facts stay, nothing moves
  await pg.nextPoll(); await pg.answer(preparing(30, { theme: { state: 'ready', canPick: true, options: [] } }));
  assert.equal(alive.hidden, false);
  assert.ok(alive.classList.contains('alive--waiting'));
  assert.ok(!track.classList.contains('is-working'));

  await pg.nextPoll(); await pg.answer({ step: 'ready', state: 'ready', version: 1 });
  pg.tick(1);
  assert.equal(alive.hidden, true, 'ready: no working line');
  assert.ok(!track.classList.contains('is-working'));
  assert.equal(pg.pollDelay(), 0, 'ready: no more checks');
  assert.equal(pg.calls.length, 6);
});

test('the page slows to once a minute after 5 quiet minutes, says "a little longer" after 15, pauses while hidden', async () => {
  const pg = page({ storage: 'blocked' });
  await pg.answer(preparing(40));
  for (let i = 0; i < 25 && pg.clock.now - 1_800_000_000_000 < 5 * 60_000 + 15_000; i += 1) { await pg.nextPoll(); await pg.answer(preparing(40)); }
  assert.equal(pg.pollDelay(), 60000, 'nothing changed for over 5 minutes: once a minute');
  pg.tick(1);
  assert.match(pg.els('aFacts').textContent, /Watching for \d+ minutes?$/, 'no storage: counted from this page load');
  while (pg.clock.now - 1_800_000_000_000 < 16 * 60_000) { await pg.nextPoll(); await pg.answer(preparing(40)); }
  pg.tick(1);
  assert.equal(pg.els('aSay').textContent, 'Taking a little longer than usual. Your request is safe.');
  await pg.nextPoll(); await pg.answer(preparing(41));
  pg.tick(1);
  assert.equal(pg.els('aSay').hidden, true);
  assert.equal(pg.pollDelay(), 15000, 'it just changed: every 15 s again');
  // hidden tab: no check is waiting; back on the page: one check at once
  const before = pg.calls.length;
  pg.sb.document.hidden = true; pg.docListeners.visibilitychange();
  assert.equal(pg.pollDelay(), 0);
  pg.tick(1);
  assert.doesNotMatch(pg.els('aFacts').textContent, /Next check/);
  pg.sb.document.hidden = false; pg.docListeners.visibilitychange();
  assert.equal(pg.calls.length, before + 1);
  // an answer that lands while the tab is hidden does not start the next check
  pg.sb.document.hidden = true; pg.docListeners.visibilitychange();
  await pg.answer(preparing(42));
  assert.equal(pg.pollDelay(), 0, 'hidden: no check is waiting');
});

test('with motion switched off the working word stays still; the facts still update', async () => {
  const pg = page({ reduce: true });
  await pg.answer(preparing(5));
  const w = pg.els('aWord').textContent;
  pg.tick(12);
  assert.equal(pg.els('aWord').textContent, w);
  assert.match(pg.els('aFacts').textContent, /Last checked 12 seconds ago · Next check in 3 seconds/);
});

test('repeated answers do not rewrite the bar or the rows (no screen-reader noise every 15 s)', async () => {
  const pg = page();
  await pg.answer(preparing(40, { theme: { chosen: 2 } }));
  const step = pg.els('pStep'), row = pg.rows[2].state, before = [step.writes, row.writes];
  await pg.nextPoll(); await pg.answer(preparing(40, { theme: { chosen: 2 } }));
  assert.deepEqual([step.writes, row.writes], before);
});

// ------------------------------------------------------------------ words: never a step of the work
function customerWords() {
  const { step, view, themeWords } = P();
  const out = [];
  const docs = [];
  for (const state of ['received', 'preparing', 'checking', 'ready', 'designer', 'resubmit', 'waitlist']) {
    for (const stage of [1, 2, 3, 4, 5]) {
      for (const theme of [undefined, { state: 'generating', canPick: false }, { state: 'ready', canPick: true },
        { state: 'chosen', chosen: 2 }]) {
        for (const queue of [undefined, { ahead: 2 }]) docs.push({ state, progress: { stage, percent: stage * 15, minutesLeft: 3 }, theme, queue });
      }
    }
  }
  for (const d of docs) {
    const v = view(d); out.push(step(d), v.step, v.left);
    const w = themeWords(d); if (w) out.push(w.head, w.hint || '');
  }
  const H = A();
  out.push(...H.WORDS, ...Object.values(H.SAY));
  return out;
}
function pageWords(html) {
  const inline = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  // the strings the script writes for the customer: quoted sentences (a capital letter and a space)
  const said = (inline.match(/'([A-Z][^'\n]* [^'\n]*)'/g) || []).map((s) => s.slice(1, -1));
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
  return [...said, visible];
}
const offenders = (list) => list.filter((s) => BANNED.test(s));

test('nothing the customer reads names a step of the work', () => {
  assert.deepEqual(offenders(customerWords()), []);
  assert.deepEqual(offenders(pageWords(read('journey/preparing.html'))), []);
  // the five rows read the neutral way
  const rows = [...read('journey/preparing.html').matchAll(/<li(?: class="now")?>([^<]+) <span class="state">/g)].map((m) => m[1]);
  assert.deepEqual(rows, ['Plan received', 'Understanding your home', 'Designing your rooms', 'Preparing your pictures', 'Checked by our designer']);
  // known-bad: the old words are caught
  const old = read('journey/preparing.html').replace('Understanding your home', 'Reading your floor plan')
    .replace("'Being prepared...'", "'Being laid out...'");
  assert.equal(offenders(pageWords(old)).length, 2);
  assert.ok(BANNED.test('Placing cameras in your rooms') && BANNED.test('Building your 3D model') && BANNED.test('Making renders'));
});

// ------------------------------------------------------------------ motion only for people who allow it
function outsideNoPreference(css) {
  // every animation lives inside @media (prefers-reduced-motion: no-preference) { ... }
  const blocks = [];
  const re = /@media \(prefers-reduced-motion: no-preference\) \{/g;
  let m;
  while ((m = re.exec(css))) {
    let depth = 1, i = re.lastIndex;
    for (; i < css.length && depth; i += 1) { if (css[i] === '{') depth += 1; else if (css[i] === '}') depth -= 1; }
    blocks.push([m.index, i]);
  }
  const bad = [];
  for (const a of css.matchAll(/(?:^|[;{\s])(animation(?:-name)?\s*:|@keyframes\b)/g)) {
    if (!blocks.some(([s, e]) => a.index >= s && a.index < e)) bad.push(css.slice(a.index, a.index + 60));
  }
  return bad;
}

test('reduced motion: no animation at all; the fill line is unchanged; tokens only', () => {
  const css = read('journey/journey.css');
  assert.deepEqual(outsideNoPreference(css), []);
  assert.match(css, /\.pbar__track\.is-working::after \{ animation: pbar-sheen/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{ \.pbar__fill \{ transition: width 600ms ease-out; \} \}/);
  const block = css.slice(css.indexOf('/* it is alive'), css.indexOf('@keyframes alive-dot') + 200);
  assert.doesNotMatch(block, /#[0-9a-f]{3,6}\b|rgba?\(|hsla?\(|font-family/i, 'no new colours or fonts');
  // known-bad: an animation outside the media block is caught
  assert.equal(outsideNoPreference(css + '\n.alive__mark span { animation: alive-dot 1s infinite; }\n').length, 1);
});

test('still two kinds of request, both to the customer\'s own page; alive.js talks to no server; it is public', () => {
  const page = read('journey/preparing.html');
  assert.equal((page.match(/\bfetch\(/g) || []).length, 2);
  assert.equal((page.match(/fetch\(MINE \+ /g) || []).length, 2);
  assert.match(page, /var POLL_MS = 60000;/);
  assert.match(page, /var POLL_FAST_MS = 15000;/);
  assert.match(page, /var POLL_DESIGNER_MS = 300000;/);
  assert.match(page, /<script src="alive\.js"><\/script>/);
  assert.doesNotMatch(read('journey/alive.js'), /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:/);
  assert.ok(read('deploy/public-pages.txt').split(/\r?\n/).includes('journey/alive.js'));
  assert.doesNotMatch(page, /<style>/);
});

// ------------------------------------------------------------------ 1 Dec 2026: a person has it (designer) and 'checking'
test('designer: a person has it, so no engine row stays on a stale step; it keeps a slow check and turns ready', async () => {
  const pg = page();
  await pg.answer(preparing(40));
  assert.equal(pg.els('steps').hidden, false);
  await pg.nextPoll(); await pg.answer({ step: 'designer', state: 'designer', version: 1 });
  assert.equal(pg.els('steps').hidden, true, 'the five rows are hidden');
  assert.equal(pg.els('pbar').hidden, true, 'no bar and no made-up number');
  assert.equal(pg.els('h1').textContent, 'A designer is looking at your plan.');
  assert.match(pg.els('liveWords').textContent, /designer/i);
  assert.equal(pg.els('waitNote').hidden, true);
  assert.equal(pg.pollDelay(), 300000, 'the team may resume it: one check every 5 minutes');
  assert.equal(pg.els('alive').hidden, false);
  assert.equal(pg.els('alive').classList.contains('alive--waiting'), true, 'facts only, nothing moves');
  pg.tick(30);
  assert.match(pg.els('aFacts').textContent, /Last checked 30 seconds ago · Next check in 4 minutes?/);
  for (const t of [pg.els('h1').textContent, pg.els('liveWords').textContent]) assert.doesNotMatch(t, BANNED);
  // still designer after 5 minutes: same slow check; then the team publishes it
  await pg.nextPoll(); await pg.answer({ step: 'designer', state: 'designer', version: 1 });
  assert.equal(pg.pollDelay(), 300000);
  await pg.nextPoll(); await pg.answer({ step: 'ready', state: 'ready', version: 1 });
  assert.equal(pg.els('steps').hidden, false);
  assert.equal(pg.els('h1').textContent, 'Your design is ready.');
  assert.equal(pg.els('readyBar').hidden, false);
  assert.equal(pg.pollDelay(), 0, 'ready is final');
});

test('resubmit: the same, with the service words', async () => {
  const pg = page();
  await pg.answer({ step: 'designer', state: 'resubmit', version: 1, customerReason: 'blurry', words: 'Please upload a sharp copy.' });
  assert.equal(pg.els('steps').hidden, true);
  assert.equal(pg.els('liveWords').textContent, 'Please upload a sharp copy.');
  assert.equal(pg.pollDelay(), 0, 'resubmit is final: the customer uploads again');
});

test('checking with no progress block: a designer prepares it; the page keeps looking and shows it is alive', async () => {
  const pg = page();
  await pg.answer({ step: 'preparing', state: 'checking', version: 1, words: 'A designer is preparing this design for you.' });
  assert.equal(pg.els('steps').hidden, true);
  assert.equal(pg.els('pbar').hidden, true);
  assert.equal(pg.els('h1').textContent, 'A designer is preparing your design.');
  assert.equal(pg.els('liveWords').textContent, 'A designer is preparing this design for you.');
  assert.equal(pg.pollDelay(), 15000, 'it keeps looking: the design will turn ready');
  assert.equal(pg.els('alive').hidden, false);
  assert.equal(pg.els('alive').classList.contains('alive--waiting'), true, 'facts only, no working line');
  pg.tick(5);
  assert.match(pg.els('aFacts').textContent, /Last checked 5 seconds ago/);
  // and it turns ready afterwards
  await pg.nextPoll(); await pg.answer({ step: 'ready', state: 'ready', version: 1 });
  assert.equal(pg.els('steps').hidden, false);
  assert.equal(pg.els('h1').textContent, 'Your design is ready.');
});

test('checking with a progress block (a picked theme waits for approval): "Being checked by our team", at any stage', async () => {
  const v = (d) => P().view(d);
  for (const stage of [2, 3, 4, 5]) assert.equal(v({ state: 'checking', progress: { stage, percent: 60 } }).step, 'Being checked by our team');
  assert.equal(v({ state: 'checking', progress: { stage: 3, percent: 60 } }).left, '', 'no "work is done" before the pictures');
  const pg = page();
  await pg.answer({ step: 'preparing', state: 'checking', version: 1, progress: { stage: 3, percent: 60, minutesLeft: null } });
  assert.equal(pg.els('pStep').textContent, 'Being checked by our team');
  assert.equal(pg.els('pPct').textContent, '60%');
  assert.equal(pg.els('steps').hidden, false);
  assert.equal(pg.rows[4].className, 'now', 'a person row, not a stale engine row');
});
