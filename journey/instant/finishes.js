// Home & Me instant design: the finishes, drawn in the browser so nothing has to be downloaded.
// Every picture repeats without a seam and knows how many metres it covers.
import { CanvasTexture, Color, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from './vendor/three.js';

/** Same numbers every time, so a design looks the same on the next visit. */
export function dice(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Smooth noise from -1 to 1 that repeats every px by py cells. */
function noise(px, py, seed) {
  const r = dice(seed), g = Float32Array.from({ length: px * py }, () => r() * 2 - 1), f = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y), a = f(x - i), b = f(y - j), at = (m, n) => g[(((n % py) + py) % py) * px + (((m % px) + px) % px)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
function cloud(n, seed) { const l = [1, 2, 4, 8].map((k, i) => [noise(n * k, n * k, seed + i), 0.5 ** i]); return (u, v) => l.reduce((t, [f, a]) => t + f(u, v) * a, 0); }

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const css = (c, k = 1) => `rgb(${c.map((v) => Math.max(0, Math.min(255, Math.round(v * k)))).join()})`;
export const blend = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export const lightness = (hex) => { const [r, g, b] = rgb(hex); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };

function sheet(size) { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d', { willReadFrequently: true })]; }
/** The light and dark of each pattern. It does not depend on the colour, so it is worked out once and kept. */
const shades = new Map();
function shadeOf(name, S, make) {
  if (!shades.has(name)) { const shade = make(), k = new Float32Array(S * S); for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) k[i] = shade(x / S, y / S); shades.set(name, k); }
  return shades.get(name);
}
/** Multiply every dot by its shade. make() gives the shade(u, v) of the named pattern. */
function grade(ctx, S, name, make) {
  const k = shadeOf(name, S, make), im = ctx.getImageData(0, 0, S, S), d = im.data;
  for (let i = 0, p = 0; i < k.length; i++, p += 4) { d[p] *= k[i]; d[p + 1] *= k[i]; d[p + 2] *= k[i]; }
  ctx.putImageData(im, 0, 0);
}
/** Wood grain along v: long thin streaks. */
function grain(seed) { const a = noise(90, 3, seed), b = noise(26, 2, seed + 1), c = noise(240, 8, seed + 2), w = noise(3, 3, seed + 3); return (u, v) => 1 + 0.05 * a(u + 0.012 * w(u, v), v) + 0.06 * b(u + 0.03 * w(u, v), v) + 0.035 * c(u, v); }

const DRAW = {
  wood(ctx, S, hex) { ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S); grade(ctx, S, 'wood', () => grain(5)); return 1.1; },
  plank(ctx, S, hex) {
    const c = rgb(hex), n = 8, w = S / n, r = dice(9), tone = [];
    for (let i = 0; i < n; i++) { const cut = r() * S; for (const k of [0, 1]) { ctx.fillStyle = css(c, 0.9 + r() * 0.17); ctx.fillRect(i * w, k ? 0 : cut, w, k ? cut : S - cut); } tone.push(cut); }
    grade(ctx, S, 'plank', () => grain(11));
    ctx.fillStyle = css(c, 0.55); for (let i = 0; i < n; i++) { ctx.fillRect(i * w, 0, 1.5, S); ctx.fillRect(i * w, tone[i], w, 1.5); ctx.fillRect(i * w, 0, w, 1.5); }
    return 1.5;
  },
  herring(ctx, S, hex) {
    const c = rgb(hex), k = 5, w = S / (2 * k), L = S / 2, r = dice(4), edge = css(c, 0.6);
    const tones = Array.from({ length: 4 * k }, () => 0.86 + r() * 0.22), streak = (x, y, a, b, along) => { for (let i = 0; i < 9; i++) { ctx.fillStyle = `rgba(${r() > 0.5 ? '255,240,220' : '40,20,5'},${0.03 + r() * 0.05})`; const t = r(); if (along) ctx.fillRect(x, y + t * b, a, 1 + r() * 2); else ctx.fillRect(x + t * a, y, 1 + r() * 2, b); } };
    for (let i = 0; i < 2 * k; i++) for (const j of [0, 1]) for (const vert of [0, 1]) {
      const ox = i * w + j * L, oy = i * w - j * L + (vert ? w : 0), a = vert ? w : L, b = vert ? L : w;
      for (const dx of [-2, -1, 0, 1]) for (const dy of [-2, -1, 0, 1, 2]) { const x = ox + dx * S, y = oy + dy * S; if (x > S || y > S || x + a < 0 || y + b < 0) continue; ctx.fillStyle = css(c, tones[(i + j * 7 + vert * 13) % tones.length]); ctx.fillRect(x, y, a, b); streak(x, y, a, b, !vert); ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.strokeRect(x, y, a, b); }
    }
    return 1.2;
  },
  tile(ctx, S, hex) {
    const c = rgb(hex), r = dice(3); for (const x of [0, 1]) for (const y of [0, 1]) { ctx.fillStyle = css(c, 0.97 + r() * 0.05); ctx.fillRect(x * S / 2, y * S / 2, S / 2, S / 2); }
    grade(ctx, S, 'tile', () => { const f = cloud(4, 8); return (u, v) => 1 + 0.025 * f(u, v); }); ctx.fillStyle = css(c, 0.8); for (const k of [0, 1]) { ctx.fillRect(k * S / 2, 0, 2, S); ctx.fillRect(0, k * S / 2, S, 2); } return 1.2;
  },
  screed(ctx, S, hex) { ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S); grade(ctx, S, 'screed', () => { const a = cloud(3, 21), b = cloud(14, 27); return (u, v) => 1 + 0.07 * a(u, v) + 0.03 * b(u, v); }); return 3; },
  stone(ctx, S, hex) { ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S); grade(ctx, S, 'stone', () => { const a = cloud(5, 31), b = noise(170, 170, 33); return (u, v) => 1 + 0.035 * a(u, v) + 0.03 * b(u, v); }); return 1.4; },
  marble(ctx, S, hex) {
    const dark = lightness(hex) < 0.4; ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S);
    grade(ctx, S, dark ? 'dark marble' : 'marble', () => { const a = cloud(2, 41), b = cloud(3, 47), c = cloud(4, 53); return (u, v) => { const vein = (f, k) => Math.max(0, 1 - Math.abs(f(u + 0.09 * c(u, v), v + 0.09 * b(u, v))) * k); const t = 0.2 * vein(a, 26) ** 2 + 0.1 * vein(b, 34) ** 2; return (1 + 0.035 * c(u, v)) * (dark ? 1 + 3 * t : 1 - t); }; }); return 2.4;
  },
  terrazzo(ctx, S, hex) {
    const r = dice(61), c = rgb(hex), set = ['#b8794f', '#7f8f86', '#d9b98a', '#f7f3ea', '#8a7f78', '#c9a08e']; ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1500; i++) { const x = r() * S, y = r() * S, k = 1.5 + r() ** 3 * 9, n = 5, turn = r() * 6, l = Array.from({ length: n }, (_, j) => [Math.cos(turn + (j * 6.28) / n) * k * (0.6 + r() * 0.6), Math.sin(turn + (j * 6.28) / n) * k * (0.6 + r() * 0.6)]); ctx.fillStyle = r() < 0.35 ? css(c, 0.82 + r() * 0.1) : set[Math.floor(r() * set.length)]; for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) { if (x + dx < -12 || x + dx > S + 12 || y + dy < -12 || y + dy > S + 12) continue; ctx.beginPath(); l.forEach(([p, q], j) => ctx[j ? 'lineTo' : 'moveTo'](x + dx + p, y + dy + q)); ctx.fill(); } }
    return 1.2;
  },
  encaustic(ctx, S, hex) {
    const n = 4, w = S / n, light = '#f3ede0', deep = blend(hex, '#20303a', 0.45);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      ctx.save(); ctx.translate((i + 0.5) * w, (j + 0.5) * w); ctx.fillStyle = light; ctx.fillRect(-w / 2, -w / 2, w, w);
      for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = hex; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(w * 0.27, -w * 0.12, w * 0.4, -w * 0.4); ctx.quadraticCurveTo(w * 0.12, -w * 0.27, 0, 0); ctx.fill(); ctx.fillStyle = deep; ctx.beginPath(); ctx.arc(w / 2, w / 2, w * 0.17, 0, 7); ctx.fill(); ctx.fillStyle = light; ctx.beginPath(); ctx.arc(w / 2, w / 2, w * 0.09, 0, 7); ctx.fill(); ctx.fillStyle = deep; ctx.beginPath(); ctx.arc(w * 0.31, 0, w * 0.045, 0, 7); ctx.fill(); }
      ctx.fillStyle = deep; ctx.beginPath(); ctx.arc(0, 0, w * 0.06, 0, 7); ctx.fill(); ctx.restore(); ctx.strokeStyle = 'rgba(90,80,70,.35)'; ctx.lineWidth = 1; ctx.strokeRect(i * w, j * w, w, w);
    }
    return 0.8;
  },
  cloth(ctx, S, hex) { ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S); grade(ctx, S, 'cloth', () => { const a = noise(S / 4, S / 4, 71), b = cloud(4, 73); return (u, v) => { const i = Math.floor(u * S / 4), j = Math.floor(v * S / 4); return 1 + ((i + j) % 2 ? 0.05 : -0.05) + 0.07 * a(u, v) + 0.03 * b(u, v); }; }); return 0.7; },
  carpet(ctx, S, hex) { ctx.fillStyle = hex; ctx.fillRect(0, 0, S, S); grade(ctx, S, 'carpet', () => { const a = noise(170, 170, 81), b = cloud(6, 83); return (u, v) => 1 + 0.16 * a(u, v) + 0.05 * b(u, v); }); return 0.9; },
};

