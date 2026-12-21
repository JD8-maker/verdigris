// Resources, recipes and fictional equipment. Numbers are arcade gameplay values only.
export const RES = {
  fabric: { name: 'Fabric', cap: 8, color: '#c9b28a' }, scrap: { name: 'Scrap', cap: 10, color: '#a7adb0' }, medical: { name: 'Medical', cap: 6, color: '#e07a6a' },
  electronics: { name: 'Electronics', cap: 6, color: '#7fc4d8' }, materials: { name: 'Materials', cap: 10, color: '#b98f5c' }, chemicals: { name: 'Solvent', cap: 6, color: '#a6c95a' },
};
export const AMMO = { slugs: { name: 'Pistol rounds', cap: 24 }, bolts: { name: 'Rifle rounds', cap: 10 }, scatter: { name: 'Shells', cap: 12 } };

// Upgrades marked `con` carry a real downside, so stacking everything is not automatically right.
const U = (id, name, desc, cost, m, con) => ({ id, name, desc, cost, m, con });
export const EQUIP = {
  popper: { name: 'Popper', slot: 'hip', kind: 'gun', role: 'Compact sidearm', dmg: 28, rate: 3.6, mag: 9, reload: 1.4, spread: .005, range: 40, noise: 20, ammo: 'slugs', color: 0x8a8f86,
    ups: [U('mag', 'Long stack', '+5 capacity, slower reload', 20, { mag: 5, reload: 1.2 }, 'Reload 20% slower'), U('hush', 'Felt collar', 'Half the noise, less punch', 25, { noise: .5, dmg: .85 }, '-15% damage'), U('hot', 'Hot coil', '+35% damage, louder', 35, { dmg: 1.35, noise: 1.35 }, 'Louder'), U('grip', 'Cork grip', 'Steadier shots', 15, { spread: .5 })] },
  ratchet: { name: 'Ratchet', slot: 'hip', kind: 'gun', role: 'Rapid, wild sidearm', dmg: 13, rate: 8, mag: 18, reload: 1.8, spread: .028, range: 28, noise: 22, auto: true, ammo: 'slugs', color: 0x9c7b4d, unlock: 'eq_ratchet',
    ups: [U('drum', 'Biscuit tin', '+14 capacity, more spread', 25, { mag: 14, spread: 1.25 }, 'Wider spread'), U('gov', 'Governor', 'Tighter but slower', 20, { spread: .5, rate: .75 }, 'Slower fire'), U('stag', 'Stagger springs', 'Hits stagger more often', 35, { stun: .12 })] },
  longwire: { name: 'Longwire', slot: 'back', kind: 'gun', role: 'Bolt-action rifle', dmg: 105, rate: .8, mag: 4, reload: 2.2, spread: .001, range: 90, noise: 12, scope: true, ammo: 'bolts', color: 0x5e6f62,
    ups: [U('pin', 'Pinning barbs', 'Targets are held 2s', 30, { pin: 2 }), U('rack', 'Bolt rack', '+3 capacity, heavier draw', 25, { mag: 3, rate: .8 }, 'Slower cycling'), U('rec', 'Bolt recovery', '35% chance to get a bolt back', 35, { recover: .35 })] },
  scatterbox: { name: 'Scatterbox', slot: 'back', kind: 'gun', role: 'Pump-action, close range', dmg: 15, pellets: 8, rate: 1.2, mag: 4, reload: 2.4, spread: .06, range: 16, noise: 32, stun: .35, ammo: 'scatter', color: 0x7d4c34,
    ups: [U('choke', 'Fluted throat', 'Tighter, longer reach, less stagger', 25, { spread: .6, range: 1.5, stun2: .5 }, 'Less stagger'), U('tube', 'Twin tube', '+3 capacity, slower reload', 30, { mag: 3, reload: 1.3 }, 'Slower reload'), U('blast', 'Wide bell', '+30% damage, much louder', 35, { dmg: 1.3, noise: 1.4 }, 'Much louder')] },
  bulwark: { name: 'Bulwark', slot: 'back', kind: 'shield', role: 'Defensive road-sign shield', block: .85, bash: 18, color: 0xb58a2d, unlock: 'eq_bulwark',
    ups: [U('pad', 'Padding', 'Blocks almost everything, heavier', 25, { block: .97, speed: .9 }, '-10% speed while held'), U('spike', 'Studs', 'Bash hits much harder', 25, { bash: 2 }), U('hum', 'Capacitor rim', 'Blocked melee stuns the attacker', 40, { stunBlock: 1 })] },
  prybar: { name: 'Prybar', slot: 'melee', kind: 'melee', role: 'Reliable bar. Pries locked doors, loudly', dmg: 34, reach: 1.1, stam: 12, stun: .25, kb: 1.7, color: 0x5f6b70,
    ups: [U('wrap', 'Cloth wrap', 'Silent, slightly softer', 15, { noise: .3, dmg: .9 }, '-10% damage'), U('weight', 'Lead core', '+45% damage, tiring', 30, { dmg: 1.45, stam: 1.5 }, 'Costs more stamina')] },
  shears: { name: 'Orchard Hatchet', slot: 'melee', kind: 'melee', role: 'Quick, deadly from behind', dmg: 30, reach: .85, kb: 1.1, stam: 7, ambush: 4, color: 0x6d8f6a,
    ups: [U('hone', 'Honed', '+30% damage', 25, { dmg: 1.3 }), U('barb', 'Barbed', 'Ambushes refund stamina', 20, { ambushStam: 30 })] },
};
EQUIP.bat = { name: 'Fence-post Bat', slot: 'melee', kind: 'melee', role: 'Long reach, knocks them back', dmg: 27, reach: 1.25, stam: 13, stun: .5, kb: 3, color: 0x8a6a4a, ups: [U('nails', 'Studded', '+35% damage, louder', 25, { dmg: 1.35, noise: 1.5 }, 'Louder'), U('tape', 'Taped grip', 'Less tiring', 15, { stam: .7 })] };
export const BASE_EQUIP = ['popper', 'longwire', 'scatterbox', 'prybar', 'shears'];

