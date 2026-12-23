/** Banco UI condiviso (V6.1.1 → V6.9): app servita localmente, LTS simulato, Worker D1 su Miniflare, D1_URL sovrascritto solo nel test. Nessuna risorsa cloud. */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
const req = createRequire(import.meta.url); let Miniflare = null; try { ({ Miniflare } = req('miniflare')); } catch {}
export const haMiniflareUI = !!Miniflare;
const ROOT = new URL('..', import.meta.url).pathname, HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
export const UID = '00000000-0000-4000-8000-000000000901', UID2 = '00000000-0000-4000-8000-000000000902';
const uidDi = ph => (ph === '2' ? UID2 : UID), SCHEMA = (readFileSync(ROOT + 'd1/schema.sql', 'utf8') + '\n\n' + readFileSync(ROOT + 'd1/migrazioni/0004_v69_spazio_condiviso.sql', 'utf8')).split(/;\s*\n\s*\n/).map(s => s.replace(/^(--.*\n)+/, '').trim()).filter(Boolean);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
export async function rig(browser, aperti, { url = true, contesto = {}, prima = null } = {}) { // `nuovo(contesto)`: altro dispositivo (contesto browser separato) sugli stessi server
  const owner = {}, ltsSrv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { const t = (q.headers.authorization ?? '').slice(7), a = owner[t]; r.writeHead(a && /2$/.test(t) ? 200 : 401, { 'content-type': 'application/json' }); r.end(JSON.stringify(a && /2$/.test(t) ? { active: true, role: 'admin', mfa_enrolled: true, mfa_verified: true, user_id: a.uid } : {})); }); });
  await new Promise(r => ltsSrv.listen(0, '127.0.0.1', r));
  const srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'text/plain' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r));
  const origin = 'http://localhost:' + srv.address().port, mf = new Miniflare({ workers: [{ name: 'w', modules: true, scriptPath: ROOT + 'd1/worker.mjs', d1Databases: ['DB'], compatibilityDate: '2025-01-01', bindings: { D1_ATTIVO: '1', LTS_AUTH_URL: 'http://127.0.0.1:' + ltsSrv.address().port + '/s', LTS_AUTH_KEY: 'pubblica', ORIGINE_CONSENTITA: origin } }] });
  const db = await mf.getD1Database('DB'); for (const s of SCHEMA) await db.prepare(s).run(); for (const u of [UID, UID2]) await db.prepare('INSERT INTO utenti (id, nome, profili, attivo) VALUES (?, ?, ?, 1)').bind(u, 'prova', '["base"]').run();
  const dispositivo = async (contesto = {}) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block', ...contesto }), page = await ctx.newPage(); page.setDefaultTimeout(8000); const dialogo = { ok: true }; page.on('dialog', d => (dialogo.ok ? d.accept() : d.dismiss())); const errs = [], rete = { n: 0, richieste: [], offline: false, logout: false }; page.on('pageerror', e => errs.push(e.message));
    aperti.push(async () => { await ctx.close().catch(() => {}); });
    await ctx.route('https://' + HOST + '/**', async r => {
      const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); const bd = JSON.parse(q.postData() || '{}'), auth = (q.headers().authorization || '').replace('Bearer ', ''), send = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(j) });
      if (!q.url().includes('lts-phone-auth')) return send({});
      if (bd.action === 'login') { owner['fixture-token-' + bd.phone + '1'] = { uid: uidDi(bd.phone) }; return send({ access_token: 'fixture-token-' + bd.phone + '1', role: 'admin', user_id: uidDi(bd.phone), mfa_verified: false }); }
      if (bd.action === 'mfa-verify') { if (!owner[auth] || bd.code !== '123456') return send({}, 401); const t = auth.slice(0, -1) + '2'; owner[t] = { uid: owner[auth].uid }; return send({ access_token: t, role: 'admin', user_id: owner[auth].uid, mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh-' + t, expires_in: 3600 }); }
      if (bd.action === 'session') return owner[auth] ? send({ active: true, role: 'admin', user_id: owner[auth].uid, mfa_enrolled: true, mfa_verified: true }) : send({}, 401);
      if (bd.action === 'logout') { delete owner[auth]; return send({ revoked: true }); } return send({});
    });
    await ctx.route('https://pasqualemilano0-rgb.github.io/**', r => r.fulfill({ status: 404, headers: cors, body: '' }));
    await ctx.route(origin + '/', async r => { const h = readFileSync(ROOT + 'index.html', 'utf8'); await r.fulfill({ status: 200, contentType: 'text/html', body: url ? h.replace("connect-src 'self'", "connect-src 'self' http://d1.local") : h }); });
    if (url) await ctx.route('**/d1/integrazione.mjs', async r => { const t = readFileSync(ROOT + 'd1/integrazione.mjs', 'utf8'); await r.fulfill({ status: 200, contentType: 'text/javascript', body: t.replace("export const D1_URL = '';", "export const D1_URL = 'http://d1.local';") }); });
    await ctx.route('http://d1.local/**', async r => { const q = r.request(), u = new URL(q.url()); rete.n++; rete.richieste.push({ m: q.method(), p: u.pathname, body: q.postData() }); if (rete.offline) return r.abort('internetdisconnected');
      const h = { ...q.headers() }; delete h.host; const res = await mf.dispatchFetch('http://d1.local' + u.pathname + u.search, { method: q.method(), headers: h, body: q.method() === 'POST' ? q.postData() : undefined }); const hh = Object.fromEntries(res.headers.entries()); const cp = await res.text(); if (process.env.DBG) console.log('D1RESP', q.method(), u.pathname, res.status, cp.slice(0, 200)); await r.fulfill({ status: res.status, headers: hh, body: cp }); });
    await prima?.({ ctx, db, origin });
    await page.goto(origin + '/'); await page.waitForFunction(() => window.__lts?.st().ready);
    const go = async t => { await page.evaluate(t => window.__ltsGo(t), t); await page.waitForTimeout(250); }, text = () => page.evaluate(() => document.body.innerText);
    /* V6.6.1: dopo una ricarica la sessione riprende da sola; l'accesso si salta solo se è già collegato proprio l'account atteso. */
    const ripresa = ph => page.waitForFunction(() => !/verifica della sessione/.test(document.querySelector('#mode')?.textContent)).then(() => page.evaluate(u => /LTS connesso/.test(document.querySelector('#mode').textContent) && JSON.parse(sessionStorage.getItem('lts-sp-continuita-v1') || '{}').uid === u && window.__lts.ses().account === u, uidDi(ph)));
    const login = async (ph = '1') => { await go('lts'); if (await ripresa(ph)) return; await page.fill('#ph', ph); await page.fill('#pw', 'x'); await page.click('#l-login'); await page.waitForFunction(() => /Inserisci il codice/.test(document.querySelector('#lmsg')?.textContent || '')); await page.fill('#otp', '123456'); await page.click('#l-otp'); await page.waitForTimeout(500); };
    const viaggi = () => db.prepare('SELECT uid, id, eliminato FROM viaggi ORDER BY uid').all().then(r => r.results);
    const nuovoViaggio = (n, c = 'CLIENTE ' + n) => page.evaluate(async ({ n, c }) => { const { S } = window.__lts.t; S.trips.push({ id: 'V' + n, uid: '00000000-0000-4000-9000-' + String(n).padStart(12, '0'), uv: 2, cliente: c, data: '2027-03-0' + n, formato: '40' }); await window.__lts.flush(); }, { n, c });
    const attendi = async (f, ms = 9000) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout: ' + JSON.stringify(rete.richieste.slice(-4))); await page.waitForTimeout(150); } };
    return { ctx, dialogo, avvia: async () => { await page.goto(origin + '/'); await page.waitForFunction(() => window.__lts?.st().ready); }, page, db, mf, rete, go, text, login, viaggi, nuovoViaggio, attendi, errs, owner, UID, origin };
  };
  aperti.push(async () => { srv.close(); ltsSrv.close(); await mf.dispose(); });
  return { ...(await dispositivo(contesto)), nuovo: dispositivo };
}
