// Home & Me instant design: pictures of plan pages as one small PDF, so that a photo or a large brochure can go with the request.

/** images: [{ jpeg: Uint8Array, w, h }], one per page. */
export function picturePdf(images) {
  const text = new TextEncoder(), parts = [], starts = []; let at = 0; const put = (v) => { const b = typeof v === 'string' ? text.encode(v) : v; parts.push(b); at += b.length; };
  const object = (n, head, data) => { starts[n] = at; put(`${n} 0 obj\n${head}\n`); if (data) { put('stream\n'); put(data); put('\nendstream\n'); } put('endobj\n'); };
  put('%PDF-1.4\n'); object(1, '<< /Type /Catalog /Pages 2 0 R >>'); object(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  images.forEach(({ jpeg, w, h }, i) => {
    const n = 3 + i * 3, k = 842 / Math.max(w, h), W = (w * k).toFixed(1), H = (h * k).toFixed(1), draw = text.encode(`q ${W} 0 0 ${H} 0 0 cm /P Do Q`);   // as long as A4
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /P ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    object(n + 1, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
    object(n + 2, `<< /Length ${draw.length} >>`, draw);
  });
  const table = at, count = starts.length; put(`xref\n0 ${count}\n0000000000 65535 f \n` + starts.slice(1).map((s) => String(s).padStart(10, '0') + ' 00000 n \n').join('') + `trailer << /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  const all = new Uint8Array(at); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return all;
}

/** The pages of a plan as a PDF file of a size that can be sent. */
export async function smallPdf(pages, name) {
  const images = [], long = pages.length > 6 ? 1500 : 2200; for (const p of pages) { const c = await p.draw([0, 0, p.w, p.h], long), blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.82)); images.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height }); }
  return new File([picturePdf(images)], name.replace(/\.[a-z0-9]+$/i, '') + '.pdf', { type: 'application/pdf' });
}
