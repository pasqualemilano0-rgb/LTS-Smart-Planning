/** LTS Smart Planning V7.1 — accesso diretto a Supabase, indipendente dal ruolo LTS Admin (account dedicato, password + Authenticator, permessi sp71).
 *  DISATTIVATO finché ATTIVO71 è false: nessuna richiesta di rete. Le autorizzazioni sono applicate dal server (public.sp71_snapshot); questa interfaccia non è un controllo di sicurezza.
 *  Token di accesso solo in memoria; credenziale di rinnovo solo nella scheda (sessionStorage, come la continuità V6.6.1), tolta a uscita, revoca e fine sessione.
 *  Snapshot per account in IndexedDB del dispositivo, segregati: si vedono e si applicano solo per l'account della sessione della scheda, se coincide con l'archivio locale attivo. */
import { LTS_ENDPOINTS, DATA_API_KEY, PINNED, sha256 } from './lts-client.mjs';
import { readCloud } from './cloud51.mjs';
import { idbCore, canaleSchede } from './core60.mjs';

export const ATTIVO71 = true; // release temporaneo, server con permesso a scadenza
export const PILOTA71 = true;
export const FINE71 = '2027-01-03T07:56:30Z';
const ORIGIN = new URL(LTS_ENDPOINTS.loginEndpoint).origin, UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i, TIMEOUT_MS = 20000;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const errore = (message, status) => Object.assign(new Error(message), { status });
const AMBITI = { clienti: 'Clienti e sedi', autisti: 'Autisti', tariffe: 'Tariffe ed extra', storico: 'Storico aggregato' };

