// ui.js — HUD, quest log, backpack/craft/skill panels, minimap and title/game-over screens.
// The HUD is DOM so it stays crisp at any zoom; the world itself is canvas.
import { ITEMS, RECIPES } from './items.js';
import { LEVEL_UPGRADES } from './player.js';

export const QUESTS = [
  { id: 'wood', text: 'Gather 10 Wood', done: (g) => g.stats.woodGathered >= 10 },
  { id: 'fire', text: 'Build a Campfire (craft + key 7)', done: (g) => g.stats.firesBuilt >= 1 },
  { id: 'spear', text: 'Craft an Ember Spear', done: (g) => g.player.hasSpear },
  { id: 'night', text: 'Survive Night 1', done: (g) => g.clock.day >= 2 },
  { id: 'titan', text: 'Slay the Ash Titan (Night 3)', done: (g) => g.stats.titanSlain },
  { id: 'beacon', text: 'Light the Beacon at the stone circle', done: (g) => g.stats.beaconLit },
];

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game) {
    this.g = game;
    this.logLines = [];
    this.panelTab = 'bag';
    this.toastTimer = null;
    $('panel-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      this.panelTab = b.dataset.tab;
      document.querySelectorAll('#panel-tabs button').forEach(x => x.classList.toggle('active', x === b));
      this.renderPanel();
    });
  }
  setBar(id, cur, max) {
    const el = $(id);
    const fill = el.querySelector('.fill');
    fill.style.width = Math.max(0, Math.min(100, cur / max * 100)) + '%';
    el.querySelector('.val').textContent = Math.ceil(cur) + ' / ' + max;
  }
  update() {
    const p = this.g.player, c = this.g.clock, w = this.g.weather;
    this.setBar('bar-hp', p.hp, p.maxHp);
    this.setBar('bar-hunger', p.hunger, p.maxHunger);
    this.setBar('bar-thirst', p.thirst, p.maxThirst);
    this.setBar('bar-warmth', p.warmth, p.maxWarmth);
    this.setBar('bar-stamina', p.stamina, p.maxStamina);
    $('day-label').textContent = 'DAY ' + c.day;
    $('time-label').textContent = c.phase;
    $('sun-moon').textContent = c.isNight ? (c.isDeepNight ? '🌙' : '🌛') : (c.phase === 'Dawn' ? '🌅' : c.phase === 'Dusk' ? '🌇' : '☀️');
    $('weather-label').textContent = w.icon + ' ' + w.name;
    const biome = this.g.biomeAtPlayer();
    $('temp-label').textContent = this.g.temperature() + '°C · ' + biome.name;
    // Boss bar
    const titan = this.g.enemies.find(e => e.type === 'titan');
    $('boss-bar').classList.toggle('hidden', !titan);
    if (titan) $('boss-bar').querySelector('.fill').style.width = (titan.hp / titan.maxHp * 100) + '%';
    // Quests
    const ul = $('quest-list');
    ul.innerHTML = QUESTS.map((q, i) => {
      const done = q.done(this.g);
      const prevDone = i === 0 || QUESTS[i - 1].done(this.g);
      const cls = done ? 'done' : prevDone ? 'active' : 'locked';
      return `<li class="${cls}">${done ? '✔' : prevDone ? '➤' : '·'} ${q.text}</li>`;
    }).join('');
    // Hotbar
    const hb = $('hotbar');
    if (!hb.children.length) this.buildHotbar();
    [...hb.children].forEach((slot, i) => {
      const id = this.g.hotbarIds[i];
      const count = id ? this.g.inv.count(id) : 0;
      const has = id ? (count > 0 || ['axe', 'pickaxe', 'spear', 'torch'].includes(id) && this.g.player['has' + id[0].toUpperCase() + id.slice(1)]) : false;
      slot.classList.toggle('sel', this.g.selected === i);
      slot.style.opacity = has ? 1 : 0.45;
      slot.querySelector('.cnt').textContent = count > 1 ? count : (count === 1 && !['axe', 'pickaxe', 'spear', 'torch'].includes(id) ? '1' : '');
    });
    this.drawMinimap();
  }
  buildHotbar() {
    const hb = $('hotbar');
    hb.innerHTML = '';
    this.g.hotbarIds.forEach((id, i) => {
      const d = document.createElement('div');
      d.className = 'slot';
      const short = { axe: 'Axe', pickaxe: 'Pick', spear: 'Spear', torch: 'Torch', berry: 'Berry', cooked: 'Meat', bandage: 'Aid', campfire: 'Fire', wall: 'Wall', tent: 'Tent' }[id] || id;
      d.innerHTML = `<span class="key">${i + 1}</span><span class="ico">${ITEMS[id].icon}</span><span class="nm">${short}</span><span class="cnt"></span>`;
      d.addEventListener('click', () => this.g.selectSlot(i));
      hb.appendChild(d);
    });
  }
  drawMinimap() {
    const mm = $('minimap').getContext('2d');
    const S = 180, k = S / 3200;
    mm.clearRect(0, 0, S, S);
    // Biomes as soft blobs
    const spots = [
      ['#5d8a4a', 1600, 1600, 620], ['#3f7d8c', 420, 1500, 520], ['#dfe8ee', 1600, 330, 560],
      ['#4a3630', 2780, 1600, 560], ['#7a7468', 1600, 2850, 560], ['#3f6b35', 900, 800, 520],
      ['#3f6b35', 2350, 2350, 520],
    ];
    for (const [c, x, y, r] of spots) { mm.fillStyle = c; mm.beginPath(); mm.arc(x * k, y * k, r * k, 0, 7); mm.fill(); }
    // Structures, stone circle, player, enemies
    mm.fillStyle = '#ffb347';
    for (const s of this.g.structures) { mm.beginPath(); mm.arc(s.x * k, s.y * k, 3, 0, 7); mm.fill(); }
    mm.fillStyle = '#ffe9a8'; mm.beginPath(); mm.arc(1600 * k, 560 * k, 4, 0, 7); mm.fill();
    mm.fillStyle = '#ff5b4d';
    for (const e of this.g.enemies) { mm.beginPath(); mm.arc(e.x * k, e.y * k, 2.5, 0, 7); mm.fill(); }
    mm.fillStyle = '#fff'; mm.strokeStyle = '#000'; mm.lineWidth = 1.5;
    mm.beginPath(); mm.arc(this.g.player.x * k, this.g.player.y * k, 4, 0, 7); mm.fill(); mm.stroke();
  }
  log(msg) {
    this.logLines.push(msg);
    if (this.logLines.length > 5) this.logLines.shift();
    $('log').innerHTML = this.logLines.map(l => `<div>${l}</div>`).join('');
  }
  toast(msg, ms = 2600) {
    const t = $('toast');
    t.textContent = msg; t.style.opacity = 1;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.style.opacity = 0; }, ms);
  }
  openPanel(tab = 'bag') {
    this.panelTab = tab;
    document.querySelectorAll('#panel-tabs button').forEach(x => x.classList.toggle('active', x.dataset.tab === tab));
    $('panel').classList.remove('hidden');
    this.renderPanel();
  }
  closePanel() { $('panel').classList.add('hidden'); }
  panelOpen() { return !$('panel').classList.contains('hidden'); }
  renderPanel() {
    const body = $('panel-body');
    const p = this.g.player, inv = this.g.inv;
    if (this.panelTab === 'bag') {
      $('panel-title').textContent = '🎒 BACKPACK — ' + inv.total() + ' / ' + p.invCap() + ' items · Level ' + p.level + ' · ' + p.xp + '/' + p.xpNext + ' XP';
      const cells = inv.entries().map(([id, n]) => {
        const it = ITEMS[id];
        return `<div class="inv-cell" data-id="${id}"><div class="ico">${it.icon}</div><div class="nm">${it.name}</div><div class="ct">×${n}</div></div>`;
      }).join('');
      body.innerHTML = cells || '<p>Your pack is empty. Chop, mine and forage — press E near trees, rocks and bushes.</p>';
      body.querySelectorAll('.inv-cell').forEach(c => c.addEventListener('click', () => {
        if (p.eat(c.dataset.id)) { inv.remove(c.dataset.id, 1); this.g.sounds.eat(); this.log('Ate ' + ITEMS[c.dataset.id].name + '.'); this.renderPanel(); this.update(); }
        else this.log(ITEMS[c.dataset.id].name + ' cannot be eaten.');
      }));
    } else if (this.panelTab === 'craft') {
      $('panel-title').textContent = '🔨 CRAFTING — gather, then build';
      body.innerHTML = RECIPES.map(r => {
        const can = inv.has(r.cost);
        const nearFire = r.id === 'stew' || r.id === 'cooked';
        const fireOk = !nearFire || this.g.nearFire();
        const cost = Object.entries(r.cost).map(([id, n]) => `${ITEMS[id].icon} ${n} ${ITEMS[id].name} (${inv.count(id)})`).join(' + ');
        return `<div class="recipe ${can && fireOk ? 'can' : ''}"><div><b>${ITEMS[r.result].icon} ${r.name}</b><br><small>${cost}</small><br><small>${r.note}${nearFire && !fireOk ? ' — needs a campfire nearby!' : ''}</small></div><button data-r="${r.id}" ${can && fireOk ? '' : 'disabled'}>Craft</button></div>`;
      }).join('');
      body.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { this.g.craft(b.dataset.r); this.renderPanel(); }));
    } else {
      $('panel-title').textContent = '⭐ SKILLS — Level ' + p.level + ' · ' + p.skillPoints + ' point(s) to spend';
      body.innerHTML = LEVEL_UPGRADES.map(u => {
        const owned = !!p.upgrades[u.id];
        return `<div class="skill-row"><b>${u.name}</b> — ${u.desc}<br><button data-u="${u.id}" ${owned || p.skillPoints < 1 ? 'disabled' : ''} style="margin-top:4px;background:#ffb347;border:none;border-radius:6px;padding:5px 12px;font-weight:700;cursor:pointer">${owned ? '✔ Learned' : 'Learn (1 pt)'}</button></div>`;
      }).join('');
      body.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { if (p.applyUpgrade(b.dataset.u)) { this.g.sounds.level(); this.log('Learned ' + b.dataset.u + '!'); } this.renderPanel(); this.update(); }));
    }
  }
  showScreen(html) { $('screen').classList.remove('hidden'); $('screen-inner').innerHTML = html; }
  hideScreen() { $('screen').classList.add('hidden'); }
  titleScreen() {
    this.showScreen(`
      <h1>EMBERMOOR</h1><h2>SURVIVE THE ASHFALL</h2>
      <p>You wake in a valley that never stopped burning. By day, gather wood, stone and food.
      By night, wolves, wraiths and worse come hunting — and on the <b>third night the Ash Titan wakes</b>.</p>
      <p class="goal">🏆 WIN: slay the Titan, then light the Beacon at the stone circle.<br>💀 LOSE: your health reaches zero. Survive 5 days.</p>
      <div class="controls">⌨️ <b>WASD / Arrows</b> move · <b>Shift</b> sprint · <b>Mouse</b> aim, <b>Click</b> attack<br>
      <b>E</b> gather / chop / mine · <b>Q</b> eat selected food · <b>1–0</b> hotbar · <b>C</b> craft · <b>Tab</b> backpack · <b>M</b> mute</div>
      <br><button class="big-btn" id="start-btn">▶ &nbsp;ENTER THE VALLEY</button>
      <p style="font-size:12px;color:#9a8f78;margin-top:14px">An original game — art, names and music made for this valley. No network, no downloads.</p>`);
    document.getElementById('start-btn').addEventListener('click', () => this.g.startGame());
  }
  gameOverScreen(days, kills, score) {
    this.showScreen(`
      <h1 style="color:#e74c3c">YOU FELL</h1><h2>THE ASH CLAIMS ANOTHER</h2>
      <p class="stat-line">🌅 Days survived: <b>${days}</b> &nbsp;·&nbsp; ⚔️ Kills: <b>${kills}</b> &nbsp;·&nbsp; 🏆 Score: <b>${score}</b></p>
      <p>The valley keeps your spear as a warning to the next survivor.</p>
      <button class="big-btn" id="retry-btn">↻ &nbsp;TRY AGAIN</button>`);
    document.getElementById('retry-btn').addEventListener('click', () => this.g.restart());
  }
  victoryScreen(days, kills, score) {
    this.showScreen(`
      <h1 style="color:#2ecc71">THE BEACON BURNS</h1><h2>RESCUE IS COMING — YOU SURVIVED</h2>
      <p class="stat-line">🌅 Days survived: <b>${days}</b> &nbsp;·&nbsp; ⚔️ Kills: <b>${kills}</b> &nbsp;·&nbsp; 🏆 Score: <b>${score}</b></p>
      <p>The Titan is ash, the Beacon is lit, and the valley is yours. Embermoor remembers its survivors.</p>
      <button class="big-btn" id="again-btn">↻ &nbsp;PLAY AGAIN</button>`);
    document.getElementById('again-btn').addEventListener('click', () => this.g.restart());
  }
}
