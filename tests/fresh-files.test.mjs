// Right after an update a browser can hold old files beside new ones: all files are fetched anew and the page is loaded again, once; then the customer is told.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('../journey/fresh.js', import.meta.url), 'utf8'), page = readFileSync(new URL('../journey/instant.html', import.meta.url), 'utf8');
function visit(kept) {
  const asked = [], on = {}, box = { hidden: true, textContent: '' }; let loads = 0; const files = { 'app.js': "import { a } from './a.js';", 'reader.js': "import { a } from './a.js'; export { b } from './b.js';", 'a.js': '', 'b.js': "const c = () => import('./c.js');", 'c.js': '' };
  const window = { addEventListener: (n, f) => { on[n] = f; } }, sessionStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; }, removeItem: (k) => { delete kept[k]; } };
  vm.runInNewContext(code, { window, sessionStorage, URL, Promise, document: { getElementById: () => box }, location: { href: 'https://x.test/journey/instant.html', reload: () => { loads++; } }, fetch: async (url, how) => { asked.push([url.split('/instant/')[1], how.cache]); return { ok: true, text: async () => files[url.split('/instant/')[1]] }; } });
  return { window, on, box, asked, loads: () => loads };
}

test('a page that does not start fetches every file anew and loads once more; then it tells the customer', async () => {
  const kept = {}, first = visit(kept); first.on.error({ target: first.window }); await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(first.asked.map(([f]) => f).sort(), ['a.js', 'app.js', 'b.js', 'c.js', 'reader.js']); assert.ok(first.asked.every(([, how]) => how === 'reload')); assert.equal(first.loads(), 1); assert.equal(first.box.hidden, true);
  const second = visit(kept); second.on.error({ target: second.window }); await new Promise((r) => setTimeout(r, 20)); assert.deepEqual([second.loads(), second.asked.length, second.box.hidden], [0, 0, false]);
  const good = visit(kept); good.window.HNM_FRESH.started(); good.window.HNM_FRESH.works(); assert.deepEqual(kept, {}); good.on.error({ target: good.window }); assert.equal(good.loads(), 0);   // later faults are not about old files
});

test('the page has this before the files it watches', () => { assert.ok(page.indexOf('fresh.js') > 0 && page.indexOf('fresh.js') < page.indexOf('instant/app.js')); });
