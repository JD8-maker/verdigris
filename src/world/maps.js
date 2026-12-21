// Hand-laid map geometry. Layouts are fixed per map id; only contents/conditions are randomised per run.
import { GameMap, W, C } from './map.js';
import { RNG } from '../core/rng.js';
export const M = { asphalt: 1, grass: 2, concrete: 3, wood: 4, tile: 5, carpet: 6, brick: 7, plaster: 8, siding: 9, paper: 10, metal: 11, dirt: 12, block: 13, lino: 14, moss: 15 };

// What each kind of room holds. `wall` pieces stand against walls, `mid` in the open floor; `must` go in first.
// `deco` is loose dressing (no collision), `hang` goes on bare wall.
const FURN = {
  living: { must: ['sofa', 'bookcase'], wall: ['couch', 'cabinet', 'nightstand', 'lamp', 'tv', 'dresser'], mid: ['table'], n: 6, deco: ['rug', 'pillow', 'paper', 'chairdown', 'photo', 'bottle'], hang: ['picture', 'picture', 'clock'] },
  kitchen: { must: ['fridge', 'stove', 'counter'], wall: ['counter', 'cabinet', 'counter', 'trash'], mid: ['table'], n: 6, deco: ['cans', 'bottle', 'can', 'chairdown', 'paper', 'shard'], hang: ['clock'] },
  bedroom: { must: ['bed', 'nightstand', 'dresser'], wall: ['suitcase', 'cabinet', 'desk', 'lamp', 'boxes'], mid: [], n: 6, deco: ['rug', 'pillow', 'paper', 'photo', 'box'], hang: ['picture', 'picture'] },
  bath: { must: ['toilet', 'sink', 'medcab'], wall: ['bath'], mid: [], n: 4, deco: ['shard', 'bottle'], hang: [] },
  garage: { must: ['toolbox', 'shelf'], wall: ['crate', 'barrel', 'boxes', 'toolbox', 'tyre'], mid: ['car'], n: 6, deco: ['tyre', 'bike', 'plank', 'box', 'can'], hang: [] },
  shop: { must: ['counter', 'shelf'], wall: ['shelf', 'shelf', 'fridge', 'shelf', 'boxes'], mid: ['shelf', 'shelf', 'cart'], n: 8, deco: ['cans', 'can', 'box', 'trash', 'paper', 'bottle', 'can'], hang: ['clock'] },
  classroom: { must: ['bookcase'], wall: ['cabinet', 'desk', 'shelf', 'boxes'], mid: ['schooldesk', 'schooldesk', 'schooldesk', 'schooldesk', 'schooldesk', 'schooldesk'], n: 3, deco: ['schair', 'schair', 'paper', 'paper', 'paper', 'box'], hang: ['clock', 'picture'] },
  office: { must: ['desk'], wall: ['cabinet', 'bookcase', 'desk', 'boxes', 'trash'], mid: ['desk'], n: 5, deco: ['paper', 'paper', 'chairdown', 'photo'], hang: ['clock', 'picture'] },
  storage: { must: ['shelf', 'mcrate'], wall: ['crate', 'shelf', 'barrel', 'boxes', 'locker', 'toolbox'], mid: ['crate', 'pallet'], n: 7, deco: ['box', 'plank', 'can', 'bottle'], hang: [] },
  lab: { must: ['labtable', 'medcab'], wall: ['console', 'cabinet', 'labtable', 'locker'], mid: ['labtable'], n: 6, deco: ['paper', 'shard', 'box'], hang: ['clock'] },
  plant: { must: ['machine', 'toolbox'], wall: ['tank', 'console', 'generator', 'barrel', 'locker'], mid: ['machine'], n: 6, deco: ['plank', 'can', 'tyre'], hang: [] },
  ward: { must: ['medcab', 'bed2'], wall: ['bed2', 'cabinet', 'wheelchair', 'sink'], mid: [], n: 6, deco: ['paper', 'shard', 'pillow', 'box'], hang: ['clock'] },
  shelter: { must: ['cot', 'cot', 'mcrate'], wall: ['suitcase', 'boxes', 'cot', 'lamp'], mid: [], n: 6, deco: ['cans', 'photo', 'bottle', 'can', 'pillow'], hang: [] },
  infested: { must: ['growth'], wall: ['bed', 'dresser', 'rubble', 'cabinet', 'growth', 'tumor'], mid: ['tumor'], n: 5, deco: ['plank', 'paper', 'chairdown', 'shard'], hang: ['picture'] },
  empty: { must: [], wall: ['rubble', 'barrel', 'boxes'], mid: [], n: 2, deco: ['plank', 'paper', 'trash'], hang: [] },
};
const deco = (m, id, l, x, z, o = {}) => (m.decor ||= []).push({ id, x, y: l * 3 + (o.y || 0), z, r: o.r || 0, s: o.s || 1, tilt: o.tilt || 0 });
const DV = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function furnish(m, l, r, kind, rng) {
  const f = FURN[kind] || FURN.empty, spots = [];
  for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) for (let s = 0; s < 4; s++) if (m.getEdge(l, x, z, s) === W.SOLID) spots.push([x, z, s]);
  const area = (r.x1 - r.x0 + 1) * (r.z1 - r.z0 + 1), rest = rng.shuffle(f.wall), cap = Math.min(f.n, Math.ceil(area / 2.1)), order = rng.shuffle(spots), used = new Set(); let placed = 0;
  const put = (t) => { for (const [x, z, s] of order) if (!used.has(x + ':' + z) && m.prop(t, l, x, z, s)) { used.add(x + ':' + z); placed++; return true; } return false; };
  for (const t of f.must) if (placed < cap) put(t); for (let k = 0; k < rest.length * 2 && placed < cap; k++) put(rest[k % rest.length]);
  if (r.x1 - r.x0 >= 2 && r.z1 - r.z0 >= 2) for (const t of f.mid) m.prop(t, l, rng.int(r.x0 + 1, r.x1 - 1), rng.int(r.z0 + 1, r.z1 - 1), -1, { rot: t === 'schooldesk' ? 2 : rng.int(0, 1) });
  if (area >= 6 && rng.chance(.5)) m.prop('chair', l, rng.int(r.x0, r.x1), rng.int(r.z0, r.z1), -1);
  const d = new RNG(m.id + ':' + l + ':' + r.x0 + ':' + r.z0), tall = new Set(m.props.filter((p) => p.l === l && p.h > 1.2).map((p) => p.cx + ':' + p.cz)); // dressing never disturbs the layout above
  for (const id of f.deco) { if (!d.chance(.62)) continue; const x = d.int(r.x0, r.x1), z = d.int(r.z0, r.z1); if (m.block[m.i(l, x, z)] || m.stair[m.i(l, x, z)] || m.props.some((p) => p.l === l && p.cx === x && p.cz === z)) continue; deco(m, id, l, (x + d.range(.3, .7)) * C, (z + d.range(.3, .7)) * C, { r: d.range(0, 6.28) }); }
  const bare = d.shuffle(spots).filter(([x, z]) => !tall.has(x + ':' + z)); f.hang.forEach((id, k) => { const q = bare[k * 2]; if (!q || !d.chance(.75)) return; const [x, z, s] = q; deco(m, id, l, (x + .5) * C + DV[s][0] * (C / 2 - .1), (z + .5) * C + DV[s][1] * (C / 2 - .1), { y: id === 'clock' ? 1.75 : d.range(1.3, 1.5), r: -[1, 2, 3, 0][s] * Math.PI / 2, tilt: d.chance(.35) ? d.range(-.35, .35) : 0 }); });
}
function lamp(m, l, x, z, color, int = 1, r = 7, flicker = false) { m.lights.push({ x: (x + .5) * C, y: l * 3 + 2.6, z: (z + .5) * C, l, color, int, r, flicker }); }

