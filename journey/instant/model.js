// Home & Me instant design: turns a flat, its furniture plan and a look into one 3D model.
// Metres, Y up: plan x is X, plan y is Z. A piece with turn 0 looks along +Z.
import { BoxGeometry, BufferAttribute, CylinderGeometry, Group, IcosahedronGeometry, LatheGeometry, Matrix4, Mesh, PlaneGeometry, RoundedBoxGeometry, SphereGeometry, TorusGeometry, Vector2, mergeGeometries } from './vendor/three.js';
import { edgesOf } from './read-plan.js';
import { onFloor, outward, patches, steps, wallEdges } from './bends.js';
import { band } from './bent-walls.js';
import { boxAround, far, mix, nearest, triangles } from './shapes.js';
import { CEILING, DOOR, buildWalls } from './layout.js';
import { dice } from './finishes.js';

const M = 0.001, TOP = CEILING * M;

/** Picture coordinates in metres, so wood and tiles keep their real size on every piece. Grain follows the long side. */
function measure(g, long = null) {
  if (g.index) g = g.toNonIndexed();
  g.computeBoundingBox(); const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), b = g.boundingBox, size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z], at = (a, i) => [a.getX(i), a.getY(i), a.getZ(i)];
  for (let t = 0; t < p.count; t += 3) {
    const s = [0, 0, 0]; for (let k = 0; k < 3; k++) at(n, t + k).forEach((v, a) => { s[a] += Math.abs(v); });
    const face = s.indexOf(Math.max(...s)); let [u, v] = [0, 1, 2].filter((a) => a !== face); if (long === null ? size[u] > size[v] : u === long) [u, v] = [v, u];
    for (let k = 0; k < 3; k++) { const q = at(p, t + k); uv[(t + k) * 2] = q[u]; uv[(t + k) * 2 + 1] = q[v]; }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2)); for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name); return g;
}

/** Collects simple shapes by material, then joins them so the whole flat is a few dozen drawings. */
class Shop {
  constructor() { this.bins = new Map(); this.frame = new Matrix4(); this.shift = 0; }
  /** Work in a piece's own space: x to its right, z out of its front, y up. */
  at(p) { this.frame.makeRotationY((p.turn || 0) * Math.PI / 180).setPosition(p.x * M, 0, p.y * M); this.shift += 0.37; return this; }
  put(mat, g, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, long, world } = {}) {
    if (world) { g.translate(x, y, z); x = y = z = 0; }
    g = measure(g, long); const uv = g.attributes.uv; if (!world) for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + this.shift, uv.getY(i) + this.shift * 1.7);
    if (rx || ry || rz) g.applyMatrix4(new Matrix4().makeRotationX(rx).premultiply(new Matrix4().makeRotationZ(rz)).premultiply(new Matrix4().makeRotationY(ry)));
    g.translate(x, y, z).applyMatrix4(this.frame); if (!this.bins.has(mat)) this.bins.set(mat, []); this.bins.get(mat).push(g); return this;
  }
  /** A box standing on height y. */
  box(mat, w, h, d, x = 0, y = 0, z = 0, more) { return this.put(mat, new BoxGeometry(w, h, d), x, y + h / 2, z, more); }
  soft(mat, w, h, d, x = 0, y = 0, z = 0, r = 0.05, more) { return this.put(mat, new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.02, h / 2.02, d / 2.02)), x, y + h / 2, z, more); }
  /** A filled cushion: full in the middle, thin at the seams. Stands on y, leaning back by lean. */
  pillow(mat, w, h, t, x, y, z, lean = 0, ry = 0) {
    const sides = [1, -1].map((e) => { const g = new PlaneGeometry(w, h, 14, 12), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const u = a.getX(i) / (w / 2), v = a.getY(i) / (h / 2); a.setXYZ(i, a.getX(i) * (1 - 0.07 * (1 - v * v)) * e, a.getY(i) * (1 - 0.07 * (1 - u * u)), (e * t / 2) * Math.sqrt(Math.max(0, (1 - u ** 4) * (1 - v ** 4)))); } g.computeVertexNormals(); return g; });
    return this.put(mat, mergeGeometries(sides), x, y + h / 2, z, { rx: lean, ry });
  }
  rod(mat, r, h, x = 0, y = 0, z = 0, top = r, sides = 24, more) { return this.put(mat, new CylinderGeometry(top, r, h, sides), x, y + h / 2, z, more); }
  ball(mat, r, x, y, z, more) { return this.put(mat, new SphereGeometry(r, 24, 16), x, y, z, more); }
  spun(mat, line, x = 0, y = 0, z = 0) { return this.put(mat, new LatheGeometry(line.map(([a, b]) => new Vector2(a, b)), 32), x, y, z); }
  legs(mat, w, d, h, r = 0.018, lean = 0) { for (const i of [-1, 1]) for (const j of [-1, 1]) this.rod(mat, r * 0.75, h, i * w / 2, 0, j * d / 2, r, 10, lean ? { rz: i * lean, rx: -j * lean } : undefined); return this; }
  meshes(materials) {
    const out = []; for (const [mat, list] of this.bins) {
      const mesh = new Mesh(mergeGeometries(list), materials[mat]); if (!mesh.material) throw new Error('No material called ' + mat); mesh.name = mat;
      const light = ['glass', 'sky', 'glow', 'sheer'].includes(mat); mesh.castShadow = !light && mat !== 'shade'; mesh.receiveShadow = !light; out.push(mesh); for (const g of list) g.dispose();
    } return out;
  }
}

/* ---------- furniture ---------- */

function foliage(s, r, h, y, seed, n = 26) {
  const R = dice(seed);
  for (let i = 0; i < n; i++) { const g = new IcosahedronGeometry(1, 1), a = R() * 6.28, k = Math.sqrt(R()) * r, l = 0.09 + R() * 0.07; g.scale(l * 0.55, 0.012, l * 1.35); s.put(i % 3 ? 'leaf' : 'leaf2', g, Math.cos(a) * k, y + R() * h, Math.sin(a) * k, { rx: -0.9 + R() * 1.5, ry: -a + 1.57, rz: R() - 0.5 }); }
}
/** Doors over a cabinet front. */
function doors(s, mat, w, h, y, z, n, handle = 'metal') { const k = w / n; for (let i = 0; i < n; i++) { const x = -w / 2 + k * (i + 0.5); s.box(mat, k - 0.005, h - 0.005, 0.018, x, y + 0.0025, z + 0.009); if (handle && h > 0.5) s.box(handle, 0.012, Math.min(0.32, h * 0.4), 0.016, x + (i % 2 ? -1 : 1) * (k / 2 - 0.045), y + h * 0.5 - 0.16, z + 0.026); else if (handle) s.box(handle, Math.min(0.2, k * 0.5), 0.01, 0.014, x, y + h - 0.05, z + 0.025); } }
/** Slats, panels, arches or a plain face over a wall. */
function dress(s, look, w, h, y, z) {
  const kind = look.feature[0];
  if (kind === 'slat') { s.box('back', w, h, 0.012, 0, y, z + 0.006); const n = Math.floor(w / 0.05); for (let i = 0; i < n; i++) s.box('feature', 0.03, h, 0.022, -w / 2 + (i + 0.5) * (w / n), y, z + 0.02, { long: 1 }); return; }
  s.box('feature', w, h, 0.018, 0, y, z + 0.009, { long: 0 });
  if (kind === 'panel') { const n = Math.max(1, Math.round(w / 0.75)), k = w / n, m = 0.075, t = 0.018; for (let i = 0; i < n; i++) { const x = -w / 2 + k * (i + 0.5), a = k - 2 * m, b = h - 2 * m; for (const e of [-1, 1]) { s.box('feature', a, t, 0.014, x, y + h / 2 + e * (b / 2) - t / 2, z + 0.022); s.box('feature', t, b, 0.014, x + e * (a / 2), y + m, z + 0.022); } } }
  if (kind === 'arch' && h > 1.6) for (const x of w > 2 ? [-w / 3, 0, w / 3] : [0]) { const r = Math.min(0.42, w / 7); s.put('trim', new TorusGeometry(r, 0.018, 8, 32, Math.PI), x, y + h - r - 0.25, z + 0.02).box('trim', 0.036, h - r - 0.25, 0.02, x - r, y, z + 0.02).box('trim', 0.036, h - r - 0.25, 0.02, x + r, y, z + 0.02); }
  if (kind === 'marble' || kind === 'stone' || kind === 'screed') { const n = Math.round(w / 1.2); for (let i = 1; i < n; i++) s.box('back', 0.004, h, 0.002, -w / 2 + (i * w) / n, y, z + 0.0185); }
}

