// Enemies, factions, encounter types, modifiers, gambits, bosses and challenge tracks.
export const NPCS = {
  // --- The bloom: infected colonised by a copper-green lichen ("verdigris") ---
  sprinter: { name: 'Sprinter', fac: 'bloom', hp: 55, speed: 4.5, walk: 1.0, dmg: 13, reach: 1.3, windup: .52, cd: 1.5, sight: 18, fov: 120, hear: 1, cost: 1, r: .3, h: 1.7 },
  prowler: { name: 'Prowler', fac: 'bloom', hp: 75, speed: 3.9, walk: 1.5, dmg: 22, reach: 1.4, windup: .45, cd: 1.9, sight: 22, fov: 160, hear: 1.3, cost: 2, r: .3, h: 1.3, stalk: true },
  echoer: { name: 'Echoer', fac: 'bloom', hp: 130, speed: 3.1, walk: .9, dmg: 34, reach: 1.45, windup: .65, cd: 1.8, sight: 2, fov: 360, hear: 2.2, cost: 3, r: .34, h: 1.85, chime: true },
  sporeback: { name: 'Sporeback', fac: 'bloom', hp: 300, speed: 2.2, walk: .8, dmg: 36, reach: 1.8, windup: .75, cd: 2.2, sight: 15, fov: 110, hear: .9, cost: 5, r: .5, h: 2.05, heavy: true, cloud: 5 },
  howler: { name: 'Howler', fac: 'bloom', hp: 80, speed: 3.2, walk: 1.1, dmg: 8, reach: 1.2, windup: .5, cd: 2, sight: 24, fov: 200, hear: 1.6, cost: 3, r: .28, h: 1.95, howl: true, special: true },
  burster: { name: 'Burster', fac: 'bloom', hp: 45, speed: 3.8, walk: .8, dmg: 30, reach: 1.3, windup: .7, cd: 9, sight: 16, fov: 120, hear: 1, cost: 2, r: .4, h: 1.6, burst: true, special: true },
  // --- Hostile survivors ---
  toll_guard: { name: 'Tollman guard', fac: 'tollmen', hp: 120, speed: 2.7, walk: 1.2, dmg: 11, reach: 1.5, sight: 26, fov: 110, hear: .8, cost: 3, r: .34, h: 1.85, gun: { dmg: 9, rate: 4, burst: 4, acc: .05, range: 22, pause: 2 }, armor: .8 },
  toll_brute: { name: 'Tollman breaker', fac: 'tollmen', hp: 190, speed: 3.0, walk: 1.2, dmg: 30, reach: 1.7, windup: .6, cd: 1.7, sight: 22, fov: 110, hear: .8, cost: 4, r: .4, h: 1.95, shieldFront: .35 },
  candler: { name: 'Candler', fac: 'candlers', hp: 70, speed: 4.1, walk: 1.5, dmg: 18, reach: 1.4, windup: .5, cd: 1.5, sight: 22, fov: 130, hear: 1.2, cost: 2, r: .3, h: 1.75, dodge: true },
  candler_wick: { name: 'Wick-thrower', fac: 'candlers', hp: 65, speed: 3.4, walk: 1.3, dmg: 10, reach: 1.3, windup: .4, cd: 1.4, sight: 24, fov: 120, hear: 1.1, cost: 3, r: .3, h: 1.75, lob: { range: 14, cd: 6 } },
  ledger_rifle: { name: 'Ledger auditor', fac: 'ledger', hp: 85, speed: 3.2, walk: 1.3, dmg: 10, reach: 1.4, sight: 34, fov: 100, hear: 1, cost: 3, r: .3, h: 1.8, gun: { dmg: 22, rate: 1.1, burst: 1, acc: .018, range: 40, pause: 1.5 } },
  ledger_clerk: { name: 'Ledger clerk', fac: 'ledger', hp: 80, speed: 3.4, walk: 1.4, dmg: 12, reach: 1.4, sight: 26, fov: 115, hear: 1, cost: 2, r: .3, h: 1.75, gun: { dmg: 8, rate: 3, burst: 3, acc: .04, range: 24, pause: 1.6 } },
  rival: { name: 'Rival survivor', fac: 'rival', hp: 100, speed: 3.6, walk: 2.2, dmg: 20, reach: 1.4, sight: 30, fov: 120, hear: 1.1, cost: 3, r: .3, h: 1.75, gun: { dmg: 11, rate: 2.8, burst: 3, acc: .035, range: 28, pause: 1.2 } },
  // --- Bosses ---
  carillon: { name: 'The Carillon', fac: 'bloom', boss: true, hp: 900, speed: 3.0, walk: 1.1, dmg: 36, reach: 2.2, windup: .6, cd: 1.6, sight: 2.5, fov: 360, hear: 2.6, cost: 0, r: .7, h: 2.6, chime: true, heavy: true, armor: .2 },
  tollkeeper: { name: 'Halloran, the Tollkeeper', fac: 'tollmen', boss: true, hp: 800, speed: 2.5, walk: 1.3, dmg: 34, reach: 1.8, sight: 40, fov: 130, hear: 1.1, cost: 0, r: .45, h: 2.1, gun: { dmg: 8, rate: 7, burst: 10, acc: .06, range: 34, pause: 2.2 }, shieldFront: .06, heavy: true },
  rookery: { name: 'The Rookery', fac: 'bloom', boss: true, hp: 1000, speed: 1.7, walk: .9, dmg: 42, reach: 2.6, windup: .9, cd: 2.4, sight: 30, fov: 220, hear: 1.2, cost: 0, r: .95, h: 2.9, heavy: true, cloud: 7, armor: .25 },
  twin: { name: 'Pale Twin', fac: 'bloom', boss: true, hp: 420, speed: 4.2, walk: 1.8, dmg: 22, reach: 1.6, windup: .32, cd: 1.3, sight: 30, fov: 200, hear: 1.6, cost: 0, r: .36, h: 2.0, stalk: true },
};
export const FACTIONS = {
  bloom: { name: 'The Bloom', short: 'Infected', color: '#58c2a3', desc: 'People the verdigris has finished with.' },
  tollmen: { name: 'The Tollmen', short: 'Tollmen', color: '#d0a441', desc: 'Hold ground, advance behind plate, rarely retreat.', aggr: .35, flank: .1, retreat: 0, callout: 14, cover: .5, likes: ['industrial', 'school'], roster: ['toll_guard', 'toll_brute'] },
  candlers: { name: 'The Candlers', short: 'Candlers', color: '#e0764a', desc: 'Quiet, fast, come from behind with fire.', aggr: .85, flank: .75, retreat: .2, callout: 8, cover: .2, likes: ['forest', 'infested', 'neighborhood'], roster: ['candler', 'candler', 'candler_wick'] },
  ledger: { name: 'The Ledger Company', short: 'Ledger', color: '#7aa6d6', desc: 'Disciplined shooters. Call everything in.', aggr: .3, flank: .4, retreat: .35, callout: 28, cover: .9, likes: ['school', 'neighborhood', 'industrial'], roster: ['ledger_clerk', 'ledger_clerk', 'ledger_rifle'] },
  rival: { name: 'Rivals', short: 'Rivals', color: '#cccccc', desc: 'Other survivors.', aggr: .5, flank: .4, retreat: .3, callout: 10, cover: .6, likes: [], roster: ['rival'] },
};
export const INFECTED_POOL = [{ id: 'sprinter', w: 6, min: 0 }, { id: 'prowler', w: 3, min: 1 }, { id: 'echoer', w: 2.5, min: 1 }, { id: 'burster', w: 1.6, min: 2 }, { id: 'howler', w: 1.3, min: 2 }, { id: 'sporeback', w: 1.3, min: 3 }];

