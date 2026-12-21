// NPC brains: perception, memory, the ten behaviour states, archetype quirks, human tactics and companions.
import { FACTIONS } from '../data/world.js';
const hyp = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAU = Math.PI * 2;
const BARKS = {
  tollmen: { spot: ['You on the road! Stop there.', 'That one hasn\'t paid.', 'Plate up, forward.'], lost: ['They\'ll come back. Everyone uses the road.', 'Check the doors.'], hear: ['Something moved.', 'Who walks there?'] },
  candlers: { spot: ['Light! Light over here!', 'Run, then. Run.', 'It has a warm face.'], lost: ['Snuff the lamps. Listen.', 'It\'s only hiding.'], hear: ['Did the house speak?', 'Shh, shh.'] },
  ledger: { spot: ['Contact. Write it down.', 'Unregistered, my front.', 'Two on me, one wide.'], lost: ['Lost visual. Sweep in pairs.', 'Mark last position.'], hear: ['Noise. Checking.', 'That\'s not on the schedule.'] }, rival: { spot: ['Found one.', 'You picked the wrong street.'], lost: ['Where\'d they go?'], hear: ['Hello?'] },
};
const bark = (sim, n, k) => { const b = BARKS[n.fac]?.[k]; if (b && sim.time > (n.barkT || 0)) { n.barkT = sim.time + 6; sim.emit('bark', { id: n.id, text: sim.rng.pick(b), who: FACTIONS[n.fac].short }); } };
const CALLS = { flank: ['Going round.', 'Keep them busy, I\'ll go wide.', 'Side door. Cover me.'], hurt: ['I\'m hit, falling back.', 'Need a second.'], reload: ['Loading.', 'Empty, cover me.'] };
function callOut(sim, n, k) { if (sim.time > (n.callT || 0) && FACTIONS[n.fac]) { n.callT = sim.time + 9; sim.emit('bark', { id: n.id, text: sim.rng.pick(CALLS[k]), who: FACTIONS[n.fac].short }); } }
const set = (n, s) => { if (n.state !== s) { n.state = s; n.sT = 0; n.path = null; n.arrived = false; } };
const eye = (a) => a.isPlayer ? { x: a.hx, y: a.hy, z: a.hz } : { x: a.x, y: a.y + a.h * .88, z: a.z };
const chest = (a) => ({ x: a.x, y: a.y + (a.isPlayer ? Math.max(.4, (a.hy - a.y) * .6) : a.h * .6), z: a.z });
export const canSee = (sim, n, t) => sim.map.los(eye(n), eye(t)) || sim.map.los(eye(n), chest(t));

