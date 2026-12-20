// Procedural models. Characters are anatomically proportioned skinned meshes built from lofted
// cross-sections (torso, limbs), a sculpted head, five-finger hands and layered clothing, with
// blended joint weights so elbows, knees and the spine bend smoothly. Infected share the body and
// are deformed by an original copper-green growth ("verdigris"). Nothing here is copied art.
import * as THREE from 'three';
import { RNG } from '../core/rng.js';
const col = (c) => new THREE.Color(c);
const hexMix = (a, b, k) => col(a).lerp(col(b), k);

// ---------------- skinned body builder ----------------
export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'lUpper', 'lFore', 'lHand', 'rUpper', 'rFore', 'rHand', 'lThigh', 'lShin', 'lFoot', 'rThigh', 'rShin', 'rFoot'];
const B = Object.fromEntries(BONES.map((b, i) => [b, i]));
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', lUpper: 'chest', lFore: 'lUpper', lHand: 'lFore', rUpper: 'chest', rFore: 'rUpper', rHand: 'rFore', lThigh: 'hips', lShin: 'lThigh', lFoot: 'lShin', rThigh: 'hips', rShin: 'rThigh', rFoot: 'rShin' };
// Rest (bind) positions in metres for a 1.78 m adult, arms hanging. Mirrored for the right side.
function restPose(build) {
  const s = build.height / 1.78, w = build.width;
  const P = { hips: [0, .96, 0], spine: [0, 1.1, 0], chest: [0, 1.3, -.01], neck: [0, 1.47, -.01], head: [0, 1.545, .01], lUpper: [.185 * w, 1.44, -.01], lFore: [.2 * w, 1.16, -.015], lHand: [.21 * w, .9, 0], lThigh: [.095 * w, .93, 0], lShin: [.1 * w, .5, .01], lFoot: [.105 * w, .085, -.01] };
  for (const k of ['Upper', 'Fore', 'Hand', 'Thigh', 'Shin', 'Foot']) { const v = P['l' + k]; P['r' + k] = [-v[0], v[1], v[2]]; }
  for (const k in P) P[k] = P[k].map((v, i) => (i === 1 ? v * s : v * (i === 0 ? 1 : 1)));
  return P;
}
class SkinBuilder {
  constructor() { this.parts = []; }
  // geo: indexed BufferGeometry; color(x,y,z)->Color; weight(x,y,z)->[[bone,w],[bone,w]]
  add(geo, color, weight) {
    if (!geo.index) geo = toIndexed(geo); geo.computeVertexNormals(); const p = geo.attributes.position, n = p.count, c = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = typeof color === 'function' ? color(x, y, z) : color; c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; const w = typeof weight === 'number' ? [[weight, 1]] : Array.isArray(weight) ? weight : weight(x, y, z); let t = 0; w.forEach(([b, v], j) => { if (j < 4) { si[i * 4 + j] = b; sw[i * 4 + j] = v; t += v; } }); for (let j = 0; j < 4; j++) sw[i * 4 + j] /= t || 1; }
    geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); this.parts.push(geo); return geo;
  }
  build() { return mergeIndexed(this.parts); }
}
function toIndexed(g) { const n = g.attributes.position.count, idx = []; for (let i = 0; i < n; i++) idx.push(i); g.setIndex(idx); return g; }
export function mergeIndexed(list) {
  const out = new THREE.BufferGeometry(), names = Object.keys(list[0].attributes).filter((a) => list.every((g) => g.attributes[a])); let total = 0; const idx = [];
  for (const g of list) total += g.attributes.position.count; for (const a of names) { const s = list[0].attributes[a], arr = new s.array.constructor(total * s.itemSize); let o = 0; for (const g of list) { arr.set(g.attributes[a].array, o); o += g.attributes[a].array.length; } out.setAttribute(a, new THREE.BufferAttribute(arr, s.itemSize, s.normalized)); }
  let base = 0; for (const g of list) { const ix = g.index ? g.index.array : [...Array(g.attributes.position.count).keys()]; for (const v of ix) idx.push(v + base); base += g.attributes.position.count; } out.setIndex(idx); out.computeBoundingSphere(); return out;
}
// Loft: a tube through horizontal elliptical rings. ring = [y, rx, rz, cx, cz, frontBulge]
function loft(rings, seg = 14, capTop = true, capBot = true) {
  const pos = [], idx = []; rings.forEach(([y, rx, rz, cx = 0, cz = 0, fb = 0]) => { for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), bulge = 1 + fb * Math.max(0, c) ** 2; pos.push(cx + s * rx, y, cz + c * rz * bulge); } });
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < seg; i++) { const a = r * seg + i, b = r * seg + ((i + 1) % seg), c2 = a + seg, d = b + seg; idx.push(a, c2, b, b, c2, d); }
  const cap = (r, up) => { const [y, , , cx = 0, cz = 0] = rings[r], ci = pos.length / 3; pos.push(cx, y, cz); for (let i = 0; i < seg; i++) { const a = r * seg + i, b = r * seg + ((i + 1) % seg); if (up) idx.push(ci, b, a); else idx.push(ci, a, b); } };
  const asc = rings[rings.length - 1][0] > rings[0][0]; if (capBot) cap(0, !asc); if (capTop) cap(rings.length - 1, asc);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
