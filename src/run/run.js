// Roguelike meta-structure: permanent profile, run state, branching encounter board, rewards, unlocks.
import { RNG, hash } from '../core/rng.js';
import { CHARACTERS, CHAR_IDS, COMPANIONS, COSMETICS, canBuyNode } from '../data/characters.js';
import { ENCOUNTERS, MODIFIERS, GAMBITS, BOSSES, FACTIONS, CHALLENGES, CHAR_TRACK, CHAR_SPECIAL, DIFFICULTY } from '../data/world.js';
import { EQUIP, BASE_EQUIP, RES } from '../data/items.js';
import { ENCOUNTER_MAPS, MAP_INFO } from '../world/maps.js';
import { newInventory } from '../sim/sim.js';

export const SAVE_VERSION = 3;
export function newProfile() {
  return { v: SAVE_VERSION, created: Date.now(), stats: { enc: 0, heals: 0, res: 0, upgrades: 0, time: 0, compEnc: 0, wins: 0, winsHard: 0, bosses: 0, bossKinds: [], maps: [], gambits: 0, kills: 0, runs: 0, dailies: 0, docs: [] },
    chars: Object.fromEntries(CHAR_IDS.map((c) => [c, { enc: 0, gambit: 0, boss: 0, win: 0, runs: 0, special: 0, cosmetic: 'default', best: 0 }])), records: { best: 0, bestEnc: 0, longest: 0, history: [] }, daily: {}, settings: defaultSettings(), seen: {}, lastChar: 'survivor' };
}
export function defaultSettings() { return { hand: 'right', turn: 'snap', snap: 45, turnSpeed: 120, move: 1, vignette: .6, seated: false, height: 0, reach: 1, simple: false, music: .6, sfx: .9, quality: 'auto', subtitles: true, tether: false, holsterAssist: true, name: 'Survivor', vol: .9, mouse: 1, moveDir: 'head', markers: true }; }
// Repairs a loaded profile: fills missing fields, clamps types, drops junk. Never throws.
export function validateProfile(raw) {
  const p = newProfile(); if (!raw || typeof raw !== 'object') return p; const num = (v, d = 0) => (Number.isFinite(v) && v >= 0 ? v : d);
  for (const k in p.stats) { const v = raw.stats?.[k]; p.stats[k] = Array.isArray(p.stats[k]) ? (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' || typeof x === 'number'))] : []) : num(v); }
  for (const c of CHAR_IDS) { const r = raw.chars?.[c] || {}; for (const k in p.chars[c]) p.chars[c][k] = k === 'cosmetic' ? (COSMETICS[r[k]] ? r[k] : 'default') : num(r[k]); }
  p.records.best = num(raw.records?.best); p.records.bestEnc = num(raw.records?.bestEnc); p.records.longest = num(raw.records?.longest); p.records.history = Array.isArray(raw.records?.history) ? raw.records.history.slice(-25).filter((h) => h && typeof h === 'object') : [];
  if (raw.daily && typeof raw.daily === 'object') for (const [d, v] of Object.entries(raw.daily)) if (/^\d{4}-\d\d-\d\d$/.test(d) && v) p.daily[d] = { score: num(v.score), done: !!v.done, enc: num(v.enc), time: num(v.time), tries: num(v.tries) };
  const s = raw.settings || {}, d = p.settings; for (const k in d) if (typeof s[k] === typeof d[k]) d[k] = s[k]; p.seen = raw.seen && typeof raw.seen === 'object' ? raw.seen : {}; if (CHAR_IDS.includes(raw.lastChar)) p.lastChar = raw.lastChar; return p;
}
const statVal = (P, k) => (Array.isArray(P.stats[k]) ? P.stats[k].length : P.stats[k] || 0);
export const challengeDone = (P, id) => !!CHALLENGES[id] && statVal(P, CHALLENGES[id].stat) >= CHALLENGES[id].n;
export const challengeProg = (P, id) => [Math.min(statVal(P, CHALLENGES[id].stat), CHALLENGES[id].n), CHALLENGES[id].n];
export const unlocked = (P, key) => !key || challengeDone(P, key);
export const charUnlocked = (P, c) => !CHARACTERS[c].unlock || challengeDone(P, CHARACTERS[c].unlock.ch);
export function charTrack(P, c) { const s = P.chars[c], sp = CHAR_SPECIAL[c]; return [...CHAR_TRACK.map((t) => ({ ...t, have: Math.min(s[t.id], t.n) })), { id: 'special', name: sp[2], n: sp[1], have: Math.min(s.special, sp[1]), gives: 'Signature cosmetic badge' }]; }
export function charBonus(P, c) { const t = charTrack(P, c); return { insight: (t[0].have >= t[0].n ? 1 : 0) + (t[2].have >= t[2].n ? 1 : 0), parts: t[1].have >= t[1].n ? 8 : 0 }; }
export const availableMaps = (P) => ENCOUNTER_MAPS.filter((m) => m !== 'infested' || unlocked(P, 'map_infested'));
export const availableTypes = (P) => Object.keys(ENCOUNTERS).filter((t) => !ENCOUNTERS[t].story && unlocked(P, ENCOUNTERS[t].unlock));
export const availableBosses = (P) => Object.keys(BOSSES).filter((b) => unlocked(P, BOSSES[b].unlock) && (b !== 'rookery' || availableMaps(P).includes('infested')));
export const availableEquip = (P) => Object.keys(EQUIP).filter((e) => unlocked(P, EQUIP[e].unlock));
const RARE_MODS = ['volatile', 'hunterm', 'glass', 'thin', 'choir'];
export const availableMods = (P) => Object.keys(MODIFIERS).filter((m) => !RARE_MODS.includes(m) || unlocked(P, 'enc_40'));
export const today = (d = new Date()) => d.toISOString().slice(0, 10);

// Pick modifiers that never contradict each other (same tag) and never stack two harsh ones on a low tier.
export function pickMods(rng, pool, n, fac, tier) {
  const out = [], tags = new Set(); let harsh = 0;
  for (const id of rng.shuffle(pool)) { if (out.length >= n) break; const m = MODIFIERS[id]; if ((m.tag && tags.has(m.tag)) || (m.bloomOnly && fac !== 'bloom')) continue; if (m.good < 0 && harsh >= Math.max(1, tier - 2)) continue; out.push(id); if (m.tag) tags.add(m.tag); if (m.good < 0) harsh++; }
  return out;
}
export function encounterNode(rng, P, col, opts = {}) {
  const types = (opts.types || availableTypes(P)).filter((t) => t !== 'boss'), type = rng.pick(types), maps = opts.maps || availableMaps(P), mp = rng.pick(maps);
  const facs = ['bloom', 'bloom', 'tollmen', 'candlers', 'ledger'].filter((f) => !opts.fac || opts.fac === 'any' || f === opts.fac), likes = facs.filter((f) => f === 'bloom' || FACTIONS[f].likes.includes(mp)), fac = rng.pick(likes.length ? likes : facs);
  const tier = col + 1, mods = opts.forceMods ? [...opts.forceMods] : pickMods(rng, opts.mods || availableMods(P), tier < 2 ? rng.int(0, 1) : rng.int(1, Math.min(3, tier)), fac, tier);
  const fx = mods.reduce((a, m) => a * (MODIFIERS[m].fx.reward || 1), 1), danger = mods.reduce((a, m) => a - MODIFIERS[m].good, 0);
  const gam = rng.shuffle(Object.keys(GAMBITS).filter((g) => !GAMBITS[g].needs || ENCOUNTERS[type].companion || mods.includes('friend'))).slice(0, 3);
  const comp = ENCOUNTERS[type].companion || mods.includes('friend') ? rng.pick(Object.keys(COMPANIONS)) : null;
  return { id: `${col}-${rng.int(0, 1e6)}`, col, type, map: mp, fac, tier, mods, gambits: gam, companion: comp, danger, reward: { parts: Math.round((10 + tier * 6) * ENCOUNTERS[type].reward * fx * (1 + Math.max(0, danger) * .2)), insight: tier >= 4 ? 2 : 1, res: rng.pick(Object.keys(RES)) }, seed: rng.int(1, 2 ** 30) };
}
// Board: six columns of 2-3 encounters linked to neighbours, then the boss. Different every run.
export function makeBoard(rng, P, opts = {}) {
  const cols = []; const N = opts.length || 6;
  for (let c = 0; c < N; c++) { const n = c === 0 ? 3 : rng.int(2, 3), col = []; for (let i = 0; i < n; i++) col.push(encounterNode(rng, P, c, opts)); cols.push(col); }
  for (let c = 0; c < N - 1; c++) { const a = cols[c], b = cols[c + 1]; for (let i = 0; i < a.length; i++) { const k = Math.round(i * (b.length - 1) / Math.max(1, a.length - 1)); a[i].next = [k]; if (rng.chance(.55) && k + 1 < b.length) a[i].next.push(k + 1); else if (k > 0 && rng.chance(.3)) a[i].next.push(k - 1); } for (let j = 0; j < b.length; j++) if (!a.some((q) => q.next.includes(j))) a[Math.min(a.length - 1, j)].next.push(j); }
  if (!opts.types && !opts.maps && !opts.daily && !opts.custom && !opts.forceMods) Object.assign(cols[0][0], { type: 'errand', map: 'neighborhood', fac: 'bloom', mods: [], danger: 0, companion: null, reward: { ...cols[0][0].reward, parts: 16 } }); // every ordinary run can open with the hand-made street
  const bosses = opts.bosses || availableBosses(P), bid = opts.boss || rng.pick(bosses), B = BOSSES[bid];
  cols.push([{ id: 'boss', col: N, type: 'boss', boss: bid, map: B.map, fac: B.fac, tier: N + 1, mods: [], gambits: rng.shuffle(Object.keys(GAMBITS).filter((g) => !GAMBITS[g].needs && g !== 'visit')).slice(0, 3), reward: { parts: 60, insight: 3 }, seed: rng.int(1, 2 ** 30) }]); for (const n of cols[N - 1]) n.next = [0];
  return cols;
}
export function newRun(P, char, opts = {}) {
  const seed = opts.seed ?? (Date.now() ^ hash(char)) >>> 0, rng = new RNG(seed), bonus = charBonus(P, char), inv = newInventory(char), diff = opts.difficulty ?? 1;
  if (opts.startRes === 'plenty') for (const k in inv.res) inv.res[k] += 3; if (opts.startRes === 'none') for (const k in inv.res) inv.res[k] = 0;
  const run = { v: SAVE_VERSION, seed, char, nodes: [], insight: 1 + bonus.insight, parts: 10 + bonus.parts, inv, hp: null, difficulty: diff, board: makeBoard(rng, P, opts), at: null, done: [], score: 0, time: 0, started: Date.now(), daily: opts.daily || null, custom: opts.custom || null, opts: { ...opts, seed: undefined }, gambitsWon: 0, cosmetic: P.chars[char].cosmetic, freeUp: CHARACTERS[char].flag === 'freeUpgrade' ? 1 : 0, log: [] };
  return run;
}
export function selectable(run) { if (!run.at) return run.board[0].map((_, i) => i); const n = run.board[run.at.col][run.at.idx]; return n.next || []; }
export const nextCol = (run) => (run.at ? run.at.col + 1 : 0);

// Turns a chosen board node into a Sim config.
export function encounterConfig(run, P, idx, gambits = [], extra = {}) {
  const col = nextCol(run), node = run.board[col][idx], rng = new RNG(node.seed); let comp = node.companion; if (!comp && CHARACTERS[run.char].flag === 'alwaysCompanion' && node.type !== 'escort') comp = rng.pick(Object.keys(COMPANIONS));
  const ext = { mode: 'encounter', map: node.map, seed: node.seed, type: node.type, fac: node.fac, tier: node.tier, mods: node.mods, difficulty: run.difficulty, boss: node.boss, companion: comp, gambits, ...extra };
  return { cfg: ext, node };
}
export function scoreFor(node, res, run) { const d = DIFFICULTY[run.difficulty].reward; return Math.round((node.tier * 100 + (node.type === 'boss' ? 600 : 0) + Math.max(0, 240 - res.time) + res.gambits * 60 + res.kills * 5) * d); }
// Apply the outcome of an encounter. Returns a summary for the results panel.
export function finishEncounter(run, P, node, sim, player, gambits) {
  const win = !!sim.over?.win, st = player.st, out = { win, node, rewards: {}, gambits: [], time: Math.round(sim.time), kills: st.kills };
  P.stats.time += sim.time; P.stats.heals += st.heals; P.stats.res += st.res; P.stats.kills += st.kills; for (const d of sim.docsFound) if (!P.stats.docs.includes(d)) P.stats.docs.push(d);
  if (!win) { run.time += sim.time; return out; }
  const rewardMul = DIFFICULTY[run.difficulty].reward * player.stats.reward * sim.fx.reward; let parts = Math.round(node.reward.parts * rewardMul) + (st.parts || 0) + (player.flags.has('interest') ? 6 : 0), insight = node.reward.insight + (st.insight || 0);
  for (const g of gambits) { const G = GAMBITS[g], ok = G.end(st); out.gambits.push({ id: g, ok }); if (ok) { parts += G.reward.parts || 0; insight += G.reward.insight || 0; run.gambitsWon++; P.stats.gambits++; P.chars[run.char].gambit++; } }
  run.parts += parts; run.insight += insight; out.rewards = { parts, insight }; run.inv = player.inv; run.hp = Math.min(player.maxHp, player.hp + player.maxHp * .3); run.time += sim.time;
  run.at = { col: node.col, idx: run.board[node.col].indexOf(node) }; run.done.push({ type: node.type, map: node.map, boss: node.boss || null }); const sc = scoreFor(node, { time: sim.time, gambits: out.gambits.filter((g) => g.ok).length, kills: st.kills }, run); run.score += sc; out.score = sc;
  P.stats.enc++; P.chars[run.char].enc++; if (!P.stats.maps.includes(node.map)) P.stats.maps.push(node.map); P.stats[`enc_${node.type}`] = (P.stats[`enc_${node.type}`] || 0) + 1; if (node.type === CHAR_SPECIAL[run.char][0]) P.chars[run.char].special++;
  if (sim.npcs.some((n) => n.comp && n.cdef?.ability)) P.stats.compEnc++;
  if (node.type === 'boss') { P.stats.bosses++; P.chars[run.char].boss++; if (!P.stats.bossKinds.includes(node.boss)) P.stats.bossKinds.push(node.boss); }
  return out;
}
export function endRun(run, P, win) {
  P.stats.runs++; P.chars[run.char].runs++; if (win) { P.stats.wins++; P.chars[run.char].win++; if (run.difficulty >= 2) P.stats.winsHard++; }
  if (run.daily) { const d = P.daily[run.daily] || { score: 0, tries: 0, done: false, enc: 0, time: 0 }; d.tries++; if (run.score > d.score) Object.assign(d, { score: run.score, enc: run.done.length, time: Math.round(run.time) }); d.done ||= win; P.daily[run.daily] = d; P.stats.dailies = Object.keys(P.daily).length; }
  const rec = { date: today(), char: run.char, win, score: run.score, enc: run.done.length, time: Math.round(run.time), daily: run.daily, diff: run.difficulty }; P.records.history.push(rec); P.records.history = P.records.history.slice(-25);
  P.records.best = Math.max(P.records.best, run.score); P.records.bestEnc = Math.max(P.records.bestEnc, run.done.length); P.records.longest = Math.max(P.records.longest, Math.round(run.time)); P.chars[run.char].best = Math.max(P.chars[run.char].best, run.score); return rec;
}
// Hideout economy.
export function upgradeCost(run, P, eq, uid) { const u = EQUIP[eq].ups.find((q) => q.id === uid); const m = run.char && CHARACTERS[run.char]; let k = 1 + (m?.stats.upCost || 0); for (const n of run.nodes) { const [b, i] = n.split('.').map(Number); k += m.tree[b].nodes[i].m.upCost || 0; } return Math.max(5, Math.round(u.cost * Math.max(.3, k))); }
export function buyUpgrade(run, P, eq, uid) {
  const owned = run.inv.ups[eq] ||= []; if (owned.includes(uid) || !EQUIP[eq].ups.some((q) => q.id === uid)) return false; const free = run.freeUp > 0, c = upgradeCost(run, P, eq, uid); if (!free && run.parts < c) return false;
  if (free) run.freeUp--; else run.parts -= c; owned.push(uid); P.stats.upgrades++; if (EQUIP[eq].mag) run.inv.mags[eq] = Math.min(run.inv.mags[eq] || 0, 999); return true;
}
export const EQUIP_PRICE = { popper: 15, ratchet: 30, longwire: 35, scatterbox: 35, bulwark: 30, prybar: 10, bat: 12, shears: 15 };
export function buyEquip(run, P, eq) {
  if (!availableEquip(P).includes(eq)) return false; const slot = EQUIP[eq].slot; if (run.inv.equip[slot] === eq) return false; const c = EQUIP_PRICE[eq]; if (run.parts < c) return false;
  run.parts -= c; run.inv.equip[slot] = eq; if (EQUIP[eq].mag) run.inv.mags[eq] = Math.ceil(EQUIP[eq].mag / 2); run.inv.ups[eq] ||= []; return true;
}
export function buySkill(run, key) { const c = CHARACTERS[run.char], [b, n] = key.split('.').map(Number); if (!canBuyNode(run.char, run.nodes, key, run.insight)) return false; run.insight -= c.tree[b].nodes[n].cost; run.nodes.push(key); return true; }
export function tradeParts(run, res) { if (run.parts < 6 || !(res in RES)) return false; run.parts -= 6; run.inv.res[res] = (run.inv.res[res] || 0) + 2; return true; }
// The daily: everyone gets the same character, board and conditions.
export function dailyOptions(date = today()) { const r = new RNG('daily-' + date); return { seed: hash('daily-' + date), daily: date, char: r.pick(CHAR_IDS), difficulty: 1, forceMods: pickMods(r, Object.keys(MODIFIERS), 2, 'bloom', 3), types: Object.keys(ENCOUNTERS), maps: ENCOUNTER_MAPS, bosses: Object.keys(BOSSES) }; }
export function profileSummary(P) { return { runs: P.stats.runs, wins: P.stats.wins, enc: P.stats.enc, bosses: P.stats.bosses, time: P.stats.time, best: P.records.best, chars: CHAR_IDS.filter((c) => charUnlocked(P, c)).length, maps: P.stats.maps.length, kills: P.stats.kills }; }
export { BASE_EQUIP, MAP_INFO };
