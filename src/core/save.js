// Persistent storage with a checksum and a rolling backup. Permanent profile and the temporary run
// live under separate keys, so a corrupt run can never cost permanent progress.
import { hash } from './rng.js';
import { validateProfile, newProfile, SAVE_VERSION } from '../run/run.js';
const KEY = 'verdigris.profile', RUN = 'verdigris.run';
const mem = new Map(); // fallback when storage is unavailable (private mode, tests)
const store = { get: (k) => { try { return globalThis.localStorage ? localStorage.getItem(k) : mem.get(k) ?? null; } catch { return mem.get(k) ?? null; } }, set: (k, v) => { try { if (globalThis.localStorage) localStorage.setItem(k, v); else mem.set(k, v); } catch { mem.set(k, v); } }, del: (k) => { try { globalThis.localStorage?.removeItem(k); } catch { /* ignore */ } mem.delete(k); } };
const pack = (o) => { const body = JSON.stringify(o); return JSON.stringify({ v: SAVE_VERSION, sum: hash(body), body }); };
function unpack(s) { try { const w = JSON.parse(s); if (!w || typeof w.body !== 'string' || hash(w.body) !== w.sum) return null; return JSON.parse(w.body); } catch { return null; } }
export function loadProfile() {
  const a = unpack(store.get(KEY)); if (a) return { profile: validateProfile(a), recovered: false };
  const b = unpack(store.get(KEY + '.bak')); if (b) return { profile: validateProfile(b), recovered: true };
  return { profile: newProfile(), recovered: store.get(KEY) !== null };
}
export function saveProfile(p) { const cur = store.get(KEY); if (cur && unpack(cur)) store.set(KEY + '.bak', cur); store.set(KEY, pack(p)); }
export function loadRun() { const r = unpack(store.get(RUN)); return r && r.v === SAVE_VERSION && r.board && r.inv && r.char ? r : null; }
export function saveRun(r) { if (r) store.set(RUN, pack(r)); else store.del(RUN); }
export function wipeAll() { for (const k of [KEY, KEY + '.bak', RUN]) store.del(k); }
export const _store = store;
