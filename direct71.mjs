/** LTS Smart Planning V7.1 — accesso diretto a Supabase, indipendente dal ruolo LTS Admin (account dedicato, password + Authenticator, permessi sp71).
 *  DISATTIVATO finché ATTIVO71 è false: nessuna richiesta di rete. Le autorizzazioni sono applicate dal server (public.sp71_snapshot); questa interfaccia non è un controllo di sicurezza.
 *  Token di accesso solo in memoria; credenziale di rinnovo solo nella scheda (sessionStorage, come la continuità V6.6.1), tolta a uscita, revoca e fine sessione.
 *  Snapshot per account in IndexedDB del dispositivo, segregati: si vedono e si applicano solo per l'account della sessione della scheda, se coincide con l'archivio locale attivo. */
import { LTS_ENDPOINTS, DATA_API_KEY, PINNED, sha256 } from './lts-client.mjs';
import { readCloud } from './cloud51.mjs';
import { idbCore } from './core60.mjs';

export const ATTIVO71 = false;
const ORIGIN = new URL(LTS_ENDPOINTS.loginEndpoint).origin, UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i, TIMEOUT_MS = 20000;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const errore = (message, status) => Object.assign(new Error(message), { status });
const AMBITI = { clienti: 'Clienti e sedi', autisti: 'Autisti', tariffe: 'Tariffe ed extra', storico: 'Storico aggregato' };

