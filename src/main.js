// Adventure flow: title, starter pick, overworld, dialogue, battles, taming, town services, save/load.
import { DATA } from './data.js';
import { Unit, Battle, C, effectiveness, statusLabel, xpNeeded, tameChance, tamerXpNeeded } from './engine.js';
import { View, ELCOL } from './view3d.js';
import { World, NPC_DEFS, START, INN_FRONT, zoneAt, wildPool } from './world.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const hex = (n) => '#' + (n || 0xffffff).toString(16).padStart(6, '0');
let muted = false, actx = null;
const ui = {
  beep(f, d = 0.1) { if (muted) return; try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); const o = actx.createOscillator(), g = actx.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.value = 0.04; g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + d); o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + d); } catch (e) { /* no audio */ } },
};
const view = new View(THREE, $('#stage'), ui);
const world = new World(THREE, view); view.world = world; view.mode = 'world'; view.layer.style.display = 'none';
let G = null, b = null, mode = 'title', locks = 1, auto = false, menuState = null, inBattleCtx = null;
const lock = () => { locks++; world.locked = true; };
const unlock = () => { locks = Math.max(0, locks - 1); world.locked = locks > 0; };
world.locked = true;

const creature = (id) => DATA.creatures[id];
const elName = (e) => (DATA.elements.find((x) => x.id === e) || {}).name || e;
const dot = (el) => `<span class="dot" style="background:${hex(ELCOL[el])}"></span>`;
const allSpecies = () => Object.values(DATA.creatures).filter((c) => c.tier === 1);

// ---------- game state ----------
function newGame(name, diff) {
  G = { name: name || 'Hero', diff, team: [], box: [], inv: { potion: 5, mp_tonic: 2, revive: 1, tame_1: 5 }, gold: 250, essence: 3, prisms: 2, tamerXp: 0, flags: { defeated: {}, boss: false, hints: {}, slot3: false }, seen: [], tamed: [], steps: 0, grassCd: 3 };
}
function tamerLevel() { let l = 1, xp = G.tamerXp; while (xp >= tamerXpNeeded(l) && l < 50) { xp -= tamerXpNeeded(l); l++; } return l; }
function teamSlots() { return 2 + (G.flags.slot3 ? 1 : 0) + (tamerLevel() >= 10 ? 1 : 0) + (tamerLevel() >= 30 ? 1 : 0); }
function gainTamerXp(n) { const before = tamerLevel(); G.tamerXp += n; return tamerLevel() > before ? tamerLevel() : 0; }
const liveTeam = () => G.team.filter((u) => !u.lost);
function markSeen(id, tamed) { if (!G.seen.includes(id)) G.seen.push(id); if (tamed && !G.tamed.includes(id)) G.tamed.push(id); }
function save() { try { localStorage.setItem('summon3d_save', JSON.stringify({ ...G, team: G.team.map((u) => u.toJSON()), box: G.box.map((u) => u.toJSON()), pos: { x: world.hero.tx, z: world.hero.tz, dir: world.hero.dir } })); return true; } catch (e) { return false; } }
function hasSave() { try { return !!localStorage.getItem('summon3d_save'); } catch (e) { return false; } }
function load() {
  try {
    const j = JSON.parse(localStorage.getItem('summon3d_save')); G = { ...j, team: j.team.map(Unit.fromJSON), box: j.box.map(Unit.fromJSON) };
    for (const id in G.flags.defeated) world.removeNpc(id); if (G.flags.boss) world.setCrystal('clean');
    world.teleport(j.pos.x, j.pos.z, j.pos.dir); return true;
  } catch (e) { return false; }
}

// ---------- dialogue ----------
let dlg = null;
function dlgEl() { return $('#dlg'); }
function say(text, who = '') {
  return new Promise((resolve) => {
    const lines = Array.isArray(text) ? text : [text]; let i = 0, timer = null; lock();
    const el = dlgEl(); el.className = 'on'; el.innerHTML = `<div class="who"></div><div class="txt"></div><div class="more">▼</div>`;
    const txt = el.querySelector('.txt'); el.querySelector('.who').textContent = who; el.querySelector('.who').style.display = who ? 'block' : 'none';
    const start = () => { let n = 0; const s = lines[i]; txt.textContent = ''; dlg.typing = true; clearInterval(timer); timer = setInterval(() => { n += 2; txt.textContent = s.slice(0, n); if (n >= s.length) { clearInterval(timer); dlg.typing = false; } }, 22); };
    dlg = { typing: false, advance() { if (dlg.typing) { clearInterval(timer); txt.textContent = lines[i]; dlg.typing = false; return; } if (i < lines.length - 1) { i++; start(); return; } clearInterval(timer); el.className = ''; dlg = null; unlock(); resolve(); } };
    start(); el.onclick = () => dlg && dlg.advance();
  });
}
function choose(text, options, who = '') {
  return new Promise((resolve) => {
    lock(); const el = dlgEl(); el.className = 'on';
    el.innerHTML = `<div class="who" style="display:${who ? 'block' : 'none'}">${esc(who)}</div><div class="txt">${esc(text)}</div><div class="opts">${options.map((o, i) => `<button data-i="${i}"><kbd>${i + 1}</kbd> ${esc(o)}</button>`).join('')}</div>`; el.onclick = null;
    const done = (i) => { el.className = ''; dlg = null; unlock(); resolve(i); };
    dlg = { choose: done, n: options.length, typing: false, advance() {} };
    el.querySelectorAll('button').forEach((bt) => (bt.onclick = (ev) => { ev.stopPropagation(); done(+bt.dataset.i); }));
  });
}
let toastT = null;
function toast(text, ms = 3200) { const t = $('#toast'); t.textContent = text; t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => (t.className = ''), ms); }
function hintOnce(key, text) { if (G.flags.hints[key]) return Promise.resolve(); G.flags.hints[key] = true; return say(text, 'Hint'); }

