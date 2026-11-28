// Shared graphics helpers: sprite textures, hero sheet frames, canvas-drawn element / status icons.
import { SPR, HERO_SHEET, HERO_FACE } from './sprites.js';
import { DATA } from './data.js';

const TEXC = new Map();
export function spriteTex(T, key) {
  if (TEXC.has(key)) return TEXC.get(key);
  const src = SPR[key] || SPR.fire_slime; const tex = new T.Texture(); const im = new Image();
  im.onload = () => { tex.image = im; tex.needsUpdate = true; };
  im.src = src; tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = T.SRGBColorSpace;
  TEXC.set(key, tex); return tex;
}
// frame of a sheet (cols x rows) as its own texture (shares the image, own offset)
export function sheetFrame(T, look, col, row) {
  const k = 'hero_' + look; let base = TEXC.get(k);
  if (!base) { base = new T.Texture(); const im = new Image(); im.onload = () => { base.image = im; base.needsUpdate = true; for (const t of base.kids) { t.image = im; t.needsUpdate = true; } }; im.src = HERO_SHEET[look] || HERO_SHEET.male; base.kids = []; TEXC.set(k, base); }
  const t = new T.Texture(); t.magFilter = T.NearestFilter; t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace;
  t.repeat.set(1 / 9, 1 / 4); t.offset.set(col / 9, 1 - (row + 1) / 4); if (base.image) { t.image = base.image; t.needsUpdate = true; } base.kids.push(t); return t;
}
export function setFrame(t, col, row) { t.offset.set(col / 9, 1 - (row + 1) / 4); }
export const faceSrc = (look) => HERO_FACE[look] || HERO_FACE.male;
export const sprSrc = (key) => SPR[key] || SPR.fire_slime;
export const facingOf = (key) => DATA.facing[key] || 'R';

