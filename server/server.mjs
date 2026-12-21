// VERDIGRIS server: serves the game over HTTPS (required for WebXR on Quest) and hosts multiplayer
// rooms over WebSocket. Every room runs the real simulation; clients send inputs, the server sends state.
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Sim } from '../src/sim/sim.js';
import { CHARACTERS } from '../src/data/characters.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 8443, HTTP_PORT = +process.env.HTTP_PORT || 8080, TICK = 1 / 30, SEND_EVERY = 2;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream' };
const ALLOW = [/^\/vendor\/three\/[\w/.-]+\.js$/, /^\/assets\/(chars|anims|world)\/[\w ./-]+\.(gltf|bin|png|jpg|glb)$/, /^\/tools\/[\w-]+\.(html|js)$/, /^\/(index\.html|manifest\.webmanifest|icon\.svg)?$/, /^\/src\//, /^\/node_modules\/three\/build\/three\.module(\.min)?\.js$/, /^\/node_modules\/three\/build\/three\.core(\.min)?\.js$/, /^\/node_modules\/three\/examples\/jsm\//, /^\/node_modules\/iwer\/build\//, /^\/node_modules\/gl-matrix\//, /^\/node_modules\/webxr-layers-polyfill\//];
function serve(req, res) {
  let u = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (u === '/') u = '/index.html';
  if (u === '/api/rooms') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(roomList())); }
  if (!ALLOW.some((r) => r.test(u)) || u.includes('..')) { res.writeHead(404); return res.end('not found'); }
  const f = path.join(ROOT, u); fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(b); });
}
async function cert() {
  const dir = path.join(ROOT, 'certs'), kf = path.join(dir, 'key.pem'), cf = path.join(dir, 'cert.pem'); if (fs.existsSync(kf) && fs.existsSync(cf)) return { key: fs.readFileSync(kf), cert: fs.readFileSync(cf) };
  const { default: selfsigned } = await import('selfsigned'); const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4').map((i) => ({ type: 7, ip: i.address }));
  const p = await selfsigned.generate([{ name: 'commonName', value: 'verdigris.local' }], { days: 825, keySize: 2048, extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...ips] }] });
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(kf, p.private); fs.writeFileSync(cf, p.cert); return { key: p.private, cert: p.cert };
}

