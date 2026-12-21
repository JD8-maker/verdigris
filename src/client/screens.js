// Every menu and station: the hideout's physical stations (encounter board, workbench, upgrade
// bench, couch, lockers, settings bench, radio), the wrist HUD, pause, results, documents and the
// multiplayer lobby. Panels live in the world; nothing here is a dead button.
import * as THREE from 'three';
import { Panel, THEME } from './ui.js';
import { audio } from './audio.js';
import * as RUN from '../run/run.js';
import { CHARACTERS, COSMETICS, COMPANIONS, canBuyNode, charStats } from '../data/characters.js';
import { EQUIP, ITEMS, RES, AMMO, RECIPES, DOCS, equipStats } from '../data/items.js';
import { ENCOUNTERS, MODIFIERS, GAMBITS, BOSSES, DIFFICULTY, CHALLENGES, FACTIONS } from '../data/world.js';
import { MAP_INFO } from '../world/maps.js';
import { makeActor, playerSpec, animateActor } from './models.js';
import { C } from '../world/map.js';

const CHAR_IDS = Object.keys(CHARACTERS), TYPE_ICON = { assault: 'Assault', capture: 'Capture', holdout: 'Holdout', hunted: 'Hunted', scavenge: 'Scavenge', blackout: 'Blackout', escort: 'Escort', silence: 'Silence', boss: 'Boss' };
const resName = (k) => RES[k]?.name || AMMO[k]?.name || ITEMS[k]?.name || k;
const costText = (c) => Object.entries(c || {}).map(([k, n]) => `${n} ${resName(k)}`).join(', ');
const mins = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export class Screens {
  constructor(game) { this.g = game; this.st = {}; this.modal = null; this.toasts = []; this.banners = []; this.subs = []; this.preview = null; }
  get ui() { return this.g.ui; } get P() { return this.g.P; } get run() { return this.g.run; }
  clear() { this.ui.clear(); this.st = {}; this.modal = null; this.hud = null; this.notice = null; if (this.preview) { this.g.scene.remove(this.preview); this.preview = null; } this.g.paused = false; }
  onXR(on) { if (this.hud) this.attachHud(); if (this.notice) this.attachNotice(); void on; }
  // ---------- placement ----------
  station(type) { const m = this.g.map, p = m.props.find((q) => q.type === type); if (!p) return null; const sp = m.spawn, cx = (sp.x + .5) * C, cz = (sp.z + .5) * C; let dx = cx - p.x, dz = cz - p.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; return { p, x: p.x + dx * (Math.min(p.w, p.d) / 2 + .12), z: p.z + dz * (Math.min(p.w, p.d) / 2 + .12), yaw: Math.atan2(dx, dz) }; }
  at(panel, s, y = 1.45, side = 0) { panel.mesh.position.set(s.x + Math.cos(s.yaw) * side, (s.p?.y || 0) + y, s.z - Math.sin(s.yaw) * side); panel.mesh.rotation.set(0, s.yaw, 0); return panel; }
  front(panel, dist = 1.1, dy = -.1) { const c = this.g.camera, p = c.getWorldPosition(new THREE.Vector3()), f = c.getWorldDirection(new THREE.Vector3()); f.y = 0; f.normalize(); panel.mesh.position.copy(p).addScaledVector(f, dist); panel.mesh.position.y += dy; panel.mesh.lookAt(p.x, panel.mesh.position.y, p.z); }
  openModal(panel) { if (this.modal) this.ui.remove(this.modal); this.modal = panel; this.ui.add(panel); this.front(panel); if (!this.g.xrOn && document.pointerLockElement) document.exitPointerLock(); }
  closeModal() { if (this.modal) this.ui.remove(this.modal); this.modal = null; if (this.g.mode !== 'hideout') this.g.paused = false; }
  refreshAll() { for (const p of this.ui.panels) p.refresh(); }
  // ---------- hideout ----------
  hideout() {
    this.clear(); const g = this.g;
    const mk = (type, w, h, title, render, y = 1.45, side = 0) => { const s = this.station(type); if (!s) return null; const p = this.ui.add(new Panel(w, h, { title })); this.at(p, s, y, side); p.set(render); return p; };
    this.st.board = mk('board', 1.5, 1.05, 'Encounter board', (p, y) => this.drawBoard(p, y), 1.55);
    this.st.craft = mk('workbench', 1.0, .78, 'Workbench', (p, y) => this.drawCraft(p, y), 1.35);
    this.st.up = mk('upgrader', 1.1, .85, 'Upgrade bench', (p, y) => this.drawUpgrades(p, y), 1.4);
    this.st.chars = mk('couch', 1.25, .9, this.run ? 'Skills' : 'Who goes out', (p, y) => (this.run ? this.drawSkills(p, y) : this.drawChars(p, y)), 1.5);
    this.st.lockers = mk('locker', 1.1, .85, 'Lockers', (p, y) => this.drawLockers(p, y), 1.55);
    this.st.settings = mk('bench', 1.0, .85, 'Settings', (p, y) => this.drawSettings(p, y), 1.3);
    this.st.radio = mk('crate', 1.0, .8, 'Radio', (p, y) => this.drawRadio(p, y), 1.45);
    const sp = g.map.spawn, home = { x: (sp.x + .5) * C, z: (sp.z + .5) * C - 1.4, yaw: 0, p: { y: 0 } }; const w = this.ui.add(new Panel(.9, .42, { title: 'The Lantern' })); this.at(w, home, 1.6); w.mesh.rotation.y = 0; w.set((p, y) => this.drawWelcome(p, y)); this.st.welcome = w;
    this.notice = new Panel(.5, .16, { ppm: 1100, opaque: false }); this.notice.set((p) => this.drawNotice(p)); this.ui.add(this.notice); this.attachNotice();
    this.lockTab = this.lockTab || 'challenges'; this.setTab = this.setTab || 'comfort'; this.showPreview();
  }
  showPreview() { if (this.preview) this.g.scene.remove(this.preview); const s = this.station('couch'); if (!s) return; const ch = this.run?.char || this.pick || this.P.lastChar || 'survivor'; const cos = COSMETICS[this.P.chars[ch]?.cosmetic || 'default']; const m = makeActor(playerSpec(CHARACTERS[ch], cos?.tint, CHAR_IDS.indexOf(ch) + 2)); m.position.set(s.x + Math.cos(s.yaw) * 1.0, 0, s.z - Math.sin(s.yaw) * 1.0); m.rotation.y = s.yaw; this.g.scene.add(m); this.preview = m; }
  drawWelcome(p, y) {
    p.text(this.run ? `Run in progress: ${CHARACTERS[this.run.char].name}, encounter ${this.run.done.length + 1}` : 'No run in progress. Pick a survivor on the couch, then use the board.', 28, y, { size: 24, max: p.W - 56, color: THEME.dim });
    const xr = this.g.xrOn; p.text(xr ? 'Point and pull the trigger to use boards. Thumbstick to move, other stick to turn.' : 'WASD move, mouse look, E use, 1-4 hold, Q cycle item, R reload, F light, Space vault, Tab craft, Esc pause.', 28, y + 64, { size: 20, max: p.W - 56, color: THEME.ink });
  }
  drawBoard(p, y) {
    const run = this.run, W = p.W;
    if (!run) {
      y = p.text('Start a run', 30, y, { size: 30, weight: 700 }); y = p.text(`Survivor: ${CHARACTERS[this.pick || this.P.lastChar || 'survivor'].name} (change on the couch)`, 30, y + 4, { size: 22, color: THEME.dim });
      const bw = (W - 90) / 3; const go = (o) => { const ch = o.char || this.pick || this.P.lastChar || 'survivor'; if (!RUN.charUnlocked(this.P, ch)) return this.toast('That survivor is locked.'); this.g.run = RUN.newRun(this.P, ch, o); this.P.lastChar = ch; this.g.saveRun(); this.g.save(); this.g.startHideout(); this.toast('Run started. Choose a first encounter.'); };
      p.button('New run', 30, y + 20, bw, 90, () => go({ difficulty: this.diff ?? 1 }), { sub: DIFFICULTY[this.diff ?? 1].name });
      const D = RUN.dailyOptions(), done = this.P.daily[D.daily]; p.button('Daily run', 45 + bw, y + 20, bw, 90, () => go({ ...D }), { sub: `${CHARACTERS[D.char].name}${done ? ` · best ${done.score}` : ''}` });
      p.button('Custom run', 60 + bw * 2, y + 20, bw, 90, () => this.customRun(), { sub: 'Choose the rules' });
      y += 130; p.text('Difficulty', 30, y, { size: 22, color: THEME.dim }); DIFFICULTY.forEach((d, i) => p.button(d.name, 30 + i * ((W - 60) / 4), y + 30, (W - 60) / 4 - 10, 54, () => { this.diff = i; p.refresh(); }, { active: (this.diff ?? 1) === i, size: 22 }));
      y += 110; const R = this.P.records; p.text(`Best score ${R.best} · deepest run ${R.bestEnc} encounters · runs ${this.P.stats.runs} · wins ${this.P.stats.wins}`, 30, y, { size: 22, color: THEME.dim }); return;
    }
    p.text(`${CHARACTERS[run.char].name} · Parts ${run.parts} · Insight ${run.insight} · Score ${run.score}${run.daily ? ' · Daily ' + run.daily : ''}`, 30, y, { size: 24, color: THEME.accent });
    const cols = run.board, top = y + 50, cw = (W - 60) / cols.length, sel = RUN.selectable(run), nc = RUN.nextCol(run), pos = [];
    cols.forEach((col, c) => col.forEach((n, i) => { const h = (p.H - top - 90) / Math.max(3, col.length); pos.push({ c, i, x: 30 + c * cw + 6, y: top + i * h + (h - 0) * .05, w: cw - 12, h: Math.min(130, h - 10), n }); }));
    for (const a of pos) for (const j of a.n.next || []) { const b = pos.find((q) => q.c === a.c + 1 && q.i === j); if (b) p.line(a.x + a.w, a.y + a.h / 2, b.x, b.y + b.h / 2, run.at && run.at.col === a.c && run.at.idx === a.i ? THEME.accent : THEME.line, 3); }
    for (const a of pos) { const n = a.n, done = run.at && (a.c < nc) && (run.at.col === a.c ? run.at.idx === a.i : false), can = a.c === nc && sel.includes(a.i);
      p.button(n.type === 'boss' ? BOSSES[n.boss].name : TYPE_ICON[n.type], a.x, a.y, a.w, a.h, () => this.nodeDetail(a.i), { disabled: !can, active: done, size: 20, sub: `${MAP_INFO[n.map]?.name || n.map}${n.mods.length ? ' · ' + n.mods.length + ' mod' : ''}`, color: n.type === 'boss' ? THEME.bad : null }); }
    p.button('Abandon run', W - 230, p.H - 70, 200, 50, () => this.confirm('Abandon this run?', 'It counts as a loss.', () => { RUN.endRun(run, this.P, false); this.g.run = null; this.g.saveRun(); this.g.save(); this.g.startHideout(); }), { size: 20, color: THEME.bad });
  }
  nodeDetail(idx) {
    const run = this.run, n = run.board[RUN.nextCol(run)][idx], chosen = new Set(); const pan = new Panel(1.0, .82, { title: n.type === 'boss' ? BOSSES[n.boss].name : ENCOUNTERS[n.type].name });
    pan.set((p, y) => { const W = p.W; y = p.text(`${MAP_INFO[n.map].name} · ${FACTIONS[n.fac]?.name || ''} · Tier ${n.tier}`, 30, y, { size: 24, color: THEME.accent });
      y = p.text(n.type === 'boss' ? BOSSES[n.boss].hint : `${ENCOUNTERS[n.type].desc} ${ENCOUNTERS[n.type].risk}`, 30, y + 6, { size: 22, max: W - 60 });
      if (n.companion) y = p.text(`Companion: ${COMPANIONS[n.companion].name} (${COMPANIONS[n.companion].role})`, 30, y + 6, { size: 22, color: THEME.good });
      y = p.text(`Reward: ${n.reward.parts} parts${n.reward.insight ? `, ${n.reward.insight} insight` : ''}`, 30, y + 6, { size: 22, color: THEME.dim });
      if (n.mods.length) { y = p.text('Modifiers', 30, y + 10, { size: 22, weight: 700 }); for (const m of n.mods) y = p.text(`${MODIFIERS[m].name}: ${MODIFIERS[m].desc}`, 40, y, { size: 20, max: W - 80, color: MODIFIERS[m].good > 0 ? THEME.good : MODIFIERS[m].good < 0 ? THEME.bad : THEME.ink }); }
      y = p.text('Gambits (pick up to two)', 30, y + 10, { size: 22, weight: 700 }); for (const gid of n.gambits) { const G = GAMBITS[gid]; p.button(`${G.name}`, 30, y, W - 60, 56, () => { if (chosen.has(gid)) chosen.delete(gid); else if (chosen.size < 2) chosen.add(gid); p.refresh(); }, { active: chosen.has(gid), size: 20, sub: `${G.desc} · +${G.reward.parts || 0} parts${G.reward.insight ? ' +' + G.reward.insight + ' insight' : ''}` }); y += 64; }
      p.button('Go', W - 250, p.H - 80, 220, 60, () => { this.closeModal(); this.g.startEncounter(idx, [...chosen]); }, { color: THEME.accent }); p.button('Back', 30, p.H - 80, 180, 60, () => this.closeModal()); });
    this.openModal(pan);
  }
  customRun() {
    const o = { char: this.pick || this.P.lastChar || 'survivor', difficulty: 1, length: 6, startRes: 'normal', boss: null }; const pan = new Panel(1.05, .8, { title: 'Custom run' });
    pan.set((p, y) => { const W = p.W, row = (label, opts, get, set, yy) => { p.text(label, 30, yy + 14, { size: 22, color: THEME.dim }); const bw = (W - 260) / opts.length; opts.forEach(([v, t], i) => p.button(t, 230 + i * bw, yy, bw - 8, 50, () => { set(v); p.refresh(); }, { active: get() === v, size: 18 })); return yy + 62; };
      y = row('Survivor', CHAR_IDS.filter((c) => RUN.charUnlocked(this.P, c)).map((c) => [c, CHARACTERS[c].name.split(' ')[0]]), () => o.char, (v) => (o.char = v), y);
      y = row('Difficulty', DIFFICULTY.map((d, i) => [i, d.name]), () => o.difficulty, (v) => (o.difficulty = v), y); y = row('Length', [[4, '4'], [6, '6'], [8, '8']], () => o.length, (v) => (o.length = v), y);
      y = row('Supplies', [['none', 'Nothing'], ['normal', 'Normal'], ['plenty', 'Plenty']], () => o.startRes, (v) => (o.startRes = v), y); y = row('Boss', [[null, 'Random'], ...RUN.availableBosses(this.P).map((b) => [b, BOSSES[b].name.replace('The ', '')])], () => o.boss, (v) => (o.boss = v), y);
      p.text('Custom runs keep records but are marked custom.', 30, y + 6, { size: 18, color: THEME.dim });
      p.button('Start', W - 230, p.H - 76, 200, 56, () => { this.closeModal(); this.g.run = RUN.newRun(this.P, o.char, { ...o, custom: true, boss: o.boss || undefined }); this.g.saveRun(); this.g.startHideout(); }); p.button('Back', 30, p.H - 76, 160, 56, () => this.closeModal()); });
    this.openModal(pan);
  }
  drawCraft(p, y) {
    const run = this.run; if (!run) { p.text('Start a run to craft. Crafting uses what you carry.', 30, y, { size: 24, max: p.W - 60, color: THEME.dim }); return; }
    const inv = run.inv; p.text(Object.keys(RES).map((k) => `${RES[k].name} ${inv.res[k] || 0}`).join(' · '), 30, y, { size: 20, color: THEME.dim, max: p.W - 60 }); y += 56;
    const rec = Object.values(RECIPES), known = new Set(CHARACTERS[run.char].recipes || []); let row = 0;
    for (const r of rec) { if (r.needs && !known.has(r.id)) continue; const can = Object.entries(r.cost).every(([k, n]) => (inv.res[k] || 0) >= n), have = inv.items[r.out] ?? inv.ammo[r.out] ?? 0; const x = 30 + (row % 2) * ((p.W - 70) / 2 + 10), yy = y + Math.floor(row / 2) * 70; row++;
      p.button(`${resName(r.out)} (${have})`, x, yy, (p.W - 70) / 2, 62, () => { if (this.g.session.cmd({ t: 'craft', id: r.id })) { audio.play('craft'); this.g.saveRun(); } else this.toast('Cannot carry more, or missing parts.'); p.refresh(); }, { disabled: !can, size: 20, sub: costText(r.cost) }); }
  }
  drawUpgrades(p, y) {
    const run = this.run; if (!run) { p.text('Start a run to upgrade equipment. Upgrades cost parts and last the run.', 30, y, { size: 24, max: p.W - 60, color: THEME.dim }); return; }
    p.text(`Parts ${run.parts}${run.freeUp ? ' · next upgrade free' : ''}`, 30, y, { size: 22, color: THEME.accent }); y += 40; const eq = run.inv.equip; this.upSel = this.upSel && Object.values(eq).includes(this.upSel) ? this.upSel : eq.hip || eq.melee;
    Object.entries(eq).filter(([, v]) => v).forEach(([slot, id], i) => p.button(EQUIP[id].name, 30 + i * 200, y, 190, 50, () => { this.upSel = id; p.refresh(); }, { active: this.upSel === id, size: 20, sub: slot })); y += 64;
    const id = this.upSel, E = EQUIP[id], have = run.inv.ups[id] || [], s = equipStats(id, have); p.text(`${E.role}. ${E.dmg ? 'Damage ' + Math.round(s.dmg) : ''}${s.mag ? ' · Mag ' + s.mag : ''}${s.reload ? ' · Reload ' + s.reload.toFixed(1) + 's' : ''}`, 30, y, { size: 20, color: THEME.dim, max: p.W - 60 }); y += 36;
    for (const u of E.ups) { const own = have.includes(u.id), cost = RUN.upgradeCost(run, this.P, id, u.id); p.button(`${u.name}${own ? ' (fitted)' : ` · ${cost} parts`}`, 30, y, p.W - 60, 58, () => { if (RUN.buyUpgrade(run, this.P, id, u.id)) { audio.play('craft'); this.g.saveRun(); } else this.toast('Not enough parts.'); p.refresh(); }, { disabled: own || run.parts < cost, size: 20, sub: `${u.desc}. ${u.con}` }); y += 64; }
    const buy = RUN.availableEquip(this.P).filter((e) => !Object.values(eq).includes(e)); if (buy.length && y < p.H - 70) { const bw = (p.W - 60) / Math.min(4, buy.length); buy.slice(0, 4).forEach((e, i) => p.button(`${EQUIP[e].name}`, 30 + i * bw, p.H - 72, bw - 8, 56, () => { if (RUN.buyEquip(run, this.P, e)) { this.g.saveRun(); this.g.startHideout(); } else this.toast('Not enough parts.'); }, { size: 18, sub: `${RUN.EQUIP_PRICE[e]} parts · ${EQUIP[e].slot}`, disabled: run.parts < RUN.EQUIP_PRICE[e] })); }
  }
  drawChars(p, y) {
    const cur = this.pick || this.P.lastChar || 'survivor', bw = (p.W - 60) / 4;
    CHAR_IDS.forEach((c, i) => { const ok = RUN.charUnlocked(this.P, c); p.button(CHARACTERS[c].name.split(' ')[0], 30 + (i % 4) * bw, y + Math.floor(i / 4) * 66, bw - 8, 58, () => { this.pick = c; this.P.lastChar = c; this.g.save(); this.showPreview(); this.refreshAll(); }, { active: cur === c, disabled: !ok, size: 20, sub: ok ? CHARACTERS[c].role : 'Locked' }); });
    y += 145; const C2 = CHARACTERS[cur]; y = p.text(`${C2.name} · ${C2.role}`, 30, y, { size: 26, weight: 700, color: THEME.accent }); y = p.text(C2.bio, 30, y, { size: 20, max: p.W - 60 }); y = p.text(C2.playstyle, 30, y + 4, { size: 20, max: p.W - 60, color: THEME.dim });
    y = p.text(`Ability: ${C2.ability.name} - ${C2.ability.desc}`, 30, y + 6, { size: 20, max: p.W - 60 }); y = p.text(`Passive: ${C2.passive[0]} - ${C2.passive[1]}`, 30, y + 2, { size: 20, max: p.W - 60 });
    if (!RUN.charUnlocked(this.P, cur) && C2.unlock) { const [a, b] = RUN.challengeProg(this.P, C2.unlock.ch); p.text(`Unlock: ${CHALLENGES[C2.unlock.ch].name} (${a}/${b})`, 30, y + 6, { size: 20, color: THEME.bad }); }
  }
  drawSkills(p, y) {
    const run = this.run, C2 = CHARACTERS[run.char]; p.text(`${C2.name} · Insight ${run.insight}`, 30, y, { size: 24, color: THEME.accent }); y += 44; const bw = (p.W - 60) / C2.tree.length;
    C2.tree.forEach((br, b) => { p.text(br.name, 30 + b * bw, y, { size: 22, weight: 700 }); br.nodes.forEach((nd, n) => { const key = `${b}.${n}`, own = run.nodes.includes(key), can = canBuyNode(run.char, run.nodes, key, run.insight); p.button(`${nd.name}${own ? '' : ' · ' + nd.cost}`, 30 + b * bw, y + 36 + n * 104, bw - 10, 96, () => { if (RUN.buySkill(run, key)) { audio.play('ability'); this.g.saveRun(); } p.refresh(); }, { active: own, disabled: !own && !can, size: 19, sub: nd.desc }); }); });
  }
  drawLockers(p, y) {
    const tabs = [['challenges', 'Challenges'], ['records', 'Records'], ['looks', 'Looks'], ['docs', 'Notes']]; tabs.forEach(([k, t], i) => p.button(t, 30 + i * ((p.W - 60) / 4), y, (p.W - 60) / 4 - 8, 48, () => { this.lockTab = k; this.lockPage = 0; p.refresh(); }, { active: this.lockTab === k, size: 20 })); y += 62; const P = this.P;
    if (this.lockTab === 'challenges') { const ids = Object.keys(CHALLENGES), per = 7, pg = this.lockPage || 0; ids.slice(pg * per, pg * per + per).forEach((id) => { const [a, b] = RUN.challengeProg(P, id), ok = a >= b; p.text(`${ok ? '■' : '□'} ${CHALLENGES[id].name}  ${a}/${b}`, 30, y, { size: 21, color: ok ? THEME.good : THEME.ink }); p.text(CHALLENGES[id].gives, p.W - 30, y, { size: 18, color: THEME.dim, align: 'right' }); y += 38; });
      const pages = Math.ceil(ids.length / per); p.button('◀', 30, p.H - 64, 80, 48, () => { this.lockPage = Math.max(0, pg - 1); p.refresh(); }, { disabled: pg === 0 }); p.button('▶', 120, p.H - 64, 80, 48, () => { this.lockPage = Math.min(pages - 1, pg + 1); p.refresh(); }, { disabled: pg >= pages - 1 }); p.text(`${pg + 1}/${pages}`, 220, p.H - 52, { size: 20, color: THEME.dim }); }
    if (this.lockTab === 'records') { const s = P.stats, R = P.records; for (const t of [`Runs ${s.runs} · wins ${s.wins} · encounters ${s.enc} · bosses ${s.bosses}`, `Best score ${R.best} · deepest ${R.bestEnc} · longest ${mins(R.longest)}`, `Kills ${s.kills} · heals ${s.heals} · resources ${s.res} · time ${mins(s.time)}`]) y = p.text(t, 30, y, { size: 21 }); y += 8; for (const h of R.history.slice(-6).reverse()) y = p.text(`${h.date}  ${CHARACTERS[h.char].name.split(' ')[0]}  ${h.win ? 'WON' : 'lost'}  ${h.score} pts  ${h.enc} enc${h.daily ? '  daily' : ''}`, 30, y, { size: 19, color: h.win ? THEME.good : THEME.dim }); }
    if (this.lockTab === 'looks') { const ch = this.run?.char || this.pick || P.lastChar || 'survivor'; p.text(`${CHARACTERS[ch].name}`, 30, y, { size: 22, color: THEME.accent }); y += 40; Object.entries(COSMETICS).forEach(([k, c], i) => { const ok = !c.unlock || RUN.challengeDone(P, c.unlock); p.button(c.name, 30 + (i % 3) * ((p.W - 60) / 3), y + Math.floor(i / 3) * 64, (p.W - 60) / 3 - 8, 56, () => { P.chars[ch].cosmetic = k; if (this.run) this.run.cosmetic = k; this.g.save(); this.showPreview(); p.refresh(); }, { active: (P.chars[ch].cosmetic || 'default') === k, disabled: !ok, size: 20, sub: ok ? '' : 'Locked' }); }); }
    if (this.lockTab === 'docs') { const got = P.stats.docs; if (!got.length) p.text('Notes you find out there are kept here.', 30, y, { size: 21, color: THEME.dim }); got.slice(0, 8).forEach((i, k) => p.button(DOCS[i][0], 30 + (k % 2) * ((p.W - 60) / 2), y + Math.floor(k / 2) * 60, (p.W - 60) / 2 - 8, 52, () => this.doc(i, true), { size: 19 })); }
  }
  drawSettings(p, y) {
    const S = this.g.S, set = (k, v) => { S[k] = v; this.g.applySettings(); this.g.save(); p.refresh(); }, W = p.W;
    const tabs = [['comfort', 'Comfort'], ['controls', 'Controls'], ['audio', 'Audio & video']]; tabs.forEach(([k, t], i) => p.button(t, 30 + i * ((W - 60) / 3), y, (W - 60) / 3 - 8, 46, () => { this.setTab = k; p.refresh(); }, { active: this.setTab === k, size: 20 })); y += 60;
    const row = (label, opts, key) => { p.text(label, 30, y + 12, { size: 20, color: THEME.dim }); const bw = (W - 300) / opts.length; opts.forEach(([v, t], i) => p.button(t, 270 + i * bw, y, bw - 6, 44, () => set(key, v), { active: S[key] === v, size: 18 })); y += 52; };
    const step = (label, key, d, lo, hi, fmt = (v) => v.toFixed(2)) => { p.text(`${label}: ${fmt(S[key] ?? 0)}`, 30, y + 12, { size: 20, color: THEME.dim }); p.button('−', W - 190, y, 70, 44, () => set(key, Math.max(lo, +((S[key] ?? 0) - d).toFixed(3)))); p.button('+', W - 110, y, 70, 44, () => set(key, Math.min(hi, +((S[key] ?? 0) + d).toFixed(3)))); y += 52; };
    if (this.setTab === 'comfort') { row('Turning', [['snap', 'Snap'], ['smooth', 'Smooth']], 'turn'); row('Snap angle', [[30, '30°'], [45, '45°'], [60, '60°'], [90, '90°']], 'snap'); step('Smooth turn speed', 'turnSpeed', 15, 45, 240, (v) => Math.round(v) + '°/s'); step('Vignette', 'vignette', .1, 0, 1); row('Play position', [[false, 'Standing'], [true, 'Seated']], 'seated'); step('Height offset', 'height', .05, -.5, .5, (v) => (v * 100).toFixed(0) + ' cm'); }
    if (this.setTab === 'controls') { row('Main hand', [['right', 'Right'], ['left', 'Left']], 'hand'); row('Move direction', [['head', 'Head'], ['hand', 'Hand']], 'moveDir'); step('Move speed', 'move', .1, .5, 1.5); step('Reach', 'reach', .1, .7, 1.8); row('Interactions', [[false, 'Physical'], [true, 'Simplified']], 'simple'); row('Let go of a weapon', [[false, 'Drops it'], [true, 'Returns to holster']], 'tether'); step('Mouse sensitivity', 'mouse', .1, .3, 3); }
    if (this.setTab === 'audio') { step('Master volume', 'vol', .1, 0, 1); step('Music', 'music', .1, 0, 1); step('Effects', 'sfx', .1, 0, 1); row('Subtitles', [[true, 'On'], [false, 'Off']], 'subtitles'); row('Objective markers', [[true, 'On'], [false, 'Off']], 'markers'); row('Quality', [['auto', 'Auto'], ['low', 'Quest 2'], ['med', 'Quest 3'], ['high', 'PC']], 'quality'); }
    if (this.g.xrOn && y < p.H - 60) p.button('Recenter view', 30, p.H - 64, 240, 48, () => this.g.player.recenter(), { size: 20 });
  }
  drawRadio(p, y) {
    const net = this.g.net; y = p.text('Team play', 30, y, { size: 24, weight: 700 }); y = p.text('Online play needs the game server running on your network (npm start). Practice runs offline with an AI companion.', 30, y, { size: 19, max: p.W - 60, color: THEME.dim });
    p.button('Practice with a companion', 30, y + 10, p.W - 60, 60, () => this.practice(), { size: 21, sub: 'Offline · team survival' }); y += 84;
    p.text(`Server: ${net.status}`, 30, y, { size: 20, color: net.status === 'online' ? THEME.good : THEME.dim }); y += 36;
    const bw = (p.W - 60) / 3; [['coop', 'Team survival', '1-4'], ['pvp', 'PvP', '4-8'], ['br', 'Battle royale', 'up to 12']].forEach(([m, t, n], i) => p.button(t, 30 + i * bw, y, bw - 8, 70, () => this.quick(m), { size: 20, sub: n + ' players' }));
    p.button('Browse rooms', 30, y + 84, (p.W - 60) / 2 - 8, 54, () => this.lobby(), { size: 20 });
  }
  practice() { const o = { map: 'neighborhood', type: 'holdout', fac: 'bloom', companion: 'harrow', difficulty: 1 }; const pan = new Panel(1.0, .7, { title: 'Practice' });
    pan.set((p, y) => { const W = p.W, row = (label, opts, key, yy) => { p.text(label, 30, yy + 12, { size: 20, color: THEME.dim }); const bw = (W - 230) / opts.length; opts.forEach(([v, t], i) => p.button(t, 200 + i * bw, yy, bw - 6, 46, () => { o[key] = v; p.refresh(); }, { active: o[key] === v, size: 17 })); return yy + 56; };
      y = row('Place', RUN.availableMaps(this.P).map((m) => [m, MAP_INFO[m].name.split(' ')[0]]), 'map', y); y = row('Encounter', RUN.availableTypes(this.P).slice(0, 6).map((t) => [t, ENCOUNTERS[t].name]), 'type', y); y = row('Enemies', [['bloom', 'Infected'], ['tollmen', 'Tollmen'], ['candlers', 'Candlers'], ['ledger', 'Ledger']], 'fac', y); y = row('Companion', Object.keys(COMPANIONS).map((c) => [c, COMPANIONS[c].name]), 'companion', y);
      p.button('Go', W - 220, p.H - 72, 190, 54, () => { this.closeModal(); this.g.startCoopLocal(o); }); p.button('Back', 30, p.H - 72, 150, 54, () => this.closeModal()); }); this.openModal(pan); }
  async quick(mode) { const net = this.g.net; try { await net.connect(); } catch { this.toast('Game server not reachable. Start it with npm start on a PC on this network.'); this.refreshAll(); return; } this.bindNet(); net.send({ t: 'profile', name: this.g.S.name || 'Survivor', char: this.run?.char || this.P.lastChar || 'survivor' }); net.send({ t: 'quick', mode }); this.lobby(); }
  bindNet() { const net = this.g.net; net.h.lobby = () => this.lobbyPanel?.refresh(); net.h.rooms = () => this.lobbyPanel?.refresh(); net.h.error = (m) => this.toast(m.text); net.h.start = (m) => { this.lobbyPanel = null; this.g.startNet(m.cfg, m.you); }; net.h.close = () => { this.toast('Disconnected from server.'); if (this.g.mode === 'net') this.g.startHideout(); }; }
  async lobby() {
    const net = this.g.net; try { await net.connect(); } catch { this.toast('Game server not reachable.'); return; } this.bindNet(); net.send({ t: 'list' }); const pan = new Panel(1.1, .85, { title: 'Rooms' }); this.lobbyPanel = pan;
    pan.set((p, y) => { const W = p.W, r = net.room;
      if (!r) { if (!net.rooms.length) y = p.text('No open rooms. Quick match creates one.', 30, y, { size: 22, color: THEME.dim }); net.rooms.slice(0, 6).forEach((q) => { p.text(`${q.name} · ${q.mode} · ${q.players}/${q.max} · ${q.state}`, 30, y + 12, { size: 20 }); p.button(q.state === 'lobby' ? 'Join' : 'Watch', W - 200, y, 170, 46, () => net.send({ t: 'join', id: q.id, spectate: q.state !== 'lobby' }), { size: 18 }); y += 56; });
        ['coop', 'pvp', 'br'].forEach((m, i) => p.button('Create ' + m, 30 + i * ((W - 60) / 3), p.H - 140, (W - 60) / 3 - 8, 50, () => net.send({ t: 'create', mode: m, name: (this.g.S.name || 'Survivor') + "'s room" }), { size: 18 })); p.button('Refresh', 30, p.H - 76, 160, 50, () => net.send({ t: 'list' }), { size: 18 }); p.button('Close', W - 190, p.H - 76, 160, 50, () => { this.lobbyPanel = null; this.closeModal(); }, { size: 18 }); return; }
      y = p.text(`${r.name} · ${r.mode} · ${r.state}`, 30, y, { size: 24, color: THEME.accent }); const meHost = r.players.find((q) => q.host)?.id === net.id;
      for (const q of r.players) y = p.text(`${q.host ? '★ ' : ''}${q.name} · ${CHARACTERS[q.char]?.name.split(' ')[0] || q.char} · ${q.ready ? 'ready' : 'not ready'}`, 40, y + 4, { size: 21, color: q.ready ? THEME.good : THEME.ink });
      if (meHost) { y += 10; if (r.mode === 'pvp') ['ffa', 'survival', 'scavenger', 'pressure'].forEach((s, i) => p.button(s, 30 + i * ((W - 60) / 4), y, (W - 60) / 4 - 8, 46, () => net.send({ t: 'opts', opts: { sub: s } }), { active: (r.opts.sub || 'ffa') === s, size: 18 }));
        if (r.mode === 'coop') RUN.availableMaps(this.P).slice(0, 5).forEach((m, i) => p.button(MAP_INFO[m].name.split(' ')[0], 30 + i * ((W - 60) / 5), y, (W - 60) / 5 - 8, 46, () => net.send({ t: 'opts', opts: { map: m } }), { active: (r.opts.map || 'neighborhood') === m, size: 17 }));
        if (r.mode === 'br') p.button(r.opts.squads ? 'Squads' : 'Solo', 30, y, 200, 46, () => net.send({ t: 'opts', opts: { squads: !r.opts.squads } }), { size: 18 }); }
      const me = r.players.find((q) => q.id === net.id); p.button(me?.ready ? 'Not ready' : 'Ready', 30, p.H - 76, 200, 54, () => net.send({ t: 'ready', on: !me?.ready }), { active: !!me?.ready });
      if (meHost) p.button('Start', 250, p.H - 76, 200, 54, () => net.send({ t: 'start' }), { disabled: !r.players.every((q) => q.ready || q.host), sub: 'Bots fill empty slots' }); p.button('Leave', W - 190, p.H - 76, 160, 54, () => { net.send({ t: 'leave' }); p.refresh(); }); });
    this.openModal(pan);
  }
  // ---------- encounter HUD ----------
  encounterHud(node) { this.node = node; this.hud = this.ui.add(new Panel(.2, .13, { ppm: 1800 })); this.hud.set((p) => this.drawHud(p)); this.attachHud(); this.notice = new Panel(.5, .16, { ppm: 1100, opaque: false }); this.notice.set((p) => this.drawNotice(p)); this.ui.add(this.notice); this.attachNotice(); }
  attachHud() { const h = this.hud.mesh, g = this.g; h.parent?.remove(h); if (g.xrOn) { const hand = g.player.hands[g.S.hand === 'left' ? 'right' : 'left']; hand.grip.add(h); h.position.set(0, .05, .07); h.rotation.set(-1.2, 0, 0); h.scale.setScalar(.85); } else { g.camera.add(h); h.position.set(-.34, -.2, -.5); h.rotation.set(0, .15, 0); h.scale.setScalar(1); } }
  attachNotice() { const n = this.notice.mesh, g = this.g; n.parent?.remove(n); g.camera.add(n); n.position.set(0, g.xrOn ? .12 : .16, g.xrOn ? -.9 : -.6); n.scale.setScalar(g.xrOn ? 1.2 : .8); }
  drawHud(p) {
    const s = this.hs; if (!s) return; const me = s.me, inv = s.inv, W = p.W; if (!me) return; const st = s.stats;
    p.bar(20, 20, W - 40, 26, me.hp / me.maxHp, me.hp / me.maxHp < .3 ? THEME.bad : THEME.good); p.text(`${Math.ceil(me.hp)}`, 26, 22, { size: 22, color: '#111', weight: 700 }); p.bar(20, 52, W - 40, 10, (s.stamina || 0) / (st?.stamina || 100), '#9a9682');
    const held = this.g.xrOn ? Object.values(this.g.player.hands).map((h) => h.held).find((h) => h?.type === 'equip') : this.g.player.desk.held; let y = 72;
    if (held?.type === 'equip' && EQUIP[held.id].mag) { const es = equipStats(held.id, inv.ups[held.id]); p.text(`${EQUIP[held.id].name}  ${inv.mags[held.id] || 0}/${es.mag}  · ${inv.ammo[es.ammo] || 0}`, 20, y, { size: 24, weight: 700 }); } else p.text(held ? (EQUIP[held.id]?.name || ITEMS[held.id]?.name || held.what || '') : 'Hands free', 20, y, { size: 24, color: THEME.dim }); y += 32;
    const sel = this.g.player.selected(inv); p.text(sel ? `Pouch: ${ITEMS[sel].name} ×${inv.items[sel]}` : 'Pouch empty', 20, y, { size: 21 }); y += 28;
    const abil = s.abil > 0 ? `Ability ${Math.ceil(s.abil)}s` : 'Ability ready'; p.text(abil, 20, y, { size: 20, color: s.abil > 0 ? THEME.dim : THEME.accent }); y += 28;
    const o = s.obj; if (o) { p.text(o.text || '', 20, y, { size: 21, color: THEME.accent, max: W - 40 }); y += 28; if (o.timer != null) p.text(mins(Math.max(0, o.timer)), W - 20, 72, { size: 24, align: 'right', color: THEME.accent }); if (o.boss) { p.bar(20, p.H - 36, W - 40, 14, o.boss.hp / o.boss.maxHp, THEME.bad); } else if (o.prog != null) p.bar(20, p.H - 36, W - 40, 14, o.prog, THEME.accent); if (o.sub) { p.text(o.sub, 20, y, { size: 17, color: THEME.dim, max: W - 40 }); y += 24; } if (Array.isArray(o.score) && o.score.length) { const me = this.g.me, i = o.score.findIndex((e) => e.me === me), alive = o.score.filter((e) => e.alive).length; p.text(`${i >= 0 ? '#' + (i + 1) + ' of ' + o.score.length : ''}  ·  ${alive} alive  ·  ${i >= 0 ? o.score[i].kills + ' kills' : ''}`, 20, y, { size: 18, color: THEME.ink, max: W - 40 }); } }
    if (this.g.xrOn) p.button('Menu', W - 150, p.H - 80, 130, 40, () => this.togglePause(), { size: 18 });
  }
  drawNotice(p) { p.g.clearRect(0, 0, p.W, p.H); const b = this.banners[0], t = this.toasts[0], sub = this.subs[0]; let y = 10;
    if (b) { p.text(b.title, p.W / 2, y, { size: 56, weight: 700, align: 'center', color: THEME.accent }); y += 66; for (const ln of String(b.sub || '').split('\n')) y = p.text(ln, p.W / 2, y, { size: 26, align: 'center', max: p.W - 40 }); }
    if (t) p.text(t.text, p.W / 2, p.H - 90, { size: 28, align: 'center', color: THEME.ink }); if (sub && this.g.S.subtitles !== false) p.text(`${sub.who ? sub.who + ': ' : ''}${sub.text}`, p.W / 2, p.H - 46, { size: 24, align: 'center', color: '#cfd8c8', max: p.W - 40 }); }
  // overriding Panel.draw background for the transparent notice panel happens via clearRect above
  update(dt, st, me, inv) {
    const tick = (L) => { if (L[0]) { L[0].t -= dt; if (L[0].t <= 0) { L.shift(); return true; } } return false; }; let ch = tick(this.banners) | tick(this.toasts) | tick(this.subs); if (ch && this.notice) this.notice.refresh();
    if (this.hud && (this.hudT = (this.hudT || 0) - dt) <= 0) { this.hudT = .2; this.hs = st ? { me, inv, stats: st.me?.stats, stamina: st.me?.stamina, abil: st.me?.abil, obj: st.obj } : null; this.hud.refresh(); }
    if (this.preview) animateActor(this.preview, 'idle', 0, dt, this.g.t); if (this.notice && !this.notice._bgFix) { this.notice._bgFix = true; const d = this.notice.draw.bind(this.notice); this.notice.draw = () => { if (!this.notice.dirty) return; this.notice.dirty = false; this.notice.items = []; this.drawNotice(this.notice); this.notice.tex.needsUpdate = true; void d; }; }
  }
  toast(text, t = 2.6) { this.toasts.push({ text, t }); if (this.toasts.length > 3) this.toasts.shift(); this.notice?.refresh(); if (!this.notice) this.message('', text, t); }
  banner(title, sub, t = 3) { this.banners = [{ title, sub, t }]; this.notice?.refresh(); }
  subtitle(who, text) { this.subs.push({ who, text, t: Math.min(5, 1.5 + text.length * .06) }); if (this.subs.length > 2) this.subs.shift(); this.notice?.refresh(); }
  hitMark(head) { const el = document.getElementById('cross'); if (el) { el.classList.remove('hit', 'head'); void el.offsetWidth; el.classList.add(head ? 'head' : 'hit'); } }
  message(title, sub, t = 4) { const pan = new Panel(.8, .32, { title: title || ' ' }); pan.set((p, y) => { p.text(sub, 30, y, { size: 24, max: p.W - 60 }); p.button('OK', p.W - 170, p.H - 70, 140, 50, () => this.closeModal()); }); this.openModal(pan); void t; }
  confirm(title, sub, yes) { const pan = new Panel(.8, .36, { title }); pan.set((p, y) => { p.text(sub, 30, y, { size: 24, max: p.W - 60 }); p.button('Yes', p.W - 330, p.H - 72, 140, 52, () => { this.closeModal(); yes(); }, { color: THEME.bad }); p.button('No', p.W - 170, p.H - 72, 140, 52, () => this.closeModal()); }); this.openModal(pan); }
  doc(i, fromLocker) { const [title, body] = DOCS[i]; const pan = new Panel(.7, .55, { title }); pan.set((p, y) => { p.text(body, 30, y + 6, { size: 26, max: p.W - 60 }); p.button(fromLocker ? 'Close' : 'Keep', p.W - 190, p.H - 70, 160, 50, () => this.closeModal()); }); audio.play('doc'); if (this.g.mode === 'hideout' || fromLocker) this.openModal(pan); else { if (this.modal) this.ui.remove(this.modal); this.modal = null; this.ui.add(pan); this.front(pan, .8, -.15); setTimeout(() => this.ui.remove(pan), 9000); } }
  results(out) { const pan = new Panel(.9, .6, { title: 'Encounter cleared' }); pan.set((p, y) => { y = p.text(`Time ${mins(out.time)} · kills ${out.kills} · score +${out.score || 0}`, 30, y, { size: 24 }); y = p.text(`Rewards: ${out.rewards.parts || 0} parts, ${out.rewards.insight || 0} insight`, 30, y + 6, { size: 24, color: THEME.accent }); for (const gg of out.gambits) y = p.text(`${gg.ok ? 'Won' : 'Missed'}: ${GAMBITS[gg.id].name}`, 40, y + 4, { size: 22, color: gg.ok ? THEME.good : THEME.bad }); y = p.text('About a third of your health came back on the walk home. Spend parts at the benches, then take the next encounter from the board.', 30, y + 10, { size: 20, max: p.W - 60, color: THEME.dim }); p.button('Back to the hideout', p.W - 330, p.H - 72, 300, 54, () => this.closeModal()); }); this.openModal(pan); }
  runOver(rec, out) { const pan = new Panel(.9, .55, { title: rec.win ? 'Run complete' : 'Run over' }); pan.set((p, y) => { y = p.text(`${CHARACTERS[rec.char].name} · ${rec.enc} encounters · ${mins(rec.time)} · ${rec.score} points`, 30, y, { size: 24 }); if (rec.score >= this.P.records.best && rec.score > 0) y = p.text('New best score.', 30, y + 6, { size: 24, color: THEME.accent }); if (out && !out.win) y = p.text('Everything you carried stays out there. What you learned stays with you.', 30, y + 6, { size: 21, color: THEME.dim, max: p.W - 60 }); p.button('OK', p.W - 190, p.H - 72, 160, 54, () => this.closeModal()); }); this.openModal(pan); }
  togglePause() {
    if (this.modal) { this.closeModal(); return; } const g = this.g; if (g.mode !== 'hideout' && g.session?.local) g.paused = true; const pan = new Panel(.7, .6, { title: 'Paused' });
    pan.set((p, y) => { const W = p.W; p.button('Resume', 30, y, W - 60, 62, () => this.closeModal()); y += 74; if (g.mode !== 'hideout') { p.button(g.mode === 'encounter' ? 'Give up the run' : 'Leave', 30, y, W - 60, 62, () => this.confirm(g.mode === 'encounter' ? 'Give up?' : 'Leave?', g.mode === 'encounter' ? 'The run ends here.' : 'Back to the hideout.', () => g.abandon()), { color: THEME.bad }); y += 74; }
      if (g.xrOn) { p.button('Recenter view', 30, y, W - 60, 62, () => g.player.recenter()); y += 74; } p.text('Settings are on the bench in the hideout.', 30, y + 10, { size: 20, color: THEME.dim }); }); this.openModal(pan);
  }
  toggleWrist() { // crafting on the go (also reachable from the wrist menu in VR)
    if (this.modal) { this.closeModal(); return; } if (this.g.mode === 'hideout') return; const pan = new Panel(.9, .7, { title: 'Pack' }); const g = this.g;
    pan.set((p, y) => { const inv = g.lastState?.me?.inv; if (!inv) return; p.text(Object.keys(RES).map((k) => `${RES[k].name} ${inv.res[k] || 0}`).join(' · '), 30, y, { size: 20, color: THEME.dim, max: p.W - 60 }); y += 54; let row = 0; const known = new Set(g.lastState.me.recipes || []);
      for (const r of Object.values(RECIPES)) { if (r.needs && !known.has(r.id)) continue; const can = Object.entries(r.cost).every(([k, n]) => (inv.res[k] || 0) >= n); const x = 30 + (row % 2) * ((p.W - 70) / 2 + 10), yy = y + Math.floor(row / 2) * 66; row++; p.button(`${resName(r.out)} (${inv.items[r.out] ?? inv.ammo[r.out] ?? 0})`, x, yy, (p.W - 70) / 2, 58, () => { g.session.cmd({ t: 'craft', id: r.id }); setTimeout(() => p.refresh(), 80); }, { disabled: !can, size: 19, sub: costText(r.cost) }); }
      p.button('Close', p.W - 190, p.H - 70, 160, 50, () => this.closeModal()); }); this.openModal(pan);
  }
}
void charStats;
