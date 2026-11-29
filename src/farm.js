// Farm and town-economy rules (pure, no DOM, testable in node). Ports the design's farm.md / crafting-and-shops.md; every number is the design's test value.
import { DATA } from './data.js';

export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
export const seasonOf = (day) => Math.floor(((day - 1) % 112) / 28);
export const dayOfSeason = (day) => ((day - 1) % 28) + 1;
export const seasonIndex = (day) => Math.floor((day - 1) / 28);

// Tier 1 materials (one per element) and the ten body-family foods.
export const MATS = {
  ember_sulfur: { name: 'Ember Sulfur', el: 'fire' }, shade_dust: { name: 'Shade Dust', el: 'shadow' }, spark_shard: { name: 'Spark Shard', el: 'lightning' }, iron_bark: { name: 'Iron Bark', el: 'earth' },
  dew_vial: { name: 'Dew Vial', el: 'water' }, gale_feather: { name: 'Gale Feather', el: 'wind' }, glow_petal: { name: 'Glow Petal', el: 'light' }, wild_herb: { name: 'Wild Herb', el: 'nature' },
  fieldgrain: { name: 'Fieldgrain', food: 'Beasts' }, dewblossom: { name: 'Dewblossom', food: 'Fae' }, warbean: { name: 'Warbean', food: 'Beastfolk' }, sunseed: { name: 'Sunseed', food: 'Birds and reptiles' },
  emberpepper: { name: 'Emberpepper', food: 'Dragonkin' }, inkberry: { name: 'Inkberry', food: 'Arcane objects' }, graveroot: { name: 'Graveroot', food: 'Undead' }, sporecap: { name: 'Sporecap', food: 'Insects and fungi' },
  gloomkelp: { name: 'Gloomkelp', food: 'Abyssal' }, moonmelon: { name: 'Moonmelon', food: 'Celestial' },
};
export const EL_MAT = { fire: 'ember_sulfur', shadow: 'shade_dust', lightning: 'spark_shard', earth: 'iron_bark', water: 'dew_vial', wind: 'gale_feather', light: 'glow_petal', nature: 'wild_herb' };
export const FOODS = Object.keys(MATS).filter((k) => MATS[k].food);
export const matName = (id) => (MATS[id] || DATA.items[id] || { name: id }).name;
export const DROP_ONLY = ['fire', 'shadow', 'lightning', 'water'];
// crops: season index and grow days (herbs and petals 2, bark and feathers 3, foods 2)
export const CROPS = {
  wild_herb: { s: 0, d: 2 }, glow_petal: { s: 1, d: 2 }, iron_bark: { s: 2, d: 3 }, gale_feather: { s: 3, d: 3 },
  fieldgrain: { s: 0, d: 2 }, dewblossom: { s: 0, d: 2 }, warbean: { s: 0, d: 2 }, sunseed: { s: 1, d: 2 }, emberpepper: { s: 1, d: 2 },
  inkberry: { s: 2, d: 2 }, graveroot: { s: 2, d: 2 }, sporecap: { s: 2, d: 2 }, gloomkelp: { s: 3, d: 2 }, moonmelon: { s: 3, d: 2 },
};
export const PLOT_YIELD = [4, 8, 12];

