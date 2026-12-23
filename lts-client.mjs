/** Client LTS in sola lettura. Nessuna scrittura diretta su storage: la continuità della scheda passa dalla cassaforte ricevuta (continuita661.mjs); endpoint e azioni in allowlist. */
const ALLOWED = { reportEndpoint: ['overview', 'insights'], tariffsEndpoint: ['list'], sharedMapsEndpoint: ['list'], adminRecordsEndpoint: ['list', 'read'], loginEndpoint: ['login', 'mfa-verify', 'session', 'refresh', 'logout'] };
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i, MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
let SEQ = 0;
const HOST = /^[a-z0-9]{10,40}\.supabase\.co$/;
const FN = { loginEndpoint: 'lts-phone-auth', reportEndpoint: 'lts-company-report', tariffsEndpoint: 'lts-company-tariffs', sharedMapsEndpoint: 'lts-shared-maps', adminRecordsEndpoint: 'lts-admin-records' };
// Host pubblicato nel runtime-config.mjs di LTS Registro Viaggi.
// Identificatore pubblico del gateway, già pubblicato da Registro Viaggi.
export const DATA_API_KEY = 'sb_publishable_9yp1GCs-X5lJ9EJth_oB1g_jzG7m5OJ';
const ORIGIN = 'https://otrqynkscpbeyuvdlgpg.supabase.co';
export const LTS_ENDPOINTS = Object.freeze(Object.fromEntries(
  Object.entries(FN).map(([key, name]) => [key, ORIGIN + '/functions/v1/' + name])
));
export const PINNED = ['e89d4f486e50d3b49d9681f6e86d36523841f8e7c39ba3df3d44848f3281146e'];
export const sha256 = async s => [...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

export function checkConfig(cfg) {
  const out = {};
  for (const k of Object.keys(ALLOWED)) {
    // Configurazioni precedenti al catalogo clienti: stesso progetto già verificato.
    const v = k === 'sharedMapsEndpoint' && cfg?.[k] === undefined ? String(cfg?.tariffsEndpoint).replace(/[^/]+$/, FN[k]) : cfg?.[k];
    let u; try { u = new URL(v); } catch { throw new Error('Endpoint non valido: ' + k); }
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
const sameAdmin = (data, id) => verified(data) && data.user_id === id;

function checkedTokens(data, id, started, now) {
  const ttl = data?.expires_in * 1000;
  if (!sameAdmin(data, id) || !hasAccess(data) ||
      typeof data.refresh_token !== 'string' || !/^[A-Za-z0-9._-]{8,4096}$/.test(data.refresh_token) ||
      typeof data.expires_in !== 'number' || !Number.isSafeInteger(ttl) || ttl <= now - started) return null;
  return {
    access: data.access_token, refreshToken: data.refresh_token,
    expiresAt: started + ttl, renewAt: started + ttl - Math.min(30000, Math.floor(ttl / 10)),
  };
}

export function retryAfterMs(value, now = Date.now()) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export function createClient(config = LTS_ENDPOINTS, fetchImpl = globalThis.fetch, onExpire = () => {}, pins = PINNED, {
  now = () => Date.now(), locks = globalThis.navigator?.locks, cassa = null,
} = {}) {
  const ep = checkConfig(config);
  const host = new URL(ep.loginEndpoint).hostname;
  let pinned;
  const verify = () => (pinned ??= sha256(host).then(h => pins.includes(h)));
  let token = null, user = null, refreshToken = null, renewAt = 0, refresh = null, retryAt = 0, reteAt = 0, failures = 0, ripresa = null, verificata = 0, controllo = null;
  const VERIFICA_MS = 300000;
  /** Attese separate: rete (azzerabile al ritorno della connessione) e server (429/503, Retry-After: mai azzerata). */
  const fermo = () => Math.max(retryAt, reteAt);
  let epoch = ++SEQ, revision = 0, ctl = new AbortController();
  const drop = (preserveRefresh = false, custodita = false) => {
    if (!preserveRefresh) refresh?.controller.abort();
    if (!custodita) cassa?.togli();
    token = user = refreshToken = refresh = ripresa = null;
    renewAt = failures = verificata = 0;
    epoch = ++SEQ;
    ctl.abort();
    ctl = new AbortController();
  };
  const expire = status => { const id = user?.id; drop(); onExpire(status, id); };
  const assertEpoch = expected => { if (expected !== epoch) throw ended(); };

  const call = async (which, body, bearer = null, signal = ctl.signal) => {
    const cloud = which === 'cloud';
    if (!cloud && !ALLOWED[which]?.includes(body?.action)) throw new Error('Operazione non consentita (sola lettura).');
    if (!(await verify())) throw new Error('Progetto LTS non verificato: endpoint rifiutato, nessuna richiesta inviata.');
    if (signal.aborted) throw ended();
    const logout = body.action === 'logout';
    if (!logout && fermo() > now()) throw error('Attendi prima di riprovare il collegamento LTS.', {
      status: 429, retryAfter: fermo() - now(),
    });

    const req = new AbortController();
    const abort = () => req.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, TIMEOUT_MS);
    try {
      const url = cloud ? new URL('/rest/v1/rpc/sp71_snapshot', ep.loginEndpoint).href : ep[which];
      const r = await fetchImpl(url, {
        signal: req.signal, method: 'POST', credentials: 'omit', redirect: 'error', mode: 'cors', cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(cloud ? { apikey: DATA_API_KEY } : {}), ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) },
        body: JSON.stringify(body),
      });
      if (req.signal.aborted) throw ended();
      if (!r.ok) {
        r.body?.cancel().catch(() => {});
        const retryAfter = retryAfterMs(r.headers?.get('Retry-After'), now());
        if (r.status === 429) retryAt = Math.max(retryAt, now() + Math.max(60000, retryAfter));
        throw error(DENIED.includes(r.status) ? 'Accesso non autorizzato o sessione terminata.'
          : 'Servizio LTS non disponibile (' + r.status + ').', { status: r.status, retryAfter });
      }
      const d = await r.json().catch(() => null);
      if (req.signal.aborted) throw ended();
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

  function install(next) {
    token = next.access;
    refreshToken = next.refreshToken;
    renewAt = next.renewAt;
    revision++;
    user.mfa = true;
    verificata = now();
    custodisci(next);
  }
  const custodisci = next => cassa?.salva({ uid: user.id, access: next.access, refresh: next.refreshToken, exp: next.expiresAt });
  const rinvia = e => {
    // In ripresa un guasto di rete riprova presto; limiti e guasti del servizio seguono l'attesa normale.
    const rete = e instanceof TypeError || e.status === 504, d = now() + Math.min((rete && !user?.mfa ? 3000 : 60000) * 2 ** failures++, 900000);
    if (rete) reteAt = Math.max(reteAt, d); else retryAt = Math.max(retryAt, d, now() + (e.retryAfter || 0));
  };

  function requireActiveAdmin(status, id) {
    if (status.active !== true || !sameAdmin(status, id)) {
      throw error('Sessione amministratore o Authenticator non confermati.', { status: 403 });
    }
  }

  async function renew(credential, id, signal) {
    const run = async () => {
      const started = now();
      const data = await call('loginEndpoint', { action: 'refresh', refresh_token: credential }, null, signal);
      const next = checkedTokens(data, id, started, now());
      if (!next) throw error('Sessione amministratore o Authenticator non confermati.', { status: 403 });
      return next;
    };
    return locks ? locks.request('lts-smart-planning-refresh:' + host, { signal }, run) : run();
  }

  function ensureSession(rejectedRevision) {
    if (!user?.mfa || !refreshToken) throw new Error('Accesso amministratore con Authenticator richiesto.');
    if (refresh) return refresh.ready;
    // Un 401 tardivo può riguardare un token già sostituito da un'altra richiesta.
    const rejectedCurrent = rejectedRevision === revision;
    if (!rejectedCurrent && now() < renewAt) return;
    if (rejectedCurrent) renewAt = 0;
    return rinnova();
  }

  function inAttesa() {
    if (fermo() > now()) throw error('Rinnovo LTS in attesa. Riprova tra poco.', {
      status: 429, retryAfter: fermo() - now(),
    });
  }
  function rinnova() {
    inAttesa();
    const expected = epoch, id = user.id, signal = ctl.signal, controller = new AbortController();
    const result = renew(refreshToken, id, controller.signal);
    const ready = result.then(async next => {
      assertEpoch(expected);
      // Conserva l'ultima rotazione anche se la verifica successiva perde la rete.
      refreshToken = next.refreshToken;
      renewAt = 0;
      custodisci(next);
      const status = await call('loginEndpoint', { action: 'session' }, next.access, signal);
      assertEpoch(expected);
      requireActiveAdmin(status, id);
      if (now() >= next.expiresAt) throw error('Sessione terminata.', { status: 401 });
      install(next);
      failures = 0;
      return status;
    }).catch(e => {
      if (epoch !== expected) throw ended();
      if (DENIED.includes(e.status)) expire(e.status);
      else rinvia(e);
      throw e;
    }).finally(() => { if (epoch === expected) refresh = null; });
    refresh = { controller, result, ready };
    return ready;
  }

  /** Sessione ritrovata nella scheda: nessun accesso finché il server non conferma sessione, ruolo, Authenticator e identità. */
  function verifica() {
    if (ripresa) return ripresa;
    const expected = epoch, id = user.id;
    const p = (async () => {
      inAttesa();
      if (now() < renewAt) {
        const prova = { access: token, refreshToken, expiresAt: user.exp, renewAt };
        try {
          const status = await call('loginEndpoint', { action: 'session' }, token);
          assertEpoch(expected);
          requireActiveAdmin(status, id);
          install(prova);
          failures = 0;
          return;
        } catch (e) {
          assertEpoch(expected);
          if (e.status !== 401) {
            if (DENIED.includes(e.status)) expire(e.status); else rinvia(e);
            throw e;
          }
        }
      }
      await (refresh?.ready ?? rinnova());
    })().finally(() => { if (ripresa === p) ripresa = null; });
    return (ripresa = p);
  }

  async function authorized(which, body) {
    const expected = epoch;
    const renewed = await ensureSession();
    assertEpoch(expected);
    if (renewed && body.action === 'session') return renewed;
    const sentRevision = revision;
    const request = async () => {
      assertEpoch(expected);
      const data = await call(which, body, token);
      assertEpoch(expected);
      return data;
    };
    try {
      return await request();
    } catch (e) {
      assertEpoch(expected);
      if (e.status !== 401 || renewed) {
        if (DENIED.includes(e.status)) expire(e.status);
        throw e;
      }
    }

    const status = await ensureSession(sentRevision);
    assertEpoch(expected);
    if (status && body.action === 'session') return status;
    try {
      return await request();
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
    get inRipresa() { return !!user && !user.mfa && !!refreshToken; },
    get userId() { return user?.id ?? null; },
    riprendi(rec) {
      drop(false, true);
      user = { id: rec.uid, mfa: false, exp: rec.exp };
      token = rec.access; refreshToken = rec.refresh;
      renewAt = rec.exp - Math.min(30000, Math.floor((rec.exp - rec.salvata) / 10));
    },
    /** Manutenzione della sola sessione: verifica la ripresa, rinnova vicino alla scadenza, ricontrolla dopo 5 minuti. Nessuna lettura di dati. */
    async mantieni() {
      if (this.inRipresa) return verifica();
      if (!this.authenticated || fermo() > now()) return;
      if (now() >= renewAt) return ensureSession();
      if (now() - verificata < VERIFICA_MS) return;
      if (controllo) return controllo;
      const expected = epoch;
      return (controllo = this.checkSession().then(() => { if (epoch === expected) { verificata = now(); failures = 0; } },
        e => { if (epoch === expected && !DENIED.includes(e.status) && user && fermo() <= now()) rinvia(e); throw e; }).finally(() => { controllo = null; }));
    },
    /** Millisecondi alla prossima verifica: minimo fra rinnovo e controllo sessione, mai prima dell'attesa per 429/503/rete; null senza sessione. */
    get attesa() { return !refreshToken ? null : Math.max(0, fermo() - now(), user.mfa ? Math.min(renewAt, verificata + VERIFICA_MS) - now() : 0); },
    /** Rete tornata: l'attesa dovuta alla sola rete non serve più (mai i limiti del server). */
    sveglia() { reteAt = 0; },
    async login(phone, password) {
      drop();
      const expected = epoch, started = now();
      const d = await call('loginEndpoint', { action: 'login', phone, password });
      assertEpoch(expected);
      if (!hasAccess(d) || d.role !== 'admin' || typeof d.user_id !== 'string' || !d.user_id) throw new Error('Serve un account amministratore.');
      token = d.access_token;
      user = { id: d.user_id, mfa: false };
      if (verified(d)) {
        const next = checkedTokens(d, user.id, started, now());
        if (!next) { drop(); throw new Error('Sessione amministratore non valida.'); }
        install(next);
      }
      return { mfa: user.mfa };
    },
    async verifyTotp(code) {
      if (!token || user.mfa) throw new Error('Accedi prima.');
      if (!/^\d{6}$/.test(code)) throw new Error('Codice a sei cifre richiesto.');
      const expected = epoch, started = now();
      const d = await call('loginEndpoint', { action: 'mfa-verify', code }, token);
      assertEpoch(expected);
      const next = checkedTokens(d, user.id, started, now());
      if (!next) throw new Error('Verifica a due fattori non confermata.');
      install(next);
      return true;
    },
    async checkSession() {
      const expected = epoch;
      const d = await authorized('loginEndpoint', { action: 'session' });
      assertEpoch(expected);
      try { requireActiveAdmin(d, user.id); }
      catch (e) { expire(e.status); throw e; }
    },
    async logout() {
      const bearer = token, credential = refreshToken, id = user?.id, pending = refresh;
      // Il rinnovo eventualmente già partito può servire alla sola revoca remota.
      drop(true);
      if (!bearer) return { server: false };
      reteAt = 0;
      const { signal } = new AbortController();
      const revoke = async access => {
        const d = await call('loginEndpoint', { action: 'logout' }, access, signal);
        return { server: d.revoked === true };
      };
      try {
        try { return await revoke(bearer); }
        catch (e) { if (e.status !== 401 || !credential) throw e; }

        const next = await (pending?.result ?? renew(credential, id, signal));
        if (now() >= next.expiresAt) return { server: false };
        return await revoke(next.access);
      } catch {
        return { server: false };
      } finally {
        pending?.controller.abort();
      }
    },
    /** Credenziale personale per D1: token di accesso LTS corrente (rinnovato se serve), solo in memoria. */
    async provaD1() { const e = epoch; await ensureSession(); assertEpoch(e); return { access: token, userId: user.id }; },
    need() { if (!this.authenticated) throw new Error('Accesso amministratore con Authenticator richiesto.'); },
    cloudPage(version = null, after = null) {
      return authorized('cloud', { p_version: version, p_after: after });
    },
    tariffs() { return authorized('tariffsEndpoint', { action: 'list' }); },
    customers() { return authorized('sharedMapsEndpoint', { action: 'list' }); },
    drivers() { return authorized('adminRecordsEndpoint', { action: 'list' }); },
    archive(driverId) { return authorized('adminRecordsEndpoint', { action: 'read', driverId }); },
    async report(month, driverId = null, offset = 0, limit = 40) {
      this.need();
      if (!MONTH.test(month || '') || (driverId && !UUID.test(driverId)) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 40) throw new Error('Parametri report non validi.');
      return authorized('reportEndpoint', { action: 'overview', month, offset, limit, ...(driverId ? { driverId } : {}) });
    },
  };
}
