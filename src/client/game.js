// Client entry: renderer + WebXR, scene flow (hideout hub -> encounters -> results), local and
// networked sessions, actor/pickup/device/projectile views, effects, HUD and audio routing.
import * as THREE from 'three';
import { Sim } from '../sim/sim.js';
import { loadMap } from '../world/maps.js';
import { loadArt, setLight } from './art.js';
import { WorldView } from './worldview.js';
import { makeActor, animateActor, npcSpec, playerSpec, companionSpec, pickupMesh, equipMesh, loadHumans, humansReady, setActorLight } from './models.js';
import { Player } from './player.js';
import { UI, Panel, makeLaser, THEME } from './ui.js';
import { audio } from './audio.js';
import { Screens } from './screens.js';
import * as RUN from '../run/run.js';
import { loadProfile, saveProfile, loadRun, saveRun } from '../core/save.js';
import { CHARACTERS, COMPANIONS, COSMETICS } from '../data/characters.js';
import { EQUIP, ITEMS, RES, AMMO } from '../data/items.js';
import { NPCS } from '../data/world.js';
import { hash } from '../core/rng.js';

const UA = navigator.userAgent, IS_QUEST = /OculusBrowser|Quest/i.test(UA), IS_Q2 = /Quest 2/i.test(UA);
const ENV = { hideout: 'hideout', forest: 'forest', neighborhood: 'outdoor', county: 'outdoor', school: 'interior', infested: 'interior', industrial: 'large' };
const TICK = 1 / 30;

