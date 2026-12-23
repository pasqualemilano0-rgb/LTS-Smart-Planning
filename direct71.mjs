/** LTS Smart Planning V7.1 — accesso diretto a Supabase, indipendente dal ruolo LTS Admin (account dedicato, password + Authenticator, permessi sp71).
 *  DISATTIVATO finché ATTIVO71 è false: nessuna richiesta di rete. Le autorizzazioni sono applicate dal server (public.sp71_snapshot); questa interfaccia non è un controllo di sicurezza.
 *  Token solo in memoria. Ultimo snapshot valido conservato in IndexedDB del dispositivo, per account: mai cancellato da sessione scaduta, rete assente o ricarica. */
import { LTS_ENDPOINTS, DATA_API_KEY, PINNED, sha256 } from './lts-client.mjs';
import { readCloud } from './cloud51.mjs';
import { idbCore } from './core60.mjs';

export const ATTIVO71 = false;
const ORIGIN = new URL(LTS_ENDPOINTS.loginEndpoint).origin, UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i, TIMEOUT_MS = 20000;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const errore = (message, status) => Object.assign(new Error(message), { status });
const AMBITI = { clienti: 'Clienti e sedi', autisti: 'Autisti', tariffe: 'Tariffe ed extra', storico: 'Storico aggregato' };

/** Client: Supabase Auth (GoTrue) + RPC sp71_snapshot. Interfaccia `cloudPage` compatibile con readCloud (cloud51.mjs). */
export function creaClient71({ f = (...a) => fetch(...a), origin = ORIGIN, apikey = DATA_API_KEY, pins = PINNED, now = () => Date.now() } = {}) {
  let s = null, attesa = null, epoch = 0, verificato = null;
  const host = new URL(origin).hostname;
  async function call(path, body, bearer = null) {
    if (!(await (verificato ??= sha256(host).then(h => pins.includes(h))))) throw errore('Progetto non verificato: nessuna richiesta inviata.', 0);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const r = await f(origin + path, { method: 'POST', credentials: 'omit', redirect: 'error', mode: 'cors', cache: 'no-store', signal: ctl.signal,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', apikey, ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }, body: JSON.stringify(body ?? {}) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw errore(r.status === 401 || r.status === 403 ? 'Accesso non autorizzato o sessione terminata.' : r.status === 409 ? 'Generazione aggiornata.' : 'Servizio non disponibile (' + r.status + ').', r.status);
      if (!d || typeof d !== 'object') throw errore('Risposta non valida.', 502);
      return d;
    } catch (e) { throw e.status !== undefined ? e : errore('Rete non disponibile.', 0); } finally { clearTimeout(t); }
  }
  const sessione = (d, uid) => {
    const ttl = d?.expires_in * 1000;
    if (typeof d?.access_token !== 'string' || typeof d.refresh_token !== 'string' || !Number.isSafeInteger(ttl) || ttl <= 0 || !UUID.test(d.user?.id ?? '') || (uid && d.user.id !== uid)) throw errore('Sessione non valida.', 502);
    return { access: d.access_token, refresh: d.refresh_token, scade: now() + ttl, uid: d.user.id };
  };
  const fine = () => { s = attesa = null; epoch++; };
  async function token() {
    if (!s) throw errore('Accedi prima.', 401);
    if (now() < s.scade - 30000) return s.access;
    const e = epoch; try { const n = sessione(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh }), s.uid); if (e === epoch) s = n; return n.access; }
    catch (x) { if (x.status === 400 || x.status === 401 || x.status === 403) fine(); throw x; }
  }
  return {
    get autenticato() { return !!s; }, get uid() { return s?.uid ?? null; }, get epoch() { return epoch; }, get inAttesa() { return !!attesa; },
    async accedi(email, password) {
      fine(); if (typeof email !== 'string' || !/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email) || typeof password !== 'string' || !password) throw errore('Email e password richieste.', 400);
      const d = await call('/auth/v1/token?grant_type=password', { email, password }), b = sessione(d), fat = (d.user.factors ?? []).find(x => x?.factor_type === 'totp' && x.status === 'verified');
      if (!fat) { await call('/auth/v1/logout?scope=local', {}, b.access).catch(() => {}); throw errore('Authenticator non configurato per questo account.', 403); }
      attesa = { ...b, fid: fat.id };
    },
    async verifica(code) {
      if (!attesa) throw errore('Accedi prima.', 401); if (!/^\d{6}$/.test(code ?? '')) throw errore('Codice a sei cifre richiesto.', 400);
      const a = attesa, ch = await call('/auth/v1/factors/' + encodeURIComponent(a.fid) + '/challenge', {}, a.access);
      s = sessione(await call('/auth/v1/factors/' + encodeURIComponent(a.fid) + '/verify', { challenge_id: ch.id, code }, a.access), a.uid); attesa = null; epoch++;
    },
    async esci() { const b = s?.access ?? attesa?.access; fine(); if (b) await call('/auth/v1/logout?scope=local', {}, b).catch(() => {}); },
    async cloudPage(version = null, after = null) {
      const e = epoch, t = await token();
      try { return await call('/rest/v1/rpc/sp71_snapshot', { p_version: version, p_after: after }, t); }
      catch (x) { if ((x.status === 401 || x.status === 403) && e === epoch) fine(); throw x; }
    },
  };
}

