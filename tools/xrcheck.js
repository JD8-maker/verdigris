// Scripted checks in the emulated headset. In the page console: (await import('./tools/xrcheck.js')).run()
import * as THREE from 'three';
import { go, wait } from './view.js'; import * as xr from './xr.js';
import { gearInfo } from '../src/client/models.js'; import { EQUIP } from '../src/data/items.js';
import { partHandle } from '../src/world/props.js';
const g = window.game, P = g.player, V = (...a) => new THREE.Vector3(...a);
export async function weapons(ids = ['popper', 'longwire'], keep = false) {
  const out = []; if (!window.xrd) await xr.start();
  for (const id of ids) {
    const E = EQUIP[id], s = go('neighborhood', 22, 6, 0, 0, null, { fresh: true }), me = s.players[0]; me.inv.equip = { [E.slot]: id }; me.inv.mags = { [id]: E.mag }; me.inv.ammo = { [E.ammo]: 9 }; const r = { id };
    xr.pose('left', -.22, -.3, .42); xr.pose('right', .2, -.3, .42); await xr.frames(40); const slot = P.holsters()[E.slot];
    r.reach = +(await xr.to('right', slot)).toFixed(3); await xr.frames(4); await xr.to("right", P.holsters()[E.slot]); await xr.grip("right"); r.drawn = P.hands.right.held?.id; xr.pose('right', .12, -.2, .45, 0, 0, 0); await xr.frames(10);
    const evs = []; const old = s.emit.bind(s); s.emit = (t, d) => { evs.push([t, d]); return old(t, d); };
    const h = P.hands.right, [o, d] = P.muzzle(h.heldObj, V(), V(), id), ray = V(0, 0, -1).transformDirection(h.ctrl.matrixWorld); r.barrelVsRayDeg = +(d.angleTo(ray) * 57.3).toFixed(2); r.muzzleOffAxisCm = +(o.clone().sub(h.pos).cross(ray).length() * 100).toFixed(1);
    const before = me.inv.mags[id]; await xr.trig('right'); const f = evs.find((e) => /fire|shot/.test(e[0])); r.fired = f && f[0]; r.ammo = [before, me.inv.mags[id]]; r.ev = evs.map((e) => e[0]); r.shot = f && JSON.stringify(f[1]).slice(0, 260); r.muzzle = o.toArray().map((v) => +v.toFixed(2)); r.dir = d.toArray().map((v) => +v.toFixed(3));
    if (!keep) { const n0 = s.pickups.length; xr.pose('right', .25, -.45, .5); await xr.frames(6); await xr.grip('right', 0); await wait(500); r.dropped = !P.hands.right.held && s.pickups.length > n0; r.stillOwned = me.inv.equip[E.slot]; } out.push(r);
  } return out;
}
// Drop, pick up again, hang on the body, swing, block; doors and drawers by hand.
export async function handling() {
  if (!window.xrd) await xr.start(); const r = {}, s = go('neighborhood', 22, 9, 0, 0, null, { fresh: true }), me = s.players[0], h = P.hands.right; me.inv.equip = { hip: 'popper', melee: 'prybar' }; me.inv.mags = { popper: 5 }; me.inv.wear = me.inv.wear || {};
  xr.btn('right', 'squeeze', 0); xr.pose('left', -.22, -.3, .42); xr.pose('right', .2, -.3, .42); await xr.frames(40); await xr.to('right', P.holsters().hip); await xr.grip('right'); r.drawn = h.held?.id; xr.pose('right', .25, -.5, .55); await xr.frames(8); await xr.grip('right', 0); await xr.frames(60);
  const q = s.pickups.find((k) => k.sub === 'popper' && Math.hypot(k.x - P.x, k.z - P.z) < 2.5); r.droppedAt = q && [q.kind, +q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2), q.n]; r.unowned = !me.inv.equip.hip;
  if (q) { xrd.position.y = .95; await xr.frames(5); await xr.to('right', V(q.x, q.y + .05, q.z)); await xr.grip('right'); await xr.frames(20); r.pickedUp = h.held?.id; r.rounds = me.inv.mags.popper; xrd.position.y = 1.65; await xr.frames(20); await xr.to('right', P.holsters().hip); await xr.grip('right', 0); await xr.frames(6); r.stowed = !h.held && me.inv.equip.hip; }
  await xr.to('right', P.holsters().melee); await xr.grip('right'); r.melee = h.held?.id;
  const n = s.spawnNpc('sprinter', { x: P.x, y: P.y, z: P.z + 1.15 }, {}); const hp0 = n.hp, evs = [], old = s.emit.bind(s); s.emit = (t, d) => { evs.push(t); return old(t, d); }; n.stun = 9;
  for (let k = 0; k < 3; k++) { xr.pose('right', .35, .1, .3, .7, 0); await xr.frames(4); await xr.glide('right', [.35, .1, .3], [-.25, -.25, .6], 9, [-.2, .2, 0]); await xr.frames(16); } r.swing = [hp0, n.hp]; r.events = [...new Set(evs)]; s.npcs.length = 0; await xr.grip('right', 0); await xr.frames(8); return r;
}
export async function doors() {
  const r = {}, s = go('neighborhood', 22, 9, 0, 0, null, { fresh: true }), m = g.map, h = P.hands.right, d = m.doors.find((k) => !k.locked && !k.a && k.l === 0 && k.y < .1); r.door = d.id;
  const c = P.handlePos(d, 1), hub = V(d.hx, 0, d.hz), out = c.clone().sub(V(...P.handlePos(d, -1).toArray())).setY(0).normalize(); P.place(c.x + out.x * .6, 0, c.z + out.z * .6, Math.atan2(-out.x, -out.z)); xr.btn('right', 'squeeze', 0); await xr.frames(30); void hub;
  await xr.to('right', P.handlePos(d, 1)); r.hover = h.hover?.kind; await xr.grip('right'); r.holding = !!h.door; const a0 = d.a; for (let k = 1; k <= 14; k++) { const p = P.handlePos(d, 1); await xr.to('right', p.clone().addScaledVector(out, .09), 1); } r.pulled = [a0, +d.a.toFixed(2)]; for (let k = 1; k <= 26; k++) { const p = P.handlePos(d, 1); await xr.to('right', p.clone().addScaledVector(out, -.12), 1); } r.pushed = +d.a.toFixed(2); await xr.grip('right', 0);
  const L = m.doors.find((k) => k.locked); P.place(L.hx + .75, 0, L.hz + .8, Math.PI); await xr.frames(30); await xr.to('right', P.handlePos(L, 1)); await xr.grip('right'); await xr.frames(4); await xr.grip('right', 0); await xr.frames(10); r.locked = [L.locked, L.a]; s.players[0].inv.items.key = 1; await xr.to('right', P.handlePos(L, 1)); await xr.grip('right'); await xr.frames(4); await xr.grip('right', 0); await xr.frames(20); r.withKey = [L.locked, +L.a.toFixed(2), s.players[0].inv.items.key]; return r;
}

