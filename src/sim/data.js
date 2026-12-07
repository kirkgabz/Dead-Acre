// Dead Acre game data. Pure definitions, no logic beyond small helpers.

export const VERSION = 1;          // save format version
export const T = 32;               // pixels per tile in arena space
export const MAP_W = 80, MAP_H = 56;
export const DAY = 1440;           // game minutes per day
export const START_TOD = 7 * 60;   // game starts day 1, 07:00

// Day phases (minutes since midnight)
export const DAWN = 300, MORNING = 420, DUSK = 1080, NIGHT = 1200, WARN_DEFAULT = 1140;
export const BLOOD_MOON_EVERY = 7;

export const RES = ['food', 'water', 'wood', 'scrap', 'ammo', 'medicine', 'fuel', 'parts', 'blueprints'];
export const RES_INFO = {
  food: { n: 'Food', c: '#e8b04a' }, water: { n: 'Water', c: '#5fa8ff' }, wood: { n: 'Wood', c: '#b08050' },
  scrap: { n: 'Scrap', c: '#a9b0b4' }, ammo: { n: 'Ammo', c: '#f2c04a' }, medicine: { n: 'Medicine', c: '#ff5a5a' },
  fuel: { n: 'Fuel', c: '#ff9a3a' }, parts: { n: 'Rare parts', c: '#8fe0d0' }, blueprints: { n: 'Blueprints', c: '#8fb8ff' },
};
export const UNCAPPED = new Set(['parts', 'blueprints']);

export const SKILLS = ['cooking', 'building', 'medicine', 'farming', 'mechanics', 'research'];
export const SKILL_N = { cooking: 'Cooking', building: 'Building', medicine: 'Medicine', farming: 'Farming', mechanics: 'Mechanics', research: 'Research' };
export const skillMult = (lv) => 0.6 + 0.2 * lv; // 1 -> 0.8, 3 -> 1.2, 5 -> 1.6

