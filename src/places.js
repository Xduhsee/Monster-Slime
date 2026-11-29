// Town services and the farm screens. This file shares the page scope with main.js (G, say, choose, panel, closePanel, lock, unlock, toast, ui, world ...).
// All rules live in farm.js; this file is only the screens on top of them.
const allUnits = () => [...G.team, ...G.box].filter((u) => !u.lost);
const occupied = () => !G.flags.freed.first_town;
const shopPrice = (base) => Math.max(1, Math.round(base * (occupied() ? 1.2 : 1) * (1 - merchantDiscount(G.farm, allUnits()))));
const stageNow = () => G.flags.towerStage;
const bossName = (n) => DATA.story.towns[0].boss_names[n - 1];
const farmView = () => world.refreshFarm(G.farm, allUnits());
const colorText = (ok, t) => `<span class="${ok ? 'okc' : 'need'}">${t}</span>`;
const matLine = (F) => { const ids = Object.keys(F.mats).filter((k) => F.mats[k] > 0); return ids.length ? ids.map((k) => `${matName(k)} ×${F.mats[k]}`).join(' · ') : 'nothing yet'; };

// A panel that redraws itself after every click until Leave. Esc and the Leave button both end it.
function loopPanel(render, handle) {
  return new Promise((resolve) => {
    let internal = false;
    const draw = () => {
      const m = panel(render(), () => { if (!internal) resolve(); });
      m.onclick = async (e) => {
        const t = e.target.closest('button'); if (!t || t.disabled) return;
        internal = true; closePanel(); internal = false;
        if (t.id === 'cl') { resolve(); return; }
        try { await handle(t.dataset, t); } catch (err) { console.error(err); }
        draw();
      };
    };
    draw();
  });
}
const buyBtn = (key, label, dis) => `<button data-do="buy" data-k="${key}" ${dis ? 'disabled' : ''}>${label}</button>`;

// ---------- shop with Buy / Sell back / Craft tabs (Alchemist, Toolsmith, General stall) ----------
async function itemShop(cfg) {
  let tab = 'buy';
  const stock = () => cfg.stock(), canSell = () => cfg.sell();
  await loopPanel(() => {
    const F = G.farm;
    const tabs = `<div class="tabs"><button data-tab="buy" class="${tab === 'buy' ? 'on' : ''}">Buy</button><button data-tab="sell" class="${tab === 'sell' ? 'on' : ''}">Sell back (40%)</button>${cfg.craft ? `<button data-tab="craft" class="${tab === 'craft' ? 'on' : ''}">Craft</button>` : ''}</div>`;
    let body = '';
    if (tab === 'buy') body = stock().map((s) => {
      const have = s.owned(), cap = s.cap, p = shopPrice(s.price), why = have >= cap ? 'Carrying the most you can' : G.gold < p ? 'Not enough Gold' : '';
      return `<div class="li"><b>${esc(s.name)}</b> <small>${esc(s.desc)}${cap < 999 ? ` · owned ${have}/${cap}` : ` · owned ${have}`}</small>${s.note ? `<small>${esc(s.note)}</small>` : ''}${buyBtn(s.key, `Buy · ${p}g`, !!why)}${why && have < cap ? '' : ''}</div>`;
    }).join('');
    else if (tab === 'sell') body = canSell().filter((s) => s.owned() > 0).map((s) => `<div class="li"><b>${esc(s.name)}</b> <small>owned ${s.owned()} · pays ${s.pay}g each</small><button data-do="sell" data-k="${s.key}">Sell 1 · ${s.pay}g</button></div>`).join('') || '<p class="mini">You are carrying nothing this shop buys.</p>';
    else body = cfg.craft.map((id) => { const r = RECIPES[id], fee = townFee(id), why = !canAfford(F, r) ? 'Missing materials' : G.gold < fee ? 'Not enough Gold' : (G.inv[id] || 0) >= (DATA.items[id].max_carry || 10) ? 'Carrying the most you can' : ''; return `<div class="li"><b>${esc(DATA.items[id].name)}</b> <small>${esc(matsText(r))} · fee ${fee}g${why ? ` · <span class="need">${why}</span>` : ''}</small><button data-do="craft" data-k="${id}" ${why ? 'disabled' : ''}>Craft</button></div>`; }).join('') + '<p class="mini">Your farm\'s materials. The Workshop at home crafts the same things for free, but it takes days.</p>';
    return `<h2>${esc(cfg.title)} <small>${G.gold} Gold${occupied() ? ' · Order tax +20%' : ''}</small></h2>${cfg.tip ? `<p class="mini">${cfg.tip()}</p>` : ''}${tabs}<div class="list">${body}</div><div class="row"><button id="cl">Leave</button></div>`;
  }, (d) => {
    if (d.tab) { tab = d.tab; return; }
    if (d.do === 'buy') { const s = stock().find((x) => x.key === d.k), p = shopPrice(s.price); if (G.gold >= p && s.owned() < s.cap) { G.gold -= p; s.give(); ui.beep(500, 0.08); } }
    else if (d.do === 'sell') { const s = canSell().find((x) => x.key === d.k); if (s && s.owned() > 0) { s.take(); G.gold += s.pay; ui.beep(420, 0.06); } }
    else if (d.do === 'craft') { const r = townCraft(G.farm, G.gold, d.k, G.inv); if (r.ok) { G.gold -= r.fee; ui.beep(640, 0.12); toast(`Crafted ${DATA.items[d.k].name}.`); } else toast(r.why); }
  });
}
const invStock = (id, note) => ({ key: id, item: DATA.items[id], name: DATA.items[id].name, desc: DATA.items[id].desc, price: DATA.items[id].price, owned: () => G.inv[id] || 0, cap: DATA.items[id].max_carry || 10, give: () => { G.inv[id] = (G.inv[id] || 0) + 1; }, note });
const invSell = (id) => ({ key: id, name: DATA.items[id].name, pay: sellBack(id), owned: () => G.inv[id] || 0, take: () => { G.inv[id]--; } });