/** Client: Supabase Auth (GoTrue) + RPC sp71_snapshot. Interfaccia `cloudPage` compatibile con readCloud (cloud51.mjs). */
const K_TAB = 'lts-sp-direct71-v1';
/** Credenziale di rinnovo della scheda: solo di una sessione confermata con Authenticator (AAL2); mai dopo la sola password. */
export const custodiaScheda = (ss = () => globalThis.sessionStorage) => ({
  leggi() { try { const x = JSON.parse(ss().getItem(K_TAB)); return x?.aal === 'aal2' && UUID.test(x.uid ?? '') && typeof x.refresh === 'string' ? x : null; } catch { return null; } },
  salva(x) { try { ss().setItem(K_TAB, JSON.stringify({ ...x, aal: 'aal2' })); } catch {} }, togli() { try { ss().removeItem(K_TAB); } catch {} },
});
/** Claim JWT leggibili; null se non validi. Il server resta il controllo autorizzativo. */
const claimsDi = t => { try { const parts = t.split('.'); if (parts.length !== 3) return null; return JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; } };
export function creaClient71({ f = (...a) => fetch(...a), origin = ORIGIN, apikey = DATA_API_KEY, pins = PINNED, now = () => Date.now(), custodia = custodiaScheda() } = {}) {
  let s = null, attesa = null, epoch = 0, verificato = null, rinnovo = null;
  const host = new URL(origin).hostname;
  async function call(path, body, bearer = null) {
    const getUser = path === '/auth/v1/user'; if (getUser && !bearer) throw errore('Sessione non valida.', 401);
    if (!(await (verificato ??= sha256(host).then(h => pins.includes(h))))) throw errore('Progetto non verificato: nessuna richiesta inviata.', 0);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const r = await f(origin + path, { method: getUser ? 'GET' : 'POST', credentials: 'omit', redirect: 'error', mode: 'cors', cache: 'no-store', signal: ctl.signal,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', apikey, ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }, ...(getUser ? {} : { body: JSON.stringify(body ?? {}) }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) throw errore(r.status === 401 || r.status === 403 ? 'Accesso non autorizzato o sessione terminata.' : r.status === 409 ? 'Generazione aggiornata.' : 'Servizio non disponibile (' + r.status + ').', r.status);
      if (!d || typeof d !== 'object') throw errore('Risposta non valida.', 502);
      return d;
    } catch (e) { throw e.status !== undefined ? e : errore('Rete non disponibile.', 0); } finally { clearTimeout(t); }
  }
  const sessione = (d, uid, aal2 = false) => {
    const ttl = d?.expires_in * 1000;
    const c = typeof d?.access_token === 'string' ? claimsDi(d.access_token) : null;
    // The server verifies the JWT cryptographically. Even the local UI refuses
    // missing/mismatching claims; GoTrue MFA verify/refresh can omit user.
    if (!c || c.iss !== origin + '/auth/v1' || c.role !== 'authenticated' || c.aal !== (aal2 ? 'aal2' : 'aal1') ||
        !UUID.test(c.sub ?? '') || (uid && c.sub !== uid) || (d.user?.id && d.user.id !== c.sub) ||
        typeof d.refresh_token !== 'string' || !d.refresh_token || !Number.isSafeInteger(ttl) || ttl <= 0) throw errore('Sessione non valida.', 502);
    return { access: d.access_token, refresh: d.refresh_token, scade: now() + ttl, uid: c.sub };
  };
  const fine = () => { s = attesa = rinnovo = null; epoch++; custodia.togli(); };
  /** Risposta arrivata dopo uscita, revoca o nuovo accesso: mai adottata né conservata; la sessione creata nel frattempo è chiusa sul server. */
  const tardiva = async n => { await call('/auth/v1/logout?scope=local', {}, n.access).catch(() => {}); throw errore('Sessione terminata.', 401); };
  /** Conferma AAL2: unico punto che rende attiva una sessione e ne conserva il rinnovo nella scheda. */
  const conferma = n => { s = n; custodia.salva({ uid: n.uid, refresh: n.refresh }); };
  function token() {
    if (!s) return Promise.reject(errore('Accedi prima.', 401));
    if (now() < s.scade - 30000) return Promise.resolve(s.access);
    const e = epoch, uid = s.uid;
    return (rinnovo ??= (async () => {
      try { const n = sessione(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh }), uid, true); if (e !== epoch) return tardiva(n); conferma(n); return n.access; }
      catch (x) { if ((x.status === 400 || x.status === 401 || x.status === 403 || x.status === 502) && e === epoch) fine(); throw x; }
      finally { if (e === epoch) rinnovo = null; }
    })());
  }
  return {
    get autenticato() { return !!s; }, get confermato() { return !!s?.access; }, get uid() { return s?.uid ?? null; },
    /** Dopo una ricarica: solo una sessione già confermata con Authenticator, da riconfermare col server al primo uso (rinnovo). */
    riprendi() { const c = custodia.leggi(); if (c && !s && !attesa) { s = { access: null, refresh: c.refresh, scade: 0, uid: c.uid }; epoch++; } return s?.uid ?? null; },
    chiudi() { fine(); }, get epoch() { return epoch; }, get inAttesa() { return !!attesa; },
    async accedi(email, password) {
      fine(); const e = epoch; if (typeof email !== 'string' || !/^[^\s@]{1,64}@[^\s@]{1,190}$/.test(email) || typeof password !== 'string' || !password) throw errore('Email e password richieste.', 400);
      const d = await call('/auth/v1/token?grant_type=password', { email, password }), b = sessione(d);
      if (e !== epoch) return tardiva(b);
      // The verified user endpoint is authoritative for the TOTP roster. Some
      // password responses do not include factors at all.
      let u; try { u = await call('/auth/v1/user', null, b.access); } catch (x) { await call('/auth/v1/logout?scope=local', {}, b.access).catch(() => {}); throw x; }
      if (e !== epoch) return tardiva(b);
      if (u.id !== b.uid) { await call('/auth/v1/logout?scope=local', {}, b.access).catch(() => {}); throw errore('Account non coerente.', 403); }
      const fat = (u.factors ?? []).find(x => x?.factor_type === 'totp' && x.status === 'verified');
      if (!fat) { await call('/auth/v1/logout?scope=local', {}, b.access).catch(() => {}); throw errore('Authenticator non configurato per questo account.', 403); }
      attesa = { ...b, fid: fat.id }; // solo in memoria: nessuna credenziale conservata prima dell'Authenticator
    },
    async verifica(code) {
      if (!attesa) throw errore('Accedi prima.', 401); if (!/^\d{6}$/.test(code ?? '')) throw errore('Codice a sei cifre richiesto.', 400);
      const a = attesa, e = epoch, ch = await call('/auth/v1/factors/' + encodeURIComponent(a.fid) + '/challenge', {}, a.access);
      if (e !== epoch) throw errore('Sessione terminata.', 401);
      const n = sessione(await call('/auth/v1/factors/' + encodeURIComponent(a.fid) + '/verify', { challenge_id: ch.id, code }, a.access), a.uid, true);
      if (e !== epoch || attesa !== a) return tardiva(n);
      let u; try { u = await call('/auth/v1/user', null, n.access); } catch (x) { await call('/auth/v1/logout?scope=local', {}, n.access).catch(() => {}); if (e === epoch) fine(); throw x; }
      if (e !== epoch || attesa !== a) return tardiva(n);
      if (u.id !== n.uid || !(u.factors ?? []).some(x => x?.id === a.fid && x.factor_type === 'totp' && x.status === 'verified')) { await call('/auth/v1/logout?scope=local', {}, n.access).catch(() => {}); if (e === epoch) fine(); throw errore('Account o MFA non coerenti.', 403); }
      attesa = null; epoch++; conferma(n);
    },
    async esci() { const b = s?.access ?? attesa?.access; fine(); if (b) await call('/auth/v1/logout?scope=local', {}, b).catch(() => {}); },
    async cloudPage(version = null, after = null) {
      const e = epoch, t = await token(); if (e !== epoch) throw errore('Sessione terminata.', 401);
      try { return await call('/rest/v1/rpc/sp71_snapshot', { p_version: version, p_after: after }, t); }
      catch (x) { if ((x.status === 401 || x.status === 403) && e === epoch) fine(); throw x; }
    },
  };
}

