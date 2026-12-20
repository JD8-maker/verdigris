// The local player: VR (WebXR controllers, room-scale) and desktop (mouse + keyboard) share one
// controller that owns movement, collision, comfort options and every physical interaction, and
// turns them into sim commands. Room-scale head motion is collided against the map like stick
// movement, so walking through a wall in your living room pushes the world back instead.
import * as THREE from 'three';
import { C, FH } from '../world/map.js';
import { EQUIP, ITEMS, THROWABLES } from '../data/items.js';
import { buildVRHand, equipMesh as equipModel, pickupMesh as pickupModel } from './models.js';

const V = () => new THREE.Vector3(), tmp = V(), tmp2 = V(), UP = new THREE.Vector3(0, 1, 0);
const GRAV = 14, R = .24, POUCH_ITEMS = ['bandage', 'tonic', 'chirper', 'flash', 'ember', 'snare', 'beacon', 'key'];

export class Player {
  constructor(renderer, camera, scene, settings) {
    this.renderer = renderer; this.camera = camera; this.scene = scene; this.S = settings;
    this.rig = new THREE.Group(); this.rig.add(camera); scene.add(this.rig);
    this.x = 0; this.y = 0; this.z = 0; this.vy = 0; this.yaw = 0; this.pitch = 0; this.crouchT = false; this.sprint = false; this.light = false; this.climb = null; this.mantle = null; this.bodyYaw = 0; this.moveAmt = 0; this.turnAmt = 0;
    this.keys = new Set(); this.mouse = { dx: 0, dy: 0, down: [false, false, false], locked: false }; this.desk = { held: null, charge: 0 };
    this.sel = 0; this.cmds = []; this.hands = { left: this.makeHand('left'), right: this.makeHand('right') }; this.snapReady = true; this.enabled = true; this.dead = false; this.lastStep = 0;
    this.vig = new THREE.Mesh(new THREE.RingGeometry(.12, .6, 48), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide })); this.vig.position.z = -.12; this.vig.renderOrder = 999; camera.add(this.vig);
    this.view = new THREE.Group(); camera.add(this.view); this.view.position.set(.2, -.2, -.38); // desktop viewmodel slot
    this.bindDesktop();
  }
  get xr() { return this.renderer.xr.isPresenting; }
  makeHand(side) {
    const ctrl = this.renderer.xr.getController(side === 'left' ? 0 : 1), grip = this.renderer.xr.getControllerGrip(side === 'left' ? 0 : 1);
    const h = { side, ctrl, grip, src: null, model: buildVRHand(side), held: null, heldObj: null, prev: [], vel: V(), pos: V(), gripOn: false, trigOn: false, gripWas: false, trigWas: false, btnWas: [], climbRef: null, swingCd: 0, useHold: null };
    grip.add(h.model); this.rig.add(ctrl, grip); h.model.visible = false;
    for (const c of [ctrl, grip]) { c.addEventListener('connected', (e) => { const s = e.data; const sd = s.handedness === 'left' ? 'left' : 'right'; const hh = this.hands?.[sd] || h; hh.src = s; if (c === hh.grip || c === grip) hh.model.visible = true; }); c.addEventListener('disconnected', () => { h.src = null; h.model.visible = false; }); }
    return h;
  }
  setSkin(hex) { for (const s of ['left', 'right']) { const h = this.hands[s], old = h.model; h.grip.remove(old); h.model = buildVRHand(s, hex); h.model.visible = old.visible; h.grip.add(h.model); if (h.heldObj) h.model.add(h.heldObj); } }
  // ---------- spawning / state from the sim ----------
  place(x, y, z, yaw = 0) { this.x = x; this.y = y; this.z = z; this.vy = 0; this.yaw = yaw; this.pitch = 0; this.climb = null; this.mantle = null; this.rig.rotation.set(0, 0, 0); this.rig.position.set(x, y, z); if (this.xr) this.recenter(yaw); else { this.rig.rotation.y = 0; this.yaw = yaw - Math.PI; } for (const h of Object.values(this.hands)) this.setHeld(h, null); this.setDeskHeld(null); }
  recenter(yaw = this.yaw) { // put the headset's current floor position at the player position, facing yaw
    this.rig.updateMatrixWorld(true); const hp = this.camera.position, hq = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.rig.rotation.y = yaw - hq.y - Math.PI; // sim yaw = atan2(fx,fz); a three camera at rotation 0 faces yaw PI const off = tmp.set(hp.x, 0, hp.z).applyAxisAngle(UP, this.rig.rotation.y); this.rig.position.set(this.x - off.x, this.y + this.heightOffset(), this.z - off.z);
  }
  heightOffset() { return (this.S.seated ? .45 : 0) + (this.S.height || 0) - (this.crouchT ? .55 : 0); }
  head(out = V()) { return this.camera.getWorldPosition(out); }
  fwd(out = V()) { this.camera.getWorldDirection(out); return out; }
  // ---------- desktop input ----------
  bindDesktop() {
    const el = this.renderer.domElement;
    addEventListener('keydown', (e) => { if (e.repeat) return; this.keys.add(e.code); this.onKey?.(e.code, true); if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); this.onKey?.(e.code, false); });
    el.addEventListener('mousedown', (e) => { this.mouse.down[e.button] = true; this.mouse.x = e.clientX; this.mouse.y = e.clientY; if (e.button === 0) this.mouse.clickQ = true; if (this.wantLock && !this.mouse.locked && !this.xr) el.requestPointerLock?.(); });
    addEventListener('mouseup', (e) => { this.mouse.down[e.button] = false; });
    addEventListener('mousemove', (e) => { if (this.mouse.locked) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    document.addEventListener('pointerlockchange', () => { this.mouse.locked = document.pointerLockElement === el; });
    el.addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('blur', () => this.keys.clear());
  }
  // ---------- per-frame ----------
  // world: { map, me (local snapshot player), meInv, pickups[], devs[], allies[], searched:Set, cmd(c) }
  update(dt, world) {
    this.world = world; const map = world.map, me = world.me; if (!map) return; this.dead = !!(me && (me.dead || me.respawn > 0));
    if (this.xr) this.readXR(dt); this.locomotion(dt, map, me); this.physics(dt, map);
    if (!this.dead && !(me && me.down)) { if (this.xr) for (const h of Object.values(this.hands)) this.handLogic(h, dt, world); else this.deskLogic(dt, world); }
    else if (me?.down && !this.xr && this.desk.held) this.setDeskHeld(null);
    for (const h of Object.values(this.hands)) h.done?.(); this.syncHold(world); const vigK = Math.min(1, this.moveAmt * .45 + this.turnAmt * .8) * (this.xr ? this.S.vignette : 0); const m = this.vig.material; m.opacity += (vigK * .95 - m.opacity) * Math.min(1, dt * 10); this.vig.visible = m.opacity > .02;
  }
  readXR(dt) {
    for (const h of Object.values(this.hands)) {
      const gp = h.src?.gamepad; h.gripWas = h.gripOn; h.trigWas = h.trigOn; h.gripOn = !!gp && gp.buttons[1]?.value > .55; h.trigOn = !!gp && gp.buttons[0]?.value > .55; h.axes = gp ? [gp.axes[2] || 0, gp.axes[3] || 0] : [0, 0]; h.btn = gp ? [gp.buttons[3]?.pressed, gp.buttons[4]?.pressed, gp.buttons[5]?.pressed] : [];
      h.edge = (i) => h.btn[i] && !h.btnWas[i]; h.done = () => { h.btnWas = [...h.btn]; };
      h.grip.getWorldPosition(h.pos); h.prev.push([h.pos.clone(), performance.now()]); if (h.prev.length > 6) h.prev.shift(); if (h.prev.length > 1) { const a = h.prev[0], b = h.prev[h.prev.length - 1], t = Math.max(.001, (b[1] - a[1]) / 1000); h.vel.copy(b[0]).sub(a[0]).multiplyScalar(1 / t); }
      h.model.userData.setGrip?.(h.held ? 1 : gp ? gp.buttons[1]?.value || 0 : 0, gp ? gp.buttons[0]?.value || 0 : 0, !!h.held === false && (gp?.buttons[0]?.value || 0) < .1 && (gp?.buttons[1]?.value || 0) > .5);
    }
  }
  moveHand() { return this.hands[this.S.hand === 'left' ? 'right' : 'left']; } turnHand() { return this.hands[this.S.hand === 'left' ? 'left' : 'right']; }
  locomotion(dt, map, me) {
    let mx = 0, mz = 0, turn = 0; const down = me?.down, spdMul = this.S.move || 1;
    if (this.xr) { const mh = this.moveHand(), th = this.turnHand(); mx = mh.axes?.[0] || 0; mz = mh.axes?.[1] || 0; const tx = th.axes?.[0] || 0;
      if (mh.edge?.(0)) this.sprint = !this.sprint; if (th.edge?.(0)) this.crouchT = !this.crouchT;
      if (this.S.turn === 'snap') { if (Math.abs(tx) > .7 && this.snapReady) { this.snapTurn(-Math.sign(tx) * (this.S.snap || 45) * Math.PI / 180); this.snapReady = false; this.turnAmt = .5; } if (Math.abs(tx) < .3) this.snapReady = true; }
      else if (Math.abs(tx) > .15) { turn = -tx * (this.S.turnSpeed || 120) * Math.PI / 180 * dt; this.snapTurn(turn); this.turnAmt = Math.abs(tx); } else this.turnAmt *= .8;
      if (th.axes && th.axes[1] < -.8 && !this.climb) this.mantleTry(map); }
    else { if (this.mouse.locked) { this.yaw -= this.mouse.dx * .0024 * (this.S.mouse || 1); this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - this.mouse.dy * .0024 * (this.S.mouse || 1))); } this.mouse.dx = this.mouse.dy = 0;
      if (!this.uiFocus) { mz = (this.keys.has('KeyS') ? 1 : 0) - (this.keys.has('KeyW') ? 1 : 0); mx = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0); }
      this.sprint = this.keys.has('ShiftLeft') && mz < 0; this.camera.position.set(0, this.crouchT ? 1.05 : 1.6, 0); this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); this.turnAmt = 0; }
    if (this.dead || this.climb || this.mantle) { this.moveAmt = 0; return; }
    const L = Math.hypot(mx, mz); if (L < .12) { this.moveAmt *= .7; if (!this.xr || L < .12) { this.sprint = this.xr ? this.sprint && L > .1 : this.sprint; } return; }
    const k = Math.min(1, L); mx /= L; mz /= L; const f = this.fwd(tmp); let yaw = Math.atan2(f.x, f.z);
    if (this.xr && this.S.moveDir === 'hand') { const d = V(); this.moveHand().ctrl.getWorldDirection(d); yaw = Math.atan2(-d.x, -d.z) + Math.PI; }
    const sp = (down ? .7 : this.crouch() ? 1.35 : this.sprint && (me?.stamina ?? 1) > 1 ? 4.5 : 2.5) * spdMul * (me?.stats?.speed || 1) * k, sx = Math.sin(yaw), sz = Math.cos(yaw);
    // forward is -mz along the view; strafe +mx is to the right
    const dx = (sx * -mz + -sz * mx) * sp * dt, dz = (sz * -mz + sx * mx) * sp * dt; this.moveAmt = Math.min(1, sp / 3); this.tryMove(map, dx, dz);
  }
  snapTurn(a) { const h = this.head(tmp2); this.rig.position.sub(h); this.rig.position.applyAxisAngle(UP, a); this.rig.position.add(h); this.rig.rotation.y += a; }
  crouch() { if (this.crouchT) return true; if (!this.xr) return false; return this.camera.position.y + (this.S.seated ? .45 : 0) + (this.S.height || 0) < 1.15; }
  tryMove(map, dx, dz) { const [nx, nz] = map.resolve(this.x + dx, this.z + dz, R, this.y); const ox = nx - this.x, oz = nz - this.z; this.x = nx; this.z = nz; if (this.xr) { this.rig.position.x += ox; this.rig.position.z += oz; } }
  physics(dt, map) {
    if (this.mantle) { const m = this.mantle; m.t += dt / m.dur; const k = Math.min(1, m.t), e = k * k * (3 - 2 * k); const nx = m.x0 + (m.x1 - m.x0) * e, nz = m.z0 + (m.z1 - m.z0) * e, ny = m.y0 + (m.y1 - m.y0) * Math.min(1, e * 1.6) + Math.sin(k * Math.PI) * .15; this.shift(nx - this.x, ny - this.y, nz - this.z); if (k >= 1) this.mantle = null; return; }
    if (this.xr) { // room-scale: player feet follow the headset, collided against walls
      const h = this.head(tmp); const [cx, cz] = map.resolve(h.x, h.z, R, this.y); if (cx !== h.x || cz !== h.z) { this.rig.position.x += cx - h.x; this.rig.position.z += cz - h.z; } this.x = cx; this.z = cz; }
    if (this.climb) { this.vy = 0; return; }
    const g = map.groundAt(this.x, this.z, this.y + .05, .6);
    if (g > this.y + .01) { this.shift(0, Math.min(g - this.y, 6 * dt + .05), 0); this.vy = 0; }
    else if (g < this.y - .02) { this.vy -= GRAV * dt; const ny = Math.max(g, this.y + this.vy * dt); if (ny === g) { if (this.vy < -9) this.onLand?.(-this.vy); this.vy = 0; } this.shift(0, ny - this.y, 0); } else this.vy = 0;
    if (!this.xr) this.rig.position.set(this.x, this.y, this.z); else { const target = this.y + this.heightOffset(); if (Math.abs(this.rig.position.y - target) > .001) this.rig.position.y = target; }
  }
  shift(dx, dy, dz) { this.x += dx; this.y += dy; this.z += dz; this.rig.position.x += dx; this.rig.position.y += dy; this.rig.position.z += dz; }
  // vault low walls, window frames and crates in front of the player
  mantleTry(map) {
    if (this.mantle || this.climb) return false; const f = this.fwd(tmp); f.y = 0; f.normalize(); const cx = Math.floor((this.x + f.x * .6) / C), cz = Math.floor((this.z + f.z * .6) / C);
    const boxes = map.buckets[cz * map.w + cx] || []; let best = null;
    for (const b of boxes) { if (!b.mantle || !map.solid(b) || b.y0 > this.y + .3 || b.y1 - this.y > 1.25 || b.y1 <= this.y + .25) continue; const qx = Math.max(b.x0, Math.min(b.x1, this.x)), qz = Math.max(b.z0, Math.min(b.z1, this.z)), d = Math.hypot(qx - this.x, qz - this.z); if (d > .85) continue; if (!best || d < best.d) best = { b, d }; }
    if (!best) return false; const b = best.b, thin = Math.min(b.x1 - b.x0, b.z1 - b.z0) < .5; let tx, tz, ty;
    if (thin || !b.stand) { const depth = (Math.abs(f.x) > Math.abs(f.z) ? b.x1 - b.x0 : b.z1 - b.z0) + R * 2 + .15; tx = this.x + f.x * (best.d + depth); tz = this.z + f.z * (best.d + depth); ty = map.groundAt(tx, tz, b.y1 + .1, 1.6); }
    else { tx = Math.max(b.x0 + .2, Math.min(b.x1 - .2, this.x + f.x * (best.d + .35))); tz = Math.max(b.z0 + .2, Math.min(b.z1 - .2, this.z + f.z * (best.d + .35))); ty = b.y1; }
    const [rx, rz] = map.resolve(tx, tz, R, ty); if (Math.hypot(rx - tx, rz - tz) > .2 || ty < this.y - 2.5) return false;
    this.mantle = { t: 0, dur: .55, x0: this.x, y0: this.y, z0: this.z, x1: rx, y1: ty, z1: rz }; this.onMantle?.(); return true;
  }
  // ---------- ladders ----------
  ladderAt(p, pad = .18) { for (const L of this.world.map.ladders) { if (p.y < L.y - .2 || p.y > L.y + L.h + .4) continue; if (p.x > L.x - L.w / 2 - pad && p.x < L.x + L.w / 2 + pad && p.z > L.z - L.d / 2 - pad && p.z < L.z + L.d / 2 + pad) return L; } return null; }
  climbStep(L, dy) { // move up/down the ladder; at the top step forward onto the platform
    const ny = Math.max(L.y, this.y + dy); this.shift(0, ny - this.y, 0);
    if (this.y >= L.y + L.h - 1.0) { const map = this.world.map; for (const [ox, oz] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) { const tx = L.x + ox * (L.d / 2 + .5) * (Math.abs(ox) ? 0 : 1) + ox * .6, tz = L.z + oz * .6; const g = map.groundAt(tx, tz, L.y + L.h + .2, .8); if (g > L.y + L.h - 1.2) { const [rx, rz] = map.resolve(tx, tz, R, g); this.climb = null; for (const h of Object.values(this.hands)) h.climbRef = null; this.mantle = { t: 0, dur: .5, x0: this.x, y0: this.y, z0: this.z, x1: rx, y1: g, z1: rz }; return; } } }
    if (dy < 0 && this.y <= this.world.map.groundAt(this.x, this.z, this.y + .1, .3) + .02) this.climb = null;
  }
  // ---------- held objects ----------
  setHeld(h, held) {
    if (h.heldObj) { h.heldObj.parent?.remove(h.heldObj); h.heldObj = null; } h.held = held;
    if (held) { const m = held.type === 'equip' ? equipModel(held.id) : pickupModel(held.type === 'throw' ? 'throw' : held.id, held.what || held.id); m.rotation.x = -.35 + (held.type === 'equip' ? .35 : 0); h.heldObj = m; h.model.add(m); m.position.set(0, -.01, -.03); }
  }
  setDeskHeld(held) { if (this.desk.obj) { this.view.remove(this.desk.obj); this.desk.obj = null; } this.desk.held = held; if (held) { const m = held.type === 'equip' ? equipModel(held.id) : pickupModel(held.type === 'throw' ? 'throw' : held.id, held.what || held.id); this.view.add(m); this.desk.obj = m; } }
  muzzle(obj, o, d) { obj.updateWorldMatrix(true, false); obj.getWorldPosition(o); d.set(0, 0, -1).transformDirection(obj.matrixWorld); o.addScaledVector(d, .18); return [o, d]; }
  syncHold(world) { const me = world.me; if (!me) return; let id = null; if (this.xr) { for (const h of Object.values(this.hands)) if (h.held?.type === 'equip') id = h.held.id; } else if (this.desk.held?.type === 'equip') id = this.desk.held.id; if (id !== this._holdSent) { this._holdSent = id; this.send({ t: 'hold', id }); }
    // the sim owns the thrown-object slot; mirror it into an empty hand
    if (me.heldThrow && !this.hasThrow() && performance.now() > (this._throwT || 0)) { if (this.xr) { const h = this.pendingThrowHand && !this.pendingThrowHand.held ? this.pendingThrowHand : Object.values(this.hands).find((q) => !q.held); if (h) this.setHeld(h, { type: 'throw', what: me.heldThrow }); } else this.setDeskHeld({ type: 'throw', what: me.heldThrow }); }
    if (this._justThrew) this._throwT = performance.now() + 600;
    if (!me.heldThrow && this.hasThrow() && !this._justThrew && performance.now() > (this._grabT || 0)) { for (const h of Object.values(this.hands)) if (h.held?.type === 'throw') this.setHeld(h, null); if (this.desk.held?.type === 'throw') this.setDeskHeld(null); } this._justThrew = false;
    // drop held equipment the inventory no longer has (swapped at a pickup)
    const eq = world.meInv?.equip; if (eq) { const has = (i) => eq.hip === i || eq.back === i || eq.melee === i; for (const h of Object.values(this.hands)) if (h.held?.type === 'equip' && !has(h.held.id)) this.setHeld(h, null); if (this.desk.held?.type === 'equip' && !has(this.desk.held.id)) this.setDeskHeld(null); }
  }
  hasThrow() { return Object.values(this.hands).some((h) => h.held?.type === 'throw') || this.desk.held?.type === 'throw'; }
  send(c) { this.world?.cmd(c); }
  pouchList(inv) { return POUCH_ITEMS.filter((i) => (inv?.items?.[i] || 0) > 0 && i !== 'key'); }
  selected(inv) { const L = this.pouchList(inv); if (!L.length) return null; this.sel = ((this.sel % L.length) + L.length) % L.length; return L[this.sel]; }
  // body-relative holster positions (follow the head's yaw with a lag)
  holsters() {
    const h = this.head(V()), f = this.fwd(V()); const hy = Math.atan2(f.x, f.z); let d = hy - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > .6 || this.moveAmt > .3) this.bodyYaw += d * .15;
    const fy = this.bodyYaw, fw = new THREE.Vector3(Math.sin(fy), 0, Math.cos(fy)), rt = new THREE.Vector3(-fw.z, 0, fw.x), s = this.S.hand === 'left' ? -1 : 1;
    const at = (r, up, fwd) => h.clone().addScaledVector(rt, r).addScaledVector(fw, fwd).add(new THREE.Vector3(0, up, 0));
    return { hip: at(.2 * s, -.68, .02), melee: at(-.2 * s, -.66, .02), back: at(.12 * s, .05, -.2), pouch: at(-.1 * s, -.35, .12), ammo: at(-.08 * s, -.62, .14), chest: at(0, -.3, .1) };
  }
  // ---------- VR hand interaction ----------
  handLogic(h, dt, world) {
    const inv = world.meInv, other = h.side === 'left' ? this.hands.right : this.hands.left, hp = h.pos, reach = .2 * (this.S.reach || 1) * (this.S.simple ? 1.6 : 1); h.swingCd -= dt;
    const pulse = (k, ms) => h.src?.gamepad?.hapticActuators?.[0]?.pulse?.(k, ms);
    // ladder climbing: grip on a rung and pull
    if (h.gripOn && !h.held) { const L = this.ladderAt(hp); if (L) { if (!h.gripWas || !h.climbRef) { h.climbRef = hp.y; this.climb = L; pulse(.2, 20); } else if (this.climb) { const dy = h.climbRef - hp.y; if (Math.abs(dy) > .001) { this.climbStep(L, dy); h.climbRef = hp.y + (this.climb ? 0 : 0); h.grip.getWorldPosition(hp); h.climbRef = hp.y; } } h.done(); return; } }
    if (!h.gripOn && h.climbRef !== null) { h.climbRef = null; if (!other.climbRef) this.climb = null; }
    // grab
    if (h.gripOn && !h.gripWas && !h.held) {
      const H = this.holsters(), eq = inv?.equip || {}, near = (p, r = .22) => hp.distanceTo(p) < r * (this.S.reach || 1) * (this.S.simple ? 1.4 : 1);
      if (eq.hip && near(H.hip) && !this.isHeld(eq.hip)) { this.setHeld(h, { type: 'equip', id: eq.hip }); pulse(.4, 30); }
      else if (eq.back && near(H.back, .3) && !this.isHeld(eq.back)) { this.setHeld(h, { type: 'equip', id: eq.back }); pulse(.4, 30); }
      else if (eq.melee && near(H.melee) && !this.isHeld(eq.melee)) { this.setHeld(h, { type: 'equip', id: eq.melee }); pulse(.4, 30); }
      else if (near(H.pouch, .18)) { const it = this.selected(inv); if (it) { this.setHeld(h, { type: 'item', id: it }); pulse(.3, 25); } }
      else if (near(H.ammo, .16) && other.held?.type === 'equip' && EQUIP[other.held.id]?.mag) { this.setHeld(h, { type: 'mag' }); }
      else { const t = this.target(hp, reach + .15, world); if (t) this.interact(t, h); }
    }
    // keep a held "use" (revive, device) going while grip stays down
    if (h.useHold && !h.gripOn) { this.send({ t: 'use', on: false }); h.useHold = null; }
    // release
    if (!h.gripOn && h.gripWas && h.held) {
      const held = h.held; if (held.type === 'throw' || (held.type === 'item' && ITEMS[held.id]?.kind === 'throw')) { const v = h.vel.clone().multiplyScalar(1.45); if (v.length() > 1.2) { this.send({ t: 'throw', what: held.type === 'throw' ? held.what : held.id, o: { x: hp.x, y: hp.y, z: hp.z }, v: { x: v.x, y: v.y, z: v.z } }); this._justThrew = true; this.setHeld(h, null); pulse(.3, 20); } else if (held.type === 'throw') { this.send({ t: 'drop' }); this.setHeld(h, null); } else this.setHeld(h, null); }
      else { if (h.healing) { this.send({ t: 'use', on: false }); h.healing = false; } this.setHeld(h, null); }
    }
    const held = h.held;
    if (held?.type === 'equip') { const E = EQUIP[held.id];
      if (E.kind === 'gun' && h.trigOn && !h.trigWas) { const [o, d] = this.muzzle(h.heldObj, V(), V()); this.send({ t: 'fire', o: { x: o.x, y: o.y, z: o.z }, d: { x: d.x, y: d.y, z: d.z } }); pulse(.9, 60); this.onFire?.(o, d, held.id); }
      if (E.kind === 'gun' && (h.edge?.(1) && this.S.simple)) this.send({ t: 'reload' });
      if (E.kind !== 'gun' && h.vel.length() > 2.3 && h.swingCd <= 0) { const d = h.vel.clone().normalize(); this.send({ t: 'melee', o: { x: hp.x, y: hp.y, z: hp.z }, d: { x: d.x, y: d.y, z: d.z }, power: Math.min(1.4, h.vel.length() / 4) }); h.swingCd = .45; pulse(.6, 40); } }
    if (held?.type === 'mag' && other.held?.type === 'equip' && other.heldObj) { const g = other.heldObj.getWorldPosition(V()); if (hp.distanceTo(g) < .14) { this.send({ t: 'reload' }); this.setHeld(h, null); pulse(.5, 40); } }
    if (held?.type === 'item') { const it = ITEMS[held.id];
      if (it?.kind === 'heal') { // bandage: press to the other forearm; tonic: bring to the mouth
        const head = this.head(V()), at = held.id === 'tonic' ? hp.distanceTo(head.add(new THREE.Vector3(0, -.08, 0))) < .16 : hp.distanceTo(other.pos) < .16 || (this.S.simple && h.trigOn);
        if (at && !h.healing) { this.send({ t: 'use', kind: 'heal', id: held.id }); h.healing = true; pulse(.2, 30); } if (!at && h.healing && !this.S.simple) { this.send({ t: 'use', on: false }); h.healing = false; }
        if (h.healing && !(inv?.items?.[held.id] > 0)) { h.healing = false; this.setHeld(h, null); } }
      if (it?.kind === 'deploy' && h.trigOn && !h.trigWas) { this.send({ t: 'place', item: held.id, o: { x: hp.x, y: hp.y, z: hp.z } }); this.setHeld(h, null); pulse(.4, 30); }
    }
    // buttons: primary (A/X) cycles pouch item; secondary (B/Y): left = ability, right = flashlight
    if (!held && h.edge?.(1)) { this.sel++; this.onSelect?.(this.selected(inv)); pulse(.15, 15); }
    if (h.edge?.(2)) { if (h.side === 'left') this.send({ t: 'ability' }); else { this.light = !this.light; this.send({ t: 'light', on: this.light }); } }
    // pushing a door with an empty hand
    if (!held && h.vel.length() > 1.1) { const t = this.target(hp, .2, world, ['door']); if (t && !t.d.open && (this._doorCd || 0) < performance.now()) { this.send({ t: 'door', id: t.d.id }); this._doorCd = performance.now() + 700; } }
    h.done?.();
  }
  isHeld(id) { return Object.values(this.hands).some((h) => h.held?.type === 'equip' && h.held.id === id) || this.desk.held?.id === id; }
  // nearest interactable around a point (hand) or along the view (desktop)
  target(p, r, world, kinds = ['pickup', 'door', 'container', 'dev', 'ally']) {
    let best = null, bd = r; const map = world.map, consider = (kind, x, y, z, o, rad = 0) => { const d = Math.hypot(p.x - x, p.y - y, p.z - z) - rad; if (d < bd) { bd = d; best = { kind, ...o }; } };
    if (kinds.includes('pickup')) for (const q of world.pickups || []) consider('pickup', q.x, q.y + .05, q.z, { q });
    if (kinds.includes('door')) for (const d of map.doors) { if (Math.abs(d.y - this.y) > 2) continue; consider('door', d.x, d.y + 1, d.z, { d }, .35); }
    if (kinds.includes('container')) for (const pr of map.props) { if (!pr.loot || world.searched?.has(pr.id) || Math.abs(pr.y - this.y) > 2.2) continue; const cx = Math.max(pr.x - pr.w / 2, Math.min(pr.x + pr.w / 2, p.x)), cz = Math.max(pr.z - pr.d / 2, Math.min(pr.z + pr.d / 2, p.z)), cy = Math.max(pr.y, Math.min(pr.y + pr.h, p.y)); consider('container', cx, cy, cz, { pr }); }
    if (kinds.includes('dev')) for (const d of world.devs || []) if (d.use && !d.used) consider('dev', d.x, d.y + .9, d.z, { dv: d }, .3);
    if (kinds.includes('ally')) for (const a of world.allies || []) consider('ally', a.x, a.y + .5, a.z, { a }, .4);
    return best;
  }
  interact(t, h) {
    switch (t.kind) {
      case 'pickup': if (t.q.kind === 'throw') { this.pendingThrowHand = h; this._grabT = performance.now() + 500; } this.send({ t: 'grab', id: t.q.id }); h && h.src?.gamepad?.hapticActuators?.[0]?.pulse?.(.3, 20); break;
      case 'door': this.send({ t: 'door', id: t.d.id }); break;
      case 'container': this.send({ t: 'search', id: t.pr.id }); break;
      case 'dev': this.send({ t: 'use', kind: 'dev', id: t.dv.id }); if (h) h.useHold = true; else this.desk.useHold = true; break;
      case 'ally': this.send({ t: 'use', kind: 'revive', id: t.a.id }); if (h) h.useHold = true; else this.desk.useHold = true; break;
    }
  }
  // ---------- desktop interaction ----------
  deskLogic(dt, world) {
    if (this.uiFocus) return; const inv = world.meInv, eq = inv?.equip || {}, K = this.keys, press = (c) => K.has(c) && !this._prevKeys?.has(c);
    const head = this.head(V()), f = this.fwd(V());
    if (press('Digit1') && eq.hip) this.setDeskHeld(this.desk.held?.id === eq.hip ? null : { type: 'equip', id: eq.hip });
    if (press('Digit2') && eq.back) this.setDeskHeld(this.desk.held?.id === eq.back ? null : { type: 'equip', id: eq.back });
    if (press('Digit3') && eq.melee) this.setDeskHeld(this.desk.held?.id === eq.melee ? null : { type: 'equip', id: eq.melee });
    if (press('Digit4')) { const it = this.selected(inv); if (it) this.setDeskHeld(this.desk.held?.id === it ? null : { type: 'item', id: it }); }
    if (press('KeyQ')) { this.sel++; const it = this.selected(inv); this.onSelect?.(it); if (this.desk.held?.type === 'item' && it) this.setDeskHeld({ type: 'item', id: it }); }
    if (press('KeyC') || press('ControlLeft')) this.crouchT = !this.crouchT; if (press('Space')) this.mantleTry(world.map); if (press('KeyR')) this.send({ t: 'reload' }); if (press('KeyG')) this.send({ t: 'ability' }); if (press('KeyF')) { this.light = !this.light; this.send({ t: 'light', on: this.light }); }
    // ladders: walk into one and hold W/S
    const L = this.ladderAt(head.clone().addScaledVector(f.setY(0).normalize(), .45).setY(this.y + 1), .1); if (L && (K.has('KeyW') || K.has('KeyS')) && (this.climb || K.has('KeyW'))) { this.climb = L; this.climbStep(L, (K.has('KeyW') ? 1.6 : -1.6) * dt); } else if (this.climb && !L) this.climb = null;
    const fv = this.fwd(V());
    if (press('KeyE')) { const t = this.lookTarget(world); if (t) this.interact(t, null); }
    if (this.desk.useHold && !K.has('KeyE')) { this.send({ t: 'use', on: false }); this.desk.useHold = false; }
    const held = this.desk.held, lmb = (this.mouse.down[0] || this.mouse.clickQ) && this.mouse.locked, lmbWas = this._lmbWas; this._lmbWas = lmb;
    if (held?.type === 'equip') { const E = EQUIP[held.id]; if (E.kind === 'gun') { if (lmb && (!lmbWas || E.auto)) { this.send({ t: 'fire', o: { x: head.x, y: head.y, z: head.z }, d: { x: fv.x, y: fv.y, z: fv.z } }); this.onFire?.(head.clone().addScaledVector(fv, .5).add(V().set(0, -.15, 0)), fv, held.id); this.kick = .06; } }
      else if (lmb && !lmbWas) { this.send({ t: 'melee', o: { x: head.x, y: head.y - .2, z: head.z }, d: { x: fv.x, y: fv.y, z: fv.z }, power: 1 }); this.swingT = .3; } }
    else if (held && (held.type === 'throw' || ITEMS[held.id]?.kind === 'throw')) { if (lmb) this.desk.charge = Math.min(1, this.desk.charge + dt * 1.4); if (!lmb && lmbWas) { const s = 6 + this.desk.charge * 10, v = fv.clone().multiplyScalar(s).add(V().set(0, 2.2, 0)); this.send({ t: 'throw', what: held.type === 'throw' ? held.what : held.id, o: { x: head.x + fv.x * .4, y: head.y - .1, z: head.z + fv.z * .4 }, v: { x: v.x, y: v.y, z: v.z } }); this._justThrew = true; this.desk.charge = 0; this.setDeskHeld(null); } }
    else if (held?.type === 'item') { const it = ITEMS[held.id]; if (it?.kind === 'heal') { if (lmb && !this.desk.healing) { this.send({ t: 'use', kind: 'heal', id: held.id }); this.desk.healing = true; } if (!lmb && this.desk.healing) { this.send({ t: 'use', on: false }); this.desk.healing = false; } if (!(inv?.items?.[held.id] > 0)) { this.desk.healing = false; this.setDeskHeld(null); } }
      if (it?.kind === 'deploy' && lmb && !lmbWas) { const o = head.clone().addScaledVector(fv.setY(0).normalize(), 1); this.send({ t: 'place', item: held.id, o: { x: o.x, y: this.y, z: o.z } }); this.setDeskHeld(null); } }
    if (press('KeyX') && held?.type === 'throw') { this.send({ t: 'drop' }); this.setDeskHeld(null); }
    // viewmodel motion
    this.kick = Math.max(0, (this.kick || 0) - dt * .4); this.swingT = Math.max(0, (this.swingT || 0) - dt); const bob = Math.sin(performance.now() / 160) * this.moveAmt * .012;
    this.view.position.set(.2, -.2 + bob, -.38 + (this.kick || 0)); this.view.rotation.set((this.kick || 0) * 2 + (this.swingT > 0 ? Math.sin(this.swingT / .3 * Math.PI) * -1.1 : 0), this.swingT > 0 ? Math.sin(this.swingT / .3 * Math.PI) * .6 : 0, 0);
    this._prevKeys = new Set(K);
  }
  lookTarget(world) { // the interactable nearest the centre of view within reach
    const head = this.head(V()), f = this.fwd(V()); let best = null, bs = 1e9; for (const d of [.6, 1, 1.4, 1.8, 2.2]) { const p = head.clone().addScaledVector(f, d); const t = this.target(p, .55, world); if (t) { const s = d; if (s < bs) { bs = s; best = t; } } if (best) break; } return best;
  }
  pose() {
    const h = this.head(V()), f = this.fwd(V()), r = (v) => Math.round(v * 100) / 100, hands = this.xr ? Object.fromEntries(Object.values(this.hands).filter((q) => q.src).map((q) => [q.side[0], [r(q.pos.x), r(q.pos.y), r(q.pos.z)]])) : null;
    return { t: 'pose', x: this.x, y: this.y, z: this.z, hx: h.x, hy: h.y, hz: h.z, fx: f.x, fy: f.y, fz: f.z, hands, crouch: this.crouch(), sprint: this.sprint };
  }
}
export { POUCH_ITEMS };
void FH; void THROWABLES;
