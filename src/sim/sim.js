// Authoritative game simulation shared by every mode. No DOM, no rendering.
import { C, FH } from '../world/map.js';
import { loadMap } from '../world/maps.js';
import { PROPS, partItem, propPoint } from '../world/props.js';
import { RNG } from '../core/rng.js';
import { NPCS, FACTIONS, INFECTED_POOL, MODIFIERS, DIFFICULTY } from '../data/world.js';
import { RES, AMMO, EQUIP, ITEMS, RECIPES, THROWABLES, LOOT, LOOSE_DOCS, equipStats } from '../data/items.js';
import { charStats, CHARACTERS, COMPANIONS } from '../data/characters.js';
import { stepNpc, hearSound, acquire, canSee, setState } from './ai.js';
import { makeObjective } from './objectives.js';

const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const NPC_CAP = 14;
const BREAKER_USE = 3;

export function mergeFx(ids = []) {
  const fx = { fog: 1, dark: 0, sight: 1, hear: 1, loot: 1, reward: 1, heal: 1, enemySpeed: 1, enemyHp: 1, enemyDmg: 1, dmg: 1, taken: 1, playerSpeed: 1, occl: .55, melee: 1, budget: 1, stam: 1, rain: 0, ash: 0, hazards: 0, killAmmo: 0, deathCloud: 0, hunters: 0, feud: 0, friend: 0, only: null };
  const add = new Set(['dark', 'rain', 'ash', 'hazards', 'killAmmo', 'deathCloud', 'hunters', 'feud', 'friend']);
  for (const id of ids) for (const [k, v] of Object.entries(MODIFIERS[id]?.fx || {})) { if (k === 'only') fx.only = v; else if (k === 'occl') fx.occl = v; else if (add.has(k)) fx[k] += v; else fx[k] *= v; }
  return fx;
}
export function newInventory(char = 'survivor') {
  const k = CHARACTERS[char].kit, inv = { res: {}, ammo: {}, items: {}, equip: { hip: k.hip || null, back: k.back || null, melee: k.melee || null }, mags: {}, ups: {} };
  for (const r in RES) inv.res[r] = k.res[r] || 0; for (const a in AMMO) inv.ammo[a] = k.ammo[a] || 0; for (const i in ITEMS) inv.items[i] = k.items[i] || 0;
  for (const e of [inv.equip.hip, inv.equip.back]) if (e && EQUIP[e].mag) inv.mags[e] = Math.min(EQUIP[e].mag, k.loaded ?? 3); // whatever was left in it, not a full magazine
  return inv;
}

export class Sim {
  // cfg: {map, seed, mode, type, fac, tier, mods[], difficulty, boss, companion, gambits[], players[], opts}
  constructor(cfg) {
    this.cfg = cfg; this.mode = cfg.mode || 'encounter'; this.rng = new RNG(cfg.seed ?? 1); this.map = cfg.mapObj || loadMap(cfg.map);
    this.fx = mergeFx(cfg.mods); this.diff = DIFFICULTY[cfg.difficulty ?? 1]; this.tier = cfg.tier || 1; this.time = 0; this.nid = 1;
    this.players = []; this.npcs = []; this.pickups = []; this.projs = []; this.devs = []; this.events = []; this.queue = []; this.docsFound = [];
    this.intensity = 0; this.over = null; this.lightsOut = this.fx.dark > 0; this.puVer = 0; this.teamHostile = cfg.hostile || ((a, b) => a !== b);
    this.timers = []; this.containers = new Map(); this.byId = new Map(); this.hearT = 0; this.npcCap = cfg.npcCap || NPC_CAP;
    for (const p of this.map.props) if (p.loot) this.containers.set(p.id, { id: p.id, searched: false, to: {}, done: {}, fixed: {} });
    for (const p of cfg.players || []) this.addPlayer(p);
    if (this.mode !== 'hideout') { this.seedLoot(); this.seedHazards(); }
    else this.seedHideout();
    if ((cfg.gambits || []).includes('visit') && this.map.zones.length) { const sp = this.players[0] || { x: 0, z: 0 }, zs = this.map.zones.map((z) => this.map.pos(this.map.i(z.l, z.x, z.z))).filter((q) => hyp(q.x - sp.x, q.z - sp.z) > 18); const q = this.rng.pick(zs.length ? zs : [this.map.pos(this.map.open[0])]); this.cfg.visitZone = q; }
    this.obj = makeObjective(this);
    if (cfg.companion && this.mode !== 'hideout') for (const c of [].concat(cfg.companion)) this.addCompanion(c);
  }
  id() { return this.nid++; }
  later(t, fn) { this.timers.push({ at: this.time + t, fn }); }
  emit(t, d = {}) { this.events.push({ t, ...d }); if (this.events.length > 400) this.events.splice(0, 200); }
  drain() { const e = this.events; this.events = []; return e; }

