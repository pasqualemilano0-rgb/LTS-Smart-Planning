import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
/** Flussi reali dell'interfaccia in Chromium con endpoint LTS simulati (host di prova; l'hash verificato è sostituito solo nel browser di prova). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname;
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const ACC = { 1: { uid: 'uA', drv: 'Autista Alfa', cli: 'Cliente Alfa', did: U(11) }, 2: { uid: 'uB', drv: 'Autista Beta', cli: 'Cliente Beta', did: U(12) } };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };

async function rig(opts = {}) {
  const srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'text/plain' }); r.end(readFileSync(p)); });
  await new Promise(r => srv.listen(0, r)); srv.unref();
  let browser; try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch (e) { srv.close(); throw e; }
  const ctx = await browser.newContext({ serviceWorkers: 'block' }), page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const log = [], errs = []; page.on('pageerror', e => errs.push(e.message));
  const owner = {};
  await ctx.route('https://' + HOST + '/**', async r => {
    const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const bd = JSON.parse(q.postData() || '{}'), u = q.url(), auth = (q.headers().authorization || '').replace('Bearer ', ''), send = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(j) });
    log.push({ action: bd.action, auth, ep: u.split('/').pop() });
    if (u.endsWith('lts-phone-auth')) {
      if (bd.action === 'login') { if (opts.loginDelay) await new Promise(x => setTimeout(x, opts.loginDelay)); const a = ACC[bd.phone]; if (!a) return send({}, 401); owner['t' + bd.phone + '1'] = a; return send({ access_token: 't' + bd.phone + '1', role: 'admin', user_id: a.uid, mfa_verified: false }); }
      if (bd.action === 'mfa-verify') { const a = owner[auth]; if (!a || bd.code !== '123456') return send({}, 401); const t = auth.slice(0, 2) + '2'; owner[t] = a; return send({ access_token: t, role: 'admin', user_id: a.uid, mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh-' + t, expires_in: 3600 }); }
      if (bd.action === 'refresh' && opts.expire) return send({}, 401);
      if (bd.action === 'session') { const a = owner[auth]; return a ? send({ active: true, role: 'admin', user_id: a.uid, mfa_enrolled: true, mfa_verified: true }) : send({}, 401); }
      if (bd.action === 'logout') { if (opts.logoutDelay) await new Promise(x => setTimeout(x, opts.logoutDelay)); return send({ revoked: !opts.logoutFail }, opts.logoutFail ? 500 : 200); }
      return send({});
    }
    if (opts.expire) return send({}, 401);
    const a = owner[auth]; if (!a || !/2$/.test(auth)) return send({}, 428);
    if (u.endsWith('lts-company-tariffs')) return send({ tariffs: [{ id: U(1), client: a.cli, city: 'Nola', cents: 4500, revision: 1 }], extraRates: opts.extras ?? [{ serviceKey: 'sabatoTrasferta', cents: 1200, revision: 1 }] });
    if (u.endsWith('lts-shared-maps')) return send({ customers: [{ name: a.cli, city: 'Nola', address: 'Via X 1', mapsUrl: '', source: 'manual' }] });
    if (u.endsWith('lts-admin-records')) return bd.action === 'list' ? send({ drivers: [{ id: a.did, name: a.drv, status: 'active', counts: {} }] }) : send({ archive: { state: { customers: [{ name: a.cli, city: 'Nola', address: 'Via X 1' }] } } });
    return send({});
  });
  await ctx.route('https://pasqualemilano0-rgb.github.io/**', r => r.fulfill({ status: 404, headers: cors, body: '' }));
  try { await page.goto('http://localhost:' + srv.address().port + '/'); await page.waitForTimeout(800); } catch (e) { await browser.close(); srv.close(); throw e; }
  const go = async t => { await page.evaluate(t => window.__ltsGo(t), t); await page.waitForTimeout(200); };
  const text = () => page.evaluate(() => document.body.textContent + ' ' + [...document.querySelectorAll('input,textarea')].map(e => e.value).join(' '));
  const login = async (ph, pw2 = 'x') => { await go('lts'); if (await page.locator('#l-out').count()) await page.click('#l-out'); await page.fill('#ph', ph); await page.fill('#pw', pw2); await page.click('#l-login'); };
  const needOtp = () => page.waitForFunction(() => /Inserisci il codice/.test(document.querySelector('#lmsg')?.textContent || ''), null, { timeout: 5000 }).catch(async e => { throw new Error('login non completato: ' + (await page.locator('#lmsg').textContent()) + ' ' + JSON.stringify(log)); });
  const otp = async c => { await needOtp(); await page.fill('#otp', c); await page.click('#l-otp'); await page.waitForTimeout(400); };
  const full = async ph => { await login(ph); await otp('123456'); };
  const preview = async () => { await page.click('#l-prev'); await page.waitForTimeout(600); };
  const close = async () => { await browser.close(); srv.close(); };
  return { page, log, errs, go, text, login, full, otp, preview, close, opts };
}
const chromiumOk = pw ? await pw.chromium.launch({ timeout: 15000 }).then(b => b.close().then(() => true), () => false) : false;
const skip = chromiumOk ? { timeout: 90000 } : { skip: 'Playwright/Chromium non disponibile: non eseguito' };

test('UI V4.6.3: logout invia la chiusura al server con il token e pulisce subito la sessione locale', skip, async () => {
  const t = await rig({ logoutDelay: 1200 });
  try {
    await t.full('1'); await t.preview(); await t.page.click('#l-apply'); await t.page.waitForTimeout(300);
    await t.go('imp'); assert.match(await t.text(), /Autista Alfa/); await t.go('lts');
    await t.page.click('#l-out'); await t.page.waitForTimeout(200);
    let s = await t.text(); assert.doesNotMatch(s, /Autista Alfa|Cliente Alfa/); assert.match(s, /non connesso/);
    await t.go('imp'); assert.doesNotMatch(await t.text(), /Autista Alfa/); await t.go('lts');
    const out = t.log.find(x => x.action === 'logout'); assert.ok(out, 'richiesta di logout inviata'); assert.equal(out.auth, 't12');
    await t.page.waitForTimeout(1400); assert.match(await t.text(), /chiusa anche su LTS/);
    assert.equal(await t.page.locator('#l-sync').isDisabled(), true); assert.deepEqual(t.errs, []);
  } finally { await t.close(); }
});
test('UI V4.6.3: logout non confermato dal server: dati comunque rimossi e avviso esplicito', skip, async () => {
  const t = await rig({ logoutFail: true });
  try {
    await t.full('1'); await t.preview(); await t.page.click('#l-apply'); await t.page.waitForTimeout(300); await t.go('lts'); await t.page.click('#l-out'); await t.page.waitForTimeout(500);
    const s = await t.text(); assert.match(s, /Revoca su LTS da confermare/); assert.doesNotMatch(s, /Autista Alfa|Cliente Alfa/); assert.ok(t.log.some(x => x.action === 'logout'));
  } finally { await t.close(); }
});
test('UI V4.6.3: nuovo accesso con altro account non mostra i dati precedenti e chiude la vecchia sessione', skip, async () => {
  const t = await rig({ loginDelay: 800 });
  try {
    await t.full('1'); await t.preview(); await t.page.click('#l-apply'); await t.page.waitForTimeout(300); await t.go('imp'); assert.match(await t.text(), /Autista Alfa/);
    await t.login('2'); await t.page.waitForTimeout(200);
    await t.go('imp'); assert.doesNotMatch(await t.text(), /Autista Alfa/); await t.go('lts'); assert.doesNotMatch(await t.text(), /Cliente Alfa|Dati recuperati/);
    assert.ok(t.log.some(x => x.action === 'logout' && x.auth === 't12'), 'vecchia sessione chiusa sul server');
    await t.otp('123456'); await t.page.waitForFunction(() => window.__lts?.st().ready); await t.page.waitForTimeout(500); await t.full('2'); await t.preview(); await t.page.click('#l-apply'); await t.page.waitForTimeout(300); // V6.1.4: il cambio di account apre un archivio separato (ricaricamento) e l'accesso va ripetuto
    await t.go('imp'); const s = await t.text(); assert.match(s, /Autista Beta/); assert.doesNotMatch(s, /Autista Alfa/);
  } finally { await t.close(); }
});
test('UI V4.6.3: autenticazione fallita (password o codice errati) non lascia dati precedenti', skip, async () => {
  const t = await rig();
  try {
    await t.full('1'); await t.preview(); await t.page.click('#l-apply'); await t.page.waitForTimeout(300);
    await t.login('9'); await t.page.waitForTimeout(500);
    await t.go('imp'); assert.doesNotMatch(await t.text(), /Autista Alfa/); await t.go('lts'); let s = await t.text(); assert.doesNotMatch(s, /Cliente Alfa|Dati recuperati/); assert.match(s, /non autorizzato|non connesso/);
    await t.login('1'); await t.otp('000000');
    assert.match(await t.text(), /non autorizzato/); assert.equal(await t.page.locator('#l-sync').isDisabled(), true); await t.go('imp'); assert.doesNotMatch(await t.text(), /Autista Alfa/);
  } finally { await t.close(); }
});
test('UI V4.6.3: extra discordanti non verificabili bloccano l’importazione; con revisione più recente no', skip, async () => {
  const bad = [{ serviceKey: 'adr', cents: 100, revision: 2 }, { serviceKey: 'adr', cents: 200, revision: 2 }];
  let t = await rig({ extras: bad });
  try { await t.full('1'); await t.preview(); const s = await t.text(); assert.match(s, /EXTRA_CONFLITTO_BLOCCANTE/); assert.match(s, /Importazione bloccata/); assert.equal(await t.page.locator('#l-apply').count(), 0); await t.go('imp'); assert.doesNotMatch(await t.text(), /Autista Alfa/); } finally { await t.close(); }
  t = await rig({ extras: [{ serviceKey: 'adr', cents: 100, revision: 1 }, { serviceKey: 'adr', cents: 200, revision: 3 }] });
  try { await t.full('1'); await t.preview(); const s = await t.text(); assert.match(s, /EXTRA_CONFLITTO —/); assert.equal(await t.page.locator('#l-apply').count(), 1); } finally { await t.close(); }
});

const draft = async t => { await t.go('viaggi'); if (!(await t.page.locator('#tf').count())) await t.page.click('#vnew'); await t.page.fill('#tf [name=cliente]', 'Cliente Alfa'); await t.page.evaluate(() => { const d = document.querySelector('#advf'); if (d) d.open = true; }); await t.page.fill('#tf [name=note]', 'nota manuale'); await t.page.fill('#tf [name=valore]', '77'); await t.page.dispatchEvent('#tf [name=note]', 'change'); };
const dirty = async t => { await t.page.fill('#q', 'Cliente'); await t.page.waitForTimeout(200); assert.match(await t.page.locator('#sr').innerHTML(), /Cliente Alfa/); };
const clean = async (t, why) => {
  assert.equal(await t.page.inputValue('#q'), '', why); assert.equal((await t.page.locator('#sr').innerHTML()).trim(), '', why);
  await t.go('viaggi'); if (!(await t.page.locator('#tf').count())) await t.page.click('#vnew');
  assert.equal(await t.page.inputValue('#tf [name=cliente]'), '', why); assert.equal(await t.page.inputValue('#tf [name=valore]'), '', why);
  assert.equal(await t.page.inputValue('#tf [name=note]'), 'nota manuale', 'lavoro manuale preservato: ' + why);
  const all = await t.text(); assert.doesNotMatch(all, /Cliente Alfa|Autista Alfa/, why);
};
const connect = async t => { await t.full('1'); await t.preview(); await t.page.click('#l-apply'); await t.page.waitForTimeout(300); await dirty(t); await draft(t); await t.go('lts'); };
test('UI V4.6.4: logout elimina ricerca, bozza e risultati con dati LTS e preserva la bozza manuale', skip, async () => {
  const t = await rig(); try { await connect(t); await t.page.click('#l-out'); await t.page.waitForTimeout(400); await clean(t, 'logout'); } finally { await t.close(); }
});
test('UI V4.6.4: sessione scaduta elimina ricerca e bozza con dati LTS', skip, async () => {
  const t = await rig(); try { await connect(t); t.opts.expire = true; await t.page.click('#l-prev'); await t.page.waitForTimeout(600); await clean(t, 'scadenza'); } finally { await t.close(); }
});
test('UI V4.6.4: cambio account elimina ricerca e bozza con dati del precedente', skip, async () => {
  const t = await rig(); try { await connect(t); await t.login('2'); await t.page.waitForTimeout(500); await clean(t, 'cambio account'); } finally { await t.close(); }
});