async function svcAlchemist() {
  await say(occupied() ? 'Welcome to the Alchemist\'s stall. The Order\'s tax adds a fifth to everything. Free the Briar camp and it goes.' : 'Welcome to the Alchemist\'s stall. Briarhold is free; prices are fair again.', 'Alchemist'); hintCard('town_stall');
  await itemShop({ title: 'Alchemist', stock: () => ['potion', 'mp_tonic', 'revive'].map((k) => invStock(k)), sell: () => ['potion', 'mp_tonic', 'revive'].map(invSell), craft: ['potion', 'mp_tonic', 'revive'] });
}
async function svcToolsmith() {
  await say('Charms and tools. Everything here can be crafted from farm materials too, if you have a Workshop and some patience.', 'Toolsmith');
  const ids = () => ['tame_1'].concat(stageNow() >= 4 ? ['tame_2'] : [], ['repel', 'fire_flask', 'shock_bomb', 'hex_powder', 'snare_trap']);
  await itemShop({ title: 'Toolsmith', stock: () => ids().map((k) => invStock(k, k === 'tame_2' ? 'Stocked once the Moss Tower is quiet.' : '')), sell: () => ['tame_1', 'tame_2', 'tame_3', 'repel', 'fire_flask', 'shock_bomb', 'hex_powder', 'snare_trap'].map(invSell), craft: ['tame_1', 'repel', 'fire_flask', 'shock_bomb', 'hex_powder', 'snare_trap'] });
}
async function svcGeneral() {
  const F = G.farm;
  await say(!hasBlueprint(F) && !hasAnyBuilt(F) ? ['Farm goods only: feed for working monsters, and blueprints.', 'Your farm will not rebuild itself. Every plot or building you add needs a blueprint on top of Gold and materials. Start with Blueprint 1.'] : 'Farm goods only: feed and blueprints. Everything else is down the street.', 'Stallkeeper');
  await itemShop({
    title: 'General stall',
    stock: () => [{ key: 'feed', name: 'Farm Feed', desc: 'Feeds any working monster, at half speed. One day of one monster\'s upkeep.', price: FEED_PRICE, owned: () => G.farm.feed, cap: 999, give: () => { G.farm.feed++; } }]
      .concat([1, 2, 3].map((t) => ({ key: 'bp' + t, name: `Blueprint ${t}`, desc: `Used up when you build or upgrade to level ${t}.`, price: BP_PRICE[t], owned: () => G.farm.bp[t], cap: 99, give: () => { G.farm.bp[t]++; } }))),
    sell: () => [{ key: 'feed', name: 'Farm Feed', pay: Math.floor(FEED_PRICE * 0.4), owned: () => G.farm.feed, take: () => { G.farm.feed--; } }],
  });
}
async function svcProvisioner() {
  if (occupied()) { await say('The shutters are nailed down. A notice: CLOSED BY ORDER. It will open when the Briar camp is gone.', 'Notice'); return; }
  await say('Better feed and a little luck for your fields. Packs of ten are ten percent off.', 'Provisioner');
  await itemShop({
    title: 'Provisioner', tip: () => 'Rich Feed keeps a worker at 0.75 speed. Quick Seeds cut one day off a crop (never below 1).',
    stock: () => [
      { key: 'feed10', name: 'Farm Feed ×10', desc: 'Half speed for any worker.', price: Math.round(FEED_PRICE * PACK * PACK_OFF), owned: () => G.farm.feed, cap: 999, give: () => { G.farm.feed += PACK; } },
      { key: 'rich10', name: 'Rich Feed ×10', desc: 'Three quarters speed for any worker.', price: Math.round(RICH_PRICE * PACK * PACK_OFF), owned: () => G.farm.rich, cap: 999, give: () => { G.farm.rich += PACK; } },
      { key: 'seed', name: 'Quick Seed', desc: 'Pick it when planting: one day faster.', price: SEED_PRICE, owned: () => G.farm.seeds, cap: 99, give: () => { G.farm.seeds++; } },
    ],
    sell: () => [],
  });
}
async function svcMarket() {
  await say('The Regional Market. We sell what grows in these parts, and buy what the farms bring in. The price falls a little with each sale of the same thing.', 'Marketeer');
  await loopPanel(() => {
    const F = G.farm, mine = Object.keys(F.mats).filter((k) => F.mats[k] > 0);
    return `<h2>Regional Market <small>${G.gold} Gold</small></h2><div class="list"><div class="li"><b>${matName(REGION_MAT)}</b> <small>Local produce · you hold ${haveMat(F, REGION_MAT)}</small>${buyBtn(REGION_MAT, `Buy · ${shopPrice(MARKET_PRICE)}g`, G.gold < shopPrice(MARKET_PRICE))}</div></div><h3>Sell</h3><div class="list">${mine.map((k) => `<div class="li"><b>${esc(matName(k))}</b> <small>×${F.mats[k]} · pays ${matSellPrice(F, k)}g now</small><button data-do="sell" data-k="${k}">Sell 1</button></div>`).join('') || '<p class="mini">You have no materials. Fight, gather and grow.</p>'}</div><div class="row"><button id="cl">Leave</button></div>`;
  }, (d) => {
    const F = G.farm; if (d.do === 'buy') { const p = shopPrice(MARKET_PRICE); if (G.gold >= p) { G.gold -= p; addMat(F, REGION_MAT, 1); ui.beep(500, 0.06); } } else if (d.do === 'sell') { const p = sellMat(F, d.k); if (p) { G.gold += p; ui.beep(420, 0.05); } }
  });
}
async function svcBroker() {
  if (stageNow() < 1) { await say(`The Broker's counter is shut. ${bossName(1) ? 'Opens after ' + bossName(1) + '.' : ''}`, 'Notice'); return; }
  await say('Swaps, not sales. Three of one material for one of another, five Gold a swap.', 'Material Broker');
  let from = null;
  await loopPanel(() => {
    const F = G.farm, mine = Object.keys(F.mats).filter((k) => F.mats[k] >= 3);
    if (!from) return `<h2>Material Broker <small>${G.gold} Gold</small></h2><p class="mini">Give 3 of:</p><div class="list">${mine.map((k) => `<div class="li"><b>${esc(matName(k))}</b> <small>×${F.mats[k]}</small><button data-from="${k}">Give 3</button></div>`).join('') || '<p class="mini">You need 3 of one material to trade.</p>'}</div><div class="row"><button id="cl">Leave</button></div>`;
    return `<h2>Material Broker <small>${G.gold} Gold</small></h2><p class="mini">Give 3 ${esc(matName(from))}, get 1 of:</p><div class="list">${Object.keys(MATS).filter((k) => k !== from).map((k) => `<div class="li"><b>${esc(matName(k))}</b><small>you hold ${haveMat(F, k)}</small><button data-to="${k}" ${G.gold < SWAP_FEE ? 'disabled' : ''}>Swap · ${SWAP_FEE}g</button></div>`).join('')}</div><div class="row"><button data-back="1">Back</button><button id="cl">Leave</button></div>`;
  }, (d) => {
    if (d.from) from = d.from; else if (d.back) from = null; else if (d.to) { const r = swapMats(G.farm, G.gold, from, d.to); if (r.ok) { G.gold -= SWAP_FEE; ui.beep(520, 0.08); if (haveMat(G.farm, from) < 3) from = null; } else toast(r.why); }
  });
}
async function svcCaravan() {
  if (stageNow() < 1) { await say(`An empty yard with wheel ruts. A sign: CARAVAN. Opens after ${bossName(1)}.`, 'Notice'); return; }
  const F = G.farm; if (!F.caravan || F.caravan.day !== F.day) F.caravan = { day: F.day, bought: {} };
  if (!caravanHere(F.day)) { await say('The caravan yard is empty today. The ruts are fresh, so they cannot be far. They come and go with the days; sleep at home and look again.', 'Notice'); return; }
  await say('Traders from the coast road. One of each, and no haggling: it is all one-off stock at a premium.', 'Caravan trader');
  await loopPanel(() => `<h2>Traveling Caravan <small>${G.gold} Gold</small></h2><div class="list">${caravanStock(F.day).map((s) => { const done = F.caravan.bought[s.id], p = Math.round(s.price * (occupied() ? 1.2 : 1)); return `<div class="li"><b>${esc(DATA.items[s.id].name)}</b> <small>${esc(DATA.items[s.id].desc)} · owned ${G.inv[s.id] || 0}</small><button data-do="buy" data-k="${s.id}" ${done || G.gold < p || (G.inv[s.id] || 0) >= (DATA.items[s.id].max_carry || 10) ? 'disabled' : ''}>${done ? 'Sold' : `Buy · ${p}g`}</button></div>`; }).join('')}</div><div class="row"><button id="cl">Leave</button></div>`,
  (d) => { const s = caravanStock(F.day).find((x) => x.id === d.k), p = Math.round(s.price * (occupied() ? 1.2 : 1)); if (!F.caravan.bought[s.id] && G.gold >= p) { G.gold -= p; G.inv[s.id] = (G.inv[s.id] || 0) + 1; F.caravan.bought[s.id] = true; ui.beep(500, 0.08); } });
}
const TAVERN_LINES = [
  'They say the Moss King was a gardener once. Nobody says what he was growing.', 'The grey sashes drink here on the nights they are afraid. They pay in coins that are cold to the touch.', 'A slime will follow you into the grass, but only a monster that wants to will follow you into the tower.',
  'If your fields are fallow, mind the seasons: what grows in spring will not take in winter.', 'Feed your workers or they sit idle, and never leave. The farm is kinder than the road that way.', 'I knew a tamer who named every monster after a month. Ran out by the time she reached the tower.',
];
async function svcTavern() {
  const F = G.farm; await say(TAVERN_LINES[(F.day - 1) % TAVERN_LINES.length], 'Barkeep');
  if (!hasBlueprint(F) && !hasAnyBuilt(F)) await say('Heard the old farm on the edge of town could be rebuilt. You need a blueprint for every new building, they say. The General stall sells them.', 'Townsfolk');
  for (;;) {
    const i = await choose('A drink and a word?', ['Hear a rumor (15 Gold)', 'Leave'], 'Barkeep'); if (i !== 0) break;
    if (G.gold < 15) { await say('You are short.', 'Barkeep'); continue; }
    const gi = await choose('About which guardian of the Moss Tower?', DATA.story.towns[0].boss_names.concat(['Never mind']), 'Barkeep'); if (gi >= 4) continue;
    G.gold -= 15; const g = GUARDS[gi]; const c = DATA.creatures[g.id], mu = DATA.matchups[c.element];
    await say(`${DATA.story.towns[0].boss_names[gi]} is a ${elName(c.element)} guardian. They say it is hurt most by ${mu && mu.weak_to ? mu.weak_to.map(elName).join(' or ') : 'a sharp element'}.`, 'Barkeep');
  }
}
const LIBRARY = [
  'Briarhold began as a toll house where three farm roads met. The briar hedges that give it its name were planted to keep wild monsters off the fields, and mostly did.',
  'The Moss Tower was here before the town. The old records call it a lighthouse for the green country, and say its crystal once guided slimes home through the evening mist.',
  'The Shardrot Order arrived in the autumn the crystal dimmed. The town clerk wrote only: "They brought sashes, and they brought a way to stop being afraid."',
];
async function svcLibrary() {
  let tab = 'town';
  await loopPanel(() => {
    const seen = DATA.story.hints.filter((h) => G.flags.hints['h_' + h.id]);
    const body = tab === 'town' ? LIBRARY.map((t) => `<p>${esc(t)}</p>`).join('') : seen.map((h) => `<div class="li"><b>${esc(h.title)}</b><small>${esc(h.more || h.text)}</small></div>`).join('') || '<p class="mini">No hints seen yet.</p>';
    return `<h2>Library</h2><div class="tabs"><button data-tab="town" class="${tab === 'town' ? 'on' : ''}">Briarhold</button><button data-tab="hints" class="${tab === 'hints' ? 'on' : ''}">Hints you have seen (${seen.length})</button></div><div class="list">${body}</div><div class="row"><button id="cl">Leave</button></div>`;
  }, (d) => { if (d.tab) tab = d.tab; });
}
async function svcGambler() {
  if (stageNow() < 2) { await say(`A striped stall, shuttered. Opens after ${bossName(2)}.`, 'Notice'); return; }
  const F = G.farm; if (!F.bagsBought || F.bagsBought.day !== F.day) F.bagsBought = { day: F.day, n: 0 };
  await say('Forty Gold a bag, three bags a day. What is in it? That is the fun of it.', 'Gambler');
  for (;;) {
    const left = gamblerBags(F), i = await choose(`A mystery bag? (${left} left today)`, ['Buy one (40 Gold)', 'Leave'], 'Gambler'); if (i !== 0) break;
    if (!left) { await say('Come back tomorrow.', 'Gambler'); break; } if (G.gold < 40) { await say('You are short.', 'Gambler'); continue; }
    G.gold -= 40; F.bagsBought.n++; const rnd = dayRng(F.day, 40 + F.bagsBought.n), out = openBag(F, rnd); let extra = '';
    for (const id in out) addMat(F, id, out[id]); if (rnd() < 0.12 && (G.inv.potion || 0) < 10) { G.inv.potion = (G.inv.potion || 0) + 1; extra = ' and a Potion'; }
    ui.beep(700, 0.12); await say(`Inside: ${Object.entries(out).map(([k, n]) => `${n} ${matName(k)}`).join(', ')}${extra}.`, 'Gambler');
  }
}
async function svcBoard() {
  if (occupied()) { await say('The notice board has been stripped and nailed shut. A new notice: CLOSED BY ORDER. It will open when the Briar camp is gone.', 'Notice'); return; }
  const F = G.farm;
  await loopPanel(() => {
    const bd = boardFor(F), taken = bd.list.filter((b) => b.taken && !b.done).length;
    return `<h2>Bounty board <small>${SEASONS[seasonOf(F.day)]} · taken ${taken}/3</small></h2><div class="list">${bd.list.map((b) => {
      const prog = b.type === 'mat' ? `${Math.min(haveMat(F, b.mat), b.n)}/${b.n} held` : `${b.prog || 0}/${b.n}`;
      const btn = b.done ? '<button disabled>Done</button>' : b.taken ? `<button data-do="turn" data-k="${b.id}" ${boardReady(F, b) ? '' : 'disabled'}>Hand in</button><button data-do="drop" data-k="${b.id}">Drop</button>` : `<button data-do="take" data-k="${b.id}" ${taken >= 3 ? 'disabled' : ''}>Take</button>`;
      return `<div class="li"><b>${esc(b.text)}</b> <small>${b.gold} Gold${b.type === 'hunt' ? ` + 1 ${matName(b.mat)}` : ''}${b.taken ? ' · ' + prog : ''}</small>${btn}</div>`;
    }).join('')}</div><p class="mini">The board changes with the season.</p><div class="row"><button id="cl">Leave</button></div>`;
  }, (d) => {
    const b = boardFor(F).list.find((x) => x.id === d.k); if (!b) return;
    if (d.do === 'take') b.taken = true; else if (d.do === 'drop') { b.taken = false; b.prog = 0; }
    else if (d.do === 'turn' && boardReady(F, b)) { if (b.type === 'mat') useMat(F, b.mat, b.n); else addMat(F, b.mat, 1); b.done = true; G.gold += b.gold; ui.beep(700, 0.12); toast(`Bounty done: +${b.gold} Gold`); }
  });
}

