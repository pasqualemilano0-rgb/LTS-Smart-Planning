import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
import { rig, haMiniflareUI } from './ui-d1-rig.mjs';
/** V7.1: accesso diretto nell'app su PC, Android (Pixel 7) e iPhone 13 emulati. Supabase Auth e RPC sp71 simulati, dati sintetici; D1 spento, nessun Cron.
 *  ATTIVO71 sovrascritto solo nel test: in produzione resta false (nessuna richiesta). */
const req = createRequire(import.meta.url); let pw = null; try { pw = req('playwright'); } catch {}
let browser = null, skip = !pw ? 'playwright assente' : !haMiniflareUI ? 'miniflare assente' : false; if (!skip) { try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; } }
const aperti = []; after(async () => { await browser?.close(); for (const a of aperti) await a(); });
const HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname, ROOT = new URL('..', import.meta.url).pathname;
const DEV = { PC: () => ({ viewport: { width: 1366, height: 900 } }), Android: () => pw.devices['Pixel 7'], iPhone: () => ({ ...pw.devices['iPhone 13'], defaultBrowserType: undefined }) };
const UID = '00000000-0000-4000-8000-000000000071';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, apikey', 'access-control-allow-methods': 'POST, OPTIONS' };

function supabase() {
  const S = { tok: new Map(), ambiti: ['clienti', 'autisti', 'tariffe', 'storico'], gen: 1, n: 0, log: [], giu: false };
  const rows = [{ key: 'driver:' + UID, kind: 'driver', data: { id: UID, name: 'Autista Prova', status: 'active' } }, { key: 'extra:adr', kind: 'extra', data: { serviceKey: 'adr', cents: 1000 } },
    { key: 'site:manual:1', kind: 'site', data: { name: 'Cliente Prova', city: 'Nola' } }, { key: 'tariff:1', kind: 'tariff', data: { client: 'CLIENTE PROVA', city: 'NOLA', cents: 5000 } }];
  const nuovo = aal => { const t = 'tok' + ++S.n; S.tok.set(t, aal); S.tok.set('r' + t, 'ref'); return { access_token: t, refresh_token: 'r' + t, expires_in: 3600, user: { id: UID, factors: [{ id: 'f1', factor_type: 'totp', status: 'verified' }] } }; };
  const kind = { site: 'clienti', driver: 'autisti', tariff: 'tariffe', extra: 'tariffe' };
  return { S, async route(r) {
    const q = r.request(), u = new URL(q.url()); if (!u.pathname.startsWith('/auth/v1/') && !u.pathname.startsWith('/rest/v1/rpc/sp71')) return r.fallback();
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (S.giu) return r.abort('internetdisconnected');
    const b = JSON.parse(q.postData() || '{}'), t = (q.headers().authorization || '').slice(7), send = (j, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(j) });
    S.log.push(u.pathname);
    if (u.pathname === '/auth/v1/token') return b.email === 'pianifica@prova.test' && b.password === 'segreta' ? send(nuovo('aal1')) : send({}, 400);
    if (u.pathname.endsWith('/challenge')) return S.tok.has(t) ? send({ id: 'c1' }) : send({}, 401);
    if (u.pathname.endsWith('/verify')) return S.tok.has(t) && b.code === '123456' ? send(nuovo('aal2')) : send({}, 422);
    if (u.pathname === '/auth/v1/logout') { S.tok.delete(t); return send({}); }
    if (!S.tok.has(t)) return send({}, 401); if (S.tok.get(t) !== 'aal2' || !S.ambiti.length) return send({}, 403);
    const righe = b.p_version === S.gen ? [] : rows.filter(x => S.ambiti.includes(kind[x.kind]));
    return send({ version: S.gen, enabled: true, lastOk: new Date().toISOString(), lastAttempt: new Date().toISOString(), anomaly: null, rows: righe, next: null, unchanged: b.p_version === S.gen, scopes: S.ambiti,
      memory: S.ambiti.includes('storico') ? { viaggi: 42, autisti: 1, autistiInattivi: 0, viaggiInattivi: 0, giorniConDati: 5, autistaGiorni: 5, clienti: 1, localita: 1, importiMancanti: 0, senzaImporto: 0, giorniObiettivo: 0, giornateIncomplete: 0, mesiObiettivo: 0, autistaMesi: 1, mesiIncompleti: 0, minutiDedotti: 0, importoRegistrato: 1, mediaGiornoAutista: 1, dal: '2027-01-01', al: '2027-01-05', perGiornoSettimana: [1, 1, 1, 1, 1, 0, 0] } : null });
  } };
}
async function banco(contesto, attivo = true) {
  const sb = supabase(), t = await rig(browser, aperti, { url: false, contesto, prima: async ({ ctx }) => {
    if (attivo) await ctx.route('**/direct71.mjs', async r => r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(ROOT + 'direct71.mjs', 'utf8').replace('export const ATTIVO71 = false;', 'export const ATTIVO71 = true;') }));
    await ctx.route('https://' + HOST + '/**', r => sb.route(r));
  } });
  const m = () => t.page.textContent('#a71-msg'), attendi = re => t.page.waitForFunction(re => new RegExp(re).test(document.querySelector('#a71-msg')?.textContent ?? ''), re.source);
  const entra = async () => { await t.go('d1'); await t.page.fill('#a71-email', 'pianifica@prova.test'); await t.page.fill('#a71-pw', 'segreta'); await t.page.click('#a71-login button'); await attendi(/codice Authenticator/);
    await t.page.fill('#a71-code', '123456'); await t.page.click('#a71-mfa button'); await attendi(/Snapshot aggiornato/); };
  return { ...t, sb, m, attendi, entra, n: id => t.page.textContent(id).then(s => s.trim()) };
}
const T = (n, f) => test(n, { skip, timeout: 240000 }, f);

