/** V6.0 DATA CORE — unico archivio IndexedDB transazionale (`lts-sp-core`, object store `kv`) per dati di lavoro, memoria logistica, backup e diario. Ogni scrittura passa da qui (`idbCore`/`memCore`); la serializzazione delle scritture, la verifica delle invarianti e la riparazione dei riferimenti sono centralizzate in `Archivio`. Nessun dato è mai cancellato dall'archivio per migrazione: i vecchi archivi restano come sorgente di rollback. */
import { snapshot, sanitize, unisci, salva, carica, conMeta, somma, haContenuto } from './lavoro.js';
import { dimenticaInObs } from './appr53.mjs';

export const NOME_CORE = 'lts-sp-core', NS = { lavoro: 'w:', memoria: 'm:', backup: 'b:', meta: 'x:', diario: 'd:' };

/** Archivio chiave→valore con transazione di lettura-modifica-scrittura su chiavi arbitrarie. */
export function idbCore(nome = NOME_CORE) {
  let db = null, aperto = null;
  const apri = () => aperto ??= new Promise((res, rej) => { const r = indexedDB.open(nome, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { db = r.result; db.onclose = () => { db = null; aperto = null; }; db.onversionchange = () => { db.close(); db = null; aperto = null; }; res(db); }; r.onerror = () => { aperto = null; rej(r.error); }; });
  const run = (modo, f) => apri().then(d => new Promise((res, rej) => { const t = d.transaction('kv', modo), os = t.objectStore('kv'); let out; try { out = f(os, t); } catch (e) { try { t.abort(); } catch {} return rej(e); } t.oncomplete = () => res(out && typeof out === 'object' && 'result' in out ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('transazione annullata')); }));
  const tx = (chiavi, fn) => apri().then(d => new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'), os = t.objectStore('kv'), cur = {}; let n = chiavi.length, out; const fine = () => { try { out = fn(cur); if (out) for (const [k, v] of out) os.put(v, k); } catch (e) { try { t.abort(); } catch {} rej(e); } }; if (!n) fine(); for (const k of chiavi) { const r = os.get(k); r.onsuccess = () => { cur[k] = r.result; if (!--n) fine(); }; } t.oncomplete = () => res(out ?? null); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('transazione annullata')); }));
  return { apri, tx, get: k => run('readonly', os => os.get(k)), put: voci => run('readwrite', os => { for (const [k, v] of voci) os.put(v, k); }), del: k => run('readwrite', os => os.delete(k)), chiavi: () => run('readonly', os => os.getAllKeys()) };
}

/** Equivalente in memoria (prove e riserva): stessa interfaccia, transazioni serializzate, valori copiati. */
export function memCore(m = new Map()) {
  let coda = Promise.resolve(); const cl = v => (v === undefined ? undefined : structuredClone(v)), serie = f => (coda = coda.then(f, f));
  return { m, apri: async () => {}, get: k => serie(() => cl(m.get(k))), put: voci => serie(() => { for (const [k, v] of voci) m.set(k, cl(v)); }), del: k => serie(() => { m.delete(k); }), chiavi: () => serie(() => [...m.keys()]),
    tx: (chiavi, fn) => serie(() => { const cur = {}; for (const k of chiavi) cur[k] = cl(m.get(k)); const out = fn(cur); if (out) for (const [k, v] of out) m.set(k, cl(v)); return out ?? null; }) };
}

/** Vista con prefisso: espone sia l'interfaccia di `lavoro.js` (tx/get/put) sia quella della memoria (get/set/del/update). */
export function vista(core, pre) {
  const P = k => pre + k;
  return { apri: () => core.apri(), get: k => core.get(P(k)), put: voci => core.put(voci.map(([k, v]) => [P(k), v])), set: (k, v) => core.put([[P(k), v]]), del: k => core.del(P(k)),
    tx: (chiavi, fn) => core.tx(chiavi.map(P), cur => { const loc = {}; for (const k of chiavi) loc[k] = cur[P(k)]; const out = fn(loc); return out && out.map(([k, v]) => [P(k), v]); }),
    update: (k, f) => { let out; return core.tx([P(k)], cur => { out = f(cur[P(k)]); return [[P(k), out]]; }).then(() => out); } };
}

/** Invarianti dell'archivio di lavoro. Restituisce l'elenco delle violazioni (vuoto = integro). */
export function verifica(snap) {
  const v = [], trips = [...(snap?.trips ?? []), ...(snap?.sospesi ?? [])];
  if (!snap || typeof snap !== 'object') return ['archivio assente'];
  const uid = new Map(), idv = new Map(); for (const t of trips) { if (!t.uid) v.push('viaggio senza uid ' + t.id); else if (uid.has(t.uid)) v.push('uid duplicato ' + t.uid); uid.set(t.uid, t); if (idv.has(t.id) && t.id === idv.get(t.id)) v.push('numero duplicato ' + t.id); idv.set(t.id, t.id); }
  const tomb = snap.tomb ?? {}; for (const t of trips) if (t.uid && ('u:' + t.uid) in tomb) v.push('viaggio eliminato ancora presente ' + t.uid);
  const I = new Set(trips.map(t => t.id)); for (const k of Object.keys(snap.locks ?? {})) if (!I.has(k)) v.push('blocco orfano ' + k);
  const p = snap.prog; if (p) { for (const k of Object.keys(p.assign ?? {})) if (!I.has(k)) v.push('assegnazione orfana ' + k); for (const k of Object.keys(p.conf53 ?? {})) if (!I.has(k)) v.push('conferma orfana ' + k); if (p.approval && p.revocata && String(p.revocata) >= String(p.approval.at)) v.push('approvazione revocata ancora presente'); if (p.piano && (!p.approval || p.piano.hash !== p.approval.hash)) v.push('piano approvato senza approvazione valida'); }
  return v;
}
/** Invarianti della memoria logistica (elenco di osservazioni con id univoco). */
export const verificaMemoria = obs => { if (!Array.isArray(obs)) return ['memoria non valida']; const v = [], ids = new Set(); for (const o of obs) { if (!o || typeof o !== 'object' || typeof o.id !== 'string') v.push('osservazione senza id'); else if (ids.has(o.id)) v.push('osservazione duplicata ' + o.id); else ids.add(o.id); } return v; };
/** Ripara solo i riferimenti pendenti (mai i viaggi): restituisce {snap, rimossi}. */
export function ripara(snap) {
  const I = new Set([...snap.trips, ...(snap.sospesi ?? [])].map(t => t.id)); let rimossi = 0; const f = o => { const r = {}; for (const [k, x] of Object.entries(o ?? {})) if (I.has(k)) r[k] = x; else rimossi++; return r; };
  const out = { ...snap, locks: f(snap.locks) }; if (snap.prog) { out.prog = { ...snap.prog, assign: f(snap.prog.assign), conf53: f(snap.prog.conf53) }; if (out.prog.approval && out.prog.revocata && String(out.prog.revocata) >= String(out.prog.approval.at)) { out.prog.approval = null; rimossi++; } if (out.prog.piano && (!out.prog.approval || out.prog.piano.hash !== out.prog.approval.hash)) { out.prog.piano = null; rimossi++; } }
  return { snap: out, rimossi };
}
const senzaMod = d => ({ ...d, id: 0, rev: 0, writer: 0, salvato: 0, trips: (d.trips ?? []).map(({ mod, ...t }) => t), sospesi: (d.sospesi ?? []).map(({ mod, ...t }) => t) });
export const contenutoUguale = (a, b) => somma(senzaMod(a)) === somma(senzaMod(b));

/** Archivio di lavoro di una scheda: un solo punto di scrittura, serializzato; conflitti tra schede risolti con `unisci`. */
export class Archivio {
  constructor(core, { writer = (crypto.randomUUID?.() ?? String(Math.random())), log = () => {} } = {}) { this.core = core; this.lav = vista(core, NS.lavoro); this.cache = { cur: null, writer }; this.log = log; this._coda = Promise.resolve(); this.ultimo = ''; this.S = null; this.mem = null; this.oblio = new Set(); this.suCommit = () => {}; this.dopo = () => {}; this.lotto = null; }
  /** Collega lo stato della scheda: da qui le scritture della memoria logistica sono parte della stessa unità di lavoro dello stato (una sola transazione). */
  attacca(S, { dopoUnisci = () => {} } = {}) { this.S = S; this.dopo = dopoUnisci; return this; }
  memoria(nome = 'reale') {
    const base = vista(this.core, NS.memoria + nome + ':'); if (!this.S) return base;
    const unita = (k, f) => (k === 'obs' && this.lotto ? this._inLotto(nome, f) : k === 'obs' ? this.salva(this.S, { dopoUnisci: this.dopo, obs: { nome, f } }).then(r => { if (!r.ok) throw new Error(r.bloccato ? 'commit bloccato: ' + r.violazioni[0] : 'salvataggio non riuscito'); return r.out; }) : base.update(k, f));
    return { ...base, update: unita, set: (k, v) => unita(k, () => v).then(() => {}) };
  }
  /** Durante un LOTTO le scritture della memoria non sono ancora persistite: si accumulano e vengono applicate, insieme allo stato, in UNA transazione alla chiusura (tutto o niente). */
  async _inLotto(nome, f) { const L = this.lotto; if (L.nome && L.nome !== nome) throw new Error('lotto su una sola memoria'); L.nome = nome; L.fs.push(f); L.ombra = f(L.ombra === undefined ? await this.core.get(NS.memoria + nome + ':obs') : L.ombra); return L.ombra; }
  async eseguiLotto(S, fn, { dopoUnisci = this.dopo } = {}) {
    if (this.lotto) throw new Error('lotto già aperto'); const L = this.lotto = { nome: null, fs: [], ombra: undefined };
    try { await fn(); } catch (e) { this.lotto = null; throw e; } this.lotto = null; if (!L.fs.length) return { ok: true, vuoto: true };
    const r = await this.salva(S, { dopoUnisci, obs: { nome: L.nome, f: o => L.fs.reduce((a, g) => g(a), o) } }); if (!r.ok) throw new Error(r.bloccato ? 'commit bloccato: ' + r.violazioni[0] : 'salvataggio non riuscito'); return r;
  }
  /** Esegue `f` in coda: le scritture della scheda non si sovrappongono mai. */
  serie(f) { const p = this._coda.then(f); this._coda = p.catch(() => {}); return p; }
  async leggi() { const s = await carica(this.lav); this.cache.cur = s; this.cache.rev = s?.rev ?? 0; return s; }
  /** Transazione che vede sia le chiavi di lavoro (nome corto) sia quelle complete (con «:»), così stato, memoria e apprendimento si scrivono insieme. */
  _unita() { const K = k => (k.includes(':') ? k : NS.lavoro + k); return { tx: (ch, fn) => this.core.tx(ch.map(K), cur => { const loc = {}; for (const k of ch) loc[k] = cur[K(k)]; const out = fn(loc); return out && out.map(([k, v]) => [K(k), v]); }) }; }
  /** UNITÀ DI LAVORO: salva lo stato `S` e, nella stessa transazione, la memoria (`obs`: scrittura richiesta; `oblio`: apprendimento da dimenticare per viaggi eliminati). Se le invarianti sono violate NON scrive nulla (`bloccato`). Conflitti tra schede risolti con `unisci` (fino a 40 volte, con attesa casuale crescente). Restituisce {ok, bloccato, conflitti, rinumerati, rimossi, violazioni, out}. */
  salva(S, { dopoUnisci = () => {}, obs = null, extra: ext = null } = {}) {
    return this.serie(async () => {
      const rep = { ok: false, bloccato: false, conflitti: 0, rinumerati: 0, rimossi: 0, violazioni: [] };
      for (let i = 0; i < 40; i++) {
        if (i > 3) await new Promise(r => setTimeout(r, Math.random() * 8 * Math.min(i, 10)));
        const sn = snapshot(S), r0 = ripara(sn), viol = verifica(r0.snap); rep.rimossi += r0.rimossi; rep.violazioni = viol;
        if (viol.length) { this.log({ area: 'persistenza', codice: 'invarianti', n: viol.length }); rep.bloccato = true; return rep; }
        let applicato = false; const nome = obs?.nome ?? this.mem, ob = [...this.oblio], K = nome && NS.memoria + nome + ':obs';
        const extraM = K && (obs || ob.length) ? { chiavi: [K], fn: cur => { let o = cur[K]; if (ob.length) { if (Array.isArray(o)) { o = dimenticaInObs(o, ob, Date.now()); applicato = true; } else if (o === undefined) applicato = true; } if (obs) { o = obs.f(o); const vm = verificaMemoria(o); if (vm.length) { rep.violazioni = vm; rep.bloccato = true; throw new Error('commit bloccato: ' + vm[0]); } } rep.out = o; return o === cur[K] ? null : [[K, o]]; } } : null;
        const extra = ext && extraM ? { chiavi: [...ext.chiavi, ...extraM.chiavi], fn: cur => [...(ext.fn(cur) ?? []), ...(extraM.fn(cur) ?? [])] } : ext ?? extraM;
        let r; try { r = await salva(this._unita(), r0.snap, this.cache, extra); } catch (e) { if (rep.bloccato) { this.log({ area: 'persistenza', codice: 'invarianti-memoria' }); return rep; } throw e; }
        if (r?.conflitto) { const u = unisci(S, r.conflitto); dopoUnisci(u); rep.conflitti += u.conflitti.length; rep.rinumerati += u.rinumerati.length; this.cache.rev = r.conflitto.rev; this.cache.cur = r.conflitto; continue; }
        if (r) { this.ultimo = sn.salvato; rep.snap = r0.snap; rep.scritto = true; }
        if (extraM && ob.length && applicato) for (const x of ob) this.oblio.delete(x);
        rep.ok = true; if (rep.scritto) this.suCommit(rep); return rep;
      }
      this.log({ area: 'sincronizzazione', codice: 'conflitto-persistente' }); return rep;
    });
  }
  /** Integra nello stato `S` le modifiche di altre schede (se la revisione archiviata è più recente). */
  aggiorna(S, { dopoUnisci = () => {} } = {}) {
    return this.serie(async () => { const st = await carica(this.lav); if (!st || !(st.rev > (this.cache.rev ?? 0)) || st.writer === this.cache.writer) return null; const u = unisci(S, st); dopoUnisci(u); this.cache.rev = st.rev; this.cache.cur = st; return u; });
  }
}
export { haContenuto, sanitize, conMeta, somma };

/** Riserva quando IndexedDB non è disponibile (navigazione privata): stessa interfaccia su localStorage. */
export function lsCore(pre = NOME_CORE + ':') {
  const g = k => { try { const v = localStorage.getItem(pre + k); return v == null ? undefined : JSON.parse(v); } catch { return undefined; } }, s = (k, v) => localStorage.setItem(pre + k, JSON.stringify(v));
  return { apri: async () => { localStorage.getItem(pre + 'x'); }, get: async k => g(k), put: async voci => { for (const [k, v] of voci) s(k, v); }, del: async k => { localStorage.removeItem(pre + k); },
    chiavi: async () => Object.keys(localStorage).filter(k => k.startsWith(pre)).map(k => k.slice(pre.length)), tx: async (chiavi, fn) => { const cur = {}; for (const k of chiavi) cur[k] = g(k); const out = fn(cur); if (out) for (const [k, v] of out) s(k, v); return out ?? null; } };
}

/** V6.1.4 AMBITI: ogni coppia (account, profilo) ha un archivio IndexedDB proprio (stato, programmazioni, memoria logistica, backup, diario, code e cursori D1). L'archivio storico `lts-sp-core` resta in posto come ambito «base» (nessuna copia, nessuna perdita, nessuna attribuzione automatica) e funge da registro dell'ambito attivo. */
export const AMBITO = NS.meta + 'ambito', AMBITO_BASE = NS.meta + 'ambito-base', ADOTTATO = NS.meta + 'adottato';
const nomePulito = v => String(v ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
export const chiaveAmbito = a => `${a.account ?? ''}|${a.profilo}`;
export async function idAmbito(a) { const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(chiaveAmbito(a))); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 24); }
/** Apre l'archivio dell'ambito attivo. `reg` = archivio storico (registro); `apriCore(nome)` apre un archivio separato. Un nuovo ambito senza account riceve, per copia e solo per nome di chiave, la memoria del proprio profilo già presente nell'archivio storico. */
export async function apriAmbito(reg, apriCore) {
  const prof0 = nomePulito(await reg.get(NS.meta + 'profile')); let base = await reg.get(AMBITO_BASE); if (!base) { base = { account: null, profilo: prof0 }; await reg.put([[AMBITO_BASE, base]]); }
  const att = (await reg.get(AMBITO)) ?? base, a = { account: att.account ? String(att.account) : null, profilo: nomePulito(att.profilo) }, id = await idAmbito(a);
  if (chiaveAmbito(a) === chiaveAmbito(base)) return { core: reg, ambito: a, base: true, id, nuovo: false };
  const core = await apriCore('lts-sp-a-' + id); await core.apri?.(); const nuovo = (await core.get(AMBITO)) === undefined;
  if (nuovo) { const copie = []; if (!a.account && a.profilo) { const pre = NS.memoria + 'reale-' + a.profilo + ':'; for (const k of await reg.chiavi()) if (k.startsWith(pre)) copie.push([k, await reg.get(k)]); } await core.put([...copie, [NS.meta + 'profile', a.profilo], [AMBITO, a]]); }
  return { core, ambito: a, base: false, id, nuovo };
}
export const scegliAmbito = (reg, a) => reg.put([[AMBITO, { account: a.account ? String(a.account) : null, profilo: nomePulito(a.profilo) }]]);