export const ENCOUNTERS = {
  errand: { name: 'The Errand', desc: 'The Lantern is out of medicine. Search Foxglove Row, get into the locked pharmacy store, and bring the case home.', risk: 'Most of the street is empty. Not all of it.', reward: 1, story: true },
  assault: { name: 'Assault', desc: 'Survive three waves.', risk: 'Enemies know roughly where you are.', reward: 1 },
  capture: { name: 'Capture', desc: 'Find the strongbox, force it open, hold what is inside.', risk: 'Opening it is loud.', reward: 1.1 },
  holdout: { name: 'Holdout', desc: 'Keep the generators running with an ally.', risk: 'If all generators stop, you lose.', reward: 1.25, companion: true },
  hunted: { name: 'Hunted', desc: 'Stay alive until the clock runs out.', risk: 'They never stop coming.', reward: 1 },
  scavenge: { name: 'Scavenge', desc: 'Find the marked cases, then reach the way out.', risk: 'Guards patrol the cases.', reward: 1.1 },
  blackout: { name: 'Blackout', desc: 'Restart three breakers in the dark.', risk: 'Very limited visibility.', reward: 1.3, special: true, unlock: 'enc_5' },
  escort: { name: 'Safe Passage', desc: 'Walk a survivor across the map alive.', risk: 'Lose them and you lose the encounter.', reward: 1.35, special: true, companion: true, unlock: 'holdouts' },
  silence: { name: 'Quiet Work', desc: 'Read four listening posts. Each alarm sends a pack.', risk: 'Noise is punished hard.', reward: 1.35, special: true, unlock: 'map_all' },
};
// fx keys are folded into one dictionary that the simulation reads. `tag` groups never stack with each other.
export const MODIFIERS = {
  fog: { name: 'Heavy fog', tag: 'sky', fx: { fog: .45, sight: .65 }, good: 0, desc: 'Nobody sees far. Including you.' },
  dark: { name: 'Lights out', tag: 'sky', fx: { dark: .35, sight: .8 }, good: 0, desc: 'Lamps are dead. Bring your torch.' },
  rain: { name: 'Downpour', tag: 'weather', fx: { rain: 1, hear: .6, fog: .8 }, good: 1, desc: 'Rain covers your footsteps.' },
  ashfall: { name: 'Ashfall', tag: 'weather', fx: { ash: 1, sight: .85, stam: 1.2 }, good: -1, desc: 'Poor air: stamina drains faster.' },
  alert: { name: 'On edge', fx: { hear: 1.35, sight: 1.2 }, good: -1, desc: 'Enemies notice more.' }, scarce: { name: 'Picked clean', tag: 'loot', fx: { loot: .5 }, good: -1, desc: 'Half the usual supplies.' },
  plenty: { name: 'Untouched', tag: 'loot', fx: { loot: 1.6 }, good: 1, desc: 'Far more supplies than usual.' }, hazards: { name: 'Spore vents', fx: { hazards: 5 }, good: -1, desc: 'Vents leak spores across the area.' },
  bounty: { name: 'Bounty', fx: { reward: 1.5, enemyHp: 1.15 }, good: 1, desc: '+50% rewards, tougher enemies.' }, nomend: { name: 'Bad wraps', fx: { heal: .5 }, good: -1, desc: 'Healing is half as effective.' },
  swift: { name: 'Quickened', tag: 'speed', fx: { enemySpeed: 1.18 }, good: -1, desc: 'Enemies move faster.' }, sluggish: { name: 'Cold snap', tag: 'speed', fx: { enemySpeed: .85 }, good: 1, desc: 'Enemies move slower.' },
  brittle: { name: 'Brittle', fx: { enemyHp: .7, enemyDmg: 1.3 }, good: 0, desc: 'Enemies break easily and hit harder.' }, glass: { name: 'Glass bones', fx: { dmg: 1.4, taken: 1.4 }, good: 0, desc: 'Everyone takes 40% more damage.' },
  pack: { name: 'Sprinter pack', tag: 'comp', fx: { only: 'sprinter', budget: 1.3 }, good: 0, desc: 'Only sprinters. Many sprinters.', bloomOnly: true }, choir: { name: 'The choir', tag: 'comp', fx: { only: 'echoer', budget: 1.1 }, good: 0, desc: 'Only echoers. Tread softly.', bloomOnly: true },
  feud: { name: 'Feud', tag: 'comp', fx: { feud: 1 }, good: 1, desc: 'A second group has arrived, and they hate each other.' }, friend: { name: 'Friendly face', tag: 'comp2', fx: { friend: 1 }, good: 1, desc: 'A companion joins you.' },
  lead: { name: 'Lead boots', fx: { playerSpeed: .88 }, good: -1, desc: 'You move slower.' }, thin: { name: 'Thin walls', fx: { occl: .95 }, good: -1, desc: 'Sound carries through walls.' },
  sharp: { name: 'Sharp edges', fx: { melee: 1.6 }, good: 1, desc: 'Your melee hits 60% harder.' }, spare: { name: 'Spare change', fx: { killAmmo: .35 }, good: 1, desc: 'Enemies often drop ammunition.' },
  volatile: { name: 'Volatile', fx: { deathCloud: .4 }, good: -1, desc: 'Fallen enemies may burst into spores.' }, hunterm: { name: 'Marked', fx: { hunters: 1 }, good: -1, desc: 'A hunting party is already on your trail.' },
};
// check(st, p) => true when satisfied; `fail` => true when it can no longer be met. `st` are per-encounter tallies.
export const GAMBITS = {
  quick: { name: 'Beat the clock', desc: 'Finish within 4 minutes', reward: { parts: 18 }, prog: (s) => [Math.ceil(Math.max(0, 240 - s.time)), 's left'], end: (s) => s.time <= 240, fail: (s) => s.time > 240 },
  hoard: { name: 'Fill your pockets', desc: 'Search 8 containers', reward: { parts: 14 }, prog: (s) => [s.searched, '/8'], end: (s) => s.searched >= 8 }, throws: { name: 'Good arm', desc: 'Hit 3 enemies with thrown objects', reward: { parts: 16 }, prog: (s) => [s.throwHits, '/3'], end: (s) => s.throwHits >= 3 },
  untouched: { name: 'Untouched', desc: 'Lose no more than 25 health', reward: { insight: 1 }, prog: (s) => [Math.round(s.dmgTaken), '/25 lost'], end: (s) => s.dmgTaken <= 25, fail: (s) => s.dmgTaken > 25 }, dry: { name: 'No medicine', desc: 'Finish without healing', reward: { parts: 18 }, prog: (s) => [s.heals, 'heals'], end: (s) => s.heals === 0, fail: (s) => s.heals > 0 },
  hands: { name: 'Up close', desc: 'Defeat 4 enemies in melee', reward: { parts: 16 }, prog: (s) => [s.meleeKills, '/4'], end: (s) => s.meleeKills >= 4 }, ghost: { name: 'Never saw you', desc: 'Defeat 2 unaware enemies', reward: { insight: 1 }, prog: (s) => [s.stealthKills, '/2'], end: (s) => s.stealthKills >= 2 },
  thrifty: { name: 'Count your shots', desc: 'Fire 15 shots or fewer', reward: { parts: 16 }, prog: (s) => [s.shots, '/15'], end: (s) => s.shots <= 15, fail: (s) => s.shots > 15 }, visit: { name: 'Sightseer', desc: 'Reach the marked landmark', reward: { parts: 14 }, zone: true, prog: (s) => [s.visited ? 'reached' : 'not yet', ''], end: (s) => s.visited },
  ward: { name: 'Keep them standing', desc: 'Your companion never goes down', reward: { insight: 1 }, needs: 'companion', prog: (s) => [s.compDowns, 'downs'], end: (s) => s.compDowns === 0, fail: (s) => s.compDowns > 0 }, bait: { name: 'Over here', desc: 'Distract 4 enemies with noise', reward: { parts: 16 }, prog: (s) => [s.distracted, '/4'], end: (s) => s.distracted >= 4 },
  crafty: { name: 'Make do', desc: 'Craft 2 items during the encounter', reward: { parts: 14 }, prog: (s) => [s.crafted, '/2'], end: (s) => s.crafted >= 2 }, read: { name: 'Paper trail', desc: 'Find a document', reward: { parts: 12 }, prog: (s) => [s.docs, '/1'], end: (s) => s.docs >= 1 },
};
export const BOSSES = {
  carillon: { name: 'The Carillon', map: 'school', fac: 'bloom', intro: 'It cannot see you. It has never needed to.', hint: 'Its plates ring off gunfire. Draw it beside a live resonator, then trip the resonator.', unlock: null, device: 'resonator' },
  tollkeeper: { name: 'Halloran, the Tollkeeper', map: 'industrial', fac: 'tollmen', intro: 'Everyone pays. That is the whole of the law.', hint: 'His plate stops everything from the front. Kill the floodlights to blind him, or get behind.', unlock: null, device: 'floodlight' },
  rookery: { name: 'The Rookery', map: 'infested', fac: 'bloom', intro: 'Eleven tenants, one body.', hint: 'It seals itself in spores. Run an extractor fan near it to strip the crust.', unlock: 'boss_1', device: 'extractor' },
  twins: { name: 'The Pale Twins', map: 'forest', fac: 'bloom', intro: 'One walks in front. The other is already behind you.', hint: 'If one falls the other will raise it. Put both down within twelve seconds.', unlock: 'win_1', device: 'siren' },
};
export const DIFFICULTY = [{ name: 'Gentle', hp: .75, dmg: .65, budget: .75, reward: .8 }, { name: 'Standard', hp: 1, dmg: 1, budget: 1, reward: 1 }, { name: 'Harsh', hp: 1.2, dmg: 1.3, budget: 1.25, reward: 1.3, unlock: 'win_1' }, { name: 'Merciless', hp: 1.4, dmg: 1.65, budget: 1.5, reward: 1.6, unlock: 'win_harsh' }];

