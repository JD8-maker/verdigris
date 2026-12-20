// Prints reachability of every map; `node tools/mapcheck.mjs school` draws one as ASCII.
import { loadMap, MAP_INFO } from '../src/world/maps.js';
for (const id of Object.keys(MAP_INFO)) {
  const t = Date.now(), m = loadMap(id);
  const per = Array.from({ length: m.levels }, (_, l) => { let f = 0, r = 0; for (let i = l * m.w * m.d; i < (l + 1) * m.w * m.d; i++) if ((m.floor[i] || m.stair[i]) && !m.block[i]) { f++; if (m.reach[i]) r++; } return `${r}/${f}`; });
  console.log(id.padEnd(13), Date.now() - t + 'ms', 'reach', per.join(' '), 'props', m.props.length, 'loot', m.props.filter((p) => p.loot).length, 'doors', m.doors.length, 'win', m.windows.length, 'zones', m.zones.length, 'extract', !m.extract || !!m.reach[m.i(m.extract.l, m.extract.x, m.extract.z)]);
  if (process.argv[2] === id) for (let l = 0; l < m.levels; l++) { for (let z = 0; z < m.d; z++) { let s = ''; for (let x = 0; x < m.w; x++) { const i = m.i(l, x, z); s += m.stair[i] ? '/' : !m.floor[i] ? ' ' : m.block[i] ? '#' : m.reach[i] ? (m.indoor[i] ? 'o' : '.') : 'X'; } console.log(s); } console.log('-----'); }
}