/** Client: Supabase Auth (GoTrue) + RPC sp71_snapshot. Interfaccia `cloudPage` compatibile con readCloud (cloud51.mjs). */
const K_TAB = 'lts-sp-direct71-v1';
export const custodiaScheda = (ss = () => globalThis.sessionStorage) => ({
  leggi() { try { const x = JSON.parse(ss().getItem(K_TAB)); return UUID.test(x?.uid ?? '') && typeof x.refresh === 'string' ? x : null; } catch { return null; } },
  salva(x) { try { ss().setItem(K_TAB, JSON.stringify(x)); } catch {} }, togli() { try { ss().removeItem(K_TAB); } catch {} },
});
export function creaClient71({ f = (...a) => fetch(...a), origin = ORIGIN, apikey = DATA_API_KEY, pins = PINNED, now = () => Date.now(), custodia = custodiaScheda() } = {}) {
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
    custodia.salva({ uid: d.user.id, refresh: d.refresh_token });
    return { access: d.access_token, refresh: d.refresh_token, scade: now() + ttl, uid: d.user.id };
  };
  const fine = () => { s = attesa = null; epoch++; custodia.togli(); };
  async function token() {
    if (!s) throw errore('Accedi prima.', 401);
    if (now() < s.scade - 30000) return s.access;
    const e = epoch; try { const n = sessione(await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh }), s.uid); if (e === epoch) s = n; return n.access; }
    catch (x) { if (x.status === 400 || x.status === 401 || x.status === 403) fine(); throw x; }
  }
  return {
    get autenticato() { return !!s; }, get confermato() { return !!s?.access; }, get uid() { return s?.uid ?? null; },
    /** Dopo una ricarica: sessione della scheda da riconfermare col server al primo uso (rinnovo). */
    riprendi() { const c = custodia.leggi(); if (c && !s) { s = { access: null, refresh: c.refresh, scade: 0, uid: c.uid }; epoch++; } return s?.uid ?? null; },
    chiudi() { fine(); }, get epoch() { return epoch; }, get inAttesa() { return !!attesa; },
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

const VISTE = { site: 'clienti', driver: 'autisti', tariff: 'tariffe', extra: 'tariffe' };
const ambitiDi = p => (Array.isArray(p?.scopes) ? [...new Set(p.scopes.filter(x => x in AMBITI))].sort() : []);
/** Dati non più permessi rimossi subito: righe per tipo e memoria aggregata secondo gli ambiti correnti. */
export const filtra = (d, scopes) => ({ ...d, scopes, memoria: scopes.includes('storico') ? d.memoria : null, buckets: Object.fromEntries(Object.entries(d.buckets ?? {}).map(([k, v]) => [k, scopes.includes(VISTE[k]) ? v : []])) });

/** Lettore segregato per account. `host` collega l'app: account() archivio attivo; libero() nessun accesso LTS Admin in corso (lettore V6.9 intatto);
 *  entra(uid) passa all'archivio dell'account (true | false | 'ricarica'); applica(dati) importa nell'unica sorgente dell'app; ritira(motivo) toglie i dati importati. */
let disp = null; const archivio = () => (disp ??= idbCore('lts-sp-direct71'));
const HOST = { account: () => null, libero: () => true, entra: async () => true, applica: () => '', ritira: () => {} };
export function creaAccesso71({ attivo = ATTIVO71, cliente = creaClient71(), core = archivio, dopo = () => {}, host = HOST } = {}) {
  let snap = null, msg = '', occupato = false;
  const K = uid => 'snap:' + uid, mio = () => !!cliente.uid && cliente.uid === host.account();
  const mostra = async uid => { const x = await core().get(K(uid)); snap = x && !x.bloccato ? x : null; if (snap) { const e = host.applica(snap.dati); if (e) msg = e; } };
  const via = (motivo, m) => { snap = null; host.ritira(motivo); msg = m; };
  /** Ambiti verificati su ogni pagina. Alla prima risposta i dati non più permessi sono tolti e salvati subito (qualunque generazione, anche se le pagine successive falliscono);
   *  ambiti diversi dal salvato o cambiati durante la lettura ⇒ lettura parziale scartata e rilettura completa con i nuovi permessi. */
  async function leggi() {
    const uid = cliente.uid, ep = cliente.epoch; if (!uid) throw errore('Accedi prima.', 401);
    const prec = (await core().get(K(uid))) ?? null, base = prec && !prec.bloccato ? prec.dati : null, cambiati = Object.assign(new Error('Ambiti cambiati durante la lettura: riprova.'), { ambiti: true });
    const riduci = async sc => {
      const cur = await core().get(K(uid)), ok = (cur?.dati?.scopes ?? []).filter(x => sc.includes(x)); if (!cur || cur.bloccato || ok.length === cur.dati.scopes.length) return;
      const x = { ...cur, dati: filtra(cur.dati, ok) }; await core().put([[K(uid), x]]);
      if (ep === cliente.epoch && mio()) { snap = x; host.ritira('ambiti cambiati'); host.applica(x.dati); }
    };
    let scopes = null, prev = base;
    const lettore = { cloudPage: async (v, a) => {
      const p = await cliente.cloudPage(v, a), sc = ambitiDi(p);
      if (!a) { scopes = sc; await riduci(sc); if (prev && sc.join() !== (prev.scopes ?? []).join()) { prev = null; throw cambiati; } }
      else if (sc.join() !== scopes.join()) { await riduci(sc); throw cambiati; }
      return p;
    } };
    try {
      let r = null;
      for (let n = 0; !r; n++) { try { r = await readCloud(lettore, prev); } catch (e) { if (!e.ambiti || n >= 2 || ep !== cliente.epoch) throw e; prev = null; } }
      if (!r.buckets) { msg = r.info?.enabled === false ? 'Aggiornamento server non attivo: resta l’ultimo snapshot valido.' : 'Primo snapshot non ancora pubblicato.'; return; }
      const x = { uid, dati: filtra(r, scopes), salvato: new Date().toISOString(), bloccato: false }; await core().put([[K(uid), x]]);
      if (ep !== cliente.epoch || !mio()) return; // uscita, cambio account o revoca durante la lettura: salvato solo per il suo account, mai mostrato qui
      snap = x; msg = host.applica(x.dati) || 'Snapshot aggiornato.';
    } catch (e) {
      if (e.status === 403) { const cur = (await core().get(K(uid))) ?? prec; if (cur) await core().put([[K(uid), { ...cur, bloccato: true }]]); if (cliente.uid === uid) cliente.chiudi(); return via('accesso revocato', 'Accesso revocato o non autorizzato: dati di questo account non più mostrati.'); }
      if (!cliente.autenticato) return via('sessione terminata', 'Sessione terminata: accedi di nuovo. I dati restano salvati per il loro account.');
      if (ep !== cliente.epoch) return;
      msg = e.status === 0 ? 'Rete assente: resta l’ultimo snapshot valido per gli ambiti ancora permessi.' : e.message;
    }
  }
  /** Accesso confermato: passa all'archivio dell'account. Ripresa dopo ricarica (passa=false): solo se l'archivio attivo è già il suo (mai rimbalzi tra schede). */
  async function entra(passa = true) {
    const uid = cliente.uid;
    if (!host.libero()) { cliente.chiudi(); return via('', 'Accesso amministratore LTS attivo in questa scheda: resta la sua sorgente.'); }
    const r = passa ? await host.entra(uid) : true; if (r === 'ricarica') return;
    if (!r || !mio()) { cliente.chiudi(); return via('', 'Su questo dispositivo è attivo l’archivio di un altro account: accedi di nuovo.'); }
    await mostra(uid); if (globalThis.navigator?.onLine !== false) await leggi(); else msg = 'Rete assente: dati salvati di questo account, da riconfermare.';
  }
  const run = async f => { if (occupato) return; occupato = true; dopo(); try { await f(); } catch (e) { msg = e.message; } finally { occupato = false; dopo(); } };
  function carta() {
    const d = snap && mio() ? snap.dati : null, n = k => d?.buckets?.[k]?.length ?? 0, dis = !attivo || occupato ? ' disabled' : '';
    const fresco = d?.info?.lastOk ? new Date(d.info.lastOk).toLocaleString('it-IT') : '—';
    const corpo = !cliente.autenticato ? (cliente.inAttesa
      ? `<form id="a71-mfa" class="row"><label>Codice Authenticator <input id="a71-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"${dis}></label><button class="btn ok"${dis}>Verifica</button></form>`
      : `<form id="a71-login" class="row"><label>Email <input id="a71-email" type="email" autocomplete="username"${dis}></label><label>Password <input id="a71-pw" type="password" autocomplete="current-password"${dis}></label><button class="btn ok"${dis}>Accedi</button></form>`)
      : `<div class="row"><button class="btn" id="a71-leggi"${dis}>Aggiorna snapshot</button><button class="btn alt" id="a71-esci"${dis}>Esci</button></div>`;
    return `<section class="card" id="a71"${occupato ? ' aria-busy="true"' : ''}><h2>Accesso diretto Smart Planning</h2>
  <p class="note">${attivo ? 'Account Smart Planning dedicato con Authenticator: non serve l’accesso amministratore LTS. I dati alimentano Home, clienti, autisti, tariffe e memoria logistica.' : '<b>Non attivo</b> · nessuna richiesta di rete finché non è autorizzato.'}</p>${corpo}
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
    const x = q('#a71-esci'); if (x) x.onclick = () => run(async () => { await cliente.esci(); via('non connesso', 'Uscito. I dati restano salvati per il loro account, non più mostrati.'); });
  }
  /** Avvio dell'app (dopo l'archivio locale e l'eventuale ripresa LTS): ripresa della sessione della scheda, mai di un altro account. */
  const avvio = () => (attivo && cliente.riprendi() ? run(() => entra(false)) : Promise.resolve());
  return { carta, lega, avvio, leggi: () => run(leggi), entra: () => run(entra), get dati() { return snap && mio() ? snap.dati : null; }, get messaggio() { return msg; } };
}