const VISTE = { site: 'clienti', driver: 'autisti', tariff: 'tariffe', extra: 'tariffe' };
const ambitiDi = p => (Array.isArray(p?.scopes) ? [...new Set(p.scopes.filter(x => x in AMBITI))].sort() : []);
/** Dati non più permessi rimossi subito: righe per tipo e memoria aggregata secondo gli ambiti correnti. */
export const filtra = (d, scopes) => ({ ...d, scopes, memoria: scopes.includes('storico') ? d.memoria : null, memory: scopes.includes('storico') ? (d.memory ?? []) : [], buckets: Object.fromEntries(Object.entries(d.buckets ?? {}).map(([k, v]) => [k, scopes.includes(VISTE[k]) ? v : []])) });

/** Lettore segregato per account. `host` collega l'app: account() archivio attivo; libero() nessun accesso LTS Admin in corso (lettore V6.9 intatto);
 *  entra(uid) passa all'archivio dell'account (true | false | 'ricarica'); applica(dati) importa nell'unica sorgente dell'app; ritira(motivo) toglie i dati importati. */
let disp = null; const archivio = () => (disp ??= idbCore('lts-sp-direct71'));
const HOST = { account: () => null, libero: () => true, entra: async () => true, applica: () => '', ritira: () => {} };
export const canale71 = () => canaleSchede('lts-sp-direct71');
/** Record per account, unica chiave `snap:<uid>` aggiornata solo in transazione: { uid, rev, bloccato, dati, salvato }.
 *  `rev` è la revisione autorizzativa condivisa dalle schede: cresce a ogni riduzione, blocco (403) o snapshot salvato.
 *  Barriera: uno snapshot si salva solo se `rev` è ancora quella letta all'inizio della lettura; riduzioni e blocchi si applicano sempre (mai annullati da risposte tardive).
 *  Riabilitazione solo con una lettura iniziata dopo il blocco e accettata dal server (nuovo accesso: il blocco chiude le sessioni di tutte le schede dell'account). */