// ---------------------------------------------------------------- buildings
// slots[lvl-1] = worker slots; soldierSlots for towers / training yard.
// place: inside fence, outside fence, or anywhere.
export const BUILDINGS = {
  hq: { n: 'Command', desc: 'Heart of the camp. Caps every other building’s level. If it falls, the camp falls.', size: [4, 3], cat: 'core', place: 'inside', maxLvl: 5, slots: [1, 2, 2, 3, 3], skill: 'building', unique: true, hp: 1400,
    upCost: [null, { wood: 150, scrap: 100 }, { wood: 260, scrap: 200, parts: 4 }, { wood: 420, scrap: 340, parts: 12 }, { wood: 640, scrap: 520, parts: 25 }], effect: 'Builders speed up construction and repairs.' },
  shelter: { n: 'Shelter', desc: 'Bunk house. Everyone needs a bed or morale drops.', size: [4, 3], cat: 'core', place: 'inside', maxLvl: 5, slots: [0, 0, 0, 0, 0], cost: { wood: 60, scrap: 10 }, hp: 380, beds: [6, 10, 14, 18, 24] },
  kitchen: { n: 'Kitchen', desc: 'Cooks meals. Each cook feeds 8 people. People who eat raw food eat 50% more and lose morale.', size: [3, 3], cat: 'production', place: 'inside', maxLvl: 5, slots: [2, 3, 3, 4, 5], skill: 'cooking', cost: { wood: 50, scrap: 20 }, hp: 300 },
  water: { n: 'Water Purifier', desc: 'Filters rain and well water. +9 water per worker per day.', size: [3, 3], cat: 'production', place: 'inside', maxLvl: 5, slots: [1, 2, 2, 3, 3], skill: 'mechanics', cost: { wood: 40, scrap: 40 }, hp: 300 },
  farm: { n: 'Farm', desc: 'Crop rows, then a greenhouse. +7 food per worker per day, uses some water.', size: [5, 4], cat: 'production', place: 'inside', maxLvl: 5, slots: [2, 3, 4, 5, 6], skill: 'farming', cost: { wood: 60 }, hp: 260 },
  storage: { n: 'Storage', desc: 'Shipping containers. Each level adds 250 capacity to every resource.', size: [4, 3], cat: 'core', place: 'inside', maxLvl: 5, slots: [0, 0, 0, 0, 0], cost: { wood: 50, scrap: 30 }, hp: 420 },
  generator: { n: 'Generator', desc: 'Diesel power for lights, turrets, radio and lab. Burns fuel and makes noise.', size: [2, 2], cat: 'core', place: 'inside', maxLvl: 5, slots: [1, 1, 1, 2, 2], skill: 'mechanics', cost: { scrap: 60, fuel: 10 }, hp: 240, power: [4, 6, 8, 11, 14], fuelDay: [4, 5, 6, 7, 8] },
  workshop: { n: 'Scrap Workshop', desc: 'Salvages wood and junk into scrap. Needed for traps.', size: [4, 3], cat: 'production', place: 'inside', maxLvl: 5, slots: [1, 2, 2, 3, 3], skill: 'mechanics', cost: { wood: 70, scrap: 20 }, hp: 340 },
  ammo: { n: 'Ammo Bench', desc: 'Reloads brass. +24 ammo per worker per day for 3 scrap.', size: [3, 2], cat: 'production', place: 'inside', maxLvl: 5, slots: [2, 2, 3, 3, 4], skill: 'mechanics', cost: { wood: 40, scrap: 50 }, hp: 260 },
  armory: { n: 'Armory', desc: 'Gun racks and a workbench. Holds 10 more items per level; repairs, crafts and salvages gear.', size: [3, 3], cat: 'military', place: 'inside', maxLvl: 5, slots: [1, 1, 2, 2, 2], skill: 'mechanics', cost: { wood: 40, scrap: 80 }, hp: 420, hqReq: 2 },
  refinery: { n: 'Fuel Refinery', desc: 'Distils crops into biofuel. +4 fuel per worker per day for 2 food.', size: [3, 3], cat: 'production', place: 'inside', maxLvl: 5, slots: [1, 2, 2, 3, 3], skill: 'mechanics', cost: { scrap: 90, wood: 30 }, hp: 300, use: 1, hqReq: 2 },
  barracks: { n: 'Barracks', desc: 'Bunks for soldiers. Trains survivors into soldiers. Level caps your army size.', size: [4, 3], cat: 'military', place: 'inside', maxLvl: 5, slots: [0, 0, 0, 0, 0], cost: { wood: 80, scrap: 30 }, hp: 420, bunks: [4, 8, 12, 16, 20] },
  yard: { n: 'Training Yard', desc: 'Soldiers posted here gain experience during the day.', size: [5, 3], cat: 'military', place: 'inside', maxLvl: 5, slots: [0, 0, 0, 0, 0], soldierSlots: [2, 3, 4, 5, 6], cost: { wood: 40 }, hp: 200 },
  infirmary: { n: 'Infirmary', desc: 'Heals the injured faster, treats early bites with medicine, makes medicine.', size: [4, 3], cat: 'core', place: 'inside', maxLvl: 5, slots: [1, 2, 2, 3, 3], skill: 'medicine', cost: { wood: 50, scrap: 40 }, hp: 320 },
  garage: { n: 'Garage', desc: 'Builds and repairs vehicles. Vehicles make expeditions three times faster.', size: [4, 3], cat: 'military', place: 'inside', maxLvl: 5, slots: [1, 1, 2, 2, 3], skill: 'mechanics', cost: { wood: 60, scrap: 90 }, hp: 420, hqReq: 2 },
  radio: { n: 'Radio Tower', desc: 'Reveals the map, picks up survivor signals and gives earlier horde warnings.', size: [2, 2], cat: 'core', place: 'inside', maxLvl: 5, slots: [1, 1, 1, 2, 2], skill: 'research', cost: { scrap: 70, wood: 20 }, hp: 200, use: 1 },
  lab: { n: 'Research Lab', desc: 'Researches the tech tree, all the way to a cure.', size: [3, 3], cat: 'core', place: 'inside', maxLvl: 5, slots: [1, 2, 2, 3, 4], skill: 'research', cost: { scrap: 100, wood: 40, parts: 2 }, hp: 300, use: 2, hqReq: 2 },
  // defenses
  tower: { n: 'Watchtower', desc: 'Raised platform for 2 soldiers: +25% range, safe from most zombies.', size: [2, 2], cat: 'defense', place: 'inside', maxLvl: 3, slots: [0, 0, 0], soldierSlots: [2, 2, 3], cost: { wood: 45 }, hp: 300 },
  spotlight: { n: 'Spotlight', desc: 'Sweeping light. Soldiers aim better at what it lights.', size: [1, 1], cat: 'defense', place: 'inside', maxLvl: 2, slots: [0, 0], cost: { scrap: 25 }, hp: 120, use: 1 },
  turret: { n: 'Auto-Turret', desc: 'Automatic gun. Needs power and ammo.', size: [1, 1], cat: 'defense', place: 'inside', maxLvl: 3, slots: [0, 0, 0], cost: { scrap: 70, parts: 3 }, hp: 160, use: 2, research: 'turrets' },
  barrel: { n: 'Fire Barrel', desc: 'Burns zombies that pass it and lights the night. 2 fuel per night.', size: [1, 1], cat: 'trap', place: 'anywhere', maxLvl: 1, slots: [0], cost: { scrap: 10, fuel: 4 }, hp: 80 },
  spikes: { n: 'Spike Pit', desc: 'Sharpened stakes. 30 damage per zombie, 6 uses. Crawlers slip under.', size: [1, 1], cat: 'trap', place: 'outside', maxLvl: 1, slots: [0], cost: { wood: 15 }, hp: 60, uses: 6 },
  wire: { n: 'Barbed Wire', desc: 'Slows zombies by half and cuts them. Crawlers slip under.', size: [1, 1], cat: 'trap', place: 'outside', maxLvl: 1, slots: [0], cost: { scrap: 12 }, hp: 60, uses: 40 },
  decoy: { n: 'Noise Decoy', desc: 'Siren box. At night it pulls nearby zombies to it for 40 seconds, then needs re-arming.', size: [1, 1], cat: 'trap', place: 'outside', maxLvl: 1, slots: [0], cost: { scrap: 30, parts: 1 }, hp: 90 },
};
export const BUILD_ORDER = ['shelter', 'kitchen', 'water', 'farm', 'storage', 'generator', 'workshop', 'ammo', 'infirmary', 'barracks', 'yard', 'radio', 'armory', 'refinery', 'garage', 'lab', 'tower', 'spotlight', 'turret', 'barrel', 'spikes', 'wire', 'decoy'];

