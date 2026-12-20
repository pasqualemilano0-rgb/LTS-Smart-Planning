/** Memoria logistica con scritture ATOMICHE e merge a tre vie (base = ultimo stato visto da questa scheda, locale, archivio). Ogni salvataggio è UNA transazione IndexedDB di lettura-modifica-scrittura: nessuna scheda sovrascrive con un array o un catalogo obsoleto, per tutte le categorie. */
import { Memory, idbStore } from './memory.js';
const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const chiave = x => (x && typeof x === 'object' && x.id !== undefined ? 'i:' + x.id : 'j:' + JSON.stringify(x));
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
/** Liste: elementi per id, aggiunte e rimozioni di ENTRAMBE le parti si conservano; oggetti: campo per campo; scalari: vince il locale se è cambiato, altrimenti l'archivio. */
export function unisci3(base, loc, rem) {
  if (eq(loc, base)) return rem; if (eq(rem, base) || eq(loc, rem)) return loc;
  if (Array.isArray(loc) && Array.isArray(rem)) {
    const b = new Map((Array.isArray(base) ? base : []).map(x => [chiave(x), x])), l = new Map(loc.map(x => [chiave(x), x])), r = new Map(rem.map(x => [chiave(x), x])), out = [];
    for (const [k, rx] of r) { if (l.has(k)) out.push(b.has(k) ? unisci3(b.get(k), l.get(k), rx) : unisci3(undefined, l.get(k), rx)); else if (!b.has(k)) out.push(rx); }
    for (const [k, lx] of l) if (!r.has(k) && !b.has(k)) out.push(lx);
    return out;
  }
  if (plain(loc) && plain(rem)) { const o = {}; for (const k of new Set([...Object.keys(loc), ...Object.keys(rem)])) { const v = unisci3(base?.[k], loc[k], rem[k]); if (v !== undefined) o[k] = v; } return o; }
  return loc;
}
const campoChiave = o => (o?.dati && Object.keys(o).find(k => !['id', 'tipo', 'origine', 'ts', 'dati'].includes(k) && o[k] === o.dati.id)) || null;
export function unisciObs(base, loc, rem) {
  const b = new Map(base.map(o => [o.id, o])), l = new Map(loc.map(o => [o.id, o])), out = [];
  for (const r of rem) { const x = l.get(r.id); if (!x) { out.push(r); continue; } const m = unisci3(b.get(r.id), x, r); if (x.annullata || r.annullata) m.annullata = true; out.push(m); }
  const ids = new Set(rem.map(o => o.id));
  for (const x of loc) {
    if (ids.has(x.id) || b.has(x.id)) continue;
    const kf = x.tipo && campoChiave(x); let n = x;
    if (kf) { const testa = a => { for (let i = a.length - 1; i >= 0; i--) if (a[i].tipo === x.tipo && a[i][kf] === x[kf] && !a[i].annullata && a[i].dati) return a[i]; return null; }, h0 = testa(base), h1 = testa(out); if (h1 && h1.id !== h0?.id) n = { ...x, dati: unisci3(h0?.dati, x.dati, h1.dati) }; }
    out.push(n);
  }
  return out;
}
/** Archivio con transazione di lettura-modifica-scrittura (`update`). */
export function idbAtomico(name) {
  const base = idbStore(name), open = () => new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return { ...base, update: (k, f) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv'); let out; const g = s.get(k); g.onsuccess = () => { try { out = f(g.result); s.put(out, k); } catch (e) { try { t.abort(); } catch {} db.close(); rej(e); } }; t.oncomplete = () => { db.close(); res(out); }; t.onerror = t.onabort = () => { db.close(); rej(t.error || new Error('transazione annullata')); }; })) };
}
export const memAtomico = st => { let c = Promise.resolve(); return { ...st, update: (k, f) => (c = c.then(async () => { const v = f(await st.get(k)); await st.set(k, v); return v; }, () => 0)) }; };
export class MemoriaAtomica extends Memory {
  constructor(store, o) { super(store, o); this._cat = Promise.resolve(); }
  async load() { await super.load(); this._ref = this.obs; this._base = clone(this.obs); return this; }
  save() { this.inval(); const p = this._cat.then(() => this._scrivi()); this._cat = p.catch(() => {}); return p; }
  sync() { return this.save(); }
  /** Trasformazione atomica dell'archivio AGGIORNATO: `fn(obs)` riceve le osservazioni correnti dell'archivio (dopo aver integrato le modifiche locali) e restituisce il nuovo elenco, in UNA transazione. Non dipende dal catalogo locale della scheda. */
  trasforma(fn) { this.inval(); const p = this._cat.then(() => this._scrivi(fn)); this._cat = p.catch(() => {}); return p; }
  async _scrivi(fn) {
    const rimpiazzo = this.obs !== this._ref, snap = clone(this.obs), base = this._base ?? [];
    const out = await this.store.update('obs', rem => { const m = rimpiazzo ? snap : unisciObs(base, snap, rem || []); return fn ? fn(m) : m; });
    const s0 = new Map(snap.map(o => [o.id, JSON.stringify(o)])), durante = this.obs.filter(o => !s0.has(o.id) || JSON.stringify(o) !== s0.get(o.id)), idD = new Set(durante.map(o => o.id));
    this._ref = this.obs; this.obs.splice(0, this.obs.length, ...out.filter(o => !idD.has(o.id)), ...durante); this._base = clone(out);
    this.seq = this.obs.reduce((m, o) => Math.max(m, parseInt(o.id.slice(1), 10) || 0), this.seq); this.inval();
    if (durante.length) await this._scrivi();
    return out;
  }
}
