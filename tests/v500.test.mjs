import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, LTS_ENDPOINTS, retryAfterMs } from '../lts-client.mjs';
import { createPeriodic, createSync } from '../sync49.mjs';
import { apply, EXTRA_KEYS } from '../lts-import.mjs';

const MIN = 60000, TTL = 60 * MIN;
const ADMIN = { user_id: 'fixture-admin', role: 'admin', mfa_enrolled: true, mfa_verified: true };
const driver = n => ({ id: '00000000-0000-4000-8000-' + String(n + 1).padStart(12, '0'), name: 'Autista ' + n, status: 'active', counts: {} });
const json = (body, status = 200, headers = {}) => ({ ok: status < 400, status, headers: new Headers(headers), json: async () => body });
function clock() {
  let time = Date.UTC(2026, 11, 19), next = 0;
  const timers = new Map();
  return {
    now: () => time,
    setT(fn, delay) { timers.set(++next, { fn, at: time + delay }); return next; },
    clearT: id => timers.delete(id),
    async advance(ms) {
      const target = time + ms;
      while (timers.size) {
        const [id, timer] = timers.entries().next().value;
        if (timer.at > target) break;
        assert.equal(timers.size, 1, 'un solo timer di sincronizzazione');
        timers.delete(id); time = timer.at; await timer.fn();
      }
      time = target;
    },
  };
}

function fixture({ override = () => {}, before = () => {}, count = 25 } = {}) {
  const t = clock(), requests = [], drivers = Array.from({ length: count }, (_, n) => driver(n));
  let generation = 0, expiresAt = 0, revoked = false, notification;
  const issue = () => {
    expiresAt = t.now() + TTL;
    return { ...ADMIN, access_token: 'fixture-access-' + generation, refresh_token: 'fixture-refresh-' + generation, expires_in: TTL / 1000 };
  };
  const fetch = async (url, opts) => {
    const body = JSON.parse(opts.body), auth = opts.headers.Authorization, { action } = body;
    requests.push({ action, url, auth, at: t.now() });
    assert.ok(Object.values(LTS_ENDPOINTS).includes(url));
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.cache, 'no-store');
    const input = { action, body, auth, opts };
    await before(input);
    const result = override(input);
    if (result !== undefined) return result;
    if (action === 'login') { assert.equal(auth, undefined); return json({ ...ADMIN, mfa_verified: false, access_token: 'fixture-aal1' }); }
    if (action === 'mfa-verify') { assert.equal(auth, 'Bearer fixture-aal1'); return json(issue()); }
    if (action === 'logout') { revoked = true; return json({ revoked }); }
    if (action === 'refresh') {
      assert.equal(auth, undefined);
      assert.equal(body.refresh_token, 'fixture-refresh-' + generation, 'si usa l’ultimo refresh token ruotato');
      return revoked ? json({}, 403) : json((generation++, issue()));
    }
    assert.equal(auth, 'Bearer fixture-access-' + generation);
    assert.ok(t.now() < expiresAt, 'lettura effettuata con access token valido');
    if (revoked) return json({}, 403);
    if (action === 'session') return json({ ...ADMIN, active: true });
    if (action === 'list' && url === LTS_ENDPOINTS.tariffsEndpoint) {
      return json({ tariffs: [], extraRates: EXTRA_KEYS.map(serviceKey => ({ serviceKey, cents: 100 })) });
    }
    if (action === 'list') return json({ drivers });
    if (action === 'read') return json({ archive: { state: { customers: [] } } });
    return json({ drivers: [], month: '2026-12' });
  };
  const client = createClient(undefined, fetch, status => { notification = status; }, undefined, { now: t.now, locks: null });
  return { t, client, requests, revoke: () => { revoked = true; }, status: () => notification };
}