// Permanent goals. stat names are counters in the profile; see run/profile.js.
export const CHALLENGES = {
  enc_5: { name: 'Finding your feet', stat: 'enc', n: 5, gives: 'Encounter: Blackout' }, enc_10: { name: 'Regular', stat: 'enc', n: 10, gives: 'Cosmetic: Ash' }, enc_40: { name: 'Old hand', stat: 'enc', n: 40, gives: 'Modifiers: rare set' },
  use_heals: { name: 'Patch job', stat: 'heals', n: 8, gives: 'Character: Medic' }, collect_200: { name: 'Magpie', stat: 'res', n: 120, gives: 'Character: Scavenger' }, buy_upgrades: { name: 'Improver', stat: 'upgrades', n: 6, gives: 'Character: Technician' },
  survive_40: { name: 'Still standing', stat: 'time', n: 2400, gives: 'Character: Endurance Specialist' }, holdouts: { name: 'Better together', stat: 'compEnc', n: 3, gives: 'Character: Companion Specialist, Encounter: Safe Passage' }, win_2: { name: 'Twice through', stat: 'wins', n: 2, gives: 'Character: Specialist' },
  win_1: { name: 'All the way', stat: 'wins', n: 1, gives: 'Boss: Pale Twins, Harsh difficulty, Cosmetic: Ivory' }, win_harsh: { name: 'Harsh winter', stat: 'winsHard', n: 1, gives: 'Merciless difficulty' }, boss_1: { name: 'Giant, fallen', stat: 'bosses', n: 1, gives: 'Boss: The Rookery, Cosmetic: Rust' },
  boss_all: { name: 'Four bells', stat: 'bossKinds', n: 4, gives: 'Cosmetic: Verdigris' }, map_all: { name: 'Cartographer', stat: 'maps', n: 5, gives: 'Encounter: Quiet Work, Cosmetic: Tide' }, gambit_15: { name: 'Sure thing', stat: 'gambits', n: 15, gives: 'Cosmetic: Marigold' },
  eq_ratchet: { name: 'Loose cannon', stat: 'kills', n: 40, gives: 'Equipment: Ratchet' }, eq_bulwark: { name: 'Hard lessons', stat: 'runs', n: 3, gives: 'Equipment: Bulwark' }, map_infested: { name: 'Address found', stat: 'kills', n: 20, gives: 'Environment: Marlow Arms' }, daily_3: { name: 'Daily bread', stat: 'dailies', n: 3, gives: 'Bragging rights' },
};
// Per-character track: same shape for all, plus one that suits the character.
export const CHAR_TRACK = [{ id: 'enc', n: 6, name: 'Complete 6 encounters', gives: '+1 starting insight' }, { id: 'gambit', n: 4, name: 'Complete 4 gambits', gives: '+8 starting parts' }, { id: 'boss', n: 1, name: 'Defeat a boss', gives: '+1 starting insight' }, { id: 'win', n: 2, name: 'Win 2 runs', gives: 'Veteran badge' }];
export const CHAR_SPECIAL = { survivor: ['assault', 3, 'Complete 3 Assaults'], scout: ['scavenge', 3, 'Complete 3 Scavenges'], medic: ['holdout', 2, 'Complete 2 Holdouts'], scavenger: ['scavenge', 4, 'Complete 4 Scavenges'], technician: ['capture', 3, 'Complete 3 Captures'], endurance: ['hunted', 3, 'Survive Hunted 3 times'], companion: ['holdout', 4, 'Complete 4 Holdouts'], specialist: ['silence', 2, 'Complete 2 Quiet Works'] };
