/** Client LTS in sola lettura. Token solo in memoria; nessuna scrittura su storage; endpoint e azioni in allowlist. */
const ALLOWED = { reportEndpoint: ['overview', 'insights'], tariffsEndpoint: ['list'], adminRecordsEndpoint: ['list', 'read'], loginEndpoint: ['login', 'mfa-verify', 'session', 'logout'] };
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i, MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
let SEQ = 0;
const HOST = /^[a-z0-9]{10,40}\.supabase\.co$/;
const FN = { loginEndpoint: 'lts-phone-auth', reportEndpoint: 'lts-company-report', tariffsEndpoint: 'lts-company-tariffs', adminRecordsEndpoint: 'lts-admin-records' };
/** SHA-256 dell'host del solo progetto LTS Registro Viaggi verificato (l'host in chiaro non è nel repository pubblico). */
export const PINNED = ['e89d4f486e50d3b49d9681f6e86d36523841f8e7c39ba3df3d44848f3281146e'];
export const sha256 = async s => [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export function checkConfig(cfg) {
  const out = {};
  for (const k of Object.keys(ALLOWED)) {
    let u; try { u = new URL(cfg?.[k]); } catch { throw new Error('Endpoint non valido: ' + k); }
    if (u.protocol !== 'https:' || !HOST.test(u.hostname) || u.port || u.username || u.search || u.hash || u.pathname !== '/functions/v1/' + FN[k]) throw new Error('Endpoint non consentito: ' + k);
    out[k] = u.href;
  }
  if (new Set(Object.values(out).map(h => new URL(h).hostname)).size !== 1) throw new Error('Gli endpoint devono appartenere allo stesso progetto.');
  return out;
}

export function createClient(config, fetchImpl = globalThis.fetch, onExpire = () => {}, pins = PINNED) {
  const ep = checkConfig(config);
  let pinned = null;
  const verify = () => (pinned ??= sha256(new URL(ep.loginEndpoint).hostname).then(h => pins.includes(h)));
  let token = null, user = null;
  let epoch = ++SEQ, ctl = new AbortController();
  const drop = () => { token = null; user = null; epoch = ++SEQ; ctl.abort(); ctl = new AbortController(); };
  const call = async (which, body) => {
    if (!ALLOWED[which]?.includes(body?.action)) throw new Error('Operazione non consentita (sola lettura): ' + body?.action);
    const ep0 = epoch;
    if (!(await verify())) throw new Error('Progetto LTS non verificato: endpoint rifiutato, nessuna richiesta inviata.');
    const signal = ctl.signal;
    if (ep0 !== epoch) throw Object.assign(new Error('Sessione terminata.'), { ended: true });
    const r = await fetchImpl(ep[which], { signal, method: 'POST', credentials: 'omit', redirect: 'error', mode: 'cors', cache: 'no-store', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (ep0 !== epoch) throw Object.assign(new Error('Sessione terminata.'), { ended: true });
    if (!r.ok) { if (token && [401, 403, 428].includes(r.status) && which !== 'loginEndpoint') { drop(); try { onExpire(r.status); } catch {} } const e = new Error(r.status === 428 ? 'Verifica a due fattori richiesta.' : r.status === 401 || r.status === 403 ? 'Accesso non autorizzato.' : 'Servizio LTS non disponibile (' + r.status + ').'); e.status = r.status; throw e; }
    return j;
  };
  return {
    get epoch() { return epoch; },
    abort() { drop(); },
    get authenticated() { return !!token && user?.role === 'admin' && user.mfa === true; },
    async login(phone, password) {
      const d = await call('loginEndpoint', { action: 'login', phone, password });
      if (typeof d.access_token !== 'string' || !d.access_token || d.role !== 'admin' || typeof d.user_id !== 'string') { drop(); throw new Error('Serve un account amministratore.'); }
      token = d.access_token; user = { id: d.user_id, role: d.role, mfa: d.mfa_verified === true };
      return { mfa: user.mfa };
    },
    async verifyTotp(code) {
      if (!token) throw new Error('Accedi prima.');
      if (!/^\d{6}$/.test(code)) throw new Error('Codice a sei cifre richiesto.');
      const d = await call('loginEndpoint', { action: 'mfa-verify', code });
      if (d.role !== 'admin' || d.mfa_verified !== true || d.user_id !== user.id || typeof d.access_token !== 'string') throw new Error('Verifica a due fattori non confermata.');
      token = d.access_token; user.mfa = true; return true;
    },
    /** Cancella subito lo stato locale (sincrono), poi chiede al server di chiudere la sessione; esito { server } = chiusura confermata. */
    async logout() { const t = token; drop(); if (!t || !(await verify())) return { server: false }; try { const r = await fetchImpl(ep.loginEndpoint, { method: 'POST', credentials: 'omit', redirect: 'error', mode: 'cors', cache: 'no-store', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ action: 'logout' }) }); return { server: r.ok === true }; } catch { return { server: false }; } },
    need() { if (!this.authenticated) throw new Error('Accesso amministratore con Authenticator richiesto.'); },
    async tariffs() { this.need(); return call('tariffsEndpoint', { action: 'list' }); },
    async drivers() { this.need(); return call('adminRecordsEndpoint', { action: 'list' }); },
    async archive(driverId) { this.need(); return call('adminRecordsEndpoint', { action: 'read', driverId }); },
    async report(month, driverId = null, offset = 0, limit = 40) { this.need(); if (!MONTH.test(month || '') || (driverId && !UUID.test(driverId)) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 40) throw new Error('Parametri report non validi.'); return call('reportEndpoint', { action: 'overview', month, offset, limit, ...(driverId ? { driverId } : {}) }); },
  };
}
