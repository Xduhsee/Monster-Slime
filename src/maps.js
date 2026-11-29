// Map definitions for Briarhold (the town) and the player's farm. Pure data, no three.js; the World class turns them into scenes.
// Tile legend: . grass  , dirt path  p cobble  g tall grass  T tree  ~ water  # rock  f flowers  B building wall  D door  X map exit  o tilled plot  F fence  L empty building lot
const mapRng = (seed) => { let a = seed | 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function grid(W, H, fill) { return Array.from({ length: H }, () => Array(W).fill(fill)); }
function tools(t) {
  const H = t.length, W = t[0].length;
  return { set: (x, z, c) => { if (x >= 0 && z >= 0 && x < W && z < H) t[z][x] = c; }, rect: (x0, z0, x1, z1, c) => { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (x >= 0 && z >= 0 && x < W && z < H) t[z][x] = c; } };
}

// ---------- Briarhold ----------
export const TOWN_W = 44, TOWN_H = 24;
// row N: z 5..7 doors at z 7 (front z 8); row S: z 14..16 doors at z 16 (front z 17). Every shop faces south onto its street.
const TOWN_SHOPS = [
  { svc: 'inn', text: 'INN', row: 'N', x0: 3, wall: 0xf0e0e0, roof: 0xc03a3a }, { svc: 'alchemist', text: 'ALCHEMIST', row: 'N', x0: 9, wall: 0xe0e8f0, roof: 0x3a6ac0 },
  { svc: 'toolsmith', text: 'TOOLSMITH', row: 'N', x0: 15, wall: 0xd8d0c0, roof: 0x6a5a4a }, { svc: 'general', text: 'GENERAL STALL', row: 'N', x0: 23, wall: 0xe8dcb8, roof: 0x9a6a2a },
  { svc: 'provisioner', text: 'PROVISIONER', row: 'N', x0: 29, wall: 0xdde8d0, roof: 0x4a8a3a }, { svc: 'market', text: 'REGIONAL MARKET', row: 'N', x0: 35, wall: 0xf0e4c8, roof: 0xb86a2a },
  { svc: 'tavern', text: 'TAVERN', row: 'S', x0: 3, wall: 0xe0cfb0, roof: 0x7a3a2a }, { svc: 'library', text: 'LIBRARY', row: 'S', x0: 9, wall: 0xd8dce8, roof: 0x4a4a8a },
  { svc: 'broker', text: 'MATERIAL BROKER', row: 'S', x0: 15, wall: 0xe4e0d0, roof: 0x5a7a7a }, { svc: 'caravan', text: 'CARAVAN', row: 'S', x0: 23, wall: 0xeadcc0, roof: 0xa04a7a },
  { svc: 'gambler', text: "GAMBLER'S STALL", row: 'S', x0: 29, wall: 0xe8d8d8, roof: 0x8a2a5a }, { svc: 'board', text: 'BOUNTY BOARD', row: 'S', x0: 35, wall: 0xdcd0c0, roof: 0x5a4a2a },
];
export function makeTown() {
  const W = TOWN_W, H = TOWN_H, t = grid(W, H, '.'), { set, rect } = tools(t), r = mapRng(7771), buildings = [], doors = {}, exits = {};
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) if (x < 2 || x > W - 3 || z < 3 || z > H - 3) t[z][x] = 'T'; else if (r() < 0.05) t[z][x] = 'f';
  rect(1, 8, W - 2, 9, 'p'); rect(2, 17, W - 3, 18, 'p'); rect(21, 8, 22, 18, 'p');       // north street, south street, the spine between
  rect(18, 10, 25, 15, '.'); for (const [x, z] of [[18, 10], [25, 10], [18, 15], [25, 15], [17, 12], [26, 13]]) set(x, z, 'f');
  rect(2, 4, 4, 4, 'T'); set(20, 12, '#'); set(23, 12, '#');                                  // the well stones
  for (const s of TOWN_SHOPS) {
    const z0 = s.row === 'N' ? 5 : 14, z1 = z0 + 2, cx = s.x0 + 2, dz = z1;
    rect(s.x0, z0, s.x0 + 4, z1, 'B'); set(cx, dz, 'D'); doors[`${cx},${dz}`] = { svc: s.svc, front: [cx, dz + 1] };
    buildings.push({ x0: s.x0, z0, x1: s.x0 + 4, z1, h: 1.6, wall: s.wall, roof: s.roof, text: s.text, doorX: cx, doorZ: dz });
  }
  rect(1, 8, 1, 9, 'X'); rect(W - 2, 8, W - 2, 9, 'X');
  exits['1,8'] = exits['1,9'] = { to: 'farm', x: 19, z: 25, dir: 'n', msg: 'Your farm' };
  exits[`${W - 2},8`] = exits[`${W - 2},9`] = { to: 'over', x: 4, z: 28, dir: 'e', msg: 'The farm road' };
  return { id: 'town', name: 'Briarhold', W, H, tiles: t, buildings, doors, exits, theme: 'town', start: { x: 5, z: 8, dir: 's' } };
}
export const INN_FRONT = { x: 5, z: 8 };
export const TOWN_SHOP_FRONT = (svc) => { const s = TOWN_SHOPS.find((q) => q.svc === svc); return { x: s.x0 + 2, z: (s.row === 'N' ? 7 : 16) + 1 }; };
export const TOWN_NPCS = [
  { id: 'mayor', name: 'Mayor Hale Penny', kind: 'npc', x: 22, z: 12, face: 's', look: 'female', tint: 0xd8c890 },
  { id: 'villager1', name: 'Villager', kind: 'npc', x: 12, z: 12, face: 'w', look: 'female', tint: 0xe0a0c0 },
  { id: 'villager2', name: 'Farmhand', kind: 'npc', x: 31, z: 12, face: 'e', look: 'male', tint: 0xa0c0e8 },
  { id: 'kid', name: 'Kid', kind: 'npc', x: 18, z: 13, face: 's', look: 'male', tint: 0xb8e8a0, small: true },
  { id: 'oldwoman', name: 'Old Woman', kind: 'npc', x: 7, z: 12, face: 'n', look: 'female', tint: 0xb8b8b8 },
  { id: 'signW', name: 'Sign', kind: 'sign', x: 3, z: 10, face: 's' },
  { id: 'signE', name: 'Sign', kind: 'sign', x: 40, z: 10, face: 's' },
];