// ---------- rooms ----------
const rooms = new Map(); let nextRoom = 1;
const MODES = { coop: { max: 4, label: 'Team survival' }, pvp: { max: 8, label: 'PvP' }, br: { max: 12, label: 'Battle royale' } };
function roomList() { return [...rooms.values()].filter((r) => !r.closed).map((r) => ({ id: r.id, name: r.name, mode: r.mode, sub: r.opts.sub, map: r.opts.map, players: r.clients.size, max: MODES[r.mode].max, state: r.state })); }
function makeRoom(mode, opts, name) { const r = { id: String(nextRoom++), mode, opts, name: String(name || 'Room').slice(0, 24), clients: new Map(), state: 'lobby', sim: null, tick: 0, closed: false, spectators: new Set() }; rooms.set(r.id, r); return r; }
function send(ws, o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }
function lobbyState(r) { return { t: 'lobby', room: { id: r.id, name: r.name, mode: r.mode, opts: r.opts, state: r.state, players: [...r.clients.values()].map((c) => ({ id: c.id, name: c.name, char: c.char, ready: c.ready, host: c.id === r.host })) } }; }
function broadcastLobby(r) { const m = lobbyState(r); for (const c of r.clients.values()) send(c.ws, m); }
function startRoom(r) {
  const o = r.opts, players = [...r.clients.values()].map((c) => ({ id: c.id, name: c.name, char: CHARACTERS[c.char] ? c.char : 'survivor' }));
  const cfg = r.mode === 'coop' ? { mode: 'coop', map: o.map || 'neighborhood', type: o.type || 'assault', fac: o.fac || 'bloom', tier: o.tier || 3, mods: o.mods || [], difficulty: o.difficulty ?? 1, companion: o.companion || null }
    : r.mode === 'pvp' ? { mode: 'pvp', map: o.map || 'industrial', sub: o.sub || 'ffa', size: Math.min(8, Math.max(players.length, o.size || 6)), time: o.time || 300 }
      : { mode: 'br', map: 'county', size: Math.max(players.length, o.size || 12), squads: !!o.squads, npcCap: 26 };
  r.sim = new Sim({ ...cfg, seed: (Math.random() * 2 ** 31) | 0, players, net: true }); r.state = 'playing'; r.tick = 0; r.endT = 0;
  for (const c of r.clients.values()) send(c.ws, { t: 'start', cfg: { ...cfg, seed: r.sim.cfg.seed }, you: c.id }); broadcastLobby(r);
}
function stepRooms() {
  for (const r of rooms.values()) {
    if (r.state !== 'playing' || !r.sim) continue; const s = r.sim; s.step(TICK); r.tick++; const ev = s.drain(); s.events = [];
    if (r.tick % SEND_EVERY === 0 || ev.length) { const sendEv = ev.filter((e) => e.t !== 'sound' || e.type !== 'step'); for (const c of r.clients.values()) send(c.ws, { t: 'state', s: s.snapshot(c.id, c.needFull), ev: sendEv }), (c.needFull = false); for (const ws of r.spectators) send(ws, { t: 'state', s: s.snapshot(null, true), ev: sendEv, spectate: true }); }
    if (s.over) { r.endT += TICK; if (r.endT > 8) { r.state = 'lobby'; r.sim = null; for (const c of r.clients.values()) c.ready = false; broadcastLobby(r); } }
  }
}
let cid = 1;
function onConnection(ws) {
  const me = { id: 'n' + cid++, ws, name: 'Survivor', char: 'survivor', ready: false, room: null, needFull: true, rate: { n: 0, t: Date.now() } };
  send(ws, { t: 'hello', id: me.id, rooms: roomList(), modes: MODES });
  const leave = () => { const r = me.room; if (!r) return; r.clients.delete(me.id); r.spectators.delete(ws); r.sim?.removePlayer(me.id); me.room = null; if (!r.clients.size) { r.closed = true; rooms.delete(r.id); } else { if (r.host === me.id) r.host = r.clients.keys().next().value; broadcastLobby(r); } };
  ws.on('message', (buf) => {
    if (buf.length > 16384) return; const now = Date.now(); if (now - me.rate.t > 1000) { me.rate = { n: 0, t: now }; } if (++me.rate.n > 240) return; let m; try { m = JSON.parse(buf); } catch { return; }
    switch (m.t) {
      case 'list': return send(ws, { t: 'rooms', rooms: roomList() });
      case 'profile': me.name = String(m.name || 'Survivor').replace(/[^\w .'-]/g, '').slice(0, 16) || 'Survivor'; if (CHARACTERS[m.char]) me.char = m.char; if (me.room) broadcastLobby(me.room); return;
      case 'create': { if (!MODES[m.mode]) return; leave(); const r = makeRoom(m.mode, m.opts || {}, m.name); r.host = me.id; r.clients.set(me.id, me); me.room = r; return broadcastLobby(r); }
      case 'join': { const r = rooms.get(String(m.id)); if (!r || r.closed) return send(ws, { t: 'error', text: 'That room is gone.' }); if (m.spectate) { leave(); r.spectators.add(ws); me.room = r; return send(ws, lobbyState(r)); } if (r.clients.size >= MODES[r.mode].max) return send(ws, { t: 'error', text: 'Room is full.' }); if (r.state !== 'lobby') return send(ws, { t: 'error', text: 'Match in progress. You can spectate.' }); leave(); r.clients.set(me.id, me); me.room = r; return broadcastLobby(r); }
      case 'quick': { const r = [...rooms.values()].find((q) => q.mode === m.mode && q.state === 'lobby' && q.clients.size < MODES[q.mode].max) || makeRoom(m.mode, m.opts || {}, 'Quick match'); if (!r.host) r.host = me.id; leave(); r.clients.set(me.id, me); me.room = r; return broadcastLobby(r); }
      case 'leave': leave(); return send(ws, { t: 'rooms', rooms: roomList() });
      case 'ready': if (!me.room) return; me.ready = !!m.on; broadcastLobby(me.room); return;
      case 'opts': if (me.room?.host === me.id && me.room.state === 'lobby') { me.room.opts = { ...me.room.opts, ...m.opts }; broadcastLobby(me.room); } return;
      case 'start': { const r = me.room; if (r?.host === me.id && r.state === 'lobby' && [...r.clients.values()].every((c) => c.ready || c.id === me.id)) startRoom(r); return; }
      case 'cmd': { const r = me.room; if (r?.state === 'playing' && r.sim && m.c && typeof m.c.t === 'string') r.sim.cmd(me.id, m.c); return; }
    }
  });
  ws.on('close', leave);
}
export async function startServer({ port = PORT, httpPort = HTTP_PORT, quiet = false } = {}) {
  const c = await cert(), srv = https.createServer(c, serve), plain = http.createServer(serve);
  for (const s of [srv, plain]) new WebSocketServer({ server: s, maxPayload: 16384 }).on('connection', onConnection);
  await new Promise((r) => srv.listen(port, r)); await new Promise((r) => plain.listen(httpPort, r)); const loop = setInterval(stepRooms, TICK * 1000);
  if (!quiet) { const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address); console.log(`\nVERDIGRIS server running\n  On this PC:   http://localhost:${httpPort}   (desktop play and testing)\n  On a Quest:   ${ips.map((i) => `https://${i}:${port}`).join('  or  ') || `https://<this-pc-ip>:${port}`}\n                (Quest Browser: accept the certificate warning once, then press Enter VR)\n`); }
  return { close: () => { clearInterval(loop); srv.close(); plain.close(); }, port, httpPort };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) startServer();