// Multi-floor building with a stair hall on its west side and BSP-divided rooms.
function building(m, o, rng) {
  const { x, z, w, d, floors = 1, l = m.ground } = o, x1 = x + w - 1, z1 = z + d - 1, hall = o.hall ?? (floors > 1), sw = hall ? (floors > 2 ? 3 : 2) : 0;
  const leaves = [];
  for (let f = 0; f < floors; f++) {
    const L = l + f; m.fill(L, x, z, x1, z1, o.floor || M.wood, 1, o.wall || M.plaster, o.ext || M.siding); m.walls(L, x, z, x1, z1);
    for (let a = 0; a < w; a++) for (const [zz, s] of [[z, 3], [z1, 1]]) if (rng.chance(o.win ?? .4)) m.setEdge(L, x + a, zz, s, W.WINDOW);
    for (let a = 0; a < d; a++) for (const [xx, s] of [[x, 2], [x1, 0]]) if (rng.chance(o.win ?? .4) && !(hall && xx === x)) m.setEdge(L, xx, z + a, s, W.WINDOW);
    const kinds = (Array.isArray(o.kinds[0]) ? o.kinds[f % o.kinds.length] : o.kinds), min = o.min || 3; let kn = 0;
    if (hall) {
      for (let a = 0; a < d; a++) m.setEdge(L, x + sw - 1, z + a, 0, W.SOLID);
      const lo = floors > 2 ? 6 : 0, span = d - lo, n = Math.max(2, Math.floor(span / 4));
      for (let k = 0; k < n; k++) { const zz = z + lo + Math.min(span - 1, Math.floor((k + .5) * span / n)); if (o.arch) m.setEdge(L, x + sw - 1, zz, 0, W.ARCH); else m.door(L, x + sw - 1, zz, 0); }
    }
    const split = (a0, b0, a1, b1) => {
      const ww = a1 - a0 + 1, dd = b1 - b0 + 1, vert = ww > dd || (ww === dd && rng.chance(.5)), len = vert ? ww : dd;
      if (len < min * 2) { leaves.push({ x0: a0, z0: b0, x1: a1, z1: b1, l: L, kind: kinds[kn++ % kinds.length] }); return; }
      const c = rng.int(min, len - min), cross = vert ? dd : ww, dr = rng.int(0, cross - 1), dr2 = cross > 4 && rng.chance(.45) ? (dr + 2 + rng.int(0, cross - 4)) % cross : -1;
      for (let k = 0; k < cross; k++) {
        const cx = vert ? a0 + c - 1 : a0 + k, cz = vert ? b0 + k : b0 + c - 1, s = vert ? 0 : 1;
        if (k === dr || k === dr2) { if (rng.chance(o.arch ? .9 : .4)) m.setEdge(L, cx, cz, s, W.ARCH); else m.door(L, cx, cz, s); } else m.setEdge(L, cx, cz, s, W.SOLID);
      }
      if (vert) { split(a0, b0, a0 + c - 1, b1); split(a0 + c, b0, a1, b1); } else { split(a0, b0, a1, b0 + c - 1); split(a0, b0 + c, a1, b1); }
    };
    split(x + sw, z, x1, z1);
  }
  for (let f = 0; f < floors - 1; f++) m.stairs(l + f, x + (f & 1 ? 2 : 0), z + 1, 1);
  for (const dr of o.doors || []) m.door(dr.l ?? l, dr.x, dr.z, dr.s, dr.locked);
  if (hall && !o.noHallDoors) { m.door(l, x + 1, z, 3); m.door(l, x + 1, z1, 1); }
  for (const s of o.stairsDown || []) m.stairs(...s);
  (m.roofs ||= []).push({ x, z, w, d, l, floors, ext: o.ext || M.siding, gable: !!o.gable });
  for (const r of leaves) {
    furnish(m, r.l, r, r.kind, rng); const cx = (r.x0 + r.x1) >> 1, cz = (r.z0 + r.z1) >> 1;
    if (rng.chance(o.lit ?? .35)) lamp(m, r.l, cx, cz, o.lamp || 0xffb066, 1, 6.5, rng.chance(.3));
    m.zones.push({ name: `${o.name || 'Building'} - ${r.kind}`, l: r.l, x: cx, z: cz, indoor: true });
  }
  return leaves;
}
const house = (m, x, z, rng, o = {}) => building(m, { x, z, w: 8, d: 8, floors: 2, gable: true, kinds: [['kitchen', 'living', 'bath', 'living'], ['bedroom', 'bath', 'bedroom', 'bedroom']], name: 'House', ext: rng.pick([M.siding, M.brick]), wall: rng.pick([M.paper, M.plaster]), ...o, doors: [{ x: x + 7, z: z + rng.int(1, 6), s: 0 }, ...(o.doors || [])] }, rng);
function scatter(m, l, rng, types, n, x0 = 1, z0 = 1, x1 = m.w - 2, z1 = m.d - 2, mats = null) {
  for (let k = 0, t = 0; k < n && t < n * 6; t++) { const x = rng.int(x0, x1), z = rng.int(z0, z1), i = m.i(l, x, z); if (m.indoor[i] || (mats && !mats.includes(m.floor[i]))) continue; if (m.prop(rng.pick(types), l, x, z, -1, { rot: rng.int(0, 3) })) k++; }
}
function fence(m, l, x0, z0, x1, z1, gaps = []) {
  const v = x0 === x1, n = v ? z1 - z0 : x1 - x0;
  for (let k = 0; k <= n; k++) { const x = v ? x0 : x0 + k, z = v ? z0 + k : z0; if (!gaps.includes(k) && m.getEdge(l, x, z, v ? 2 : 3) === W.NONE && !m.indoor[m.i(l, x, z)]) m.setEdge(l, x, z, v ? 2 : 3, W.LOW); }
}
const car = (m, l, x, z, v) => { m.prop('car', l, x, z, -1, { rot: v ? 1 : 0 }); m.prop('carBody', l, x + (v ? 0 : 1), z + (v ? 1 : 0), -1, { rot: v ? 1 : 0 }); };

