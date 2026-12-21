// Development helper: in the page console, `const v = await import('./tools/view.js')`, then v.go('neighborhood', 9, 8.6, 2).
const g = window.game;
export function go(map, x, z, yaw = 0, pitch = 0, y = null, o = {}) {
  document.getElementById('overlay').style.display = 'none'; if (g.map.id !== map || o.type || o.fresh) g.startCoopLocal({ map, type: o.type || (map === 'neighborhood' ? 'errand' : 'scavenge'), fac: o.fac || 'bloom', tier: o.tier || 1, companion: null });
  const s = g.session.sim; if (!o.keep) { s.npcs.length = 0; s.queue.length = 0; } const p = g.player; p.place(x * 1.5, y ?? g.map.ground * 3, z * 1.5, yaw); p.pitch = pitch; if (g.screens.hud) g.screens.hud.mesh.visible = !!o.hud; return s;
}
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
window.go = go; window.wait = wait;