// ---------- icons (canvas) ----------
const ICONC = new Map();
const EL = {
  fire: '#ff6a2b', shadow: '#7a4fd0', lightning: '#ffd93a', earth: '#a08050', water: '#3aa0ff', wind: '#7fe3d0', light: '#fff0a0', nature: '#5fcf5a', magma: '#ff3d1a', storm: '#6a8cff',
  venom: '#9acd32', ice: '#9be7ff', mud: '#7a5a3a', crystal: '#d070ff', life: '#ff8ab8', spirit: '#c8d8ff', thorn: '#3a8a3a', metal: '#b0b8c8', void: '#401060', sun: '#ffb020',
};
export const ELHEX = EL;
function cv(n = 32) { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; }
function glyph(x, el, n) {
  const m = n / 2; x.fillStyle = 'rgba(255,255,255,.92)'; x.strokeStyle = 'rgba(255,255,255,.92)'; x.lineWidth = n * 0.07; x.lineJoin = 'round'; x.lineCap = 'round'; x.beginPath();
  const k = n / 32;
  switch (el) {
    case 'fire': case 'magma': case 'sun': x.moveTo(m, 6 * k); x.bezierCurveTo(26 * k, 14 * k, 24 * k, 26 * k, m, 26 * k); x.bezierCurveTo(8 * k, 26 * k, 7 * k, 17 * k, 13 * k, 12 * k); x.bezierCurveTo(14 * k, 15 * k, 16 * k, 15 * k, m, 6 * k); x.fill(); break;
    case 'water': case 'mud': x.moveTo(m, 5 * k); x.bezierCurveTo(26 * k, 16 * k, 24 * k, 26 * k, m, 26 * k); x.bezierCurveTo(8 * k, 26 * k, 6 * k, 16 * k, m, 5 * k); x.fill(); break;
    case 'lightning': case 'storm': x.moveTo(18 * k, 4 * k); x.lineTo(9 * k, 18 * k); x.lineTo(15 * k, 18 * k); x.lineTo(13 * k, 28 * k); x.lineTo(23 * k, 13 * k); x.lineTo(17 * k, 13 * k); x.closePath(); x.fill(); break;
    case 'nature': case 'thorn': x.moveTo(8 * k, 24 * k); x.bezierCurveTo(6 * k, 10 * k, 18 * k, 5 * k, 26 * k, 6 * k); x.bezierCurveTo(26 * k, 18 * k, 18 * k, 26 * k, 8 * k, 24 * k); x.fill(); break;
    case 'earth': case 'metal': case 'crystal': x.moveTo(m, 5 * k); x.lineTo(25 * k, 13 * k); x.lineTo(20 * k, 26 * k); x.lineTo(12 * k, 26 * k); x.lineTo(7 * k, 13 * k); x.closePath(); x.fill(); break;
    case 'wind': case 'spirit': x.arc(m, m, 8 * k, 0.5, 5.2); x.stroke(); x.beginPath(); x.arc(m + 2 * k, m, 3.5 * k, 0, 6.3); x.stroke(); break;
    case 'light': x.moveTo(m, 4 * k); x.lineTo(19 * k, 13 * k); x.lineTo(28 * k, m); x.lineTo(19 * k, 19 * k); x.lineTo(m, 28 * k); x.lineTo(13 * k, 19 * k); x.lineTo(4 * k, m); x.lineTo(13 * k, 13 * k); x.closePath(); x.fill(); break;
    case 'shadow': case 'void': x.arc(m, m, 9 * k, 0.9, 5.4); x.arc(m + 4 * k, m - 2 * k, 7 * k, 5, 1.1, true); x.fill(); break;
    case 'venom': x.arc(m, 13 * k, 8 * k, 0, 6.3); x.fill(); x.fillRect(11 * k, 19 * k, 10 * k, 7 * k); break;
    case 'ice': for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; x.moveTo(m + Math.cos(a) * 10 * k, m + Math.sin(a) * 10 * k); x.lineTo(m - Math.cos(a) * 10 * k, m - Math.sin(a) * 10 * k); } x.stroke(); break;
    case 'life': x.moveTo(m, 26 * k); x.bezierCurveTo(2 * k, 16 * k, 6 * k, 5 * k, m, 11 * k); x.bezierCurveTo(26 * k, 5 * k, 30 * k, 16 * k, m, 26 * k); x.fill(); break;
    default: x.arc(m, m, 7 * k, 0, 6.3); x.fill();
  }
}
export function elIcon(el, n = 32) {
  const key = 'e' + el + n; if (ICONC.has(key)) return ICONC.get(key);
  const [c, x] = cv(n), col = EL[el] || '#bbb', m = n / 2;
  const g = x.createRadialGradient(m - n * 0.15, m - n * 0.2, 1, m, m, m); g.addColorStop(0, '#fff'); g.addColorStop(0.25, col); g.addColorStop(1, '#201810');
  x.fillStyle = g; x.beginPath(); x.arc(m, m, m - 1.5, 0, 6.3); x.fill(); x.lineWidth = 2; x.strokeStyle = '#2a1c0c'; x.stroke();
  glyph(x, el, n); const u = c.toDataURL(); ICONC.set(key, u); return u;
}
// status badge: color disc + 2-letter mark; green rim = buff, red rim = harmful
export const STCOL = {
  burn: '#ff7a3a', hex: '#a070ff', stun: '#ffe040', fortify: '#c09060', ward: '#50b0ff', evasion: '#80f0d0', bless: '#fff0a0', regen: '#70e070', static: '#ffe94a', freeze: '#9be7ff', prism: '#e0a0ff',
  lifeline: '#ff7aa0', siphon: '#c04a8a', barbs: '#6aa040', sunder: '#b07040', erase: '#808090', radiance: '#fff4b0', scorch: '#ff5020', toxin: '#8acd32', mire: '#7a5a3a',
};
const STMARK = { burn: 'Bu', hex: 'Hx', stun: 'St', fortify: 'Fo', ward: 'Wd', evasion: 'Ev', bless: 'Bl', regen: 'Rg', static: 'Sc', freeze: 'Fz', prism: 'Pr', lifeline: 'Li', siphon: 'Si', barbs: 'Ba', sunder: 'Su', erase: 'Er', radiance: 'Ra', scorch: 'So', toxin: 'To', mire: 'Mi' };
const STBUFF = ['fortify', 'ward', 'evasion', 'bless', 'regen', 'prism', 'lifeline', 'barbs', 'radiance'];
export const isBuff = (id) => STBUFF.includes(id);
export function stIcon(id, n = 28) {
  const key = 's' + id + n; if (ICONC.has(key)) return ICONC.get(key);
  const [c, x] = cv(n), col = STCOL[id] || '#999', m = n / 2;
  x.fillStyle = col; x.beginPath(); x.arc(m, m, m - 3, 0, 6.3); x.fill();
  x.lineWidth = 3; x.strokeStyle = isBuff(id) ? '#3fa84a' : '#c23a2a'; x.stroke();
  x.fillStyle = '#1c1208'; x.font = `bold ${Math.round(n * 0.42)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(STMARK[id] || id.slice(0, 2), m, m + 1);
  const u = c.toDataURL(); ICONC.set(key, u); return u;
}
