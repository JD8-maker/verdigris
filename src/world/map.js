// Grid world: cells of C metres, floors of FH metres, thin walls on cell edges. No rendering here:
// the same code runs in the headset, in Node tests and on the multiplayer server.
import { PROPS } from './props.js';
export const C = 1.5, FH = 3;
export const W = { NONE: 0, SOLID: 1, WINDOW: 2, DOOR: 3, LOW: 4, ARCH: 5, BOARD: 6 };
export const DX = [1, 0, -1, 0], DZ = [0, 1, 0, -1];
const T = 0.07; // half wall thickness
export const LEAF = C - .36; // door width from hinge to edge

export class GameMap {
  constructor(id, w, d, levels, ground = 0) {
    Object.assign(this, { id, w, d, levels, ground });
    const n = (this.n = w * d * levels);
    for (const k of ['floor', 'indoor', 'stair', 'wn', 'ww', 'block', 'wm', 'xm', 'room']) this[k] = new Uint8Array(n);
    this.props = []; this.doors = []; this.windows = []; this.lights = []; this.zones = []; this.ladders = [];
    this.spawn = { x: 3, z: 3, l: ground, yaw: 0 }; this.extract = null; this.doorEdge = new Map();
  }
  i(l, x, z) { return (l * this.d + z) * this.w + x; }
  inB(x, z) { return x >= 0 && z >= 0 && x < this.w && z < this.d; }
  node(x, y, z) {
    const cx = Math.floor(x / C), cz = Math.floor(z / C);
    if (!this.inB(cx, cz)) return -1;
    let l = Math.max(0, Math.min(this.levels - 1, Math.floor((y + .9) / FH)));
    for (; l >= 0; l--) { const i = this.i(l, cx, cz); if (this.stair[i] || this.floor[i]) return i; }
    return -1;
  }
  pos(i) {
    const x = i % this.w, r = (i / this.w) | 0, z = r % this.d, l = (r / this.d) | 0;
    let y = l * FH; const s = this.stair[i]; if (s) y += ((((s - 1) & 3) + .5) / 4) * FH;
    return { x: (x + .5) * C, y, z: (z + .5) * C, l, cx: x, cz: z };
  }
  edgeRef(l, x, z, s) {
    if (s === 0) { x++; s = 2; } else if (s === 1) { z++; s = 3; }
    return [s === 2 ? 'ww' : 'wn', this.inB(x, z) ? this.i(l, x, z) : -1, x, z];
  }
  getEdge(l, x, z, s) { const [k, i] = this.edgeRef(l, x, z, s); return i < 0 || l < 0 || l >= this.levels ? W.SOLID : this[k][i]; }
  setEdge(l, x, z, s, t) { const [k, i] = this.edgeRef(l, x, z, s); if (i >= 0) this[k][i] = t; }

