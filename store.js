// Tosspon app: a local stand-in for the Claude page database, so the planner
// and recipe box work on the phone with no internet. Every document keeps the
// time it was last edited ("at"); merging another copy keeps the newer edit.
// Deleted documents stay as tombstones (d:null) so a delete also syncs.
(() => {
  const K = 'tossponDB1';
  const bc = 'BroadcastChannel' in self ? new BroadcastChannel('tosspon-db') : null;
  const clone = x => x == null ? x : JSON.parse(JSON.stringify(x));
  const load = () => { try { const s = JSON.parse(localStorage.getItem(K)); if (s && s.docs) return s } catch (_) {} return { docs: {} } };
  const save = s => { try { localStorage.setItem(K, JSON.stringify(s)) } catch (_) {} };
  let S = load();
  const subs = new Set();
  const notify = (paths, remote, mine) => {
    for (const s of subs) if (paths.some(p => p.startsWith(s.c + '/'))) s.fire();
    if (!remote) bc?.postMessage(paths);
    dispatchEvent(new CustomEvent('tosspon-db', { detail: { paths, mine: !!mine } }));
  };
  bc && (bc.onmessage = e => { S = load(); notify(e.data, true) });
  addEventListener('storage', e => { if (e.key === K) { S = load(); notify(Object.keys(S.docs), true) } });

  const inColl = (p, c) => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/');
  const snap = c => {
    const docs = Object.entries(S.docs).filter(([p, v]) => v.d && inColl(p, c))
      .map(([p, v]) => ({ id: p.slice(c.length + 1), exists: true, data: () => clone(v.d) }));
    return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) };
  };
  const put = (p, d, at) => { S = load(); S.docs[p] = { d, at: at || Date.now() }; save(S); notify([p], false, true) };
  const docRef = p => ({
    id: p.split('/').pop(),
    async get() { S = load(); const v = S.docs[p]; return { id: p.split('/').pop(), exists: !!v?.d, data: () => clone(v?.d) } },
    async set(d, o) { put(p, o?.merge ? { ...(load().docs[p]?.d || {}), ...clone(d) } : clone(d)) },
    async update(d) { put(p, { ...(load().docs[p]?.d || {}), ...clone(d) }) },
    async delete() { put(p, null) },
    onSnapshot(cb) { const c = p.slice(0, p.lastIndexOf('/')); const s = { c, fire: () => this.get().then(cb) }; subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s) }
  });
  const db = {
    doc: docRef,
    collection: c => ({
      doc: id => docRef(c + '/' + id),
      async get() { S = load(); return snap(c) },
      onSnapshot(cb, err) {
        const s = { c, fire: () => { try { cb(snap(c)) } catch (e) { console.error(e); err?.(e) } } };
        subs.add(s); setTimeout(s.fire, 0); return () => subs.delete(s);
      }
    })
  };

  // Newer edit wins. Ties go to the larger JSON so both phones agree.
  const newer = (a, b) => (a.at || 0) !== (b.at || 0) ? (a.at || 0) > (b.at || 0) : JSON.stringify(a.d) > JSON.stringify(b.d);
  const merge = remote => {
    S = load(); const changed = [];
    for (const [p, v] of Object.entries(remote || {})) {
      if (!v || typeof v !== 'object' || !('d' in v)) continue;
      const l = S.docs[p];
      if (!l || newer(v, l)) { S.docs[p] = { d: v.d, at: v.at || 0 }; changed.push(p) }
    }
    if (changed.length) { save(S); notify(changed) }
    return changed.length;
  };

  // "Save a file": the share sheet on iPhone (AirDrop, Save to Files), else a download.
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return } catch (e) { if (e.name === 'AbortError') return } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 4000);
    }
  };

  self.TossponStore = { all: () => load().docs, merge, put, get: p => clone(load().docs[p]?.d), downloads };
  self.claude = {
    ...(self.claude || {}),
    use: n => n === 'db' ? Promise.resolve(db) : n === 'downloads' ? Promise.resolve(downloads) : Promise.reject(new Error('Not available in the app'))
  };
})();