test('V5.0 — accesso amministratore, Authenticator e cinque endpoint ufficiali', async () => {
  const { client, requests } = fixture();
  await assert.rejects(() => client.tariffs(), /Authenticator/);
  assert.deepEqual(await client.login('fixture', 'fixture'), { mfa: false });
  await assert.rejects(() => client.drivers(), /Authenticator/);
  await client.verifyTotp('123456');
  assert.equal(client.authenticated, true);
  await client.checkSession();
  await client.tariffs();
  await client.customers();
  await client.drivers();
  await client.report('2026-12');
  assert.deepEqual(new Set(requests.map(r => r.url)), new Set(Object.values(LTS_ENDPOINTS)));
});

test('V5.0 — un solo rinnovo per richieste concorrenti e rotazione sull’accesso successivo', async () => {
  const { client, t, requests } = fixture();
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  await t.advance(TTL);
  const epoch = client.epoch;
  await Promise.all([client.tariffs(), client.report('2026-12'), client.drivers()]);
  assert.equal(requests.filter(r => r.action === 'refresh').length, 1);
  assert.equal(client.epoch, epoch);
  assert.ok(requests.slice(-3).every(r => r.auth === 'Bearer fixture-access-1'));
  await t.advance(TTL); await client.tariffs();
  assert.equal(requests.at(-1).auth, 'Bearer fixture-access-2');
});

test('V5.0 — due 401 sullo stesso access token condividono un rinnovo anche se uno arriva tardi', async () => {
  let release, enter;
  const waiting = new Promise(resolve => { enter = resolve; });
  const { client, requests } = fixture({ override: ({ action, body, auth }) => {
    if (auth !== 'Bearer fixture-access-0') return;
    if (action === 'overview') {
      assert.deepEqual(body, { action: 'overview', month: '2026-12', offset: 2, limit: 3 });
      return new Promise(resolve => { release = resolve; enter(); });
    }
    if (action === 'list') return json({}, 401);
  } });
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  const late = client.report('2026-12', null, 2, 3);
  await waiting;
  await client.tariffs();
  release(json({}, 401));
  await late;
  assert.deepEqual(requests.slice(2).map(r => r.action), ['overview', 'list', 'refresh', 'session', 'list', 'overview']);
  assert.ok(requests.slice(-3).every(r => r.auth === 'Bearer fixture-access-1'));
});

for (const [first, second] of [[401, 401], [401, 403], [401, 428], [403, 403], [428, 428]]) {
  test(`V5.0 — HTTP ${first}${first === 401 ? ' → ' + second : ''}, chiusura senza ulteriori tentativi`, async () => {
    let calls = 0;
    const { client, requests, status } = fixture({
      override: ({ action }) => action === 'list' ? json({}, calls++ === 0 ? first : second) : undefined,
    });
    await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
    await assert.rejects(() => client.tariffs(), { status: second });
    assert.equal(status(), second);
    assert.equal(client.authenticated, false);
    await assert.rejects(() => client.drivers(), /Authenticator/);
    assert.deepEqual(requests.slice(2).map(r => r.action),
      first === 401 ? ['list', 'refresh', 'session', 'list'] : ['list']);
  });
}

test('V5.0 — la verifica sessione respinge revoca e MFA prima di ripetere una lettura', async () => {
  for (const [response, code] of [
    [json({}, 403), 403],
    [json({}, 428), 428],
    [json({ ...ADMIN, active: true, mfa_verified: false }), 403],
    [json({ ...ADMIN, active: true, user_id: 'altro' }), 403],
  ]) {
    const { client, requests } = fixture({ override: ({ action }) => {
      if (action === 'list') return json({}, 401);
      if (action === 'session') return response;
    } });
    await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
    await assert.rejects(() => client.drivers(), { status: code });
    assert.equal(client.authenticated, false);
    assert.deepEqual(requests.slice(2).map(r => r.action), ['list', 'refresh', 'session']);
  }
});

