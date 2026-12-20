// Physical props. w/d/h in metres. nav: blocks AI cells. loot: container table. sight: blocks vision.
const P = (w, d, h, o = {}) => ({ w, d, h, nav: true, ...o });
export const PROPS = {
  couch: P(1.4, .8, .8), bed: P(1.3, 1.4, .6), table: P(1.2, .9, .75), desk: P(1.1, .6, .75, { loot: 'drawer' }),
  chair: P(.5, .5, .5, { nav: false }), dresser: P(1.1, .5, 1.0, { loot: 'drawer' }), cabinet: P(1.0, .5, 1.9, { loot: 'cabinet', sight: true }),
  fridge: P(.8, .7, 1.8, { loot: 'cabinet', sight: true }), counter: P(1.4, .6, .95, { loot: 'drawer' }), shelf: P(1.4, .5, 2.0, { loot: 'shelf', sight: true }),
  locker: P(.9, .5, 1.9, { loot: 'cabinet', sight: true }), medcab: P(.7, .3, 1.6, { loot: 'medical', nav: false }), toolbox: P(1.0, .6, .9, { loot: 'tools' }),
  crate: P(1.2, 1.2, 1.2, { loot: 'crate' }), pallet: P(1.3, 1.3, 1.25), barrel: P(.6, .6, 1.0), container: P(1.5, 1.5, 2.5, { sight: true }),
  car: P(1.5, 1.5, 1.2, { loot: 'trunk' }), carBody: P(1.5, 1.5, 1.2), tree: P(.6, .6, 6, { sight: true }), bush: P(1.2, 1.2, 1.1, { nav: false, soft: true }),
  log: P(1.5, .5, .5), rock: P(1.3, 1.3, 1.0), machine: P(1.4, 1.4, 2.1, { sight: true }), tank: P(1.4, 1.4, 2.6, { sight: true }),
  console: P(1.3, .6, 1.1, { loot: 'tools' }), labtable: P(1.4, .8, .95, { loot: 'medical' }), rubble: P(1.4, 1.4, 1.1), growth: P(1.4, 1.4, 1.6, { sight: true }),
  pillar: P(.6, .6, 3, { sight: true }), bleacher: P(1.5, 1.5, .5, { nav: false }), bench: P(1.4, .5, .45, { nav: false }), lamp: P(.2, .2, 2.9, { nav: false }),
  ladder: P(.6, .12, 3.2, { nav: false, climb: true }), sign: P(1.2, .15, 2.2, { nav: false }), generator: P(1.2, .9, 1.1), bed2: P(.9, 1.4, .5),
  workbench: P(1.5, .7, .95, { station: 'craft' }), upgrader: P(1.5, .7, 1.0, { station: 'upgrade' }), board: P(1.5, .1, 2.0, { nav: false, station: 'board' }),
  switchbox: P(.5, .2, 1.5, { nav: false }), tumor: P(1.2, 1.2, 1.0), swing: P(1.5, .6, 2, {}), pump: P(1, .7, 1.7),
};
