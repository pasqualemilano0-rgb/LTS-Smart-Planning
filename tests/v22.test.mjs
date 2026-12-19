import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { realState, blockers, applyMemory, trattaOf, key } from '../real.js';
import { Memory, memStore } from '../memory.js';
import { planTrips, makeEnv, normalizeTrip } from '../engine.js';
import { createClient as realCreate, checkConfig } from '../lts-client.mjs';
import { createHash } from 'node:crypto';
const createClient = (c, f, e) => realCreate(c, f, e, ['abcdefghijkl.supabase.co'].map(h => createHash('sha256').update(h).digest('hex')));
const DEPLOY = ['index.html', 'app.js', 'engine.js', 'real.js', 'terminals.js', 'carriers.js', 'memory.js', 'legal.js', 'sw.js', 'manifest.json', 'lts-client.mjs', 'lts-adapter.mjs', 'styles.css'];
test('nessun dato o codice dimostrativo nei file pubblicati', () => {
  for (const f of DEPLOY) { const t = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'); assert.doesNotMatch(t, /demo\.js|simulation\.js|Cliente demo|Terminal demo|Deposito demo|Compagnia [A-D]['"\s]|demoEnv|demoTrips|DEMO/, f); }
  const wf = fs.readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8'); assert.doesNotMatch(wf, /demo\.js|simulation\.js|tests/);
  assert.ok(!fs.existsSync(new URL('../demo.js', import.meta.url)) && !fs.existsSync(new URL('../simulation.js', import.meta.url)));
});
test('stato iniziale reale: vuoto, nessun orario o valore presunto', () => {
  const s = realState(); assert.deepEqual(s.trips, []); assert.deepEqual(s.drivers, []); assert.deepEqual(s.tt, {}); assert.deepEqual(s.locations.map(l => l.id), ['NA', 'SA']);
  assert.equal(s.cfg.portHours.NA, null); assert.equal(s.cfg.navettaValue, 0); assert.equal(s.cfg.svcOk, false); assert.ok(s.locations.every(l => !l.orari));
});
test('la memoria operativa rifiuta dati simulati (add, import) e li esclude', async () => {
  const m = await new Memory(memStore(), { origini: ['reale'], vieta: ['simulazione'] }).load();
  await assert.rejects(m.add({ tipo: 'permanenza', origine: 'simulazione', cliente: 'X' }), /non ammessa/);
  await m.registerTerminal({ sito: 'NA', data: '2026-12-01', arrivo: '08:00', uscita: '09:00', origine: 'reale' });
  const dirty = new Memory(memStore(), {}); await dirty.load(); await dirty.registerTerminal({ sito: 'NA', data: '2026-12-01', arrivo: '08:00', uscita: '09:00', origine: 'simulazione' });
  await assert.rejects(m.importJSON(dirty.exportJSON()), /non ammessa/);
  assert.equal(m.summary().totale, 1); assert.equal(m.contaminati(), 0);
  const old = new Memory(memStore(), { origini: ['reale'], vieta: ['simulazione'] }); old.obs = dirty.obs; assert.equal(old.contaminati(), 1); assert.equal(old.live('terminale').length, 0);
});
const withOrari = s => { s.locations.forEach(l => { l.orari = { '*': [[0, 1440]] }; }); return s; };
test('conferma bloccata quando mancano informazioni', () => {
  const s = realState(); assert.match(blockers(s)[0], /Nessuna programmazione/);
  s.locations.push({ id: 'K1', nome: 'Cliente reale', tipo: 'cliente' }); s.drivers = [{ id: 'L01', nome: 'A', base: 'NA', formati: ['40'], compagnia: [] }]; s.tt = { NA: { K1: 30 }, K1: { NA: 30 } };
  const trip = { id: 'V1', cliente: 'C', compagnia: 'MSC', formato: '40', data: '2026-12-21', ora: '09:00', tipo: 'sgancio', ritiro: 'NA', destinazione: 'K1', riconsegna: '', valore: 50 };
  s.trips = [trip]; const plan = () => planTrips(s.trips, s.drivers, makeEnv(s.locations, s.tt), s.cfg);
  s.plan = plan(); let b = blockers(s); assert.ok(b.some(x => /Orari non disponibili/.test(x)) && b.some(x => /Parametri di servizio/.test(x)));
  withOrari(s); s.cfg.svcOk = true; s.plan = plan(); assert.deepEqual(blockers(s), []);
  s.trips = [{ ...trip, valore: null }]; s.plan = plan(); assert.ok(blockers(s).some(x => /senza tariffa/.test(x)));
  s.trips = [{ ...trip, id: 'V2', destinazione: 'K1', ritiro: 'SA' }]; s.plan = plan(); assert.ok(blockers(s).some(x => /non assegnabili \(PERCORRENZA: 1\)/.test(x)));
  s.trips = [trip]; s.drivers = []; s.plan = plan(); assert.ok(blockers(s).some(x => /Nessun autista/.test(x)));
});
test('porto senza orari: nessun orario presunto, ma conferma bloccata', () => {
  const s = realState(); s.drivers = [{ id: 'L01', nome: 'A', base: 'NA', formati: ['40'], compagnie: [] }]; s.locations.push({ id: 'K1', nome: 'K', tipo: 'cliente' }); s.tt = { NA: { K1: 20 }, K1: { NA: 20 } };
  s.trips = [{ id: 'V1', cliente: 'C', compagnia: 'X', formato: '40', data: '2026-12-21', ora: '03:00', tipo: 'sgancio', ritiro: 'NA', destinazione: 'K1', valore: 10 }];
  s.plan = planTrips(s.trips, s.drivers, makeEnv(s.locations, s.tt), s.cfg); assert.equal(s.plan.unassigned.length, 0); assert.ok(blockers(s).some(x => /Porto di Napoli/.test(x)));
});
test('memoria manuale: anagrafica per nome, percorrenze e profili sopravvivono al ricaricamento', async () => {
  const st = memStore(), m = await new Memory(st, { origini: ['reale'], vieta: ['simulazione'] }).load(), s = realState();
  s.locations.push({ id: 'K7', nome: 'Cliente Rossi', tipo: 'cliente' }); s.drivers = [{ id: 'L01', nome: 'Mario Bianchi', base: 'NA', formati: [], compagnie: [] }];
  await m.setCatalog('anagrafica', 'lid', { id: 'S-T1', nome: 'Terminal Uno', tipo: 'terminal', porto: 'NA', orari: { '*': [[360, 1200]] } }, 'reale');
  await m.setCatalog('anagrafica', 'lid', { id: 'XX', nome: 'Porto di Napoli', tipo: 'porto', porto: 'NA', orari: { '*': [[0, 1440]] } }, 'reale');
  await m.setCatalog('tratta', 'tid', trattaOf(s, 'K7', 'NA', 25), 'reale'); await m.setCatalog('profilo', 'did', { id: key('Mario Bianchi'), k: key('Mario Bianchi'), formati: ['40'], compagnie: ['MSC'], base: key('Porto di Napoli') }, 'reale');
  const m2 = await new Memory(st, { origini: ['reale'], vieta: ['simulazione'] }).load();
  const s2 = realState(); s2.locations.push({ id: 'K99', nome: 'cliente  rossi', tipo: 'cliente' }); s2.drivers = [{ id: 'L05', nome: 'Mario Bianchi', base: 'NA', formati: [], compagnie: [] }]; applyMemory(s2, m2);
  assert.ok(s2.locations.find(l => l.id === 'S-T1')); assert.equal(s2.locations.find(l => l.id === 'NA').orari['*'][0][1], 1440); assert.equal(s2.tt.K99.NA, 25); assert.deepEqual(s2.drivers[0].formati, ['40']);
  await m2.setCatalog('tratta', 'tid', trattaOf(s2, 'K99', 'NA', -1), 'reale'); const s3 = realState(); s3.locations.push({ id: 'K1', nome: 'Cliente Rossi', tipo: 'cliente' }); applyMemory(s3, await new Memory(st, {}).load()); assert.equal(s3.tt.K1?.NA, undefined);
  assert.equal(m2.summary().totale, 0);
});
const mock = (over = {}) => async (url, o) => { const b = JSON.parse(o.body); const R = { login: { access_token: 't1', role: 'admin', user_id: 'u1', mfa_verified: false, ...over.login }, 'mfa-verify': { access_token: 't2', role: 'admin', user_id: 'u1', mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh', expires_in: 3600, ...over.mfa }, list: { tariffs: [], drivers: [] } }[b.action] ?? {}; return { ok: true, status: 200, json: async () => R }; };
const cfg = Object.fromEntries(['loginEndpoint:lts-phone-auth', 'reportEndpoint:lts-company-report', 'tariffsEndpoint:lts-company-tariffs', 'adminRecordsEndpoint:lts-admin-records'].map(x => x.split(':')).map(([k, f]) => [k, 'https://abcdefghijkl.supabase.co/functions/v1/' + f]));
test('autenticazione: solo amministratore con TOTP; nessun dato prima', async () => {
  const c = createClient(cfg, mock()); await assert.rejects(c.tariffs(), /Accesso amministratore/); await c.login('1', 'x'); assert.equal(c.authenticated, false); await assert.rejects(c.drivers(), /Authenticator/);
  await c.verifyTotp('123456'); assert.equal(c.authenticated, true);
  await assert.rejects(createClient(cfg, mock({ login: { role: 'driver' } })).login('1', 'x'), /amministratore/);
  const c2 = createClient(cfg, mock({ mfa: { user_id: 'altro' } })); await c2.login('1', 'x'); await assert.rejects(c2.verifyTotp('123456'), /non confermata/);
});
test('sicurezza: endpoint non consentiti, azioni di scrittura rifiutate, LTS irraggiungibile', async () => {
  assert.throws(() => checkConfig({ ...cfg, loginEndpoint: 'http://abcdefghijkl.supabase.co/functions/v1/lts-x' }), /non consentito/);
  assert.throws(() => checkConfig({ ...cfg, reportEndpoint: 'https://evil.example.com/functions/v1/lts-x' }), /non consentito/);
  const down = createClient(cfg, async () => { throw new TypeError('Failed to fetch'); }); await assert.rejects(down.login('1', 'x'), TypeError);
  const c = createClient(cfg, mock()); await c.login('1', 'x'); await c.verifyTotp('123456'); const sx = fs.readFileSync(new URL('../lts-client.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(sx, /service_role|localStorage|sessionStorage|indexedDB/);
  const app = fs.readFileSync(new URL('../app.js', import.meta.url), 'utf8'); assert.doesNotMatch(app, /service_role/); assert.doesNotMatch(app, /localStorage\.setItem|sessionStorage/);
});
