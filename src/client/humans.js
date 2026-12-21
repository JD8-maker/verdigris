// Realistic humans built on the CC0 Quaternius "Universal Base Characters" bodies and driven by the
// CC0 "Universal Animation Library" clips (both public domain, see assets/*/LICENSE-CC0.txt).
// Everything that makes a character ours is layered on top here: clothing is painted in the shader
// from the bind-pose body regions (boots, trousers, shirt/jacket, sleeves, vests, gloves), skin is
// re-toned, hair/beards come from the pack's head-rigged meshes, and faction gear plus the
// copper-green infection growths are rigid-skinned to the same skeleton so each actor costs only
// a handful of draw calls. If the assets fail to load, models.js falls back to the code-built bodies.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { RNG } from '../core/rng.js';
import { litMat, setLight } from './art.js';

const H = { ready: false, failed: false, bases: {}, hair: {}, clips: {} };
const HAIR_FILES = { parted: 'Hair_SimpleParted', buzzed: 'Hair_Buzzed', buzzedF: 'Hair_BuzzedFemale', long: 'Hair_Long', buns: 'Hair_Buns', beard: 'Hair_Beard' };
export const humansReady = () => H.ready;
export function handSource() { let b; H.bases.m.scene.traverse((o) => { if (o.name === H.bases.m.body) b = o; }); b.userData.skinRef = H.bases.m.skinRef; return b; }

export async function loadHumans(base = new URL('../../assets', import.meta.url).href) {
  if (H.ready || H.loading) return H.loading;
  const L = new GLTFLoader();
  H.loading = (async () => {
    try {
      const [m, f, anim, ...hair] = await Promise.all([
        L.loadAsync(`${base}/chars/Superhero_Male_FullBody.gltf`), L.loadAsync(`${base}/chars/Superhero_Female_FullBody.gltf`), L.loadAsync(`${base}/anims/UAL1_Standard.glb`),
        ...Object.values(HAIR_FILES).map((n) => L.loadAsync(`${base}/chars/hair/${n}.gltf`)),
      ]);
      H.bases.m = prepBase(m.scene); H.bases.f = prepBase(f.scene);
      Object.keys(HAIR_FILES).forEach((k, i) => { let sm; hair[i].scene.traverse((o) => { if (o.isSkinnedMesh) sm = o; }); H.hair[k] = sm; });
      for (const c of anim.animations) { c.tracks = c.tracks.filter((t) => !t.name.endsWith('.scale') && t.name !== 'root.position'); H.clips[c.name] = c; }
      H.ready = true;
    } catch (e) { console.warn('humans: assets unavailable, using built-in bodies', e); H.failed = true; }
  })();
  return H.loading;
}

// Measure the body's landmarks once so the clothing regions follow each base mesh.
function prepBase(scene) {
  scene.updateMatrixWorld(true);
  const P = (n) => scene.getObjectByName(n).getWorldPosition(new THREE.Vector3());
  let body, eyes, brows; scene.traverse((o) => { if (!o.isSkinnedMesh) return; if (o.name === 'Eyes') eyes = o; else if (o.name === 'Eyebrows') brows = o; else body = o; });
  const box = new THREE.Box3().setFromObject(body);
  const lm = { pelvis: P('pelvis'), neck: P('neck_01'), head: P('Head'), sh: P('upperarm_l'), el: P('lowerarm_l'), wr: P('hand_l'), foot: P('foot_l'), sp3: P('spine_03'), height: box.max.y };
  return { scene, body: body.name, eyes: eyes?.name, brows: brows?.name, lm, skinRef: textureLuma(body.material.map) };
}
function textureLuma(tex) { // average luminance of the skin texture's central body area
  try { const img = tex.image, c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 200) continue; const l = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) / 255; if (l > .08) { s += l; n++; } } return n ? s / n : .4; } catch { return .4; }
}

// ---------------- materials ----------------
// Nothing out here is a clean, saturated colour any more.
function worn(c, sat = .52, dim = .72) { const l = c.r * .3 + c.g * .59 + c.b * .11; c.r = (l + (c.r - l) * sat) * dim + .008; c.g = (l + (c.g - l) * sat) * dim + .007; c.b = (l + (c.b - l) * sat) * dim + .005; return c; }
const NOISE = `
float hh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hh(i), hh(i + vec3(1,0,0)), f.x), mix(hh(i + vec3(0,1,0)), hh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hh(i + vec3(0,0,1)), hh(i + vec3(1,0,1)), f.x), mix(hh(i + vec3(0,1,1)), hh(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return vn(p) * .55 + vn(p * 2.1) * .3 + vn(p * 4.3) * .15; }`;