// ---------- panels ----------
function panel(html, onClose) { lock(); const m = $('#modal'); m.className = 'on'; m.innerHTML = `<div class="card wide">${html}</div>`; m.onclick = null; m._close = () => { m.className = ''; m.innerHTML = ''; m._close = null; unlock(); if (onClose) onClose(); }; return m; }
const closePanel = () => { const m = $('#modal'); if (m._close) m._close(); };
const bar = (v, m, cls = 'hp') => `<div class="bar"><span class="${cls}" style="width:${Math.max(0, Math.min(100, (v / Math.max(1, m)) * 100))}%"></span></div>`;
function unitCard(u, extra = '') {
  const sk = u.skills.filter((s) => s !== 'basic_attack').map((s) => DATA.skills[s].name).join(' · ');
  return `<div class="uc">${dot(u.element)}<b>${esc(u.name)}</b> <small>Lv${u.level} ${elName(u.element)} ${u.line}${u.shrink_stacks ? ` · shrunk ×${u.shrink_stacks}` : ''}${u.lost ? ' · LOST' : ''}</small>${bar(u.hp, u.max_hp)}<div class="nums">HP ${u.hp}/${u.max_hp} · MP ${u.mp}/${u.max_mp} · XP ${u.level >= 50 ? 'MAX' : u.xp + '/' + xpNeeded(u.level)}</div><div class="nums">${esc(sk)}</div>${extra}</div>`;
}
function openMenu() {
  if (mode !== 'world' || locks > 0) return;
  const m = panel(`<h2>Menu</h2><div class="mini">${esc(G.name)} · Tamer Lv ${tamerLevel()} · ${G.gold} Gold · Team slots ${liveTeam().length}/${teamSlots()}</div><div class="row col">
    <button data-m="team">Team</button><button data-m="bag">Bag</button><button data-m="log">Monster Log</button><button data-m="save">Save game</button><button data-m="help">Controls</button><button data-m="x">Close</button></div>`);
  m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; const k = t.dataset.m; closePanel(); if (k === 'team') setTimeout(teamPanel, 0); else if (k === 'bag') setTimeout(bagPanel, 0); else if (k === 'log') setTimeout(logPanel, 0); else if (k === 'save') { toast(save() ? 'Game saved.' : 'Could not save (storage blocked).'); } else if (k === 'help') setTimeout(helpPanel, 0); };
}
function helpPanel() { const m = panel(`<h2>Controls</h2><p>Arrow keys / WASD: move (hold Shift to run)<br>Space / Enter / E: talk, read signs<br>Esc / Tab: menu<br>M: mute · F: battle speed · A: auto-play a battle</p><p>Step into tall grass to meet wild monsters. In battle, weaken one, then use <b>Hero → Tame</b> with a Taming Charm (3 SP).</p><div class="row"><button id="cl">Back</button></div>`); m.querySelector('#cl').onclick = closePanel; }
function teamPanel() {
  const render = () => {
    const m = panel(`<h2>Team <small>(${liveTeam().length}/${teamSlots()} slots · first 3 fight, the rest wait in reserve)</small></h2><div class="grid2">${G.team.map((u, i) => unitCard(u, i > 0 && !u.lost ? `<button data-up="${i}">Move up</button>` : '')).join('')}</div><div class="row"><button id="cl">Back</button></div>`);
    m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.id === 'cl') return closePanel(); const i = +t.dataset.up; [G.team[i - 1], G.team[i]] = [G.team[i], G.team[i - 1]]; closePanel(); refreshLead(); render(); };
  }; render();
}
function bagPanel() {
  const draw = () => {
    const items = Object.keys(G.inv).filter((k) => G.inv[k] > 0);
    const m = panel(`<h2>Bag <small>${G.gold} Gold · ${G.essence} Essence · ${G.prisms} Prisms</small></h2><div class="list">${items.map((k) => `<div class="li"><b>${DATA.items[k].name}</b> ×${G.inv[k]}<small>${esc(DATA.items[k].desc)}</small>${k === 'potion' || k === 'mp_tonic' ? `<button data-use="${k}">Use</button>` : ''}</div>`).join('') || '<p>Empty.</p>'}</div><div class="row"><button id="cl">Back</button></div>`);
    m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.id === 'cl') return closePanel(); const k = t.dataset.use; closePanel(); pickMonster(`Use ${DATA.items[k].name} on…`, liveTeam(), (u) => { if (k === 'potion') u.hp = Math.min(u.max_hp, u.hp + 60); else u.mp = Math.min(u.max_mp, u.mp + 20); G.inv[k]--; ui.beep(520, 0.1); }, bagPanel); };
  }; draw();
}
function pickMonster(title, list, fn, back) {
  const m = panel(`<h2>${esc(title)}</h2><div class="grid2">${list.map((u, i) => unitCard(u, `<button data-p="${i}">Choose</button>`)).join('')}</div><div class="row"><button id="cl">Back</button></div>`);
  m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; closePanel(); if (t.id === 'cl') return back && back(); fn(list[+t.dataset.p]); back && back(); };
}
function logPanel() {
  const sp = allSpecies(), tamed = G.tamed.length;
  const m = panel(`<h2>Monster Log <small>seen ${G.seen.length}/${sp.length} · tamed ${tamed}</small></h2><div class="grid3">${sp.map((c) => `<div class="uc ${G.seen.includes(c.id) ? '' : 'dim'}">${G.seen.includes(c.id) ? `${dot(c.element)}<b>${esc(c.name)}</b><small>${elName(c.element)} ${c.line}</small><div class="nums">${G.tamed.includes(c.id) ? '✔ tamed' : 'seen'}</div>` : '<b>???</b>'}</div>`).join('')}</div><div class="row"><button id="cl">Back</button></div>`);
  m.querySelector('#cl').onclick = closePanel;
}

// ---------- team management ----------
function joinTeam(u) {
  u.is_player = true; u.captured = false; u.rank = ''; u.downed = false; u.downed_rounds_left = -1; u.gold_mult = 1; u.clearStatuses(); u.focus = 0; u.guard = false; u.name = u.name.replace(/ \[.*\]/, '');
  const isNew = !G.tamed.includes(u.creature_id); markSeen(u.creature_id, true);
  if (liveTeam().length < teamSlots()) { G.team.push(u); return { where: 'team', isNew }; }
  restBox(u); G.box.push(u); return { where: 'box', isNew };
}
function restBox(u) { u.hp = u.max_hp; u.mp = u.max_mp; }
function healAll(clearShrink = false) { for (const u of liveTeam()) { u.hp = u.max_hp; u.mp = u.max_mp; if (clearShrink) u.unshrink(5); } }
function refreshLead() { const lead = liveTeam()[0] || null; if (world.lead !== lead || !world.follower) world.setLead(lead); }
function shrinkCost() { return liveTeam().filter((u) => u.shrink_stacks > 0).reduce((a, u) => a + u.shrink_stacks * Math.round(15 + 1.5 * u.level), 0); }

