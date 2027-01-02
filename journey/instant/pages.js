// Home & Me instant design: opens a PDF, JPG or PNG floor plan on the device and hands out its pages as pictures.
const LONG = 1000;

function canvasOf(W, H) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W)); c.height = Math.max(1, Math.round(H)); const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return [c, g]; }

/** A page knows its size (w, h) and can draw any part of itself: draw(box, longest side in pixels). */
export function picturePage(image) { return { image: true, w: image.width, h: image.height, words: async () => [], async draw([x, y, w, h], long = LONG) { const k = long / Math.max(w, h), [c, g] = canvasOf(w * k, h * k); g.imageSmoothingQuality = 'high'; g.drawImage(image, x, y, w, h, 0, 0, c.width, c.height); return c; } }; }
function pdfPage(page) {
  const base = page.getViewport({ scale: 1 });
  return {
    w: base.width, h: base.height,
    async draw([x, y, w, h], long = LONG) { const k = long / Math.max(w, h), [c, g] = canvasOf(w * k, h * k); await page.render({ canvas: null, canvasContext: g, viewport: page.getViewport({ scale: k, offsetX: -x * k, offsetY: -y * k }) }).promise; return c; },
    /** Printed words with their place on the page: "KITCHEN" names a room better than any guess. */
    async words() { const t = await page.getTextContent(); return t.items.filter((i) => i.str && i.str.trim()).map((i) => { const [x, y] = base.convertToViewportPoint(i.transform[4] + i.width / 2, i.transform[5] + i.height / 2); return { t: i.str.trim(), x, y }; }); },
  };
}

/** Open a file. Gives the list of its pages (at most 80). Throws an Error with a code: type, size or broken. */
export async function openPlan(file) {
  const fail = (code) => Object.assign(new Error(code), { code }); if (file.size > 60e6) throw fail('size');
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    try { const pdf = await import('./vendor/pdf.mjs');
    Object.defineProperty(pdf.OutputScale, 'pixelRatio', { get: () => 2 });   // or the same plan is drawn, and read, in another way on another screen
    pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.mjs', import.meta.url).href; const doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false, wasmUrl: new URL('./vendor/wasm/', import.meta.url).href }).promise, list = []; for (let i = 1; i <= Math.min(80, doc.numPages); i++) list.push(pdfPage(await doc.getPage(i))); return list; } catch (e) { throw fail('broken'); }
  }
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) throw fail('type');
  try { return [picturePage(await createImageBitmap(file))]; } catch (e) { throw fail('broken'); }
}