function bodyMaterial(base, src, spec, rng) {
  const lm = base.lm, mat = new THREE.MeshLambertMaterial({ map: src.map });
  const c = (v, d) => (v === '#000' ? new THREE.Color(0) : worn(new THREE.Color(v || d))), pattern = spec.infected || spec.vest ? rng.pick([0, 0, 1, 2]) : rng.pick([0, 0, 0, 1, 2]);
  const top = spec.top || 'jacket', inf = spec.infected?.level || 0;
  const U = {
    uSkin: { value: worn(new THREE.Color(spec.skin || '#c59a7c'), spec.infected ? .5 : .85, spec.infected ? .62 : .86) }, uSkinRef: { value: base.skinRef },
    uTop: { value: c(spec.topCol, '#4a4a4a') }, uPants: { value: c(spec.pants, '#34373c') }, uBoots: { value: c(spec.boots, '#2b2520') },
    uVest: { value: new THREE.Vector4(...c(spec.vest || '#000').toArray(), spec.vest ? 1 : 0) },
    uGlove: { value: new THREE.Vector4(...c(spec.glove || '#2e2a26').toArray(), spec.glove ? 1 : 0) },
    uLand: { value: new THREE.Vector4(lm.pelvis.y + .06, lm.neck.y - .035, lm.foot.y + .1, lm.sh.x - .015) },
    uArm: { value: new THREE.Vector3(top === 'tee' ? lm.sh.x + (lm.el.x - lm.sh.x) * .45 : lm.wr.x - .045, lm.wr.x + .01, top === 'jacket' ? 1 : 0) },
    uShape: { value: new THREE.Vector4(lm.sh.y, lm.sp3.z + .055, lm.pelvis.z, lm.foot.x) },
    uPush: { value: new THREE.Vector4(top === 'tee' ? .012 : .028, top === 'tee' ? .006 : .02, .014, .016) },
    uInf: { value: new THREE.Vector4(inf, rng.range(0, 50), spec.grime ?? (inf ? 1 : .6), pattern) },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vBind; uniform vec4 uLand, uPush, uShape; uniform vec3 uArm;
float region(vec3 p){ float ax = abs(p.x); bool arm = ax > uLand.w && p.y > uLand.x + .25; if (p.y < uLand.z) return 4.; if (!arm && p.y < uLand.x) return 3.; if (!arm && p.y < uLand.y + max(0., ax - .05) * .7) return 1.; if (arm && ax < uArm.x) return 2.; return 0.; }
float clothPush(vec3 p){ float ax = abs(p.x); bool arm = ax > uLand.w && p.y > uLand.x + .25;
 if (p.y < uLand.z) return uPush.w; if (!arm && p.y < uLand.x) return uPush.z * (1. + (1. - smoothstep(uLand.z, uLand.z + .3, p.y)) * 1.1 + smoothstep(uLand.x - .25, uLand.x, p.y) * .6);
 if (!arm && p.y < uLand.y + max(0., ax - .05) * .7) return uPush.x * (1. - smoothstep(uLand.y - .05, uLand.y, p.y) * .7) * (p.z > 0. ? 1.25 : 1.) + .034 * (1. - smoothstep(uLand.x + .04, uLand.x + .3, p.y));
 if (arm && ax < uArm.x) return uPush.y * (1. - smoothstep(uArm.x - .03, uArm.x, ax) * .5) - .016 * (1. - smoothstep(uLand.w + .03, uLand.w + .2, ax)); return 0.; }`).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
{ float rg = region(position); vec3 p = position; vec3 rn = objectNormal;
  if (rg == 1.) rn = normalize(vec3(p.x, 0., (p.z - uShape.z) * 1.3)); else if (rg == 3. && abs(p.x) > .03) rn = normalize(vec3(p.x - sign(p.x) * uShape.w, 0., p.z - uShape.z)); else if (rg == 2.) rn = normalize(vec3(0., p.y - uShape.x, p.z - uShape.z));
  if (rg > 0. && rg < 4.) objectNormal = normalize(mix(objectNormal, rn, .72)); }`).replace('#include <begin_vertex>', `#include <begin_vertex>
vBind = position; { float rg = region(position);
  if (rg == 1. && position.z > uShape.y && position.y > uShape.x - .3 && position.y < uShape.x) transformed.z = uShape.y + (position.z - uShape.y) * .4;
  transformed += objectNormal * clothPush(position); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBind; uniform vec3 uSkin, uTop, uPants, uBoots, uArm; uniform float uSkinRef; uniform vec4 uVest, uGlove, uLand, uInf; float hgt; ${NOISE}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1), near = 1. - smoothstep(4., 9., length(vViewPosition)); vec3 gr = sign(dt) * (dFdx(hgt) * r1 + dFdy(hgt) * r2) * .012 * near; normal = normalize(abs(dt) * normal - gr); }`)
      .replace('#include <map_fragment>', `
vec4 tx = texture2D(map, vMapUv); vec3 p = vBind; float ax = abs(p.x);
float lum = dot(tx.rgb, vec3(.3, .59, .11)); vec3 col = uSkin * clamp(lum / uSkinRef, .55, 1.35);
float waist = uLand.x, neckY = uLand.y, ankle = uLand.z, shX = uLand.w;
bool arm = ax > shX && p.y > waist + .25; float cloth = 0.; hgt = 0.; vec3 cc = vec3(0); float seam = 0.;
if (p.y < ankle) { cc = uBoots; cloth = 1.; seam = smoothstep(ankle - .015, ankle, p.y); }
else if (!arm && p.y < waist) { cc = uPants; cloth = 1.; seam = smoothstep(waist - .02, waist, p.y) * .6 + (1. - smoothstep(ankle, ankle + .02, p.y)) * .5; }
else if (!arm && p.y < neckY + max(0., ax - .05) * .7) { cc = uTop; cloth = 1.;
  if (uVest.a > .5 && p.y > waist + .02 && p.y < neckY - .07 + p.z * .2) cc = uVest.rgb;
  seam = smoothstep(neckY - .02, neckY, p.y - max(0., ax - .05) * .7) + (1. - smoothstep(waist, waist + .025, p.y)) * .7;
  if (uArm.z > .5 && p.z > 0. && ax < .012) seam += .8; }
else if (arm && ax < uArm.x) { cc = uTop; cloth = 1.; seam = smoothstep(uArm.x - .02, uArm.x, ax); }
else if (arm && ax > uArm.y && uGlove.a > .5) { cc = uGlove.rgb; cloth = 1.; }
float n1 = fbm(p * 38.), n2 = fbm(p * 7. + uInf.y);
if (cloth > .5) {
  if (uInf.w > .5 && p.y > waist) { vec2 q = vec2(arm ? p.y : ax, arm ? ax : p.y) * (uInf.w > 1.5 ? 34. : 62.); float s1 = smoothstep(.35, .5, abs(fract(q.x) - .5)), s2 = smoothstep(.35, .5, abs(fract(q.y) - .5)); cc *= uInf.w > 1.5 ? 1.12 - .32 * (s1 + s2) : 1.1 - .4 * s2; }
  float weave = .9 + .1 * vn(p * 260.); float folds = .88 + .12 * sin(p.y * 70. + n2 * 6.) * sin(ax * 50. + p.z * 30.);
  cc *= weave * folds * (.7 + .6 * n1) * (1. - seam * .35);
  float dirt = smoothstep(.55, .85, fbm(p * 5. + 3.1) + (1. - smoothstep(.1, .7, p.y)) * .35) * uInf.z; cc = mix(cc, cc * vec3(.42, .35, .28), dirt * .85); float dust = smoothstep(.5, .75, fbm(p * 11. + 7.7)) * uInf.z; cc = mix(cc, vec3(.17, .15, .12), dust * .3); hgt = folds * .9 + n1 * .7;
  col = cc; }
if (uInf.x > 0.) { // infected: mottled grey-green skin, dark veins, cloth rot and stains
  float m = smoothstep(.45 - uInf.x * .06, .7, n2);
  if (cloth < .5) { col = mix(col, col * vec3(.72, .86, .74), .6); col = mix(col, vec3(.2, .25, .19) * lum * 2.2, m * .6); col *= .75 + .4 * n1;
    float vein = 1. - smoothstep(.0, .035, abs(fbm(p * 14. + uInf.y) - .5)); col = mix(col, vec3(.18, .22, .2), vein * .45 * min(uInf.x, 2.) / 2.); }
  else { float rot = smoothstep(.62, .8, fbm(p * 9. + uInf.y * 2.)); col = mix(col, vec3(.2, .22, .16), rot * .7); }
  float wet = smoothstep(.7, .9, fbm(p * 4. + 9.)) * step(1.5, uInf.x); col = mix(col, vec3(.25, .12, .09), wet * .75); }
diffuseColor.rgb = col;`);
  };
  mat.customProgramCacheKey = () => 'human-body';
  return litMat(mat);
}
function hairMaterial(src, colHex, blind) {
  const mat = new THREE.MeshLambertMaterial({ map: src.map, alphaTest: .45, side: THREE.DoubleSide, transparent: false });
  const U = { uTint: { value: worn(new THREE.Color(colHex || '#3a2a20'), .7, .62) } };
  mat.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTint;').replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv); float l = dot(tx.rgb, vec3(.3,.59,.11)); diffuseColor = vec4(uTint * clamp(l * 2.6, .25, 1.6), tx.a * diffuseColor.a);`); };
  mat.customProgramCacheKey = () => 'human-hair'; void blind; return litMat(mat);
}