const SHINE = { wood: 0.55, plank: 0.5, herring: 0.45, tile: 0.32, screed: 0.6, stone: 0.4, marble: 0.16, terrazzo: 0.25, encaustic: 0.5, cloth: 0.95, carpet: 1 };

/** Remembers what it has drawn: the same finish is only made once. */
export class Finishes {
  constructor(sharp = 4) { this.kept = new Map(); this.sharp = sharp; }
  picture(pattern, hex) {
    const key = pattern + hex; if (this.kept.has(key)) return this.kept.get(key);
    const S = ['plank', 'herring', 'terrazzo', 'marble'].includes(pattern) ? 1024 : 512, [c, ctx] = sheet(S), metres = DRAW[pattern](ctx, S, hex), t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(1 / metres, 1 / metres); t.colorSpace = SRGBColorSpace; t.anisotropy = this.sharp; this.kept.set(key, t); return t;
  }
  finish(pattern, hex, more = {}) {
    if (!DRAW[pattern]) return new MeshStandardMaterial({ color: hex, roughness: 0.85, ...more });
    const map = this.picture(pattern, hex), soft = pattern === 'cloth' || pattern === 'carpet';
    return new MeshStandardMaterial({ map, roughness: SHINE[pattern], ...(soft ? { bumpMap: map, bumpScale: pattern === 'carpet' ? 3 : 1 } : {}), ...more });
  }
  /** What is seen through the windows: soft sky, far blocks and trees. */
  outside() {
    if (this.kept.has('outside')) return this.kept.get('outside');
    const S = 512, [c, ctx] = sheet(S), g = ctx.createLinearGradient(0, 0, 0, S), r = dice(15); g.addColorStop(0, '#bcd8ee'); g.addColorStop(0.6, '#e9f1f4'); g.addColorStop(1, '#e6ecdf'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); ctx.filter = 'blur(3px)';
    for (let i = 0; i < 9; i++) { const x = r() * S, w = 40 + r() * 70, h = 90 + r() * 110, y = S * 0.82 - h; ctx.fillStyle = ['#dfe0dc', '#d5dadb', '#e6ddd0'][i % 3]; ctx.fillRect(x, y, w, h); ctx.fillStyle = 'rgba(110,130,145,.35)'; for (let k = y + 8; k < y + h; k += 11) ctx.fillRect(x + 4, k, w - 8, 4); }
    ctx.filter = 'blur(5px)'; for (let i = 0; i < 90; i++) { ctx.fillStyle = ['#8aa878', '#7a9b6d', '#9db98a'][i % 3]; ctx.beginPath(); ctx.arc(r() * S, S * (0.86 + r() * 0.16), 14 + r() * 24, 0, 7); ctx.fill(); }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; this.kept.set('outside', t); return t;
  }
}

