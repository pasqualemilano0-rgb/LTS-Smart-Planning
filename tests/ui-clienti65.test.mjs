import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { LTS_ENDPOINTS } from '../lts-client.mjs';
/** Flusso reale Clienti → scheda in Chromium, endpoint LTS simulati e dati sintetici. */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, HOST = new URL(LTS_ENDPOINTS.loginEndpoint).hostname, U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
const M = 'https://maps.app.goo.gl/Fixture1', ADM = { role: 'admin', user_id: 'uA', mfa_enrolled: true, mfa_verified: true };
const base = () => ({ archivio: [], stato: 200, sessione: 200, tariffe: [{ id: U(1), client: 'ALFA SRL', city: 'NOLA', cents: 0, revision: 4, updatedAt: '2037-01-02T00:00:00Z' }, { id: U(2), client: 'BETA', city: 'NOLA', cents: 100, revision: 1 }, { id: U(3), client: 'BETA', city: 'NOLA', cents: 7700, revision: 2 }], clienti: [
  { name: 'ALFA SRL', city: 'NOLA', address: 'VIA UNO 1', mapsUrl: M, source: 'google_maps_link', operationalNotes: '' }, { name: 'BETA', city: 'NOLA', address: 'VIA <IMG SRC=X ONERROR=1>', mapsUrl: 'javascript:alert(1)', source: 'google_maps_link', operationalNotes: '' }, { name: 'GAMMA', city: 'NOLA', address: '', mapsUrl: '', source: 'manual', operationalNotes: '' }] });
async function rig(dev = {}) {
  const srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')), p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'text/plain' }); r.end(readFileSync(p)); });
  await new Promise(r => srv.listen(0, r)); srv.unref();
  const browser = await pw.chromium.launch({ timeout: 15000 }), ctx = await browser.newContext({ serviceWorkers: 'block', ...dev }), page = await ctx.newPage(), d = base(), log = [], errs = [], fuori = []; page.setDefaultTimeout(8000);
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (!/Service Worker registration blocked/.test(m.text())) errs.push('console: ' + m.text()); }); page.on('dialog', x => x.accept()); ctx.on('request', r => { if (!/localhost|supabase\.co|github\.io/.test(r.url())) fuori.push(r.url()); });
  await ctx.route('https://' + HOST + '/**', async r => {
    const q = r.request(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const b = JSON.parse(q.postData() || '{}'), ep = q.url().split('/').pop(), send = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(j) }); log.push(ep + ':' + b.action);
    if (b.action === 'login') return send({ ...ADM, access_token: 'fixture-aal1', mfa_verified: false }); if (b.action === 'mfa-verify') return send({ ...ADM, access_token: 'fixture-aal2', refresh_token: 'fixture-refresh', expires_in: 3600 });
    if (b.action === 'session') return send({ ...ADM, active: true }); if (b.action === 'logout') return send({ revoked: true }); if (d.sessione !== 200) return send({}, d.sessione);
    if (ep === 'lts-shared-maps') return send({ customers: d.clienti }, d.stato); if (ep === 'lts-company-tariffs') return send({ tariffs: d.tariffe, extraRates: [] });
    if (ep === 'lts-admin-records') return b.action === 'list' ? send({ drivers: [{ id: U(11), name: 'Autista Uno', status: 'active', counts: {}, revision: d.rev ?? 1 }] }) : send({ archive: { state: { customers: [...d.archivio, { name: 'Alfa s.r.l.', city: 'Nola', address: 'Via Uno, 1' }, { name: 'Alfa srl', city: 'Nola', address: 'Via Due 2' }], ...(d.viaggi ? { trips: d.viaggi } : {}) }, revision: d.rev ?? 1 } }); return send({});
  });
  await ctx.route('https://pasqualemilano0-rgb.github.io/**', r => r.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: '{}' })); await ctx.route('https://maps.app.goo.gl/**', r => r.fulfill({ status: 200, body: 'mappa' }));
  // Il service worker è bloccato in questa fixture: fornisci solo il logo locale reale
  // anche offline. Tutti gli altri errori console e le verifiche di rete restano attivi.
  // Il precache e il caricamento offline del logo sono collaudati sul pacchetto Pages reale.
  await ctx.route('http://localhost:' + srv.address().port + '/icons/lts-logo.png', r => r.fulfill({ path: join(ROOT, 'icons/lts-logo.png'), contentType: 'image/png' }));
  await page.goto('http://localhost:' + srv.address().port + '/'); await page.waitForFunction(() => window.__lts?.st().ready);
  const go = async t => { await page.evaluate(t => window.__ltsGo(t), t); await page.waitForTimeout(150); }, testo = () => page.evaluate(() => document.querySelector('#view').innerText);
  const accedi = async (atteso = /Sincronizzazione completata/) => { await go('lts'); await page.fill('#ph', '1'); await page.fill('#pw', 'x'); await page.click('#l-login'); await page.fill('#otp', '123456'); await page.click('#l-otp'); await messaggio(atteso); };
  const messaggio = re => page.waitForFunction(r => new RegExp(r).test(document.querySelector('#lmsg')?.textContent || '') && !document.querySelector('#l-sync')?.disabled, re.source);
  const scheda = async n => { await go('clitar'); const id = await page.evaluate(n => window.__lts.t.S.locations.find(l => l.cliente === n || l.indirizzo === n).id, n); await page.click(`[data-ci="${id}"]`); await page.waitForSelector('#ci-card'); return page.locator('#ci-card').innerText(); };
  const salvato = () => page.evaluate(async () => { await window.__lts.flush?.(); const out = []; for (const { name } of await indexedDB.databases()) { const db = await new Promise((r, k) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = () => k(q.error); }); for (const s of db.objectStoreNames) out.push(await new Promise(r => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); })); db.close(); } return JSON.stringify([out, { ...localStorage }, { ...sessionStorage }]); });
  return { page, ctx, d, log, errs, fuori, go, testo, accedi, scheda, salvato, messaggio, close: async () => { await browser.close(); srv.close(); } };
}
const ok = pw ? await pw.chromium.launch({ timeout: 15000 }).then(b => b.close().then(() => true), () => false) : false, skip = ok ? { timeout: 90000 } : { skip: 'Playwright/Chromium non disponibile: non eseguito' };
const DEV = { PC: {}, Android: pw?.devices['Pixel 7'], iPhone: pw?.devices['iPhone 14'] };