test('V5.0 — un 428 concorrente invalida anche una verifica di rinnovo in corso', async () => {
  let stopRead, readStarted, finishVerification, verificationStarted;
  const reading = new Promise(resolve => { readStarted = resolve; });
  const verifying = new Promise(resolve => { verificationStarted = resolve; });
  const { client, requests } = fixture({ override: ({ action }) => {
    if (action === 'overview') return new Promise(resolve => { stopRead = resolve; readStarted(); });
    if (action === 'list') return json({}, 401);
    if (action === 'session') return new Promise(resolve => { finishVerification = resolve; verificationStarted(); });
  } });
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  const first = assert.rejects(client.report('2026-12'), { status: 428 });
  await reading;
  const second = assert.rejects(client.tariffs(), { ended: true });
  await verifying;
  stopRead(json({}, 428));
  await first;
  assert.equal(client.authenticated, false);
  finishVerification(json({ ...ADMIN, active: true }));
  await second;
  assert.deepEqual(requests.slice(2).map(r => r.action), ['overview', 'list', 'refresh', 'session']);
});

test('V5.0 — una disconnessione dopo la rotazione conserva la nuova credenziale e blocca le letture', async () => {
  let checks = 0;
  const { client, t, requests } = fixture({ override: ({ action, auth }) => {
    if (action === 'list' && auth === 'Bearer fixture-access-0') return json({}, 401);
    if (action === 'session' && ++checks === 1) throw new TypeError('rete interrotta');
  } });
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  await assert.rejects(() => client.tariffs(), TypeError);
  await assert.rejects(() => client.drivers(), { status: 429 });
  assert.deepEqual(requests.slice(2).map(r => r.action), ['list', 'refresh', 'session']);
  await t.advance(MIN);
  await client.drivers();
  assert.deepEqual(requests.slice(-3).map(r => r.action), ['refresh', 'session', 'list']);
  assert.equal(requests.at(-1).auth, 'Bearer fixture-access-2');
});

test('V5.0 — un 401 tardivo non riusa un bearer respinto durante una successiva disconnessione', async () => {
  let release, enter, rejectCurrent = false;
  const waiting = new Promise(resolve => { enter = resolve; });
  const { client, t, requests } = fixture({ override: ({ action, auth }) => {
    if (auth === 'Bearer fixture-access-0' && action === 'overview') {
      return new Promise(resolve => { release = resolve; enter(); });
    }
    if (action === 'list' && (auth === 'Bearer fixture-access-0' || rejectCurrent && auth === 'Bearer fixture-access-1')) {
      return json({}, 401);
    }
    if (action === 'session' && auth === 'Bearer fixture-access-2') throw new TypeError('rete interrotta');
  } });
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  const late = client.report('2026-12');
  await waiting;
  await client.tariffs();
  rejectCurrent = true;
  await assert.rejects(() => client.drivers(), TypeError);
  await t.advance(MIN);
  release(json({}, 401));
  await late;
  assert.deepEqual(requests.slice(-3).map(r => r.action), ['refresh', 'session', 'overview']);
  assert.equal(requests.at(-1).auth, 'Bearer fixture-access-3');
});

test('V5.0 — rinnovo interrotto dal logout, risposta tardiva ignorata', async () => {
  let signal, reply, entered;
  const pending = new Promise(resolve => { entered = resolve; });
  const { client, t, requests } = fixture({ override: ({ action, opts }) => {
    if (action === 'refresh') {
      signal = opts.signal;
      return new Promise(resolve => { reply = resolve; entered(); });
    }
  } });
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  await t.advance(TTL);
  const reading = client.drivers();
  const rejected = assert.rejects(reading, e => e.ended === true);
  await pending;
  assert.deepEqual(await client.logout(), { server: true });
  assert.equal(signal.aborted, true);
  reply(json({ ...ADMIN, access_token: 'fixture-late', refresh_token: 'fixture-late-refresh', expires_in: 3600 }));
  await rejected;
  assert.equal(client.authenticated, false);
  assert.deepEqual(requests.map(r => r.action), ['login', 'mfa-verify', 'refresh', 'logout']);
});