export function buildCost(type, lvl) { // cost to reach `lvl` (1 = build)
  const d = BUILDINGS[type];
  if (d.upCost && d.upCost[lvl - 1]) return { ...d.upCost[lvl - 1] };
  const base = d.cost || {};
  const f = Math.pow(1.7, lvl - 1), out = {};
  for (const k in base) out[k] = Math.round(base[k] * f / 5) * 5;
  if (lvl >= 3) out.parts = (out.parts || 0) + (lvl - 2) * 3;
  return out;
}
export function buildTime(type, lvl) { // game minutes
  const d = BUILDINGS[type];
  const area = d.size[0] * d.size[1];
  if (d.cat === 'trap') return 10;
  return Math.round(30 * lvl * Math.min(2, Math.max(0.6, area / 9)));
}
export function buildingMaxHp(type, lvl) { return Math.round(BUILDINGS[type].hp * (1 + 0.35 * (lvl - 1))); }

export const WALL_TIERS = [
  { n: 'Wood palisade', hp: 150, repair: { wood: 1 } },
  { n: 'Metal sheeting', hp: 350, repair: { scrap: 1 }, upgrade: { scrap: 6 }, research: 'metal_walls' },
  { n: 'Concrete', hp: 700, repair: { scrap: 1 }, upgrade: { scrap: 8, wood: 4 }, research: 'concrete_walls' },
];
export const GATE_HP_MULT = 0.6;          // gate is the weak point
export const FENCE_START = { x0: 30, y0: 21, x1: 50, y1: 35 };
export const FENCE_GROW = 3, FENCE_MAX = 4;
export const fenceCost = (n) => ({ wood: 140 * n, scrap: 70 * n }); // to reach expansion n

// ---------------------------------------------------------------- soldiers
export const CLASSES = {
  rifleman: { n: 'Rifleman', c: '#f2a63b', hp: 100, spd: 60, acc: 1.0, carry: 40, loot: 1, cats: ['rifle', 'smg', 'pistol', 'bow'], start: 'hunting_rifle', ab: 'grenade', blurb: 'All-round. Reliable at any range.' },
  brawler: { n: 'Brawler', c: '#ff5a3c', hp: 135, spd: 68, acc: 1.0, carry: 40, loot: 1, cats: ['melee'], start: 'bat', ab: 'rage', biteX: 1.6, blurb: 'Silent melee. No ammo, no noise, but can get bitten.' },
  shotgunner: { n: 'Shotgunner', c: '#c38cff', hp: 115, spd: 58, acc: 1.0, carry: 40, loot: 1, cats: ['shotgun', 'pistol'], start: 'pump_shotgun', ab: 'blast', unlock: 2, blurb: 'Close range knockback. Loud.' },
  sniper: { n: 'Sniper', c: '#5fb7ff', hp: 85, spd: 52, acc: 1.15, carry: 35, loot: 1, cats: ['sniper', 'bow', 'pistol'], start: 'bolt_rifle', ab: 'headshot', unlock: 3, blurb: 'Long-range headshots. Slow to fire.' },
  medic: { n: 'Medic', c: '#ff7aa8', hp: 90, spd: 60, acc: 0.85, carry: 40, loot: 1, cats: ['pistol', 'smg'], start: 'pistol', ab: 'heal', blurb: 'Heals and cures early bites. Weak in a fight.' },
  engineer: { n: 'Engineer', c: '#ffe04a', hp: 80, spd: 58, acc: 0.9, carry: 45, loot: 1.1, cats: ['pistol', 'smg', 'shotgun'], start: 'pistol', ab: 'trap', unlock: 2, blurb: 'Repairs walls, places traps. Fragile.' },
  scout: { n: 'Scout', c: '#7ee08a', hp: 70, spd: 86, acc: 0.95, carry: 50, loot: 1.5, cats: ['smg', 'pistol', 'melee', 'bow'], start: 'pistol', ab: 'flare', blurb: 'Fast, reveals fog, loots faster. Low HP.' },
  heavy: { n: 'Heavy', c: '#4ad6c8', hp: 145, spd: 46, acc: 0.9, carry: 30, loot: 0.9, cats: ['lmg', 'flame'], start: 'lmg', ab: 'suppress', unlock: 4, blurb: 'Machine gun or flamethrower. Burns ammo and fuel.' },
};
export const CLASS_ORDER = ['rifleman', 'brawler', 'shotgunner', 'sniper', 'medic', 'engineer', 'scout', 'heavy'];

