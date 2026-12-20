// World-space UI: canvas-textured panels (diegetic boards, clipboards, terminals) that every
// pointer can use. In VR the pointer is a controller laser; on desktop it is the mouse ray (menus)
// or the screen centre (in play). Every button drawn is registered as a hit region with a real
// callback, so nothing on a panel is decorative-but-clickable.
import * as THREE from 'three';
import { audio } from './audio.js';

export const THEME = { bg: '#1b1d1a', paper: '#2a2b25', ink: '#e8e2cf', dim: '#9a9682', accent: '#d9a441', good: '#7fb069', bad: '#c8553d', line: '#4a4a3c', hi: '#3a3a2e', font: 'Barlow, "Segoe UI", system-ui, sans-serif' };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

export class Panel {
  // w,h in metres; px per metre sets texture resolution (Quest: keep textures <= 2048)
  constructor(w, h, { ppm = 720, title = '', opaque = true } = {}) {
    this.w = w; this.h = h; this.W = Math.min(2048, Math.round(w * ppm)); this.H = Math.min(2048, Math.round(h * ppm)); this.title = title;
    this.canvas = document.createElement('canvas'); this.canvas.width = this.W; this.canvas.height = this.H; this.g = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: !opaque, toneMapped: false }));
    this.mesh.userData.panel = this; this.items = []; this.hover = null; this.dirty = true; this.render = null; this.scroll = 0; this.visible = true;
  }
  set(renderFn) { this.render = renderFn; this.dirty = true; return this; }
  refresh() { this.dirty = true; }
  draw() {
    if (!this.dirty || !this.render) return; this.dirty = false; const g = this.g; this.items = [];
    g.clearRect(0, 0, this.W, this.H); g.fillStyle = THEME.bg; rr(g, 0, 0, this.W, this.H, 18); g.fill(); g.strokeStyle = THEME.line; g.lineWidth = 3; g.stroke();
    // subtle paper grain
    g.globalAlpha = .05; for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect((i * 7919) % this.W, (i * 104729) % this.H, 2, 2); } g.globalAlpha = 1;
    let y = 18; if (this.title) { g.fillStyle = THEME.accent; g.font = `700 ${Math.round(this.H * .055)}px ${THEME.font}`; g.textBaseline = 'top'; g.fillText(this.title.toUpperCase(), 28, 22); y = 30 + this.H * .07; g.fillStyle = THEME.line; g.fillRect(28, y - 8, this.W - 56, 2); }
    this.render(this, y); this.tex.needsUpdate = true;
  }
  // ---- drawing helpers; sizes in canvas pixels ----
  text(s, x, y, { size = 30, color = THEME.ink, weight = 500, align = 'left', max = 0, base = 'top' } = {}) {
    const g = this.g; g.font = `${weight} ${size}px ${THEME.font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = base;
    if (!max) { g.fillText(String(s), x, y); g.textAlign = 'left'; return y + size * 1.25; }
    const words = String(s).split(' '); let line = '', yy = y; for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > max && line) { g.fillText(line, x, yy); line = w; yy += size * 1.25; } else line = t; } if (line) { g.fillText(line, x, yy); yy += size * 1.25; } g.textAlign = 'left'; return yy;
  }
  button(label, x, y, w, h, onClick, { disabled = false, active = false, size = 28, sub = '', color = null, sound = true } = {}) {
    const g = this.g, id = this.items.length, hov = this.hover === id && !disabled;
    rr(g, x, y, w, h, 10); g.fillStyle = active ? THEME.accent : hov ? THEME.hi : THEME.paper; g.fill(); g.lineWidth = hov ? 4 : 2; g.strokeStyle = disabled ? THEME.line : color || (active ? THEME.accent : hov ? THEME.accent : THEME.line); g.stroke();
    const tc = disabled ? '#6a685c' : active ? '#1b1d1a' : THEME.ink; g.font = `600 ${size}px ${THEME.font}`; g.fillStyle = tc; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, x + w / 2, y + h / 2 - (sub ? size * .35 : 0));
    if (sub) { g.font = `400 ${Math.round(size * .62)}px ${THEME.font}`; g.fillStyle = active ? '#1b1d1a' : THEME.dim; g.fillText(sub, x + w / 2, y + h / 2 + size * .5); } g.textAlign = 'left';
    this.items.push({ x, y, w, h, onClick, disabled, sound }); return id;
  }
  bar(x, y, w, h, frac, color = THEME.good) { const g = this.g; g.fillStyle = '#111'; g.fillRect(x, y, w, h); g.fillStyle = color; g.fillRect(x, y, w * Math.max(0, Math.min(1, frac)), h); g.strokeStyle = THEME.line; g.lineWidth = 2; g.strokeRect(x, y, w, h); }
  rect(x, y, w, h, color, r = 8) { rr(this.g, x, y, w, h, r); this.g.fillStyle = color; this.g.fill(); }
  line(x0, y0, x1, y1, color = THEME.line, wd = 3) { const g = this.g; g.strokeStyle = color; g.lineWidth = wd; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  hitTest(uv) { const px = uv.x * this.W, py = (1 - uv.y) * this.H; for (let i = this.items.length - 1; i >= 0; i--) { const b = this.items[i]; if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return i; } return null; }
  dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// Pointer manager: rays from controllers or mouse; a press on a hovered button calls it.
export class UI {
  constructor(scene) { this.scene = scene; this.panels = new Set(); this.ray = new THREE.Raycaster(); this.pointers = new Map(); this.blocked = false; }
  add(p, parent = this.scene) { this.panels.add(p); parent.add(p.mesh); return p; }
  remove(p) { if (!p) return; this.panels.delete(p); p.mesh.parent?.remove(p.mesh); p.dispose(); }
  clear() { for (const p of [...this.panels]) this.remove(p); }
  // id: 'mouse' | 'left' | 'right'; returns hit distance (for laser length) or null
  point(id, origin, dir, pressed) {
    const ptr = this.pointers.get(id) || { was: false, hit: null }; this.pointers.set(id, ptr);
    this.ray.set(origin, dir); this.ray.far = 6; const meshes = [...this.panels].filter((p) => p.visible && p.mesh.visible && isShown(p.mesh)).map((p) => p.mesh);
    const h = this.ray.intersectObjects(meshes, false)[0]; let res = null;
    if (h) { const p = h.object.userData.panel, i = p.hitTest(h.uv); if (p.hover !== i) { if (i !== null && !p.items[i]?.disabled) audio.play('uiHover'); p.hover = i; p.dirty = true; } ptr.hit = { p, i }; res = h.distance;
      if (pressed && !ptr.was && i !== null) { const b = p.items[i]; if (b && !b.disabled && b.onClick) { if (b.sound) audio.play('ui'); try { b.onClick(); } catch (e) { console.error(e); } } } }
    else if (ptr.hit) { ptr.hit.p.hover = null; ptr.hit.p.dirty = true; ptr.hit = null; }
    ptr.was = pressed; return res;
  }
  over(id) { return !!this.pointers.get(id)?.hit; }
  update() { for (const p of this.panels) p.draw(); }
}
function isShown(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }

// A laser for a controller: thin beam + dot, length set each frame.
export function makeLaser() {
  const g = new THREE.Group(), beam = new THREE.Mesh(new THREE.CylinderGeometry(.002, .002, 1, 6).translate(0, .5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd9a441, transparent: true, opacity: .7 }));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(.008, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe3a0 })); g.add(beam, dot);
  g.setLen = (d) => { g.visible = d !== null; if (d !== null) { beam.scale.z = d; dot.position.z = -d; } }; return g;
}