for (const activeRefresh of [false, true]) {
  test('V5.0 — logout con bearer scaduto, rinnovo ' + (activeRefresh ? 'già in corso' : 'dedicato'), async () => {
    let enter, release;
    const inProgress = new Promise(resolve => { enter = resolve; });
    const pause = new Promise(resolve => { release = resolve; });
    const { client, t, requests } = fixture({
      before: async ({ action }) => { if (action === 'refresh' && activeRefresh) { enter(); await pause; } },
      override: ({ action, auth }) => {
        if (action === 'logout' && auth === 'Bearer fixture-access-0') return json({}, 401);
      },
    });
    await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
    await t.advance(TTL);
    let rejected;
    if (activeRefresh) {
      rejected = assert.rejects(client.drivers(), { ended: true });
      await inProgress;
    }
    const logout = client.logout();
    client.abort(); // Il reset della schermata non cancella la revoca remota.
    assert.equal(client.authenticated, false);
    await assert.rejects(() => client.tariffs(), /Authenticator/);
    release();
    assert.deepEqual(await logout, { server: true });
    await rejected;
    assert.equal(client.authenticated, false);
    assert.deepEqual(requests.slice(2).map(r => r.action),
      activeRefresh ? ['refresh', 'logout', 'logout'] : ['logout', 'refresh', 'logout']);
    assert.equal(requests.at(-1).auth, 'Bearer fixture-access-1');
  });
}

test('V5.0 — la revoca esplicita sul logout ferma il rinnovo e il secondo 401 ferma il logout', async () => {
  for (const code of [401, 403, 428]) {
    const { client, requests } = fixture({ override: ({ action }) => action === 'logout' ? json({}, code) : undefined });
    await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
    assert.deepEqual(await client.logout(), { server: false });
    assert.equal(client.authenticated, false);
    assert.deepEqual(requests.slice(2).map(r => r.action), code === 401 ? ['logout', 'refresh', 'logout'] : ['logout']);
  }
});

const ROTATED = { ...ADMIN, access_token: 'fixture-access-1', refresh_token: 'fixture-refresh-1', expires_in: 3600 };
for (const [label, failure] of [
  ['revoca', json({}, 403)],
  ['MFA revocata', json({ ...ROTATED, mfa_enrolled: false })],
  ['account cambiato', json({ ...ROTATED, user_id: 'altro' })],
  ['durata mancante', json({ ...ADMIN, access_token: 'fixture-access-1', refresh_token: 'fixture-refresh-1' })],
]) {
  test('V5.0 — sessione cancellata al rinnovo: ' + label, async () => {
    const { client, t, requests, status } = fixture({ override: ({ action }) => action === 'refresh' ? failure : undefined });
    await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
    await t.advance(TTL);
    await assert.rejects(() => client.tariffs(), { status: 403 });
    assert.equal(status(), 403);
    assert.equal(client.authenticated, false);
    await assert.rejects(() => client.tariffs(), /Authenticator/);
    assert.equal(requests.at(-1).action, 'refresh');
  });
}

test('V5.0 — rete instabile, 429 con Retry-After, poi recupero', async () => {
  let failed = 0;
  const { client, t, requests } = fixture({ override: ({ action }) => {
    if (action !== 'refresh') return undefined;
    if (++failed === 1) throw new TypeError('rete interrotta');
    if (failed === 2) return json({}, 429, { 'Retry-After': '1200' });
  } });
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  await t.advance(TTL);
  await assert.rejects(() => client.tariffs(), TypeError);
  await assert.rejects(() => client.drivers(), { status: 429 });
  assert.equal(requests.filter(r => r.action === 'refresh').length, 1);
  await t.advance(MIN);
  await assert.rejects(() => client.drivers(), { status: 429, retryAfter: 20 * MIN });
  await t.advance(19 * MIN);
  await assert.rejects(() => client.drivers(), { status: 429, retryAfter: MIN });
  assert.equal(requests.filter(r => r.action === 'refresh').length, 2);
  assert.equal(retryAfterMs(new Date(t.now() + MIN).toUTCString(), t.now()), MIN);
  await t.advance(MIN); await client.drivers();
  assert.equal(requests.filter(r => r.action === 'refresh').length, 3);
});

