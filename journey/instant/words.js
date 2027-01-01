// Home & Me instant design: reads the words on a scan, a photo or a sheet whose letters are drawn as lines. The text reader
// (Tesseract) is part of this site and runs on the device. It is about 6 MB, so it is fetched only for a plan that needs it.
import { readWords } from './lettering.js';

const at = (name) => new URL('./vendor/ocr/' + name, import.meta.url).href; let reader = null;
async function start() {
  const { default: T } = await import('./vendor/ocr/tesseract.esm.min.js');
  return T.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at('').replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' });
}
function picture(gray, w, h) { const c = document.createElement('canvas'), g = (c.width = w, c.height = h, c.getContext('2d')), d = g.createImageData(w, h); for (let i = 0; i < gray.length; i++) { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = gray[i]; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); return c; }

/** Words with their place, [{ t, x, y }]. Nothing when this device cannot run the text reader: the plan is then read without words. */
export async function wordsOn(letters, W, H) {
  try { reader ||= start(); return await readWords(await reader, letters, W, H, picture); } catch (e) { reader = null; return []; }
}