export function acquire(sim, n, t, hurt) {
  if (n.hp <= 0 || n.comp) { if (n.comp) n.tgt = t.id; return; } const fresh = !n.tgt; n.tgt = t.id; n.sus = 1; n.last = { x: t.x, y: t.y, z: t.z, t: sim.time }; n.seenT = sim.time;
  if (n.state !== 'stunned' && n.state !== 'recovering' && n.state !== 'engaging') set(n, 'pursuing');
  if (fresh) { // call out to nearby allies: they learn a position, not a lock
    n.commitT = sim.time + sim.rng.range(5, 11); sim.emit('alert', { id: n.id, kind: n.kind, x: n.x, y: n.y + n.h * .8, z: n.z }); bark(sim, n, 'spot'); sim.obj?.onAlert?.(n, t); const r = n.fac === 'bloom' ? 9 : FACTIONS[n.fac]?.callout || 10; sim.sound(n.x, n.y + 1.5, n.z, r, 'shout', n);
  } if (hurt) n.hurtT = sim.time;
}
export function hearSound(sim, n, pos, k, type, src, friend) {
  if (n.state === 'stunned' || n.state === 'defeated' || n.comp || n.thrall) return; if (friend) { const t = src?.last; if (t && !n.tgt) { n.last = { x: t.x + sim.rng.range(-2, 2), y: t.y, z: t.z + sim.rng.range(-2, 2), t: sim.time }; n.sus = Math.max(n.sus, .7); set(n, 'investigating'); } return; }
  if (src?.eff?.hush > 0 && n.fac === 'bloom' && (type === 'step' || type === 'rustle' || type === 'door')) return; const lure = type === 'throw' || type === 'chirper' || type === 'glass' || type === 'resonator' || type === 'siren';
  if (n.tgt) { // already fighting: only blind hunters are pulled off by a lure
    if (n.def.chime && lure && n.state !== 'engaging') { n.tgt = null; n.sus = .9; } else { if (n.def.chime && src && src.id === n.tgt) n.last = { x: pos.x, y: pos.y, z: pos.z, t: sim.time }; return; } }
  const loud = type === 'gun' || type === 'howl' || type === 'burst' || type === 'flash', gain = loud ? .8 : lure ? .55 + k * .3 : type === 'step' ? k * (n.def.chime ? 1.1 : .5) : .25 + k * .5; n.sus = Math.min(.99, n.sus + gain); const e = (1 - k) * (loud ? 4 : 1.5);
  n.last = { x: pos.x + sim.rng.range(-e, e), y: pos.y, z: pos.z + sim.rng.range(-e, e), t: sim.time }; n.look = Math.atan2(pos.x - n.x, pos.z - n.z);
  if (lure && src?.isPlayer && !n.lured) { n.lured = true; src.st.distracted++; } if (n.def.chime && type === 'step' && n.sus > .85 && k > .35 && src) return acquire(sim, n, src);
  if (n.sus > .42) { if (n.state !== 'investigating') bark(sim, n, 'hear'); set(n, 'investigating'); n.path = null; } else if (n.state === 'idle' || n.state === 'patrol') set(n, 'suspicious');
}
function visibility(sim, t) { if (!t.isPlayer) return 1; const n = sim.map.node(t.x, t.y, t.z), dark = sim.lightsOut || (n >= 0 && sim.map.indoor[n] && !t.light) ? .8 : 1; return (t.crouch ? .62 : 1) * (t.spd > 3 ? 1.2 : t.spd < .3 ? .88 : 1) * (t.light ? (sim.lightsOut ? 1.5 : 1.2) : 1) * t.stats.stealth * dark; }
function perceive(sim, n, dt) {
  const d = n.def; let best = null, bg = 0; if (n.blind > 0) return null;
  for (const t of sim.hostilesOf(n.team)) {
    if (n.fac === 'bloom' && t.eff?.hush > 0 && n.tgt !== t.id) continue; const dx = t.x - n.x, dz = t.z - n.z, dy = t.y - n.y, dist = hyp(dx, dy, dz), range = Math.max(1.7, d.sight * sim.fx.sight * visibility(sim, t) * (n.sus > .5 ? 1.2 : 1)); if (dist > range) continue;
    const a = Math.abs(((Math.atan2(dx, dz) - n.yaw + Math.PI * 3) % TAU) - Math.PI), half = (d.fov * (n.tgt ? 1.35 : 1)) * Math.PI / 360; if (a > half && dist > 1.5) continue; if (!canSee(sim, n, t)) continue;
    const g = (dist < 2.2 ? 6 : .35 + 2.6 * (1 - dist / range)) * (a < half * .4 ? 1.3 : 1) * (n.tgt === t.id ? 3 : 1); if (g > bg) { bg = g; best = t; }
  }
  if (best) { n.sus = Math.min(1, n.sus + bg * dt * (.7 + sim.tier * .06)); if (n.sus >= 1 || n.tgt === best.id) { if (n.tgt !== best.id) acquire(sim, n, best); n.seenT = sim.time; n.last = { x: best.x, y: best.y, z: best.z, t: sim.time }; } else if (n.sus > .3 && (n.state === 'idle' || n.state === 'patrol')) { n.look = Math.atan2(best.x - n.x, best.z - n.z); n.last = { x: best.x, y: best.y, z: best.z, t: sim.time }; set(n, 'suspicious'); } }
  else if (!n.tgt) n.sus = Math.max(0, n.sus - dt * (n.state === 'investigating' || n.state === 'searching' ? .02 : .12)); return best;
}

