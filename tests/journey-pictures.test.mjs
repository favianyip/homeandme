import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(read('journey/products.js'), sandbox);
const { STYLES, themesFor } = sandbox.window.HNM_JOURNEY;

// Compare each name as stored on disk, even on case-insensitive file systems.
const directories = new Map();
function pictureProblem(path) {
  let current = fileURLToPath(root);
  const parts = path.split('/');
  for (const [i, name] of parts.entries()) {
    if (!directories.has(current)) {
      const entries = readdirSync(current, { withFileTypes: true });
      directories.set(current, new Map(entries.map((entry) => [entry.name, entry])));
    }
    const entry = directories.get(current).get(name);
    if (!entry) return `Missing or wrong case: ${path}`;
    if (i < parts.length - 1 && !entry.isDirectory()) return `Invalid directory: ${path}`;
    current = join(current, name);
  }
  const file = statSync(current);
  if (!file.isFile() || !file.size) return `Empty or not a file: ${path}`;
}

function checkPictures(paths) {
  const problems = paths.map(pictureProblem).filter(Boolean);
  assert.equal(problems.length, 0, problems.join('\n'));
}

test('every room picture exists with the exact letter case and is not empty', () => {
  checkPictures(STYLES.flatMap((style) => style.rooms.map((room) => room.src)));
});

test('every theme picture for every design is a nonempty file with the exact letter case', () => {
  const paths = [];
  for (const style of STYLES) {
    for (const theme of themesFor(style.id).items) {
      for (const shot of theme.shots) paths.push(`journey/${shot.src}`);
    }
  }
  checkPictures(paths);
});

test('an unknown design uses the Minimalist themes and marks them as borrowed', () => {
  const fallback = themesFor('unknown-design');
  assert.equal(fallback.own, false);
  const minimalist = themesFor('minimalist');
  assert.deepEqual(fallback.rooms, minimalist.rooms);
  assert.deepEqual(fallback.items, minimalist.items);
});

function checkUnique(values, label) {
  const seen = new Set();
  const repeated = new Set();
  for (const value of values) {
    if (seen.has(value)) repeated.add(value);
    seen.add(value);
  }
  assert.equal(repeated.size, 0, `Repeated ${label}:\n${[...repeated].join('\n')}`);
}

test('each design has a unique style id', () => {
  checkUnique(STYLES.map((style) => style.id), 'style ids');
});

test('no two designs use the same room picture', () => {
  const paths = STYLES.flatMap((style) => [...new Set(style.rooms.map((room) => room.src))]);
  checkUnique(paths, 'room pictures');
});
