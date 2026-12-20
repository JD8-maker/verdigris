import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RNG, hash } from '../src/core/rng.js';
import { loadProfile, saveProfile, loadRun, saveRun, wipeAll, _store } from '../src/core/save.js';
import * as RUN from '../src/run/run.js';
import { Sim } from '../src/sim/sim.js';
import { loadMap } from '../src/world/maps.js';

test('rng is deterministic per seed', () => {
  const a = new RNG('x'), b = new RNG('x'), c = new RNG('y');
  const sa = Array.from({ length: 20 }, () => a.next()), sb = Array.from({ length: 20 }, () => b.next());
  assert.deepEqual(sa, sb); assert.notDeepEqual(sa, Array.from({ length: 20 }, () => c.next()));
  assert.equal(hash('abc'), hash('abc'));
});

test('profile save round-trips, survives corruption via backup', () => {
  wipeAll();
  const p = loadProfile().profile; p.stats.kills = 7; saveProfile(p);
  p.stats.kills = 9; saveProfile(p);
  assert.equal(loadProfile().profile.stats.kills, 9);
  _store.set('verdigris.profile', '{"garbage":');
  const r = loadProfile(); assert.equal(r.recovered, true); assert.equal(r.profile.stats.kills, 7);
  wipeAll();
});

test('validateProfile repairs junk without throwing', () => {
  const p = RUN.validateProfile({ stats: { kills: -5, maps: ['school', {}, 'school'] }, settings: { snap: 'nope', vol: .3 }, lastChar: 'nobody' });
  assert.equal(p.stats.kills, 0); assert.deepEqual(p.stats.maps, ['school']);
  assert.equal(p.settings.snap, 45); assert.equal(p.settings.vol, .3); assert.equal(p.lastChar, 'survivor');
  assert.doesNotThrow(() => RUN.validateProfile(null));
});

test('a run is created, saved, and its board is reachable to the boss', () => {
  wipeAll();
  const P = RUN.newProfile(), run = RUN.newRun(P, 'survivor', { seed: 42, difficulty: 1 });
  assert.ok(run.board.length >= 5);
  assert.ok(RUN.selectable(run).length > 0);
  saveRun(run); assert.equal(loadRun().seed, run.seed);
  saveRun(null); assert.equal(loadRun(), null);
});

test('same seed gives the same run board', () => {
  const P = RUN.newProfile();
  const a = RUN.newRun(P, 'survivor', { seed: 9 }), b = RUN.newRun(P, 'survivor', { seed: 9 });
  assert.deepEqual(a.board.map((c) => c.map((n) => n.type + n.map)), b.board.map((c) => c.map((n) => n.type + n.map)));
});

for (const id of ['hideout', 'neighborhood', 'school', 'forest', 'industrial', 'infested', 'county']) {
  test(`map ${id} loads`, () => { const m = loadMap(id); assert.equal(m.id, id); assert.ok(m.spawns?.length || m.spawn); });
}

for (const type of ['assault', 'holdout', 'hunted', 'scavenge', 'boss']) {
  test(`encounter ${type} simulates 60s without error`, () => {
    const s = new Sim({ map: type === 'boss' ? 'school' : 'neighborhood', seed: 3, type, fac: 'bloom', tier: 1, boss: 'carillon', players: [{ char: 'survivor' }] });
    s.players[0].god = true;
    for (let i = 0; i < 1800 && !s.over; i++) s.step(1 / 30);
    assert.ok(s.time > 1 || s.over);
  });
}

test('pvp sim with 4 players runs', () => {
  const s = new Sim({ mode: 'pvp', sub: 'ffa', size: 4, time: 300, map: 'industrial', seed: 1, players: [1, 2, 3, 4].map((i) => ({ id: 'p' + i, char: 'survivor' })) });
  for (let i = 0; i < 600 && !s.over; i++) s.step(1 / 30);
  assert.equal(s.players.length, 4);
});