T('predefinito spento: nessuna richiesta a Supabase Auth o sp71, comandi disabilitati (PC)', async () => {
  const t = await banco(DEV.PC(), false); await t.go('d1'); assert.match(await t.text(), /Accesso diretto Smart Planning[\s\S]*Non attivo/);
  assert.equal(await t.page.locator('#a71-email').isDisabled(), true); await t.page.waitForTimeout(800); assert.deepEqual([t.sb.S.log, t.errs], [[], []]);
});

for (const [nome, dev] of Object.entries(DEV)) T(`${nome}: accesso dedicato con Authenticator senza LTS Admin; snapshot, bozza e dati locali conservati tra ricariche, offline e uscita; revoca`, async () => {
  const t = await banco(dev()); await t.entra();
  assert.deepEqual([await t.n('#a71-gen'), await t.n('#a71-n-site'), await t.n('#a71-n-driver'), await t.n('#a71-n-tariff'), await t.n('#a71-storico')], ['1', '1', '1', '1 · 1', '42']);
  assert.ok(t.rete.richieste.every(r => !/lts-phone-auth/.test(r.p)) && !t.sb.S.log.some(p => /functions\/v1/.test(p)), 'nessun accesso amministratore LTS');
  // Dati di lavoro in IndexedDB: un viaggio salvato resta dopo ricariche, offline, uscita e revoca.
  await t.nuovoViaggio(1); const viaggi = () => t.page.evaluate(() => window.__lts.t.S.trips.map(x => x.id));
  for (let i = 0; i < 3; i++) { await t.avvia(); }
  assert.deepEqual(await viaggi(), ['V1']); await t.go('d1'); assert.match(await t.text(), /sessione non attiva/); assert.equal(await t.n('#a71-storico'), '42', 'ultimo snapshot valido dopo la ricarica (token solo in memoria)');
  // Bozza in corso: intatta mentre l'accesso diretto va offline, esce o viene revocato (nessuna ricostruzione del modulo).
  const bozza = async (id, re) => { await t.go('nuovo'); await t.page.click('#tf .dir.ex'); await t.page.evaluate(() => { document.querySelector('#advf').open = true; }); await t.page.fill('#tf [name=booking]', 'BK71');
    await t.go('d1'); await t.page.click(id); await t.attendi(re); await t.go('nuovo'); await t.page.evaluate(() => { const d = document.querySelector('#advf'); if (d) d.open = true; });
    assert.equal(await t.page.inputValue('#tf [name=booking]'), 'BK71', 'bozza intatta'); await t.go('d1'); };
  // Offline: accesso impossibile, snapshot e dati restano.
  await t.go('d1'); await t.ctx.setOffline(true); t.sb.S.giu = true; await t.page.fill('#a71-email', 'pianifica@prova.test'); await t.page.fill('#a71-pw', 'segreta'); await t.page.click('#a71-login button'); await t.attendi(/Rete assente|Rete non disponibile/);
  assert.equal(await t.n('#a71-n-site'), '1'); await t.ctx.setOffline(false); t.sb.S.giu = false;
  // Uscita: sessione chiusa sul server, dati conservati; la bozza aperta non viene toccata.
  await t.entra(); await bozza('#a71-esci', /Uscito/); assert.equal(t.sb.S.log.at(-1), '/auth/v1/logout'); assert.equal(await t.n('#a71-gen'), '1');
  // Revoca del permesso: 403, snapshot non più mostrato; dati di lavoro e bozza intatti.
  await t.entra(); t.sb.S.ambiti = []; t.sb.S.gen = 2; await bozza('#a71-leggi', /Accesso revocato/);
  assert.equal(await t.page.locator('#a71-vuoto').count(), 1);
  await t.avvia(); await t.go('d1'); assert.equal(await t.page.locator('#a71-vuoto').count(), 1, 'anche dopo la ricarica'); assert.deepEqual(await viaggi(), ['V1']);
  const idb = await t.page.evaluate(() => new Promise(res => { const r = indexedDB.open('lts-sp-direct71'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').getAll(); q.onsuccess = () => res(JSON.stringify(q.result)); }; }));
  assert.doesNotMatch(idb, /tok\d|segreta|"access|refresh/, 'nessuna credenziale su disco'); assert.deepEqual(t.errs, []);
});
