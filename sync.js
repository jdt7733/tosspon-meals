// Tosspon app: keeps phones in step through one data file in the family's
// GitHub repository (branch "sync", file data.json). Each phone merges the
// file with its own copy (newer edit wins, per item) and writes the result
// back. Works offline: edits wait on the phone until there is signal.
(() => {
  const REPO = 'jdt7733/tosspon-meals', BRANCH = 'sync', FILE = 'data.json';
  const API = `https://api.github.com/repos/${REPO}/contents/${FILE}`;
  const TK = 'tossponSyncKey', LK = 'tossponSyncLast';
  const ls = { get: k => { try { return localStorage.getItem(k) } catch (_) { return null } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch (_) {} } };
  const enc = s => { const b = new TextEncoder().encode(s); let t = ''; for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(t) };
  const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
  let busy = null, again = false, timer = null, state = { ok: null, msg: '' };
  const listeners = new Set();
  const emit = (ok, msg) => { state = { ok, msg }; listeners.forEach(f => f(state)) };

  async function gh(method, body) {
    const key = ls.get(TK);
    const r = await fetch(method === 'GET' ? `${API}?ref=${BRANCH}&t=${Date.now()}` : API, {
      method, cache: 'no-store',
      headers: { Authorization: 'Bearer ' + key, Accept: 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    return r;
  }

  async function once() {
    if (!ls.get(TK)) { emit(null, 'Sync is off on this phone. Add the sync key to turn it on.'); return }
    if (!navigator.onLine) { emit(null, 'No internet. Changes are saved on this phone and will sync later.'); return }
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await gh('GET');
      if (r.status === 401 || r.status === 403) { emit(false, 'The sync key was refused. Ask Jason for a new one.'); return }
      let sha, remote = {};
      if (r.ok) { const j = await r.json(); sha = j.sha; try { remote = JSON.parse(dec(j.content)).docs || {} } catch (_) { remote = {} } }
      else if (r.status !== 404) throw new Error('GitHub answered ' + r.status);
      TossponStore.merge(remote);
      const mine = TossponStore.all();
      // write back only if this phone has something the file doesn't
      const differs = Object.keys(mine).some(p => !remote[p] || remote[p].at !== mine[p].at);
      if (!differs) break;
      const put = await gh('PUT', { message: 'Sync from ' + (navigator.platform || 'phone'), branch: BRANCH, content: enc(JSON.stringify({ v: 1, docs: mine })), ...(sha ? { sha } : {}) });
      if (put.ok) break;
      if (put.status === 401 || put.status === 403) { emit(false, 'The sync key can read but not save. Ask Jason for a key with write access.'); return }
      if (put.status !== 409 && put.status !== 422) throw new Error('GitHub answered ' + put.status);
      // someone else saved in between: read again and merge
    }
    ls.set(LK, String(Date.now()));
    emit(true, 'Synced');
  }

  function sync() {
    if (busy) { again = true; return busy }
    busy = once().catch(e => emit(false, navigator.onLine ? 'Couldn’t sync just now. Will try again.' : 'No internet. Changes will sync later.'))
      .finally(() => { busy = null; if (again) { again = false; soon(1500) } });
    return busy;
  }
  const soon = ms => { clearTimeout(timer); timer = setTimeout(sync, ms) };

  // edits anywhere in the app: sync a few seconds after the last tap
  addEventListener('tosspon-db', () => soon(4000));
  addEventListener('online', () => soon(500));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(300) });
  setInterval(() => { if (!document.hidden) sync() }, 90000);

  self.TossponSync = {
    sync, state: () => state, on: f => listeners.add(f),
    hasKey: () => !!ls.get(TK), last: () => +ls.get(LK) || 0,
    setKey: k => { ls.set(TK, k ? k.trim() : null); if (k) return sync(); emit(null, 'Sync is off on this phone.') }
  };
  soon(800);
})();