export const ABILITIES = {
  grenade: { n: 'Grenade', target: 'ground', cd: 40, d: 'Throw a grenade: 70 damage in a blast.' },
  rage: { n: 'Rage', target: null, cd: 30, d: '+50% speed and damage for 8s.' },
  blast: { n: 'Point Blank', target: null, cd: 20, d: 'Knock back and hurt everything within 3 metres.' },
  headshot: { n: 'Headshot', target: 'zombie', cd: 30, d: 'Kill one zombie outright (bosses take 400).' },
  heal: { n: 'Heal', target: null, cd: 25, d: 'Heal nearby allies 45 HP and cure early bites (1 medicine).' },
  trap: { n: 'Spike Trap', target: 'ground', cd: 30, d: 'Drop a spike pit (5 scrap).' },
  flare: { n: 'Flare', target: 'ground', cd: 40, d: 'Light up an area for 25s.' },
  suppress: { n: 'Suppress', target: null, cd: 30, d: 'Double fire rate for 6s.' },
};

export const TRAITS = {
  steady: { n: 'Steady Hands', d: '+15% accuracy', good: true },
  tough: { n: 'Tough', d: '+20% max HP', good: true },
  quick: { n: 'Quick Hands', d: '+15% fire rate', good: true },
  nightowl: { n: 'Night Owl', d: 'No accuracy loss in the dark', good: true },
  lucky: { n: 'Lucky', d: '+25% loot, better gear finds', good: true },
  fastlegs: { n: 'Fast Legs', d: '+12% speed', good: true },
  leader: { n: 'Born Leader', d: 'Squadmates gain morale', good: true },
  silent: { n: 'Light Step', d: '30% less noise', good: true },
  coward: { n: 'Coward', d: 'Flees when hurt, morale falls faster', good: false },
  clumsy: { n: 'Clumsy', d: '-12% accuracy', good: false },
  loud: { n: 'Loud', d: '+30% noise', good: false },
  glutton: { n: 'Glutton', d: 'Eats double', good: false },
  hothead: { n: 'Hothead', d: '+15% damage, -10% accuracy', good: null },
};
export const PERKS = {
  marksman: { n: 'Marksman', d: '+8% accuracy' }, hardened: { n: 'Hardened', d: '+15 max HP' },
  sprinter: { n: 'Sprinter', d: '+8% speed' }, scavenger: { n: 'Scavenger', d: '+15% loot' },
  deadeye: { n: 'Deadeye', d: '+10% damage' }, tireless: { n: 'Tireless', d: '-25% stamina drain' },
  thickskin: { n: 'Thick Skin', d: '+15% bite resistance' }, quickdraw: { n: 'Quickdraw', d: '+10% fire rate' },
  medtrained: { n: 'Field Dressing', d: 'Heals 1 HP/s while out of combat' }, ironwill: { n: 'Iron Will', d: 'Morale never drops below 30' },
};
export const xpForLevel = (lv) => Math.round(80 * Math.pow(lv, 1.55)); // xp needed to go from lv to lv+1
export const MAX_LEVEL = 20;

