// Hands-on rules: doors, drawers, weapons, melee and the hand-made opening mission.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../src/sim/sim.js';
import { EQUIP } from '../src/data/items.js';
const D = 1 / 30, P0 = (s) => s.players[0], run = (s, t) => { for (let i = 0; i < t / D; i++) s.step(D); };
function make(o = {}) { const s = new Sim({ map: 'neighborhood', seed: 5, type: 'errand', fac: 'bloom', tier: 1, players: [{ id: 'me', char: 'survivor' }], ...o }); if (!o.keep) { s.npcs.length = 0; s.queue.length = 0; } return s; }
function stand(s, x, z, l = 0, fx = 0, fz = 1) { const p = P0(s); Object.assign(p, { x, z, y: l * 3, hx: x, hy: l * 3 + 1.6, hz: z, fx, fy: 0, fz, yaw: Math.atan2(fx, fz) }); return p; }
const by = (d) => (d.v ? [d.x + .8, d.z] : [d.x, d.z + .8]);

test('an unlocked door swings under a hand, stays where it is left, and closes', () => {
  const s = make(), d = s.map.doors.find((q) => !q.locked && q.l === 0); stand(s, ...by(d)); assert.equal(d.a, 0);
  for (let a = .1; a < .9; a += .1) s.cmd('me', { t: 'swing', id: d.id, a, s: 2 }); assert.ok(Math.abs(d.a) > .5, 'opened'); const left = d.a; run(s, 1); assert.ok(Math.abs(d.a - left) < .05, 'stays put');
  s.cmd('me', { t: 'door', id: d.id }); run(s, 1.5); const x = d.a; s.cmd('me', { t: 'door', id: d.id }); run(s, 1.5); assert.ok(d.a === 0 || x === 0, 'one press closes or opens it fully');
});
test('a door cannot be moved from across the street', () => { const s = make(), d = s.map.doors.find((q) => !q.locked); stand(s, d.x + 8, d.z + 8); assert.equal(s.cmd('me', { t: 'swing', id: d.id, a: 1, s: 2 }), false); assert.equal(d.a, 0); });
test('a locked door needs its key, and uses it up', () => {
  const s = make(), d = s.map.doors.find((q) => q.locked), p = stand(s, d.x, d.z + .8, 0, 0, -1); p.inv.equip.melee = null; s.cmd('me', { t: 'door', id: d.id }); run(s, 1); assert.equal(d.locked, true); assert.equal(d.a, 0);
  p.inv.items.key = 1; s.cmd('me', { t: 'door', id: d.id }); run(s, 1); assert.equal(!!d.locked, false); assert.equal(p.inv.items.key, 0);
});
test('drawers open part way, show what is inside, and it can be taken once', () => {
  const s = make(); let got = 0; for (const c of s.containers.values()) { const q = s.map.props[c.id]; if (!q.pk || q.l) continue; const a = q.rot * Math.PI / 2, p = stand(s, q.x - Math.sin(a) * .7, q.z + Math.cos(a) * .7); for (let i = 0; i < q.pk.length; i++) { s.cmd('me', { t: 'part', id: c.id, i, k: .5 }); assert.ok(q.pk[i] >= .4, q.type + ' opened'); s.cmd('me', { t: 'part', id: c.id, i, k: 1 }); }
    for (const it of s.pickups.filter((k) => Math.hypot(k.x - p.x, k.z - p.z) < 1.4 && k.kind !== 'doc')) { const n = it.n; if (s.cmd('me', { t: 'grab', id: it.id })) { got++; assert.ok(!s.pickups.includes(it) || it.n < n, it.kind + ' taken or stack reduced'); } } }
  assert.ok(got > 8, 'found ' + got);
});
test('firing uses one round, stops when dry, and never shoots through a wall', () => {
  const s = make(), p = stand(s, 33, 9); p.inv.equip.hip = 'popper'; p.inv.mags.popper = 2; s.cmd('me', { t: 'hold', id: 'popper' }); const shoot = () => s.cmd('me', { t: 'fire', o: { x: p.x, y: 1.5, z: p.z + .4 }, d: { x: 0, y: 0, z: 1 } });
  assert.ok(shoot()); assert.equal(p.inv.mags.popper, 1); run(s, .6); assert.ok(shoot()); run(s, .6); assert.ok(!shoot()); assert.equal(p.inv.mags.popper, 0);
  const wall = make(), q = stand(wall, 10.2 * 1.5 + 1.3, 4.5 * 1.5, 0, -1, 0); q.inv.equip.hip = 'popper'; q.inv.mags.popper = 3; wall.cmd('me', { t: 'hold', id: 'popper' }); const ev = []; const em = wall.emit.bind(wall); wall.emit = (t, d) => { if (t === 'shot') ev.push(d); return em(t, d); };
  const r = wall.map.ray(q.hx, q.hy, q.hz, -1, 0, 0, 3, 'shot'); if (r.hit && r.t < 1.2) { wall.cmd('me', { t: 'fire', o: { x: q.hx - r.t - .25, y: q.hy, z: q.hz }, d: { x: -1, y: 0, z: 0 } }); assert.ok(ev[0].ends[0][0] > q.hx - r.t - .1, 'stopped at the wall'); }
});
test('a dropped gun lies on the ground with its rounds and can be picked up again', () => {
  const s = make(), p = stand(s, 33, 13); p.inv.equip.hip = 'popper'; p.inv.mags.popper = 3; assert.ok(s.cmd('me', { t: 'dropEq', id: 'popper', o: { x: p.x, y: 1, z: p.z + .5 }, v: { x: 0, y: 0, z: 0 } })); assert.equal(p.inv.equip.hip, null); run(s, 2);
  const q = s.pickups.find((k) => k.kind === 'equip' && k.sub === 'popper' && Math.hypot(k.x - p.x, k.z - p.z) < 2); assert.ok(q); assert.ok(q.y < .3); assert.ok(s.cmd('me', { t: 'grab', id: q.id })); assert.equal(p.inv.equip.hip, 'popper'); assert.equal(p.inv.mags.popper, 3);
});
test('melee only lands when the weapon passes through the body', () => {
  const s = make(), p = stand(s, 33, 20), n = s.spawnNpc('sprinter', { x: 33, y: 0, z: 21.1 }, {}); n.stun = 9; p.inv.equip.melee = 'prybar'; s.cmd('me', { t: 'hold', id: 'prybar' }); const hp = n.hp, h = { x: 33.2, y: 1.3, z: 20.5 };
  s.sweep(p, h, { x: 34.1, y: 1.3, z: 20.4 }, { x: 34.1, y: 1.7, z: 20.2 }, 1, 'prybar'); assert.equal(n.hp, hp, 'a miss is a miss'); s.sweep(p, h, { x: 33, y: 1.3, z: 21.1 }, { x: 33.8, y: 1.4, z: 20.9 }, 1, 'prybar'); assert.ok(n.hp < hp);
});
test('raising a weapon blunts a hit from the front', () => {
  const dmg = (guard) => { const s = make(), p = stand(s, 33, 12), n = s.spawnNpc('sprinter', { x: 33, y: 0, z: 13 }, {}); p.guard = guard; p.guardT = -9; p.stamina = 100; const h = p.hp; s.hurt(p, 20, { src: n, type: 'melee', from: { x: 33, y: 1, z: 13 } }); return h - p.hp; }; assert.ok(dmg(true) < dmg(false) * .5);
});
test('enemies keep their distance: nobody ends up inside the player', () => { const s = make(), p = stand(s, 33, 20); p.god = true; for (let i = 0; i < 4; i++) s.spawnNpc('sprinter', { x: 30 + i * 2, y: 0, z: 27 }, { hunt: true }); let min = 9; for (let i = 0; i < 360; i++) { s.step(D); for (const n of s.npcs) min = Math.min(min, Math.hypot(n.x - p.x, n.z - p.z)); } assert.ok(min > .6, 'closest ' + min); assert.ok(min < 1.8, 'they did reach the player'); });
test('blind infected ignore a silent player and go to a noise', () => { const s = make(), p = stand(s, 33, 20), n = s.spawnNpc('echoer', { x: 33, y: 0, z: 26 }, {}); run(s, 2); assert.ok(!['combat', 'chasing', 'hunting'].includes(n.state), n.state); s.sound(39, 0, 24, 14, 'throw', p); run(s, .5); assert.match(n.state, /invest|search/); });