// Farm sites. Jobs: the plot offers Grower or Reaper; each building offers its own.
export const SITES = {
  gather: { name: 'Gather', gold: 100, mat: 'glow_petal', jobs: ['forager'], blurb: 'Once a day, gather a small pile of materials. Foragers add more.' },
  workshop: { name: 'Workshop', gold: 100, mat: 'wild_herb', jobs: ['crafter'], blurb: 'Free crafting with a monster at work. Queue 2 per level.' },
  rest: { name: 'Rest area', gold: 200, mat: 'wild_herb', jobs: ['caretaker'], blurb: 'Caretakers clear extra slime shrink each night.' },
  outskirts: { name: 'Wild outskirts', gold: 200, mat: 'gale_feather', jobs: ['hunter'], blurb: 'Hunters bring home materials of their element.' },
  market: { name: 'Market', gold: 400, mat: 'shade_dust', jobs: ['merchant'], blurb: 'Merchants cut town prices (5% each, capped at 50%).' },
};
export const SITE_IDS = Object.keys(SITES);
export const PLOT_JOBS = ['grower', 'reaper'];
export const JOB_NAME = { grower: 'Grower', reaper: 'Reaper', forager: 'Forager', crafter: 'Crafter', caretaker: 'Caretaker', hunter: 'Hunter', merchant: 'Merchant', trainer: 'Trainer', incubator: 'Incubator', researcher: 'Researcher' };
export const LV_GOLD = [1, 2, 8], LV_MAT = [4, 8, 24];
export const PLOT_UNLOCK = [{ gold: 300, mat: 4, bp: 1 }, { gold: 600, mat: 8, bp: 2 }, { gold: 1000, mat: 24, bp: 3 }];
export const PLOT_UP = [null, { gold: 600, mat: 8, bp: 2 }, { gold: 2400, mat: 24, bp: 3 }];
export const BP_PRICE = { 1: 80, 2: 240, 3: 720 };
export const FEED_PRICE = 25, RICH_PRICE = 45, SEED_PRICE = 60, PACK = 10, PACK_OFF = 0.9;

export function newFarm() {
  return { day: 1, plots: Array.from({ length: 5 }, (_, i) => ({ open: i < 2, lvl: 1, crop: null, left: 0 })), built: { gather: 0, workshop: 0, rest: 0, outskirts: 0, market: 0 }, bp: { 1: 0, 2: 0, 3: 0 }, mats: {}, feed: 0, rich: 0, seeds: 0, queue: [], gathered: -1, sold: {}, board: null };
}
export function migrateFarm(F) {
  const n = newFarm(); for (const k in n) if (F[k] === undefined) F[k] = n[k];
  for (const k in n.built) if (F.built[k] === undefined) F.built[k] = 0; return F;
}
export const haveMat = (F, id) => F.mats[id] || 0;
export const addMat = (F, id, n = 1) => { F.mats[id] = (F.mats[id] || 0) + n; };
export function useMat(F, id, n = 1) { if (haveMat(F, id) < n) return false; F.mats[id] -= n; if (!F.mats[id]) delete F.mats[id]; return true; }
export const hasAnyBuilt = (F) => SITE_IDS.some((s) => F.built[s] > 0) || F.plots.slice(2).some((p) => p.open) || F.plots.some((p) => p.lvl > 1);
export const hasBlueprint = (F) => F.bp[1] + F.bp[2] + F.bp[3] > 0;

// ---- tiers of an element down to Tier 1 (for drops)
export function tier1Els(el) {
  const e = DATA.elements.find((x) => x.id === el); if (!e || !e.recipe) return [el];
  return [...new Set(String(e.recipe).split(',').flatMap((r) => tier1Els(r.trim())))];
}
export function rollDrops(enemy, rnd = Math.random) {
  const c = DATA.creatures[enemy.creature_id]; if (!c) return []; const out = [], els = tier1Els(enemy.element).filter((e) => EL_MAT[e]);
  if (els.length && rnd() < 0.5) out.push(EL_MAT[els[Math.floor(rnd() * els.length)]]);
  if (rnd() < 0.25) out.push(c.food || FOODS[Math.floor(rnd() * FOODS.length)]);
  return out;
}

