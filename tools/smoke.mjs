import { Sim } from '../src/sim/sim.js';
for (const type of ['assault','capture','holdout','hunted','scavenge','blackout','escort','silence','boss']) {
  const t0=Date.now(); const s = new Sim({ map: type==='boss'?'school':'neighborhood', seed: 7, type, fac:'bloom', tier:2, boss:'carillon', players:[{char:'survivor'}], companion: type==='holdout'?'harrow':null });
  const p=s.players[0]; p.god=true; let steps=0;
  for (let i=0;i<60*120;i++){ s.step(1/60); steps++; if(s.over)break; }
  console.log(type.padEnd(9), 'npcs', s.npcs.length, 'alerted', s.npcs.filter(n=>n.tgt).length, 'states', [...new Set(s.npcs.map(n=>n.state))].join(','), '|', s.obj.text,'-',s.obj.sub, '|', Date.now()-t0,'ms', s.over?JSON.stringify(s.over):'');
}
