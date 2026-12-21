// Objectives: every encounter type, boss fights, and the rules of the multiplayer modes.
import { C, FH } from '../world/map.js';
import { NPCS, BOSSES } from '../data/world.js';
import { EQUIP } from '../data/items.js';
import { randNear, setState, goTo } from './ai.js';
const hyp = Math.hypot;
const live = (s) => s.players.filter((p) => !p.dead);
const zonePos = (s, z) => { const q = s.map.pos(s.map.i(z.l, z.x, z.z)); return { x: q.x, y: q.y, z: q.z, name: z.name }; };
// Spread points across the map, far from the spawn and from each other.
function spreadPoints(s, n, from, minGap = 10) {
  const zs = s.rng.shuffle(s.map.zones.map((z) => zonePos(s, z))).filter((p) => hyp(p.x - from.x, p.z - from.z) > 14), out = [];
  for (const p of zs) { if (out.length >= n) break; if (out.every((q) => hyp(q.x - p.x, q.z - p.z) + Math.abs(q.y - p.y) * 3 > minGap)) out.push(p); }
  while (out.length < n) { const q = s.map.pos(s.randomNode()); out.push({ ...q, name: 'Marked spot' }); } return out;
}
const startPos = (s) => { const p = s.players[0]; return p ? { x: p.x, y: p.y, z: p.z } : s.map.pos(s.map.open[0]); };
function guards(s, at, budget, r = 7, o = {}) { for (const k of s.spend(budget, o)) { const q = randNear(s, at, r) || at; const n = s.spawnNpc(k, q, o); n.home = { ...q }; n.roam = r; n.state = 'patrol'; } }
function ambient(s, k = .45) { // roaming population spread around the map, away from the start
  for (const kind of s.spend(s.budget() * k)) { const q = s.spawnPoint(16, 80); const n = s.spawnNpc(kind, q); n.roam = 10; if (s.npcs.filter((x) => x.team !== 'p').length > s.npcCap) { s.npcs.pop(); s.queue.push({ k: kind, o: {} }); } }
  if (s.fx.feud) { const other = s.cfg.fac === 'bloom' ? 'tollmen' : 'bloom'; for (const kind of s.spend(s.budget() * .35, { fac: other })) s.queue.push({ k: kind, o: {} }); }
  if (s.fx.hunters) s.enqueue(s.spend(s.budget() * .3), { hunt: true, min: 20 });
}
function extractStep(s, o) {
  const e = s.map.extract ? zonePos(s, s.map.extract) : null; if (!e) return s.finish(true, 'done'); o.markers = [{ ...e, kind: 'extract', label: 'Way out' }];
  o.text = 'Reach the way out'; const alive = live(s).filter((p) => !p.down); if (alive.length && alive.every((p) => hyp(p.x - e.x, p.z - e.z) < 3.2 && Math.abs(p.y - e.y) < 1.5)) s.finish(true, 'extracted');
}
const base = (s, o) => ({ text: '', sub: '', markers: [], timer: null, phase: 0, update() {}, view() { return { text: this.text, sub: this.sub, markers: this.markers, timer: this.timer, prog: this.prog ?? null, boss: this.bossView?.() || null, score: this.scoreView?.() || null, zone: this.zone || null }; }, ...o });