// ---------- movement ----------
function turn(n, yaw, dt, rate = 7) { const d = ((yaw - n.yaw + Math.PI * 3) % TAU) - Math.PI; n.yaw += clamp(d, -rate * dt, rate * dt); return Math.abs(d); }
function advance(sim, n, tx, tz, speed, dt, face = true) {
  if (n.pinT > 0) { n.spd = 0; return 0; } let dx = tx - n.x, dz = tz - n.z; const d = hyp(dx, dz); if (d < .02) return 0; dx /= d; dz /= d; for (const o of sim.npcs) if (o !== n && o.hp > 0 && !o.downed && Math.abs(o.y - n.y) < 1) { const ex = n.x - o.x, ez = n.z - o.z, q = ex * ex + ez * ez, m = n.r + o.r + .25; if (q < m * m && q > 1e-5) { const k = Math.sqrt(q); dx += ex / k * .8 * (1 - k / m); dz += ez / k * .8 * (1 - k / m); } }
  const v = Math.min(speed * (n.slowT > 0 ? .5 : 1) * (n.team === 'p' ? 1 : sim.fx.enemySpeed), d / dt), [x, z] = sim.map.resolve(n.x + dx * v * dt, n.z + dz * v * dt, n.r * .85, n.y, n.h * .8), m = hyp(x - n.x, z - n.z); n.x = x; n.z = z; n.y += (sim.map.groundAt(x, z, n.y, .6) - n.y) * Math.min(1, dt * 14); if (face) turn(n, Math.atan2(dx, dz), dt, 9); n.spd += (m / dt - n.spd) * .3; n.moved = (n.moved || 0) + m; return m;
}
// Follow a nav path to a world position. Returns true on arrival, null if unreachable.
export function goTo(sim, n, pos, speed, dt, near = .6) {
  const m = sim.map, dd = hyp(pos.x - n.x, pos.z - n.z); if (dd < near && Math.abs(pos.y - n.y) < 1.2) { n.spd *= .6; return true; }
  const stale = n.path && (hyp(n.goal.x - pos.x, n.goal.z - pos.z) > 1.2 || Math.abs(n.goal.y - pos.y) > 1.5); n.repath = (n.repath || 0) - dt;
  if ((!n.path || stale) && n.repath <= 0) { const a = m.node(n.x, n.y, n.z); let b = m.node(pos.x, pos.y, pos.z); if (b < 0 || !m.reach[b]) b = nearestReach(m, pos); n.path = m.path(a, b); n.pi = 0; n.goal = { ...pos }; n.repath = n.path ? .35 + sim.rng.next() * .25 : 1; if (!n.path) { n.fail = (n.fail || 0) + 1; if (a >= 0 && !m.reach[a]) unstick(sim, n); return null; } n.fail = 0; }
  if (dd < 7 && m.walkLine(n.x, n.y, n.z, pos.x, pos.y, pos.z)) { advance(sim, n, pos.x, pos.z, speed, dt); n.path = null; return false; } if (!n.path) return null; if (n.pi >= n.path.length) { n.path = null; return dd < near + 1.2; }
  let w = m.pos(n.path[n.pi]); for (let k = 3; k > 0; k--) if (n.pi + k < n.path.length) { const q = m.pos(n.path[n.pi + k]); if (m.walkLine(n.x, n.y, n.z, q.x, q.y, q.z)) { n.pi += k; w = q; break; } }
  const here = m.node(n.x, n.y, n.z), prev = n.pi ? n.path[n.pi - 1] : here; for (let s = 0; s < 4; s++) if (m.links[prev * 4 + s] === n.path[n.pi]) { const d = m.linkDoor.get(prev * 4 + s); if (d && !d.open && hyp(d.x - n.x, d.z - n.z) < 1.25) { n.spd = 0; turn(n, Math.atan2(d.x - n.x, d.z - n.z), dt); n.doorT = (n.doorT || 0) + dt; n.anim = 'windup'; if (n.doorT > (n.fac === 'bloom' ? (n.tgt ? .5 : 1.1) : .25)) { n.doorT = 0; sim.door(d, n, n.fac === 'bloom' && !!n.tgt); } return false; } }
  if (hyp(w.x - n.x, w.z - n.z) < .42 && Math.abs(w.y - n.y) < 1) { n.pi++; return false; } advance(sim, n, w.x, w.z, speed, dt);
  n.stuckT = (n.stuckT || 0) + dt; if (n.stuckT > 1.2) { if ((n.moved || 0) < .25 && n.pinT <= 0) { n.path = null; n.repath = 0; n.stuckN = (n.stuckN || 0) + 1; if (n.stuckN > 2) { unstick(sim, n); n.stuckN = 0; } } else n.stuckN = 0; n.stuckT = 0; n.moved = 0; } return false;
}
function nearestReach(m, pos) { let b = -1, bd = 1e9; for (const i of m.open) { const q = m.pos(i), d = hyp(q.x - pos.x, (q.y - pos.y) * 3, q.z - pos.z); if (d < bd) { bd = d; b = i; } } return b; }
function unstick(sim, n) { const i = nearestReach(sim.map, n), q = sim.map.pos(i); n.x += (q.x - n.x) * .5; n.z += (q.z - n.z) * .5; n.y = q.y; n.path = null; }
function randNear(sim, c, r, f) { const m = sim.map; for (let i = 0; i < 18; i++) { const x = c.x + sim.rng.range(-r, r), z = c.z + sim.rng.range(-r, r), k = m.node(x, c.y, z); if (k >= 0 && m.reach[k] && !m.stair[k]) { const q = m.pos(k); if (Math.abs(q.y - c.y) < 1.5 && (!f || f(q))) return q; } } return null; }