// Weight along a vertical chain of bones with smooth blending around each joint.
function chain(bones, ys, blend = .045) { return (x, y) => { for (let i = 0; i < bones.length - 1; i++) { const j = ys[i + 1], up = ys[0] > ys[ys.length - 1] ? 1 : -1; const d = (y - j) * up; if (d > blend) return [[bones[i], 1]]; if (d > -blend) { const k = (d + blend) / (2 * blend); return [[bones[i], k], [bones[i + 1], 1 - k]]; } } return [[bones[bones.length - 1], 1]]; }; }
function blob(r, detail = 1, seed = 1, rough = .2) { const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, rng = new RNG(seed); for (let i = 0; i < p.count; i++) { const k = 1 + rng.range(-rough, rough); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } return mergeVertices(g); }
function mergeVertices(g) { // weld duplicated icosahedron vertices so normals come out smooth
  const p = g.attributes.position, map = new Map(), verts = [], idx = []; for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`; let v = map.get(k); if (v === undefined) { v = verts.length / 3; map.set(k, v); verts.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(v); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); o.setIndex(idx); return o;
}
const moved = (g, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => { g.scale(sx, sy, sz); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };

// Sculpted head: ellipsoid with jaw, chin, cheekbones, brow, nose, sockets and lips, plus ears and eyes.
function headGeometry(o, seed) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4)), p = g.attributes.position, rng = new RNG(seed), jaw = o.jaw ?? 1, nose = o.nose ?? 1;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const front = Math.max(0, z);
    x *= .078 * (y < -.1 ? (1 - (-y - .1) * .38 * (2 - jaw)) : 1) * (1 + .05 * Math.exp(-((y + .05) ** 2) * 30) * front); // jaw narrows, cheekbones
    z *= .1 * (y < -.3 ? .9 : 1); y *= .118;
    if (z > 0) {
      const yy = y / .118, xx = x / .078;
      z += .012 * Math.exp(-((yy - .32) ** 2) * 40) * Math.exp(-(xx ** 2) * 1.2); // brow ridge
      z -= .011 * Math.exp(-((yy - .18) ** 2) * 60) * Math.exp(-((Math.abs(xx) - .38) ** 2) * 40); // eye sockets
      z += .017 * nose * Math.exp(-((yy + .04) ** 2) * 26 - xx * xx * 120) * (1 + Math.max(0, -yy) * 1.2); // nose
      z += .006 * Math.exp(-((yy + .42) ** 2) * 80 - xx * xx * 14); // lips
      z += .012 * jaw * Math.exp(-((yy + .78) ** 2) * 30 - xx * xx * 18); // chin
    }
    if (o.gaunt) x *= 1 - .08 * Math.exp(-((y / .118 + .15) ** 2) * 10) * Math.max(0, z / .1);
    p.setXYZ(i, x + rng.range(-1, 1) * .0006, y, z);
  }
  g.translate(0, .1, .012); return g;
}
const SKIN = ['#e9c4a6', '#d7a684', '#b07a58', '#8a5a3e', '#5f3b28', '#c59a7c'];
const HAIR = ['#2a1f18', '#4a3424', '#6e5236', '#1a1715', '#8b8378', '#3b2c22', '#a38a5f'];

// spec: { height, width, skin, hair, hairStyle, top, topCol, pants, boots, extras[], infected:{level,seed}, beard, gaunt, hunch }
export function buildCharacter(spec) {
  const rng = new RNG(spec.seed || 7), build = { height: spec.height || 1.78, width: spec.width || 1 }, P = restPose(build), w = build.width, sb = new SkinBuilder(), inf = spec.infected?.level || 0;
  const skin = col(spec.skin || SKIN[1]), skinD = skin.clone().multiplyScalar(.78), top = col(spec.topCol || '#5a5248'), topD = top.clone().multiplyScalar(.72), pants = col(spec.pants || '#3c3f44'), boots = col(spec.boots || '#2b2520'), hair = col(spec.hair || HAIR[0]);
  const rot = inf ? col('#3f8f78') : null, rotDark = col('#2a5446'), copper = col('#b07a3c'), sleeve = spec.sleeve ?? (spec.top === 'tee' ? .2 : .92);
  const noise = (x, y, z) => Math.sin(x * 13 + Math.sin(y * 9) * 2) * Math.sin(y * 11 + z * 7 + 1.3) * Math.sin(z * 12 + x * 5 + .7); const torn = (c, x, y, z) => { if (!inf) return c; const n = noise(x, y, z); if (n > .42 - inf * .1) return skin.clone().lerp(rot, .25 + inf * .15); if (n > .3 - inf * .1) return c.clone().multiplyScalar(.55); return c; };
  const yH = P.hips[1], yS = P.spine[1], yC = P.chest[1], yN = P.neck[1];
  // torso: hips -> waist -> ribcage -> chest -> shoulders -> neck base
  const chestR = spec.bulk || 1, belly = spec.belly || 0;
  const torso = loft([[yH - .12, .155 * w, .11], [yH - .04, .17 * w, .12], [yH + .06, .158 * w, .115, 0, .005, belly], [yS + .04, .145 * w * (1 + belly * .3), .11, 0, .01, belly * 1.5], [yS + .14, .155 * w * chestR, .118 * chestR, 0, .012, .15], [yC + .02, .172 * w * chestR, .125 * chestR, 0, .01, .25], [yC + .1, .178 * w * chestR, .118 * chestR, 0, 0, .2], [yN - .08, .15 * w, .1, 0, -.01], [yN - .045, .1 * w, .08, 0, -.012], [yN, .06, .056, 0, -.01]], 18, false, true);
  const tw = chain([B.hips, B.spine, B.chest, B.neck], [yH - .2, yS, yC, yN - .02], .06);
  sb.add(torso, (x, y, z) => { if (y > yN - .03) return spec.top === 'hood' ? top : skin; if (Math.abs(y - (yH - .02)) < .018) return col(spec.belt || '#2a2420'); const c = y < yH - .03 ? pants : (spec.vest && y > yH && Math.abs(x) < .14 * w ? col(spec.vest) : (Math.abs(x) < .012 && z > 0 && spec.top === 'jacket' ? topD : top)); return torn(c, x, y, z); }, (x, y, z) => { const r = tw(x, y, z); if (y > yC && Math.abs(x) > .13 * w) { const k = Math.min(1, (Math.abs(x) - .13 * w) / .05) * .5; return [...r.map(([b, v]) => [b, v * (1 - k)]), [x > 0 ? B.lUpper : B.rUpper, k]]; } return r; });
  for (const sd of [1, -1]) { const U = P[sd > 0 ? 'lUpper' : 'rUpper'], g = blob(.05, 2, 70, .02); moved(g, U[0] - sd * .018, U[1] - .005, -.008, 1.05 * (spec.arm || 1), 1, 1.05); sb.add(g, (x, y, z) => torn(top, x, y, z), [[sd > 0 ? B.lUpper : B.rUpper, .6], [B.chest, .4]]); }
  // arms
  for (const s of [1, -1]) {
    const U = P[s > 0 ? 'lUpper' : 'rUpper'], F = P[s > 0 ? 'lFore' : 'rFore'], H = P[s > 0 ? 'lHand' : 'rHand'], bu = s > 0 ? B.lUpper : B.rUpper, bf = s > 0 ? B.lFore : B.rFore, bh = s > 0 ? B.lHand : B.rHand, a = (spec.arm || 1);
    const ax = (y) => U[0] + (H[0] - U[0]) * ((U[1] - y) / (U[1] - H[1]));
    const arm = loft([[U[1] + .045, .05 * a, .055, ax(U[1]) - s * .01], [U[1] - .02, .056 * a, .058, ax(U[1] - .02)], [U[1] - .1, .052 * a, .056, ax(U[1] - .1), .005], [F[1] + .06, .042 * a, .045, ax(F[1] + .06)], [F[1], .04 * a, .042, ax(F[1])], [F[1] - .06, .044 * a, .046, ax(F[1] - .06), .004], [H[1] + .07, .033 * a, .03, ax(H[1] + .07)], [H[1] + .015, .027, .022, ax(H[1] + .015)]], 12, true, true);
    sb.add(arm, (x, y, z) => torn(y > F[1] + (1 - sleeve) * (U[1] - F[1]) * 1.2 || sleeve > .8 && y > H[1] + .05 ? (y > H[1] + .07 && sleeve > .8 && y < H[1] + .1 ? topD : top) : skin, x, y, z), chain([bu, bf, bh], [U[1] + .1, F[1], H[1] + .02], .05));
    addHand(sb, H, s, bh, skin, spec.gloves ? col(spec.gloves) : null, .55);
  }
  // legs and boots
  for (const s of [1, -1]) {
    const T = P[s > 0 ? 'lThigh' : 'rThigh'], S = P[s > 0 ? 'lShin' : 'rShin'], Fo = P[s > 0 ? 'lFoot' : 'rFoot'], bt = s > 0 ? B.lThigh : B.rThigh, bs = s > 0 ? B.lShin : B.rShin, bfo = s > 0 ? B.lFoot : B.rFoot, L = spec.leg || 1;
    const leg = loft([[T[1] + .03, .085 * L, .09, T[0] * .9], [T[1] - .08, .082 * L, .085, T[0], .008], [T[1] - .25, .066 * L, .07, T[0] + s * .002, .005], [S[1] + .04, .056 * L, .058, S[0]], [S[1] - .02, .054 * L, .056, S[0], .006], [S[1] - .12, .055 * L, .06, S[0], -.006], [Fo[1] + .14, .045, .047, Fo[0]], [Fo[1] + .02, .042, .045, Fo[0]]], 12, false, true);
    const bootTop = spec.bootH ?? .26; sb.add(leg, (x, y, z) => torn(y < Fo[1] + bootTop ? (y > Fo[1] + bootTop - .025 ? boots.clone().multiplyScalar(.7) : boots) : (Math.abs(y - (S[1] + .01)) < .03 && spec.kneepads ? col(spec.kneepads) : pants), x, y, z), chain([bt, bs, bfo], [T[1] + .1, S[1], Fo[1] + .05], .055));
    const foot = loft([[0, .042, .05, 0, .02], [.05, .046, .07, 0, .03], [.09, .044, .085, 0, .045], [.11, .036, .07, 0, .05]], 12, true, true); foot.rotateX(0); moved(foot, Fo[0], Fo[1] - .085, .03); sb.add(foot, boots, bfo);
  }
  // neck and head
  const neck = loft([[yN - .04, .065, .062, 0, -.008], [yN + .04, .056, .056, 0, -.004], [P.head[1] + .04, .055, .058, 0, .002]], 12, false, false); sb.add(neck, inf > 1 ? skin.clone().lerp(rot, .3) : skin, chain([B.neck, B.head], [yN - .05, P.head[1] + .01], .03));
  const hy = P.head[1], hg = headGeometry({ jaw: spec.jaw, nose: spec.nose, gaunt: spec.gaunt || inf > 0 }, spec.seed || 3); { const hs = (spec.headScale || 1) * 1.07; hg.translate(0, -.1, 0); hg.scale(hs, hs, hs); hg.translate(0, hy + .1, 0); }
  const lip = skin.clone().lerp(col('#8a4a44'), .35), beard = spec.beard ? hair.clone().multiplyScalar(.9) : null;
  sb.add(hg, (x, y, z) => { const yy = y - hy - .1; if (inf > 1 && (Math.sin(x * 90) * Math.sin(y * 70 + z * 40) > .3 - inf * .15)) return skin.clone().lerp(rotDark, .5); if (beard && z > .02 && yy < -.03 && yy > -.12) return beard; if (z > .08 && yy < -.045 && yy > -.06 && Math.abs(x) < .022) return lip; if (z > .06 && Math.abs(yy - .02) < .012 && Math.abs(Math.abs(x) - .03) < .014) return skinD; return skin; }, B.head);
  for (const s of [1, -1]) { const ear = blob(.028, 1, 9 + s, .05); moved(ear, s * .079, hy + .1, -.005, .35, 1, .7); sb.add(ear, skinD, B.head); if (!spec.blind) { const eye = blob(.0115, 1, 3, 0); moved(eye, s * .031, hy + .118, .088); sb.add(eye, inf > 1 ? col('#c9d8b0') : col('#efe9e0'), B.head); const ir = blob(.0062, 0, 4, 0); moved(ir, s * .031, hy + .119, .0985); sb.add(ir, inf > 1 ? col('#6a7a40') : col(spec.eyes || '#3b2a1e'), B.head); } }
  // hair
  if (spec.hairStyle !== 'bald' && !spec.helmet && spec.top !== 'hood') { const hgm = mergeVertices(new THREE.IcosahedronGeometry(1, 3)), p = hgm.attributes.position, long = spec.hairStyle === 'long', tied = spec.hairStyle === 'tied'; const r2 = new RNG(spec.seed || 5); for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const keep = z > .25 ? y > .55 - (Math.abs(x) > .75 ? .5 : 0) : y > (long ? -.95 : tied ? -.45 : -.3) - (z < -.3 ? .1 : 0); hgm.userData.k = hgm.userData.k || []; hgm.userData.k[i] = keep; const k = 1.07 + r2.range(0, .03); p.setXYZ(i, x * .083 * k, y * .122 * k * (long && z < 0 && y < 0 ? 1.45 : 1), z * .104 * k); } { const ix = hgm.index.array, kk = hgm.userData.k, nx = []; for (let q = 0; q < ix.length; q += 3) if (kk[ix[q]] && kk[ix[q + 1]] && kk[ix[q + 2]]) nx.push(ix[q], ix[q + 1], ix[q + 2]); hgm.setIndex(nx); } moved(hgm, 0, hy + .1, .006); sb.add(hgm, hair, B.head); if (tied) { const t = blob(.035, 1, 11, .2); moved(t, 0, hy + .12, -.12); sb.add(t, hair, B.head); } }
  if (spec.beard) { const bd = blob(.06, 2, 21, .08); moved(bd, 0, hy + .03, .06, 1.1, .7, .7); sb.add(bd, hair.clone().multiplyScalar(.9), B.head); }
  for (const e of spec.extras || []) EXTRAS[e]?.(sb, P, spec, rng);
  if (inf) infect(sb, P, spec, rng, inf);
  const geo = sb.build(); const bones = BONES.map((n) => new THREE.Bone()); bones.forEach((b, i) => { b.name = BONES[i]; const pp = PARENT[BONES[i]], r = P[BONES[i]]; if (pp) { const q = P[pp]; b.position.set(r[0] - q[0], r[1] - q[1], r[2] - q[2]); bones[B[pp]].add(b); } else b.position.set(...r); });
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), mesh = new THREE.SkinnedMesh(geo, mat), skel = new THREE.Skeleton(bones); mesh.add(bones[0]); mesh.bind(skel); mesh.frustumCulled = false;
  mesh.userData.rig = { bones: Object.fromEntries(BONES.map((n, i) => [n, bones[i]])), rest: Object.fromEntries(BONES.map((n, i) => [n, bones[i].quaternion.clone()])), height: build.height, hunch: spec.hunch || 0, infected: inf, phase: rng.next() * 10, twitch: spec.twitch || (inf ? .6 : 0) };
  return mesh;
}
function addHand(sb, H, s, bh, skin, glove, curl) {
  const c = glove || skin, x0 = H[0], y0 = H[1];
  const palm = loft([[y0 + .02, .028, .014], [y0 - .03, .036, .015], [y0 - .07, .038, .014]], 10, true, true); moved(palm, x0 + s * .003, 0, .005); sb.add(palm, c, bh);
  for (let f = 0; f < 4; f++) { const fx = x0 + s * (-.022 + f * .0145) * -1 + s * .002, L = [.042, .048, .045, .036][f]; const fg = loft([[0, .0085, .009], [-L * .5, .008, .0085], [-L, .007, .0075]], 8, true, true); fg.rotateX(curl); moved(fg, fx, y0 - .068, .01); sb.add(fg, c, bh); }
  const th = loft([[0, .01, .011], [-.035, .009, .0095]], 8, true, true); th.rotateZ(s * .7); th.rotateX(.4); moved(th, x0 - s * .028, y0 - .02, .015); sb.add(th, c, bh);
}
// Clothing and gear add-ons, each tied to the bone that carries it.
const EXTRAS = {
  backpack(sb, P, spec) { const g = loft([[0, .14, .07], [.1, .155, .085], [.3, .15, .085], [.38, .12, .06]], 14); moved(g, 0, P.spine[1] - .05, -.2); sb.add(g, col(spec.packCol || '#4a4a3c'), B.chest); for (const s of [1, -1]) { const st = loft([[0, .018, .012], [.3, .018, .012]], 6); st.rotateZ(s * .15); moved(st, s * .1, P.spine[1], .1); sb.add(st, col('#2a2622'), B.chest); } },
  satchel(sb, P) { const g = blob(.09, 1, 31, .05); moved(g, .2, P.hips[1] - .02, .02, .6, .8, 1.3); sb.add(g, col('#5a4632'), B.hips); },
  hood(sb, P, spec) { const g = mergeVertices(new THREE.IcosahedronGeometry(1, 2)); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); const open = z > .35 && y < .5 && y > -.6; p.setXYZ(i, p.getX(i) * .11, y * .14, (open ? .35 : z) * .125); } moved(g, 0, P.head[1] + .1, -.01); sb.add(g, col(spec.topCol), B.head); },
  helmet(sb, P, spec) { const g = blob(.112, 2, 41, .01); const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < -.01) p.setY(i, -.01); moved(g, 0, P.head[1] + .15, -.005, 1, .9, 1.08); sb.add(g, col(spec.helmet || '#4a4a40'), B.head); },
  mask(sb, P) { const g = blob(.05, 1, 51, .05); moved(g, 0, P.head[1] + .06, .085, 1.3, .9, .6); sb.add(g, col('#2c2e2a'), B.head); for (const s of [1, -1]) { const f = loft([[0, .022, .022], [.03, .022, .022]], 8); f.rotateX(1.3); moved(f, s * .04, P.head[1] + .04, .11); sb.add(f, col('#1d1f1c'), B.head); } },
  bandana(sb, P, spec) { const g = loft([[0, .085, .1], [.06, .082, .1]], 14); moved(g, 0, P.head[1] + .04, .012); sb.add(g, col(spec.bandana || '#7a2e28'), B.head); },
  plates(sb, P) { const g = loft([[0, .19, .14, 0, .01], [.28, .2, .14, 0, .015]], 10); moved(g, 0, P.spine[1] - .02, 0); sb.add(g, col('#5c5a4a'), B.chest); },
  vestTac(sb, P, spec) { const g = loft([[0, .18, .135], [.32, .19, .13]], 14); moved(g, 0, P.hips[1] + .08, .002); sb.add(g, col(spec.vestCol || '#3b4436'), B.spine); for (let k = 0; k < 3; k++) { const pk = blob(.03, 0, 61 + k, .05); moved(pk, -.08 + k * .08, P.spine[1] + .05, .14, 1, 1.2, .6); sb.add(pk, col(spec.vestCol || '#3b4436').multiplyScalar(.8), B.spine); } },
  scarf(sb, P, spec) { const g = loft([[0, .085, .075], [.06, .08, .07]], 12); moved(g, 0, P.neck[1] - .05, -.005); sb.add(g, col(spec.scarf || '#8a6a3a'), B.neck); },
  lantern(sb, P) { const g = loft([[0, .03, .03], [.08, .035, .035], [.1, .02, .02]], 8); moved(g, -.22, P.hips[1] - .1, .05); sb.add(g, col('#e0a050'), B.hips); },
  armband(sb, P) { const g = loft([[0, .062, .063], [.05, .062, .063]], 10); moved(g, .2, P.lUpper[1] - .12, -.01); sb.add(g, col('#c8c8c0'), B.lUpper); },
  coatTail(sb, P, spec) { const g = loft([[P.hips[1] - .02, .175, .13], [P.hips[1] - .25, .19, .15], [P.hips[1] - .38, .2, .16]], 16, false, false); sb.add(g, col(spec.topCol).multiplyScalar(.92), chain([B.hips, B.hips], [2, 0])); },
  signShield(sb, P) { const g = new THREE.CylinderGeometry(.42, .42, .03, 8); g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 8); moved(g, .32, P.lFore[1] - .1, .12); sb.add(g, (x, y) => (Math.abs(y - (P.lFore[1] - .1)) < .08 ? col('#efe6d0') : col('#b33a2a')), B.lFore); },
};
// Copper-green growth: lichen plates and nodules that follow the body. Severity 1..3.
function infect(sb, P, spec, rng, lvl) {
  const green = ['#3f8f78', '#5aa88a', '#2e6b58', '#6fbf9c'], copp = ['#a8743a', '#8a5a2a', '#c48a48'];
  const spots = [['head', [0, P.head[1] + .14, .02], .08], ['chest', [.1, P.chest[1] + .1, -.06], .1], ['chest', [-.12, P.chest[1] + .05, .08], .07], ['lUpper', [.2, P.lUpper[1] - .08, 0], .06], ['rFore', [-.2, P.rFore[1] - .05, .02], .05], ['spine', [0, P.spine[1], -.12], .09], ['neck', [.04, P.neck[1] + .02, -.04], .06], ['lThigh', [.1, P.lThigh[1] - .15, .06], .06]];
  const n = Math.min(spots.length, 2 + lvl * 2);
  for (let k = 0; k < n; k++) { const [b, [x, y, z], r] = spots[k]; for (let j = 0; j < 2 + lvl; j++) { const g = blob(r * rng.range(.45, .85), 1, rng.int(1, 1e6), .35); moved(g, x + rng.range(-r, r) * .8, y + rng.range(-r, r) * .8, z + rng.range(-r, r) * .5, 1, rng.range(.6, 1.2), 1); sb.add(g, col(rng.pick(j % 3 ? green : copp)), B[b]); } }
  if (spec.headGrowth) { // echoer: the skull is split by a ring of copper plates that ring like bells
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, g = new THREE.ConeGeometry(.045, .2, 5); g.rotateX(Math.PI / 2 - .5); g.rotateY(a); moved(g, Math.sin(a) * .07, P.head[1] + .16 + Math.cos(a * 2) * .02, Math.cos(a) * .07 + .02); sb.add(g, (x, y, z) => hexMix(copp[k % 3], green[k % 4], (y - P.head[1] - .1) * 4), B.head); }
    const core = blob(.075, 2, 99, .15); moved(core, 0, P.head[1] + .12, .03); sb.add(core, col('#2e6b58'), B.head); }
  if (spec.sacs) for (let k = 0; k < 6; k++) { const g = blob(rng.range(.09, .15), 2, 200 + k, .18); moved(g, rng.range(-.18, .18), P.chest[1] + rng.range(-.15, .15), -.2 - rng.range(0, .1)); sb.add(g, col(rng.pick(['#7a8a4a', '#9aa060', '#5a7a4a', '#b0a070'])), B.chest); }
  if (spec.bloat) { const g = blob(.24, 2, 300, .12); moved(g, 0, P.spine[1], .05, 1, 1.1, .9); sb.add(g, (x, y, z) => hexMix('#8a9a5a', '#c0a870', Math.sin(x * 40 + y * 30) * .5 + .5), B.spine); }
}

// ---------------- archetype specs ----------------
const FAC_LOOK = {
  tollmen: (r) => ({ topCol: r.pick(['#6a5a2a', '#5a5030', '#7a6420']), top: 'jacket', vest: '#c8a32a', pants: '#3a3a34', helmet: r.chance(.6) ? '#c8a32a' : null, extras: ['helmet', 'plates'], bulk: 1.12, width: 1.08 }),
  candlers: (r) => ({ topCol: r.pick(['#4a3a3a', '#3a3030', '#503a30']), top: 'hood', pants: '#2e2a28', extras: ['hood', 'scarf', 'lantern', 'coatTail'], scarf: '#a8642a', gaunt: true, width: .94 }),
  ledger: (r) => ({ topCol: r.pick(['#2e3c52', '#34445a', '#2a3648']), top: 'jacket', pants: '#2a2e36', extras: ['vestTac', 'armband', r.chance(.5) ? 'mask' : 'bandana'], vestCol: '#3a4038', bandana: '#3a4a6a' }),
  rival: (r) => ({ topCol: r.pick(['#5a4a3a', '#3a4a5a', '#4a5a3a', '#5a3a4a', '#6a5a4a']), top: 'jacket', pants: r.pick(['#3c3f44', '#4a4035', '#2e3a44']), extras: ['backpack', r.chance(.4) ? 'bandana' : 'scarf'] }),
};
export function npcSpec(kind, fac, variant = 0, id = 1) {
  const r = new RNG(id * 977 + variant), base = { seed: id * 31 + 7, skin: r.pick(SKIN), hair: r.pick(HAIR), hairStyle: r.pick(['short', 'short', 'long', 'tied', 'bald']), height: r.range(1.66, 1.88), beard: r.chance(.3), jaw: r.range(.85, 1.15), nose: r.range(.8, 1.2), boots: '#2b2520' };
  if (fac === 'bloom' || kind === 'twin' || kind === 'carillon' || kind === 'rookery') {
    const civ = { ...base, topCol: r.pick(['#6a5a4a', '#4a5a6a', '#7a6a5a', '#5a4a5a', '#8a7a6a', '#3a4a3a']), top: r.pick(['jacket', 'tee', 'tee']), pants: r.pick(['#3c4a5a', '#4a4035', '#3a3a3a']), skin: hexMix(r.pick(SKIN), '#b8c0a8', .35).getStyle(), beard: false };
    const S = {
      sprinter: { ...civ, infected: { level: 1 }, twitch: .8 }, prowler: { ...civ, infected: { level: 2 }, width: .9, hunch: .45, gaunt: true, arm: .9 },
      echoer: { ...civ, infected: { level: 3 }, headGrowth: true, blind: true, hairStyle: 'bald', hunch: .2 }, sporeback: { ...civ, infected: { level: 3 }, sacs: true, bulk: 1.45, width: 1.35, height: 1.95, arm: 1.5, leg: 1.4, hunch: .35, hairStyle: 'bald', blind: true },
      howler: { ...civ, infected: { level: 2 }, height: 1.98, width: .86, gaunt: true, headScale: .95 }, burster: { ...civ, infected: { level: 2 }, bloat: true, width: 1.15, top: 'tee' },
      carillon: { ...civ, infected: { level: 3 }, headGrowth: true, blind: true, hairStyle: 'bald', height: 2.55, bulk: 1.5, width: 1.4, arm: 1.6, leg: 1.5, hunch: .3, sacs: true },
      rookery: { ...civ, infected: { level: 3 }, sacs: true, bloat: true, height: 2.8, bulk: 1.8, width: 1.7, arm: 1.9, leg: 1.8, hunch: .5, hairStyle: 'bald', blind: true },
      twin: { ...civ, skin: '#d8dcd0', infected: { level: 2 }, height: 1.98, width: .9, gaunt: true, hunch: .25, topCol: variant ? '#c8c4b8' : '#a8a498', hairStyle: 'long', hair: '#d0d0c8' },
    };
    return S[kind] || S.sprinter;
  }
  const look = (FAC_LOOK[fac] || FAC_LOOK.rival)(r), s = { ...base, ...look };
  if (kind === 'toll_brute' || kind === 'tollkeeper') { s.extras = [...s.extras, 'signShield']; s.bulk = 1.3; s.width = 1.18; s.height = kind === 'tollkeeper' ? 2.05 : 1.9; }
  return s;
}
const FEMALE = new Set(['Wren', 'Ines', 'Ada', 'Juno', 'Odile', 'Pim']); const fem = (c) => FEMALE.has(String(c.name).split(' ')[0]);
export function companionSpec(c, id) { const r = new RNG(id); return { female: fem(c), seed: id * 13, skin: col(c.skin).getStyle(), hair: r.pick(HAIR), hairStyle: r.pick(['short', 'tied', 'long']), topCol: col(c.coat).getStyle(), top: 'jacket', pants: '#3a3c3a', extras: ['backpack', 'scarf'], scarf: col(c.hue).getStyle(), height: r.range(1.68, 1.84) }; }
export function playerSpec(ch, tint, id = 1) { return { female: fem(ch), seed: id * 7 + 1, skin: col(ch.skin).getStyle(), hair: HAIR[id % HAIR.length], hairStyle: ['short', 'tied', 'long', 'short'][id % 4], topCol: col(tint || ch.coat).getStyle(), top: 'jacket', pants: '#34373c', extras: ['backpack', 'scarf', 'satchel'], scarf: col(ch.hue).getStyle(), beard: id % 3 === 0 }; }

// ---------------- procedural animation ----------------
const E = new THREE.Euler(), Qt = new THREE.Quaternion();
function setRot(rig, name, x = 0, y = 0, z = 0) { const b = rig.bones[name]; E.set(x, y, z); Qt.setFromEuler(E); b.quaternion.copy(rig.rest[name]).multiply(Qt); }
// anim: idle walk run stalk look search windup strike stun dead aim crouch howl down work
export function animate(mesh, anim, spd, dt, t) {
  const rig = mesh.userData.rig; rig.phase += dt * Math.max(1.2, spd * 2.6); const ph = rig.phase, s = Math.sin(ph), c = Math.cos(ph), tw = rig.twitch ? Math.sin(t * 23 + ph) * Math.sin(t * 7.3) * rig.twitch * .12 : 0, hunch = rig.hunch, br = Math.sin(t * 1.7 + ph * .1) * .02;
  let lean = hunch * .5, sw = 0, armS = 0, kneeB = 0, armUp = 0, armFwd = 0, spineX = hunch * .6 + br, headX = -hunch * .5, crouch = 0, rootDrop = 0, headY = 0, headZ = tw;
  const moving = anim === 'walk' || anim === 'run' || anim === 'stalk' || anim === 'search' || (spd > .4 && anim !== 'dead' && anim !== 'down' && anim !== 'stun');
  if (moving) { const run = anim === 'run' || spd > 2.6, k = run ? 1 : Math.min(1, spd / 1.4 + .3); sw = (run ? .85 : .5) * k; armS = (run ? .9 : .4) * k; kneeB = run ? 1.1 : .6; lean += run ? .22 : .05; rootDrop = Math.abs(s) * (run ? .06 : .03); }
  if (anim === 'stalk' || anim === 'crouch') { crouch = .55; lean += .35; }
  if (anim === 'look' || anim === 'search') headY = Math.sin(t * 1.3 + ph) * .7;
  if (anim === 'windup') { armUp = 2.2; armFwd = .3; lean -= .15; } if (anim === 'strike') { armUp = .9; armFwd = 1.4; lean += .35; }
  if (anim === 'aim') { armFwd = 1.45; armUp = 0; } if (anim === 'howl') { headX = -.9; spineX = -.25; armUp = .6; } if (anim === 'stun') { headZ += Math.sin(t * 9) * .3; spineX += .3; armS = .3; sw = .1; }
  if (anim === 'work') { crouch = .7; armFwd = 1.1; lean += .5; }
  const B2 = rig.bones, h = rig.height;
  if (anim === 'dead' || anim === 'down') { // lie down / slump
    const k = anim === 'dead' ? 1 : .5; mesh.userData.fall = Math.min(1, (mesh.userData.fall || 0) + dt * 2.5); const f = mesh.userData.fall;
    setRot(rig, 'hips', -f * 1.45 * k, 0, 0); B2.hips.position.y = rig.rest.hipsY ?? (rig.rest.hipsY = B2.hips.position.y); B2.hips.position.y = rig.rest.hipsY * (1 - f * (anim === 'dead' ? .82 : .45)); setRot(rig, 'spine', .1, 0, 0); setRot(rig, 'chest', .1); setRot(rig, 'head', .2, .4 * k, 0); for (const sd of ['l', 'r']) { setRot(rig, sd + 'Upper', -f * .6, 0, (sd === 'l' ? 1 : -1) * .4); setRot(rig, sd + 'Fore', -.4); setRot(rig, sd + 'Thigh', anim === 'down' ? -1.4 * f : .2, 0, 0); setRot(rig, sd + 'Shin', anim === 'down' ? 1.3 * f : .3); } return; }
  mesh.userData.fall = 0; if (rig.rest.hipsY !== undefined) B2.hips.position.y = rig.rest.hipsY * (1 - crouch * .28) - rootDrop; else { rig.rest.hipsY = B2.hips.position.y; }
  setRot(rig, 'hips', 0, s * sw * .12, Math.sin(ph) * .03 * sw); setRot(rig, 'spine', spineX * .5 + lean * .4, -s * sw * .1, 0); setRot(rig, 'chest', spineX * .5 + lean * .4, -s * sw * .12, 0); setRot(rig, 'neck', headX * .4 - lean * .3, headY * .4, headZ * .5); setRot(rig, 'head', headX * .6 - lean * .3 + tw * .3, headY * .6, headZ);
  for (const [sd, sg] of [['l', 1], ['r', -1]]) {
    const leg = s * sg, kn = Math.max(0, -Math.sin(ph + (sg > 0 ? 0 : Math.PI) - .6)) * kneeB;
    setRot(rig, sd + 'Thigh', -leg * sw - crouch * 1.1 - lean * .2, 0, sg * .03); setRot(rig, sd + 'Shin', kn + crouch * 1.6 + .05, 0, 0); setRot(rig, sd + 'Foot', -crouch * .5 + (moving ? Math.max(0, leg) * .25 : 0));
    const swing = moving ? leg * armS : Math.sin(t * .9 + sg) * .03; const up = sd === 'r' || anim === 'windup' || anim === 'strike' || anim === 'howl' ? armUp : armUp * .7, fwd = sd === 'r' || anim !== 'aim' ? armFwd : armFwd * .9;
    setRot(rig, sd + 'Upper', swing * 1 - fwd - up * .4 + tw * sg, 0, sg * (.08 + up * .35 + hunch * .1)); setRot(rig, sd + 'Fore', -(.25 + (moving ? Math.max(0, swing) * .4 + armS * .5 : .05) + (anim === 'aim' ? .4 : 0) + (anim === 'windup' ? .8 : 0)), 0, 0); setRot(rig, sd + 'Hand', 0, 0, 0);
  }
  void h;
}

// ---------------- first-person hands with finger curl ----------------
export function buildVRHand(side, skinHex = '#c59a7c', glove = '#3a352e') {
  const s = side === 'left' ? 1 : -1, g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ vertexColors: true }), skin = col(skinHex), gl = col(glove);
  const paint = (geo, c) => { const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); geo.computeVertexNormals(); return geo; };
  const palm = loft([[0, .04, .016], [.05, .043, .018], [.09, .041, .016]], 12, true, true); palm.rotateX(-Math.PI / 2); const wrist = loft([[-.07, .03, .026], [0, .035, .02]], 12, true, false); wrist.rotateX(-Math.PI / 2);
  g.add(new THREE.Mesh(paint(palm, gl), mat), new THREE.Mesh(paint(wrist, skin), mat)); const fingers = [];
  for (let f = 0; f < 4; f++) { const root = new THREE.Group(); root.position.set((-.028 + f * .0185) * s, 0, -.09); g.add(root); let parent = root; const segs = []; const L = [.026, .029, .027, .022][f]; for (let k = 0; k < 3; k++) { const j = new THREE.Group(); if (k) j.position.z = -L * (1 - k * .12); parent.add(j); const geo = loft([[0, .0095 - k * .001, .0085 - k * .001], [L * (1 - k * .15), .0085 - k * .001, .0078 - k * .001]], 8, true, true); geo.rotateX(-Math.PI / 2); j.add(new THREE.Mesh(paint(geo, k === 2 ? skin : gl), mat)); segs.push(j); parent = j; } fingers.push(segs); }
  const th = new THREE.Group(); th.position.set(.04 * s, 0, -.03); th.rotation.y = s * .8; g.add(th); const tg = loft([[0, .011, .01], [.04, .0095, .009]], 8, true, true); tg.rotateX(-Math.PI / 2); th.add(new THREE.Mesh(paint(tg, gl), mat)); const tj = new THREE.Group(); tj.position.z = -.04; th.add(tj); const tg2 = loft([[0, .009, .0085], [.028, .008, .0075]], 8, true, true); tg2.rotateX(-Math.PI / 2); tj.add(new THREE.Mesh(paint(tg2, skin), mat));
  g.userData.setGrip = (grip, trig, point = false) => { fingers.forEach((segs, f) => { const k = f === 0 ? (point ? 0 : trig) : grip; segs.forEach((j, i) => { j.rotation.x = -k * [1.1, 1.25, .9][i]; }); }); th.rotation.x = -grip * .5; tj.rotation.x = -grip * .6; };
  g.userData.setGrip(.15, .1); g.rotation.x = -.35; const wrap = new THREE.Group(); wrap.add(g); wrap.userData.setGrip = g.userData.setGrip; return wrap;
}

// ---------------- static props, equipment, pickups ----------------
function parts(list) { // [geometry, color] -> merged non-skinned geometry with vertex colours
  const geos = list.map(([geo, c]) => { if (!geo.index) toIndexed(geo); geo.computeVertexNormals(); const n = geo.attributes.position.count, a = new Float32Array(n * 3), k = col(c); for (let i = 0; i < n; i++) { a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(name)) geo.deleteAttribute(name); return geo; });
  return mergeIndexed(geos);
}
const bx = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => moved(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, 1, 1, 1, ry);
const cy = (r, h, x = 0, y = 0, z = 0, seg = 10, r2 = r) => moved(new THREE.CylinderGeometry(r2, r, h, seg), x, y + h / 2, z);
export function propGeometry(type, def) {
  const w = def.w, d = def.d, h = def.h, r = new RNG(type.length * 13);
  const wood = '#6b4e34', dk = '#3f3328', metal = '#6c7072', cloth = r.pick(['#5a4f44', '#4c5560', '#6a5240']);
  const L = {
    couch: [[bx(w, .42, d), cloth], [bx(w, .45, .2, 0, .42, -d / 2 + .1), cloth], [bx(.18, .25, d, -w / 2 + .09, .42), cloth], [bx(.18, .25, d, w / 2 - .09, .42), cloth]],
    bed: [[bx(w, .3, d), wood], [bx(w - .06, .18, d - .06, 0, .3), '#b8b0a0'], [bx(w, .7, .06, 0, 0, -d / 2 + .03), wood], [bx(w * .4, .1, .3, 0, .48, -d / 2 + .25), '#d8d0c0']], bed2: [[bx(w, .35, d), metal], [bx(w - .05, .15, d - .05, 0, .35), '#c8c4b8']],
    table: [[bx(w, .05, d, 0, h - .05), wood], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [bx(.06, h - .05, .06, a * (w / 2 - .06), 0, b * (d / 2 - .06)), dk])],
    desk: [[bx(w, .05, d, 0, h - .05), wood], [bx(.4, h - .05, d - .04, w / 2 - .22), dk], [bx(.06, h - .05, d - .04, -w / 2 + .05), dk], [bx(.36, .02, .01, w / 2 - .22, h - .25, d / 2 - .015), '#a08a60']],
    chair: [[bx(w, .05, d, 0, .45), wood], [bx(w, .45, .05, 0, .45, -d / 2 + .03), wood], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [bx(.04, .45, .04, a * (w / 2 - .04), 0, b * (d / 2 - .04)), dk])],
    dresser: [[bx(w, h, d), wood], [bx(w - .1, .02, .02, 0, h * .3, d / 2), dk], [bx(w - .1, .02, .02, 0, h * .65, d / 2), dk]], cabinet: [[bx(w, h, d), '#7a6a52'], [bx(.02, h - .2, .02, 0, .1, d / 2), dk]],
    fridge: [[bx(w, h, d), '#c8c6bc'], [bx(.04, .5, .04, w / 2 - .1, 1, d / 2), '#888']], counter: [[bx(w, h - .04, d), '#8a7a62'], [bx(w + .02, .04, d + .02, 0, h - .04), '#bdb5a5']],
    shelf: [[bx(w, .04, d, 0, .1), metal], [bx(w, .04, d, 0, .7), metal], [bx(w, .04, d, 0, 1.3), metal], [bx(w, .04, d, 0, 1.95), metal], [bx(.04, h, .04, -w / 2, 0, -d / 2 + .02), metal], [bx(.04, h, .04, w / 2, 0, -d / 2 + .02), metal], [bx(.04, h, .04, -w / 2, 0, d / 2 - .02), metal], [bx(.04, h, .04, w / 2, 0, d / 2 - .02), metal], [bx(.3, .25, .3, -.4, .14), '#8a6a3a'], [bx(.25, .3, .25, .3, .74), '#5a6a4a'], [bx(.35, .2, .3, 0, 1.34), '#7a5a4a']],
    locker: [[bx(w, h, d), '#5a6a72'], [bx(.01, h - .1, .01, 0, .05, d / 2), '#3a4448']], medcab: [[bx(w, h * .5, d, 0, h * .5), '#d8d4ca'], [bx(.18, .04, .01, 0, h * .78, d / 2), '#b03a30'], [bx(.04, .18, .01, 0, h * .72, d / 2), '#b03a30']],
    toolbox: [[bx(w, h * .6, d), '#8a2e24'], [bx(w, .04, d, 0, h * .6), '#5a5a5a'], [bx(w * .8, h * .3, d * .3, 0, h * .65, -.1), metal]], crate: [[bx(w, h, d), '#7a5a38'], [bx(w + .02, .08, d + .02, 0, h * .2), '#5a4028'], [bx(w + .02, .08, d + .02, 0, h * .75), '#5a4028']],
    pallet: [[bx(w, .14, d), '#8a7050'], [bx(w * .9, h - .14, d * .9, 0, .14), '#5c6a50']], barrel: [[cy(.3, h, 0, 0, 0, 12), '#3a5a6a'], [cy(.31, .04, 0, h * .3, 0, 12), '#2a3a44'], [cy(.31, .04, 0, h * .7, 0, 12), '#2a3a44']],
    container: [[bx(w, h, d), r.pick(['#7a3a2a', '#2a5a6a', '#5a6a3a'])], [bx(w + .02, .08, d + .02, 0, h - .08), '#333']],
    car: [[bx(1.45, .55, 2.95, 0, .3, .75), '#5a6470'], [bx(1.3, .5, 1.5, 0, .85, .55), '#4a525c'], [bx(1.22, .4, 1.4, 0, .9, .55), '#2a3238'], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [cy(.3, .2, a * .7, 0, .75 + b * 1.0, 10), '#1a1a1a'].map((q, i) => (i === 0 ? q.rotateZ(Math.PI / 2).translate(0, .3, 0) : q)))], carBody: [[bx(.01, .01, .01), '#000']],
    tree: [[cy(.16, 3, 0, 0, 0, 7, .1), '#4a3a2a'], [moved(blob(1.3, 1, 11, .25), 0, 3.6, 0), '#3e5a32'], [moved(blob(1, 1, 12, .25), .5, 4.6, .2), '#4a6a3a'], [moved(blob(.8, 1, 13, .3), -.4, 5.2, -.3), '#36502c']],
    bush: [[moved(blob(.6, 1, 21, .3), 0, .45, 0, 1, .8, 1), '#3e5a34'], [moved(blob(.4, 1, 22, .3), .3, .7, .1), '#4c6a3c']], log: [[cy(.24, 1.45, 0, 0, 0, 8).rotateZ(Math.PI / 2).translate(0, .24, 0), '#5a4430']], rock: [[moved(blob(.65, 1, 31, .3), 0, .4, 0, 1, .7, 1), '#7a7870']],
    machine: [[bx(w, h * .7, d), '#5a6a5a'], [bx(w * .6, h * .3, d * .6, 0, h * .7), '#4a5a4a'], [cy(.15, .4, w / 3, h * .7, 0), '#777']], tank: [[cy(.68, h, 0, 0, 0, 14), '#8a8a80'], [cy(.7, .05, 0, h * .5, 0, 14), '#5a5a50']],
    console: [[bx(w, h, d), '#4a5458'], [bx(w * .8, .3, .02, 0, h * .55, d / 2), '#1a3a3a']], labtable: [[bx(w, h - .04, d), '#d0ccc0'], [bx(w, .04, d, 0, h - .04), '#2a2a2a'], [cy(.05, .2, -.3, h, 0), '#9ab8b0'], [cy(.04, .15, .2, h, .1), '#b0a080']],
    rubble: [[moved(blob(.6, 1, 41, .4), 0, .35, 0, 1.1, .6, 1), '#7a746a'], [bx(.8, .1, .2, .2, .4, .1, .5), '#5a4a3a'], [moved(blob(.35, 0, 42, .4), -.4, .2, .3), '#6a645a']],
    growth: [[moved(blob(.6, 2, 51, .35), 0, .5, 0, 1, 1.1, 1), '#2e6b58'], [moved(blob(.4, 1, 52, .4), .3, 1.1, .2), '#5aa88a'], [moved(blob(.3, 1, 53, .4), -.3, .9, -.2), '#a8743a'], [moved(blob(.25, 1, 54, .4), .1, 1.4, -.1), '#3f8f78']],
    tumor: [[moved(blob(.5, 2, 61, .3), 0, .35, 0, 1.2, .7, 1.2), '#3f6a52'], [moved(blob(.25, 1, 62, .3), .3, .6, 0), '#8aa860']], pillar: [[bx(w, h, d), '#7a7468']],
    bleacher: [[bx(w, .2, d, 0, 0, d / 4), '#6a5a42'], [bx(w, .45, d / 2, 0, 0, -d / 4), '#6a5a42']], bench: [[bx(w, .06, d, 0, .4), wood], [bx(.06, .4, d, -w / 2 + .1), dk], [bx(.06, .4, d, w / 2 - .1), dk]], lamp: [[cy(.05, h, 0, 0, 0, 6), '#3a3a3a']],
    ladder: [[bx(.05, h, .05, -.25), '#7a7a70'], [bx(.05, h, .05, .25), '#7a7a70'], ...Array.from({ length: 10 }, (_, k) => [bx(.5, .04, .04, 0, .2 + k * .3), '#8a8a80'])], sign: [[bx(.08, h, .08), '#5a5a5a'], [bx(w, .7, .04, 0, h - .75, .06), '#2a5a3a']], generator: [[bx(w, h * .8, d), '#a8742a'], [cy(.12, .2, .3, h * .8, 0), '#444'], [bx(w * .3, .1, .04, -.2, h * .5, d / 2), '#222']],
    workbench: [[bx(w, .08, d, 0, .87), '#7a5a38'], [bx(w, .8, d * .9, 0, 0), '#4a3a28'], [bx(.3, .15, .2, -.4, .95), '#8a2e24'], [bx(.5, .5, .04, .2, .95, -d / 2 + .05), '#5a4a38']], upgrader: [[bx(w, .9, d), '#4a5052'], [bx(w, .08, d, 0, .9), '#6a6e70'], [cy(.12, .25, -.4, .98, 0), '#777'], [bx(.3, .3, .3, .35, .98), '#3a4448']],
    board: [[bx(w, h, .06, 0, .3), '#6a5236']], switchbox: [[bx(w, .6, d, 0, .9), '#5a6a5a']], swing: [[bx(.08, 2, .08, -.7), '#5a5a5a'], [bx(.08, 2, .08, .7), '#5a5a5a'], [bx(1.5, .08, .08, 0, 2), '#5a5a5a'], [bx(.5, .04, .2, 0, .5), '#6a4a2a']], pump: [[cy(.3, h, 0, 0, 0, 10), '#4a6a7a'], [bx(.8, .2, .2, 0, h * .7), '#3a5a6a']],
  };
  return parts(L[type] || [[bx(w, h, d), '#777']]);
}
export function lampGeometry() { const g = new THREE.SphereGeometry(.09, 8, 6); return g; }
// Equipment: each piece has its own silhouette. Grip at origin, barrel toward -z.
export function equipModel(id) {
  const M = {
    popper: [[bx(.035, .11, .05, 0, -.11, .01), '#3a3430'], [bx(.045, .06, .2, 0, -.01, -.06), '#5c5f58'], ...[0, 1, 2].map((k) => [cy(.026, .012, 0, 0, -.12 - k * .025, 10).rotateX(Math.PI / 2).translate(0, .02, 0), '#b07a3c']), [bx(.012, .02, .02, 0, .05, -.15), '#222']],
    ratchet: [[bx(.04, .11, .05, 0, -.11, .01), '#3a3430'], [bx(.05, .065, .24, 0, -.01, -.08), '#7a5a38'], [cy(.05, .05, 0, -.05, -.04, 12).rotateZ(Math.PI / 2), '#5a5a52']],
    longwire: [[bx(.04, .1, .05, 0, -.1, .02), '#3a3430'], [bx(.05, .06, .7, 0, -.01, -.25), '#4a5a4c'], [bx(.6, .02, .03, 0, .02, -.52), '#2a2a2a'], [cy(.03, .06, 0, .04, -.1, 10).rotateZ(Math.PI / 2), '#b07a3c'], [bx(.05, .07, .22, 0, -.02, .18), '#5a4630']],
    scatterbox: [[bx(.04, .1, .05, 0, -.1, .02), '#3a3430'], [bx(.08, .08, .38, 0, -.02, -.12), '#6a4a34'], [cy(.06, .08, 0, -.02, -.34, 12, .04).rotateX(Math.PI / 2).translate(0, .02, 0), '#8a8a80'], [bx(.05, .07, .2, 0, -.03, .18), '#4a3a2a']],
    bulwark: [[moved(new THREE.CylinderGeometry(.38, .38, .025, 8), 0, 0, -.05, 1, 1, 1, 0, Math.PI / 2, Math.PI / 8), '#c8a32a'], [bx(.4, .1, .03, 0, -.05, -.03), '#2a2a2a']],
    prybar: [[bx(.03, .03, .75, 0, -.015, -.3), '#5f6b70'], [bx(.03, .1, .03, 0, -.015, -.67), '#5f6b70'], [bx(.035, .035, .15, 0, -.02, .04), '#2a2522']],
    shears: [[bx(.03, .03, .2, 0, -.015, .02), '#3a5a3a'], [bx(.02, .015, .32, .012, -.008, -.24), '#9aa4a0'], [bx(.02, .015, .3, -.012, -.008, -.23), '#8a948f']],
    bandage: [[cy(.035, .07, 0, -.035, 0, 12).rotateZ(Math.PI / 2), '#ddd4c0']], tonic: [[cy(.03, .1, 0, -.05, 0, 10), '#6a8a3a'], [cy(.012, .03, 0, .05, 0, 8), '#3a2a1a']],
    chirper: [[bx(.06, .04, .08, 0, -.02, 0), '#5a7a8a'], [cy(.004, .1, .02, .02, 0, 5), '#222']], flash: [[cy(.04, .11, 0, -.05, 0, 10), '#d8d8c0'], [cy(.03, .02, 0, .06, 0, 10), '#888']], ember: [[cy(.04, .12, 0, -.06, 0, 10), '#8a3a1a'], [cy(.015, .05, 0, .06, 0, 6), '#d8c8a0']],
    snare: [[cy(.05, .04, 0, -.02, 0, 12), '#6a6a5a'], [cy(.02, .05, 0, .0, 0, 8), '#b07a3c']], beacon: [[cy(.04, .14, 0, -.07, 0, 10), '#3a5a5a'], [moved(blob(.03, 1, 7, 0), 0, .08, 0), '#7fd8c0']],
    bottle: [[cy(.035, .18, 0, -.09, 0, 10), '#4a6a3a'], [cy(.013, .08, 0, .09, 0, 8), '#4a6a3a']], brick: [[bx(.2, .065, .1, 0, -.03, 0), '#8a4b36']], can: [[cy(.035, .11, 0, -.055, 0, 10), '#9aa0a0']], pipe: [[cy(.022, .45, 0, -.225, 0, 8), '#6a6a64']], jar: [[cy(.06, .14, 0, -.07, 0, 12), '#8a7a5a'], [cy(.062, .02, 0, .07, 0, 12), '#555']],
    doc: [[bx(.21, .002, .28, 0, 0, 0), '#e8e0c8']], key: [[bx(.02, .005, .07, 0, 0, 0), '#b8a050'], [cy(.02, .006, 0, 0, .04, 8), '#b8a050']], case: [[bx(.4, .3, .14, 0, 0, 0), '#c8a32a'], [bx(.14, .04, .03, 0, .3, 0), '#333']],
  };
  return parts(M[id] || [[bx(.1, .1, .1), '#888']]);
}
const RES_LOOK = { fabric: [[bx(.22, .06, .16), '#c9b28a'], [bx(.2, .04, .14, 0, .06), '#a08a6a']], scrap: [[cy(.08, .03, 0, 0, 0, 7), '#a7adb0'], [bx(.18, .02, .04, .02, .03), '#8a9094']], medical: [[bx(.18, .1, .12), '#e8e4dc'], [bx(.1, .002, .03, 0, .1, 0), '#c03030'], [bx(.03, .002, .1, 0, .1, 0), '#c03030']], electronics: [[bx(.16, .015, .12), '#2a6a3a'], [bx(.04, .02, .04, .03, .015), '#222'], [bx(.03, .01, .02, -.04, .015), '#b07a3c']], materials: [[bx(.3, .03, .08), '#b98f5c'], [bx(.3, .03, .08, 0, .03, .02), '#a07a4a']], chemicals: [[cy(.05, .16, 0, 0, 0, 10), '#a6c95a'], [cy(.02, .03, 0, .16, 0, 6), '#333']], slugs: [[bx(.1, .06, .07), '#6a7a5a'], [bx(.1, .002, .07, 0, .06), '#b07a3c']], bolts: [[bx(.22, .04, .05), '#4a5a4c']], scatter: [[bx(.1, .07, .08), '#7a3a2a']], parts: [[moved(blob(.07, 1, 3, .2), 0, .06, 0), '#6a6a6a'], [cy(.02, .03, .05, .1, 0, 6), '#b07a3c']], insight: [[cy(.025, .12, 0, 0, 0, 8), '#7fd8c0'], [cy(.012, .03, 0, .12, 0, 6), '#555']], equip: [[bx(.45, .2, .3), '#4a5a4a'], [bx(.46, .03, .31, 0, .1), '#c8a32a']], bandage: null, tonic: null };
export function pickupModel(kind, sub) { if (kind === 'throw') return equipModel(sub); if (kind === 'doc' || kind === 'key' || kind === 'case') return equipModel(kind); if (RES_LOOK[kind]) return parts(RES_LOOK[kind]); return equipModel(kind); }
export { parts, bx, cy, blob };

// ---------------- actor entry points: realistic bodies when loaded, built-in bodies otherwise ----------------
import { humansReady, makeHuman, animateHuman, loadHumans } from './humans.js';
export { loadHumans, humansReady };
export function makeActor(spec) { return humansReady() ? makeHuman(spec) : buildCharacter(spec); }
export function animateActor(m, anim, spd, dt, t) { return m.userData.human ? animateHuman(m, anim, spd, dt, t) : animate(m, anim, spd, dt, t); }
export { setActorLight } from './humans.js';
// Mesh wrappers for hand-held items, pickups and thrown objects (the builders return geometry so
// the world view can instance them).
const ITEM_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
export function equipMesh(id) { const g = equipModel(id); return g.isBufferGeometry ? new THREE.Mesh(g, ITEM_MAT) : g; }
export function pickupMesh(kind, sub) { const g = pickupModel(kind, sub); return g.isBufferGeometry ? new THREE.Mesh(g, ITEM_MAT) : g; }
