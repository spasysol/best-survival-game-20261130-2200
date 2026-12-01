// main.js — Embermoor: boot, game loop, camera, rendering, combat, gathering and building.
// A complete survival game in one valley: day/night, hunger/thirst/warmth, inventory,
// crafting, five enemy kinds, six biomes, weather, quests, levels and a win condition.
import { buildWorld, biomeAt, clockInfo, pickWeather, mulberry32, WORLD_W, WORLD_H, DAY_LENGTH, BIOMES } from './world.js';
import { Player } from './player.js';
import { Inventory, RECIPES, HOTBAR, ITEMS, gatherYield } from './items.js';
import { Enemy, spawnForTime, spawnTitan } from './enemies.js';
import { SoundBank } from './audio.js';
import { UI } from './ui.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const VW = 1280, VH = 720;

class Game {
  constructor() {
    this.world = buildWorld(20261130);
    this.rnd = mulberry32(777);
    this.player = new Player(1600, 1600);
    this.inv = new Inventory();
    this.enemies = [];
    this.structures = []; // {kind:'fire'|'wall'|'tent'|'beacon', x, y, hp, lit}
    this.particles = [];
    this.drops = []; // {id, x, y, n}
    this.time = 0; // seconds since dawn day 1
    this.clock = clockInfo(0);
    this.weather = pickWeather(this.rnd, 1);
    this.weatherTimer = DAY_LENGTH / 2;
    this.spawnTimer = 6;
    this.state = 'title'; // title | playing | dead | won
    this.paused = false;
    this.hotbarIds = HOTBAR;
    this.selected = 2; // spear slot
    this.keys = {};
    this.mouse = { x: VW / 2, y: VH / 2, down: false };
    this.cam = { x: 1600, y: 1600 };
    this.stats = { woodGathered: 0, firesBuilt: 0, titanSlain: false, beaconLit: false };
    this.titanSpawned = false;
    this.sounds = new SoundBank();
    this.ui = new UI(this);
    this.shake = 0;
    this.gatherTarget = null; this.gatherProg = 0;
    this.score = 0;
    this.last = performance.now();
    this.bindInput();
    this.ui.titleScreen();
    this.ui.update();
    requestAnimationFrame((t) => this.loop(t));
  }

  // ---------- lifecycle ----------
  startGame() {
    this.sounds.ensure();
    this.state = 'playing';
    this.ui.hideScreen();
    this.ui.log('🌅 Day 1 — gather wood and stone before dark.');
    this.ui.toast('DAY 1 — GATHER BEFORE DARK', 3200);
  }
  restart() {
    const fresh = new Game();
    Object.assign(this, fresh);
    this.ui = fresh.ui; this.ui.g = this;
    this.ui.titleScreen();
  }
  scoreNow() {
    const questsDone = [this.stats.woodGathered >= 10, this.stats.firesBuilt >= 1, this.player.hasSpear,
      this.clock.day >= 2, this.stats.titanSlain, this.stats.beaconLit].filter(Boolean).length;
    return this.clock.day * 100 + this.player.kills * 15 + questsDone * 50 + this.player.level * 25;
  }
  gameOver() {
    this.state = 'dead';
    this.sounds.hurt();
    this.ui.gameOverScreen(this.clock.day, this.player.kills, this.scoreNow());
  }
  victory() {
    this.state = 'won';
    this.sounds.win();
    this.ui.victoryScreen(this.clock.day, this.player.kills, this.scoreNow());
  }

  // ---------- helpers ----------
  biomeAtPlayer() { return BIOMES[biomeAt(this.player.x, this.player.y)]; }
  temperature() {
    const b = this.biomeAtPlayer();
    let t = b.temp + (this.clock.isNight ? -8 : 0) - this.weather.cold;
    if (this.nearFire()) t += 12;
    return Math.round(t);
  }
  nearFire() {
    return this.structures.some(s => s.kind === 'fire' && Math.hypot(s.x - this.player.x, s.y - this.player.y) < 150);
  }
  nearStructure(kind, r = 160) {
    return this.structures.find(s => s.kind === kind && Math.hypot(s.x - this.player.x, s.y - this.player.y) < r);
  }
  selectSlot(i) {
    this.selected = i;
    const id = this.hotbarIds[i];
    if (id === 'torch') { this.player.torchLit = !this.player.torchLit && this.inv.count('torch') > 0; }
    this.ui.update();
  }
  craft(id) {
    const r = RECIPES.find(x => x.id === id);
    if (!r || !this.inv.take(r.cost)) return;
    this.inv.add(r.result, 1);
    if (id === 'spear') this.player.hasSpear = true;
    if (id === 'axe') this.player.hasAxe = true;
    if (id === 'pickaxe') this.player.hasPick = true;
    this.sounds.craft();
    this.ui.log('🔨 Crafted ' + ITEMS[r.result].name + '.');
    this.ui.update();
  }