  // ---------- players ----------
  addPlayer(o) {
    const { stats, flags } = charStats(o.char || 'survivor', o.nodes || [], o.extra || []);
    const sp = o.spawn || this.map.spawn, inv = o.inv || newInventory(o.char);
    const n = this.players.length, off = [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1], [2, 0], [0, 2]][n % 8];
    const p = { isPlayer: true, id: o.id ?? 'p' + (n + 1), name: o.name || CHARACTERS[o.char || 'survivor'].name, char: o.char || 'survivor', tint: o.tint || null, team: o.team || 'p', inv, stats, flags, recipes: new Set(CHARACTERS[o.char || 'survivor'].recipes || []),
      x: (sp.x + .5) * C + off[0] * .7, y: sp.l * FH, z: (sp.z + .5) * C + off[1] * .7, yaw: sp.yaw || 0, hx: 0, hy: 1.6, hz: 0, fx: 0, fy: 0, fz: -1, hands: null, r: .25, h: 1.7,
      maxHp: stats.hp, hp: Math.min(o.hp ?? stats.hp, stats.hp), shield: 0, stamina: stats.stamina, down: false, dead: false, bleed: 0, crouch: false, sprint: false, light: false, spd: 0, held: null, stride: 0, use: null, cds: {}, abil: 0, eff: {}, reloadT: 0, burn: 0, spore: 0, kills: 0, deaths: 0, score: 0, respawn: 0, gotStand: false, simple: !!o.simple, auto: !!o.auto, shockT: 0, lastPose: 0,
      st: { time: 0, searched: 0, throwHits: 0, dmgTaken: 0, heals: 0, meleeKills: 0, stealthKills: 0, shots: 0, visited: false, compDowns: 0, distracted: 0, crafted: 0, docs: 0, kills: 0, res: 0, revives: 0, steps: 0 } };
    for (const s of ['popper', 'ratchet', 'longwire', 'scatterbox', 'bulwark', 'prybar', 'shears', 'bat']) p.inv.ups[s] ||= [];
    if (this.mode !== 'hideout') { if (flags.has('spareChirper')) this.give(p, 'chirper', 1, 1); if (flags.has('spareBandage')) this.give(p, 'bandage', 1, 1); if (flags.has('spareSnare')) this.give(p, 'snare', 1, 1); }
    p.hx = p.x; p.hy = p.y + 1.6; p.hz = p.z; this.players.push(p); this.byId.set(p.id, p); return p;
  }
  removePlayer(id) { this.players = this.players.filter((p) => p.id !== id); this.byId.delete(id); }
  cap(p, kind) { const b = RES[kind]?.cap ?? AMMO[kind]?.cap ?? ITEMS[kind]?.cap ?? 9999; return Math.round(b * p.stats.carry); }
  store(p, kind) { return kind in RES ? p.inv.res : kind in AMMO ? p.inv.ammo : kind in ITEMS ? p.inv.items : null; }
  give(p, kind, n, quiet) {
    if (kind === 'parts' || kind === 'insight') { p.st[kind] = (p.st[kind] || 0) + n; if (!quiet) this.emit('got', { p: p.id, kind, n }); return n; }
    const s = this.store(p, kind); if (!s) return 0; const a = Math.min(n, this.cap(p, kind) - (s[kind] || 0)); if (a <= 0) { if (!quiet) this.emit('full', { p: p.id, kind }); return 0; }
    s[kind] = (s[kind] || 0) + a; if (kind in RES) p.st.res += a; if (!quiet) this.emit('got', { p: p.id, kind, n: a }); return a;
  }
  canPay(p, cost) { return Object.entries(cost).every(([k, v]) => (p.inv.res[k] || 0) >= this.price(p, v)); }
  price(p, v) { return Math.max(1, Math.round(v * p.stats.craft)); }
  recipeOk(p, r) { return !r.need || p.recipes.has(r.need); }
  craft(p, id) {
    const r = RECIPES.find((q) => q.id === id); if (!r || !this.recipeOk(p, r) || !this.canPay(p, r.cost)) return false; const kind = r.out || r.ammo, s = this.store(p, kind); if ((s[kind] || 0) >= this.cap(p, kind)) { this.emit('full', { p: p.id, kind }); return false; }
    for (const [k, v] of Object.entries(r.cost)) p.inv.res[k] -= this.price(p, v); let n = r.n || 1; if (p.flags.has('doubleCraft') && this.rng.chance(.35)) n *= 2;
    this.give(p, kind, n); p.st.crafted++; this.emit('craft', { p: p.id, x: p.x, y: p.y + 1, z: p.z }); if (this.mode !== 'hideout') this.sound(p.x, p.y + 1, p.z, 4, 'rustle', p); return true;
  }

  // ---------- loot ----------
  randomNode(filter = () => true, tries = 40) { const o = this.map.open; for (let i = 0; i < tries; i++) { const n = this.rng.pick(o); if (filter(n)) return n; } return this.rng.pick(o); }
  addPickup(kind, n, x, y, z, extra = {}) { const q = { id: this.id(), kind, n, x, y, z, rot: this.rng.next() * 6.28, ...extra }; this.pickups.push(q); this.puVer++; return q; }
  removePickup(q) { const i = this.pickups.indexOf(q); if (i >= 0) { this.pickups.splice(i, 1); this.puVer++; } }
  rollLoot(table) { const e = this.rng.weighted(LOOT[table], (q) => q[1])[0]; if (e === 'nothing') return null; const n = e in RES ? this.rng.int(1, 2) : e === 'slugs' ? (this.rng.chance(.12) ? 6 : this.rng.int(1, 3)) : e === 'bolts' ? this.rng.int(1, 2) : e === 'scatter' ? this.rng.int(1, 2) : e === 'parts' ? this.rng.int(3, 6) : 1; return [e, n]; }
  seedLoot() {
    const m = this.map, dens = this.fx.loot * (this.mode === 'br' ? 1.4 : 1), area = m.open.length, n = Math.round(area / 110 * dens); this.stockContainers();
    for (let i = 0; i < n; i++) { const r = this.rollLoot('loose'), q = m.pos(this.randomNode((a) => m.indoor[a] || this.rng.chance(.3))); this.addPickup(r[0], r[1], q.x + this.rng.range(-.45, .45), q.y + .02, q.z + this.rng.range(-.45, .45)); }
    const t = Object.keys(THROWABLES); for (let i = 0; i < area / 42; i++) { const q = m.pos(this.randomNode()); this.addPickup('throw', 1, q.x + this.rng.range(-.5, .5), q.y + .02, q.z + this.rng.range(-.5, .5), { sub: this.rng.pick(t) }); }
    for (let i = 0; i < 2; i++) { const q = m.pos(this.randomNode((a) => m.indoor[a])); this.addPickup('doc', 1, q.x, q.y + .02, q.z, { sub: this.rng.int(0, LOOSE_DOCS - 1) }); }
    if (m.doors.some((d) => d.locked) && this.cfg.type !== 'errand') this.hide(['key', 1]);
    for (const l of m.ladders) { const i = m.i(l.l + 1, l.cx, l.cz); for (let s = 0; s < 4; s++) { const k = i + [1, m.w, -1, -m.w][s]; if (m.floor[k] && !m.block[k]) { const q = m.pos(k); this.addPickup('parts', 8, q.x, q.y + .02, q.z); this.addPickup('insight', 1, q.x + .3, q.y + .02, q.z); break; } } }
  }
  seedHideout() { const t = Object.keys(THROWABLES); for (let i = 0; i < 5; i++) this.addPickup('throw', 1, (11.2 + i * .3) * C, .02, 2.6 * C, { sub: t[i] }); for (const p of this.players) p.light = false; }
  seedHazards() {
    const n = this.fx.hazards + (this.map.hazardous ? 5 : 0); const sp = this.map.pos(this.map.i(this.map.spawn.l, this.map.spawn.x, this.map.spawn.z));
    for (let i = 0; i < n; i++) { const a = this.randomNode((q) => { const w = this.map.pos(q); return hyp(w.x - sp.x, w.z - sp.z) > 12; }), q = this.map.pos(a); this.addDev('vent', q.x, q.y, q.z, { r: 2, dmg: 4, period: this.rng.range(6, 10), ph: this.rng.next() * 8, perm: true }); }
  }
  // Open shelves show what they hold; closed furniture is rolled when a hand first opens it.
  stockContainers() {
    for (const c of this.containers.values()) { const p = this.map.props[c.id], def = PROPS[p.type]; if (!def.spots) continue; c.searched = true; for (const s of def.spots) if (this.rng.chance(.34 * this.fx.loot)) { const r = this.rollLoot(p.loot); if (r && r[0] !== 'doc') { const q = propPoint(p, s); this.addPickup(r[0], r[1], q.x, q.y, q.z); } } }
    if (this.mode === 'encounter' || this.mode === 'coop') { // one firearm is always out there to be found; a second sometimes is
      if (this.players.some((p) => !p.inv.equip.hip)) this.hide(['equip', 1, { sub: 'popper', mag: this.rng.int(2, 5) }], 34);
      if (this.rng.chance(.4)) this.hide(['equip', 1, { sub: this.rng.pick(['longwire', 'scatterbox']), mag: this.rng.int(1, 2) }]); if (this.rng.chance(.5)) this.hide(['equip', 1, { sub: this.rng.pick(['bat', 'shears']) }], 40);
    }
  }
  // Put a specific thing inside a random reachable piece of furniture.
  hide(item, within = 999, filter = null) {
    const s = this.players[0] || { x: 0, z: 0, y: 0 }, near = (p) => { const q = propPoint(p, [0, 0, 1]), n = this.map.node(q.x, p.y, q.z); return n >= 0 && this.map.reach[n]; };
    const all = [...this.containers.values()].filter((c) => { const p = this.map.props[c.id]; return PROPS[p.type].parts && near(p) && (!filter || filter(p)); }), ok = all.filter((c) => hyp(this.map.props[c.id].x - s.x, this.map.props[c.id].z - s.z) < within), c = this.rng.pick(ok.length ? ok : all);
    if (!c) { const q = this.map.pos(this.randomNode((a) => this.map.indoor[a])); this.addPickup(item[0], item[1], q.x, q.y + .02, q.z, item[2]); return null; }
    (c.fixed[this.rng.int(0, PROPS[this.map.props[c.id].type].parts.length - 1)] ||= []).push(item); return c;
  }
  // A hand moves one drawer, door or lid. k: 0 shut .. 1 open.
  part(p, pid, i, k) {
    const c = this.containers.get(pid), pr = this.map.props[pid]; if (!c || !pr?.pk || !(i in pr.pk) || !Number.isFinite(k) || (p && (hyp(pr.x - p.x, pr.z - p.z) > 2.8 || Math.abs(pr.y - p.y) > 2.2))) return false;
    const old = pr.pk[i]; k = clamp(k, 0, 1); if (k < .04) k = 0; if (Math.abs(k - old) < .002) return true; pr.pk[i] = k; const D = PROPS[pr.type].parts[i], h = propPoint(pr, D.h), metal = ['locker', 'desk', 'fridge', 'toolbox', 'medcab', 'mcrate'].includes(pr.type);
    if (!old) { this.emit('part', { x: h.x, y: h.y, z: h.z, kind: D.k, metal, open: true }); this.sound(h.x, h.y, h.z, (metal ? 4.5 : 3.2) * (p?.stats.noise ?? 1), 'rustle', p); } else if (k === 0) this.emit('part', { x: h.x, y: h.y, z: h.z, kind: D.k, metal, open: false });
    if (k >= .4 && !c.done[i]) { c.done[i] = true; this.fillPart(p, c, pr, i); } for (const q of this.pickups) if (q.pid === pid && q.pi === i) { const w = partItem(pr, i, k, q.sx); q.x = w.x; q.z = w.z; } return true;
  }
  fillPart(p, c, pr, i) {
    p.st.searched++; const n = pr.pk.length, L = this.fx.loot * p.stats.loot, out = [...(c.fixed[i] || [])]; let rolls = this.rng.chance(clamp((.18 + .62 / n) * L, .08, 1)) ? 1 : 0; if (this.rng.chance(.12 * L)) rolls++; if (rolls && p.flags.has('doubleLoot') && this.rng.chance(.25)) rolls *= 2;
    for (let k = 0; k < rolls; k++) { const r = this.rollLoot(pr.loot); if (!r) continue; if (r[0] in AMMO) r[1] = Math.max(1, Math.round(r[1] * p.stats.ammo)); out.push(r); }
    out.forEach((r, k) => { const sx = (k - (out.length - 1) / 2) * .13, w = partItem(pr, i, pr.pk[i], sx); this.addPickup(r[0], r[1], w.x, w.y, w.z, { pid: pr.id, pi: i, sx, ...(r[0] === 'doc' ? { sub: this.rng.int(0, LOOSE_DOCS - 1) } : {}), ...(r[2] || {}) }); });
    if (Object.keys(c.done).length >= n) c.searched = true; const h = propPoint(pr, PROPS[pr.type].parts[i].h); this.emit('search', { p: p.id, prop: pr.id, x: h.x, y: h.y, z: h.z, empty: !out.length });
  }
  stepParts(dt) {
    for (const c of this.containers.values()) for (const i in c.to) {
      const pr = this.map.props[c.id], p = this.byId.get(c.by); if (!p) { delete c.to[i]; continue; }
      const e = c.to[i] - pr.pk[i]; if (Math.abs(e) < .01) { delete c.to[i]; continue; } if (!this.part(p, c.id, +i, Math.abs(e) < dt * 2.6 + .04 ? c.to[i] : pr.pk[i] + Math.sign(e) * Math.max(.045, dt * 2.6))) delete c.to[i];
    }
  }
  // Button-assisted: swing the part fully open or shut.
  search(p, pid, i) {
    const c = this.containers.get(pid), pr = this.map.props[pid]; if (!c || !pr?.pk || hyp(pr.x - p.x, pr.z - p.z) > 2.6 || Math.abs(pr.y - p.y) > 2.2) return false;
    if (!(i in pr.pk)) i = Math.max(0, pr.pk.findIndex((k, j) => k < .5 && !c.done[j])); c.by = p.id; c.to[i] = pr.pk[i] > .5 ? 0 : 1; return true;
  }
  readDoc(p, i) { p.st.docs++; if (!this.docsFound.includes(i)) this.docsFound.push(i); this.emit('doc', { p: p.id, i }); }
  grab(p, id) {
    const q = this.pickups.find((a) => a.id === id); if (!q || hyp(q.x - p.x, q.z - p.z) > 3.2 || Math.abs(q.y - p.y) > 2.6) return false;
    if (q.kind === 'throw') { this.removePickup(q); p.heldThrow = q.sub; return true; }
    if (q.kind === 'doc') { this.removePickup(q); this.readDoc(p, q.sub); return true; }
    if (q.kind === 'case') { if (this.obj.onCase && !this.obj.onCase(p, q)) return false; this.removePickup(q); this.emit('got', { p: p.id, kind: 'case', n: 1 }); return true; }
    if (q.kind === 'equip') { const e = EQUIP[q.sub], old = p.inv.equip[e.slot]; p.inv.equip[e.slot] = q.sub; const oldMag = p.inv.mags[old] || 0; p.inv.ups[q.sub] ||= []; if (e.mag) { const n = (old === q.sub ? oldMag : 0) + (q.mag ?? 0), m = equipStats(q.sub, p.inv.ups[q.sub]).mag; p.inv.mags[q.sub] = Math.min(n, m); if (n > m) this.give(p, e.ammo, n - m); }
      this.removePickup(q); if (old && old !== q.sub) this.addPickup('equip', 1, p.x + p.fx * .4, this.map.groundAt(p.x, p.z, p.y) + .03, p.z + p.fz * .4, { sub: old, mag: oldMag }); this.emit('got', { p: p.id, kind: 'equip', sub: q.sub, n: 1 }); return true; }
    const got = this.give(p, q.kind, q.n); if (!got) return false; q.n -= got; if (q.n <= 0) this.removePickup(q); return true;
  }

  // ---------- NPCs ----------
  hostile(a, b) { return a !== b && this.teamHostile(a, b); }
  hostilesOf(team) { const o = []; for (const p of this.players) if (!p.dead && !p.down && p.respawn <= 0 && this.hostile(team, p.team)) o.push(p); for (const n of this.npcs) if (n.hp > 0 && !n.downed && this.hostile(team, n.team)) o.push(n); return o; }
  spawnNpc(kind, pos, o = {}) {
    const d = NPCS[kind], hp = Math.round(d.hp * (o.team === 'p' ? 1 : this.fx.enemyHp * this.diff.hp) * (o.hpMul || 1));
    const n = { id: this.id(), kind, def: d, fac: o.fac || d.fac, team: o.team || d.fac, name: o.name || d.name, x: pos.x, y: pos.y, z: pos.z, yaw: this.rng.next() * 6.28, r: d.r, h: d.h, hp, maxHp: hp, state: 'idle', sT: 0, sus: 0, tgt: null, last: null, path: null, pi: 0, cd: 0, atk: 0, think: this.rng.next() * .2, anim: 'idle', spd: 0, home: { x: pos.x, y: pos.y, z: pos.z }, seenT: -99, timer: this.rng.range(1, 4), stunT: 0, pinT: 0, armor: d.armor || 1, boss: !!d.boss, variant: this.rng.int(0, 3), gunT: 0, burst: 0, trait: ['steady', 'reckless', 'careful'][this.rng.int(0, 2)], ...o.set };
    this.npcs.push(n); this.byId.set(n.id, n); if (o.hunt) { const t = this.lead(); n.last = { x: t.x + this.rng.range(-t.err, t.err), y: t.y, z: t.z + this.rng.range(-t.err, t.err), t: this.time }; n.state = 'investigating'; n.sus = .5; n.hunter = true; }
    return n;
  }
  // Hunters are drawn by evidence, never by a live position: the last loud noise somebody made, or
  // failing that the way in. The older the evidence, the wider they spread out.
  lead() { const n = this.noise; if (n && this.time - n.t < 60) return { x: n.x, y: n.y, z: n.z, err: 2.5 + (this.time - n.t) * .15 }; const s = this.entry || this.players[0] || this.map.pos(this.map.open[0]); return { x: s.x, y: s.y, z: s.z, err: 9 }; }
  addCompanion(id) {
    const c = COMPANIONS[id], p = this.players[0], mul = p ? p.stats.companion : 1, n = this.spawnNpc('rival', { x: p.x + .8, y: p.y, z: p.z + .8 }, { team: 'p', name: c.name });
    const [x, z] = this.map.resolve(n.x, n.z, .3, n.y); Object.assign(n, { x, z, comp: id, cdef: c, fac: 'friend', maxHp: Math.round(c.hp * mul), hp: Math.round(c.hp * mul), dmgMul: mul, abilT: 12, skin: c.skin, coat: c.coat, hue: c.hue, downed: false }); this.emit('bark', { id: n.id, text: c.lines.start, who: c.name }); return n;
  }
  // Pick a spawn node out of sight and at a fair distance from players.
  spawnPoint(min = 15, max = 45, near = null) {
    let best = null, bs = -1e9; const ps = this.players.filter((p) => !p.dead), o = near;
    for (let i = 0; i < 26; i++) {
      const a = this.rng.pick(this.map.open), q = this.map.pos(a); let dmin = 1e9, vis = false;
      for (const p of ps) { const d = hyp(q.x - p.x, q.z - p.z) + Math.abs(q.y - p.y) * 1.5; if (d < dmin) dmin = d; if (d < 40 && this.map.los({ x: q.x, y: q.y + 1.5, z: q.z }, { x: p.x, y: p.y + 1.5, z: p.z })) vis = true; }
      let s = (dmin < min ? (dmin - min) * 4 : 0) - (dmin > max ? dmin - max : 0) - (vis ? 14 : 0) + this.rng.next() * 6; if (o) s -= Math.max(0, hyp(q.x - o.x, q.z - o.z) + Math.abs(q.y - o.y) * 2 - (o.r || 6)) * 2; if (s > bs) { bs = s; best = q; }
    }
    return best;
  }
  roster(fac, tier) {
    if (fac !== 'bloom') return FACTIONS[fac].roster.map((id) => ({ id, w: 1 }));
    if (this.fx.only) return [{ id: this.fx.only, w: 1 }]; return INFECTED_POOL.filter((e) => e.min <= tier);
  }
  spend(budget, o = {}) { // returns list of kinds that fit a budget
    const fac = o.fac || this.cfg.fac || 'bloom', pool = this.roster(fac, o.tier ?? this.tier), out = []; let left = budget, g = 0;
    while (left > .5 && g++ < 60) { const e = this.rng.weighted(pool), c = NPCS[e.id].cost; if (c > left + 1) { if (pool.every((q) => NPCS[q.id].cost > left + 1)) break; continue; } out.push(e.id); left -= c; }
    return out;
  }
  budget() { const n = Math.max(1, this.players.filter((p) => !p.dead).length); return (7 + this.tier * 3) * this.diff.budget * this.fx.budget * (1 + .55 * (n - 1)); }
  enqueue(kinds, o = {}) { for (const k of kinds) this.queue.push({ k, o }); }
  flushQueue() {
    let alive = 0; for (const n of this.npcs) if (n.hp > 0 && n.team !== 'p') alive++;
    while (this.queue.length && alive < this.npcCap) { const { k, o } = this.queue.shift(); this.spawnNpc(k, this.spawnPoint(o.min ?? 15, o.max ?? 45, o.near), o); alive++; }
  }
  enemiesLeft() { let n = this.queue.length; for (const q of this.npcs) if (q.hp > 0 && q.team !== 'p') n++; return n; }

  // ---------- sound ----------
  // Every audible thing in the world goes through here; AI and the audio engine consume the same event.
  sound(x, y, z, radius, type, src = null) {
    this.emit('sound', { x, y, z, r: radius, type, src: src ? src.id : null }); if (this.mode === 'hideout') return; if (src?.isPlayer && radius >= 11) this.noise = { x, y, z, t: this.time };
    const masked = this.fx.rain && (type === 'step' || type === 'rustle') ? .7 : 1;
    for (const n of this.npcs) {
      if (n.hp <= 0 || n === src || n.state === 'defeated') continue; const friend = src && !this.hostile(n.team, src.team); if (friend && type !== 'shout' && type !== 'howl') continue;
      const dx = x - n.x, dy = y - n.y, dz = z - n.z; let R = radius * (friend ? 1 : n.def.hear * this.fx.hear * masked); const d = hyp(dx, dy * 1.4, dz); if (d > R) continue;
      if (!this.map.los({ x: n.x, y: n.y + n.h * .85, z: n.z }, { x, y: y + .3, z })) R *= type === 'chirper' || type === 'howl' ? .85 : this.fx.occl; if (d > R) continue;
      hearSound(this, n, { x, y, z }, 1 - d / R, type, src, friend);
    }
  }

  // ---------- combat ----------
  rayActors(ox, oy, oz, dx, dy, dz, max, self) {
    let best = max, hit = null, part = 'body'; const test = (a) => {
      if (a === self || a.hp <= 0 || a.dead || a.respawn > 0) return; const ex = a.x - ox, ez = a.z - oz, q = dx * dx + dz * dz; let t = q > 1e-6 ? (ex * dx + ez * dz) / q : 0; if (t < 0) return;
      const r = a.r + .06, px = ox + dx * t - a.x, pz = oz + dz * t - a.z, d2 = px * px + pz * pz; if (d2 > r * r) return; t = Math.max(0, t - Math.sqrt((r * r - d2) / Math.max(q, .05))); if (t >= best) return;
      const hh = a.isPlayer ? Math.max(.7, a.hy - a.y + .12) : a.downed ? .6 : a.h, y = oy + dy * t; if (y < a.y - .05 || y > a.y + hh) return; best = t; hit = a; part = y > a.y + hh * .82 ? 'head' : 'body';
    };
    for (const p of this.players) test(p); for (const n of this.npcs) test(n); return hit ? { a: hit, t: best, part } : null;
  }
  fire(p, o, d) {
    const id = p.held, e = id && EQUIP[id]; if (!e || e.kind !== 'gun' || p.down || p.dead || p.reloadT > 0 || p.inv.equip[e.slot] !== id) return false; const s = equipStats(id, p.inv.ups[id]);
    if (this.time < (p.cds.gun || 0)) return false; if ((p.inv.mags[id] || 0) <= 0) { this.emit('dry', { p: p.id }); p.cds.gun = this.time + .25; return false; }
    if (hyp(o.x - p.x, o.z - p.z) > 1.6) { o = { x: p.hx, y: p.hy, z: p.hz }; } else { // a barrel poked through a wall hits the wall, not the room behind it
      const bx = o.x - p.hx, by = o.y - p.hy, bz = o.z - p.hz, bl = hyp(bx, by, bz); if (bl > .05 && this.map.ray(p.hx, p.hy, p.hz, bx / bl, by / bl, bz / bl, bl, 'shot').hit) o = { x: p.hx, y: p.hy, z: p.hz }; }
    const L = hyp(d.x, d.y, d.z) || 1; d = { x: d.x / L, y: d.y / L, z: d.z / L };
    p.inv.mags[id]--; p.cds.gun = this.time + 1 / s.rate; p.st.shots++; const ends = []; const spread = s.spread * p.stats.steady * (p.spd > 3 ? 2.2 : p.spd > .8 ? 1.4 : 1) * (p.crouch ? .75 : 1); const tally = new Map();
    for (let i = 0; i < (s.pellets || 1); i++) {
      const v = { x: d.x + this.rng.range(-1, 1) * spread, y: d.y + this.rng.range(-1, 1) * spread, z: d.z + this.rng.range(-1, 1) * spread }, w = this.map.ray(o.x, o.y, o.z, v.x, v.y, v.z, s.range, 'shot'), a = this.rayActors(o.x, o.y, o.z, v.x, v.y, v.z, w.t, p); const t = a ? a.t : w.t;
      ends.push([+(o.x + v.x * t).toFixed(2), +(o.y + v.y * t).toFixed(2), +(o.z + v.z * t).toFixed(2), a ? 1 : w.hit ? 2 : 0]);
      if (a) { const m = tally.get(a.a) || { dmg: 0, head: false, t }; m.dmg += s.dmg * (a.part === 'head' ? 2 : 1) * (p.flags.has('farshot') && t > 12 ? 1.35 : 1); m.head ||= a.part === 'head'; tally.set(a.a, m); } else if (w.hit?.box?.glass) this.breakGlass(w.hit.box.glass, p);
      else if (w.hit?.box?.door && i === 0) this.emit('impact', { x: w.x, y: w.y, z: w.z, tone: 'wood' });
    }
    for (const [a, m] of tally) { if (s.recover && this.rng.chance(s.recover)) this.give(p, s.ammo, 1); this.hurt(a, m.dmg * p.stats.dmg * this.fx.dmg * this.ramp(p) * (p.eff.adrenal > 0 ? 1.6 : 1) * (p.eff.rally > 0 ? 1.5 : 1), { src: p, type: 'gun', head: m.head, stun: s.stun, pin: s.pin, from: o }); }
    this.emit('shot', { p: p.id, eq: id, x: o.x, y: o.y, z: o.z, ends }); this.sound(o.x, o.y, o.z, s.noise * (p.stats.noise * .5 + .5), 'gun', p); return true;
  }
  ramp(p) { return p.flags.has('ramp') ? 1 + Math.min(.24, Math.floor(this.time / (p.flags.has('rampFast') ? 30 : 60)) * .04) : 1; }
  reload(p, quick) { const id = p.held, e = id && EQUIP[id]; if (!e?.mag || p.reloadT > 0) return false; const s = equipStats(id, p.inv.ups[id]); if (p.inv.mags[id] >= s.mag || !(p.inv.ammo[s.ammo] > 0)) return false; p.reloadT = s.reload * p.stats.reload * (quick ? .35 : 1); p.reloadId = id; this.emit('reload', { p: p.id, x: p.x, y: p.y + 1.2, z: p.z, time: p.reloadT }); return true; }
  // What is actually in the hand: a melee weapon, a shield, a gun used as a club, or nothing.
  meleeStats(p, w) {
    const own = w && Object.values(p.inv.equip).includes(w) ? EQUIP[w] : null;
    if (!own) return { id: 'fist', ...(w === 'shove' ? { dmg: 3, reach: .75, stam: 9, stun: 0, noise: .4, kb: 3.4, shove: true } : { dmg: 11, reach: .7, stam: 6, stun: .12, noise: .5, kb: 1.2 }) };
    if (own.kind === 'gun') return { id: w, dmg: 16, reach: own.slot === 'back' ? 1 : .75, stam: 12, stun: .3, kb: 1.8 }; const s = equipStats(w, p.inv.ups[w]); return { ...s, id: w, kb: s.kb || 1.6 };
  }
  struck(n, p, s, dir) { // an NPC takes a blow: flinch, get driven back, and lose the attack it was winding up
    if (n.isPlayer || n.hp <= 0) return; const heavy = n.def.heavy || n.boss, k = heavy ? .25 : 1; n.kx = dir.x * s.kb * k; n.kz = dir.z * s.kb * k; if (heavy) return;
    n.hitT = s.shove ? .75 : .38; if (n.atk > 0) { n.atk = 0; n.cd = Math.max(n.cd, .7); this.emit('interrupt', { id: n.id, p: p.id, x: n.x, y: n.y + 1.2, z: n.z }); } n.cd = Math.max(n.cd, s.shove ? 1.1 : .55);
  }
  // VR melee: the weapon is a line from hand to tip swept through space. It connects with whatever body
  // it passes through, whichever way the arm is moving.
  sweep(p, h, t, pt, power, w) {
    if (p.down || p.dead || hyp(h.x - p.x, h.z - p.z) > 1.3 || hyp(t.x - h.x, t.y - h.y, t.z - h.z) > 1.4) return false; const s = this.meleeStats(p, w); p.swept ||= {};
    if (this.time > (p.cds.swing || 0)) { p.stamina = Math.max(0, p.stamina - (s.stam || 12) * (p.eff.adrenal > 0 ? 0 : .5)); this.emit('swing', { p: p.id, x: t.x, y: t.y, z: t.z }); } p.cds.swing = this.time + .28; let any = false;
    for (const a of this.hostilesOf(p.team)) {
      if (this.time < (p.swept[a.id] || 0) || hyp(a.x - p.x, a.z - p.z) > 2.6) continue; const top = a.y + (a.isPlayer ? Math.max(.7, a.hy - a.y + .1) : a.h), R = a.r + .1; let hit = null; const mix = (u, v, k) => ({ x: u.x + (v.x - u.x) * k, y: u.y + (v.y - u.y) * k, z: u.z + (v.z - u.z) * k });
      for (let i = 0; i <= 5 && !hit; i++) for (const q of [mix(h, t, i / 5), mix(pt, t, i / 5)]) if (q.y > a.y && q.y < top + .08 && hyp(q.x - a.x, q.z - a.z) < R) { hit = q; break; }
      if (!hit || !this.map.los({ x: p.hx, y: p.hy, z: p.hz }, { x: a.x, y: Math.min(top - .1, a.y + 1.1), z: a.z })) continue; p.swept[a.id] = this.time + .4; this.blow(p, a, s, power, hit); any = true;
    }
    if (!any && this.time > (p.cds.thud || 0)) { const L = hyp(t.x - h.x, t.y - h.y, t.z - h.z) || 1, q = this.map.ray(h.x, h.y, h.z, (t.x - h.x) / L, (t.y - h.y) / L, (t.z - h.z) / L, L, 'shot'); if (q.hit) { p.cds.thud = this.time + .35; this.thud(p, q, s, w); } }
    return any;
  }
  thud(p, q, s, w) { if (q.hit.box?.glass) return this.breakGlass(q.hit.box.glass, p); this.emit('impact', { x: q.x, y: q.y, z: q.z, tone: 'wood', p: p.id }); this.sound(q.x, q.y, q.z, 6 * (s.noise ?? 1), 'bump', p); if (q.hit.box?.door?.locked && w === 'prybar') this.pry(p, q.hit.box.door); }
  blow(p, a, s, power, at) {
    const un = this.unaware(a), tired = p.stamina < 8, dx = a.x - p.x, dz = a.z - p.z, L = hyp(dx, dz) || 1; let dmg = (s.dmg || s.bash) * p.stats.melee * this.fx.melee * (tired ? .5 : 1) * clamp(power, .55, 1.5) * this.ramp(p) * (p.eff.adrenal > 0 ? 1.6 : 1);
    if (un && s.ambush) { dmg *= s.ambush / 2.5; if (s.ambushStam) p.stamina = Math.min(p.stats.stamina, p.stamina + s.ambushStam); }
    this.emit('melee', { p: p.id, w: s.id, x: at.x, y: at.y, z: at.z, power }); this.hurt(a, dmg, { src: p, type: 'melee', stun: s.stun, from: { x: p.hx, y: p.hy, z: p.hz }, head: !a.isPlayer && at.y > a.y + a.h * .82 }); this.struck(a, p, s, { x: dx / L, z: dz / L }); this.sound(a.x, a.y + 1, a.z, un ? 2.5 : 6 * (s.noise ?? 1), 'melee', p);
  }
  // Three solid hits with the bar and a lock gives way.
  pry(p, d) { d.pry = (d.pry || 0) + 1; this.sound(d.x, d.y + 1, d.z, 9, 'bump', p); if (d.pry >= 3) { d.locked = false; this.emit('unlock', { x: d.x, y: d.y + 1, z: d.z }); this.map.computeReach(); } return true; }
  melee(p, o, d, power = 1, w = null) {
    if (p.down || p.dead || this.time < (p.cds.melee || 0)) return false; const s = this.meleeStats(p, w || p.held || p.inv.equip.melee), id = s.id, shield = id === 'bulwark', cost = (s.stam || 14) * (p.eff.adrenal > 0 ? 0 : 1);
    const tired = p.stamina < cost; p.stamina = Math.max(0, p.stamina - cost); p.cds.melee = this.time + (shield ? .8 : s.shove ? .7 : .42); this.emit('swing', { p: p.id, x: o.x, y: o.y, z: o.z }); const reach = (s.reach || 1) + .75; let best = null, bd = 9;
    for (const a of this.hostilesOf(p.team)) { const dx = a.x - o.x, dz = a.z - o.z, q = hyp(dx, dz) - a.r; if (q > reach || a.y > o.y + .6 || a.y + a.h < o.y - .8) continue; const c = (dx * d.x + dz * d.z) / ((hyp(dx, dz) || 1) * (hyp(d.x, d.z) || 1)); if (c < .45 && q > .5) continue; if (q < bd) { bd = q; best = a; } }
    if (best && this.map.los({ x: p.hx, y: p.hy, z: p.hz }, { x: best.x, y: best.y + best.h * .6, z: best.z })) {
      this.blow(p, best, shield ? { ...s, stun: .6 } : s, power * (tired ? .8 : 1), { x: best.x - (best.x - p.x) * .2, y: best.y + Math.min(1.25, best.h * .7), z: best.z - (best.z - p.z) * .2 }); return best;
    }
    const ray = this.map.ray(o.x, o.y, o.z, d.x, d.y, d.z, reach, 'shot'); if (ray.hit) this.thud(p, ray, s, id); return false;
  }
  unaware(n) { return !n.isPlayer && !n.boss && n.hp > 0 && !n.tgt && (n.state === 'idle' || n.state === 'patrol' || n.state === 'stunned' || (n.state === 'suspicious' || n.state === 'investigating' || n.state === 'searching') && n.sus < .75); }
  breakGlass(g, src) { if (g.broken) return; g.broken = true; this.emit('glass', { id: g.id, x: g.x, y: g.y, z: g.z }); this.sound(g.x, g.y, g.z, 17, 'glass', src); }
  // Throwing: items (flash/ember/chirper) or loose objects, all with the same physical flight.
  throwObj(p, what, pos, vel) {
    if (p.down || p.dead) return false; const loose = what in THROWABLES; if (loose) { if (p.heldThrow !== what) return false; p.heldThrow = null; } else { if (ITEMS[what]?.kind !== 'throw' || !(p.inv.items[what] > 0)) return false; p.inv.items[what]--; }
    if (hyp(pos.x - p.x, pos.z - p.z) > 1.8) pos = { x: p.hx, y: p.hy, z: p.hz }; const s = hyp(vel.x, vel.y, vel.z), k = s > 17 ? 17 / s : 1; this.projs.push({ id: this.id(), what, loose, x: pos.x, y: pos.y, z: pos.z, vx: vel.x * k, vy: vel.y * k, vz: vel.z * k, src: p, team: p.team, t: 0, b: 0 }); this.emit('throw', { p: p.id, x: pos.x, y: pos.y, z: pos.z }); return true;
  }
  // Let go of a weapon for real: it falls, clatters and lies there with whatever was loaded in it.
  dropEquip(p, id, pos, vel) {
    const e = EQUIP[id]; if (!e || p.inv.equip[e.slot] !== id || p.down || p.dead) return false; p.inv.equip[e.slot] = null; if (p.held === id) p.held = null; if (p.reloadId === id) p.reloadT = 0; const mag = p.inv.mags[id] || 0; delete p.inv.mags[id]; if (hyp(pos.x - p.x, pos.z - p.z) > 1.8) pos = { x: p.hx, y: p.hy - .5, z: p.hz };
    const s = hyp(vel.x, vel.y, vel.z), k = s > 9 ? 9 / s : 1; this.projs.push({ id: this.id(), what: id, eq: true, mag, x: pos.x, y: pos.y, z: pos.z, vx: vel.x * k, vy: vel.y * k, vz: vel.z * k, src: p, team: p.team, t: 0, b: 0 }); return true;
  }
  lob(n, what, to) { const dx = to.x - n.x, dz = to.z - n.z, d = hyp(dx, dz), t = clamp(d / 9, .5, 1.5), y0 = n.y + n.h * .85; this.projs.push({ id: this.id(), what, loose: false, x: n.x, y: y0, z: n.z, vx: dx / t, vy: (to.y + .2 - y0) / t + 4.9 * t, vz: dz / t, src: n, team: n.team, t: 0, b: 0 }); this.emit('throw', { x: n.x, y: y0, z: n.z }); }
  stepProj(q, dt) {
    q.t += dt; q.vy -= 9.8 * dt; const sp = hyp(q.vx, q.vy, q.vz), L = sp * dt; if (L < 1e-5) return this.restProj(q); const dx = q.vx / sp, dy = q.vy / sp, dz = q.vz / sp, w = this.map.ray(q.x, q.y, q.z, dx, dy, dz, L + .04, 'shot'), a = q.t > .05 ? this.rayActors(q.x, q.y, q.z, dx, dy, dz, w.t, q.src) : null;
    if (a && !q.eq && (this.hostile(a.a.team, q.team))) { q.x += dx * a.t; q.y += dy * a.t; q.z += dz * a.t; const th = THROWABLES[q.what];
      if (th) { const p = q.src; this.emit('impact', { x: q.x, y: q.y, z: q.z, tone: th.tone }); if (p.isPlayer && sp > 4) { p.st.throwHits++; } if (sp > 4) this.hurt(a.a, th.dmg * (a.part === 'head' ? 2 : 1), { src: p, type: 'throw', stun: 1, stunT: th.stun * (p.stats?.throwStun || 1), from: { x: q.x - q.vx, y: q.y, z: q.z - q.vz } }); this.sound(q.x, q.y, q.z, th.loud * .5, 'throw', p); if (th.breaks) return true; q.vx *= -.15; q.vz *= -.15; q.vy = 1; return false; }
      return this.burstItem(q); }
    if (w.hit) {
      q.x = w.x + w.hit.nx * .04; q.y = w.y + w.hit.ny * .04; q.z = w.z + w.hit.nz * .04; if (w.hit.box?.glass && !w.hit.box.glass.broken) { this.breakGlass(w.hit.box.glass, q.src); q.vx *= .7; q.vz *= .7; return false; }
      const th = q.eq ? { loud: 7, tone: 'metal' } : THROWABLES[q.what]; if (!th) { if (q.what !== 'chirper') return this.burstItem(q); if (q.b > 0) return this.burstItem(q); }
      if (sp > 1.6) { const t2 = th || { loud: 5, tone: 'metal' }; this.emit('impact', { x: q.x, y: q.y, z: q.z, tone: t2.tone, v: sp }); this.sound(q.x, q.y, q.z, t2.loud * clamp(sp / 8, .35, 1.1), 'throw', q.src); if (th?.breaks && sp > 3.5) { this.emit('shatter', { x: q.x, y: q.y, z: q.z }); return true; } }
      const n = w.hit, vn = q.vx * n.nx + q.vy * n.ny + q.vz * n.nz; q.vx = (q.vx - 1.35 * vn * n.nx) * .6; q.vy = (q.vy - 1.35 * vn * n.ny) * (n.ny ? .6 : .8); q.vz = (q.vz - 1.35 * vn * n.nz) * .6; q.b++; if (q.b > 6 || (n.ny > 0 && hyp(q.vx, q.vy, q.vz) < 1)) return this.restProj(q); return false;
    }
    q.x += dx * L; q.y += dy * L; q.z += dz * L; return q.t > 8 || q.y < -8;
  }
  restProj(q) { if (q.eq) { const y = this.map.groundAt(q.x, q.z, q.y, .3); this.addPickup('equip', 1, q.x, y + .03, q.z, { sub: q.what, mag: q.mag }); } else if (q.loose) { const y = this.map.groundAt(q.x, q.z, q.y, .3); this.addPickup('throw', 1, q.x, y + .02, q.z, { sub: q.what }); } else this.burstItem(q); return true; }
  burstItem(q) {
    const g = q.src.stats?.gadget || 1; if (q.what === 'chirper') this.addDev('chirper', q.x, Math.max(this.map.groundAt(q.x, q.z, q.y, .3), q.y - .05), q.z, { life: 6 * g, team: q.team, src: q.src.id }); if (q.what === 'ember') this.addDev('fire', q.x, this.map.groundAt(q.x, q.z, q.y, .4), q.z, { r: 2.1, dmg: 16 * g, life: 7, team: q.team, src: q.src.id });
    if (q.what === 'spore') this.addCloud(q.x, this.map.groundAt(q.x, q.z, q.y, .4), q.z, 2.2, 8, 8);
    if (q.what === 'flash') { this.emit('flash', { x: q.x, y: q.y, z: q.z }); this.sound(q.x, q.y, q.z, 16, 'flash', q.src); for (const a of [...this.npcs, ...this.players]) if (a.hp > 0 && a !== q.src && this.hostile(a.team, q.team) && hyp(a.x - q.x, a.z - q.z) < 7 && this.map.los({ x: q.x, y: q.y + .2, z: q.z }, { x: a.x, y: a.y + a.h * .8, z: a.z })) { if (a.isPlayer) a.eff.flashed = 2; else this.stun(a, 3.2 * g, true); } } else this.emit('shatter', { x: q.x, y: q.y, z: q.z }); return true;
  }
  stun(n, t, force) { if (n.isPlayer || n.hp <= 0) return; if (n.boss && !force) return; if (n.boss) t *= .5; n.stunT = Math.max(n.stunT, t); n.state = 'stunned'; n.sT = 0; n.anim = 'stun'; n.atk = 0; n.burst = 0; this.emit('stun', { id: n.id }); }
  hurt(a, amt, o = {}) {
    if (this.over || amt <= 0) return 0; const src = o.src;
    if (a.isPlayer) {
      const p = a; if (p.down || p.dead || p.respawn > 0 || p.god) return 0; if (src && !src.isPlayer && src.team !== 'p') amt *= this.diff.dmg * this.fx.enemyDmg; amt *= p.stats.taken * this.fx.taken * (p.eff.wind > 0 ? .5 : 1); if (this.mode === 'pvp' || this.mode === 'br') amt /= this.diff.dmg || 1;
      if (o.type === 'hazard') { amt *= p.stats.hazard; if (p.flags.has('copper') && o.spore) { p.hp = Math.min(p.maxHp, p.hp + 1.5); return 0; } } if (p.flags.has('nearAlly') && this.ally(p, 5)) amt *= .85;
      if (p.held === 'bulwark' && o.from && o.type !== 'hazard') { const dx = o.from.x - p.x, dz = o.from.z - p.z, d = hyp(dx, dz) || 1, f = hyp(p.fx, p.fz) || 1; if ((dx * p.fx + dz * p.fz) / (d * f) > .35) { const s = equipStats('bulwark', p.inv.ups.bulwark); amt *= 1 - s.block; p.stamina = Math.max(0, p.stamina - 8); this.emit('block', { p: p.id, x: p.x, y: p.y + 1.2, z: p.z }); if (s.stunBlock && src && !src.isPlayer && o.type === 'melee') this.stun(src, 1.4); } }
      if (p.flags.has('shockArmor') && src && !src.isPlayer && o.type === 'melee' && this.time > p.shockT) { p.shockT = this.time + 12; this.stun(src, 1.8); }
      if (p.guard && o.type === 'melee' && o.from && src && p.stamina > 4) { // weapon raised across the body; catching the blow late in its swing turns it aside entirely
        const dx = o.from.x - p.x, dz = o.from.z - p.z, d = hyp(dx, dz) || 1, f = hyp(p.fx, p.fz) || 1;
        if ((dx * p.fx + dz * p.fz) / (d * f) > .2) { const sharp = this.time - p.guardT < .4; amt *= sharp ? .05 : .3; p.stamina = Math.max(0, p.stamina - (sharp ? 4 : 16)); this.emit('block', { p: p.id, x: p.x, y: p.hy - .3, z: p.z, sharp }); if (!src.isPlayer) { if (sharp && !src.boss) this.stun(src, 1.1); this.struck(src, p, { kb: sharp ? 2.6 : 1 }, { x: dx / d, z: dz / d }); } }
      }
      const sh = Math.min(p.shield, amt); p.shield -= sh; amt -= sh; p.hp -= amt; p.st.dmgTaken += amt; p.lastHit = this.time; if (o.type !== 'hazard' && p.use && p.use.kind === 'heal') p.use = null;
      this.emit('hurt', { p: p.id, amt, x: o.from?.x ?? p.x, z: o.from?.z ?? p.z, kind: o.type }); if (p.hp <= 0) this.fell(p, src); return amt;
    }
    const n = a; if (n.hp <= 0 || n.downed) return 0; let mul = n.armor; if (n.exposed > 0) mul = Math.max(1, mul) * 1.15; const un = this.unaware(n) && src?.isPlayer;
    const sf = n.shieldFront ?? n.def.shieldFront; if (sf !== undefined && n.state !== 'stunned' && o.from && o.type !== 'hazard') { const dx = o.from.x - n.x, dz = o.from.z - n.z, d = hyp(dx, dz) || 1; if ((dx * Math.sin(n.yaw) + dz * Math.cos(n.yaw)) / d > .3) { mul *= sf; this.emit('plate', { x: n.x, y: n.y + 1.2, z: n.z }); } }
    if (o.head && n.boss) amt *= .7; if (n.team === 'p') { amt *= src && !src.isPlayer ? this.diff.dmg * .8 : 1; mul = 1; } if (un) { amt *= 2.5; if (src.flags.has('ambush')) amt *= 2; }
    amt *= mul; n.hp -= amt; this.emit('hit', { id: n.id, amt: Math.round(amt), x: n.x, y: n.y + n.h * .65, z: n.z, p: src?.isPlayer ? src.id : null, head: o.head, weak: mul < .5, fac: n.fac });
    if (n.hp <= 0) { this.kill(n, src, o, un); return amt; }
    if (o.pin) n.pinT = Math.max(n.pinT, n.boss ? .5 : o.pin); if (o.stunT && !n.def.heavy) this.stun(n, o.stunT); else if (!n.boss && (o.stun && this.rng.chance(n.def.heavy ? o.stun * .3 : o.stun) || (!n.def.heavy && amt > n.maxHp * .45))) this.stun(n, .9);
    if (src && this.hostile(n.team, src.team) && !(src.eff?.hush > 0 && n.fac === 'bloom' && o.type !== 'gun' && o.type !== 'melee')) {
      if (o.type === 'melee' || canSee(this, n, src)) acquire(this, n, src, true); else if (!n.tgt) { n.last = { x: src.x + this.rng.range(-3, 3), y: src.y, z: src.z + this.rng.range(-3, 3), t: this.time }; n.sus = .95; if (n.state !== 'stunned') setState(n, 'investigating'); } // hurt from nowhere: knows the direction, not the person
    } return amt;
  }
  ally(p, r) { return this.players.some((q) => q !== p && q.team === p.team && !q.dead && hyp(q.x - p.x, q.z - p.z) < r) || this.npcs.some((n) => n.team === p.team && n.hp > 0 && hyp(n.x - p.x, n.z - p.z) < r); }
  kill(n, src, o, un) {
    if (n.comp) { n.downed = true; n.hp = 1; n.downT = 0; n.anim = 'down'; n.state = 'defeated'; for (const p of this.players) p.st.compDowns++; this.emit('bark', { id: n.id, text: n.cdef.lines.down, who: n.name }); this.obj.onCompanionDown?.(n); return; }
    n.hp = 0; n.state = 'defeated'; n.sT = 0; n.anim = 'dead'; n.deadT = 0; this.emit('kill', { id: n.id, kind: n.kind, x: n.x, y: n.y, z: n.z, p: src?.isPlayer ? src.id : null });
    const p = src?.isPlayer ? src : null; if (p) { p.kills++; p.st.kills++; if (o.type === 'melee') { p.st.meleeKills++; if (p.flags.has('meleeStam')) p.stamina = p.stats.stamina; } if (un) p.st.stealthKills++; if (p.flags.has('killHeal')) this.healRaw(p, 5); if (p.flags.has('copper') && n.fac === 'bloom') this.healRaw(p, p.flags.has('copperMore') ? 10 : 6);
      if (this.rng.chance((n.fac === 'bloom' ? .04 : .12) + this.fx.killAmmo)) this.dropAmmo(p, n); if (n.def.gun && this.rng.chance(.6)) this.addPickup('slugs', this.rng.int(1, 4), n.x + .3, n.y + .02, n.z); if (n.fac !== 'bloom' && this.rng.chance(.3)) this.addPickup('parts', 3, n.x - .3, n.y + .02, n.z); }
    if (n.def.burst && !n.burstDone) this.explodeBurster(n); else if (n.def.cloud && !n.boss) this.addCloud(n.x, n.y, n.z, 2.4, 9, 6); else if (this.fx.deathCloud && n.fac === 'bloom' && this.rng.chance(this.fx.deathCloud)) this.addCloud(n.x, n.y, n.z, 1.8, 6, 6);
    this.sound(n.x, n.y + .5, n.z, un ? 2 : 5, 'fall', n); this.obj.onKill?.(n, src);
  }
  dropAmmo(p, n) { const g = [p.inv.equip.hip, p.inv.equip.back].filter((e) => e && EQUIP[e].ammo), e = this.rng.pick(g.length ? g : ['popper']), k = EQUIP[e].ammo; this.addPickup(k, Math.max(1, Math.round((k === 'slugs' ? 2 : 1) * p.stats.ammo)), n.x, n.y + .02, n.z + .25); }
  explodeBurster(n) { n.burstDone = true; this.addCloud(n.x, n.y, n.z, 2.6, 7, 9); this.emit('burst', { x: n.x, y: n.y + .8, z: n.z }); this.sound(n.x, n.y + 1, n.z, 18, 'burst', n); for (const a of [...this.players, ...this.npcs]) if (a !== n && a.hp > 0 && hyp(a.x - n.x, a.z - n.z) < 2.6 && Math.abs(a.y - n.y) < 2) this.hurt(a, n.def.dmg, { src: n, type: 'blast', from: n }); if (n.hp > 0) { n.hp = 0; this.kill(n, null, {}, false); } }
  fell(p, src) {
    p.hp = 0; if (p.flags.has('lastStand') && !p.gotStand && (this.mode === 'encounter' || this.mode === 'coop')) { p.gotStand = true; p.hp = p.flags.has('lastStand30') ? 30 : 1; p.eff.wind = 2.5; this.emit('laststand', { p: p.id }); return; }
    p.use = null; p.held = null; if (p.heldThrow) { this.addPickup('throw', 1, p.x, p.y + .02, p.z, { sub: p.heldThrow }); p.heldThrow = null; } p.deaths++; const mates = this.players.some((q) => q !== p && q.team === p.team && !q.down && !q.dead);
    if (mates && (this.mode === 'coop' || this.mode === 'encounter' || this.cfg.squads)) { p.down = true; p.bleed = 35; this.emit('down', { p: p.id }); } else { p.dead = true; this.emit('dead', { p: p.id, by: src?.name || null }); } this.obj.onPlayerDown?.(p, src);
  }
  healRaw(p, n) { const room = p.maxHp - p.hp; p.hp = Math.min(p.maxHp, p.hp + n); if (p.flags.has('overheal') && n > room) p.shield = Math.min(25, p.shield + n - room); }
  finishHeal(p, item) {
    if (!(p.inv.items[item] > 0)) return; p.inv.items[item]--; const it = ITEMS[item], n = it.heal * p.stats.heal * this.fx.heal; this.healRaw(p, n); p.st.heals++; if (it.clears || p.flags.has('healClears')) { p.spore = 0; p.burn = 0; } this.emit('heal', { p: p.id, n });
    if (p.flags.has('shareHeal')) { for (const q of this.players) if (q !== p && q.team === p.team && !q.dead && hyp(q.x - p.x, q.z - p.z) < 6) this.healRaw(q, n * .5); for (const q of this.npcs) if (q.team === p.team && q.hp > 0) q.hp = Math.min(q.maxHp, q.hp + n * .5); }
  }
  ability(p) {
    if (p.abil > 0 || p.down || p.dead) return false; const a = CHARACTERS[p.char].ability, pos = { x: p.x, y: p.y, z: p.z };
    if (a.id === 'adrenal') p.eff.adrenal = 6; else if (a.id === 'wind') { p.eff.wind = 8; p.stamina = p.stats.stamina; } else if (a.id === 'ping') p.eff.ping = 8; else if (a.id === 'triage') { this.healRaw(p, 25 * p.stats.heal); for (const q of [...this.players, ...this.npcs]) if (q !== p && q.team === p.team && q.hp > 0 && hyp(q.x - p.x, q.z - p.z) < 8) q.hp = Math.min(q.maxHp, q.hp + 40); p.spore = 0; }
    else if (a.id === 'rummage') for (let i = 0; i < 3; i++) this.give(p, this.rng.pick(Object.keys(RES)), 1); else if (a.id === 'post') this.addDev('post', pos.x + p.fx * .8, p.y, pos.z + p.fz * .8, { r: 6, life: p.flags.has('postLong') ? 25 : 15, team: p.team, src: p.id, dmg: 14 * p.stats.gadget, slow: p.flags.has('postSlow') });
    else if (a.id === 'rally') { p.eff.rally = 10; for (const q of this.players) if (q.team === p.team && q !== p) { if (q.down) this.reviveDone(p, q); q.hp = Math.min(q.maxHp, q.hp + 30); q.eff.rally = 10; } for (const n of this.npcs) if (n.comp && n.team === p.team) { n.downed = false; n.state = 'idle'; n.hp = Math.min(n.maxHp, n.hp + 60); n.rallyT = 10; } }
    else if (a.id === 'hush') { if (p.hp <= 10) return false; p.hp -= 10; p.eff.hush = p.flags.has('hushLong') ? 12 : 8; for (const n of this.npcs) if (n.fac === 'bloom' && n.tgt === p.id) { n.tgt = null; n.sus = 0; n.state = 'searching'; n.sT = 0; } if (p.flags.has('choir')) { const n = this.npcs.filter((q) => q.fac === 'bloom' && q.hp > 0 && !q.boss && q.team !== p.team && hyp(q.x - p.x, q.z - p.z) < 10).sort((x, y) => hyp(x.x - p.x, x.z - p.z) - hyp(y.x - p.x, y.z - p.z))[0]; if (n) { n.team = p.team; n.thrall = 25; n.tgt = null; n.state = 'idle'; this.emit('thrall', { id: n.id }); this.obj.onKill?.(n, p); } } }
    p.abil = a.cd * p.stats.cooldown; this.emit('ability', { p: p.id, id: a.id, ...pos }); return true;
  }
  reviveDone(p, q) { if (q.isPlayer) { q.down = false; q.hp = 35 * (p.stats?.revive || 1); this.emit('revived', { p: q.id, by: p.id }); } else { q.downed = false; q.hp = q.maxHp * .5; q.state = 'idle'; q.anim = 'idle'; } if (p.st) p.st.revives++; }

  // ---------- devices (traps, beacons, objective machinery) ----------
  addDev(type, x, y, z, o = {}) { const d = { id: this.id(), type, x, y, z, t: 0, on: true, ...o }; this.devs.push(d); this.devVer = (this.devVer || 0) + 1; return d; }
  addCloud(x, y, z, r, life, dmg) { return this.addDev('cloud', x, y, z, { r, life, dmg }); }
  place(p, item, pos) {
    if (ITEMS[item]?.kind !== 'deploy' || !(p.inv.items[item] > 0) || p.down || p.dead) return false; if (hyp(pos.x - p.x, pos.z - p.z) > 2.2) pos = { x: p.x + p.fx * .8, y: p.y, z: p.z + p.fz * .8 }; p.inv.items[item]--; const y = this.map.groundAt(pos.x, pos.z, p.y + .5), g = p.stats.gadget;
    if (item === 'snare') this.addDev('snare', pos.x, y, pos.z, { r: .8, dmg: 45 * g, team: p.team, src: p.id }); else this.addDev('beacon', pos.x, y, pos.z, { r: 4, life: 20 * g, team: p.team, src: p.id }); this.emit('place', { x: pos.x, y, z: pos.z, item }); return true;
  }
  stepDev(d, dt) {
    d.t += dt; if (d.cool > 0) d.cool -= dt; if (d.life !== undefined && (d.life -= dt) <= 0) return true; const foes = (r) => this.npcs.concat(this.players).filter((a) => a.hp > 0 && !a.dead && !a.downed && this.hostile(a.team, d.team ?? '-') && hyp(a.x - d.x, a.z - d.z) < r && Math.abs(a.y - d.y) < 2); const src = this.byId.get(d.src);
    switch (d.type) {
      case 'chirper': d.p = (d.p || 0) - dt; if (d.p <= 0) { d.p = .8; this.sound(d.x, d.y + .1, d.z, 22, 'chirper', src || null); } break;
      case 'fire': d.p = (d.p || 0) - dt; if (d.p <= 0) { d.p = .5; for (const a of this.npcs.concat(this.players)) if (a.hp > 0 && !a.dead && hyp(a.x - d.x, a.z - d.z) < d.r + a.r && Math.abs(a.y - d.y) < 1.8) { this.hurt(a, d.dmg * .5, { src: src && src !== a && this.hostile(a.team, src.team) ? src : null, type: 'hazard' }); if (!a.isPlayer && a.fac === 'bloom' && !a.def.heavy && this.rng.chance(.4)) this.stun(a, .6); } } break;
      case 'vent': d.on = (d.t + d.ph) % d.period < 3.2; // falls through to cloud behaviour while active
      // eslint-disable-next-line no-fallthrough
      case 'cloud': if (!d.on) break; d.p = (d.p || 0) - dt; if (d.p <= 0) { d.p = .5; for (const a of this.players) if (!a.dead && hyp(a.x - d.x, a.z - d.z) < d.r && Math.abs(a.y - d.y) < 2) { a.spore = Math.min(100, a.spore + 6 * a.stats.hazard); this.hurt(a, d.dmg * .5, { type: 'hazard', spore: true }); } for (const n of this.npcs) if (n.hp > 0 && n.fac !== 'bloom' && hyp(n.x - d.x, n.z - d.z) < d.r && Math.abs(n.y - d.y) < 2) this.hurt(n, d.dmg * .3, { type: 'hazard' }); } break;
      case 'snare': { const f = foes(d.r).find((a) => !a.isPlayer || d.team !== a.team); if (f) { this.hurt(f, d.dmg, { src, type: 'trap', from: d }); if (f.hp > 0 && !f.isPlayer) f.pinT = 3; this.emit('snap', { x: d.x, y: d.y, z: d.z }); this.sound(d.x, d.y, d.z, 8, 'snare', src || null); return true; } break; }
      case 'beacon': for (const a of [...this.players, ...this.npcs]) if (a.team === d.team && a.hp > 0 && !a.dead && !a.down && hyp(a.x - d.x, a.z - d.z) < d.r) a.hp = Math.min(a.maxHp, a.hp + 3 * dt); break;
      case 'post': d.p = (d.p || 0) - dt; if (d.p <= 0) { const f = foes(d.r).sort((a, b) => hyp(a.x - d.x, a.z - d.z) - hyp(b.x - d.x, b.z - d.z)).find((a) => this.map.los({ x: d.x, y: d.y + 1, z: d.z }, { x: a.x, y: a.y + 1, z: a.z })); if (f) { d.p = .9; this.hurt(f, d.dmg, { src, type: 'trap', from: d, stun: .25 }); if (d.slow && !f.isPlayer) f.slowT = 2; this.emit('zap', { x: d.x, y: d.y + 1, z: d.z, tx: f.x, ty: f.y + 1, tz: f.z }); } else d.p = .2; } break;
      default: this.obj.stepDev?.(d, dt); if (d.remove) return true;
    }
    return false;
  }

  // ---------- doors and held interactions ----------
  door(d, who, force) {
    if (!d) return false; if (d.locked) { if (who?.isPlayer) { if (who.inv.items.key > 0) { who.inv.items.key--; d.locked = false; this.emit('got', { p: who.id, kind: 'keyused', n: 1 }); this.emit('unlock', { x: d.x, y: d.y + 1, z: d.z }); this.map.computeReach(); } else { this.emit('locked', { p: who.id, x: d.x, y: d.y + 1, z: d.z }); return false; } } else return false; }
    const opening = d.to !== null ? !d.to : Math.abs(d.a) < .8; if (who && !who.isPlayer && !opening) return true; // NPCs only ever ask to open
    const side = who ? Math.sign(d.v ? who.x - d.x : who.z - d.z) || 1 : 1; d.to = opening ? (Math.abs(d.a) > .1 ? Math.sign(d.a) : -side) * 1.6 : 0; d.spd = force ? 8 : who?.crouch ? 1.5 : 3;
    if (opening && Math.abs(d.a) < .05) { this.emit('door', { id: d.id, open: true, x: d.x, y: d.y + 1, z: d.z, bang: !!force, soft: !!who?.crouch }); this.sound(d.x, d.y + 1, d.z, force ? 16 : who?.crouch ? 2.5 : 6, 'door', who || null); this.glimpse(d, who); } return true;
  }
  // Set a door's angle, from a hand on it or from its own swing. Speed decides how loud it is.
  swing(d, a, who, spd = 1) {
    if (d.locked) return false; a = clamp(a, -1.7, 1.7); const was = d.a; if (Math.abs(a) < .07) a = 0; if (was && a && Math.sign(a) !== Math.sign(was)) a = 0; if (a === was) return true;
    if (Math.abs(a) < Math.abs(was)) for (const n of [...this.players, ...this.npcs]) if (n !== who && n.hp > 0 && !n.dead && n.state !== 'defeated' && Math.abs(n.y - d.y) < 1 && Math.abs(a) < .5 && hyp(n.x - d.x, n.z - d.z) < n.r + .25) return false; // somebody is standing in the way
    d.a = a; d.open = Math.abs(a) > .9;
    if (!was && who?.isPlayer) { this.emit('door', { id: d.id, open: true, x: d.x, y: d.y + 1, z: d.z, bang: spd > 6, soft: spd < 1.6 }); this.sound(d.x, d.y + 1, d.z, spd > 6 ? 14 : spd > 2.5 ? 7 : 2.5, 'door', who); this.glimpse(d, who); }
    if (was && !a) { const hard = spd > 3.5; this.emit('door', { id: d.id, open: false, x: d.x, y: d.y + 1, z: d.z, bang: hard }); this.sound(d.x, d.y + 1, d.z, hard ? 11 : 3, 'door', who || null); }
    d.moved = (d.moved || 0) + Math.abs(a - was); if (d.moved > .5) { d.moved = 0; this.emit('creak', { x: d.x, y: d.y + 1, z: d.z, v: clamp(spd / 4, .15, 1) }); } return true;
  }
  stepDoors(dt) { for (const d of this.map.doors) if (d.to !== null) { const e = d.to - d.a; let s = clamp(e, -d.spd * dt, d.spd * dt); if (d.a === 0 && Math.abs(s) < .08) s = Math.sign(s) * .08; if (!this.swing(d, d.a + s, null, d.spd) || Math.abs(d.to - d.a) < .02 || (d.to === 0 && d.a === 0)) d.to = null; } }
  // Somebody looking straight at a door sees it move.
  glimpse(d, who) {
    if (!who?.isPlayer || this.mode === 'hideout') return;
    for (const n of this.npcs) { if (n.hp <= 0 || n.tgt || n.comp || n.def.sight < 5 || n.state === 'stunned' || !this.hostile(n.team, who.team) || hyp(n.x - d.x, n.z - d.z) > 14 || Math.abs(n.y - d.y) > 1.5) continue;
      const off = Math.abs(((Math.atan2(d.x - n.x, d.z - n.z) - n.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI); if (off > 1 || !this.map.los({ x: n.x, y: n.y + 1.5, z: n.z }, { x: d.x + (n.x - d.x) * .1, y: d.y + 1.4, z: d.z + (n.z - d.z) * .1 })) continue;
      n.sus = Math.max(n.sus, .6); n.last = { x: d.x, y: d.y, z: d.z, t: this.time }; setState(n, 'investigating'); }
  }
  startUse(p, kind, id) {
    if (p.down || p.dead) return false; let time = 1; if (p.use?.kind === kind && p.use.id === id) return true;
    if (kind === 'heal') { const it = ITEMS[id]; if (it?.kind !== 'heal' || !(p.inv.items[id] > 0) || (p.hp >= p.maxHp && !p.flags.has('overheal') && p.spore <= 0)) return false; time = it.time * p.stats.healTime; }
    else if (kind === 'revive') { const q = this.byId.get(id); if (!q || !(q.down || q.downed)) return false; time = 3.2 / p.stats.revive; } else if (kind === 'dev') { const d = this.devs.find((q) => q.id === id); if (!d?.use || d.cool > 0 || d.used) return false; time = d.use.time ?? BREAKER_USE; }
    else return false; p.use = { kind, id, t: 0, time }; return true;
  }
  stepUse(p, dt) {
    const u = p.use; if (!u) return; let pos = null; if (u.kind === 'revive') { pos = this.byId.get(u.id); if (!pos || !(pos.down || pos.downed)) { p.use = null; return; } } if (u.kind === 'dev') { pos = this.devs.find((q) => q.id === u.id); if (!pos || pos.used) { p.use = null; return; } } if (pos && (hyp(pos.x - p.x, pos.z - p.z) > 2.6 || Math.abs(pos.y - p.y) > 2)) { p.use = null; return; }
    u.t += dt; if (u.kind === 'dev' && pos.use.noise) { u.n = (u.n || 0) - dt; if (u.n <= 0) { u.n = 1; this.sound(pos.x, pos.y + .8, pos.z, pos.use.noise, 'work', p); } } if (u.t < u.time) return; p.use = null;
    if (u.kind === 'heal') this.finishHeal(p, u.id); else if (u.kind === 'revive') this.reviveDone(p, pos); else { this.emit('used', { p: p.id, type: pos.type, x: pos.x, y: pos.y + 1, z: pos.z }); this.obj.onUse?.(pos, p); this.devVer++; }
  }

  // ---------- commands from clients ----------
  cmd(pid, c) {
    const p = this.byId.get(pid); if (!p?.isPlayer || !c) return false; const v3 = (o) => o && Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z);
    switch (c.t) {
      case 'pose': return this.pose(p, c); case 'fire': return v3(c.o) && v3(c.d) && this.fire(p, c.o, c.d); case 'reload': return this.reload(p, c.quick); case 'melee': return v3(c.o) && v3(c.d) && !!this.melee(p, c.o, c.d, c.power || 1, c.w); case 'sweep': return v3(c.h) && v3(c.o) && v3(c.b) && this.sweep(p, c.h, c.o, c.b, +c.power || 1, c.w);
      case 'part': { const k = this.containers.get(c.id); if (k) delete k.to[c.i]; return !p.down && !p.dead && this.part(p, c.id, c.i, c.k); } case 'dropEq': return v3(c.o) && v3(c.v) && this.dropEquip(p, c.id, c.o, c.v);
      case 'swing': { const d = this.map.doors[c.id]; if (!d || p.down || p.dead || !Number.isFinite(c.a) || hyp(d.x - p.x, d.z - p.z) > 2.6 || Math.abs(d.y - p.y) > 1.8) return false; if (d.locked) return this.door(d, p); d.to = null; return this.swing(d, c.a, p, Math.min(12, Math.abs(+c.s || 1))); }
      case 'throw': return v3(c.o) && v3(c.v) && typeof c.what === 'string' && this.throwObj(p, c.what, c.o, c.v); case 'grab': return !p.down && !p.dead && this.grab(p, c.id); case 'drop': if (p.heldThrow) { this.addPickup('throw', 1, p.x + p.fx * .4, this.map.groundAt(p.x, p.z, p.y) + .02, p.z + p.fz * .4, { sub: p.heldThrow }); p.heldThrow = null; } return true;
      case 'search': return !p.down && !p.dead && this.search(p, c.id, c.i); case 'door': { const d = this.map.doors[c.id]; return d && !p.down && !p.dead && hyp(d.x - p.x, d.z - p.z) < 2.8 && Math.abs(d.y - p.y) < 1.8 && this.door(d, p); } case 'use': return c.on === false ? ((p.use = null), true) : this.startUse(p, c.kind, c.id);
      case 'craft': return !p.dead && this.craft(p, c.id); case 'place': return v3(c.o) && this.place(p, c.item, c.o); case 'ability': return this.ability(p); case 'light': p.light = !!c.on; return true; case 'hold': p.held = c.id && (p.inv.equip.hip === c.id || p.inv.equip.back === c.id || p.inv.equip.melee === c.id) ? c.id : null; if (p.reloadT > 0 && p.held !== p.reloadId) p.reloadT = 0; return true;
      case 'share': { const q = this.byId.get(c.to), s = this.store(p, c.kind); if (!q?.isPlayer || q.team !== p.team || q === p || !s || !(s[c.kind] > 0) || hyp(q.x - p.x, q.z - p.z) > 3.5) return false; const g = this.give(q, c.kind, 1); s[c.kind] -= g; return g > 0; } default: return false;
    }
  }
  pose(p, c) {
    if (p.dead || p.respawn > 0 || !Number.isFinite(c.x + c.y + c.z)) return false; const dt = clamp(this.time - p.lastPose, 1 / 120, .3); p.lastPose = this.time; let dx = c.x - p.x, dz = c.z - p.z; const d = hyp(dx, dz), max = 9 * dt + .35; let ok = true;
    if (this.cfg.net && (d > max + 1.2 || !this.validSpot(c.x, c.y, c.z))) { ok = false; } if (ok) { p.mv = (p.mv || 0) + d; p.x = c.x; p.y = c.y; p.z = c.z; } else this.emit('correct', { p: p.id, x: p.x, y: p.y, z: p.z });
    if (Number.isFinite(c.hx)) { p.hx = c.hx; p.hy = clamp(c.hy, p.y + .3, p.y + 2.4); p.hz = c.hz; } if (Number.isFinite(c.fx)) { p.fx = c.fx; p.fy = c.fy; p.fz = c.fz; p.yaw = Math.atan2(c.fx, c.fz); } p.hands = c.hands || null; p.crouch = !!c.crouch; p.sprint = !!c.sprint; if (c.guard && !p.guard) p.guardT = this.time; p.guard = !!c.guard; return ok;
  }
  validSpot(x, y, z) { if (!(x > 0 && z > 0 && x < this.map.w * C && z < this.map.d * C) || y < -.5 || y > this.map.levels * FH + 1) return false; const [a, b] = this.map.resolve(x, z, .12, y); return hyp(a - x, b - z) < .3; }
  moveSpeed(p) { const s = EQUIP[p.held]?.kind === 'shield' ? (equipStats('bulwark', p.inv.ups.bulwark).heldSpeed || 1) : 1; return (p.down ? .5 : p.crouch ? 1.35 : p.sprint && p.stamina > 1 ? 4.5 : 2.5) * p.stats.speed * this.fx.playerSpeed * s * (p.use ? .5 : 1); }

  // ---------- tick ----------
  step(dt) {
    if (this.over) { this.time += dt; return; } this.time += dt;
    if (this.timers.length) { const due = this.timers.filter((q) => q.at <= this.time); if (due.length) { this.timers = this.timers.filter((q) => q.at > this.time); for (const q of due) q.fn(); } }
    if (!this.entry && this.players[0]) this.entry = { x: this.players[0].x, y: this.players[0].y, z: this.players[0].z }; this.stepDoors(dt); this.stepParts(dt);
    for (const p of this.players) this.stepPlayer(p, dt);
    if (this.mode !== 'hideout') { this.flushQueue(); let eng = 0; for (const n of this.npcs) { stepNpc(this, n, dt); if (n.hp > 0 && n.team !== 'p' && n.tgt) { const t = this.byId.get(n.tgt); if (t?.team === 'p' || t?.isPlayer) eng += n.boss ? 5 : 1; } else if (n.hp > 0 && n.team !== 'p' && (n.state === 'searching' || n.state === 'investigating')) eng += .25; } this.intensity += (clamp(eng / 4, 0, 1) - this.intensity) * Math.min(1, dt * .8);
      if (this.npcs.some((n) => n.state === 'defeated' && !n.comp && !n.feign && n.deadT > 14)) this.npcs = this.npcs.filter((n) => { const k = !(n.state === 'defeated' && !n.comp && !n.feign && n.deadT > 14); if (!k) this.byId.delete(n.id); return k; }); }
    this.projs = this.projs.filter((q) => !this.stepProj(q, dt)); const nd = this.devs.length, gone = this.devs.filter((d) => this.stepDev(d, dt)); if (gone.length) this.devs = this.devs.filter((d) => !gone.includes(d)); if (this.devs.length !== nd) this.devVer++;
    this.obj.update(dt);
  }
  stepPlayer(p, dt) {
    if (p.dead) return; p.st.time += dt; if (p.respawn > 0) { p.respawn -= dt; if (p.respawn <= 0) this.obj.onRespawn?.(p); return; } if (p.abil > 0) p.abil = Math.max(0, p.abil - dt); for (const k in p.eff) if (p.eff[k] > 0) p.eff[k] = Math.max(0, p.eff[k] - dt);
    const mv = p.mv || 0; p.mv = 0; p.spd += (mv / dt - p.spd) * Math.min(1, dt * 10); if (p.down) { const near = this.players.some((q) => q.use?.kind === 'revive' && q.use.id === p.id); if (!near) p.bleed -= dt; if (p.bleed <= 0 || !this.players.some((q) => q.team === p.team && !q.down && !q.dead)) { p.down = false; p.dead = true; this.emit('dead', { p: p.id }); this.obj.onPlayerDown?.(p, null); } return; }
    if (p.sprint && p.spd > 3 && !(p.eff.adrenal > 0)) p.stamina = Math.max(0, p.stamina - 11 * dt * this.fx.stam); else p.stamina = Math.min(p.stats.stamina, p.stamina + (p.spd < .5 ? 22 : 13) * dt / this.fx.stam); if (p.stamina <= 0) p.sprint = false;
    p.stride += mv; const stride = p.crouch ? .6 : p.sprint ? 1.15 : .8; if (p.stride > stride) { p.stride = 0; p.st.steps++; const n = this.map.node(p.x, p.y, p.z), mat = n >= 0 ? this.map.floor[n] : 1, sm = mat === 2 || mat === 6 || mat === 15 ? .75 : mat === 11 ? 1.4 : 1; this.emit('step', { x: p.x, y: p.y, z: p.z, p: p.id, mat, v: p.sprint ? 1 : p.crouch ? .25 : .55 }); const R = (p.crouch ? 1.4 : p.sprint ? 12 : 5.2) * p.stats.noise * sm; if (R > .8) this.sound(p.x, p.y + .1, p.z, R, 'step', p); }
    if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0 && p.reloadId) { const s = equipStats(p.reloadId, p.inv.ups[p.reloadId]), need = s.mag - (p.inv.mags[p.reloadId] || 0), k = Math.min(need, p.inv.ammo[s.ammo]); p.inv.mags[p.reloadId] = (p.inv.mags[p.reloadId] || 0) + k; p.inv.ammo[s.ammo] -= k; this.emit('loaded', { p: p.id }); } }
    if (p.spore > 0) p.spore = Math.max(0, p.spore - 4 * dt); this.stepUse(p, dt);
  }
  finish(win, why) { if (this.over) return; this.over = { win, why, time: this.time }; this.emit('over', { win, why }); }

  // ---------- network view ----------
  snapshot(pid, full) {
    const f = (v) => Math.round(v * 100) / 100, me = this.byId.get(pid); const s = { time: f(this.time), int: f(this.intensity), over: this.over, lightsOut: this.lightsOut, obj: this.obj.view ? this.obj.view(me) : null,
      players: this.players.map((p) => ({ id: p.id, name: p.name, char: p.char, tint: p.tint, team: p.team, x: f(p.x), y: f(p.y), z: f(p.z), yaw: f(p.yaw), hx: f(p.hx), hy: f(p.hy), hz: f(p.hz), fx: f(p.fx), fy: f(p.fy), fz: f(p.fz), hands: p.hands, hp: f(p.hp), maxHp: p.maxHp, down: p.down, dead: p.dead, bleed: f(p.bleed), held: p.held, heldThrow: p.heldThrow, light: p.light, crouch: p.crouch, spd: f(p.spd), score: p.score, kills: p.kills, deaths: p.deaths, respawn: f(p.respawn) })),
      npcs: this.npcs.map((n) => ({ id: n.id, kind: n.kind, fac: n.fac, team: n.team, name: n.name, x: f(n.x), y: f(n.y), z: f(n.z), yaw: f(n.yaw), hp: f(n.hp), maxHp: n.maxHp, anim: n.anim, spd: f(n.spd), state: n.state, boss: n.boss, variant: n.variant, comp: n.comp, skin: n.skin, coat: n.coat, hue: n.hue, downed: n.downed, exposed: n.exposed > 0 ? 1 : 0, sus: f(n.sus), tgt: n.tgt ? 1 : 0, r: n.r, h: n.h, score: n.score })), projs: this.projs.map((q) => ({ id: q.id, what: q.what, x: f(q.x), y: f(q.y), z: f(q.z) })) };
    if (me) s.me = { inv: me.inv, stats: me.stats, hp: f(me.hp), shield: f(me.shield), stamina: f(me.stamina), abil: f(me.abil), eff: me.eff, reloadT: f(me.reloadT), spore: f(me.spore), use: me.use, st: me.st, flags: [...me.flags], recipes: [...me.recipes] };
    if (full || this._pv?.[pid] !== this.puVer) { (this._pv ||= {})[pid] = this.puVer; s.pickups = this.pickups; } s.devs = this.devs.map(({ id, type, x, y, z, r, on, life, hp, maxHp, use, used, cool, label, yaw }) => ({ id, type, x: f(x), y: f(y), z: f(z), r, on, life, hp, maxHp, use, used, cool, label, yaw }));
    s.doors = this.map.doors.filter((d) => d.a).map((d) => [d.id, Math.round(d.a * 1000) / 1000]); s.locked = this.map.doors.filter((d) => d.locked).map((d) => d.id); s.parts = []; for (const c of this.containers.values()) { const k = this.map.props[c.id].pk; if (k && (c.tell || k.some((v) => v))) { c.tell = true; s.parts.push([c.id, ...k.map(f)]); } } s.glass = this.map.windows.filter((w) => w.broken).map((w) => w.id); s.searched = [...this.containers.values()].filter((c) => c.searched).map((c) => c.id); return s;
  }
}
export { clamp, hyp, PROPS };