// Bodies take up room: nobody stands inside a player, whichever of them moved.
function keepOff(sim, n) {
  for (const p of sim.players) { if (p.dead || Math.abs(p.y - n.y) > 1.2) continue; const dx = n.x - p.x, dz = n.z - p.z, d = hyp(dx, dz), m = n.r + (p.r || .25) + (n.boss ? .3 : .28); if (d >= m) continue;
    const ux = d > .01 ? dx / d : Math.sin(n.yaw), uz = d > .01 ? dz / d : Math.cos(n.yaw), [x, z] = sim.map.resolve(p.x + ux * m, p.z + uz * m, n.r * .85, n.y, n.h * .8); n.x = x; n.z = z; }
}
// ---------- main step ----------
export function stepNpc(sim, n, dt) {
  n.sT += dt; n.cd -= dt; for (const k of ['pinT', 'slowT', 'exposed', 'blind', 'rallyT']) if (n[k] > 0) n[k] -= dt; if (n.state === 'defeated') { n.deadT = (n.deadT || 0) + dt; n.spd = 0; if (n.comp) companionDown(sim, n, dt); return; } if (n.thrall > 0 && (n.thrall -= dt) <= 0) { n.hp = 0; sim.kill(n, null, {}, false); return; }
  if (n.state === 'stunned') { n.spd = 0; n.anim = 'stun'; if ((n.stunT -= dt) <= 0) set(n, 'recovering'); return; } if (n.state === 'recovering') { n.anim = 'idle'; if (n.sT > .4) { if (n.tgt) set(n, 'pursuing'); else if (n.last) set(n, 'investigating'); else set(n, 'searching'); } return; }
  if (n.kx || n.kz) { const [x, z] = sim.map.resolve(n.x + n.kx * dt * 3, n.z + n.kz * dt * 3, n.r * .85, n.y, n.h * .8), f = Math.max(0, 1 - dt * 7); n.x = x; n.z = z; n.kx *= f; n.kz *= f; if (Math.abs(n.kx) + Math.abs(n.kz) < .05) n.kx = n.kz = 0; }
  if (!n.comp) keepOff(sim, n); if (n.hitT > 0) { n.hitT -= dt; n.anim = 'hit'; n.spd = 0; return; }
  if (n.comp) return companion(sim, n, dt); n.think -= dt; if (n.think <= 0) { n.vis = perceive(sim, n, .2 - n.think); n.think = .2; }
  const t = n.tgt && sim.byId.get(n.tgt); if (n.tgt && (!t || t.hp <= 0 || t.dead || t.down || t.downed || t.respawn > 0 || !sim.hostile(n.team, t.team))) { n.tgt = null; n.vis = null; set(n, 'searching'); n.sus = .5; }
  if (n.def.chime) chime(sim, n, dt); if (n.script) { if (n.script(sim, n, dt)) return; }
  const D = n.def;
  switch (n.state) {
    case 'idle': n.anim = 'idle'; n.spd *= .8; n.timer -= dt; if (n.timer <= 0) { set(n, 'patrol'); n.wp = n.goalFn ? n.goalFn(sim, n) : randNear(sim, n.home, n.roam || 9) || n.home; } break;
    case 'patrol': { n.anim = 'walk'; const r = goTo(sim, n, n.wp || n.home, n.def.walk, dt); if (r || r === null && (n.fail || 0) > 2 || n.sT > 30) { if (r && n.onArrive) n.onArrive(sim, n); n.fail = 0; set(n, 'idle'); n.timer = n.goalFn ? .4 : sim.rng.range(2, 6); } break; }
    case 'suspicious': n.anim = 'look'; n.spd = 0; if (n.look !== undefined) turn(n, n.look, dt, 4); if (n.sT > 1.5) set(n, n.sus > .28 && n.last ? 'investigating' : 'idle'); break;
    case 'investigating': { n.anim = n.hunter ? 'run' : 'walk'; if (!n.last) { set(n, 'searching'); break; } const r = goTo(sim, n, n.last, n.hunter || n.sus > .8 ? D.speed * .7 : D.walk * 1.7, dt, 1); if (r || (r === null && (n.fail || 0) > 2) || n.sT > 35) { n.fail = 0; set(n, 'searching'); n.hunter = false; } break; }
    case 'searching': { n.anim = 'search'; if (!n.sp || n.spT <= 0) { n.sp = randNear(sim, n.last || n, 8); n.spT = 5; n.wait = 0; } n.spT -= dt; if (n.sp) { const r = goTo(sim, n, n.sp, D.walk * 1.6, dt); if (r) { n.yaw += Math.sin(sim.time * 2 + n.id) * dt * 1.6; n.anim = 'look'; n.wait += dt; if (n.wait > 1.4) n.spT = 0; } } if (n.sT > (n.relentless ? 8 : 15)) { if (n.relentless) { const zs = sim.map.zones, w = sim.rng.pick(zs), z = zs.length && sim.rng.chance(.5) ? sim.map.pos(sim.map.i(w.l, w.x, w.z)) : sim.lead(); n.last = { x: z.x + sim.rng.range(-4, 4), y: z.y, z: z.z + sim.rng.range(-4, 4), t: sim.time }; set(n, 'investigating'); } else { bark(sim, n, 'lost'); n.sus = 0; n.lured = false; n.home = { x: n.x, y: n.y, z: n.z }; set(n, 'patrol'); n.wp = randNear(sim, n.home, 8) || n.home; } } break; }
    case 'pursuing': case 'engaging': if (!t) { set(n, 'searching'); break; } if (D.gun) gunner(sim, n, t, dt); else hunter(sim, n, t, dt); break;
  }
}
function lose(sim, n) { n.tgt = null; n.vis = null; n.sus = .6; n.atk = 0; set(n, 'investigating'); bark(sim, n, 'lost'); }

