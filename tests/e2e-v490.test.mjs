import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V4.9.0 E2E sincronizzazione con endpoint simulati in Chromium (desktop, Android e iPhone in emulazione; WebKit non disponibile). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });
const DEV = { desktop: { viewport: { width: 1366, height: 820 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'] };
async function open(dev, scheme = 'light') {
  const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT', colorScheme: scheme, serviceWorkers: 'block' }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.goto(url); await page.waitForSelector('#view h1');
  const T = { page, errs, close: () => ctx.close(),
    click: sel => page.evaluate(s => document.querySelector(s).click(), sel),
    nuovo: async () => { await T.click('#newbtn'); await page.waitForSelector('#tf'); },
    go: async t => { await page.evaluate(t => window.__ltsGo(t), t); await page.waitForTimeout(150); },
    next: async () => {},
    step: async () => {},
    text: () => page.locator('main').innerText(),
    pick: async n => { const v = await page.$$eval(`#tf [name=${n}] option`, os => os.filter(o => o.value).map(o => o.value)); assert.ok(v.length, 'nessuna opzione per ' + n); await page.selectOption(`#tf [name=${n}]`, v[0]); return v[0]; },
    site: async (cli, citta, ind) => { await page.click('#ns-open'); await page.fill('#ns-c', cli); await page.fill('#ns-t', citta); await page.fill('#ns-a', ind); await page.click('#ns-save'); await page.waitForTimeout(250); } };
  return T;
}
import { LTS_ENDPOINTS } from '../lts-client.mjs';
const AUTH_HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname;
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const EXTRAS = ['facchinaggioBilico', 'facchinaggioReefer', 'reefer', 'adr', 'pernotto', 'sabatoPorto', 'sabatoTrasferta', 'preOrario'].map((k, i) => ({ serviceKey: k, cents: 1000 + i }));
const world = () => ({ tariffs: [{ id: U(1), client: 'ACME', city: 'NAPOLI', cents: 5000, revision: 1, updatedAt: '2026-01-01' }], drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active', counts: { trips: 1 } }, { id: U(12), name: 'Bianchi Luca', status: 'active', counts: { trips: 1 } }], arch: { [U(11)]: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }], [U(12)]: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }] }, log: [], f429: new Set(), ports: 404 });
const CORS = o => ({ 'access-control-allow-origin': o || '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS' });
async function boot(dev) {
  const T = await open(dev), w = world(), p = T.page;
  let rotation = 0;
  await p.route('https://' + AUTH_HOST + '/functions/**', async r => {
    const q = r.request(), h = CORS(q.headers().origin); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    const b = q.postDataJSON(), u = q.url(), a = b.action, J = (j, s = 200) => r.fulfill({ status: s, headers: h, contentType: 'application/json', body: JSON.stringify(j) });
    w.log.push(a + (b.driverId ? ':' + b.driverId.slice(-2) : ''));
    if (a === 'login') return J({ access_token: 't', role: 'admin', user_id: 'u', mfa_verified: false });
    const admin = { active: true, role: 'admin', user_id: 'u', mfa_enrolled: true, mfa_verified: true };
    if (a === 'refresh') {
      if (b.refresh_token !== 'fixture-refresh-' + rotation) return J({}, 401);
      rotation++;
    }
    if (a === 'mfa-verify' || a === 'refresh') {
      return J({ ...admin, access_token: 'fixture-access-' + rotation, refresh_token: 'fixture-refresh-' + rotation, expires_in: 600 });
    }
    if (q.headers().authorization !== 'Bearer fixture-access-' + rotation) return J({}, 401);
    if (a === 'session') return J(admin);
    if (a === 'logout') {
      if (w.expireLogout) { w.expireLogout = false; return J({}, 401); }
      return J({ revoked: true });
    }
    if (a === 'list' && w.expireRead) { w.expireRead = false; return J({}, 401); }
    if (w.f429.has(a === 'read' ? 'read' : u.split('/').pop())) return J({}, 429);
    if (a === 'list' && u.endsWith('tariffs')) return J({ tariffs: w.tariffs, extraRates: EXTRAS });
    if (a === 'list' && u.endsWith('shared-maps')) return J({ customers: [...new Map(Object.values(w.arch).flat().map(c => [c.name + c.city, { ...c, mapsUrl: '', source: 'manual' }])).values()] });
    if (a === 'list') return J({ drivers: w.drivers });
    if (a === 'read') return J({ archive: { state: { customers: w.arch[b.driverId] ?? [] } } });
    return J({ drivers: [], month: '2026-12' });
  });
  await p.route(/porti\/data\//, r => { w.log.push('porti'); r.fulfill({ status: w.ports, headers: CORS(), contentType: 'application/json', body: '{}' }); });
  await p.clock.install(); await p.reload(); await p.waitForSelector('#view h1'); await T.go('lts');
  await p.fill('#ph', '3331234567'); await p.fill('#pw', 'x'); await T.click('#l-login'); await p.waitForSelector('#l-otp:not([disabled])');
  await p.fill('#otp', '123456'); await T.click('#l-otp'); await until(p, /Sincronizzazione completata/); await p.waitForSelector('#l-sync:not([disabled])');
  return { T, w, p };
}
const cell = async (p, label) => (await p.locator('#view tr', { hasText: label }).first().locator('td').nth(1).innerText());
const until = async (p, re) => { for (let i = 0; i < 60; i++) { if (re.test(await p.locator('#lmsg').innerText())) return; await p.waitForTimeout(100); } assert.fail('messaggio atteso: ' + re + ' — trovato: ' + await p.locator('#lmsg').innerText()); };
const settle = p => p.waitForTimeout(400);
async function first(p) { assert.equal(await p.locator('#l-apply').count(), 0, 'importazione all’accesso senza conferme'); await settle(p); await p.evaluate(() => { document.querySelector('#lmsg').textContent = ''; }); }

for (const dev of ['desktop', 'android', 'iphone']) test('E2E ' + dev + ': sincronizzazione periodica applica effettivamente i dati nuovi', { skip }, async () => {
  const { T, w, p } = await boot(dev); await first(p, T);
  assert.equal(await cell(p, 'Autisti attivi'), '2'); assert.notEqual(await p.locator('#s-ult').innerText(), 'mai');
  w.drivers.push({ id: U(13), name: 'Neri Gino', status: 'active', counts: { trips: 2 } }); w.arch[U(13)] = [{ name: 'Gamma', city: 'Caserta', address: 'Via 3' }]; w.tariffs.push({ id: U(2), client: 'GAMMA', city: 'CASERTA', cents: 6000, revision: 1, updatedAt: '2026-01-01' }); w.log.length = 0;
  assert.equal(await p.locator('#l-per').inputValue(), '15');
  await p.clock.fastForward(15 * 60000 + 1000); await until(p, /Sincronizzazione completata/);
  assert.equal(await cell(p, 'Autisti attivi'), '3', 'autista nuovo applicato dal periodico'); assert.match(await cell(p, 'Tariffe e extra'), /^2 tariffe/);
  assert.equal(w.log.filter(a => a === 'refresh').length, 1);
  assert.deepEqual(w.log.filter(a => a.startsWith('read')), ['read:13'], 'solo l’archivio cambiato è riletto');
  assert.deepEqual(T.errs, []); await T.close();
});
test('E2E: periodico sospeso durante modifica manuale, poi applicato', { skip }, async () => {
  const { T, w, p } = await boot('desktop'); await first(p, T);
  w.drivers.push({ id: U(13), name: 'Neri Gino', status: 'active', counts: { trips: 2 } }); w.arch[U(13)] = [];
  await p.focus('#q'); w.log.length = 0;
  await p.clock.fastForward(15 * 60000 + 1000); await settle(p);
  assert.deepEqual(w.log, ['refresh', 'session'], 'V6.6.1: in modifica solo il rinnovo della sessione, nessuna lettura di dati'); assert.equal(await p.evaluate(() => document.activeElement.id), 'q'); assert.equal(await cell(p, 'Autisti attivi'), '2');
  await p.evaluate(() => document.activeElement.blur()); await until(p, /Sincronizzazione completata/);
  assert.equal(await cell(p, 'Autisti attivi'), '3'); await T.close();
});
test('E2E: 429 su un archivio interrompe tutte le richieste (niente report né porti), nulla applicato, backoff rispettato', { skip }, async () => {
  const { T, w, p } = await boot('desktop'); await first(p, T);
  for (const i of [13, 14]) { w.drivers.push({ id: U(i), name: 'Aut ' + i, status: 'active', counts: { trips: 2 } }); w.arch[U(i)] = []; } w.f429.add('read'); w.ports = 200; w.log.length = 0;
  await p.clock.fastForward(15 * 60000 + 1000); await until(p, /PARZIALE/);
  assert.equal(w.log.filter(a => a.startsWith('read')).length, 1, 'una sola lettura dopo il 429'); assert.ok(!w.log.includes('overview') && !w.log.includes('porti'), 'extra() non eseguito');
  assert.equal(await cell(p, 'Autisti attivi'), '2'); w.log.length = 0;
  await T.click('#l-sync'); await settle(p); assert.equal(w.log.length, 0, 'backoff: nessuna richiesta'); assert.match(await p.locator('#lmsg').innerText(), /Attendi/);
  await T.click('#l-prev'); await settle(p); assert.equal(w.log.length, 0, 'importazione manuale ferma durante il backoff'); await T.close();
});
test('E2E: importazione manuale — 429 su archivio o porti interrompe e attiva il backoff', { skip }, async () => {
  const a = await boot('desktop'); a.w.f429.add('read'); a.w.log.length = 0; await a.T.click('#l-prev'); await until(a.p, /429/);
  assert.equal(a.w.log.filter(x => x.startsWith('read')).length, 1); assert.ok(!a.w.log.includes('overview')); assert.ok(!(await a.p.locator('#l-apply').count())); a.w.log.length = 0;
  await a.T.click('#l-prev'); await settle(a.p); assert.equal(a.w.log.length, 0); await a.T.close();
  const b = await boot('desktop'); b.w.ports = 429; b.w.log.length = 0; await b.T.click('#l-prev'); await until(b.p, /429/);
  assert.equal(b.w.log.filter(x => x === 'porti').length, 1, 'dopo il 429 dei porti nessun altro file porti'); assert.ok(!(await b.p.locator('#l-apply').count())); await b.T.close();
});
test('E2E: cambio rete, archivio in memoria e ripresa dopo una scadenza', { skip }, async () => {
  const { T, w, p } = await boot('desktop'); await first(p, T);
  try {
    w.log.length = 0;
    await p.context().setOffline(true);
    await p.clock.fastForward(31 * 60000);
    await settle(p);
    assert.deepEqual(w.log, []);
    assert.match(await p.locator('#s-stato').textContent(), /rete assente/);
    await p.context().setOffline(false);
    await until(p, /Nessuna variazione/);
    assert.deepEqual(w.log.slice(0, 5), ['refresh', 'session', 'list', 'list', 'overview']);
    assert.equal(w.log.filter(a => a === 'refresh').length, 1);
    const persisted = await p.evaluate(async () => ({
      local: Object.values(localStorage), session: Object.entries(sessionStorage).filter(([k]) => k !== 'lts-sp-continuita-v1'), chiave: Object.keys(JSON.parse(sessionStorage.getItem('lts-sp-continuita-v1'))).sort().join(),
      keys: (await indexedDB.databases()).map(x => x.name),
    }));
    assert.doesNotMatch(JSON.stringify(persisted), /fixture-refresh|123456|access_token/);
    assert.equal(persisted.chiave, 'access,app,exp,host,refresh,salvata,sid,uid,v', 'V6.6.1: solo la credenziale di scheda, nella chiave dedicata');
    await p.reload(); await p.waitForSelector('#view h1'); await p.waitForFunction(() => /LTS connesso/.test(document.querySelector('#mode').textContent)); await T.go('lts');
    assert.equal(await p.locator('#l-sync').isDisabled(), false); assert.equal(await p.locator('#ph').count(), 0, 'nessun nuovo accesso'); assert.deepEqual(w.log.filter(a => /login|mfa/.test(a)), []);
    await T.click('#l-out'); await p.waitForFunction(() => !sessionStorage.length); await p.reload(); await p.waitForSelector('#view h1'); await T.go('lts');
    assert.equal(await p.locator('#l-per').inputValue(), '0'); assert.equal(await p.locator('#l-sync').isDisabled(), true);
  } finally { await T.close(); }
});

test('E2E: retry sul 401 e revoca dopo logout con access token scaduto', { skip }, async () => {
  const { T, w, p } = await boot('desktop');
  try {
    await first(p, T);
    await p.clock.fastForward(31000);
    w.expireRead = true; w.log.length = 0;
    await T.click('#l-sync');
    await until(p, /Nessuna variazione/);
    assert.deepEqual(w.log.slice(0, 5), ['list', 'refresh', 'session', 'list', 'list']);
    assert.equal(await cell(p, 'Autisti attivi'), '2');
    w.expireLogout = true; w.log.length = 0;
    await T.click('#l-out');
    await p.waitForSelector('#l-login');
    await until(p, /Sessione chiusa anche su LTS/);
    assert.deepEqual(w.log, ['logout', 'refresh', 'logout']);
    assert.equal(await p.locator('#l-sync').isDisabled(), true);
    assert.equal(await p.locator('text=Dati recuperati').count(), 0);
    assert.deepEqual(T.errs, []);
  } finally { await T.close(); }
});

test('E2E V5.1: job distinto dalla sessione, anteprima cloud e stop del lettore', { skip }, async () => {
  const { T, p } = await boot('android');
  try {
    let calls = 0, enabled = true;
    const url = 'https://' + AUTH_HOST + '/rest/v1/rpc/sp51_snapshot';
    await p.route(url, route => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status:204, headers:CORS(req.headers().origin) });
      assert.match(req.headers().authorization, /^Bearer fixture-access-/);
      calls++;
      return route.fulfill({ status:200, headers:CORS(req.headers().origin), json: {
        version: '1:' + '0'.repeat(32), enabled, lastOk: new Date().toISOString(), next:null,
        rows:[{kind:'site',key:'site:1',data:{name:'Cliente cloud',city:'Napoli'}}],
        memory:[{city:'NAPOLI',trips:4,days:3}],
      } });
    });
    assert.equal(calls,0);
    await p.click('#l-cloud-mode');
    await p.waitForSelector('#l-apply');
    await p.click('#l-apply');
    await p.getByText('Dati recuperati', {exact:true}).waitFor();
    assert.match(await p.locator('main').innerText(),/NAPOLI/);
    enabled = false;
    await p.click('#l-cloud-read');
    await until(p, /Snapshot cloud in attesa o disattivato/);
    assert.equal(await p.getByText('Dati recuperati',{exact:true}).count(),0);
    assert.equal(calls,3);
  } finally { await T.close(); }
});
