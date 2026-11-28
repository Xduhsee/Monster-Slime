// 3D battle view (three.js): tilted high-angle dungeon arena, procedural slimes/golems, effects, HTML nameplates.
import { DATA } from './data.js';
import { effectiveness, statusLabel } from './engine.js';
import { spriteTex, sheetFrame, setFrame, elIcon, stIcon, STCOL, facingOf, ELHEX } from './gfx.js';

export const ELCOL = {
  fire: 0xff6a2b, shadow: 0x7a4fd0, lightning: 0xffd93a, earth: 0xa08050, water: 0x3aa0ff, wind: 0x7fe3d0, light: 0xfff0a0,
  nature: 0x5fcf5a, magma: 0xff3d1a, storm: 0x6a8cff, venom: 0x9acd32, ice: 0x9be7ff, mud: 0x7a5a3a, crystal: 0xd070ff,
  life: 0xff8ab8, spirit: 0xc8d8ff, thorn: 0x3a8a3a, metal: 0xb0b8c8, void: 0x401060, sun: 0xffb020,
};
export const STATUS_COL = STCOL;
const ease = { out: (t) => 1 - Math.pow(1 - t, 3), inout: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), lin: (t) => t };

const SLOTS_P = [[-5.6, 3.2], [-3.2, 4.8], [-0.8, 6.2]];
const SLOTS_E = [[2.2, -1.6], [5.4, 0.2], [0.6, -4.6], [5.8, -3.6], [3.2, -6.6]];
const HERO_POS = [-8.2, 5.6];

