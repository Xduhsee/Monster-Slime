// Overworld: tile map generation (pure, testable) and the three.js world scene (grid movement, NPCs, follower).
import { DATA } from './data.js';

export const MAP_W = 48, MAP_H = 36;
export const START = { x: 5, z: 28 };
export const INN_FRONT = { x: 10, z: 26 };
const DIRS = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
export const DIR_VEC = DIRS;
const rng = (() => { let a = 0x9e3779b9; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();

// Tile legend: . grass  , path  g tall grass  T tree  ~ water  # rock  f flowers  B building wall
//              h home door  i inn door  s shop door  w tower door
export function genMap() {
  const W = MAP_W, H = MAP_H, t = Array.from({ length: H }, () => Array(W).fill('T'));
  const set = (x, z, c) => { if (x >= 0 && z >= 0 && x < W && z < H) t[z][x] = c; };
  const rect = (x0, z0, x1, z1, c) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) set(x, z, c); };
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (rng() < 0.07) t[z][x] = '#';
  const meadow = (x0, z0, x1, z1) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const r = rng(); t[z][x] = r < 0.08 ? 'f' : '.'; } };
  meadow(2, 21, 17, 33);                       // Hearthfarm
  rect(18, 25, 29, 33, 'g');                   // Route 1 field
  rect(30, 8, 31, 29, ',');                    // the road north
  rect(2, 28, 31, 29, ','); rect(18, 29, 29, 29, 'g');   // town road; Route 1 narrows to one road row
  meadow(23, 10, 29, 14); rect(23, 12, 29, 14, 'g'); rect(23, 13, 25, 14, '~');  // pocket B (Alpha) with a pond
  meadow(32, 24, 32, 27); rect(33, 24, 38, 27, 'g');     // pocket C
  for (let z = 15; z <= 23; z++) { set(30, z, 'T'); set(32, z, 'T'); if (z >= 17 && z <= 22) set(31, z, 'g'); }   // Dorn's chokepoint
  rect(32, 9, 36, 9, ',');                     // one-tile lane to the tower yard
  meadow(36, 6, 46, 13); rect(37, 10, 45, 13, 'g'); rect(36, 9, 40, 9, ','); rect(40, 6, 40, 8, ',');
  rect(5, 26, 5, 27, ','); rect(10, 26, 10, 27, ','); rect(14, 26, 14, 27, ','); rect(4, 26, 15, 26, ',');
  const building = (x0, z0, x1, z1, doorX, doorZ, door) => { rect(x0, z0, x1, z1, 'B'); set(doorX, doorZ, door); };
  building(4, 23, 6, 25, 5, 25, 'h'); building(9, 23, 11, 25, 10, 25, 'i'); building(13, 23, 15, 25, 14, 25, 's'); building(38, 2, 42, 5, 40, 5, 'w');
  for (const [x, z] of [[7, 28], [18, 27], [29, 26], [27, 12], [24, 28], [31, 17], [34, 9], [38, 8], [16, 27], [12, 30], [8, 31]]) if (t[z][x] === 'T' || t[z][x] === '#' || t[z][x] === 'f') set(x, z, t[z][x] === 'f' ? '.' : '.');
  return t;
}
export const blocks = (c) => c === 'T' || c === '#' || c === '~' || c === 'B';

export const NPC_DEFS = [
  { id: 'elder', name: 'Elder Maro', kind: 'npc', x: 7, z: 28, face: 's', color: 0x8a6a3a, hat: 0xcccccc },
  { id: 'villager1', name: 'Villager', kind: 'npc', x: 12, z: 30, face: 'w', color: 0xb05a7a },
  { id: 'villager2', name: 'Farmhand', kind: 'npc', x: 8, z: 31, face: 'e', color: 0x5a8ab0, hat: 0xe0c060 },
  { id: 'kid', name: 'Kid', kind: 'npc', x: 16, z: 27, face: 's', color: 0x70b060 },
  { id: 'sign1', name: 'Sign', kind: 'sign', x: 18, z: 27, face: 's' },
  { id: 'sign2', name: 'Sign', kind: 'sign', x: 29, z: 26, face: 's' },
  { id: 'sign3', name: 'Sign', kind: 'sign', x: 38, z: 8, face: 's' },
  { id: 'rina', name: 'Tamer Rina', kind: 'trainer', x: 24, z: 28, face: 'w', sight: 4, color: 0xd05050, hat: 0x602020, team: [['fire_slime', 4], ['nature_slime', 4]], gold: 90 },
  { id: 'dorn', name: 'Tamer Dorn', kind: 'trainer', x: 31, z: 17, face: 's', sight: 4, color: 0x5060d0, hat: 0x203060, team: [['earth_golem', 7], ['water_slime', 6]], gold: 150 },
  { id: 'acolyte', name: 'Corrupted Acolyte', kind: 'trainer', x: 34, z: 9, face: 'w', sight: 4, color: 0x7a3aa0, hat: 0x301040, team: [['shadow_slime', 9], ['wind_golem', 10], ['shadow_golem', 9]], gold: 240 },
  { id: 'alpha', name: 'Alpha', kind: 'alpha', x: 27, z: 12, face: 's' },
];