  // ---- construction helpers ----
  fill(l, x0, z0, x1, z1, mat, indoor = 0, wm = 0, xm = 0) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (this.inB(x, z)) {
      const i = this.i(l, x, z); this.floor[i] = mat; this.indoor[i] = indoor; if (wm) this.wm[i] = wm; if (xm) this.xm[i] = xm;
    }
  }
  walls(l, x0, z0, x1, z1, t = W.SOLID) {
    for (let x = x0; x <= x1; x++) { this.setEdge(l, x, z0, 3, t); this.setEdge(l, x, z1, 1, t); }
    for (let z = z0; z <= z1; z++) { this.setEdge(l, x0, z, 2, t); this.setEdge(l, x1, z, 0, t); }
  }
  stairs(l, x, z, dir) {
    const s1 = (dir + 1) & 3, s3 = (dir + 3) & 3;
    for (let k = 0; k < 4; k++) {
      const cx = x + DX[dir] * k, cz = z + DZ[dir] * k, i = this.i(l, cx, cz), u = this.i(l + 1, cx, cz);
      this.stair[i] = dir * 4 + k + 1; this.floor[i] = this.floor[i] || 1; this.floor[u] = 0; this.indoor[i] = 2;
      this.setEdge(l, cx, cz, s1, W.SOLID); this.setEdge(l, cx, cz, s3, W.SOLID);
      for (const s of [s1, s3]) if (this.getEdge(l + 1, cx, cz, s) === W.NONE) this.setEdge(l + 1, cx, cz, s, W.LOW);
      if (k) this.setEdge(l, cx, cz, (dir + 2) & 3, W.NONE);
      if (k < 3) this.setEdge(l + 1, cx, cz, dir, W.NONE);
    }
    this.setEdge(l, x + DX[dir] * 3, z + DZ[dir] * 3, dir, W.SOLID);
    this.setEdge(l, x, z, (dir + 2) & 3, W.NONE);
    if (this.getEdge(l + 1, x, z, (dir + 2) & 3) === W.NONE) this.setEdge(l + 1, x, z, (dir + 2) & 3, W.LOW);
    this.setEdge(l + 1, x + DX[dir] * 3, z + DZ[dir] * 3, dir, W.NONE);
  }
  door(l, x, z, s, locked = false) { this.setEdge(l, x, z, s, W.DOOR); const [k, i] = this.edgeRef(l, x, z, s); this.doorEdge.set(k + i, { locked }); }
  free(l, x, z) { const i = this.i(l, x, z); return this.inB(x, z) && this.floor[i] && !this.stair[i] && !this.block[i]; }
  hasOpening(l, x, z) { for (let s = 0; s < 4; s++) { const e = this.getEdge(l, x, z, s); if (e === W.DOOR || e === W.ARCH) return true; } return false; }
  nearStair(l, x, z) { for (let s = 0; s < 4; s++) { const nx = x + DX[s], nz = z + DZ[s]; if (!this.inB(nx, nz)) continue; if (this.stair[this.i(l, nx, nz)] || (l > 0 && this.stair[this.i(l - 1, nx, nz)])) return true; } return false; }
  // Would blocking this cell cut local routes? Checks neighbours stay connected in a 5x5 window.
  safeToBlock(l, x, z) {
    const open = []; for (let s = 0; s < 4; s++) if (this.passRaw(l, x, z, s)) open.push([x + DX[s], z + DZ[s]]);
    if (open.length < 2) return open.length === 1 || true;
    const seen = new Set([x + ',' + z]), q = [open[0]]; seen.add(open[0].join());
    while (q.length) { const [a, b] = q.pop(); for (let s = 0; s < 4; s++) { const p = [a + DX[s], b + DZ[s]]; if (Math.abs(p[0] - x) > 3 || Math.abs(p[1] - z) > 3 || seen.has(p.join()) || !this.passRaw(l, a, b, s)) continue; seen.add(p.join()); q.push(p); } }
    return open.every((p) => seen.has(p.join()));
  }
  passRaw(l, x, z, s) {
    const e = this.getEdge(l, x, z, s); if (e !== W.NONE && e !== W.DOOR && e !== W.ARCH) return false;
    return this.free(l, x + DX[s], z + DZ[s]);
  }
  // side: which wall the prop is pushed against (its front faces away); -1 = centre of cell
  prop(type, l, x, z, side = -1, o = {}) {
    const def = PROPS[type]; if (!def) throw new Error('unknown prop ' + type);
    if (!o.force && (!this.free(l, x, z) || (def.nav && (this.hasOpening(l, x, z) || this.nearStair(l, x, z) || !this.safeToBlock(l, x, z))))) return null;
    let rot = o.rot ?? (side >= 0 ? [1, 2, 3, 0][side] : 0);
    const sw = rot & 1, w = sw ? def.d : def.w, d = sw ? def.w : def.d;
    let px = (x + .5) * C, pz = (z + .5) * C;
    if (side >= 0) { px += DX[side] * (C / 2 - T - w / 2 - .01); pz += DZ[side] * (C / 2 - T - d / 2 - .01); }
    const p = { id: this.props.length, type, pk: def.parts ? def.parts.map(() => 0) : null, l, x: px, y: l * FH + (o.dy || 0), z: pz, w, d, h: o.h || def.h, rot, cx: x, cz: z, loot: o.noloot ? null : def.loot, ...o.data };
    this.props.push(p); if (def.nav) this.block[this.i(l, x, z)] = 1;
    if (def.climb) this.ladders.push(p);
    return p;
  }

  // ---- finalise: colliders, doors, nav links ----
  finalize() {
    this.buckets = Array.from({ length: this.w * this.d }, () => []);
    const add = (x0, y0, z0, x1, y1, z1, o) => {
      const b = { x0, y0, z0, x1, y1, z1, sight: true, ...o };
      const a0 = Math.max(0, Math.floor((x0 - .45) / C)), a1 = Math.min(this.w - 1, Math.floor((x1 + .45) / C));
      const b0 = Math.max(0, Math.floor((z0 - .45) / C)), b1 = Math.min(this.d - 1, Math.floor((z1 + .45) / C));
      for (let z = b0; z <= b1; z++) for (let x = a0; x <= a1; x++) this.buckets[z * this.w + x].push(b);
      return b;
    };
    for (let l = 0; l < this.levels; l++) for (let z = 0; z < this.d; z++) for (let x = 0; x < this.w; x++) for (const k of ['ww', 'wn']) {
      const i = this.i(l, x, z), t = this[k][i]; if (!t) continue;
      const v = k === 'ww', y = l * FH, ax = x * C, az = z * C;
      // a,b along the wall
      const bx = (a, b, y0, y1, o) => v ? add(ax - T, y + y0, az + a, ax + T, y + y1, az + b, o) : add(ax + a, y + y0, az - T, ax + b, y + y1, az + T, o);
      if (t === W.SOLID || t === W.BOARD) bx(0, C, 0, FH, {});
      else if (t === W.LOW) bx(0, C, 0, 1.05, { sight: false, mantle: true });
      else {
        bx(0, C, 2.2, FH, {}); bx(0, .17, 0, 2.2, {}); bx(C - .17, C, 0, 2.2, {});
        if (t === W.WINDOW) {
          bx(.17, C - .17, 0, .9, { mantle: true });
          const win = { id: this.windows.length, broken: false, x: v ? ax : ax + C / 2, y: y + 1.5, z: v ? az + C / 2 : az, v, l };
          win.box = bx(.17, C - .17, .9, 2.2, { sight: false, glass: win }); this.windows.push(win);
        } else if (t === W.DOOR) {
          const e = this.doorEdge.get(k + i) || {};
          const dr = { id: this.doors.length, open: false, a: 0, to: null, spd: 3, locked: !!e.locked, hx: v ? ax : ax + .17, hz: v ? az + .17 : az, x: v ? ax : ax + C / 2, y, z: v ? az + C / 2 : az, v, l, node: i, k };
          dr.box = bx(.17, C - .17, 0, 2.2, { door: dr }); this.doors.push(dr); e.door = dr; this.doorEdge.set(k + i, e);
        }
      }
    }
    for (const p of this.props) {
      const def = PROPS[p.type]; if (def.climb || def.soft) continue;
      p.box = add(p.x - p.w / 2, p.y, p.z - p.d / 2, p.x + p.w / 2, p.y + p.h, p.z + p.d / 2, { sight: !!def.sight, stand: p.h < 1.4, mantle: p.h < 1.4, prop: p });
    }
    this.links = new Int32Array(this.n * 4).fill(-1); this.linkDoor = new Map();
    for (let i = 0; i < this.n; i++) if (this.floor[i] || this.stair[i]) for (let s = 0; s < 4; s++) this.links[i * 4 + s] = this.calcLink(i, s);
    this.g = new Float32Array(this.n); this.from = new Int32Array(this.n); this.stamp = new Int32Array(this.n); this.closed = new Int32Array(this.n); this.tick = 0;
    this.computeReach();
    return this;
  }
  calcLink(i, s) {
    const x = i % this.w, r = (i / this.w) | 0, z = r % this.d, l = (r / this.d) | 0, nx = x + DX[s], nz = z + DZ[s];
    if (!this.inB(nx, nz) || this.block[i]) return -1;
    const st = this.stair[i];
    if (st) {
      const sd = (st - 1) >> 2, k = (st - 1) & 3;
      if (s === sd) { const t = this.i(k < 3 ? l : l + 1, nx, nz); return this.block[t] || (k === 3 && !this.floor[t]) ? -1 : t; }
      if (s === ((sd + 2) & 3)) { const t = this.i(l, nx, nz); return this.block[t] ? -1 : t; }
      return -1;
    }
    const e = this.getEdge(l, x, z, s); if (e !== W.NONE && e !== W.DOOR && e !== W.ARCH) return -1;
    const t = this.i(l, nx, nz);
    if (this.stair[t]) return ((this.stair[t] - 1) >> 2) === s && ((this.stair[t] - 1) & 3) === 0 ? t : -1;
    if (!this.floor[t]) {
      if (l > 0) { const b = this.i(l - 1, nx, nz), q = this.stair[b]; if (q && ((q - 1) & 3) === 3 && ((q - 1) >> 2) === ((s + 2) & 3)) return b; }
      return -1;
    }
    if (this.block[t]) return -1;
    if (e === W.DOOR) { const [k, ei] = this.edgeRef(l, x, z, s); const d = this.doorEdge.get(k + ei).door; this.linkDoor.set(i * 4 + s, d); }
    return t;
  }
  computeReach() {
    this.reach = new Uint8Array(this.n); this.reachable = [];
    const s = this.node((this.spawn.x + .5) * C, this.spawn.l * FH, (this.spawn.z + .5) * C); if (s < 0) return;
    const q = [s]; this.reach[s] = 1;
    while (q.length) { const i = q.pop(); this.reachable.push(i); for (let k = 0; k < 4; k++) { const t = this.links[i * 4 + k]; if (t >= 0 && !this.reach[t] && !this.linkDoor.get(i * 4 + k)?.locked) { this.reach[t] = 1; q.push(t); } } }
    this.open = this.reachable.filter((i) => !this.stair[i]).sort((a, b) => a - b);
  }

  // ---- queries ----
  hasSlab(lv, x, z) {
    if (lv < this.levels && lv >= 0 && this.floor[this.i(lv, x, z)]) return true;
    return lv > 0 && this.indoor[this.i(lv - 1, x, z)] === 1;
  }
  groundAt(x, z, y, step = .55) {
    const cx = Math.floor(x / C), cz = Math.floor(z / C); if (!this.inB(cx, cz)) return 0;
    let best = -99;
    for (let l = 0; l < this.levels; l++) {
      const i = this.i(l, cx, cz), s = this.stair[i]; let h;
      if (s) { const d = (s - 1) >> 2, k = (s - 1) & 3, fx = x / C - cx, fz = z / C - cz, f = d === 0 ? fx : d === 1 ? fz : d === 2 ? 1 - fx : 1 - fz; h = l * FH + ((k + f) / 4) * FH; }
      else if (this.floor[i]) h = l * FH; else continue;
      if (h <= y + step && h > best) best = h;
    }
    for (const b of this.buckets[cz * this.w + cx]) if (b.stand && b.y1 <= y + step && b.y1 > best && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) best = b.y1;
    return best < -50 ? 0 : best;
  }
  // A closed door is its box; once ajar it is a thin leaf that turns about its hinge (see leaf()).
  solid(b) { return !(b.door && Math.abs(b.door.a) > .1) && !(b.glass && b.glass.broken); }
  leaf(d) { const s = Math.sin(d.a), c = Math.cos(d.a); return d.v ? [s, c] : [c, s]; } // unit direction hinge -> handle; +a swings toward +x (v) or +z
  // A point relative to a door leaf: t = metres along it from the hinge, n = distance to its +a side.
  leafSide(d, x, z) { const [lx, lz] = this.leaf(d), dx = x - d.hx, dz = z - d.hz, nx = d.v ? lz : -lz, nz = d.v ? -lx : lx; return { t: dx * lx + dz * lz, n: dx * nx + dz * nz, nx, nz }; }
  // Walking into a door that is ajar shoulders it open: returns the door and the angle that clears the body.
  bump(x, z, r, y) {
    for (const d of this.doors) {
      if (Math.abs(d.a) < .1 || Math.abs(d.y - y) > 1.2 || Math.abs(d.hx - x) > 1.7 || Math.abs(d.hz - z) > 1.7) continue;
      const q = this.leafSide(d, x, z); if (q.t < .3 || q.t > LEAF + r * .7 || Math.abs(q.n) >= r + .03) continue;
      return { d, a: d.a - Math.sign(q.n || 1) * (r + .03 - Math.abs(q.n)) / Math.max(.45, q.t) };
    }
    return null;
  }
  resolve(x, z, r, y, h = 1.6) {
    x = Math.max(r, Math.min(this.w * C - r, x)); z = Math.max(r, Math.min(this.d * C - r, z));
    for (let it = 0; it < 3; it++) {
      const cx = Math.floor(x / C), cz = Math.floor(z / C); let hit = false;
      for (const b of this.buckets[cz * this.w + cx] || []) {
        if (b.y1 <= y + .4 || b.y0 >= y + h) continue;
        if (b.door && Math.abs(b.door.a) > .1) { const d = b.door, q = this.leafSide(d, x, z), t = Math.max(0, Math.min(LEAF, q.t)), [lx, lz] = this.leaf(d), ex = x - d.hx - lx * t, ez = z - d.hz - lz * t, dd = Math.hypot(ex, ez), R = r + .025; if (dd < R && dd > 1e-6) { x += ex / dd * (R - dd); z += ez / dd * (R - dd); hit = true; } continue; }
        if (!this.solid(b)) continue;
        const qx = Math.max(b.x0, Math.min(b.x1, x)), qz = Math.max(b.z0, Math.min(b.z1, z)); let dx = x - qx, dz = z - qz, dd = dx * dx + dz * dz;
        if (dd >= r * r) continue; hit = true;
        if (dd > 1e-9) { const k = Math.sqrt(dd); x = qx + (dx / k) * r; z = qz + (dz / k) * r; }
        else { const e = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z], m = Math.min(...e); if (m === e[0]) x = b.x0 - r; else if (m === e[1]) x = b.x1 + r; else if (m === e[2]) z = b.z0 - r; else z = b.z1 + r; }
      }
      if (!hit) break;
    }
    return [x, z];
  }
  // mode 'sight' ignores glass/low cover flagged see-through only where geometry is actually open.
  ray(ox, oy, oz, dx, dy, dz, max, mode = 'sight') {
    let best = max, hit = null; const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    if (Math.abs(dy) > 1e-5) for (let lv = 0; lv <= this.levels; lv++) {
      const t = (lv * FH - oy) * iy; if (t <= 1e-4 || t >= best) continue;
      const cx = Math.floor((ox + dx * t) / C), cz = Math.floor((oz + dz * t) / C);
      if (this.inB(cx, cz) && this.hasSlab(lv, cx, cz)) { best = t; hit = { floor: true, ny: dy > 0 ? -1 : 1, nx: 0, nz: 0 }; }
    }
    let cx = Math.floor(ox / C), cz = Math.floor(oz / C); const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    let tx = ((cx + (sx > 0 ? 1 : 0)) * C - ox) * ix, tz = ((cz + (sz > 0 ? 1 : 0)) * C - oz) * iz; const ax = Math.abs(C * ix), az = Math.abs(C * iz); let t = 0;
    while (t < best && this.inB(cx, cz)) {
      for (const b of this.buckets[cz * this.w + cx]) {
        if (b.door && Math.abs(b.door.a) > .1) {
          const d = b.door, [lx, lz] = this.leaf(d), den = dx * lz - dz * lx; if (Math.abs(den) < 1e-6) continue;
          const hx = d.hx - ox, hz = d.hz - oz, q = (hx * lz - hz * lx) / den, u = (hx * dz - hz * dx) / den, yy = oy + dy * q;
          if (q > 1e-4 && q < best && u >= 0 && u <= LEAF && yy > d.y && yy < d.y + 2.16) { best = q; const nx = d.v ? lz : -lz, nz = d.v ? -lx : lx, s = dx * nx + dz * nz > 0 ? -1 : 1; hit = { box: b, nx: nx * s, ny: 0, nz: nz * s }; }
          continue;
        }
        if (!this.solid(b) || (mode === 'sight' && b.glass)) continue;
        const x0 = (b.x0 - ox) * ix, x1 = (b.x1 - ox) * ix, y0 = (b.y0 - oy) * iy, y1 = (b.y1 - oy) * iy, z0 = (b.z0 - oz) * iz, z1 = (b.z1 - oz) * iz;
        const lx = Math.min(x0, x1), ly = Math.min(y0, y1), lz = Math.min(z0, z1), n = Math.max(lx, ly, lz), f = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
        if (n <= f && n > 1e-4 && n < best) { best = n; hit = { box: b, nx: n === lx ? -sx : 0, ny: n === ly && n !== lx ? (dy > 0 ? -1 : 1) : 0, nz: n === lz && n !== lx && n !== ly ? -sz : 0 }; }
      }
      if (tx < tz) { t = tx; tx += ax; cx += sx; } else { t = tz; tz += az; cz += sz; }
    }
    return { t: best, hit, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best };
  }
  los(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz); if (d < .01) return true;
    return !this.ray(a.x, a.y, a.z, dx / d, dy / d, dz / d, d - .05, 'sight').hit;
  }
  isIndoor(x, y, z) { const n = this.node(x, y, z); return n >= 0 && this.indoor[n] > 0; }

  path(a, b, maxIter = 6000) {
    if (a < 0 || b < 0 || a === b) return a === b && a >= 0 ? [b] : null;
    const T0 = ++this.tick, g = this.g, st = this.stamp, cl = this.closed, from = this.from, w = this.w, wd = this.w * this.d;
    const bx = b % w, bz = ((b / w) | 0) % this.d, bl = (b / wd) | 0;
    const H = (i) => Math.abs((i % w) - bx) + Math.abs((((i / w) | 0) % this.d) - bz) + Math.abs(((i / wd) | 0) - bl) * 4;
    const hi = [], hk = []; // binary heap
    const push = (i, k) => { let c = hi.length; hi.push(i); hk.push(k); while (c > 0) { const p = (c - 1) >> 1; if (hk[p] <= k) break; hi[c] = hi[p]; hk[c] = hk[p]; c = p; } hi[c] = i; hk[c] = k; };
    const pop = () => { const r = hi[0], i = hi.pop(), k = hk.pop(), n = hi.length; if (n) { let c = 0; for (;;) { let q = c * 2 + 1; if (q >= n) break; if (q + 1 < n && hk[q + 1] < hk[q]) q++; if (hk[q] >= k) break; hi[c] = hi[q]; hk[c] = hk[q]; c = q; } hi[c] = i; hk[c] = k; } return r; };
    g[a] = 0; st[a] = T0; from[a] = -1; push(a, H(a)); let it = 0;
    while (hi.length && it++ < maxIter) {
      const i = pop(); if (i === b) { const out = []; let c = b; while (c !== a) { out.push(c); c = from[c]; } return out.reverse(); }
      if (cl[i] === T0) continue; cl[i] = T0;
      for (let s = 0; s < 4; s++) {
        const t = this.links[i * 4 + s]; if (t < 0 || cl[t] === T0) continue;
        const d = this.linkDoor.get(i * 4 + s); if (d && d.locked) continue;
        const ng = g[i] + 1 + (d && !d.open ? 1.5 : 0); if (st[t] === T0 && ng >= g[t]) continue;
        g[t] = ng; st[t] = T0; from[t] = i; push(t, ng + H(t) * 1.02);
      }
    }
    return null;
  }
  // straight walk possible between two points on the same level?
  walkLine(x0, y0, z0, x1, y1, z1) {
    if (Math.abs(y0 - y1) > .3) return false;
    const d = Math.hypot(x1 - x0, z1 - z0); if (d < .01) return true; const n = Math.ceil(d / .35), px = -(z1 - z0) / d * .32, pz = (x1 - x0) / d * .32;
    for (const o of [-1, 1]) {
      let c = this.node(x0 + px * o, y0, z0 + pz * o); if (c < 0) return false;
      for (let k = 1; k <= n; k++) {
        const m = this.node(x0 + (x1 - x0) * k / n + px * o, y0, z0 + (z1 - z0) * k / n + pz * o); if (m === c) continue;
        if (m < 0 || this.stair[m]) return false; let ok = false;
        for (let s = 0; s < 4; s++) if (this.links[c * 4 + s] === m && !this.linkDoor.has(c * 4 + s)) ok = true;
        if (!ok) return false; c = m;
      }
    }
    return true;
  }
}
