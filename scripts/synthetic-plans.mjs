#!/usr/bin/env node
// Synthetic HDB plans for testing the plan reader of the instant design page.
//   node scripts/synthetic-plans.mjs score [COUNT] [FIRST] [--words] [--list]   mark the reader on COUNT invented plans
//   node scripts/synthetic-plans.mjs save FOLDER [COUNT] [FIRST]                write plans (PNG) with their answers (JSON)
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { png } from './synthetic/png.mjs';
import { sample, trial } from './synthetic/score.mjs';

if (!isMainThread) parentPort.on('message', ({ n, words }) => parentPort.postMessage(trial(n, words)));
else {
  const flags = process.argv.slice(2).filter((a) => a.startsWith('--')), [job, ...rest] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (job === 'save') {
    const [folder, count = 45, first = 0] = rest; mkdirSync(folder, { recursive: true });
    for (let n = +first; n < +first + +count; n++) { const { flat, style, pic } = sample(n), name = `${folder}/${String(n).padStart(4, '0')}-${flat.type.replace(/ /g, '-')}-${style}`; writeFileSync(name + '.png', png(pic.rgba, pic.W, pic.H)); writeFileSync(name + '.json', JSON.stringify({ id: flat.id, note: flat.note, type: flat.type, style, sqm: flat.sqm, mmPerPx: pic.mmPerPx, origin: pic.origin, rooms: flat.rooms.map(({ id, kind, area, rects }) => ({ id, kind, area, rects })), openings: flat.openings.map(({ a, b, dir, at, from, to, wide }) => ({ a, b, dir, at, from, to, wide })), windows: flat.windows.map(({ room, dir, at, out, from, to }) => ({ room, dir, at, out, from, to })), words: pic.words })); }
    console.log(`${count} plans in ${folder}`);
  } else if (job === 'score') {
    const [count = 180, first = 0] = rest.map(Number), all = []; let next = first;
    await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url)), more = () => (next < first + count ? w.postMessage({ n: next++, words: flags.includes('--words') }) : (w.terminate(), done())); w.on('message', (r) => { all.push(r); more(); }); w.on('error', fail); more(); })));
    const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-').padStart(5), sum = (l, k) => l.reduce((t, r) => t + Number(r[k]), 0);
    const row = (name, l) => console.log(name.padEnd(16), String(l.length).padStart(4), pct(sum(l, 'right'), l.length), pct(sum(l, 'found'), sum(l, 'rooms')), pct(sum(l, 'named'), sum(l, 'rooms')), pct(sum(l, 'doorsFound'), sum(l, 'doors')), pct(sum(l, 'windowsFound'), sum(l, 'windows')), pct(sum(l, 'front'), l.length));
    console.log('                plans right rooms names doors panes entry'); for (const by of ['style', 'type']) for (const v of [...new Set(all.sort((a, b) => a.n - b.n).map((r) => r[by]))]) row(v, all.filter((r) => r[by] === v)); row('all', all);
    const notes = new Map(); for (const r of all) for (const t of new Set(r.notes)) notes.set(t, (notes.get(t) || 0) + 1); console.log('\nmost common faults:'); for (const [t, c] of [...notes].sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log(String(c).padStart(4), t);
    if (flags.includes('--list')) for (const r of all) if (!r.right) console.log(r.n, r.type, r.style, `${r.found}/${r.rooms}`, r.notes.join(', '));
  } else console.log('Use: score [COUNT] [FIRST] [--words] [--list], or save FOLDER [COUNT] [FIRST]');
}