/** Lettore con conservazione: lo snapshot salvato è sostituito solo da una lettura completa e valida; 403 = accesso revocato ⇒ snapshot nascosto (non usato) finché lo stesso account non legge di nuovo. */
let disp = null; const archivio = () => (disp ??= idbCore('lts-sp-direct71'));
export function creaAccesso71({ attivo = ATTIVO71, cliente = creaClient71(), core = archivio, dopo = () => {} } = {}) {
  let ultimo = null, msg = '', occupato = false, caricato = false;
  const K = uid => 'snap:' + uid;
  async function carica() { if (caricato) return; caricato = true; const uid = await core().get('ultimo'); const x = uid ? await core().get(K(uid)) : null; ultimo = x && !x.bloccato ? x : null; }
  async function leggi() {
    const uid = cliente.uid; const prec = (await core().get(K(uid))) ?? null;
    try {
      let scopes = []; const r = await readCloud({ cloudPage: async (v, a) => { const p = await cliente.cloudPage(v, a); if (!a) scopes = Array.isArray(p.scopes) ? p.scopes.filter(x => x in AMBITI) : []; return p; } }, prec && !prec.bloccato ? prec.dati : null);
      if (!r.buckets) { msg = r.info?.enabled === false ? 'Aggiornamento server non attivo: resta l’ultimo snapshot valido.' : 'Primo snapshot non ancora pubblicato.'; if (prec && !prec.bloccato) ultimo = prec; return; }
      const x = { uid, dati: { ...r, scopes }, salvato: new Date().toISOString(), bloccato: false }; await core().put([[K(uid), x], ['ultimo', uid]]); ultimo = x; msg = 'Snapshot aggiornato.';
    } catch (e) {
      if (e.status === 403 && prec) { await core().put([[K(uid), { ...prec, bloccato: true }]]); ultimo = null; msg = 'Accesso revocato o non autorizzato: snapshot di questo account non più mostrato.'; }
      else msg = e.status === 401 || e.status === 403 ? 'Sessione terminata: accedi di nuovo. Resta l’ultimo snapshot valido.' : e.status === 0 ? 'Rete assente: resta l’ultimo snapshot valido.' : e.message;
    }
  }
  const run = async f => { if (occupato) return; occupato = true; dopo(); try { await f(); } catch (e) { msg = e.message; } finally { occupato = false; dopo(); } };
  function carta() {
    if (!caricato) carica().then(dopo, () => {});
    const d = ultimo?.dati, n = k => d?.buckets?.[k]?.length ?? 0, dis = !attivo || occupato ? ' disabled' : '';
    const fresco = d?.info?.lastOk ? new Date(d.info.lastOk).toLocaleString('it-IT') : '—';
    const corpo = !cliente.autenticato ? (cliente.inAttesa
      ? `<form id="a71-mfa" class="row"><label>Codice Authenticator <input id="a71-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"${dis}></label><button class="btn ok"${dis}>Verifica</button></form>`
      : `<form id="a71-login" class="row"><label>Email <input id="a71-email" type="email" autocomplete="username"${dis}></label><label>Password <input id="a71-pw" type="password" autocomplete="current-password"${dis}></label><button class="btn ok"${dis}>Accedi</button></form>`)
      : `<div class="row"><button class="btn" id="a71-leggi"${dis}>Aggiorna snapshot</button><button class="btn alt" id="a71-esci"${dis}>Esci</button></div>`;
    return `<section class="card" id="a71"${occupato ? ' aria-busy="true"' : ''}><h2>Accesso diretto Smart Planning</h2>
  <p class="note">${attivo ? 'Account Smart Planning dedicato con Authenticator: non serve l’accesso amministratore LTS.' : '<b>Non attivo</b> · nessuna richiesta di rete finché non è autorizzato.'}</p>${corpo}
  <p id="a71-msg" role="status">${esc(msg)}</p>
  ${d ? `<div class="tw"><table><tbody><tr><th>Generazione</th><td id="a71-gen">${esc(d.version)}</td></tr><tr><th>Ultimo aggiornamento server</th><td>${esc(fresco)}${d.info?.anomaly ? ' · anomalia ' + esc(d.info.anomaly) : ''}</td></tr>
  <tr><th>Salvato su questo dispositivo</th><td>${esc(new Date(ultimo.salvato).toLocaleString('it-IT'))}${cliente.autenticato ? '' : ' · sessione non attiva'}</td></tr>
  <tr><th>Ambiti</th><td id="a71-ambiti">${esc((d.scopes ?? []).map(a => AMBITI[a] ?? a).join(', '))}</td></tr>
  <tr><th>Clienti e sedi</th><td id="a71-n-site">${n('site')}</td></tr><tr><th>Autisti</th><td id="a71-n-driver">${n('driver')}</td></tr><tr><th>Tariffe · extra</th><td id="a71-n-tariff">${n('tariff')} · ${n('extra')}</td></tr>
  <tr><th>Storico (viaggi aggregati)</th><td id="a71-storico">${d.memoria ? d.memoria.viaggi : '—'}</td></tr></tbody></table></div>` : '<p class="note" id="a71-vuoto">Nessuno snapshot salvato su questo dispositivo.</p>'}
  </section>`;
  }
  function lega() {
    const q = s => document.querySelector(s); if (!attivo) return;
    const l = q('#a71-login'); if (l) l.onsubmit = e => { e.preventDefault(); const [em, pw] = [q('#a71-email').value.trim(), q('#a71-pw').value]; run(async () => { await cliente.accedi(em, pw); msg = 'Inserisci il codice Authenticator.'; }); };
    const m = q('#a71-mfa'); if (m) m.onsubmit = e => { e.preventDefault(); const c = q('#a71-code').value.trim(); run(async () => { await cliente.verifica(c); msg = 'Accesso confermato.'; await leggi(); }); };
    const r = q('#a71-leggi'); if (r) r.onclick = () => run(leggi);
    const x = q('#a71-esci'); if (x) x.onclick = () => run(async () => { await cliente.esci(); msg = 'Uscito. Resta l’ultimo snapshot valido su questo dispositivo.'; });
  }
  return { carta, lega, leggi: () => run(leggi), carica, get ultimo() { return ultimo; } };
}
