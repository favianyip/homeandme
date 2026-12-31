import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const manifest = new Set(
  read('deploy/public-pages.txt')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#')),
);

test('public artifact includes crawl controls and a canonical sitemap', () => {
  assert.ok(manifest.has('robots.txt'));
  assert.ok(manifest.has('sitemap.xml'));
  const robots = read('robots.txt');
  const sitemap = read('sitemap.xml');
  assert.match(robots, /^User-agent: \*$/m);
  assert.match(robots, /^Allow: \/$/m);
  assert.match(robots, /^Sitemap: https:\/\/homeandme\.sg\/sitemap\.xml$/m);
  for (const url of [
    'https://homeandme.sg/',
    'https://homeandme.sg/journey/upload.html',
    'https://homeandme.sg/ContactUs.dc.html',
    'https://homeandme.sg/Legal.dc.html',
  ]) assert.match(sitemap, new RegExp(`<loc>${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</loc>`));
  // 20 Nov 2026: a page that is off the public list is off the sitemap too
  for (const loc of sitemap.matchAll(/<loc>https:\/\/homeandme\.sg\/([^<]*)<\/loc>/g)) {
    const path = decodeURIComponent(loc[1]) || 'index.html';
    assert.ok(manifest.has(path), `${path} is in the sitemap but not public`);
  }
});

test('legal copy matches the enquiry-only service and current cookie behavior', () => {
  const legal = read('Legal.dc.html');
  assert.doesNotMatch(legal, /checkout|live, itemised estimates|payments released by milestone/i);
  assert.doesNotMatch(legal, /we use[^.]*analytics cookies/i);
  assert.match(legal, /why we collect/i);
  assert.match(legal, /retention/i);
  assert.match(legal, /withdraw consent/i);
  assert.match(legal, /data protection contact/i);
});

test('legal copy says where an enquiry and its floor plan are stored', () => {
  const legal = read('Legal.dc.html');
  assert.match(legal, /delivered to Home &amp; Me’s own lead system, which stores it — including any floor plan you upload — securely and alerts our team by WhatsApp and email/);
  assert.doesNotMatch(legal, /visible for you to review before you press send/i);
});

test('the front door is the home page itself, with one canonical address', () => {
  const index = read('index.html');
  assert.match(index, /<meta name="google-site-verification" content="[^"]+">/);
  assert.match(index, /<link rel="canonical" href="https:\/\/homeandme\.sg\/">/);
  assert.doesNotMatch(index, /http-equiv="refresh"|location\.replace/);
  assert.match(index, /<h1[^>]*>Renovation without the middlemen\.<\/h1>/);
});