export async function drawers() {
  const s = go('neighborhood', 22, 9, 0, 0, null, { fresh: true }), m = g.map, h = P.hands.right, out = [];
  for (const type of ['dresser', 'cabinet', 'medcab', 'locker', 'toolbox', 'mcrate', 'fridge']) { const p = m.props.find((q) => q.type === type && q.pk && true) || m.props.find((q) => q.type === type && q.pk); if (!p) { out.push([type, 'none']); continue; }
    xr.btn('right', 'squeeze', 0); const H0 = partHandle(p, 0, 0), a = p.rot * Math.PI / 2, f = V(-Math.sin(a), 0, Math.cos(a)); xrd.position.y = H0.y - p.l * 3 < .8 ? 1.0 : 1.65; P.place(H0.x + f.x * .65, p.l * 3, H0.z + f.z * .65, Math.atan2(-f.x, -f.z)); xr.pose('right', .2, -.2, .2); await xr.frames(30);
    await xr.to('right', partHandle(p, 0, 0)); const hv = h.hover?.kind; await xr.grip('right'); const held = !!h.part; for (let k = 1; k <= 12; k++) { await xr.to('right', partHandle(p, 0, Math.min(1, k / 10)), 1); } const k = +p.pk[0].toFixed(2); await xr.grip('right', 0); await xr.frames(4); out.push([type, hv, held, k]); }
  xrd.position.y = 1.65; return out;
}
// Stand in front of the first prop of a type, open part 0 and look at it.
export async function look(type, o = {}) { const s = go('neighborhood', 22, 9, 0, 0, null, { fresh: true }), p = g.map.props.filter((q) => q.type === type)[o.n || 0], a = p.rot * Math.PI / 2, f = V(-Math.sin(a), 0, Math.cos(a)); P.place(p.x + f.x * (o.d || 1.2), p.l * 3, p.z + f.z * (o.d || 1.2), Math.atan2(-f.x, -f.z)); await xr.frames(20); for (let i = 0; i < (p.pk?.length || 0); i++) for (let k = 1; k <= 5; k++) s.part(s.players[0], p.id ?? g.map.props.indexOf(p), i, k / 5); await xr.frames(20); return [p.l, p.pk]; }
// Line up some characters in front of the player, frozen, for a look.
export async function lineup(kinds, z = 3, x0 = 22, fz = 9) { const s = go('neighborhood', x0, fz, 0, 0, null, { fresh: true }); kinds.forEach((k, i) => { const n = s.spawnNpc(k, { x: P.x + (i - (kinds.length - 1) / 2) * -1.15, y: P.y, z: P.z + z }, {}); n.stun = 0; n.yaw = Math.PI; n.think = () => {}; }); s.step = ((o) => function (dt) { for (const n of this.npcs) { n.path = null; } return o.call(this, 0); })(s.step); await xr.frames(40); return s.npcs.length; }
// Real fight and senses: how enemies notice, approach, wind up, keep their distance and react.
export async function fight() {
  const r = {}, s = go('neighborhood', 22, 9, 0, 0, null, { fresh: true }), me = s.players[0], ev = {}; const old = s.emit.bind(s); s.emit = (t, d) => { ev[t] = (ev[t] || 0) + 1; return old(t, d); };
  xr.pose('left', -.22, -.3, .4); xr.pose('right', .2, -.3, .4); const n = s.spawnNpc('sprinter', { x: P.x, y: P.y, z: P.z + 9 }, { hunt: true }); let min = 9, t0 = performance.now(), hp = me.hp; const seq = []; while (performance.now() - t0 < 7000 && me.hp > 30) { await xr.frames(1); min = Math.min(min, Math.hypot(n.x - P.x, n.z - P.z)); if (seq[seq.length - 1] !== n.anim) seq.push(n.anim); } r.closest = +min.toFixed(2); r.hp = [hp, me.hp]; r.anims = seq.slice(0, 24); r.ev = { ...ev };
  s.npcs.length = 0; me.hp = 100; const e = s.spawnNpc('echoer', { x: P.x + 1, y: P.y, z: P.z + 8 }, {}); await xr.frames(60); r.echoerUnaware = e.state; s.sound(P.x + 6, P.y, P.z + 6, 14, 'throw', me); await xr.frames(40); r.echoerHeard = e.state; return r;
}
