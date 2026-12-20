import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createClient as realCreate, checkConfig } from '../lts-client.mjs';
import { createHash } from 'node:crypto';
const createClient = (c, f, e) => realCreate(c, f, e, ['abcdefghijklmnop.supabase.co'].map(h => createHash('sha256').update(h).digest('hex')));
import { tariffIndex, tripValue, navettaCandidate, customerSites, driversFrom, history, portsInfo, normKey } from '../lts-adapter.mjs';
import { planTrips, DEFAULTS } from '../engine.js';
import { demoEnv, demoDrivers } from './sim/demo.js';

const H = 'abcdefghijklmnop.supabase.co';
export const CFG = { loginEndpoint: `https://${H}/functions/v1/lts-phone-auth`, reportEndpoint: `https://${H}/functions/v1/lts-company-report`, tariffsEndpoint: `https://${H}/functions/v1/lts-company-tariffs`, adminRecordsEndpoint: `https://${H}/functions/v1/lts-admin-records` };
const mock = (log, mfa = true) => async (url, o) => {
  const b = JSON.parse(o.body); log.push({ url, b, auth: o.headers.Authorization });
  const j = x => ({ ok: true, status: 200, json: async () => x });
  if (b.action === 'login') return j({ access_token: 't1', role: 'admin', user_id: 'u', mfa_verified: false });
  if (b.action === 'mfa-verify') return j({ access_token: 't2', role: 'admin', user_id: 'u', mfa_enrolled: true, mfa_verified: mfa, refresh_token: 'fixture-refresh', expires_in: 3600 });
  return j({ ok: 1 });
};