// ---------------- rigid-skinned gear & growth ----------------
function smooth(g) { g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, m = new Map(), key = (i) => Math.round(p.getX(i) * 2e3) + ',' + Math.round(p.getY(i) * 2e3) + ',' + Math.round(p.getZ(i) * 2e3); for (let i = 0; i < p.count; i++) { const k = key(i), v = m.get(k) || m.set(k, new THREE.Vector3()).get(k); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); } for (const v of m.values()) v.normalize(); for (let i = 0; i < p.count; i++) { const v = m.get(key(i)); n.setXYZ(i, v.x, v.y, v.z); } }
function gearMaterial() { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); m.onBeforeCompile = (sh) => { sh.vertexShader = 'varying vec3 vBind;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;'); sh.fragmentShader = 'varying vec3 vBind;' + NOISE + '\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ float a = fbm(vBind * 34.), b = fbm(vBind * 9. + 4.); diffuseColor.rgb *= .6 + .75 * a; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.1, .08, .06), smoothstep(.5, .75, b) * .6); }'); }; m.customProgramCacheKey = () => 'human-gear'; return litMat(m); }
class Rigid { // collects geometry in bind-pose metres, each vertex tied to one bone
  constructor(bones) { this.idx = Object.fromEntries(bones.map((b, i) => [b.name, i])); this.list = []; }
  add(g, color, bone) { if (g.index) { g.computeVertexNormals(); g = g.toNonIndexed(); } else smooth(g); const n = g.attributes.position.count, p = g.attributes.position, c = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = worn((typeof color === 'function' ? color(x, y, z) : color).clone(), .55, .72); c.set([k.r, k.g, k.b], i * 3); const b = typeof bone === 'function' ? bone(x, y, z) : bone; si[i * 4] = this.idx[b] ?? 0; sw[i * 4] = 1; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); if (g.attributes.uv) g.deleteAttribute('uv'); this.list.push(g); }
  build() { if (!this.list.length) return null; const total = this.list.reduce((s, g) => s + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
    for (const [name, size, T] of [['position', 3, Float32Array], ['normal', 3, Float32Array], ['color', 3, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array]]) { const a = new T(total * size); let o = 0; for (const g of this.list) { a.set(g.attributes[name].array, o); o += g.attributes[name].array.length; } out.setAttribute(name, new THREE.BufferAttribute(a, size)); }
    return out; }
}
const C = (h) => new THREE.Color(h);
const at = (g, x, y, z, sx = 1, sy = 1, sz = 1) => { g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d, 2, 2, 2);
const spineBone = (y, lm) => (y > lm.sp3.y - .06 ? 'spine_03' : y > lm.pelvis.y + .14 ? 'spine_02' : y > lm.pelvis.y + .05 ? 'spine_01' : 'pelvis');