function shops(m, x, z, rng, l = m.ground, hand = false) {
  building(m, { l, x, z, w: 6, d: 6, floors: 1, kinds: ['shop'], min: 6, name: 'Corner grocer', ext: M.brick, floor: M.lino, doors: [{ x: x + 2, z: z + 5, s: 1 }, { x: x + 3, z, s: 3 }], win: .6 }, rng);
  if (hand) return pharmacy(m, x + 6, z, l, rng);
  building(m, { l, x: x + 6, z, w: 5, d: 6, floors: 1, kinds: ['ward', 'storage'], min: 3, name: 'Pharmacy', ext: M.brick, floor: M.tile, doors: [{ x: x + 8, z: z + 5, s: 1 }, { x: x + 6, z: z + 3, s: 2 }], win: .5 }, rng);
}
// The pharmacy on Foxglove Row, laid out by hand: a looted front room and a locked store behind it.
// Two ways in: the key, or the store-room window on the back alley.
function pharmacy(m, x, z, l, rng) {
  m.fill(l, x, z, x + 4, z + 5, M.tile, 1, M.plaster, M.brick); m.walls(l, x, z, x + 4, z + 5); for (let k = 0; k < 5; k++) m.setEdge(l, x + k, z + 1, 1, W.SOLID);
  m.door(l, x + 2, z + 5, 1); m.door(l, x + 1, z + 1, 1, true); m.setEdge(l, x, z + 5, 1, W.WINDOW); m.setEdge(l, x + 4, z + 5, 1, W.WINDOW); m.setEdge(l, x + 4, z + 3, 0, W.WINDOW); m.setEdge(l, x + 3, z, 3, W.WINDOW);
  m.prop('shelf', l, x + 4, z + 1, 0); m.prop('medcab', l, x, z, 3); m.prop('cabinet', l, x + 4, z, 0); m.prop('mcrate', l, x, z + 1, 2); m.prop('counter', l, x + 3, z + 2, 3); m.prop('counter', l, x + 4, z + 2, 3); m.prop('shelf', l, x, z + 3, 2); m.prop('shelf', l, x, z + 4, 2); m.prop('wheelchair', l, x + 3, z + 4, -1, { rot: 1 }); m.prop('medcab', l, x + 4, z + 4, 0);
  for (const [id, a, b, r] of [['paper', 1.4, 2.7, 0], ['paper', 2.6, 4.4, 1], ['shard', .6, 5.5, 2], ['shard', 4.3, 5.4, 1], ['bottle', 1.6, 3.6, 1], ['box', 3.4, 5.2, .4], ['cans', 1.7, 4.6, 2], ['shard', 3.5, .4, 0]]) deco(m, id, l, (x + a) * C, (z + b) * C, { r }); deco(m, 'clock', l, (x + 2.6) * C, (z + 2) * C + .1, { y: 1.8, tilt: .3 });
  lamp(m, l, x + 2, z + 4, 0xffb066, .9, 5.5, true); (m.roofs ||= []).push({ x, z, w: 5, d: 6, l, floors: 1, ext: M.brick }); m.zones.push({ name: 'Pharmacy', l, x: x + 2, z: z + 4, indoor: true }, { name: 'Pharmacy store', l, x: x + 2, z, indoor: true }); void rng;
}
function warehouse(m, x, z, w, d, rng, l = m.ground) {
  m.fill(l, x, z, x + w - 1, z + d - 1, M.concrete, 2, M.metal, M.metal); m.fill(l + 1, x, z, x + w - 1, z + d - 1, 0, 1, M.metal, M.metal);
  m.walls(l, x, z, x + w - 1, z + d - 1); m.walls(l + 1, x, z, x + w - 1, z + d - 1);
  for (let a = 1; a < w; a += 3) { m.setEdge(l + 1, x + a, z, 3, W.WINDOW); m.setEdge(l + 1, x + a, z + d - 1, 1, W.WINDOW); }
  // gallery on the upper level, reached by stairs
  m.fill(l + 1, x, z, x + 1, z + d - 1, M.metal, 1, M.metal, M.metal); for (let k = 0; k < d; k++) m.setEdge(l + 1, x + 1, z + k, 0, W.LOW);
  m.stairs(l, x, z + 1, 1);
  m.setEdge(l, x + w - 1, z + (d >> 1), 0, W.ARCH); m.setEdge(l, x + w - 1, z + (d >> 1) + 1, 0, W.ARCH); m.setEdge(l, x + (w >> 1), z + d - 1, 1, W.ARCH); m.door(l, x + 3, z, 3);
  for (let zz = z + 2; zz < z + d - 2; zz += 3) for (let xx = x + 4; xx < x + w - 2; xx++) if ((xx - x) % 5 !== 3) m.prop(rng.pick(['crate', 'pallet', 'container', 'crate', 'shelf', 'machine']), l, xx, zz);
  for (const k of [7, 9, 11]) m.prop('toolbox', l + 1, x, z + k, 2);
  lamp(m, l, x + (w >> 1), z + 3, 0xcfe4ff, 1.2, 11); lamp(m, l, x + (w >> 1), z + d - 4, 0xffc27a, 1, 10, true);
  (m.roofs ||= []).push({ x, z, w, d, l, floors: 2, ext: M.metal }); for (const k of [2, 6, 10]) m.prop('mcrate', l, x + w - 2, z + k, -1);
  m.zones.push({ name: 'Warehouse floor', l, x: x + (w >> 1), z: z + (d >> 1), indoor: true }, { name: 'Warehouse gallery', l: l + 1, x: x + 1, z: z + d - 2, indoor: true });
}
function outer(m, l) { m.walls(l, 0, 0, m.w - 2, m.d - 2, W.SOLID); for (let z = 0; z < m.d; z++) for (let x = 0; x < m.w; x++) if (x === m.w - 1 || z === m.d - 1) m.floor[m.i(l, x, z)] = 0; }

