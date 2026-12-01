// player.js — the survivor: movement, survival stats, XP levels and upgrades.
// Hunger, thirst and warmth all drain; at zero they eat health. Levels buy real power.
export const LEVEL_UPGRADES = [
  { id: 'vigor', name: 'Vigor', desc: '+20 max health, heal 20', cost: 1 },
  { id: 'stomach', name: 'Iron Stomach', desc: '+20 max hunger, food heals +50%', cost: 1 },
  { id: 'stride', name: 'Long Stride', desc: '+12% move speed', cost: 1 },
  { id: 'strong', name: 'Strong Arms', desc: '+6 attack damage', cost: 1 },
  { id: 'warm', name: 'Thick Blood', desc: 'Warmth drains 40% slower', cost: 1 },
  { id: 'pockets', name: 'Deep Pockets', desc: '+8 inventory slots', cost: 1 },
];

export class Player {
  constructor(x, y) {
    this.x = x; this.y = y; this.r = 16;
    this.angle = 0; this.moving = false;
    this.hp = 100; this.maxHp = 100;
    this.hunger = 100; this.maxHunger = 100;
    this.thirst = 100; this.maxThirst = 100;
    this.warmth = 100; this.maxWarmth = 100;
    this.stamina = 100; this.maxStamina = 100;
    this.xp = 0; this.level = 1; this.xpNext = 40;
    this.skillPoints = 0; this.upgrades = {};
    this.speed = 175; this.damage = 10; this.reach = 64;
    this.attackCd = 0; this.swing = 0; this.hurtFlash = 0;
    this.torchLit = false; this.hasAxe = false; this.hasPick = false; this.hasSpear = false;
    this.kills = 0; this.daysSurvived = 0;
    this.walkPhase = 0;
  }
  gainXp(n) {
    this.xp += n;
    while (this.xp >= this.xpNext) {
      this.xp -= this.xpNext; this.level++;
      this.xpNext = Math.round(this.xpNext * 1.5);
      this.skillPoints++; this.hp = Math.min(this.maxHp, this.hp + 15);
    }
  }
  applyUpgrade(id) {
    if (this.skillPoints < 1 || this.upgrades[id]) return false;
    this.upgrades[id] = true; this.skillPoints--;
    if (id === 'vigor') { this.maxHp += 20; this.hp = Math.min(this.maxHp, this.hp + 20); }
    if (id === 'stomach') { this.maxHunger += 20; this.hunger = this.maxHunger; }
    if (id === 'stride') this.speed *= 1.12;
    if (id === 'strong') this.damage += 6;
    if (id === 'warm') this.maxWarmth += 0; // handled as a drain multiplier
    if (id === 'pockets') { /* inventory cap grows via player flag */ }
    return true;
  }
  warmDrainMult() { return this.upgrades.warm ? 0.6 : 1; }
  invCap() { return this.upgrades.pockets ? 32 : 24; }

  // One tick of survival pressure. dt in seconds.
  tick(dt, env) {
    const { isNight, isDeepNight, nearFire, inSnow, inWastes, inWater, raining, cold } = env;
    this.hunger = Math.max(0, this.hunger - dt * 0.55);
    this.thirst = Math.max(0, this.thirst - dt * 0.7);
    let warmDrain = 0;
    if (isNight) warmDrain += 1.6;
    if (isDeepNight) warmDrain += 1.2;
    if (inSnow) warmDrain += 1.8;
    if (inWastes) warmDrain -= 1.0; // the wastes are hot
    warmDrain += cold * 0.5;
    if (nearFire) warmDrain -= 6;
    if (this.torchLit) warmDrain -= 1.5;
    this.warmth = Math.max(0, Math.min(this.maxWarmth, this.warmth - warmDrain * this.warmDrainMult() * dt));
    if (inWater) this.thirst = Math.min(this.maxThirst, this.thirst + dt * 12); // drink from the lake
    this.stamina = Math.min(this.maxStamina, this.stamina + dt * (this.moving ? 6 : 22));
    // Starvation, dehydration and freezing all cost health.
    let hpLoss = 0;
    if (this.hunger <= 0) hpLoss += 2.2;
    if (this.thirst <= 0) hpLoss += 2.6;
    if (this.warmth <= 0) hpLoss += 3.0;
    if (hpLoss > 0) this.hp -= hpLoss * dt;
    if (this.attackCd > 0) this.attackCd -= dt;
    if (this.swing > 0) this.swing -= dt * 3;
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    this.hp = Math.max(0, Math.min(this.maxHp, this.hp));
  }
  hurt(n) {
    this.hp = Math.max(0, this.hp - n);
    this.hurtFlash = 0.5;
    return this.hp <= 0;
  }
  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }
  eat(id) {
    const mult = this.upgrades.stomach ? 1.5 : 1;
    if (id === 'berry') { this.hunger = Math.min(this.maxHunger, this.hunger + 12 * mult); return true; }
    if (id === 'mushroom') { this.hunger = Math.min(this.maxHunger, this.hunger + 6); this.hp -= 5; return true; }
    if (id === 'cooked') { this.hunger = Math.min(this.maxHunger, this.hunger + 30 * mult); this.heal(8); return true; }
    if (id === 'stew') { this.hunger = Math.min(this.maxHunger, this.hunger + 25 * mult); this.heal(12); return true; }
    if (id === 'meat') { this.hunger = Math.min(this.maxHunger, this.hunger + 8); this.hp -= 8; return true; }
    if (id === 'bandage') { this.heal(25); return true; }
    return false;
  }
}