const PIECES = {
  tv(s, p, look) { const [w, d] = [p.w * M, p.d * M]; if (p.slim) { s.box('wood', w, 0.98, 0.02, 0, 0.7, -d / 2 + 0.011).box('glow', w - 0.08, 0.01, 0.015, 0, 1.685, -d / 2 + 0.01).box('black', w - 0.08, (w - 0.08) * 0.57, 0.03, 0, 0.84, -d / 2 + 0.05).box('screen', w - 0.1, (w - 0.08) * 0.57 - 0.02, 0.004, 0, 0.85, -d / 2 + 0.067); return; } s.box('wood', w, 0.3, d, 0, 0.16, 0); doors(s, look.front ? 'front' : 'wood', w - 0.02, 0.28, 0.17, d / 2, Math.max(3, Math.round(w / 0.6)), null); s.box('glow', w - 0.1, 0.01, 0.02, 0, 0.148, -d / 2 + 0.06); const t = Math.min(1.45, w - 0.3); s.box('black', t, t * 0.57, 0.035, 0, 0.78, -d / 2 + 0.05).box('screen', t - 0.02, t * 0.57 - 0.02, 0.004, 0, 0.79, -d / 2 + 0.07); s.spun('pot', [[0, 0], [0.05, 0], [0.075, 0.08], [0.035, 0.17], [0.045, 0.2]], w / 2 - 0.2, 0.46, 0).soft('book2', 0.24, 0.03, 0.17, -w / 2 + 0.25, 0.46, 0, 0.005).soft('book1', 0.2, 0.03, 0.15, -w / 2 + 0.26, 0.49, 0.01, 0.005); },
  'feature-wall'(s, p, look) { dress(s, look, p.w * M, TOP - 0.01, 0.005, -p.d * M / 2); s.box('glow', p.w * M - 0.1, 0.012, 0.03, 0, TOP - 0.05, 0.03); },
  'head-wall'(s, p, look) { const w = p.w * M, h = p.h * M; dress(s, look, w, h, 0, -p.d * M / 2); s.box('wood', w, 0.025, 0.05, 0, h, 0); },
  library(s, p, look) {
    const [w, d, h] = [p.w * M, p.d * M, p.h * M], n = Math.max(3, Math.round(w / 0.6)), k = w / n, R = dice(p.x + p.y), mid = !p.tv ? [n, -1] : n > 3 ? [Math.floor((n - 2.5) / 2 + 0.5), Math.floor((n - 2.5) / 2 + 0.5) + 2] : [n === 3 ? 0 : 1, 1], open = (i, y) => i >= mid[0] && i <= mid[1] && y > 0.5 && y < 1.7;
    s.box('back', w, h, 0.012, 0, 0, -d / 2 + 0.01).box('wood', w, 0.03, d, 0, h - 0.03, 0); doors(s, look.front ? 'front' : 'wood', w, 0.5, 0.06, d / 2 - 0.02, n); s.box('wood', w, 0.55, d - 0.03, 0, 0.02, -0.015);
    for (let i = 0; i <= n; i++) { const inner = i > mid[0] && i <= mid[1]; if (inner) s.box('wood', 0.022, h - 1.75, d, -w / 2 + i * k, 1.75, 0); else s.box('wood', 0.022, h - 0.57, d, -w / 2 + Math.min(w - 0.011, Math.max(0.011, i * k)), 0.57, 0); }
    for (const y of [0.95, 1.35, 1.75, 2.1]) for (let i = 0; i < n; i++) { if (open(i, y)) continue; s.box('wood', k, 0.022, d - 0.02, -w / 2 + (i + 0.5) * k, y, 0); }
    for (const y of [0.572, 0.972, 1.372, 1.772, 2.122]) for (let i = 0; i < n; i++) {
      if (open(i, y + 0.05)) continue; const x0 = -w / 2 + i * k, kind = R();
      if (kind < 0.62) { let x = x0 + 0.03 + (kind < 0.25 ? 0.18 : 0); const end = x0 + k - 0.05 - (kind > 0.45 ? 0.2 : 0); while (x < end) { const t = 0.016 + R() * 0.022, b = 0.18 + R() * 0.07; s.box(['book1', 'book2', 'book3', 'book2'][Math.floor(R() * 4)], t, b, 0.15 + R() * 0.03, x + t / 2, y, 0.03); x += t + 0.001; } }
      else if (kind < 0.8) s.spun('pot', [[0, 0], [0.05, 0], [0.08, 0.08], [0.03, 0.17], [0.045, 0.21]], x0 + k / 2, y, 0.02); else if (kind < 0.9) { s.rod('pot', 0.05, 0.09, x0 + k / 2, y, 0.02, 0.065); for (let q = 0; q < 9; q++) { const g = new IcosahedronGeometry(1, 1); g.scale(0.018, 0.006, 0.07); s.put('leaf', g, x0 + k / 2 + Math.cos(q) * 0.04, y + 0.13 + (q % 3) * 0.02, 0.02 + Math.sin(q) * 0.04, { ry: q * 2.4, rx: -0.7 }); } } else s.soft('book2', 0.22, 0.035, 0.16, x0 + k / 2, y, 0.02, 0.004).soft('book1', 0.19, 0.03, 0.15, x0 + k / 2, y + 0.035, 0.02, 0.004);
    }
    if (!p.tv) return; const t = Math.min(1.45, k * (mid[1] - mid[0] + 1) - 0.12), x = -w / 2 + k * (mid[0] + mid[1] + 1) / 2; s.box('black', t, t * 0.57, 0.035, x, 0.72, -d / 2 + 0.05).box('screen', t - 0.02, t * 0.57 - 0.02, 0.004, x, 0.73, -d / 2 + 0.07); s.box('glow', k * (mid[1] - mid[0] + 1) - 0.06, 0.008, 0.02, x, 1.74, -d / 2 + 0.06);
  },
  sofa(s, p, look) {
    const [w, d] = [p.w * M, p.d * M], arm = p.curved ? 0.24 : 0.16, r = p.curved || look.round ? 0.12 : 0.05, n = w > 2.1 ? 3 : 2, k = (w - 2 * arm) / n;
    s.soft('sofa', w - 0.02, 0.26, d - 0.06, 0, 0.12, 0, Math.min(r, 0.1)); s.soft('sofa', w, p.curved ? 0.62 : 0.68, 0.24, 0, 0.12, -d / 2 + 0.12, r); for (const e of [-1, 1]) s.soft('sofa', arm, p.curved ? 0.5 : 0.48, d - 0.04, e * (w / 2 - arm / 2), 0.12, 0.01, r);
    for (let i = 0; i < n; i++) { const x = -w / 2 + arm + k * (i + 0.5); s.soft('sofa', k - 0.012, 0.17, d - 0.28, x, 0.34, 0.1, 0.06); s.soft('sofa', k - 0.02, 0.4, 0.17, x, 0.46, -d / 2 + 0.27, 0.08, { rx: -0.13 }); }
    s.pillow('accent', 0.44, 0.42, 0.13, -w / 2 + arm + 0.24, 0.52, -0.02, -0.3, 0.35).pillow('cushion', 0.42, 0.4, 0.13, w / 2 - arm - 0.25, 0.52, -0.02, -0.3, -0.3); s.legs('metal', w - 0.25, d - 0.25, 0.13, 0.016);
  },
  rug(s, p) { const [w, d] = [p.w * M, p.d * M]; if (p.round) { const r = Math.max(w, d) * 0.42; s.rod('rug', r, 0.012, 0, 0.002, 0, r, 64); } else s.box('rug', w, 0.012, d, 0, 0.002, 0); },
  coffee(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M]; if (p.round || look.round) { const r = Math.min(w, d, 0.8) * 0.5; s.rod('top', r, 0.035, 0, h - 0.035, 0, r, 48).rod('wood', r * 0.55, h - 0.05, 0, 0.014, 0, r * 0.62, 40); } else { s.soft('top', w, 0.03, d, 0, h - 0.03, 0, 0.008).box('wood', w - 0.06, 0.02, d - 0.06, 0, 0.13, 0); s.legs('metal', w - 0.08, d - 0.08, h - 0.03, 0.014); } s.soft('book2', 0.27, 0.03, 0.2, -0.12, h, 0.02, 0.004, { ry: 0.2 }).soft('book1', 0.22, 0.025, 0.17, -0.12, h + 0.03, 0.02, 0.004, { ry: 0.05 }).spun('pot', [[0, 0], [0.045, 0], [0.07, 0.05], [0.065, 0.09], [0.058, 0.09], [0.06, 0.05], [0, 0.02]], 0.2, h, -0.05); },
  'side-lamp'(s) { s.rod('metal', 0.14, 0.02, 0, 0, 0).rod('metal', 0.01, 1.3, 0, 0.02, 0).rod('shade', 0.17, 0.26, 0, 1.28, 0, 0.13, 40); s.lamp = s.lamp || []; s.lamp.push([0, 1.38, 0]); },
  plant(s, p) { const h = p.h * M; s.spun('pot', [[0, 0], [0.12, 0], [0.16, 0.3], [0.17, 0.34], [0.15, 0.34], [0.145, 0.29], [0, 0.29]]); s.rod('wood', 0.014, h * 0.6, 0.01, 0.28, 0, 0.009, 8, { rz: 0.05 }).rod('wood', 0.01, h * 0.45, -0.03, 0.28, 0.02, 0.007, 8, { rz: -0.12 }); foliage(s, 0.26, h * 0.52, h * 0.5, p.x + p.y, 60); },
  armchair(s, p, look) { const r = look.round ? 0.1 : 0.05; s.soft('accent', 0.7, 0.2, 0.64, 0, 0.2, 0.02, r).soft('accent', 0.7, 0.5, 0.16, 0, 0.26, -0.26, 0.08, { rx: -0.14 }); for (const e of [-1, 1]) s.soft('accent', 0.11, 0.34, 0.6, e * 0.3, 0.22, 0, 0.05); s.soft('accent', 0.48, 0.13, 0.5, 0, 0.36, 0.05, 0.06); s.legs('wood', 0.52, 0.46, 0.22, 0.018, 0.12); },
  art(s, p) { const w = p.w * M / 2 - 0.04, z = p.z * M; for (const e of [-1, 1]) { const x = e * (w / 2 + 0.03); s.box('wood', w, w * 1.35, 0.025, x, z, 0).box('paper', w - 0.03, w * 1.35 - 0.03, 0.004, x, z + 0.015, 0.013); if (e < 0) s.rod('accent', 0.13, 0.003, x, z + w * 0.8, 0.0165, 0.13, 40, { rx: 1.5708 }).box('art', w * 0.6, 0.2, 0.003, x, z + 0.14, 0.0165); else s.box('art', w * 0.5, w * 0.7, 0.003, x - 0.04, z + 0.2, 0.0165).rod('sofa', 0.1, 0.003, x + 0.08, z + 0.24, 0.019, 0.1, 40, { rx: 1.5708 }); } },
  dining(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M]; if (p.round || (look.round && p.seats < 6)) { const r = Math.max(d, Math.min(w, 1.15)) / 2; s.rod('top', r - 0.012, 0.03, 0, h - 0.03, 0, r, 64).spun('wood', [[0, 0], [r * 0.55, 0], [r * 0.5, 0.03], [0.07, 0.12], [0.06, 0.5], [0.16, h - 0.03], [0, h - 0.03]]); } else { s.soft('top', w, 0.035, d, 0, h - 0.035, 0, 0.012); s.box('wood', w - 0.2, 0.06, 0.03, 0, h - 0.095, d / 2 - 0.09).box('wood', w - 0.2, 0.06, 0.03, 0, h - 0.095, -d / 2 + 0.09); s.legs('wood', w - 0.18, d - 0.16, h - 0.035, 0.03); } s.spun('china', [[0, 0], [0.05, 0], [0.15, 0.06], [0.145, 0.065], [0.05, 0.012], [0, 0.012]], 0, h, 0); for (let i = 0; i < 4; i++) s.ball(i % 2 ? 'accent' : 'leaf', 0.034, Math.cos(i * 1.6) * 0.05, h + 0.05, Math.sin(i * 1.6) * 0.05); },
  chair(s) { s.soft('cushion', 0.45, 0.055, 0.44, 0, 0.43, 0.01, 0.025).soft('chair', 0.45, 0.24, 0.025, 0, 0.6, -0.225, 0.012, { rx: -0.12 }); s.box('chair', 0.45, 0.03, 0.44, 0, 0.405, 0.01); for (const i of [-1, 1]) { s.rod('chair', 0.012, 0.41, i * 0.19, 0, 0.19, 0.017, 10).rod('chair', 0.012, 0.84, i * 0.19, 0, -0.21, 0.015, 10, { rx: -0.05 }); } },
  bench(s, p, look) { const w = p.w * M; if (p.back) { const d = p.d * M, n = Math.max(2, Math.round(w / 0.6)), k = w / n; s.box(look.front ? 'front' : 'wood', w, 0.36, d - 0.06, 0, 0.04, -0.03).box('wood', w, 0.03, d, 0, 0.4, 0).box('wood', w, 0.03, 0.05, 0, 0.92, -d / 2 + 0.025); for (let i = 0; i < n; i++) s.soft('cushion', k - 0.01, 0.06, d - 0.1, -w / 2 + k * (i + 0.5), 0.43, 0.03, 0.025).soft('cushion', k - 0.01, 0.4, 0.08, -w / 2 + k * (i + 0.5), 0.51, -d / 2 + 0.045, 0.035); return; } s.soft('wood', w, 0.045, 0.36, 0, 0.405, 0, 0.012).soft('cushion', w - 0.04, 0.04, 0.33, 0, 0.45, 0, 0.018); s.legs('wood', w - 0.2, 0.26, 0.41, 0.022); },
  pendant(s, p, look) { const y = p.z * M, w = p.w * M; if (p.long) { s.soft('metal', w, 0.045, 0.06, 0, y, 0, 0.01).box('glow', w - 0.04, 0.008, 0.035, 0, y - 0.004, 0); for (const e of [-1, 1]) s.rod('metal', 0.003, TOP - y, e * w * 0.38, y, 0); } else { const r = w / 2; if (look.round || p.w > 600) s.put('shade', new SphereGeometry(r * 0.8, 32, 20), 0, y + r * 0.7, 0); else s.spun('metal', [[r, 0], [r * 0.95, 0.04], [r * 0.3, 0.2], [0.03, 0.24], [0, 0.24]], 0, y, 0).ball('glow', 0.045, 0, y + 0.05, 0); s.rod('metal', 0.004, TOP - y - 0.2, 0, y + 0.2, 0); } s.rod('metal', 0.05, 0.02, 0, TOP - 0.02, 0); s.lamp = s.lamp || []; s.lamp.push([0, y - 0.05, 0]); },
  shoe(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M], n = Math.max(2, Math.round(w / 0.42)), m = look.front ? 'front' : 'wood'; s.box(m, w, 0.78, d - 0.02, 0, 0.12, -0.01).box(m, w, h - 1.3, d - 0.02, 0, 1.3, -0.01).box('wood', w, 0.4, 0.015, 0, 0.9, -d / 2 + 0.01).box('wood', w, 0.02, d, 0, 0.9, 0).box('glow', w - 0.06, 0.006, 0.02, 0, 1.293, 0); doors(s, m, w, 0.76, 0.13, d / 2 - 0.02, n); doors(s, m, w, h - 1.32, 1.31, d / 2 - 0.02, n, null); s.spun('pot', [[0, 0], [0.045, 0], [0.06, 0.07], [0.03, 0.15], [0.04, 0.18]], w / 4, 0.92, 0).soft('wood', 0.2, 0.02, 0.14, -w / 5, 0.92, 0.02, 0.008); },
  desk(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M]; s.soft('wood', w, 0.03, d, 0, h - 0.03, 0, 0.006).box(look.front ? 'front' : 'wood', 0.38, h - 0.09, d - 0.05, w / 2 - 0.2, 0.06, 0); doors(s, look.front ? 'front' : 'wood', 0.001, 0.1, 0.1, 0, 1, null); for (let i = 0; i < 3; i++) s.box('metal', 0.14, 0.008, 0.012, w / 2 - 0.2, 0.2 + i * 0.2, d / 2 - 0.02); for (const z of [-1, 1]) s.box('metal', 0.025, h - 0.03, 0.025, -w / 2 + 0.03, 0, z * (d / 2 - 0.04)); s.box('black', 0.56, 0.33, 0.02, -0.08, h + 0.1, -d / 2 + 0.14).box('screen', 0.54, 0.31, 0.003, -0.08, h + 0.11, -d / 2 + 0.152).box('black', 0.05, 0.12, 0.02, -0.08, h, -d / 2 + 0.13).box('black', 0.2, 0.008, 0.14, -0.08, h, -d / 2 + 0.14).soft('white', 0.32, 0.012, 0.11, -0.08, h, 0.05, 0.005); s.rod('metal', 0.06, 0.012, w / 2 - 0.16, h, -d / 2 + 0.14).rod('metal', 0.006, 0.34, w / 2 - 0.16, h, -d / 2 + 0.14).rod('shade', 0.075, 0.11, w / 2 - 0.16, h + 0.31, -d / 2 + 0.14, 0.05); },
  bed(s, p, look) {
    const [w, d] = [p.w * M, p.d * M], low = p.platform, h = low ? 0.28 : 0.3; if (low) s.box('wood', w + 0.1, 0.24, d, 0, 0, 0).box('glow', w - 0.2, 0.01, 0.02, 0, 0.012, d / 2 + 0.005); else s.soft('sofa', w, 0.24, d - 0.05, 0, 0.09, 0.02, 0.04).legs('wood', w - 0.2, d - 0.3, 0.1, 0.02);
    if (look.feature[0] === 'slat' || low) s.box('wood', w + 0.06, 0.95, 0.05, 0, 0, -d / 2 + 0.03); else { const n = Math.max(2, Math.round(w / 0.45)); for (let i = 0; i < n; i++) s.soft('sofa', w / n - 0.004, 0.98, 0.1, -w / 2 + (i + 0.5) * (w / n), 0.08, -d / 2 + 0.055, 0.045); }
    s.soft('bed', w - 0.04, 0.24, d - 0.16, 0, h, 0.04, 0.07); s.soft('bed', w + 0.03, 0.2, d - 0.72, 0, h + 0.09, 0.32, 0.07).soft('pillow', w + 0.035, 0.045, 0.3, 0, h + 0.265, -d / 2 + 0.83, 0.02);
    s.soft('accent', w + 0.05, 0.15, 0.5, 0, h + 0.155, d / 2 - 0.42, 0.05); const n = p.double ? 2 : 1, k = p.double ? w / 2 : w; for (let i = 0; i < n; i++) { const x = -w / 2 + k * (i + 0.5); s.pillow('pillow', Math.min(0.68, k - 0.06), 0.42, 0.15, x, h + 0.2, -d / 2 + 0.24, -0.35, 0).pillow('cushion', Math.min(0.58, k - 0.14), 0.36, 0.14, x, h + 0.21, -d / 2 + 0.4, -0.45, 0); } if (p.double) s.pillow('accent', 0.46, 0.26, 0.12, 0, h + 0.23, -d / 2 + 0.55, -0.5, 0);
  },
  bedside(s, p, look) { const [w, d] = [p.w * M, p.d * M]; s.soft('wood', w, 0.3, d, 0, 0.16, 0, look.round ? 0.06 : 0.01); s.box('back', w - 0.03, 0.004, 0.004, 0, 0.31, d / 2).legs('metal', w - 0.1, d - 0.1, 0.17, 0.011); s.rod('metal', 0.055, 0.015, 0, 0.46, -0.03).rod('metal', 0.008, 0.2, 0, 0.47, -0.03).rod('shade', 0.105, 0.16, 0, 0.63, -0.03, 0.075, 32); s.lamp = s.lamp || []; s.lamp.push([0, 0.72, 0]); },
  wardrobe(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M]; s.box('wood', w, TOP - 0.06, d - 0.02, 0, 0.06, -0.01).box('back', w - 0.02, 0.06, d - 0.05, 0, 0, -0.02); doors(s, look.front ? 'front' : 'wood', w, h - 0.07, 0.07, d / 2 - 0.02, p.doors); s.box(look.front ? 'front' : 'wood', w, TOP - h - 0.01, 0.018, 0, h, d / 2 - 0.011); },
  fridge(s, p) { const [w, d, h] = [p.w * M - 0.03, p.d * M - 0.02, p.h * M]; s.soft('steel', w, h - 0.03, d - 0.05, 0, 0.03, -0.02, 0.012).soft('steel', w - 0.004, h * 0.62, 0.05, 0, h * 0.38, d / 2 - 0.025, 0.012).soft('steel', w - 0.004, h * 0.36 - 0.03, 0.05, 0, 0.035, d / 2 - 0.025, 0.012).box('black', 0.018, 0.5, 0.03, -w / 2 + 0.06, h * 0.45, d / 2 + 0.015); },
  larder(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M], m = look.front ? 'front' : 'wood'; s.box('wood', w, h, d - 0.02, 0, 0.06, -0.01).box('back', w - 0.02, 0.06, d - 0.05, 0, 0, -0.02); doors(s, m, w, 1.35, 0.07, d / 2 - 0.02, p.doors); doors(s, m, w, h - 1.38, 1.44, d / 2 - 0.02, p.doors); s.box(m, w, TOP - h - 0.07, 0.018, 0, h + 0.06, d / 2 - 0.011); },
  bar(s, p) { const [w, d, h] = [p.w * M, p.d * M, p.h * M]; s.soft('top', w, 0.035, d, 0, h - 0.035, 0, 0.006).box('wood', w, 0.05, 0.03, 0, h - 0.09, -d / 2 + 0.015); for (const e of [-1, 1]) s.box('metal', 0.03, h - 0.035, 0.03, e * (w / 2 - 0.06), 0, d / 2 - 0.05); for (const e of w > 1.1 ? [-1, 1] : [0]) s.rod('cushion', 0.16, 0.05, e * w * 0.24, 0.62, 0.02, 0.16, 32).rod('metal', 0.018, 0.62, e * w * 0.24, 0, 0.02).rod('metal', 0.14, 0.015, e * w * 0.24, 0, 0.02, 0.14, 32); s.spun('china', [[0, 0], [0.04, 0], [0.1, 0.05], [0.095, 0.055], [0.04, 0.01], [0, 0.01]], w * 0.3, h, -0.05); },
  counter(s, p, look) {
    const [w, d, h] = [p.w * M, p.d * M, p.h * M], n = Math.max(1, Math.round(w / 0.5)), m = look.front ? 'front' : 'wood'; s.box(m, w, h - 0.13, d - 0.04, 0, 0.1, -0.02).box('back', w, 0.1, d - 0.09, 0, 0, -0.045); doors(s, m, w, h - 0.14, 0.105, d / 2 - 0.04, n); s.box('top', w, 0.03, d, 0, h - 0.03, 0).box('top', w, 0.55, 0.012, 0, h, -d / 2 + 0.006, { long: 0 });
    if (p.hob) { const x = w * 0.24, y = w > 2 ? -w * 0.22 : -w * 0.26; s.box('screen', Math.min(0.7, w * 0.35), 0.008, 0.42, x, h, 0.02); for (const e of [-1, 1]) s.put('black', new TorusGeometry(0.075, 0.01, 8, 28), x + e * 0.16, h + 0.022, 0.02, { rx: 1.5708 }); s.spun('steel', [[0, 0], [0.1, 0], [0.11, 0.1], [0.115, 0.1], [0.1, -0.002]], x - 0.16, h + 0.03, 0.02); s.box('steel', Math.min(0.6, w * 0.32), 0.004, 0.4, y, h, 0.02).box('black', Math.min(0.56, w * 0.29), 0.003, 0.36, y, h + 0.003, 0.02).rod('metal', 0.012, 0.28, y, h, -d / 2 + 0.09).put('metal', new TorusGeometry(0.07, 0.011, 8, 20, Math.PI), y, h + 0.28, -d / 2 + 0.16, { ry: 1.5708 }); if (p.upper) s.box('black', Math.min(0.75, w * 0.35), 0.1, 0.4, x, h + 0.58, -d / 2 + 0.2); }
    if (p.upper) { const top = TOP - 0.25; s.box(m, w, top - h - 0.68, 0.32, 0, h + 0.68, -d / 2 + 0.16); doors(s, m, w, top - h - 0.68, h + 0.68, -d / 2 + 0.32, n, null); s.box('glow', w - 0.06, 0.006, 0.02, 0, h + 0.673, -d / 2 + 0.24).box(m, w, 0.25, 0.3, 0, top, -d / 2 + 0.15); }
    if (p.shelf) { s.box('wood', w, 0.03, 0.24, 0, h + 0.62, -d / 2 + 0.12); for (let i = 0; i < w / 0.35 - 1; i++) s.spun(i % 2 ? 'china' : 'pot', [[0, 0], [0.04, 0], [0.055, 0.1], [0.05, 0.11], [0, 0.11]], -w / 2 + 0.2 + i * 0.35, h + 0.65, -d / 2 + 0.12); }
  },
  island(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M]; s.box(look.front ? 'front' : 'wood', w - 0.1, h - 0.04, d - 0.28, 0, 0, 0.12).box('top', w, 0.04, d, 0, h - 0.04, 0); s.spun('china', [[0, 0], [0.06, 0], [0.16, 0.07], [0.15, 0.075], [0, 0.012]], w * 0.2, h, 0.05); },
  stool(s) { s.soft('cushion', 0.36, 0.05, 0.36, 0, 0.62, 0, 0.024); s.legs('chair', 0.26, 0.26, 0.63, 0.016, 0.06); s.put('metal', new TorusGeometry(0.17, 0.007, 6, 28), 0, 0.22, 0, { rx: 1.5708 }); },
  washer(s, p) { const [w, d, h] = [p.w * M - 0.02, p.d * M - 0.03, p.h * M]; s.soft('white', w, h, d, 0, 0, -0.01, 0.015).put('steel', new TorusGeometry(0.17, 0.025, 12, 40), 0, h * 0.48, d / 2 - 0.005).rod('screen', 0.16, 0.012, 0, h * 0.48, d / 2 - 0.012, 0.16, 40, { rx: 1.5708 }).box('black', 0.16, 0.05, 0.004, 0.12, h - 0.09, d / 2 - 0.008); },
  wc(s, p) { const d = p.d * M; s.soft('china', 0.36, 0.36, 0.16, 0, 0.42, -d / 2 + 0.09, 0.04).soft('china', 0.36, 0.4, d - 0.05, 0, 0, 0, 0.14).soft('white', 0.37, 0.035, d - 0.2, 0, 0.4, 0.07, 0.016).rod('steel', 0.025, 0.008, 0, 0.78, -d / 2 + 0.09); },
  shower(s, p) { const [w, d] = [p.w * M, p.d * M]; s.box('bathfloor', w, 0.012, d, 0, 0.002, 0).box('glass', w, 1.95, 0.008, 0, 0.02, d / 2).box('metal', w, 0.02, 0.02, 0, 1.96, d / 2); const z = -d / 2 + 0.05; s.rod('metal', 0.011, 1.15, 0, 0.95, z).box('metal', 0.02, 0.02, 0.32, 0, 2.09, z + 0.15).rod('metal', 0.11, 0.012, 0, 2.07, z + 0.31, 0.11, 32).box('metal', 0.24, 0.05, 0.05, 0, 0.95, z + 0.01); },
  vanity(s, p, look) { const [w, d, h] = [p.w * M, p.d * M, p.h * M], m = look.front ? 'front' : 'wood'; s.box(m, w, 0.42, d - 0.02, 0, 0.4, -0.01); doors(s, m, w, 0.4, 0.41, d / 2 - 0.02, w > 0.8 ? 2 : 1, 'metal'); s.box('top', w, 0.03, d, 0, h - 0.03, 0).spun('china', [[0, 0], [0.12, 0], [0.19, 0.11], [0.18, 0.115], [0.11, 0.02], [0, 0.02]], 0, h, 0.02).rod('metal', 0.012, 0.2, 0, h, -d / 2 + 0.06).box('metal', 0.016, 0.016, 0.13, 0, h + 0.19, -d / 2 + 0.12); const mw = Math.min(w - 0.04, 0.9); if (look.round) s.rod('metal', mw / 2 + 0.012, 0.014, 0, 1.55, -d / 2 + 0.01, mw / 2 + 0.012, 48, { rx: 1.5708 }).rod('mirror', mw / 2, 0.018, 0, 1.55, -d / 2 + 0.013, mw / 2, 48, { rx: 1.5708 }); else s.box('metal', mw + 0.02, 0.82, 0.014, 0, 1.14, -d / 2 + 0.008).box('mirror', mw, 0.8, 0.018, 0, 1.15, -d / 2 + 0.01); s.box('glow', mw * 0.8, 0.012, 0.02, 0, 1.98, -d / 2 + 0.03); },
  shelf(s, p) { const [w, d, h] = [p.w * M, p.d * M, p.h * M], R = dice(p.x); for (const e of [-1, 1]) s.box('wood', 0.022, h, d, e * (w / 2 - 0.011), 0, 0); for (let y = 0.1; y < h; y += 0.42) { s.box('wood', w - 0.04, 0.022, d, 0, y, 0); let x = -w / 2 + 0.06; while (x < w / 2 - 0.3) { const k = 0.12 + R() * 0.16; if (y + 0.35 < h) s.soft(['book2', 'book3', 'wood', 'book1'][Math.floor(R() * 4)], k, 0.14 + R() * 0.12, d * 0.7, x + k / 2, y + 0.022, 0, 0.01); x += k + 0.05; } } },
  curtain(s, p) { // floor to ceiling: a sheer across the window, a drape at each end, and a hidden strip of light behind the pelmet
    const w = p.w * M, h = p.h * M - 0.012, one = Math.min(0.5, w * 0.18), fold = (mat, wide, x, z, deep, turns) => { const g = new PlaneGeometry(wide, h, Math.min(400, Math.ceil(wide * 90)), 1), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const k = a.getX(i); a.setZ(i, Math.sin(k * turns) * deep + Math.sin(k * turns * 0.41) * deep * 0.35); } g.computeVertexNormals(); s.put(mat, g, x, h / 2 + 0.006, z); };
    fold('sheer', w - 0.04, 0, -0.018, 0.011, 58); for (const e of p.drapes || [-1, 1]) fold('curtain', one, e * (w / 2 - one / 2), 0.03, 0.022, 75);
    s.box('white', w, 0.12, 0.014, 0, TOP - 0.121, 0.066).box('glow', w - 0.06, 0.008, 0.012, 0, TOP - 0.03, 0.05);
  },
  'art-panel'(s, p, look) { // a quiet wall finish with one round picture, washed by a hidden strip above
    const w = p.w * M, r = Math.min(0.42, w * 0.24); dress(s, { feature: look.feature[0] === 'arch' ? ['panel'] : look.feature }, w, TOP - 0.01, 0.005, -p.d * M / 2); s.box('glow', w - 0.1, 0.01, 0.02, 0, TOP - 0.03, 0.03);
    s.rod('wood', r + 0.018, 0.024, 0, 1.52, 0.024, r + 0.018, 64, { rx: 1.5708 }).rod('paper', r, 0.004, 0, 1.52, 0.044, r, 64, { rx: 1.5708 }).rod('art', r * 0.62, 0.003, -r * 0.2, 1.52 - r * 0.18, 0.048, r * 0.62, 48, { rx: 1.5708 }).rod('accent', r * 0.3, 0.003, r * 0.42, 1.52 + r * 0.4, 0.051, r * 0.3, 40, { rx: 1.5708 });
  },
};