export function creaAccesso71({ attivo = ATTIVO71, soloOnline = PILOTA71, finePilota = FINE71, ora = () => Date.now(), cliente = creaClient71(), core = archivio, dopo = () => {}, host = HOST, canale = canale71 } = {}) {
  let snap = null, msg = '', occupato = false;
  const K = uid => 'snap:' + uid, scaduto = () => soloOnline && (!Number.isFinite(Date.parse(finePilota)) || ora() >= Date.parse(finePilota)), offline = () => globalThis.navigator?.onLine === false, mio = () => !!cliente.uid && cliente.uid === host.account(), bus = attivo ? canale() : { invia() {}, ascolta() {} };
  const mostra = async uid => { const x = await core().get(K(uid)); snap = x && !x.bloccato && x.dati ? x : null; if (snap) { const e = host.applica(snap.dati); if (e) msg = e; } };
  const via = (motivo, m, uid = null) => { snap = null; host.ritira(motivo, uid); msg = m; };
  const scrivi = async (uid, f) => { let out = null; await core().tx([K(uid)], c => { out = f(c[K(uid)] ?? null); return out ? [[K(uid), out]] : null; }); if (out) bus.invia({ uid, rev: out.rev }); return out; };
  /** Pilot online-only: abort local data access at deadline/offline. The
   * server is authoritative for the permit; the UI also clears its cache,
   * preserves local drafts and does not fetch again automatically. */
  async function chiudiPilota(testo, uid = undefined) {
    // At offline start the tab may not yet have restored its own custody.
    // Read the local UID without a request, so even that cache is retired.
    if (uid === undefined) uid = cliente.uid ?? cliente.riprendi() ?? snap?.uid ?? null;
    if (!cliente.uid || cliente.uid === uid) cliente.chiudi();
    if (uid) {
      if (host.account() === uid && host.libero()) via('sessione terminata', testo, uid);
      else if (snap?.uid === uid) snap = null;
      await scrivi(uid, c => ({ uid, rev: (c?.rev ?? 0) + 1, bloccato: true, dati: null, salvato: null }));
    } else msg = testo;
    dopo();
  }
  function verificaFinestra() {
    if (!attivo || !soloOnline) return;
    if (scaduto()) return chiudiPilota('Finestra pilota terminata: accesso locale chiuso.').catch(() => {});
    if (offline()) return chiudiPilota('Rete assente: Direct Sync sospeso. Accedi online.').catch(() => {});
  }
  if (attivo && soloOnline && globalThis.document) {
    globalThis.addEventListener('offline', verificaFinestra);
    globalThis.addEventListener('pageshow', verificaFinestra);
    document.addEventListener('visibilitychange', verificaFinestra);
    const ms = Date.parse(finePilota) - ora();
    if (Number.isFinite(ms) && ms > 0) setTimeout(verificaFinestra, Math.min(ms + 30, 2147483647));
  }
  /** Allinea questa scheda al record condiviso: blocco con revisione ≥ min ⇒ sessione chiusa e dati nascosti (un blocco già noto non chiude un nuovo accesso); altra revisione ⇒ dati ripresi dal dispositivo. */
  async function allinea(uid, motivo, min) {
    if (!uid || cliente.uid !== uid) return; const x = await core().get(K(uid));
    if (x?.bloccato && x.rev >= min) { cliente.chiudi(); via('accesso revocato', 'Accesso revocato o non autorizzato: dati di questo account non più mostrati.', uid); return dopo(); }
    if (!x?.dati || x.bloccato || !mio() || x.rev === snap?.rev) return; snap = x; host.ritira(motivo); host.applica(x.dati); dopo();
  }
  bus.ascolta(m => { allinea(m?.uid, 'ambiti cambiati', m?.rev).catch(() => {}); });
  async function leggi() {
    if (!attivo) { msg = 'Direct Sync non attivo.'; return; }
    if (soloOnline && (scaduto() || offline())) return chiudiPilota(scaduto() ? 'Finestra pilota terminata.' : 'Rete assente: Direct Sync sospeso. Accedi online.');
    const uid = cliente.uid, ep = cliente.epoch; if (!uid) throw errore('Accedi prima.', 401);
    const cambiati = Object.assign(new Error('Ambiti cambiati durante la lettura: riprova.'), { ambiti: true }), superata = Object.assign(new Error('Autorizzazioni aggiornate in un’altra scheda: dati ripresi dal dispositivo.'), { superata: true });
    const riduci = sc => scrivi(uid, c => { const ok = (c?.dati?.scopes ?? []).filter(x => sc.includes(x)); return !c?.dati || c.bloccato || ok.length === c.dati.scopes.length ? null : { ...c, rev: c.rev + 1, dati: filtra(c.dati, ok) }; }).then(() => allinea(uid, 'ambiti cambiati', r0 + 1));
    let scopes = null, prev = null, r0 = 0;
    const lettore = { cloudPage: async (v, a) => {
      const p = await cliente.cloudPage(v, a), sc = ambitiDi(p);
      if (!sc.length) throw errore('Accesso non autorizzato: nessun ambito valido.', 403);
      if (!a) { scopes = sc; await riduci(sc); if (prev && sc.join() !== (prev.scopes ?? []).join()) throw cambiati; }
      else if (sc.join() !== scopes.join()) { await riduci(sc); throw cambiati; }
      return p;
    } };
    try {
      let r = null;
      for (let n = 0; !r; n++) {
        const c = await core().get(K(uid)); r0 = c?.rev ?? 0; prev = n === 0 && c && !c.bloccato ? c.dati : null;
        try { r = await readCloud(lettore, prev); } catch (e) { if (!e.ambiti || n >= 2 || ep !== cliente.epoch) throw e; }
      }
      if (!r.buckets) {
        // Una risposta AUTOREVOLE senza snapshot (disattivato/non pubblicato)
        // non è una rete assente. Ritira anche la cache delle altre schede;
        // mai usare dati precedenti dopo uno stop esplicito.
        const avviso = r.info?.enabled === false ? 'Direct Sync non attivo: dati ritirati.' : 'Primo snapshot non ancora pubblicato: dati precedenti ritirati.';
        await scrivi(uid, c => ({ uid, rev: (c?.rev ?? 0) + 1, bloccato: true, dati: null, salvato: null }));
        if (cliente.uid === uid) cliente.chiudi();
        if (!cliente.uid && host.account() === uid) via('accesso revocato', avviso, uid);
        return;
      }
      if (soloOnline && (scaduto() || offline())) return chiudiPilota(scaduto() ? 'Finestra pilota terminata.' : 'Rete assente: Direct Sync sospeso. Accedi online.', uid);
      const x = await scrivi(uid, c => ((c?.rev ?? 0) !== r0 ? null : { uid, rev: r0 + 1, bloccato: false, dati: filtra(r, scopes), salvato: new Date().toISOString() }));
      if (!x) throw superata; // risposta tardiva: un'altra scheda ha ridotto, bloccato o aggiornato nel frattempo
      if (ep !== cliente.epoch || !mio()) return; // uscita, cambio account o revoca durante la lettura: salvato solo per il suo account, mai mostrato qui
      snap = x; msg = host.applica(x.dati) || 'Snapshot aggiornato.';
    } catch (e) {
      if (e.status === 403 || e.status === 404) { await scrivi(uid, c => ({ uid, dati: null, salvato: null, rev: (c?.rev ?? 0) + 1, bloccato: true })); if (cliente.uid === uid) cliente.chiudi(); if (!cliente.uid && host.account() === uid) return via('accesso revocato', e.status === 404 ? 'Funzione Direct Sync non disponibile (404): dati ritirati.' : 'Accesso revocato o non autorizzato: dati di questo account non più mostrati.', uid); return; }
      if (soloOnline && (e.status === 0 || !cliente.autenticato)) return chiudiPilota('Connessione non confermata: dati Direct Sync ritirati. Accedi online.', uid);
      if (!cliente.autenticato) { if (host.account() === uid) return via('sessione terminata', 'Sessione terminata: accedi di nuovo. I dati restano salvati per il loro account.', uid); return; }
      if (ep !== cliente.epoch) return;
      if (e.superata) { await allinea(uid, 'aggiornamento', r0 + 1); if (cliente.autenticato) msg = e.message; return; }
      msg = e.status === 0 ? 'Rete assente: resta l’ultimo snapshot valido per gli ambiti ancora permessi.' : e.message;
    }
  }
  /** Accesso confermato: passa all'archivio dell'account. Ripresa dopo ricarica (passa=false): solo se l'archivio attivo è già il suo (mai rimbalzi tra schede). */
  async function entra(passa = true) {
    if (!attivo) { msg = 'Direct Sync non attivo.'; return; }
    const uid = cliente.uid;
    if (!host.libero()) { cliente.chiudi(); return via('', 'Accesso amministratore LTS attivo in questa scheda: resta la sua sorgente.'); }
    const r = passa ? await host.entra(uid) : true; if (r === 'ricarica') return;
    if (!r || !mio()) { cliente.chiudi(); return via('', 'Su questo dispositivo è attivo l’archivio di un altro account: accedi di nuovo.'); }
    if (soloOnline) { if (scaduto() || offline()) return chiudiPilota(scaduto() ? 'Finestra pilota terminata.' : 'Rete assente: Direct Sync sospeso. Accedi online.', uid); await leggi(); }
    else { await mostra(uid); if (!offline()) await leggi(); else msg = 'Rete assente: dati salvati di questo account, da riconfermare.'; }
  }
  const run = async f => { if (occupato) return; if (attivo && soloOnline && (scaduto() || offline())) return chiudiPilota(scaduto() ? 'Finestra pilota terminata.' : 'Rete assente: Direct Sync sospeso. Accedi online.'); occupato = true; dopo(); try { await f(); } catch (e) { msg = e.message; } finally { occupato = false; dopo(); } };
  function carta() {
    const d = snap && mio() && !scaduto() && (!soloOnline || !offline()) ? snap.dati : null, n = k => d?.buckets?.[k]?.length ?? 0, dis = !attivo || occupato || scaduto() || (soloOnline && offline()) ? ' disabled' : '';
    const fresco = d?.info?.lastOk ? new Date(d.info.lastOk).toLocaleString('it-IT') : '—';
    const corpo = !cliente.autenticato ? (cliente.inAttesa
      ? `<form id="a71-mfa" class="row"><label>Codice Authenticator <input id="a71-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"${dis}></label><button class="btn ok"${dis}>Verifica</button></form>`
      : `<form id="a71-login" class="row"><label>Email <input id="a71-email" type="email" autocomplete="username"${dis}></label><label>Password <input id="a71-pw" type="password" autocomplete="current-password"${dis}></label><button class="btn ok"${dis}>Accedi</button></form>`)
      : `<div class="row"><button class="btn" id="a71-leggi"${dis}>Aggiorna snapshot</button><button class="btn alt" id="a71-esci"${dis}>Esci</button></div>`;
    return `<section class="card" id="a71"${occupato ? ' aria-busy="true"' : ''}><h2>Accesso diretto Smart Planning</h2>
  <p class="note">${attivo ? 'Account Smart Planning dedicato con Authenticator: non serve l’accesso amministratore LTS. I dati alimentano Home, clienti, autisti, tariffe e memoria logistica.' + (soloOnline ? ' Pilot temporaneo, dati Direct Sync disponibili solo online. Termine: ' + new Date(finePilota).toLocaleString('it-IT') + '.' : '') : '<b>Non attivo</b> · nessuna richiesta di rete finché non è autorizzato.'}</p>${corpo}
  <p id="a71-msg" role="status">${esc(msg)}</p>
  ${d ? `<div class="tw"><table><tbody><tr><th>Generazione</th><td id="a71-gen">${esc(d.version)}</td></tr><tr><th>Ultimo aggiornamento server</th><td>${esc(fresco)}${d.info?.anomaly ? ' · anomalia ' + esc(d.info.anomaly) : ''}</td></tr>
  <tr><th>Salvato su questo dispositivo</th><td>${esc(new Date(snap.salvato).toLocaleString('it-IT'))}${cliente.confermato ? '' : ' · sessione da riconfermare'}</td></tr>
  <tr><th>Ambiti</th><td id="a71-ambiti">${esc((d.scopes ?? []).map(a => AMBITI[a] ?? a).join(', '))}</td></tr>
  <tr><th>Clienti e sedi</th><td id="a71-n-site">${n('site')}</td></tr><tr><th>Autisti</th><td id="a71-n-driver">${n('driver')}</td></tr><tr><th>Tariffe · extra</th><td id="a71-n-tariff">${n('tariff')} · ${n('extra')}</td></tr>
  <tr><th>Storico (viaggi aggregati)</th><td id="a71-storico">${d.memoria ? d.memoria.viaggi : '—'}</td></tr></tbody></table></div>` : '<p class="note" id="a71-vuoto">Nessun dato Direct Sync per la sessione di questa scheda.</p>'}
  </section>`;
  }
  function lega() {
    const q = s => document.querySelector(s); if (!attivo) return;
    const l = q('#a71-login'); if (l) l.onsubmit = e => { e.preventDefault(); const [em, pw] = [q('#a71-email').value.trim(), q('#a71-pw').value]; q('#a71-pw').value = ''; run(async () => { await cliente.accedi(em, pw); msg = 'Inserisci il codice Authenticator.'; }); };
    const m = q('#a71-mfa'); if (m) m.onsubmit = e => { e.preventDefault(); const c = q('#a71-code').value.trim(); run(async () => { await cliente.verifica(c); msg = 'Accesso confermato.'; await entra(); }); };
    const r = q('#a71-leggi'); if (r) r.onclick = () => run(leggi);
    const x = q('#a71-esci'); if (x) x.onclick = () => run(async () => { const uid = cliente.uid; await cliente.esci(); if (soloOnline && uid) { via('non connesso', 'Uscito. Dati Direct Sync ritirati; viaggi salvati intatti.', uid); await scrivi(uid, c => ({ uid, rev: (c?.rev ?? 0) + 1, bloccato: true, dati: null, salvato: null })); } else via('non connesso', 'Uscito. I dati restano salvati per il loro account, non più mostrati.', uid); });
  }
  /** Avvio dell'app (dopo l'archivio locale e l'eventuale ripresa LTS): ripresa della sessione della scheda, mai di un altro account. */
  const avvio = () => {
    // Rollback release: keep PILOTA71 true with ATTIVO71 false. It only
    // retires a known tab's pilot snapshot/custody, never calls the server.
    if (!attivo && soloOnline) { const uid=cliente.uid ?? cliente.riprendi(); return uid ? chiudiPilota('Direct Sync non attivo: dati ritirati.',uid) : Promise.resolve(); }
    return attivo && cliente.riprendi() ? run(() => entra(false)) : Promise.resolve();
  };
  return { carta, lega, avvio, leggi: () => run(leggi), entra: () => run(entra), get bozza() { return attivo && !scaduto() && (!soloOnline || !offline()) && mio() && host.libero() ? { uid: cliente.uid, pronta: !!snap && !snap.bloccato } : null; }, get dati() { return snap && mio() && !scaduto() && (!soloOnline || !offline()) ? snap.dati : null; }, get messaggio() { return msg; } };
}
