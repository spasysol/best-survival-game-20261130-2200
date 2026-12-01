// items.js — inventory, gathering yields and the crafting book of Embermoor.
// Every recipe spends one resource to save another: wood for warmth, food for health,
// iron and ember for the Beacon that wins the game.
export const ITEMS = {
  wood: { name: 'Wood', icon: '🪵', desc: 'Sturdy pine timber. Fuel, walls, handles.' },
  stone: { name: 'Stone', icon: '🪨', desc: 'Grey river stone. Tools, fireplaces, walls.' },
  fiber: { name: 'Fiber', icon: '🌾', desc: 'Tough grass fiber. Rope, bandages, thatch.' },
  berry: { name: 'Wild Berry', icon: '🫐', desc: 'Sweet and safe. Eat raw (+12 hunger).' },
  mushroom: { name: 'Mushroom', icon: '🍄', desc: 'Earthy. Cook it first — raw it bites back.' },
  herb: { name: 'Healing Herb', icon: '🌿', desc: 'Bitter green leaves. Bandages and tea.' },
  iron: { name: 'Iron Ore', icon: '⛏️', desc: 'Cold heavy ore from the hills. Strong tools.' },
  ember: { name: 'Ember Shard', icon: '🔥', desc: 'A shard of the old fire. The Beacon needs it.' },
  meat: { name: 'Raw Meat', icon: '🥩', desc: 'Fresh wolf meat. Cook before eating!' },
  cooked: { name: 'Cooked Meat', icon: '🍖', desc: 'Hot and filling. +30 hunger, +8 health.' },
  hide: { name: 'Wolf Hide', icon: '🦺', desc: 'Warm pelt. Armour and a bedroll.' },
  bone: { name: 'Bone', icon: '🦴', desc: 'Sharp and light. Arrowheads, hooks.' },
  torch: { name: 'Torch', icon: '🕯️', desc: 'Light in the dark. +warmth, scares wraiths.' },
  axe: { name: 'Iron Axe', icon: '🪓', desc: 'Chops trees in 2 swings. +gather speed.' },
  pickaxe: { name: 'Iron Pick', icon: '⛏️', desc: 'Cracks rock and ore in 2 swings.' },
  spear: { name: 'Ember Spear', icon: '🔱', desc: 'Long reach, heavy hits. 22 damage.' },
  bandage: { name: 'Bandage', icon: '🩹', desc: 'Use to heal +25 health instantly.' },
  stew: { name: 'Berry Stew', icon: '🍲', desc: 'Berries + mushroom, slow-cooked. +25 hunger, +12 hp.' },
  wall: { name: 'Palisade Wall', icon: '🧱', desc: 'Place it (key 8): blocks wolves, not wraiths.' },
  tent: { name: 'Tent', icon: '⛺', desc: 'Place it (key 9): sleep to skip the night, +20 hp.' },
  campfire: { name: 'Campfire Kit', icon: '🔥', desc: 'Place it (key 7): warmth, light, cook meat.' },
  beacon: { name: 'Beacon Core', icon: '💡', desc: 'The signal fire. Place at the stone circle to win.' },
};

export const RECIPES = [
  { id: 'torch', name: 'Torch', cost: { wood: 1, fiber: 1 }, result: 'torch', note: 'Light + warmth. Wraiths keep their distance.' },
  { id: 'axe', name: 'Iron Axe', cost: { wood: 2, iron: 2 }, result: 'axe', note: 'Chop trees in 2 swings instead of 4.' },
  { id: 'pickaxe', name: 'Iron Pick', cost: { wood: 2, iron: 2 }, result: 'pickaxe', note: 'Mine rock and ore in 2 swings.' },
  { id: 'spear', name: 'Ember Spear', cost: { wood: 2, iron: 1, ember: 1 }, result: 'spear', note: '22 damage, long reach. The Titan fears it.' },
  { id: 'bandage', name: 'Bandage', cost: { fiber: 2, herb: 1 }, result: 'bandage', note: 'Heal +25 health on use.' },
  { id: 'campfire', name: 'Campfire Kit', cost: { wood: 4, stone: 3 }, result: 'campfire', note: 'Place with key 7. Warmth, light, cooking.' },
  { id: 'stew', name: 'Berry Stew', cost: { berry: 2, mushroom: 1 }, result: 'stew', note: 'Needs a campfire nearby to cook.' },
  { id: 'cooked', name: 'Cooked Meat', cost: { meat: 1 }, result: 'cooked', note: 'Needs a campfire nearby to cook.' },
  { id: 'wall', name: 'Palisade Wall', cost: { wood: 5, stone: 2 }, result: 'wall', note: 'Place with key 8. Blocks wolves and crawlers.' },
  { id: 'tent', name: 'Tent', cost: { wood: 3, fiber: 4, hide: 1 }, result: 'tent', note: 'Place with key 9. Sleep to skip the night.' },
  { id: 'beacon', name: 'Beacon Core', cost: { iron: 4, ember: 3, wood: 4 }, result: 'beacon', note: 'Place at the stone circle to call rescue.' },
];

export const HOTBAR = ['axe', 'pickaxe', 'spear', 'torch', 'berry', 'cooked', 'bandage', 'campfire', 'wall', 'tent'];

export class Inventory {
  constructor() { this.items = {}; this.maxSlots = 24; }
  count(id) { return this.items[id] || 0; }
  add(id, n = 1) { this.items[id] = (this.items[id] || 0) + n; return true; }
  remove(id, n = 1) {
    if ((this.items[id] || 0) < n) return false;
    this.items[id] -= n; if (this.items[id] <= 0) delete this.items[id]; return true;
  }
  has(cost) { return Object.entries(cost).every(([id, n]) => (this.items[id] || 0) >= n); }
  take(cost) { if (!this.has(cost)) return false; for (const [id, n] of Object.entries(cost)) this.remove(id, n); return true; }
  entries() { return Object.entries(this.items).sort((a, b) => a[0].localeCompare(b[0])); }
  total() { return Object.values(this.items).reduce((a, b) => a + b, 0); }
}

export function gatherYield(node, hasTool) {
  // Tools double the yield: the axe and pick are worth their iron.
  const base = { wood: 2, stone: 2, iron: 2, ember: 2, berry: 3, mushroom: 2, herb: 2, fiber: 3 };
  const n = base[node.gives] || 1;
  return hasTool ? n * 2 : n;
}
