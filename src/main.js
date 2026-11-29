// Adventure flow: title, starter pick, overworld, dialogue, battles, taming, town services, save/load.
import { DATA } from './data.js';
import { Unit, Battle, C, effectiveness, statusLabel, xpNeeded, tameChance, tamerXpNeeded } from './engine.js';
import { View, ELCOL } from './view3d.js';
import { World, NPC_DEFS, START, zoneAt, pickWild } from './world.js';
import { faceSrc, sprSrc, elIcon } from './gfx.js';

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
const dot = (el) => `<img class="ei" src="${elIcon(el, 20)}" width="16" height="16" alt="">`;
const allSpecies = () => Object.values(DATA.creatures).filter((c) => c.tier === 1);
const thumb = (key) => `<img class="sprthumb" src="${sprSrc(key)}" alt="">`;
let storyCtl = null, selLook = 'male';

// ---------- game state ----------
function newGame(name, diff, look) {
  G = { name: name || 'Hero', diff, look: look || 'male', team: [], box: [], inv: { potion: 5, mp_tonic: 2, revive: 1, tame_1: 5 }, gold: 250, essence: 3, prisms: 2, tamerXp: 0, farm: newFarm(), flags: { introDone: false, defeated: {}, boss: false, hints: {}, slot3: false, chain: { done: {} }, gathered: {}, outposts: {}, freed: {}, towerStage: 0, towerDone: false }, seen: [], tamed: [], steps: 0, grassCd: 3, repel: 0 };
  world.setLook(G.look); view.setHeroLook(G.look);
}
function migrate() {
  G.look = G.look || 'male'; G.repel = G.repel || 0; const f = G.flags; f.chain = f.chain || { done: {} }; f.gathered = f.gathered || {}; f.outposts = f.outposts || {}; f.freed = f.freed || {}; f.towerStage = f.towerStage || 0;
  if (f.boss && !f.towerDone) { f.towerDone = true; f.towerStage = 4; }
  for (const u of [...G.team, ...G.box]) if (!DATA.creatures[u.creature_id]) u.creature_id = 'fire_slime';
  G.farm = migrateFarm(G.farm || newFarm()); if (f.introDone === undefined) f.introDone = true;
}
function tamerLevel() { let l = 1, xp = G.tamerXp; while (xp >= tamerXpNeeded(l) && l < 50) { xp -= tamerXpNeeded(l); l++; } return l; }
function teamSlots() { return 2 + (G.flags.slot3 ? 1 : 0) + (tamerLevel() >= 10 ? 1 : 0) + (tamerLevel() >= 30 ? 1 : 0); }
function gainTamerXp(n) { const before = tamerLevel(); G.tamerXp += n; return tamerLevel() > before ? tamerLevel() : 0; }
const liveTeam = () => G.team.filter((u) => !u.lost);
function markSeen(id, tamed) { if (!G.seen.includes(id)) G.seen.push(id); if (tamed && !G.tamed.includes(id)) G.tamed.push(id); }
function save() { try { localStorage.setItem('summon3d_save', JSON.stringify({ ...G, team: G.team.map((u) => u.toJSON()), box: G.box.map((u) => u.toJSON()), map: world.map, pos: { x: world.hero.tx, z: world.hero.tz, dir: world.hero.dir } })); return true; } catch (e) { return false; } }
function hasSave() { try { return !!localStorage.getItem('summon3d_save'); } catch (e) { return false; } }
function load() {
  try {
    const j = JSON.parse(localStorage.getItem('summon3d_save')); G = { ...j, team: j.team.map(Unit.fromJSON), box: j.box.map(Unit.fromJSON) };
    migrate(); world.setLook(G.look); view.setHeroLook(G.look);
    for (const id in G.flags.defeated) world.removeNpc(id); for (const id in G.flags.gathered) world.removeNpc(id); if (G.flags.towerDone) world.setCrystal('clean'); if (G.flags.freed.first_town) world.clearCamp();
    const oldTown = !j.map && j.pos.x < 19;   // a save from before the town and farm were separate maps
    if (oldTown) world.setMap('town', INN_FRONT.x, INN_FRONT.z, 's'); else world.setMap(j.map || 'over', j.pos.x, j.pos.z, j.pos.dir);
    if (G.flags.introDone) world.removeNpc('mayor_farm'); farmView(); return true;
  } catch (e) { return false; }
}

// ---------- dialogue ----------
let dlg = null;
function dlgEl() { return $('#dlg'); }
function say(text, who = '', face = '') {
  if (!face && G && who && who === G.name) face = faceSrc(G.look);
  return new Promise((resolve) => {
    const lines = Array.isArray(text) ? text : [text]; let i = 0, timer = null; lock();
    const el = dlgEl(); el.className = 'on'; el.innerHTML = `${face ? `<img class="face" src="${face}" alt="">` : ''}<div class="body"><div class="who"></div><div class="txt"></div><div class="more">▼</div></div>`;
    const txt = el.querySelector('.txt'); el.querySelector('.who').textContent = who; el.querySelector('.who').style.display = who ? 'block' : 'none';
    const start = () => { let n = 0; const s = lines[i]; txt.textContent = ''; dlg.typing = true; clearInterval(timer); timer = setInterval(() => { n += 2; txt.textContent = s.slice(0, n); if (n >= s.length) { clearInterval(timer); dlg.typing = false; } }, 22); };
    dlg = { typing: false, advance() { if (dlg.typing) { clearInterval(timer); txt.textContent = lines[i]; dlg.typing = false; return; } if (i < lines.length - 1) { i++; start(); return; } clearInterval(timer); el.className = ''; dlg = null; unlock(); resolve(); } };
    start(); el.onclick = () => dlg && dlg.advance();
  });
}
function choose(text, options, who = '', face = '') {
  if (!face && G && who && who === G.name) face = faceSrc(G.look);
  return new Promise((resolve) => {
    lock(); const el = dlgEl(); el.className = 'on';
    el.innerHTML = `${face ? `<img class="face" src="${face}" alt="">` : ''}<div class="body"><div class="who" style="display:${who ? 'inline-block' : 'none'}">${esc(who)}</div><div class="txt">${esc(text)}</div><div class="opts">${options.map((o, i) => `<button data-i="${i}"><kbd>${i + 1}</kbd> ${esc(o)}</button>`).join('')}</div></div>`; el.onclick = null;
    const done = (i) => { el.className = ''; dlg = null; unlock(); resolve(i); };
    dlg = { choose: done, n: options.length, typing: false, advance() {} };
    el.querySelectorAll('button').forEach((bt) => (bt.onclick = (ev) => { ev.stopPropagation(); done(+bt.dataset.i); }));
  });
}
let toastT = null;
function toast(text, ms = 3200) { const t = $('#toast'); t.textContent = text; t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => (t.className = ''), ms); }
function story(pages, title = '', art = '') {
  return new Promise((resolve) => {
    let i = 0; const el = $('#story'); lock(); el.className = 'on';
    const draw = () => { el.innerHTML = `<button class="skip">Skip ▶▶</button><div class="pg">${title ? `<div class="ttl">${esc(title)}</div>` : ''}${art ? `<img class="art" src="${art}" alt="">` : ''}<div class="tx">${esc(pages[i])}</div><div class="nx">${i + 1} / ${pages.length} · click or press Space</div></div>`; el.querySelector('.skip').onclick = (e) => { e.stopPropagation(); done(); }; };
    const done = () => { el.className = ''; el.innerHTML = ''; storyCtl = null; unlock(); resolve(); };
    storyCtl = { advance() { if (++i >= pages.length) done(); else draw(); }, skip: done }; el.onclick = () => storyCtl && storyCtl.advance(); draw();
  });
}
function hintCard(id) { if (!G || G.flags.hints['h_' + id]) return; const h = DATA.story.hints.find((x) => x.id === id); if (!h) return; G.flags.hints['h_' + id] = true; toast(`${h.title}: ${h.text}`, 7000); }
function hintOnce(key, text) { if (G.flags.hints[key]) return Promise.resolve(); G.flags.hints[key] = true; return say(text, 'Hint'); }