const TYPES = {
  // Hand-made opener on Foxglove Row: find out where the key is, open the store (or go round by the alley), get home.
  errand(s) {
    const m = s.map, P = (x, z, l = 0) => ({ x: (x + .5) * C, y: l * FH, z: (z + .5) * C }), store = P(36, 14), front = P(36, 17), blue = P(7, 6, 1), door = m.doors.find((d) => d.locked), at = (k, q, o = {}) => { const n = s.spawnNpc(k, q, o); n.home = { ...q }; n.roam = o.roam ?? 4; n.state = 'patrol'; return n; };
    const note = s.addPickup('doc', 1, P(22, 5).x + .5, .02, P(22, 5).z, { sub: 12 }); s.addPickup('case', 1, store.x, .02, store.z, { label: 'Medicine case' }); s.addPickup('doc', 1, P(31, 18).x, .02, P(31, 18).z, { sub: 13 });
    s.hide(['key', 1], 999, (p) => p.l === 1 && p.cx >= 3 && p.cx <= 10 && p.cz >= 3 && p.cz <= 10); s.hide(['slugs', 3], 30); s.hide(['bandage', 1], 40, (p) => p.type === 'medcab'); s.addPickup('throw', 1, P(26, 17).x, .02, P(26, 17).z, { sub: 'bottle' }); s.addPickup('throw', 1, P(26, 18).x, .02, P(26, 18).z, { sub: 'brick' }); s.addPickup('slugs', 1, P(24, 7).x, .02, P(24, 7).z);
    at('sprinter', randNear(s, P(8, 8), 3) || P(8, 8), { roam: 3 }); at('echoer', randNear(s, P(31, 16), 2) || P(31, 16), { roam: 3 }); at('prowler', randNear(s, P(28, 10), 3) || P(28, 10), { roam: 8 }); at('sprinter', P(21, 24), { roam: 7 });
    const o = base(s, { got: false, read: false }); o.onCase = () => { o.got = true; s.emit('weather', { text: 'Glass breaks somewhere up the street.' }); const g = P(22, 36); for (const k of ['candler', 'toll_guard']) { const n = at(k, randNear(s, g, 4) || g, { fac: 'tollmen', roam: 7 }); n.team = n.team; } s.queue.push({ k: 'sprinter', o: { hunt: true, min: 16 } }, { k: 'sprinter', o: { hunt: true, min: 20 } }); return true; };
    o.update = () => { if (s.over) return; o.read ||= !s.pickups.includes(note); const p = s.players[0], key = (p?.inv.items.key || 0) > 0; if (o.got) { extractStep(s, o); o.text = 'Bring the medicine home'; o.sub = 'Someone else is on the street now'; return; }
      if (!door?.locked) { o.text = 'Take the medicine'; o.sub = 'Pharmacy store room'; o.markers = [{ ...store, kind: 'objective', label: 'Medicine' }]; } else if (key) { o.text = 'Unlock the pharmacy store'; o.sub = 'Or look for another way in'; o.markers = [{ ...front, kind: 'objective', label: 'Pharmacy' }]; }
      else if (o.read) { o.text = 'Find the key'; o.sub = 'Blue house, upstairs, in a drawer'; o.markers = [{ ...blue, kind: 'objective', label: 'Blue house' }]; } else { o.text = 'Get medicine from the pharmacy'; o.sub = 'Someone left a note on the road'; o.markers = [{ x: note.x, y: 0, z: note.z, kind: 'objective', label: 'Note' }, { ...front, kind: 'landmark', label: 'Pharmacy' }]; } };
    return o;
  },
  hideout: (s) => base(s, { text: 'The Lantern', sub: 'Safe. Prepare, then take an encounter from the board.' }),
  assault(s) {
    const o = base(s, { waves: 3, wave: 0, gap: 6 });
    o.update = (dt) => {
      if (s.over) return; if (o.gap > 0) { o.gap -= dt; o.text = o.wave ? `Wave ${o.wave} cleared` : 'Get ready'; o.sub = `Next wave in ${Math.ceil(o.gap)}s`; o.timer = o.gap;
        if (o.gap <= 0) { o.wave++; const kinds = s.spend(s.budget() * [.55, .8, 1.05][o.wave - 1]); s.enqueue(kinds, { hunt: true, min: 16, max: 40 }); if (o.wave === 3) { s.lightsOut = true; s.emit('weather', { text: 'The lights fail.' }); } if (o.wave === 2) { const q = s.map.pos(s.randomNode()); s.addPickup('bandage', 1, q.x, q.y + .02, q.z); s.addPickup('slugs', 6, q.x + .3, q.y + .02, q.z); o.markers = [{ x: q.x, y: q.y, z: q.z, kind: 'supply', label: 'Supply drop' }]; } } return; }
      o.timer = null; const left = s.enemiesLeft(); o.text = `Wave ${o.wave} of 3`; o.sub = `${left} remaining`; if (left === 0) { if (o.wave >= 3) s.finish(true, 'waves'); else o.gap = 14; } };
    return o;
  },
  capture(s) {
    const st = startPos(s), [box] = spreadPoints(s, 1, st, 0).sort((a, b) => hyp(b.x - st.x, b.z - st.z) - hyp(a.x - st.x, a.z - st.z)), d = s.addDev('strongbox', box.x, box.y, box.z, { use: { time: 6, label: 'Force open', noise: 9 }, label: 'Strongbox' });
    guards(s, box, s.budget() * .55, 6); ambient(s, .25); const o = base(s, { box: d, opened: false });
    o.onUse = (dev, p) => { if (dev !== d) return; d.used = true; o.opened = true; s.give(p, 'parts', 20); for (let i = 0; i < 3; i++) { const r = s.rollLoot('crate'); if (r) s.addPickup(r[0], r[1], d.x + (i - 1) * .3, d.y + .5, d.z); } s.sound(d.x, d.y + 1, d.z, 30, 'gun', p); s.enqueue(s.spend(s.budget() * .55), { hunt: true, min: 14 }); s.emit('weather', { text: 'That carried. They are coming.' }); };
    o.update = () => { if (s.over) return; if (!o.opened) { o.text = 'Find and force the strongbox'; o.sub = box.name; o.markers = [{ ...box, kind: 'objective', label: 'Strongbox' }]; if (s.cfg.visitZone) o.markers.push({ ...s.cfg.visitZone, kind: 'landmark', label: 'Landmark' }); return; } const left = s.enemiesLeft(); o.sub = `${left} responders, or leave`; if (left === 0) s.finish(true, 'cleared'); else extractStep(s, o); };
    return o;
  },
  holdout(s) {
    const st = startPos(s), [c] = spreadPoints(s, 1, st, 0), gens = []; for (let i = 0; i < 3; i++) { const q = randNear(s, c, 6, (q) => gens.every((g) => hyp(g.x - q.x, g.z - q.z) > 3)) || c; gens.push(s.addDev('generator', q.x, q.y, q.z, { hp: 100, maxHp: 100, use: { time: 3, label: 'Restart' }, used: true, label: 'Generator' })); }
    const o = base(s, { gens, total: 100 + s.tier * 12, t: 0, spawnT: 4, started: false, c });
    for (const n of s.npcs) if (n.comp) n.post = randNear(s, c, 3) || c;
    o.onUse = (d) => { if (gens.includes(d) && d.hp <= 0) { d.hp = 45; d.used = true; s.emit('weather', { text: 'Generator running.' }); } };
    o.stepDev = (d, dt) => { if (!gens.includes(d) || d.hp <= 0) return; for (const n of s.npcs) if (n.hp > 0 && n.team !== 'p' && hyp(n.x - d.x, n.z - d.z) < 1.6 + n.r && Math.abs(n.y - d.y) < 1.5 && !n.tgt) { d.hp -= 7 * dt; n.anim = 'strike'; if (d.hp <= 0) { d.hp = 0; d.used = false; s.emit('weather', { text: 'A generator has stopped. Restart it.' }); s.sound(d.x, d.y + 1, d.z, 14, 'bump', null); } } };
    o.update = (dt) => {
      if (s.over) return; const near = live(s).some((p) => hyp(p.x - c.x, p.z - c.z) < 12); if (!o.started) { o.text = 'Reach the generators'; o.sub = c.name; o.markers = [{ ...c, kind: 'objective', label: 'Holdout' }]; if (near) { o.started = true; s.emit('weather', { text: 'Hold this place.' }); } return; }
      o.t += dt; o.timer = Math.max(0, o.total - o.t); o.text = 'Keep the generators running'; const up = gens.filter((g) => g.hp > 0).length; o.sub = `${up}/3 running`; o.markers = gens.map((g) => ({ x: g.x, y: g.y, z: g.z, kind: g.hp > 0 ? 'defend' : 'repair', label: g.hp > 0 ? `${Math.round(g.hp)}%` : 'Restart' }));
      o.spawnT -= dt; if (o.spawnT <= 0 && s.queue.length < 4) { o.spawnT = Math.max(5, 13 - o.t / 20); for (const k of s.spend(s.budget() * .3)) s.queue.push({ k, o: { min: 16, max: 34, set: { goalFn: (sim, n) => { const g = sim.rng.pick(gens.filter((g) => g.hp > 0)) || gens[0]; return { x: g.x, y: g.y, z: g.z }; }, timer: 0, state: 'patrol', relentless: true } } }); }
      for (const n of s.npcs) if (n.goalFn && !n.tgt && n.state === 'idle') { n.timer = 0; } if (up === 0) s.finish(false, 'generators'); else if (o.t >= o.total) s.finish(true, 'held'); };
    return o;
  },
  hunted(s) {
    const o = base(s, { total: 110 + s.tier * 18, t: 0, spawnT: 6 }); ambient(s, .25);
    o.update = (dt) => { if (s.over) return; o.t += dt; o.timer = Math.max(0, o.total - o.t); o.text = 'Survive'; const k = o.t / o.total; o.sub = k < .33 ? 'They are searching' : k < .66 ? 'They are closing in' : 'They know where you are'; o.spawnT -= dt;
      if (o.spawnT <= 0) { o.spawnT = 16 - k * 9; s.enqueue(s.spend(s.budget() * (.22 + k * .3)), { hunt: true, min: 14, set: { relentless: k > .5 } }); } if (o.t >= o.total) s.finish(true, 'survived'); };
    return o;
  },
  scavenge(s) {
    const st = startPos(s), pts = spreadPoints(s, 4, st), need = 3; pts.forEach((p) => { s.addPickup('case', 1, p.x, p.y + .02, p.z); guards(s, p, s.budget() * .14, 5); }); ambient(s, .2);
    const o = base(s, { got: 0, need, pts }); o.onCase = () => { o.got++; s.emit('weather', { text: `Case ${o.got} of ${need}` }); if (o.got === need) s.enqueue(s.spend(s.budget() * .35), { hunt: true, min: 18 }); return true; };
    o.update = () => { if (s.over) return; if (o.got < need) { o.text = 'Recover the marked cases'; o.sub = `${o.got}/${need} (4 hidden)`; o.markers = s.pickups.filter((q) => q.kind === 'case').map((q) => ({ x: q.x, y: q.y, z: q.z, kind: 'objective', label: 'Case' })); } else extractStep(s, o); };
    return o;
  },
  blackout(s) {
    s.lightsOut = true; const st = startPos(s), pts = spreadPoints(s, 3, st, 12), br = pts.map((p) => s.addDev('breaker', p.x, p.y, p.z, { use: { time: 4, label: 'Restart breaker', noise: 7 }, label: 'Breaker' })); ambient(s, .55);
    const o = base(s, { br }); o.onUse = (d, p) => { if (!br.includes(d)) return; d.used = true; s.sound(d.x, d.y + 1, d.z, 22, 'gun', p); s.enqueue(s.spend(s.budget() * .15), { hunt: true, min: 12 }); if (br.every((b) => b.used)) { s.lightsOut = false; s.emit('weather', { text: 'Power restored.' }); } };
    o.update = () => { if (s.over) return; const n = br.filter((b) => b.used).length; if (n < 3) { o.text = 'Restart the breakers'; o.sub = `${n}/3 restarted`; o.markers = br.filter((b) => !b.used).map((b) => ({ x: b.x, y: b.y, z: b.z, kind: 'objective', label: 'Breaker' })); } else extractStep(s, o); };
    return o;
  },
  escort(s) {
    const p = s.players[0], m = s.map, ex = m.extract ? zonePos(s, m.extract) : zonePos(s, m.zones[0]), n = s.spawnNpc('rival', { x: p.x + .6, y: p.y, z: p.z - .6 }, { team: 'p', name: 'Bettany' }); Object.assign(n, { comp: 'escort', cdef: { name: 'Bettany', keep: 3, dmg: 4, ability: 'none', lines: { start: 'I\'m slow. Please don\'t leave me.', down: 'I can\'t get up!', spot: 'There! There!' } }, hp: 140, maxHp: 140, dmgMul: .6, abilT: 99, fac: 'friend', skin: 0xb07a58, coat: 0x8a6d4a, hue: 0xc0a050 });
    ambient(s, .5); const o = base(s, { n, ambush: [.33, .66], companionVital: true }); o.onCompanionDown = (c) => { if (c === n) o.downT = 0; };
    o.update = (dt) => { if (s.over) return; if (n.downed) { o.downT = (o.downT || 0) + dt; o.text = 'Get Bettany up'; o.sub = `${Math.ceil(25 - o.downT)}s`; o.markers = [{ x: n.x, y: n.y, z: n.z, kind: 'repair', label: 'Bettany' }]; if (o.downT > 25) s.finish(false, 'escort'); return; }
      const d0 = hyp(p.x - ex.x, p.z - ex.z) || 1, d = hyp(n.x - ex.x, n.z - ex.z), k = 1 - d / Math.max(d0, d + 1); if (o.ambush.length && k > o.ambush[0]) { o.ambush.shift(); s.enqueue(s.spend(s.budget() * .3), { hunt: true, min: 12 }); }
      o.text = 'See Bettany to the way out'; o.sub = `${Math.round(d)}m to go`; o.markers = [{ ...ex, kind: 'extract', label: 'Way out' }]; if (d < 3 && Math.abs(n.y - ex.y) < 1.5) s.finish(true, 'escorted'); };
    return o;
  },
  silence(s) {
    const st = startPos(s), pts = spreadPoints(s, 4, st, 10), posts = pts.map((p) => s.addDev('post_listen', p.x, p.y, p.z, { use: { time: 4, label: 'Read the post' }, label: 'Listening post' })); ambient(s, .5);
    const o = base(s, { posts, alarms: 0, alarmT: 0 }); o.onUse = (d) => { if (posts.includes(d)) d.used = true; };
    o.onAlert = (n, t) => { if (n.team === 'p' || !t?.isPlayer || s.time < o.alarmT) return; o.alarmT = s.time + 25; o.alarms++; s.enqueue(s.spend(s.budget() * .3), { hunt: true, min: 14 }); s.emit('weather', { text: 'Alarm raised. A pack is coming.' }); };
    o.update = () => { if (s.over) return; const n = posts.filter((p) => p.used).length; if (n < 4) { o.text = 'Read the listening posts quietly'; o.sub = `${n}/4 read, alarms ${o.alarms}`; o.markers = posts.filter((p) => !p.used).map((p) => ({ x: p.x, y: p.y, z: p.z, kind: 'objective', label: 'Post' })); } else extractStep(s, o); };
    return o;
  },
  boss(s) { return bossObjective(s); },
  pvp: (s) => versus(s), br: (s) => royale(s),
};
export function makeObjective(s) { const t = s.mode === 'hideout' ? 'hideout' : s.mode === 'pvp' ? 'pvp' : s.mode === 'br' ? 'br' : s.cfg.type || 'assault'; const o = (TYPES[t] || TYPES.assault)(s); const u = o.update; o.update = (dt) => { u(dt); common(s, o); }; return o; }
function common(s, o) {
  if (s.over || s.mode === 'hideout' || s.mode === 'pvp' || s.mode === 'br') return; const alive = live(s); if (s.players.length && !alive.length) s.finish(false, 'fell');
  if (s.cfg.visitZone) for (const p of s.players) if (!p.st.visited && hyp(p.x - s.cfg.visitZone.x, p.z - s.cfg.visitZone.z) < 4 && Math.abs(p.y - s.cfg.visitZone.y) < 2) { p.st.visited = true; s.emit('weather', { text: 'Landmark reached.' }); }
}