// ---------------------------------------------------------------- items
export const RARITY = [
  { n: 'Common', c: '#b8b0a0', m: 1 }, { n: 'Uncommon', c: '#7fd36a', m: 1.12 },
  { n: 'Rare', c: '#5fa8ff', m: 1.26 }, { n: 'Epic', c: '#c38cff', m: 1.45 },
];
// weapons: dmg per hit (or per pellet), rate shots/s, range px, acc 0..1, noise per shot, ammo per shot
export const ITEMS = {
  // melee
  bat: { n: 'Baseball Bat', slot: 'weapon', cat: 'melee', dmg: 16, rate: 1.1, range: 34, acc: 0.92, noise: 0, melee: 1 },
  crowbar: { n: 'Crowbar', slot: 'weapon', cat: 'melee', dmg: 19, rate: 1.25, range: 34, acc: 0.92, noise: 0, melee: 1 },
  machete: { n: 'Machete', slot: 'weapon', cat: 'melee', dmg: 24, rate: 1.2, range: 36, acc: 0.92, noise: 0, melee: 1 },
  fire_axe: { n: 'Fire Axe', slot: 'weapon', cat: 'melee', dmg: 36, rate: 0.8, range: 38, acc: 0.9, noise: 0, melee: 1 },
  katana: { n: 'Katana', slot: 'weapon', cat: 'melee', dmg: 42, rate: 1.25, range: 40, acc: 0.95, noise: 0, melee: 1, minRar: 2 },
  // pistols
  pistol: { n: '9mm Pistol', slot: 'weapon', cat: 'pistol', dmg: 14, rate: 2.0, range: 190, acc: 0.7, noise: 3, ammo: 1 },
  revolver: { n: '.357 Revolver', slot: 'weapon', cat: 'pistol', dmg: 28, rate: 1.0, range: 210, acc: 0.72, noise: 4, ammo: 1 },
  silenced_pistol: { n: 'Suppressed Pistol', slot: 'weapon', cat: 'pistol', dmg: 13, rate: 1.8, range: 170, acc: 0.72, noise: 0.6, ammo: 1 },
  // smgs
  smg: { n: 'Submachine Gun', slot: 'weapon', cat: 'smg', dmg: 10, rate: 6.5, range: 175, acc: 0.55, noise: 3, ammo: 1 },
  // rifles
  hunting_rifle: { n: 'Hunting Rifle', slot: 'weapon', cat: 'rifle', dmg: 38, rate: 0.9, range: 300, acc: 0.8, noise: 6, ammo: 1 },
  assault_rifle: { n: 'Assault Rifle', slot: 'weapon', cat: 'rifle', dmg: 18, rate: 4.2, range: 265, acc: 0.66, noise: 5, ammo: 1 },
  battle_rifle: { n: 'Battle Rifle', slot: 'weapon', cat: 'rifle', dmg: 32, rate: 2.6, range: 290, acc: 0.72, noise: 6, ammo: 1, minRar: 1 },
  crossbow: { n: 'Crossbow', slot: 'weapon', cat: 'bow', dmg: 44, rate: 0.6, range: 260, acc: 0.82, noise: 0.4, ammo: 0 },
  // shotguns
  pump_shotgun: { n: 'Pump Shotgun', slot: 'weapon', cat: 'shotgun', dmg: 9, pellets: 6, rate: 0.9, range: 125, acc: 0.85, noise: 8, ammo: 1, knock: 22 },
  combat_shotgun: { n: 'Combat Shotgun', slot: 'weapon', cat: 'shotgun', dmg: 9, pellets: 6, rate: 1.9, range: 135, acc: 0.85, noise: 8, ammo: 1, knock: 20, minRar: 1 },
  // snipers
  bolt_rifle: { n: 'Bolt-Action Rifle', slot: 'weapon', cat: 'sniper', dmg: 90, rate: 0.45, range: 470, acc: 0.9, noise: 7, ammo: 1, head: 0.25 },
  marksman_rifle: { n: 'Marksman Rifle', slot: 'weapon', cat: 'sniper', dmg: 62, rate: 1.0, range: 430, acc: 0.86, noise: 7, ammo: 1, head: 0.18, minRar: 1 },
  anti_materiel: { n: 'Anti-Materiel Rifle', slot: 'weapon', cat: 'sniper', dmg: 190, rate: 0.3, range: 540, acc: 0.9, noise: 12, ammo: 2, head: 0.3, pierce: 3, minRar: 2 },
  // heavy
  lmg: { n: 'Light Machine Gun', slot: 'weapon', cat: 'lmg', dmg: 14, rate: 9, range: 250, acc: 0.5, noise: 9, ammo: 1 },
  flamethrower: { n: 'Flamethrower', slot: 'weapon', cat: 'flame', dmg: 7, rate: 6, range: 115, acc: 1, noise: 2, fuel: 0.06, fire: 1, minRar: 1 },
  // armor
  leather_jacket: { n: 'Leather Jacket', slot: 'armor', armor: 0.10, bite: 0.12, spd: 0 },
  bite_guards: { n: 'Bite Guards', slot: 'armor', armor: 0.18, bite: 0.5, spd: -0.02 },
  police_vest: { n: 'Police Vest', slot: 'armor', armor: 0.25, bite: 0.15, spd: 0 },
  riot_armor: { n: 'Riot Armor', slot: 'armor', armor: 0.34, bite: 0.42, spd: -0.08 },
  plate_carrier: { n: 'Plate Carrier', slot: 'armor', armor: 0.44, bite: 0.2, spd: -0.1 },
  hazmat_suit: { n: 'Hazmat Suit', slot: 'armor', armor: 0.1, bite: 0.3, spd: -0.04, gas: 1 },
  military_armor: { n: 'Military Armor', slot: 'armor', armor: 0.5, bite: 0.35, spd: -0.06, minRar: 1 },
  // utility
  backpack: { n: 'Backpack', slot: 'utility', carry: 30, d: '+30 carry' },
  medkit: { n: 'Field Medkit', slot: 'utility', selfheal: 45, d: 'Heals 45 HP once when badly hurt' },
  grenades: { n: 'Grenade Pouch', slot: 'utility', ability: 'grenade', d: 'Adds the Grenade ability' },
  flares: { n: 'Flare Kit', slot: 'utility', ability: 'flare', d: 'Adds the Flare ability' },
  binoculars: { n: 'Binoculars', slot: 'utility', rangeX: 0.15, d: '+15% range' },
  suppressor: { n: 'Suppressor', slot: 'utility', noiseX: -0.7, d: '-70% gun noise' },
  night_vision: { n: 'Night Vision', slot: 'utility', nv: 1, d: 'No accuracy loss in the dark', minRar: 1 },
  stims: { n: 'Stim Pack', slot: 'utility', stamX: -0.5, d: 'Half stamina drain' },
};
export const FISTS = { n: 'Fists', slot: 'weapon', cat: 'melee', dmg: 6, rate: 1.2, range: 30, acc: 0.9, noise: 0, melee: 1 };

