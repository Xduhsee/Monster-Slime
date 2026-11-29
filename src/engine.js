// Battle rules: a JS port of Unit.gd, Status.gd and BattleManager.gd from summon_game (read-only source).
import { DATA } from './data.js';

// Extra items for the adventure prototype (taming charms follow design 6d: 5-tier ladder, first three sold).
Object.assign(DATA.items, {
  tame_1: { id: 'tame_1', name: 'Taming Charm', kind: 'tame', mult: 1.0, desc: 'Throw at a wild monster (3 SP). Works best on weakened targets.', price: 40, max_carry: 10 },
  tame_2: { id: 'tame_2', name: 'Silver Charm', kind: 'tame', mult: 1.6, desc: 'A stronger taming charm (x1.6 chance).', price: 120, max_carry: 8 },
  tame_3: { id: 'tame_3', name: 'Gold Charm', kind: 'tame', mult: 2.4, desc: 'The best charm you can buy (x2.4 chance).', price: 320, max_carry: 4 },
});
for (const k in DATA.items) { const i = DATA.items[k]; if (k === 'potion' || k === 'mp_tonic') i.price = 18; if (k === 'revive') i.price = 150; }
export const LEVEL_CAP = 50, SHRINK_MAX = 5, FOCUS_MULTS = [1.0, 1.5, 1.75], FOCUS_MAX = 2;
export const C = {
  GAUGE_MAX: 100, REVIVE_WINDOW: 3, DAMAGE_SCALE: 0.5, HEAL_SCALE: 0.5, MP_REFILL_PCT: 0.5, MP_REGEN_PCT: 0.12,
  SLIME_REGEN_PCT: 0.05, SLIME_HEAL_BONUS: 1.5, HASTE_GAUGE: 60, WAVE_COOLDOWN: 2, BENCH_XP_SHARE: 0.5,
  GOLD_BASE: 9, GOLD_PER_LEVEL: 4.6, HERO_PASS_SP: 2, SP_MAX: 10, SP_REGEN: 2, SUMMON_COST: 4, COMMAND_COST: 2, CLEANSE_COST: 3, CLEANSE_HP: 0.3,
  FLEE_CHANCE: 0.6, MAX_ACTIVE: 3, TAME_COST: 3, SNARE_COST: 3, BATTLE_CRY_COST: 4, MAX_CARRY: 10,
};
export const ST = {
  DURATION: 3, STUN_DURATION: 2, EVASION_DURATION: 2, STUN_IMMUNE_ROUNDS: 2, REGEN_PCT: 0.04, BURN_PCT: 0.08,
  BURN_PCT_PLAYER: 0.05, BLESS_HEAL_PCT: 0.03, WARD_PCT: 0.25, HEX_MULT: 0.8, FORTIFY_MULT: 1.25, BLESS_MULT: 1.15,
  IDS: ['burn', 'hex', 'stun', 'fortify', 'ward', 'evasion', 'bless', 'regen', 'static', 'freeze', 'prism', 'lifeline', 'siphon', 'barbs', 'sunder', 'erase', 'radiance', 'scorch', 'toxin', 'mire'],
  NAMES: { burn: 'Burn', hex: 'Hex', stun: 'Stun', fortify: 'Fortify', ward: 'Ward', evasion: 'Evasion', bless: 'Bless', regen: 'Regen', static: 'Static', freeze: 'Freeze', prism: 'Prism', lifeline: 'Lifeline', siphon: 'Siphon', barbs: 'Barbs', sunder: 'Sunder', erase: 'Erase', radiance: 'Radiance', scorch: 'Scorch', toxin: 'Toxin', mire: 'Mire' },
  HARMFUL: ['burn', 'hex', 'stun', 'static', 'freeze', 'siphon', 'sunder', 'erase', 'scorch', 'toxin', 'mire'],
  BUFFS: ['fortify', 'ward', 'evasion', 'bless', 'regen', 'prism', 'lifeline', 'barbs', 'radiance'],
};
export const statusLabel = (id) => ST.NAMES[id] || id;
export function statusDuration(id, rank) {
  let base = ST.DURATION;
  if (id === 'stun' || id === 'freeze') base = ST.STUN_DURATION; else if (id === 'evasion') base = ST.EVASION_DURATION;
  if (!ST.HARMFUL.includes(id)) return base;
  if (rank === 'Boss') return (id === 'stun' || id === 'freeze' || id === 'erase') ? 0 : Math.ceil(base / 2);
  if (rank === 'Alpha') return Math.ceil(base / 2);
  return base;
}
export function effectiveness(att, def) {
  const a = DATA.matchups[att] || {}, d = DATA.matchups[def] || {};
  if ((a.strong_vs || []).includes(def)) return 1.5;
  if ((d.strong_vs || []).includes(att)) return 0.67;
  return 1.0;
}
const rnd = Math.random;
const rr = (a, b) => a + (b - a) * rnd();
const ri = (a, b) => Math.floor(rr(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const jround = (x) => Math.sign(x) * Math.round(Math.abs(x)); // Godot round: half away from zero
let UID = 1;

export function tameChance(target, mult, tamerLevel) {
  const f = Math.max(0, target.hp / target.max_hp);
  let p = (0.01 + 0.62 * Math.pow(1 - f, 2.05)) * mult;
  const cap = tamerLevel + 5; if (target.level > cap) p *= Math.max(0.15, 1 - 0.2 * (target.level - cap));
  return clamp(p, 0.005, 0.95);
}
export const tamerXpNeeded = (l) => 100 + 60 * l;
export const slotsFor = (l) => (l >= 40 ? 6 : l >= 25 ? 5 : l >= 10 ? 4 : 3);
export const xpNeeded = (l) => Math.trunc(40 + 18 * l + 2.2 * l * l);

export const HEAL_EFFECTS = ['heal', 'heal_pct'];
export function skillScore(id) {
  const s = DATA.skills[id] || {}; const eff = s.effect || 'damage';
  if (eff === 'revive') return 10000;
  let p = s.power || 0;
  if (eff === 'heal' || eff === 'heal_pct') return 5000 + p;
  if (['status_allies', 'status_foes', 'status_foe'].includes(eff)) return 3400;
  if (['focus_ally', 'mp_restore', 'guard_ally', 'guard_all', 'haste'].includes(eff)) return 4000;
  if (eff === 'status_ally') return 3500;
  if ((s.target || 'enemy') === 'all_enemies') p *= 1.5;
  return p;
}

export class Unit {
  constructor() {
    Object.assign(this, {
      uid: 'u' + UID++ + '_' + Math.floor(Math.random() * 1e6).toString(36), creature_id: '', name: '', element: '', line: '', is_player: false, is_hero: false,
      level: 1, xp: 0, max_hp: 1, hp: 1, max_mp: 0, mp: 0, attack: 1, defense: 1, magic: 1, speed: 1,
      skills: [], gauge: 0, downed: false, lost: false, downed_rounds_left: -1, focus: 0, guard: false,
      statuses: {}, stun_immune: 0, shrink_stacks: 0, rank: '', wave_cd: 0, gold_mult: 1, kos: 0, captured: false, known: [], pending: [], learn_log: [],
    });
  }
  static make(key, lvl, player) {
    const c = DATA.creatures[key]; const u = new Unit(); u.work = null; u.idle = 0; u.spd = 1; u.carry = 0;
    u.creature_id = key; u.name = c.stages ? (lvl >= (c.evolve_level || 99) ? c.stages[c.stages.length - 1] : c.stages[0]) : c.name; u.element = c.element; u.line = c.line; u.is_player = player; u.level = lvl;
    u.calcStats(); u.hp = u.max_hp; u.mp = u.max_mp; u.rebuildSkills(); return u;
  }
  static makeHero() { const u = new Unit(); u.name = 'Hero'; u.is_hero = true; u.is_player = true; u.speed = 10; return u; }
  calcStats() {
    const c = DATA.creatures[this.creature_id], b = c.base, g = c.growth, st = this.level - 1, k = Math.pow(0.9, this.shrink_stacks);
    const f = (key, shrink) => Math.max(key === 'mp' ? 0 : 1, jround((b[key] + g[key] * st) * (shrink ? k : 1)));
    this.max_hp = f('hp', 1); this.max_mp = f('mp', 0); this.attack = f('attack', 1); this.defense = f('defense', 1);
    this.magic = f('magic', 1); this.speed = f('speed', 1);
  }
  get cdata() { return DATA.creatures[this.creature_id]; }
  get evolved() { const c = this.cdata; return !c.stages || this.level >= (c.evolve_level || 99); }
  get spriteId() { const c = this.cdata; if (c.stages && !this.evolved && c.baby && !this.final) return c.baby; return c.sprite || this.creature_id; }
  stageName() { const c = this.cdata; return c.stages ? (this.evolved ? c.stages[c.stages.length - 1] : c.stages[0]) : c.name; }
  get active() { return !this.downed && !this.lost && !this.captured; }
  toJSON() { return { uid: this.uid, work: this.work || null, idle: this.idle || 0, spd: this.spd, carry: this.carry || 0, id: this.creature_id, level: this.level, xp: this.xp, hp: this.hp, mp: this.mp, shrink: this.shrink_stacks, known: this.known, skills: this.skills, pending: this.pending, lost: this.lost, kos: this.kos }; }
  static fromJSON(j) { const u = Unit.make(j.id, j.level, true); u.uid = j.uid || u.uid; u.work = j.work || null; u.idle = j.idle || 0; u.spd = j.spd == null ? 1 : j.spd; u.carry = j.carry || 0; u.xp = j.xp; u.shrink_stacks = j.shrink; u.calcStats(); u.hp = Math.min(j.hp, u.max_hp); u.mp = Math.min(j.mp, u.max_mp); u.known = j.known; u.skills = j.skills; u.pending = j.pending; u.lost = j.lost; u.kos = j.kos; return u; }
  get tameable() { const c = DATA.creatures[this.creature_id]; return c.tier === 1 && !this.rank; }
  hasStatus(id) { return id in this.statuses; }
  clearStatuses() { this.statuses = {}; this.stun_immune = 0; }
  shrink() { if (this.shrink_stacks >= SHRINK_MAX) return; this.shrink_stacks++; this.calcStats(); this.hp = Math.min(this.hp, this.max_hp); this.mp = Math.min(this.mp, this.max_mp); }
  unshrink(n = 1) { if (this.shrink_stacks <= 0) return; this.shrink_stacks = Math.max(0, this.shrink_stacks - n); this.calcStats(); }
  regress() { this.level = 1; this.xp = 0; this.shrink_stacks = 0; this.calcStats(); this.hp = Math.min(this.hp, this.max_hp); this.mp = Math.min(this.mp, this.max_mp); this.rebuildSkills(); }
  get equippedCount() { return this.skills.length - 1; }
  skillName(id) { return (DATA.skills[id] || {}).name || id; }
  rebuildSkills() {
    this.known = []; this.skills = ['basic_attack']; this.pending = [];
    for (const e of DATA.creatures[this.creature_id].learnset || []) if (e.level <= this.level) this.learn(e.skill, e.level, true);
    this.fillSlots(); this.learn_log = [];
  }
  learn(id, atLevel, auto) {
    if (this.known.includes(id)) return; this.known.push(id);
    if (this.equippedCount < slotsFor(atLevel)) { this.skills.push(id); this.learn_log.push(`${this.name} learned ${this.skillName(id)}.`); }
    else if (auto) this.autoReplace(id);
    else { this.pending.push(id); this.learn_log.push(`${this.name} learned ${this.skillName(id)}, but all ${this.equippedCount} slots are full.`); }
  }
  autoReplace(id) {
    let worst = '', ws = 1e9;
    for (const s of this.skills) { if (s === 'basic_attack') continue; const sc = skillScore(s); if (sc < ws) { ws = sc; worst = s; } }
    if (worst && skillScore(id) > ws) { this.skills[this.skills.indexOf(worst)] = id; this.learn_log.push(`${this.name} learned ${this.skillName(id)}, replacing ${this.skillName(worst)}.`); }
    else this.learn_log.push(`${this.name} learned ${this.skillName(id)} (not equipped, slots are full).`);
  }
  fillSlots() {
    const cap = slotsFor(this.level);
    const cands = this.known.filter((s) => !this.skills.includes(s)).sort((a, b) => skillScore(b) - skillScore(a));
    for (const s of cands) { if (this.equippedCount >= cap) break; this.skills.push(s); this.pending = this.pending.filter((p) => p !== s); this.learn_log.push(`${this.name} equipped ${this.skillName(s)}.`); }
  }
  replaceSkill(oldId, newId) { const i = this.skills.indexOf(oldId); if (i > 0) this.skills[i] = newId; this.pending = this.pending.filter((p) => p !== newId); }
  autoResolvePending() { for (const s of [...this.pending]) { this.pending = this.pending.filter((p) => p !== s); this.autoReplace(s); } }
  xpValue() { return 8 + 4 * this.level; }
  addXp(n) {
    if (this.is_hero || this.level >= LEVEL_CAP) return 0;
    this.xp += n; let gained = 0;
    while (this.level < LEVEL_CAP && this.xp >= xpNeeded(this.level)) { this.xp -= xpNeeded(this.level); this.levelUp(); gained++; }
    if (this.level >= LEVEL_CAP) this.xp = 0; return gained;
  }
  levelUp() {
    const oh = this.max_hp, om = this.max_mp; this.level++; this.calcStats();
    this.hp = Math.min(this.max_hp, this.hp + (this.max_hp - oh)); this.mp = Math.min(this.max_mp, this.mp + (this.max_mp - om));
    const c0 = this.cdata; if (c0.stages && this.level === c0.evolve_level && this.is_player) { const was = this.name; this.name = c0.stages[c0.stages.length - 1]; this.evolvedFrom = was; }
    for (const e of DATA.creatures[this.creature_id].learnset || []) if (e.level === this.level) this.learn(e.skill, this.level, !this.is_player);
    this.fillSlots();
  }
}

// Battle. Rules resolve instantly; `events` is a queue the 3D view plays back in order.
export class Battle {
  constructor(party, bench, enemies, difficulty, carry = {}, opts = {}) {
    this.wild = !!opts.wild; this.tamerLevel = opts.tamerLevel || 1; this.trainer = opts.trainer || null; this.captured = [];
    this.party = party; this.bench = bench; this.enemies = enemies; this.difficulty = difficulty;
    this.hero = Unit.makeHero(); this.round_no = 1; this.acted = []; this.sp = 6; this.inventory = {};
    this.can_flee = true; this.state = 'running'; this.result = ''; this.once_used = {}; this.shards = []; this.lost_units = [];
    this.participants = [...party]; this.trap_set = false; this.events = [];
    this.gold = 0; this.essence = 0; this.prisms = 0; this.xp_log = [];
    for (const id in DATA.items) { const have = id in carry ? carry[id] : 0; this.inventory[id] = Math.min(have, this.maxCarry(id)); }
    for (const u of [...party, ...bench, ...enemies]) u.clearStatuses();
    for (const u of [...party, ...bench]) { u.guard = false; u.focus = 0; }
    for (const u of this.activeUnits()) u.gauge = rr(0, 40);
  }
  maxCarry(id) { return DATA.items[id].max_carry || C.MAX_CARRY; }
  emit(text) { this.events.push({ t: 'msg', text }); }
  ev(e) { this.events.push(e); }
  activeUnits() { return [this.hero, ...this.party.filter((u) => u.active), ...this.enemies.filter((u) => u.active)]; }
  opponentsOf(u) { return (u.is_player ? this.enemies : this.party).filter((x) => x.active); }
  alliesOf(u) { return (u.is_player ? this.party : this.enemies).filter((x) => x.active); }
  downedFielded() { return this.party.filter((u) => u.downed && !u.lost); }
  downedAny() { return [...this.party, ...this.bench].filter((u) => u.downed && !u.lost); }
  aliveBench() { return this.bench.filter((u) => u.active); }
  unitsAtRisk() { return [...this.party, ...this.bench].filter((u) => u.downed && !u.lost && u.downed_rounds_left > 0 && (u.line === 'slime' || this.difficulty !== 'casual')); }

  nextActor() {
    if (this.state !== 'running') return null;
    if (this.activeUnits().every((u) => this.acted.includes(u))) { this.endRound(); if (this.state !== 'running') return null; }
    for (let safety = 0; safety < 10000; safety++) {
      const ready = this.activeUnits().filter((u) => u.gauge >= C.GAUGE_MAX).sort((a, b) => (+a.hasStatus('mire') - +b.hasStatus('mire')) || (b.gauge - a.gauge));
      if (ready.length) {
        const a = ready[0]; a.gauge -= C.GAUGE_MAX; if (!this.acted.includes(a)) this.acted.push(a);
        if (a.hasStatus('stun')) { this.consumeStun(a); return this.nextActor(); }
        if (a.hasStatus('freeze')) { this.emit(`${a.name} is frozen solid and loses its action!`); this.ev({ t: 'stunned', target: a, frozen: true }); return this.nextActor(); }
        if (a.hasStatus('scorch') && !a.is_hero) { const d = Math.max(1, jround(a.max_hp * 0.08)); a.hp -= d; this.emit(`${a.name} is scorched for ${d} damage.`); this.ev({ t: 'dot', target: a, dmg: d, hp: Math.max(0, a.hp), status: 'scorch' }); if (a.hp <= 0) { this.onDown(a); this.checkEnd(); if (this.state !== 'running') return null; return this.nextActor(); } }
        return a;
      }
      for (const u of this.activeUnits()) u.gauge += Math.max(u.speed, 1);
    }
    return null;
  }
  // Who acts next (preview for the turn strip). Does not change state.
  previewOrder(n = 8) {
    const us = this.activeUnits().map((u) => ({ u, g: u.gauge, acted: this.acted.includes(u) }));
    const out = []; let guard = 0;
    while (out.length < n && guard++ < 4000) {
      if (us.every((x) => x.acted)) us.forEach((x) => (x.acted = false));
      const ready = us.filter((x) => !x.acted && x.g >= C.GAUGE_MAX).sort((a, b) => b.g - a.g);
      if (ready.length) { const x = ready[0]; x.g -= C.GAUGE_MAX; x.acted = true; out.push(x.u); }
      else us.forEach((x) => { x.g += Math.max(x.u.speed, 1); });
    }
    return out;
  }
  endRound() {
    this.round_no++; this.acted = []; this.sp = Math.min(this.sp + C.SP_REGEN, C.SP_MAX);
    for (const u of [...this.party, ...this.bench]) {
      u.guard = false;
      if (u.downed && !u.lost && u.downed_rounds_left > 0) {
        u.downed_rounds_left--;
        if (u.downed_rounds_left <= 0) { if (u.line === 'slime') this.slimePenalty(u); else this.loseUnit(u); }
      }
    }
    for (const u of this.enemies) { u.guard = false; if (u.wave_cd > 0) u.wave_cd--; }
    for (const u of [...this.party, ...this.enemies]) {
      if (u.line === 'slime' && u.active && u.hp < u.max_hp) {
        const back = Math.min(u.max_hp - u.hp, Math.max(1, jround(u.max_hp * C.SLIME_REGEN_PCT)));
        u.hp += back; this.ev({ t: 'heal', target: u, amount: back, hp: u.hp, quiet: true });
      }
    }
    for (const u of [...this.party, ...this.enemies]) if (u.active) u.mp = Math.min(u.max_mp, u.mp + Math.max(1, jround(u.max_mp * C.MP_REGEN_PCT)));
    this.tickStatuses();
    this.emit(`--- Round ${this.round_no} ---`);
    this.ev({ t: 'round', n: this.round_no });
    this.checkEnd();
  }
  skillElement(user, s) { return s.element || user.element; }
  damageRaw(user, s, t, rand, bless = true, hex = true, fort = true) {
    const stat = (s.kind || 'physical') === 'magic' ? user.magic : user.attack;
    let def = t.defense; if (fort && t.hasStatus('fortify')) def *= ST.FORTIFY_MULT; if (s.pierce_def) def *= 1 - s.pierce_def;
    const eff = effectiveness(this.skillElement(user, s), t.element);
    let raw = (s.power ?? 40) * (stat + user.level) / (def + 20);
    raw *= eff * rand * C.DAMAGE_SCALE;
    if (user.focus > 0) raw *= FOCUS_MULTS[clamp(user.focus, 0, FOCUS_MAX)];
    if (bless && user.hasStatus('bless')) raw *= ST.BLESS_MULT;
    if (hex && user.hasStatus('hex')) raw *= ST.HEX_MULT;
    if (t.guard) raw *= 0.5;
    if (t.hasStatus('sunder')) raw *= 1.2;
    if (user.hasStatus('radiance')) raw *= 1.2;
    return raw;
  }
  estimate(user, s, t) { return Math.max(1, jround(this.damageRaw(user, s, t, 1.0))); }
  useSkill(user, id, target = null) {
    if (this.state !== 'running') return false;
    const s = DATA.skills[id]; if (!s) return false;
    const cost = s.mp || 0; if (user.mp < cost) return false;
    const once = !!s.once_per_battle, key = user.uid + ':' + id; if (once && this.once_used[key]) return false;
    const effect = s.effect || 'damage', tt = s.target || 'enemy';
    if (effect === 'revive') { if (!target || !target.downed || target.lost) return false; }
    else if (tt !== 'all_enemies' && tt !== 'all_allies' && (!target || !target.active)) return false;
    user.mp -= cost; if (once) this.once_used[key] = true;
    const targets = tt === 'all_enemies' ? this.opponentsOf(user) : tt === 'all_allies' ? this.alliesOf(user) : target ? [target] : [];
    this.ev({ t: 'cast', user, skill: s, targets: [...targets], kind: effect });
    if (effect === 'damage') for (const t of targets) this.hit(user, s, t);
    else if (effect === 'heal') this.heal(user, s, target);
    else if (effect === 'revive') { this.reviveUnit(target, s.revive_pct ?? 0.3); this.emit(`${user.name} uses ${s.name}. ${target.name} returns with ${target.hp} HP!`); this.ev({ t: 'revive', target, hp: target.hp }); }
    else if (effect === 'focus_ally') { target.focus = Math.min(target.focus + 1, FOCUS_MAX); this.emit(`${user.name} uses ${s.name}. ${target.name}'s next attack hits ${Math.round((FOCUS_MULTS[target.focus] - 1) * 100)}% harder.`); this.ev({ t: 'buff', target, label: 'Focus' }); }
    else if (effect === 'mp_restore') { const g = Math.max(6, Math.trunc(target.max_mp * (s.amount_pct ?? 0.35))); const b = target.mp; target.mp = Math.min(target.max_mp, target.mp + g); this.emit(`${user.name} uses ${s.name}. ${target.name} regains ${target.mp - b} MP.`); this.ev({ t: 'buff', target, label: '+MP' }); }
    else if (effect === 'guard_ally') { target.guard = true; this.emit(`${user.name} uses ${s.name}. ${target.name} takes half damage this round.`); this.ev({ t: 'buff', target, label: 'Guard' }); }
    else if (effect === 'guard_all') { for (const a of this.alliesOf(user)) { a.guard = true; this.ev({ t: 'buff', target: a, label: 'Guard' }); } this.emit(`${user.name} uses ${s.name}. The whole team takes half damage this round.`); }
    else if (effect === 'haste') { target.gauge += C.HASTE_GAUGE; this.emit(`${user.name} uses ${s.name}. ${target.name} will act sooner.`); this.ev({ t: 'buff', target, label: 'Haste' }); }
    else if (effect === 'status_ally') { this.emit(`${user.name} uses ${s.name} on ${target.name}.`); this.applyStatus(target, s.status || ''); }
    else if (effect === 'heal_pct') { for (const t of targets) { this.healPct(user, s, t); } }
    else if (effect === 'status_allies') { this.emit(`${user.name} uses ${s.name}.`); for (const t of this.alliesOf(user)) this.applyStatus(t, s.status || ''); }
    else if (effect === 'status_foes') { this.emit(`${user.name} uses ${s.name}.`); for (const t of targets) this.applyStatus(t, s.status || ''); }
    else if (effect === 'status_foe') { this.emit(`${user.name} uses ${s.name} on ${target.name}.`); this.applyStatus(target, s.status || ''); }
    if (s.self_guard && user.active) user.guard = true;
    if (s.user_status && user.active) this.applyStatus(user, s.user_status);
    if (s.lowest_ally_status) { const low = this.alliesOf(user).sort((a, b) => a.hp / a.max_hp - b.hp / b.max_hp)[0]; if (low) this.applyStatus(low, s.lowest_ally_status); }
    user.focus = 0; this.checkEnd(); return true;
  }
  hit(user, s, t) {
    if (!t || !t.active) return;
    const n = s.hits || 1;
    for (let i = 0; i < n; i++) { if (!t.active || !user.active && i > 0) break; this.hit1(user, s, t, n > 1); }
    if (s.recoil_pct && user.active) { const r = Math.max(1, jround(user.max_hp * s.recoil_pct)); user.hp = Math.max(1, user.hp - r); this.emit(`${user.name} is hurt by recoil (${r}).`); this.ev({ t: 'dot', target: user, dmg: r, hp: user.hp }); }
  }
  hit1(user, s, t, multi) {
    let rand = rr(0.9, 1.1), full = this.damageRaw(user, s, t, rand);
    if (s.execute_pct) full *= 1 + s.execute_pct * (1 - t.hp / t.max_hp);
    if (multi) full = Math.max(1, full);
    let dmg = Math.max(1, jround(full));
    const eff = effectiveness(this.skillElement(user, s), t.element);
    if (t.hasStatus('evasion') && !s.ignore_evasion) { delete t.statuses.evasion; this.emit(`${user.name} uses ${s.name} on ${t.name}, but ${t.name} dodges it!`); this.ev({ t: 'dodge', target: t, user }); return; }
    let shatter = false; if (t.hasStatus('freeze')) { dmg = jround(dmg * 1.3); delete t.statuses.freeze; t.freeze_immune = 3; shatter = true; }
    let absorbed = 0;
    if (t.hasStatus('ward')) { const w = t.statuses.ward; absorbed = Math.min(w.amount, dmg); w.amount -= absorbed; dmg -= absorbed; if (w.amount <= 0) delete t.statuses.ward; }
    if (s.leave_hp) dmg = Math.min(dmg, Math.max(0, t.hp - 1));
    t.hp -= dmg;
    if (t.hp <= 0 && t.hasStatus('lifeline') && !t.hasStatus('erase')) { t.hp = 1; delete t.statuses.lifeline; this.emit(`${t.name}'s Lifeline holds: it survives with 1 HP!`); this.ev({ t: 'buff', target: t, label: 'Lifeline!' }); }
    let note = eff > 1 ? ' Super effective!' : eff < 1 ? ' Not very effective.' : '';
    if (absorbed) note += ` (Ward absorbed ${absorbed})`; if (shatter) note += ' Shattered!';
    this.emit(`${user.name} uses ${s.name} on ${t.name} for ${dmg} damage.${note}`);
    this.ev({ t: 'hit', user, target: t, skill: s, dmg, eff, absorbed, shatter, hp: Math.max(0, t.hp), multi: !!multi });
    // riders on the wearer
    if (dmg > 0 && t.hasStatus('prism') && user.active && !user.is_hero) { const r = Math.max(1, jround(dmg * 0.2)); user.hp -= r; this.emit(`${t.name}'s Prism reflects ${r} damage.`); this.ev({ t: 'dot', target: user, dmg: r, hp: Math.max(0, user.hp), status: 'prism' }); if (user.hp <= 0) this.onDown(user); }
    if (dmg > 0 && t.hasStatus('barbs') && user.active && !user.is_hero) { const r = Math.max(1, jround(user.max_hp * (user.rank === 'Boss' || user.rank === 'Alpha' ? 0.03 : 0.08))); user.hp -= r; this.emit(`${user.name} is pricked by Barbs (${r}).`); this.ev({ t: 'dot', target: user, dmg: r, hp: Math.max(0, user.hp), status: 'barbs' }); if (user.hp <= 0) this.onDown(user); }
    if (dmg > 0 && t.hasStatus('siphon') && user.active && !user.hasStatus('erase')) { const r = Math.max(1, jround(dmg * 0.15)), b = user.hp; user.hp = Math.min(user.max_hp, user.hp + r); if (user.hp > b) this.ev({ t: 'heal', target: user, amount: user.hp - b, hp: user.hp, quiet: true }); }
    if (dmg > 0 && t.hasStatus('static') && t.hp > 0) { const others = this.opponentsOf(user).filter((x) => x !== t); if (others.length) { const o = others[ri(0, others.length - 1)]; delete t.statuses.static; const a = Math.max(1, jround(dmg * 0.4)); o.hp -= a; this.emit(`Static arcs ${a} damage to ${o.name}.`); this.ev({ t: 'dot', target: o, dmg: a, hp: Math.max(0, o.hp), status: 'static' }); if (o.hp <= 0) this.onDown(o); } }
    if (t.hp <= 0) { this.onDown(t); return; }
    const rider = s.status || '';
    if (rider && dmg > 0 && rnd() < (s.status_chance ?? 1)) this.applyStatus(t, rider);
  }
  healPct(user, s, t) {
    if (!t || !t.active) return;
    if (t.hasStatus('erase')) { this.emit(`${t.name} is Erased: the healing fails.`); return; }
    const amt = Math.max(1, jround(t.max_hp * (s.amount_pct ?? 0.15))), b = t.hp; t.hp = Math.min(t.max_hp, t.hp + amt);
    this.emit(`${user.name} uses ${s.name} on ${t.name} and restores ${t.hp - b} HP.`); this.ev({ t: 'heal', target: t, amount: t.hp - b, hp: t.hp });
    if (s.status) this.applyStatus(t, s.status);
  }
  heal(user, s, t) {
    if (!t || !t.active) return;
    if (t.hasStatus('erase')) { this.emit(`${t.name} is Erased: the healing fails.`); return; }
    let amt = Math.trunc((s.power ?? 50) * (user.magic + user.level) / 30);
    amt = Math.max(1, Math.trunc(amt * C.HEAL_SCALE * (user.line === 'slime' ? C.SLIME_HEAL_BONUS : 1)));
    const b = t.hp; t.hp = Math.min(t.max_hp, t.hp + amt);
    this.emit(`${user.name} uses ${s.name} on ${t.name} and restores ${t.hp - b} HP.`);
    this.ev({ t: 'heal', target: t, amount: t.hp - b, hp: t.hp });
  }
  reviveUnit(t, pct) { t.downed = false; t.downed_rounds_left = -1; t.hp = Math.max(1, Math.trunc(t.max_hp * pct)); t.gauge = 0; }
  onDown(t) {
    t.hp = 0; t.downed = true; t.clearStatuses(); t.focus = 0; t.guard = false; t.kos++;
    this.ev({ t: 'down', target: t });
    if (!t.is_player) { this.emit(`${t.name} is defeated.`); return; }
    if (t.line === 'slime') { t.downed_rounds_left = C.REVIVE_WINDOW; this.emit(`${t.name} collapses into a puddle! ${C.REVIVE_WINDOW} rounds to revive it or it shrinks.`); return; }
    if (this.difficulty === 'casual') { t.downed_rounds_left = -1; this.emit(`${t.name} is down.`); }
    else { t.downed_rounds_left = C.REVIVE_WINDOW; this.emit(`${t.name} is DOWN! ${C.REVIVE_WINDOW} rounds to revive it or it is lost forever.`); }
  }
  slimePenalty(u) {
    u.downed_rounds_left = -1;
    if (u.shrink_stacks >= SHRINK_MAX) { u.regress(); this.emit(`${u.name} is shattered back into a level 1 slimeling! It will have to be rebuilt.`); }
    else { u.shrink(); this.emit(`${u.name} was left down too long and shrinks! Slimes can't die, but they come back smaller.`); }
    this.ev({ t: 'shrink', target: u });
  }
  loseUnit(u) {
    u.lost = true; this.party = this.party.filter((x) => x !== u); this.bench = this.bench.filter((x) => x !== u); this.lost_units.push(u);
    const pool = u.skills.filter((s) => s !== 'basic_attack'); let sk = '';
    if (pool.length) { sk = pool[ri(0, pool.length - 1)]; this.shards.push({ from: u.name, skill: sk }); }
    this.emit(`${u.name} is lost forever. It leaves a memory shard holding: ${(DATA.skills[sk] || {}).name || 'nothing'}.`);
    this.ev({ t: 'lost', target: u });
  }
  // ----- hero -----
  useItem(id, target) {
    if (this.state === 'over' || (this.inventory[id] || 0) <= 0 || !target || !(this.party.includes(target) || this.bench.includes(target))) return false;
    const nm = DATA.items[id].name;
    if (id === 'potion') { if (!target.active) return false; const b = target.hp; target.hp = Math.min(target.max_hp, target.hp + 60); this.emit(`Hero uses a ${nm} on ${target.name} (+${target.hp - b} HP).`); this.ev({ t: 'heal', target, amount: target.hp - b, hp: target.hp }); }
    else if (id === 'mp_tonic') { if (!target.active) return false; const b = target.mp; target.mp = Math.min(target.max_mp, target.mp + 20); this.emit(`Hero uses an ${nm} on ${target.name} (+${target.mp - b} MP).`); this.ev({ t: 'buff', target, label: '+MP' }); }
    else if (id === 'revive') { if (!target.downed || target.lost) return false; this.reviveUnit(target, 0.3); this.emit(`Hero uses a ${nm}. ${target.name} returns with ${target.hp} HP!`); this.ev({ t: 'revive', target, hp: target.hp }); }
    else return false;
    this.inventory[id]--;
    if (this.state === 'final_warning') { if (!this.unitsAtRisk().length || (this.inventory.revive || 0) <= 0) this.finalize(); } else this.checkEnd();
    return true;
  }
  command(kind, target) {
    if (this.state !== 'running' || this.sp < C.COMMAND_COST || !target || !target.active) return false;
    this.sp -= C.COMMAND_COST;
    if (kind === 'focus') { target.focus = Math.min(target.focus + 1, FOCUS_MAX); this.emit(`Hero commands ${target.name} to Focus. Its next attack hits ${Math.round((FOCUS_MULTS[target.focus] - 1) * 100)}% harder.`); this.ev({ t: 'buff', target, label: 'Focus' }); }
    else { target.guard = true; this.emit(`Hero commands ${target.name} to Guard. It takes half damage this round.`); this.ev({ t: 'buff', target, label: 'Guard' }); }
    return true;
  }
  summon(incoming, outgoing) {
    if (this.state !== 'running' || this.sp < C.SUMMON_COST || !this.bench.includes(incoming) || !incoming.active) return false;
    if (outgoing) {
      const i = this.party.indexOf(outgoing); if (i < 0) return false;
      this.party[i] = incoming; this.bench = this.bench.filter((x) => x !== incoming); this.bench.push(outgoing); outgoing.clearStatuses();
      if (!this.participants.includes(incoming)) this.participants.push(incoming);
      this.emit(`Hero summons ${incoming.name} in place of ${outgoing.name}.`); this.ev({ t: 'swap', incoming, outgoing, slot: i });
    } else if (this.party.length < C.MAX_ACTIVE) {
      this.party.push(incoming); this.bench = this.bench.filter((x) => x !== incoming);
      if (!this.participants.includes(incoming)) this.participants.push(incoming);
      this.emit(`Hero summons ${incoming.name}.`); this.ev({ t: 'swap', incoming, outgoing: null, slot: this.party.length - 1 });
    } else return false;
    incoming.gauge = 0; this.sp -= C.SUMMON_COST; return true;
  }
  flee() {
    if (!this.can_flee) { this.emit('There is no escape from this fight!'); return; }
    if (rnd() < C.FLEE_CHANCE) { this.emit('You escaped!'); this.result = 'fled'; this.beginEnd(); } else this.emit('You failed to escape.');
  }
  skipTurn(u) { if (this.state !== 'running') return false; this.emit(`${u.name} waits.`); return true; }
  heroPass() { const b = this.sp; this.sp = Math.min(this.sp + C.HERO_PASS_SP, C.SP_MAX); this.emit(`Hero waits and gathers focus (+${this.sp - b} SP).`); }
  applyStatus(t, id) {
    if (!t || !t.active || !ST.IDS.includes(id)) return false;
    if (ST.BUFFS.includes(id) && t.hasStatus('erase')) { this.emit(`${t.name} is Erased: ${statusLabel(id)} fails.`); return false; }
    if (ST.HARMFUL.includes(id) && t.hasStatus('radiance')) { this.emit(`${t.name}'s Radiance blocks ${statusLabel(id)}.`); this.ev({ t: 'resist', target: t }); return false; }
    if (id === 'evasion' && t.hasStatus('mire')) { this.emit(`${t.name} is stuck in the Mire and cannot use Evasion.`); return false; }
    let dur = statusDuration(id, t.rank); if (id === 'stun' && t.stun_immune > 0) dur = 0; if (id === 'freeze' && (t.freeze_immune || 0) > 0) dur = 0;
    if (dur <= 0) { this.emit(`${t.name} resists ${statusLabel(id)}.`); this.ev({ t: 'resist', target: t }); return false; }
    let amount = 0;
    if (id === 'ward') { amount = Math.max(1, jround(t.max_hp * ST.WARD_PCT)); for (const b of ST.HARMFUL) delete t.statuses[b]; }
    t.statuses[id] = { left: dur, amount, t0: dur };
    if (id === 'mire') delete t.statuses.evasion;
    this.emit(`${t.name} is affected by ${statusLabel(id)} (${dur} rounds).`); this.ev({ t: 'status', target: t, id }); return true;
  }
  consumeStun(u) { delete u.statuses.stun; u.stun_immune = ST.STUN_IMMUNE_ROUNDS + 1; this.emit(`${u.name} is stunned and loses its action!`); this.ev({ t: 'stunned', target: u }); }
  tickStatuses() {
    for (const u of [...this.party, ...this.enemies]) {
      if (!u.active) continue;
      for (const id of Object.keys(u.statuses)) {
        const st = u.statuses[id]; if (!st) continue;
        if (id === 'burn') {
          const d = Math.max(1, jround(u.max_hp * (u.is_player ? ST.BURN_PCT_PLAYER : ST.BURN_PCT))); u.hp -= d;
          this.emit(`${u.name} burns for ${d} damage.`); this.ev({ t: 'dot', target: u, dmg: d, hp: Math.max(0, u.hp) });
          if (u.hp <= 0) { this.onDown(u); break; }
        } else if (id === 'toxin') {
          const d = Math.max(1, jround(u.max_hp * [0.04, 0.06, 0.08][Math.min(2, (st.t0 || 3) - st.left)])); u.hp -= d;
          this.emit(`${u.name} suffers ${d} poison damage.`); this.ev({ t: 'dot', target: u, dmg: d, hp: Math.max(0, u.hp), status: 'toxin' });
          if (u.hp <= 0) { this.onDown(u); break; }
        } else if ((id === 'regen' || id === 'bless') && !u.hasStatus('erase')) {
          const back = Math.min(u.max_hp - u.hp, Math.max(1, jround(u.max_hp * (id === 'regen' ? ST.REGEN_PCT : ST.BLESS_HEAL_PCT))));
          if (back > 0) { u.hp += back; this.ev({ t: 'heal', target: u, amount: back, hp: u.hp, quiet: true }); }
        }
        st.left--; if (st.left <= 0) { delete u.statuses[id]; this.emit(`${u.name}'s ${statusLabel(id)} wears off.`); this.ev({ t: 'statusEnd', target: u, id }); }
      }
      if (u.stun_immune > 0) u.stun_immune--; if (u.freeze_immune > 0) u.freeze_immune--;
    }
  }
  throwItem(id, target) {
    const info = DATA.items[id]; if (this.state !== 'running' || !info || info.kind !== 'throwable' || (this.inventory[id] || 0) <= 0) return false;
    const all = info.target === 'all_enemies'; const targets = all ? this.opponentsOf(this.hero) : target && this.enemies.includes(target) && target.active ? [target] : [];
    if (!targets.length) return false;
    this.inventory[id]--; this.emit(`Hero throws a ${info.name}.`); this.ev({ t: 'throw', targets: [...targets], element: info.element });
    for (const t of targets) this.applyStatus(t, info.status); return true;
  }
  setTrap() {
    if (this.state !== 'running' || this.trap_set || this.sp < C.SNARE_COST || (this.inventory.snare_trap || 0) <= 0) return false;
    this.sp -= C.SNARE_COST; this.inventory.snare_trap--; this.trap_set = true; this.emit('Hero sets a Snare Trap. The next enemy to act will be stunned.'); return true;
  }
  canCleanse(t) { return this.state === 'running' && !!t && t.corrupt && t.active && t.hp / t.max_hp <= C.CLEANSE_HP; }
  cleanse(t) {
    if (!this.canCleanse(t) || this.sp < C.CLEANSE_COST) return false;
    this.sp -= C.CLEANSE_COST; this.emit(`Hero channels cleansing light into ${t.name}!`); this.ev({ t: 'cleanse', target: t });
    t.cleansed = true; this.cleansedUnit = t; t.hp = 0; t.downed = true; t.clearStatuses(); this.ev({ t: 'down', target: t }); this.emit(`The corruption lets go of ${t.name}.`); this.checkEnd(); return true;
  }
  battleCry() {
    if (this.state !== 'running' || this.sp < C.BATTLE_CRY_COST) return false;
    this.sp -= C.BATTLE_CRY_COST; this.emit('Hero lets out a Battle Cry!'); for (const u of this.alliesOf(this.hero)) this.applyStatus(u, 'bless'); return true;
  }
  canTame(t) { return this.wild && t && t.active && t.tameable && !this.trainer; }
  tame(id, target) {
    const info = DATA.items[id];
    if (this.state !== 'running' || !info || info.kind !== 'tame' || (this.inventory[id] || 0) <= 0 || this.sp < C.TAME_COST || !this.canTame(target)) return false;
    this.sp -= C.TAME_COST; this.inventory[id]--;
    const p = tameChance(target, info.mult, this.tamerLevel), ok = rnd() < p, shakes = ok ? 3 : ri(1, 3);
    this.emit(`Hero throws a ${info.name} at ${target.name}! (${Math.round(p * 100)}% chance)`);
    this.ev({ t: 'tame', target, item: id, shakes, ok });
    if (ok) { target.captured = true; this.captured.push(target); this.emit(`Gotcha! ${target.name} joins you!`); this.checkEnd(); }
    else this.emit(`${target.name} broke free!`);
    return true;
  }
  enemyTurn(e) {
    const targets = this.opponentsOf(e); if (!targets.length) return;
    if (this.trap_set && e.stun_immune <= 0 && statusDuration('stun', e.rank) > 0) {
      this.trap_set = false; this.emit(`${e.name} walks into the Snare Trap and is stunned! It loses its action.`);
      e.statuses.stun = { left: 1, amount: 0 }; this.consumeStun(e); return;
    }
    const options = e.skills.filter((k) => { const s = DATA.skills[k]; return s && s.mp <= e.mp && (s.effect || 'damage') === 'damage' && k !== 'basic_attack' && !(e.rank && e.wave_cd > 0 && s.target === 'all_enemies'); });
    let chosen = 'basic_attack'; if (options.length && rnd() < 0.6) chosen = options[ri(0, options.length - 1)];
    const skill = DATA.skills[chosen]; let target = targets[ri(0, targets.length - 1)];
    if (rnd() < 0.5) for (const t of targets) if (effectiveness(this.skillElement(e, skill), t.element) > 1) { target = t; break; }
    if (e.rank && skill.target === 'all_enemies') e.wave_cd = C.WAVE_COOLDOWN;
    this.useSkill(e, chosen, target);
  }
  checkEnd() {
    if (this.state !== 'running') return;
    if (!this.enemies.some((e) => e.active)) { this.result = 'win'; this.beginEnd(); return; }
    if ([...this.party, ...this.bench].some((u) => u.active)) return;
    if (!((this.inventory.revive || 0) > 0 && this.downedAny().length)) { this.result = 'lose'; this.beginEnd(); }
  }
  beginEnd() {
    if (this.state !== 'running') return;
    if (this.unitsAtRisk().length && (this.inventory.revive || 0) > 0) { this.state = 'final_warning'; this.emit('FINAL WARNING: use a Revive Charm now or the downed monsters are lost forever (slimes shrink).'); }
    else this.finalize();
  }
  finalize() {
    if (this.state === 'over') return;
    this.trap_set = false; for (const u of [...this.party, ...this.bench, ...this.enemies]) u.clearStatuses();
    const eligible = new Map();
    if (this.result === 'win') {
      for (const m of this.participants) if (!m.lost) eligible.set(m, m.downed ? 0.5 : 1.0);
      for (const u of [...this.party, ...this.bench]) if (!u.lost && !u.downed && !this.participants.includes(u)) eligible.set(u, C.BENCH_XP_SHARE);
      for (const e of this.enemies) {
        if (e.captured) continue;
        this.gold += jround((C.GOLD_BASE + C.GOLD_PER_LEVEL * e.level) * e.gold_mult);
        if (e.rank === 'Alpha') this.essence += 2 + Math.trunc(e.level / 10); else if (e.rank === 'Boss') { this.essence += 4 + Math.trunc(e.level / 5); this.prisms += 1; }
      }
    }
    for (const u of [...this.party, ...this.bench]) {
      if (!u.downed || u.lost) continue;
      if (u.downed_rounds_left > 0) { if (u.line === 'slime') this.slimePenalty(u); else if (this.difficulty !== 'casual') { this.loseUnit(u); continue; } }
      u.downed = false; u.downed_rounds_left = -1; u.hp = 1;
    }
    if (this.result === 'win') {
      for (const u of [...this.party, ...this.bench]) if (!u.lost) u.mp = Math.min(u.max_mp, u.mp + Math.ceil(u.max_mp * C.MP_REFILL_PCT));
      this.emit(`The team rests. MP restored by 50%.`);
      this.emit(`The enemies drop ${this.gold} Gold${this.essence ? `, ${this.essence} Essence` : ''}${this.prisms ? `, ${this.prisms} Prisms` : ''}.`);
      for (const [m, f] of eligible) {
        let gain = 0; for (const e of this.enemies) if (!e.captured) gain += jround(e.xpValue() * clamp(1 + 0.15 * (e.level - m.level), 0.25, 2.0));
        gain = Math.max(1, jround(gain * f)); const lv = m.addXp(gain);
        this.xp_log.push({ unit: m, gain, lv }); this.emit(`${m.name} gains ${gain} XP.${lv ? ` Level up! Now level ${m.level}.` : ''}`);
        for (const l of m.learn_log) this.emit(l); m.learn_log = [];
      }
    }
    this.state = 'over'; this.ev({ t: 'over', result: this.result });
  }
}

// Encounter generation (from BattleScreen._new_battle).
export function makeEncounter(kind, party, teamLevel, spread = 2) {
  const pool = Object.keys(DATA.creatures);
  const pick = () => pool[ri(0, pool.length - 1)];
  const enemies = [];
  if (kind === 'Random') {
    const roll = ri(1, 10), count = roll <= 3 ? 1 : roll <= 7 ? 2 : 3;
    for (let i = 0; i < count; i++) enemies.push(Unit.make(pick(), clamp(teamLevel + ri(-spread, spread), 1, 50), false));
  } else {
    const alpha = kind === 'Alpha', lead = alpha ? 3 : 5, pen = alpha ? 3 : 4, maxSup = alpha ? 3 : 4;
    let id = pick();
    for (let a = 0; a < 12; a++) { const weak = party.filter((m) => !m.lost && effectiveness(DATA.creatures[id].element, m.element) > 1).length; if (weak <= 1) break; id = pick(); }
    const L = Unit.make(id, clamp(teamLevel + lead, 1, 50), false); L.name += ` [${kind}]`; L.rank = kind; L.gold_mult = alpha ? 2 : 3; enemies.push(L);
    const n = ri(1, maxSup); for (let i = 0; i < n; i++) enemies.push(Unit.make(pick(), clamp(teamLevel - pen + ri(-1, 1), 1, 50), false));
  }
  return enemies;
}