export function zoneAt(x, z) {
  if (x >= 36 && z <= 14) return { id: 'tower', name: 'Tower Grounds', lo: 8, hi: 11, golem: 0.35, env: 'tower' };
  if ((x >= 30 && z <= 27) || (x >= 22 && z <= 14)) return { id: 'route2', name: 'Route 2', lo: 5, hi: 8, golem: 0.25, env: 'grass' };
  if (x >= 18) return { id: 'route1', name: 'Route 1', lo: 3, hi: 5, golem: 0.08, env: 'grass' };
  return { id: 'town', name: 'Hearthfarm', lo: 3, hi: 5, golem: 0, env: 'grass' };
}
export function wildPool(zone) {
  const all = Object.values(DATA.creatures).filter((c) => c.tier === 1);
  return { slimes: all.filter((c) => c.line === 'slime').map((c) => c.id), golems: all.filter((c) => c.line === 'golem').map((c) => c.id), golemChance: zone.golem };
}

const COL = {
  fire: 0xff6a2b, shadow: 0x7a4fd0, lightning: 0xffd93a, earth: 0xa08050, water: 0x3aa0ff, wind: 0x7fe3d0, light: 0xfff0a0, nature: 0x5fcf5a, life: 0xff8ab8,
};

export class World {
  constructor(T, view) {
    this.T = T; this.view = view; this.tiles = genMap(); this.scene = new T.Scene(); this.hooks = {};
    this.camera = new T.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 120);
    this.hero = { tx: START.x, tz: START.z, x: START.x, z: START.z, dir: 's', moving: false, p: 0, from: [0, 0], to: [0, 0], dur: 0.2, step: 0 };
    this.npcs = []; this.trail = []; this.follower = null; this.lead = null; this.camPos = new T.Vector3(); this.input = { dir: null, run: false }; this.locked = false; this.t = 0; this.crystalState = 'corrupt';
    this.build();
  }
  tile(x, z) { return x < 0 || z < 0 || x >= MAP_W || z >= MAP_H ? 'T' : this.tiles[z][x]; }
  npcAt(x, z) { return this.npcs.find((n) => !n.removed && n.tx === x && n.tz === z); }
  walkable(x, z) { return !blocks(this.tile(x, z)) && !this.npcAt(x, z); }
  build() {
    const T = this.T, s = this.scene; s.background = new T.Color(0x9ec8f0); s.fog = new T.Fog(0x9ec8f0, 26, 60);
    s.add(new T.HemisphereLight(0xdff0ff, 0x4a5a3a, 1.1));
    const sun = new T.DirectionalLight(0xfff0d0, 1.5); sun.position.set(-8, 18, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 }); s.add(sun); s.add(sun.target); this.sun = sun;
    const W = MAP_W, H = MAP_H, tl = this.tiles, geoG = new T.BoxGeometry(1, 0.3, 1), m4 = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), sc = new T.Vector3(1, 1, 1), col = new T.Color();
    const cells = { g: [], tall: [], tree: [], rock: [], flower: [] };
    const ground = new T.InstancedMesh(geoG, new T.MeshStandardMaterial({ roughness: 1 }), W * H); ground.receiveShadow = true;
    let gi = 0;
    for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
      const c = tl[z][x], r = rng(); let color = 0x5a9a42, y = -0.15;
      if (c === ',') { color = 0xc2a572; y = -0.17; } else if (c === 'g') { color = 0x3f7f32; cells.tall.push([x, z]); } else if (c === '~') { color = 0x2f78c0; y = -0.28; }
      else if (c === 'B' || c === 'h' || c === 'i' || c === 's' || c === 'w') { color = 0x8a8a8a; }
      else { if (c === 'T') cells.tree.push([x, z]); if (c === '#') cells.rock.push([x, z]); if (c === 'f') cells.flower.push([x, z]); }
      col.setHex(color); col.offsetHSL(0, 0, (r - 0.5) * 0.06); v.set(x, y, z); m4.compose(v, q, sc); ground.setMatrixAt(gi, m4); ground.setColorAt(gi, col); gi++;
    }
    ground.count = gi; s.add(ground);
    const inst = (geo, mat, list, place, shadow = false) => { const m = new T.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach((c, i) => { place(c, i); m4.compose(v, q, sc); m.setMatrixAt(i, m4); }); m.castShadow = shadow; m.count = list.length; s.add(m); return m; };
    // tall grass: three blades per tile
    const blades = []; for (const [x, z] of cells.tall) for (let k = 0; k < 3; k++) blades.push([x, z, k]);
    inst(new T.ConeGeometry(0.22, 0.85, 5), new T.MeshStandardMaterial({ color: 0x2f7a2a, roughness: 1 }), blades, ([x, z, k]) => { v.set(x - 0.28 + k * 0.28 + (rng() - 0.5) * 0.15, 0.3, z + (rng() - 0.5) * 0.6); q.identity(); sc.set(1, 0.8 + rng() * 0.6, 1); });
    sc.set(1, 1, 1);
    inst(new T.CylinderGeometry(0.12, 0.17, 0.9, 6), new T.MeshStandardMaterial({ color: 0x6b4a2a }), cells.tree, ([x, z]) => { v.set(x, 0.45, z); q.identity(); sc.set(1, 1, 1); });
    inst(new T.ConeGeometry(0.62, 1.1, 7), new T.MeshStandardMaterial({ color: 0x2c6a36, roughness: 1 }), cells.tree, ([x, z]) => { v.set(x, 1.3, z); q.identity(); sc.set(1, 1, 1); }, true);
    inst(new T.ConeGeometry(0.46, 0.9, 7), new T.MeshStandardMaterial({ color: 0x347a3e, roughness: 1 }), cells.tree, ([x, z]) => { v.set(x, 1.95, z); q.identity(); sc.set(1, 1, 1); }, true);
    inst(new T.DodecahedronGeometry(0.4, 0), new T.MeshStandardMaterial({ color: 0x8a8a94, roughness: 1 }), cells.rock, ([x, z]) => { v.set(x, 0.25, z); q.identity(); sc.set(1, 0.8, 1); }, true); sc.set(1, 1, 1);
    const fl = inst(new T.SphereGeometry(0.1, 6, 5), new T.MeshStandardMaterial({ color: 0xffffff }), cells.flower, ([x, z]) => { v.set(x + (rng() - 0.5) * 0.5, 0.1, z + (rng() - 0.5) * 0.5); q.identity(); sc.set(1, 1, 1); });
    cells.flower.forEach((_, i) => fl.setColorAt(i, col.setHex([0xff7aa8, 0xffe060, 0xffffff, 0xb090ff][i % 4])));
    // water shimmer plane
    const water = new T.Mesh(new T.PlaneGeometry(W, H), new T.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0 })); water.rotation.x = -Math.PI / 2; s.add(water);
    this.buildings();
    this.hero.mesh = this.makeHero(); s.add(this.hero.mesh);
    for (const d of NPC_DEFS) this.addNpc(d);
    this.updateCamera(true);
  }
  label(text, color = '#fff') {
    const T = this.T, c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, 8, 256, 48); x.font = 'bold 36px sans-serif'; x.fillStyle = color; x.textAlign = 'center'; x.fillText(text, 128, 46);
    const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthTest: false })); sp.scale.set(2.2, 0.55, 1); sp.renderOrder = 10; return sp;
  }
  buildings() {
    const T = this.T, s = this.scene, mk = (x0, z0, x1, z1, h, wall, roof, text, doorX, doorZ) => {
      const w = x1 - x0 + 1, d = z1 - z0 + 1, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, g = new T.Group();
      const b = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color: wall, roughness: 0.9 })); b.position.set(cx, h / 2, cz); b.castShadow = b.receiveShadow = true; g.add(b);
      const r = new T.Mesh(new T.ConeGeometry(Math.max(w, d) * 0.78, 1.2, 4), new T.MeshStandardMaterial({ color: roof, roughness: 0.8 })); r.position.set(cx, h + 0.6, cz); r.rotation.y = Math.PI / 4; r.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); r.castShadow = true; g.add(r);
      const door = new T.Mesh(new T.BoxGeometry(0.7, 1.0, 0.1), new T.MeshStandardMaterial({ color: 0x3a2412 })); door.position.set(doorX, 0.5, doorZ + 0.5); g.add(door);
      const lb = this.label(text); lb.position.set(cx, h + 1.9, cz); g.add(lb); s.add(g); return g;
    };
    mk(4, 23, 6, 25, 1.6, 0xe0d0b0, 0x8a4a2a, 'HOME', 5, 25); mk(9, 23, 11, 25, 1.6, 0xf0e0e0, 0xc03a3a, 'INN', 10, 25); mk(13, 23, 15, 25, 1.6, 0xe0e8f0, 0x3a6ac0, 'SHOP', 14, 25);
    const tw = new T.Group(); tw.position.set(40, 0, 3.5);
    const base = new T.Mesh(new T.CylinderGeometry(2.8, 3.2, 5, 10), new T.MeshStandardMaterial({ color: 0x585866, roughness: 1 })); base.position.y = 2.5; base.castShadow = true; tw.add(base);
    const mid = new T.Mesh(new T.CylinderGeometry(1.8, 2.4, 4, 10), new T.MeshStandardMaterial({ color: 0x4a4a58, roughness: 1 })); mid.position.y = 7; mid.castShadow = true; tw.add(mid);
    const crystal = new T.Mesh(new T.OctahedronGeometry(1, 0), new T.MeshStandardMaterial({ color: 0x8a40d0, emissive: 0x8a40d0, emissiveIntensity: 1.2 })); crystal.position.y = 10.4; tw.add(crystal);
    const cl = new T.PointLight(0x9a50e0, 40, 22, 1.4); cl.position.y = 10.4; tw.add(cl);
    const door = new T.Mesh(new T.BoxGeometry(1.1, 1.8, 0.2), new T.MeshStandardMaterial({ color: 0x1a1020 })); door.position.set(0, 0.9, 2.1); tw.add(door);
    const lb = this.label('TOWER', '#e0b0ff'); lb.position.set(0, 12.6, 0); tw.add(lb); this.crystal = crystal; this.crystalLight = cl; s.add(tw);
  }
  setCrystal(state) { this.crystalState = state; const c = state === 'clean' ? 0x60e0a0 : 0x8a40d0; this.crystal.material.color.setHex(c); this.crystal.material.emissive.setHex(c); this.crystalLight.color.setHex(c); }
  makeHero() {
    const T = this.T, g = new T.Group(), body = new T.Group(); g.add(body);
    const cloak = new T.Mesh(new T.ConeGeometry(0.42, 1.1, 10), new T.MeshStandardMaterial({ color: 0x2b4a9a, roughness: 0.8 })); cloak.position.y = 0.55; cloak.castShadow = true; body.add(cloak);
    const head = new T.Mesh(new T.SphereGeometry(0.24, 14, 12), new T.MeshStandardMaterial({ color: 0xf0c8a0 })); head.position.y = 1.28; head.castShadow = true; body.add(head);
    const hair = new T.Mesh(new T.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new T.MeshStandardMaterial({ color: 0x5a3a20 })); hair.position.y = 1.31; body.add(hair);
    const scarf = new T.Mesh(new T.TorusGeometry(0.2, 0.06, 6, 12), new T.MeshStandardMaterial({ color: 0xd04040 })); scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.05; body.add(scarf);
    for (const sx of [-0.1, 0.1]) { const e = new T.Mesh(new T.SphereGeometry(0.035, 6, 6), new T.MeshBasicMaterial({ color: 0x101018 })); e.position.set(sx, 1.3, 0.22); body.add(e); }
    g.userData.body = body; return g;
  }
  addNpc(d) {
    const T = this.T, n = { ...d, tx: d.x, tz: d.z, x: d.x, z: d.z, dir: d.face, removed: false, alert: null, done: false }; const g = new T.Group();
    if (d.kind === 'sign') {
      const post = new T.Mesh(new T.BoxGeometry(0.12, 0.8, 0.12), new T.MeshStandardMaterial({ color: 0x6a4a2a })); post.position.y = 0.4; g.add(post);
      const board = new T.Mesh(new T.BoxGeometry(0.8, 0.5, 0.1), new T.MeshStandardMaterial({ color: 0xc09a60 })); board.position.y = 0.95; board.castShadow = true; g.add(board);
    } else if (d.kind === 'alpha') {
      const cid = 'earth_golem', b = this.view.buildCreature(cid, 'Alpha'); b.group.scale.setScalar(b.scale * 0.9); g.add(b.group); n.anim = b.anim; n.body = b.body; n.top = b.top;
      const ring = new T.Mesh(new T.RingGeometry(1.1, 1.3, 36), new T.MeshBasicMaterial({ color: 0xffd040, transparent: true, opacity: 0.8, side: T.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring); n.ring = ring;
      const lb = this.label('ALPHA', '#ffd060'); lb.position.y = 3.6; g.add(lb);
    } else {
      const body = new T.Group(); g.add(body); n.body = body;
      const robe = new T.Mesh(new T.ConeGeometry(0.4, 1.0, 9), new T.MeshStandardMaterial({ color: d.color || 0x888888, roughness: 0.8 })); robe.position.y = 0.5; robe.castShadow = true; body.add(robe);
      const head = new T.Mesh(new T.SphereGeometry(0.23, 12, 10), new T.MeshStandardMaterial({ color: 0xf0c8a0 })); head.position.y = 1.2; head.castShadow = true; body.add(head);
      if (d.hat) { const hat = new T.Mesh(new T.ConeGeometry(0.3, 0.35, 8), new T.MeshStandardMaterial({ color: d.hat })); hat.position.y = 1.5; body.add(hat); }
      for (const sx of [-0.09, 0.09]) { const e = new T.Mesh(new T.SphereGeometry(0.03, 6, 6), new T.MeshBasicMaterial({ color: 0x101018 })); e.position.set(sx, 1.22, 0.2); body.add(e); }
    }
    const bubble = this.label('!', '#ffe060'); bubble.scale.set(0.7, 0.4, 1); bubble.position.y = 2.1; bubble.visible = false; g.add(bubble); n.bubble = bubble;
    g.position.set(n.x, 0, n.z); g.rotation.y = this.faceAngle(n.dir); s_add(this.scene, g); n.mesh = g; this.npcs.push(n); return n;
  }
  faceAngle(d) { return { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 }[d]; }
  removeNpc(id) { const n = this.npcs.find((x) => x.id === id); if (n) { n.removed = true; n.mesh.visible = false; } }
  setLead(unit) {
    if (this.follower) { this.scene.remove(this.follower.group); this.follower = null; }
    this.lead = unit; if (!unit) return;
    const b = this.view.buildCreature(unit.creature_id, ''); b.group.scale.setScalar(0.5 * (1 - 0.05 * unit.shrink_stacks)); b.group.position.set(this.hero.x, 0, this.hero.z + 1);
    this.follower = { ...b, fx: this.hero.x, fz: this.hero.z + (this.hero.dir === 'n' ? 1 : this.hero.dir === 's' ? -1 : 0), ph: Math.random() * 6 }; this.scene.add(b.group);
    b.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }
  teleport(x, z, dir = 's') { const h = this.hero; h.tx = h.x = x; h.tz = h.z = z; h.dir = dir; h.moving = false; this.trail = []; if (this.follower) { this.follower.fx = x; this.follower.fz = z + 1; } this.updateCamera(true); }
  tryMove(dir) {
    const h = this.hero; if (h.moving) return false; h.dir = dir; const [dx, dz] = DIRS[dir], nx = h.tx + dx, nz = h.tz + dz;
    if (!this.walkable(nx, nz)) return false; // doors are walkable: stepping onto one triggers it
    h.moving = true; h.p = 0; h.from = [h.tx, h.tz]; h.to = [nx, nz]; h.dur = this.input.run ? 0.12 : 0.2; return true;
  }
  facingTile() { const h = this.hero, [dx, dz] = DIRS[h.dir]; return [h.tx + dx, h.tz + dz]; }
  update(dt, t) {
    this.t = t; const h = this.hero;
    if (!this.locked && !h.moving && this.input.dir) this.tryMove(this.input.dir);
    if (h.moving) {
      h.p += dt / h.dur; const p = Math.min(1, h.p); h.x = h.from[0] + (h.to[0] - h.from[0]) * p; h.z = h.from[1] + (h.to[1] - h.from[1]) * p;
      if (p >= 1) { this.trail.unshift([h.from[0], h.from[1]]); this.trail.length = Math.min(this.trail.length, 3); h.tx = h.to[0]; h.tz = h.to[1]; h.x = h.tx; h.z = h.tz; h.moving = false; h.step++; if (this.hooks.onArrive) this.hooks.onArrive(h.tx, h.tz); }
    }
    const m = h.mesh; m.position.set(h.x, 0, h.z); m.rotation.y = this.faceAngle(h.dir);
    m.userData.body.position.y = h.moving ? Math.abs(Math.sin(h.p * Math.PI * 2)) * 0.08 : Math.sin(t * 2) * 0.01; m.userData.body.rotation.z = h.moving ? Math.sin(h.p * Math.PI * 2) * 0.06 : 0;
    const f = this.follower;
    if (f) {
      const tgt = this.trail[0] || [h.tx, h.tz + 1], tx = tgt[0], tz = tgt[1];
      f.fx += (tx - f.fx) * Math.min(1, dt * 9); f.fz += (tz - f.fz) * Math.min(1, dt * 9);
      f.group.position.set(f.fx, 0, f.fz); f.group.rotation.y = Math.atan2(h.x - f.fx, h.z - f.fz); for (const fn of f.anim) fn(t, f.ph);
    }
    for (const n of this.npcs) {
      if (n.removed) continue; if (n.anim) for (const fn of n.anim) fn(t, 0); if (n.ring) n.ring.rotation.z = t;
      if (n.kind === 'alpha') n.mesh.position.y = Math.sin(t * 2) * 0.03;
      n.mesh.rotation.y = this.faceAngle(n.dir); if (n.kind !== 'alpha') n.mesh.position.set(n.x, 0, n.z);
    }
    this.crystal.rotation.y = t * 0.8; this.crystal.position.y = 10.4 + Math.sin(t * 1.5) * 0.2;
    this.updateCamera(false, dt);
  }
  updateCamera(snap, dt = 0.016) {
    const h = this.hero, want = new this.T.Vector3(h.x + 0.5, 12.5, h.z + 10.5); if (snap) this.camPos.copy(want); else this.camPos.lerp(want, Math.min(1, dt * 5));
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camPos.x - 0.5, 0, this.camPos.z - 10); this.sun.position.set(h.x - 8, 18, h.z + 6); this.sun.target.position.set(h.x, 0, h.z);
  }
  // Trainer line of sight: in front of the trainer, up to `sight` tiles, one tile of lateral tolerance, not through blockers.
  sees(n) {
    if (n.kind !== 'trainer' || n.done || n.removed) return false; const h = this.hero, [dx, dz] = DIRS[n.dir];
    for (let i = 1; i <= n.sight; i++) {
      const cx = n.tx + dx * i, cz = n.tz + dz * i; if (blocks(this.tile(cx, cz))) return false;
      if (Math.abs((h.tx - cx) * dz) + Math.abs((h.tz - cz) * dx) <= 1 && (h.tx - cx) * dx + (h.tz - cz) * dz === 0) return true;
      if (h.tx === cx && h.tz === cz) return true;
    }
    return false;
  }
  async walkNpcTo(n, tx, tz, speed = 0.18) {
    while (n.tx !== tx || n.tz !== tz) {
      const dx = Math.sign(tx - n.tx), dz = dx ? 0 : Math.sign(tz - n.tz); n.dir = dx > 0 ? 'e' : dx < 0 ? 'w' : dz > 0 ? 's' : 'n';
      const fx = n.tx, fz = n.tz; n.tx += dx; n.tz += dz;
      await this.view.tween(speed, (p) => { n.x = fx + (n.tx - fx) * p; n.z = fz + (n.tz - fz) * p; });
    }
  }
}
function s_add(scene, g) { scene.add(g); }