// ---------- towns ----------
async function enterInn() {
  lock(); await say('Welcome to the Hearthfarm Inn! Rest your monsters, or manage the Monster Box.', 'Innkeeper');
  for (;;) {
    const sc = shrinkCost(), i = await choose('What would you like?', ['Rest (free: HP and MP)', sc ? `Rest + restore shrunken slimes (${sc} Gold)` : 'Rest + restore shrunken slimes (nobody is shrunk)', 'Monster Box', 'Leave'], 'Innkeeper');
    if (i === 0) { healAll(); ui.beep(620, 0.2); await say('Your monsters are fully rested!', 'Innkeeper'); }
    else if (i === 1) { if (!sc) await say('Nobody needs that right now.', 'Innkeeper'); else if (G.gold < sc) await say('You can\'t afford that.', 'Innkeeper'); else { G.gold -= sc; healAll(true); ui.beep(620, 0.2); await say('All rested, and every slime is back to full size!', 'Innkeeper'); } }
    else if (i === 2) { unlock(); await boxPanel(); lock(); }
    else break;
  }
  await say('Come back anytime!', 'Innkeeper'); world.teleport(INN_FRONT.x, INN_FRONT.z, 's'); unlock();
}
function boxPanel() {
  return new Promise((resolve) => {
    const draw = () => {
      const m = panel(`<h2>Monster Box <small>(Team ${G.team.length}/${teamSlots()} · Box ${G.box.length}/60)</small></h2><div class="cols"><div><h3>Team</h3>${G.team.map((u, i) => unitCard(u, G.team.length > 1 && !u.lost ? `<button data-d="${i}">Send to Box</button>` : '')).join('')}</div><div><h3>Box</h3>${G.box.map((u, i) => unitCard(u, G.team.length < teamSlots() ? `<button data-w="${i}">Add to Team</button>` : '')).join('') || '<p>The Box is empty.</p>'}</div></div><div class="row"><button id="cl">Done</button></div>`);
      m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.id === 'cl') { closePanel(); refreshLead(); resolve(); return; } closePanel(); if (t.dataset.d !== undefined) { const mu = G.team.splice(+t.dataset.d, 1)[0]; restBox(mu); G.box.push(mu); } else G.team.push(G.box.splice(+t.dataset.w, 1)[0]); draw(); };
    }; draw();
  });
}
const SHOP = ['potion', 'mp_tonic', 'revive', 'tame_1', 'tame_2', 'tame_3', 'fire_flask', 'shock_bomb', 'hex_powder', 'snare_trap'];
async function enterShop() {
  lock(); await say('Welcome to the Hearthfarm Shop!', 'Shopkeeper'); unlock();
  await new Promise((resolve) => {
    const draw = () => {
      const m = panel(`<h2>Shop <small>${G.gold} Gold</small></h2><div class="list">${SHOP.map((k) => { const it = DATA.items[k], have = G.inv[k] || 0, cap = it.max_carry || 10; return `<div class="li"><b>${it.name}</b> <small>owned ${have}/${cap}</small><small>${esc(it.desc)}</small><button data-buy="${k}" ${have >= cap || G.gold < it.price ? 'disabled' : ''}>Buy · ${it.price}g</button></div>`; }).join('')}</div><div class="row"><button id="cl">Leave</button></div>`);
      m.onclick = (e) => { const t = e.target.closest('button'); if (!t || t.disabled) return; if (t.id === 'cl') { closePanel(); resolve(); return; } closePanel(); const k = t.dataset.buy; G.gold -= DATA.items[k].price; G.inv[k] = (G.inv[k] || 0) + 1; ui.beep(500, 0.08); draw(); };
    }; draw();
  });
  world.teleport(14, 26, 's');
}
async function enterHome() {
  lock(); const i = await choose('Your family farm. It is ruined, but it is home.', ['Rest (free: HP and MP)', 'Save game', 'Leave']);
  if (i === 0) { healAll(); ui.beep(620, 0.2); await say('You rest on the old farmhouse bed. Your team is fully rested.'); } else if (i === 1) { await say(save() ? 'Game saved.' : 'Could not save (storage blocked).'); }
  world.teleport(5, 26, 's'); unlock();
}

