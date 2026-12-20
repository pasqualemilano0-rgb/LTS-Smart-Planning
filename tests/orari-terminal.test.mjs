import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTerminalHours, applyTerminalHours, canFetch, nextAllowedFetch, hoursStale, POLICY } from '../orari-terminal.mjs';
import { isOpen } from '../terminals.js';
import { planTrips, makeEnv, DEFAULTS } from '../engine.js';

const doc = (t = {}) => ({ source: { url: 'https://example.invalid/orari', acquiredAt: '2026-12-19T10:00:00Z' }, terminals: [{ name: 'Terminal Prova', hours: { '*': '06:00-22:00', '5': '06:00-12:00', '6': '' }, closedOnHolidays: true, closures: [{ date: '2026-12-24', from: '12:00', reason: 'prefestiva' }], extraordinary: [{ date: '2026-12-27', hours: '08:00-12:00' }], ...t }] });
const abs = (d, hm) => Date.parse(d + 'T' + hm + ':00Z') / 60000;

test('validazione: dati mancanti o malformati respinti, nessun default inventato', () => {
  assert.equal(validateTerminalHours(doc()).ok, true);
  assert.equal(validateTerminalHours({ terminals: [] }).ok, false);
  assert.match(validateTerminalHours(doc({ hours: {} })).errors[0], /nessun orario/);
  assert.match(validateTerminalHours(doc({ hours: { '*': '25:00-30:00' } })).errors[0], /Intervallo/);
  assert.match(validateTerminalHours(doc({ closures: [{ date: '2026-02-30' }] })).errors[0], /chiusura/);
  const d = doc(); delete d.source.acquiredAt; assert.equal(validateTerminalHours(d).ok, false);
});
test('applicazione: nome corrispondente, manuale non sovrascritto, sconosciuti segnalati', () => {
  const L = [{ id: 'T', nome: 'terminal prova', tipo: 'terminal' }, { id: 'M', nome: 'Altro', tipo: 'deposito', orari: { '*': [[0, 100]] } }];
  const r = applyTerminalHours(L, { ...doc(), terminals: [...doc().terminals, { name: 'Altro', hours: { '*': '08:00-09:00' } }, { name: 'Ignoto', hours: { '*': '08:00-09:00' } }] });
  assert.deepEqual([r.applied, r.skippedManual, r.unmatched], [['terminal prova'], ['Altro'], ['Ignoto']]);
  assert.deepEqual(L[1].orari, { '*': [[0, 100]] }); assert.equal(L[0].fonteOrari, 'conateco');
  assert.equal(isOpen(L[0], abs('2026-12-22', '10:00')).ok, true);
  assert.equal(isOpen(L[0], abs('2026-12-22', '23:00')).ok, false);
  assert.equal(isOpen(L[0], abs('2026-12-24', '15:00')).ok, false, 'chiusura intermedia');
  assert.equal(isOpen(L[0], abs('2026-12-25', '10:00')).ok, false, 'Natale');
  assert.equal(isOpen(L[0], abs('2026-12-27', '10:00')).ok, true, 'apertura straordinaria');
});
test('generazione tratte: il motore esclude orari di chiusura e festività', () => {
  const L = [{ id: 'T', nome: 'Terminal Prova', tipo: 'terminal', porto: 'NA' }, { id: 'DEP', nome: 'Deposito', tipo: 'deposito' }, { id: 'C', nome: 'Cliente', tipo: 'cliente', cliente: 'Cliente' }];
  applyTerminalHours(L, doc());
  const env = makeEnv(L, { T: { C: 30, DEP: 20 }, C: { DEP: 30, T: 30 }, DEP: { T: 20, C: 30 } });
  const mk = (id, data, ora) => ({ id, cliente: 'Cliente', compagnia: 'X', formato: '40', data, ora, tipo: 'diretto', operazione: 'scarico', ritiro: 'T', destinazione: 'C', riconsegna: 'DEP', valore: 30 });
  const p = planTrips([mk('ok', '2026-12-22', '09:00'), mk('natale', '2026-12-25', '09:00'), mk('notte', '2026-12-22', '23:30')], [{ id: 'A', nome: 'A', base: 'DEP', formati: ['40'], compagnie: [] }], env, { ...DEFAULTS, portHours: { NA: null, SA: null } });
  const codes = Object.fromEntries(p.unassigned.map(u => [u.id, u.code]));
  assert.equal(codes.ok, undefined); assert.equal(codes.natale, 'PORTO_CHIUSO'); assert.equal(codes.notte, 'PORTO_CHIUSO');
});
test('limiti della fonte: 24 h tra letture, backoff, Retry-After', () => {
  const t0 = Date.parse('2026-12-19T10:00:00Z');
  assert.equal(canFetch({}, t0), true);
  assert.equal(canFetch({ lastOk: t0 }, t0 + POLICY.minIntervalMs - 1), false);
  assert.equal(canFetch({ lastOk: t0 }, t0 + POLICY.minIntervalMs), true);
  assert.equal(nextAllowedFetch({ lastFailAt: t0, failures: 3 }), t0 + 60 * 60e3);
  assert.equal(nextAllowedFetch({ failures: 30, lastFailAt: t0 }), t0 + POLICY.backoffMaxMs);
  assert.equal(canFetch({ retryAfterUntil: t0 + 5e6 }, t0 + 4e6), false);
});
test('orari scaduti o non da fonte: non verificabili', () => {
  assert.equal(hoursStale({}, '2026-12-19'), true);
  assert.equal(hoursStale({ orari: {}, fonteOrari: 'conateco', orariAcquisiti: '2026-12-10' }, '2026-12-19'), false);
  assert.equal(hoursStale({ orari: {}, fonteOrari: 'conateco', orariAcquisiti: '2026-11-10' }, '2026-12-19'), true);
});