const BUILD = {
  neighborhood() {
    const m = new GameMap('neighborhood', 46, 46, 2), r = new RNG('foxglove'); m.fill(0, 0, 0, 45, 45, M.grass);
    m.fill(0, 19, 0, 25, 45, M.concrete); m.fill(0, 0, 20, 45, 25, M.concrete); m.fill(0, 20, 0, 24, 45, M.asphalt); m.fill(0, 0, 21, 45, 24, M.asphalt); outer(m, 0);
    house(m, 3, 3, r, { name: 'Blue house' }); house(m, 3, 12, r, { name: 'Narrow house' }); house(m, 29, 3, r, { name: 'Birch house' }); house(m, 4, 29, r, { name: 'Corner house' }); house(m, 32, 34, r, { name: 'Hill house' });
    const garage = (x, z, s, n) => building(m, { x, z, w: 5, d: 4, gable: true, kinds: ['garage'], min: 9, name: n, floor: M.concrete, wall: M.block, ext: M.siding, win: .15, doors: [s === 1 ? { x: x + 2, z: z + 3, s: 1 } : { x: x + 2, z, s: 3 }, { x: x + 4, z: z + 1, s: 0 }], lit: .8 }, r);
    garage(13, 3, 1, 'Blue garage'); garage(38, 8, 1, 'Birch garage'); garage(13, 31, 3, 'Corner garage');
    shops(m, 28, 14, r, 0, true); building(m, { x: 6, z: 39, w: 7, d: 5, kinds: ['shop', 'storage'], min: 3, name: 'Laundromat', ext: M.brick, floor: M.tile, doors: [{ x: 12, z: 41, s: 0 }, { x: 8, z: 39, s: 3 }] }, r);
    fence(m, 0, 2, 11, 11, 11, [4, 9]); fence(m, 0, 12, 2, 12, 12, [6]); fence(m, 0, 28, 12, 40, 12, [3, 9]); fence(m, 0, 28, 28, 43, 28, [2, 11]); fence(m, 0, 30, 29, 30, 43, [5, 12]); fence(m, 0, 3, 28, 17, 28, [8]);
    car(m, 0, 21, 8, 1); car(m, 0, 23, 15, 1); car(m, 0, 22, 33, 1); car(m, 0, 10, 22, 0); car(m, 0, 34, 23, 0); car(m, 0, 23, 40, 1);
    m.prop('swing', 0, 37, 31); m.prop('sign', 0, 26, 19);
    // the street as people left it: lights down the kerb, a roadblock, carts, moving boxes by the doors, someone's garden
    for (const [x, z, rot] of [[19, 6, 0], [25, 12, 2], [19, 30, 0], [25, 37, 2], [12, 20, 1], [36, 25, 3]]) m.prop('streetlamp', 0, x, z, -1, { rot: [1, 0, 3, 2][rot] }); for (const [x, z] of [[20, 27], [21, 27], [23, 27], [24, 28]]) m.prop('barrier', 0, x, z, -1, { rot: 0 });
    for (const [x, z, rot] of [[31, 21, 1], [27, 21, 0], [36, 20, 2]]) m.prop('cart', 0, x, z, -1, { rot }); for (const [x, z, s] of [[19, 5, 0], [19, 14, 0], [25, 5, 2], [19, 31, 0], [31, 33, -1]]) m.prop('mailbox', 0, x, z, s); for (const [x, z] of [[11, 6], [28, 7], [12, 34], [40, 38]]) m.prop('planter', 0, x, z, -1, { rot: 1 });
    for (const [x, z, t] of [[12, 5, 'suitcase'], [12, 15, 'boxes'], [28, 5, 'boxes'], [31, 20, 'trash'], [32, 20, 'trash'], [26, 16, 'trash'], [40, 36, 'suitcase'], [19, 25, 'utilbox'], [18, 12, 'tyre'], [24, 6, 'mcrate']]) m.prop(t, 0, x, z, -1, { rot: 1 });
    for (const [id, x, z, r2] of [['bike', 17.5, 6.6, .4], ['paper', 21.6, 5.4, 0], ['paper', 23.4, 11.2, 2], ['cans', 30.6, 21.6, 1], ['shard', 33.4, 20.4, 0], ['trash', 27.4, 13.2, 1], ['tyre', 24.4, 34.2, 0], ['plank', 20.6, 28.4, 1], ['box', 11.6, 15.7, 1], ['schair', 38.4, 32.6, 2], ['pillow', 12.4, 6.1, 1]]) deco(m, id, 0, x * C, z * C, { r: r2 });
    deco(m, 'ladder', 0, 11.35 * C, 7.5 * C, { r: Math.PI / 2 }); scatter(m, 0, r, ['tree', 'tree', 'bush', 'bush', 'rock', 'log'], 75, 1, 1, 43, 43, [M.grass]);
    // treehouse lookout: climb the ladder
    m.fill(1, 41, 30, 42, 31, M.wood, 0); m.walls(1, 41, 30, 42, 31, W.LOW); m.setEdge(1, 41, 31, 1, W.NONE); m.prop('pillar', 0, 42, 30, -1, { force: true }); m.prop('ladder', 0, 41, 32, 3, { force: true }); m.prop('crate', 1, 42, 30, -1, { force: true });
    lamp(m, 0, 19, 20, 0xffb066, 1.3, 11); lamp(m, 0, 25, 33, 0xffb066, 1.1, 10, true); lamp(m, 0, 33, 25, 0xffb066, 1, 9);
    m.spawn = { x: 22, z: 3, l: 0, yaw: 0 }; m.extract = { x: 22, z: 42, l: 0 }; m.starts = [[22, 3], [2, 22], [42, 22], [22, 42]];
    m.zones.push({ name: 'Crossroads', l: 0, x: 22, z: 22 }, { name: 'Back alley', l: 0, x: 27, z: 10 }, { name: 'Play yard', l: 0, x: 39, z: 30 });
    m.sky = { top: 0x5f6f78, bot: 0xb9a988, sun: 0xffd2a0, int: 1.1, fog: 0x9c9a88, near: 18, far: 70 }; return m;
  },
  school() {
    const m = new GameMap('school', 44, 42, 2), r = new RNG('alderman'); m.fill(0, 0, 0, 43, 41, M.grass); outer(m, 0);
    const X0 = 4, Z0 = 4, X1 = 37, Z1 = 33, ext = M.brick, wall = M.block;
    const rooms = [[4, 4, 9, 8], [10, 4, 15, 8], [16, 4, 21, 8], [22, 4, 27, 8], [28, 4, 32, 8], [33, 4, 37, 8], [4, 11, 11, 14], [4, 15, 11, 18], [30, 11, 37, 14], [30, 15, 37, 18], [4, 19, 9, 23], [10, 19, 15, 23], [16, 19, 21, 23], [22, 19, 27, 23], [28, 19, 32, 23], [33, 19, 37, 23]];
    const kinds = [['classroom', 'office', 'office', 'classroom', 'ward', 'classroom', 'classroom', 'storage', 'classroom', 'plant', 'storage', 'empty', 'empty', 'classroom', 'bath', 'classroom'],
      ['classroom', 'classroom', 'lab', 'lab', 'bath', 'classroom', 'office', 'classroom', 'classroom', 'storage', 'classroom', 'classroom', 'office', 'classroom', 'storage', 'classroom']];
    for (let L = 0; L < 2; L++) {
      m.fill(L, X0, Z0, X1, 23, M.lino, 1, wall, ext); m.walls(L, X0, Z0, X1, 23); m.fill(L, 14, 11, 27, 16, L ? 0 : M.grass, 0); m.walls(L, 14, 11, 27, 16);
      for (let x = 14; x <= 27; x += 2) { m.setEdge(L, x, 11, 3, W.WINDOW); m.setEdge(L, x, 16, 1, W.WINDOW); }
      for (const [a, b, c, e] of rooms) {
        m.walls(L, a, b, c, e); for (let x = a; x <= c; x++) if (b === 4 && x % 2) m.setEdge(L, x, b, 3, W.WINDOW);
        for (let z = b; z <= e; z++) if (z % 2) { if (a === X0) m.setEdge(L, a, z, 2, W.WINDOW); if (c === X1) m.setEdge(L, c, z, 0, W.WINDOW); }
      }
      for (const [a, b, c, e] of rooms) {
        if (b === 4) { m.door(L, a + 1, e, 1); if (c - a > 4) m.setEdge(L, c - 1, e, 1, W.ARCH); } else if (b >= 19) { m.door(L, a + 1, b, 3); m.door(L, c - 1, b, 3); } else if (a === 4) m.door(L, c, b + 1, 0); else m.door(L, a, b + 1, 2);
      }
    }
    m.stairs(0, 13, 12, 1); m.stairs(0, 28, 12, 1); m.door(0, 18, 11, 3); m.door(0, 22, 16, 1);
    // gymnasium (double height) and cafeteria wing
    m.fill(0, 4, 24, 18, Z1, M.wood, 2, M.block, ext); m.fill(1, 4, 24, 18, Z1, 0, 1, M.block, ext); for (const L of [0, 1]) { m.walls(L, 4, 24, 18, Z1); if (L) for (let x = 5; x < 18; x += 3) m.setEdge(L, x, Z1, 1, W.WINDOW); }
    m.fill(0, 19, 24, X1, Z1, M.tile, 1, M.plaster, ext); m.walls(0, 19, 24, X1, Z1); for (let x = 20; x < X1; x += 2) m.setEdge(0, x, Z1, 1, W.WINDOW);
    for (const x of [11, 12]) m.setEdge(0, x, 23, 1, W.ARCH); for (const x of [20, 25, 30]) m.door(0, x, 23, 1); m.setEdge(0, 18, 29, 0, W.ARCH);
    m.door(0, 12, Z1, 1); m.door(0, 28, Z1, 1); m.door(0, X0, 9, 2); m.door(0, X1, 9, 0);
    for (let L = 0; L < 2; L++) rooms.forEach(([a, b, c, e], n) => { const kind = kinds[L][n]; furnish(m, L, { x0: a, z0: b, x1: c, z1: e }, kind, r); m.zones.push({ name: `${L ? 'Upper' : 'Lower'} ${kind}`, l: L, x: (a + c) >> 1, z: (b + e) >> 1, indoor: true }); if (r.chance(.4)) lamp(m, L, (a + c) >> 1, (b + e) >> 1, 0xdfeaff, .9, 7, r.chance(.5)); });
    for (let z = 25; z < 33; z += 2) m.prop('bleacher', 0, 5, z); m.prop('pillar', 0, 11, 29); for (const [x, z] of [[8, 26], [15, 26], [8, 32], [15, 32]]) m.prop('crate', 0, x, z);
    for (let x = 22; x < 36; x += 3) for (const z of [27, 30]) m.prop('table', 0, x, z); for (let x = 31; x < 36; x++) m.prop('counter', 0, x, 24, 3);
    for (const L of [0, 1]) for (const x of [7, 20, 33]) { lamp(m, L, x, 9, 0xdfeaff, .8, 8, x === 20); if (x === 20) lamp(m, L, x, 17, 0xdfeaff, .7, 8, true); }
    lamp(m, 0, 11, 28, 0xffc27a, 1.1, 12); lamp(m, 0, 28, 28, 0xdfeaff, 1, 11, true);
    scatter(m, 0, r, ['tree', 'bush', 'bush', 'rock'], 45, 1, 1, 41, 39, [M.grass]); m.zones.push({ name: 'Gymnasium', l: 0, x: 11, z: 27, indoor: true }, { name: 'Cafeteria', l: 0, x: 27, z: 28, indoor: true }, { name: 'Courtyard', l: 0, x: 20, z: 14 });
    m.spawn = { x: 12, z: 37, l: 0, yaw: Math.PI }; m.extract = { x: 40, z: 10, l: 0 }; m.starts = [[12, 37], [40, 10], [2, 9], [28, 37]];
    m.sky = { top: 0x46525f, bot: 0x8c97a0, sun: 0xcdd9e6, int: .85, fog: 0x7d868c, near: 14, far: 60 }; return m;
  },
  industrial() {
    const m = new GameMap('industrial', 50, 42, 2), r = new RNG('kettleworks'); m.fill(0, 0, 0, 49, 41, M.concrete); m.fill(0, 0, 18, 49, 22, M.asphalt); outer(m, 0);
    warehouse(m, 3, 3, 15, 13, r); warehouse(m, 30, 25, 16, 13, r);
    building(m, { x: 22, z: 3, w: 12, d: 10, floors: 2, kinds: [['office', 'office', 'storage', 'bath'], ['office', 'plant', 'office', 'ward']], name: 'Offices', floor: M.carpet, ext: M.brick, wall: M.plaster, doors: [{ x: 33, z: 6, s: 0 }], lit: .5, lamp: 0xcfe4ff }, r);
    building(m, { x: 3, z: 26, w: 10, d: 9, floors: 1, kinds: ['plant', 'storage', 'plant'], min: 4, name: 'Pump house', floor: M.concrete, ext: M.block, wall: M.block, doors: [{ x: 12, z: 30, s: 0 }, { x: 5, z: 26, s: 3 }], win: .2, lit: .8, lamp: 0xff9a50 }, r);
    for (const [x, z] of [[38, 4], [39, 4], [41, 7], [42, 7], [38, 11], [39, 11], [44, 12], [17, 27], [18, 27], [21, 31], [22, 31], [18, 35], [24, 26], [25, 26], [25, 36]]) m.prop('container', 0, x, z);
    for (const [x, z] of [[20, 37], [27, 32], [46, 9], [36, 14], [16, 31]]) m.prop(r.pick(['tank', 'machine']), 0, x, z); car(m, 0, 10, 19, 0); car(m, 0, 27, 20, 0); car(m, 0, 41, 19, 0); m.prop('generator', 0, 20, 14); m.prop('sign', 0, 22, 17);
    // crane deck: ladder access
    m.fill(1, 43, 14, 45, 15, M.metal, 0); m.walls(1, 43, 14, 45, 15, W.LOW); m.setEdge(1, 43, 15, 1, W.NONE); for (const x of [43, 45]) m.prop('pillar', 0, x, 14, -1, { force: true }); m.prop('ladder', 0, 43, 16, 3, { force: true }); m.prop('crate', 1, 45, 14, -1, { force: true });
    scatter(m, 0, r, ['barrel', 'pallet', 'crate', 'rubble', 'bush'], 38);
    fence(m, 0, 36, 2, 36, 12, [4, 8]); lamp(m, 0, 24, 20, 0xffb066, 1.4, 12); lamp(m, 0, 40, 16, 0xffb066, 1.1, 10, true); lamp(m, 0, 8, 21, 0xcfe4ff, 1, 10);
    m.zones.push({ name: 'Loading road', l: 0, x: 24, z: 20 }, { name: 'Container yard', l: 0, x: 40, z: 9 }, { name: 'Tank farm', l: 0, x: 22, z: 34 });
    m.spawn = { x: 2, z: 20, l: 0, yaw: Math.PI / 2 }; m.extract = { x: 46, z: 20, l: 0 }; m.starts = [[2, 20], [46, 20], [24, 38], [44, 3]];
    m.sky = { top: 0x53473e, bot: 0xb0835a, sun: 0xffae6a, int: 1, fog: 0x8f7358, near: 16, far: 66 }; return m;
  },
  forest() {
    const G = 1, m = new GameMap('forest', 48, 48, 3, G), r = new RNG('thornfield'); m.fill(G, 0, 0, 47, 47, M.grass); outer(m, G);
    const trail = (x0, z0, x1, z1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)); for (let k = 0; k <= n; k++) { const x = Math.round(x0 + (x1 - x0) * k / n), z = Math.round(z0 + (z1 - z0) * k / n); for (const [a, b] of [[0, 0], [1, 0], [0, 1]]) m.floor[m.i(G, x + a, z + b)] = M.dirt; } };
    trail(4, 44, 12, 34); trail(12, 34, 20, 30); trail(20, 30, 23, 28); trail(34, 20, 43, 8); trail(12, 34, 8, 16); trail(8, 16, 16, 12); trail(24, 32, 40, 40); trail(40, 40, 42, 22);
    // sublevel first, then the hall above it, so the linking stairs cut through both
    building(m, { l: 0, x: 18, z: 14, w: 16, d: 13, floors: 1, hall: true, noHallDoors: true, kinds: ['plant', 'lab', 'storage', 'infested', 'ward'], min: 4, name: 'Sublevel', floor: M.concrete, ext: M.block, wall: M.block, win: 0, lit: .7, lamp: 0x8fd8c0 }, r);
    building(m, { l: G, x: 18, z: 14, w: 16, d: 13, floors: 2, kinds: [['lab', 'office', 'lab', 'storage', 'ward'], ['office', 'lab', 'bedroom', 'lab']], min: 4, name: 'Research hall', floor: M.tile, ext: M.block, wall: M.plaster, win: .45, doors: [{ x: 33, z: 20, s: 0 }, { x: 27, z: 26, s: 1 }], lit: .5, lamp: 0xbfe8dc, stairsDown: [[0, 18, 25, 3]] }, r);
    building(m, { l: G, x: 5, z: 8, w: 6, d: 6, kinds: ['plant', 'storage'], min: 3, name: 'Maintenance shed', floor: M.concrete, ext: M.metal, wall: M.metal, doors: [{ x: 10, z: 10, s: 0 }, { x: 7, z: 13, s: 1 }], lit: .9 }, r);
    building(m, { l: G, x: 37, z: 33, w: 7, d: 6, kinds: ['ward', 'office'], min: 3, name: 'Field clinic', floor: M.lino, ext: M.siding, doors: [{ x: 37, z: 35, s: 2 }, { x: 40, z: 38, s: 1 }], lit: .7 }, r);
    building(m, { l: G, x: 38, z: 10, w: 6, d: 6, kinds: ['garage', 'storage'], min: 3, name: 'Vehicle bay', floor: M.concrete, ext: M.metal, wall: M.metal, doors: [{ x: 38, z: 12, s: 2 }, { x: 41, z: 15, s: 1 }], lit: .7 }, r);
    // fire-watch platform reached by ladder
    m.fill(G + 1, 10, 26, 12, 28, M.wood, 0); m.walls(G + 1, 10, 26, 12, 28, W.LOW); m.setEdge(G + 1, 11, 28, 1, W.NONE); for (const [x, z] of [[10, 26], [12, 26], [10, 28], [12, 28]]) m.prop('pillar', G, x, z, -1, { force: true }); m.prop('ladder', G, 11, 29, 3, { force: true }); m.prop('crate', G + 1, 12, 26, -1, { force: true });
    m.prop('tank', G, 35, 17); m.prop('generator', G, 16, 22); m.prop('pump', G, 16, 18); car(m, G, 44, 24, 1); scatter(m, G, r, ['tree', 'tree', 'tree', 'tree', 'bush', 'bush', 'log', 'rock'], 210, 1, 1, 45, 45, [M.grass]);
    lamp(m, G, 17, 28, 0xbfe8dc, 1.1, 10); lamp(m, G, 35, 21, 0xffc27a, 1.1, 10, true); lamp(m, G, 11, 11, 0xffc27a, .8, 7);
    m.zones.push({ name: 'Fire-watch', l: G, x: 11, z: 30 }, { name: 'Trail fork', l: G, x: 12, z: 34 }, { name: 'North trail', l: G, x: 42, z: 8 });
    m.spawn = { x: 4, z: 44, l: G, yaw: Math.PI - .6 }; m.extract = { x: 43, z: 7, l: G }; m.starts = [[4, 44], [43, 7], [42, 43], [4, 4]];
    m.sky = { top: 0x2f4a48, bot: 0x8fa894, sun: 0xd8eacb, int: .8, fog: 0x6f8678, near: 8, far: 46 }; return m;
  },
  infested() {
    const m = new GameMap('infested', 34, 30, 3), r = new RNG('marlow-arms'); m.fill(0, 0, 0, 33, 29, M.moss); outer(m, 0);
    building(m, { x: 4, z: 5, w: 24, d: 19, floors: 3, kinds: [['infested', 'living', 'storage', 'infested', 'kitchen', 'empty'], ['bedroom', 'infested', 'bath', 'bedroom', 'infested', 'living'], ['infested', 'ward', 'infested', 'storage', 'empty']], min: 4, name: 'Marlow Arms', floor: M.moss, wall: M.paper, ext: M.brick, win: .18, arch: true, lit: .28, lamp: 0x69d8b4, doors: [{ x: 27, z: 14, s: 0 }, { x: 16, z: 23, s: 1 }, { x: 20, z: 5, s: 3, locked: true }] }, r);
    for (let l = 0; l < 3; l++) for (let k = 0, t = 0; k < 9 && t < 80; t++) { const x = r.int(7, 26), z = r.int(6, 22); if (m.prop(r.pick(['growth', 'rubble', 'tumor']), l, x, z)) k++; }
    scatter(m, 0, r, ['bush', 'rubble', 'tree', 'growth'], 34); car(m, 0, 30, 20, 1); lamp(m, 0, 29, 14, 0x69d8b4, 1, 8);
    m.zones.push({ name: 'Front steps', l: 0, x: 29, z: 14 }); m.hazardous = true;
    m.spawn = { x: 30, z: 26, l: 0, yaw: Math.PI + .6 }; m.extract = { x: 2, z: 3, l: 0 }; m.starts = [[30, 26], [2, 3], [30, 3], [2, 26]];
    m.sky = { top: 0x0d1b1c, bot: 0x24403a, sun: 0x8fd0c0, int: .3, fog: 0x122321, near: 4, far: 30 }; return m;
  },
  hideout() {
    const m = new GameMap('hideout', 16, 13, 2); m.fill(0, 1, 1, 13, 10, M.wood, 2, M.brick, M.brick); m.fill(1, 1, 1, 13, 10, 0, 1, M.brick, M.brick);
    for (const l of [0, 1]) m.walls(l, 1, 1, 13, 10); for (let x = 2; x < 13; x += 2) { m.setEdge(1, x, 1, 3, W.WINDOW); m.setEdge(1, x, 10, 1, W.WINDOW); }
    const f = { force: true }; m.prop('board', 0, 6, 1, 3, f); m.prop('workbench', 0, 1, 4, 2, f); m.prop('upgrader', 0, 1, 7, 2, f); m.prop('couch', 0, 9, 7, -1, { rot: 0, ...f }); m.prop('bench', 0, 4, 10, 1, f);
    for (const x of [11, 12]) m.prop('locker', 0, x, 10, 1, { ...f, noloot: true }); m.prop('shelf', 0, 1, 10, 1, { ...f, noloot: true }); m.prop('barrel', 0, 13, 1, -1, f); m.prop('crate', 0, 12, 1, -1, { ...f, noloot: true }); m.prop('lamp', 0, 10, 10, 1, f);
    lamp(m, 0, 6, 3, 0xffb066, 1.5, 8); lamp(m, 0, 2, 6, 0xffa050, 1.4, 7); lamp(m, 0, 11, 6, 0xffc890, 1.4, 8); lamp(m, 0, 7, 9, 0xff9a50, .9, 6);
    // people live here: bunks along the east wall, a table with supper on it, a corner to read in, what they carried in
    const q = { ...f, noloot: true }; for (const z of [3, 5]) m.prop('cot', 0, 13, z, 0, q); m.prop('suitcase', 0, 13, 8, 0, q); m.prop('boxes', 0, 12, 4, -1, q); m.prop('bookcase', 0, 8, 10, 1, q); m.prop('sofa', 0, 7, 10, 1, q); m.prop('table', 0, 10, 4, -1, q); m.prop('chair', 0, 9, 4, -1, { rot: 1, ...q }); m.prop('chair', 0, 11, 4, -1, { rot: 3, ...q }); m.prop('cabinet', 0, 9, 1, 3, q); m.prop('stove', 0, 10, 1, 3, q); m.prop('nightstand', 0, 13, 6, 0, q); m.prop('planter', 0, 3, 1, 3, q); m.prop('toolbox', 0, 1, 2, 2, q);
    const dc = (id, x, z, o) => deco(m, id, 0, x * C, z * C, o); for (const [id, x, z, r] of [['rug', 7, 7.6, 0], ['rug', 12.6, 4.6, 1.57], ['pillow', 13.2, 3.3, 1], ['pillow', 13.3, 5.4, 2], ['paper', 5.2, 2.2, 0], ['paper', 8.1, 2.4, 1], ['bottle', 12.2, 7.4, 0], ['box', 2.4, 10.3, .5], ['tyre', 13.2, 9.6, 0], ['bike', 12.6, 8.9, 1.2], ['cans', 9.6, 2.2, .4]]) dc(id, x, z, { r });
    for (const [id, x, y, tilt] of [['picture', 4.2, 1.5, .05], ['picture', 8.6, 1.55, -.04], ['clock', 9.7, 2.1, 0]]) dc(id, x, 1.07, { y, tilt }); for (const [x, y] of [[6.2, 1.5], [9.3, 1.6]]) dc('picture', x, 10.93, { y, r: Math.PI, tilt: .03 });
    m.spawn = { x: 6, z: 7, l: 0, yaw: Math.PI }; m.sky = { top: 0x1c262b, bot: 0x3d4a46, sun: 0xffc890, int: .35, fog: 0x1a2022, near: 12, far: 40 }; return m;
  },
  county() {
    const m = new GameMap('county', 88, 88, 2), r = new RNG('hollis-county'); m.fill(0, 0, 0, 87, 87, M.grass); for (const a of [28, 58]) { m.fill(0, a, 0, a + 3, 87, M.asphalt); m.fill(0, 0, a, 87, a + 3, M.asphalt); } outer(m, 0);
    for (const [x, z] of [[5, 5], [16, 6], [6, 17], [17, 18], [36, 6], [46, 7], [66, 36], [76, 38], [67, 47], [6, 66], [17, 68]]) house(m, x, z, r); shops(m, 36, 18, r); shops(m, 5, 36, r); shops(m, 64, 76, r);
    warehouse(m, 64, 5, 15, 13, r); warehouse(m, 35, 64, 16, 13, r); building(m, { x: 36, z: 36, w: 18, d: 16, floors: 2, kinds: [['classroom', 'office', 'classroom', 'storage'], ['classroom', 'lab', 'ward', 'classroom']], min: 5, name: 'Schoolhouse', floor: M.lino, wall: M.block, ext: M.brick, doors: [{ x: 53, z: 42, s: 0 }] }, r);
    building(m, { x: 66, z: 64, w: 12, d: 9, floors: 1, kinds: ['ward', 'lab', 'storage'], min: 4, name: 'County clinic', floor: M.tile, ext: M.siding, doors: [{ x: 66, z: 68, s: 2 }, { x: 72, z: 72, s: 1 }] }, r); building(m, { x: 6, z: 46, w: 10, d: 8, floors: 1, kinds: ['plant', 'garage'], min: 4, name: 'Depot', floor: M.concrete, ext: M.metal, wall: M.metal, doors: [{ x: 15, z: 50, s: 0 }, { x: 9, z: 46, s: 3 }] }, r);
    for (let k = 4; k < 80; k += 13) { car(m, 0, 29 + (k % 2), k, 1); car(m, 0, k, 59 + (k % 2), 0); } scatter(m, 0, r, ['tree', 'tree', 'bush', 'rock', 'log', 'crate', 'barrel'], 330, 1, 1, 85, 85, [M.grass]);
    m.zones.push({ name: 'West crossing', l: 0, x: 30, z: 30 }, { name: 'East crossing', l: 0, x: 60, z: 60 }, { name: 'Commons', l: 0, x: 45, z: 59 });
    m.spawn = { x: 30, z: 30, l: 0, yaw: 0 }; m.extract = { x: 60, z: 60, l: 0 }; m.starts = []; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; m.starts.push([Math.round(43 + Math.cos(a) * 39), Math.round(43 + Math.sin(a) * 39)]); }
    m.sky = { top: 0x5a6a70, bot: 0xb5a58a, sun: 0xffdbb0, int: 1.1, fog: 0x9a988a, near: 20, far: 80 }; return m;
  },
};
export const MAP_INFO = {
  neighborhood: { name: 'Foxglove Row', desc: 'Two streets of homes going back to seed.' }, school: { name: 'Alderman School', desc: 'Two floors of classrooms around a walled courtyard.' },
  industrial: { name: 'Kettle Works', desc: 'Warehouses, pump house and a container yard.' }, forest: { name: 'Thornfield Station', desc: 'A woodland research hall with a sublevel.' },
  infested: { name: 'Marlow Arms', desc: 'A drowned-dark apartment block the bloom has claimed.' }, county: { name: 'Hollis County', desc: 'Open country for battle royale.' }, hideout: { name: 'The Lantern', desc: 'Your shelter.' },
};
// Fresh mutable instance each time: doors and windows carry state.
export function loadMap(id) {
  if (!BUILD[id]) throw new Error('no map ' + id);
  const m = BUILD[id](); m.id = id; m.finalize();
  const near = (z) => { if (m.reach[m.i(z.l, z.x, z.z)]) return true; for (let rad = 1; rad < 4; rad++) for (let a = -rad; a <= rad; a++) for (let b = -rad; b <= rad; b++) { const x = z.x + a, q = z.z + b; if (m.inB(x, q) && m.reach[m.i(z.l, x, q)]) { z.x = x; z.z = q; return true; } } return false; };
  m.zones = m.zones.filter(near); if (m.extract) near(m.extract); m.starts = (m.starts || [[m.spawn.x, m.spawn.z]]).map(([x, z]) => { const q = { x, z, l: m.ground }; near(q); return [q.x, q.z]; });
  return m;
}
export const ENCOUNTER_MAPS = ['neighborhood', 'school', 'industrial', 'forest', 'infested'];
