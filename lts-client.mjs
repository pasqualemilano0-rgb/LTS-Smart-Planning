/** Client LTS in sola lettura. Token solo in memoria; nessuna scrittura su storage; endpoint e azioni in allowlist. */
const ALLOWED = { reportEndpoint: ['overview', 'insights'], tariffsEndpoint: ['list'], adminRecordsEndpoint: ['list', 'read'], loginEndpoint: ['login', 'mfa-verify', 'session', 'refresh', 'logout'] };
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i, MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
let SEQ = 0;
const HOST = /^[a-z0-9]{10,40}\.supabase\.co$/;
const FN = { loginEndpoint: 'lts-phone-auth', reportEndpoint: 'lts-company-report', tariffsEndpoint: 'lts-company-tariffs', adminRecordsEndpoint: 'lts-admin-records' };
// Host pubblicato nel runtime-config.mjs di LTS Registro Viaggi.
const ORIGIN = 'https://otrqynkscpbeyuvdlgpg.supabase.co';
export const LTS_ENDPOINTS = Object.freeze(Object.fromEntries(
  Object.entries(FN).map(([key, name]) => [key, ORIGIN + '/functions/v1/' + name])
));
export const PINNED = ['e89d4f486e50d3b49d9681f6e86d36523841f8e7c39ba3df3d44848f3281146e'];
export const sha256 = async s => [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export function checkConfig(cfg) {
  const out = {};
  for (const k of Object.keys(ALLOWED)) {
    let u; try { u = new URL(cfg?.[k]); } catch { throw new Error('Endpoint non valido: ' + k); }
    if (u.protocol !== 'https:' || !HOST.test(u.hostname) || u.port || u.username || u.password || u.search || u.hash || u.pathname !== '/functions/v1/' + FN[k]) throw new Error('Endpoint non consentito: ' + k);
    out[k] = u.href;
  }
  if (new Set(Object.values(out).map(h => new URL(h).hostname)).size !== 1) throw new Error('Gli endpoint devono appartenere allo stesso progetto.');
  return out;
}

const DENIED = [401, 403, 428];
const TIMEOUT_MS = 20000;
const error = (message, props) => Object.assign(new Error(message), props);
const ended = () => error('Sessione terminata.', { ended: true });
const hasAccess = d => typeof d?.access_token === 'string' && /^[^\s]{1,4096}$/.test(d.access_token);
const verified = d => d?.role === 'admin' && d.mfa_enrolled === true && d.mfa_verified === true;
export function retryAfterMs(value, now = Date.now()) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export function createClient(config = LTS_ENDPOINTS, fetchImpl = globalThis.fetch, onExpire = () => {}, pins = PINNED, {
  now = () => Date.now(), locks = globalThis.navigator?.locks,
} = {}) {
  const ep = checkConfig(config);
  const host = new URL(ep.loginEndpoint).hostname;
  let pinned;
  const verify = () => (pinned ??= sha256(host).then(h => pins.includes(h)));
  let token = null, user = null, refreshToken = null, renewAt = 0, refresh = null, retryAt = 0, failures = 0;
  let epoch = ++SEQ, ctl = new AbortController();
  const drop = () => {
    token = user = refreshToken = refresh = null;
    renewAt = failures = 0;
    epoch = ++SEQ;
    ctl.abort();
    ctl = new AbortController();
  };
  const expire = status => { drop(); onExpire(status); };
  const assertEpoch = expected => { if (expected !== epoch) throw ended(); };

  const call = async (which, body, bearer = null, signal = ctl.signal) => {
    if (!ALLOWED[which]?.includes(body?.action)) throw new Error('Operazione non consentita (sola lettura).');
    if (!(await verify())) throw new Error('Progetto LTS non verificato: endpoint rifiutato, nessuna richiesta inviata.');
    if (signal.aborted) throw ended();
    const logout = body.action === 'logout';
    if (!logout && retryAt > now()) throw error('Attendi prima di riprovare il collegamento LTS.', {
      status: 429, retryAfter: retryAt - now(),
    });

    const req = new AbortController();
    const abort = () => req.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, TIMEOUT_MS);
    try {
      const r = await fetchImpl(ep[which], {
        signal: req.signal, method: 'POST', credentials: 'omit', redirect: 'error', mode: 'cors', cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => null);
      if (req.signal.aborted) throw ended();
      if (!r.ok) {
        const retryAfter = retryAfterMs(r.headers?.get('Retry-After'), now());
        if (r.status === 429) retryAt = Math.max(retryAt, now() + Math.max(60000, retryAfter));
        throw error(DENIED.includes(r.status) ? 'Accesso non autorizzato o sessione terminata.'
          : 'Servizio LTS non disponibile (' + r.status + ').', { status: r.status, retryAfter });
      }
      if (!d || typeof d !== 'object') throw error('Risposta LTS non valida.', { status: 502 });
      return d;
    } catch (e) {
      if (signal.aborted) throw ended();
      if (req.signal.aborted) throw error('LTS non raggiungibile: tempo di risposta scaduto.', { status: 504 });
      throw e;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  };

  function rotate(d, started) {
    const ttl = d?.expires_in * 1000;
    if (!verified(d) || !hasAccess(d) || d.user_id !== user.id ||
        typeof d.refresh_token !== 'string' || !/^[A-Za-z0-9._-]{8,4096}$/.test(d.refresh_token) ||
        typeof d.expires_in !== 'number' || !Number.isSafeInteger(ttl) || ttl <= now() - started) return false;
    token = d.access_token;
    refreshToken = d.refresh_token;
    renewAt = started + ttl - Math.min(30000, Math.floor(ttl / 10));
    user.mfa = true;
    return true;
  }

  function ensureSession() {
    if (!user?.mfa || !refreshToken) throw new Error('Accesso amministratore con Authenticator richiesto.');
    if (refresh) return refresh;
    if (now() < renewAt) return;
    if (retryAt > now()) throw error('Rinnovo LTS in attesa. Riprova tra poco.', {
      status: 429, retryAfter: retryAt - now(),
    });

    const expected = epoch, signal = ctl.signal;
    const run = async () => {
      assertEpoch(expected);
      const started = now();
      const d = await call('loginEndpoint', { action: 'refresh', refresh_token: refreshToken }, null, signal);
      assertEpoch(expected);
      if (!rotate(d, started)) throw error('Sessione amministratore o Authenticator non confermati.', { status: 403 });
      failures = 0;
    };
    refresh = (async () => {
      try {
        if (locks) await locks.request('lts-smart-planning-refresh:' + host, { signal }, run);
        else await run();
      } catch (e) {
        if (epoch !== expected) throw ended();
        if (DENIED.includes(e.status)) expire(e.status);
        else retryAt = Math.max(retryAt, now() + Math.min(60000 * 2 ** failures++, 900000), now() + (e.retryAfter || 0));
        throw e;
      } finally {
        if (epoch === expected) refresh = null;
      }
    })();
    return refresh;
  }

  async function authorized(which, body) {
    const expected = epoch;
    await ensureSession();
    assertEpoch(expected);
    try {
      const d = await call(which, body, token);
      assertEpoch(expected);
      return d;
    } catch (e) {
      if (epoch === expected && DENIED.includes(e.status)) expire(e.status);
      throw e;
    }
  }

  return {
    get epoch() { return epoch; },
    abort() { drop(); },
    get signal() { return ctl.signal; },
    get authenticated() { return user?.mfa === true; },
    async login(phone, password) {
      drop();
      const expected = epoch, started = now();
      const d = await call('loginEndpoint', { action: 'login', phone, password });
      assertEpoch(expected);
      if (!hasAccess(d) || d.role !== 'admin' || typeof d.user_id !== 'string' || !d.user_id) throw new Error('Serve un account amministratore.');
      token = d.access_token;
      user = { id: d.user_id, mfa: false };
      if (verified(d) && !rotate(d, started)) { drop(); throw new Error('Sessione amministratore non valida.'); }
      return { mfa: user.mfa };
    },
    async verifyTotp(code) {
      if (!token || user.mfa) throw new Error('Accedi prima.');
      if (!/^\d{6}$/.test(code)) throw new Error('Codice a sei cifre richiesto.');
      const expected = epoch, started = now();
      const d = await call('loginEndpoint', { action: 'mfa-verify', code }, token);
      assertEpoch(expected);
      if (!rotate(d, started)) throw new Error('Verifica a due fattori non confermata.');
      return true;
    },
    async checkSession() {
      const expected = epoch;
      const d = await authorized('loginEndpoint', { action: 'session' });
      assertEpoch(expected);
      if (d.active !== true || !verified(d) || d.user_id !== user?.id) {
        expire(403);
        throw error('Sessione amministratore o Authenticator non confermati.', { status: 403 });
      }
    },
    async logout() {
      const bearer = token;
      drop();
      if (!bearer) return { server: false };
      try {
        const d = await call('loginEndpoint', { action: 'logout' }, bearer, new AbortController().signal);
        return { server: d.revoked === true };
      } catch { return { server: false }; }
    },
    need() { if (!this.authenticated) throw new Error('Accesso amministratore con Authenticator richiesto.'); },
    tariffs() { return authorized('tariffsEndpoint', { action: 'list' }); },
    drivers() { return authorized('adminRecordsEndpoint', { action: 'list' }); },
    archive(driverId) { return authorized('adminRecordsEndpoint', { action: 'read', driverId }); },
    async report(month, driverId = null, offset = 0, limit = 40) {
      this.need();
      if (!MONTH.test(month || '') || (driverId && !UUID.test(driverId)) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 40) throw new Error('Parametri report non validi.');
      return authorized('reportEndpoint', { action: 'overview', month, offset, limit, ...(driverId ? { driverId } : {}) });
    },
  };
}
