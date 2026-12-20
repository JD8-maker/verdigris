// Starts the real server on spare ports and plays a short match with two WebSocket clients.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';

const HTTP = 18080, HTTPS = 18443; let srv;
before(async () => {
  srv = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: HTTPS, HTTP_PORT: HTTP }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('server did not start')), 15000); srv.stdout.on('data', (d) => { if (/running/.test(d)) { clearTimeout(t); ok(); } }); srv.on('exit', (c) => no(new Error('server exited ' + c))); });
});
after(() => srv?.kill());

function client() {
  const ws = new WebSocket(`ws://localhost:${HTTP}`), q = [], waiters = [];
  ws.on('message', (b) => { const m = JSON.parse(b); const w = waiters.findIndex((x) => x.f(m)); if (w >= 0) waiters.splice(w, 1)[0].ok(m); else q.push(m); });
  const c = {
    ws, send: (m) => ws.send(JSON.stringify(m)),
    wait: (f, ms = 8000) => { const i = q.findIndex(f); if (i >= 0) return Promise.resolve(q.splice(i, 1)[0]); return new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); waiters.push({ f, ok: (m) => { clearTimeout(t); ok(m); } }); }); },
  };
  return c;
}

test('static files and asset allow-list', async () => {
  assert.equal((await fetch(`http://localhost:${HTTP}/`)).status, 200);
  assert.equal((await fetch(`http://localhost:${HTTP}/assets/anims/UAL1_Standard.glb`)).status, 200);
  assert.equal((await fetch(`http://localhost:${HTTP}/server/server.mjs`)).status, 404);
  assert.equal((await fetch(`http://localhost:${HTTP}/../package.json`)).status, 404);
});

test('two clients create, join, start and receive authoritative state', async () => {
  const a = client(), b = client();
  const ha = await a.wait((m) => m.t === 'hello'); await b.wait((m) => m.t === 'hello');
  a.send({ t: 'create', mode: 'pvp', opts: {} });
  const lob = await a.wait((m) => m.t === 'lobby');
  b.send({ t: 'join', id: lob.room.id });
  await b.wait((m) => m.t === 'lobby' && m.room.players.length === 2);
  b.send({ t: 'ready', on: true });
  await new Promise((r) => setTimeout(r, 200));
  a.send({ t: 'start' });
  await a.wait((m) => m.t === 'start');
  const st = await b.wait((m) => m.t === 'state');
  assert.ok(st);
  a.send({ t: 'cmd', c: { t: 'move', x: 1, z: 0 } }); // must not crash the server
  await b.wait((m) => m.t === 'state');
  a.ws.close(); b.ws.close();
  assert.ok(ha.id);
});

test('server rejects junk input without dying', async () => {
  const c = client(); await c.wait((m) => m.t === 'hello');
  c.ws.send('not json'); c.send({ t: 'join', id: 'nope' });
  const e = await c.wait((m) => m.t === 'error'); assert.match(e.text, /gone/);
  c.send({ t: 'list' }); await c.wait((m) => m.t === 'rooms'); c.ws.close();
});
