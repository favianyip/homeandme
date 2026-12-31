// Home & Me instant design: shows the model. While the camera moves it draws quickly; when it rests, it keeps
// adding light from many directions until the picture has soft shadows, like a slow studio render.
import { ACESFilmicToneMapping, Color, CubeCamera, DirectionalLight, FloatType, HalfFloatType, HemisphereLight, MathUtils, Mesh, NoBlending, NoToneMapping, OrbitControls, OrthographicCamera, PCFShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, PointLight, RoomEnvironment, Scene, ShaderMaterial, Vector3, WebGLCubeRenderTarget, WebGLRenderTarget, WebGLRenderer } from './vendor/three.js';
import { furnish, viewpoints } from './layout.js';
import { lookFor } from './looks.js';
import { Finishes, lightness, materialsFor } from './finishes.js';
import { buildModel } from './model.js';

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const COPY = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export class DesignView {
  constructor(canvas, { passes = 96, onRest = () => {} } = {}) {
    this.canvas = canvas; this.passes = passes; this.onRest = onRest;
    const r = this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.toneMapping = ACESFilmicToneMapping;
    this.scene = new Scene(); this.maker = new PMREMGenerator(r); this.studio = this.maker.fromScene(new RoomEnvironment(), 0.04).texture; this.scene.environment = this.studio;
    this.fill = new HemisphereLight(0xffffff, 0xffffff, 1); this.sun = new DirectionalLight(0xffffff, 1); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.006; this.lamps = [0, 1, 2].map(() => new PointLight(0xffffff, 0, 5, 2)); this.scene.add(this.fill, this.sun, this.sun.target, ...this.lamps);
    this.finishes = new Finishes(Math.min(8, r.capabilities.getMaxAnisotropy())); this.camera = new PerspectiveCamera(35, 1, 0.05, 80); this.orbit = new OrbitControls(this.camera, canvas); Object.assign(this.orbit, { enableDamping: true, dampingFactor: 0.12, maxPolarAngle: 1.35, enabled: true }); this.orbit.addEventListener('change', () => this.stir());
    this.kind = r.extensions.has('EXT_color_buffer_float') ? FloatType : HalfFloatType; this.mode = 'overview'; this.quad = new Mesh(new PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.flat2d = new OrthographicCamera(-1, 1, 1, -1, 0, 1); this.sheet = new Scene(); this.sheet.add(this.quad);
    this.mix = new ShaderMaterial({ uniforms: { now: { value: null }, sum: { value: null }, k: { value: 1 } }, vertexShader: COPY, fragmentShader: 'varying vec2 vUv; uniform sampler2D now, sum; uniform float k; void main(){ gl_FragColor = mix(texture2D(sum, vUv), min(texture2D(now, vUv), vec4(12.0)), k); }', blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false });
    this.show2d = new ShaderMaterial({ uniforms: { sum: { value: null } }, vertexShader: COPY, fragmentShader: 'varying vec2 vUv; uniform sampler2D sum; void main(){ gl_FragColor = vec4(texture2D(sum, vUv).rgb, 1.0); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', blending: NoBlending, depthTest: false, depthWrite: false });
    this.tick = this.tick.bind(this); this.bindLook(); this.resize();
  }

  /* ---------- content ---------- */
  setDesign(flat, theme, lookId) {
    const same = this.flat === flat && this.theme === theme; this.flat = flat; this.theme = theme; this.look = lookFor(lookId);
    if (!same) this.items = furnish(flat, theme); this.views = viewpoints(flat, this.items);
    if (this.model) this.clearModel(); this.materials = materialsFor(this.look, this.finishes); this.model = buildModel(flat, this.items, this.look, this.materials); this.scene.add(this.model.group);
    const [a, b, c, d] = this.model.box; this.mid = new Vector3((a + c) / 2, 0.6, (b + d) / 2); this.reach = Math.hypot(c - a, d - b) / 2 + 0.6;
    const s = this.sun.shadow.camera; s.left = s.bottom = -this.reach; s.right = s.top = this.reach; s.near = 1; s.far = 40; s.updateProjectionMatrix(); this.sun.target.position.copy(this.mid); this.sun.target.updateMatrixWorld();
    if (this.mode === 'room') { const v = this.views.find((q) => q.room === this.at) || this.views[0]; if (v) this.enter(v.room); else this.overview(); } else this.overview(this.placed); this.placed = true;
  }
  clearModel() { this.scene.remove(this.model.group); this.model.group.traverse((o) => o.geometry && o.geometry.dispose()); for (const m of Object.values(this.materials)) m.dispose(); this.model = null; }

  /* ---------- cameras ---------- */
  overview(keep = false) {
    const from = this.mode; this.mode = 'overview'; this.at = null; this.orbit.enabled = true; this.camera.fov = 32; this.camera.near = 0.5; this.model.ceiling.visible = this.model.outside.visible = false; this.scene.background = new Color('#efece5');
    if (!keep || from !== 'overview') { const way = new Vector3(0.12, 1, 0.55).normalize(), [a, b, c, d] = this.model.box, ends = [0, 2.6].flatMap((h) => [[a, b], [c, b], [a, d], [c, d]].map(([x, z]) => new Vector3(x, h, z))); let far = this.reach; this.orbit.target.copy(this.mid);
      // step back until every corner of the flat is on the picture, above the row of room buttons
      this.camera.updateProjectionMatrix(); for (let i = 0; i < 80; i++, far *= 1.04) { this.camera.position.copy(this.mid).addScaledVector(way, far); this.camera.lookAt(this.mid); this.camera.updateMatrixWorld(); if (ends.every((p) => { const q = p.clone().project(this.camera); return Math.abs(q.x) < 0.95 && q.y < 0.93 && q.y > -0.8; })) break; }
      this.orbit.minDistance = 3; this.orbit.maxDistance = far * 1.5; }
    this.camera.updateProjectionMatrix(); this.orbit.update(); this.setLight(); this.stir();
  }
  enter(roomId) {
    const v = this.views.find((q) => q.room === roomId); if (!v) return; this.mode = 'room'; this.at = roomId; this.orbit.enabled = false; this.camera.near = 0.05; this.model.ceiling.visible = this.model.outside.visible = true; this.scene.background = new Color('#dfe9ee');
    this.eye = v; this.yaw = Math.atan2(v.tx - v.x, v.ty - v.y); this.pitch = v.kind === 'bath' ? -0.24 : -0.1; this.aim(); this.setLight(); this.mirror(); this.stir();
  }
  aim() { const c = this.camera, tall = c.aspect < 1; c.fov = tall ? 76 : this.eye.kind === 'bath' ? 72 : 54; c.position.set(this.eye.x / 1000, 1.42, this.eye.y / 1000); c.lookAt(c.position.x + Math.sin(this.yaw) * Math.cos(this.pitch), c.position.y + Math.sin(this.pitch), c.position.z + Math.cos(this.yaw) * Math.cos(this.pitch)); c.updateProjectionMatrix(); }
  /** Inside a room, dragging turns the head. */
  bindLook() {
    let last = null; const c = this.canvas; c.addEventListener('pointerdown', (e) => { if (this.mode === 'room') { last = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); } });
    c.addEventListener('pointermove', (e) => { if (!last || this.mode !== 'room') return; this.turn((e.clientX - last[0]) * 0.0045, (e.clientY - last[1]) * 0.0035); last = [e.clientX, e.clientY]; }); for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { last = null; });
  }
  turn(x, y) { this.yaw += x; this.pitch = MathUtils.clamp(this.pitch + y, -0.7, 0.5); this.aim(); this.stir(); }

  /* ---------- light ---------- */
  setLight() {
    const room = this.mode === 'room', dark = 1 - lightness(this.look.wall), warm = new Color(this.look.light), floor = this.materials.floor.map ? new Color(this.look.floor[1]) : new Color('#ccc'); this.fill.color.set(room ? '#fff6ea' : '#ffffff'); this.fill.groundColor.copy(floor).lerp(new Color('#ffffff'), 0.45);
    this.scene.environment = this.studio; this.scene.environmentIntensity = room ? 0.24 : 0.2; this.base = room ? 0.45 : 0.42; this.renderer.toneMappingExposure = (room ? 1.05 : 0.95) + dark * 0.85 + (room && !this.flat.windows.some((q) => q.room === this.at && q.to - q.from > 900) ? 0.4 : 0);
    const list = this.model.lamps.filter((l) => !room || l.room === this.at).sort((a, b) => b.big - a.big); this.lamps.forEach((p, i) => { const l = room ? list[i] : null; p.intensity = l ? (l.big ? 2.2 : 0.9) : 0; p.color.copy(warm); if (l) p.position.set(l.x, l.y, l.z); });
    // the sun comes through the window that lights this room
    const w = this.flat.windows.filter((q) => !room || q.room === this.at).sort((a, b) => b.to - b.from - (a.to - a.from))[0]; let a = 2.3; if (w) a = w.dir === 'x' ? (w.out > 0 ? 0.55 : Math.PI - 0.55) : (w.out > 0 ? Math.PI / 2 - 0.55 : -Math.PI / 2 + 0.55); this.sunAt = new Vector3(Math.sin(a) * Math.cos(0.62), Math.sin(0.62), Math.cos(a) * Math.cos(0.62)); if (!room) this.sunAt.set(-0.45, 0.85, 0.35).normalize();
  }
  /** Photograph the room in all directions once, so mirrors, metal and shade show this room and take on its colours. */
  mirror() {
    const r = this.renderer, before = r.toneMapping, cube = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: false }), cam = new CubeCamera(0.1, 30, cube), all = this.flat.rooms.find((q) => q.id === this.at).rects, big = all.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
    this.scene.environment = this.studio; cam.position.set((this.eye.x * 0.5 + (big[0] + big[2]) * 0.25) / 1000, 1.35, (this.eye.y * 0.5 + (big[1] + big[3]) * 0.25) / 1000); this.scene.add(cam); this.lightNumber(0, true); r.toneMapping = NoToneMapping; cam.update(r, this.scene); r.toneMapping = before; this.scene.remove(cam);
    if (this.around) this.around.dispose(); this.around = this.maker.fromCubemap(cube.texture); this.scene.environment = this.around.texture; this.scene.environmentIntensity = 0.55; cube.dispose();
  }
  /** One light of the many: every fourth is the sun, the others come from all over the sky. */
  lightNumber(i, moving) {
    const sun = this.sun, room = this.mode === 'room', dir = new Vector3(), up = this.model.ceiling; this.fill.intensity = this.base;
    if (!moving && i % 4 === 3) { const k = (i - 3) / 4 + 1; dir.copy(this.sunAt).add(new Vector3(halton(k, 2) - 0.5, halton(k, 3) - 0.5, halton(k, 5) - 0.5).multiplyScalar(0.07)); sun.color.set('#ffe9cc'); sun.intensity = (room ? 3.4 : 2.0) * 4; up.children.forEach((m) => { m.castShadow = true; }); }
    else { const u = moving ? 0.16 : halton(i + 1, 2), v = moving ? 0.62 : halton(i + 1, 3), y = Math.sqrt(1 - u * 0.94), q = Math.sqrt(1 - y * y); dir.set(Math.cos(v * 6.2832) * q, y, Math.sin(v * 6.2832) * q); sun.color.set('#fff8ef'); sun.intensity = moving ? (room ? 1.9 : 2.3) : (room ? 1.9 : 1.75) * 4 / 3; up.children.forEach((m) => { m.castShadow = false; }); }
    sun.position.copy(this.mid).addScaledVector(dir, 18); sun.updateMatrixWorld();
  }

  /* ---------- drawing ---------- */
  resize(w = this.canvas.clientWidth, h = this.canvas.clientHeight, ratio = Math.min(2, window.devicePixelRatio || 1)) {
    if (!w || !h) return; const W = Math.round(w * ratio), H = Math.round(h * ratio); if (this.now && this.now.width === W && this.now.height === H) return; this.renderer.setPixelRatio(1); this.renderer.setSize(W, H, false);
    for (const t of [this.now, this.a, this.b]) if (t) t.dispose(); this.now = new WebGLRenderTarget(W, H, { type: HalfFloatType, samples: 4 }); this.a = new WebGLRenderTarget(W, H, { type: this.kind, depthBuffer: false }); this.b = this.a.clone(); this.camera.aspect = W / H; this.camera.updateProjectionMatrix(); if (this.mode === 'room' && this.eye) this.aim(); this.stir();
  }
  stir() { this.count = 0; this.moved = performance.now(); if (!this.frame && !this.held) this.frame = requestAnimationFrame(this.tick); }
  pass(material, target) { this.quad.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.sheet, this.flat2d); }
  /** Draw picture number i and mix it into the picture so far. */
  step(i, moving = false) {
    const c = this.camera, { width: W, height: H } = this.now; this.lightNumber(i, moving); if (!moving) c.setViewOffset(W, H, halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5, W, H); this.renderer.setRenderTarget(this.now); this.renderer.render(this.scene, c); if (!moving) c.clearViewOffset();
    this.mix.uniforms.now.value = this.now.texture; this.mix.uniforms.sum.value = this.a.texture; this.mix.uniforms.k.value = moving ? 1 : 1 / (i + 1); this.pass(this.mix, this.b); [this.a, this.b] = [this.b, this.a];
  }
  present() { this.show2d.uniforms.sum.value = this.a.texture; this.pass(this.show2d, null); }
  tick() {
    this.frame = 0; if (!this.model || !this.canvas.clientWidth) return; const swing = this.orbit.enabled && this.orbit.update(); const rest = performance.now() - this.moved > 140 && !swing;
    if (!rest) { this.step(0, true); this.present(); this.count = 0; } else { this.step(this.count, false); this.count++; if (this.count > 10 || this.passes < 20) this.present(); }
    if (!rest || this.count < this.passes) this.frame = requestAnimationFrame(this.tick); else this.onRest();
  }
  /** A finished picture of the current view, as a JPEG blob. */
  async picture(w = 1600, h = 1000, passes = this.passes) {
    this.held = true; cancelAnimationFrame(this.frame); this.frame = 0; const size = [this.now.width, this.now.height]; this.resize(w, h, 1);
    try { for (let i = 0; i < passes; i++) { this.step(i); if (i % 12 === 11) await new Promise((r) => setTimeout(r)); } this.present(); return await new Promise((ok) => this.canvas.toBlob(ok, 'image/jpeg', 0.92)); } finally { this.resize(size[0], size[1], 1); this.held = false; this.stir(); }
  }
  /** Stop drawing while the page shows something else. */
  sleep() { cancelAnimationFrame(this.frame); this.frame = 0; this.count = this.passes; }
  dispose() { cancelAnimationFrame(this.frame); this.held = true; if (this.model) this.clearModel(); this.orbit.dispose(); this.renderer.dispose(); }
}