// ---------- bosses ----------
function bossObjective(s) {
  const id = s.cfg.boss || 'carillon', B = BOSSES[id], st = startPos(s), far = spreadPoints(s, 4, st, 8).sort((a, b) => hyp(b.x - st.x, b.z - st.z) - hyp(a.x - st.x, a.z - st.z));
  const arena = far[0], o = base(s, { id, bosses: [], phase: 1, devs: [], intro: false }); const hpMul = 1 + .55 * (s.players.length - 1);
  const devLabel = { resonator: 'Trip resonator', floodlight: 'Kill floodlights', extractor: 'Start extractor fan', siren: 'Sound siren' }[B.device];
  for (let i = 0; i < 4; i++) { const q = randNear(s, arena, 11, (q) => o.devs.every((d) => hyp(d.x - q.x, d.z - q.z) > 5)) || far[i % far.length]; o.devs.push(s.addDev(B.device, q.x, q.y, q.z, { use: { time: 1.2, label: devLabel }, label: devLabel })); }
  const mk = (kind, at, set = {}) => { const n = s.spawnNpc(kind, at, { hpMul, set }); n.home = { ...arena }; n.roam = 9; n.relentless = true; o.bosses.push(n); return n; };
  if (id === 'twins') { mk('twin', randNear(s, arena, 4) || arena, { name: 'Pale Twin (elder)' }); mk('twin', randNear(s, arena, 4) || arena, { name: 'Pale Twin (younger)', variant: 1 }); } else mk(NPCS[id] ? id : 'carillon', arena);
  ambient(s, .2); const lead = o.bosses[0], tot = () => o.bosses.reduce((a, b) => a + Math.max(0, b.hp), 0), max = o.bosses.reduce((a, b) => a + b.maxHp, 0);
  o.onUse = (d, p) => {
    if (!o.devs.includes(d)) return; d.cool = 22; d.used = false; s.devVer++; s.emit('device', { type: d.type, x: d.x, y: d.y + 1, z: d.z });
    if (d.type === 'resonator') { s.sound(d.x, d.y + 1, d.z, 45, 'resonator', p); d.ringAt = s.time + 3; }
    if (d.type === 'floodlight') { for (const b of o.bosses) if (b.hp > 0) { b.blind = 8; b.shieldFront = .8; b.tgt = null; setState(b, 'searching'); } s.lightsOut = true; setTimeout0(s, 8, () => { s.lightsOut = !!s.fx.dark; }); }
    if (d.type === 'extractor') { d.fan = 10; }
    if (d.type === 'siren') { s.sound(d.x, d.y + 1, d.z, 40, 'siren', p); for (const b of o.bosses) if (b.hp > 0 && hyp(b.x - d.x, b.z - d.z) < 9) s.stun(b, 3, true); }
  };
  o.stepDev = (d, dt) => {
    if (d.ringAt && s.time >= d.ringAt) { d.ringAt = 0; s.emit('ring', { x: d.x, y: d.y + 1, z: d.z }); for (const b of o.bosses) if (b.hp > 0 && hyp(b.x - d.x, b.z - d.z) < 7) { b.exposed = 9; s.stun(b, 3, true); s.emit('weather', { text: 'Its plates are cracked open!' }); } }
    if (d.fan > 0) { d.fan -= dt; d.on = true; for (const c of s.devs) if ((c.type === 'cloud') && hyp(c.x - d.x, c.z - d.z) < 9) c.life = 0; for (const b of o.bosses) if (b.hp > 0 && hyp(b.x - d.x, b.z - d.z) < 8 && !(b.exposed > 0)) { b.exposed = 10; s.emit('weather', { text: 'The crust is torn away!' }); } } else if (d.type === 'extractor') d.on = false;
  };
  o.onKill = (n) => {
    if (id === 'twins' && o.bosses.includes(n)) { const other = o.bosses.find((b) => b !== n); if (other.hp > 0 || other.feign) { n.hp = 0; n.feign = 12; n.state = 'defeated'; n.anim = 'dead'; s.emit('weather', { text: 'The other twin howls. Finish it, fast.' }); other.rage = true; } }
  };
  lead.script = null; for (const b of o.bosses) b.script = (sim, n, dt) => {
    if (id === 'carillon') { n.armor = n.exposed > 0 ? 1.3 : .2; if (o.phase >= 2) n.chimeHurt = 8; }
    if (id === 'tollkeeper') { if (!(n.blind > 0)) n.shieldFront = o.phase >= 3 ? 1 : .06; if (o.phase >= 3) n.rage = true; }
    if (id === 'rookery') { n.armor = n.exposed > 0 ? 1.3 : .25; if (o.phase >= 3 && n.state === 'pursuing' && n.cd <= 0 && !n.atk && sim.time > (n.poundT || 0)) { const t = sim.byId.get(n.tgt); if (t && hyp(t.x - n.x, t.z - n.z) < 4.5) { n.pound = true; n.poundT = sim.time + 6; n.atk = 1.1; sim.emit('windup', { id: n.id, kind: n.kind, x: n.x, y: n.y + 2, z: n.z }); return true; } } }
    return false;
  };
  o.update = (dt) => {
    if (s.over) return; if (!o.intro && live(s).some((p) => hyp(p.x - arena.x, p.z - arena.z) < 22)) { o.intro = true; s.emit('bossintro', { name: B.name, line: B.intro, hint: B.hint }); for (const b of o.bosses) { b.sus = .9; b.last = startPos(s); setState(b, 'investigating'); } }
    for (const b of o.bosses) if (b.feign > 0) { b.feign -= dt; if (b.feign <= 0) { const other = o.bosses.find((q) => q !== b); if (other.hp > 0) { b.hp = b.maxHp * .5; b.feign = 0; setState(b, 'searching'); b.anim = 'idle'; s.emit('weather', { text: 'The twin rises again.' }); } } }
    const k = tot() / max, ph = k < .34 ? 3 : k < .67 ? 2 : 1; if (ph > o.phase) { o.phase = ph; s.emit('phase', { n: ph, name: B.name }); const add = { carillon: ['sprinter', 'sprinter', 'echoer'], tollkeeper: ['toll_guard', 'toll_guard', 'toll_brute'], rookery: ['burster', 'burster', 'sprinter'], twins: ['prowler', 'prowler'] }[id]; s.enqueue(ph === 2 ? add : add.concat(add.slice(0, 1)), { hunt: true, min: 10, max: 26, fac: B.fac }); for (const b of o.bosses) { b.def = { ...b.def, speed: b.def.speed * 1.12, cd: b.def.cd * .85 }; } }
    if (o.bosses.every((b) => b.hp <= 0 && !(b.feign > 0))) s.finish(true, 'boss');
    o.text = B.name; o.sub = o.intro ? B.hint : 'Find it.'; o.markers = o.intro ? o.devs.map((d) => ({ x: d.x, y: d.y, z: d.z, kind: d.cool > 0 ? 'cooldown' : 'device', label: d.cool > 0 ? `${Math.ceil(d.cool)}s` : d.label })) : [{ ...arena, kind: 'objective', label: '?' }];
  };
  o.bossView = () => ({ name: B.name, hp: tot() / max, phase: o.phase, exposed: o.bosses.some((b) => b.exposed > 0) }); return o;
}
function setTimeout0(s, t, fn) { s.later(t, fn); }