// ---------- the farm ----------
export const FARM_W = 40, FARM_H = 30;
export const FARM_HOUSE = { x0: 16, z0: 4, x1: 22, z1: 7, doorX: 19, doorZ: 7 };
export const FARM_GATE_FRONT = { x: 19, z: 25 };
export const PLOT_RECTS = [[4, 10, 8, 12], [10, 10, 14, 12], [4, 15, 8, 17], [10, 15, 14, 17], [4, 20, 8, 22]];
export const SLOT_RECTS = {
  gather: { x0: 24, z0: 10, w: 5, d: 3 }, workshop: { x0: 31, z0: 10, w: 5, d: 3 }, rest: { x0: 24, z0: 16, w: 5, d: 3 }, outskirts: { x0: 31, z0: 16, w: 5, d: 3 }, market: { x0: 24, z0: 22, w: 5, d: 3 },
};
export const slotDoor = (id) => { const s = SLOT_RECTS[id]; return { x: s.x0 + 2, z: s.z0 + s.d - 1 }; };
export function plotAt(x, z) { for (let i = 0; i < PLOT_RECTS.length; i++) { const [a, b, c, d] = PLOT_RECTS[i]; if (x >= a && x <= c && z >= b && z <= d) return i; } return -1; }
export function makeFarm() {
  const W = FARM_W, H = FARM_H, t = grid(W, H, 'T'), { set, rect } = tools(t), r = mapRng(4242), doors = {}, exits = {};
  rect(2, 3, W - 3, 26, '.'); for (let z = 3; z <= 26; z++) for (let x = 2; x <= W - 3; x++) if (r() < 0.06) t[z][x] = 'f';
  rect(2, 3, W - 3, 3, 'F'); rect(2, 26, W - 3, 26, 'F'); rect(2, 3, 2, 26, 'F'); rect(W - 3, 3, W - 3, 26, 'F');
  rect(19, 26, 20, 26, ','); rect(19, 27, 20, 27, 'X'); rect(19, 8, 20, 25, ',');
  rect(FARM_HOUSE.x0, FARM_HOUSE.z0, FARM_HOUSE.x1, FARM_HOUSE.z1, 'B'); set(FARM_HOUSE.doorX, FARM_HOUSE.doorZ, 'D'); doors[`${FARM_HOUSE.doorX},${FARM_HOUSE.doorZ}`] = { svc: 'house', front: [FARM_HOUSE.doorX, FARM_HOUSE.doorZ + 1] };
  exits['19,27'] = exits['20,27'] = { to: 'town', x: 2, z: 8, dir: 'e', msg: 'Briarhold' };
  rect(21, 13, 35, 13, ','); rect(21, 19, 35, 19, ','); rect(21, 25, 28, 25, ',');            // door steps for the building lots
  for (const id in SLOT_RECTS) { const s = SLOT_RECTS[id]; rect(s.x0, s.z0, s.x0 + s.w - 1, s.z0 + s.d - 1, 'L'); }
  rect(30, 21, 36, 24, '~'); rect(29, 20, 37, 20, 'f'); for (const [x, z] of [[33, 25], [35, 25], [37, 24], [3, 24], [3, 5], [36, 5]]) set(x, z, 'T');
  for (const [x, z] of [[17, 14], [17, 22], [15, 8], [14, 24]]) set(x, z, '#');
  return { id: 'farm', name: 'Your Farm', W, H, tiles: t, buildings: [{ x0: FARM_HOUSE.x0, z0: FARM_HOUSE.z0, x1: FARM_HOUSE.x1, z1: FARM_HOUSE.z1, h: 2.1, wall: 0xe0d0b0, roof: 0x8a4a2a, text: 'HOME', doorX: FARM_HOUSE.doorX, doorZ: FARM_HOUSE.doorZ }], doors, exits, theme: 'farm', start: { x: 19, z: 8, dir: 's' } };
}
export const FARM_NPCS = [
  { id: 'board', name: 'Builder\'s board', kind: 'board', x: 18, z: 9, face: 's' },
  { id: 'mayor_farm', name: 'Mayor Hale Penny', kind: 'npc', x: 21, z: 9, face: 'w', look: 'female', tint: 0xd8c890 },
];