const GEAR = {
  backpack(R, lm, s) { const y = lm.sp3.y - .07, k = C(s.packCol || '#4a4434'); R.add(at(box(.32, .4, .16), 0, y, -.2), k, 'spine_03'); R.add(at(box(.26, .16, .06), 0, y - .1, -.3), k.clone().multiplyScalar(.85), 'spine_03');
    const roll = new THREE.CylinderGeometry(.07, .07, .34, 10); roll.rotateZ(Math.PI / 2); R.add(at(roll, 0, y + .25, -.2), C('#5a4a3a'), 'spine_03');
    for (const sx of [-.09, .09]) R.add(at(box(.045, .36, .02), sx, y + .02, .11), C('#2e2a24'), 'spine_03'); },
  satchel(R, lm) { R.add(at(box(.07, .22, .2), .21, lm.pelvis.y - .02, .02), C('#5a4630'), 'pelvis'); const st = new THREE.TorusGeometry(.24, .012, 4, 24); st.rotateY(Math.PI / 2); st.rotateX(.6); R.add(at(st, 0, lm.sp3.y - .1, 0, 1, 1.25, .75), C('#3a2e22'), (x, y) => spineBone(y, lm)); },
  helmet(R, lm, s) { const g = new THREE.SphereGeometry(.142, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); R.add(at(g, 0, lm.head.y + .09, .0, 1, .95, 1.08), C(s.helmet || '#5a5a4a'), 'Head'); const rim = new THREE.TorusGeometry(.143, .012, 4, 20); rim.rotateX(Math.PI / 2); R.add(at(rim, 0, lm.head.y + .09, 0, 1, 1, 1.08), C(s.helmet || '#5a5a4a').multiplyScalar(.7), 'Head'); },
  hood(R, lm, s) { const g = new THREE.SphereGeometry(.15, 16, 10, Math.PI * .72, Math.PI * 1.56, 0, Math.PI * .62); R.add(at(g, 0, lm.head.y + .085, -.015, 1, 1.12, 1.12), C(s.topCol).multiplyScalar(.85), 'Head');
    const drape = new THREE.CylinderGeometry(.1, .2, .14, 16, 1, true); R.add(at(drape, 0, lm.neck.y - .06, -.01, 1, 1, .8), C(s.topCol).multiplyScalar(.8), 'spine_03'); },
  mask(R, lm) { R.add(at(new THREE.SphereGeometry(.07, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, lm.head.y + .005, .075, 1.05, .9, 1).rotateX(0), C('#2a2c2a'), 'Head');
    const f = new THREE.CylinderGeometry(.03, .03, .05, 10); f.rotateX(Math.PI / 2); R.add(at(f, 0, lm.head.y - .02, .145), C('#3a3e3a'), 'Head');
    for (const sx of [-.035, .035]) { const e = new THREE.CylinderGeometry(.022, .022, .02, 10); e.rotateX(Math.PI / 2); R.add(at(e, sx, lm.head.y + .065, .115), C('#1a1c1c'), 'Head'); } },
  bandana(R, lm, s) { const g = new THREE.CylinderGeometry(.095, .105, .07, 16, 1, true, -Math.PI * .55, Math.PI * 1.1); R.add(at(g, 0, lm.head.y + .0, .005, 1, 1, 1.12), C(s.bandana || '#6a2a24'), 'Head'); },
  scarf(R, lm, s) { const g = new THREE.TorusGeometry(.085, .03, 6, 16); g.rotateX(Math.PI / 2); R.add(at(g, 0, lm.neck.y - .03, -.01, 1.1, 1, 1.05), C(s.scarf || '#6a5a4a').multiplyScalar(.75), 'neck_01'); },
  vestTac(R, lm, s) { const k = C(s.vestCol || '#3a4038'); const g = new THREE.CylinderGeometry(.19, .175, .34, 18, 3, true); R.add(at(g, 0, lm.sp3.y - .07, -.005, 1, 1, .78), k, (x, y) => spineBone(y, lm));
    for (const px of [-.09, 0, .09]) R.add(at(box(.07, .09, .04), px, lm.sp3.y - .17, .145), k.clone().multiplyScalar(.82), 'spine_02');
    R.add(at(box(.1, .06, .03), .07, lm.sp3.y + .02, .14), k.clone().multiplyScalar(.9), 'spine_03'); },
  plates(R, lm, s) { const k = C(s.helmet || '#8a8060'); for (const sd of [1, -1]) { const g = new THREE.SphereGeometry(.085, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); R.add(at(g, sd * (lm.sh.x + .04), lm.sh.y + .03, -.005, 1.1, .6, 1), k, sd > 0 ? 'upperarm_l' : 'upperarm_r'); }
    R.add(at(box(.3, .22, .03), 0, lm.sp3.y - .04, .135), k.clone().multiplyScalar(.9), 'spine_03'); },
  lantern(R, lm) { R.add(at(new THREE.CylinderGeometry(.04, .045, .1, 8), -.22, lm.pelvis.y - .1, .06), C('#e8b050'), 'pelvis'); R.add(at(new THREE.CylinderGeometry(.05, .05, .015, 8), -.22, lm.pelvis.y - .04, .06), C('#2a2620'), 'pelvis'); },
  armband(R, lm) { const g = new THREE.TorusGeometry(.078, .02, 4, 14); g.rotateY(Math.PI / 2); R.add(at(g, lm.sh.x + .11, lm.sh.y, -.005), C('#d8d8cc'), 'upperarm_l'); },
  coatTail(R, lm, s) { const g = new THREE.CylinderGeometry(.19, .25, .42, 18, 2, true); R.add(at(g, 0, lm.pelvis.y - .18, -.01, 1, 1, .85), C(s.topCol).multiplyScalar(.85), 'pelvis'); },
  signShield(R, lm) { const g = new THREE.CylinderGeometry(.4, .4, .03, 8); g.rotateX(Math.PI / 2); R.add(at(g, lm.el.x + .1, lm.sh.y, .12), C('#a8402e'), 'lowerarm_l'); R.add(at(box(.6, .11, .006), lm.el.x + .1, lm.sh.y, .138), C('#d8cfb8'), 'lowerarm_l'); const rim = new THREE.TorusGeometry(.385, .012, 4, 8); rim.rotateZ(Math.PI / 8); R.add(at(rim, lm.el.x + .1, lm.sh.y, .135), C('#cfc6ae'), 'lowerarm_l'); },
};
function blob(r, d, seed, amp) { const g = new THREE.SphereGeometry(r, 6 + d * 4, 4 + d * 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = 1 + amp * (Math.sin(x * 4.1 + seed) * Math.sin(y * 3.7 + seed * 2) + .6 * Math.sin(z * 6.3 + x * 3 + seed)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } return g; }
function growth(R, lm, s, rng) {
  const lvl = s.infected.level, green = ['#3f8f78', '#5aa88a', '#2e6b58', '#6fbf9c'], copp = ['#a8743a', '#8a5a2a', '#c48a48'];
  const spots = [['Head', 0, lm.head.y + .13, .03, .07], ['spine_03', .1, lm.sp3.y + .05, .1, .08], ['spine_03', -.12, lm.sp3.y - .05, .1, .06], ['upperarm_l', lm.sh.x + .12, lm.sh.y + .04, 0, .05], ['lowerarm_r', -(lm.el.x + .1), lm.sh.y + .03, .02, .045], ['spine_02', .02, lm.pelvis.y + .2, -.13, .08], ['neck_01', .05, lm.neck.y, -.04, .05], ['thigh_l', .12, lm.pelvis.y - .2, .07, .05]];
  const n = Math.min(spots.length, 1 + lvl * 2);
  for (let k = 0; k < n; k++) { const [b, x, y, z, r] = spots[k]; for (let j = 0; j < 5 + lvl * 2; j++) { const w = r * rng.range(.3, .8), cx = x + rng.range(-r, r) * .75, cy = y + rng.range(-r, r) * 1.1, cz = z * .72 + rng.range(-r, r) * .2, c0 = C(rng.pick(j % 4 ? green : copp)), g = new THREE.SphereGeometry(w, 9, 5); g.rotateX(rng.range(-.35, .35)); g.scale(1, .3, .85); g.rotateZ(rng.range(-.4, .4)); g.translate(cx, cy, cz); R.add(g, (px, py, pz) => c0.clone().lerp(C('#d8cfa8'), Math.min(1, Math.hypot(px - cx, pz - cz) / w) ** 6 * .3).multiplyScalar(py < cy ? .22 : .5), b); } }
  if (s.headGrowth) { for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, g = new THREE.ConeGeometry(.04, .2, 5); g.rotateX(Math.PI / 2 - .55); g.rotateY(a); R.add(at(g, Math.sin(a) * .075, lm.head.y + .14 + Math.cos(a * 2) * .02, Math.cos(a) * .075 + .02), (x, y) => C(copp[k % 3]).lerp(C(green[k % 4]), Math.min(1, (y - lm.head.y - .08) * 4)), 'Head'); }
    R.add(at(blob(.08, 2, 99, .15), 0, lm.head.y + .1, .04), C('#2e6b58'), 'Head'); }
  if (s.sacs) for (let k = 0; k < 6; k++) R.add(at(blob(rng.range(.08, .14), 2, 200 + k, .18), rng.range(-.16, .16), lm.sp3.y + rng.range(-.2, .1), -.2 - rng.range(0, .08)), C(rng.pick(['#7a8a4a', '#9aa060', '#5a7a4a', '#b0a070'])), (x, y) => spineBone(y, lm));
  if (s.bloat) R.add(at(blob(.21, 3, 300, .07), 0, lm.pelvis.y + .2, .05, 1.05, 1.1, .9), (x, y, z) => C('#8a8a5a').lerp(C('#8a4a3a'), Math.sin(x * 34 + Math.sin(z * 30) * 2 + y * 22) * .5 + .5), (x, y) => spineBone(y, lm));
}

// ---------------- assembly ----------------
const HUMAN_SPEED = { Walk_Loop: 1.45, Jog_Fwd_Loop: 3.3, Sprint_Loop: 5.6, Crouch_Fwd_Loop: 1.1 };
export function makeHuman(spec) {
  const rng = new RNG(spec.seed || 1), monster = (spec.bulk || 1) > 1.25 || (spec.height || 0) > 2.1;
  const female = spec.female ?? (!monster && !spec.beard && rng.chance(.42));
  const base = H.bases[female ? 'f' : 'm'], root = SkeletonUtils.clone(base.scene), lm = base.lm;
  let body, eyes, brows; root.traverse((o) => { if (!o.isSkinnedMesh) return; o.frustumCulled = false; if (o.name === base.body) body = o; else if (o.name === base.eyes) eyes = o; else if (o.name === base.brows) brows = o; });
  body.material = bodyMaterial(base, body.material, spec, rng);
  const hairCol = spec.hair || '#3a2a20';
  if (brows) brows.material = hairMaterial(brows.material, hairCol);
  if (eyes) eyes.material = litMat(spec.blind || spec.infected?.level >= 2 ? new THREE.MeshLambertMaterial({ color: spec.blind ? '#c8c8b0' : '#8a7a50' }) : new THREE.MeshLambertMaterial({ map: eyes.material.map }));
  const skel = body.skeleton, byName = Object.fromEntries(skel.bones.map((b) => [b.name, b]));
  const style = spec.hairStyle || 'short';
  const hairKeys = [];
  if (style !== 'bald' && !(spec.extras || []).includes('hood')) hairKeys.push(style === 'long' ? 'long' : style === 'tied' ? (female ? 'buns' : 'parted') : female ? (rng.chance(.5) ? 'buzzedF' : 'long') : rng.chance(.5) ? 'parted' : 'buzzed');
  if (spec.beard && !female) hairKeys.push('beard');
  for (const k of hairKeys) { const src = H.hair[k]; if (!src) continue; const hm = new THREE.SkinnedMesh(src.geometry, hairMaterial(src.material, hairCol)); hm.frustumCulled = false; body.parent.add(hm); hm.bind(new THREE.Skeleton(src.skeleton.bones.map((b) => byName[b.name]), src.skeleton.boneInverses), body.bindMatrix); }
  const R = new Rigid(skel.bones), sp = { ...spec };
  if (spec.helmet && !(spec.extras || []).includes('helmet')) GEAR.helmet(R, lm, sp);
  for (const e of spec.extras || []) GEAR[e]?.(R, lm, sp, rng);
  if (spec.infected) growth(R, lm, sp, rng);
  const gg = R.build();
  if (gg) { const gm = new THREE.SkinnedMesh(gg, gearMaterial()); gm.frustumCulled = false; body.parent.add(gm); gm.bind(skel, body.bindMatrix); }
  // overall size: height from spec, girth from width/bulk
  const hs = (spec.height || (female ? 1.68 : 1.78)) / lm.height, ws = (spec.width || 1) * Math.sqrt(spec.bulk || 1);
  const g = new THREE.Group(); root.scale.set(hs * ws, hs, hs * Math.min(ws, 1.25)); g.add(root);
  // additive posture: pitch axis (body's left-right) for spine/neck, measured in each parent's bind frame
  root.updateMatrixWorld(true); const axis = {}, q = new THREE.Quaternion();
  for (const n of ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head', 'upperarm_l', 'upperarm_r']) { const b = byName[n]; b.parent.getWorldQuaternion(q); axis[n] = { x: new THREE.Vector3(1, 0, 0).applyQuaternion(q.clone().invert()).normalize(), y: new THREE.Vector3(0, 1, 0).applyQuaternion(q.clone().invert()).normalize(), z: new THREE.Vector3(0, 0, 1).applyQuaternion(q.clone().invert()).normalize() }; }
  const mixer = new THREE.AnimationMixer(root);
  g.userData.human = { mixer, actions: {}, cur: null, bones: byName, axis, hunch: spec.hunch || 0, twitch: spec.twitch || (spec.infected ? .4 : 0), infected: !!spec.infected, phase: rng.range(0, 10), rate: rng.range(.93, 1.07) };
  g.userData.rig = { height: spec.height || 1.78 };
  return g;
}

function clipFor(anim, spd, hu) {
  const mv = spd > .35;
  switch (anim) {
    case 'run': return hu.infected || spd > 4.2 ? 'Sprint_Loop' : 'Jog_Fwd_Loop';
    case 'walk': return spd > 4.2 ? 'Sprint_Loop' : spd > 2.4 ? 'Jog_Fwd_Loop' : 'Walk_Loop';
    case 'stalk': case 'crouch': return mv ? 'Crouch_Fwd_Loop' : 'Crouch_Idle_Loop';
    case 'search': case 'look': return mv ? 'Walk_Loop' : 'Idle_Loop';
    case 'windup': return 'Spell_Simple_Enter'; case 'strike': return hu.infected ? 'Punch_Cross' : 'Sword_Attack';
    case 'aim': return mv ? 'Walk_Loop' : 'Pistol_Idle_Loop'; case 'shoot': return 'Pistol_Shoot'; case 'reload': return 'Pistol_Reload';
    case 'howl': return 'Spell_Simple_Idle_Loop'; case 'stun': return 'Hit_Head'; case 'hit': return 'Hit_Chest';
    case 'dead': return 'Death01'; case 'down': return 'Sitting_Idle_Loop'; case 'work': return 'Fixing_Kneeling';
    case 'interact': return 'Interact'; case 'pickup': return 'PickUp_Table'; case 'push': return 'Push_Loop'; case 'talk': return 'Idle_Talking_Loop'; case 'torch': return 'Idle_Torch_Loop';
    default: return mv ? (spd > 4.2 ? 'Sprint_Loop' : spd > 2.4 ? 'Jog_Fwd_Loop' : 'Walk_Loop') : 'Idle_Loop';
  }
}
const ONCE = new Set(['Death01', 'Hit_Head', 'Hit_Chest', 'Punch_Cross', 'Sword_Attack', 'Spell_Simple_Enter', 'Pistol_Shoot', 'Pistol_Reload', 'PickUp_Table', 'Interact']);
const Qa = new THREE.Quaternion();
function addRot(hu, name, ax, ang) { if (!ang) return; const b = hu.bones[name]; Qa.setFromAxisAngle(hu.axis[name][ax], ang); b.quaternion.premultiply(Qa); }

export function animateHuman(g, anim, spd, dt, t) {
  const hu = g.userData.human, name = clipFor(anim, spd, hu), clip = H.clips[name] || H.clips.Idle_Loop;
  let a = hu.actions[name];
  if (!a) { a = hu.actions[name] = hu.mixer.clipAction(clip); if (ONCE.has(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } }
  if (hu.cur !== name) { const prev = hu.actions[hu.cur]; a.reset().setEffectiveWeight(1).play(); if (prev) a.crossFadeFrom(prev, name === 'Death01' ? .15 : .22, false); hu.cur = name; }
  const nat = HUMAN_SPEED[name]; a.timeScale = (nat ? THREE.MathUtils.clamp(spd / nat, .6, 1.7) : 1) * hu.rate;
  hu.mixer.update(dt);
  if (name === 'Death01' || name === 'Sitting_Idle_Loop') return;
  // posture layer: hunch, scanning head, infected twitching
  const tw = hu.twitch ? Math.sin(t * 23 + hu.phase) * Math.sin(t * 7.3 + hu.phase) * hu.twitch * .12 : 0;
  addRot(hu, 'spine_02', 'x', hu.hunch * .35); addRot(hu, 'spine_03', 'x', hu.hunch * .3); addRot(hu, 'neck_01', 'x', -hu.hunch * .35);
  if (anim === 'look' || anim === 'search') addRot(hu, 'neck_01', 'y', Math.sin(t * 1.3 + hu.phase) * .6);
  if (anim === 'howl') addRot(hu, 'neck_01', 'x', -.7);
  if (tw) { addRot(hu, 'Head', 'z', tw * 2); addRot(hu, 'neck_01', 'y', tw); addRot(hu, 'upperarm_l', 'z', tw * .8); }
}

// Light an actor with the baked light where it stands; torch and sun add to it.
export function setActorLight(g, c) { setLight(g, c); }