// ---------------------------------------------------------------- zombies
// spd px/s at day; night multiplies by NIGHT_SPEED
export const NIGHT_SPEED = 1.3;
export const ZOMBIES = {
  shambler: { n: 'Shambler', hp: 36, spd: 22, dmg: 6, wall: 5, xp: 4, r: 11 },
  runner: { n: 'Runner', hp: 26, spd: 66, dmg: 5, wall: 3, xp: 6, r: 10, from: 2 },
  bloater: { n: 'Bloater', hp: 75, spd: 17, dmg: 6, wall: 5, xp: 10, r: 15, from: 4, gas: 1 },
  brute: { n: 'Brute', hp: 280, spd: 20, dmg: 20, wall: 24, xp: 30, r: 17, from: 8 },
  screamer: { n: 'Screamer', hp: 36, spd: 30, dmg: 4, wall: 3, xp: 12, r: 11, from: 6, scream: 1 },
  crawler: { n: 'Crawler', hp: 30, spd: 26, dmg: 5, wall: 3, xp: 5, r: 10, from: 7, under: 1 },
  climber: { n: 'Climber', hp: 46, spd: 32, dmg: 7, wall: 4, xp: 7, r: 11, from: 5, climb: 1 },
  armored: { n: 'Armored', hp: 125, spd: 21, dmg: 9, wall: 7, xp: 14, r: 12, from: 10, armored: 1 },
  hive: { n: 'Hive Mother', hp: 3200, spd: 12, dmg: 40, wall: 60, xp: 400, r: 34, boss: 1 },
};
export const ZOMBIE_WEIGHTS = (d) => [
  ['shambler', 10], ['runner', d >= 2 ? 3 + d * 0.1 : 0], ['bloater', d >= 4 ? 1.5 : 0], ['climber', d >= 5 ? 2 : 0],
  ['screamer', d >= 6 ? 0.8 : 0], ['crawler', d >= 7 ? 2 : 0], ['brute', d >= 8 ? 1 + d * 0.03 : 0], ['armored', d >= 10 ? 1.5 + d * 0.04 : 0],
];