  // ---------- input ----------
  bindInput() {
    addEventListener('keydown', (e) => {
      this.keys[e.key.toLowerCase()] = true;
      if (e.key === 'Tab') { e.preventDefault(); this.togglePanel('bag'); }
      if (e.key.toLowerCase() === 'c') this.togglePanel('craft');
      if (e.key.toLowerCase() === 'm') { this.sounds.muted = !this.sounds.muted; this.ui.log(this.sounds.muted ? '🔇 Sound off.' : '🔊 Sound on.'); }
      if (e.key.toLowerCase() === 'e') this.tryGather();
      if (e.key.toLowerCase() === 'q') this.eatSelected();
      if (e.key === 'Escape') this.ui.closePanel();
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 9) this.selectSlot(n - 1);
      if (e.key === '0') this.selectSlot(9);
    });
    addEventListener('keyup', (e) => { this.keys[e.key.toLowerCase()] = false; });
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (VW / r.width);
      this.mouse.y = (e.clientY - r.top) * (VH / r.height);
    });
    canvas.addEventListener('mousedown', (e) => { this.mouse.down = true; if (e.button === 0) this.attack(); });
    addEventListener('mouseup', () => { this.mouse.down = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  togglePanel(tab) {
    if (this.state !== 'playing') return;
    if (this.ui.panelOpen()) this.ui.closePanel();
    else this.ui.openPanel(tab);
  }
  eatSelected() {
    const id = this.hotbarIds[this.selected];
    if (['berry', 'cooked', 'bandage'].includes(id) && this.inv.count(id) > 0) {
      if (id === 'bandage' && this.player.hp >= this.player.maxHp) return;
      if (this.player.eat(id)) { this.inv.remove(id, 1); this.sounds.eat(); this.ui.log('Ate ' + ITEMS[id].name + '.'); this.ui.update(); }
    }
  }
  attack() {
    const p = this.player;
    if (this.state !== 'playing' || p.attackCd > 0) return;
    p.attackCd = 0.42; p.swing = 1;
    const wx = this.cam.x - VW / 2 + this.mouse.x, wy = this.cam.y - VH / 2 + this.mouse.y;
    p.angle = Math.atan2(wy - p.y, wx - p.x);
    const dmg = p.damage + (p.hasSpear && this.selected === 2 ? 12 : 0) + (this.selected === 0 && p.hasAxe ? 2 : 0);
    let hitAny = false;
    for (const e of [...this.enemies]) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < p.reach + e.r + 26) {
        const ang = Math.atan2(e.y - p.y, e.x - p.x);
        let diff = Math.abs(ang - p.angle); if (diff > Math.PI) diff = 2 * Math.PI - diff;
        if (diff < 1.3) {
          hitAny = true;
          this.sounds.hit();
          this.burst(e.x, e.y, '#ffd166', 8);
          if (e.hurt(dmg)) {
            this.enemies.splice(this.enemies.indexOf(e), 1);
            p.kills++; p.gainXp(e.xp);
            this.dropLoot(e);
            this.ui.log(`⚔️ Slew ${e.name} (+${e.xp} XP).`);
            if (e.type === 'titan') { this.stats.titanSlain = true; this.ui.toast('👹 THE ASH TITAN FALLS!', 4000); this.sounds.roar(); }
            if (p.skillPoints > 0) this.ui.log('⭐ Level up! Press C → Skills to spend a point.');
          }
        }
      }
    }
    // Chopping / mining with a click also works on nodes in reach.
    for (const n of this.world.nodes) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < p.reach + n.r + 20) { this.hitNode(n); hitAny = true; break; }
    }
    if (!hitAny) this.sounds.blip(200, 0.05, 'sine', 0.03);
    this.ui.update();
  }
  hitNode(n) {
    const p = this.player;
    const tool = (n.gives === 'wood' && p.hasAxe) || ((n.gives === 'stone' || n.gives === 'iron' || n.gives === 'ember') && p.hasPick);
    n.hp -= tool ? 2 : 1;
    this.sounds.chop();
    this.burst(n.x, n.y - 10, '#d8c9a3', 5);
    if (n.hp <= 0) {
      const got = gatherYield(n, tool);
      this.inv.add(n.gives, got);
      if (n.gives === 'wood') this.stats.woodGathered += got;
      this.ui.log(`+${got} ${ITEMS[n.gives].name}.`);
      this.sounds.pickup();
      p.gainXp(2);
      this.world.nodes.splice(this.world.nodes.indexOf(n), 1);
      this.burst(n.x, n.y, '#a8d08d', 10);
    }
    this.ui.update();
  }
  tryGather() {
    // E: harvest the nearest node, or pick up a drop, or sleep in a tent.
    const p = this.player;
    const tent = this.nearStructure('tent', 90);
    if (tent) { this.sleepInTent(); return; }
    for (const d of [...this.drops]) {
      if (Math.hypot(d.x - p.x, d.y - p.y) < 60) {
        this.inv.add(d.id, d.n); this.drops.splice(this.drops.indexOf(d), 1);
        this.sounds.pickup(); this.ui.log(`Picked up ${d.n}× ${ITEMS[d.id].name}.`); this.ui.update(); return;
      }
    }
    let best = null, bd = 90;
    for (const n of this.world.nodes) {
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < bd) { bd = d; best = n; }
    }
    if (best) this.hitNode(best);
    else this.ui.log('Nothing to gather here — walk to a tree, rock or bush.');
  }
  dropLoot(e) {
    const table = { wolf: [['meat', 2], ['hide', 1], ['bone', 1]], crawler: [['ember', 1], ['bone', 2]], bat: [['mushroom', 2]], wraith: [['ember', 2], ['herb', 1]], titan: [['ember', 5], ['iron', 4]] };
    for (const [id, n] of table[e.type] || []) this.drops.push({ id, x: e.x + (Math.random() - 0.5) * 40, y: e.y + (Math.random() - 0.5) * 40, n });
  }
  sleepInTent() {
    // Skip to dawn, restore health. Sleeping costs the night — and the Titan still comes.
    const f = (this.time % DAY_LENGTH) / DAY_LENGTH;
    const toDawn = f < 0.75 ? 0 : (1 - f) * DAY_LENGTH + 4;
    this.time += toDawn;
    this.player.heal(20);
    this.player.hunger = Math.max(20, this.player.hunger - 15);
    this.ui.log('⛺ Slept through the night. +20 health.');
    this.ui.toast('☀️ DAWN — DAY ' + this.clock.day, 2600);
    this.ui.update();
  }
  placeSelected() {
    const id = this.hotbarIds[this.selected];
    const p = this.player;
    if (id === 'campfire' && this.inv.count('campfire') > 0) {
      this.inv.remove('campfire', 1);
      this.structures.push({ kind: 'fire', x: p.x + Math.cos(p.angle) * 50, y: p.y + Math.sin(p.angle) * 50, r: 26, hp: 999 });
      this.stats.firesBuilt++;
      this.sounds.craft(); this.ui.log('🔥 Campfire built — warmth, light, cooking.');
    } else if (id === 'wall' && this.inv.count('wall') > 0) {
      this.inv.remove('wall', 1);
      this.structures.push({ kind: 'wall', x: p.x + Math.cos(p.angle) * 56, y: p.y + Math.sin(p.angle) * 56, r: 24, hp: 60 });
      this.sounds.craft(); this.ui.log('🧱 Palisade wall raised.');
    } else if (id === 'tent' && this.inv.count('tent') > 0) {
      this.inv.remove('tent', 1);
      this.structures.push({ kind: 'tent', x: p.x + Math.cos(p.angle) * 60, y: p.y + Math.sin(p.angle) * 60, r: 30, hp: 999 });
      this.sounds.craft(); this.ui.log('⛺ Tent pitched — press E beside it to sleep.');
    } else if (id === 'beacon' && this.inv.count('beacon') > 0) {
      const d = Math.hypot(p.x - 1600, p.y - 560);
      if (d > 160) { this.ui.toast('The Beacon belongs at the stone circle — north, marked on the map.', 3200); return; }
      if (!this.stats.titanSlain) { this.ui.toast('The Ash Titan still lives. Slay it first!', 3200); return; }
      this.inv.remove('beacon', 1);
      this.structures.push({ kind: 'beacon', x: 1600, y: 560, r: 30, hp: 999 });
      this.stats.beaconLit = true;
      this.victory();
    }
    this.ui.update();
  }

  // ---------- update ----------
  loop(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    if (this.state === 'playing' && !this.paused) this.update(dt);
    this.render();
    requestAnimationFrame((t2) => this.loop(t2));
  }
  update(dt) {
    const p = this.player;
    this.time += dt;
    const prevDay = this.clock.day;
    this.clock = clockInfo(this.time);
    if (this.clock.day !== prevDay) {
      p.daysSurvived = this.clock.day - 1;
      this.weather = pickWeather(this.rnd, this.clock.day);
      this.ui.toast('☀️ DAY ' + this.clock.day + ' — ' + this.weather.name, 3000);
      this.ui.log('🌅 Day ' + this.clock.day + ' dawns. ' + this.weather.name + '.');
      if (this.clock.day === 3 && !this.titanSpawned) {
        this.ui.log('👹 Something huge stirs in the north...');
      }
    }
    // Titan wakes at dusk of day 3.
    if (this.clock.day >= 3 && this.clock.f >= 0.75 && !this.titanSpawned) {
      this.titanSpawned = true;
      this.enemies.push(spawnTitan());
      this.ui.toast('👹 THE ASH TITAN WAKES — NORTH!', 4500);
      this.sounds.roar();
      this.ui.log('👹 The Ash Titan rises at the stone circle!');
    }
    // Weather timer
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) { this.weatherTimer = DAY_LENGTH / 2; this.weather = pickWeather(this.rnd, this.clock.day); }
    // Movement
    let mx = 0, my = 0;
    if (this.keys['w'] || this.keys['arrowup']) my -= 1;
    if (this.keys['s'] || this.keys['arrowdown']) my += 1;
    if (this.keys['a'] || this.keys['arrowleft']) mx -= 1;
    if (this.keys['d'] || this.keys['arrowright']) mx += 1;
    const sprint = (this.keys['shift']) && p.stamina > 5;
    if (mx || my) {
      const len = Math.hypot(mx, my); mx /= len; my /= len;
      const sp = p.speed * (sprint ? 1.45 : 1);
      const nx = p.x + mx * sp * dt, ny = p.y + my * sp * dt;
      if (!this.collides(nx, p.y)) p.x = nx;
      if (!this.collides(p.x, ny)) p.y = ny;
      p.x = Math.max(24, Math.min(WORLD_W - 24, p.x));
      p.y = Math.max(24, Math.min(WORLD_H - 24, p.y));
      p.moving = true; p.walkPhase += dt * 10;
      if (sprint) p.stamina = Math.max(0, p.stamina - dt * 18);
      const wx2 = this.cam.x - VW / 2 + this.mouse.x, wy2 = this.cam.y - VH / 2 + this.mouse.y;
      p.angle = Math.atan2(wy2 - p.y, wx2 - p.x);
    } else p.moving = false;
    // Lava hurts; ponds are drinkable.
    const biome = biomeAt(p.x, p.y);
    for (const h of this.world.hazards) {
      if (h.kind === 'lava' && Math.hypot(p.x - h.x, p.y - h.y) < h.r) { p.hp -= 8 * dt; p.hurtFlash = 0.2; }
    }
    const inWater = biome === 'lake' || this.world.ponds.some(w => Math.hypot(p.x - w.x, p.y - w.y) < w.r);
    p.tick(dt, {
      isNight: this.clock.isNight, isDeepNight: this.clock.isDeepNight,
      nearFire: this.nearFire(), inSnow: biome === 'snow', inWastes: biome === 'wastes',
      inWater, raining: this.weather.name === 'Light rain', cold: this.weather.cold,
    });
    if (p.hp <= 0) { this.gameOver(); return; }
    // Place with Space or F when a placeable is selected.
    if ((this.keys[' '] || this.keys['f']) && ['campfire', 'wall', 'tent', 'beacon'].includes(this.hotbarIds[this.selected])) {
      this.keys[' '] = false; this.keys['f'] = false;
      this.placeSelected();
    }
    // Enemies
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = this.clock.isNight ? 7 : 14;
      for (const e of spawnForTime(Math.random, this.clock.day, this.clock.isNight, this.clock.isDeepNight, p.x, p.y, this.enemies)) this.enemies.push(e);
    }
    const obstacles = this.structures.filter(s => s.kind === 'wall');
    for (const e of [...this.enemies]) {
      e.update(dt, p.x, p.y, obstacles);
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < e.r + p.r + 4 && e.attackCd <= 0) {
        e.attackCd = 0.9;
        const died = p.hurt(e.dmg);
        this.sounds.hurt(); this.shake = 6;
        this.ui.log(`💥 ${e.name} hit you for ${e.dmg}!`);
        if (died) { this.gameOver(); return; }
      }
      // Titan spits embers.
      if (e.type === 'titan' && e.spitCd <= 0 && d < 420) {
        e.spitCd = 2.2;
        this.particles.push({ kind: 'ember', x: e.x, y: e.y, vx: (p.x - e.x) / d * 260, vy: (p.y - e.y) / d * 260, life: 1.6, r: 7 });
        this.sounds.blip(300, 0.2, 'sawtooth', 0.08, -150);
      }
    }
    // Projectiles
    for (const pt of [...this.particles]) {
      if (pt.kind === 'ember') {
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
        if (Math.hypot(pt.x - p.x, pt.y - p.y) < p.r + pt.r) {
          p.hurt(10); this.sounds.hurt();
          this.particles.splice(this.particles.indexOf(pt), 1);
          if (p.hp <= 0) { this.gameOver(); return; }
        }
        if (pt.life <= 0) this.particles.splice(this.particles.indexOf(pt), 1);
      } else {
        pt.life -= dt;
        if (pt.life <= 0) this.particles.splice(this.particles.indexOf(pt), 1);
      }
    }
    // Campfire cooking aura + ambient particles
    if (Math.random() < dt * 2) {
      for (const s of this.structures) if (s.kind === 'fire') this.burst(s.x, s.y - 8, '#ff9a3c', 1, 60);
    }
    // Torch burns fiber slowly.
    if (p.torchLit && Math.random() < dt * 0.05 && this.inv.count('fiber') > 0) this.inv.remove('fiber', 1);
    this.sounds.music(dt, this.clock.isNight);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
    // Camera follows player.
    this.cam.x += (p.x - this.cam.x) * Math.min(1, dt * 5);
    this.cam.y += (p.y - this.cam.y) * Math.min(1, dt * 5);
    this.ui.update();
  }
  collides(x, y) {
    for (const s of this.structures) if (s.kind === 'wall' && Math.hypot(x - s.x, y - s.y) < s.r + 12) return true;
    return false;
  }
  burst(x, y, color, n, spread = 40) {
    for (let i = 0; i < n; i++) this.particles.push({ kind: 'spark', x, y, vx: (Math.random() - 0.5) * spread, vy: (Math.random() - 0.5) * spread - 20, life: 0.5 + Math.random() * 0.4, color, r: 2 + Math.random() * 2 });
  }

  // ---------- rendering ----------
  render() {
    const p = this.player;
    ctx.save();
    if (this.shake > 0) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    const ox = this.cam.x - VW / 2, oy = this.cam.y - VH / 2;
    this.drawGround(ox, oy);
    this.drawStructures(ox, oy);
    this.drawNodes(ox, oy);
    this.drawDrops(ox, oy);
    this.drawEnemies(ox, oy);
    this.drawPlayer(ox, oy);
    this.drawParticles(ox, oy);
    this.drawLighting(ox, oy);
    this.drawWeather(ox, oy);
    ctx.restore();
    if (p.hurtFlash > 0) { ctx.fillStyle = `rgba(200,30,20,${p.hurtFlash * 0.4})`; ctx.fillRect(0, 0, VW, VH); }
    if (this.state === 'title') { ctx.fillStyle = 'rgba(5,7,12,0.45)'; ctx.fillRect(0, 0, VW, VH); }
    // Off-screen threat arrows point at nearby danger.
    if (this.state === 'playing') this.drawThreatArrows(ox, oy);
  }
  drawGround(ox, oy) {
    const tile = 160;
    const x0 = Math.max(0, Math.floor(ox / tile)), x1 = Math.min(WORLD_W / tile, Math.ceil((ox + VW) / tile));
    const y0 = Math.max(0, Math.floor(oy / tile)), y1 = Math.min(WORLD_H / tile, Math.ceil((oy + VH) / tile));
    for (let ty = y0; ty < y1; ty++) for (let tx = x0; tx < x1; tx++) {
      const cx = tx * tile + tile / 2, cy = ty * tile + tile / 2;
      const b = BIOMES[biomeAt(cx, cy)];
      const vary = ((tx * 7 + ty * 13) % 3 === 0) ? b.ground2 : b.ground;
      ctx.fillStyle = vary;
      ctx.fillRect(tx * tile - ox, ty * tile - oy, tile, tile);
      // Grass tufts / pebbles for texture.
      if ((tx * 31 + ty * 17) % 5 === 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(tx * tile + 40 - ox, ty * tile + 60 - oy, 26, 4);
        ctx.fillRect(tx * tile + 90 - ox, ty * tile + 110 - oy, 18, 4);
      }
    }
    // Ponds
    for (const w of this.world.ponds) {
      ctx.fillStyle = '#2e6f8e'; ctx.beginPath(); ctx.arc(w.x - ox, w.y - oy, w.r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.arc(w.x - ox - 12, w.y - oy - 10, w.r * 0.5, 0, 7); ctx.fill();
    }
    // Lava pools
    for (const h of this.world.hazards) {
      ctx.fillStyle = '#e25822'; ctx.beginPath(); ctx.arc(h.x - ox, h.y - oy, h.r, 0, 7); ctx.fill();
      ctx.fillStyle = '#f5c542'; ctx.beginPath(); ctx.arc(h.x - ox, h.y - oy, h.r * 0.55, 0, 7); ctx.fill();
    }
    // World border: scorched edge.
    ctx.strokeStyle = '#2a1a12'; ctx.lineWidth = 24;
    ctx.strokeRect(-ox - 12, -oy - 12, WORLD_W + 24, WORLD_H + 24);
    // Stone circle (Beacon site) north of spawn.
    ctx.fillStyle = '#8d8578';
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      ctx.beginPath(); ctx.arc(1600 + Math.cos(a) * 90 - ox, 560 + Math.sin(a) * 90 - oy, 16, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#d8c9a3'; ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText('⛩ STONE CIRCLE — LIGHT THE BEACON HERE', 1600 - ox, 560 - 130 - oy);
  }
  drawNodes(ox, oy) {
    for (const n of this.world.nodes) {
      const sx = n.x - ox, sy = n.y - oy;
      if (sx < -60 || sx > VW + 60 || sy < -60 || sy > VH + 60) continue;
      const sway = Math.sin(this.time * 1.2 + n.sway) * 2;
      if (n.kind === 'pine' || n.kind === 'snowpine') {
        ctx.fillStyle = '#5d4030'; ctx.fillRect(sx - 4, sy - 6, 8, 22);
        ctx.fillStyle = n.kind === 'snowpine' ? '#2e6b4f' : '#2e7d32';
        ctx.beginPath(); ctx.moveTo(sx + sway, sy - 58 * n.s); ctx.lineTo(sx - 22 * n.s, sy - 6); ctx.lineTo(sx + 22 * n.s, sy - 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = n.kind === 'snowpine' ? '#388e5a' : '#43a047';
        ctx.beginPath(); ctx.moveTo(sx + sway, sy - 44 * n.s); ctx.lineTo(sx - 16 * n.s, sy + 2); ctx.lineTo(sx + 16 * n.s, sy + 2); ctx.closePath(); ctx.fill();
        if (n.kind === 'snowpine') { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sx, sy - 52 * n.s, 7, 0, 7); ctx.fill(); }
      } else if (n.kind === 'oak') {
        ctx.fillStyle = '#5d4030'; ctx.fillRect(sx - 5, sy - 10, 10, 26);
        ctx.fillStyle = '#558b2f'; ctx.beginPath(); ctx.arc(sx + sway, sy - 26, 24 * n.s, 0, 7); ctx.fill();
        ctx.fillStyle = '#7cb342'; ctx.beginPath(); ctx.arc(sx - 10 + sway, sy - 34, 13, 0, 7); ctx.fill();
      } else if (n.kind === 'rock' || n.kind === 'iron') {
        ctx.fillStyle = n.kind === 'iron' ? '#6e6e7a' : '#8d8d8d';
        ctx.beginPath(); ctx.arc(sx, sy - 4, 18 * n.s, 0, 7); ctx.fill();
        ctx.fillStyle = n.kind === 'iron' ? '#b0b7c9' : '#bdbdbd';
        ctx.beginPath(); ctx.arc(sx - 4, sy - 10, 10, 0, 7); ctx.fill();
        if (n.kind === 'iron') { ctx.fillStyle = '#e8b64c'; ctx.fillRect(sx - 2, sy - 14, 5, 5); ctx.fillRect(sx + 6, sy - 6, 4, 4); }
      } else if (n.kind === 'ember') {
        ctx.fillStyle = '#3d2b2b'; ctx.beginPath(); ctx.arc(sx, sy - 4, 15, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff6b35'; ctx.beginPath(); ctx.arc(sx, sy - 10, 7 + Math.sin(this.time * 5 + n.sway) * 2, 0, 7); ctx.fill();
      } else {
        // Bushes: berry, mushroom, herb, fiber, cactus.
        const colors = { berry: '#7e57c2', mushroom: '#d84315', herb: '#66bb6a', fiber: '#c0ca33', cactus: '#2e7d32' };
        ctx.fillStyle = colors[n.kind] || '#66bb6a';
        ctx.beginPath(); ctx.arc(sx, sy - 6, 12 * n.s, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff';
        if (n.kind === 'berry') { ctx.fillStyle = '#5e35b1'; ctx.beginPath(); ctx.arc(sx - 5, sy - 10, 3, 0, 7); ctx.arc(sx + 5, sy - 6, 3, 0, 7); ctx.fill(); }
        if (n.kind === 'mushroom') { ctx.fillStyle = '#fff'; ctx.fillRect(sx - 2, sy - 4, 4, 8); }
        if (n.kind === 'cactus') { ctx.fillStyle = '#43a047'; ctx.fillRect(sx - 3, sy - 22, 6, 20); }
      }
      if (n.hp < n.maxHp) {
        ctx.fillStyle = '#000'; ctx.fillRect(sx - 14, sy - 66, 28, 5);
        ctx.fillStyle = '#2ecc71'; ctx.fillRect(sx - 14, sy - 66, 28 * n.hp / n.maxHp, 5);
      }
    }
  }
  drawStructures(ox, oy) {
    for (const s of this.structures) {
      const sx = s.x - ox, sy = s.y - oy;
      if (s.kind === 'fire') {
        ctx.fillStyle = '#6d4c41'; ctx.beginPath(); ctx.arc(sx, sy, 24, 0, 7); ctx.fill();
        ctx.fillStyle = '#8d6e63'; ctx.beginPath(); ctx.arc(sx, sy, 18, 0, 7); ctx.fill();
        const fl = 16 + Math.sin(this.time * 9) * 4;
        ctx.fillStyle = '#ff6b35'; ctx.beginPath(); ctx.moveTo(sx, sy - 26 - fl * 0.4); ctx.lineTo(sx - 12, sy + 4); ctx.lineTo(sx + 12, sy + 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd54f'; ctx.beginPath(); ctx.moveTo(sx, sy - 14); ctx.lineTo(sx - 7, sy + 4); ctx.lineTo(sx + 7, sy + 4); ctx.closePath(); ctx.fill();
      } else if (s.kind === 'wall') {
        ctx.fillStyle = '#8d6e63'; ctx.fillRect(sx - 24, sy - 26, 48, 40);
        ctx.fillStyle = '#6d4c41'; ctx.fillRect(sx - 24, sy - 26, 48, 8);
        ctx.fillStyle = '#5d4037'; for (let i = 0; i < 4; i++) ctx.fillRect(sx - 20 + i * 11, sy - 18, 3, 30);
      } else if (s.kind === 'tent') {
        ctx.fillStyle = '#a1887f'; ctx.beginPath(); ctx.moveTo(sx, sy - 34); ctx.lineTo(sx - 30, sy + 12); ctx.lineTo(sx + 30, sy + 12); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#5d4037'; ctx.beginPath(); ctx.moveTo(sx, sy - 10); ctx.lineTo(sx - 10, sy + 12); ctx.lineTo(sx + 10, sy + 12); ctx.closePath(); ctx.fill();
      } else if (s.kind === 'beacon') {
        ctx.fillStyle = '#ffd54f';
        ctx.beginPath(); ctx.moveTo(sx, sy - 70); ctx.lineTo(sx - 14, sy - 10); ctx.lineTo(sx + 14, sy - 10); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff59d'; ctx.beginPath(); ctx.arc(sx, sy - 44, 8 + Math.sin(this.time * 6) * 2, 0, 7); ctx.fill();
        ctx.fillStyle = '#8d6e63'; ctx.fillRect(sx - 6, sy - 10, 12, 22);
      }
    }
  }
  drawDrops(ox, oy) {
    for (const d of this.drops) {
      ctx.font = '22px serif'; ctx.textAlign = 'center';
      ctx.fillText(ITEMS[d.id].icon, d.x - ox, d.y - oy);
      ctx.font = 'bold 11px Trebuchet MS'; ctx.fillStyle = '#fff';
      ctx.fillText('×' + d.n, d.x - ox, d.y - oy + 16);
    }
  }
  drawEnemies(ox, oy) {
    for (const e of this.enemies) {
      const sx = e.x - ox, sy = e.y - oy;
      if (sx < -80 || sx > VW + 80 || sy < -80 || sy > VH + 80) continue;
      const bob = Math.sin(e.phase) * 3;
      ctx.save();
      ctx.translate(sx, sy + bob);
      if (e.type === 'wolf') {
        ctx.fillStyle = e.color; ctx.beginPath(); ctx.ellipse(0, 0, 22, 13, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.arc(20, -6, 10, 0, 7); ctx.fill();
        ctx.fillStyle = '#3e2723'; ctx.beginPath(); ctx.moveTo(14, -14); ctx.lineTo(18, -24); ctx.lineTo(22, -13); ctx.fill();
        ctx.fillStyle = '#ff7043'; ctx.beginPath(); ctx.arc(23, -8, 2, 0, 7); ctx.fill();
        ctx.fillStyle = '#3e2723'; ctx.fillRect(-18, 8, 5, 10); ctx.fillRect(12, 8, 5, 10);
      } else if (e.type === 'crawler') {
        ctx.fillStyle = e.color; ctx.beginPath(); ctx.arc(0, 0, 20, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff8a65';
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * 14, Math.sin(a) * 14, 3, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(6, -6, 4, 0, 7); ctx.arc(-6, -6, 4, 0, 7); ctx.fill();
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(6, -6, 2, 0, 7); ctx.arc(-6, -6, 2, 0, 7); ctx.fill();
      } else if (e.type === 'bat') {
        ctx.fillStyle = e.color;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-26, -14 - bob); ctx.lineTo(-10, 4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(26, -14 - bob); ctx.lineTo(10, 4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff5252'; ctx.beginPath(); ctx.arc(4, -3, 2, 0, 7); ctx.arc(-4, -3, 2, 0, 7); ctx.fill();
      } else if (e.type === 'wraith') {
        ctx.fillStyle = 'rgba(127,179,213,0.85)';
        ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(16, 4); ctx.lineTo(8, 16); ctx.lineTo(0, 8); ctx.lineTo(-8, 16); ctx.lineTo(-16, 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#0d1b2a'; ctx.beginPath(); ctx.arc(5, -12, 3, 0, 7); ctx.arc(-5, -12, 3, 0, 7); ctx.fill();
        ctx.fillStyle = '#b3e5fc'; ctx.beginPath(); ctx.arc(0, -14, 8, 0, 7); ctx.fill();
      } else if (e.type === 'titan') {
        ctx.fillStyle = '#4e342e'; ctx.beginPath(); ctx.arc(0, 0, 42, 0, 7); ctx.fill();
        ctx.fillStyle = '#795548'; ctx.beginPath(); ctx.arc(0, -18, 22, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff5722'; ctx.beginPath(); ctx.arc(-8, -22, 5, 0, 7); ctx.arc(8, -22, 5, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff8a65'; ctx.beginPath(); ctx.moveTo(-14, -8); ctx.lineTo(14, -8); ctx.lineTo(0, 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ff7043';
        ctx.beginPath(); ctx.arc(-34, -30, 8, 0, 7); ctx.arc(34, -30, 8, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffca28';
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + this.time; ctx.beginPath(); ctx.arc(Math.cos(a) * 26, Math.sin(a) * 26, 3, 0, 7); ctx.fill(); }
      }
      ctx.restore();
      if (e.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(sx, sy + bob, e.r, 0, 7); ctx.fill(); }
      if (e.hp < e.maxHp) {
        ctx.fillStyle = '#000'; ctx.fillRect(sx - 22, sy - e.r - 16, 44, 6);
        ctx.fillStyle = '#e74c3c'; ctx.fillRect(sx - 22, sy - e.r - 16, 44 * e.hp / e.maxHp, 6);
      }
      ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Trebuchet MS'; ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 3;
      ctx.strokeText(e.name, sx, sy - e.r - 20);
      ctx.fillText(e.name, sx, sy - e.r - 20);
    }
  }
  drawPlayer(ox, oy) {
    const p = this.player;
    const sx = p.x - ox, sy = p.y - oy;
    const bob = p.moving ? Math.sin(p.walkPhase) * 3 : 0;
    ctx.save();
    ctx.translate(sx, sy + bob);
    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(0, 14 - bob, 16, 6, 0, 0, 7); ctx.fill();
    // Cloak body
    ctx.fillStyle = p.hurtFlash > 0 ? '#e74c3c' : '#5d4037';
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(-13, 12); ctx.lineTo(13, 12); ctx.closePath(); ctx.fill();
    // Hood + face
    ctx.fillStyle = '#4e342e'; ctx.beginPath(); ctx.arc(0, -18, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffcc9e'; ctx.beginPath(); ctx.arc(0, -16, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(-2.5, -17, 1.6, 0, 7); ctx.arc(2.5, -17, 1.6, 0, 7); ctx.fill();
    // Spear / tool in hand, swinging
    const swingA = p.swing > 0 ? Math.sin(p.swing * Math.PI) * 1.2 : 0;
    const a = p.angle + swingA;
    ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10 - 6); ctx.lineTo(Math.cos(a) * 34, Math.sin(a) * 34 - 6); ctx.stroke();
    ctx.fillStyle = '#b0bec5'; ctx.beginPath(); ctx.arc(Math.cos(a) * 38, Math.sin(a) * 38 - 6, 5, 0, 7); ctx.fill();
    if (p.torchLit) {
      ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(Math.cos(a + 0.6) * 20, Math.sin(a + 0.6) * 20 - 6, 5 + Math.sin(this.time * 8) * 1.5, 0, 7); ctx.fill();
    }
    ctx.restore();
    // Name + level
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 3;
    ctx.strokeText('YOU · Lv ' + p.level, sx, sy - 34);
    ctx.fillText('YOU · Lv ' + p.level, sx, sy - 34);
  }
  drawParticles(ox, oy) {
    for (const pt of this.particles) {
      if (pt.kind === 'ember') {
        ctx.fillStyle = '#ff7043'; ctx.beginPath(); ctx.arc(pt.x - ox, pt.y - oy, pt.r, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffd54f'; ctx.beginPath(); ctx.arc(pt.x - ox, pt.y - oy, pt.r * 0.5, 0, 7); ctx.fill();
      } else {
        ctx.fillStyle = pt.color; ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillRect(pt.x - ox + pt.vx * 0.3, pt.y - oy + pt.vy * 0.3, pt.r, pt.r);
        ctx.globalAlpha = 1;
      }
    }
  }
  drawLighting(ox, oy) {
    const light = this.clock.light;
    if (light >= 0.98 && !this.clock.isNight) return;
    const p = this.player;
    const g = ctx.createRadialGradient(p.x - ox, p.y - oy, 60, p.x - ox, p.y - oy, 420);
    const dark = 1 - light;
    g.addColorStop(0, `rgba(4,6,16,${dark * 0.25})`);
    g.addColorStop(0.5, `rgba(4,6,16,${dark * 0.55})`);
    g.addColorStop(1, `rgba(4,6,16,${dark * 0.92})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VW, VH);
    // Warm pools of light around fires and the torch.
    ctx.globalCompositeOperation = 'lighter';
    for (const s of this.structures) {
      if (s.kind !== 'fire' && s.kind !== 'beacon') continue;
      const fg = ctx.createRadialGradient(s.x - ox, s.y - oy, 10, s.x - ox, s.y - oy, s.kind === 'beacon' ? 320 : 190);
      fg.addColorStop(0, 'rgba(255,160,60,0.30)'); fg.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(s.x - ox, s.y - oy, s.kind === 'beacon' ? 320 : 190, 0, 7); ctx.fill();
    }
    if (p.torchLit) {
      const tg = ctx.createRadialGradient(p.x - ox, p.y - oy, 10, p.x - ox, p.y - oy, 150);
      tg.addColorStop(0, 'rgba(255,180,80,0.28)'); tg.addColorStop(1, 'rgba(255,180,80,0)');
      ctx.fillStyle = tg; ctx.beginPath(); ctx.arc(p.x - ox, p.y - oy, 150, 0, 7); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    // Fog
    if (this.weather.fog > 0) { ctx.fillStyle = `rgba(200,200,210,${this.weather.fog * 0.25})`; ctx.fillRect(0, 0, VW, VH); }
  }
  drawWeather(ox, oy) {
    if (this.weather.name === 'Light rain') {
      ctx.strokeStyle = 'rgba(180,200,255,0.5)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 60; i++) {
        const x = (i * 97 + this.time * 300) % VW, y = (i * 61 + this.time * 520) % VH;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 16); ctx.stroke();
      }
    } else if (this.weather.name === 'Ashfall') {
      ctx.fillStyle = 'rgba(220,200,180,0.7)';
      for (let i = 0; i < 50; i++) {
        const x = (i * 113 + this.time * 40) % VW, y = (i * 71 + this.time * 60) % VH;
        ctx.fillRect(x, y, 3, 3);
      }
    }
  }
  drawThreatArrows(ox, oy) {
    for (const e of this.enemies) {
      const sx = e.x - ox, sy = e.y - oy;
      if (sx > -20 && sx < VW + 20 && sy > -20 && sy < VH + 20) continue;
      const cx = Math.max(30, Math.min(VW - 30, sx)), cy = Math.max(30, Math.min(VH - 30, sy));
      const a = Math.atan2(sy - cy, sx - cx);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
      ctx.fillStyle = e.type === 'titan' ? '#ff3b30' : '#ff8a65';
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 10px Trebuchet MS'; ctx.textAlign = 'center';
      ctx.fillText(e.name.toUpperCase(), cx, cy + 22);
    }
    // Beacon direction when the Titan is dead.
    if (this.stats.titanSlain && !this.stats.beaconLit) {
      const sx = 1600 - ox, sy = 560 - oy;
      if (sx < -20 || sx > VW + 20 || sy < -20 || sy > VH + 20) {
        const cx = Math.max(30, Math.min(VW - 30, sx)), cy = Math.max(30, Math.min(VH - 30, sy));
        ctx.fillStyle = '#ffd54f'; ctx.font = 'bold 12px Trebuchet MS'; ctx.textAlign = 'center';
        ctx.fillText('⬆ BEACON SITE', cx, cy + 20);
      }
    }
  }

  // ---------- screenshot presets (real renders of this code, staged states) ----------
  applyShotPreset(n) {
    this.state = 'playing';
    this.ui.hideScreen();
    this.paused = true; // freeze the frame so the shot is stable
    const p = this.player;
    if (n === 1) {
      // Day: meadow camp, campfire built, wolves closing in, full inventory.
      this.time = 62;
      this.weather = { name: 'Clear skies', icon: '☀️', fog: 0, cold: 0 };
      this.stats.woodGathered = 12; this.stats.firesBuilt = 1;
      this.inv.add('wood', 12); this.inv.add('stone', 8); this.inv.add('fiber', 6);
      this.inv.add('berry', 5); this.inv.add('iron', 3); this.inv.add('ember', 2);
      this.structures.push({ kind: 'fire', x: 1650, y: 1560, r: 26, hp: 999 });
      this.enemies.push(new Enemy('wolf', 1480, 1420), new Enemy('wolf', 1760, 1470), new Enemy('crawler', 1700, 1700));
      p.x = 1600; p.y = 1600; p.hasSpear = true; p.hasAxe = true;
      this.ui.log('🌅 Day 1 — gather wood and stone before dark.');
      this.ui.log('🔥 Campfire built — warmth, light, cooking.');
      this.ui.log('⚠️ Ember Wolves approach from the pines!');
    } else if (n === 2) {
      // Night: torch lit, wraiths and bats in the dark, campfire glow.
      this.time = 148;
      this.weather = { name: 'Clear skies', icon: '☀️', fog: 0, cold: 0 };
      this.inv.add('torch', 1); this.inv.add('wood', 9); this.inv.add('stone', 5);
      this.inv.add('berry', 4); this.inv.add('cooked', 3); this.inv.add('bandage', 2);
      p.torchLit = true; p.hasSpear = true;
      this.structures.push({ kind: 'fire', x: 1560, y: 1620, r: 26, hp: 999 });
      this.structures.push({ kind: 'wall', x: 1500, y: 1560, r: 24, hp: 60 });
      this.enemies.push(new Enemy('wraith', 1460, 1400), new Enemy('wraith', 1780, 1500), new Enemy('bat', 1700, 1380), new Enemy('bat', 1500, 1720));
      p.x = 1620; p.y = 1580; p.hunger = 62; p.warmth = 48;
      this.ui.log('🌙 Night falls — wraiths hunt in the dark.');
      this.ui.log('🕯️ Torch lit. Stay near the fire!');
    } else if (n === 3) {
      // Day 3 dusk: the Ash Titan at the stone circle, beacon ready, snow behind.
      this.time = DAY_LENGTH * 2 + 132;
      this.weather = { name: 'Clear skies', icon: '☀️', fog: 0, cold: 0 };
      this.inv.add('beacon', 1); this.inv.add('ember', 4); this.inv.add('iron', 6);
      this.inv.add('cooked', 4); this.inv.add('bandage', 3); this.inv.add('wood', 10);
      p.hasSpear = true; p.hasAxe = true; p.hasPick = true; p.level = 4; p.kills = 11;
      p.xp = 30; p.xpNext = 90;
      this.enemies.push(spawnTitan());
      this.enemies.push(new Enemy('crawler', 1500, 700), new Enemy('wolf', 1740, 700));
      p.x = 1600; p.y = 760; p.hp = 82; p.hunger = 70;
      this.titanSpawned = true;
      this.ui.log('👹 The Ash Titan rises at the stone circle!');
      this.ui.log('💡 Beacon Core ready — slay the Titan, then light it.');
    } else {
      // Day: crafting panel open beside the lake, fishing for thirst, rich inventory.
      this.time = 40;
      this.weather = { name: 'Clear skies', icon: '☀️', fog: 0, cold: 0 };
      this.inv.add('wood', 14); this.inv.add('stone', 10); this.inv.add('fiber', 8);
      this.inv.add('berry', 7); this.inv.add('mushroom', 4); this.inv.add('herb', 5);
      this.inv.add('iron', 4); this.inv.add('ember', 2); this.inv.add('meat', 3);
      p.x = 900; p.y = 1500; p.hasAxe = true; p.level = 2; p.xp = 12; p.xpNext = 60;
      this.enemies.push(new Enemy('wolf', 760, 1380));
      this.structures.push({ kind: 'fire', x: 950, y: 1460, r: 26, hp: 999 });
      this.ui.openPanel('craft');
      this.ui.log('💧 Drank from Mirror Lake. Thirst restored.');
      this.ui.log('🔨 Crafted an Iron Axe — chopping is twice as fast.');
    }
    this.clock = clockInfo(this.time);
    this.cam.x = p.x; this.cam.y = p.y;
    this.ui.update();
    this.render();
    window.__shotReady = true;
  }
}

const game = new Game();
window.__game = game;
const params = new URLSearchParams(location.search);
const shot = parseInt(params.get('shot') || '0', 10);
if (shot >= 1 && shot <= 4) {
  // Let the first frame paint, then stage the shot.
  requestAnimationFrame(() => setTimeout(() => game.applyShotPreset(shot), 120));
}
