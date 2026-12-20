// All surface textures are generated at load time: no external art, small download, one texture array.
import * as THREE from 'three';
import { RNG } from '../core/rng.js';
const S = 128;
// layer index == material id in maps.js (0 = plain)
const PAINT = [
  (g, r) => fill(g, '#888'),
  (g, r) => { fill(g, '#3a3c3e'); speck(g, r, 900, ['#444', '#2f3133', '#505254'], 1.5); crack(g, r, 3, '#262728'); },                       // asphalt
  (g, r) => { fill(g, '#4d5a32'); for (let i = 0; i < 1600; i++) { g.strokeStyle = r.pick(['#5d6b3a', '#3e4a28', '#6b7344', '#556236', '#7a7042']); g.beginPath(); const x = r.next() * S, y = r.next() * S; g.moveTo(x, y); g.lineTo(x + r.range(-2, 2), y - r.range(3, 7)); g.stroke(); } }, // grass
  (g, r) => { fill(g, '#8a8780'); speck(g, r, 1200, ['#7d7a73', '#97948c', '#6f6c66'], 1.2); g.strokeStyle = '#6d6a64'; g.lineWidth = 2; g.strokeRect(0, 0, S, S); crack(g, r, 2, '#66635d'); }, // concrete
  (g, r) => { for (let y = 0; y < S; y += 16) { g.fillStyle = r.pick(['#6b4a2e', '#5e4027', '#755233', '#634529']); g.fillRect(0, y, S, 16); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, y + 15, S, 1); const x = r.int(10, 110); g.fillRect(x, y, 1, 16); for (let k = 0; k < 7; k++) { g.fillStyle = 'rgba(30,15,5,.18)'; g.fillRect(0, y + r.int(2, 13), S, 1); } } }, // wood floor
  (g, r) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = r.pick(['#c9c4b4', '#bfb9a8', '#d2cdbd', '#b5ae9b']); g.fillRect(x * 32, y * 32, 31, 31); } g.fillStyle = '#7c776a'; for (let i = 0; i <= 4; i++) { g.fillRect(i * 32 - 1, 0, 2, S); g.fillRect(0, i * 32 - 1, S, 2); } grime(g, r, 10); }, // tile
  (g, r) => { fill(g, '#5b4a48'); speck(g, r, 3000, ['#634f4d', '#523f3e', '#6b5856'], 1); grime(g, r, 8); },                                // carpet
  (g, r) => { fill(g, '#5a524a'); for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) { g.fillStyle = r.pick(['#8a4b36', '#7d4231', '#94553c', '#6f3b2b', '#874a3a']); g.fillRect(x * 36 + (y % 2) * 18 + 1, y * 16 + 1, 34, 14); } grime(g, r, 6); }, // brick
  (g, r) => { fill(g, '#b9b2a2'); speck(g, r, 900, ['#b0a999', '#c2bbab'], 2); grime(g, r, 10); g.fillStyle = 'rgba(80,70,50,.25)'; g.fillRect(0, 100, S, 28); }, // plaster
  (g, r) => { for (let y = 0; y < S; y += 12) { g.fillStyle = r.pick(['#7f8c86', '#768279', '#87938c']); g.fillRect(0, y, S, 12); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y + 10, S, 2); } grime(g, r, 7); }, // siding
  (g, r) => { fill(g, r.pick(['#8c7b5e'])); for (let x = 0; x < S; x += 16) { g.fillStyle = 'rgba(70,50,30,.25)'; g.fillRect(x, 0, 6, S); for (let y = 8; y < S; y += 24) { g.fillStyle = 'rgba(120,40,40,.35)'; g.beginPath(); g.arc(x + 11, y, 3, 0, 7); g.fill(); } } grime(g, r, 14); g.fillStyle = 'rgba(60,45,30,.4)'; g.fillRect(0, 96, S, 32); }, // wallpaper
  (g, r) => { for (let x = 0; x < S; x += 8) { g.fillStyle = x % 16 ? '#77807f' : '#666f6e'; g.fillRect(x, 0, 8, S); } for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(140,70,30,.3)'; g.fillRect(r.int(0, S), r.int(0, S), r.int(4, 20), r.int(10, 50)); } }, // corrugated metal
  (g, r) => { fill(g, '#5a4a36'); speck(g, r, 1500, ['#4e3f2d', '#66553f', '#73624a', '#45382a'], 2); },                                  // dirt
  (g, r) => { fill(g, '#a09d94'); for (let y = 0; y < 8; y++) for (let x = -1; x < 3; x++) { g.fillStyle = r.pick(['#9d9a90', '#a6a399', '#95928a']); g.fillRect(x * 64 + (y % 2) * 32 + 1, y * 16 + 1, 62, 14); } grime(g, r, 7); }, // cinder block
  (g, r) => { fill(g, '#8e8a72'); speck(g, r, 600, ['#858169', '#97937b'], 2); for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(60,50,30,.2)'; g.beginPath(); g.arc(r.next() * S, r.next() * S, r.range(6, 20), 0, 7); g.fill(); } }, // linoleum
  (g, r) => { fill(g, '#2f4a3c'); speck(g, r, 2600, ['#3d6b55', '#2a4034', '#4e8a6c', '#24372d', '#5aa384'], 2.2); for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(90,190,150,.25)'; g.beginPath(); g.arc(r.next() * S, r.next() * S, r.range(2, 7), 0, 7); g.fill(); } }, // moss / bloom
];
function fill(g, c) { g.fillStyle = c; g.fillRect(0, 0, S, S); }
function speck(g, r, n, cols, s) { for (let i = 0; i < n; i++) { g.fillStyle = r.pick(cols); g.fillRect(r.next() * S, r.next() * S, s, s); } }
function crack(g, r, n, c) { g.strokeStyle = c; g.lineWidth = 1; for (let i = 0; i < n; i++) { let x = r.next() * S, y = r.next() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += r.range(-12, 12); y += r.range(-12, 12); g.lineTo(x, y); } g.stroke(); } }
function grime(g, r, n) { for (let i = 0; i < n; i++) { const x = r.next() * S, y = r.next() * S, gr = g.createRadialGradient(x, y, 0, x, y, r.range(8, 30)); gr.addColorStop(0, 'rgba(40,35,25,.22)'); gr.addColorStop(1, 'rgba(40,35,25,0)'); g.fillStyle = gr; g.fillRect(0, 0, S, S); } }
// Seamless: paint into a 3x3 tile and keep the centre would be costly; instead we wrap by drawing with modulo offsets in painters that need it. Mild seams are hidden by vertex lighting.
export function makeAtlas() {
  const n = PAINT.length, data = new Uint8Array(S * S * 4 * n), c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(S, S) : Object.assign(document.createElement('canvas'), { width: S, height: S }), g = c.getContext('2d', { willReadFrequently: true });
  PAINT.forEach((p, i) => { g.clearRect(0, 0, S, S); p(g, new RNG(1000 + i)); data.set(g.getImageData(0, 0, S, S).data, i * S * S * 4); });
  const t = new THREE.DataArrayTexture(data, S, S, n); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// Lambert material reading the texture array by a per-vertex layer, with baked light in two sets (lit / blackout).
export function worldMaterial(atlas) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.userData.uniforms = { tAtlas: { value: atlas }, uDark: { value: 0 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    sh.vertexShader = 'attribute float layer;\nattribute vec3 cDark;\nuniform float uDark;\nvarying float vLayer;\nvarying vec2 vTex;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = mix(color.rgb, cDark, uDark);\n vLayer = layer; vTex = uv;');
    sh.fragmentShader = 'precision highp sampler2DArray;\nuniform sampler2DArray tAtlas;\nvarying float vLayer;\nvarying vec2 vTex;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= texture(tAtlas, vec3(vTex, vLayer + 0.1));');
  };
  m.customProgramCacheKey = () => 'world-array'; return m;
}
export function canvasTex(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return { c, g: c.getContext('2d'), t }; }