// ---------------------------------------------------------------- world
export const WORLD_W = 2400, WORLD_H = 1600, BASE_WX = 1200, BASE_WY = 800;
export const PX_PER_KM = 200;
export const FOOT_MIN_PER_KM = 15;  // game minutes per km on foot
export const LOC_TYPES = {
  gas: { n: 'Gas Station', danger: 1, icon: 'fuel', res: { fuel: [3, 8], scrap: [1, 5], food: [0, 2] }, gear: [['pistol', 3], ['crowbar', 3], ['backpack', 2], ['flares', 2], ['leather_jacket', 2]], surv: 0.03, count: 3 },
  supermarket: { n: 'Supermarket', danger: 2, icon: 'cart', res: { food: [5, 11], water: [4, 9], medicine: [0, 1] }, gear: [['bat', 3], ['backpack', 3], ['crowbar', 1], ['leather_jacket', 2]], surv: 0.07, count: 3 },
  hospital: { n: 'Hospital', danger: 4, icon: 'cross', res: { medicine: [2, 5], food: [0, 2], parts: [0, 1] }, gear: [['medkit', 4], ['hazmat_suit', 2], ['stims', 3], ['bite_guards', 2], ['silenced_pistol', 1]], surv: 0.22, count: 2 },
  police: { n: 'Police Station', danger: 4, icon: 'badge', res: { ammo: [8, 20], scrap: [0, 3] }, gear: [['pistol', 3], ['revolver', 3], ['pump_shotgun', 3], ['smg', 2], ['police_vest', 3], ['riot_armor', 2], ['bite_guards', 1], ['flares', 1]], surv: 0.06, count: 2 },
  hardware: { n: 'Hardware Store', danger: 2, icon: 'wrench', res: { wood: [5, 12], scrap: [4, 9], parts: [0, 1] }, gear: [['fire_axe', 3], ['machete', 3], ['crowbar', 2], ['crossbow', 1], ['backpack', 1]], surv: 0.04, count: 2 },
  farm: { n: 'Farm', danger: 1, icon: 'barn', res: { food: [6, 13], water: [2, 6], wood: [1, 4] }, gear: [['hunting_rifle', 3], ['pump_shotgun', 2], ['crossbow', 1], ['machete', 2], ['binoculars', 1]], surv: 0.05, count: 3 },
  residential: { n: 'Residential Block', danger: 1.5, icon: 'house', res: { food: [2, 6], water: [1, 4], wood: [2, 5], medicine: [0, 1], scrap: [0, 3] }, gear: [['bat', 3], ['revolver', 2], ['hunting_rifle', 2], ['leather_jacket', 3], ['backpack', 2], ['binoculars', 1], ['crossbow', 1]], surv: 0.15, count: 6 },
  military: { n: 'Military Checkpoint', danger: 5, icon: 'star', res: { ammo: [12, 26], parts: [1, 3], blueprints: [0, 1], fuel: [0, 4] }, gear: [['assault_rifle', 4], ['battle_rifle', 2], ['bolt_rifle', 2], ['marksman_rifle', 1], ['lmg', 2], ['flamethrower', 1], ['combat_shotgun', 1], ['anti_materiel', 0.5], ['military_armor', 2], ['plate_carrier', 2], ['grenades', 3], ['night_vision', 1], ['suppressor', 1]], surv: 0.04, count: 2 },
  drop: { n: 'Supply Drop', danger: 3, icon: 'crate', res: { ammo: [10, 20], medicine: [2, 4], food: [4, 8], parts: [1, 2] }, gear: [['assault_rifle', 2], ['grenades', 2], ['plate_carrier', 1], ['medkit', 2], ['night_vision', 1]], surv: 0, count: 0, temp: 1 },
};
export const STREETS = ['Maple', 'Cedar', 'Harlow', 'Pine', 'Willow', 'Oakridge', 'Station', 'Mill', 'Riverside', 'Elm', 'Birch', 'Granite', 'Ash', 'Lakeview', 'Union', 'Hollow', 'Fairview', 'Kestrel', 'Bramble', 'Juniper', 'Quarry', 'Linden', 'Market', 'Sparrow', 'Copper', 'Hawthorn'];
export const LOC_NAMES = {
  gas: ['Route 9 Fuel', 'Last Stop Gas', 'Crossroads Gas', 'Pinecrest Service'],
  supermarket: ['FreshCo Market', 'Value Foods', 'Corner Grocer', 'Harvest Mart'],
  hospital: ['St. Brennan Hospital', 'County General', 'Mercy Clinic'],
  police: ['Precinct 12', 'County Sheriff', 'Highway Patrol Post'],
  hardware: ['Ironworks Hardware', 'Builders Depot', 'Nuts & Bolts'],
  farm: ['Holloway Farm', 'Greer Ranch', 'Sunset Orchard', 'Miller Dairy'],
  residential: ['Blocks', 'Terrace', 'Court', 'Heights', 'Row', 'Gardens', 'Estates'],
  military: ['Checkpoint Bravo', 'Checkpoint Delta', 'FOB Granite'],
  drop: ['Supply Drop'],
};

export const RESEARCH = {
  metal_walls: { n: 'Metal Walls', d: 'Unlocks metal wall sheeting (350 HP per section).', rp: 60, cost: { scrap: 40 }, req: [] },
  ballistics: { n: 'Ballistics', d: '+10% firearm damage.', rp: 70, cost: { scrap: 20 }, req: [] },
  scavenging: { n: 'Scavenging Techniques', d: '+20% loot from expeditions.', rp: 70, cost: {}, req: [] },
  hydroponics: { n: 'Hydroponics', d: 'Farms make 30% more food and need no water.', rp: 80, cost: { scrap: 30 }, req: [] },
  silencers: { n: 'Silenced Weapons', d: 'All gunfire makes 25% less noise. Armory can craft suppressors.', rp: 90, cost: { scrap: 30 }, req: [] },
  rations: { n: 'Field Rations', d: 'Stamina drains 30% slower outside; everyone eats 15% less.', rp: 80, cost: { food: 30 }, req: [] },
  radio_tri: { n: 'Radio Triangulation', d: 'Horde warnings list zombie types; radio reveals 50% more map.', rp: 90, cost: { scrap: 30 }, req: [] },
  fortified_gate: { n: 'Fortified Gate', d: 'Gate HP doubled.', rp: 80, cost: { scrap: 50 }, req: ['metal_walls'] },
  adv_traps: { n: 'Advanced Traps', d: 'Traps deal double damage and last twice as long.', rp: 90, cost: { scrap: 30 }, req: ['metal_walls'] },
  field_med: { n: 'Field Medicine', d: 'Bites take 50% longer to turn. Medics heal 50% more.', rp: 100, cost: { medicine: 5 }, req: [] },
  turrets: { n: 'Auto-Turrets', d: 'Unlocks auto-turrets.', rp: 120, cost: { parts: 6 }, req: ['ballistics'] },
  vehicles: { n: 'Heavy Vehicles', d: 'Garage can build trucks (6 seats, big cargo).', rp: 110, cost: { scrap: 40 }, req: ['scavenging'] },
  floodlights: { n: 'Floodlights', d: 'Spotlights reach 50% further.', rp: 70, cost: { scrap: 20 }, req: ['radio_tri'] },
  concrete_walls: { n: 'Concrete Walls', d: 'Unlocks concrete walls (700 HP per section).', rp: 200, cost: { scrap: 120, parts: 8 }, req: ['metal_walls', 'fortified_gate'] },
  armor_smith: { n: 'Armor Smithing', d: 'Armory crafts armor from blueprints. +10% armor for everyone.', rp: 150, cost: { parts: 6 }, req: ['ballistics'] },
  cure: { n: 'The Cure', d: 'A vaccine. Bites can be cured at any stage and nobody turns inside the infirmary.', rp: 600, cost: { medicine: 30, parts: 20 }, req: ['field_med', 'radio_tri'] },
};

