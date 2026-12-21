/** Persistenza locale dei dati di lavoro (viaggi, autisti manuali, anagrafiche, impostazioni). Solo su questo dispositivo (IndexedDB). I dati derivati da LTS (soggetti a revoca della sessione) NON vengono salvati: si applica la stessa separazione di `wipe`. */
import { wipe } from './lts-import.mjs';
export const VERSIONE = 2, VERSIONI = [1, 2], CHIAVI = { stato: 'state', prec: 'prev', nonvuoto: 'nonvuoto' };
const arr = v => (Array.isArray(v) ? v : []), obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const SALVA_CFG = c => structuredClone(obj(c));
const uuid = () => crypto.randomUUID?.() ?? 'u-' + Date.now().toString(36) + Math.random().toString(36).slice(2);
const ordina = (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x), hashObj = o => { const j = JSON.stringify(o, ordina); let h = 0x811c9dc5; for (let i = 0; i < j.length; i++) { h ^= j.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
const hashTrip = t => { const { uid, uv, lu, mod, _h, ...r } = t; return hashObj(r); };
/** Identità canonica dei viaggi LEGACY (senza marcatore `uv`): uid = f(uid grezzo, numerazione), dipende SOLO da quei due valori, mai dall'ordine o dalla composizione dello snapshot; l'uid grezzo resta in `lu` per tradurre le vecchie lapidi. Idempotente (il marcatore evita una seconda derivazione). */
const canonUid = (raw, id) => uuidDa('L|' + (raw ?? '') + '|' + id);
const tombE = v => { try { const o = JSON.parse(v); return { d: String(o.d ?? ''), e: arr(o.e).map(String) }; } catch { return { d: String(v), e: [] }; } };
const unisciTomba = (T, k, v) => { if (!(k in T)) { T[k] = v; return; } if (k[0] !== 'x') return; const a = tombE(T[k]), b = tombE(v); T[k] = JSON.stringify({ d: a.d > b.d ? a.d : b.d, e: [...new Set([...a.e, ...b.e])].sort() }); };
/** Migra viaggi e lapidi legacy. Una vecchia lapide `t:U` diventa `x:U` con le eccezioni (numerazioni dei viaggi con lo stesso uid grezzo ancora presenti nella stessa lista: sono i sopravvissuti di una duplicazione). */
export function migraViaggi(trips, tomb, anche = false) {
  const da = trips.filter(t => !t.uv && (t.uid || anche)), gruppi = {};
  for (const t of da) if (t.uid) (gruppi[t.uid] ||= []).push(t.id);
  if (tomb) for (const [k, v] of Object.entries(tomb)) if (k.startsWith('t:')) { const U = k.slice(2); delete tomb[k]; unisciTomba(tomb, 'x:' + U, JSON.stringify({ d: typeof v === 'string' ? v : '', e: gruppi[U] ?? [] })); }
  for (const t of da) { t.lu = t.uid || ''; t.uid = canonUid(t.uid, t.id); t.uv = 2; }
  return da.length;
}
const mortoT = (tomb, t) => !!t && (('u:' + t.uid) in tomb || (t.lu && ('x:' + t.lu) in tomb && !tombE(tomb['x:' + t.lu]).e.includes(t.id)) || (t.lu === '' && ('i:' + t.id) in tomb));
/** Identificativo interno immutabile (uid) assegnato alla creazione; `id` (V0001…) è solo la numerazione visualizzata. `mod` = ultima modifica (per risolvere i conflitti), `_h` = impronta dell'ultimo contenuto salvato. */
const uuidDa = seme => { const h = n => hashObj(n + '|' + seme).padStart(8, '0').slice(-8); const x = h('a') + h('b') + h('c') + h('d'); return `${x.slice(0, 8)}-${x.slice(8, 12)}-4${x.slice(13, 16)}-8${x.slice(17, 20)}-${x.slice(20, 32)}`; };
const numId = id => (/^V(\d+)$/.exec(id) ? +RegExp.$1 : Infinity);
/** Ripara gli uid duplicati (archivi scritti prima della correzione della duplicazione): tiene l'uid originale al viaggio con la numerazione più bassa e dà agli altri un uid DERIVATO in modo deterministico da (uid, id) → la riparazione è idempotente e identica in ogni archivio/scheda. Nessun viaggio viene perso; i riferimenti usano `id` e restano validi. Una lapide su un uid duplicato è ambigua e viene tolta (i viaggi presenti sono vivi). */
export function normalizzaUid(trips, tomb) {
  const per = new Map(); for (const t of trips) if (t.uid) (per.get(t.uid) ?? per.set(t.uid, []).get(t.uid)).push(t);
  let n = 0; for (const [uid, g] of per) { if (g.length < 2) continue; g.sort((a, b) => numId(a.id) - numId(b.id) || String(a.id).localeCompare(String(b.id))); if (tomb) delete tomb['t:' + uid]; g.slice(1).forEach((t, i) => { t.uid = uuidDa(uid + '|' + t.id + '|' + i); delete t._h; n++; }); }
  return n;
}
export function marca(S, ora = new Date().toISOString()) { const tutti = [...S.trips, ...(S.sospesi ?? [])]; migraViaggi(tutti, S.tomb ||= {}); for (const t of tutti) { if (!t.uid) { t.uid = uuid(); t.uv = 2; } } normalizzaUid(tutti, S.tomb); for (const t of tutti) { const h = hashTrip(t); if (t._h !== h) { t._h = h; t.mod = ora; } } }
export const tomba = (S, tipo, chiave, id) => { const ora = new Date().toISOString(); if (chiave != null) (S.tomb ||= {})[(tipo === 't' ? 'u' : tipo) + ':' + chiave] = ora; if (tipo === 't' && id != null) (S.tomb ||= {})['i:' + id] = ora; };

/** Istantanea dei soli dati locali: i dati LTS vengono tolti (viaggi che li toccano → `sospesi`, senza nomi dei clienti LTS). */
/** Programmazione approvata: approvazione + assegnazioni + firme confermate. Prevale l'approvazione più recente; una revoca (`revocata`) invalida le approvazioni non successive. Si limita ai viaggi vivi: i riferimenti a dati rimossi (anche per revoca LTS) cadono. */
const progDi = (S, lite) => { const ids = new Set(lite.trips.map(t => t.id)), dr = new Set(lite.drivers.map(d => d.id)), rev = String(S.revocata ?? ''); let persi = 0; const as = Object.fromEntries(Object.entries(obj(S.assign)).filter(([k, d]) => { const ok = ids.has(k) && dr.has(d); if (!ok && ids.has(k) !== false) persi++; return ok; })), cf = Object.fromEntries(Object.entries(obj(S.conf53)).filter(([k]) => ids.has(k))); const ok = S.approval && typeof S.approval.hash === 'string' && rev < String(S.approval.at ?? '') && !persi; return { approval: ok ? { hash: S.approval.hash, at: String(S.approval.at ?? '') } : null, assign: structuredClone(as), conf53: structuredClone(cf), revocata: rev, piano: ok && S.pianoApprovato?.hash === S.approval.hash && S.pianoApprovato.plan ? structuredClone(S.pianoApprovato) : null }; };
export const sanProg = p => { const o = obj(p), a = o.approval && typeof o.approval.hash === 'string' ? { hash: o.approval.hash, at: String(o.approval.at ?? '') } : null; return { approval: a, assign: structuredClone(obj(o.assign)), conf53: structuredClone(obj(o.conf53)), revocata: typeof o.revocata === 'string' ? o.revocata : '', piano: a && o.piano?.hash === a.hash && o.piano.plan && typeof o.piano.plan === 'object' ? structuredClone(o.piano) : null }; };
/** Revoca dell'approvazione (rigenerazione o modifica): le conferme per viaggio restano; le approvazioni non successive alla revoca non rinascono da altre schede. */
export const revocaApprovazione = (S, ora = new Date().toISOString()) => { S.revocata = ora; S.approval = null; S.pianoApprovato = null; };
function unisciProg(S, p) {
  p = sanProg(p); const ids = new Set([...S.trips, ...(S.sospesi ?? [])].map(t => t.id)), f = o => Object.fromEntries(Object.entries(o).filter(([k]) => ids.has(k)));
  const primo = !S.approval && !Object.keys(S.conf53 ?? {}).length && !S.assign;
  if (String(p.revocata) > String(S.revocata ?? '')) S.revocata = p.revocata;
  if (S.approval && String(S.revocata ?? '') >= String(S.approval.at ?? '')) { S.approval = null; S.pianoApprovato = null; }
  const piuNuova = p.approval && String(p.approval.at) > String(S.revocata ?? '') && (!S.approval || String(p.approval.at) > String(S.approval.at));
  if (piuNuova) { S.approval = p.approval; S.assign = f(p.assign); S.conf53 = f(p.conf53); S.pianoApprovato = p.piano; } else if (primo) { if (Object.keys(p.assign).length) S.assign = f(p.assign); S.conf53 = f(p.conf53); }
}
export function snapshot(S) {
  marca(S);
  const lite = structuredClone({ cfg: SALVA_CFG(S.cfg), locations: S.locations, tt: S.tt, drivers: S.drivers, inattivi: S.inattivi ?? [], trips: S.trips, sospesi: S.sospesi ?? [], seq: S.seq, locks: S.locks ?? {}, priv: S.priv ?? { loc: {}, tt: {}, prof: {} }, learn: S.learn, adv: S.adv, etaQ: S.etaQ, tomb: S.tomb ?? {}, live: null, plan: null, approval: null, derived: {}, extraBlock: [] });
  wipe(lite);
  return { v: VERSIONE, salvato: new Date().toISOString(), tomb: lite.tomb, cfg: lite.cfg, locations: lite.locations.filter(l => l.fonte !== 'lts'), tt: lite.tt, drivers: lite.drivers, trips: lite.trips, sospesi: lite.sospesi, seq: lite.seq, locks: lite.locks, learn: lite.learn, adv: lite.adv, etaQ: lite.etaQ, prog: progDi(S, lite) };
}
const META = ['salvato', 'id', 'rev', 'writer', 'sum'];
/** Somma di controllo (FNV-1a) del solo contenuto: rileva copie troncate o alterate. */
export const somma = o => { const c = { ...o }; for (const k of META) delete c[k]; const j = JSON.stringify(c); let h = 0x811c9dc5; for (let i = 0; i < j.length; i++) { h ^= j.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
export const conMeta = (snap, { rev, writer }) => { const o = { ...snap, id: (crypto.randomUUID?.() ?? Date.now() + '-' + Math.random()), rev, writer }; o.sum = somma(o); return o; };
/** Validazione di ciò che arriva da IndexedDB/file: scarta il malformato e i dati LTS (revoca), senza lanciare. */
export function sanitize(raw) {
  if (!raw || typeof raw !== 'object' || !VERSIONI.includes(raw.v)) return null;
  if (raw.sum !== undefined && raw.sum !== somma(raw)) return null;
  const ok = x => x && typeof x === 'object' && typeof x.id === 'string';
  const lite = structuredClone({ tomb: Object.fromEntries(Object.entries(obj(raw.tomb)).filter(([k, v]) => typeof k === 'string' && typeof v === 'string')), cfg: obj(raw.cfg), locations: arr(raw.locations).filter(l => ok(l) && typeof l.nome === 'string'), tt: obj(raw.tt), drivers: arr(raw.drivers).filter(d => ok(d) && typeof d.nome === 'string'), trips: arr(raw.trips).filter(ok), sospesi: arr(raw.sospesi).filter(ok), locks: obj(raw.locks), inattivi: [] });
  for (const k of Object.keys(lite.tt)) if (!lite.tt[k] || typeof lite.tt[k] !== 'object') delete lite.tt[k];
  if (raw.v === 1) delete lite.cfg.navettaValue;
  wipe(lite);
  for (const t of lite.sospesi) delete t.vlts;
  migraViaggi([...lite.trips, ...lite.sospesi], lite.tomb, true); normalizzaUid([...lite.trips, ...lite.sospesi], lite.tomb);
  return { v: VERSIONE, salvato: String(raw.salvato ?? ''), tomb: lite.tomb, id: raw.id, rev: Number.isFinite(+raw.rev) ? +raw.rev : 0, writer: raw.writer, cfg: lite.cfg, locations: lite.locations, tt: lite.tt, drivers: lite.drivers, trips: lite.trips, sospesi: lite.sospesi, seq: Number.isFinite(+raw.seq) ? +raw.seq : 1, locks: lite.locks, learn: raw.learn, adv: raw.adv, etaQ: raw.etaQ, prog: sanProg(raw.prog) };
}
export const conteggi = s => ({ viaggi: s.trips.length + s.sospesi.length, autisti: s.drivers.length, strutture: s.locations.length });
export const haContenuto = s => !!s && (s.trips.length + s.sospesi.length + s.drivers.length > 0);
const modDi = t => String(t?.mod ?? '');
/** Copia di un viaggio con NUOVO uid e nuova numerazione; l'originale resta invariato. */
export const clona = (t, id) => { const { uid, uv, lu, mod, _h, ...r } = t; return { ...r, id, uid: uuid(), uv: 2 }; };
/** Rinomina la numerazione visualizzata di un viaggio aggiornando i riferimenti (blocchi, assegnazioni, collegamenti). L'uid non cambia. */
function rinomina(S, t, nuovo) { const v = t.id, puliti = S.trips.filter(x => x._h === hashTrip(x)); t.id = nuovo; if (S.locks && v in S.locks) { S.locks[nuovo] = S.locks[v]; delete S.locks[v]; } if (S.assign && v in S.assign) { S.assign[nuovo] = S.assign[v]; delete S.assign[v]; } for (const x of S.trips) if (x.md53?.a === v) x.md53.a = nuovo; for (const x of puliti) x._h = hashTrip(x); }
const prossimoId = S => { let n = Math.max(+S.seq || 1, 1); while (S.trips.some(t => t.id === 'V' + String(n).padStart(4, '0')) || (S.sospesi ?? []).some(t => t.id === 'V' + String(n).padStart(4, '0'))) n++; S.seq = n + 1; return 'V' + String(n).padStart(4, '0'); };
/** Unione dell'istantanea nello stato, con regole esplicite: (1) le lapidi (tombstone) vincono: ciò che è cancellato non ricompare e viene tolto anche qui; (2) stesso uid: la numerazione dello store è autorevole, il contenuto più recente (`mod`) vince, a parità vince il locale; (3) uid diversi con stessa numerazione: il viaggio locale non ancora salvato riceve un nuovo numero, nessuno è perso. Restituisce il resoconto dei conflitti. */
const piano = o => !!o && typeof o === 'object' && !Array.isArray(o), uguale = (a, b) => JSON.stringify(ordinato(a)) === JSON.stringify(ordinato(b));
/** Fusione a tre vie per campo (anche annidato): un campo non cambiato dall'altra parte rispetto alla base comune resta quello locale; se cambia solo dall'altra parte o da entrambe, prevale l'altra parte (come prima). Senza base: l'altra parte prevale campo per campo. */
export const fondiCampi = (loc, alt, base) => { const out = { ...loc }; for (const k of Object.keys(alt)) { const b = piano(base) ? base[k] : undefined; out[k] = piano(loc[k]) && piano(alt[k]) ? fondiCampi(loc[k], alt[k], piano(b) ? b : undefined) : b !== undefined && uguale(alt[k], b) ? loc[k] : alt[k]; } return out; };
/** `base`: ultima versione comune nota (stato salvato su cui si fondava questa copia), per riconciliare la configurazione senza perdere campi indipendenti. */
export function unisci(S, snap, base = null) {
  const rep = { aggiunti: 0, eliminati: 0, rinumerati: [], conflitti: [] }; if (!snap) return rep; snap = { ...snap, tomb: { ...snap.tomb }, trips: structuredClone(arr(snap.trips)), sospesi: structuredClone(arr(snap.sospesi)) };
  S.tomb ||= {}; S.sospesi ??= []; migraViaggi([...S.trips, ...S.sospesi], S.tomb); migraViaggi([...snap.trips, ...snap.sospesi], snap.tomb, true); normalizzaUid([...S.trips, ...S.sospesi], S.tomb); normalizzaUid([...snap.trips, ...snap.sospesi], snap.tomb);
  for (const [k, v] of Object.entries(snap.tomb)) unisciTomba(S.tomb, k, v);
  const morto = (tipo, k) => k != null && (tipo + ':' + k) in S.tomb, mortoV = t => mortoT(S.tomb, t);
  const n0 = S.trips.length, vivi0 = new Set(S.trips.map(t => t.id)), registraMorti = ts => { for (const t of ts) if (t.lu) S.tomb['i:' + t.id] ??= new Date().toISOString(); };
  registraMorti([...S.trips, ...S.sospesi].filter(mortoV)); S.trips = S.trips.filter(t => !mortoV(t)); S.sospesi = (S.sospesi ?? []).filter(t => !mortoV(t)); rep.eliminati += n0 - S.trips.length;
  registraMorti(snap.trips.filter(mortoV)); S.trips = S.trips.filter(t => !mortoV(t)); S.sospesi = S.sospesi.filter(t => !mortoV(t)); const pulisciRif = () => { for (const id of vivi0) if (!S.trips.some(t => t.id === id)) { delete S.locks?.[id]; delete S.assign?.[id]; for (const x of S.trips) if (x.md53?.a === id) delete x.md53; } };
  S.seq = Math.max(+S.seq || 1, snap.seq, ...S.trips.map(t => (/^V(\d+)$/.exec(t.id) ? +RegExp.$1 + 1 : 0)), ...snap.trips.map(t => (/^V(\d+)$/.exec(t.id) ? +RegExp.$1 + 1 : 0)));
  const remUid = new Set(snap.trips.map(t => t.uid).filter(Boolean)), mapId = {};
  for (const t of snap.trips) {
    if (mortoV(t)) continue;
    let l = (t.uid && S.trips.find(x => x.uid === t.uid)) || S.trips.find(x => x.id === t.id && (!x.uid || !t.uid || x.lu === '' || t.lu === ''));
    if (l) {
      if ((!l.uid || (l.lu === '' && t.lu !== '')) && t.uid) { l.uid = t.uid; l.uv = t.uv; if (t.lu !== undefined) l.lu = t.lu; }
      const diverso = (l._h ?? hashTrip(l)) !== (t._h ?? hashTrip(t)); let scelta = 'locale';
      const sporco = l._h !== hashTrip(l); if (diverso && !sporco && modDi(l) && (modDi(t) > modDi(l) || (modDi(t) === modDi(l) && String(t._h) > String(l._h)))) { const idx = S.trips.indexOf(l); S.trips[idx] = { ...t, id: l.id }; scelta = 'remoto'; l = S.trips[idx]; l._h = hashTrip(l); }
      if (diverso) rep.conflitti.push({ uid: t.uid, id: t.id, scelta: scelta === 'remoto' ? 'modifica più recente (altra scheda)' : 'modifica più recente (questa scheda)' });
      if (l.id !== t.id) { const clash = S.trips.find(x => x !== l && x.id === t.id); if (clash && !remUid.has(clash.uid)) { const nid = prossimoId(S); rep.rinumerati.push([clash.id, nid]); rinomina(S, clash, nid); } if (!S.trips.some(x => x !== l && x.id === t.id)) { const v = l.id; rinomina(S, l, t.id); mapId[v] = t.id; } }
      continue;
    }
    const clash = S.trips.find(x => x.id === t.id && x.uid !== t.uid);
    if (clash) { const nid = prossimoId(S); rep.rinumerati.push([clash.id, nid]); rinomina(S, clash, nid); }
    S.trips.push(t); rep.aggiunti++;
  }
  const hasS = new Set((S.sospesi ??= []).map(t => t.id)); for (const t of snap.sospesi) if (!hasS.has(t.id) && !mortoV(t)) S.sospesi.push(t);
  const nd = S.drivers.length; S.drivers = S.drivers.filter(d => !morto('d', d.id)); rep.eliminati += nd - S.drivers.length;
  const hasD = new Set(S.drivers.map(d => d.id)), nomi = new Set(S.drivers.map(d => String(d.nome).trim().toLowerCase())); const mapD = {}; for (const d of snap.drivers) { if (morto('d', d.id) || d.fonte === 'lts' || nomi.has(String(d.nome).trim().toLowerCase())) continue; if (hasD.has(d.id)) { let n = 1; while (hasD.has('M' + String(n).padStart(2, '0'))) n++; mapD[d.id] = 'M' + String(n).padStart(2, '0'); S.drivers.push({ ...d, id: mapD[d.id] }); hasD.add(mapD[d.id]); } else { S.drivers.push(d); hasD.add(d.id); } }
  const nl = S.locations.length; S.locations = S.locations.filter(l => l.fonte === 'lts' || !morto('l', l.id)); rep.eliminati += nl - S.locations.length;
  const hasL = new Set(S.locations.map(l => l.id)), hasN = new Set(S.locations.map(l => String(l.nome).trim().toLowerCase())); for (const l of snap.locations) if (!morto('l', l.id) && !hasL.has(l.id) && !hasN.has(String(l.nome).trim().toLowerCase())) S.locations.push(l);
  for (const l of snap.locations) { const i = S.locations.findIndex(x => x.id === l.id && x.fonte !== 'lts'); if (i >= 0) S.locations[i] = { ...S.locations[i], ...l }; }
  for (const [a, m] of Object.entries(snap.tt)) for (const [b, v] of Object.entries(obj(m))) if (Number.isFinite(v)) (S.tt[a] ||= {})[b] ??= v;
  for (const [k, v] of Object.entries(snap.locks)) { const kk = mapId[k] ?? k; if (S.trips.some(t => t.id === kk) && !(kk in S.locks)) S.locks[kk] = v?.autista && mapD[v.autista] ? { ...v, autista: mapD[v.autista] } : v; }
  S.seq = Math.max(+S.seq || 1, snap.seq, ...S.trips.map(t => (/^V(\d+)$/.exec(t.id) ? +RegExp.$1 + 1 : 0)));
  registraMorti(S.trips.filter(mortoV)); S.trips = S.trips.filter(t => !mortoV(t)); S.sospesi = S.sospesi.filter(t => !mortoV(t)); pulisciRif();
  unisciProg(S, snap.prog);
  S.cfg = base?.cfg && piano(snap.cfg) ? fondiCampi(S.cfg ?? {}, snap.cfg, base.cfg) : { ...S.cfg, ...snap.cfg }; for (const k of ['learn', 'adv', 'etaQ']) if (snap[k] !== undefined) S[k] = snap[k];
  return rep;
}
export function ripristina(S, snap) { unisci(S, snap); return S; }
/** Archivio IndexedDB con connessione tenuta aperta: la scrittura parte in modo sincrono (utile in `pagehide`) e in una sola transazione. */
export function idbWork(nome = 'lts-sp-work') {
  let db = null, aperto = null;
  const apri = () => aperto ??= new Promise((res, rej) => { const r = indexedDB.open(nome, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { db = r.result; db.onclose = () => { db = null; aperto = null; }; db.onversionchange = () => { db.close(); db = null; aperto = null; }; res(db); }; r.onerror = () => { aperto = null; rej(r.error); }; });
  const scrivi = (d, voci) => new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); for (const [k, v] of voci) t.objectStore('kv').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('transazione annullata')); });
  /** Transazione unica di lettura+scrittura: `fn(leggi)` riceve i valori correnti (chiavi richieste) e restituisce le voci da scrivere (o null). Atomica rispetto alle altre schede. */
  const tx = (chiavi, fn) => apri().then(d => new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'), os = t.objectStore('kv'), cur = {}; let n = chiavi.length, out; const fine = () => { try { out = fn(cur); if (out) for (const [k, v] of out) os.put(v, k); } catch (e) { try { t.abort(); } catch {} rej(e); } }; for (const k of chiavi) { const r = os.get(k); r.onsuccess = () => { cur[k] = r.result; if (!--n) fine(); }; } t.oncomplete = () => res(out ?? null); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('transazione annullata')); }));
  return { apri, tx, get: async k => { const d = await apri(); return new Promise((res, rej) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }, put: voci => db ? scrivi(db, voci) : apri().then(d => scrivi(d, voci)) };
}
/** Riserva se IndexedDB non è disponibile (navigazione privata): localStorage. */
export const lsStore = (nome = 'lts-sp-work-v1') => ({ async apri() {}, async get(k) { try { return JSON.parse(localStorage.getItem(nome + ':' + k) ?? 'null'); } catch { return null; } }, async put(voci) { for (const [k, v] of voci) localStorage.setItem(nome + ':' + k, JSON.stringify(v)); }, async tx(chiavi, fn) { const cur = {}; for (const k of chiavi) cur[k] = await this.get(k); const out = fn(cur); if (out) await this.put(out); return out ?? null; } });
const ordinato = (v) => (Array.isArray(v) ? v.map(ordinato) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, ordinato(v[k])])) : v), perChiave = f => (x, y) => (f(x) < f(y) ? -1 : f(x) > f(y) ? 1 : 0);
/** Contenuto di un documento per il confronto «è cambiato?»: indipendente dall'ordine di viaggi/autisti/strutture e delle chiavi (altrimenti schede con ordine diverso si riscrivono a vicenda all'infinito). */
const contenuto = o => { const s = sanitize({ ...o, sum: undefined }); return JSON.stringify(ordinato({ ...s, trips: [...s.trips].sort(perChiave(t => t.uid ?? t.id)), sospesi: [...s.sospesi].sort(perChiave(t => t.uid ?? t.id)), drivers: [...s.drivers].sort(perChiave(d => d.id)), locations: [...s.locations].sort(perChiave(l => l.id)), ...Object.fromEntries(META.map(k => [k, ''])) })); };
/** Salvataggio con revisioni e confronto-e-scrittura in UNA transazione: se un'altra scheda ha scritto una revisione più recente di quella vista da questa, NON si scrive e si restituisce `{ conflitto }` (l'istantanea più recente) da unire. `cache` = { cur, rev, writer }. Precedente e ultima copia con dati ruotano nella stessa transazione. */
export async function salva(store, snap, cache, extra = null) {
  if (cache.cur && contenuto(cache.cur) === contenuto(snap)) { if (extra) await store.tx(extra.chiavi, cur => extra.fn(cur)); return false; }
  cache.writer ??= (crypto.randomUUID?.() ?? String(Math.random()));
  let scritto = null, conflitto = null;
  await store.tx([CHIAVI.stato, CHIAVI.prec, CHIAVI.nonvuoto, ...(extra?.chiavi ?? [])], cur => {
    const st = sanitize(cur[CHIAVI.stato]), rv = st?.rev ?? 0;
    if (cur[CHIAVI.stato] && st && rv > (cache.rev ?? 0) && st.writer !== cache.writer) { conflitto = st; return null; }
    const nuovo = conMeta(snap, { rev: Math.max(rv, cache.rev ?? 0) + 1, writer: cache.writer }), voci = [];
    if (st) { voci.push([CHIAVI.prec, cur[CHIAVI.stato]]); if (haContenuto(st)) voci.push([CHIAVI.nonvuoto, cur[CHIAVI.stato]]); }
    voci.push([CHIAVI.stato, nuovo]); scritto = nuovo; if (extra) voci.push(...(extra.fn(cur) ?? [])); return voci;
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
const canon = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([x]) => !META.includes(x) && v[x] !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
/** Riscrive stato e copie di sicurezza già presenti nell'archivio eliminando ciò che deriva da LTS (anche da copie scritte da versioni precedenti). Atomico; le copie illeggibili restano com'erano. */
export async function ripulisci(store) {
  const tutte = [CHIAVI.stato, CHIAVI.prec, CHIAVI.nonvuoto];
  return store.tx(tutte, cur => { const voci = []; for (const k of tutte) { const raw = cur[k]; if (!raw || (raw.sum !== undefined && raw.sum !== somma(raw))) continue; const pulito = sanitize({ ...raw, sum: undefined }); if (!pulito) continue; const nuovo = { ...pulito, id: raw.id, rev: raw.rev ?? 0, writer: raw.writer, salvato: raw.salvato ?? pulito.salvato }; nuovo.sum = somma(nuovo); if (canon(nuovo) !== canon(raw)) voci.push([k, nuovo]); } return voci.length ? voci : null; });
}