// ---------- overworld events ----------
world.hooks.onArrive = (x, z) => { if (mode === 'world') onArrive(x, z); };
async function onArrive(x, z) {
  const t = world.tile(x, z);
  if (t === 'i') return enterInn(); if (t === 's') return enterShop(); if (t === 'h') return enterHome(); if (t === 'w') return enterTower();
  for (const n of world.npcs) if (world.sees(n)) return trainerChallenge(n);
  if (t === 'g') {
    G.steps++; await hintOnce('grass', ['You walk into tall grass…', 'Wild monsters hide in tall grass! Weaken one in battle, then use Hero → Tame with a Taming Charm.']);
    G.grassCd--; if (G.grassCd <= 0 && Math.random() < 0.15) { G.grassCd = 4; return wildEncounter(); }
  }
}
async function interact() {
  if (mode !== 'world' || locks > 0 || world.hero.moving) return;
  const [fx, fz] = world.facingTile(), n = world.npcAt(fx, fz); if (!n) return;
  const face = { n: 's', s: 'n', e: 'w', w: 'e' }[world.hero.dir]; if (n.kind !== 'sign' && n.kind !== 'alpha') n.dir = face;
  lock(); try { await talk(n); } finally { unlock(); }
}
const LINES = {
  villager1: ['Strange things are happening at the Tower of Verdance. Corrupted tamers are experimenting on monsters up there.'],
  villager2: ['Slimes can\'t die for good, but they shrink if you leave them down too long. Golems? Lose one and it\'s gone forever.', 'Keep a Revive Charm handy!'],
  kid: ['My slime follows me everywhere! Yours does too, right?'],
  sign1: ['ROUTE 1 — Tall grass ahead. Wild monsters live here!'],
  sign2: ['ROUTE 2 — North. Beware the narrow pass: a tamer guards it.'],
  sign3: ['TOWER OF VERDANCE — The crystal within has been corrupted.'],
};
async function talk(n) {
  if (n.id === 'elder') {
    if (!G.flags.hints.elder1) { G.flags.hints.elder1 = true; await say(['Remember: weaken a wild monster first, then use a Taming Charm. The lower its HP, the better the odds.', 'Only wild monsters can be tamed, not trainers\' monsters, Alphas or the corrupted.', 'Heal at the Inn or at home. The Inn also keeps your Monster Box.'], 'Elder Maro'); }
    else await say(['Head east along Route 1, then north on Route 2. The tower waits at the end.', `You can field ${teamSlots()} monsters for now. More slots unlock as you grow.`], 'Elder Maro'); return;
  }
  if (n.kind === 'sign') return say(LINES[n.id], 'Sign');
  if (n.kind === 'npc') return say(LINES[n.id], n.name);
  if (n.kind === 'trainer') { if (!n.done) return trainerChallenge(n, true); return; }
  if (n.kind === 'alpha') {
    if (G.flags.defeated.alpha) return;
    await say(['A huge Boulder Golem glares at you. Its body hums with power: it is an Alpha!', 'Alphas are optional, tough, and cannot be tamed. They drop great rewards, though.'], '');
    const i = await choose('Challenge the Alpha?', ['Fight!', 'Not yet']); if (i === 0) return alphaBattle();
  }
}
async function trainerChallenge(n, talked = false) {
  if (n.done || mode !== 'world' || (locks > 0 && !talked)) return; if (!talked) lock();
  try {
    n.bubble.visible = true; ui.beep(900, 0.15); await view.wait(0.6);
    if (!talked) { const h = world.hero; let tx = n.tx, tz = n.tz; const dx = Math.sign(h.tx - n.tx), dz = Math.sign(h.tz - n.tz); if (Math.abs(h.tx - n.tx) >= Math.abs(h.tz - n.tz)) { tx = h.tx - dx; tz = n.tz + (dz && !dx ? 0 : 0); tz = n.tz; } else { tz = h.tz - dz; tx = n.tx; } await world.walkNpcTo(n, tx, tz); n.dir = Math.abs(h.tx - n.tx) > Math.abs(h.tz - n.tz) ? (h.tx > n.tx ? 'e' : 'w') : (h.tz > n.tz ? 's' : 'n'); }
    n.bubble.visible = false;
    const pre = { rina: ['You look like a new tamer! Let\'s see what your monsters can do!'], dorn: ['Nobody passes this narrow trail without beating me!', 'My golem has never lost on this road.'], acolyte: ['The crystal calls to us… and you will not stop its song!', 'Turn back, or be corrupted!'] }[n.id];
    await say(pre, n.name);
    const foes = n.team.map(([id, lv]) => Unit.make(id, lv, false)); foes.forEach((f) => (f.name = f.name));
    const res = await startBattle({ kind: 'Trainer', trainer: n.name, enemies: foes, env: zoneAt(world.hero.tx, world.hero.tz).env, label: `${n.name} wants to battle!` });
    if (res === 'win') {
      n.done = true; G.flags.defeated[n.id] = true; G.gold += n.gold;
      const lv = gainTamerXp(n.id === 'acolyte' ? 200 : 100);
      await say({ rina: ['Wow, you\'re strong! Take this.'], dorn: ['Hmph… the road is yours. You\'ve earned it.'], acolyte: ['The crystal… it was never ours to command…'] }[n.id], n.name);
      await say([`You got ${n.gold} Gold!`].concat(lv ? [`Your tamer level rose to ${lv}!`] : []));
      if (n.id === 'dorn' && !G.flags.slot3) { G.flags.slot3 = true; await say('Team slot 3 unlocked! You can now keep 3 monsters on your team.'); }
      world.removeNpc(n.id);
    } else if (res === 'lose') await blackout();
  } finally { if (!talked) unlock(); }
}
async function enterTower() {
  lock();
  try {
    if (G.flags.boss) { await say('The crystal glows a calm green. The Tower of Verdance is quiet again. (End of the prototype story: keep exploring, tame everything!)'); world.teleport(40, 7, 's'); return; }
    await say(['The tower door groans open. A corrupted guardian looms inside, the crystal pulsing behind it.', 'There will be no escape from this fight.']);
    const avg = Math.round(liveTeam().reduce((a, u) => a + u.level, 0) / Math.max(1, liveTeam().length));
    if (avg < 9) await say('Your team feels underprepared… (recommended: team level 10 or higher)');
    const i = await choose('Enter the tower?', ['Confront the guardian', 'Back off']);
    if (i !== 0) { world.teleport(40, 7, 's'); return; }
    const lv = Math.max(12, avg + 3), boss = Unit.make('shadow_golem', lv, false); boss.name = 'Corrupted ' + boss.name + ' [Boss]'; boss.rank = 'Boss'; boss.gold_mult = 3;
    const foes = [boss, Unit.make('shadow_slime', lv - 4, false), Unit.make('wind_slime', lv - 4, false)];
    const res = await startBattle({ kind: 'Boss', enemies: foes, env: 'tower', noFlee: true, label: 'The Corrupted Guardian attacks!' });
    if (res === 'win') {
      G.flags.boss = true; world.setCrystal('clean'); const l = gainTamerXp(400);
      await say(['The corruption fades from the guardian\'s eyes. It bows its head and dissolves into green light.', 'The crystal glows with a calm, clean light. Balance is returning to the land!'], '');
      await say(['★ Thanks for playing the prototype! ★', 'You can keep exploring, taming monsters and growing your team.'].concat(l ? [`Your tamer level rose to ${l}!`] : []));
    } else if (res === 'lose') await blackout(); else world.teleport(40, 7, 's');
  } finally { unlock(); }
}
async function alphaBattle() {
  const avg = Math.round(liveTeam().reduce((a, u) => a + u.level, 0) / Math.max(1, liveTeam().length));
  const lead = Unit.make('earth_golem', Math.max(7, avg + 3), false); lead.name += ' [Alpha]'; lead.rank = 'Alpha'; lead.gold_mult = 2;
  const foes = [lead]; for (let i = 0, n = ri(1, 2); i < n; i++) foes.push(Unit.make(pick(wildPool(zoneAt(26, 12)).slimes), Math.max(3, avg - 3), false));
  const res = await startBattle({ kind: 'Alpha', enemies: foes, env: 'grass', label: 'The Alpha attacks!' });
  if (res === 'win') { G.flags.defeated.alpha = true; world.removeNpc('alpha'); G.inv.tame_2 = (G.inv.tame_2 || 0) + 1; const l = gainTamerXp(150); await say(['The Alpha dropped a Silver Charm!'].concat(l ? [`Your tamer level rose to ${l}!`] : [])); }
  else if (res === 'lose') await blackout();
}
async function blackout() {
  const half = Math.floor(G.gold / 2); G.gold -= half; healAll();
  if (!liveTeam().length) { const starter = Unit.make(G.starter || 'fire_slime', 5, true); G.team.push(starter); await say(['All your monsters are gone…', 'Elder Maro finds you and hands you a stray slime to help you start over.']); }
  world.teleport(INN_FRONT.x, INN_FRONT.z, 's'); refreshLead();
  await say(['Your team fell… You blacked out and woke up at the Inn.', `You lost ${half} Gold. Your monsters were healed.`]);
}
async function wildEncounter() {
  lock(); const z = zoneAt(world.hero.tx, world.hero.tz), pool = wildPool(z), size = Math.min(3, liveTeam().length), r = Math.random();
  const count = size === 1 ? 1 : size === 2 ? (r < 0.7 ? 1 : 2) : r < 0.6 ? 1 : r < 0.9 ? 2 : 3, foes = [];
  const avg = Math.round(liveTeam().reduce((a, u) => a + u.level, 0) / Math.max(1, liveTeam().length));
  for (let i = 0; i < count; i++) { const id = Math.random() < pool.golemChance ? pick(pool.golems) : pick(pool.slimes); foes.push(Unit.make(id, Math.max(z.lo, Math.min(z.hi, ri(z.lo, z.hi), avg + 3)), false)); }
  foes.forEach((f) => markSeen(f.creature_id, false));
  try { const res = await startBattle({ kind: 'Random', wild: true, enemies: foes, env: z.env, label: count > 1 ? `Wild monsters appear!` : `A wild ${foes[0].name} appears!` }); if (res === 'lose') await blackout(); } finally { unlock(); }
}