// ---- building and plots
export function sitePrice(id, toLevel) { const s = SITES[id]; return { gold: s.gold * LV_GOLD[toLevel - 1], mat: s.mat, n: LV_MAT[toLevel - 1], bp: toLevel }; }
export function plotPrice(F, i) {
  const p = F.plots[i]; if (!p.open) { const k = F.plots.slice(2).filter((q) => q.open).length; const c = PLOT_UNLOCK[k]; return c && i === 2 + k ? { gold: c.gold, mat: 'iron_bark', n: c.mat, bp: c.bp, unlock: true } : null; }
  const t = p.lvl + 1; if (t > 3) return null; const c = PLOT_UP[t - 1]; return { gold: c.gold, mat: 'iron_bark', n: c.mat, bp: c.bp };
}
export function whyNotPay(F, gold, cost) {
  if (gold < cost.gold) return `Needs ${cost.gold} Gold`; if (haveMat(F, cost.mat) < cost.n) return `Needs ${cost.n} ${matName(cost.mat)}`; if (F.bp[cost.bp] < 1) return `Needs Blueprint ${cost.bp}`; return '';
}
export function payCost(F, cost) { useMat(F, cost.mat, cost.n); F.bp[cost.bp]--; }
export function buildSiteLevel(F, id, gold) { const lv = F.built[id] + 1; if (lv > 3) return { ok: false, why: 'Already at level 3' }; const c = sitePrice(id, lv), w = whyNotPay(F, gold, c); if (w) return { ok: false, why: w }; payCost(F, c); F.built[id] = lv; return { ok: true, gold: c.gold, level: lv }; }
export function upgradePlot(F, i, gold) { const c = plotPrice(F, i); if (!c) return { ok: false, why: 'Nothing to buy' }; const w = whyNotPay(F, gold, c); if (w) return { ok: false, why: w }; payCost(F, c); const p = F.plots[i]; if (!p.open) p.open = true; else p.lvl++; return { ok: true, gold: c.gold }; }

// ---- workers (monsters from the Box work a plot or a building)
export const siteName = (id) => (id.startsWith('plot') ? `Plot ${+id.slice(4) + 1}` : SITES[id].name);
export const siteJobs = (id) => (id.startsWith('plot') ? PLOT_JOBS : SITES[id].jobs);
export function slotCount(F, id) { return id.startsWith('plot') ? (F.plots[+id.slice(4)].open ? F.plots[+id.slice(4)].lvl : 0) : F.built[id] || 0; }
export const workersAt = (units, site) => units.filter((u) => u.work && u.work.site === site && !u.lost);
export function canWorkAt(F, units, u, site) {
  const c = DATA.creatures[u.creature_id]; if (!c || u.lost) return { ok: false, why: 'Unavailable' };
  if (slotCount(F, site) <= workersAt(units, site).length) return { ok: false, why: 'No free slot' };
  const offered = siteJobs(site); if (c.job) return offered.includes(c.job) ? { ok: true, jobs: [c.job] } : { ok: false, why: `${JOB_NAME[c.job]}s work elsewhere` };
  return { ok: true, jobs: offered };
}
export function assignWorker(F, units, u, site, job) { const r = canWorkAt(F, units, u, site); if (!r.ok) return r; if (!r.jobs.includes(job)) return { ok: false, why: 'Wrong job' }; u.work = { site, job }; u.idle = 1; u.spd = 0; u.carry = 0; return { ok: true }; }
export function unassignWorker(u) { u.work = null; u.idle = 0; u.carry = 0; u.spd = 1; }
const TOOL_EL = { fire_flask: 'fire', hex_powder: 'shadow', shock_bomb: 'lightning', snare_trap: 'lightning' };
export function isMatch(u, job, ctx) {
  if (job === 'grower' || job === 'reaper') return !!(ctx && MATS[ctx] && MATS[ctx].el === u.element);
  if (job === 'crafter') return !!(ctx && TOOL_EL[ctx] === u.element);
  if (job === 'forager' || job === 'hunter') return DROP_ONLY.includes(u.element);
  return false;
}
export function workRate(u, job, ctx) { const c = DATA.creatures[u.creature_id]; let r = 1 + 0.005 * u.level; if (isMatch(u, job, ctx)) r *= 2; if (!c.job) r *= 0.5; return r; }
export const workPts = (u, job, ctx) => (u.idle > 0 ? 0 : workRate(u, job, ctx) * (u.spd == null ? 1 : u.spd));
export const sitePts = (units, site, job, ctx) => workersAt(units, site).filter((w) => w.work.job === job).reduce((a, w) => a + workPts(w, job, ctx), 0);
export function merchantDiscount(F, units) { return Math.min(0.5, 0.05 * sitePts(units, 'market', 'merchant')); }
// Upkeep: 1 food plus 1 per 10 levels. Own food = full speed; Rich Feed 0.75; Farm Feed 0.5; too little = idle that day, nothing eaten.
export function upkeepNeed(u) { return 1 + Math.floor(u.level / 10); }
export function eatUpkeep(F, u) {
  const c = DATA.creatures[u.creature_id], need = upkeepNeed(u), own = c.food ? [c.food] : FOODS, ownN = own.reduce((a, id) => a + haveMat(F, id), 0);
  const useOwn = Math.min(need, ownN); let rem = need - useOwn; const useRich = Math.min(rem, F.rich); rem -= useRich; const useFeed = Math.min(rem, F.feed); rem -= useFeed;
  if (rem > 0) return { fed: false, spd: 0, need };
  let t = useOwn; for (const id of own) { const k = Math.min(t, haveMat(F, id)); if (k) { useMat(F, id, k); t -= k; } }
  F.rich -= useRich; F.feed -= useFeed; return { fed: true, spd: useFeed > 0 ? 0.5 : useRich > 0 ? 0.75 : 1, need, use: { own: useOwn, rich: useRich, feed: useFeed } };
}

