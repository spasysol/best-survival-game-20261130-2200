// enemies.js — the threats of Embermoor: wolves, crawlers, bats, wraiths and the Ash Titan.
// Night makes everything bolder; the Titan only wakes on the third night, at the stone circle.
export const ENEMY_TYPES = {
  wolf: { name: 'Ember Wolf', hp: 30, speed: 120, dmg: 8, xp: 12, color: '#8a6d4b', night: false, ranged: false },
  crawler: { name: 'Ash Crawler', hp: 45, speed: 70, dmg: 12, xp: 18, color: '#5d4037', night: false, ranged: false },
  bat: { name: 'Spore Bat', hp: 18, speed: 165, dmg: 5, xp: 10, color: '#6a4a8a', night: true, ranged: false },
  wraith: { name: 'Night Wraith', hp: 55, speed: 95, dmg: 15, xp: 25, color: '#7fb3d5', night: true, ranged: false },
  titan: { name: 'Ash Titan', hp: 420, speed: 62, dmg: 26, xp: 200, color: '#c0392b', night: true, ranged: true },
};

export class Enemy {
  constructor(type, x, y) {
    const t = ENEMY_TYPES[type];
    this.type = type; this.name = t.name;
    this.x = x; this.y = y; this.r = type === 'titan' ? 42 : type === 'crawler' ? 20 : 16;
    this.hp = t.hp; this.maxHp = t.hp; this.speed = t.speed; this.dmg = t.dmg;
    this.xp = t.xp; this.color = t.color; this.ranged = t.ranged;
    this.attackCd = 0; this.flash = 0; this.wander = Math.random() * 6.28;
    this.phase = Math.random() * 6.28; this.spitCd = 2;
  }
  hurt(n) { this.hp -= n; this.flash = 0.15; return this.hp <= 0; }
  update(dt, px, py, obstacles) {
    const dx = px - this.x, dy = py - this.y;
    const d = Math.hypot(dx, dy) || 1;
    let mx = 0, my = 0;
    if (d < 520) { mx = dx / d; my = dy / d; } // chase when close
    else { // wander
      this.wander += (Math.random() - 0.5) * dt * 2;
      mx = Math.cos(this.wander) * 0.4; my = Math.sin(this.wander) * 0.4;
    }
    // Wraiths drift through walls; everything else is blocked by them.
    const nx = this.x + mx * this.speed * dt;
    const ny = this.y + my * this.speed * dt;
    if (this.type === 'wraith' || !blocked(nx, this.y, obstacles)) this.x = nx;
    if (this.type === 'wraith' || !blocked(this.x, ny, obstacles)) this.y = ny;
    this.phase += dt * 6;
    if (this.attackCd > 0) this.attackCd -= dt;
    if (this.flash > 0) this.flash -= dt;
    if (this.spitCd > 0) this.spitCd -= dt;
  }
}

function blocked(x, y, obstacles) {
  for (const o of obstacles) {
    if (Math.hypot(x - o.x, y - o.y) < o.r + 12) return true;
  }
  return false;
}

export function spawnForTime(rnd, day, isNight, isDeepNight, px, py, existing) {
  // Spawn pressure grows with each day and doubles at night.
  const budget = isDeepNight ? 3 + day : isNight ? 2 + Math.floor(day / 2) : 1;
  const out = [];
  for (let i = 0; i < budget && existing.length < 14; i++) {
    const roll = rnd();
    let type = 'wolf';
    if (isNight) type = roll < 0.35 ? 'wraith' : roll < 0.65 ? 'bat' : roll < 0.85 ? 'wolf' : 'crawler';
    else type = roll < 0.6 ? 'wolf' : 'crawler';
    const ang = rnd() * 6.28;
    const dist = 420 + rnd() * 260;
    out.push(new Enemy(type, px + Math.cos(ang) * dist, py + Math.sin(ang) * dist));
  }
  return out;
}

export function spawnTitan(px, py) {
  // The Titan rises at the stone circle north of spawn when night 3 falls.
  return new Enemy('titan', 1600, 560);
}