// ---------- transitions + battles ----------
function transition() { return new Promise((res) => { const f = $('#flash'); f.className = 'on'; setTimeout(res, 650); }); }
function clearTransition() { $('#flash').className = 'out'; setTimeout(() => ($('#flash').className = ''), 500); }
let battleResolve = null;
async function startBattle(o) {
  ui.beep(300, 0.2); await transition();
  const team = liveTeam(); b = new Battle(team.slice(0, 3), team.slice(3), o.enemies, G.diff, G.inv, { wild: !!o.wild, tamerLevel: tamerLevel(), trainer: o.trainer || null });
  b.can_flee = !(o.noFlee || o.trainer || o.kind === 'Alpha' && false); inBattleCtx = o; auto = false; $('#auto').textContent = 'Auto off (A)';
  mode = 'battle'; view.mode = 'battle'; view.layer.style.display = 'block'; view.setEnv(o.env || 'dungeon'); view.setup(b); $('#hud').classList.add('on'); view.resize();
  $('#whud').style.display = 'none'; $('#hud').classList.add('on'); $('#log').innerHTML = ''; refreshHud();
  log(o.label || 'Battle start!'); for (const e of o.enemies) markSeen(e.creature_id, false);
  clearTransition(); const bn = $('#banner'); bn.textContent = o.kind === 'Boss' ? 'BOSS' : o.kind === 'Alpha' ? 'ALPHA' : o.kind === 'Trainer' ? 'TRAINER BATTLE' : 'WILD BATTLE'; bn.className = 'on ' + (o.kind === 'Boss' ? 'Boss' : o.kind === 'Alpha' ? 'Alpha' : ''); setTimeout(() => (bn.className = ''), 1300);
  if (o.wild) await Promise.resolve(); advance();
  return new Promise((resolve) => { battleResolve = resolve; });
}
async function finishBattle() {
  clearMenu('…'); await flush(); refreshHud();
  G.team = [...b.party, ...b.bench].filter((u) => !u.lost); G.inv = b.inventory;
  const result = b.result, won = result === 'win';
  const joined = [];
  for (const u of b.captured) { const r = joinTeam(u); joined.push({ u, ...r }); }
  if (won) { G.gold += b.gold; G.essence += b.essence; G.prisms += b.prisms; }
  let tl = 0; for (const j of joined) if (j.isNew) tl = gainTamerXp(40) || tl;
  for (const u of [...G.team, ...G.box]) while (u.pending.length) await learnPrompt(u, u.pending[0]);
  const lines = [];
  if (won) { lines.push(`<p class="drops">Victory! +${b.gold} Gold${b.essence ? `, +${b.essence} Essence` : ''}${b.prisms ? `, +${b.prisms} Prism` : ''}</p>`); for (const x of b.xp_log) lines.push(`<div class="xp">${dot(x.unit.element)}${esc(x.unit.name)} <b>+${x.gain} XP</b>${x.lv ? ` <em>Level up → ${x.unit.level}</em>` : ''}</div>`); }
  else if (result === 'fled') lines.push('<p>You got away safely.</p>'); else if (result === 'lose') lines.push('<p class="bad">Your team has fallen…</p>');
  for (const j of joined) lines.push(`<div class="xp">${dot(j.u.element)}<b>${esc(j.u.name)}</b> (Lv${j.u.level}) joined ${j.where === 'team' ? 'your team' : 'the Monster Box (team is full)'}!${j.isNew ? ' <em>New species logged · +40 tamer XP</em>' : ''}</div>`);
  for (const u of b.lost_units) lines.push(`<div class="xp bad">${esc(u.name)} was lost forever.</div>`);
  for (const s of b.shards) lines.push(`<div class="xp">Memory shard: ${esc(DATA.skills[s.skill].name)} (from ${esc(s.from)})</div>`);
  if (tl) lines.push(`<div class="xp"><em>Your tamer level rose to ${tl}!</em></div>`);
  await new Promise((resolve) => { const m = panel(`<h2>${won ? 'Battle won' : result === 'fled' ? 'Escaped' : 'Defeat'}</h2>${lines.join('')}<div class="row"><button class="primary" id="go">Continue</button></div>`); m.querySelector('#go').onclick = () => { closePanel(); resolve(); }; });
  await transition(); mode = 'world'; view.mode = 'world'; view.layer.style.display = 'none'; view.clearActors(); view.resize(); $('#hud').classList.remove('on'); $('#whud').style.display = 'block'; refreshLead(); refreshWorldHud();
  clearTransition(); const r = battleResolve; battleResolve = null; r(result);
}
function learnPrompt(u, sid) {
  return new Promise((res) => {
    const s = DATA.skills[sid], m = panel(`<h3>${esc(u.name)} learned <b>${esc(s.name)}</b></h3><p>${esc(s.desc)} (Pow ${s.power || '-'}, MP ${s.mp}). All ${u.equippedCount} slots are full: replace one, or keep your current skills (it stays learned).</p><div class="row">${u.skills.filter((x) => x !== 'basic_attack').map((x) => `<button data-r="${x}">Replace ${esc(DATA.skills[x].name)} <small>(Pow ${DATA.skills[x].power || '-'})</small></button>`).join('')}<button data-k="1" class="keep">Keep current skills</button></div>`);
    m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.r) u.replaceSkill(t.dataset.r, sid); else u.pending = u.pending.filter((p) => p !== sid); closePanel(); res(); };
  });
}