export class View {
  constructor(THREE, container, ui) {
    this.T = THREE; this.el = container; this.ui = ui; this.actors = new Map(); this.tw = []; this.fx = []; this.speed = 1;
    this.mode = 'battle'; this.world = null; this.clock = new THREE.Clock(); this.shakeT = 0; this.shakeAmp = 0; this.hover = null; this.targetable = new Set(); this.onPick = null; this.activeUnit = null;
    const w = container.clientWidth, h = container.clientHeight;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'gl'; container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x07060c); this.scene.fog = new THREE.Fog(0x07060c, 22, 46);
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 100);
    this.camBase = new THREE.Vector3(0.6, 15.5, 15.5); this.camLook = new THREE.Vector3(0.4, 0, 0.6);
    this.layer = document.createElement('div'); this.layer.className = 'layer'; container.appendChild(this.layer);
    this.ray = new THREE.Raycaster(); this.mouse = new THREE.Vector2(); this.sparkTex = this.makeSparkTexture();
    this.buildArena(); this.hero = this.buildHero();
    addEventListener('resize', () => this.resize());
    this.renderer.domElement.addEventListener('pointermove', (e) => this.pointer(e, false));
    this.renderer.domElement.addEventListener('click', (e) => this.pointer(e, true));
    this.renderer.setAnimationLoop(() => this.frame());
  }
  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight; this.renderer.setSize(w, h);
    // Battle camera: shift the picture up by half the bottom panel so monsters are not hidden behind it.
    const bt = document.getElementById('bottom'), off = this.mode === 'battle' && bt ? Math.round(bt.offsetHeight * 0.5) : 0;
    this.camera.aspect = w / h; if (off) this.camera.setViewOffset(w, h, 0, off, w, h); else this.camera.clearViewOffset(); this.camera.updateProjectionMatrix();
    if (this.world) { this.world.camera.aspect = w / h; this.world.camera.updateProjectionMatrix(); }
  }
  makeSparkTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new this.T.CanvasTexture(c);
  }
  // ---------- arena ----------
  buildArena() {
    const T = this.T, s = this.scene;
    const dg = new T.Group(); s.add(dg); this.dungeon = dg;
    this.hemi = new T.HemisphereLight(0x6070a0, 0x201018, 0.9); s.add(this.hemi);
    const sun = new T.DirectionalLight(0xbfc8ff, 1.0); sun.position.set(-6, 16, 8); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 }); s.add(sun); this.sunL = sun;
    // floor texture: stone tiles
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
    x.fillStyle = '#2b2a35'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const v = 38 + Math.random() * 18; x.fillStyle = `rgb(${v},${v - 2},${v + 8})`; x.fillRect(i * 128 + 3, j * 128 + 3, 122, 122);
      for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; x.fillRect(i * 128 + Math.random() * 120, j * 128 + Math.random() * 120, 6 + Math.random() * 14, 2 + Math.random() * 6); }
    }
    const tex = new T.CanvasTexture(c); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(5, 4); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const floor = new T.Mesh(new T.PlaneGeometry(30, 24), new T.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor); this.floor = floor;
    // walls (tall, per the design: "taller walls, dark dungeon mood")
    const wallMat = new T.MeshStandardMaterial({ color: 0x3a3848, roughness: 1 });
    const back = new T.Mesh(new T.BoxGeometry(30, 8, 1.5), wallMat); back.position.set(0, 4, -10.5); back.receiveShadow = true; dg.add(back);
    const left = new T.Mesh(new T.BoxGeometry(1.5, 8, 24), wallMat); left.position.set(-12.5, 4, 0); left.receiveShadow = true; dg.add(left);
    const right = new T.Mesh(new T.BoxGeometry(1.5, 8, 24), wallMat); right.position.set(12.5, 4, 0); dg.add(right);
    for (const [px, pz] of [[-9, -9.4], [-3, -9.4], [3, -9.4], [9, -9.4], [-11.4, -4], [-11.4, 3], [11.4, -4]]) {
      const p = new T.Mesh(new T.BoxGeometry(1.2, 8.4, 1.2), new T.MeshStandardMaterial({ color: 0x4a4658, roughness: 0.9 })); p.position.set(px, 4.2, pz); p.castShadow = true; dg.add(p);
    }
    this.torches = [];
    for (const [px, pz] of [[-6, -9.6], [0, -9.6], [6, -9.6], [-11.6, -1], [11.6, -2]]) {
      const g = new T.Group(); g.position.set(px, 3.2, pz);
      g.add(new T.Mesh(new T.CylinderGeometry(0.08, 0.12, 0.7, 6), new T.MeshStandardMaterial({ color: 0x4a3020 })));
      const f = new T.Mesh(new T.ConeGeometry(0.2, 0.55, 6), new T.MeshBasicMaterial({ color: 0xffa040 })); f.position.y = 0.55; g.add(f);
      const l = new T.PointLight(0xff8a3a, 28, 14, 1.6); l.position.y = 0.8; g.add(l); dg.add(g); this.torches.push({ f, l, ph: Math.random() * 9 });
    }
    // rune circle under the enemy side and a dais for the hero
    const rune = new T.Mesh(new T.RingGeometry(6.4, 6.55, 64), new T.MeshBasicMaterial({ color: 0x8a3030, transparent: true, opacity: 0.35, side: T.DoubleSide }));
    rune.rotation.x = -Math.PI / 2; rune.position.set(3.6, 0.02, -2.6); s.add(rune);
    const dais = new T.Mesh(new T.CylinderGeometry(1.3, 1.5, 0.25, 24), new T.MeshStandardMaterial({ color: 0x5a5470, roughness: 0.7 })); dais.position.set(HERO_POS[0], 0.12, HERO_POS[1]); dais.receiveShadow = true; s.add(dais);
    // outdoor ring of trees, shown for field battles
    const og = new T.Group(); og.visible = false; s.add(og); this.outdoor = og;
    for (let i = 0; i < 46; i++) { const a = (i / 46) * Math.PI * 2, r = 15 + (i % 3) * 1.6, px = Math.cos(a) * r * 1.15, pz = Math.sin(a) * r * 0.8;
      const tr = new T.Group(); tr.position.set(px, 0, pz); const tk = new T.Mesh(new T.CylinderGeometry(0.2, 0.28, 1.6, 6), new T.MeshStandardMaterial({ color: 0x5a3f25 })); tk.position.y = 0.8; tr.add(tk);
      for (let k = 0; k < 3; k++) { const c = new T.Mesh(new T.ConeGeometry(1.5 - k * 0.3, 1.8, 7), new T.MeshStandardMaterial({ color: 0x2e6a38 })); c.position.y = 2 + k * 1.1; c.castShadow = true; tr.add(c); } tr.scale.setScalar(1.1 + (i % 4) * 0.15); og.add(tr); }
    // dust motes
    const pg = new T.BufferGeometry(); const pos = new Float32Array(120 * 3); for (let i = 0; i < 120; i++) { pos[i * 3] = (Math.random() - 0.5) * 24; pos[i * 3 + 1] = Math.random() * 7; pos[i * 3 + 2] = (Math.random() - 0.5) * 18; }
    pg.setAttribute('position', new T.BufferAttribute(pos, 3)); this.dust = new T.Points(pg, new T.PointsMaterial({ size: 0.07, color: 0xaab0ff, transparent: true, opacity: 0.5, map: this.sparkTex, depthWrite: false })); s.add(this.dust);
  }
  setEnv(name) {
    const T = this.T, e = { dungeon: [0x07060c, 22, 46, 0xffffff, 0x6070a0, 0.9, 1.0, 0xbfc8ff], tower: [0x0a0612, 22, 46, 0xc0a0e0, 0x7050a0, 0.9, 1.0, 0xd0b0ff], grass: [0x7db0dc, 30, 70, 0x86b865, 0xdff0ff, 1.3, 1.7, 0xfff0d0], moss: [0x06140c, 20, 44, 0x9fd88a, 0x60a878, 1.0, 0.95, 0xc8ffc0], corrupt: [0x0c0614, 18, 40, 0xb090c0, 0x7a50a0, 0.9, 0.9, 0xd0a0ff] }[name] || null; if (!e) return;
    this.scene.background = new T.Color(e[0]); this.scene.fog = new T.Fog(e[0], e[1], e[2]); this.floor.material.color.setHex(e[3]);
    this.hemi.color.setHex(e[4]); this.hemi.intensity = e[5]; this.sunL.intensity = e[6]; this.sunL.color.setHex(e[7]);
    this.dungeon.visible = name !== 'grass'; this.dust.material.color.setHex(name === 'moss' ? 0x9aff9a : name === 'corrupt' ? 0xc080ff : name === 'grass' ? 0xffffff : 0xaab0ff); this.outdoor.visible = name === 'grass'; this.env = name;
  }
  clearActors() { for (const a of [...this.actors.values()]) this.removeActor(a); this.actors.clear(); this.targetable.clear(); this.activeUnit = null; }
  buildHero() {
    const T = this.T, g = new T.Group(); g.position.set(HERO_POS[0], 0, HERO_POS[1]);
    this.heroLook = 'male'; this.heroTex = sheetFrame(T, 'male', 0, 2);
    const sp = new T.Sprite(new T.SpriteMaterial({ map: this.heroTex, transparent: true, alphaTest: 0.05, fog: false })); sp.center.set(0.5, 0.04); sp.scale.set(2.5, 2.5, 1); g.add(sp);
    const sh = new T.Mesh(new T.CircleGeometry(0.7, 20), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; sh.scale.y = 0.6; g.add(sh);
    const orb = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), new T.MeshBasicMaterial({ color: 0x80e0ff })); orb.position.set(0.9, 2.0, 0.1); orb.visible = false; g.add(orb);
    const lt = new T.PointLight(0x80e0ff, 5, 6, 1.5); lt.position.set(0.9, 2.0, 0.1); g.add(lt);
    this.scene.add(g); this.heroObj = { g, orb, lt, sp }; return g;
  }
  setHeroLook(look) { if (look === this.heroLook) return; this.heroLook = look; this.heroTex = sheetFrame(this.T, look, 0, 2); this.heroObj.sp.material.map = this.heroTex; this.heroObj.sp.material.needsUpdate = true; }
  // ---------- creatures ----------
  buildCreature(cid, rank, unit) {
    const T = this.T, c = DATA.creatures[cid], col = new T.Color(ELCOL[c.element] || 0xffffff);
    const group = new T.Group(), body = new T.Group(); group.add(body); const mats = [], anim = [];
    const key = unit && unit.spriteId ? unit.spriteId : (c.sprite || cid), tex = spriteTex(T, key);
    const flip = unit && ((unit.is_player && facingOf(key) === 'L') || (!unit.is_player && facingOf(key) === 'R')) ? -1 : 1;
    const H = c.line === 'golem' ? 2.9 : 2.6, W = H;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.04, fog: false })); sp.center.set(0.5, 0.06); sp.scale.set(W * flip, H, 1);
    const fl = new T.Sprite(new T.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, depthTest: true, fog: false })); fl.center.set(0.5, 0.06); fl.scale.copy(sp.scale); fl.position.z = 0.001;
    const glow = new T.Sprite(new T.SpriteMaterial({ map: this.sparkTex, color: col, transparent: true, opacity: rank === 'Boss' ? 0.55 : rank === 'Alpha' ? 0.4 : 0.16, blending: T.AdditiveBlending, depthWrite: false, fog: false })); glow.scale.set(H * 1.15, H * 1.0, 1); glow.position.y = H * 0.45; glow.position.z = -0.01;
    const shadow = new T.Mesh(new T.CircleGeometry(0.95, 24), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.025; shadow.scale.y = 0.55; group.add(shadow);
    body.add(glow); body.add(sp); body.add(fl);
    const slime = c.line === 'slime';
    anim.push((t, ph) => { const k = Math.sin(t * (slime ? 2.6 : 1.7) + ph) * (slime ? 0.05 : 0.025), m = (sp.userData.hurt || 0); sp.scale.set(W * flip * (1 - k + m * 0.1), H * (1 + k * (slime ? 1.3 : 1) - m * 0.1), 1); fl.scale.copy(sp.scale); glow.material.opacity = (rank === 'Boss' ? 0.5 : rank === 'Alpha' ? 0.36 : 0.14) * (0.8 + 0.2 * Math.sin(t * 2 + ph)); });
    const scale = rank === 'Boss' ? 1.55 : rank === 'Alpha' ? 1.28 : 1;
    return { group, body, mats, anim, top: H * 0.92, scale, sp, fl, glow, flip, key };
  }
  makeActor(unit, pos, faceTo) {
    const T = this.T, b = this.buildCreature(unit.creature_id, unit.rank, unit);
    b.group.position.set(pos[0], 0, pos[1]); b.group.rotation.y = Math.atan2(faceTo[0] - pos[0], faceTo[1] - pos[1]);
    this.scene.add(b.group);
    const ring = new T.Mesh(new T.RingGeometry(0.95, 1.12, 40), new T.MeshBasicMaterial({ color: ELCOL[unit.element] || 0xffffff, transparent: true, opacity: unit.is_player ? 0.8 : 0.45, side: T.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(pos[0], 0.03, pos[1]); ring.scale.setScalar(b.scale * 1.15); this.scene.add(ring);
    const sel = new T.Mesh(new T.RingGeometry(1.25, 1.4, 40), new T.MeshBasicMaterial({ color: 0xffe060, transparent: true, opacity: 0.95, side: T.DoubleSide })); sel.rotation.x = -Math.PI / 2; sel.position.set(pos[0], 0.05, pos[1]); sel.scale.setScalar(b.scale * 1.15); sel.visible = false; this.scene.add(sel);
    const np = document.createElement('div'); np.className = 'np ' + (unit.is_player ? 'ally' : 'foe'); this.layer.appendChild(np);
    np.addEventListener('click', () => { if (this.targetable.has(unit) && this.onPick) this.onPick(unit); });
    np.addEventListener('mouseenter', () => { if (this.targetable.has(unit)) this.hover = unit; });
    np.addEventListener('mouseleave', () => { if (this.hover === unit) this.hover = null; });
    const a = { unit, ...b, ring, sel, np, pos: new T.Vector3(pos[0], 0, pos[1]), home: pos.slice(), ph: Math.random() * 6, dispHp: unit.hp, vis: 1, mul: 1, isDown: unit.downed, shrinkScale: 1, offset: new T.Vector3(), gone: false, sig: '' };
    this.applyShrink(a); this.actors.set(unit, a);
    a.group.traverse((o) => { o.userData.actor = a; });
    if (unit.downed) this.setDownPose(a, 1);
    return a;
  }
  applyShrink(a) { a.shrinkScale = 1 - 0.07 * a.unit.shrink_stacks; }
  setup(battle) {
    for (const a of this.actors.values()) this.removeActor(a);
    this.actors.clear(); this.targetable.clear(); this.activeUnit = null;
    battle.party.forEach((u, i) => this.makeActor(u, SLOTS_P[i], SLOTS_E[0]));
    battle.enemies.forEach((u, i) => this.makeActor(u, SLOTS_E[i], SLOTS_P[1]));
  }
  removeActor(a) { this.scene.remove(a.group, a.ring, a.sel); a.np.remove(); this.actors.delete(a.unit); }
  setDownPose(a, k) { const slime = a.unit.line === 'slime'; a.sp.material.rotation = (slime ? 0 : 1.25 * a.flip * -1) * k; a.sp.userData.hurt = slime ? 0 : 0; a.body.scale.set(1 + (slime ? 0.3 : 0) * k, 1 - (slime ? 0.55 : 0.05) * k, 1); a.sp.material.color.setRGB(1 - 0.55 * k, 1 - 0.55 * k, 1 - 0.45 * k); a.glow.visible = k < 0.5; a.fl.material.rotation = a.sp.material.rotation; }
  // ---------- tween helpers ----------
  tween(dur, fn, e = ease.lin) { return new Promise((res) => { this.tw.push({ t: 0, dur: Math.max(0.001, dur), fn, e, res }); }); }
  wait(sec) { return this.tween(sec, () => {}); }
  // ---------- interaction ----------
  pointer(e, click) {
    const r = this.renderer.domElement.getBoundingClientRect(); this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.mouse, this.camera); const hits = this.ray.intersectObjects([...this.actors.values()].map((a) => a.group), true);
    let u = null; for (const h of hits) { const a = h.object.userData.actor; if (a && this.targetable.has(a.unit)) { u = a.unit; break; } }
    if (click) { if (u && this.onPick) this.onPick(u); } else this.hover = u;
    this.renderer.domElement.style.cursor = u ? 'pointer' : 'default';
  }
  setTargets(units, cb) { this.targetable = new Set(units); this.onPick = cb; if (!units.length) this.hover = null; }
  setActive(u) { this.activeUnit = u; }
  // ---------- effects ----------
  spark(pos, color, n = 10, spd = 3, life = 0.6, size = 0.35, up = 1) {
    const T = this.T;
    for (let i = 0; i < n; i++) {
      const m = new T.SpriteMaterial({ map: this.sparkTex, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false }); const s = new T.Sprite(m); s.position.copy(pos); s.scale.setScalar(size);
      const a = Math.random() * 6.283, v = spd * (0.4 + Math.random() * 0.8);
      this.fx.push({ s, vx: Math.cos(a) * v, vy: (Math.random() * 1.2 + 0.3) * v * up, vz: Math.sin(a) * v, life: life * (0.6 + Math.random() * 0.6), t: 0, size, g: 4 }); this.scene.add(s);
    }
  }
  rise(pos, color, n = 12) {
    const T = this.T;
    for (let i = 0; i < n; i++) { const m = new T.SpriteMaterial({ map: this.sparkTex, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false }); const s = new T.Sprite(m); s.position.set(pos.x + (Math.random() - 0.5) * 1.2, pos.y + Math.random() * 0.8, pos.z + (Math.random() - 0.5) * 1.2); s.scale.setScalar(0.25); this.fx.push({ s, vx: 0, vy: 1.6 + Math.random(), vz: 0, life: 0.9, t: 0, size: 0.25, g: 0 }); this.scene.add(s); }
  }
  shockwave(pos, color, maxR = 2.2) {
    const T = this.T, m = new T.Mesh(new T.RingGeometry(0.8, 1, 32), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: T.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(pos.x, 0.06, pos.z); this.scene.add(m);
    this.tween(0.5, (p) => { m.scale.setScalar(0.3 + p * maxR); m.material.opacity = 0.9 * (1 - p); }, ease.out).then(() => { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
  }
  bolt(from, to, color) {
    const T = this.T, pts = []; for (let i = 0; i <= 10; i++) { const k = i / 10; pts.push(new T.Vector3(from.x + (to.x - from.x) * k + (i && i < 10 ? (Math.random() - 0.5) * 0.7 : 0), from.y + (to.y - from.y) * k + (i && i < 10 ? (Math.random() - 0.5) * 0.7 : 0), from.z + (to.z - from.z) * k + (i && i < 10 ? (Math.random() - 0.5) * 0.7 : 0))); }
    const l = new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color, transparent: true })); this.scene.add(l);
    return this.tween(0.22, (p) => { l.material.opacity = 1 - p; }).then(() => { this.scene.remove(l); l.geometry.dispose(); l.material.dispose(); });
  }
  beam(pos, color, h = 9) {
    const T = this.T, m = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, h, 14, 1, true), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.position.set(pos.x, h / 2, pos.z); this.scene.add(m);
    return this.tween(0.5, (p) => { m.scale.set(1 - p * 0.7, 1, 1 - p * 0.7); m.material.opacity = 0.85 * (1 - p); }, ease.out).then(() => { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); });
  }
  rocks(pos, color = 0x8a7050) {
    const T = this.T;
    for (let i = 0; i < 6; i++) {
      const r = new T.Mesh(new T.DodecahedronGeometry(0.18 + Math.random() * 0.14, 0), new T.MeshStandardMaterial({ color, roughness: 1 })); const a = (i / 6) * 6.283 + Math.random(), d = 0.3 + Math.random() * 0.7;
      r.position.set(pos.x + Math.cos(a) * d, 0.1, pos.z + Math.sin(a) * d); r.castShadow = true; this.scene.add(r); const vy = 4 + Math.random() * 3;
      this.tween(0.65, (p) => { r.position.y = 0.1 + vy * p - 9 * p * p * 0.55; r.rotation.x = p * 6; r.rotation.z = p * 4; }).then(() => { this.scene.remove(r); r.geometry.dispose(); r.material.dispose(); });
    }
  }
  slash(pos, color) {
    const T = this.T;
    for (let i = 0; i < 2; i++) { const m = new T.Mesh(new T.TorusGeometry(0.9, 0.05, 4, 24, 2.4), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false })); m.position.copy(pos); m.rotation.set(Math.random() - 0.5, Math.random() * 3, Math.random() * 6); this.scene.add(m);
      this.tween(0.32, (p) => { m.scale.setScalar(0.5 + p * 1.1); m.rotation.z += 0.25; m.material.opacity = 0.95 * (1 - p); }, ease.out).then(() => { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }); }
  }
  impact(el, t, big = false) {
    const mid = this.midPos(t), col = ELCOL[el] || 0xffffff, n = big ? 1.6 : 1;
    switch (el) {
      case 'fire': case 'magma': case 'sun': this.spark(mid, 0xff7a20, 16 * n, 3.2, 0.7, 0.5); this.spark(mid, 0xffd060, 8 * n, 2, 0.6, 0.3); this.rise(t.pos, 0xff9a30, 10); break;
      case 'water': case 'mud': this.spark(mid, 0x9ad8ff, 20 * n, 3.4, 0.7, 0.28); this.shockwave(t.pos, 0x7ac0ff, 2.0); this.spark(mid, 0xffffff, 6, 2, 0.4, 0.2); break;
      case 'lightning': case 'storm': { const top = new this.T.Vector3(mid.x + (Math.random() - 0.5), 7, mid.z); this.bolt(top, mid, col); this.bolt(top.clone().add(new this.T.Vector3(0.6, 0, 0.4)), mid, 0xffffff); this.spark(mid, 0xfff070, 14 * n, 4, 0.4, 0.3); break; }
      case 'earth': case 'metal': this.rocks(t.pos, el === 'metal' ? 0x9aa0b0 : 0x8a7050); this.shockwave(t.pos, 0xb09060, 2.1); break;
      case 'wind': this.slash(mid, 0xd8fff6); this.spark(mid, 0xd8fff6, 10, 3.5, 0.5, 0.25); break;
      case 'nature': case 'thorn': this.spark(mid, 0x5fcf5a, 14 * n, 2.4, 0.9, 0.34, 1.6); this.rise(t.pos, 0x8aff7a, 12); break;
      case 'light': this.beam(t.pos, 0xfff0a0); this.spark(mid, 0xfff4b0, 14 * n, 3, 0.7, 0.34); break;
      case 'shadow': case 'void': this.spark(mid, 0x8a50e0, 18 * n, 3, 0.8, 0.36, 0.3); this.shockwave(t.pos, 0x401070, 2.2); break;
      case 'ice': this.spark(mid, 0xcaf4ff, 18 * n, 3.6, 0.8, 0.22); this.shockwave(t.pos, 0x9be7ff, 1.9); break;
      case 'venom': this.spark(mid, 0x9acd32, 12 * n, 1.8, 1.0, 0.34, 1.6); this.rise(t.pos, 0x70c030, 10); break;
      case 'crystal': this.spark(mid, 0xe090ff, 16 * n, 3.4, 0.7, 0.25); this.spark(mid, 0xffffff, 6, 2.4, 0.5, 0.2); break;
      case 'life': case 'spirit': this.rise(t.pos, 0xffb0d0, 14); this.spark(mid, 0xffd0e0, 10, 2, 0.8, 0.3); break;
      default: this.spark(mid, col, 14 * n, 3.5, 0.6, 0.45);
    }
    this.shockwave(t.pos, col, big ? 2.2 : 1.4);
  }
  castFx(el, u) {
    const col = ELCOL[el] || 0xffffff; this.shockwave(u.pos, col, 1.6); this.rise(u.pos, col, 6);
    if (el === 'fire' || el === 'magma') this.spark(this.midPos(u), 0xffa040, 8, 2.2, 0.5, 0.3);
  }
  async travel(el, u, ta, col) {
    const a = this.midPos(u).setY(this.midPos(u).y + 0.4), b = this.midPos(ta);
    if (el === 'lightning' || el === 'storm') return this.bolt(a, b, col);
    if (el === 'light' || el === 'earth' || el === 'metal' || el === 'wind') { await this.wait(0.12); return; }
    return this.launch(a, b, col, el, el === 'water' ? 1.6 : 1);
  }
  floatHtml(pos, html, cls = '', dy = 0) {
    const v = pos.clone(); v.y += dy; v.project(this.camera); const r = this.renderer.domElement.getBoundingClientRect();
    const d = document.createElement('div'); d.className = 'ft ' + cls; d.innerHTML = html; d.style.left = ((v.x + 1) / 2) * r.width + 'px'; d.style.top = ((1 - v.y) / 2) * r.height + 'px'; this.layer.appendChild(d); setTimeout(() => d.remove(), 1500);
  }
  float(pos, text, cls = '', dy = 0) {
    const v = pos.clone(); v.y += dy; v.project(this.camera); const r = this.renderer.domElement.getBoundingClientRect();
    const d = document.createElement('div'); d.className = 'ft ' + cls; d.textContent = text; d.style.left = ((v.x + 1) / 2) * r.width + 'px'; d.style.top = ((1 - v.y) / 2) * r.height + 'px'; this.layer.appendChild(d); setTimeout(() => d.remove(), 1300);
  }
  headPos(a, extra = 0) { return new this.T.Vector3(a.pos.x, a.top * a.scale * a.shrinkScale + 0.2 + extra, a.pos.z); }
  midPos(a) { return new this.T.Vector3(a.pos.x, a.top * a.scale * a.shrinkScale * 0.5 + 0.1, a.pos.z); }
  flash(a, color = 0xffffff, power = 1.6) { a.fl.material.color.set(color); const k = Math.min(1, power * 0.55); return this.tween(0.26, (p) => { a.fl.material.opacity = k * (1 - p); }); }
  shake(amp = 0.25, t = 0.3) { this.shakeAmp = Math.max(this.shakeAmp, amp); this.shakeT = Math.max(this.shakeT, t); }
  async launch(from, to, color, element, arc = 1) {
    const T = this.T, m = new T.Mesh(element === 'earth' ? new T.DodecahedronGeometry(0.26, 0) : new T.SphereGeometry(0.24, 12, 10), new T.MeshBasicMaterial({ color })); m.position.copy(from); this.scene.add(m);
    const l = new T.PointLight(color, 10, 5, 1.6); m.add(l);
    await this.tween(0.42, (p) => { m.position.lerpVectors(from, to, p); m.position.y += Math.sin(p * Math.PI) * arc; m.rotation.x += 0.2; if (Math.random() < 0.7) this.spark(m.position, color, 1, 0.6, 0.35, 0.28); }, ease.inout);
    this.scene.remove(m); m.geometry.dispose(); m.material.dispose();
  }
  // ---------- event playback ----------
  async play(e) {
    const T = this.T, act = (u) => this.actors.get(u);
    switch (e.t) {
      case 'cast': {
        const u = act(e.user); const sk = e.skill, el = sk.element || e.user.element, col = ELCOL[el] || 0xffffff;
        const isHeroCast = false; if (!u) return;
        if (e.kind === 'damage') {
          const physical = !sk.element || sk.id === 'basic_attack';
          if (physical && e.targets[0] && act(e.targets[0])) {
            const t = act(e.targets[0]); const from = u.pos.clone(), to = t.pos.clone().lerp(from, 0.28); this.dashers = this.dashers || new Map(); this.dashers.set(u, from);
            await this.tween(0.22, (p) => { u.pos.lerpVectors(from, to, p); u.group.position.x = u.pos.x; u.group.position.z = u.pos.z; }, ease.out); return;
          }
          this.float(this.headPos(u, 0.3), sk.name, 'skill');
          await this.tween(0.28, (p) => { u.offset.y = Math.sin(p * Math.PI) * 0.5; });
          this.castFx(el, u);
          const jobs = e.targets.map((t, i) => { const ta = act(t); if (!ta) return Promise.resolve(); return this.wait(i * 0.05).then(() => this.travel(el, u, ta, col)); });
          await Promise.all(jobs);
        } else {
          this.float(this.headPos(u, 0.3), sk.name, 'skill'); this.rise(u.pos, ELCOL[el] || 0xffffff, 8); await this.tween(0.3, (p) => { u.offset.y = Math.sin(p * Math.PI) * 0.4; });
        }
        return;
      }
      case 'hit': {
        const t = act(e.target); if (!t) return; const col = ELCOL[e.skill.element || e.user.element] || 0xffffff;
        const elh = e.skill.element || e.user.element; this.flash(t, 0xffffff); this.impact(elh, t, e.eff > 1 || e.dmg > t.unit.max_hp * 0.3);
        this.tween(0.3, (p) => { t.sp.userData.hurt = 1 - p; });
        if (e.shatter) { this.spark(this.midPos(t), 0xcaf4ff, 24, 4, 0.8, 0.26); this.float(this.headPos(t, 0.7), 'SHATTER', 'status'); }
        const big = e.eff > 1 ? 'strong' : e.eff < 1 ? 'weak' : '';
        this.floatHtml(this.headPos(t, 0.2), `${e.eff > 1 ? '<b class="arr up">▲</b>' : e.eff < 1 ? '<b class="arr dn">▼</b>' : ''}${e.dmg}${e.eff > 1 ? '!' : ''}`, 'dmg ' + big);
        if (e.absorbed) this.float(this.headPos(t, 0.2), `(-${e.absorbed} Ward)`, 'note', 0.5);
        t.dispHp = e.hp; this.ui.beep(e.eff > 1 ? 220 : 160, 0.08);
        if (e.eff > 1 || e.dmg > t.unit.max_hp * 0.3) this.shake(0.3, 0.3); else this.shake(0.1, 0.15);
        const jitter = this.tween(0.3, (p) => { t.offset.x = Math.sin(p * 40) * 0.18 * (1 - p); });
        await this.wait(e.skill.target === 'all_enemies' || e.multi ? 0.12 : 0.35); jitter.then(() => (t.offset.x = 0));
        await this.returnDashers(); return;
      }
      case 'dodge': { const t = act(e.target); if (t) { this.float(this.headPos(t, 0.2), 'Miss', 'note'); await this.tween(0.3, (p) => { t.offset.x = Math.sin(p * Math.PI) * 1.2; }); } await this.returnDashers(); return; }
      case 'heal': { const t = act(e.target); if (!t) return; t.dispHp = e.hp; if (e.quiet) { if (e.amount > 0) this.float(this.headPos(t, 0.1), '+' + e.amount, 'heal small'); return; } this.rise(t.pos, 0x70ff90); this.float(this.headPos(t, 0.2), '+' + e.amount, 'heal'); this.ui.beep(520, 0.1); await this.wait(0.45); return; }
      case 'buff': { const t = act(e.target); if (!t) return; this.shockwave(t.pos, 0x80e0ff, 1.4); this.rise(t.pos, 0x80e0ff, 8); this.float(this.headPos(t, 0.3), e.label, 'buff'); await this.wait(0.35); return; }
      case 'status': { const t = act(e.target); if (!t) return; const c = new T.Color(STATUS_COL[e.id] || '#fff'); this.floatHtml(this.headPos(t, 0.5), `<img src="${stIcon(e.id)}" width="22" height="22"> ${statusLabel(e.id)}`, 'status'); if (['fortify', 'ward', 'evasion', 'bless', 'regen', 'prism', 'lifeline', 'barbs', 'radiance'].includes(e.id)) { this.rise(t.pos, c, 10); this.shockwave(t.pos, c, 1.5); } else this.spark(this.midPos(t), c, 12, 2.2, 0.8, 0.3); if (e.id === 'freeze') this.spark(this.midPos(t), 0xcaf4ff, 20, 3, 0.9, 0.24); await this.wait(0.3); return; }
      case 'cleanse': { const t = act(e.target); if (!t) return; this.beam(t.pos, 0xb0ffb0, 11); this.rise(t.pos, 0xc8ffc8, 30); this.shockwave(t.pos, 0x90ff90, 3.2); this.flash(t, 0xb0ffb0, 2.2); this.float(this.headPos(t, 0.6), 'CLEANSED', 'heal'); this.ui.beep(700, 0.3); await this.wait(0.9); return; }
      case 'resist': { const t = act(e.target); if (t) this.float(this.headPos(t, 0.5), 'Resist', 'note'); await this.wait(0.2); return; }
      case 'stunned': { const t = act(e.target); if (t) { this.float(this.headPos(t, 0.5), e.frozen ? 'Frozen!' : 'Stunned!', 'status'); await this.tween(0.4, (p) => { t.offset.x = Math.sin(p * 50) * 0.12 * (1 - p); }); } return; }
      case 'dot': { const t = act(e.target); if (!t) return; t.dispHp = e.hp; const sc = STATUS_COL[e.status] || '#ff7a20', c = new T.Color(sc); this.float(this.headPos(t, 0.2), String(e.dmg), 'dmg burn'); this.spark(this.midPos(t), c, 8, 2); await this.flash(t, c, 1.0); return; }
      case 'down': {
        const t = act(e.target); if (!t) return; t.dispHp = 0; this.spark(this.midPos(t), ELCOL[t.unit.element] || 0xffffff, 24, 4, 0.9, 0.5); this.ui.beep(110, 0.18);
        if (t.unit.is_player) { t.isDown = true; await this.tween(0.5, (p) => this.setDownPose(t, p), ease.out); }
        else { await this.tween(0.55, (p) => { t.mul = 1 - p; t.offset.y = p * 0.5; }, ease.out); t.gone = true; t.group.visible = false; t.ring.visible = false; t.np.style.display = 'none'; }
        return;
      }
      case 'revive': { const t = act(e.target); if (!t) return; t.dispHp = e.hp; t.isDown = false; this.rise(t.pos, 0xfff0a0, 18); this.float(this.headPos(t, 0.4), 'REVIVED', 'heal'); this.ui.beep(660, 0.15); await this.tween(0.5, (p) => this.setDownPose(t, 1 - p), ease.out); t.body.rotation.z = 0; return; }
      case 'shrink': { const t = act(e.target); if (!t) return; t.isDown = false; this.applyShrink(t); t.dispHp = t.unit.hp; this.float(this.headPos(t, 0.4), 'SHRINK', 'status'); await this.tween(0.5, (p) => this.setDownPose(t, 1 - p), ease.out); return; }
      case 'lost': { const t = act(e.target); if (!t) return; this.spark(this.midPos(t), 0x8060c0, 30, 3, 1.1, 0.5); this.float(this.headPos(t, 0.4), 'LOST', 'dmg weak'); await this.tween(0.6, (p) => { t.mul = 1 - p; t.ring.material.opacity = 0.8 * (1 - p); }); this.removeActor(t); return; }
      case 'swap': {
        if (e.outgoing) { const o = act(e.outgoing); if (o) { await this.tween(0.35, (p) => { o.mul = 1 - p; }); this.spark(o.pos, ELCOL[o.unit.element] || 0xffffff, 14, 3); this.removeActor(o); } }
        const n = this.makeActor(e.incoming, SLOTS_P[e.slot], SLOTS_E[0]); this.shockwave(n.pos, 0xffffff, 2.2); this.rise(n.pos, ELCOL[e.incoming.element] || 0xffffff, 16); this.ui.beep(420, 0.12);
        n.mul = 0.001; await this.tween(0.45, (p) => { n.mul = Math.max(0.001, p); }, ease.out); return;
      }
      case 'tame': {
        const t = act(e.target); if (!t) return; const from = this.hero.position.clone().add(new T.Vector3(0.65, 2.2, 0.1)), to = this.midPos(t);
        const orb = new T.Mesh(new T.SphereGeometry(0.3, 16, 12), new T.MeshStandardMaterial({ color: 0xe8e8f0, emissive: 0xffd060, emissiveIntensity: 0.7, roughness: 0.3 })); orb.add(new T.Mesh(new T.TorusGeometry(0.3, 0.05, 6, 18), new T.MeshBasicMaterial({ color: 0xffd060 }))); orb.position.copy(from); this.scene.add(orb);
        await this.tween(0.45, (p) => { orb.position.lerpVectors(from, to, p); orb.position.y += Math.sin(p * Math.PI) * 1.6; orb.rotation.x += 0.4; }, ease.inout);
        this.flash(t, 0xffd060, 2.2); this.spark(to, 0xffd060, 14, 2.5);
        await this.tween(0.45, (p) => { t.mul = Math.max(0.02, 1 - p); orb.position.y = to.y * (1 - p) + 0.4 * p; orb.position.x = to.x; orb.position.z = to.z; }, ease.inout);
        orb.position.set(t.pos.x, 0.4, t.pos.z);
        for (let k = 0; k < e.shakes; k++) { await this.wait(0.3); this.ui.beep(280 + k * 60, 0.07); await this.tween(0.4, (p) => { orb.rotation.z = Math.sin(p * Math.PI * 2) * 0.55; }); }
        await this.wait(0.35);
        if (e.ok) { this.spark(orb.position, 0xffe080, 26, 4, 0.9, 0.5); this.shockwave(t.pos, 0xffe080, 2.4); this.float(this.headPos(t, 0.2), 'Gotcha!', 'heal'); this.ui.beep(780, 0.2); await this.wait(0.5); this.scene.remove(orb); t.gone = true; t.group.visible = false; t.ring.visible = false; t.np.style.display = 'none'; }
        else { this.scene.remove(orb); this.spark(orb.position, 0xffffff, 18, 3.5); this.float(this.headPos(t, 0.2), 'Broke free!', 'note'); this.ui.beep(150, 0.15); await this.tween(0.35, (p) => { t.mul = Math.max(0.02, p); }, ease.out); t.mul = 1; }
        return;
      }
      case 'throw': { const from = this.hero.position.clone().add(new T.Vector3(0.65, 2.2, 0.1)); const col = ELCOL[e.element] || 0xffffff; await Promise.all(e.targets.map((t) => { const a = act(t); return a ? this.launch(from, this.midPos(a), col, e.element, 2.5) : null; })); for (const t of e.targets) { const a = act(t); if (a) { this.spark(this.midPos(a), col, 16, 3); this.shockwave(a.pos, col, 1.4); } } return; }
      default: return;
    }
  }
  async returnDashers() {
    if (!this.dashers || !this.dashers.size) return; const list = [...this.dashers.entries()]; this.dashers.clear();
    await Promise.all(list.map(([u, from]) => { const start = u.pos.clone(); return this.tween(0.22, (p) => { u.pos.lerpVectors(start, from, p); u.group.position.x = u.pos.x; u.group.position.z = u.pos.z; }, ease.inout); }));
  }
  // ---------- frame ----------
  frame() {
    const T = this.T, dt = Math.min(this.clock.getDelta(), 0.05), t = this.clock.elapsedTime;
    for (const w of this.tw) { w.t += dt * this.speed; const p = Math.min(1, w.t / w.dur); w.fn(w.e(p)); if (p >= 1) w.done = true; }
    if (this.tw.some((w) => w.done)) { const d = this.tw.filter((w) => w.done); this.tw = this.tw.filter((w) => !w.done); d.forEach((w) => w.res()); }
    for (const f of this.fx) { f.t += dt * this.speed; const p = f.t / f.life; f.vy -= f.g * dt; f.s.position.x += f.vx * dt; f.s.position.y += f.vy * dt; f.s.position.z += f.vz * dt; f.s.material.opacity = Math.max(0, 1 - p); f.s.scale.setScalar(f.size * (1 - p * 0.5)); }
    if (this.fx.some((f) => f.t >= f.life)) { for (const f of this.fx) if (f.t >= f.life) { this.scene.remove(f.s); f.s.material.dispose(); } this.fx = this.fx.filter((f) => f.t < f.life); }
    if (this.mode === 'world' && this.world) { this.world.update(dt, t); this.renderer.render(this.world.scene, this.world.camera); return; }
    for (const tc of this.torches) { const k = 0.85 + 0.15 * Math.sin(t * 11 + tc.ph) * Math.sin(t * 7 + tc.ph * 2); tc.l.intensity = 28 * k; tc.f.scale.set(k, 0.8 + 0.4 * k, k); }
    this.dust.rotation.y = t * 0.01; this.dust.position.y = Math.sin(t * 0.3) * 0.2;
    this.heroObj.sp.scale.set(2.5, 2.5 * (1 + Math.sin(t * 2.2) * 0.012), 1); this.heroObj.lt.intensity = 4 + Math.sin(t * 3) * 1.2;
    for (const a of this.actors.values()) {
      if (a.gone) continue; const s = a.scale * a.shrinkScale;
      if (!a.isDown) for (const fn of a.anim) fn(t, a.ph);
      a.group.position.set(a.pos.x + a.offset.x, a.offset.y, a.pos.z + a.offset.z);
      a.group.scale.setScalar(Math.max(0.001, s * a.mul));
      if (a.mul === 1 || a.mul > 0.5) { a.offset.y *= 0.9; if (Math.abs(a.offset.y) < 0.001) a.offset.y = 0; }
      const tgt = this.targetable.has(a.unit), hov = this.hover === a.unit;
      a.sel.visible = tgt; if (tgt) { a.sel.material.opacity = hov ? 1 : 0.55 + 0.25 * Math.sin(t * 6); a.sel.scale.setScalar(a.scale * (hov ? 1.3 : 1.15)); a.sel.rotation.z = t; }
      a.ring.rotation.z = t * 0.6;
      if (!a.isDown) { const st = a.unit.statuses; let r = 1, g = 1, bl = 1;
        if (st.freeze) { r = 0.55; g = 0.85; bl = 1.15; } else if (st.erase) { r = g = bl = 0.65; } else if (st.toxin) { r = 0.8; g = 1.1; bl = 0.75; } else if (st.mire) { r = 0.8; g = 0.7; bl = 0.55; } else if (st.stun) { const k = 0.8 + 0.2 * Math.sin(t * 14); r = g = k; }
        a.sp.material.color.setRGB(r, g, bl);
        if (Math.random() < dt * 4 * ((st.burn || st.scorch) ? 1 : 0)) this.spark(this.midPos(a), 0xff7a20, 1, 1, 0.5, 0.25);
        if (Math.random() < dt * 3 * (st.toxin ? 1 : 0)) this.spark(this.midPos(a), 0x9acd32, 1, 0.6, 0.8, 0.22);
        if (Math.random() < dt * 3 * ((st.bless || st.radiance || st.regen || st.lifeline) ? 1 : 0)) this.rise(a.pos, st.regen ? 0x70e070 : 0xfff0a0, 1);
        if (Math.random() < dt * 2.5 * (st.static ? 1 : 0)) this.spark(this.midPos(a), 0xffe94a, 2, 2.5, 0.25, 0.2);
        if (Math.random() < dt * 5 * (a.unit.rank === 'Boss' ? 1 : a.unit.rank === 'Alpha' ? 0.5 : 0)) this.rise(a.pos, ELCOL[a.unit.element] || 0xffffff, 1);
      }
      this.updatePlate(a, hov);
    }
    // active-turn marker
    if (!this.marker) { this.marker = new T.Mesh(new T.ConeGeometry(0.25, 0.5, 4), new T.MeshBasicMaterial({ color: 0xffe060 })); this.marker.rotation.x = Math.PI; this.scene.add(this.marker); }
    const au = this.activeUnit, aa = au && this.actors.get(au);
    if (aa && !aa.gone) { this.marker.visible = true; this.marker.position.set(aa.pos.x, aa.top * aa.scale * aa.shrinkScale + 0.9 + Math.sin(t * 5) * 0.12, aa.pos.z); this.marker.rotation.y = t * 3; }
    else if (au && au.is_hero) { this.marker.visible = true; this.marker.position.set(HERO_POS[0], 3.1 + Math.sin(t * 5) * 0.12, HERO_POS[1]); this.marker.rotation.y = t * 3; }
    else this.marker.visible = false;
    // camera
    this.shakeT = Math.max(0, this.shakeT - dt); const sh = this.shakeT > 0 ? this.shakeAmp * (this.shakeT / 0.3) : (this.shakeAmp = 0);
    this.camera.position.set(this.camBase.x + Math.sin(t * 0.25) * 0.5 + (Math.random() - 0.5) * sh, this.camBase.y + (Math.random() - 0.5) * sh, this.camBase.z + Math.cos(t * 0.2) * 0.3);
    this.camera.lookAt(this.camLook); this.renderer.render(this.scene, this.camera);
  }
  updatePlate(a, hov) {
    const u = a.unit, v = this.headPos(a, 0.35).project(this.camera), r = this.renderer.domElement;
    a.np.style.left = ((v.x + 1) / 2) * r.clientWidth + 'px'; a.np.style.top = ((1 - v.y) / 2) * r.clientHeight + 'px';
    const hint = this.targetHint; let mark = '';
    if (this.targetable.has(u) && hint) { const e = effectiveness(hint, u.element); mark = e > 1 ? '<b class="up">▲ weak</b>' : e < 1 ? '<b class="dn">▼ resists</b>' : ''; }
    a.dispHp += (u.hp - a.dispHp) * 0 ; const hpPct = Math.max(0, (a.dispHp / u.max_hp) * 100);
    a.shown = (a.shown ?? hpPct) + (hpPct - (a.shown ?? hpPct)) * 0.15;
    const st = Object.keys(u.statuses).map((k) => `<i class="si" title="${statusLabel(k)}"><img src="${stIcon(k)}" width="20" height="20"><s>${u.statuses[k].left || ''}</s></i>`).join('') + (u.focus ? `<i style="background:#ff9040">F${u.focus}</i>` : '') + (u.guard ? '<i style="background:#7090c0">G</i>' : '');
    const sig = [u.name, u.level, u.spriteId, Math.round(a.shown), u.shrink_stacks, st, a.isDown, u.downed_rounds_left, mark, this.targetable.has(u), hov].join('|');
    if (sig !== a.sig) {
      a.sig = sig;
      const tag = u.rank ? `<em>${u.rank}</em>` : '';
      a.np.className = 'np ' + (u.is_player ? 'ally' : 'foe') + (this.targetable.has(u) ? ' tgt' : '') + (hov ? ' hov' : '') + (a.isDown ? ' down' : '');
      a.np.innerHTML = `<div class="nm"><img class="ei" src="${elIcon(u.element, 20)}" width="16" height="16"> ${u.name.replace(/ \[.*\]/, '')} <small>Lv${u.level}</small>${tag}${u.shrink_stacks ? `<small class="sk">⇣${u.shrink_stacks}</small>` : ''}</div><div class="bar"><span class="hp" style="width:${a.shown}%"></span></div>${a.isDown && u.downed_rounds_left > 0 ? `<div class="dw">revive in ${u.downed_rounds_left}</div>` : ''}<div class="chips">${st}${mark}</div>`;
    }
  }
}