// ---------- the farm house ----------
const REC = (u) => { u.hp = u.max_hp; u.mp = u.max_mp; };
async function sleepNight() {
  const F = G.farm, us = allUnits(); const before = F.day, r = farmSleep(F, us, G.inv);
  for (const u of us) { REC(u); u.unshrink(r.shrink); } refreshLead(); farmView();
  const sI = seasonOf(F.day), lines = [`Day ${F.day} · ${SEASONS[sI]} ${dayOfSeason(F.day)}`].concat(r.log);
  if (dayOfSeason(F.day) === 1 && before !== F.day) lines.push(`${SEASONS[sI]} begins. ${sI === 0 ? 'A new year.' : ''}`);
  const ready = F.plots.filter((p) => p.open && plotReady(p)).length; if (ready) lines.push(`${ready} plot${ready > 1 ? 's are' : ' is'} ready to harvest.`);
  ui.beep(420, 0.3); await say(['You sleep. Your team and Box are fully rested, and one level of slime shrink fades.'].concat(lines.length > 1 ? [lines.join('\n')] : lines.slice(0, 1)));
  save(); toast('Game saved.');
}
async function svcHouse() {
  const F = G.farm;
  for (;;) {
    const i = await choose(`Your farmhouse. Day ${F.day}, ${SEASONS[seasonOf(F.day)]}.`, ['Rest and recover (free, no day passes)', 'Sleep (pass a day, save)', 'Farm ledger', 'Monster Box', 'Save game', 'Leave']);
    if (i === 0) { for (const u of allUnits()) REC(u); refreshLead(); ui.beep(620, 0.2); await say('Everyone is fully rested. (Slimes stay shrunk until you sleep or visit the Inn.)'); }
    else if (i === 1) await sleepNight(); else if (i === 2) await ledgerPanel();
    else if (i === 3) { await boxPanel(); farmView(); } else if (i === 4) await say(save() ? 'Game saved.' : 'Could not save (storage blocked).'); else break;
  }
}
function ledgerPanel() {
  return new Promise((resolve) => {
    const F = G.farm, us = allUnits(), ws = us.filter((u) => u.work), upkeep = ws.reduce((a, u) => a + upkeepNeed(u), 0);
    const m = panel(`<h2>Farm ledger <small>Day ${F.day} · ${SEASONS[seasonOf(F.day)]} ${dayOfSeason(F.day)}/28</small></h2>
      <div class="li2"><b>Materials and food</b><br>${esc(matLine(F))}</div>
      <div class="li2"><b>Feed</b> Farm Feed ${F.feed} · Rich Feed ${F.rich} · Quick Seeds ${F.seeds}</div>
      <div class="li2"><b>Blueprints</b> 1: ${F.bp[1]} · 2: ${F.bp[2]} · 3: ${F.bp[3]}</div>
      <div class="li2"><b>Workers</b> ${ws.length} at work, eating ${upkeep} food a day.${ws.length ? '<br>' + ws.map((u) => `${esc(u.name)} Lv${u.level}: ${esc(siteName(u.work.site))} (${JOB_NAME[u.work.job]})${u.idle ? ' · settling in' : ''}`).join('<br>') : ''}</div>
      <div class="li2"><b>Workshop queue</b> ${F.queue.length ? F.queue.map((q) => `${esc(DATA.items[q.id].name)} (${q.left <= 0 ? 'ready, bag full' : q.left + ' d'})`).join(', ') : 'empty'}</div>
      <div class="row"><button id="cl">Back</button></div>`, resolve);
    m.querySelector('#cl').onclick = closePanel;
  });
}

