/** LTS Smart Planning V6.1 — client D1: conversione stato↔righe, coda offline persistente e idempotente, sincronizzazione incrementale con gestione di revisioni e conflitti, migrazione verificata da IndexedDB. DISABILITATO per impostazione predefinita (`abilita` richiede il GO). Non importato da app.js. */
export const NS_D1 = { attivo: 'd1:attivo', legato: 'd1:legato' };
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
/** Base comune per la fusione per campo della configurazione: l'ultima versione del server nota a questo dispositivo (`ack`, letto PRIMA di applicare la ricezione). */
export const baseComune = ack => { const a = ack?.['config|cfg']; return a?.b && !a.e ? { cfg: JSON.parse(a.b) } : null; };
export function righeASnap(righe0) {
  const ult = new Map(); for (const r of righe0) { const id = kk(r.t, r.k); if (!ult.has(id) || r.rev >= ult.get(id).rev) ult.set(id, r); } const righe = [...ult.values()];
  const v = righe.filter(r => !r.eliminato), per = t => v.filter(r => r.t === t), cfg = Object.fromEntries(per('config').map(r => [r.k, r.body])), trips = per('viaggi').filter(r => !r.sosp).map(r => r.body), idDi = new Map(per('viaggi').map(r => [r.k, r.body.id]));
  const assign = Object.fromEntries(per('assegnazioni').filter(r => idDi.has(r.k)).map(r => [idDi.get(r.k), r.body.autista]));
  return { snap: { v: 2, salvato: '', tomb: { ...Object.fromEntries(righe.filter(r => r.eliminato && ({ viaggi: 1, autisti: 1, strutture: 1 })[r.t]).map(r => [{ viaggi: 'u:', autisti: 'd:', strutture: 'l:' }[r.t] + r.k, r.body?.mod && /^\d{4}-/.test(r.body.mod) ? r.body.mod : new Date().toISOString()])), ...Object.fromEntries(per('lapidi').map(r => [r.k, r.body])) }, cfg: cfg.cfg ?? {}, tt: cfg.tt ?? {}, locations: per('strutture').map(r => r.body), drivers: per('autisti').map(r => r.body), trips, sospesi: per('viaggi').filter(r => r.sosp).map(r => r.body), seq: cfg.seq?.v ?? 1, locks: cfg.locks ?? {}, learn: cfg.flags?.learn ?? undefined, adv: cfg.flags?.adv ?? undefined, etaQ: cfg.flags?.etaQ ?? undefined, prog: { ...(cfg.prog ?? { approval: null, conf53: {}, revocata: '', piano: null }), assign } }, obs: per('osservazioni').map(r => r.body) };
}
/** Riepilogo locale confrontabile con `GET /v1/riepilogo`. */
export async function riepilogoLocale(ent) {
  const out = {}; for (const t of ORDINE) { const vive = Object.values(ent).filter(e => e.t === t).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0)); out[t] = { n: vive.length, sum: await sha256(vive.map(e => e.k + '\n' + canon(e.body)).join('\n')) }; }
  return out;
}
/** Trasporto con sessione individuale: `credenziale()` restituisce il token LTS PERSONALE (solo in memoria); il Worker lo verifica presso LTS e rilascia un token opaco, tenuto qui solo in memoria. */
/** V6.2.1: errori TRANSITORI (rete, 5xx, 503 non «D1 disabilitato») ritentati fino a RIPROVA volte con attesa crescente (le richieste sono idempotenti: GET, push con opid, blocchi numerati); 429 e 507 mai ritentati subito: il chiamante riceve `ritenta` (secondi, da Retry-After). */
export const RIPROVA = 2, disabilitato = r => r.stato === 503 && /^D1 disabilitato/.test(r.json?.errore ?? ''), transitorio = r => r.stato === 0 || r.stato >= 500 && r.stato !== 507 && !disabilitato(r);
/** V6.9: `spazio` = spazio operativo condiviso (ruolo assegnato dal server); `postazione` = funzione che restituisce il segreto di una postazione piazzale (nessun account LTS). */
export const httpTrasporto = (base, { credenziale, profilo = 'base', spazio = null, postazione = null, attesa = ms => new Promise(r => setTimeout(r, ms)) }, f = fetch) => {
  let sess = null, scopo = null, tok = null, ko = null, ruolo = null;
  const raw = async (m, p, corpo, tok) => { try { const r = await f(base + p, { method: m, headers: { ...(tok ? { authorization: 'Bearer ' + tok } : {}), ...(corpo ? { 'content-type': 'application/json' } : {}) }, body: corpo ? JSON.stringify(corpo) : undefined }); const ra = parseInt(r.headers?.get?.('retry-after') ?? '', 10); return { stato: r.status, json: await r.json().catch(() => ({})), ...(ra > 0 ? { ritenta: ra } : {}) }; } catch (e) { return { stato: 0, json: { errore: String(e?.message ?? e) } }; } };
  const lts = async () => { try { return (await credenziale())?.access ?? null; } catch { return null; } };
  const accedi = async () => { const seg = postazione && (await postazione().catch(() => null)), t = seg ? 'postazione' : await lts(); if (!t) return { stato: 401, json: { errore: postazione ? 'postazione non abilitata' : 'accesso LTS con Authenticator richiesto' } }; const r = seg ? await raw('POST', '/v1/auth/postazione', { segreto: seg }) : await raw('POST', '/v1/auth/login', { lts_token: t, profilo, ...(spazio ? { spazio } : {}) }); if (r.stato === 200) { sess = r.json.sessione; scopo = r.json.scopo; ruolo = r.json.ruolo ?? null; tok = t; ko = null; } else ko = r; return r; };
  const ch = async (m, p, corpo, tentativo = 0) => {
    if (sess && !postazione) { const t = await lts(); if (t !== tok) sess = null; }
    if (!sess) { let r = await accedi(); for (let n = 0; transitorio(r) && n < RIPROVA; n++) { await attesa(250 * 4 ** n); r = await accedi(); } if (r.stato !== 200) return r; }
    let r = await raw(m, p, corpo, sess); for (let n = 0; transitorio(r) && n < RIPROVA; n++) { await attesa(250 * 4 ** n); r = await raw(m, p, corpo, sess); }
    if (r.stato === 401 && tentativo === 0) {
      if (r.json.errore === 'rinnovo-lts-richiesto') { const t = await lts(); if (!t) { sess = null; return r; } const q = await raw('POST', '/v1/auth/rinnova', { lts_token: t }, sess); if (q.stato !== 200) { sess = null; return q; } return ch(m, p, corpo, 1); }
      sess = null; return ch(m, p, corpo, 1);
    }
    return r;
  };
  /** Ripristino a blocchi: i dati restano invisibili fino alla convalida finale; qualunque errore annulla e lascia lo stato invariato. */
  const ripristina = async (id, { dopoBlocco } = {}) => {
    const i = await ch('POST', '/v1/ripristino/inizia', { id }); if (i.stato !== 200) return i;
    const { rid, blocchi } = i.json; for (let n = 0; n < blocchi; n++) { const b = await ch('POST', '/v1/ripristino/blocco', { rid, i: n }); if (b.stato !== 200) { await ch('POST', '/v1/ripristino/annulla', { rid }); return b; } await dopoBlocco?.(n, blocchi); }
    return ch('POST', '/v1/ripristino/convalida', { rid });
  };
  return { push: c => ch('POST', '/v1/push', c), pull: (da, lim = 200, canale = 'd', recenti = false) => ch('GET', `/v1/pull?since=${da}&limit=${lim}&canale=${canale}${recenti ? '&recenti=1' : ''}`), riepilogo: () => ch('GET', '/v1/riepilogo'), quota: () => ch('GET', '/v1/quota'), elenco: () => ch('GET', '/v1/backup'), backup: (completo = false) => ch('POST', '/v1/backup', { completo, opid: 'bk-' + crypto.randomUUID() }), verificaBackup: id => ch('GET', `/v1/backup/${id}/verifica`), ripristina, manutenzione: () => ch('POST', '/v1/manutenzione', {}),
    spazio: (m, p = '', corpo) => ch(m, '/v1/spazio' + p, corpo), ruolo: () => ruolo,
    async scopo() { if (sess && !postazione) { const t = await lts(); if (t !== tok) sess = null; } if (!sess) { const r = await accedi(); if (r.stato !== 200) return null; } return scopo; },
    /** Ultimo accesso rifiutato (per distinguere D1 disabilitato, quota, rete e autorizzazione). */
    ultimoRifiuto: () => ko,
    async esci() { const s = sess; sess = null; if (s) await raw('POST', '/v1/auth/logout', {}, s); }, attiva: () => !!sess };
};