// Melee pursuit: infected and close-quarters humans.
function hunter(sim, n, t, dt) {
  const D = n.def, dx = t.x - n.x, dz = t.z - n.z, d = hyp(dx, dz), same = Math.abs(t.y - n.y) < 1.3, seen = sim.time - n.seenT < .5; if (D.chime && !seen && sim.time - n.last.t > 4) return lose(sim, n); if (!seen && !D.chime && sim.time - n.seenT > (n.boss ? 25 : 7)) return lose(sim, n);
  if (n.atk > 0) { // wind-up, strike, recover
    n.anim = 'windup'; n.spd *= .7; turn(n, Math.atan2(dx, dz), dt, n.boss ? 2.2 : 3.5); n.atk -= dt; if (n.atk < .16 && d > .95 && d < D.reach + .9) advance(sim, n, t.x, t.z, 3.2, dt, false); /* the lunge */ if (n.atk <= 0) {
      n.anim = 'strike'; n.strikeT = .3; n.cd = D.cd * (n.rage ? .7 : 1); sim.emit('strike', { id: n.id, kind: n.kind, x: n.x, y: n.y + 1.2, z: n.z }); if (D.burst) return sim.explodeBurster(n); const ang = Math.abs(((Math.atan2(dx, dz) - n.yaw + Math.PI * 3) % TAU) - Math.PI);
      if (n.pound) { n.pound = false; sim.emit('pound', { x: n.x, y: n.y, z: n.z }); for (const a of sim.hostilesOf(n.team)) if (hyp(a.x - n.x, a.z - n.z) < 4.5 && Math.abs(a.y - n.y) < 1) sim.hurt(a, D.dmg * .8, { src: n, type: 'blast', from: n }); } else if (d < D.reach + t.r + .25 && same && ang < 1) sim.hurt(t, D.dmg * (n.dmgMul || 1), { src: n, type: 'melee', from: n }); } return; }
  if (n.strikeT > 0) { n.strikeT -= dt; n.anim = 'strike'; return; } if (n.state === 'engaging') set(n, 'pursuing');
  if (n.cd > .15 && d < 1.9 && same && !D.heavy && !n.boss && !D.burst) { // gives ground after a swing instead of standing in your face
    n.anim = 'walk'; turn(n, Math.atan2(dx, dz), dt, 5); if (d < 1.55) { const c = (n.id & 1 ? 1 : -1) * .7; advance(sim, n, n.x - dx / d - dz / d * c, n.z - dz / d + dx / d * c, 1.5, dt, false); } else n.spd *= .8; return; }
  if (D.howl && sim.time > (n.howlT || 0) && seen) { n.howling = (n.howling || 0) + dt; n.anim = 'howl'; n.spd = 0; turn(n, Math.atan2(dx, dz), dt); if (n.howling > 1.3) { n.howling = 0; n.howlT = sim.time + 18; sim.sound(n.x, n.y + 1.6, n.z, 32, 'howl', n); } return; }
  if (d < D.reach + t.r && same && n.cd <= 0 && sim.map.los(eye(n), chest(t))) { n.atk = D.windup; set(n, 'engaging'); sim.emit('windup', { id: n.id, kind: n.kind, x: n.x, y: n.y + 1.4, z: n.z }); return; } if (D.lob && d > 5 && d < D.lob.range && seen && sim.time > (n.lobT || 0)) { n.lobT = sim.time + D.lob.cd; n.strikeT = .5; sim.lob(n, 'ember', t); return; }
  if (D.cloud && seen && d > 4 && d < 13 && sim.time > (n.cloudT || 0)) { n.cloudT = sim.time + (n.boss ? 4.5 : 7); n.strikeT = .6; sim.lob(n, 'spore', t); return; } let speed = D.speed * (n.rage ? 1.2 : 1); n.anim = 'run';
  if (D.howl && n.howlT && d < 9) { const q = n.flee && sim.time < n.fleeT ? n.flee : (n.fleeT = sim.time + 3, n.flee = randNear(sim, { x: n.x - dx / d * 7, y: n.y, z: n.z - dz / d * 7 }, 4)); if (q) { goTo(sim, n, q, speed, dt); return; } }
  if (n.fac !== 'bloom' && !n.boss) { const F = FACTIONS[n.fac]; if (F.retreat && n.hp < n.maxHp * F.retreat && !n.retreated) { n.retreated = true; n.flee = randNear(sim, { x: n.x - dx / d * 9, y: n.y, z: n.z - dz / d * 9 }, 6); n.fleeT = sim.time + 4; } if (n.flee && sim.time < n.fleeT) { goTo(sim, n, n.flee, speed, dt); return; } }
  // Stalkers and flankers avoid being looked at until they commit.
  if ((D.stalk || (D.dodge && FACTIONS[n.fac].flank > .5)) && sim.time < (n.commitT || 0) && d > 4.5 && t.isPlayer) {
    const look = (-dx * t.fx - dz * t.fz) / (d * (hyp(t.fx, t.fz) || 1)) > .72; if (look && D.stalk && seen && d < 18) { n.hideT = (n.hideT || 0) - dt; if (n.hideT <= 0 || !n.flee) { n.hideT = 2; n.flee = randNear(sim, n, 8, (q) => !sim.map.los({ x: q.x, y: q.y + 1.1, z: q.z }, eye(t))); } if (n.flee) { const r = goTo(sim, n, n.flee, speed, dt); if (r) { n.anim = 'stalk'; turn(n, Math.atan2(dx, dz), dt); } return; } }
    const b = { x: t.x - t.fx * 5, y: t.y, z: t.z - t.fz * 5 }; n.anim = D.stalk ? 'stalk' : 'run'; if (goTo(sim, n, b, speed * .75, dt) !== null) return; }
  if (D.dodge && t.isPlayer && seen && d > 3 && d < 12 && n.cd < 0 && sim.map.walkLine(n.x, n.y, n.z, t.x, n.y, t.z)) { n.weave = (n.weave || 0) + dt; const s = Math.sin(n.weave * 4 + n.id) * 1.6; advance(sim, n, t.x + dz / d * s * 2, t.z - dx / d * s * 2, speed, dt); return; }
  const goal = D.chime || !seen ? n.last : t, jig = n.kind === 'sprinter' && d > 4 ? Math.sin(sim.time * 3 + n.id * 1.7) * .9 : 0; const r = goTo(sim, n, { x: goal.x + (d ? dz / d * jig : 0), y: goal.y, z: goal.z - (d ? dx / d * jig : 0) }, speed, dt, Math.max(1.0, D.reach * .8)); if (r === true && (D.chime ? d > D.reach + 1 : !seen)) return lose(sim, n);
  if (r === null && (n.fail || 0) > 1) { n.anim = 'look'; turn(n, Math.atan2(dx, dz), dt); if (n.fail > 6) { n.fail = 0; lose(sim, n); } }
}