// ---------- battle UI (turn driver, menus) ----------
function log(text) {
  const box = $('#log'), d = document.createElement('div'); d.textContent = text;
  if (/Super effective|Gotcha/.test(text)) d.className = 'good'; else if (/DOWN|lost forever|FINAL|shatter|collapses|broke free/.test(text)) d.className = 'bad'; else if (/^---/.test(text)) d.className = 'rnd'; else if (/Level up|restores|returns|joins/.test(text)) d.className = 'ok';
  box.appendChild(d); while (box.children.length > 80) box.firstChild.remove(); box.scrollTop = box.scrollHeight;
}
async function flush() { while (b.events.length) { const e = b.events.shift(); if (e.t === 'msg') log(e.text); else await view.play(e); } }
function refreshHud() {
  const o = inBattleCtx || {};
  $('#round').textContent = `${o.kind === 'Random' ? 'Wild' : o.kind || ''} · Round ${b.round_no}`;
  $('#sp').innerHTML = `<b>SP</b> ${Array.from({ length: C.SP_MAX }, (_, i) => `<i class="${i < b.sp ? 'on' : ''}"></i>`).join('')} <span>${b.sp}/${C.SP_MAX}</span>`;
  $('#res').innerHTML = `Gold <b>${G.gold}</b> · Tamer Lv <b>${tamerLevel()}</b>`;
  const order = b.previewOrder(9);
  $('#strip').innerHTML = order.map((u, i) => `<div class="tc ${u.is_hero ? 'hero' : u.is_player ? 'ally' : 'foe'} ${i === 0 && view.activeUnit === u ? 'now' : ''}" title="${esc(u.name)}">${u.is_hero ? '<span class="dot" style="background:#80e0ff"></span>' : dot(u.element)}<small>${esc(u.is_hero ? 'Hero' : u.name.split(' ')[0])}</small></div>`).join('');
  const card = (u, bench) => {
    const hp = Math.max(0, (u.hp / u.max_hp) * 100), mp = u.max_mp ? (u.mp / u.max_mp) * 100 : 0, xp = u.level >= 50 ? 100 : (u.xp / xpNeeded(u.level)) * 100;
    const st = Object.keys(u.statuses).map((k) => `<i class="chip">${statusLabel(k)} ${u.statuses[k].left}</i>`).join('') + (u.focus ? `<i class="chip f">Focus ${u.focus}</i>` : '') + (u.guard ? '<i class="chip">Guard</i>' : '');
    return `<div class="pc ${bench ? 'bench' : ''} ${u.downed ? 'down' : ''} ${view.activeUnit === u ? 'act' : ''}">${dot(u.element)}<div class="pn"><b>${esc(u.name)}</b> <small>Lv${u.level}${u.shrink_stacks ? ` · shrunk ×${u.shrink_stacks}` : ''}</small>${u.downed ? `<em>DOWN${u.downed_rounds_left > 0 ? ' · ' + u.downed_rounds_left : ''}</em>` : ''}</div><div class="bar"><span class="hp" style="width:${hp}%"></span></div><div class="bar thin"><span class="mp" style="width:${mp}%"></span></div><div class="bar xp"><span style="width:${xp}%"></span></div><div class="nums">${u.hp}/${u.max_hp} · MP ${u.mp}/${u.max_mp}</div><div>${st}</div></div>`;
  };
  $('#party').innerHTML = b.party.map((u) => card(u, false)).join('') + (b.bench.length ? '<div class="bh">Reserve</div>' + b.bench.map((u) => card(u, true)).join('') : '');
}
function menu(title, entries, back, tip = '') {
  menuState = { entries, back }; $('#mtitle').innerHTML = title; $('#tip').textContent = tip;
  const box = $('#menu'); box.innerHTML = '';
  entries.forEach((e, i) => {
    const d = document.createElement('button'); d.className = 'mb' + (e.dis ? ' dis' : '') + (e.cls ? ' ' + e.cls : ''); d.disabled = !!e.dis;
    d.innerHTML = `<kbd>${i + 1}</kbd><span class="l">${e.label}</span><span class="s">${e.sub || ''}</span>`; d.onclick = () => e.fn(); d.onmouseenter = () => { $('#tip').textContent = e.tip || ''; }; box.appendChild(d);
  });
  if (back) { const d = document.createElement('button'); d.className = 'mb back'; d.innerHTML = '<kbd>Esc</kbd><span class="l">Back</span>'; d.onclick = back; box.appendChild(d); }
}
function clearMenu(msg = '') { menuState = null; view.setTargets([], null); view.targetHint = null; $('#menu').innerHTML = ''; $('#mtitle').textContent = msg; $('#tip').textContent = ''; }
function pickTarget(prompt, cands, onPick, onBack, element = null, labelFn = null) {
  view.targetHint = element; const fld = cands.filter((u) => view.actors.has(u));
  const handler = (u) => { view.setTargets([], null); view.targetHint = null; onPick(u); }; view.setTargets(fld, handler);
  menu(prompt, cands.map((u) => { const e = element && !u.is_player ? effectiveness(element, u.element) : 1; return { label: `${dot(u.element)} ${esc(u.name)}`, sub: labelFn ? labelFn(u) : `${u.hp}/${u.max_hp}${e > 1 ? ' ▲' : e < 1 ? ' ▼' : ''}`, fn: () => handler(u), cls: e > 1 ? 'strong' : '' }; }), () => { view.setTargets([], null); view.targetHint = null; onBack(); }, 'Click a glowing target in the arena or pick from the list.');
}
async function advance() {
  clearMenu('…');
  for (let guard = 0; guard < 400; guard++) {
    await flush(); refreshHud();
    if (b.state === 'final_warning') return showFinal();
    if (b.state === 'over') return finishBattle();
    const a = b.nextActor(); await flush();
    if (!a) continue;
    view.setActive(a); refreshHud();
    if (a.is_hero) return showHero(); if (a.is_player) return showUnit(a);
    await view.wait(0.35); b.enemyTurn(a);
  }
}
function showUnit(a) {
  view.setTargets([], null);
  menu(`${dot(a.element)} <b>${esc(a.name)}</b>'s turn`, a.skills.map((sid) => {
    const s = DATA.skills[sid], used = s.once_per_battle && b.once_used[a.uid + ':' + sid], cost = s.mp || 0, tt = s.target || 'enemy', el = s.element || (sid === 'basic_attack' ? '' : a.element);
    return { label: `${s.element ? dot(s.element) : ''}${esc(s.name)}`, sub: `${s.power ? 'Pow ' + s.power : ''} ${cost ? '· MP ' + cost : ''} ${tt === 'all_enemies' || tt === 'all_allies' ? '· ALL' : ''}`, tip: s.desc, dis: a.mp < cost || used, fn: () => skillChosen(a, sid, tt, el) };
  }).concat([{ label: 'Skip turn', sub: 'wait', tip: 'Do nothing this turn.', fn: () => act(() => b.skipTurn(a)) }]), null, 'Pick a skill. ▲ marks a super-effective target.');
  if (auto) setTimeout(autoAct, 350);
}
function skillChosen(a, sid, tt, el) {
  const s = DATA.skills[sid]; if (tt === 'all_enemies' || tt === 'all_allies') return act(() => b.useSkill(a, sid, null));
  const cands = tt === 'enemy' ? b.opponentsOf(a) : tt === 'ally' ? b.alliesOf(a) : b.downedFielded();
  pickTarget(`${esc(s.name)}: choose a target`, cands, (t) => act(() => b.useSkill(a, sid, t)), () => showUnit(a), (s.effect || 'damage') === 'damage' ? el || null : null);
}
async function act(fn) { clearMenu('…'); fn(); await advance(); }
function showHero() {
  const it = (id) => b.inventory[id] || 0, thr = Object.values(DATA.items).filter((i) => i.kind === 'throwable'), charms = Object.values(DATA.items).filter((i) => i.kind === 'tame');
  const canTameAny = b.wild && !b.trainer && b.opponentsOf(b.hero).some((t) => b.canTame(t));
  menu('<b>Hero</b>: choose an action', [
    { label: 'Tame', sub: b.wild ? `${C.TAME_COST} SP + charm` : 'wild only', dis: !canTameAny || b.sp < C.TAME_COST || !charms.some((c) => it(c.id) > 0), fn: heroTame, tip: 'Throw a Taming Charm at a wild monster. The lower its HP, the better the odds.', cls: canTameAny ? 'strong' : '' },
    { label: 'Item', sub: 'potion · tonic · revive', fn: heroItems, tip: 'Use a consumable on any monster, including the reserve.' },
    { label: 'Throw', sub: 'flask / bomb', dis: !thr.some((i) => it(i.id) > 0), fn: heroThrow, tip: 'Applies a status with no direct damage.' },
    { label: 'Snare Trap', sub: `${C.SNARE_COST} SP + trap`, dis: b.trap_set || b.sp < C.SNARE_COST || it('snare_trap') <= 0, fn: () => act(() => b.setTrap()), tip: 'The next enemy to act is stunned.' },
    { label: 'Battle Cry', sub: `${C.BATTLE_CRY_COST} SP`, dis: b.sp < C.BATTLE_CRY_COST, fn: () => act(() => b.battleCry()), tip: 'The whole team gets Bless (+15% damage, small heal).' },
    { label: 'Command', sub: `${C.COMMAND_COST} SP`, dis: b.sp < C.COMMAND_COST, fn: heroCommand, tip: 'Focus: next hit +50%. Guard: half damage this round.' },
    { label: 'Summon swap', sub: `${C.SUMMON_COST} SP`, dis: b.sp < C.SUMMON_COST || !b.aliveBench().length, fn: heroSummon, tip: 'Swap a reserve monster in. It acts next round.' },
    { label: 'Flee', sub: b.can_flee ? '60%' : 'no escape', dis: !b.can_flee, fn: () => act(() => b.flee()), tip: 'Never works in boss or trainer fights.' },
    { label: 'Pass', sub: `+${C.HERO_PASS_SP} SP`, fn: () => act(() => b.heroPass()), tip: 'Skip the hero turn and gather summon points.' },
  ], null, 'Hero actions cost SP or items.');
  if (auto) setTimeout(autoAct, 350);
}
function heroTame() {
  const charms = Object.values(DATA.items).filter((i) => i.kind === 'tame');
  menu('Tame: pick a charm', charms.map((c) => ({ label: c.name, sub: `×${b.inventory[c.id] || 0}`, tip: c.desc, dis: (b.inventory[c.id] || 0) <= 0, fn: () => pickTarget(`${c.name}: choose a wild monster`, b.opponentsOf(b.hero).filter((t) => b.canTame(t)), (t) => act(() => b.tame(c.id, t)), heroTame, null, (u) => `${u.hp}/${u.max_hp} HP · ${Math.round(tameChance(u, c.mult, b.tamerLevel) * 100)}% catch`) })), showHero, 'Odds are shown per target. Weaken it first!');
}
function heroItems() { menu('Item', ['potion', 'mp_tonic', 'revive'].map((id) => ({ label: DATA.items[id].name, sub: `×${b.inventory[id] || 0}`, tip: DATA.items[id].desc, dis: (b.inventory[id] || 0) <= 0, fn: () => itemTarget(id) })), showHero); }
function itemTarget(id) {
  const all = [...b.party, ...b.bench].filter((u) => (id === 'revive' ? u.downed && !u.lost : u.active)); if (!all.length) return;
  pickTarget(`${DATA.items[id].name}: choose a monster`, all, (t) => act(() => b.useItem(id, t)), heroItems, null, (u) => `${u.hp}/${u.max_hp} HP · ${u.mp}/${u.max_mp} MP${b.bench.includes(u) ? ' · reserve' : ''}`);
}
function heroThrow() {
  const thr = Object.values(DATA.items).filter((i) => i.kind === 'throwable');
  menu('Throw', thr.map((i) => ({ label: `${dot(i.element)}${i.name}`, sub: `×${b.inventory[i.id] || 0}`, tip: i.desc, dis: (b.inventory[i.id] || 0) <= 0, fn: () => (i.target === 'all_enemies' ? act(() => b.throwItem(i.id, null)) : pickTarget(`${i.name}: choose an enemy`, b.opponentsOf(b.hero), (t) => act(() => b.throwItem(i.id, t)), heroThrow)) })), showHero);
}
function heroCommand() { menu('Command', [['focus', 'Focus', 'Next attack hits harder'], ['guard', 'Guard', 'Half damage this round']].map(([k, n, d]) => ({ label: n, sub: `${C.COMMAND_COST} SP`, tip: d, fn: () => pickTarget(`${n}: choose a monster`, b.party.filter((u) => u.active), (t) => act(() => b.command(k, t)), heroCommand) })), showHero); }
function heroSummon() {
  menu('Summon: who comes in?', b.aliveBench().map((u) => ({ label: `${dot(u.element)}${esc(u.name)}`, sub: `Lv${u.level} · ${u.hp}/${u.max_hp}`, fn: () => { if (b.party.length < C.MAX_ACTIVE) act(() => b.summon(u, null)); else pickTarget('Replace which monster?', [...b.party], (o) => act(() => b.summon(u, o)), heroSummon); } })), showHero);
}
function showFinal() {
  const rv = b.inventory.revive || 0;
  menu('<b class="bad">FINAL WARNING</b>: these monsters are lost (slimes shrink) unless revived', [...b.unitsAtRisk().map((u) => ({ label: `Revive ${esc(u.name)}`, sub: `Charm ×${rv}`, dis: rv <= 0, fn: () => act(() => b.useItem('revive', u)) })), { label: 'Continue', fn: () => act(() => b.finalize()) }], null, 'Items only. Revival skills cannot be used after the battle ends.');
}
function autoAct() {
  if (!menuState || !b || b.state !== 'running') return; const a = view.activeUnit; if (!a) return;
  if (a.is_hero) {
    const live = b.party.filter((u) => u.active).length, inc = b.aliveBench()[0];
    if (inc && live < C.MAX_ACTIVE && b.sp >= C.SUMMON_COST) { if (b.party.length < C.MAX_ACTIVE) return act(() => b.summon(inc, null)); const out = b.party.find((u) => u.downed); if (out) return act(() => b.summon(inc, out)); }
    const dn = b.downedAny()[0]; if (dn && (b.inventory.revive || 0) > 0) return act(() => b.useItem('revive', dn));
    const tgt = b.opponentsOf(b.hero).find((t) => b.canTame(t) && t.hp / t.max_hp < 0.35); const charm = ['tame_3', 'tame_2', 'tame_1'].find((c) => (b.inventory[c] || 0) > 0);
    if (tgt && charm && b.sp >= C.TAME_COST) return act(() => b.tame(charm, tgt));
    return act(() => b.heroPass());
  }
  const hurt = b.party.filter((u) => u.active && u.hp < u.max_hp * 0.45).sort((x, y) => x.hp / x.max_hp - y.hp / y.max_hp)[0];
  const heal = hurt && a.skills.find((s) => DATA.skills[s].effect === 'heal' && a.mp >= DATA.skills[s].mp); if (heal) return act(() => b.useSkill(a, heal, hurt));
  const foes = b.opponentsOf(a), opts = a.skills.filter((s) => (DATA.skills[s].effect || 'damage') === 'damage' && a.mp >= DATA.skills[s].mp); let best = null, bs = -1, bt = null;
  for (const s of opts) for (const t of foes) { const k = DATA.skills[s], sc = (k.power || 40) * effectiveness(k.element || a.element, t.element) * (k.target === 'all_enemies' ? foes.length * 0.8 : 1) - (k.mp || 0) * 0.3 - (b.wild && b.canTame(t) && t.hp / t.max_hp < 0.4 ? 30 : 0); if (sc > bs) { bs = sc; best = s; bt = t; } }
  if (best) act(() => b.useSkill(a, best, bt)); else act(() => b.useSkill(a, 'basic_attack', foes[0]));
}