export const VEHICLES = {
  car: { n: 'Hatchback', seats: 4, carry: 120, fuelKm: 1, speed: 3, cost: { scrap: 60, parts: 4, fuel: 15 }, garage: 1 },
  truck: { n: 'Cargo Truck', seats: 6, carry: 320, fuelKm: 2, speed: 2.6, cost: { scrap: 140, parts: 10, fuel: 25 }, garage: 3, research: 'vehicles' },
};

export const FACTIONS = {
  rust: { n: 'Rust Dogs', d: 'Raiders. They take what they want.', start: -30 },
  traders: { n: 'Free Traders', d: 'A caravan that trades along the highway.', start: 10 },
  greenway: { n: 'Greenway Collective', d: 'Farmers holding out in the valley.', start: 0 },
};

export const MILESTONES = [
  { id: 'd3', n: 'Survive 3 days', test: (s) => s.stats.days >= 3, lp: 1 },
  { id: 'd7', n: 'Survive the first Blood Moon', test: (s) => s.stats.days >= 7, lp: 2 },
  { id: 'd14', n: 'Survive 14 days', test: (s) => s.stats.days >= 14, lp: 3 },
  { id: 'd30', n: 'Survive 30 days', test: (s) => s.stats.days >= 30, lp: 5 },
  { id: 'd50', n: 'Survive 50 days', test: (s) => s.stats.days >= 50, lp: 8 },
  { id: 'd100', n: 'Survive 100 days', test: (s) => s.stats.days >= 100, lp: 15 },
  { id: 'k100', n: 'Kill 100 zombies', test: (s) => s.stats.kills >= 100, lp: 1 },
  { id: 'k1000', n: 'Kill 1,000 zombies', test: (s) => s.stats.kills >= 1000, lp: 4 },
  { id: 'hive', n: 'Kill a Hive Mother', test: (s) => s.stats.bosses >= 1, lp: 3 },
  { id: 'pop20', n: 'Grow to 20 survivors', test: (s) => s.workers.length + s.soldiers.length >= 20, lp: 2 },
  { id: 'outpost', n: 'Build an outpost', test: (s) => s.world.locs.some((l) => l.outpost), lp: 2 },
  { id: 'cure', n: 'Research the Cure', test: (s) => !!s.research.done.cure, lp: 6 },
];
export const LEGACY_PERKS = {
  stockpile: { n: 'Stockpile', d: 'Start with +60 food, +60 water and +100 ammo.', cost: 2 },
  veteran: { n: 'Veteran', d: 'Start with one extra level-3 Rifleman.', cost: 3 },
  engineer: { n: 'Founding Engineer', d: 'Start with an Engineer and metal walls researched.', cost: 4 },
  scout_net: { n: 'Scout Network', d: 'The whole map starts revealed.', cost: 3 },
  armory: { n: 'Old Armory', d: 'Start with 3 uncommon weapons and a police vest.', cost: 3 },
};

export const FIRST_NAMES = ['Ruth', 'Ben', 'Mara', 'Jonah', 'Ines', 'Theo', 'Kofi', 'Lena', 'Diego', 'Amara', 'Sam', 'Yuki', 'Omar', 'Priya', 'Cal', 'Nell', 'Ezra', 'Tess', 'Malik', 'Ana', 'Hugo', 'Zara', 'Ike', 'June', 'Ravi', 'Maya', 'Felix', 'Ada', 'Luis', 'Noor', 'Wes', 'Iris', 'Tomas', 'Kira', 'Abe', 'Lucia', 'Dev', 'Rosa', 'Finn', 'Hana', 'Marco', 'Esi', 'Jules', 'Vera', 'Nico', 'Sade', 'Otto', 'Mei', 'Rafael', 'Bea'];
export const LAST_NAMES = ['Cole', 'Hart', 'Okafor', 'Reyes', 'Lindqvist', 'Nakamura', 'Haddad', 'Patel', 'Novak', 'Mensah', 'Byrne', 'Silva', 'Kowalski', 'Adeyemi', 'Moreau', 'Tanaka', 'Duarte', 'Fischer', 'Osei', 'Quinn', 'Ivanova', 'Park', 'Becker', 'Rossi', 'Vance', 'Achebe', 'Larsen', 'Costa', 'Sato', 'Murphy', 'Khan', 'Weber', 'Torres', 'Holm', 'Abara', 'Price'];
export const SQUAD_NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
