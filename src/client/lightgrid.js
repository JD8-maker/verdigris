// Skylight that finds its way indoors. Space is cut into 0.75 m cells that line up with the walls;
// sky brightness is fixed outside and diffuses through windows, doorways and arches, losing strength
// with every bounce. Rooms with a window glow near it, inner rooms and basements stay dark.
import { C, FH, W } from '../world/map.js';
const H = C / 2, VH = FH / 4;
export class LightGrid {
  constructor(map, sun) {
    this.m = map; this.nx = map.w * 2; this.nz = map.d * 2; this.ny = map.levels * 4; const n = this.nx * this.nz * this.ny; this.sky = new Float32Array(n); this.warm = new Float32Array(n); this.tx = new Float32Array(n); this.tz = new Float32Array(n); this.ty = new Float32Array(n); this.fixed = new Uint8Array(n);
    this.links(); this.seed(sun); this.solve(this.sky, null, .84); this.solve(this.warm, this.src, .84);
  }
  id(x, y, z) { return (y * this.nz + z) * this.nx + x; }
  pass(t, b) { // how much light a wall lets through in height band b (0..3)
    switch (t) { case W.NONE: return 1; case W.WINDOW: return b === 0 ? 0 : b === 1 ? .7 : b === 2 ? .85 : 0; case W.DOOR: return b < 3 ? .06 : 0; case W.ARCH: return b < 3 ? .95 : 0; case W.LOW: return b === 0 ? 0 : b === 1 ? .7 : 1; case W.BOARD: return b === 1 || b === 2 ? .06 : 0; default: return 0; }
  }
  links() { // transmission from each cell to its -x, -z and -y neighbour
    const m = this.m; for (let y = 0; y < this.ny; y++) for (let z = 0; z < this.nz; z++) for (let x = 0; x < this.nx; x++) { const i = this.id(x, y, z), l = y >> 2, b = y & 3, cx = x >> 1, cz = z >> 1, k = m.i(l, cx, cz); this.tx[i] = x === 0 ? 0 : x & 1 ? 1 : this.pass(m.ww[k], b); this.tz[i] = z === 0 ? 0 : z & 1 ? 1 : this.pass(m.wn[k], b); this.ty[i] = y === 0 ? 0 : b ? 1 : m.hasSlab(l, cx, cz) ? 0 : 1; }
  }
  seed(sun) {
    const m = this.m; this.src = new Float32Array(this.warm.length); for (let z = 0; z < this.nz; z++) for (let x = 0; x < this.nx; x++) for (let y = this.ny - 1; y >= 0; y--) { const i = this.id(x, y, z); if (y < this.ny - 1 && !this.ty[this.id(x, y + 1, z)]) break; if (m.hasSlab(m.levels, x >> 1, z >> 1)) break; this.fixed[i] = 1; this.sky[i] = 1; this.warm[i] = .3; }
    for (let y = 0; y < this.ny; y += 4) for (let z = 0; z < this.nz; z++) for (let x = 0; x < this.nx; x++) { const i = this.id(x, y, z); if (this.fixed[i] || !m.floor[m.i(y >> 2, x >> 1, z >> 1)]) continue; const r = m.ray((x + .5) * H, (y >> 2) * FH + .05, (z + .5) * H, sun.x, sun.y, sun.z, 40, 'sight'); if (!r.hit) this.src[i] = 1.5; } // sun patches bounce
  }
  solve(L, src, rho) {
    const { nx, ny, nz, tx, ty, tz, fixed } = this, sx = 1, sz = nx, sy = nx * nz; for (let it = 0; it < 22; it++) { const back = it & 1, n = L.length; for (let q = 0; q < n; q++) { const i = back ? n - 1 - q : q; if (fixed[i]) continue; const x = i % nx, z = ((i / nx) | 0) % nz, y = (i / sy) | 0; let s = src ? src[i] : 0, t = 0, k; k = tx[i]; if (k) { s += k * L[i - sx]; t += k; } if (x + 1 < nx && (k = tx[i + sx])) { s += k * L[i + sx]; t += k; } k = tz[i]; if (k) { s += k * L[i - sz]; t += k; } if (z + 1 < nz && (k = tz[i + sz])) { s += k * L[i + sz]; t += k; } k = ty[i]; if (k) { s += k * L[i - sy]; t += k; } if (y + 1 < ny && (k = ty[i + sy])) { s += k * L[i + sy]; t += k; } L[i] = s / (6.06 - rho * (6 - t)); } }
  }
  // Blend of the cells around a point, skipping any that a wall separates from the cell it belongs to.
  at(x, y, z, bx = x, by = y, bz = z, out = [0, 0]) {
    const { nx, ny, nz } = this, cl = (v, n) => (v < 0 ? 0 : v >= n ? n - 1 : v), B = [cl(Math.floor(bx / H), nx), cl(Math.floor(by / VH), ny), cl(Math.floor(bz / H), nz)], fx = x / H - .5, fy = y / VH - .5, fz = z / H - .5, x0 = Math.floor(fx), y0 = Math.floor(fy), z0 = Math.floor(fz); let a = 0, b = 0, w = 0;
    for (let k = 0; k < 8; k++) { const X = cl(x0 + (k & 1), nx), Y = cl(y0 + ((k >> 1) & 1), ny), Z = cl(z0 + (k >> 2), nz), g = (k & 1 ? fx - x0 : 1 - fx + x0) * ((k >> 1) & 1 ? fy - y0 : 1 - fy + y0) * (k >> 2 ? fz - z0 : 1 - fz + z0); if (g < .001 || !this.open(B, X, Y, Z)) continue; const i = this.id(X, Y, Z); a += g * this.sky[i]; b += g * this.warm[i]; w += g; }
    if (w < .01) { const i = this.id(...B); a = this.sky[i]; b = this.warm[i]; w = 1; } out[0] = a / w; out[1] = b / w; return out;
  }
  open(B, X, Y, Z) { let [x, y, z] = B; if (Math.abs(X - x) > 1 || Math.abs(Y - y) > 1 || Math.abs(Z - z) > 1) return false; if (Y !== y) { if (!this.ty[this.id(x, Math.max(Y, y), z)]) return false; y = Y; } if (X !== x) { if (this.tx[this.id(Math.max(X, x), y, z)] < .1) return false; x = X; } if (Z !== z && this.tz[this.id(x, y, Math.max(Z, z))] < .1) return false; return true; }
}