for (const [nome, dev] of Object.entries(DEV)) test('Clienti ' + nome + ': importazione, scheda, link solo su clic, conferma sede, offline e revoca', skip, async () => {
  const t = await rig(dev);
  try {
    t.d.tariffe = t.d.tariffe.filter(x => x.id !== U(2)); await t.accedi(); assert.equal(await t.page.locator('#l-apply').count(), 0, 'nessuna conferma richiesta'); await t.go('clitar'); assert.match(await t.page.locator('#ci-stato').innerText(), /^Ultimo aggiornamento completo: \d/); await t.page.evaluate(() => { const S = window.__lts.t.S; S.live.tariffe.meta.get('BETA|NOLA').conflitto = true; });
    assert.deepEqual([...new Set(t.log)].filter(x => x.startsWith('lts-shared')), ['lts-shared-maps:list']);
    let s = await t.scheda('VIA UNO 1'); assert.match(s, /Catalogo aziendale/); assert.match(s, /€ 0 · tariffa valida · revisione 4 del/); assert.match(s, /Nessuna misura reale registrata/); assert.match(s, /Nessun viaggio completato/); assert.doesNotMatch(s, /undefined|NaN|\bnull\b/);
    const a = t.page.locator('#ci-card a'); assert.equal(await a.getAttribute('href'), M); assert.match(await a.getAttribute('rel'), /noopener noreferrer/); assert.deepEqual(t.fuori, [], 'nessuna richiesta a Google prima del clic');
    const [p] = await Promise.all([t.ctx.waitForEvent('page'), a.click()]); await p.waitForLoadState(); assert.equal(p.url(), M); await p.close(); assert.deepEqual(t.fuori, [M]);
    s = await t.scheda('BETA'); assert.match(s, /Link ricevuto non valido/); assert.match(s, /€ 77 · tariffa in conflitto/); assert.match(s, /compenso non viene proposto/); assert.equal(await t.page.locator('#ci-card a, #ci-card img').count(), 0);
    await t.go('clitar'); assert.equal(await t.page.locator('[title="Tariffa in conflitto"]').count(), 1); assert.match(await t.testo(), /Da completare/);
    await t.go('nuovo'); const o = await t.page.locator('#tf option').allTextContents(); assert.ok(o.some(x => /ALFA SRL.* · € 0,00/.test(x))); assert.ok(o.some(x => /BETA/.test(x)) && !o.some(x => /BETA.*€/.test(x)), 'tariffa non affidabile non proposta nel viaggio'); assert.ok(!o.some(x => /Via Due 2/.test(x)), 'sede dei soli archivi non proposta');
    const due = await t.page.evaluate(() => { window.__lts.t.S.locations.push({ id: 'M9', tipo: 'cliente', nome: 'Alfa srl — Via Due', cliente: 'Alfa srl', citta: 'Nola', indirizzo: 'Via Due 2', porto: null }); return 'M9'; }); await t.go('clitar'); await t.page.click(`[data-ci="${due}"]`); assert.match(await t.page.locator('#ci-card').innerText(), /Da confermare/); assert.match(await t.page.locator('#ci-card').innerText(), /Non disponibile/);
    await t.page.click('[data-ci-si]'); await t.page.waitForFunction(() => /associata da te/.test(document.querySelector('#ci-card').innerText)); assert.equal(await t.page.locator('#ci-card a').getAttribute('href'), M);
    assert.ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nessuno scorrimento orizzontale'); assert.deepEqual(await t.page.evaluate(() => [...document.querySelectorAll('#ci-card *')].filter(e => e.getBoundingClientRect().right > innerWidth).map(e => e.outerHTML)), [], 'scheda non tagliata');
    const prima = await t.page.evaluate(() => [window.__lts.t.S.locations.length, window.__lts.mem().obs.length]);
    await t.ctx.setOffline(true); assert.match(await t.scheda('BETA'), /tariffa in conflitto/); assert.match(await t.page.locator('#ci-stato').innerText(), /Ultimo aggiornamento completo: \d.*Offline: dati da verificare/); await t.ctx.setOffline(false); assert.deepEqual(await t.page.evaluate(() => [window.__lts.t.S.locations.length, window.__lts.mem().obs.length]), prima);
    assert.doesNotMatch(await t.salvato(), /goo\.gl|ALFA SRL|7700|javascript:/, 'nulla di aziendale salvato');
    await t.go('lts'); await t.page.click('#l-out'); await t.page.waitForTimeout(400); await t.go('intel'); assert.doesNotMatch(await t.page.content(), /goo\.gl|ALFA SRL|BETA/); assert.doesNotMatch(await t.salvato(), /goo\.gl|ALFA SRL/);
    await t.accedi(); await t.go('clitar'); await t.page.click(`[data-ci="${due}"]`); assert.match(await t.page.locator('#ci-card').innerText(), /associata da te/, 'la conferma locale resta'); assert.deepEqual(t.errs, []);
  } finally { await t.close(); }
});
test('Clienti: 503 usa gli archivi dichiarandolo; 429 e 403 non lasciano dati a metà', skip, async () => {
  const t = await rig();
  try {
    t.d.stato = 503; await t.accedi(/incompleta/); assert.equal(await t.page.evaluate(() => window.__lts.t.S.live), null, 'incompleta: nulla applicato da solo'); assert.match(await t.testo(), /non disponibile: sedi dai soli archivi/); assert.match(await t.testo(), /CATALOGO_NON_DISPONIBILE/); await t.page.click('#l-apply'); await t.page.waitForFunction(() => !!window.__lts.t.S.live);
    let s = await t.scheda('Alfa srl'); assert.match(s, /Catalogo aziendale non disponibile/); assert.match(s, /Archivio autisti \(fonte secondaria\)/); assert.equal(await t.page.locator('#ci-card a').count(), 0);
    t.d.sessione = 403; await t.go('lts'); await t.page.click('#l-prev'); await t.page.waitForSelector('#l-signin'); assert.equal(await t.page.evaluate(() => window.__lts.t.S.live), null);
  } finally { await t.close(); }
  const x = await rig(); try { x.d.stato = 429; await x.accedi(/PARZIALE/); assert.equal(await x.page.locator('#l-apply').count(), 0); assert.equal(await x.page.evaluate(() => window.__lts.t.S.live), null); } finally { await x.close(); }
});
test('Clienti: tariffa in conflitto o scaduta blocca l’approvazione; backup senza dati aziendali', skip, async () => {
  const t = await rig();
  try {
    t.d.tariffe = t.d.tariffe.filter(x => x.id !== U(2)); await t.accedi(); await t.page.evaluate(() => { window.__lts.t.S.live.tariffe.meta.get('BETA|NOLA').conflitto = true; });
    const r = await t.page.evaluate(() => { const { S } = window.__lts.t, id = c => S.locations.find(l => l.cliente === c).id, p = S.locations.find(l => l.tipo === 'porto').id; S.trips.push({ id: 'T1', cliente: 'ALFA SRL', ritiro: p, destinazione: id('ALFA SRL'), riconsegna: p, data: '2037-01-05', ora: '08:00', operazione: 'scarico', tipo: 'diretto', formato: '40', valore: 0, vlts: true }, { id: 'T2', cliente: 'BETA', ritiro: p, destinazione: id('BETA'), riconsegna: p, data: '2037-01-05', ora: '09:00', operazione: 'scarico', tipo: 'diretto', formato: '40', valore: 77, vlts: true }); window.__ltsGo('turni'); return S.trips.length; }); assert.equal(r, 2);
    await t.page.evaluate(() => document.querySelector('#genbtn').click()); await t.page.waitForTimeout(500); await t.go('abbin'); await t.go('genera'); assert.match(await t.testo(), /1 viaggi con tariffa LTS in conflitto, mancante o non aggiornata/);
    await t.page.evaluate(() => { window.__lts.t.S.live.verificato = '2020-01-01T00:00:00Z'; }); await t.go('genera'); assert.match(await t.testo(), /2 viaggi con tariffa LTS/);
    assert.match(await t.scheda('BETA'), /tariffa in conflitto/); await t.go('bk'); const [dl] = await Promise.all([t.page.waitForEvent('download'), t.page.click('#wk-exp')]); const f = readFileSync(await dl.path(), 'utf8'); assert.doesNotMatch(f, /goo\.gl|ALFA SRL|BETA|javascript:/); assert.match(f, /"T1"/);
  } finally { await t.close(); }
});
test('Clienti: ogni 15 minuti inserimenti, modifiche e rimozioni; incompleta non propaga; nessuna scrittura', skip, async () => {
  const t = await rig(); try {
    t.d.tariffe = [t.d.tariffe[0]]; await t.page.clock.install(); await t.page.reload(); await t.page.waitForFunction(() => window.__lts?.st().ready); await t.accedi();
    const sedi = () => t.page.evaluate(() => window.__lts.t.S.locations.filter(l => l.tipo === 'cliente').map(l => l.cliente + (l.rimossa ? '*' : '')).sort()), giro = async re => { await t.page.evaluate(() => { document.querySelector('#lmsg').textContent = ''; }); await t.page.clock.fastForward(15 * 60000 + 1000); await t.messaggio(re); };
    await t.page.evaluate(() => { const { S } = window.__lts.t, p = S.locations.find(l => l.tipo === 'porto').id, a = S.locations.find(l => l.cliente === 'BETA').id; S.trips.push({ id: 'T1', cliente: 'BETA', ritiro: p, destinazione: a, riconsegna: p, data: '2037-01-05', ora: '08:00', operazione: 'scarico', tipo: 'diretto', formato: '40', valore: 5 }); });
    assert.deepEqual(await sedi(), ['ALFA SRL', 'BETA', 'GAMMA']); const [a, , g] = t.d.clienti, n = { ...a, name: 'NUOVO', address: 'VIA 9' };
    t.d.clienti = [{ ...a, mapsUrl: M + 'b' }, n]; t.d.stato = 503; await giro(/PARZIALE/); assert.deepEqual(await sedi(), ['ALFA SRL', 'BETA', 'GAMMA']); await t.go('clitar'); assert.match(await t.page.locator('#ci-stato').innerText(), /Ultima sincronizzazione non completa: dati da verificare/); await t.go('lts');
    t.d.stato = 200; await giro(/completata/); assert.deepEqual(await sedi(), ['ALFA SRL', 'BETA*', 'NUOVO']); assert.deepEqual(await t.page.evaluate(() => [window.__lts.t.S.trips.length, window.__lts.t.S.trips[0].valore]), [1, 5]);
    await t.scheda('VIA UNO 1'); assert.equal(await t.page.locator('#ci-card a').getAttribute('href'), M + 'b'); assert.match(await t.scheda('BETA'), /Rimossa dal catalogo aziendale/); await t.go('nuovo'); assert.ok(!(await t.page.locator('#tf option').allTextContents()).some(x => /BETA/.test(x)), 'sede rimossa non proposta');
    assert.ok(t.log.every(x => /:(login|mfa-verify|session|refresh|list|read|overview)$/.test(x)), t.log.join()); assert.deepEqual(t.errs.filter(e => !/503/.test(e)), []);
    await t.page.evaluate(() => { const { S, vw } = window.__lts.t, d = S.locations.find(l => l.cliente === 'NUOVO').id; Object.assign(S.trips[0], { cliente: 'NUOVO', destinazione: d, valore: null, tfirma: 'x', compagnia: 'MSC' }); S.live.idx.fares.set('NUOVO|NOLA', 9900); vw.edit = 'T1'; vw.date = '2037-01-05'; }); await t.go('viaggi'); await t.page.waitForSelector('[data-qe]', { state: 'attached' }); await t.page.evaluate(() => document.querySelector('[data-qe]').requestSubmit()); assert.equal(await t.page.evaluate(() => document.querySelector('[data-qerr]')?.textContent || ''), ''); assert.equal(await t.page.evaluate(() => window.__lts.t.S.trips[0].valore), null, 'la modifica non applica una tariffa più recente');
    await t.page.waitForTimeout(300); await t.page.evaluate(() => sessionStorage.clear()); await t.page.reload(); await t.page.waitForFunction(() => window.__lts?.st().ready); await t.go('clitar'); assert.match(await t.page.locator('#ci-stato').innerText(), /Ultimo aggiornamento completo: \d.*dati da verificare/, 'dopo il riavvio, senza accesso');
  } finally { await t.close(); }
});
test('Clienti: rimosso dal catalogo ma presente negli archivi — escluso da ricerca, nuovo viaggio, duplicazione e assegnazione; riavvio e riattivazione', skip, async () => {
  const t = await rig(); try {
    const X = n => ({ name: n, city: 'NOLA', address: 'VIA ' + n, mapsUrl: '', source: 'manual' }), [A, B, C] = ['ALFA', 'BETA', 'GAMMA'].map(X); t.d.archivio = [A, B, C]; t.d.clienti = [A, B, C]; t.d.tariffe = [];
    await t.page.clock.install(); await t.page.reload(); await t.page.waitForFunction(() => window.__lts?.st().ready); await t.accedi();
    const id = await t.page.evaluate(() => { const { S } = window.__lts.t, p = S.locations.find(l => l.tipo === 'porto').id, a = S.locations.find(l => l.cliente === 'ALFA').id, v = (id, d) => ({ id, cliente: d === a ? 'ALFA' : 'BETA', compagnia: 'MSC', ritiro: p, destinazione: d, riconsegna: p, data: '2037-01-05', ora: '08:00', operazione: 'scarico', tipo: 'diretto', formato: '40', valore: 5 }); S.trips.push(v('T1', a), v('T2', S.locations.find(l => l.cliente === 'BETA').id)); return a; });
    const giro = async () => { await t.go('lts'); await t.page.evaluate(() => { document.querySelector('#lmsg').textContent = ''; }); await t.page.clock.fastForward(15 * 60000 + 1000); await t.messaggio(/completata/); };
    const stato = async () => { await t.go('nuovo'); const nuovo = (await t.page.locator('#tf option').evaluateAll(o => o.map(x => x.value + x.textContent))).some(x => /ALFA/.test(x)); await t.go('viaggi'); const cerca = await t.page.evaluate(() => { const q = document.querySelector('#q'); q.value = 'ALFA'; q.oninput({ target: q }); const r = document.querySelector('#sr').textContent; q.value = ''; q.oninput({ target: q }); return /ALFA/.test(r); });
      const piano = await t.page.evaluate(() => { document.querySelector('#genbtn').click(); return window.__lts.t.S.plan.unassigned.filter(u => u.code === 'SEDE_RIMOSSA').map(u => u.id); }); await t.go('viaggi'); const n = await t.page.evaluate(() => window.__lts.t.S.trips.map(x => [x.id, x.destinazione, x.valore])); return { nuovo, cerca, piano, n }; };
    const viaggi = [['T1', id, 5], ['T2', (await stato()).n[1][1], 5]], fuori = { nuovo: false, cerca: false, piano: ['T1'], n: viaggi }, dentro = { nuovo: true, cerca: true, piano: [], n: viaggi };
    assert.deepEqual(await stato(), dentro); t.d.clienti = [B, C]; await giro(); assert.deepEqual(await stato(), fuori); await t.go('genera'); assert.match(await t.testo(), /SEDE_RIMOSSA/);
    await t.page.evaluate(() => { window.__lts.t.vw.date = '2037-01-05'; }); await t.go('viaggi'); await t.page.evaluate(() => document.querySelector('[data-act="dup"][data-id="T1"]').click()); assert.equal(await t.page.evaluate(() => window.__lts.t.S.trips.length), 2, 'duplicazione rifiutata'); assert.match(await t.testo(), /Sede rimossa dal catalogo/);
    await t.page.evaluate(() => window.__lts.flush()); await t.page.evaluate(() => sessionStorage.clear()); await t.page.reload(); await t.page.waitForFunction(() => window.__lts?.st().ready); await t.accedi(); assert.deepEqual(await stato(), fuori, 'dopo il riavvio');
    t.d.clienti = [A, B, C]; await giro(); assert.deepEqual(await stato(), dentro, 'riattivazione'); assert.deepEqual(t.errs, []);
  } finally { await t.close(); }
});
test('Integrazione V6.6: riserva dal magazzino durante la sincronizzazione clienti, due schede, riavvio, D1 spento', skip, async () => {
  const t = await rig(); try {
    const X = n => ({ name: n, city: 'NOLA', address: 'VIA ' + n, mapsUrl: '', source: 'manual' }), N = 'TSTU3000018', T = c => [{ id: U(1), client: 'ALFA', city: 'NOLA', cents: 5000, revision: 1 }, { id: U(2), client: 'MAGA', city: 'NOLA', cents: c, revision: 1 }]; t.d.clienti = ['ALFA', 'BETA', 'MAGA'].map(X); t.d.tariffe = T(9900); const { page: p } = t;
    await p.clock.install(); await p.reload(); await p.waitForFunction(() => window.__lts?.st().ready); await t.accedi();
    const n = await p.evaluate(async () => {
      const { S } = window.__lts.t, m = window.__lts.mem(), id = n => S.locations.find(l => l.cliente === n).id, NA = S.locations.find(l => l.tipo === 'porto'); NA.orari = { '*': [[0, 1440]] }; S.locations.push({ id: 'DEP', nome: 'Deposito', tipo: 'deposito', compagnie: ['MSC'], orari: { '*': [[0, 1440]] } }); S.drivers = [{ id: 'D0', nome: 'Autista', base: NA.id, formati: ['40'], compagnie: [] }];
      for (const a of S.locations) for (const z of S.locations) if (a !== z) (S.tt[a.id] ||= {})[z.id] = 30; ['ALFA', 'BETA'].forEach((c, i) => S.trips.push({ id: 'V000' + (i + 1), data: '2037-01-12', ora: '1' + i + ':00', operazione: 'carico', tipo: 'diretto', cliente: c, compagnia: 'MSC', formato: '40', booking: 'BK1', ritiro: 'DEP', destinazione: id(c), riconsegna: NA.id, valore: c === 'ALFA' ? 50 : 7, ...(c === 'ALFA' ? { vlts: true, tfirma: S.live.tariffe.meta.get('ALFA|NOLA').firma } : {}) })); S.seq = 3;
      await m.setCatalog('nave', 'cid', { id: 'BK1', booking: 'BK1', nave: 'PROVA', apertura: '2037-01-01T00:00', cutoff: '2037-01-31T18:00', stato: 'confermato' }, 'reale'); await m.setCatalog('config', 'cid', { id: 'magazzino', struttura: id('MAGA') }, 'reale'); await window.__lts.flush(); return S.trips[0].destinazione;
    });
    const card = p.locator(`[data-mzc="${N}"]`), mag = f => p.waitForFunction(([n, f]) => { const c = window.__lts.t.CONT().find(c => c.numero === n); return f === 'pren' ? c?.mag.pren : f === 'aut' ? c?.streetTurn : c?.mag.fase === f; }, [N, f]);
    const giro = async () => { await t.go('lts'); await p.evaluate(() => { document.querySelector('#lmsg').textContent = ''; }); await p.clock.fastForward(15 * 60000 + 1000); await t.messaggio(/completata|Nessuna variazione/); };
    await t.go('inv'); await p.fill('#mz-n [name=numero]', N); await p.fill('#mz-n [name=compagnia]', 'MSC'); await p.selectOption('#mz-n [name=formato]', '40'); await p.click('#mz-n .btn'); await card.waitFor(); await card.locator('.mz-d summary').click(); await card.locator('[name=m_condizioni]').selectOption('idoneo'); await card.locator('[name=m_stRif]').fill('AUT-1'); await card.locator('[name=m_riconsegnaA]').selectOption('DEP'); await card.locator('[name=m_scadenzaRiconsegna]').fill('2037-01-20T18:00'); await card.locator('[data-mzm] .btn', { hasText: 'Salva dati' }).click(); await mag('aut'); await card.locator('[data-mzv]').check(); await mag('vuoto'); assert.equal(await card.locator('[data-mzo=riserva]').count(), 2);
    t.d.clienti = ['ALFA', 'MAGA'].map(X); await giro(); await t.go('inv'); assert.equal(await card.locator('[data-mzo=riserva]').count(), 1, 'sede rimossa: ordine non proposto'); await card.locator('[data-mzo=riserva]').click(); await mag('pren'); await giro();
    const st = () => p.evaluate(() => { const { S, CONT } = window.__lts.t, v = S.trips.find(t => t.id === 'V0001') ?? S.sospesi.find(t => t.id === 'V0001'); return [S.trips.length + S.sospesi.length, v.container, v.destinazione, v.valore, !!v.tfirma, CONT()[0].mag.pren?.id, v.mag64?.ciclo === CONT()[0].mag.ciclo]; }), atteso = [2, N, n, 50, true, 'V0001', true]; assert.deepEqual(await st(), atteso);
    await p.evaluate(() => window.__lts.flush()); assert.doesNotMatch(await t.salvato(), /ALFA|MAGA|9900/); const q = await t.ctx.newPage(); q.on('pageerror', e => t.errs.push(e.message)); await q.goto(p.url()); await q.waitForFunction(() => window.__lts?.st().ready); assert.deepEqual(await q.evaluate(() => [window.__lts.t.CONT()[0].mag.pren?.id, window.__lts.t.S.sospesi.length + window.__lts.t.S.trips.length]), ['V0001', 2], 'seconda scheda'); await q.evaluate(() => window.__lts.flush()); await q.close();
    await p.evaluate(() => sessionStorage.clear()); await p.reload(); await p.waitForFunction(() => window.__lts?.st().ready); assert.deepEqual(await st(), [2, N, n, null, true, 'V0001', true], 'senza accesso: importo non conservato'); await t.accedi(); assert.deepEqual(await st(), atteso, 'dopo il nuovo accesso');
    assert.deepEqual(t.fuori, [], 'nessuna chiamata a D1 o ad altri servizi'); assert.ok(t.log.every(x => /:(login|mfa-verify|session|refresh|list|read|overview)$/.test(x)), t.log.join()); assert.deepEqual(t.errs, []);
  } finally { await t.close(); }
});

