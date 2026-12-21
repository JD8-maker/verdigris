// Physical props. w/d/h in metres, front faces +z at rot 0. nav: blocks AI cells. sight: blocks vision.
// loot: which table a container rolls on. parts: the pieces that physically move. Each part has a kind
// (drawer slides along +z by `tr`, door/lid turns about pivot `piv` by `ang`), a handle point `h` where a
// hand grabs it, and `in`, where found items lie. spots: open shelves where items sit in plain view.
const P = (w, d, h, o = {}) => ({ w, d, h, nav: true, ...o });
const drawer = (x, y, z, inY, tr, node) => ({ k: 'drawer', h: [x, y, z], in: [x, inY, z - tr * .55 - .06], tr, node });
const DR = .82, deskX = .52;
export const PROPS = {
  couch: P(1.45, .68, .8), sofa: P(1.45, .68, .7), bed: P(1.4, .84, .75), table: P(1.3, .66, .55),
  desk: P(1.44, .92, .79, { loot: 'drawer', parts: [[-deskX, .63], [-deskX, .47], [-deskX, .3], [deskX, .63], [deskX, .47], [deskX, .3]].map(([x, y], i) => drawer(x, y, .47, y - .05, .36, 'metal_office_desk_drawer_0' + [4, 5, 6, 1, 2, 3][i])) }),
  schooldesk: P(.72, .55, .88, { nav: false }), chair: P(.43, .52, .5, { nav: false }), schoolchair: P(.5, .6, .5, { nav: false }),
  dresser: P(1.42, .74, .9, { loot: 'drawer', parts: [[-.55, .78], [0, .78], [.55, .78], [-.55, .35], [0, .35], [.55, .35]].map(([x, y], i) => drawer(x * DR, y * DR, .39, (y - .17) * DR, .3, 'vintage_wooden_drawer_01_drawer0' + (i + 1))) }),
  nightstand: P(.5, .5, .62, { loot: 'drawer', nav: false, parts: [drawer(0, .51, .27, .495, .24, 'painted_wooden_nightstand_drawer')] }),
  cabinet: P(1.2, .56, 1.18, { loot: 'cabinet', parts: [drawer(-.28, 1.02, .29, .945, .24, 'painted_wooden_cabinet_drawer_01'), drawer(.27, 1.02, .29, .945, .24, 'painted_wooden_cabinet_drawer_02'),
    { k: 'door', h: [-.05, .55, .27], in: [-.28, .19, .05], piv: [-.56, 0, .23], ang: -1.9, node: 'painted_wooden_cabinet_door_01' }, { k: 'door', h: [.06, .55, .28], in: [.28, .19, .05], piv: [.57, 0, .23], ang: 1.9, node: 'painted_wooden_cabinet_door_02' }] }),
  fridge: P(.76, .7, 1.75, { loot: 'fridge', sight: true, parts: [{ k: 'door', h: [.3, 1.05, .39], in: [0, .92, .05], piv: [-.37, 0, .33], ang: -1.8 }] }),
  counter: P(1.4, .6, .92, { loot: 'kitchen', parts: [{ k: 'door', h: [-.08, .6, .32], in: [-.34, .13, .05], piv: [-.67, 0, .29], ang: -1.9 }, { k: 'door', h: [.08, .6, .32], in: [.34, .13, .05], piv: [.67, 0, .29], ang: 1.9 }] }),
  stove: P(.52, .62, .86), sink: P(.6, .48, .86, { nav: false }), toilet: P(.42, .68, .78, { nav: false }), bath: P(1.45, .72, .58),
  shelf: P(1.1, .5, 2.05, { loot: 'shelf', sight: true, spots: [[-.3, .66, .05], [.3, 1.17, .05], [.05, .15, .05]] }),
  bookcase: P(1.38, .58, 2.06, { loot: 'drawer', sight: true, spots: [[-.3, .86, .12], [.35, 1.24, .12]] }),
  locker: P(.9, .5, 1.9, { loot: 'cabinet', sight: true, parts: [{ k: 'door', h: [-.08, 1.05, .28], in: [-.23, .14, .02], piv: [-.44, 0, .25], ang: -1.8 }, { k: 'door', h: [.08, 1.05, .28], in: [.23, .14, .02], piv: [.44, 0, .25], ang: 1.8 }] }),
  medcab: P(.54, .16, 1.55, { loot: 'medical', nav: false, soft: true, parts: [{ k: 'door', h: [.2, 1.36, .13], in: [0, 1.2, .07], piv: [-.26, 0, .075], ang: -1.9, node: 'medical_box_lid' }] }),
  toolbox: P(1.2, .6, .82, { loot: 'tools', parts: [{ k: 'lid', h: [0, 1.0, .12], in: [0, .95, .02], piv: [0, .94, -.1], ang: -1.25, node: 'metal_toolbox_lid' }] }),
  crate: P(1.16, .54, .88, { loot: 'crate', parts: [{ k: 'lid', h: [0, .9, .26], in: [0, .56, 0], piv: [0, .85, -.25], ang: -1.3, node: 'wooden_crate_02_lid' }] }),
  mcrate: P(.82, .46, .3, { loot: 'ammo', nav: false, parts: [{ k: 'lid', h: [0, .28, .24], in: [0, .12, 0], piv: [0, .25, -.22], ang: -1.7, node: 'old_military_crate_lid_a' }] }),
  suitcase: P(.7, .56, .24, { loot: 'drawer', nav: false, parts: [{ k: 'lid', h: [0, .2, .28], in: [0, .08, 0], piv: [0, .13, -.27], ang: -1.8, node: 'vintage_suitcase_01_top' }] }),
  boxes: P(1.0, .9, .7), pallet: P(1.3, 1.3, 1.25), barrel: P(.58, .58, .87), container: P(1.5, 1.5, 2.5, { sight: true }),
  car: P(1.55, 1.9, 1.2), carBody: P(1.55, 1.9, 1.2), tree: P(.5, .5, 6, { sight: true }), bush: P(1.2, 1.2, 1.1, { nav: false, soft: true }),
  log: P(1.5, .5, .5), rock: P(1.3, 1.3, 1.0), machine: P(1.4, 1.4, 2.1, { sight: true }), tank: P(1.4, 1.4, 2.6, { sight: true }),
  console: P(1.3, .6, 1.1, { loot: 'tools', spots: [[0, 1.12, .1]] }), labtable: P(1.4, .8, .95, { loot: 'medical', spots: [[-.3, .97, .1], [.35, .97, 0]] }), rubble: P(1.4, 1.4, 1.1), growth: P(1.4, 1.4, 1.6, { sight: true }),
  pillar: P(.6, .6, 3, { sight: true }), bleacher: P(1.5, 1.5, .5, { nav: false }), bench: P(1.4, .5, .45, { nav: false }), lamp: P(.2, .2, 2.9, { nav: false }),
  ladder: P(.6, .12, 3.2, { nav: false, climb: true }), sign: P(1.2, .15, 2.2, { nav: false }), generator: P(1.2, .9, 1.1), bed2: P(.9, 1.4, .5),
  workbench: P(1.5, .7, .95, { station: 'craft' }), upgrader: P(1.5, .7, 1.0, { station: 'upgrade' }), board: P(1.5, .1, 2.0, { nav: false, station: 'board' }),
  switchbox: P(.5, .2, 1.5, { nav: false }), tumor: P(1.2, 1.2, 1.0), swing: P(1.5, .6, 2, {}), pump: P(1, .7, 1.7),
  // set dressing that tells you who lived here
  tv: P(.6, .46, .5, { nav: false }), wheelchair: P(.82, 1.08, .9, { nav: false }), cart: P(.6, .95, 1.0, { nav: false }), tyre: P(.6, .6, .2, { nav: false, soft: true }), trash: P(.52, .46, .3, { nav: false, soft: true }),
  streetlamp: P(.3, .3, 5, { nav: false }), barrier: P(1.55, .43, 1.1), utilbox: P(.52, .43, 1.12, { nav: false }), cot: P(.8, 1.4, .2, { nav: false, soft: true }), mailbox: P(.25, .4, 1.1, { nav: false }), planter: P(1.2, .4, .4, { nav: false }),
};
// Prop-local point (x right, y up, z front) to world.
export function propPoint(p, [x, y, z]) { const a = -p.rot * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); return { x: p.x + x * c + z * s, y: p.y + y, z: p.z - x * s + z * c }; }
// Where a found item lies given how far its part is open (drawers carry their contents with them).
export function partItem(p, i, k, side = 0) { const q = PROPS[p.type].parts[i]; return propPoint(p, [q.in[0] + side, q.in[1], q.in[2] + (q.k === 'drawer' ? q.tr * k : 0)]); }
// The handle follows the moving part.
export function partHandle(p, i, k) {
  const q = PROPS[p.type].parts[i]; let [x, y, z] = q.h;
  if (q.k === 'drawer') z += q.tr * k;
  else {
    const a = q.ang * k, c = Math.cos(a), s = Math.sin(a), [px, py, pz] = q.piv;
    if (q.k === 'door') { const dx = x - px, dz = z - pz; x = px + dx * c + dz * s; z = pz - dx * s + dz * c; } else { const dy = y - py, dz = z - pz; y = py + dy * c - dz * s; z = pz + dy * s + dz * c; }
  }
  return propPoint(p, [x, y, z]);
}
