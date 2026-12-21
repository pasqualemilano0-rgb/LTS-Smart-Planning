/** LTS Smart Planning V6.1 — client D1: conversione stato↔righe, coda offline persistente e idempotente, sincronizzazione incrementale con gestione di revisioni e conflitti, migrazione verificata da IndexedDB. DISABILITATO per impostazione predefinita (`abilita` richiede il GO). Non importato da app.js. */
import { valido } from '../recovery60.mjs';
export const NS_D1 = { ack: 'd1:ack', coda: 'd1:coda', seq: 'd1:seq', scarti: 'd1:scarti', attivo: 'd1:attivo', mig: 'x:d1mig' };
const ORDINE = ['autisti', 'strutture', 'viaggi', 'assegnazioni', 'osservazioni', 'config', 'lapidi'], MAX_CAMBI = 200, MAX_TENTATIVI = 5;
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).filter(y => x[y] !== undefined).sort().map(y => [y, x[y]])) : x));
const sha256 = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const uuid = () => crypto.randomUUID?.() ?? 'op-' + Date.now() + '-' + Math.random().toString(36).slice(2);
const kk = (t, k) => t + '|' + k, piuRecente = (a, b) => { const x = String(a?.mod ?? ''), y = String(b?.mod ?? ''); return x > y || (x === y && String(a?._h ?? '') > String(b?._h ?? '')); };