// ---------- plots and sites ----------
function workerRows(site) {
  const F = G.farm, ws = workersAt(allUnits(), site), n = slotCount(F, site);
  return `<h3>Workers <small>${ws.length}/${n}</small></h3><div class="list">${ws.map((u) => `<div class="li"><b>${esc(u.name)}</b> <small>Lv${u.level} ${elName(u.element)} · ${JOB_NAME[u.work.job]} · eats ${upkeepNeed(u)}/day${u.idle ? ' · settling in (1 day)' : ''}</small><button data-do="off" data-u="${u.uid}">Take off</button></div>`).join('') || '<p class="mini">Nobody is working here.</p>'}</div>${ws.length < n ? '<div class="row"><button data-do="assign">Put a monster to work</button></div>' : ''}`;
}
async function assignPicker(site) {
  const F = G.farm, us = allUnits(), cands = G.box.filter((u) => !u.lost && !u.work).map((u) => ({ u, r: canWorkAt(F, us, u, site) }));
  if (!cands.length) { await say('Nobody is waiting in the Monster Box. Send a monster to the Box at the Inn or the farmhouse first.'); return; }
  await loopPanel(() => `<h2>Put to work: ${esc(siteName(site))}</h2><p class="mini">Only monsters from the Box can work. Family monsters do their own job; slimes and golems can take any, at half rate. An element match doubles output. A new worker settles in for a day.</p><div class="list">${cands.map(({ u, r }, i) => `<div class="li"><b>${esc(u.name)}</b> <small>Lv${u.level} ${elName(u.element)} ${u.line}${DATA.creatures[u.creature_id].job ? ' · ' + JOB_NAME[DATA.creatures[u.creature_id].job] : ' · any job'}${r.ok ? '' : ' · ' + esc(r.why)}</small>${r.ok ? r.jobs.map((j) => `<button data-do="pick" data-i="${i}" data-j="${j}">${JOB_NAME[j]}</button>`).join('') : '<button disabled>No</button>'}</div>`).join('')}</div><div class="row"><button id="cl">Back</button></div>`,
  (d) => { if (d.do === 'pick') { const c = cands[+d.i]; const r = assignWorker(F, us, c.u, site, d.j); if (r.ok) { ui.beep(560, 0.1); farmView(); } else toast(r.why); } });
}
async function plotPanel(i) {
  const F = G.farm;
  await loopPanel(() => {
    const p = F.plots[i], season = seasonOf(F.day), up = plotPrice(F, i);
    let head;
    if (p.crop && plotReady(p)) head = `<p><b>${esc(matName(p.crop))}</b> is ready.</p><div class="row"><button data-do="harvest">Harvest (${PLOT_YIELD[p.lvl - 1]} +)</button></div>`;
    else if (p.crop) head = `<p><b>${esc(matName(p.crop))}</b> is growing: ${p.left} more night${p.left === 1 ? '' : 's'}.</p>`;
    else {
      const opts = Object.keys(CROPS).filter((k) => CROPS[k].s === season);
      head = `<p class="mini">Planting uses one of the crop itself. It is ${SEASONS[season]}: only ${SEASONS[season]} crops will take.</p><div class="list">${opts.map((k) => `<div class="li"><b>${esc(matName(k))}</b> <small>${CROPS[k].d} nights · you hold ${haveMat(F, k)}</small><button data-do="plant" data-k="${k}" ${haveMat(F, k) < 1 ? 'disabled' : ''}>Plant</button>${F.seeds > 0 ? `<button data-do="plant" data-k="${k}" data-q="1" ${haveMat(F, k) < 1 ? 'disabled' : ''}>Quick Seed</button>` : ''}</div>`).join('')}</div>`;
    }
    const upRow = up ? `<div class="row"><button data-do="up" ${whyNotPay(F, G.gold, up) ? 'disabled' : ''}>${p.open ? `Level up to ${p.lvl + 1}` : 'Unlock'}</button><small>${up.gold} Gold · ${up.n} ${esc(matName(up.mat))} · Blueprint ${up.bp}${whyNotPay(F, G.gold, up) ? ' · ' + colorText(false, whyNotPay(F, G.gold, up)) : ''}</small></div>` : '';
    return `<h2>Plot ${i + 1} <small>Level ${p.lvl} · harvest ${PLOT_YIELD[p.lvl - 1]} · ${SEASONS[season]}</small></h2>${head}${workerRows('plot' + i)}${upRow}<div class="row"><button id="cl">Done</button></div>`;
  }, async (d) => {
    const us = allUnits();
    if (d.do === 'harvest') { const r = harvestPlot(F, us, i); if (r.ok) { ui.beep(640, 0.12); toast(`Harvested ${r.n} ${matName(r.crop)}.`); farmView(); } }
    else if (d.do === 'plant') { const r = plantCrop(F, us, i, d.k, !!d.q); if (r.ok) { ui.beep(480, 0.1); farmView(); } else toast(r.why); }
    else if (d.do === 'off') { const u = us.find((x) => x.uid === d.u); if (u) { unassignWorker(u); farmView(); } }
    else if (d.do === 'assign') await assignPicker('plot' + i);
    else if (d.do === 'up') { const r = upgradePlot(F, i, G.gold); if (r.ok) { G.gold -= r.gold; ui.beep(700, 0.15); farmView(); } else toast(r.why); }
  });
}
async function sitePanel(id) {
  const F = G.farm, S = SITES[id]; let tab = 'main';
  await loopPanel(() => {
    const lv = F.built[id], up = lv < 3 ? sitePrice(id, lv + 1) : null, us = allUnits();
    let extra = '';
    if (id === 'gather') extra = `<div class="row"><button data-do="gather" ${F.gathered === F.day ? 'disabled' : ''}>${F.gathered === F.day ? 'Gathered today' : 'Gather materials'}</button></div>`;
    else if (id === 'market') extra = `<p class="mini">Town prices are ${Math.round(merchantDiscount(F, us) * 100)}% cheaper while your merchants work.</p>`;
    else if (id === 'workshop') {
      const ids = Object.keys(RECIPES);
      extra = `<h3>Queue <small>${F.queue.length}/${lv * 2}</small></h3><p class="mini">${F.queue.length ? F.queue.map((q) => `${esc(DATA.items[q.id].name)} (${q.left <= 0 ? 'bag full' : q.left + ' d'})`).join(', ') : 'Nothing is being made.'}</p><h3>Craft (free, materials only)</h3><div class="list">${ids.map((k) => { const why = farmCraftWhy(F, us, k, G.inv); return `<div class="li"><b>${esc(DATA.items[k].name)}</b> <small>${esc(matsText(RECIPES[k]))} · ${RECIPES[k].days} day${RECIPES[k].days > 1 ? 's' : ''}${why ? ' · ' + colorText(false, why) : ''}</small><button data-do="craft" data-k="${k}" ${why ? 'disabled' : ''}>Start</button></div>`; }).join('')}</div>`;
    }
    const upRow = up ? `<div class="row"><button data-do="up" ${whyNotPay(F, G.gold, up) ? 'disabled' : ''}>Upgrade to level ${lv + 1}</button><small>${up.gold} Gold · ${up.n} ${esc(matName(up.mat))} · Blueprint ${up.bp}${whyNotPay(F, G.gold, up) ? ' · ' + colorText(false, whyNotPay(F, G.gold, up)) : ''}</small></div>` : '';
    return `<h2>${esc(S.name)} <small>Level ${lv}</small></h2><p class="mini">${esc(S.blurb)}</p>${extra}${workerRows(id)}${upRow}<div class="row"><button id="cl">Done</button></div>`;
  }, async (d) => {
    const us = allUnits();
    if (d.do === 'gather') { const r = gatherMats(F, us); if (r.ok) { ui.beep(640, 0.12); toast(`Gathered: ${Object.entries(r.got).map(([k, n]) => `${n} ${matName(k)}`).join(', ')}`); } else toast(r.why); }
    else if (d.do === 'craft') { const r = startFarmCraft(F, us, d.k, G.inv); if (r.ok) { ui.beep(560, 0.1); toast(`Started ${DATA.items[d.k].name}: ready in ${r.days} night${r.days > 1 ? 's' : ''}.`); } else toast(r.why); }
    else if (d.do === 'off') { const u = us.find((x) => x.uid === d.u); if (u) { unassignWorker(u); farmView(); } }
    else if (d.do === 'assign') await assignPicker(id);
    else if (d.do === 'up') { const r = buildSiteLevel(F, id, G.gold); if (r.ok) { G.gold -= r.gold; ui.beep(700, 0.15); farmView(); } else toast(r.why); }
  });
  return tab;
}
// the builder's board near the house: the whole farm's build and upgrade list
async function builderBoard() {
  const F = G.farm; hintCard('town_stall');
  await loopPanel(() => {
    const row = (title, sub, up, key, label, lvText, tail) => { const why = up ? whyNotPay(F, G.gold, up) : ''; return `<div class="li"><b>${esc(title)}</b> <small>${esc(lvText)}${up ? ` · ${up.gold} Gold · ${up.n} ${esc(matName(up.mat))} · Blueprint ${up.bp}${why ? ' · ' + colorText(false, why) : ''}` : (tail || ' · maxed')}</small>${up ? `<button data-do="${key}" ${why ? 'disabled' : ''}>${label}</button>` : `<button disabled>${tail ? 'Locked' : 'Max'}</button>`}</div>`; };
    const sites = SITE_IDS.map((id) => row(SITES[id].name, '', F.built[id] < 3 ? sitePrice(id, F.built[id] + 1) : null, 'b:' + id, F.built[id] ? `Level ${F.built[id] + 1}` : 'Build', F.built[id] ? `Level ${F.built[id]}` : 'Not built')).join('');
    const plots = F.plots.map((p, i) => { const up = plotPrice(F, i); return up ? row(`Plot ${i + 1}`, '', up, 'p:' + i, p.open ? `Level ${p.lvl + 1}` : 'Unlock', p.open ? `Level ${p.lvl}` : 'Locked') : row(`Plot ${i + 1}`, '', null, 'x', '', p.open ? `Level ${p.lvl}` : 'Locked', p.open ? '' : ' · unlock the previous plot first'); }).join('');
    return `<h2>Builder's board <small>${G.gold} Gold</small></h2><p class="mini">Every build or upgrade costs Gold, materials and a blueprint (General stall in town). Materials: ${esc(matLine(F))}. Blueprints: ${F.bp[1]} / ${F.bp[2]} / ${F.bp[3]}.</p><h3>Buildings</h3><div class="list">${sites}</div><h3>Plots</h3><div class="list">${plots}</div><div class="row"><button id="cl">Done</button></div>`;
  }, (d) => {
    const k = d.do || ''; let r;
    if (k.startsWith('b:')) r = buildSiteLevel(F, k.slice(2), G.gold); else if (k.startsWith('p:')) r = upgradePlot(F, +k.slice(2), G.gold); else return;
    if (r.ok) { G.gold -= r.gold; ui.beep(700, 0.15); farmView(); toast('Done.'); } else toast(r.why);
  });
}
// ---------- dispatcher ----------
const SERVICES = { inn: () => enterInn(), alchemist: svcAlchemist, toolsmith: svcToolsmith, general: svcGeneral, provisioner: svcProvisioner, market: svcMarket, broker: svcBroker, caravan: svcCaravan, tavern: svcTavern, library: svcLibrary, gambler: svcGambler, board: svcBoard, house: svcHouse, site: (door) => sitePanel(door.site) };
async function enterService(door) {
  const f = door.front; lock();
  try { await SERVICES[door.svc](door); } finally { world.teleport(f[0], f[1], 's'); unlock(); }
  await questTick();
}