/* ---------- the flat itself ---------- */

/** The clear stretches of a wall edge between z0 and z1, leaving out doors and windows. */
function clearRuns(flat, room, e, z0, z1) {
  const holes = []; for (const o of flat.openings) if ((o.a === room.id || o.b === room.id) && o.dir === e.dir && z0 < DOOR && Math.min(...(o.gap || [o.at]).map((g) => Math.abs(g - e.at))) < 260) holes.push([o.from - 45, o.to + 45]);
  for (const w of flat.windows) if (w.room === room.id && w.dir === e.dir && Math.abs(w.at - e.at) < 80 && z0 < (w.head || 2350) && z1 > (w.sill || 900)) holes.push([w.from, w.to]);
  let runs = [[e.from, e.to]]; for (const [a, b] of holes) runs = runs.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([m, n]) => n - m > 5))); return runs;
}
const thick = 9;
function line(s, mat, e, [a, b], z0, z1, t = thick) { const m = (a + b) / 2, at = e.at - e.out * t / 2; s.box(mat, e.dir === 'x' ? (b - a) * M : t * M, (z1 - z0) * M, e.dir === 'x' ? t * M : (b - a) * M, (e.dir === 'x' ? m : at) * M, z0 * M, (e.dir === 'x' ? at : m) * M, { world: true, long: 1 }); }
const rect = (s, mat, q, z0, z1, more) => s.box(mat, (q[2] - q[0]) * M, (z1 - z0) * M, (q[3] - q[1]) * M, ((q[0] + q[2]) / 2) * M, z0 * M, ((q[1] + q[3]) / 2) * M, more);
/** A floor or ceiling of any shape, from triangles in the plan. */
function sheet(list, y, up) { const v = []; for (const t of list) { const s = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]); for (const p of (s > 0) === up ? [t[0], t[2], t[1]] : t) v.push(p[0] * M, y, p[1] * M); } return solidOf(v); }
function solidOf(v) { const g = new PlaneGeometry(1, 1).toNonIndexed(); g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3)); g.deleteAttribute('uv'); g.computeVertexNormals(); return g; }
/** A piece of wall that is not a box. */
function prism(pts, z0, z1) {
  const v = [], [a, b] = [z0 * M, z1 * M], way = pts.reduce((t, p, i) => { const q = pts[(i + 1) % pts.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) > 0, l = way ? pts : pts.slice().reverse(), at = (p, y) => [p[0] * M, y, p[1] * M];
  l.forEach((p, i) => { const q = l[(i + 1) % l.length]; v.push(...at(p, a), ...at(p, b), ...at(q, b), ...at(p, a), ...at(q, b), ...at(q, a)); if (i > 1) v.push(...at(l[0], b), ...at(p, b), ...at(l[i - 1], b), ...at(l[0], a), ...at(l[i - 1], a), ...at(p, a)); }); return solidOf(v);
}
/** The clear stretches of one step of a slanted or round wall, leaving out its doors and windows: [[from, to], ...] in mm from a. */
function clearSteps(flat, room, a, b, z0, z1) {
  const l = far(a, b), holes = []; for (const o of [...(z0 < DOOR ? flat.openings : []), ...flat.windows.filter((w) => z0 < (w.head || 2350) && z1 > (w.sill || 900))]) if (o.path && [o.a, o.b, o.room].includes(room.id)) for (const [p, q] of steps(o)) { const s = [p, q].map((e) => nearest(a, b, e)), m = nearest(p, q, mix(a, b, (s[0].at + s[1].at) / 2)); if (m.far < 260 && Math.abs(s[0].at - s[1].at) * l > 5) { const k = o.room ? 0 : 45; holes.push([Math.min(s[0].at, s[1].at) * l - k, Math.max(s[0].at, s[1].at) * l + k]); } }
  let runs = [[0, l]]; for (const [m, n] of holes) runs = runs.flatMap(([p, q]) => (n <= p || m >= q ? [[p, q]] : [[p, m], [n, q]].filter(([c, d]) => d - c > 5))); return runs;
}
/** Skirting or tiles on one step of a slanted or round wall. */
function lineOn(s, mat, room, a, b, [from, to], z0, z1, t = thick) { const l = far(a, b), n = outward(room, a, b), m = mix(a, b, (from + to) / 2 / l); s.at({ x: m[0] - (n[0] * t) / 2, y: m[1] - (n[1] * t) / 2, turn: turnOf([-n[0], -n[1]]) }).box(mat, (to - from) * M, (z1 - z0) * M, t * M, 0, z0 * M, 0, { long: 1 }); }
const turnOf = (n) => (Math.atan2(n[0], n[1]) * 180) / Math.PI;
/** Floor pictures run on from room to room. */
function floor(s, mat, q) { const w = (q[2] - q[0]) * M, d = (q[3] - q[1]) * M, g = new PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(((q[0] + q[2]) / 2) * M, 0, ((q[1] + q[3]) / 2) * M); s.put(mat, g, 0, 0, 0, { world: true, long: 2 }); }

/** Where a door in a slanted wall stands: its middle and turn, its width, its floor, and the side a room is on. */
function doorway(flat, o) {
  const room = flat.rooms.find((r) => r.id === o.a) || flat.rooms.find((r) => r.id === o.b), [a, b] = [o.path[0], o.path.at(-1)], n = outward(room, a, b), m = mix(a, b, 0.5), mid = (o.reach[1] - o.reach[0]) / 2, x = m[0] + n[0] * mid, y = m[1] + n[1] * mid, face = (b[0] - a[0]) * n[1] - (b[1] - a[1]) * n[0] > 0 ? n : [-n[0], -n[1]];
  return { x, y, turn: turnOf(face), w: far(a, b), quad: band(room, [a, b], o.reach[0], o.reach[1]).flatMap(triangles), side: (r) => ([100, 200, 300].some((d) => onFloor(r, x + face[0] * (d + mid), y + face[1] * (d + mid))) ? 1 : -1) };
}
/** A window in a bend as flat panes, one for every step of the wall. */
function panes(flat, w) { const room = flat.rooms.find((r) => r.id === w.room), all = steps(w); return all.map(([a, b]) => { const n = outward(room, a, b), m = mix(a, b, 0.5); return { ...w, len: far(a, b), wide: all.length > 1 ? 0.5 : 2.6, at3: { x: m[0] + n[0] * 60, y: m[1] + n[1] * 60, turn: turnOf([-n[0], -n[1]]) } }; }); }

/**
 * Build the whole flat. Returns { group, ceiling, outside, lamps, box }.
 * The ceiling and the view outside are kept apart: they are only shown from inside a room.
 */
export function buildModel(flat, items, look, materials) {
  const s = new Shop(), up = new Shop(), sky = new Shop(), home = { x: 0, y: 0, turn: 0 }; s.at(home); up.at(home); sky.at(home);
  for (const b of buildWalls(flat)) { if (b[7]) { s.put('wall', prism(b[7], b[4], b[5]), 0, 0, 0, { world: true }); if (b[5] === CEILING) s.put('cut', sheet(triangles(b[7]), TOP + 0.001, true), 0, 0, 0, { world: true }); continue; } rect(s, 'wall', b, b[4], b[5]); if (b[5] === CEILING) { const g = new PlaneGeometry((b[2] - b[0]) * M, (b[3] - b[1]) * M); g.rotateX(-Math.PI / 2); s.put('cut', g, ((b[0] + b[2]) / 2) * M, TOP + 0.001, ((b[1] + b[3]) / 2) * M); } }
  for (const room of flat.rooms) {
    const wet = room.kind === 'bath', tiled = ['kitchen', 'yard', 'store', 'shelter', 'balcony'].includes(room.kind), edges = wallEdges(room), ground = wet ? 'bathfloor' : tiled ? 'wetfloor' : 'floor';
    for (const p of patches(room)) { const t = triangles(p); s.put(ground, sheet(t, 0, true), 0, 0, 0, { world: true, long: 2 }); up.put('ceiling', sheet(t, TOP - 0.002, false), 0, 0, 0, { world: true }); }
    for (const b of room.bends || []) for (const [i, q] of b.wall.slice(1).entries()) { const p = b.wall[i]; if (wet) { for (const [z0, z1] of [[0, 1400], [1400, DOOR], [DOOR, CEILING - 1]]) for (const run of clearSteps(flat, room, p, q, z0 + 1, z1)) lineOn(s, 'bath', room, p, q, run, z0, z1); } else if (room.kind !== 'shelter' && room.kind !== 'store') for (const run of clearSteps(flat, room, p, q, 0, 70)) lineOn(s, 'trim', room, p, q, run, 0, 70, 12); }
    if (room.bends) s.at(home);
    for (const q of room.rects) {
      floor(s, ground, q); const g = new PlaneGeometry((q[2] - q[0]) * M, (q[3] - q[1]) * M); g.rotateX(Math.PI / 2); up.put('ceiling', g, ((q[0] + q[2]) / 2) * M, TOP - 0.002, ((q[1] + q[3]) / 2) * M);
      const nx = Math.max(1, Math.round((q[2] - q[0]) / 1700)), ny = Math.max(1, Math.round((q[3] - q[1]) / 1700)); if (q[2] - q[0] > 900 && q[3] - q[1] > 900) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x = q[0] + ((i + 0.5) * (q[2] - q[0])) / nx, y = q[1] + ((j + 0.5) * (q[3] - q[1])) / ny; up.rod('white', 0.05, 0.008, x * M, TOP - 0.01, y * M, 0.05, 24).rod('glow', 0.036, 0.006, x * M, TOP - 0.013, y * M, 0.036, 24); }
    }
    for (const e of edges) { if (wet) { for (const [z0, z1] of [[0, 1400], [1400, DOOR], [DOOR, CEILING - 1]]) for (const run of clearRuns(flat, room, e, z0 + 1, z1)) line(s, 'bath', e, run, z0, z1); } else if (room.kind !== 'shelter' && room.kind !== 'store') for (const run of clearRuns(flat, room, e, 0, 70)) line(s, 'trim', e, run, 0, 70, 12); }
  }
  for (const o of flat.openings) {
    if (!o.gap) continue; const [a, b] = o.gap, deep = b - a, kinds = [o.a, o.b].map((id) => (flat.rooms.find((r) => r.id === id) || { kind: 'out' }).kind), box = o.dir === 'x' ? [o.from, a, o.to, b] : [a, o.from, b, o.to];
    const slant = o.path && doorway(flat, o); if (slant) s.put('floor', sheet(slant.quad, 0, true), 0, 0, 0, { world: true, long: 2 }); else floor(s, 'floor', box); if (o.wide || o.to - o.from > 1500) continue;
    const w = (slant ? slant.w : o.to - o.from) * M, t = deep * M, frame = kinds.includes('out') ? 'wood' : 'trim'; s.at(slant || { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, turn: o.dir === 'x' ? 0 : 90 });
    for (const e of [-1, 1]) s.box(frame, 0.035, DOOR * M, t + 0.03, e * (w / 2 - 0.0175), 0, 0); s.box(frame, w, 0.035, t + 0.03, 0, DOOR * M - 0.035, 0);
    const shut = kinds.some((k) => ['out', 'bath', 'shelter', 'store'].includes(k)), leaf = kinds.includes('out') ? 'wood' : 'trim', lw = w - 0.075; 
    if (shut) s.box(leaf, lw, DOOR * M - 0.045, 0.04, 0, 0.006, 0, { long: 1 }).rod('metal', 0.011, 0.12, lw / 2 - 0.1, 1, 0.045, 0.011, 12, { rz: 1.5708 }).rod('metal', 0.011, 0.12, lw / 2 - 0.1, 1, -0.045, 0.011, 12, { rz: 1.5708 });
    else { // opens into the private side, and stops short of the wall
      const inner = flat.rooms.find((r) => (r.id === o.a || r.id === o.b) && !['living', 'hall'].includes(r.kind)); if (!inner) { s.at(home); continue; }
      const cy = inner.rects.reduce((v, q) => v + (o.dir === 'x' ? q[1] + q[3] : q[0] + q[2]) / 2, 0) / inner.rects.length, side = slant ? slant.side(inner) : Math.sign(cy - (a + b) / 2) || 1, z = side * (t / 2 + lw / 2);
      const near = (at) => Math.min(...edgesOf(inner.rects).filter((e) => e.dir !== o.dir).map((e) => Math.abs(e.at - at))), end = (near(o.from) < near(o.to) ? -1 : 1) * (o.dir === 'x' ? 1 : -1), x = end * (w / 2 - 0.05);
      s.box(leaf, 0.04, DOOR * M - 0.045, lw, x, 0.006, z, { long: 1 }).rod('metal', 0.011, 0.12, x - end * 0.045, 1, side * (t / 2 + lw - 0.12), 0.011, 12, { rx: 1.5708 });
    }
    s.at(home);
  }
  for (const o of flat.windows) for (const w of o.path ? panes(flat, o) : [o]) {
    const len = (w.at3 ? w.len : w.to - w.from) * M, z0 = (w.sill || 900) * M, h = ((w.head || 2350) - (w.sill || 900)) * M, deep = Math.max(80, w.depth || 110) * M, at = w.at + w.out * 60, p = w.at3 || { x: w.dir === 'x' ? (w.from + w.to) / 2 : at, y: w.dir === 'x' ? at : (w.from + w.to) / 2, turn: w.dir === 'x' ? (w.out > 0 ? 180 : 0) : w.out > 0 ? 270 : 90 }, f = 0.045, n = Math.max(1, Math.round(len / 0.75));
    s.at(p).box('black', len, f, 0.05, 0, z0, 0).box('black', len, f, 0.05, 0, z0 + h - f, 0); for (let i = 0; i <= n; i++) s.box('black', i % n ? 0.03 : f, h, 0.05, -len / 2 + (i * len) / n + (i === 0 ? f / 2 : i === n ? -f / 2 : 0), z0, 0);
    s.box('glass', len - 0.05, h - 0.06, 0.006, 0, z0 + 0.03, 0).box('top', len, 0.02, deep * 0.5 + 0.03, 0, z0 - 0.02, 0.05);
    const g = new PlaneGeometry(len + (w.wide ?? 2.6), 3.4), uv = g.attributes.uv.clone(); sky.at(p).put('sky', g, 0, 1.55, -deep - 0.75); const last = sky.bins.get('sky').at(-1); const src = g.index ? g.toNonIndexed().attributes.uv : uv; last.setAttribute('uv', new BufferAttribute(new Float32Array(src.array), 2));
  }
  s.at(home); const lamps = [];
  for (const p of items) { const make = PIECES[p.type]; if (!make) throw new Error('No model for ' + p.type); s.at(p); s.lamp = null; make(s, p, look); if (s.lamp) for (const [x, y, z] of s.lamp) { const a = (p.turn * Math.PI) / 180; lamps.push({ room: p.room, big: p.type === 'pendant', x: p.x * M + x * Math.cos(a) + z * Math.sin(a), y, z: p.y * M - x * Math.sin(a) + z * Math.cos(a) }); } }
  const group = new Group(), ceiling = new Group(), outside = new Group(); group.add(...s.meshes(materials)); ceiling.add(...up.meshes(materials)); outside.add(...sky.meshes(materials)); group.add(ceiling, outside);
  const all = flat.rooms.flatMap((r) => [...r.rects, ...patches(r).map(boxAround)]), box = [Math.min(...all.map((q) => q[0])) * M, Math.min(...all.map((q) => q[1])) * M, Math.max(...all.map((q) => q[2])) * M, Math.max(...all.map((q) => q[3])) * M];
  return { group, ceiling, outside, lamps, box };
}
export const PIECE_NAMES = Object.keys(PIECES);