// Ranged humans: peek, burst, relocate to cover, flank, call out.
function gunner(sim, n, t, dt) {
  const G = n.gunOver || n.def.gun, F = FACTIONS[n.fac] || FACTIONS.rival, dx = t.x - n.x, dz = t.z - n.z, d = hyp(dx, dz); const see = n.blind > 0 ? false : (n.losT = (n.losT || 0) - dt) <= 0 ? ((n.losT = .15), (n.losV = canSee(sim, n, t))) : n.losV; if (see) { n.seenT = sim.time; n.last = { x: t.x, y: t.y, z: t.z, t: sim.time }; } if (sim.time - n.seenT > (n.boss ? 20 : 9)) return lose(sim, n);
  if (d < 1.7 && Math.abs(t.y - n.y) < 1.2 && n.cd <= 0) { n.cd = 1.4; n.strikeT = .35; n.anim = 'strike'; sim.emit('strike', { id: n.id, kind: n.kind, x: n.x, y: n.y + 1.2, z: n.z }); sim.hurt(t, n.def.dmg * (n.dmgMul || 1), { src: n, type: 'melee', from: n }); return; } if (n.strikeT > 0) { n.strikeT -= dt; n.anim = 'strike'; return; }
  if (n.burst > 0) { // firing: stands and shoots; accuracy suffers against moving, distant targets
    n.anim = 'aim'; n.spd *= .6; const off = turn(n, Math.atan2(dx, dz), dt, 6); if (n.state !== 'engaging') set(n, 'engaging'); n.gunT -= dt; if (n.gunT <= 0 && off < .4) { n.gunT = 1 / G.rate; n.burst--; npcShot(sim, n, t, G); if (n.burst <= 0) { n.pause = G.pause * sim.rng.range(.7, 1.4) * (n.trait === 'careful' ? 1.3 : n.trait === 'reckless' ? .8 : 1); n.plan = null; n.shots = (n.shots || 0) + 1; if (n.shots % 4 === 0) { n.pause += 1.8; n.plan = 'cover'; n.planT = 4; n.spot = null; callOut(sim, n, 'reload'); } } } return; }
  n.pause = (n.pause ?? .6) - dt; if (!n.plan) { const r = sim.rng.next() * (n.trait === 'reckless' ? 1.5 : n.trait === 'careful' ? .6 : 1); n.plan = !n.boss && F.retreat && n.hp < n.maxHp * F.retreat && !n.retreated ? ((n.retreated = true), 'back') : r < F.cover ? 'cover' : r < F.cover + F.flank * .5 ? 'flank' : 'push'; n.planT = 4.5; n.spot = null; if (n.plan === 'flank' && !n.comp) callOut(sim, n, 'flank'); if (n.plan === 'back') callOut(sim, n, 'hurt'); }
  if (see && n.pause <= 0 && d < G.range * sim.fx.sight + 4 && (n.blind || 0) <= 0) { n.burst = G.burst; n.gunT = .28; return; } n.planT -= dt; if (n.planT <= 0) n.plan = null;
  if (!see && n.pause <= -1) { n.anim = 'run'; goTo(sim, n, n.last, n.def.speed * .8, dt, 1); return; }
  if (!n.spot) { const E = eye(t); if (n.plan === 'cover' || n.plan === 'back') n.spot = randNear(sim, n.plan === 'back' ? { x: n.x - dx / d * 8, y: n.y, z: n.z - dz / d * 8 } : n, 7, (q) => !sim.map.los({ x: q.x, y: q.y + 1.2, z: q.z }, E)); else if (n.plan === 'flank') n.spot = randNear(sim, { x: t.x + dz / d * 9, y: t.y, z: t.z - dx / d * 9 }, 5); else n.spot = d > 9 ? randNear(sim, { x: t.x - dx / d * 7, y: t.y, z: t.z - dz / d * 7 }, 4) : randNear(sim, n, 4); if (!n.spot) { n.spot = { x: n.x, y: n.y, z: n.z }; } }
  const r = goTo(sim, n, n.spot, n.def.speed * (n.plan === 'push' ? .7 : 1), dt); n.anim = r ? (n.plan === 'cover' ? 'crouch' : 'aim') : 'run'; if (r) { turn(n, Math.atan2(dx, dz), dt); if (n.state === 'engaging') set(n, 'pursuing'); }
}
function npcShot(sim, n, t, G) {
  const o = { x: n.x + Math.sin(n.yaw) * .35, y: n.y + n.h * .78, z: n.z + Math.cos(n.yaw) * .35 }, c = chest(t), d0 = hyp(c.x - o.x, c.y - o.y, c.z - o.z), mv = clamp((t.spd || 0) / 4.5, 0, 1.2), acc = (G.acc * (1 + mv * 1.3) + (t.crouch ? .012 : 0)) * (n.blind > 0 ? 5 : 1) / (n.rallyT > 0 ? 1.3 : 1), r = () => (sim.rng.next() + sim.rng.next() - 1) * acc, dx = (c.x - o.x) / d0 + r(), dy = (c.y - o.y) / d0 + r(), dz = (c.z - o.z) / d0 + r();
  const w = sim.map.ray(o.x, o.y, o.z, dx, dy, dz, G.range + 6, 'shot'), a = sim.rayActors(o.x, o.y, o.z, dx, dy, dz, w.t, n), L = a ? a.t : w.t; if (w.hit?.box?.glass && !a) sim.breakGlass(w.hit.box.glass, n); if (a && sim.hostile(n.team, a.a.team)) sim.hurt(a.a, G.dmg * (n.dmgMul || 1) * (n.rallyT > 0 ? 1.5 : 1), { src: n, type: 'gun', from: o });
  sim.emit('nshot', { id: n.id, x: o.x, y: o.y, z: o.z, tx: o.x + dx * L, ty: o.y + dy * L, tz: o.z + dz * L }); sim.sound(o.x, o.y, o.z, n.comp ? 13 : 22, 'gun', n);
}
// Echoers ring; anything moving inside the ring is found. Hold still and it passes over you.
function chime(sim, n, dt) {
  n.chT = (n.chT ?? 2 + sim.rng.next() * 3) - dt; const R = n.boss ? 13 : 8; if (n.chT <= 0) { n.chT = n.boss ? 4 : n.tgt ? 3 : 5.5; n.ring = .7; sim.emit('chime', { id: n.id, x: n.x, y: n.y + n.h * .8, z: n.z, r: R }); }
  if (n.ring > 0) { n.ring -= dt; if (n.ring <= 0) for (const t of sim.hostilesOf(n.team)) if (!(t.eff?.hush > 0) && hyp(t.x - n.x, t.z - n.z) < R && Math.abs(t.y - n.y) < 2.5 && (t.spd || 0) > (t.crouch ? .9 : .45) && sim.map.los(eye(n), chest(t))) { acquire(sim, n, t); if (n.chimeHurt) sim.hurt(t, n.chimeHurt, { src: n, type: 'blast', from: n }); } }
}

