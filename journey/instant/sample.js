// A made-up flat of about 90 square metres, so anyone can try the page without a floor plan. Not a real home.
const room = (id, kind, ...rects) => ({ id, kind, area: +(rects.reduce((t, q) => t + (q[2] - q[0]) * (q[3] - q[1]), 0) / 1e6).toFixed(2), rects });
const gap = (a, b, dir, at, from, to, wide = false) => ({ a, b, dir, at, from, to, wide });
const pane = (r, dir, at, out, from, to) => ({ room: r, dir, at, out, from, to });

export const sampleFlat = () => ({
  format: 'hnm-flat-v1', ok: true, sample: true, sqm: 90, mmPerPx: 10, origin: [0, 0],
  rooms: [
    room('r1', 'living', [6400, 100, 10300, 6900], [2000, 4300, 6400, 5400], [6400, 6900, 8400, 8900]), room('r2', 'main', [100, 100, 3300, 4200]), room('r3', 'bedroom', [3400, 100, 6300, 4200]),
    room('r4', 'bath', [100, 4300, 1900, 6300]), room('r5', 'bath', [2000, 5500, 3800, 7500]), room('r6', 'kitchen', [3900, 5500, 6300, 8900]), room('r7', 'yard', [2000, 7600, 3800, 8900]), room('r8', 'shelter', [8500, 7000, 10300, 8900]),
  ],
  openings: [gap('r2', 'r1', 'x', 4250, 2250, 3150), gap('r3', 'r1', 'x', 4250, 3600, 4500), gap('r2', 'r4', 'x', 4250, 600, 1400), gap('r5', 'r1', 'x', 5450, 2400, 3200), gap('r6', 'r1', 'x', 5450, 4300, 6100, true), gap('r7', 'r6', 'y', 3850, 7850, 8650), gap('r8', 'r1', 'y', 8450, 7300, 8100), gap('out', 'r1', 'x', 8950, 6900, 7900)],
  windows: [pane('r2', 'x', 100, -1, 600, 2800), pane('r3', 'x', 100, -1, 3900, 5900), pane('r1', 'x', 100, -1, 7000, 9700), pane('r4', 'y', 100, -1, 4900, 5700), pane('r7', 'x', 8900, 1, 2300, 3500), pane('r6', 'x', 8900, 1, 4300, 5900)],
});
