// Development helper: an emulated Quest (iwer) driven from the console. Not loaded by the game.
import * as THREE from 'three';
const load = (u) => new Promise((ok, bad) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = bad; document.head.append(s); });
export async function start(kind = 'metaQuest3') {
  await load('/node_modules/iwer/build/iwer.js'); const X = window.IWER, d = (window.xrd = new X.XRDevice(X[kind], { stereoEnabled: false })); Object.defineProperty(Navigator.prototype, 'xr', { value: undefined, configurable: true, writable: true }); d.installRuntime(); d.stereoEnabled = false; window.xrNative = String(navigator.xr?.requestSession).includes('native');
  d.position.set(0, 1.65, 0); const s = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }); await window.game.renderer.xr.setSession(s); d.primaryInputMode = 'controller'; await frames(30); return d;
}
export const frames = (n = 2) => new Promise((r) => { const s = window.game.renderer.xr.getSession(), f = () => (n-- <= 0 ? setTimeout(r, 0) : s.requestAnimationFrame(f)); f(); });
export const ctl = (side) => window.xrd.controllers[side];
// Hand pose relative to the head: metres right/up/forward, with pitch/yaw/roll in radians.
export function pose(side, r, u, f, pitch = 0, yaw = 0, roll = 0) { const d = window.xrd, c = ctl(side); c.position.set(d.position.x + r, d.position.y + u, d.position.z - f); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')); c.quaternion.set(q.x, q.y, q.z, q.w); }
export const btn = (side, id, v) => ctl(side).updateButtonValue(id, v);
export async function glide(side, a, b, n = 10, rot = []) { for (let i = 0; i <= n; i++) { const k = i / n; pose(side, ...a.map((v, j) => v + (b[j] - v) * k), ...rot); await frames(1); } }
Object.assign(window, { xr: { start, frames, ctl, pose, btn, glide } });
// Put a hand at a world position (keeps its rotation unless given).
export async function to(side, v, n = 6, rot = null) { const c = ctl(side), g = window.game, a = new THREE.Vector3(c.position.x, c.position.y, c.position.z), b = g.player.rig.worldToLocal(new THREE.Vector3(v.x, v.y, v.z)); if (rot) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2] || 0, 'YXZ')); c.quaternion.set(q.x, q.y, q.z, q.w); } const off = g.player.hands[side].pos.clone(); g.player.rig.worldToLocal(off).sub(a); for (let i = 1; i <= n; i++) { const p = a.clone().lerp(b, i / n); c.position.set(p.x - off.x * 1, p.y - off.y, p.z - off.z); await frames(1); } await frames(2); return g.player.hands[side].pos.distanceTo(v); }
export async function grip(side, on = 1) { btn(side, 'squeeze', on); await frames(4); }
export async function trig(side) { btn(side, 'trigger', 1); await frames(3); btn(side, 'trigger', 0); await frames(3); }
Object.assign(window.xr, { to, grip, trig });