// ---------- panels ----------
function panel(html, onClose) { lock(); const m = $('#modal'); m.className = 'on'; m.innerHTML = `<div class="card wide">${html}</div>`; m.onclick = null; m._close = () => { m.className = ''; m.innerHTML = ''; m._close = null; unlock(); if (onClose) onClose(); }; return m; }
const closePanel = () => { const m = $('#modal'); if (m._close) m._close(); };
const bar = (v, m, cls = 'hp') => `<div class="bar"><span class="${cls}" style="width:${Math.max(0, Math.min(100, (v / Math.max(1, m)) * 100))}%"></span></div>`;
function unitCard(u, extra = '') {
  const sk = u.skills.filter((s) => s !== 'basic_attack').map((s) => DATA.skills[s].name).join(' · ');
  return `<div class="uc">${thumb(u.spriteId)}${dot(u.element)}<b>${esc(u.name)}</b> <small>Lv${u.level} ${elName(u.element)} ${u.line}${u.shrink_stacks ? ` · shrunk ×${u.shrink_stacks}` : ''}${u.lost ? ' · LOST' : ''}</small>${bar(u.hp, u.max_hp)}<div class="nums">HP ${u.hp}/${u.max_hp} · MP ${u.mp}/${u.max_mp} · XP ${u.level >= 50 ? 'MAX' : u.xp + '/' + xpNeeded(u.level)}</div><div class="nums">${esc(sk)}</div>${extra}</div>`;
}
function openMenu() {
  if (mode !== 'world' || locks > 0) return;
  const m = panel(`<h2>Menu</h2><div class="mini">${esc(G.name)} · Tamer Lv ${tamerLevel()} · ${G.gold} Gold · Team slots ${liveTeam().length}/${teamSlots()}</div><div class="row col">
    <button data-m="team">Team</button><button data-m="bag">Bag</button><button data-m="journal">Journal</button><button data-m="log">Monster Log</button><button data-m="save">Save game</button><button data-m="help">Controls</button><button data-m="x">Close</button></div>`);
  m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; const k = t.dataset.m; closePanel(); if (k === 'team') setTimeout(teamPanel, 0); else if (k === 'bag') setTimeout(bagPanel, 0); else if (k === 'log') setTimeout(logPanel, 0); else if (k === 'journal') setTimeout(journalPanel, 0); else if (k === 'save') { toast(save() ? 'Game saved.' : 'Could not save (storage blocked).'); } else if (k === 'help') setTimeout(helpPanel, 0); };
}
function helpPanel() { const m = panel(`<h2>Controls</h2><p>Arrow keys / WASD: move (hold Shift to run). On a tablet use the on-screen pad.<br>Space / Enter / E: talk, read signs, pick herbs<br>Esc / Tab: menu (Journal shows your quest steps)<br>M: mute · F: battle speed · A: auto-play a battle</p><p>Step into tall grass to meet wild monsters. In battle, weaken one, then use <b>Hero → Tame</b> with a Taming Charm (3 SP). Corrupted guardians can be <b>Cleansed</b> once they are below 30% HP.</p><div class="row"><button id="cl">Back</button></div>`); m.querySelector('#cl').onclick = closePanel; }
function teamPanel() {
  const render = () => {
    const m = panel(`<h2>Team <small>(${liveTeam().length}/${teamSlots()} slots · first 3 fight, the rest wait in reserve)</small></h2><div class="grid2">${G.team.map((u, i) => unitCard(u, i > 0 && !u.lost ? `<button data-up="${i}">Move up</button>` : '')).join('')}</div><div class="row"><button id="cl">Back</button></div>`);
    m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.id === 'cl') return closePanel(); const i = +t.dataset.up; [G.team[i - 1], G.team[i]] = [G.team[i], G.team[i - 1]]; closePanel(); refreshLead(); render(); };
  }; render();
}
function bagPanel() {
  const draw = () => {
    const items = Object.keys(G.inv).filter((k) => G.inv[k] > 0);
    const m = panel(`<h2>Bag <small>${G.gold} Gold · ${G.essence} Essence · ${G.prisms} Prisms</small></h2><div class="list">${items.map((k) => `<div class="li"><b>${DATA.items[k].name}</b> ×${G.inv[k]}<small>${esc(DATA.items[k].desc)}</small>${k === 'potion' || k === 'mp_tonic' || k === 'repel' ? `<button data-use="${k}">Use</button>` : ''}</div>`).join('') || '<p>Empty.</p>'}</div><div class="row"><button id="cl">Back</button></div>`);
    m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.id === 'cl') return closePanel(); const k = t.dataset.use; closePanel(); if (k === 'repel') { G.inv.repel--; G.repel = 60; ui.beep(520, 0.1); toast('Repel Charm: wild monsters stay away for 60 steps.'); return setTimeout(bagPanel, 0); } pickMonster(`Use ${DATA.items[k].name} on…`, liveTeam(), (u) => { if (k === 'potion') u.hp = Math.min(u.max_hp, u.hp + 60); else u.mp = Math.min(u.max_mp, u.mp + 20); G.inv[k]--; ui.beep(520, 0.1); }, bagPanel); };
  }; draw();
}
function pickMonster(title, list, fn, back) {
  const m = panel(`<h2>${esc(title)}</h2><div class="grid2">${list.map((u, i) => unitCard(u, `<button data-p="${i}">Choose</button>`)).join('')}</div><div class="row"><button id="cl">Back</button></div>`);
  m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; closePanel(); if (t.id === 'cl') return back && back(); fn(list[+t.dataset.p]); back && back(); };
}
function logPanel() {
  const sp = allSpecies(), tamed = G.tamed.length;
  const m = panel(`<h2>Monster Log <small>seen ${G.seen.length}/${sp.length} · tamed ${tamed}</small></h2><div class="grid3">${sp.map((c) => `<div class="uc ${G.seen.includes(c.id) ? '' : 'dim'}">${G.seen.includes(c.id) ? `${thumb(c.sprite || c.id)}${dot(c.element)}<b>${esc(c.name)}</b><small>${elName(c.element)} ${c.line}</small><div class="nums">${G.tamed.includes(c.id) ? '✔ tamed' : 'seen'}</div>` : '<b>???</b>'}</div>`).join('')}</div><div class="row"><button id="cl">Back</button></div>`);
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

// ---------- quests (chain 1: Open the Moss Tower) ----------
const CH = DATA.story.chain1, ITEM_MAP = { hp_potion_1: 'potion', repel_1: 'repel', mp_potion_1: 'mp_tonic' };
// told lines for area 1 are this prototype's own wording (the design's chain 1 has none yet)
const TOLD = {
  wren: 'Wren rubs her wrist and grins. "You fight like someone who has had to. Mind the road east: the Order\'s grunts hold it now, in those grey-green sashes."',
  supplies: 'The Alchemist counts out the potions without looking up. "Prices are up. The Order\'s tax. Briarhold pays it twice."',
  patrol_a: 'The grunt drops his badge of rope and thorn. He does not look angry. He looks relieved to stop.',
  patrol_b: 'The second grunt says the Order promised him a way to stop being afraid. He says it like a line he was given.',
  herbs: 'The herbs smell faintly wrong, sweet where they should be sharp. Something in this soil has been fed.',
  scouts: 'Brack and Skell were told to hold the road until someone better arrived. They have just met that someone.',
  camp: 'The camp banner comes down. Below on the road, Briarhold\'s gate guards lower their halberds, and a bell nobody dared to ring begins to hum.',
  charm: 'The charm hums against your belt. Wild monsters will keep their distance, but the tower\'s own will not.',
  captain: 'Ashgrave lowers her blade. "You are not the first to climb," she says. "You are the first the Moss King has not yet noticed." She steps away from the door.',
};
const itemKey = (k) => ITEM_MAP[k] || k;
function goalMet(g) {
  if (g.type === 'beat') return g.refs.every((r) => G.flags.defeated[r]);
  if (g.type === 'have') return (G.inv[itemKey(g.item)] || 0) >= g.n;
  if (g.type === 'gathered') return Object.keys(G.flags.gathered).length >= g.n;
  if (g.type === 'outpost') return !!G.flags.outposts[g.id];
  if (g.type === 'freed') return !!G.flags.freed[g.town];
  return false;
}
const stepAvail = (st) => st.needs.every((n) => G.flags.chain.done[n]);
let questBusy = false;
async function questTick(silent = false) {
  if (!G || questBusy) return; questBusy = true;
  try {
    for (let again = true; again;) {
      again = false;
      for (const st of CH.steps) {
        if (G.flags.chain.done[st.id] || !stepAvail(st) || !goalMet(st.goal)) continue;
        G.flags.chain.done[st.id] = true; again = true;
        if (!silent) { G.gold += st.gold; ui.beep(700, 0.15); toast(`Quest step done: ${st.title} (+${st.gold} Gold)`, 3800); if (TOLD[st.id] && mode === 'world') await say(TOLD[st.id]); }
      }
    }
  } finally { questBusy = false; refreshQuest(); }
}
function currentSteps() { return CH.steps.filter((st) => !G.flags.chain.done[st.id] && stepAvail(st)); }
function refreshQuest() {
  const el = $('#quest'); if (!G || !el) return; const cur = currentSteps();
  if (cur.length) el.innerHTML = `<b>${esc(cur[0].title)}</b>${esc(cur[0].text)}${cur.length > 1 ? `<br><small>+${cur.length - 1} more in the Journal</small>` : ''}`;
  else if (!G.flags.towerDone) el.innerHTML = `<b>Climb the Moss Tower</b>Guardian ${Math.min(4, G.flags.towerStage + 1)} of 4 waits inside.`;
  else el.innerHTML = '<b>The Moss Tower is quiet</b>Keep exploring and taming.';
}
function journalPanel() {
  const rows = CH.steps.map((st) => { const d = G.flags.chain.done[st.id], av = stepAvail(st); return `<div class="st ${d ? 'done' : av ? '' : 'lock'}"><b>${esc(st.title)}</b> <small>${d ? 'done' : av ? `${esc(st.text)} · ${st.gold} Gold` : 'locked'}</small></div>`; }).join('');
  const m = panel(`<h2>Journal <small>${esc(CH.title)}</small></h2><div class="jrnl">${rows}<div class="st ${G.flags.towerDone ? 'done' : ''}"><b>Climb the Moss Tower</b> <small>Four guardians: ${DATA.story.towns[0].boss_names.map(esc).join(', ')}. Guardians cleared: ${G.flags.towerStage}/4</small></div></div><div class="row"><button id="cl">Back</button></div>`);
  m.querySelector('#cl').onclick = closePanel;
}
const FREE_PAGES = [
  "The Order's guards at the gate do not run, and they do not fight. They stand aside, because no one has told them what to do, and the townsfolk of Briarhold come out of their houses one at a time and look at the road, and then at you, and then at the road again. Nobody cheers. They have learned not to. The rope bridge over the creek has been down for a month, and nobody has dared to put it back up.",
  "Mayor Hale Penny has been hiding in the granary. She comes out with a ledger and not a speech: the names of eleven people who left with the Order when it paid, and four who did not come back from the briar camp. She reads them aloud. It takes a long time, and the square listens to the whole of it, and when she finishes she closes the ledger and says she does not know yet what to do about the eleven.",
  "An old woman presses a cutting of briar into your hands, wrapped in a wet cloth. Plant it where you sleep, she says. It will not stop anything. It will remind you. Briar is the thing the Order grafted its rot onto, and she says it grows back anyway, not the same, but alive. She says the Moss Tower will not be quiet until the Moss King is, and she does not say the rest of what she knows.",
  "The Provisioner reopens at dusk. The first customer buys nothing and stands in the doorway for an hour, looking at the shelves. Briarhold is free, and nobody has said so aloud, and no one will until the Moss Tower is quiet again.",
];
async function freeBriarhold() {
  G.flags.outposts.briar_camp = true; G.flags.freed.first_town = true; world.clearCamp(); await questTick();
  await story(FREE_PAGES, 'Briarhold is free!');
  // one-time gift: test values (design: Gold + item bundle, growing by town)
  G.gold += 200; G.inv.potion = Math.min(10, (G.inv.potion || 0) + 3); G.inv.repel = Math.min(10, (G.inv.repel || 0) + 1);
  await say(['Gift from Briarhold: 200 Gold, 3 Potions and a Repel Charm.', 'The Alchemist\'s prices have dropped back to normal.'], 'Mayor Hale Penny'); await questTick();
}

// ---------- towns ----------
async function enterInn() {
  hintCard('town_save'); await say('Welcome to the Briarhold Inn! Rest your monsters, or manage the Monster Box.', 'Innkeeper');
  for (;;) {
    const sc = shrinkCost(), i = await choose('What would you like?', ['Rest (free: HP and MP)', sc ? `Rest + restore shrunken slimes (${sc} Gold)` : 'Rest + restore shrunken slimes (nobody is shrunk)', 'Monster Box', 'Leave'], 'Innkeeper');
    if (i === 0) { healAll(); ui.beep(620, 0.2); await say('Your monsters are fully rested!', 'Innkeeper'); }
    else if (i === 1) { if (!sc) await say('Nobody needs that right now.', 'Innkeeper'); else if (G.gold < sc) await say('You can\'t afford that.', 'Innkeeper'); else { G.gold -= sc; healAll(true); ui.beep(620, 0.2); await say('All rested, and every slime is back to full size!', 'Innkeeper'); } }
    else if (i === 2) { await boxPanel(); }
    else break;
  }
  await say('Come back anytime!', 'Innkeeper');
}
function boxPanel() {
  return new Promise((resolve) => {
    const draw = () => {
      const m = panel(`<h2>Monster Box <small>(Team ${G.team.length}/${teamSlots()} · Box ${G.box.length}/60)</small></h2><div class="cols"><div><h3>Team</h3>${G.team.map((u, i) => unitCard(u, G.team.length > 1 && !u.lost ? `<button data-d="${i}">Send to Box</button>` : '')).join('')}</div><div><h3>Box</h3>${G.box.map((u, i) => unitCard(u, u.work ? `<small>Working: ${esc(siteName(u.work.site))} (${JOB_NAME[u.work.job]})</small>` : G.team.length < teamSlots() ? `<button data-w="${i}">Add to Team</button>` : '')).join('') || '<p>The Box is empty.</p>'}</div></div><div class="row"><button id="cl">Done</button></div>`);
      m.onclick = (e) => { const t = e.target.closest('button'); if (!t) return; if (t.id === 'cl') { closePanel(); refreshLead(); resolve(); return; } closePanel(); if (t.dataset.d !== undefined) { const mu = G.team.splice(+t.dataset.d, 1)[0]; restBox(mu); G.box.push(mu); } else G.team.push(G.box.splice(+t.dataset.w, 1)[0]); draw(); };
    }; draw();
  });
}
// ---------- overworld events ----------
world.hooks.onArrive = (x, z) => { if (mode === 'world') onArrive(x, z); };
async function onArrive(x, z) {
  const t = world.tile(x, z);
  if (t === 'D') { const door = world.doors[`${x},${z}`]; if (door) return enterService(door); }
  if (t === 'X') { const ex = world.exits[`${x},${z}`]; if (ex) return changeMap(ex); }
  if (t === 'w') return enterTower();
  for (const n of world.npcs) if (world.sees(n)) return trainerChallenge(n);
  if (t === 'g') {
    G.steps++; hintCard('road_grass');
    if (G.repel > 0) { G.repel--; if (G.repel === 0) toast('The Repel Charm wears off.'); return; }
    G.grassCd--; if (G.grassCd <= 0 && Math.random() < 0.15) { G.grassCd = 4; return wildEncounter(); }
  }
}
async function changeMap(ex) {
  lock(); try { await transition(); world.setMap(ex.to, ex.x, ex.z, ex.dir); refreshLead(); refreshWorldHud(); if (ex.to === 'farm') farmView(); clearTransition(); toast(ex.msg || ''); } finally { unlock(); }
}
async function interact() {
  if (mode !== 'world' || locks > 0 || world.hero.moving) return;
  const [fx, fz] = world.facingTile(), n = world.npcAt(fx, fz);
  if (!n && world.map === 'farm' && world.tile(fx, fz) === 'o') { const i = plotAt(fx, fz); if (i >= 0) { lock(); try { await plotPanel(i); } finally { unlock(); } } return; }
  if (!n) return;
  const face = { n: 's', s: 'n', e: 'w', w: 'e' }[world.hero.dir]; if (n.kind !== 'sign' && n.kind !== 'alpha') n.dir = face;
  lock(); try { await talk(n); } finally { unlock(); }
}
const LINES = {
  villager1: ['The Shardrot Order came to Briarhold with sashes the colour of mould. They call themselves the Rotbound, and they call what they do to slimes "mercy".'],
  villager2: ['Out on the farm road nothing is lost for good: a downed monster comes round again at the Inn. Inside the tower, that stops being true.', 'Keep a Revive Charm handy!'],
  kid: ['My slime follows me everywhere! Yours does too, right? Mine says the tall grass is loud at night.'],
  signW: ['WEST GATE: your farm. Plots, workshop and a bed. Build a little more of it each time you are in town.'],
  signE: ['EAST GATE: the farm road, the Briar Trail and the Moss Tower. Tall grass ahead. Travel in pairs.'],
  sign1: ['FARM ROAD: tall grass ahead. Rotbound patrols on the road, and a camp past the middle. Travel in pairs.'],
  sign2: ['BRIAR TRAIL: north. The narrow pass is held by the Order.'],
  sign3: ['THE MOSS TOWER: the crystal within has gone dim. The Briar camp lies to the south of this lane.'],
};
const PRE = {
  t0: ['You are the one who inherited that old farm? Show me your monster is worth the ground it stands on!'],
  r0: ['The Shardrot Order holds this road. Nothing personal. Turn around, or learn what rot does to a stubborn thing.'],
  r1: ['Nobody walks the north trail without the Order\'s say-so. And the Order did not say so.'],
  r2: ['Halt! The Briar camp is closed to strangers.'],
  r3: ['Not a step further. We hold this camp for the Order, and the Order does not like to be asked twice.'],
  r4: ['So you are the farmer who has been breaking my patrols. I am Agent Veil. I run this camp, and I would like to run you off it, kindly.'],
  r5: ['Captain Ashgrave. I hold the door of the Moss Tower for the Order. The Moss King wants no company, and neither do I.'],
};
const POST = {
  t0: ['Ha! All right. Not bad at all. Watch the road east: the Order came with grey sashes, and they do not ask twice.'],
  r0: ['Fine. Go. The Order will not thank me for this.'],
  r1: ['...You hit like someone with something to protect. Go on.'],
  r2: ['Tell the Agent we tried.'],
  r3: ['Brack was right. You are not like the others.'],
  r4: ['The Order will hear of this. It always does. The camp is yours.'],
  r5: ['The door is yours. Mind the roots. They do not forgive.'],
};
async function talk(n) {
  if (n.id === 'mayor' || n.id === 'mayor_farm') {
    const f = G.flags;
    if (f.towerDone) await say(['The tower is quiet. The windows are open in Briarhold for the first time in a season.', 'The coast road is open now, if you are going. Something in Tidehaven is wrong, and the letters have stopped.'], 'Mayor Hale Penny');
    else if (f.freed.first_town) await say(['Briarhold is free, and nobody has said so aloud yet. Not until the tower is quiet.', `The Moss Tower is on the ridge. Four guardians wait inside, and you have cleared ${f.towerStage}.`], 'Mayor Hale Penny');
    else await say(['The Order holds the farm road and the Briar camp, and a Captain sits at the tower door.', 'Open your Journal (Esc) for the next step. Buy potions at the Alchemist, and keep to the road when you are tired.'], 'Mayor Hale Penny');
    return questTick();
  }
  if (n.id === 'oldwoman') {
    if (G.flags.freed.first_town) await say(['Briar grows back, you know. Not the same, but alive. Plant the cutting where you sleep.', 'The tower will not be quiet until the Moss King is.'], 'Old Woman'); else await say(['Briar is the thing they grafted the rot onto. It grows back anyway.', 'Come and see me when the camp is gone.'], 'Old Woman'); return;
  }
  if (n.kind === 'board') return builderBoard();
  if (n.kind === 'sign') return say(LINES[n.id], 'Sign');
  if (n.kind === 'npc') return say(LINES[n.id], n.name);
  if (n.kind === 'spot') {
    G.flags.gathered[n.id] = true; G.inv.potion = Math.min(10, (G.inv.potion || 0) + 1); world.removeNpc(n.id); ui.beep(640, 0.12); hintCard('road_spot');
    await say(`You pick the herbs. They smell faintly wrong, sweet where they should be sharp. (+1 Potion, ${Object.keys(G.flags.gathered).length}/3 patches)`); return questTick();
  }
  if (n.kind === 'trainer') { if (!n.done) return trainerChallenge(n, true); return; }
  if (n.kind === 'alpha') {
    if (G.flags.defeated.alpha) return; hintCard('first_alpha');
    await say(['A huge Boulder Golem glares at you. Its body hums with power: it is an Alpha!', 'Alphas are optional, tough, and cannot be tamed. They drop great rewards, though.'], '');
    const i = await choose('Challenge the Alpha?', ['Fight!', 'Not yet']); if (i === 0) return alphaBattle();
  }
}
async function trainerChallenge(n, talked = false) {
  if (n.done || mode !== 'world' || (locks > 0 && !talked)) return; if (!talked) lock();
  try {
    n.bubble.visible = true; ui.beep(900, 0.15); await view.wait(0.6);
    if (!talked && n.sight > 0) { const h = world.hero; let tx = n.tx, tz = n.tz; const dx = Math.sign(h.tx - n.tx), dz = Math.sign(h.tz - n.tz); if (Math.abs(h.tx - n.tx) >= Math.abs(h.tz - n.tz)) { tx = h.tx - dx; tz = n.tz; } else { tz = h.tz - dz; tx = n.tx; } await world.walkNpcTo(n, tx, tz); n.dir = Math.abs(h.tx - n.tx) > Math.abs(h.tz - n.tz) ? (h.tx > n.tx ? 'e' : 'w') : (h.tz > n.tz ? 's' : 'n'); }
    n.bubble.visible = false; hintCard(n.rotbound ? 'road_rotbound' : 'road_tamer');
    await say(PRE[n.id], n.name);
    const foes = n.team.map(([id, lv]) => Unit.make(id, lv, false));
    const res = await startBattle({ kind: 'Trainer', trainer: n.name, enemies: foes, env: zoneAt(world.hero.tx, world.hero.tz).env, label: `${n.name} wants to battle!`, diff: 'casual' });
    if (res === 'win') {
      n.done = true; G.flags.defeated[n.id] = true; G.gold += n.gold;
      const lv = gainTamerXp(n.id === 'r5' ? 250 : n.id === 'r4' ? 160 : 100);
      await say(POST[n.id], n.name);
      await say([`You got ${n.gold} Gold!`].concat(lv ? [`Your tamer level rose to ${lv}!`] : []));
      world.removeNpc(n.id); await questTick();
      if (n.id === 'r4') await freeBriarhold();
    } else if (res === 'lose') await blackout();
  } finally { if (!talked) unlock(); }
}
const GUARDS = [
  { id: 'verdimant', add: 0, env: 'moss', minions: [['thicketmane', 4]], intro: ['The first guardian is a Verdimant, the mantis-spirit of the lower moss. Its blades are furred with grey rot, and it turns toward you without a sound.'] },
  { id: 'barbarkon', add: 1, env: 'moss', minions: [['verdivix', 4], ['nature_slime', 4]], intro: ['A treant blocks the stair. Its bark is split by grey graft-lines, and the thorns on its arms weep a sticky ooze.'] },
  { id: 'ssarkon', add: 2, env: 'corrupt', minions: [['venom_slime', 3], ['shadow_slime', 3]], story: 'nature_38', face: 'hyb_ssarkon_3' },
  { id: 'verdantine', add: 3, env: 'corrupt', minions: [['nature_slime', 3], ['nature_slime', 3]], story: 'nature_50', face: 'nature_golem', corrupt: true },
];
const teamAvg = () => Math.round(liveTeam().reduce((a, u) => a + u.level, 0) / Math.max(1, liveTeam().length));
async function enterTower() {
  lock();
  try {
    if (G.flags.towerDone) { await say('The crystal glows a calm green. The Moss Tower is quiet again. (Keep exploring, taming and growing your team.)'); world.teleport(40, 7, 's'); return; }
    if (!G.flags.defeated.r5) { await say('The door will not open. Captain Ashgrave holds it for the Order.'); world.teleport(40, 7, 's'); return; }
    hintCard('boss_one');
    await say(G.flags.towerStage ? ['You step back into the Moss Tower. The crystal pulses behind the stair.'] : ['The tower door groans open. Moss on the stair, grey rot in the moss, and the crystal pulsing dimly above.', 'There will be no way to flee from the guardians.']);
    if (teamAvg() < 9) await say('Your team feels underprepared… (recommended: team level 10 or higher)');
    const i0 = await choose('Climb the Moss Tower?', [G.flags.towerStage ? `Continue to guardian ${G.flags.towerStage + 1}` : 'Climb', 'Back off']);
    if (i0 !== 0) { world.teleport(40, 7, 's'); return; }
    for (let gi = G.flags.towerStage; gi < 4; gi++) {
      const gd = GUARDS[gi], tw = DATA.story.towns[0], bs = DATA.story.boss_story[gd.story] || {}, nm = tw.boss_names[gi];
      await say(gd.intro || [bs.intro], '', gd.face ? sprSrc(gd.face) : '');
      const lv = Math.max(10 + gi * 2, teamAvg() + 2 + gi), boss = Unit.make(gd.id, lv, false);
      boss.max_hp = Math.round(boss.max_hp * [2.2, 2.6, 1.4, 3.0][gi]); boss.hp = boss.max_hp; boss.attack *= [1.15, 1.25, 1.1, 1.3][gi]; boss.magic *= [1.15, 1.25, 1.1, 1.3][gi];
      boss.final = true; boss.name = nm + ' [Boss]'; boss.rank = 'Boss'; boss.gold_mult = 3; if (gd.corrupt) { boss.corrupt = true; hintCard('first_corrupted'); }
      const foes = [boss, ...gd.minions.map(([id, d]) => Unit.make(id, Math.max(5, lv - d), false))];
      const res = await startBattle({ kind: 'Boss', enemies: foes, env: gd.env, noFlee: true, label: `${nm} attacks!`, tower: true });
      if (res !== 'win') { if (res === 'lose') await blackout(); else world.teleport(40, 7, 's'); return; }
      G.flags.towerStage = gi + 1; const l = gainTamerXp(150 + gi * 60); if (l) toast(`Your tamer level rose to ${l}!`);
      if (gi === 0 && !G.flags.slot3) { G.flags.slot3 = true; await say('The first guardian falls. Team slot 3 unlocked! You can now keep 3 monsters on your team.'); }
      if (gd.story === 'nature_38') await say([bs.win, bs.clue], 'Mirelle Vask');
      if (gi < 3) {
        const c = await choose('The stair continues upward. A landing lies ahead.', ['Climb on', 'Rest on the landing (heal), then climb', 'Leave the tower']);
        if (c === 2) { world.teleport(40, 7, 's'); return; } if (c === 1) { healAll(); ui.beep(620, 0.2); await say('You rest among the roots. Your team is fully rested.'); }
      }
    }
    const cleansed = !!(b && b.cleansedUnit);
    G.flags.boss = true; G.flags.towerDone = true; G.flags.cleansed = cleansed; world.setCrystal('clean'); const l = gainTamerXp(400); refreshQuest();
    await story([DATA.story.boss_story.nature_50[cleansed ? 'cleansed' : 'defeated'], 'The crystal steadies from dim to a calm, clean green. Below on the ridge road, windows open one by one in Briarhold.', 'South along the coast, on the quay of Tidehaven, a bell rope has been cut short a hand\'s breadth below the beam. Somebody had to climb up and do it. The Order is not finished.'], cleansed ? 'The Moss King is cleansed' : 'The Moss King has fallen', sprSrc('nature_golem'));
    await say(['★ End of the Briarhold chapter ★', 'Keep exploring, taming and growing your team. Tidehaven and the Tide Tower are for another day.'].concat(l ? [`Your tamer level rose to ${l}!`] : []));
    world.teleport(40, 7, 's');
  } finally { unlock(); }
}
async function alphaBattle() {
  const avg = Math.round(liveTeam().reduce((a, u) => a + u.level, 0) / Math.max(1, liveTeam().length));
  const lead = Unit.make('earth_golem', Math.max(7, avg + 3), false); lead.name += ' [Alpha]'; lead.rank = 'Alpha'; lead.gold_mult = 2;
  const foes = [lead]; for (let i = 0, n = ri(1, 2); i < n; i++) foes.push(Unit.make(pickWild(zoneAt(26, 12)), Math.max(3, avg - 3), false));
  const res = await startBattle({ kind: 'Alpha', enemies: foes, env: 'grass', label: 'The Alpha attacks!', diff: 'casual' });
  if (res === 'win') { G.flags.defeated.alpha = true; world.removeNpc('alpha'); G.inv.tame_2 = (G.inv.tame_2 || 0) + 1; const l = gainTamerXp(150); await say(['The Alpha dropped a Silver Charm!'].concat(l ? [`Your tamer level rose to ${l}!`] : [])); }
  else if (res === 'lose') await blackout();
}
async function blackout() {
  const half = Math.floor(G.gold / 2); G.gold -= half; healAll();
  if (!liveTeam().length) { const starter = Unit.make(G.starter || 'fire_slime', 5, true); G.team.push(starter); await say(['All your monsters are gone…', 'Mayor Hale Penny finds you and hands you a stray slime to help you start over.']); }
  world.setMap('town', INN_FRONT.x, INN_FRONT.z, 's'); refreshLead();
  await say(['Your team fell… You blacked out and woke up at the Inn.', `You lost ${half} Gold. Your monsters were healed.`]);
}
async function wildEncounter() {
  lock(); const z = zoneAt(world.hero.tx, world.hero.tz), size = Math.min(3, liveTeam().length), r = Math.random();
  const count = size === 1 ? 1 : size === 2 ? (r < 0.7 ? 1 : 2) : r < 0.6 ? 1 : r < 0.9 ? 2 : 3, foes = [];
  const avg = Math.round(liveTeam().reduce((a, u) => a + u.level, 0) / Math.max(1, liveTeam().length));
  for (let i = 0; i < count; i++) { const id = pickWild(z); foes.push(Unit.make(id, Math.max(z.lo, Math.min(z.hi, ri(z.lo, z.hi), avg + 3)), false)); }
  foes.forEach((f) => markSeen(f.creature_id, false));
  try { const res = await startBattle({ kind: 'Random', wild: true, enemies: foes, env: z.env, label: count > 1 ? `Wild monsters appear!` : `A wild ${foes[0].name} appears!`, diff: 'casual' }); if (res === 'lose') await blackout(); } finally { unlock(); }
}

// ---------- transitions + battles ----------
function transition() { return new Promise((res) => { const f = $('#flash'); f.className = 'on'; setTimeout(res, 650); }); }
function clearTransition() { $('#flash').className = 'out'; setTimeout(() => ($('#flash').className = ''), 500); }
let battleResolve = null;
async function startBattle(o) {
  ui.beep(300, 0.2); await transition();
  const team = liveTeam(); b = new Battle(team.slice(0, 3), team.slice(3), o.enemies, o.tower ? G.diff : (o.diff || G.diff), G.inv, { wild: !!o.wild, tamerLevel: tamerLevel(), trainer: o.trainer || null });
  b.can_flee = !(o.noFlee || o.trainer || o.kind === 'Alpha' && false); inBattleCtx = o; auto = false; $('#auto').textContent = 'Auto off (A)';
  mode = 'battle'; view.mode = 'battle'; view.layer.style.display = 'block'; view.setHeroLook(G.look); view.setEnv(o.env || 'dungeon'); view.setup(b); $('#hud').classList.add('on'); view.resize();
  $('#whud').style.display = 'none'; $('#hud').classList.add('on'); $('#log').innerHTML = ''; refreshHud();
  log(o.label || 'Battle start!'); for (const e of o.enemies) markSeen(e.creature_id, false);
  clearTransition(); const bn = $('#banner'); bn.textContent = o.kind === 'Boss' ? 'BOSS' : o.kind === 'Alpha' ? 'ALPHA' : o.kind === 'Trainer' ? 'TRAINER BATTLE' : 'WILD BATTLE'; bn.className = 'on ' + (o.kind === 'Boss' ? 'Boss' : o.kind === 'Alpha' ? 'Alpha' : ''); setTimeout(() => (bn.className = ''), 1300);
  hintCard('first_fight'); advance();
  return new Promise((resolve) => { battleResolve = resolve; });
}
async function finishBattle() {
  clearMenu('…'); await flush(); refreshHud();
  G.team = [...b.party, ...b.bench].filter((u) => !u.lost); G.inv = b.inventory;
  const result = b.result, won = result === 'win';
  const joined = [];
  for (const u of b.captured) { const r = joinTeam(u); joined.push({ u, ...r }); }
  const drops = {}; if (won) { G.gold += b.gold; G.essence += b.essence; G.prisms += b.prisms; for (const e of b.enemies) { if (b.captured.includes(e) || e.is_player) continue; boardKill(G.farm, e.element); for (const d of rollDrops(e)) { addMat(G.farm, d, 1); drops[d] = (drops[d] || 0) + 1; } } }
  let tl = 0; for (const j of joined) if (j.isNew) tl = gainTamerXp(40) || tl;
  for (const u of [...G.team, ...G.box]) while (u.pending.length) await learnPrompt(u, u.pending[0]);
  const lines = [];
  if (won) { lines.push(`<p class="drops">Victory! +${b.gold} Gold${b.essence ? `, +${b.essence} Essence` : ''}${b.prisms ? `, +${b.prisms} Prism` : ''}</p>`); for (const x of b.xp_log) lines.push(`<div class="xp">${dot(x.unit.element)}${esc(x.unit.name)} <b>+${x.gain} XP</b>${x.lv ? ` <em>Level up → ${x.unit.level}</em>` : ''}</div>`); }
  else if (result === 'fled') lines.push('<p>You got away safely.</p>'); else if (result === 'lose') lines.push('<p class="bad">Your team has fallen…</p>');
  if (Object.keys(drops).length) lines.push(`<div class="xp">Materials: ${Object.entries(drops).map(([k, n]) => `${n} ${esc(matName(k))}`).join(', ')}</div>`);
  for (const j of joined) lines.push(`<div class="xp">${dot(j.u.element)}<b>${esc(j.u.name)}</b> (Lv${j.u.level}) joined ${j.where === 'team' ? 'your team' : 'the Monster Box (team is full)'}!${j.isNew ? ' <em>New species logged · +40 tamer XP</em>' : ''}</div>`);
  for (const u of b.lost_units) lines.push(`<div class="xp bad">${esc(u.name)} was lost forever.</div>`);
  for (const u of [...G.team, ...G.box]) if (u.evolvedFrom) { lines.push(`<div class="xp">${thumb(u.spriteId)}<b>${esc(u.evolvedFrom)}</b> evolved into <b>${esc(u.name)}</b>!</div>`); u.evolvedFrom = null; }
  for (const s of b.shards) lines.push(`<div class="xp">Memory shard: ${esc(DATA.skills[s.skill].name)} (from ${esc(s.from)})</div>`);
  if (tl) lines.push(`<div class="xp"><em>Your tamer level rose to ${tl}!</em></div>`);
  await new Promise((resolve) => { const m = panel(`<h2>${won ? 'Battle won' : result === 'fled' ? 'Escaped' : 'Defeat'}</h2>${lines.join('')}<div class="row"><button class="primary" id="go">Continue</button></div>`); m.querySelector('#go').onclick = () => { closePanel(); resolve(); }; });
  await transition(); mode = 'world'; view.mode = 'world'; view.layer.style.display = 'none'; view.clearActors(); view.resize(); $('#hud').classList.remove('on'); $('#whud').style.display = 'block'; refreshLead(); refreshWorldHud();
  clearTransition(); const r = battleResolve; battleResolve = null; r(result);
}
function learnPrompt(u, sid) {
  hintCard('level_up_full');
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
async function flush() { while (b.events.length) { const e = b.events.shift(); if (e.t === 'msg') log(e.text); else { if (e.t === 'status') hintCard('first_status'); if (e.t === 'down' && e.target.is_player) hintCard(e.target.line === 'slime' ? 'first_slime_ko' : 'first_downed'); await view.play(e); } } }
function refreshHud() {
  const o = inBattleCtx || {};
  $('#round').textContent = `${o.kind === 'Random' ? 'Wild' : o.kind || ''} · Round ${b.round_no}`;
  $('#sp').innerHTML = `<b>SP</b> ${Array.from({ length: C.SP_MAX }, (_, i) => `<i class="${i < b.sp ? 'on' : ''}"></i>`).join('')} <span>${b.sp}/${C.SP_MAX}</span>`;
  $('#res').innerHTML = `Gold <b>${G.gold}</b> · Tamer Lv <b>${tamerLevel()}</b>`;
  const order = b.previewOrder(9);
  $('#strip').innerHTML = order.map((u, i) => `<div class="tc ${u.is_hero ? 'hero' : u.is_player ? 'ally' : 'foe'} ${i === 0 && view.activeUnit === u ? 'now' : ''}" title="${esc(u.name)}">${u.is_hero ? `<img src="${faceSrc(G.look)}" alt="">` : `<img src="${sprSrc(u.spriteId)}" alt="">`}<small>${esc(u.is_hero ? 'Hero' : u.name.split(' ')[0])}</small></div>`).join('');
  const card = (u, bench) => {
    const hp = Math.max(0, (u.hp / u.max_hp) * 100), mp = u.max_mp ? (u.mp / u.max_mp) * 100 : 0, xp = u.level >= 50 ? 100 : (u.xp / xpNeeded(u.level)) * 100;
    const st = Object.keys(u.statuses).map((k) => `<i class="chip">${statusLabel(k)} ${u.statuses[k].left}</i>`).join('') + (u.focus ? `<i class="chip f">Focus ${u.focus}</i>` : '') + (u.guard ? '<i class="chip">Guard</i>' : '');
    return `<div class="pc ${bench ? 'bench' : ''} ${u.downed ? 'down' : ''} ${view.activeUnit === u ? 'act' : ''}">${thumb(u.spriteId)}${dot(u.element)}<div class="pn"><b>${esc(u.name)}</b> <small>Lv${u.level}${u.shrink_stacks ? ` · shrunk ×${u.shrink_stacks}` : ''}</small>${u.downed ? `<em>DOWN${u.downed_rounds_left > 0 ? ' · ' + u.downed_rounds_left : ''}</em>` : ''}</div><div class="bar"><span class="hp" style="width:${hp}%"></span></div><div class="bar thin"><span class="mp" style="width:${mp}%"></span></div><div class="bar xp"><span style="width:${xp}%"></span></div><div class="nums">${u.hp}/${u.max_hp} · MP ${u.mp}/${u.max_mp}</div><div>${st}</div></div>`;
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
    ...(b.enemies.some((t) => t.corrupt && t.active) ? [{ label: 'Cleanse', sub: `${C.CLEANSE_COST} SP · under 30% HP`, dis: b.sp < C.CLEANSE_COST || !b.opponentsOf(b.hero).some((t) => b.canCleanse(t)), fn: () => pickTarget('Cleanse: choose the corrupted guardian', b.opponentsOf(b.hero).filter((t) => b.canCleanse(t)), (t) => act(() => b.cleanse(t)), showHero), tip: 'Purify a corrupted guardian instead of destroying it. It must be below 30% HP.', cls: b.opponentsOf(b.hero).some((t) => b.canCleanse(t)) ? 'strong' : '' }] : []),
    { label: 'Command', sub: `${C.COMMAND_COST} SP`, dis: b.sp < C.COMMAND_COST, fn: () => { hintCard('command_open'); heroCommand(); }, tip: 'Focus: next hit +50%. Guard: half damage this round.' },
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
  if (auto) setTimeout(() => { if (!menuState || !b || b.state !== 'final_warning') return; const at = b.unitsAtRisk()[0]; if (at && (b.inventory.revive || 0) > 0) act(() => b.useItem('revive', at)); else act(() => b.finalize()); }, 350);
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
  const heal = hurt && a.skills.find((s) => ['heal', 'heal_pct'].includes(DATA.skills[s].effect) && a.mp >= DATA.skills[s].mp); if (heal) return act(() => b.useSkill(a, heal, hurt));
  const foes = b.opponentsOf(a), opts = a.skills.filter((s) => (DATA.skills[s].effect || 'damage') === 'damage' && a.mp >= DATA.skills[s].mp); let best = null, bs = -1, bt = null;
  for (const s of opts) for (const t of foes) { const k = DATA.skills[s], sc = (k.power || 40) * effectiveness(k.element || a.element, t.element) * (k.target === 'all_enemies' ? foes.length * 0.8 : 1) - (k.mp || 0) * 0.3 - (b.wild && b.canTame(t) && t.hp / t.max_hp < 0.4 ? 30 : 0); if (sc > bs) { bs = sc; best = s; bt = t; } }
  if (best) act(() => b.useSkill(a, best, bt)); else act(() => b.useSkill(a, 'basic_attack', foes[0]));
}

// ---------- title, intro, starter ----------
function show(id) { for (const s of document.querySelectorAll('.screen')) if (s.id !== 'hud') s.classList.toggle('on', s.id === id); }
function refreshWorldHud() {
  $('#zone').textContent = world.map === 'over' ? zoneAt(world.hero.tx, world.hero.tz).name : world.rec.name;
  $('#winfo').innerHTML = `${esc(G.name)} · Tamer Lv ${tamerLevel()} · <b>${G.gold}</b> Gold${G.repel ? ` · Repel ${G.repel}` : ''}${world.map !== 'over' ? ` · ${SEASONS[seasonOf(G.farm.day)]} ${dayOfSeason(G.farm.day)} (day ${G.farm.day})` : ''}`; refreshQuest();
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
function buildLooks() {
  const box = $('#looks'); box.innerHTML = ['male', 'female'].map((k) => `<button class="look ${k === selLook ? 'on' : ''}" data-look="${k}"><img src="${faceSrc(k)}" alt="${k}">${k === 'male' ? 'Male' : 'Female'}</button>`).join('');
  box.onclick = (e) => { const t = e.target.closest('.look'); if (!t) return; selLook = t.dataset.look; buildLooks(); };
}
async function beginNew() {
  const name = ($('#pname').value || 'Hero').trim().slice(0, 14), diff = $('#diff').value; newGame(name, diff, selLook); show('none');
  mode = 'intro'; $('#whud').style.display = 'none';
  await story([
    `${name}, you have inherited a farm at the edge of Briarhold. The roof is open to the sky and the fields have gone to briar. It is not much. It is yours.`,
    'From the porch you can see the Moss Tower on the ridge. Its crystal has gone dim, and the green light that used to ride the evening mist has gone with it.',
    'Travellers talk about the Corrupted: tamers who graft rot onto living things and call it mercy. Slimes sour in the fields. Wild monsters come down from the tower with strange grey eyes.',
    'You cannot fight. But you can summon, and a monster that follows you by choice is worth ten that follow by fear. First, you need a partner.',
  ], 'The Moss Tower', faceSrc(G.look));
  show('starter'); buildStarter();
}
function buildStarter() {
  const slimes = Object.values(DATA.creatures).filter((c) => c.tier === 1 && c.line === 'slime' && !c.stages);
  $('#slimes').innerHTML = slimes.map((c) => { const e = DATA.elements.find((x) => x.id === c.element), mu = DATA.matchups[c.element], vs = effectiveness(c.element, 'nature'); return `<button class="sc" data-id="${c.id}" style="--c:${hex(ELCOL[c.element])}"><img class="art" src="${sprSrc(c.id)}" alt=""><b><img src="${elIcon(c.element, 20)}" alt="">${c.name}</b><small>${e.name} · ${e.role}</small><span>${esc(e.mechanic)}</span><span class="mu">Strong vs ${mu.strong_vs.map((x) => elName(x)).join(', ')}</span><span>${vs > 1 ? '▲ hits the Moss Tower hard' : vs < 1 ? '▼ struggles in the Moss Tower' : 'neutral in the Moss Tower'}</span></button>`; }).join('');
  $('#slimes').onclick = async (ev) => {
    const t = ev.target.closest('.sc'); if (!t) return; const id = t.dataset.id, c = creature(id); show('none');
    const i = await choose(`Take ${c.name}, a ${elName(c.element)} slime?`, ['Yes!', 'Let me choose again'], 'Mayor Hale Penny'); if (i === 1) { show('starter'); return; }
    G.starter = id; const u = Unit.make(id, 5, true); G.team.push(u); markSeen(id, true); startAdventure(true);
  };
}
async function startAdventure(fresh) {
  show('none'); mode = 'world'; view.mode = 'world'; view.layer.style.display = 'none'; $('#whud').style.display = 'block'; locks = 0; world.locked = false; refreshLead(); refreshWorldHud();
  if (!fresh) { if (G.flags.introDone) world.removeNpc('mayor_farm'); farmView(); }
  if (fresh) {
    world.setMap('farm', 19, 9, 's'); farmView(); lock(); mode = 'world';
    await say([`${G.team[0].name} joins you!`, 'I am Hale Penny, Mayor of Briarhold. Welcome to your farm. It is not much yet: a house, two plots of briar-choked soil, and a lot of lots.', 'Take these supplies: 5 Taming Charms, 5 Potions and a Revive Charm. And 250 Gold to start.', 'Your farm is rebuilt with blueprints, Gold and materials. The General stall in town sells the blueprints. The south gate leads to Briarhold; the shops and the Inn are there.', 'The Shardrot Order has our road, our camp and our tower door. Press Esc and open the Journal for your first step: find Tamer Wren on the farm road, east of town.', 'Your monster follows you wherever you go. Tall grass hides wild monsters: weaken them, then tame them.'], 'Mayor Hale Penny');
    G.flags.hints.mayor1 = true; G.flags.introDone = true; world.removeNpc('mayor_farm'); unlock();
  }
  refreshQuest();
}

// ---------- input ----------
const DIRMAP = { ArrowUp: 'n', w: 'n', W: 'n', ArrowDown: 's', s: 's', S: 's', ArrowLeft: 'w', a: 'w', A: 'w', ArrowRight: 'e', d: 'e', D: 'e' };
const held = [];
function syncDir() { world.input.dir = held.length ? held[held.length - 1] : null; }
addEventListener('keydown', (e) => {
  if (e.key === 'm') { muted = !muted; return; }
  if (storyCtl) { if (e.key === ' ' || e.key === 'Enter' || e.key === 'e' || e.key === 'E') { e.preventDefault(); storyCtl.advance(); } else if (e.key === 'Escape' || e.key === 's' || e.key === 'S') { e.preventDefault(); storyCtl.skip(); } return; }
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

buildLooks(); $('#newgame').onclick = beginNew;
$('#cont').onclick = () => { if (load()) { startAdventure(false); } else toast('No save found.'); };
$('#cont').style.display = hasSave() ? 'inline-block' : 'none';
show('title'); mode = 'title';
window.__game = { enterService, plotPanel, sitePanel, builderBoard, sleepNight, farmView, changeMap, startBattle, Unit, questTick, journalPanel, freeBriarhold, story, wildEncounter, blackout, save, load, trainerChallenge, alphaBattle, enterTower, enterInn, openMenu, teamPanel, bagPanel, logPanel, boxPanel, get G() { return G; }, get battle() { return b; }, get mode() { return mode; }, world, view, setAuto(v) { auto = v; }, say, G_: () => G };