/** All materials of one design, by the names the furniture uses. */
export function materialsFor(look, F) {
  const wooden = ['plank', 'herring'].includes(look.floor[0]), flat = (color, roughness = 0.6, more) => new MeshStandardMaterial({ color, roughness, ...more }), metal = (c) => flat(c, lightness(c) < 0.3 ? 0.5 : 0.28, { metalness: lightness(c) < 0.3 ? 0.4 : 0.9 });
  const wall = blend(look.wall, '#ffffff', 0.1), [fp, fc] = look.feature, glow = new Color(look.light);
  const front = look.front ? flat(look.front, 0.45) : F.finish('wood', look.wood);
  return {
    wall: flat(wall, 0.92), cut: flat(blend(look.wall, '#3a3836', 0.72), 0.9), ceiling: flat(lightness(look.wall) < 0.45 ? blend(look.wall, '#ffffff', 0.25) : '#faf9f6', 0.95, { emissive: lightness(look.wall) < 0.45 ? '#4a4642' : '#fff6ea', emissiveIntensity: 0.16 }), trim: flat(blend(look.wall, '#ffffff', 0.5), 0.6),
    floor: F.finish(...look.floor), wetfloor: wooden ? F.finish('tile', blend(look.wall, '#8f8a82', 0.42)) : F.finish(...look.floor), bath: F.finish(look.bath[0], look.bath[1]), bathfloor: F.finish('stone', blend(look.bath[1], '#5d5a56', 0.35)),
    wood: F.finish('wood', look.wood), front, top: F.finish(...look.top, { roughness: 0.25 }), sofa: F.finish('cloth', look.sofa), cushion: F.finish('cloth', blend(look.sofa, '#ffffff', 0.25)), accent: F.finish('cloth', look.accent), chair: look.chair === look.wood ? F.finish('wood', look.wood) : flat(look.chair),
    bed: F.finish('cloth', look.bed), pillow: flat(blend(look.bed, '#ffffff', 0.55), 0.95), curtain: flat(look.curtain, 1, { side: 2 }), sheer: flat(blend(look.curtain, '#ffffff', 0.7), 1, { side: 2, transparent: true, opacity: 0.5, depthWrite: false, emissive: '#fff8ee', emissiveIntensity: 0.12 }), rug: F.finish('carpet', look.rug), metal: metal(look.metal), steel: metal('#c6c8ca'),
    feature: fp === 'slat' ? F.finish('wood', fc) : fp === 'plain' || fp === 'panel' || fp === 'arch' ? flat(fc, 0.8) : F.finish(fp, fc), back: flat(blend(fc, '#1c1917', 0.62), 0.9),
    white: flat('#f4f3f0', 0.35), china: new MeshPhysicalMaterial({ color: '#fbfaf8', roughness: 0.12, clearcoat: 0.6 }), black: flat('#1d1c1e', 0.35), screen: flat('#0c0d10', 0.12), mirror: flat('#eef2f2', 0.02, { metalness: 1 }), leaf: flat('#5f7f4c', 0.75, { side: 2 }), leaf2: flat('#44663f', 0.75, { side: 2 }), pot: flat(blend(look.wall, look.wood, 0.35), 0.8), art: F.finish('stone', blend(look.accent, look.wall, 0.55)), paper: flat('#fbf9f4', 0.9), shade: new MeshStandardMaterial({ color: look.light, emissive: glow, emissiveIntensity: 1.1, roughness: 0.9 }),
    glow: new MeshBasicMaterial({ color: glow.clone().multiplyScalar(2.6) }), glass: new MeshPhysicalMaterial({ color: '#e4eff0', roughness: 0.03, transparent: true, opacity: 0.16, depthWrite: false }), sky: new MeshBasicMaterial({ map: F.outside(), color: new Color(1.5, 1.5, 1.5) }),
    book1: flat(look.accent, 0.8), book2: flat('#e9e1d2', 0.8), book3: flat(blend(look.sofa, '#4a4038', 0.4), 0.8),
  };
}
