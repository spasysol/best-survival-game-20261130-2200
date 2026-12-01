// world.js — Embermoor terrain: seeded biomes, resources, day/night clock, weather.
// The whole map is generated from one fixed seed so every run plays the same valley.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const WORLD_W = 3200;
export const WORLD_H = 3200;
export const DAY_LENGTH = 180; // seconds per full day

export const BIOMES = {
  meadow: { name: 'Green Meadow', ground: '#5d8a4a', ground2: '#527e41', temp: 18 },
  forest: { name: 'Pine Forest', ground: '#3f6b35', ground2: '#375f2e', temp: 14 },
  hills: { name: 'Rocky Hills', ground: '#7a7468', ground2: '#6d685c', temp: 12 },
  snow: { name: 'Snowfield', ground: '#dfe8ee', ground2: '#cfdbe4', temp: -6 },
  wastes: { name: 'Ember Wastes', ground: '#4a3630', ground2: '#41302b', temp: 32 },
  lake: { name: 'Mirror Lake', ground: '#3f7d8c', ground2: '#35707f', temp: 10 },
};

// Fixed biome centres: meadow in the middle, lake west, snow north, wastes east, hills south, forest ring.
const BIOME_SPOTS = [
  { b: 'meadow', x: 1600, y: 1600, r: 620 },
  { b: 'lake', x: 420, y: 1500, r: 520 },
  { b: 'snow', x: 1600, y: 330, r: 560 },
  { b: 'wastes', x: 2780, y: 1600, r: 560 },
  { b: 'hills', x: 1600, y: 2850, r: 560 },
  { b: 'forest', x: 900, y: 800, r: 520 },
  { b: 'forest', x: 2350, y: 2350, r: 520 },
  { b: 'forest', x: 700, y: 2500, r: 460 },
];

export function biomeAt(x, y) {
  let best = 'meadow'; let bestD = Infinity;
  for (const s of BIOME_SPOTS) {
    const d = Math.hypot(x - s.x, y - s.y) - s.r;
    if (d < bestD) { bestD = d; best = s.b; }
  }
  return best;
}

export function buildWorld(seed = 20261130) {
  const rnd = mulberry32(seed);
  const nodes = []; // trees, rocks, bushes, ore, mushrooms, lava pools
  const kinds = [
    { kind: 'pine', biome: ['forest', 'meadow'], n: 260, hp: 3, gives: 'wood', icon: '🌲' },
    { kind: 'oak', biome: ['meadow', 'forest'], n: 140, hp: 3, gives: 'wood', icon: '🌳' },
    { kind: 'rock', biome: ['hills', 'meadow', 'snow'], n: 150, hp: 4, gives: 'stone', icon: '🪨' },
    { kind: 'iron', biome: ['hills', 'wastes'], n: 46, hp: 5, gives: 'iron', icon: '⛏️' },
    { kind: 'berry', biome: ['meadow', 'forest'], n: 90, hp: 1, gives: 'berry', icon: '🫐' },
    { kind: 'mushroom', biome: ['forest', 'snow'], n: 70, hp: 1, gives: 'mushroom', icon: '🍄' },
    { kind: 'herb', biome: ['meadow', 'lake'], n: 80, hp: 1, gives: 'herb', icon: '🌿' },
    { kind: 'fiber', biome: ['meadow', 'forest', 'lake'], n: 110, hp: 1, gives: 'fiber', icon: '🌾' },
    { kind: 'ember', biome: ['wastes'], n: 40, hp: 3, gives: 'ember', icon: '🔥' },
    { kind: 'cactus', biome: ['wastes'], n: 50, hp: 2, gives: 'fiber', icon: '🌵' },
    { kind: 'snowpine', biome: ['snow'], n: 120, hp: 3, gives: 'wood', icon: '🎄' },
  ];
  for (const k of kinds) {
    for (let i = 0; i < k.n; i++) {
      const x = 80 + rnd() * (WORLD_W - 160);
      const y = 80 + rnd() * (WORLD_H - 160);
      const b = biomeAt(x, y);
      if (!k.biome.includes(b)) continue;
      if (Math.hypot(x - 1600, y - 1600) < 120) continue; // keep spawn clearing open
      nodes.push({ kind: k.kind, x, y, hp: k.hp, maxHp: k.hp, gives: k.gives, r: k.kind === 'pine' || k.kind === 'snowpine' ? 20 : 16, s: 0.8 + rnd() * 0.5, sway: rnd() * 6.28 });
    }
  }
  // Lava pools in the wastes (hurt to touch) and ponds in the meadow.
  const hazards = [];
  for (let i = 0; i < 9; i++) hazards.push({ kind: 'lava', x: 2400 + rnd() * 700, y: 1200 + rnd() * 800, r: 55 + rnd() * 45 });
  const ponds = [];
  for (let i = 0; i < 5; i++) ponds.push({ x: 1100 + rnd() * 1000, y: 1100 + rnd() * 1000, r: 60 + rnd() * 50 });
  return { nodes, hazards, ponds, seed };
}

// Day/night clock: t is seconds since dawn of day 1. 0.00-0.45 morning, 0.45-0.75 day,
// 0.75-0.90 dusk, 0.90-1.00 night. Returns light 0..1 (1 = full daylight).
export function clockInfo(t) {
  const day = Math.floor(t / DAY_LENGTH) + 1;
  const f = (t % DAY_LENGTH) / DAY_LENGTH;
  let phase, light;
  if (f < 0.10) { phase = 'Dawn'; light = 0.55 + f * 4; }
  else if (f < 0.45) { phase = 'Morning'; light = 1; }
  else if (f < 0.70) { phase = 'Afternoon'; light = 1; }
  else if (f < 0.82) { phase = 'Dusk'; light = 1 - (f - 0.70) / 0.12 * 0.75; }
  else if (f < 0.92) { phase = 'Night'; light = 0.22; }
  else { phase = 'Deep Night'; light = 0.15; }
  if (f >= 0.92) light = 0.15 + (f - 0.92) / 0.08 * 0.4; // pre-dawn glow
  return { day, f, phase, light, isNight: f >= 0.75, isDeepNight: f >= 0.82 && f < 0.92 };
}

export const WEATHERS = [
  { name: 'Clear skies', icon: '☀️', fog: 0, cold: 0 },
  { name: 'Light rain', icon: '🌧️', fog: 0.12, cold: 2 },
  { name: 'Ashfall', icon: '🌋', fog: 0.35, cold: 0 },
  { name: 'Thick fog', icon: '🌫️', fog: 0.55, cold: 1 },
  { name: 'Cold wind', icon: '🌬️', fog: 0.08, cold: 5 },
];
export function pickWeather(rnd, day) {
  // Weather changes every half day; later days get harsher.
  const roll = rnd();
  if (day >= 3 && roll < 0.3) return WEATHERS[2];
  if (roll < 0.45) return WEATHERS[0];
  if (roll < 0.65) return WEATHERS[1];
  if (roll < 0.82) return WEATHERS[3];
  return WEATHERS[4];
}