// ---- plots
export function plantCrop(F, units, i, crop, quick = false) {
  const p = F.plots[i], cd = CROPS[crop]; if (!p.open) return { ok: false, why: 'Plot is not unlocked' }; if (p.crop) return { ok: false, why: 'Something is already growing' };
  if (!cd) return { ok: false, why: 'Cannot be planted' }; if (cd.s !== seasonOf(F.day)) return { ok: false, why: `${matName(crop)} grows in ${SEASONS[cd.s]}` };
  if (haveMat(F, crop) < 1) return { ok: false, why: `No ${matName(crop)} to plant` }; if (quick && F.seeds < 1) return { ok: false, why: 'No Quick Seeds' };
  useMat(F, crop, 1); let days = Math.max(1, cd.d - Math.floor(sitePts(units, 'plot' + i, 'grower', crop)));
  if (quick) { F.seeds--; days = Math.max(1, days - 1); } p.crop = crop; p.left = days; return { ok: true, days };
}
export const plotReady = (p) => !!p.crop && p.left <= 0;
export function harvestPlot(F, units, i) {
  const p = F.plots[i]; if (!plotReady(p)) return { ok: false, why: 'Not ready' }; let n = PLOT_YIELD[p.lvl - 1];
  for (const w of workersAt(units, 'plot' + i)) if (w.work.job === 'reaper') { const t = w.carry + workPts(w, 'reaper', p.crop), k = Math.floor(t); w.carry = t - k; n += k; }
  addMat(F, p.crop, n); const crop = p.crop; p.crop = null; p.left = 0; return { ok: true, crop, n };
}
// ---- gather
export function gatherMats(F, units, rnd = Math.random) {
  if (!F.built.gather) return { ok: false, why: 'Build the Gather site first' }; if (F.gathered === F.day) return { ok: false, why: 'Already gathered today. Sleep to start a new day.' };
  F.gathered = F.day; const got = {}, ids = Object.values(EL_MAT); for (let i = 0; i < 2; i++) { const id = ids[Math.floor(rnd() * ids.length)]; got[id] = (got[id] || 0) + 1; }
  for (const w of workersAt(units, 'gather')) { const t = w.carry + workPts(w, 'forager'), k = Math.floor(t); w.carry = t - k; if (k) got[EL_MAT[w.element]] = (got[EL_MAT[w.element]] || 0) + k; }
  for (const id in got) addMat(F, id, got[id]); return { ok: true, got };
}
// ---- crafting (shared by the farm Workshop and the town crafters)
export const RECIPES = {
  potion: { mats: { wild_herb: 1 }, days: 1 }, mp_tonic: { mats: { dew_vial: 1 }, days: 1 }, revive: { mats: { glow_petal: 4 }, days: 2 },
  tame_1: { mats: { wild_herb: 2 }, days: 1 }, repel: { mats: { gale_feather: 2 }, days: 1 },
  fire_flask: { mats: { ember_sulfur: 1, dew_vial: 1 }, days: 1 }, hex_powder: { mats: { shade_dust: 1, wild_herb: 1 }, days: 1 }, shock_bomb: { mats: { spark_shard: 3 }, days: 1 }, snare_trap: { mats: { iron_bark: 2, wild_herb: 1 }, days: 1 },
};
export const matsText = (r) => Object.entries(r.mats).map(([k, n]) => `${n} ${matName(k)}`).join(', ');
export const townFee = (id) => Math.max(5, Math.round(DATA.items[id].price * 0.1));
export const canAfford = (F, r) => Object.entries(r.mats).every(([k, n]) => haveMat(F, k) >= n);
export function queueRoom(F) { return F.built.workshop * 2 - F.queue.length; }
export function farmCraftWhy(F, units, id, inv) {
  const r = RECIPES[id]; if (!F.built.workshop) return 'Build the Workshop first'; if (!workersAt(units, 'workshop').some((w) => w.work.job === 'crafter')) return 'Put a monster to work at the Workshop';
  if (queueRoom(F) <= 0) return 'Queue is full'; if (!canAfford(F, r)) return 'Missing materials';
  const cap = DATA.items[id].max_carry || 10, queued = F.queue.filter((q) => q.id === id).length; if ((inv[id] || 0) + queued >= cap) return 'Carry limit reached'; return '';
}
export function startFarmCraft(F, units, id, inv) {
  const why = farmCraftWhy(F, units, id, inv); if (why) return { ok: false, why }; const r = RECIPES[id]; for (const [k, n] of Object.entries(r.mats)) useMat(F, k, n);
  const cut = Math.floor(sitePts(units, 'workshop', 'crafter', id)), days = Math.max(1, r.days - cut); F.queue.push({ id, left: days }); return { ok: true, days };
}
export function townCraft(F, gold, id, inv) {
  const r = RECIPES[id], fee = townFee(id), cap = DATA.items[id].max_carry || 10;
  if (!canAfford(F, r)) return { ok: false, why: 'Missing materials' }; if (gold < fee) return { ok: false, why: `Needs ${fee} Gold` }; if ((inv[id] || 0) >= cap) return { ok: false, why: 'Carry limit reached' };
  for (const [k, n] of Object.entries(r.mats)) useMat(F, k, n); inv[id] = (inv[id] || 0) + 1; return { ok: true, fee };
}
// ---- the night
export function farmSleep(F, units, inv, rnd = Math.random) {
  const log = [], done = []; F.day++; F.sold = {};
  for (const u of units.filter((x) => x.work && !x.lost)) {
    if (u.idle > 0) { u.idle--; u.spd = 0; continue; }
    const r = eatUpkeep(F, u); u.spd = r.spd; if (!r.fed) log.push(`${u.name} had nothing to eat and sat idle.`);
  }
  for (const p of F.plots) if (p.open && p.crop && p.left > 0) p.left--;
  for (const w of workersAt(units, 'outskirts')) {
    if (w.work.job !== 'hunter' || !(w.spd > 0)) continue; if (isMatch(w, 'hunter') || F.day % 2 === 0) { addMat(F, EL_MAT[w.element], 1); log.push(`${w.name} brought home 1 ${matName(EL_MAT[w.element])}.`); }
  }
  let extra = 0; for (const w of workersAt(units, 'rest')) { const t = w.carry + workPts(w, 'caretaker'), k = Math.floor(t); w.carry = t - k; extra += k; }
  for (const q of F.queue) q.left--;
  const fin = F.queue.filter((q) => q.left <= 0); F.queue = F.queue.filter((q) => q.left > 0);
  for (const q of fin) { const cap = DATA.items[q.id].max_carry || 10; if ((inv[q.id] || 0) < cap) { inv[q.id] = (inv[q.id] || 0) + 1; done.push(q.id); log.push(`Workshop finished: ${DATA.items[q.id].name}.`); } else { F.queue.push({ id: q.id, left: 0 }); log.push(`${DATA.items[q.id].name} is ready but your bag is full.`); } }
  return { log, done, shrink: 1 + extra };
}
// ---- town economy
export const sellBack = (id) => Math.floor(DATA.items[id].price * 0.4);
export const matSellPrice = (F, id) => Math.max(1, 10 - (F.sold[id] || 0));
export function sellMat(F, id) { if (!useMat(F, id, 1)) return 0; const p = matSellPrice(F, id); F.sold[id] = (F.sold[id] || 0) + 1; return p; }
export const REGION_MAT = 'wild_herb', MARKET_PRICE = 15, SWAP_FEE = 5;
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const dayRng = (day, salt) => { const r = mulberry(day * 7919 + salt * 104729); r(); r(); return r; };
export const caravanHere = (day) => dayRng(day, 3)() < 0.4;
export function caravanStock(day) { return [{ id: 'tame_2', n: 1 }, { id: 'revive', n: 1 }, { id: 'tame_3', n: 1 }].map((s) => ({ ...s, price: Math.round(DATA.items[s.id].price * 1.5) })); }
export function gamblerBags(F) { return Math.max(0, 3 - (F.bagsBought && F.bagsBought.day === F.day ? F.bagsBought.n : 0)); }
export function openBag(F, rnd) {
  const ids = Object.values(EL_MAT), out = {}, r = rnd(), n = r < 0.2 ? 4 + Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) { const id = ids[Math.floor(rnd() * ids.length)]; out[id] = (out[id] || 0) + 1; } return out;
}
export function swapMats(F, gold, from, to) { if (gold < SWAP_FEE) return { ok: false, why: `Needs ${SWAP_FEE} Gold` }; if (!useMat(F, from, 3)) return { ok: false, why: `Needs 3 ${matName(from)}` }; addMat(F, to, 1); return { ok: true }; }
// ---- bounty board: four bounties per season, seeded so a reload never reshuffles them
export function boardFor(F) {
  const si = seasonIndex(F.day); if (F.board && F.board.si === si) return F.board; const rnd = dayRng(si + 1, 11), els = Object.keys(EL_MAT), mats = Object.values(EL_MAT), list = [];
  for (let i = 0; i < 4; i++) {
    if (i % 2 === 0) { const m = mats[Math.floor(rnd() * mats.length)], n = 3 + Math.floor(rnd() * 4); list.push({ id: `b${si}_${i}`, type: 'mat', mat: m, n, gold: n * 22, taken: false, done: false, text: `Bring ${n} ${matName(m)}` }); }
    else { const e = els[Math.floor(rnd() * els.length)], n = 4 + Math.floor(rnd() * 5); list.push({ id: `b${si}_${i}`, type: 'hunt', el: e, n, prog: 0, gold: n * 18, mat: EL_MAT[e], taken: false, done: false, text: `Defeat ${n} ${e} monsters` }); }
  }
  F.board = { si, list }; return F.board;
}
export function boardKill(F, el) { if (!F.board) return; for (const b of F.board.list) if (b.taken && !b.done && b.type === 'hunt' && b.el === el) b.prog = Math.min(b.n, (b.prog || 0) + 1); }
export function boardReady(F, b) { return b.type === 'mat' ? haveMat(F, b.mat) >= b.n : (b.prog || 0) >= b.n; }