// Consumables held from the belt. `throw` items use the physical throw; `deploy` items are placed.
export const ITEMS = {
  bandage: { name: 'Wrap', cap: 3, kind: 'heal', heal: 40, time: 1.8 }, tonic: { name: 'Bitter tonic', cap: 2, kind: 'heal', heal: 70, time: 2.6, clears: true },
  chirper: { name: 'Chirper', cap: 4, kind: 'throw', desc: 'Sings for 6s. Everything comes to look.' }, flash: { name: 'Flash jar', cap: 4, kind: 'throw', desc: 'Stuns everything that sees it.' },
  ember: { name: 'Ember jar', cap: 3, kind: 'throw', desc: 'Burning patch for 7s.' }, snare: { name: 'Snare spool', cap: 3, kind: 'deploy', desc: 'Holds and hurts the first thing to cross it.' },
  beacon: { name: 'Mend beacon', cap: 2, kind: 'deploy', desc: 'Slowly heals everyone nearby.' }, key: { name: 'Old key', cap: 3, kind: 'key' },
};
export const RECIPES = [
  { id: 'bandage', out: 'bandage', cost: { fabric: 2, medical: 1 } }, { id: 'tonic', out: 'tonic', cost: { medical: 2, chemicals: 2 }, need: 'tonic' },
  { id: 'chirper', out: 'chirper', cost: { electronics: 1, scrap: 1 } }, { id: 'flash', out: 'flash', cost: { chemicals: 1, materials: 1 } }, { id: 'ember', out: 'ember', cost: { chemicals: 2, fabric: 1 } },
  { id: 'snare', out: 'snare', cost: { scrap: 2, materials: 1 } }, { id: 'beacon', out: 'beacon', cost: { electronics: 2, medical: 1 }, need: 'beacon' },
  { id: 'slugs', ammo: 'slugs', n: 4, cost: { scrap: 2, chemicals: 1 } }, { id: 'bolts', ammo: 'bolts', n: 2, cost: { materials: 2, scrap: 1 } }, { id: 'scatter', ammo: 'scatter', n: 2, cost: { scrap: 2, materials: 1 } },
];
// Loose objects to pick up and throw. Each has its own sound profile: radius heard and pitch used by audio.
export const THROWABLES = {
  bottle: { name: 'Bottle', loud: 15, breaks: true, tone: 'glass', stun: .5, dmg: 4 }, brick: { name: 'Brick', loud: 12, tone: 'stone', stun: 1.6, dmg: 22 },
  can: { name: 'Tin can', loud: 19, tone: 'metal', stun: .1, dmg: 2 }, pipe: { name: 'Pipe length', loud: 22, tone: 'metal', stun: 1.2, dmg: 16 }, jar: { name: 'Paint tin', loud: 17, tone: 'metal', stun: .8, dmg: 9 },
};
export const LOOT = {
  ammo: [['slugs', 4], ['bolts', 2], ['scatter', 3], ['scrap', 1]], fridge: [['chemicals', 2], ['medical', 1], ['fabric', 1], ['nothing', 3]], kitchen: [['chemicals', 3], ['fabric', 2], ['scrap', 2], ['materials', 1], ['nothing', 2]],
  drawer: [['fabric', 3], ['electronics', 2], ['medical', 1], ['slugs', 1.4], ['doc', 1], ['materials', 2], ['nothing', 3]], cabinet: [['fabric', 3], ['medical', 2], ['chemicals', 2], ['scatter', 1], ['materials', 2], ['nothing', 2]],
  shelf: [['materials', 3], ['chemicals', 2], ['scrap', 3], ['parts', 1], ['nothing', 2]], medical: [['medical', 5], ['chemicals', 2], ['bandage', 1], ['insight', 1]], tools: [['scrap', 4], ['parts', 3], ['electronics', 2], ['bolts', 1]],
  crate: [['materials', 3], ['scrap', 3], ['slugs', 2], ['bolts', 1], ['parts', 1], ['scatter', 1]], trunk: [['scrap', 2], ['fabric', 2], ['scatter', 1], ['bolts', 1], ['materials', 2], ['nothing', 2]],
  loose: [['fabric', 3], ['scrap', 3], ['medical', 2], ['electronics', 2], ['materials', 3], ['chemicals', 2], ['slugs', 1], ['parts', 1], ['bolts', .4], ['scatter', .5], ['insight', .6]],
};
export const LOOSE_DOCS = 12; // the rest belong to particular places
export const DOCS = [
  ['Note on a fridge', 'Gone to the school with Pim. The walls here are sweating green again. Soup is yours if you boil it twice.'], ['Tollman ledger', 'Bridge, north side. Took: nine tins, one clock, a promise. The promise was worth the most.'],
  ['Child\'s drawing', 'A house, four people, and a fifth shape beside the tree coloured in so hard the paper tore.'], ['Clinic log, last page', 'It does not spread by touch. It spreads by standing still near it long enough to stop minding.'],
  ['Candler hymn card', 'Light one for the road, one for the door, and one for the neighbour who hums.'], ['Payroll memo', 'All hazard pay is suspended until the copper discolouration in the pump house is explained.'],
  ['Torn map', 'Someone has circled this street four times and written NOT THE BASEMENT.'], ['Survey tag', 'Sample 41: growth oriented toward the sound of the generator. Generator switched off. Growth turned toward us.'],
  ['Letter, never sent', 'I keep your chair at the table. It helps me remember which of the footsteps are mine.'], ['Ledger Company order', 'Count everything. Write it down. What is written down belongs to us.'],
  ['School notice', 'Assembly is cancelled. Please collect your child from the side with the working lights.'], ['Margin note', 'They chime. If you hold still while it passes over you, it passes over you.'],
  ['Message on a door', 'Chemist is stripped but I got the store room shut in time. Key is up in my bedroom, blue house, top of the street, in a drawer. If you have sick, take what you need. If the lock beats you, the alley window won\'t. T.'], ['Page from a pocketbook', 'Day 9. The tall one in the kitchen cannot see. I dropped a tin and it went to the tin, not to me. I am going to try walking past it with my shoes off.'],
];
export function equipStats(id, ups = []) {
  const e = EQUIP[id], s = { ...e, stun: e.stun || 0, pin: 0, recover: 0 };
  for (const uid of ups) {
    const u = e.ups.find((q) => q.id === uid); if (!u) continue;
    for (const [k, v] of Object.entries(u.m)) {
      if (k === 'mag' || k === 'pin' || k === 'recover' || k === 'stun' || k === 'ambushStam' || k === 'stunBlock') s[k] = (s[k] || 0) + v;
      else if (k === 'block') s.block = v; else if (k === 'stun2') s.stun *= v; else if (k === 'speed') s.heldSpeed = v; else s[k] = (s[k] ?? 1) * v;
    }
  }
  return s;
}