for (const seed of [1, 2, 3, 11, 42]) test(`The Errand can be finished with the key, seed ${seed}`, () => {
  const s = make({ seed, keep: true }), p = P0(s); assert.ok(s.npcs.length >= 3 && s.npcs.length <= 6); s.npcs.length = 0; p.god = true; run(s, .2); assert.match(s.obj.text, /medicine/i);
  const note = s.pickups.find((k) => k.kind === 'doc' && k.sub === 12); stand(s, note.x, note.z); assert.ok(s.cmd('me', { t: 'grab', id: note.id })); run(s, .2); assert.match(s.obj.text, /key/i);
  const c = [...s.containers.values()].find((k) => Object.values(k.fixed).some((f) => f?.some((i) => i[0] === 'key'))), q = s.map.props[c.id]; assert.equal(q.l, 1); assert.ok(q.cx >= 3 && q.cx <= 10 && q.cz >= 3 && q.cz <= 10); const a = q.rot * Math.PI / 2; stand(s, q.x - Math.sin(a) * .7, q.z + Math.cos(a) * .7, 1); q.pk.forEach((_, i) => s.cmd('me', { t: 'part', id: c.id, i, k: 1 }));
  const key = s.pickups.find((k) => k.kind === 'key' || (k.kind === 'item' && k.sub === 'key')); assert.ok(key, 'key is in the open drawer'); assert.ok(s.cmd('me', { t: 'grab', id: key.id })); run(s, .2); assert.match(s.obj.text, /unlock/i);
  const d = s.map.doors.find((k) => k.locked); stand(s, d.x, d.z + .8, 0, 0, -1); s.cmd('me', { t: 'door', id: d.id }); run(s, .5); assert.match(s.obj.text, /take/i); const m = s.pickups.find((k) => k.kind === 'case'); stand(s, m.x, m.z + .4); assert.ok(s.cmd('me', { t: 'grab', id: m.id })); run(s, .3); assert.match(s.obj.text, /home/i); assert.ok(s.npcs.some((n) => /candler|toll/.test(n.kind || n.type)), 'people arrive'); assert.ok(!s.over);
  const e = s.map.extract; s.npcs.length = 0; s.queue.length = 0; stand(s, (e.x + .5) * 1.5, (e.z + .5) * 1.5); run(s, .5); assert.ok(s.over);
});
test('the pharmacy store has a second way in through the alley window', () => { const s = make(), m = s.map, k = m.i(0, 37, 14); assert.equal(m.wn[k], 2); const o = m.boxes?.find((b) => b.glass && Math.abs(b.x0 - 37 * 1.5) < 1.6 && Math.abs(b.z0 - 21) < .4); assert.ok(m.reach[m.node(37 * 1.5 + .7, 0, 13 * 1.5 + .7)], 'alley reachable'); void o; void EQUIP; });
test('every mission starts looking into the map, not at a wall', () => { for (const map of ['neighborhood', 'school', 'industrial', 'forest', 'infested', 'hideout']) { const s = new Sim({ map, seed: 2, type: 'scavenge', mode: map === 'hideout' ? 'hideout' : undefined, fac: 'bloom', tier: 1, players: [{ id: 'me', char: 'survivor' }] }), p = s.players[0]; const r = s.map.ray(p.x, p.y + 1.5, p.z, Math.sin(p.yaw), 0, Math.cos(p.yaw), 40, 'sight'); assert.ok(r.t > 5, map + ' sees ' + r.t.toFixed(1) + ' m'); } });
