/** V4.9.0 — Sincronizzazione LTS unidirezionale (sola lettura). Solo endpoint esistenti; snapshot esclusivamente in memoria. */
import { collect, plan, UUID, LIMITS } from './lts-import.mjs';
import { normKey } from './lts-adapter.mjs';

export const SYNC = { minMs: 30000, backoffBase: 60000, backoffMax: 900000, fullEvery: 5, shrink: 0.5, periods: [5, 15, 30], maxFails: 3 };
const AUTH = [401, 403, 428];
const err = (m, o) => Object.assign(new Error(m), o);
const lc = e => !!e && (e.ended || AUTH.includes(e.status));
const sig = d => JSON.stringify([d.name ?? null, d.status ?? null, d.counts ?? null]);
const diffMap = (a, b) => { const r = { added: [], changed: [], removed: [], same: 0 }; for (const [k, v] of b) { if (!a.has(k)) r.added.push(k); else if (JSON.stringify(a.get(k)) !== JSON.stringify(v)) r.changed.push([k, a.get(k), v]); else r.same++; } for (const k of a.keys()) if (!b.has(k)) r.removed.push(k); return r; };
const eur = c => c == null ? 'n/d' : (c / 100).toFixed(2) + ' €';

export function createSync({ now = () => Date.now(), cfg = {} } = {}) {
  const C = { ...SYNC, ...cfg };
  const st = { snap: null, arch: new Map(), n: 0, lastOk: null, lastTry: null, lastErr: null, nextAt: 0, fails: 0, busy: false, hist: [] };
  const wait = () => Math.max(0, st.nextAt - now());
  const backoff = () => { st.fails++; st.nextAt = now() + Math.min(C.backoffBase * 2 ** (st.fails - 1), C.backoffMax); };
  return {
    get busy() { return st.busy; },
    info: () => ({ lastOk: st.lastOk, lastTry: st.lastTry, lastErr: st.lastErr, syncs: st.n, wait: wait(), fails: st.fails, first: !st.snap, hist: st.hist.slice() }),
    wipe() { st.snap = null; st.arch = new Map(); st.n = 0; st.lastOk = st.lastTry = st.lastErr = null; st.nextAt = 0; st.fails = 0; st.busy = false; st.hist = []; },
    /** Legge (senza applicare): elenchi, archivi modificati, report; confronta con lo snapshot. */
    async run(client, S, extra = async () => ({}), opt = {}) {
      if (st.busy) throw err('Sincronizzazione già in corso.', { code: 'IN_CORSO' });
      client.need();
      if (!opt.force && wait() > 0) throw err('Attendi ' + Math.ceil(wait() / 1000) + ' s prima di una nuova sincronizzazione (limite richieste).', { code: 'LIMITE', wait: wait() });
      if (!opt.force && st.lastTry && now() - st.lastTry < C.minMs) throw err('Intervallo minimo ' + C.minMs / 1000 + ' s tra sincronizzazioni.', { code: 'LIMITE', wait: C.minMs - (now() - st.lastTry) });
      st.busy = true; st.lastTry = now(); const ep = client.epoch, live = () => { if (client.epoch !== ep || !client.authenticated) throw err('Sessione terminata.', { ended: true }); };
      try {
        const tariffs = await client.tariffs(); live(); const drivers = await client.drivers(); live();
        const full = !!opt.full || !st.snap || st.n % C.fullEvery === 0, extraIssues = [], reads = { read: 0, reused: 0, failed: 0 }, arch = new Map(), states = []; let limited = false;
        const act = (drivers.drivers ?? []).filter(x => x.status === 'active' && x.counts !== null && UUID.test(x.id || ''));
        for (const d of act) {
          const s = sig(d), prev = st.arch.get(d.id);
          if (prev && prev.sig === s && !full) { arch.set(d.id, prev); states.push(prev.state); reads.reused++; continue; }
          if (limited) { if (prev) { arch.set(d.id, prev); states.push(prev.state); reads.reused++; } else reads.failed++; continue; }
          try { const r = await client.archive(d.id); live(); if (r.archive?.state) { arch.set(d.id, { sig: s, state: r.archive.state }); states.push(r.archive.state); reads.read++; } else reads.failed++; }
          catch (e) { if (lc(e)) throw e; if (e.status === 429) { limited = true; extraIssues.push({ code: 'LIMITE_API', msg: 'Limite richieste raggiunto (429): letture archivi interrotte, dati precedenti mantenuti dove disponibili.', partial: true }); if (prev) { arch.set(d.id, prev); states.push(prev.state); reads.reused++; } else reads.failed++; } else { reads.failed++; if (prev) { arch.set(d.id, prev); states.push(prev.state); } } }
        }
        const ex = await extra().catch(e => { if (lc(e)) throw e; return {}; }); live();
        const data = collect({ tariffs, drivers, states, archiveErrors: reads.failed, report: ex.report ?? null, ports: ex.ports ?? null });
        if (extraIssues.length) { data.issues.push(...extraIssues); data.partial = true; }
        const prev = st.snap, nt = data.idx.fares.size, nd = data.driversNew.length;
        if (prev && prev.nt >= 10 && nt < prev.nt * C.shrink) data.issues.push({ code: 'RIDUZIONE_ANOMALA', msg: 'Tariffe scese da ' + prev.nt + ' a ' + nt + ': sincronizzazione bloccata, nulla applicato.', blocking: true });
        if (prev && prev.nd >= 4 && nd < prev.nd * C.shrink) data.issues.push({ code: 'RIDUZIONE_ANOMALA', msg: 'Autisti scesi da ' + prev.nd + ' a ' + nd + ': sincronizzazione bloccata, nulla applicato.', blocking: true });
        data.blocked = data.issues.some(i => i.blocking);
        const cur = { fares: data.idx.fares, extras: new Map(Object.entries(data.idx.extras)), drivers: new Map(data.driversNew.map(d => [d.ref, d.nome])), sites: new Map(data.locationsNew.filter(l => l.tipo === 'cliente').map(l => [l.id, { n: l.cliente, c: l.citta, a: l.indirizzo }])), nt, nd };
        const old = prev ?? { fares: new Map(), extras: new Map(), drivers: new Map(), sites: new Map() };
        const delta = { tariffs: diffMap(old.fares, cur.fares), extras: diffMap(old.extras, cur.extras), drivers: diffMap(old.drivers, cur.drivers), sites: diffMap(old.sites, cur.sites), archivi: reads, completa: full };
        const an = [];
        if (prev) {
          for (const [k, a, b] of delta.tariffs.changed) an.push({ sev: 'warn', code: 'TARIFFA_VARIATA', msg: k + ': ' + eur(a) + ' → ' + eur(b) + (b == null ? ' (importo azzerato: valore mancante, non stimato)' : '') });
          for (const k of delta.tariffs.removed) an.push({ sev: 'warn', code: 'TARIFFA_RIMOSSA', msg: k + ': rimossa o senza importo in LTS (valore mancante, mai stimata)' });
          for (const [k, a, b] of delta.extras.changed) an.push({ sev: 'warn', code: 'EXTRA_VARIATO', msg: k + ': ' + eur(a) + ' → ' + eur(b) });
          for (const [k, a, b] of delta.drivers.changed) an.push({ sev: 'warn', code: 'AUTISTA_RINOMINATO', msg: a + ' → ' + b + ' (stesso id LTS, nessuna associazione per nome)' });
          for (const k of delta.drivers.removed) an.push({ sev: 'warn', code: 'AUTISTA_NON_PIU_ATTIVO', msg: old.drivers.get(k) + ': escluso dalla programmazione, viaggi conservati' });
          const key = x => normKey(x.n) + '|' + normKey(x.c), added = delta.sites.added.map(id => ({ id, ...cur.sites.get(id) })), gone = delta.sites.removed.map(id => ({ id, ...old.sites.get(id) }));
          for (const g of gone) { const m = added.find(x => key(x) === key(g)); an.push(m ? { sev: 'warn', code: 'INDIRIZZO_VARIATO', msg: g.n + ' — ' + g.c + ': «' + g.a + '» → «' + m.a + '». La sede precedente resta (viaggi intatti): verifica il duplicato.' } : { sev: 'info', code: 'SEDE_NON_PIU_IN_LTS', msg: g.n + ' — ' + g.c + ': conservata nella pianificazione, non rimossa.' }); }
        }
        for (const i of data.issues) an.push({ sev: i.blocking ? 'block' : i.partial ? 'warn' : 'warn', code: i.code, msg: i.msg });
        const p = plan(S, data);
        for (const { n } of p.loc.amb) an.push({ sev: 'warn', code: 'CONFLITTO_SEDE_MANUALE', msg: n.nome + ': omonima di una sede manuale, importata separata, nessun dato manuale toccato.' });
        for (const { n } of p.drv.link) an.push({ sev: 'info', code: 'AUTISTA_ASSOCIATO', msg: n.nome + ': associato all’autista manuale omonimo (unico).' });
        const total = ['tariffs', 'extras', 'drivers', 'sites'].reduce((s, k) => s + delta[k].added.length + delta[k].changed.length + delta[k].removed.length, 0);
        return { data, plan: p, delta, anomalies: an, total, unchanged: !!prev && total === 0 && !data.blocked, first: !prev, blocked: data.blocked, partial: data.partial, epoch: ep, snap: { ...cur, arch }, media: data.history?.mediaGiornoAutista ?? null, mese: data.history?.mese ?? null };
      } catch (e) { st.lastErr = e.message || 'Errore'; if (!lc(e)) { if (e.status === 429 || e.code === 'LIMITE') backoff(); else if (e.status >= 500 || e instanceof TypeError) backoff(); } throw e; }
      finally { st.busy = false; }
    },
    /** Conferma lo snapshot solo dopo l'applicazione riuscita. */
    commit(res, client) {
      if (!client?.authenticated || client.epoch !== res.epoch || res.blocked) return false;
      st.snap = res.snap; st.arch = res.snap.arch; st.n++; st.lastOk = now(); st.lastErr = null; st.fails = 0; st.nextAt = 0;
      if (res.media != null) st.hist.push({ mese: res.mese, media: res.media, t: st.lastOk }); if (st.hist.length > 24) st.hist.shift();
      return true;
    },
  };
}
export { LIMITS };

/** Aggiornamento periodico: DISATTIVATO per impostazione predefinita; si ferma da solo dopo errori ripetuti. */
export function createPeriodic({ setT = setTimeout, clearT = clearTimeout, cfg = {} } = {}) {
  const C = { ...SYNC, ...cfg }; let h = null, min = 0, fails = 0, tick = null;
  const arm = () => { if (h) clearT(h); h = min ? setT(async () => { h = null; if (!min) return; try { await tick(); fails = 0; } catch { if (++fails >= C.maxFails) { min = 0; return; } } if (min) arm(); }, min * 60000) : null; };
  return {
    get active() { return min > 0; }, get minutes() { return min; },
    start(m, fn) { if (!C.periods.includes(m)) throw err('Intervallo non consentito.'); min = m; fails = 0; tick = fn; arm(); },
    stop() { min = 0; fails = 0; if (h) clearT(h); h = null; },
  };
}