test('configurazione: solo https supabase.co /functions/v1/lts-*', () => {
  assert.ok(checkConfig(CFG));
  for (const bad of [{ ...CFG, loginEndpoint: 'http://' + H + '/functions/v1/lts-phone-auth' }, { ...CFG, reportEndpoint: 'https://evil.example/functions/v1/lts-company-report' }, { ...CFG, tariffsEndpoint: `https://${H}/rest/v1/lts_company_tariffs` }, { ...CFG, adminRecordsEndpoint: `https://${H}:444/functions/v1/lts-admin-records` }, { ...CFG, loginEndpoint: `https://u:p@${H}/functions/v1/lts-phone-auth` }])
    assert.throws(() => checkConfig(bad));
});
test('nessuna lettura senza admin + TOTP; nessuna scrittura possibile', async () => {
  const log = [], c = createClient(CFG, mock(log));
  await assert.rejects(() => c.tariffs(), /Accesso amministratore/);
  await c.login('+390000', 'x'); assert.equal(c.authenticated, false);
  await assert.rejects(() => c.drivers(), /Accesso amministratore/);
  await c.verifyTotp('123456'); assert.equal(c.authenticated, true);
  await c.tariffs(); await c.drivers(); await c.archive('d1'); await c.report('2026-12');
  assert.deepEqual(log.filter(l => !['login', 'mfa-verify'].includes(l.b.action)).map(l => l.b.action), ['list', 'list', 'read', 'overview']);
  assert.ok(log.at(-1).auth === 'Bearer t2');
  const src = readFileSync(new URL('../lts-client.mjs', import.meta.url), 'utf8');
  assert.ok(!/mutate|extra-save|'save'|'write'|service_role/.test(src));
});
test('MFA non confermata: nessun accesso', async () => {
  const c = createClient(CFG, mock([], false)); await c.login('1', 'x');
  await assert.rejects(() => c.verifyTotp('123456'), /non confermata/); assert.equal(c.authenticated, false);
});
test('tariffe: valore solo da importi LTS, mai inventato', () => {
  const idx = tariffIndex({ tariffs: [{ client: 'Rossi Srl', city: 'Nola', cents: 4500 }, { client: 'ROSSI SRL', city: 'Caserta', cents: 5000 }], extraRates: [{ serviceKey: 'adr', cents: 1000 }, { serviceKey: 'pernotto', cents: null }, { serviceKey: 'sabatoTrasferta', cents: 700 }] });
  assert.equal(tripValue(idx, { client: ' rossi  srl ', city: 'nola' }), 45);
  assert.equal(tripValue(idx, { client: 'Rossi Srl', city: 'Nola', secondClient: 'Rossi Srl', secondCity: 'Caserta', services: ['adr', 'sabatoTrasferta'] }), 105);
  assert.equal(tripValue(idx, { client: 'Rossi Srl', city: 'Nola', services: ['pernotto'] }), null);
  assert.equal(tripValue(idx, { client: 'Altro', city: 'Nola' }), null);
  assert.equal(navettaCandidate(idx), 7); assert.equal(normKey('  à  b '), 'À B');
});
test('minimizzazione: telefono, P.IVA, contenitori e note non entrano nel modello', () => {
  const sites = customerSites([{ customers: [{ id: '1', name: 'Rossi', city: 'Nola', address: 'Via X 1', vat: '123', phone: '333' }] }]);
  const dr = driversFrom({ drivers: [{ id: 'uuid', phone: '+39333', name: 'Mario', status: 'active' }, { id: 'u2', name: 'Off', status: 'disabled' }] });
  const hs = history({ month: '2026-12', drivers: [{ name: 'Mario', days: 4, trips: 8, totalCents: 14000, missingTariffCount: 0 }], trips: [{ container: 'ABCD1234567', adminNote: 'x' }] });
  const all = JSON.stringify([sites, dr, hs]);
  for (const f of ['123', '333', '+39', 'ABCD1234567', 'adminNote', 'vat', 'phone']) assert.ok(!all.includes(f), f);
  assert.equal(dr.length, 1); assert.deepEqual(dr[0].formati, []); assert.equal(hs.mediaGiornoAutista, 35);
});
test('porti: compagnie e depositi dai dati pubblici', () => {
  const p = portsInfo({ conateco: { rows: [{ vessel: 'A', carrier: 'MSC', external_depot: 'DEP1', opening: 'o', closing: 'c' }] }, sct: { rows: [] }, tfg: { rows: [] } });
  assert.deepEqual(p.compagnie, ['MSC']); assert.deepEqual(p.depositi, ['DEP1']);
});
test('senza percorrenze né formati il motore segnala impossibile, non inventa', () => {
  const env = demoEnv(1);
  const d = [{ id: 'L01', nome: 'x', base: 'NA', formati: [], compagnie: [] }];
  const t = [{ id: 't', cliente: 'c', compagnia: 'MSC', formato: '40', data: '2026-12-21', ora: '09:00', tipo: 'sgancio', ritiro: 'NA', destinazione: 'C1', valore: null }];
  const p = planTrips(t, d, env, DEFAULTS);
  assert.equal(p.unassigned[0].code, 'NESSUN_MEZZO_COMPATIBILE'); assert.match(p.unassigned[0].reason, /formati configurati/);
  const e2 = demoEnv(1); e2.tt = {}; const d2 = [{ ...d[0], formati: ['40'] }], p2 = planTrips(t, d2, e2, DEFAULTS);
  assert.equal(p2.unassigned[0].code, 'PERCORRENZA');
});
test('valore tariffa mancante: pianificabile ma segnalato', () => {
  const env = demoEnv(1), t = [{ id: 't', cliente: 'c', compagnia: 'MSC', formato: '40', data: '2026-12-21', ora: '09:00', tipo: 'sgancio', ritiro: 'NA', destinazione: 'C1', valore: null }];
  const p = planTrips(t, demoDrivers(25), env, DEFAULTS);
  assert.equal(p.kpi.assigned, 1); assert.equal(p.kpi.missingValue, 1); assert.equal(p.kpi.earnTotal, 0);
});
test('isolamento: nessun accesso a storage LTS né a service_role nel codice', () => {
  const dir = new URL('../', import.meta.url);
  const files = readdirSync(dir).filter(f => /\.(m?js|html)$/.test(f));
  for (const f of files) { const s = readFileSync(new URL(f, dir), 'utf8'); assert.ok(!/lts-supabase-account-session|service_role|SUPABASE_SERVICE|sb_secret/.test(s), f); }
  const ls = readFileSync(new URL('app.js', dir), 'utf8');
  assert.ok((ls.match(/localStorage\./g) || []).length === 0 && /const LEG = 'lts-smart-planning-v1'/.test(readFileSync(new URL('sessione60.mjs', dir), 'utf8')) && /localStorage\.getItem\(LEG\)/.test(readFileSync(new URL('sessione60.mjs', dir), 'utf8')) && !/localStorage\.(setItem|removeItem)/.test(readFileSync(new URL('sessione60.mjs', dir), 'utf8')) && /const save = \(\) => \{\};/.test(ls));
});
