// Turns a GameMap into a small number of draw calls: merged 8x8-cell chunks per floor with baked
// vertex lighting (a lit set and a blackout set), instanced props, doors and window glass.
import * as THREE from 'three';
import { C, FH, W } from '../world/map.js';
import { PROPS } from '../world/props.js';
import { worldMaterial } from './textures.js';
import { propGeometry, lampGeometry } from './models.js';
const CH = 8, TINT = [[1, 1, 1], [.9, .9, .92], [1, 1, 1], [1, 1, 1], [1, .95, .9], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, .98, .95], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]];

export class WorldView {
  constructor(map, atlas, quality = 'high') {
    this.map = map; this.group = new THREE.Group(); this.q = quality; const sky = map.sky; this.sun = new THREE.Vector3(.45, .8, .35).normalize();
    this.mat = worldMaterial(atlas); this.bakeLamps(); this.buildChunks(); this.buildProps(); this.buildDoors(); this.buildGlass(); this.buildGround(sky);
  }
  // Which lamps reach which cells (occlusion tested once per lamp per cell).
  bakeLamps() {
    const m = this.map; this.lampCells = new Map();
    m.lights.forEach((L, li) => { const r = Math.ceil(L.r / C) + 1, cx = Math.floor(L.x / C), cz = Math.floor(L.z / C); for (let lv = Math.max(0, L.l - 1); lv <= Math.min(m.levels - 1, L.l + 1); lv++) for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) { if (!m.inB(x, z)) continue; const p = { x: (x + .5) * C, y: lv * FH + 1.2, z: (z + .5) * C }; if (Math.hypot(p.x - L.x, p.z - L.z) > L.r + 1 || !(m.los({ x: L.x, y: L.y - .2, z: L.z }, p) || m.los({ x: L.x, y: L.y - .2, z: L.z }, { ...p, y: lv * FH + .3 }))) continue; const k = m.i(lv, x, z); if (!this.lampCells.has(k)) this.lampCells.set(k, []); this.lampCells.get(k).push(li); } });
  }
  light(x, y, z, nx, ny, nz) {
    const m = this.map, px = x + nx * .2, py = y + ny * .2 + .05, pz = z + nz * .2, cx = Math.floor(px / C), cz = Math.floor(pz / C), lv = Math.max(0, Math.min(m.levels - 1, Math.floor(py / FH))); const inB = m.inB(cx, cz), k = inB ? m.i(lv, cx, cz) : -1, indoor = inB && (m.indoor[k] > 0 || (lv > 0 && m.indoor[m.i(lv - 1, cx, cz)] === 1 && !m.floor[k]));
    const s = m.sky, sd = Math.max(0, nx * this.sun.x + ny * this.sun.y + nz * this.sun.z), sun = new THREE.Color(s.sun), lit = [0, 0, 0], dark = [0, 0, 0];
    let a = indoor ? .16 + (ny < -.5 ? -.04 : 0) : s.int * (.42 + .5 * sd + (ny > .5 ? .08 : 0)); const ad = indoor ? .045 : a * .4;
    for (let i = 0; i < 3; i++) { const c = [sun.r, sun.g, sun.b][i] * .6 + .4; lit[i] = a * c; dark[i] = ad * (i === 2 ? 1.2 : .9); }
    for (const li of this.lampCells.get(k) || []) { const L = m.lights[li], dx = L.x - px, dy = L.y - py, dz = L.z - pz, d = Math.hypot(dx, dy, dz); if (d > L.r) continue; const f = Math.max(0, (dx * nx + dy * ny + dz * nz) / d * .6 + .4), att = (1 - d / L.r) ** 2 * L.int * f * 1.25, c = new THREE.Color(L.color); lit[0] += c.r * att; lit[1] += c.g * att; lit[2] += c.b * att; }
    return [lit, dark];
  }
  buildChunks() {
    const m = this.map, chunks = new Map(); this.chunks = [];
    const get = (l, x, z) => { const key = `${l}:${Math.floor(x / CH)}:${Math.floor(z / CH)}`; let c = chunks.get(key); if (!c) { c = { p: [], n: [], uv: [], c: [], d: [], L: [], idx: [], l, cx: (Math.floor(x / CH) + .5) * CH * C, cz: (Math.floor(z / CH) + .5) * CH * C }; chunks.set(key, c); } return c; };
    const quad = (ch, v, nrm, layer, us = 1, ao = [1, 1, 1, 1]) => { // v: 4 corners CCW seen from the normal side
      const b = ch.p.length / 3, t = TINT[layer] || TINT[0], e1 = v[1].map((q, i) => q - v[0][i]), e2 = v[3].map((q, i) => q - v[0][i]), L1 = Math.hypot(...e1) / C * us, L2 = Math.hypot(...e2) / (nrm[1] ? C : FH / 2) * us;
      const ox = nrm[1] ? v[0][0] / C * us : (v[0][0] + v[0][2]) / C * us, oy = nrm[1] ? v[0][2] / C * us : v[0][1] / (FH / 2) * us;
      const uvs = [[ox, oy], [ox + L1, oy], [ox + L1, oy + L2], [ox, oy + L2]];
      v.forEach((q, i) => { ch.p.push(...q); ch.n.push(...nrm); ch.uv.push(...uvs[i]); const [lit, dk] = this.light(q[0], q[1], q[2], ...nrm); ch.c.push(...lit.map((a, j) => a * t[j] * ao[i])); ch.d.push(...dk.map((a, j) => a * t[j] * ao[i])); ch.L.push(layer); });
      ch.idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    const box = (ch, x0, y0, z0, x1, y1, z1, mx0, mx1, mz0, mz1, top = mx0) => { // faces -x,+x,-z,+z,+y,-y
      const ao0 = [.7, .7, 1, 1];
      if (mx0 >= 0) quad(ch, [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], [-1, 0, 0], mx0, 1, ao0); if (mx1 >= 0) quad(ch, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], mx1, 1, ao0);
      if (mz0 >= 0) quad(ch, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], mz0, 1, ao0); if (mz1 >= 0) quad(ch, [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], [0, 0, 1], mz1, 1, ao0);
      if (top >= 0) quad(ch, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top);
    };
    const corner = (l, x, z) => { let n = 0; for (const [k, a, b] of [['wn', x - 1, z], ['wn', x, z], ['ww', x, z - 1], ['ww', x, z]]) if (m.inB(a, b)) { const t = m[k][m.i(l, a, b)]; if (t === W.SOLID || t === W.BOARD) n++; } return 1 - Math.min(3, n) * .13; };
    for (let l = 0; l < m.levels; l++) for (let z = 0; z < m.d; z++) for (let x = 0; x < m.w; x++) {
      const i = m.i(l, x, z), f = m.floor[i], st = m.stair[i], y = l * FH, x0 = x * C, z0 = z * C, x1 = x0 + C, z1 = z0 + C, ch = get(l, x, z);
      if (st) { const d = (st - 1) >> 2, k = (st - 1) & 3; for (let s = 0; s < 2; s++) { const h0 = y + (k * 2 + s) * FH / 8, h1 = h0 + FH / 8, a = s * C / 2, b = a + C / 2; const r = d === 0 ? [x0 + a, z0, x0 + b, z1] : d === 1 ? [x0, z0 + a, x1, z0 + b] : d === 2 ? [x1 - b, z0, x1 - a, z1] : [x0, z1 - b, x1, z1 - a]; box(ch, r[0], y, r[1], r[2], h1, r[3], 4, 4, 4, 4, 4); } }
      else if (f) quad(ch, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], f, 1, [corner(l, x, z + 1), corner(l, x + 1, z + 1), corner(l, x + 1, z), corner(l, x, z)]);
      if ((f || st) && l > 0 && (m.floor[m.i(l - 1, x, z)] || m.stair[m.i(l - 1, x, z)]) && !(m.stair[m.i(l - 1, x, z)] && !f)) quad(ch, [[x0, y - .01, z0], [x1, y - .01, z0], [x1, y - .01, z1], [x0, y - .01, z1]], [0, -1, 0], 8);
      if (m.indoor[i] === 1 && (l + 1 >= m.levels || (!m.floor[m.i(l + 1, x, z)] && !m.stair[i] && m.indoor[m.i(l + 1, x, z)] !== 1))) { const yt = y + FH; quad(ch, [[x0, yt - .01, z0], [x1, yt - .01, z0], [x1, yt - .01, z1], [x0, yt - .01, z1]], [0, -1, 0], 8); quad(get(l, x, z), [[x0, yt + .02, z1], [x1, yt + .02, z1], [x1, yt + .02, z0], [x0, yt + .02, z0]], [0, 1, 0], m.xm[i] === 11 ? 11 : 3); }
      for (const k of ['ww', 'wn']) {
        const t = m[k][i]; if (!t) continue; const v = k === 'ww', a = v ? m.i(l, x - 1, z) : m.i(l, x, z - 1), inA = (v ? x : z) > 0, T = .07;
        const side = (own, other, okOther) => m.indoor[own] ? (m.wm[own] || 8) : okOther && m.indoor[other] ? (m.xm[other] || m.wm[other] || 9) : (m.xm[own] || m.xm[other] || (t === W.LOW ? 4 : 13));
        const mA = side(inA ? a : i, i, true), mB = side(i, inA ? a : i, inA), seg = (s0, s1, h0, h1, low) => { const top = low || h1 < FH ? (low ? 4 : mB) : -1; if (v) box(ch, x0 - T, y + h0, z0 + s0, x0 + T, y + h1, z0 + s1, mA, mB, mB, mB, top); else box(ch, x0 + s0, y + h0, z0 - T, x0 + s1, y + h1, z0 + T, mB, mB, mA, mB, top); };
        if (t === W.SOLID || t === W.BOARD) seg(0, C, 0, FH); else if (t === W.LOW) seg(0, C, 0, 1.05, true); else { seg(0, C, 2.2, FH); seg(0, .17, 0, 2.2); seg(C - .17, C, 0, 2.2); if (t === W.WINDOW) seg(.17, C - .17, 0, .9, true); }
      }
    }
    for (const c of chunks.values()) {
      if (!c.idx.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(c.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.c, 3)); g.setAttribute('cDark', new THREE.Float32BufferAttribute(c.d, 3)); g.setAttribute('layer', new THREE.Float32BufferAttribute(c.L, 1)); g.setIndex(c.idx); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, this.mat); mesh.matrixAutoUpdate = false; mesh.userData.chunk = c; this.group.add(mesh); this.chunks.push(mesh);
    }
  }
  lightAtPoint(x, y, z) { const [l, d] = this.light(x, y + .9, z, 0, 1, 0), a = [(l[0] + d[0] * 0) , l[1], l[2]]; return { lit: new THREE.Color(...a.map((q) => Math.min(1.6, q * 1.15 + .05))), dark: new THREE.Color(...d.map((q) => Math.min(1, q * 1.4 + .03))) }; }
  buildProps() {
    const m = this.map, by = new Map(); this.propInst = new Map(); this.lampMesh = null;
    for (const p of m.props) { if (!by.has(p.type)) by.set(p.type, []); by.get(p.type).push(p); }
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
    for (const [type, list] of by) {
      const geo = propGeometry(type, PROPS[type]); const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); const im = new THREE.InstancedMesh(geo, mat, list.length); im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      list.forEach((p, k) => { Q.setFromAxisAngle(Y, -p.rot * Math.PI / 2); P.set(p.x, p.y, p.z); M4.compose(P, Q, S); im.setMatrixAt(k, M4); const L = this.lightAtPoint(p.x, p.y, p.z); p._lit = L; im.setColorAt(k, L.lit); p._inst = [im, k]; });
      im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.frustumCulled = false; this.group.add(im); this.propInst.set(type, im);
    }
    if (m.lights.length) { const g = lampGeometry(), im = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: false }), m.lights.length); m.lights.forEach((L, k) => { M4.makeTranslation(L.x, L.y + .3, L.z); im.setMatrixAt(k, M4); im.setColorAt(k, new THREE.Color(L.color).multiplyScalar(1.4)); }); im.instanceColor.needsUpdate = true; im.frustumCulled = false; this.group.add(im); this.lampMesh = im; }
  }
  buildDoors() {
    const m = this.map; if (!m.doors.length) return; const g = new THREE.BoxGeometry(C - .36, 2.14, .05); g.translate((C - .36) / 2, 1.07, 0); const knob = new THREE.BoxGeometry(.06, .06, .14); knob.translate(C - .48, 1.0, 0);
    const pos = g.attributes.position.count, cols = []; for (let i = 0; i < pos; i++) cols.push(.42, .31, .22); g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.doorMesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), m.doors.length); this.doorMesh.frustumCulled = false; this.doorAng = new Float32Array(m.doors.length); this.doorDirty = true;
    m.doors.forEach((d, k) => { const L = this.lightAtPoint(d.x, d.y, d.z); this.doorMesh.setColorAt(k, d.locked ? L.lit.clone().multiply(new THREE.Color(.8, .55, .5)) : L.lit); d._lit = L; }); this.doorMesh.instanceColor.needsUpdate = true; this.group.add(this.doorMesh); this.placeDoors(0);
  }
  placeDoors() { const M4 = new THREE.Matrix4(), R = new THREE.Matrix4(); this.map.doors.forEach((d, k) => { const a = this.doorAng[k]; if (d.v) { M4.makeTranslation(d.x, d.y, d.z - C / 2 + .18); R.makeRotationY(-Math.PI / 2 + a); } else { M4.makeTranslation(d.x - C / 2 + .18, d.y, d.z); R.makeRotationY(-a); } M4.multiply(R); this.doorMesh.setMatrixAt(k, M4); }); this.doorMesh.instanceMatrix.needsUpdate = true; }
  buildGlass() {
    const m = this.map; if (!m.windows.length) return; const p = []; for (const w of m.windows) { const a = C / 2 - .17, y0 = w.y - .6, y1 = w.y + .7; if (w.v) p.push(w.x, y0, w.z - a, w.x, y0, w.z + a, w.x, y1, w.z + a, w.x, y0, w.z - a, w.x, y1, w.z + a, w.x, y1, w.z - a); else p.push(w.x - a, y0, w.z, w.x + a, y0, w.z, w.x + a, y1, w.z, w.x - a, y0, w.z, w.x + a, y1, w.z, w.x - a, y1, w.z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); this.glass = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x9fb8b0, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false })); this.glass.frustumCulled = false; this.group.add(this.glass); this.broken = new Set();
  }
  breakWindow(id) { if (this.broken.has(id)) return; this.broken.add(id); const a = this.glass.geometry.attributes.position; for (let k = 0; k < 6; k++) a.setXYZ(id * 6 + k, 0, -100, 0); a.needsUpdate = true; }
  buildGround(sky) {
    const m = this.map, g = new THREE.PlaneGeometry(600, 600); g.rotateX(-Math.PI / 2); const gr = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(sky.bot).multiplyScalar(.35) })); gr.position.set(m.w * C / 2, m.ground * FH - .03, m.d * C / 2); this.group.add(gr);
    const sg = new THREE.SphereGeometry(400, 24, 12), top = new THREE.Color(sky.top), bot = new THREE.Color(sky.bot), cols = []; const pa = sg.attributes.position; for (let i = 0; i < pa.count; i++) { const k = Math.max(0, Math.min(1, pa.getY(i) / 400 * 1.6 + .25)); const c = bot.clone().lerp(top, k); cols.push(c.r, c.g, c.b); } sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    this.sky = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); this.sky.renderOrder = -10; this.group.add(this.sky);
  }
  // Per-frame: doors swing, glass breaks, searched containers darken, lights fade for blackouts, distant chunks hide.
  update(view, dt, cam, far) {
    if (view.doors) { const open = new Set(view.doors); this.map.doors.forEach((d, k) => { const t = open.has(d.id) ? 1.5 : 0, a = this.doorAng[k]; if (Math.abs(t - a) > .01) { this.doorAng[k] += Math.sign(t - a) * Math.min(Math.abs(t - a), dt * 4); this.doorDirty = true; } d.open = open.has(d.id); }); if (this.doorDirty && this.doorMesh) { this.placeDoors(); this.doorDirty = false; } }
    if (view.unlocked !== undefined && view.unlocked !== this._unl && this.doorMesh) { this._unl = view.unlocked; view.lockedIds; }
    if (view.glass) for (const id of view.glass) { this.breakWindow(id); this.map.windows[id].broken = true; }
    if (view.searched && view.searched.length !== this._sc) { this._sc = view.searched.length; for (const id of view.searched) { const p = this.map.props[id]; if (p?._inst && !p._dim) { p._dim = true; p._inst[0].setColorAt(p._inst[1], p._lit.lit.clone().multiplyScalar(.6)); p._inst[0].instanceColor.needsUpdate = true; } } }
    const u = this.mat.userData.uniforms.uDark, target = view.lightsOut ? 1 : 0; if (Math.abs(u.value - target) > .001) { u.value += Math.sign(target - u.value) * Math.min(Math.abs(target - u.value), dt * .7); this.lampMesh && (this.lampMesh.visible = u.value < .5); for (const im of this.propInst.values()) { for (const p of this.map.props) if (p._inst?.[0] === im) im.setColorAt(p._inst[1], p._lit.lit.clone().lerp(p._lit.dark, u.value).multiplyScalar(p._dim ? .6 : 1)); im.instanceColor.needsUpdate = true; } }
    if (this.lampMesh && !view.lightsOut) { this._fl = (this._fl || 0) + dt; if (this._fl > .07) { this._fl = 0; this.map.lights.forEach((L, k) => { if (L.flicker) { const on = Math.random() > .12; this.lampMesh.setColorAt(k, new THREE.Color(L.color).multiplyScalar(on ? 1.4 : .2)); } }); this.lampMesh.instanceColor.needsUpdate = true; } }
    this.sky.position.copy(cam); const r = far + 14; for (const ch of this.chunks) { const c = ch.userData.chunk; ch.visible = Math.hypot(c.cx - cam.x, c.cz - cam.z) < r + CH * C * .72; }
  }
  dispose() { this.group.traverse((o) => { o.geometry?.dispose(); if (o.material && o.material !== this.mat) o.material.dispose(); }); this.mat.dispose(); }
}