test('V5.0 — timeout del rinnovo interrompe la richiesta e conserva la possibilità di riprovare', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let entered;
  const pending = new Promise(resolve => { entered = resolve; });
  const { client, t: time } = fixture({ override: ({ action, opts }) => {
    if (action !== 'refresh') return undefined;
    return new Promise((resolve, reject) => {
      opts.signal.addEventListener('abort', () => reject(new DOMException('timeout', 'AbortError')), { once: true });
      entered();
    });
  } });
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  await time.advance(TTL);
  const rejected = assert.rejects(client.drivers(), { status: 504 });
  await pending; t.mock.timers.tick(20000);
  await rejected;
  assert.equal(client.authenticated, true);
  await assert.rejects(() => client.drivers(), { status: 429 });
});

for (const days of [1, 7, 30]) test(`V5.0 — ${days === 1 ? '24 ore simulate' : days + ' giorni simulati'}, Wi-Fi/3G/4G/5G, rotazione e budget`, async t => {
  let inject401 = false, denials = 0;
  const { client, t: time, requests, revoke } = fixture({ override: ({ action }) => {
    if (inject401 && action === 'list' && requests.findLast(r => r.action === 'refresh')?.at !== time.now()) {
      inject401 = false; denials++;
      return json({}, 401);
    }
  } });
  const sync = createSync({ now: time.now });
  const S = { drivers: [], locations: [], trips: [], tt: {}, locks: {} };
  let online = true, visible = true, runs = 0;
  const periodic = createPeriodic({ ...time, available: () => online && visible, wait: () => sync.info().wait });
  const run = async () => {
    const result = await sync.run(client, S, async () => ({ report: await client.report('2026-12') }), { auto: true });
    assert.equal(result.partial, false);
    if (!result.unchanged) apply(S, result.data);
    assert.equal(sync.commit(result, client), true);
    runs++;
  };

  assert.equal(periodic.active, false);
  await client.login('fixture', 'fixture'); await client.verifyTotp('123456');
  await run();
  periodic.start(run);
  for (let day = 0; day < days; day++) {
    inject401 = true;
    // Passaggi Wi-Fi → 3G → 4G → 5G: nessuna rete durante le finestre di transizione.
    for (let profile = 0; profile < 4; profile++) {
      await time.advance(5.5 * 60 * MIN);
      const n = requests.length;
      online = false; periodic.wake(); await time.advance(15 * MIN);
      visible = false; online = true; periodic.wake(); await time.advance(15 * MIN);
      assert.equal(requests.length, n);
      visible = true; periodic.wake(); await time.advance(0);
      assert.ok(requests.length > n, 'ripresa in un singolo ciclo appena disponibile');
    }
  }
  assert.equal(S.drivers.length, 25);
  assert.ok(runs >= 90 * days && runs <= 96 * days + 1);
  const reads = requests.filter(r => r.action === 'read').length;
  const renewals = requests.filter(r => r.action === 'refresh').length;
  assert.equal(reads, 25 * (days + 1));
  assert.ok(renewals >= 20 * days && renewals <= 26 * days);
  assert.equal(denials, days);
  assert.equal(requests.length, 2 + 3 * runs + reads + 2 * renewals + denials);
  t.diagnostic(`${runs} sincronizzazioni, ${renewals} rinnovi, ${reads} archivi, ${requests.length} chiamate LTS simulate`);
  periodic.stop(); revoke(); await time.advance(TTL);
  await assert.rejects(() => client.tariffs(), /non autorizzato/);
  assert.equal(client.authenticated, false);
});
