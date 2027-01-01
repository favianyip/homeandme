import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const guidePaths = [
  'guides/how-to-read-hdb-floor-plan.html',
  'guides/floor-plan-concept-visualisation.html',
  'guides/hdb-bto-layout-planning.html',
  'guides/hdb-resale-layout-planning.html',
  'guides/concept-visualisation-limitations.html',
];

const read = (path) => readFile(new URL(path, root), 'utf8');

test('renovation guides are discoverable and publication-ready', async () => {
  const [home, manifest, sitemap, ...pages] = await Promise.all([
    read('index.html'),
    read('deploy/public-pages.txt'),
    read('sitemap.xml'),
    ...guidePaths.map(read),
  ]);

  for (let index = 0; index < guidePaths.length; index += 1) {
    const path = guidePaths[index];
    const page = pages[index];
    assert.ok(home.includes(`href="${path}"`), `the home page links to ${path}`);
    assert.match(page, /<link rel="stylesheet" href="\.\.\/assets\/site\/guide\.css">/, `${path} uses the current site style`);
    assert.doesNotMatch(page, /<x-dc>|support\.js|S\$\s?\d/, `${path} carries the old page shell or a price`);
    // instant designs are not checked by a person, so the check is promised only for a design request
    assert.doesNotMatch(page, /checks every design/i, path);
    assert.doesNotMatch(page, /pick (?:your )?rooms and trades|choose (?:your )?rooms and trades/i, `${path} describes the retired enquiry form`);
    assert.match(manifest, new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'), path);
    assert.match(sitemap, new RegExp(`https://homeandme\\.sg/${path.replace(/ /g, '%20').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), path);
    assert.match(page, /<html lang="en">/i, path);
    assert.match(page, /<title>[^<]+<\/title>/i, path);
    assert.match(page, /<meta name="description" content="[^"]+">/i, path);
    assert.match(page, /<link rel="canonical" href="https:\/\/homeandme\.sg\/[^"]+">/i, path);
    assert.match(page, /<h1\b/i, path);
    assert.doesNotMatch(page, /\[[^\]]+\]\([^)]+\)/, `${path} contains visible Markdown instead of a link`);
    assert.doesNotMatch(page, /<p>\s*---\s*<\/p>/i, `${path} contains a draft separator`);
    assert.doesNotMatch(page, /SERVICE STATUS · LIVE|exactly how our journey works|The five-station order we work in/i, `${path} overstates the live service`);
  }
});

test('every guide links to the other four, and its section links land', async () => {
  for (const path of guidePaths) {
    const page = await read(path);
    for (const other of guidePaths) assert.ok(page.includes(`href="${other.slice('guides/'.length)}"`), `${path} links to ${other}`);
    for (const [, id] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(page.includes(`id="${id}"`), `${path}#${id}`);
  }
});

test('concept guides describe 3D as the live request page does, and keep its limits explicit', async () => {
  const pages = await Promise.all([
    read('guides/floor-plan-concept-visualisation.html'),
    read('guides/concept-visualisation-limitations.html'),
  ]);
  assert.match(await read('journey/check.html'), /We read your floor plan and build your flat in 3D\./);
  for (const page of pages) {
    assert.match(page, /When you send a request, we read your floor plan and build your flat in 3D, and a designer checks the design/);
    assert.doesNotMatch(page, /still in development|3D is live today/i);
    assert.match(page, /not a measured record of your flat|not a claim that a 3D concept is an exact or measured model/);
    assert.match(page, /not a construction document/);
  }
});