/** Stato (istantanea di lavoro) + osservazioni → entità desiderate {chiave: {t,k,body,sosp}}. */
export function entita(snap, obs = []) {
  const m = {}, put = (t, k, body, sosp) => { m[kk(t, k)] = { t, k, body: JSON.parse(canon(body)), ...(t === 'viaggi' ? { sosp } : {}) }; }, trips = [...(snap.trips ?? []).map(t => [t, 0]), ...(snap.sospesi ?? []).map(t => [t, 1])];
  for (const d of snap.drivers ?? []) put('autisti', d.id, d); for (const l of snap.locations ?? []) if (l.fonte !== 'lts') put('strutture', l.id, l);
  const uid = new Map(); for (const [t, s] of trips) { put('viaggi', t.uid, t, s); if (!s) uid.set(t.id, t.uid); }
  for (const [id, a] of Object.entries(snap.prog?.assign ?? {})) if (uid.has(id)) put('assegnazioni', uid.get(id), { autista: a });
  for (const o of obs) put('osservazioni', o.id, o);
  put('config', 'cfg', snap.cfg ?? {}); put('config', 'tt', snap.tt ?? {}); put('config', 'locks', snap.locks ?? {}); put('config', 'seq', { v: snap.seq ?? 1 }); put('config', 'flags', { learn: snap.learn ?? null, adv: snap.adv ?? null, etaQ: snap.etaQ ?? null });
  const p = snap.prog ?? {}; put('config', 'prog', { approval: p.approval ?? null, conf53: p.conf53 ?? {}, revocata: p.revocata ?? '', piano: p.piano ?? null });
  for (const [k, ts] of Object.entries(snap.tomb ?? {})) put('lapidi', k, ts);
  return m;
}
/** Inverso: righe del server (non eliminate) → { snap, obs }. */
export function righeASnap(righe) {
  const v = righe.filter(r => !r.eliminato), per = t => v.filter(r => r.t === t), cfg = Object.fromEntries(per('config').map(r => [r.k, r.body])), trips = per('viaggi').filter(r => !r.sosp).map(r => r.body), idDi = new Map(per('viaggi').map(r => [r.k, r.body.id]));
  const assign = Object.fromEntries(per('assegnazioni').filter(r => idDi.has(r.k)).map(r => [idDi.get(r.k), r.body.autista]));
  return { snap: { v: 2, salvato: '', tomb: Object.fromEntries(per('lapidi').map(r => [r.k, r.body])), cfg: cfg.cfg ?? {}, tt: cfg.tt ?? {}, locations: per('strutture').map(r => r.body), drivers: per('autisti').map(r => r.body), trips, sospesi: per('viaggi').filter(r => r.sosp).map(r => r.body), seq: cfg.seq?.v ?? 1, locks: cfg.locks ?? {}, learn: cfg.flags?.learn ?? undefined, adv: cfg.flags?.adv ?? undefined, etaQ: cfg.flags?.etaQ ?? undefined, prog: { ...(cfg.prog ?? { approval: null, conf53: {}, revocata: '', piano: null }), assign } }, obs: per('osservazioni').map(r => r.body) };
}
/** Riepilogo locale confrontabile con `GET /v1/riepilogo`. */
export async function riepilogoLocale(ent) {
  const out = {}; for (const t of ORDINE) { const vive = Object.values(ent).filter(e => e.t === t).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0)); out[t] = { n: vive.length, sum: await sha256(vive.map(e => e.k + '\n' + canon(e.body)).join('\n')) }; }
  return out;
}
/** Trasporto con sessione individuale: `credenziale()` restituisce il token LTS PERSONALE dell'utente (solo in memoria, mai salvato); il Worker lo verifica presso LTS e rilascia un token di sessione opaco, tenuto qui solo in memoria. Nessun segreto condiviso nel frontend. */
export const httpTrasporto = (base, { credenziale, profilo = 'base' }, f = fetch) => {
  let sess = null, rinnovo = 0;
  const raw = async (m, p, corpo, tok) => { try { const r = await f(base + p, { method: m, headers: { ...(tok ? { authorization: 'Bearer ' + tok } : {}), ...(corpo ? { 'content-type': 'application/json' } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined }); return { stato: r.status, json: await r.json().catch(() => ({})) }; } catch (e) { return { stato: 0, json: { errore: String(e?.message ?? e) } }; } };
  const lts = async () => { try { return (await credenziale())?.access ?? null; } catch { return null; } };
  const accedi = async () => { const t = await lts(); if (!t) return { stato: 401, json: { errore: 'accesso LTS con Authenticator richiesto' } }; const r = await raw('POST', '/v1/auth/login', { lts_token: t, profilo }); if (r.stato === 200) { sess = r.json.sessione; rinnovo = Date.now(); } return r; };
  const ch = async (m, p, corpo, tentativo = 0) => {
    if (!sess) { const r = await accedi(); if (r.stato !== 200) return r; }
    const r = await raw(m, p, corpo, sess);
    if (r.stato === 401 && tentativo === 0) {
      if (r.json.errore === 'rinnovo-lts-richiesto') { const t = await lts(); if (!t) { sess = null; return r; } const q = await raw('POST', '/v1/auth/rinnova', { lts_token: t }, sess); if (q.stato !== 200) { sess = null; return q; } return ch(m, p, corpo, 1); }
      sess = null; return ch(m, p, corpo, 1);
    }
    return r;
  };
  return { push: c => ch('POST', '/v1/push', c), pull: (da, lim = 200) => ch('GET', `/v1/pull?since=${da}&limit=${lim}`), riepilogo: () => ch('GET', '/v1/riepilogo'), quota: () => ch('GET', '/v1/quota'), elenco: () => ch('GET', '/v1/backup'), backup: () => ch('POST', '/v1/backup', {}), verificaBackup: id => ch('GET', `/v1/backup/${id}/verifica`), ripristina: id => ch('POST', '/v1/ripristino', { id, conferma: true }),
    async esci() { const s = sess; sess = null; if (s) await raw('POST', '/v1/auth/logout', {}, s); }, attiva: () => !!sess };
};

export function creaD1(core, { trasporto, client = uuid() } = {}) {
  const leggi = async () => { const [ack, coda, seq, scarti, attivo] = await Promise.all([NS_D1.ack, NS_D1.coda, NS_D1.seq, NS_D1.scarti, NS_D1.attivo].map(k => core.get(k))); return { ack: ack ?? {}, coda: coda ?? [], seq: seq ?? 0, scarti: scarti ?? [], attivo: !!attivo }; };
  const attivo = async () => !!(await core.get(NS_D1.attivo));
  /** Stato che il server avrà a coda svuotata: ack + effetti delle operazioni in coda. */
  const ombra = (ack, coda) => { const o = {}; for (const [k, a] of Object.entries(ack)) o[k] = a.e ? null : a.b; for (const op of coda) for (const c of op.changes) o[kk(c.t, c.k)] = c.op === 'del' ? null : canon(c.body); return o; };
  /** Accoda le differenze fra stato desiderato e quello del server (a coda svuotata): inserimenti, modifiche, eliminazioni; operazioni da ≤200 cambiamenti in ordine compatibile con le chiavi esterne. */
  async function accoda(snap, obs = []) {
    if (!(await attivo())) return { accodate: 0, disabilitato: true };
    const des = entita(snap, obs); let n = 0;
    await core.tx([NS_D1.ack, NS_D1.coda], cur => {
      const ack = cur[NS_D1.ack] ?? {}, coda = cur[NS_D1.coda] ?? [], om = ombra(ack, coda), cambi = [];
      for (const [k, e] of Object.entries(des)) { const b = canon(e.body); if (om[k] !== b) cambi.push({ t: e.t, k: e.k, op: 'put', body: e.body, ...(e.t === 'viaggi' ? { sosp: e.sosp } : {}) }); }
      for (const [k, b] of Object.entries(om)) { if (b == null || des[k]) continue; const [t, ...r] = k.split('|'), key = r.join('|'); if (t === 'osservazioni' || t === 'lapidi' || t === 'config') continue; cambi.push({ t, k: key, op: 'del', body: JSON.parse(b), ...(t === 'viaggi' ? { sosp: JSON.parse(b) && (ack[k]?.s ?? 0) } : {}) }); }
      cambi.sort((a, b) => ORDINE.indexOf(a.t) - ORDINE.indexOf(b.t) || (a.op === 'del') - (b.op === 'del')); if (!cambi.length) return null;
      const nuove = []; for (let i = 0; i < cambi.length; i += MAX_CAMBI) nuove.push({ opid: uuid(), t: Date.now(), tentativi: 0, changes: cambi.slice(i, i + MAX_CAMBI) }); n = nuove.length;
      return [[NS_D1.coda, [...coda, ...nuove]]];
    });
    return { accodate: n };
  }
  const baseDi = (ack, c) => ack[kk(c.t, c.k)]?.rev ?? 0;
  /** Invia in ordine le operazioni in coda; ritenta in modo idempotente (stesso opid). Si ferma (senza perdere nulla) su rete, quota, autorizzazione o disabilitazione. */
  async function drena() {
    if (!(await attivo())) return { inviate: 0, fermo: 'disabilitato' }; let inviate = 0, conflitti = 0;
    for (;;) {
      const { ack, coda } = await leggi(); const op = coda[0]; if (!op) return { inviate, conflitti };
      const cambi = op.changes.map(c => ({ ...c, base: c.t === 'osservazioni' || c.t === 'lapidi' ? 0 : baseDi(ack, c) })), r = await trasporto.push({ client, opid: op.opid, changes: cambi });
      if (r.stato === 200) { await core.tx([NS_D1.ack, NS_D1.coda], cur => { const a = { ...(cur[NS_D1.ack] ?? {}) }, q = cur[NS_D1.coda] ?? []; for (const c of op.changes) { const id = kk(c.t, c.k), rev = r.json.revs?.[id]; a[id] = { rev: rev ?? (a[id]?.rev ?? 1) + 1, b: canon(c.body), e: c.op === 'del' ? 1 : 0, s: c.sosp ?? 0 }; } return [[NS_D1.ack, a], [NS_D1.coda, q.filter(x => x.opid !== op.opid)]]; }); inviate++; continue; }
      if (r.stato === 409) { conflitti++; await risolvi(op, r.json.conflitti ?? []); continue; }
      if (r.stato === 422 || r.stato === 400) { await scarta(op, r.json.dettaglio ?? r.json.errore ?? 'rifiutata'); continue; }
      return { inviate, conflitti, fermo: r.stato === 0 ? 'rete' : r.stato === 429 ? 'quota' : r.stato === 401 ? 'non-autorizzato' : r.stato === 503 ? 'disabilitato' : 'errore-server' };
    }
  }
  /** Conflitto di revisione: la cancellazione prevale; vince la modifica più recente (`mod`); chi perde viene scartato dopo aver adottato la revisione del server (la riga arriva con la sincronizzazione). */
  async function risolvi(op, conflitti) {
    await core.tx([NS_D1.ack, NS_D1.coda, NS_D1.scarti], cur => {
      const a = { ...(cur[NS_D1.ack] ?? {}) }, coda = cur[NS_D1.coda] ?? [], sc = cur[NS_D1.scarti] ?? [], per = new Map(conflitti.map(c => [kk(c.t, c.k), c])), tieni = [];
      for (const c of op.changes) { const s = per.get(kk(c.t, c.k)); if (!s) { tieni.push(c); continue; } if (s.numero) { sc.push({ opid: op.opid, motivo: 'numero-duplicato', t: c.t, k: c.k }); continue; }
        a[kk(c.t, c.k)] = { rev: s.rev, b: s.body ? canon(s.body) : '', e: s.eliminato ? 1 : 0, s: s.sosp ?? 0 }; const locale = !s.eliminato && (c.op === 'del' || piuRecente(c.body, s.body)); if (locale) tieni.push(c); else sc.push({ opid: op.opid, motivo: s.eliminato ? 'eliminato-sul-server' : 'modifica-piu-recente-sul-server', t: c.t, k: c.k }); }
      const nuova = tieni.length && op.tentativi + 1 < MAX_TENTATIVI ? [{ ...op, opid: uuid(), tentativi: op.tentativi + 1, changes: tieni }] : []; if (tieni.length && !nuova.length) sc.push({ opid: op.opid, motivo: 'troppi-conflitti' });
      return [[NS_D1.ack, a], [NS_D1.coda, coda.flatMap(x => (x.opid === op.opid ? nuova : [x]))], [NS_D1.scarti, sc.slice(-200)]];
    });
  }
  const scarta = (op, motivo) => core.tx([NS_D1.coda, NS_D1.scarti], cur => [[NS_D1.coda, (cur[NS_D1.coda] ?? []).filter(x => x.opid !== op.opid)], [NS_D1.scarti, [...(cur[NS_D1.scarti] ?? []), { opid: op.opid, motivo: String(motivo).slice(0, 120), n: op.changes.length }].slice(-200)]]);
  /** Sincronizzazione incrementale: scarica solo le modifiche dopo l'ultimo `seq`, aggiorna le revisioni note e consegna le righe a `applica`. */
  async function tira(applica = () => {}) {
    if (!(await attivo())) return { righe: 0, fermo: 'disabilitato' }; let tot = 0;
    for (;;) {
      const { seq } = await leggi(), r = await trasporto.pull(seq); if (r.stato !== 200) return { righe: tot, fermo: r.stato === 0 ? 'rete' : r.stato === 401 ? 'non-autorizzato' : 'errore-server' };
      const { righe, seq: nuovo, altri } = r.json; await applica(righe);
      await core.tx([NS_D1.ack, NS_D1.seq], cur => { const a = { ...(cur[NS_D1.ack] ?? {}) }; for (const x of righe) a[kk(x.t, x.k)] = { rev: x.rev, b: canon(x.body), e: x.eliminato ? 1 : 0, s: x.sosp ?? 0 }; return [[NS_D1.ack, a], [NS_D1.seq, Math.max(cur[NS_D1.seq] ?? 0, nuovo)]]; }); tot += righe.length; if (!altri) return { righe: tot };
    }
  }
  /** Migrazione verificata dallo stato locale (IndexedDB/core): copia, confronto di conteggi e somme con il server e SOLO ALLORA marcatore. Lo stato locale non è mai modificato. */
  async function migra() {
    if (await core.get(NS_D1.mig)) return { migrato: false, motivo: 'già migrata' }; if (!(await attivo())) return { migrato: false, motivo: 'disabilitato' };
    const stato = valido(await core.get('w:state')); if (!stato) return { migrato: false, motivo: 'stato locale non valido' };
    const obs = new Map(); for (const k of await core.chiavi()) if (/^m:.+:obs$/.test(k)) for (const o of (await core.get(k)) ?? []) if (o && typeof o.id === 'string') obs.set(o.id, o);
    const des = entita(stato, [...obs.values()]), atteso = await riepilogoLocale(des), id = (await sha256(canon(atteso))).slice(0, 12), tutte = Object.values(des).sort((a, b) => ORDINE.indexOf(a.t) - ORDINE.indexOf(b.t));
    for (let i = 0, n = 0; i < tutte.length; i += MAX_CAMBI, n++) { const r = await trasporto.push({ client, opid: `mig-${id}-${n}`, changes: tutte.slice(i, i + MAX_CAMBI).map(e => ({ t: e.t, k: e.k, op: 'put', base: 0, body: e.body, ...(e.t === 'viaggi' ? { sosp: e.sosp } : {}) })) }); if (r.stato !== 200) return { migrato: false, motivo: 'push ' + r.stato + ' ' + (r.json.errore ?? '') }; }
    const v = await trasporto.riepilogo(); if (v.stato !== 200) return { migrato: false, motivo: 'verifica non disponibile' };
    for (const t of ORDINE) if (v.json[t]?.n !== atteso[t].n || v.json[t]?.sum !== atteso[t].sum) return { migrato: false, motivo: 'verifica fallita: ' + t };
    await core.tx([NS_D1.mig], cur => (cur[NS_D1.mig] ? null : [[NS_D1.mig, { v: 1, t: new Date().toISOString(), riepilogo: atteso }]])); await tira(); return { migrato: true, riepilogo: atteso };
  }
  const abilita = async (si = true) => core.put([[NS_D1.attivo, !!si]]);
  return { abilita, accoda, drena, tira, migra, leggi, sincronizza: async (snap, obs, applica) => { const t = await tira(applica), a = await accoda(snap, obs), d = await drena(); return { tira: t, accoda: a, drena: d }; } };
}