class LocalSession {
  constructor(cfg, me) { this.sim = new Sim(cfg); this.me = me; this.acc = 0; this.ev = []; this.local = true; this.map = this.sim.map; this.cfg = cfg; }
  step(dt) { this.acc += Math.min(dt, .1); while (this.acc >= TICK) { this.sim.step(TICK); this.acc -= TICK; for (const e of this.sim.drain()) this.ev.push(e); } }
  cmd(c) { return this.sim.cmd(this.me, c); }
  state() { const s = this.sim.snapshot(this.me, !this._full); this._full = true; return s; }
  events() { const e = this.ev; this.ev = []; return e; }
  close() {}
}
class Net {
  constructor() { this.ws = null; this.h = {}; this.id = null; this.room = null; this.rooms = []; this.status = 'offline'; }
  connect() { return new Promise((ok, bad) => { if (this.ws && this.ws.readyState <= 1) return ok(); this.status = 'connecting'; const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`; let ws; try { ws = this.ws = new WebSocket(url); } catch (e) { this.status = 'offline'; return bad(e); }
    ws.onopen = () => { this.status = 'online'; ok(); }; ws.onerror = () => { this.status = 'offline'; bad(new Error('' + (location.hostname.endsWith('github.io') ? 'Online play needs the Verdigris server running on a PC (see the README). Solo practice works here.' : 'Could not reach the game server') + '')); }; ws.onclose = () => { this.status = 'offline'; this.room = null; this.h.close?.(); };
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.t === 'hello') { this.id = m.id; this.rooms = m.rooms; } if (m.t === 'rooms') this.rooms = m.rooms; if (m.t === 'lobby') this.room = m.room; this.h[m.t]?.(m); this.h.any?.(m); }; }); }
  send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)); }
  close() { this.ws?.close(); }
}
class NetSession {
  constructor(net, cfg, me) { this.net = net; this.cfg = cfg; this.me = me; this.map = loadMap(cfg.map); this.s = null; this.ev = []; this.local = false; this.pickups = [];
    net.h.state = (m) => { if (m.s.pickups) this.pickups = m.s.pickups; else m.s.pickups = this.pickups; this.s = m.s; for (const e of m.ev || []) this.ev.push(e); }; }
  step() {} cmd(c) { this.net.send({ t: 'cmd', c }); return true; } state() { return this.s; } events() { const e = this.ev; this.ev = []; return e; } close() { this.net.h.state = null; }
}

// ---------- small pooled particle system ----------
const softDot = () => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 1, 16, 16, 15); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); };
class Particles {
  constructor(scene, n = 400) { this.n = n; this.i = 0; this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.pts = new THREE.Points(g, new THREE.PointsMaterial({ map: softDot(), size: .06, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true })); this.pts.frustumCulled = false; scene.add(this.pts); for (let k = 0; k < n; k++) this.pos[k * 3 + 1] = -999; }
  burst(x, y, z, count, color, spd = 2, up = 1, life = .6) { const c = new THREE.Color(color); for (let k = 0; k < count; k++) { const i = this.i = (this.i + 1) % this.n; this.pos.set([x, y, z], i * 3); this.vel.set([(Math.random() - .5) * spd, Math.random() * up * spd * .6, (Math.random() - .5) * spd], i * 3); this.col.set([c.r, c.g, c.b], i * 3); this.life[i] = life * (.6 + Math.random() * .6); } }
  update(dt) { for (let i = 0; i < this.n; i++) { if (this.life[i] <= 0) continue; this.life[i] -= dt; if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; } this.vel[i * 3 + 1] -= 6 * dt; for (let a = 0; a < 3; a++) this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt; } this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true; }
}
function labelSprite(text, color = '#e8e2cf', scale = .5) { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.font = '600 30px Barlow, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(15,15,12,.6)'; g.fillRect(0, 8, 256, 48); g.fillStyle = color; g.fillText(text, 128, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(scale, scale / 4, 1); s.renderOrder = 10; return s; }
const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(.5, 'rgba(0,0,0,.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
// The words and ring shown on whatever a hand (or the crosshair) is about to use.
class FocusTag {
  constructor(scene) { this.c = Object.assign(document.createElement('canvas'), { width: 512, height: 96 }); this.t = new THREE.CanvasTexture(this.c); this.t.colorSpace = THREE.SRGBColorSpace; const M = (map) => new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }); this.label = new THREE.Sprite(M(this.t)); this.ring = new THREE.Sprite(M(FocusTag.ring())); this.label.renderOrder = this.ring.renderOrder = 20; this.label.center.set(.5, -.45); scene.add(this.label, this.ring); this.a = 0; }
  static ring() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = 'rgba(255,244,214,.95)'; g.lineWidth = 5; g.beginPath(); g.arc(32, 32, 22, 0, 7); g.stroke(); g.fillStyle = 'rgba(255,244,214,.9)'; g.beginPath(); g.arc(32, 32, 5, 0, 7); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  set(target, text, cam, dt) { this.a += ((target ? 1 : 0) - this.a) * Math.min(1, dt * 14); this.label.visible = this.ring.visible = this.a > .03; if (target) { this.label.position.set(target.x, target.y, target.z); this.ring.position.copy(this.label.position); if (text !== this.text) { this.text = text; const g = this.c.getContext('2d'); g.clearRect(0, 0, 512, 96); g.font = '600 40px Barlow, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.min(500, g.measureText(text).width + 44); g.fillStyle = 'rgba(14,16,14,.78)'; g.beginPath(); g.roundRect(256 - w / 2, 14, w, 68, 12); g.fill(); g.fillStyle = '#f2ead4'; g.fillText(text, 256, 50, 470); this.t.needsUpdate = true; } } const d = Math.max(.25, this.label.position.distanceTo(cam)); this.label.scale.set(.3 * d ** .75, .056 * d ** .75, 1); this.ring.scale.setScalar(.034 * d ** .8); this.label.material.opacity = this.ring.material.opacity = this.a; }
}
const glintTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(.3, 'rgba(255,220,150,.35)'); gr.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

export class Game {
  constructor() {
    const lp = loadProfile(); this.P = lp.profile; this.recovered = lp.recovered; this.S = this.P.settings; this.run = loadRun(); this.net = new Net();
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: !IS_QUEST, powerPreference: 'high-performance' }); r.setPixelRatio(Math.min(devicePixelRatio, IS_QUEST ? 1 : 1.5)); r.setSize(innerWidth, innerHeight); r.outputColorSpace = THREE.SRGBColorSpace; r.xr.enabled = true; r.xr.setReferenceSpaceType('local-floor'); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; document.body.appendChild(r.domElement);
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, .05, 200); this.clock = new THREE.Clock(); this.t = 0;
  }
  // Everything that needs the models and textures, once they have loaded.
  init() {
    const r = this.renderer; this.wind = { value: 0 }; this.focus = [new FocusTag(this.scene), new FocusTag(this.scene)];
    this.torch = new THREE.SpotLight(0xffecd0, 0, 26, .66, 1, .95); if (this.quality() === 'high') { this.torch.castShadow = true; this.torch.shadow.mapSize.setScalar(1024); this.torch.shadow.camera.near = .25; this.torch.shadow.bias = -.002; this.torch.shadow.normalBias = .03; } this.torch.position.set(0, 0, 0); this.torchT = new THREE.Object3D(); this.torchT.position.set(0, 0, -1); this.scene.add(this.torch, this.torchT); this.torch.target = this.torchT;
    this.flashL = new THREE.PointLight(0xffc880, 0, 9, 2); this.scene.add(this.flashL);
    this.ui = new UI(this.scene); this.player = new Player(r, this.camera, this.scene, this.S); this.parts = new Particles(this.scene);
    this.actors = new Map(); this.pickMeshes = new Map(); this.devMeshes = new Map(); this.projMeshes = new Map(); this.markers = []; this.tracers = []; this.hurtFlash = 0;
    this.lasers = { left: makeLaser(), right: makeLaser() }; this.player.hands.left.ctrl.add(this.lasers.left); this.player.hands.right.ctrl.add(this.lasers.right);
    const vt = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 40, 128, 128, 128); gr.addColorStop(0, 'rgba(120,8,8,0)'); gr.addColorStop(.55, 'rgba(120,8,8,.25)'); gr.addColorStop(1, 'rgba(90,0,0,.95)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(c); })();
    this.hurtRing = new THREE.Mesh(new THREE.PlaneGeometry(.36, .36), new THREE.MeshBasicMaterial({ map: vt, transparent: true, opacity: 0, depthTest: false, depthWrite: false })); this.hurtRing.position.z = -.12; this.hurtRing.renderOrder = 998; this.camera.add(this.hurtRing);
    this.fade = new THREE.Mesh(new THREE.SphereGeometry(.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false })); this.fade.renderOrder = 1000; this.camera.add(this.fade);
    this.screens = new Screens(this); this.player.onFire = (o, d, id) => this.muzzle(o, d, id); this.player.onSelect = () => (this.hudDirty = true); this.player.onMantle = () => audio.play('swing', null, { gain: .4 }); this.player.onStow = (id, drew) => audio.play('place', null, { gain: drew ? .7 : .5 }); this.player.onLight = () => audio.play('dry', null, { gain: .4 });
    this.player.onKey = (code, down) => { if (!down) return; if (code === 'Escape' || code === 'KeyP') this.screens.togglePause(); if (code === 'Tab') this.screens.toggleWrist(); };
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); r.setSize(innerWidth, innerHeight); });
    r.xr.addEventListener('sessionstart', () => this.onXR(true)); r.xr.addEventListener('sessionend', () => this.onXR(false));
    this.applySettings(); r.setAnimationLoop(() => this.frame());
  }
  quality() { return this.S.quality && this.S.quality !== 'auto' ? this.S.quality : IS_Q2 ? 'low' : IS_QUEST ? 'med' : 'high'; }
  applySettings() { audio.vol = { master: this.S.vol ?? .9, sfx: this.S.sfx ?? 1, music: this.S.music ?? .55, voice: 1 }; audio.applyVol(); if (this.player) this.player.S = this.S; const q = this.quality(); this.far = q === 'low' ? 34 : q === 'med' ? 46 : 64; if (this.renderer.xr.setFoveation) this.renderer.xr.setFoveation(q === 'low' ? 1 : .6); this.renderer.xr.setFramebufferScaleFactor?.(q === 'low' ? .9 : q === 'med' ? 1 : 1.1); }
  save() { saveProfile(this.P); }
  saveRun() { saveRun(this.run); }
  async boot() { const bar = (k) => { const e = document.getElementById('loading'); if (e) e.textContent = `Loading the world… ${Math.round(k * 100)}%`; }; bar(.1); await Promise.all([loadArt(this.quality(), bar), loadHumans()]); if (!humansReady()) throw new Error('character files are missing'); this.init(); this.startHideout(); }
  onXR(on) { this.xrOn = on; this.player.wantLock = !on; if (on) { audio.init(); this.player.place(this.player.x, this.player.y, this.player.z, this.player.yaw + Math.PI); } document.getElementById('overlay')?.classList.toggle('hidden', on); this.screens.onXR(on); }
  // ---------- worlds ----------
  loadWorld(map) {
    if (this.view) { this.scene.remove(this.view.group); this.view.dispose(); } for (const m of [this.actors, this.pickMeshes, this.devMeshes, this.projMeshes]) { for (const a of m.values()) { this.scene.remove(a.mesh || a); for (const k of ['tag', 'sus', 'blob']) if (a[k]) this.scene.remove(a[k]); } m.clear(); } for (const mk of this.markers) this.scene.remove(mk); this.markers = [];
    this.map = map; this.view = new WorldView(map, this.wind, this.quality()); this.view.local = !!this.session?.local; this.scene.add(this.view.group); const sky = map.sky || { fog: 0x707070, near: 18, far: 70 }; this.scene.fog = new THREE.Fog(sky.fog, sky.near, Math.min(sky.far, this.far + 10)); this.scene.background = new THREE.Color(sky.fog);
    audio.setEnv(ENV[map.id] || 'interior'); this.lastState = null;
  }
  setSession(sess, me) { this.session?.close(); this.session = sess; this.me = me; this.loadWorld(sess.map); const s = sess.state(); this.pickups = s?.pickups || []; const p = s?.players.find((q) => q.id === me); if (p) this.player.place(p.x, p.y, p.z, sess.map.id === 'hideout' ? Math.PI : p.yaw); this.hudDirty = true; this.overT = 0; this.downShown = false; this.player.light = false; }
  playerCfg(extra = {}) { const run = this.run, ch = run?.char || this.P.lastChar || 'survivor', cos = COSMETICS[run?.cosmetic || this.P.chars[ch]?.cosmetic || 'default']; return { id: 'me', char: ch, inv: run?.inv, hp: run?.hp ?? undefined, nodes: run?.nodes || [], tint: cos?.tint ?? null, simple: !!this.S.simple, ...extra }; }
  startHideout() { this.mode = 'hideout'; this.enc = null; const sess = new LocalSession({ mode: 'hideout', map: 'hideout', seed: 1, players: [this.playerCfg()] }, 'me'); this.setSession(sess, 'me'); audio.setIntensity(0, 'hideout'); this.screens.hideout(); }
  startEncounter(idx, gambits) {
    const { cfg, node } = RUN.encounterConfig(this.run, this.P, idx, gambits); cfg.players = [this.playerCfg()]; this.enc = { node, gambits, start: Date.now() }; this.mode = 'encounter';
    this.screens.clear(); const sess = new LocalSession(cfg, 'me'); this.setSession(sess, 'me'); audio.setIntensity(0, 'play'); this.screens.encounterHud(node);
  }
  startCoopLocal(opts) { this.mode = 'solo-coop'; this.enc = null; const cfg = { mode: 'coop', map: opts.map, type: opts.type, fac: opts.fac, tier: opts.tier || 3, difficulty: opts.difficulty ?? 1, mods: opts.mods || [], companion: opts.companion, seed: (Math.random() * 2 ** 30) | 0, players: [this.playerCfg({ inv: undefined, hp: undefined, nodes: [] })] }; this.screens.clear(); this.setSession(new LocalSession(cfg, 'me'), 'me'); this.screens.encounterHud(null); }
  startNet(cfg, you) { this.mode = 'net'; this.enc = null; this.netCfg = cfg; this.screens.clear(); this.setSession(new NetSession(this.net, cfg, you), you); audio.setIntensity(0, 'play'); this.screens.encounterHud(null); }
  // ---------- outcome ----------
  encounterOver(s) {
    if (this.mode === 'encounter') { const sim = this.session.sim, me = sim.byId.get('me'); const out = RUN.finishEncounter(this.run, this.P, this.enc.node, sim, me, this.enc.gambits);
      if (!out.win) { const rec = RUN.endRun(this.run, this.P, false); this.run = null; saveRun(null); this.save(); this.startHideout(); this.screens.runOver(rec, out); return; }
      if (this.enc.node.type === 'boss') { const rec = RUN.endRun(this.run, this.P, true); this.run = null; saveRun(null); this.save(); this.startHideout(); this.screens.runOver(rec, out); return; }
      this.saveRun(); this.save(); this.startHideout(); this.screens.results(out); return; }
    if (this.mode === 'solo-coop') { this.startHideout(); this.screens.message(s.over.win ? 'Encounter cleared' : 'You fell', s.over.why || ''); return; }
  }
  abandon() { if (this.mode === 'encounter') { const rec = RUN.endRun(this.run, this.P, false); this.run = null; saveRun(null); this.save(); this.startHideout(); this.screens.runOver(rec, null); } else if (this.mode === 'net') { this.net.send({ t: 'leave' }); this.startHideout(); this.screens.lobby(); } else this.startHideout(); }
  // ---------- per frame ----------
  frame() {
    const dt = Math.min(this.clock.getDelta(), .05); this.t += dt; if (this.wind) this.wind.value = this.t; const sess = this.session; if (!sess) { this.renderer.render(this.scene, this.camera); return; }
    if (!this.paused || !sess.local) sess.step(dt); const s = sess.state(); if (s) { if (s.pickups) this.pickups = s.pickups; this.lastState = s; }
    const st = this.lastState, me = st?.players.find((p) => p.id === this.me), meInv = st?.me?.inv;
    const allies = st ? [...st.players.filter((p) => p.id !== this.me && p.down && p.team === me?.team), ...st.npcs.filter((n) => n.comp && n.downed)] : [];
    const world = { map: this.map, me, meInv, pickups: this.pickups || [], devs: st?.devs || [], allies, cmd: (c) => (this.uiBlock ? false : sess.cmd(c)) };
    this.uiBlock = false; this.pointers(dt); this.player.uiFocus = !!this.screens.modal && !this.xrOn;
    this.player.update(dt, world);
    if (me && !me.dead) { if (sess.local) sess.cmd(this.player.pose()); else if ((this.poseT = (this.poseT || 0) + dt) > 1 / 30) { this.poseT = 0; sess.cmd(this.player.pose()); } }
    if (st) { const cam = this.camera.getWorldPosition(new THREE.Vector3()); this.view.update(st, dt, cam, this.far); this.syncActors(st, dt); this.syncPickups(cam); this.syncOwn(st, dt, cam); this.syncDevs(st, dt); this.syncProjs(st); this.syncMarkers(st, cam); }
    const ev = sess.events(); if (ev.length) this.handleEvents(ev, st, me);
    // respawn / death / over
    if (me) { if (this.prevMe?.respawn > 0 && me.respawn <= 0) this.player.place(me.x, me.y, me.z, me.yaw); if (me.down && !this.downShown) { this.downShown = true; } if (!me.down) this.downShown = false; this.prevMe = me; }
    if (st?.over && this.mode !== 'hideout' && this.mode !== 'net') { this.overT += dt; if (this.overT > 3 && !this.overDone) { this.overDone = true; this.encounterOver(st); } } else this.overDone = false;
    // effects and feedback
    this.parts.update(dt); this.tracers = this.tracers.filter((t) => { t.life -= dt; t.line.material.opacity = Math.max(0, t.life / .08); if (t.life <= 0) { this.scene.remove(t.line); t.line.geometry.dispose(); return false; } return true; });
    this.flashL.intensity = Math.max(0, this.flashL.intensity - dt * 120); this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.5); const low = me && me.maxHp ? 1 - me.hp / me.maxHp : 0; this.hurtRing.material.opacity = Math.min(.85, this.hurtFlash * .6 + Math.max(0, low - .5) * 1.1 + (me?.down ? .45 : 0));
    this.fade.material.opacity += ((me?.dead || (me?.respawn > 0) ? .85 : 0) - this.fade.material.opacity) * Math.min(1, dt * 3);
    if (me && me.hp / me.maxHp < .3 && !me.dead && (this.beatT = (this.beatT || 0) - dt) <= 0) { this.beatT = .9; audio.play('pound', null, { gain: .25, bus: audio.sfx }); }
    this.updateTorch(me, st); const h = this.camera.getWorldPosition(new THREE.Vector3()), f = this.camera.getWorldDirection(new THREE.Vector3()); audio.listener(h, f, new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.getWorldQuaternion(new THREE.Quaternion())));
    if (st && this.mode !== 'hideout') audio.setIntensity(st.int || 0, 'play');
    this.screens.update(dt, st, me, meInv); this.ui.update(); if (this.player.mouse.clickQ && !this.player.mouse.down[0]) { if (this._cq) { this.player.mouse.clickQ = false; this._cq = false; } else this._cq = true; } else this._cq = false; this.renderer.render(this.scene, this.camera);
  }
  pointers() {
    const ui = this.ui, o = new THREE.Vector3(), d = new THREE.Vector3();
    if (this.xrOn) { for (const side of ['left', 'right']) { const h = this.player.hands[side]; if (!h.src) { this.lasers[side].setLen(null); continue; } h.ctrl.getWorldPosition(o); d.set(0, 0, -1).transformDirection(h.ctrl.matrixWorld); const busy = h.held && EQUIP[h.held.id]?.kind === 'gun'; const hit = busy ? null : ui.point(side, o, d, !!h.trigOn); this.lasers[side].setLen(hit); if (hit !== null && h.trigOn) this.uiBlock = true; } return; }
    this.lasers.left.setLen(null); this.lasers.right.setLen(null);
    if (this.player.mouse.locked) { this.camera.getWorldPosition(o); this.camera.getWorldDirection(d); const busy = this.player.desk.held && EQUIP[this.player.desk.held.id]?.kind === 'gun'; const pr = this.player.mouse.down[0] || this.player.mouse.clickQ; const hit = busy ? null : ui.point('center', o, d, pr); if (hit !== null) { if (pr) this.uiBlock = true; document.body.classList.add('aimui'); } else document.body.classList.remove('aimui'); }
    else if (this.player.mouse.x !== undefined) { const ndc = new THREE.Vector2(this.player.mouse.x / innerWidth * 2 - 1, -(this.player.mouse.y / innerHeight) * 2 + 1); const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.camera); ui.point('mouse', rc.ray.origin, rc.ray.direction, this.player.mouse.down[0] || this.player.mouse.clickQ); }
  }
  updateTorch(me, st) {
    const on = !!me?.light && !me.dead; this.torch.intensity = on ? 9.5 : 0; this.torch.visible = on || this.quality() !== 'high'; if (!on) return; const p = new THREE.Vector3(), d = new THREE.Vector3();
    if (this.xrOn) { const h = this.player.hands[this.S.hand === 'left' ? 'right' : 'left']; const src = h.src ? h.ctrl : this.camera; src.getWorldPosition(p); d.set(0, 0, -1).transformDirection(src.matrixWorld); } else { this.camera.getWorldPosition(p); this.camera.getWorldDirection(d); p.y -= .15; }
    const tw = this.torchD ||= d.clone(); tw.lerp(d, .45).normalize(); this.torch.position.copy(p); this.torchT.position.copy(p).add(tw); void st;
  }
  muzzle(o, d, id) { this.shotFrom = o.clone(); this.flashL.position.copy(o).addScaledVector(d, .1); this.flashL.intensity = 9; this.parts.burst(o.x + d.x * .06, o.y + d.y * .06, o.z + d.z * .06, 5, 0xffd080, 1.4, .2, .07); this.parts.burst(o.x + d.x * .1, o.y + d.y * .1, o.z + d.z * .1, 3, 0x777770, .4, .6, .5); void id; }
  // The player's own hands, held things and holstered gear take the light of the place they are in; labels follow the hands.
  syncOwn(st, dt, cam) {
    const P = this.player; if ((this.ownT = (this.ownT || 0) - dt) <= 0) { this.ownT = .12; const L = this.view.lightAtPoint(P.x, P.y, P.z); (this.ownC ||= new THREE.Color()).lerp(L.lit.lerp(L.dark, st.lightsOut ? 1 : 0), this.ownSet ? .5 : 1); this.ownSet = true; for (const h of Object.values(P.hands)) for (const o of [h.model, h.arm, h.heldObj]) if (o) setLight(o, this.ownC); for (const o of P.gear.values()) setLight(o, this.ownC); if (P.desk.obj) setLight(P.desk.obj, this.ownC); }
    const L = this.xrOn ? [P.hands.left.hover, P.hands.right.hover] : [P.look, null]; if (L[0] && L[1] && L[0].text === L[1].text && Math.hypot(L[0].x - L[1].x, L[0].y - L[1].y, L[0].z - L[1].z) < .2) L[0] = null; this.focus.forEach((f, i) => f.set(L[i], L[i] ? (this.xrOn ? L[i].text : 'E  ' + L[i].text) : '', cam, dt));
  }
  // ---------- actors ----------
  syncActors(s, dt) {
    const seen = new Set(), list = [...s.npcs.map((n) => ['n' + n.id, n, false]), ...s.players.filter((p) => p.id !== this.me).map((p) => ['p' + p.id, p, true])];
    for (const [key, a, isP] of list) {
      seen.add(key); let A = this.actors.get(key);
      if (!A) { const idn = typeof a.id === 'number' ? a.id : hash(String(a.id)) % 100000; const spec = isP ? playerSpec(CHARACTERS[a.char] || CHARACTERS.survivor, a.tint, idn) : a.comp ? companionSpec(COMPANIONS[a.comp] || COMPANIONS.odile, idn) : npcSpec(a.kind, a.fac, a.variant || 0, idn);
        const mesh = makeActor(spec); mesh.position.set(a.x, a.y, a.z); this.scene.add(mesh); A = { mesh, key, tagT: 0, blob: new THREE.Mesh(shadowGeo, shadowMat) }; A.blob.renderOrder = 1; this.scene.add(A.blob); if (a.boss || a.comp || isP) { A.tag = labelSprite(a.name || (isP ? a.name : ''), isP ? '#e8e2cf' : a.comp ? '#9fd08a' : '#e07a5f', .45); A.tag.visible = !!(a.name); this.scene.add(A.tag); }
        A.sus = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, color: 0xffd060, transparent: true, depthTest: false })); A.sus.scale.setScalar(.18); A.sus.renderOrder = 11; this.scene.add(A.sus); this.actors.set(key, A); }
      const m = A.mesh, k = Math.min(1, dt * 14); m.position.x += (a.x - m.position.x) * k; m.position.y += (a.y - m.position.y) * k; m.position.z += (a.z - m.position.z) * k; let dy = a.yaw - m.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); m.rotation.y += dy * Math.min(1, dt * 10);
      let anim; if (isP) anim = a.dead ? 'dead' : a.down ? 'down' : a.respawn > 0 ? 'dead' : a.crouch ? 'crouch' : a.held && EQUIP[a.held]?.kind === 'gun' ? 'aim' : a.spd > 3.2 ? 'run' : a.spd > .4 ? 'walk' : 'idle'; else anim = a.hp <= 0 || a.state === 'defeated' ? 'dead' : a.downed ? 'down' : a.anim || 'idle';
      m.visible = !(isP && a.respawn > 0 && a.dead) && Math.hypot(a.x - this.player.x, a.z - this.player.z) < this.far + 6; A.blob.visible = m.visible; A.blob.position.set(m.position.x, m.position.y + .015, m.position.z); A.blob.scale.setScalar(anim === 'dead' ? 1.7 : (a.r || .3) * 3.4); animateActor(m, anim, a.spd || 0, dt, this.t);
      if ((A.tagT -= dt) <= 0) { A.tagT = .25 + Math.random() * .1; const L = this.view.lightAtPoint(a.x, a.y, a.z), c = L.lit.clone().lerp(L.dark, s.lightsOut ? 1 : 0); setActorLight(m, c); }
      if (A.tag) { A.tag.position.set(m.position.x, m.position.y + (a.h || 1.8) + .35, m.position.z); }
      const sus = !isP && !a.comp && a.team !== 'p' && a.hp > 0 ? (a.tgt ? 1 : a.sus || 0) : 0; A.sus.visible = sus > .08 && this.mode !== 'net'; if (A.sus.visible) { A.sus.position.set(m.position.x, m.position.y + (a.h || 1.8) + .15, m.position.z); A.sus.material.color.setHSL(.14 - sus * .14, 1, .55); A.sus.scale.setScalar(.1 + sus * .14); }
    }
    for (const [k, A] of this.actors) if (!seen.has(k)) { this.scene.remove(A.mesh); this.scene.remove(A.blob); A.tag && this.scene.remove(A.tag); this.scene.remove(A.sus); this.actors.delete(k); }
  }
  syncPickups(cam) {
    const list = this.pickups || [], seen = new Set();
    for (const q of list) { seen.add(q.id); let m = this.pickMeshes.get(q.id); if (!m) { m = pickupMesh(q.kind, q.sub, q.n); const bb = m.geometry.boundingBox, rod = q.kind === 'equip' && bb.max.y - bb.min.y > .05; m.rotation.set(0, q.rot || 0, rod ? Math.PI / 2 : 0, 'YXZ'); m.userData.lift = rod ? -bb.min.x : -bb.min.y; this.scene.add(m); this.pickMeshes.set(q.id, m); } m.position.set(q.x, q.y - .015 + m.userData.lift, q.z); const d = Math.hypot(q.x - cam.x, q.z - cam.z); m.visible = d < 22; const k = Math.round(q.x * 9) + ':' + Math.round(q.y * 5) + ':' + Math.round(q.z * 9); if (m.visible && m.userData.k !== k) { m.userData.k = k; const L = this.view.lightAtPoint(q.x, q.y - .5, q.z); setLight(m, this.lastState?.lightsOut ? L.dark : L.lit); } }
    for (const [id, m] of this.pickMeshes) if (!seen.has(id)) { this.scene.remove(m); this.pickMeshes.delete(id); }
  }
  syncDevs(s, dt) {
    const seen = new Set();
    for (const d of s.devs || []) { seen.add(d.id); let m = this.devMeshes.get(d.id); if (!m) { m = devModel(d); this.scene.add(m); this.devMeshes.set(d.id, m); } m.position.set(d.x, d.y, d.z); if (d.yaw !== undefined) m.rotation.y = d.yaw;
      const u = m.userData; if (u.light) u.light.material.color.set(d.used ? 0x7fb069 : d.cool > 0 ? 0xc8553d : d.on === false ? 0x444444 : 0xd9a441); if (u.fire) { u.fire.scale.setScalar(1 + Math.sin(this.t * 17 + d.id) * .12); if (Math.random() < dt * 20) this.parts.burst(d.x + (Math.random() - .5) * d.r, d.y + .1, d.z + (Math.random() - .5) * d.r, 1, 0xff8a30, .6, 2.5, .7); }
      if (u.cloud) { u.cloud.visible = d.on !== false; u.cloud.material.opacity = .22 + Math.sin(this.t * 1.5) * .05; u.cloud.rotation.y += dt * .2; } if (u.blink) u.blink.visible = Math.sin(this.t * 8) > 0; }
    for (const [id, m] of this.devMeshes) if (!seen.has(id)) { this.scene.remove(m); this.devMeshes.delete(id); }
  }
  syncProjs(s) { const seen = new Set(); for (const q of s.projs || []) { seen.add(q.id); let m = this.projMeshes.get(q.id); if (!m) { m = equipMesh(q.what); this.scene.add(m); this.projMeshes.set(q.id, m); } m.position.set(q.x, q.y, q.z); m.rotation.x += .3; m.rotation.z += .17; if (Math.random() < .2) setLight(m, this.ownC || new THREE.Color(.4, .4, .4)); } for (const [id, m] of this.projMeshes) if (!seen.has(id)) { this.scene.remove(m); this.projMeshes.delete(id); } }
  syncMarkers(s, cam) {
    const mk = s.obj?.markers || []; if (mk.length !== this.markers.length || mk.some((q, i) => this.markers[i]?.userData.label !== q.label)) { for (const o of this.markers) this.scene.remove(o); this.markers = mk.map((q) => { const sp = labelSprite(q.label || '', '#d9a441', .6); sp.userData.label = q.label; this.scene.add(sp); return sp; }); }
    mk.forEach((q, i) => { const sp = this.markers[i], d = Math.hypot(q.x - cam.x, q.z - cam.z); sp.position.set(q.x, (q.y || 0) + 2.2, q.z); const sc = Math.max(.35, d * .13); sp.scale.set(.6 * sc, .15 * sc, 1); sp.material.opacity = d < 5 ? .35 : .9; sp.visible = this.S.markers !== false && d > 2.5; });
  }
  // ---------- events -> audio + effects ----------
  handleEvents(ev, s, me) {
    const npc = (id) => s?.npcs.find((n) => n.id === id);
    for (const e of ev) {
      if ((e.t === 'bark' || e.t === 'alert') && e.id !== undefined) { const n = npc(e.id); if (n) { e.x = n.x; e.y = n.y + (n.h || 1.7) * .9; e.z = n.z; e.kind = n.kind; e.fac = n.comp ? 'rival' : n.fac; } if (e.t === 'alert') { e.t = 'bark'; e.alert = true; } if (e.text && e.id !== undefined) this.screens.subtitle(e.who || '', e.text, n2(npc(e.id))); }
      switch (e.t) {
        case 'shot': { const from = e.p === this.me && this.shotFrom ? this.shotFrom : e; for (const [x, y, z, k] of e.ends || []) { this.tracer(from.x, from.y, from.z, x, y, z); if (k === 2) this.parts.burst(x, y, z, 5, 0xd8c8a0, 1.6, .6, .3); } if (e.p !== this.me) { this.flashL.position.set(e.x, e.y, e.z); this.flashL.intensity = 5; } break; }
        case 'nshot': this.tracer(e.x, e.y, e.z, e.tx, e.ty, e.tz); this.flashL.position.set(e.x, e.y, e.z); this.flashL.intensity = 4; break;
        case 'hit': this.parts.burst(e.x, e.y, e.z, e.head ? 14 : 8, e.fac === 'bloom' ? 0x5a8a6a : 0x7a1a12, 2.2, .8, .5); if (e.p === this.me) this.screens.hitMark(e.head); break;
        case 'hurt': if (e.p === this.me) { this.hurtFlash = Math.min(1.2, this.hurtFlash + .4 + (e.amt || 10) / 40); this.hapticBoth(.7, 80); } break;
        case 'kill': this.parts.burst(e.x, e.y + 1, e.z, 12, 0x5a3a2a, 2, .6, .7); break;
        case 'glass': case 'shatter': this.parts.burst(e.x, e.y, e.z, 16, 0xcfe6ee, 3, .6, .7); break;
        case 'burst': this.parts.burst(e.x, e.y, e.z, 18, e.what === 'flash' ? 0xffffff : e.what === 'ember' ? 0xff7a20 : 0x8aa080, 3, 1, .8); if (e.what === 'flash') { this.flashL.position.set(e.x, e.y + .5, e.z); this.flashL.intensity = 18; } break;
        case 'zap': this.tracer(e.x, e.y, e.z, e.tx ?? e.x, e.ty ?? e.y, e.tz ?? e.z, 0x9fd8ff); break;
        case 'correct': if (e.p === this.me) this.player.place(e.x, e.y, e.z, this.player.yaw); break;
        case 'respawn': if (e.p === this.me) this.player.place(e.x, e.y, e.z, 0); break;
        case 'doc': if (e.p === this.me) this.screens.doc(e.i); break;
        case 'bossintro': this.screens.banner(e.name, e.line + (e.hint ? '\n' + e.hint : ''), 7); break;
        case 'phase': this.screens.banner(e.name, 'Phase ' + e.n, 3); break;
        case 'got': if (e.p === this.me) { this.screens.toast(gotText(e)); this.hudDirty = true; } break;
        case 'full': if (e.p === this.me) this.screens.toast(`No room for more ${itemName(e.kind)}.`); break;
        case 'melee': if (e.p === this.me) { this.player.lastStrike?.pulse(1, 70 + 60 * (e.power || 1)); this.player.kick = Math.max(this.player.kick || 0, .03); } break;
        case 'impact': if (e.p === this.me) this.player.lastStrike?.pulse(.6, 45); this.parts.burst(e.x, e.y, e.z, 4, 0x9a8f7a, 1, .5, .35); break;
        case 'interrupt': this.parts.burst(e.x, e.y, e.z, 6, 0xb0a898, 1.6, .5, .3); break;
        case 'block': if (e.p === this.me) { this.hapticBoth(e.sharp ? 1 : .6, e.sharp ? 140 : 70); this.screens.toast(e.sharp ? 'Parried' : 'Blocked', .9); } break;
        case 'locked': if (e.p === this.me) this.screens.toast('Locked. Find the key, or pry it open.'); break;
        case 'search': if (e.p === this.me && e.empty) this.screens.toast('Empty.', 1.2); break;
        case 'down': if (e.p === this.me) this.screens.banner('Down', 'Crawl to cover. An ally can pick you up.', 3); break;
        case 'laststand': if (e.p === this.me) this.screens.banner('Last stand', 'One more chance.', 2); break;
        case 'over': if (this.mode === 'net' || this.mode === 'hideout') break; this.screens.banner(e.win ? 'Done' : 'Fallen', e.why || '', 3); break;
      }
    }
    const occl = (p) => { const h = this.camera.getWorldPosition(new THREE.Vector3()); return !this.map.los({ x: h.x, y: h.y, z: h.z }, p); };
    audio.events(ev, this.me, occl); void me;
  }
  tracer(x0, y0, z0, x1, y1, z1, color = 0xffe0a0) { const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)]); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 })); this.scene.add(l); this.tracers.push({ line: l, life: .08 }); }
  hapticBoth(k, ms) { for (const h of Object.values(this.player.hands)) h.src?.gamepad?.hapticActuators?.[0]?.pulse?.(k, ms); }
}
const n2 = (n) => n || null;
const itemName = (k) => RES[k]?.name || AMMO[k]?.name || ITEMS[k]?.name || k;
function gotText(e) { if (e.kind === 'keyused') return 'Unlocked with the key'; if (e.kind === 'key') return 'Picked up a key'; if (e.kind === 'equip') return 'Took ' + (EQUIP[e.sub]?.name || e.sub); if (e.kind === 'case') return 'Took the case'; return `+${e.n} ${itemName(e.kind)}`; }
function devModel(d) {
  const g = new THREE.Group(), M = (c) => new THREE.MeshLambertMaterial({ color: c }); const add = (geo, c, y = 0) => { const m = new THREE.Mesh(geo, M(c)); m.position.y = y; g.add(m); return m; };
  switch (d.type) {
    case 'cloud': case 'vent': { const s = new THREE.Mesh(new THREE.SphereGeometry(d.r || 2, 16, 10), new THREE.MeshBasicMaterial({ color: 0x9aa868, transparent: true, opacity: .25, depthWrite: false })); s.scale.y = .55; s.position.y = .6; g.add(s); g.userData.cloud = s; if (d.type === 'vent') add(new THREE.CylinderGeometry(.25, .3, .3, 10), 0x4a4a40, .15); break; }
    case 'fire': { const f = new THREE.Mesh(new THREE.ConeGeometry((d.r || 1) * .6, .8, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xff8a30, transparent: true, opacity: .55, depthWrite: false })); f.position.y = .4; g.add(f); g.userData.fire = f; break; }
    case 'snare': add(new THREE.TorusGeometry(.22, .03, 6, 16).rotateX(Math.PI / 2), 0x3a3a34, .03); break;
    case 'beacon': add(new THREE.CylinderGeometry(.06, .08, .3, 8), 0x3a4a3a, .15); g.userData.light = add(new THREE.SphereGeometry(.05, 8, 6), 0x7fb069, .34); break;
    case 'post': add(new THREE.CylinderGeometry(.04, .04, 1, 6), 0x555550, .5); add(new THREE.BoxGeometry(.25, .15, .25), 0x6a6a60, 1.05); g.userData.light = add(new THREE.SphereGeometry(.04, 8, 6), 0x9fd8ff, 1.15); break;
    case 'chirper': add(new THREE.BoxGeometry(.1, .06, .1), 0x4a4440, .03); g.userData.blink = add(new THREE.SphereGeometry(.015, 6, 4), 0xff4030, .08); break;
    default: { add(new THREE.BoxGeometry(.7, 1.1, .5), 0x4e524a, .55); add(new THREE.BoxGeometry(.5, .25, .05), 0x2a2c28, .85).position.z = .26; g.userData.light = add(new THREE.SphereGeometry(.05, 8, 6), 0xd9a441, 1.2); if (d.label || d.type) { const sp = labelSprite(d.label || d.type, '#d9a441', .5); sp.position.y = 1.6; g.add(sp); } }
  }
  return g;
}
export { THEME, Panel, NPCS };