// ---------- companions ----------
function companionDown(sim, n, dt) { n.anim = 'down'; n.downT += dt; if (n.downT > 45 && !sim.obj?.companionVital) { n.downed = false; n.hp = n.maxHp * .3; set(n, 'idle'); } }
function companion(sim, n, dt) {
  const p = sim.players.find((q) => q.team === n.team && !q.dead) || sim.players[0], c = n.cdef; if (!p) return; n.hp = Math.min(n.maxHp, n.hp + dt * .8); n.think -= dt; n.abilT -= dt; const pd = hyp(p.x - n.x, p.z - n.z);
  if (n.think <= 0) { n.think = .25; let best = null, bd = 17; const hot = sim.npcs.some((q) => q.team !== n.team && q.hp > 0 && q.tgt); for (const t of sim.hostilesOf(n.team)) { const d = hyp(t.x - n.x, t.z - n.z); if (d < bd && (hot || d < 4) && !(t.boss && sim.unaware(t)) && canSee(sim, n, t)) { bd = d; best = t; } } if (best && !n.tgt) sim.emit('bark', { id: n.id, text: c.lines.spot, who: c.name }); n.tgt = best ? best.id : null; n.td = bd; }
  const hurtMate = sim.players.find((q) => q.down && q.team === n.team); if (hurtMate) { n.anim = 'run'; if (goTo(sim, n, hurtMate, 3.8, dt, 1.2)) { n.anim = 'work'; n.rev = (n.rev || 0) + dt; hurtMate.bleed = Math.max(hurtMate.bleed, 5); if (n.rev > 4) { n.rev = 0; sim.reviveDone(n, hurtMate); } } return; }
  if (n.abilT <= 0) { // each companion contributes something different
    if (c.ability === 'heal' && p.hp < p.maxHp * .45 && pd < 12) { if (goTo(sim, n, p, 4, dt, 1.3)) { sim.healRaw(p, 30 * (n.dmgMul || 1)); n.abilT = 40; sim.emit('bark', { id: n.id, text: c.lines.heal, who: c.name }); sim.emit('heal', { p: p.id, n: 30 }); } n.anim = 'run'; return; }
    if (c.ability === 'scout') { const r = sim.rollLoot('loose'); if (r && !n.tgt) { sim.addPickup(r[0], r[1], n.x, n.y + .02, n.z); sim.emit('bark', { id: n.id, text: c.lines.find, who: c.name }); } n.abilT = 38; for (const q of sim.npcs) if (q.hp > 0 && q.team !== n.team && hyp(q.x - n.x, q.z - n.z) < 18) q.markT = sim.time + 6; } if (c.ability === 'trap' && n.tgt) { const t = sim.byId.get(n.tgt); if (t && n.td > 4) { sim.addDev('snare', n.x + (t.x - n.x) * .35, n.y, n.z + (t.z - n.z) * .35, { r: .8, dmg: 45, team: n.team, src: n.id }); sim.emit('bark', { id: n.id, text: c.lines.trap, who: c.name }); n.abilT = 26; } }
    if (c.ability === 'guard' && n.tgt) { for (const q of sim.npcs) if (q.tgt === p.id && hyp(q.x - n.x, q.z - n.z) < 9 && !q.boss) { q.tgt = n.id; } n.abilT = 14; } }
  const t = n.tgt && sim.byId.get(n.tgt); if (t && t.hp > 0) { turn(n, Math.atan2(t.x - n.x, t.z - n.z), dt); n.gunT -= dt; n.anim = 'aim'; if (n.td < 2.2 && n.cd <= 0) { n.cd = 1; n.anim = 'strike'; sim.hurt(t, 24 * n.dmgMul, { src: n, type: 'melee', from: n, stun: .5 }); } else if (n.gunT <= 0) { n.gunT = .75; npcShot(sim, n, t, { dmg: c.dmg * 1.4, acc: .035, range: 22 }); } if (n.td < 5 && c.ability !== 'guard') advance(sim, n, n.x - (t.x - n.x), n.z - (t.z - n.z), 2.4, dt, false); else if (pd > c.keep + 8) goTo(sim, n, p, 4, dt, c.keep); return; }
  const post = n.post; if (post) { if (goTo(sim, n, post, 3, dt, 1)) n.anim = 'look'; else n.anim = 'run'; return; } // adapts: holds a post during holdouts, follows otherwise
  if (pd > c.keep || Math.abs(p.y - n.y) > 1.5) { n.anim = pd > 7 ? 'run' : 'walk'; goTo(sim, n, p, pd > 7 ? 4.6 : Math.max(1.6, p.crouch ? 1.4 : 2.6), dt, Math.min(2, c.keep)); if (pd > 32) { const q = randNear(sim, p, 5); if (q) { n.x = q.x; n.y = q.y; n.z = q.z; n.path = null; } } }
  else { n.anim = p.crouch ? 'crouch' : 'idle'; n.spd *= .7; n.timer -= dt; if (n.timer <= 0) { n.timer = sim.rng.range(2, 5); n.look = sim.rng.next() * TAU; } if (n.look) turn(n, n.look, dt, 2); if (pd < .8) advance(sim, n, n.x * 2 - p.x, n.z * 2 - p.z, 1.6, dt, false); }
}
export { randNear, set as setState };
