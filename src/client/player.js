// The local player: VR (WebXR controllers, room-scale) and desktop (mouse + keyboard) share one
// controller that owns movement, collision, comfort options and every physical interaction, and
// turns them into sim commands. Room-scale head motion is collided against the map like stick
// movement, so walking through a wall in your living room pushes the world back instead.
import * as THREE from 'three';
import { C, LEAF } from '../world/map.js';
import { PROPS, partHandle } from '../world/props.js';
import { EQUIP, ITEMS, RES, AMMO } from '../data/items.js';
import { buildVRHand, buildForearm, equipMesh as equipModel, pickupMesh as pickupModel, gearInfo } from './models.js';

const V = () => new THREE.Vector3(), QI = () => new THREE.Quaternion(), M4 = new THREE.Matrix4(), tmp = V(), tmp2 = V(), UP = new THREE.Vector3(0, 1, 0);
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
    this.gear = new Map(); this.bindInputs(); this.bindDesktop();
  }
  get xr() { return this.renderer.xr.isPresenting; }
  // Controller index 0/1 says nothing about left or right, so each hand owns its own frames and copies
  // them from whichever input source reports that handedness.
  //   ctrl: target-ray space, where the hand points     grip: the handle, about 45 degrees off the ray
  //   body: what is drawn. It sits at the grip but is oriented by the ray, so a barrel points where you point.
  makeHand(side) {
    const h = { side, ctrl: new THREE.Group(), grip: new THREE.Group(), body: new THREE.Group(), from: null, src: null, model: buildVRHand(side), arm: buildForearm(), held: null, heldObj: null, prev: [], vel: V(), pos: V(), tip: V(), tipWas: V(), gripOn: false, trigOn: false, gripWas: false, trigWas: false, btn: [], btnWas: [], climbRef: null, useHold: null, door: null, part: null, hover: null };
    h.body.add(h.model); this.rig.add(h.ctrl, h.grip, h.body, h.arm); h.body.visible = h.arm.visible = false;
    h.edge = (i) => h.btn[i] && !h.btnWas[i]; h.pulse = (k, ms) => h.src?.gamepad?.hapticActuators?.[0]?.pulse?.(k, ms); return h;
  }
  bindInputs() {
    for (const i of [0, 1]) {
      const ctrl = this.renderer.xr.getController(i), grip = this.renderer.xr.getControllerGrip(i), from = { ctrl, grip }; ctrl.matrixAutoUpdate = grip.matrixAutoUpdate = false;
      ctrl.addEventListener('connected', (e) => { const h = this.hands[e.data.handedness === 'left' ? 'left' : 'right']; if (!e.data.gamepad) return; h.src = e.data; h.from = from; });
      ctrl.addEventListener('disconnected', () => { for (const h of Object.values(this.hands)) if (h.from === from) { h.src = h.from = null; h.body.visible = h.arm.visible = false; } });
    }
  }
  setSkin(hex) { for (const side of ['left', 'right']) { const h = this.hands[side]; h.body.remove(h.model); h.model = buildVRHand(side, hex); h.body.add(h.model); } }
  // ---------- spawning / state from the sim ----------
  place(x, y, z, yaw = 0) { this.x = x; this.y = y; this.z = z; this.vy = 0; this.yaw = yaw; this.pitch = 0; this.climb = null; this.mantle = null; this.rig.rotation.set(0, 0, 0); this.rig.position.set(x, y, z); if (this.xr) { this.recenter(yaw); this.needCenter = 3; this.centerYaw = yaw; } else { this.rig.rotation.y = 0; this.yaw = yaw - Math.PI; } for (const h of Object.values(this.hands)) this.setHeld(h, null); this.setDeskHeld(null); }
  recenter(yaw = this.yaw) { // put the headset's current floor position at the player position, facing yaw
    const hp = this.camera.position, hq = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.rig.rotation.y = yaw - hq.y - Math.PI; // sim yaw = atan2(fx,fz); a three camera at rotation 0 faces yaw PI
    const off = tmp.set(hp.x, 0, hp.z).applyAxisAngle(UP, this.rig.rotation.y);
    this.rig.position.set(this.x - off.x, this.y + this.heightOffset(), this.z - off.z); this.rig.updateMatrixWorld(true);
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
    if (this.needCenter > 0 && --this.needCenter === 0) this.recenter(this.centerYaw); this.rig.updateMatrixWorld(true);
    for (const h of Object.values(this.hands)) {
      const gp = h.src?.gamepad; h.gripWas = h.gripOn; h.trigWas = h.trigOn; h.gripOn = !!gp && gp.buttons[1]?.value > (h.gripWas ? .35 : .55); h.trigOn = !!gp && gp.buttons[0]?.value > (h.trigWas ? .35 : .55); h.axes = gp ? [gp.axes[2] || 0, gp.axes[3] || 0] : [0, 0]; h.btn = gp ? [gp.buttons[3]?.pressed, gp.buttons[4]?.pressed, gp.buttons[5]?.pressed] : [];
      h.done = () => { h.btnWas = [...h.btn]; }; h.body.visible = !!h.from; if (!h.from) { h.arm.visible = false; continue; }
      for (const k of ['ctrl', 'grip']) { h.from[k].matrix.decompose(h[k].position, h[k].quaternion, h[k].scale); h[k].updateMatrixWorld(true); }
      this.poseHand(h); h.pos.setFromMatrixPosition(h.grip.matrixWorld);
      // velocity is measured inside the play space so that walking or turning with the sticks never counts as a swing
      h.prev.push([h.grip.position.clone(), performance.now()]); if (h.prev.length > 5) h.prev.shift(); const a = h.prev[0], b = h.prev[h.prev.length - 1], t = (b[1] - a[1]) / 1000; if (t > .004) h.vel.copy(b[0]).sub(a[0]).multiplyScalar(1 / t).applyQuaternion(this.rig.quaternion); else h.vel.set(0, 0, 0);
      const hold = !!h.held || h.door || h.part; h.model.userData.setGrip?.(hold ? 1 : gp?.buttons[1]?.value || 0, h.held?.type === 'equip' && EQUIP[h.held.id].kind === 'gun' ? .45 + (gp?.buttons[0]?.value || 0) * .4 : hold ? 1 : gp?.buttons[0]?.value || 0, !hold && (gp?.buttons[0]?.value || 0) < .1 && (gp?.buttons[1]?.value || 0) > .5);
    }
  }
  poseHand(h) {
    const E = h.held?.type === 'equip' ? EQUIP[h.held.id] : null, info = E ? gearInfo(h.held.id) : null, other = this.other(h);
    h.body.position.copy(h.grip.position); h.body.quaternion.copy(h.ctrl.quaternion); h.two = false;
    if (info?.fore && other.from && other.gripOn && !other.held) { // steady a long gun with the second hand: the barrel runs from the rear hand to the front one
      const d = tmp.copy(other.grip.position).sub(h.grip.position), L = d.length(), fz = tmp2.set(0, 0, -1).applyQuaternion(h.ctrl.quaternion);
      if (L > .12 && L < .75 && d.normalize().dot(fz) > .62) { const up = V().set(0, 1, 0).applyQuaternion(h.ctrl.quaternion); M4.lookAt(V(), d, up); h.body.quaternion.setFromRotationMatrix(M4); h.two = true; if (!h.twoWas) { h.pulse(.3, 20); other.pulse(.3, 20); } }
    }
    h.twoWas = h.two; if (h.heldObj) { if (info?.rod) h.heldObj.quaternion.copy(QI().copy(h.body.quaternion).invert().multiply(h.grip.quaternion)); h.kick = Math.max(0, (h.kick || 0) - .016 * 7); if (E?.kind === 'gun') { h.heldObj.rotation.x = h.kick * .22; h.heldObj.position.z = h.kick * .03; } }
    // a hand on a handle stays on the handle
    if (h.snap) { const p = this.rig.worldToLocal(tmp.copy(h.snap)); h.body.position.lerp(p, .85); }
    h.body.updateMatrixWorld(true);
    const wr = h.model.children[0], wrist = V().set(0, 0, -.004); if (wr) { wr.updateMatrix(); h.model.updateMatrix(); wrist.applyMatrix4(wr.matrix).applyMatrix4(h.model.matrix); } wrist.applyMatrix4(h.body.matrix); const hd = this.camera.position, y = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ').y, sd = h.side === 'left' ? -1 : 1, sh = V().set(sd * .19, 0, .04).applyAxisAngle(UP, y).add(hd); sh.y -= .24;
    const elbow = V().copy(wrist).lerp(sh, .5); elbow.y -= .13; elbow.x += Math.cos(y) * sd * .06; elbow.z -= Math.sin(y) * sd * .06; h.arm.visible = true; h.arm.position.copy(wrist); M4.lookAt(elbow, wrist, UP); h.arm.quaternion.setFromRotationMatrix(M4);
  }
  other(h) { return h.side === 'left' ? this.hands.right : this.hands.left; }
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
  shoulder(map, x, z) { const b = map.bump(x, z, R, this.y); if (b && (this._bumpT || 0) < performance.now()) { this._bumpT = performance.now() + 30; this.send({ t: 'swing', id: b.d.id, a: b.a, s: 1.4 }); } }
  tryMove(map, dx, dz) { this.shoulder(map, this.x + dx, this.z + dz); const [nx, nz] = map.resolve(this.x + dx, this.z + dz, R, this.y); const ox = nx - this.x, oz = nz - this.z; this.x = nx; this.z = nz; if (this.xr) { this.rig.position.x += ox; this.rig.position.z += oz; } }
  physics(dt, map) {
    if (this.mantle) { const m = this.mantle; m.t += dt / m.dur; const k = Math.min(1, m.t), e = k * k * (3 - 2 * k); const nx = m.x0 + (m.x1 - m.x0) * e, nz = m.z0 + (m.z1 - m.z0) * e, ny = m.y0 + (m.y1 - m.y0) * Math.min(1, e * 1.6) + Math.sin(k * Math.PI) * .15; this.shift(nx - this.x, ny - this.y, nz - this.z); if (k >= 1) this.mantle = null; return; }
    if (this.xr) { // room-scale: player feet follow the headset, collided against walls
      const h = this.head(tmp).clone(); this.shoulder(map, h.x, h.z); const [cx, cz] = map.resolve(h.x, h.z, R, this.y); if (cx !== h.x || cz !== h.z) { this.rig.position.x += cx - h.x; this.rig.position.z += cz - h.z; } this.x = cx; this.z = cz; }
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
  build(held) { if (held.type === 'mag') return equipModel('mag'); return held.type === 'equip' ? equipModel(held.id) : pickupModel(held.type === 'throw' ? 'throw' : held.id, held.what || held.id); }
  setHeld(h, held) {
    if (h.heldObj) { h.heldObj.parent?.remove(h.heldObj); h.heldObj = null; } h.held = held; h.snap = null; h.door = h.part = null;
    if (held) { const m = this.build(held); h.heldObj = m; h.body.add(m); if (held.type !== 'equip') { m.position.set(0, .01, -.03); m.scale.setScalar(.9); } }
    h.model.userData.hold?.(held?.type === 'equip' ? gearInfo(held.id)?.rod ? 'rod' : 'gun' : null);
  }
  setDeskHeld(held) { if (this.desk.obj) { this.view.remove(this.desk.obj); this.desk.obj = null; } this.desk.held = held; if (held) { const m = this.build(held), I = held.type === 'equip' ? gearInfo(held.id) : null; if (I?.rod) m.rotation.set(1.05, -.25, .1); this.view.add(m); this.desk.obj = m; } }
  // The shot leaves the drawn muzzle along the drawn barrel; there is no second, hidden aim direction.
  muzzle(obj, o, d, id) { const I = gearInfo(id); obj.updateWorldMatrix(true, false); o.set(...I.muzzle).applyMatrix4(obj.matrixWorld); d.set(0, 0, -1).transformDirection(obj.matrixWorld); return [o, d]; }
  // Letting go near the slot an item came from puts it away; anywhere else it drops to the ground.
  letGo(h) {
    const held = h.held, E = held.type === 'equip' ? EQUIP[held.id] : null; if (!E) return this.setHeld(h, null); const H = this.holsters(), at = H[E.slot];
    const stow = this.S.tether || at.distanceTo(h.pos) < .3 * (this.S.reach || 1) || (E.slot === 'back' && h.pos.y > this.head(tmp).y - .12 && h.vel.length() < 1.5); if (stow) { h.pulse(.45, 35); this.onStow?.(held.id); }
    else { const p = h.pos, v = h.vel; this.send({ t: 'dropEq', id: held.id, o: { x: p.x, y: p.y, z: p.z }, v: { x: v.x, y: v.y, z: v.z } }); this._dropT = performance.now() + 400; } this.setHeld(h, null);
  }
  // Gear that is not in a hand rides on the body where the hand will find it.
  syncGear(world) {
    const eq = world.meInv?.equip || {}, H = this.xr ? this.holsters() : null, want = new Set();
    if (H && !this.dead) for (const slot of ['hip', 'melee', 'back']) { const id = eq[slot]; if (!id || this.isHeld(id)) continue; want.add(id); let m = this.gear.get(id); if (!m) { m = equipModel(id); this.scene.add(m); this.gear.set(id, m); } m.position.copy(H[slot]); m.rotation.set(slot === 'back' ? 2.3 : -Math.PI / 2 + .12, this.bodyYaw + Math.PI, 0, 'YXZ'); if (slot === 'back') m.position.y -= .12; }
    for (const [id, m] of this.gear) if (!want.has(id)) { this.scene.remove(m); this.gear.delete(id); }
  }
  syncHold(world) { const me = world.me; if (!me) return; let id = null; if (this.xr) { for (const h of Object.values(this.hands)) if (h.held?.type === 'equip') id = h.held.id; } else if (this.desk.held?.type === 'equip') id = this.desk.held.id; if (id !== this._holdSent) { this._holdSent = id; this.send({ t: 'hold', id }); }
    // the sim owns the thrown-object slot; mirror it into an empty hand
    if (me.heldThrow && !this.hasThrow() && performance.now() > (this._throwT || 0)) { if (this.xr) { const h = this.pendingThrowHand && !this.pendingThrowHand.held ? this.pendingThrowHand : Object.values(this.hands).find((q) => !q.held); if (h) this.setHeld(h, { type: 'throw', what: me.heldThrow }); } else this.setDeskHeld({ type: 'throw', what: me.heldThrow }); }
    // a weapon picked up goes into the hand that reached for it
    if (this.wantEq) { const w = this.wantEq, e2 = world.meInv?.equip; if (performance.now() > w.t) this.wantEq = null; else if (e2 && Object.values(e2).includes(w.id) && !this.isHeld(w.id)) { this.wantEq = null; if (w.h) { if (!w.h.held) this.setHeld(w.h, { type: 'equip', id: w.id }); } else if (!this.desk.held || this.desk.held.type === 'equip') this.setDeskHeld({ type: 'equip', id: w.id }); } }
    this.syncGear(world); if (this._justThrew) this._throwT = performance.now() + 600;
    if (!me.heldThrow && this.hasThrow() && !this._justThrew && performance.now() > (this._grabT || 0)) { for (const h of Object.values(this.hands)) if (h.held?.type === 'throw') this.setHeld(h, null); if (this.desk.held?.type === 'throw') this.setDeskHeld(null); } this._justThrew = false;
    // drop held equipment the inventory no longer has (swapped at a pickup)
    const eq = world.meInv?.equip; if (eq) { const has = (i) => eq.hip === i || eq.back === i || eq.melee === i; for (const h of Object.values(this.hands)) if (h.held?.type === 'equip' && !has(h.held.id)) this.setHeld(h, null); if (this.desk.held?.type === 'equip' && !has(this.desk.held.id)) this.setDeskHeld(null); }
  }
  hasThrow() { return Object.values(this.hands).some((h) => h.held?.type === 'throw') || this.desk.held?.type === 'throw'; }
  send(c) { return this.world?.cmd(c); }
  pouchList(inv) { return POUCH_ITEMS.filter((i) => (inv?.items?.[i] || 0) > 0 && i !== 'key'); }
  selected(inv) { const L = this.pouchList(inv); if (!L.length) return null; this.sel = ((this.sel % L.length) + L.length) % L.length; return L[this.sel]; }
  // body-relative holster positions (follow the head's yaw with a lag)
  holsters() {
    const h = this.head(V()), f = this.fwd(V()); const hy = Math.atan2(f.x, f.z); let d = hy - this.bodyYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > .6 || this.moveAmt > .3) this.bodyYaw += d * .15;
    const fy = this.bodyYaw, fw = new THREE.Vector3(Math.sin(fy), 0, Math.cos(fy)), rt = new THREE.Vector3(-fw.z, 0, fw.x), s = this.S.hand === 'left' ? -1 : 1;
    const at = (r, up, fwd) => h.clone().addScaledVector(rt, r).addScaledVector(fw, fwd).add(new THREE.Vector3(0, up, 0));
    return { hip: at(.2 * s, -.68, .02), melee: at(-.2 * s, -.66, .02), back: at(.16 * s, -.04, -.16), pouch: at(-.1 * s, -.35, .12), ammo: at(-.08 * s, -.62, .14), chest: at(0, -.3, .1) };
  }
  // ---------- VR hand interaction ----------
  handLogic(h, dt, world) {
    if (!h.from) return; const inv = world.meInv, other = this.other(h), hp = h.pos, map = world.map, reach = .2 * (this.S.reach || 1) * (this.S.simple ? 1.6 : 1), pulse = h.pulse;
    // ladder climbing: grip on a rung and pull
    if (h.gripOn && !h.held) { const L = this.ladderAt(hp); if (L) { if (!h.gripWas || h.climbRef === null) { h.climbRef = hp.y; this.climb = L; pulse(.2, 20); } else if (this.climb) { const dy = h.climbRef - hp.y; if (Math.abs(dy) > .001) { this.climbStep(L, dy); h.grip.updateWorldMatrix(true, false); hp.setFromMatrixPosition(h.grip.matrixWorld); h.climbRef = hp.y; } } return; } }
    if (!h.gripOn && h.climbRef !== null) { h.climbRef = null; if (other.climbRef === null) this.climb = null; }
    // what this hand would take hold of, shown before it does
    h.hover = h.held || h.door || h.part || (other.two && h.gripOn) ? null : this.target(h, reach, world);
    if (h.gripOn && !h.gripWas && !h.held) {
      const H = this.holsters(), eq = inv?.equip || {}, near = (p, r = .2) => hp.distanceTo(p) < r * (this.S.reach || 1) * (this.S.simple ? 1.4 : 1), take = (id) => { this.setHeld(h, { type: 'equip', id }); pulse(.4, 30); this.onStow?.(id, true); };
      const t = h.hover, gun = other.held?.type === 'equip' ? other.held.id : null, fore = gun && gearInfo(gun)?.fore && other.heldObj ? V().set(...gearInfo(gun).fore).applyMatrix4(other.heldObj.matrixWorld) : null;
      if (fore && hp.distanceTo(fore) < .2) { /* second hand on the fore-end: poseHand steadies the gun */ }
      else if (t && t.d < .12) this.interact(t, h);
      else if (eq.hip && near(H.hip) && !this.isHeld(eq.hip)) take(eq.hip); else if (eq.back && near(H.back, .3) && !this.isHeld(eq.back)) take(eq.back); else if (eq.melee && near(H.melee) && !this.isHeld(eq.melee)) take(eq.melee);
      else if (gun && EQUIP[gun]?.mag && near(H.ammo, .18) && (inv?.ammo?.[EQUIP[gun].ammo] || 0) > 0) { this.setHeld(h, { type: 'mag' }); pulse(.3, 25); }
      else if (near(H.pouch, .18)) { const it = this.selected(inv); if (it) { this.setHeld(h, { type: 'item', id: it }); pulse(.3, 25); } }
      else if (t) this.interact(t, h);
    }
    if (h.trigOn && !h.trigWas && !h.held && !h.gripOn && h.hover && ['door', 'part'].includes(h.hover.kind)) { this.interact(h.hover, h, true); pulse(.3, 20); } // no-reach alternative: point and press
    if (h.door) this.holdDoor(h, dt); else if (h.part) this.holdPart(h, world); else if (!h.held) this.palmDoor(h, map, dt);
    // keep a held "use" (revive, device) going while grip stays down
    if (h.useHold && !h.gripOn) { this.send({ t: 'use', on: false }); h.useHold = null; }
    // release
    if (!h.gripOn && h.gripWas && h.held) {
      const held = h.held, thrown = held.type === 'throw' ? held.what : held.type === 'item' && ITEMS[held.id]?.kind === 'throw' ? held.id : null;
      if (thrown) { const v = h.vel.clone().multiplyScalar(1.35); if (v.length() > 1.2) { this.send({ t: 'throw', what: thrown, o: { x: hp.x, y: hp.y, z: hp.z }, v: { x: v.x, y: v.y, z: v.z } }); this._justThrew = true; pulse(.3, 20); } else if (held.type === 'throw') this.send({ t: 'drop' }); this.setHeld(h, null); }
      else { if (h.healing) { this.send({ t: 'use', on: false }); h.healing = false; } this.letGo(h); }
    }
    const held = h.held, E = held?.type === 'equip' ? EQUIP[held.id] : null;
    if (E?.kind === 'gun') {
      const now = performance.now(), auto = E.auto && h.trigOn && now > (h.fireT || 0); if ((h.trigOn && !h.trigWas) || auto) { h.fireT = now + 1000 / E.rate; const [o, d] = this.muzzle(h.heldObj, V(), V(), held.id); if (this.send({ t: 'fire', o: { x: o.x, y: o.y, z: o.z }, d: { x: d.x, y: d.y, z: d.z } })) { h.kick = h.two ? .6 : 1; pulse(1, E.slot === 'back' ? 110 : 60); if (h.two) other.pulse(.7, 80); this.onFire?.(o, d, held.id); } else pulse(.15, 15); }
      if (h.edge(1)) { this.send({ t: 'reload' }); pulse(.2, 20); }
    }
    this.strike(h, E, dt);
    if (held?.type === 'mag' && other.held?.type === 'equip' && other.heldObj) { const g = other.heldObj.getWorldPosition(V()); if (hp.distanceTo(g) < .16) { this.send({ t: 'reload' }); this.setHeld(h, null); pulse(.5, 40); other.pulse(.4, 40); } }
    if (held?.type === 'item') { const it = ITEMS[held.id];
      if (it?.kind === 'heal') { // bandage: press to the other forearm; tonic: bring to the mouth
        const head = this.head(V()), at = held.id === 'tonic' ? hp.distanceTo(head.add(V().set(0, -.08, 0))) < .17 : hp.distanceTo(other.pos) < .2 || (this.S.simple && h.trigOn);
        if (at && !h.healing) { this.send({ t: 'use', kind: 'heal', id: held.id }); h.healing = true; pulse(.2, 30); } if (!at && h.healing && !this.S.simple) { this.send({ t: 'use', on: false }); h.healing = false; }
        if (h.healing && !(inv?.items?.[held.id] > 0)) { h.healing = false; this.setHeld(h, null); } }
      if (it?.kind === 'deploy' && h.trigOn && !h.trigWas) { this.send({ t: 'place', item: held.id, o: { x: hp.x, y: hp.y, z: hp.z } }); this.setHeld(h, null); pulse(.4, 30); }
    }
    // buttons: primary (A/X) cycles pouch item (or reloads a held gun); secondary (B/Y): left = ability, right = flashlight
    if (!held && h.edge(1)) { this.sel++; this.onSelect?.(this.selected(inv)); pulse(.15, 15); }
    if (h.edge(2)) { if (h.side === 'left') this.send({ t: 'ability' }); else { this.light = !this.light; this.send({ t: 'light', on: this.light }); this.onLight?.(this.light); pulse(.2, 12); } }
  }
  // Swinging: the sim gets the line from hand to tip and where the tip was, and works out what it passed through.
  strike(h, E, dt) {
    const I = E ? gearInfo(h.held.id) : null, dir = V().set(0, 0, -1).transformDirection((I?.rod ? h.heldObj : h.body).matrixWorld), len = I?.len || .07; h.tipWas.copy(h.tip); h.tip.copy(h.pos).addScaledVector(dir, len);
    const lt = this.rig.worldToLocal(V().copy(h.tip)), sp = h.lt ? lt.distanceTo(h.lt) / Math.max(dt, .004) : 0; h.lt = lt; h.tipV = (h.tipV || 0) * .5 + sp * .5; const hv = h.vel.length();
    h.guard = !!E && E.kind !== 'gun' && h.tipV < 1.6 && h.pos.y > this.head(tmp).y - .5 && Math.abs(dir.y) < .85 && h.pos.distanceTo(tmp) < .85; if (E?.id === 'bulwark' || h.held?.id === 'bulwark') h.guard = false;
    if ((h.held && !E) || h.door || h.part || (E?.kind === 'gun' && hv < 2.2) || this.other(h).two) return; const need = E ? 2.6 : 1.7; if (E ? h.tipV < need : hv < need) { if (hv < 1) h.swung = false; return; }
    const w = E ? h.held.id : h.gripOn ? null : 'shove', v = E ? h.tipV / 5 : hv / 2.4; this.send({ t: 'sweep', w, h: { x: h.pos.x, y: h.pos.y, z: h.pos.z }, o: { x: h.tip.x, y: h.tip.y, z: h.tip.z }, b: { x: h.tipWas.x, y: h.tipWas.y, z: h.tipWas.z }, power: Math.min(1.5, Math.max(.55, v)) }); this.lastStrike = h;
  }
  // ---------- doors and drawers under a hand ----------
  handlePos(d, side = 1) { const [lx, lz] = this.world.map.leaf(d), nx = d.v ? lz : -lz, nz = d.v ? -lx : lx, t = LEAF - .1; return V().set(d.hx + lx * t + nx * .07 * side, d.y + 1.0, d.hz + lz * t + nz * .07 * side); }
  doorAngle(d, p) { const x = p.x - d.hx, z = p.z - d.hz; return d.v ? Math.atan2(x, z) : Math.atan2(z, x); }
  holdDoor(h, dt) {
    const { d, off, side, t0 } = h.door, hp = this.handlePos(d, side); if (!h.gripOn) { if (performance.now() - t0 < 260 && Math.abs(d.a - h.door.a0) < .12) this.send({ t: 'door', id: d.id }); h.door = h.snap = null; return; } // a quick squeeze just opens it
    if (h.pos.distanceTo(hp) > .55) { h.door = h.snap = null; h.pulse(.2, 20); return; } let a = this.doorAngle(d, h.pos) - off; a = Math.atan2(Math.sin(a), Math.cos(a)); const da = a - d.a; h.snap = hp;
    if (d.locked) { if (Math.abs(da) > .12 && performance.now() > (h.door.rt || 0)) { h.door.rt = performance.now() + 700; this.send({ t: 'door', id: d.id }); h.pulse(.5, 60); } return; }
    if (Math.abs(da) > .015) { const was = d.a; this.send({ t: 'swing', id: d.id, a, s: Math.abs(da) / Math.max(dt, .008) }); h.tickA = (h.tickA || 0) + Math.abs(da); if (!was && Math.abs(a) > .07) h.pulse(.5, 30); else if (h.tickA > .16) { h.tickA = 0; h.pulse(.12, 10); } }
  }
  palmDoor(h, map, dt) { // an open hand (or fist) laid on a door pushes it
    for (const d of map.doors) { if (Math.abs(d.y + 1.1 - h.pos.y) > 1.1 || Math.abs(d.hx - h.pos.x) > 1.4 || Math.abs(d.hz - h.pos.z) > 1.4) continue; const q = map.leafSide(d, h.pos.x, h.pos.z); if (q.t < .15 || q.t > LEAF + .05) { if (h.pushD === d) h.pushD = null; continue; }
      if (h.pushD !== d) { if (Math.abs(q.n) < .35 && Math.abs(q.n) > .02) { h.pushD = d; h.pushS = Math.sign(q.n); } continue; } const pen = .06 - q.n * h.pushS; if (pen <= 0) { if (q.n * h.pushS > .4) h.pushD = null; continue; } if (pen > .45) { h.pushD = null; continue; } if (d.locked || (!d.a && pen < .05)) { if (d.locked && pen > .1 && performance.now() > (this._lockT || 0)) { this._lockT = performance.now() + 1500; this.send({ t: 'door', id: d.id }); h.pulse(.4, 50); } continue; }
      this.send({ t: 'swing', id: d.id, a: d.a - h.pushS * pen / Math.max(.3, q.t), s: Math.min(8, h.vel.length() * 1.4) }); h.tickA = (h.tickA || 0) + pen; if (h.tickA > .1) { h.tickA = 0; h.pulse(.15, 12); } }
  }
  partCoord(p, i, w) { // how far along its travel a hand holds this part, as 0..1 units
    const q = PROPS[p.type].parts[i], a = p.rot * Math.PI / 2, c = Math.cos(a), sn = Math.sin(a), dx = w.x - p.x, dz = w.z - p.z, x = dx * c + dz * sn, z = -dx * sn + dz * c, y = w.y - p.y; if (q.k === 'drawer') return z / q.tr;
    const ang = q.k === 'door' ? Math.atan2(x - q.piv[0], z - q.piv[2]) : Math.atan2(-(y - q.piv[1]), z - q.piv[2]); return [ang, q.ang];
  }
  holdPart(h) {
    const { p, i, k0, c0, t0 } = h.part, hw = partHandle(p, i, p.pk[i]); if (!h.gripOn) { if (performance.now() - t0 < 260 && Math.abs(p.pk[i] - k0) < .1) this.send({ t: 'search', id: p.id, i }); h.part = h.snap = null; return; }
    if (h.pos.distanceTo(hw) > .6) { h.part = h.snap = null; return; } h.snap = V().set(hw.x, hw.y, hw.z); const c1 = this.partCoord(p, i, h.pos); let k; if (Array.isArray(c1)) { const da = c1[0] - c0[0]; k = k0 + Math.atan2(Math.sin(da), Math.cos(da)) / c1[1]; } else k = k0 + c1 - c0;
    k = Math.max(0, Math.min(1, k)); if (Math.abs(k - p.pk[i]) > .01) { this.send({ t: 'part', id: p.id, i, k }); h.tickA = (h.tickA || 0) + .01 + Math.abs(k - (h.lastK ?? k)); h.lastK = k; if (h.tickA > .12) { h.tickA = 0; h.pulse(.14, 10); } }
  }
  isHeld(id) { return Object.values(this.hands).some((h) => h.held?.type === 'equip' && h.held.id === id) || this.desk.held?.id === id; }
  // Everything that can be taken hold of right now, with the point to reach for and the words for it.
  candidates(world, around, r) {
    const out = [], map = world.map, far = (x, y, z) => Math.abs(x - around.x) > r || Math.abs(z - around.z) > r || Math.abs(y - around.y) > 2.2;
    for (const q of world.pickups || []) if (!far(q.x, q.y, q.z)) out.push({ kind: 'pickup', x: q.x, y: q.y + .04, z: q.z, q, text: pickupText(q) });
    for (const d of map.doors) if (!far(d.x, d.y + 1, d.z)) { const q = map.leafSide(d, around.x, around.z), side = Math.sign(q.n) || 1, p = this.handlePos(d, side); out.push({ kind: 'door', x: p.x, y: p.y, z: p.z, d2: d, side, text: d.locked ? ((world.meInv?.items?.key || 0) > 0 ? 'Unlock with key' : 'Locked') : Math.abs(d.a) > .8 ? 'Close door' : 'Open door' }); }
    for (const p of map.props) if (p.pk && !far(p.x, p.y + p.h / 2, p.z)) p.pk.forEach((k, i) => { const w = partHandle(p, i, k), kd = PROPS[p.type].parts[i].k; out.push({ kind: 'part', x: w.x, y: w.y, z: w.z, p, i, text: `${k > .5 ? 'Close' : 'Open'} ${kd === 'door' ? 'cabinet' : kd}` }); });
    for (const d of world.devs || []) if (d.use && !d.used && !far(d.x, d.y, d.z)) out.push({ kind: 'dev', x: d.x, y: d.y + .9, z: d.z, dv: d, rad: .3, text: d.label ? 'Hold: ' + d.label : 'Hold to use' });
    for (const a of world.allies || []) if (!far(a.x, a.y, a.z)) out.push({ kind: 'ally', x: a.x, y: a.y + .5, z: a.z, a, rad: .4, text: 'Hold to help up' }); return out;
  }
  // Hands take what they touch; failing that, what they point at from up to a stride away.
  target(h, r, world) {
    let best = null, bd = r; const list = this.candidates(world, h.pos, 1.7), dir = V().set(0, 0, -1).transformDirection(h.ctrl.matrixWorld);
    for (const c of list) { c.d = Math.max(0, Math.hypot(h.pos.x - c.x, h.pos.y - c.y, h.pos.z - c.z) - (c.rad || 0)); const w = c.kind === 'pickup' ? c.d - .05 : c.d; if (c.d < r && w < bd) { bd = w; best = c; } } if (best) return best; bd = .24;
    for (const c of list) { const x = c.x - h.pos.x, y = c.y - h.pos.y, z = c.z - h.pos.z, L = Math.hypot(x, y, z); if (L > 1.5) continue; const a = Math.acos(Math.min(1, (x * dir.x + y * dir.y + z * dir.z) / L)) + L * .03; if (a < bd && this.clear(world, h.pos, c)) { bd = a; best = c; } } return best;
  }
  clear(world, from, c) { const k = .82; return world.map.los(from, { x: from.x + (c.x - from.x) * k, y: from.y + (c.y - from.y) * k, z: from.z + (c.z - from.z) * k }); }
  interact(t, h, press = false) {
    switch (t.kind) {
      case 'pickup': if (t.q.kind === 'throw') { this.pendingThrowHand = h; this._grabT = performance.now() + 500; } if (t.q.kind === 'equip') this.wantEq = { id: t.q.sub, h, t: performance.now() + 900 }; this.send({ t: 'grab', id: t.q.id }); h?.pulse(.35, 25); break;
      case 'door': if (h && !press && t.d < .45) { h.door = { d: t.d2, side: t.side, off: this.doorAngle(t.d2, h.pos) - t.d2.a, a0: t.d2.a, t0: performance.now() }; h.pulse(.3, 20); } else this.send({ t: 'door', id: t.d2.id }); break;
      case 'part': if (h && !press && t.d < .45) { h.part = { p: t.p, i: t.i, k0: t.p.pk[t.i], c0: this.partCoord(t.p, t.i, h.pos), t0: performance.now() }; h.pulse(.3, 20); } else this.send({ t: 'search', id: t.p.id, i: t.i }); break;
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
    this.look = this.lookTarget(world); if (press('KeyE') && this.look) this.interact(this.look, null);
    if (press('KeyX') && this.desk.held?.type === 'equip') { const q = this.desk.held.id; this.send({ t: 'dropEq', id: q, o: { x: head.x + fv.x * .4, y: head.y - .3, z: head.z + fv.z * .4 }, v: { x: fv.x * 2, y: .5, z: fv.z * 2 } }); this.setDeskHeld(null); }
    if (press('KeyV')) { this.send({ t: 'melee', w: 'shove', o: { x: head.x, y: head.y - .2, z: head.z }, d: { x: fv.x, y: fv.y, z: fv.z }, power: 1 }); this.swingT = .25; } this.desk.guard = this.mouse.down[2] && this.mouse.locked && !!this.desk.held && EQUIP[this.desk.held.id]?.kind === 'melee';
    if (this.desk.useHold && !K.has('KeyE')) { this.send({ t: 'use', on: false }); this.desk.useHold = false; }
    const held = this.desk.held, lmb = (this.mouse.down[0] || this.mouse.clickQ) && this.mouse.locked, lmbWas = this._lmbWas; this._lmbWas = lmb;
    if (held?.type === 'equip') { const E = EQUIP[held.id]; if (E.kind === 'gun') { if (lmb && (!lmbWas || E.auto) && this.send({ t: 'fire', o: { x: head.x, y: head.y, z: head.z }, d: { x: fv.x, y: fv.y, z: fv.z } })) { this.onFire?.(this.muzzle(this.desk.obj, V(), V(), held.id)[0], fv, held.id); this.kick = .06; } }
      else if (lmb && !lmbWas) { this.send({ t: 'melee', w: held.id, o: { x: head.x, y: head.y - .2, z: head.z }, d: { x: fv.x, y: fv.y, z: fv.z }, power: 1 }); this.swingT = .3; } }
    else if (!held && lmb && !lmbWas) { this.send({ t: 'melee', w: 'fist', o: { x: head.x, y: head.y - .2, z: head.z }, d: { x: fv.x, y: fv.y, z: fv.z }, power: 1 }); this.swingT = .25; }
    else if (held && (held.type === 'throw' || ITEMS[held.id]?.kind === 'throw')) { if (lmb) this.desk.charge = Math.min(1, this.desk.charge + dt * 1.4); if (!lmb && lmbWas) { const s = 6 + this.desk.charge * 10, v = fv.clone().multiplyScalar(s).add(V().set(0, 2.2, 0)); this.send({ t: 'throw', what: held.type === 'throw' ? held.what : held.id, o: { x: head.x + fv.x * .4, y: head.y - .1, z: head.z + fv.z * .4 }, v: { x: v.x, y: v.y, z: v.z } }); this._justThrew = true; this.desk.charge = 0; this.setDeskHeld(null); } }
    else if (held?.type === 'item') { const it = ITEMS[held.id]; if (it?.kind === 'heal') { if (lmb && !this.desk.healing) { this.send({ t: 'use', kind: 'heal', id: held.id }); this.desk.healing = true; } if (!lmb && this.desk.healing) { this.send({ t: 'use', on: false }); this.desk.healing = false; } if (!(inv?.items?.[held.id] > 0)) { this.desk.healing = false; this.setDeskHeld(null); } }
      if (it?.kind === 'deploy' && lmb && !lmbWas) { const o = head.clone().addScaledVector(fv.setY(0).normalize(), 1); this.send({ t: 'place', item: held.id, o: { x: o.x, y: this.y, z: o.z } }); this.setDeskHeld(null); } }
    if (press('KeyX') && held?.type === 'throw') { this.send({ t: 'drop' }); this.setDeskHeld(null); }
    // viewmodel motion: the barrel is turned so that it points at the spot under the crosshair
    this.kick = Math.max(0, (this.kick || 0) - dt * .4); this.swingT = Math.max(0, (this.swingT || 0) - dt); const bob = Math.sin(performance.now() / 160) * this.moveAmt * .008, sw = this.swingT > 0 ? Math.sin(this.swingT / .3 * Math.PI) : 0, gun = held?.type === 'equip' && EQUIP[held.id].kind === 'gun', long = gun && EQUIP[held.id].slot === 'back', g = this.desk.gk = (this.desk.gk || 0) + ((this.desk.guard ? 1 : 0) - (this.desk.gk || 0)) * Math.min(1, dt * 14), aim = gun && this.mouse.down[2]; this.desk.ak = (this.desk.ak || 0) + ((aim ? 1 : 0) - (this.desk.ak || 0)) * Math.min(1, dt * 12); const ak = this.desk.ak, sy = gun ? gearInfo(held.id).sight || .06 : 0;
    const px = (long ? .16 : .17) * (1 - ak) - g * .16, py = (long ? -.17 : -.16) * (1 - ak) - sy * ak + g * .06, pz = -.4 - (long ? -.1 : 0) - ak * .06; this.view.position.set(px, py + bob, pz + (this.kick || 0)); this.view.rotation.set((this.kick || 0) * 2 - Math.atan2(py + sy, 14) * (gun ? 1 : 0) - sw * 1.1 + g * .2, Math.atan2(px, 14) * (gun ? 1 : 0) + sw * .6 + g * 1.0, g * .5);
    this._prevKeys = new Set(K);
  }
  lookTarget(world) { // the interactable nearest the centre of view within arm's reach
    const head = this.head(V()), f = this.fwd(V()); let best = null, bs = .34;
    for (const c of this.candidates(world, head, 2.3)) { const x = c.x - head.x, y = c.y - head.y, z = c.z - head.z, L = Math.hypot(x, y, z); if (L > 2.2) continue; const a = Math.acos(Math.min(1, (x * f.x + y * f.y + z * f.z) / L)) - Math.min(.2, (c.rad || 0) / L) - (c.kind === 'pickup' ? .04 : 0) + L * .02; if (a < bs && this.clear(world, head, c)) { bs = a; best = c; } } return best;
  }
  guarding() { return this.xr ? Object.values(this.hands).some((h) => h.guard) : !!this.desk.guard; }
  pose() {
    const h = this.head(V()), f = this.fwd(V()), r = (v) => Math.round(v * 100) / 100, hands = this.xr ? Object.fromEntries(Object.values(this.hands).filter((q) => q.src).map((q) => [q.side[0], [r(q.pos.x), r(q.pos.y), r(q.pos.z)]])) : null;
    return { t: 'pose', x: this.x, y: this.y, z: this.z, hx: h.x, hy: h.y, hz: h.z, fx: f.x, fy: f.y, fz: f.z, hands, crouch: this.crouch(), sprint: this.sprint, guard: this.guarding() };
  }
}
export function pickupText(q) {
  if (q.kind === 'equip') { const E = EQUIP[q.sub]; return E.name + (E.mag ? ` · ${q.mag || 0} loaded` : ''); } if (q.kind === 'throw') return { bottle: 'Bottle', brick: 'Brick', can: 'Can', pipe: 'Pipe', jar: 'Jar' }[q.sub] || 'Throw this'; if (q.kind === 'doc') return 'Read note'; if (q.kind === 'key') return 'Key'; if (q.kind === 'case') return q.label || 'Strongbox';
  const n = RES[q.kind]?.name || AMMO[q.kind]?.name || ITEMS[q.kind]?.name || q.kind; return q.n > 1 ? `${n} ×${q.n}` : n;
}
export { POUCH_ITEMS };
