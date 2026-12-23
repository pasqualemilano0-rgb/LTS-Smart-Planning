/** V4.9.0 — Sincronizzazione LTS unidirezionale (sola lettura). Solo endpoint esistenti; snapshot esclusivamente in memoria. */
import { collect, plan, shash, UUID, LIMITS } from './lts-import.mjs';
import { normKey } from './lts-adapter.mjs';

export const SYNC = { minMs: 30000, backoffBase: 60000, backoffMax: 900000, fullEvery: 5, shrink: 0.5, intervalMs: 900000, fullAutoMs: 86400000 };
const AUTH = [401, 403, 428];
const err = (m, o) => Object.assign(new Error(m), o);
const lc = e => !!e && (e.ended || AUTH.includes(e.status));
const sig = d => JSON.stringify([d.name ?? null, d.status ?? null, d.counts ?? null, d.revision ?? null, d.updatedAt ?? null]);
const diffMap = (a, b) => { const r = { added: [], changed: [], removed: [], same: 0 }; for (const [k, v] of b) { if (!a.has(k)) r.added.push(k); else if (JSON.stringify(a.get(k)) !== JSON.stringify(v)) r.changed.push([k, a.get(k), v]); else r.same++; } for (const k of a.keys()) if (!b.has(k)) r.removed.push(k); return r; };
const eur = c => c == null ? 'n/d' : (c / 100).toFixed(2) + ' €';

/** Firma dello stato locale: cambia con ogni modifica di autisti, sedi o viaggi. */
export const stateSig = S => shash(JSON.stringify([S.drivers.map(d => [d.id, d.nome, d.ref ?? null, d.base ?? null]), S.locations.map(l => [l.id, l.nome]), S.trips.length, (S.sospesi ?? []).length]));
/** Un'anteprima è applicabile solo se lo stato locale e le sincronizzazioni non sono cambiati e non è troppo vecchia. */
export const previewFresh = (prev, S, syncs, t = Date.now(), maxAge = 600000) => !!prev && prev.sig === stateSig(S) && prev.n === syncs && t - prev.t >= 0 && t - prev.t <= maxAge;
/** Motivo di sospensione dell'aggiornamento periodico ('' = può girare). */
export const suspendReason = ({ offline = false, hidden = false, editing = false, busy = false } = {}) =>
  offline ? 'rete assente' : hidden ? 'app in background' : busy ? 'operazione in corso' : editing ? 'modifica manuale in corso' : '';