// ---------- title, intro, starter ----------
function show(id) { for (const s of document.querySelectorAll('.screen')) if (s.id !== 'hud') s.classList.toggle('on', s.id === id); }
function refreshWorldHud() {
  const z = zoneAt(world.hero.tx, world.hero.tz); $('#zone').textContent = z.name;
  $('#winfo').innerHTML = `${esc(G.name)} · Tamer Lv ${tamerLevel()} · <b>${G.gold}</b> Gold`;
  $('#wteam').innerHTML = liveTeam().slice(0, 5).map((u) => `<div class="wt">${dot(u.element)}<span>${esc(u.name.split(' ')[0])} <small>Lv${u.level}</small></span>${bar(u.hp, u.max_hp)}</div>`).join('');
}
setInterval(() => { if (mode === 'world' && G) refreshWorldHud(); }, 400);
setInterval(() => { document.body.dataset.mode = mode; document.body.classList.toggle('ui-open', !!dlg || $('#modal').classList.contains('on') || $('#title').classList.contains('on') || $('#starter').classList.contains('on')); }, 120);
// touch controls
for (const bt of document.querySelectorAll('#dpad button')) {
  const d = bt.dataset.d, on = (e) => { e.preventDefault(); try { bt.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } if (!held.includes(d)) held.push(d); syncDir(); }, off = (e) => { e.preventDefault(); const i = held.indexOf(d); if (i >= 0) held.splice(i, 1); syncDir(); };
  bt.addEventListener('pointerdown', on); bt.addEventListener('pointerup', off); bt.addEventListener('pointercancel', off); bt.addEventListener('lostpointercapture', off);
}
$('#tA').addEventListener('pointerdown', (e) => { e.preventDefault(); interact(); });
$('#tM').addEventListener('pointerdown', (e) => { e.preventDefault(); openMenu(); });
$('#tR').addEventListener('pointerdown', (e) => { e.preventDefault(); world.input.run = !world.input.run; $('#tR').classList.toggle('on', world.input.run); });
$('#spd').onclick = () => { view.speed = view.speed === 1 ? 2.2 : 1; $('#spd').textContent = view.speed > 1 ? 'Speed ×2 (F)' : 'Speed ×1 (F)'; };
$('#auto').onclick = () => { auto = !auto; $('#auto').textContent = auto ? 'Auto ON (A)' : 'Auto off (A)'; if (auto && menuState && b) autoAct(); };
async function beginNew() {
  const name = ($('#pname').value || 'Hero').trim().slice(0, 14), diff = $('#diff').value; newGame(name, diff); show('none');
  mode = 'intro'; $('#whud').style.display = 'none';
  await say(['Welcome to the land of Verdance.', 'Long ago, tamers and monsters lived in balance. But the elemental crystals are failing, and corrupted tamers are twisting wild monsters into something dark.', `${name}, you have inherited a ruined monster farm in Hearthfarm. It is a small place, but it is the first step.`], 'Elder Maro');
  await say('A tamer never fights alone. You do not fight at all: you command monsters. Pick your first partner, a slime!', 'Elder Maro');
  show('starter'); buildStarter();
}
function buildStarter() {
  const slimes = Object.values(DATA.creatures).filter((c) => c.tier === 1 && c.line === 'slime');
  $('#slimes').innerHTML = slimes.map((c) => { const e = DATA.elements.find((x) => x.id === c.element), mu = DATA.matchups[c.element]; return `<button class="sc" data-id="${c.id}" style="--c:${hex(ELCOL[c.element])}"><div class="blob"></div><b>${c.name}</b><small>${e.name} · ${e.role}</small><span>${esc(e.mechanic)}</span><span class="mu">Strong vs ${mu.strong_vs.map((x) => elName(x)).join(', ')}</span></button>`; }).join('');
  $('#slimes').onclick = async (ev) => {
    const t = ev.target.closest('.sc'); if (!t) return; const id = t.dataset.id, c = creature(id); show('none');
    const i = await choose(`Take ${c.name}, a ${elName(c.element)} slime?`, ['Yes!', 'Let me choose again'], 'Elder Maro'); if (i === 1) { show('starter'); return; }
    G.starter = id; const u = Unit.make(id, 5, true); G.team.push(u); markSeen(id, true); startAdventure(true);
  };
}
async function startAdventure(fresh) {
  show('none'); mode = 'world'; view.mode = 'world'; view.layer.style.display = 'none'; $('#whud').style.display = 'block'; locks = 0; world.locked = false; refreshLead(); refreshWorldHud();
  if (fresh) { world.teleport(START.x, START.z, 'e'); lock(); mode = 'world'; await say([`${G.team[0].name} joins you!`, 'Take these supplies: 5 Taming Charms, 5 Potions and a Revive Charm. And 250 Gold to start.', 'Your monster follows you wherever you go. Tall grass hides wild monsters: weaken them, then tame them. Press Esc for the menu.'], 'Elder Maro'); unlock(); }
}

