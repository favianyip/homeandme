// The enquiry service is moving to a new address. While the site and the service change over, one of them may still
// use the other address: a finished design and the theme drawings must show either way, and always load from the
// address in journey/config.js. Another customer's page, or another path, is still refused.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const PLAN = '0123456789abcdef';
const OLD = 'https://old.example/hnm/p/', NEW = 'https://new.example/hnm/p/';

function el(tag) {
  return {
    tag, hidden: true, className: '', textContent: '', href: '', src: '', style: {}, attrs: {}, children: [], disabled: false,
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    appendChild(k) { this.children.push(k); return k; }, addEventListener() {}, querySelector() { return null; },
  };
}
async function open(page, pages, answers) {
  const els = {}, made = [], urls = [];
  const sb = {
    Date, AbortController, URL, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    fetch: async (url) => {
      urls.push(url);
      const body = answers[url.split('/').pop()];
      return { ok: !!body, status: body ? 200 : 404, json: async () => body };
    },
    location: { search: '?plan=' + PLAN }, history: { replaceState() {} }, matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem() {} },
    HNM_PAGES: pages, HNM_FLOW: { mountRail() {}, load: () => ({}) }, HNM_JOURNEY: { styleById: () => ({ name: 'Muji' }) },
    document: {
      hidden: false, getElementById: (id) => (els[id] = els[id] || el(id)), querySelectorAll: () => [],
      createElement: (tag) => { const e = el(tag); made.push(e); return e; }, createTextNode: (t) => t, addEventListener() {},
    },
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(read('journey/progress.js'), sb);
  vm.runInContext(read('journey/alive.js'), sb);
  vm.runInContext(read(`journey/${page}`).match(/<script>\n([\s\S]*?)<\/script>/)[1], sb);
  for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r));
  return { els, made, urls };
}
const result = (pages, link) => open('result.html', pages, { 'status.json': { state: 'ready', link }, 'result.json': { photos: [] } });
const drawing = async (pages, picture) => (await open('preparing.html', pages, { 'status.json': {
  state: 'preparing', progress: { stage: 2, percent: 30 },
  theme: { canPick: true, state: 'ready', options: [{ theme: 1, state: 'ready', picture }] },
} })).made.filter((e) => e.tag === 'img').map((e) => e.src);

test('a finished design shows whichever of its addresses the service answers with', async () => {
  for (const [site, service] of [[OLD, OLD], [OLD, NEW], [NEW, OLD], [NEW, NEW]]) {
    const { els, urls } = await result(site, service + PLAN + '/');
    assert.equal(els.readyHead.textContent, 'Your Muji home is ready.', `${site} ${service}`);
    assert.equal(els.pageBtn.href, site + PLAN + '/', 'the button uses the site\'s own service address');
    assert.ok(urls.every((u) => u.startsWith(site)));
  }
});

test('another customer\'s page or another path is never shown as this customer\'s design', async () => {
  for (const link of [NEW + 'fedcba9876543210/', NEW + PLAN, NEW + PLAN + '/x', 'https://new.example/other/' + PLAN + '/',
    'http://new.example/hnm/p/' + PLAN + '/', 'javascript:alert(1)', 'https://evil.example/?/hnm/p/' + PLAN + '/', '', null, 42]) {
    const { els } = await result(NEW, link);
    assert.equal(els.readyHead.textContent, 'Your design is not ready yet.', String(link));
    assert.equal(els.pageBtn, undefined);
  }
});

test('the theme drawings load from the site\'s own service address, whichever one the service names', async () => {
  for (const [site, service] of [[OLD, OLD], [OLD, NEW], [NEW, OLD], [NEW, NEW]]) {
    assert.deepEqual(await drawing(site, service + PLAN + '/themes/1.png?v=2'), [site + PLAN + '/themes/1.png?v=2']);
  }
  for (const bad of [NEW + 'fedcba9876543210/themes/1.png', NEW + PLAN + '/1.png', 'http://new.example/hnm/p/' + PLAN + '/themes/1.png', 'data:image/png;base64,AA', 7]) {
    assert.deepEqual(await drawing(NEW, bad), [], String(bad));
  }
});
