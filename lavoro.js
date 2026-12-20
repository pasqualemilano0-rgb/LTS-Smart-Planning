/** Persistenza locale dei dati di lavoro (viaggi, autisti manuali, anagrafiche, impostazioni). Solo su questo dispositivo (IndexedDB). I dati derivati da LTS (soggetti a revoca della sessione) NON vengono salvati: si applica la stessa separazione di `wipe`. */
import { wipe } from './lts-import.mjs';
export const VERSIONE = 1, CHIAVI = { stato: 'state', prec: 'prev', nonvuoto: 'nonvuoto' };
const arr = v => (Array.isArray(v) ? v : []), obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const SALVA_CFG = c => { const o = structuredClone(obj(c)); delete o.navettaLts; return o; };

/** Istantanea dei soli dati locali: i dati LTS vengono tolti (viaggi che li toccano → `sospesi`, senza nomi dei clienti LTS). */
export function snapshot(S) {
  const lite = structuredClone({ cfg: SALVA_CFG(S.cfg), locations: S.locations, tt: S.tt, drivers: S.drivers, inattivi: S.inattivi ?? [], trips: S.trips, sospesi: S.sospesi ?? [], seq: S.seq, locks: S.locks ?? {}, priv: S.priv ?? { loc: {}, tt: {}, prof: {} }, learn: S.learn, adv: S.adv, etaQ: S.etaQ, live: null, plan: null, approval: null, derived: {}, extraBlock: [] });
  wipe(lite);
  return { v: VERSIONE, salvato: new Date().toISOString(), cfg: lite.cfg, locations: lite.locations.filter(l => l.fonte !== 'lts'), tt: lite.tt, drivers: lite.drivers, trips: lite.trips, sospesi: lite.sospesi, seq: lite.seq, locks: lite.locks, learn: lite.learn, adv: lite.adv, etaQ: lite.etaQ };
}
const META = ['salvato', 'id', 'rev', 'writer', 'sum'];
/** Somma di controllo (FNV-1a) del solo contenuto: rileva copie troncate o alterate. */
export const somma = o => { const c = { ...o }; for (const k of META) delete c[k]; const j = JSON.stringify(c); let h = 0x811c9dc5; for (let i = 0; i < j.length; i++) { h ^= j.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
export const conMeta = (snap, { rev, writer }) => { const o = { ...snap, id: (crypto.randomUUID?.() ?? Date.now() + '-' + Math.random()), rev, writer }; o.sum = somma(o); return o; };
/** Validazione di ciò che arriva da IndexedDB/file: scarta il malformato e i dati LTS (revoca), senza lanciare. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== VERSIONE) return null;
  if (raw.sum !== undefined && raw.sum !== somma(raw)) return null;
  const ok = x => x && typeof x === 'object' && typeof x.id === 'string';
  const lite = structuredClone({ cfg: obj(raw.cfg), locations: arr(raw.locations).filter(l => ok(l) && typeof l.nome === 'string'), tt: obj(raw.tt), drivers: arr(raw.drivers).filter(d => ok(d) && typeof d.nome === 'string'), trips: arr(raw.trips).filter(ok), sospesi: arr(raw.sospesi).filter(ok), locks: obj(raw.locks), inattivi: [] });
  for (const k of Object.keys(lite.tt)) if (!lite.tt[k] || typeof lite.tt[k] !== 'object') delete lite.tt[k];
  wipe(lite);
  for (const t of lite.sospesi) delete t.vlts;
  return { v: VERSIONE, salvato: String(raw.salvato ?? ''), id: raw.id, rev: Number.isFinite(+raw.rev) ? +raw.rev : 0, writer: raw.writer, cfg: lite.cfg, locations: lite.locations, tt: lite.tt, drivers: lite.drivers, trips: lite.trips, sospesi: lite.sospesi, seq: Number.isFinite(+raw.seq) ? +raw.seq : 1, locks: lite.locks, learn: raw.learn, adv: raw.adv, etaQ: raw.etaQ };
}
export const conteggi = s => ({ viaggi: s.trips.length + s.sospesi.length, autisti: s.drivers.length, strutture: s.locations.length });
export const haContenuto = s => !!s && (s.trips.length + s.sospesi.length + s.drivers.length > 0);
/** Applica l'istantanea allo stato: aggiunge senza mai sovrascrivere ciò che è già presente (dati LTS inclusi). */
export function ripristina(S, snap) {
  if (!snap) return S;
  const hasT = new Set(S.trips.map(t => t.id)); for (const t of snap.trips) if (!hasT.has(t.id)) S.trips.push(t);
  const hasS = new Set((S.sospesi ??= []).map(t => t.id)); for (const t of snap.sospesi) if (!hasS.has(t.id)) S.sospesi.push(t);
  const hasD = new Set(S.drivers.map(d => d.id)), nomi = new Set(S.drivers.map(d => String(d.nome).trim().toLowerCase())); for (const d of snap.drivers) if (!hasD.has(d.id) && !nomi.has(String(d.nome).trim().toLowerCase()) && d.fonte !== 'lts') S.drivers.push(d);
  const hasL = new Set(S.locations.map(l => l.id)), hasN = new Set(S.locations.map(l => String(l.nome).trim().toLowerCase())); for (const l of snap.locations) if (!hasL.has(l.id) && !hasN.has(String(l.nome).trim().toLowerCase())) S.locations.push(l);
  for (const l of snap.locations) { const i = S.locations.findIndex(x => x.id === l.id && x.fonte !== 'lts'); if (i >= 0) S.locations[i] = { ...S.locations[i], ...l }; }
  for (const [a, m] of Object.entries(snap.tt)) for (const [b, v] of Object.entries(obj(m))) if (Number.isFinite(v)) (S.tt[a] ||= {})[b] ??= v;
  for (const [k, v] of Object.entries(snap.locks)) if (S.trips.some(t => t.id === k) && !(k in S.locks)) S.locks[k] = v;
  S.seq = Math.max(+S.seq || 1, snap.seq, ...S.trips.map(t => (/^V(\d+)$/.exec(t.id) ? +RegExp.$1 + 1 : 0)));
  S.cfg = { ...S.cfg, ...snap.cfg }; for (const k of ['learn', 'adv', 'etaQ']) if (snap[k] !== undefined) S[k] = snap[k];
  return S;
}
/** Archivio IndexedDB con connessione tenuta aperta: la scrittura parte in modo sincrono (utile in `pagehide`) e in una sola transazione. */
export function idbWork(nome = 'lts-sp-work') {
  let db = null, aperto = null;
  const apri = () => aperto ??= new Promise((res, rej) => { const r = indexedDB.open(nome, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { db = r.result; db.onclose = () => { db = null; aperto = null; }; db.onversionchange = () => { db.close(); db = null; aperto = null; }; res(db); }; r.onerror = () => { aperto = null; rej(r.error); }; });
  const scrivi = (d, voci) => new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); for (const [k, v] of voci) t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('transazione annullata')); });
  /** Transazione unica di lettura+scrittura: `fn(leggi)` riceve i valori correnti (chiavi richieste) e restituisce le voci da scrivere (o null). Atomica rispetto alle altre schede. */
  const tx = (chiavi, fn) => apri().then(d => new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'), os = t.objectStore('kv'), cur = {}; let n = chiavi.length, out; const fine = () => { out = fn(cur); if (out) for (const [k, v] of out) os.put(v, k); }; for (const k of chiavi) { const r = os.get(k); r.onsuccess = () => { cur[k] = r.result; if (!--n) fine(); }; } t.oncomplete = () => res(out ?? null); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('transazione annullata')); }));
  return { apri, tx, get: async k => { const d = await apri(); return new Promise((res, rej) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }, put: voci => db ? scrivi(db, voci) : apri().then(d => scrivi(d, voci)) };
}
/** Riserva se IndexedDB non è disponibile (navigazione privata): localStorage. */
export const lsStore = (nome = 'lts-sp-work-v1') => ({ async apri() {}, async get(k) { try { return JSON.parse(localStorage.getItem(nome + ':' + k) ?? 'null'); } catch { return null; } }, async put(voci) { for (const [k, v] of voci) localStorage.setItem(nome + ':' + k, JSON.stringify(v)); }, async tx(chiavi, fn) { const cur = {}; for (const k of chiavi) cur[k] = await this.get(k); const out = fn(cur); if (out) await this.put(out); return out ?? null; } });
const contenuto = o => JSON.stringify({ ...sanitize({ ...o, sum: undefined }), ...Object.fromEntries(META.map(k => [k, ''])) });
/** Salvataggio con revisioni e confronto-e-scrittura in UNA transazione: se un'altra scheda ha scritto una revisione più recente di quella vista da questa, NON si scrive e si restituisce `{ conflitto }` (l'istantanea più recente) da unire. `cache` = { cur, rev, writer }. Precedente e ultima copia con dati ruotano nella stessa transazione. */
export async function salva(store, snap, cache) {
  if (cache.cur && contenuto(cache.cur) === contenuto(snap)) return false;
  cache.writer ??= (crypto.randomUUID?.() ?? String(Math.random()));
  let scritto = null, conflitto = null;
  await store.tx([CHIAVI.stato, CHIAVI.prec, CHIAVI.nonvuoto], cur => {
    const st = sanitize(cur[CHIAVI.stato]), rv = st?.rev ?? 0;
    if (cur[CHIAVI.stato] && st && rv > (cache.rev ?? 0) && st.writer !== cache.writer) { conflitto = st; return null; }
    const nuovo = conMeta(snap, { rev: Math.max(rv, cache.rev ?? 0) + 1, writer: cache.writer }), voci = [];
    if (st) { voci.push([CHIAVI.prec, cur[CHIAVI.stato]]); if (haContenuto(st)) voci.push([CHIAVI.nonvuoto, cur[CHIAVI.stato]]); }
    voci.push([CHIAVI.stato, nuovo]); scritto = nuovo; return voci;
  });
  if (conflitto) return { conflitto };
  cache.cur = scritto; cache.rev = scritto.rev; return true;
}
/** Legge la copia migliore: stato corrente, altrimenti precedente, altrimenti ultima con dati (se la somma di controllo non torna). */
export async function carica(store, chiave = CHIAVI.stato) {
  const s = sanitize(await store.get(chiave)); if (s || chiave !== CHIAVI.stato) return s;
  for (const k of [CHIAVI.prec, CHIAVI.nonvuoto]) { const r = sanitize(await store.get(k)); if (r) return r; }
  return null;
}
/** Recupero dei vecchi dati: chiave storica `lts-smart-planning-v1` (non più cancellata) e profili autista del catalogo memoria (solo il nome normalizzato è noto). */
export function daLegacy(txt) { try { const o = JSON.parse(txt); return sanitize({ v: VERSIONE, salvato: '', cfg: o.cfg, locations: [], tt: {}, drivers: arr(o.drivers), trips: arr(o.trips), sospesi: [], seq: o.seq, locks: o.locks }); } catch { return null; } }
export const autistiDaProfili = (profili, drivers) => { const nomi = new Set(drivers.map(d => String(d.nome).toUpperCase().replace(/\s+/g, ' ').trim())); return profili.filter(p => p?.k && !p.aut && !p.agg && !p.prd && !p.cmp && !p.sos && !p.cmb && !nomi.has(String(p.k).toUpperCase().replace(/\s+/g, ' ').trim())).map((p, i) => ({ id: 'R' + String(i + 1).padStart(2, '0'), nome: String(p.k).toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()), base: null, formati: p.formati?.length ? p.formati : ['20', '40', '40HC', '45'], compagnie: p.compagnie ?? [], recuperato: true })); };