/** Sincronizzazione basata su OPERAZIONI esplicite. Per ogni canale indipendente (`d` dati, `m` memoria) cursore, riconoscimenti (`ack`: ultima versione nota del server), coda e scarti sono separati e isolati per utente+profilo (`scopo` rilasciato dal Worker). Un cambiamento locale nasce solo da una differenza fra stato locale e ultima versione nota; un'eliminazione solo per una riga già vista localmente (`l`) e poi scomparsa — mai per una riga non ancora ricevuta. I dati ricevuti e il cursore si salvano nella stessa transazione. */
export function creaD1(core, { trasporto, client = uuid() } = {}) {
  let scope = null;
  const K = (c, n) => `d1:${scope}:${c}:${n}`, attivo = async () => !!(await core.get(NS_D1.attivo));
  /** Associa il dispositivo a un solo utente+profilo e ne restituisce l'identificativo; `fermo` se l'accesso manca o il dispositivo appartiene ad altri. */
  async function pronto() {
    if (!(await attivo())) return { fermo: 'disattivato' }; const legato = await core.get(NS_D1.legato); { const s = (await trasporto.scopo?.().catch(() => null)) ?? legato; if (!s) { const k = trasporto.ultimoRifiuto?.(); return k ? { fermo: fermoDi(k), ...(k.ritenta ? { ritenta: k.ritenta } : {}) } : { fermo: 'non-autorizzato' }; } scope = s; }
    if (!legato) await core.tx([NS_D1.legato], cur => (cur[NS_D1.legato] ? null : [[NS_D1.legato, scope]])); else if (legato !== scope) return { fermo: 'dispositivo-di-altro-utente' };
    return null;
  }
  const leggi = async () => { scope ??= (await trasporto.scopo?.().catch(() => null)) ?? (await core.get(NS_D1.legato)) ?? null; const s = scope ?? '?', g = k => core.get(`d1:${s}:${k}`); const [ack, coda, seq, scarti, ackM, codaM, seqM] = await Promise.all(['d:ack', 'd:coda', 'd:seq', 'd:scarti', 'm:ack', 'm:coda', 'm:seq'].map(g)); return { ack: ack ?? {}, coda: coda ?? [], seq: seq ?? 0, scarti: scarti ?? [], ackM: ackM ?? {}, codaM: codaM ?? [], seqM: seqM ?? 0, attivo: await attivo(), scope }; };
  const ombra = (ack, coda) => { const o = {}; for (const [k, a] of Object.entries(ack)) o[k] = a.e ? null : a.b; for (const op of coda) for (const c of op.changes) o[kk(c.t, c.k)] = c.op === 'del' ? null : canon(c.body); return o; };
  const sh = x => (typeof x === 'string' ? x.replace(/"_h":"[^"]*",?/, '') : x), IMM = new Set(['osservazioni', 'lapidi', 'config']);
  /** Accoda solo le differenze fra stato locale e ultima versione nota del server (più le operazioni già in coda). Nessuna eliminazione per righe mai viste localmente. */
  async function accoda(snap, obs = []) {
    const p = await pronto(); if (p) return { accodate: 0, ...p }; const des = entita(snap, []), dm = entita({}, obs); let n = 0;
    await core.tx([K('d', 'ack'), K('d', 'coda'), K('m', 'ack'), K('m', 'coda'), K('d', 'bloccati'), K('m', 'bloccati')], cur => {
      const ack = { ...(cur[K('d', 'ack')] ?? {}) }, coda = cur[K('d', 'coda')] ?? [], om = ombra(ack, coda), bl = cur[K('d', 'bloccati')] ?? {}, cambi = [], out = []; let toccato = false;
      for (const [k, e] of Object.entries(des)) { const b = canon(e.body), a = ack[k]; if (a && !a.l) { ack[k] = { ...a, l: 1 }; toccato = true; } if (a?.e && e.t === 'viaggi') continue; if (sh(om[k]) !== sh(b) && !(bl[k] === b && (e.t !== 'assegnazioni' || (des[kk('viaggi', e.k)] && bl[kk('viaggi', e.k)] === canon(des[kk('viaggi', e.k)].body))))) cambi.push({ t: e.t, k: e.k, op: 'put', body: e.body, ...(e.t === 'viaggi' ? { sosp: e.sosp } : {}) }); }
      for (const [k, a] of Object.entries(ack)) { if (a.e || !a.l || des[k] || om[k] == null) continue; const [t, ...r] = k.split('|'); if (IMM.has(t)) continue; cambi.push({ t, k: r.join('|'), op: 'del', body: JSON.parse(a.b), ...(t === 'viaggi' ? { sosp: a.s ?? 0 } : {}) }); }
      cambi.sort((a, b) => ORDINE.indexOf(a.t) - ORDINE.indexOf(b.t) || (a.op === 'del') - (b.op === 'del'));
      if (cambi.length) { const nuove = []; for (let i = 0; i < cambi.length; i += MAX_CAMBI) nuove.push({ opid: uuid(), t: Date.now(), tentativi: 0, changes: cambi.slice(i, i + MAX_CAMBI) }); n += nuove.length; out.push([K('d', 'coda'), [...coda, ...nuove]]); }
      if (toccato) out.push([K('d', 'ack'), ack]);
      const ackM = cur[K('m', 'ack')] ?? {}, codaM = cur[K('m', 'coda')] ?? [], inCoda = new Set(codaM.flatMap(op => op.changes.map(c => kk(c.t, c.k)))), blM = cur[K('m', 'bloccati')] ?? {}, nm = Object.keys(dm).filter(k => dm[k].t === 'osservazioni' && !ackM[k] && !blM[k] && !inCoda.has(k)).map(k => ({ t: 'osservazioni', k: dm[k].k, op: 'put', body: dm[k].body }));
      if (nm.length) { const nuove = []; for (let i = 0; i < nm.length; i += MAX_CAMBI) nuove.push({ opid: uuid(), t: Date.now(), tentativi: 0, changes: nm.slice(i, i + MAX_CAMBI) }); n += nuove.length; out.push([K('m', 'coda'), [...codaM, ...nuove]]); }
      return out.length ? out : null;
    });
    return { accodate: n };
  }
  const baseDi = (ack, c) => ack[kk(c.t, c.k)]?.rev ?? 0, FERMO = { 0: 'rete', 429: 'quota', 401: 'non-autorizzato', 403: 'non-autorizzato', 507: 'spazio' }, fermoDi = r => (disabilitato(r) ? 'disabilitato' : r.stato === 503 ? 'non-disponibile' : FERMO[r.stato] ?? 'errore-server');
  /** Invia in ordine le operazioni di un canale (stesso opid ⇒ idempotente). Rete, quota, autorizzazione ⇒ si ferma senza perdere nulla. */
  async function drenaCanale(c) {
    const kA = K(c, 'ack'), kQ = K(c, 'coda'); let inviate = 0, conflitti = 0, rinumera = false;
    for (;;) {
      const op = ((await core.get(kQ)) ?? [])[0]; if (!op) return { inviate, conflitti, rinumera };
      const ack = (await core.get(kA)) ?? {}, cambi = op.changes.map(x => ({ ...x, base: x.t === 'osservazioni' || x.t === 'lapidi' ? 0 : baseDi(ack, x) })), r = await trasporto.push({ client, opid: op.opid, changes: cambi });
      if (r.stato === 200) { await core.tx([kA, kQ], cur => { const a = { ...(cur[kA] ?? {}) }, q = cur[kQ] ?? []; for (const x of op.changes) { const id = kk(x.t, x.k); if (c === 'm') a[id] = 1; else a[id] = { rev: r.json.revs?.[id] ?? (a[id]?.rev ?? 1) + 1, b: canon(x.body), e: x.op === 'del' ? 1 : 0, s: x.sosp ?? 0, l: 1 }; } return [[kA, a], [kQ, q.filter(y => y.opid !== op.opid)]]; }); inviate++; continue; }
      if (r.stato === 409 && c === 'm') { conflitti++; await rifiutaM(op, r.json.conflitti ?? []); continue; }
      if (r.stato === 409) { conflitti++; const x = await risolvi(op, r.json.conflitti ?? []); if (x === 'attesa') return { inviate, conflitti, rinumera, attesaM: true }; if (x) rinumera = true; continue; }
      /** Osservazioni: un'operazione rifiutata si divide in operazioni singole, così si blocca solo l'osservazione non valida. */
      if ((r.stato === 422 || r.stato === 400) && c === 'm') { if (op.changes.length > 1) await core.tx([kQ], cur => [[kQ, (cur[kQ] ?? []).flatMap(x => (x.opid === op.opid ? op.changes.map(ch => ({ ...op, opid: uuid(), changes: [ch] })) : [x]))]]); else await rifiutaM(op, [], r.json.dettaglio ?? r.json.errore ?? 'rifiutata'); continue; }
      /** Dati: rifiuto 400/422 ⇒ operazione divisa per viaggio (viaggio e assegnazione restano insieme); un gruppo rifiutato è conservato tra gli scarti e bloccato finché non cambia: nessun rinvio continuo, nessuna perdita, nessun limite. */
      if (r.stato === 422 || r.stato === 400) { const gr = [...op.changes.reduce((m, x) => m.set(x.k, [...(m.get(x.k) ?? []), x]), new Map()).values()]; if (gr.length > 1) await core.tx([kQ], cur => [[kQ, (cur[kQ] ?? []).flatMap(x => (x.opid === op.opid ? gr.map(g => ({ ...op, opid: uuid(), changes: g })) : [x]))]]); else await bloccaD(op, r.json.dettaglio ?? r.json.errore ?? 'rifiutata'); continue; }
      return { inviate, conflitti, rinumera, fermo: fermoDi(r), ...(r.ritenta ? { ritenta: r.ritenta } : {}) };
    }
  }
  async function drena() { const p = await pronto(); if (p) return { inviate: 0, ...p }; const d1 = await drenaCanale('d'), m = await drenaCanale('m'), d2 = d1.attesaM && m.inviate ? await drenaCanale('d') : null, d = d2 ? { ...d2, inviate: d1.inviate + d2.inviate, conflitti: d1.conflitti + d2.conflitti, rinumera: d1.rinumera || d2.rinumera } : d1; return { inviate: d.inviate + m.inviate, conflitti: d.conflitti, rinumera: d.rinumera, d, m, ...(d.fermo ?? m.fermo ? { fermo: d.fermo ?? m.fermo } : {}) }; }
  /** Conflitto: la cancellazione prevale; vince la modifica più recente (`mod`); contenuto identico ⇒ si adotta la revisione senza scarti. Numero duplicato ⇒ la modifica NON si scarta: si ritira dalla coda (con le sue assegnazioni) e dopo la prossima ricezione, che rinumera in locale, viene riproposta con il nuovo numero. Ritorna true se serve rinumerare. */
  async function risolvi(op, conflitti) {
    /** Booking non ancora sul server ma in attesa nella coda delle osservazioni (stesso salvataggio locale): nessuno scarto, il viaggio si ripropone dopo l'invio delle osservazioni. */
    const mem = ((await core.get(K('m', 'coda'))) ?? []).flatMap(o => o.changes), bkm = new Set(mem.filter(c => c.body?.tipo === 'booking').map(c => c.body.dati?.id)), magm = new Set(mem.filter(c => c.body?.tipo === 'container').map(c => c.body.cid)), per = new Map(op.changes.map(c => [kk(c.t, c.k), c]));
    if (conflitti.some(x => x.t === 'viaggi' && (x.impegno === 'booking' && bkm.has(per.get(kk(x.t, x.k))?.body?.bk68) || x.impegno === 'accettazione' && per.get(kk(x.t, x.k))?.body?.mag64?.tipo === 'porto' && magm.has(per.get(kk(x.t, x.k))?.body?.container)))) return 'attesa';
    let rinumera = false; const kA = K('d', 'ack'), kQ = K('d', 'coda'), kS = K('d', 'scarti'), kB = K('d', 'bloccati');
    await core.tx([kA, kQ, kS, kB], cur => {
      /** V6.9 impegno (container o booking già preso da un altro dispositivo): nessuna sovrascrittura, scarto visibile; la stessa modifica non si ripropone finché non cambia. */
      const bl = { ...(cur[kB] ?? {}) }, sx = [...(cur[kS] ?? [])], imp = new Map(conflitti.filter(x => x.impegno).flatMap(x => [[kk(x.t, x.k), x.impegno], [kk('assegnazioni', x.k), x.impegno]])); // viaggio e assegnazione restano atomici: nessuna assegnazione orfana riproposta
      for (const c of op.changes) if (imp.has(kk(c.t, c.k))) { bl[kk(c.t, c.k)] = canon(c.body); sx.push({ opid: op.opid, motivo: imp.get(kk(c.t, c.k)) === 'booking' ? 'booking-esaurito' : imp.get(kk(c.t, c.k)) === 'accettazione' ? 'accettazione-pieno-da-verificare' : 'container-gia-impegnato', t: c.t, k: c.k }); }
      op = { ...op, changes: op.changes.filter(c => !imp.has(kk(c.t, c.k))) };
      const a = { ...(cur[kA] ?? {}) }, coda = cur[kQ] ?? [], sc = sx, per = new Map(conflitti.filter(x => !x.numero && !x.impegno).map(x => [kk(x.t, x.k), x])), num = new Set(conflitti.filter(x => x.numero).map(x => x.per)), tieni = [];
      for (const c of op.changes) {
        if (c.t === 'viaggi' && num.has(c.k) || c.t === 'assegnazioni' && num.has(c.k)) { rinumera = true; continue; }
        const s = per.get(kk(c.t, c.k)); if (!s) { tieni.push(c); continue; }
        const id = kk(c.t, c.k), prima = a[id], l = prima?.l ?? 0; a[id] = { rev: s.rev, b: s.body ? canon(s.body) : '', e: s.eliminato ? 1 : 0, s: s.sosp ?? 0, l };
        if (!s.eliminato && c.op !== 'del' && s.body && canon(c.body) === canon(s.body)) continue;
        /** V6.1.7 configurazione: revisione e configurazione comune originarie CONSERVATE; nessuna sovrascrittura né scarto. La ricezione successiva fonde per campo (base comune → locale + server) e l'invio riparte dalla revisione del server. */
        if (c.t === 'config' && c.k === 'cfg' && !s.eliminato && s.body) { if (prima) a[id] = prima; else delete a[id]; continue; }
        const locale = !s.eliminato && (c.op === 'del' || piuRecente(c.body, s.body)); if (locale) tieni.push(c); else sc.push({ opid: op.opid, motivo: s.eliminato ? 'eliminato-sul-server' : 'modifica-piu-recente-sul-server', t: c.t, k: c.k });
      }
      const nuova = tieni.length && op.tentativi + 1 < MAX_TENTATIVI ? [{ ...op, opid: uuid(), tentativi: op.tentativi + 1, changes: tieni }] : []; if (tieni.length && !nuova.length) sc.push({ opid: op.opid, motivo: 'troppi-conflitti' });
      return [[kA, a], [kQ, coda.flatMap(x => (x.opid === op.opid ? nuova : [x]))], [kS, sc], [kB, bl]];
    });
    return rinumera;
  }
  /** V6.9 osservazioni rifiutate per impegno (revisione del booking superata, quantità insufficiente): scarto visibile e mai riproposto; le altre osservazioni dell'operazione ripartono. */
  const rifiutaM = (op, conflitti, motivo = 'conflitto') => { const kQ = K('m', 'coda'), kS = K('m', 'scarti'), kB = K('m', 'bloccati'), no = new Map(conflitti.map(x => [kk(x.t, x.k), x.impegno])), tutte = !op.changes.some(c => no.has(kk(c.t, c.k)));
    return core.tx([kQ, kS, kB], cur => { const bl = { ...(cur[kB] ?? {}) }, sx = [...(cur[kS] ?? [])], resto = [];
      for (const c of op.changes) if (tutte || no.has(kk(c.t, c.k))) { bl[kk(c.t, c.k)] = 1; sx.push({ opid: op.opid, motivo: 'osservazione-rifiutata-' + String(no.get(kk(c.t, c.k)) ?? motivo).slice(0, 100), t: c.t, k: c.k }); } else resto.push(c);
      return [[kQ, (cur[kQ] ?? []).flatMap(x => (x.opid === op.opid ? (resto.length ? [{ ...op, opid: uuid(), changes: resto }] : []) : [x]))], [kS, sx], [kB, bl]]; }); };
  const bloccaD = (op, motivo) => { const kQ = K('d', 'coda'), kS = K('d', 'scarti'), kB = K('d', 'bloccati');
    return core.tx([kQ, kS, kB], cur => { const bl = { ...(cur[kB] ?? {}) }; for (const c of op.changes) bl[kk(c.t, c.k)] = canon(c.body); return [[kQ, (cur[kQ] ?? []).filter(x => x.opid !== op.opid)], [kS, [...(cur[kS] ?? []), ...op.changes.map(c => ({ opid: op.opid, motivo: String(motivo).slice(0, 120), t: c.t, k: c.k }))]], [kB, bl]]; }); };
  /** Aggiornamento del cursore e dei riconoscimenti, da eseguire NELLA STESSA transazione che salva i dati ricevuti (`{chiavi, fn}`). */
  const aggiornamento = (c, righe, nuovo) => { const kA = K(c, 'ack'), kS = K(c, 'seq'); return { chiavi: [kA, kS], fn: cur => { const a = { ...(cur[kA] ?? {}) }; for (const x of righe) { const id = kk(x.t, x.k); a[id] = c === 'm' ? 1 : { rev: x.rev, b: canon(x.body), e: x.eliminato ? 1 : 0, s: x.sosp ?? 0, l: a[id]?.l ?? 0 }; } return [[kA, a], [kS, Math.max(cur[kS] ?? 0, nuovo)]]; } }; };
  /** Ricezione incrementale di un canale: `applica(righe, agg)` DEVE salvare i dati e `agg` nella stessa transazione. Se fallisce, il cursore non avanza. */
  async function tiraCanale(c, applica) {
    let tot = 0; for (;;) {
      const seq = (await core.get(K(c, 'seq'))) ?? 0, r = await trasporto.pull(seq, 200, c); if (r.stato !== 200) return { righe: tot, fermo: fermoDi(r), ...(r.ritenta ? { ritenta: r.ritenta } : {}) };
      const { righe, seq: nuovo, altri } = r.json; const agg = aggiornamento(c, righe, nuovo);
      try { await (applica ? applica(righe, agg, (await core.get(K(c, 'ack'))) ?? {}) : core.tx(agg.chiavi, agg.fn)); } catch (e) { return { righe: tot, fermo: 'applicazione', errore: String(e?.message ?? e) }; }
      tot += righe.length; if (!altri) return { righe: tot };
    }
  }
  async function tira(applica) { const p = await pronto(); if (p) return { righe: 0, ...p }; const d = await tiraCanale('d', applica), m = await tiraCanale('m', null); return { righe: d.righe + m.righe, d, m, ...(d.fermo ?? m.fermo ? { fermo: d.fermo ?? m.fermo } : {}) }; }
  /** Ciclo completo per canale: riceve, accoda le differenze, invia; ripete (max 3 giri) finché conflitti o numeri duplicati non sono assorbiti. `host`: { snapshot(), obsLocali(), applicaDati(righe, agg), applicaMem(righe, agg) }. I canali sono indipendenti: un errore nella memoria non blocca i dati e viceversa. */
  async function sincronizza(host) {
    const p = await pronto(); if (p) return p; const out = {};
    for (const c of ['d', 'm']) {
      try { let t, d; for (let g = 0; g < 3; g++) { t = await tiraCanale(c, c === 'd' ? host.applicaDati : host.applicaMem); if (t.fermo) { await accoda(host.snapshot(), await host.obsLocali()); d = null; break; } await accoda(host.snapshot(), await host.obsLocali()); d = await drenaCanale(c); if (d.fermo || !(d.rinumera || d.conflitti)) break; } out[c] = { tira: t, drena: d }; if (t.fermo) out[c].fermo = t.fermo; else if (d?.fermo) out[c].fermo = d.fermo; const ra = t.ritenta ?? d?.ritenta; if (ra) out[c].ritenta = ra; }
      catch (e) { out[c] = { fermo: 'errore', errore: String(e?.message ?? e) }; }
    }
    if (out.d.drena?.attesaM && out.m.drena?.inviate) try { out.d.drena = await drenaCanale('d'); } catch (e) { out.d = { ...out.d, fermo: 'errore', errore: String(e?.message ?? e) }; } // viaggi in attesa del loro booking, appena inviato
    return { ...out, fermo: out.d.fermo ?? out.m.fermo, drena: out.d.drena, tira: out.d.tira, ...(out.d.ritenta ?? out.m.ritenta ? { ritenta: out.d.ritenta ?? out.m.ritenta } : {}) };
  }
  /** Prima sincronizzazione (anche del secondo dispositivo): nessuna copia massiva presunta su server vuoto — ricezione, unione, invio delle sole novità, poi verifica contro il riepilogo del server. Marcatore solo a verifica riuscita. */
  async function migra(host) {
    const p = await pronto(); if (p) return { migrato: false, motivo: p.fermo }; if (await core.get(K('x', 'mig'))) return { migrato: false, motivo: 'già migrata' };
    const s = await sincronizza(host); if (s.fermo) return { migrato: false, motivo: 'sincronizzazione ' + s.fermo };
    const L = await leggi(); if (L.coda.length || L.codaM.length) return { migrato: false, motivo: 'coda non vuota' };
    const v = await trasporto.riepilogo(); if (v.stato !== 200) return { migrato: false, motivo: 'verifica non disponibile' };
    const ent = {}; for (const [k, a] of Object.entries(L.ack)) if (!a.e) { const [t, ...r] = k.split('|'); ent[k] = { t, k: r.join('|'), body: JSON.parse(a.b) }; } const atteso = await riepilogoLocale(ent);
    for (const t of ORDINE) { if (t === 'osservazioni') { if (v.json[t]?.n !== Object.keys(L.ackM).length) return { migrato: false, motivo: 'verifica fallita: ' + t }; continue; } if (v.json[t]?.n !== atteso[t].n || v.json[t]?.sum !== atteso[t].sum) return { migrato: false, motivo: 'verifica fallita: ' + t }; }
    await core.tx([K('x', 'mig')], cur => (cur[K('x', 'mig')] ? null : [[K('x', 'mig'), { v: 2, t: new Date().toISOString(), riepilogo: atteso }]])); return { migrato: true, riepilogo: atteso };
  }
  const abilita = async (si = true) => core.put([[NS_D1.attivo, !!si]]);
  return { abilita, accoda, drena, tira, migra, leggi, sincronizza, pronto, scope: () => scope };
}