test('Memoria logistica V6.7: storico Registro in sessione, aggiornamento senza doppioni, nulla salvato, azzerata all’uscita', skip, async () => {
  const t = await rig(); try {
    t.d.tariffe = [t.d.tariffe[0]]; await t.page.clock.install(); await t.page.reload(); await t.page.waitForFunction(() => window.__lts?.st().ready);
    const v = (id, f = 3500) => ({ id, date: '2026-03-0' + id.slice(1), client: 'ALFA SRL', city: 'NOLA', services: [], fareCents: f, extraCents: {}, container: 'MEMO1234567', note: 'NOTAPRIVATA' });
    t.d.viaggi = [v('v1'), v('v2', null), { id: '', date: 'x' }];
    await t.accedi(); await t.go('lts');
    const riga = k => t.page.evaluate(k => [...document.querySelectorAll('#mem67 tr')].find(r => r.cells[0].textContent === k)?.cells[1].textContent, k);
    assert.equal(await riga('Viaggi unici validi / scartati'), '2 / 1'); assert.match(await riga('Importo registrato (snapshot)'), /35,00\s€ · 1 viaggi con importo mancante/);
    assert.match(await riga('Tempi e percorsi'), /non dedotti dal Registro/);
    t.d.viaggi = [v('v1', 4000), v('v3')]; t.d.rev = 2; await t.page.evaluate(() => { document.querySelector('#lmsg').textContent = ''; }); await t.page.clock.fastForward(15 * 60000 + 1000); await t.messaggio(/Sincronizzazione|Nessuna variazione/);
    assert.equal(await riga('Viaggi unici validi / scartati'), '2 / 0'); assert.equal(await riga('Nuovi · aggiornati · revocati'), '3 · 1 · 1');
    assert.match(await riga('Media per giornata autista (obiettivo 35 €)'), /^37,50\s€ su 2 giornate · 2 a obiettivo$/);
    t.d.viaggi = [v('v1', 4000)]; t.d.rev = 3; await t.page.evaluate(() => { document.querySelector('#lmsg').textContent = ''; }); await t.page.clock.fastForward(15 * 60000 + 1000); await t.messaggio(/Sincronizzazione|Nessuna variazione/);
    assert.equal(await riga('Viaggi unici validi / scartati'), '1 / 0'); assert.doesNotMatch(await t.page.locator('#mem67').innerText(), /Riduzioni sospette/);
    assert.doesNotMatch(JSON.stringify(await t.salvato()), /MEMO1234567|NOTAPRIVATA|v3/);
    assert.doesNotMatch(await t.page.content(), /MEMO1234567|NOTAPRIVATA/);
    await t.page.click('#l-out'); await t.page.waitForTimeout(400);
    assert.match(await t.page.locator('#mem67').innerText(), /In attesa della prima lettura completa/);
    assert.deepEqual(t.errs, []);
  } finally { await t.close(); }
});