// ---------- versus modes (players + bots) ----------
const BOT_NAMES = ['Ruark', 'Tamsin', 'Okoro', 'Lisbet', 'Hale', 'Marisol', 'Dov', 'Petra', 'Ianto', 'Sunniva', 'Cato', 'Yusra', 'Fenn', 'Agathe', 'Bodhi'];
function addBot(s, i, team, at) { const n = s.spawnNpc('rival', at, { team, name: BOT_NAMES[i % BOT_NAMES.length], fac: 'rival' }); Object.assign(n, { bot: true, score: 0, kills: 0, deaths: 0, roam: 30, coat: [0x5a4a3a, 0x3a4a5a, 0x4a5a3a, 0x5a3a4a][i % 4], hue: [0xb07040, 0x4070b0, 0x70b040, 0xb04070][i % 4] }); return n; }
function startAt(s, i) { const st = s.map.starts[i % s.map.starts.length]; const q = s.map.pos(s.map.i(s.map.ground, st[0], st[1])); return randNear(s, q, 3) || q; }
function respawnPlayer(s, p) { const q = s.spawnPoint(14, 60); p.x = q.x; p.y = q.y; p.z = q.z; p.hp = p.maxHp; p.dead = false; p.down = false; p.respawn = 0; s.emit('respawn', { p: p.id, x: p.x, y: p.y, z: p.z }); }
function versus(s) {
  const sub = s.cfg.sub || 'ffa', o = base(s, { sub, t: 0, total: s.cfg.time || (sub === 'survival' ? 360 : 300), goal: sub === 'ffa' ? 12 : sub === 'scavenger' ? 8 : 9999 });
  s.players.forEach((p, i) => { p.team = p.id; const q = startAt(s, i); p.x = q.x; p.y = q.y; p.z = q.z; p.inv.equip.hip = 'popper'; p.inv.equip.back = s.rng.pick(['longwire', 'scatterbox']); p.inv.mags.popper = 9; p.inv.mags[p.inv.equip.back] = EQUIP[p.inv.equip.back].mag; p.inv.ammo.slugs = 27; p.inv.ammo.bolts = 6; p.inv.ammo.scatter = 8; p.inv.items.bandage = 2; });
  const bots = Math.max(0, (s.cfg.size || 6) - s.players.length); for (let i = 0; i < bots; i++) { const b = addBot(s, i, 'bot' + i, startAt(s, s.players.length + i)); b.goalFn = botGoal; }
  if (sub === 'pressure') s.cfg.fac = 'bloom';
  const all = () => [...s.players, ...s.npcs.filter((n) => n.bot)];
  o.onKill = (n, src) => { if (n.bot) { n.deaths++; if (src) credit(src, 1); if (sub !== 'survival') respawnBot(s, n); } else if (n.fac === 'bloom' && src && sub === 'pressure') credit(src, .5); };
  const credit = (src, k) => { if (src.isPlayer || src.bot) { src.score = (src.score || 0) + k; if (!src.isPlayer) src.kills++; } };
  o.onPlayerDown = (p, src) => { if (src) credit(src, 1); if (sub === 'pressure') p.score -= 1; if (sub !== 'survival') { p.dead = false; p.respawn = 4; p.hp = 0; } };
  o.onRespawn = (p) => respawnPlayer(s, p);
  o.onCase = (p) => { p.score += 1; return true; };
  o.update = (dt) => {
    if (s.over) return; o.t += dt; o.timer = Math.max(0, o.total - o.t);
    if (sub === 'scavenger' && s.pickups.filter((q) => q.kind === 'case').length < 3) { const q = s.map.pos(s.randomNode()); s.addPickup('case', 1, q.x, q.y + .02, q.z); }
    if (sub === 'pressure') { o.wt = (o.wt ?? 8) - dt; if (o.wt <= 0) { o.wt = Math.max(8, 22 - o.t / 20); s.enqueue(s.spend(3 + o.t / 25, { fac: 'bloom' }), { hunt: true, min: 10, fac: 'bloom' }); } }
    for (const b of s.npcs) if (b.bot && b.state === 'patrol' && sub === 'scavenger') { const c = s.pickups.find((q) => q.kind === 'case' && hyp(q.x - b.x, q.z - b.z) < 1.4); if (c) { s.removePickup(c); b.score++; } }
    const ents = all(), best = ents.reduce((a, b) => ((b.score || 0) > (a?.score || 0) ? b : a), null), aliveN = ents.filter((e) => (e.isPlayer ? !e.dead : e.hp > 0)).length;
    o.text = { ffa: 'Free for all', survival: 'Survival: last one standing', scavenger: 'Scavenger: carry cases', pressure: 'Infected pressure' }[sub]; o.sub = sub === 'survival' ? `${aliveN} left` : `Leader: ${best?.name || '-'} (${Math.floor(best?.score || 0)})`;
    o.markers = sub === 'scavenger' ? s.pickups.filter((q) => q.kind === 'case').map((q) => ({ x: q.x, y: q.y, z: q.z, kind: 'objective', label: 'Case' })) : [];
    const over = (best && best.score >= o.goal) || o.timer <= 0 || (sub === 'survival' && aliveN <= 1) || !s.players.some((p) => !p.left); if (over) { const w = sub === 'survival' ? ents.find((e) => (e.isPlayer ? !e.dead : e.hp > 0)) : best; o.winner = w?.name; s.finish(!!w?.isPlayer, w ? `${w.name} wins` : 'draw'); } };
  o.scoreView = () => all().map((e) => ({ name: e.name, score: Math.floor(e.score || 0), kills: e.kills || 0, deaths: e.deaths || 0, me: e.isPlayer ? e.id : null, alive: e.isPlayer ? !e.dead : e.hp > 0 })).sort((a, b) => b.score - a.score);
  return o;
}
function respawnBot(s, n) { setTimeout0(s, 4, () => { if (s.over) return; const q = s.spawnPoint(14, 60); Object.assign(n, { x: q.x, y: q.y, z: q.z, hp: n.maxHp, state: 'idle', tgt: null, anim: 'idle', deadT: 0, sus: 0, path: null }); if (!s.npcs.includes(n)) { s.npcs.push(n); s.byId.set(n.id, n); } }); n.keepCorpse = true; }
function botGoal(s, n) { // bots move between loot, objectives and the safe zone
  const z = s.obj?.zone; if (z && hyp(n.x - z.x, n.z - z.z) > z.r * .8) return randNear(s, { x: z.x, y: s.map.ground * FH, z: z.z }, z.r * .5) || { x: z.x, y: 0, z: z.z };
  const c = s.pickups.filter((q) => q.kind === 'case' || q.kind === 'equip').sort((a, b) => hyp(a.x - n.x, a.z - n.z) - hyp(b.x - n.x, b.z - n.z))[0]; if (c && s.rng.chance(.7)) return { x: c.x, y: c.y, z: c.z };
  const p = s.rng.pick(s.map.props.filter((q) => q.loot && !s.containers.get(q.id)?.searched)); if (p) { n.onArrive = (sim, b) => { const k = sim.containers.get(p.id); if (k && !k.searched && hyp(p.x - b.x, p.z - b.z) < 2.2) { k.searched = true; b.dmgMul = Math.min(1.6, (b.dmgMul || 1) + .08); } }; return { x: p.x, y: p.y, z: p.z }; }
  return randNear(s, n, 20) || n.home;
}
function royale(s) {
  const squads = s.cfg.squads ? 2 : 1, size = s.cfg.size || 12, o = base(s, { t: 0, zone: { x: s.map.w * C / 2, z: s.map.d * C / 2, r: s.map.w * C * .75 }, final: { r: 9 }, alive: 0 });
  o.zone.tx = o.zone.x + s.rng.range(-20, 20); o.zone.tz = o.zone.z + s.rng.range(-20, 20); o.zone.r0 = o.zone.r; const teamOf = (i) => squads > 1 ? 'sq' + Math.floor(i / squads) : 'solo' + i;
  s.players.forEach((p, i) => { p.team = teamOf(i); const q = startAt(s, i * 2); p.x = q.x; p.y = q.y; p.z = q.z; p.inv.equip.back = p.inv.equip.hip = null; p.inv.mags = {}; p.inv.ammo.slugs = 0; });
  for (let i = s.players.length; i < size; i++) { const b = addBot(s, i, teamOf(i), startAt(s, i * 2)); b.goalFn = botGoal; b.hp = b.maxHp = 100; b.roam = 25; }
  const gear = ['popper', 'popper', 'longwire', 'scatterbox', 'ratchet', 'bulwark', 'bat', 'shears']; for (let i = 0; i < 36; i++) { const q = s.map.pos(s.randomNode((a) => s.map.indoor[a])), g = s.rng.pick(gear); s.addPickup('equip', 1, q.x, q.y + .02, q.z, { sub: g, mag: EQUIP[g].mag ? Math.ceil(EQUIP[g].mag * .6) : 0 }); }
  for (const k of s.spend(26, { fac: 'bloom', tier: 3 })) { const q = s.spawnPoint(25, 200); const n = s.spawnNpc(k, q); n.roam = 12; }
  o.onKill = (n, src) => { if (src?.isPlayer && n.bot) src.score++; };
  o.onPlayerDown = (p, src) => { if (src?.bot) src.kills++; };
  o.update = (dt) => {
    if (s.over) return; o.t += dt; const z = o.zone, k = Math.min(1, Math.max(0, (o.t - 30) / 330)); z.r = z.r0 + (o.final.r - z.r0) * k; z.x += (z.tx - z.x) * Math.min(1, dt * k * .05); z.z += (z.tz - z.z) * Math.min(1, dt * k * .05); o.timer = Math.max(0, 360 - o.t);
    o.zt = (o.zt || 0) - dt; if (o.zt <= 0) { o.zt = 1; const dmg = 2 + k * 10; for (const p of s.players) if (!p.dead && !p.down && hyp(p.x - z.x, p.z - z.z) > z.r) s.hurt(p, dmg, { type: 'hazard' }); for (const n of s.npcs) if (n.hp > 0 && hyp(n.x - z.x, n.z - z.z) > z.r) { s.hurt(n, dmg, { type: 'hazard' }); if (n.bot && n.state !== 'patrol' && !n.tgt) { n.state = 'idle'; n.timer = 0; } } }
    if (o.t > 60 && (o.it = (o.it || 0) - dt) <= 0) { o.it = 30; s.enqueue(s.spend(4 + k * 8, { fac: 'bloom', tier: 3 }), { hunt: true, min: 14, fac: 'bloom' }); s.emit('weather', { text: 'The bloom stirs. More are coming.' }); }
    const teams = new Set(); for (const p of s.players) if (!p.dead) teams.add(p.team); for (const n of s.npcs) if (n.bot && n.hp > 0) teams.add(n.team); o.alive = s.players.filter((p) => !p.dead).length + s.npcs.filter((n) => n.bot && n.hp > 0).length;
    o.text = 'Battle royale'; o.sub = `${o.alive} alive, zone ${Math.round(z.r)}m`; o.markers = [{ x: z.tx, y: 0, z: z.tz, kind: 'zone', label: 'Final circle' }];
    if (teams.size <= 1) { const w = [...teams][0]; const me = s.players.find((p) => p.team === w); s.finish(!!me, me ? `${me.name}'s team survives` : 'A rival survives'); } else if (!s.players.some((p) => !p.dead)) s.finish(false, 'eliminated'); };
  o.scoreView = () => [...s.players.map((p) => ({ name: p.name, score: p.score, kills: p.kills, alive: !p.dead, me: p.id })), ...s.npcs.filter((n) => n.bot).map((n) => ({ name: n.name, score: n.kills || 0, kills: n.kills || 0, alive: n.hp > 0 }))].sort((a, b) => b.alive - a.alive || b.score - a.score);
  return o;
}
export { goTo };