export function createSync({ now = () => Date.now(), cfg = {} } = {}) {
  const C = { ...SYNC, ...cfg };
  const st = { partial: null, snap: null, arch: new Map(), n: 0, lastOk: null, lastTry: null, lastFull: null, lastErr: null, nextAt: 0, fails: 0, busy: false, hist: [] };
  let generation = 0, letture = 0;
  const wait = () => Math.max(0, st.nextAt - now());
  const backoff = (retryAfter = 0) => {
    st.fails++;
    st.nextAt = Math.max(st.nextAt, now() + Math.max(retryAfter, Math.min(C.backoffBase * 2 ** (st.fails - 1), C.backoffMax)));
  };
  return {
    get busy() { return st.busy; },
    info: () => ({ lastOk: st.lastOk, lastTry: st.lastTry, lastPartial: st.partial, lastErr: st.lastErr, syncs: st.n, wait: wait(), fails: st.fails, first: !st.snap, hist: st.hist.slice() }),
    /** Registra un 429 ottenuto fuori da run (importazione manuale): stesso backoff. */
    hit: backoff,
    wipe() { generation++; st.snap = null; st.partial = null; st.arch = new Map(); st.n = 0; st.lastOk = st.lastTry = st.lastFull = st.lastErr = null; st.nextAt = 0; st.fails = 0; st.busy = false; st.hist = []; },
    /** Legge (senza applicare): elenchi, archivi modificati, report; confronta con lo snapshot. */
    async run(client, S, extra = async () => ({}), opt = {}) {
      if (st.busy) throw err('Sincronizzazione già in corso.', { code: 'IN_CORSO' });
      client.need();
      if (wait() > 0) throw err('Attendi ' + Math.ceil(wait() / 1000) + ' s prima di una nuova sincronizzazione (limite richieste).', { code: 'LIMITE', wait: wait() });
      if (!opt.force && st.lastTry !== null && now() - st.lastTry < C.minMs) throw err('Intervallo minimo ' + C.minMs / 1000 + ' s tra sincronizzazioni.', { code: 'LIMITE', wait: C.minMs - (now() - st.lastTry) });
      st.busy = true; st.lastTry = now(); const ep = client.epoch, run = generation, live = () => { if (client.epoch !== ep || !client.authenticated) throw err('Sessione terminata.', { ended: true }); };
      try {
        const tariffs = await client.tariffs(); live(); const drivers = await client.drivers(); live();
        const full = !!opt.full || !st.snap || (opt.auto ? st.lastFull === null || now() - st.lastFull >= C.fullAutoMs : st.n % C.fullEvery === 0), extraIssues = [], reads = { read: 0, reused: 0, failed: 0 }, arch = new Map(), states = []; let limited = false, hit429 = false, retryAfter = 0;
        // Archivi degli autisti non attivi: solo storico per la memoria logistica, mai importati in pianificazione.
        const act = (drivers.drivers ?? []).filter(x => x.counts !== null && x.status !== 'removed' && UUID.test(x.id || '')).sort((a, b) => (b.status === 'active') - (a.status === 'active'));
        for (const d of act) {
          const s = sig(d), prev = st.arch.get(d.id), on = d.status === 'active', keep = x => { arch.set(d.id, { ...x, on }); if (on) states.push(x.state); }, fail = () => { if (on) reads.failed++; else reads.storico = (reads.storico ?? 0) + 1; };
          if (prev && prev.sig === s && !full && !opt.rileggi?.has(d.id)) { keep(prev); reads.reused++; continue; }
          if (limited) { if (prev) { keep(prev); reads.reused++; } else fail(); continue; }
          try { const r = await client.archive(d.id); live(); if (r.archive?.state) { keep({ sig: s, state: r.archive.state, rev: r.archive.revision ?? null, letto: ++letture }); reads.read++; } else fail(); }
          catch (e) { if (lc(e) || e instanceof TypeError || e.status === 504) throw e; if (e.status === 429) { retryAfter = e.retryAfter || 0; limited = hit429 = true; extraIssues.push({ code: 'LIMITE_API', msg: 'Limite richieste raggiunto (429): letture archivi interrotte, dati precedenti mantenuti dove disponibili.', partial: true }); if (prev) { keep(prev); reads.reused++; } else fail(); } else { fail(); if (prev) keep(prev); } }
        }
        const ex = hit429 ? {} : await extra().catch(e => { if (lc(e)) throw e; if (e.status === 429) { retryAfter = e.retryAfter || 0; hit429 = true; extraIssues.push({ code: 'LIMITE_API', msg: 'Limite richieste (429) su report storico o catalogo clienti: dati non aggiornati.', partial: true }); } return { catalogo: null }; }); live();
        if (ex.limited) { retryAfter = ex.retryAfter || 0; hit429 = true; extraIssues.push({ code: 'LIMITE_API', msg: 'Limite richieste (429) sui dati porti: porti e depositi non aggiornati.', partial: true }); }
        const data = collect({ tariffs, drivers, states, archiveErrors: reads.failed, report: ex.report ?? null, ports: ex.ports ?? null, catalogo: ex.catalogo, usati: opt.usati?.() });
        if (extraIssues.length) { data.issues.push(...extraIssues); data.partial = true; }
        const prev = st.snap;
        if (prev?.hist && !data.history) { data.issues.push({ code: 'STORICO_ASSENTE', msg: 'Storico compensi non letto: ultimo storico valido conservato.', partial: true }); data.partial = true; }
        if (prev?.ports && !data.ports) { data.issues.push({ code: 'PORTI_ASSENTI', msg: 'Dati porti e depositi non letti: ultimi dati validi conservati.', partial: true }); data.partial = true; }
        if (prev?.catalogo && !data.catalogo) { data.issues.push({ code: 'CATALOGO_ASSENTE', msg: 'Catalogo clienti non letto: ultimo catalogo valido conservato.', partial: true }); data.partial = true; }
        const nt = data.idx.fares.size, nd = data.driversNew.length;
        if (prev && prev.nt >= 10 && nt < prev.nt * C.shrink) data.issues.push({ code: 'RIDUZIONE_ANOMALA', msg: 'Tariffe scese da ' + prev.nt + ' a ' + nt + ': sincronizzazione bloccata, nulla applicato.', blocking: true });
        if (prev && prev.nd >= 4 && nd < prev.nd * C.shrink) data.issues.push({ code: 'RIDUZIONE_ANOMALA', msg: 'Autisti scesi da ' + prev.nd + ' a ' + nd + ': sincronizzazione bloccata, nulla applicato.', blocking: true });
        const nc = data.catalogo?.righe.length;
        if (prev?.catalogo?.size >= 10 && nc < prev.catalogo.size * C.shrink || prev?.catalogo?.size && nc === 0) data.issues.push({ code: 'RIDUZIONE_ANOMALA', msg: 'Catalogo clienti sceso da ' + prev.catalogo.size + ' a ' + nc + ' schede: sincronizzazione bloccata, nulla applicato.', blocking: true });
        data.blocked = data.issues.some(i => i.blocking);
        const cur = { fares: data.idx.fares, extras: new Map(Object.entries(data.idx.extras)), drivers: new Map(data.driversNew.map(d => [d.ref, d.nome])), sites: new Map(data.locationsNew.filter(l => l.tipo === 'cliente').map(l => [l.id, { n: l.cliente, c: l.citta, a: l.indirizzo }])), hist: data.history ? new Map(data.history.drivers.map(d => [d.ref, [data.history.mese, d.giorni, d.viaggi, d.totale, d.tariffeMancanti]])) : null, ports: data.ports ? new Set([...(data.ports.compagnie ?? []).map(n => 'C:' + n), ...(data.ports.depositi ?? []).map(n => 'D:' + n)]) : null, catalogo: data.catalogo ? new Map(data.catalogo.righe.map(r => [r.id, [r.mapsUrl, r.link, r.source]])) : null, nt, nd };
        const old = prev ?? { fares: new Map(), extras: new Map(), drivers: new Map(), sites: new Map(), hist: null, ports: null };
        const pm = x => new Map([...(x ?? [])].map(k => [k, 1]));
        const delta = { tariffs: diffMap(old.fares, cur.fares), extras: diffMap(old.extras, cur.extras), drivers: diffMap(old.drivers, cur.drivers), sites: diffMap(old.sites, cur.sites), history: diffMap(old.hist ?? new Map(), cur.hist ?? old.hist ?? new Map()), ports: diffMap(pm(old.ports), pm(cur.ports ?? old.ports)), catalogo: diffMap(old.catalogo ?? new Map(), cur.catalogo ?? old.catalogo ?? new Map()), archivi: reads, completa: full };
        const an = [];
        if (prev) {
          for (const [k, a, b] of delta.tariffs.changed) an.push({ sev: 'warn', code: 'TARIFFA_VARIATA', msg: k + ': ' + eur(a) + ' → ' + eur(b) + (b == null ? ' (importo azzerato: valore mancante, non stimato)' : '') });
          for (const k of delta.tariffs.removed) an.push({ sev: 'warn', code: 'TARIFFA_RIMOSSA', msg: k + ': rimossa o senza importo in LTS (valore mancante, mai stimata)' });
          for (const [k, a, b] of delta.extras.changed) an.push({ sev: 'warn', code: 'EXTRA_VARIATO', msg: k + ': ' + eur(a) + ' → ' + eur(b) });
          for (const [k, a, b] of delta.drivers.changed) an.push({ sev: 'warn', code: 'AUTISTA_RINOMINATO', msg: a + ' → ' + b + ' (stesso id LTS, nessuna associazione per nome)' });
          for (const k of delta.drivers.removed) an.push({ sev: 'warn', code: 'AUTISTA_NON_PIU_ATTIVO', msg: old.drivers.get(k) + ': escluso dalla programmazione, viaggi conservati' });
          const key = x => normKey(x.n) + '|' + normKey(x.c), added = delta.sites.added.map(id => ({ id, ...cur.sites.get(id) })), gone = delta.sites.removed.map(id => ({ id, ...old.sites.get(id) }));
          for (const g of gone) { const m = added.find(x => key(x) === key(g)); an.push(m ? { sev: 'warn', code: 'INDIRIZZO_VARIATO', msg: g.n + ' — ' + g.c + ': «' + g.a + '» → «' + m.a + '». La sede precedente resta (viaggi intatti): verifica il duplicato.' } : { sev: 'info', code: 'SEDE_NON_PIU_IN_LTS', msg: g.n + ' — ' + g.c + ': ' + (data.catalogo && !data.partial ? 'non più proposta; conservata se ha viaggi o storico.' : 'conservata nella pianificazione, non rimossa.') }); }
          for (const [k, a, b] of delta.history.changed) an.push({ sev: 'info', code: 'STORICO_VARIATO', msg: 'autista ' + (cur.drivers.get(k) ?? k.slice(-6)) + ': ' + a.join('/') + ' → ' + b.join('/') + ' (mese/giorni/viaggi/totale/tariffe mancanti)' });
          for (const k of delta.history.added) if (prev.hist) an.push({ sev: 'info', code: 'STORICO_VARIATO', msg: 'nuova riga storico: ' + (cur.drivers.get(k) ?? k.slice(-6)) });
          for (const k of delta.ports.added) if (prev.ports) an.push({ sev: 'info', code: k[0] === 'C' ? 'COMPAGNIA_NUOVA' : 'DEPOSITO_NUOVO', msg: k.slice(2) });
          for (const k of delta.ports.removed) an.push({ sev: 'warn', code: k[0] === 'C' ? 'COMPAGNIA_RIMOSSA' : 'DEPOSITO_RIMOSSO', msg: k.slice(2) + ': conservato nella sessione finché non cambia l’intero elenco porti' });
        }
        for (const i of data.issues) an.push({ sev: i.blocking ? 'block' : i.partial ? 'warn' : 'warn', code: i.code, msg: i.msg });
        const p = plan(S, data);
        for (const { n } of p.loc.amb) an.push({ sev: 'warn', code: 'CONFLITTO_SEDE_MANUALE', msg: n.nome + ': omonima di una sede manuale, importata separata, nessun dato manuale toccato.' });
        for (const { n } of p.drv.link) an.push({ sev: 'info', code: 'AUTISTA_ASSOCIATO', msg: n.nome + ': associato all’autista manuale omonimo (unico).' });
        const total = ['tariffs', 'extras', 'drivers', 'sites', 'history', 'ports', 'catalogo'].reduce((s, k) => s + delta[k].added.length + delta[k].changed.length + delta[k].removed.length, 0);
        if (hit429) backoff(retryAfter);
        return { data, plan: p, delta, anomalies: an, total, unchanged: !!prev && total === 0 && !data.blocked, first: !prev, limited: hit429, blocked: data.blocked, partial: data.partial, epoch: ep, snap: { ...cur, arch }, elenco: { completo: Array.isArray(drivers.drivers) && drivers.drivers.length <= LIMITS.drivers && drivers.drivers.every(x => UUID.test(x?.id || '')), ids: new Set(act.map(x => x.id)) }, media: data.history?.mediaGiornoAutista ?? null, mese: data.history?.mese ?? null };
      } catch (e) {
        if (client.epoch === ep) {
          st.lastErr = e.message || 'Errore';
          if (e.status === 429 || e.status >= 500 || e instanceof TypeError) backoff(e.retryAfter);
        }
        throw e;
      } finally { if (run === generation) st.busy = false; }
    },
    /** Conferma lo snapshot solo dopo l'applicazione riuscita. */
    commit(res, client) {
      if (!client?.authenticated || client.epoch !== res.epoch || res.blocked) return false;
      st.arch = res.snap.arch;
      if (res.partial) { st.partial = now(); return false; }
      st.snap = res.snap; st.n++; st.lastOk = now(); if (res.delta.completa) st.lastFull = st.lastOk; st.lastErr = null; if (!res.limited) { st.fails = 0; st.nextAt = 0; }
      if (res.media != null) st.hist.push({ mese: res.mese, media: res.media, t: st.lastOk }); if (st.hist.length > 24) st.hist.shift();
      return true;
    },
  };
}
export { LIMITS };

export function createPeriodic({ now = () => Date.now(), setT = setTimeout, clearT = clearTimeout,
  available = () => true, wait = () => 0 } = {}) {
  let timer = null, task = null, due = 0, running = false;
  function wake() {
    if (timer !== null) clearT(timer);
    timer = null;
    if (!task || running || !available()) return;
    timer = setT(tick, Math.min(2147483647, Math.max(0, due - now(), wait())));
  }
  async function tick() {
    timer = null;
    if (!task || running || !available() || now() < due || wait() > 0) { wake(); return; }
    running = true;
    due = now() + SYNC.intervalMs;
    // Rinviata durante una modifica: riprova appena possibile, non al ciclo successivo.
    try { if (await task() === false) due = now() + SYNC.minMs; } finally { running = false; wake(); }
  }
  return {
    get active() { return task !== null; },
    start(fn, subito = false) { task = fn; due = now() + (subito ? 0 : SYNC.intervalMs); wake(); },
    stop() { task = null; wake(); },
    wake,
  };
}