// ---------- input ----------
const DIRMAP = { ArrowUp: 'n', w: 'n', W: 'n', ArrowDown: 's', s: 's', S: 's', ArrowLeft: 'w', a: 'w', A: 'w', ArrowRight: 'e', d: 'e', D: 'e' };
const held = [];
function syncDir() { world.input.dir = held.length ? held[held.length - 1] : null; }
addEventListener('keydown', (e) => {
  if (e.key === 'm') { muted = !muted; return; }
  if (e.key === 'Shift') world.input.run = true;
  if (dlg) { if (dlg.choose) { const n = parseInt(e.key, 10); if (n >= 1 && n <= dlg.n) { e.preventDefault(); dlg.choose(n - 1); } } else if (e.key === ' ' || e.key === 'Enter' || e.key === 'e' || e.key === 'E') { e.preventDefault(); dlg.advance(); } return; }
  if ($('#modal').classList.contains('on')) { if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); const m = $('#modal'); if (m._close && m.querySelector('#cl')) closePanel(); } return; }
  if (mode === 'world') {
    if (DIRMAP[e.key]) { e.preventDefault(); const d = DIRMAP[e.key]; if (!held.includes(d)) held.push(d); syncDir(); }
    else if (e.key === ' ' || e.key === 'Enter' || e.key === 'e' || e.key === 'E') { e.preventDefault(); interact(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); openMenu(); }
    return;
  }
  if (mode === 'battle') {
    if (e.key === 'f') { view.speed = view.speed === 1 ? 2.2 : 1; $('#spd').textContent = view.speed > 1 ? 'Speed ×2 (F)' : 'Speed ×1 (F)'; return; }
    if (e.key === 'a') { auto = !auto; $('#auto').textContent = auto ? 'Auto ON (A)' : 'Auto off (A)'; if (auto && menuState && b) autoAct(); return; }
    if (!menuState) return; if (e.key === 'Escape' && menuState.back) menuState.back();
    const n = parseInt(e.key, 10); if (n >= 1 && menuState.entries[n - 1] && !menuState.entries[n - 1].dis) menuState.entries[n - 1].fn();
  }
});
addEventListener('keyup', (e) => { if (e.key === 'Shift') world.input.run = false; const d = DIRMAP[e.key]; if (d) { const i = held.indexOf(d); if (i >= 0) held.splice(i, 1); syncDir(); } });
addEventListener('blur', () => { held.length = 0; syncDir(); });

$('#newgame').onclick = beginNew;
$('#cont').onclick = () => { if (load()) { startAdventure(false); } else toast('No save found.'); };
$('#cont').style.display = hasSave() ? 'inline-block' : 'none';
show('title'); mode = 'title';
window.__game = { wildEncounter, blackout, save, load, trainerChallenge, alphaBattle, enterTower, enterInn, enterShop, openMenu, teamPanel, bagPanel, logPanel, boxPanel, get G() { return G; }, get battle() { return b; }, get mode() { return mode; }, world, view, setAuto(v) { auto = v; }, say, G_: () => G };
