import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, normalizeTrip, DEFAULTS, makeEnv, planTrips, alternatives, workingDays, needDaily } from '../engine.js';
import { RULES } from '../legal.js';
import { Memory, memStore, dwellMinutes, wstats, fascia } from '../memory.js';
import { demoEnv, demoDrivers, demoTrips } from './sim/demo.js';

const L = [{ id: 'NA', porto: 'NA' }, { id: 'SA', porto: 'SA' }, { id: 'D', porto: null }, { id: 'C', porto: null }];
const env = makeEnv(L, { NA: { SA: 60, D: 30, C: 40 }, SA: { D: 50, C: 45 }, D: { C: 20 } }), cfg = { ...DEFAULTS };
const drv = { id: 'A', base: 'D', formati: ['40'], compagnie: [] };
const tr = (id, ora, extra = {}) => normalizeTrip({ id, cliente: 'X', compagnia: 'M', formato: '40', data: '2026-12-21', ora, tipo: 'sgancio', ritiro: 'D', destinazione: 'C', riconsegna: '', valore: 10, ...extra });

test('regole normative congelate e versionate', () => {
  assert.ok(RULES.version && RULES.fonti.length >= 5 && RULES.fonti.every(f => f.verificata === false));
  assert.throws(() => { 'use strict'; RULES.params.maxDrive = 999; }); assert.equal(RULES.params.maxDrive, 540);
});
test('guida estesa 10 h consentita 2 volte a settimana, non 3', () => {
  const big = makeEnv(L, { NA: { SA: 60, D: 30, C: 40 }, SA: { D: 50, C: 45 }, D: { C: 140 } });
  const mk = d => [tr('a' + d, '06:00', { data: '2026-12-' + d }), tr('b' + d, '09:30', { data: '2026-12-' + d, ritiro: 'C', destinazione: 'D' }), tr('c' + d, '13:00', { data: '2026-12-' + d }), tr('d' + d, '16:30', { data: '2026-12-' + d, ritiro: 'C', destinazione: 'D' })];
  const r1 = evaluate(drv, mk(21), big, cfg), r2 = evaluate(drv, [...mk(21), ...mk(22)], big, cfg), r3 = evaluate(drv, [...mk(21), ...mk(22), ...mk(23)], big, cfg);
  assert.ok(r1.ok, r1.reason); assert.equal(r1.legal.maxDriveDay, 560); assert.ok(r2.ok, r2.reason); assert.equal(r3.ok, false); assert.match(r3.reason, /volte a settimana/);
});
test('divieto di circolazione bloccante', () => {
  const r = evaluate(drv, [tr('1', '09:00')], env, { ...cfg, divieti: [{ data: '2026-12-21', da: '00:00', a: '24:00', descrizione: 'prova' }] });
  assert.equal(r.code, 'DIVIETO_CIRCOLAZIONE');
});
test('lavoro notturno: oltre 10 h bloccato', () => {
  const env2 = makeEnv(L, { NA: { SA: 60, D: 30, C: 40 }, SA: { D: 50, C: 45 }, D: { C: 20 } });
  const r = evaluate(drv, [tr('1', '02:00', { tipo: 'diretto', riconsegna: 'D' })], env2, { ...cfg, serviceDiretto: 700 });
  assert.equal(r.code, 'LAVORO_NOTTURNO');
});
test('autista indisponibile e blocchi manuali', () => {
  const d = [{ ...drv, indisponibile: ['2026-12-21'] }, { ...drv, id: 'B' }];
  const p = planTrips([tr('1', '09:00')], d, env, cfg); assert.equal(p.byDriver[1].trips.length, 1);
  const q = planTrips([tr('1', '09:00')], d, env, cfg, { locks: { 1: 'A' } }); assert.equal(q.unassigned[0].code, 'BLOCCO_NON_VALIDO');
  const w = planTrips([tr('1', '09:00')], [drv, { ...drv, id: 'B' }], env, cfg, { locks: { 1: 'B' } }); assert.equal(w.byDriver[1].trips.length, 1); assert.match(w.byDriver[1].ev.per[0].motivo, /bloccata/);
});
test('priorità alta vince in caso di capacità insufficiente', () => {
  const t = [tr('lo', '09:00', { priorita: 'bassa' }), tr('hi', '09:00', { priorita: 'alta' })];
  const p = planTrips(t, [drv], env, cfg); assert.equal(p.byDriver[0].trips[0].id, 'hi'); assert.equal(p.unassigned[0].id, 'lo');
});
test('alternative motivate', () => {
  const p = planTrips([tr('1', '09:00')], [drv, { ...drv, id: 'B' }, { ...drv, id: 'C' }], env, cfg);
  assert.equal(alternatives(p, '1', env).length, 2);
});
test('fabbisogno giornaliero in funzione di giorni lavorativi e già maturato', () => {
  assert.equal(needDaily({ ...cfg, targetMonth: 980, remainingDays: 28 }, {}), 35);
  assert.equal(needDaily({ ...cfg, targetMonth: 980, remainingDays: 10 }, { mtd: { earned: 630 } }), 35);
  assert.equal(needDaily({ ...cfg, targetMonth: 980, remainingDays: 10 }, { mtd: { earned: 2000 } }), 0);
  assert.equal(workingDays(2026, 12, true), 27); assert.equal(workingDays(2026, 12, false), 23);
});
test('permanenza oltre mezzanotte', () => {
  assert.equal(dwellMinutes('23:30', '01:15'), 105); assert.equal(dwellMinutes('08:00', '08:40'), 40); assert.equal(dwellMinutes('25:00', '01:00'), null); assert.equal(fascia(13 * 60), 'pomeriggio');
});
test('statistiche permanenza: mediana, P80/P90, prolungate, attendibilità', () => {
  const now = Date.now(), it = [30, 40, 50, 60, 70, 80, 90, 100, 110, 200].map(min => ({ min, ts: now }));
  const s = wstats(it, now, 90, 120);
  assert.equal(s.n, 10); assert.equal(s.min, 30); assert.equal(s.max, 200); assert.equal(s.mediana, 70); assert.equal(s.p80, 100); assert.equal(s.p90, 110); assert.equal(s.freqProlungate, 0.1); assert.equal(s.attendibilita, 'media');
});
test('memoria: nessuna stima senza dati, poi appresa; persistenza; versioni; import/export; correzione', async () => {
  const store = memStore(), m = await new Memory(store, { origini: ['reale'] }).load();
  const t = { cliente: 'Acme', destinazione: 'C', operazione: 'scarico', data: '2026-12-21', formato: '40', start: 9 * 60 };
  assert.equal(m.dwellEstimate(t), null);
  for (const [a, p] of [['08:00', '09:30'], ['09:00', '10:30'], ['08:30', '10:20']]) await m.registerDwell({ cliente: 'Acme', sito: 'C', op: 'scarico', data: '2026-12-14', arrivo: a, partenza: p, formato: '40', origine: 'reale' });
  const e = m.dwellEstimate(t); assert.equal(e.source, 'appreso'); assert.ok(e.min >= 90 && e.min <= 100); assert.equal(e.n, 3);
  await m.add({ tipo: 'permanenza', origine: 'simulazione', cliente: 'ACME', sito: 'C', op: 'scarico', giorno: 1, fascia: 'mattina', min: 500, ts: Date.now(), formato: '40' });
  assert.ok(m.dwellEstimate(t).min < 200, 'simulazione esclusa dalle stime reali');
  const m2 = await new Memory(store, { origini: ['reale'] }).load(); assert.equal(m2.obs.length, m.obs.length);
  const v = await m.snapshot('prima'); await m.registerDwell({ cliente: 'Acme', sito: 'C', op: 'scarico', data: '2026-12-15', arrivo: '08:00', partenza: '23:00', formato: '40', origine: 'reale' });
  const n = m.obs.length; await m.restore(v.id); assert.equal(m.obs.length, n - 1);
  const x = m.exportJSON(), m3 = await new Memory(memStore(), { origini: ['reale'] }).load(); assert.equal(await m3.importJSON(x), m.obs.length);
  await assert.rejects(() => m3.importJSON(x.replace('"min":90', '"min":91')), /Checksum/);
  const id = m.obs.find(o => o.tipo === 'permanenza' && o.origine === 'reale').id; const c = await m.correct(id, { partenza: '12:00' }); assert.ok(c.corretto && c.min > 0);
  await assert.rejects(() => m.add({ tipo: 'x', origine: 'reale' }), /non valida/);
});
test('la memoria non può modificare le regole normative', async () => {
  const m = await new Memory(memStore(), { origini: ['reale'] }).load(); const before = JSON.stringify(RULES);
  for (let i = 0; i < 20; i++) await m.add({ tipo: 'ritardo', origine: 'reale', causa: 'porto', porto: 'NA', minuti: 999 });
  assert.equal(JSON.stringify(RULES), before); assert.equal(DEFAULTS.maxDrive, 540);
});
test('permanenza appresa usata dal motore e dichiarata', async () => {
  const e = demoEnv(1), m = await new Memory(memStore(), { origini: ['simulazione'] }).load();
  for (let i = 0; i < 4; i++) await m.registerDwell({ cliente: 'Cliente demo 1', sito: 'C1', op: 'scarico', data: '2026-12-01', arrivo: '08:00', partenza: '11:00', formato: '40', origine: 'simulazione' });
  const env2 = makeEnv(e.locations, e.tt, { dwell: m.dwellHook() });
  const t = [{ id: 't', cliente: 'Cliente demo 1', compagnia: 'Compagnia A', formato: '40', data: '2026-12-21', ora: '09:00', tipo: 'diretto', operazione: 'scarico', ritiro: 'NA', destinazione: 'C1', riconsegna: 'NA', valore: 10 }];
  const p = planTrips(t, demoDrivers(25), env2, DEFAULTS); const per = p.byDriver.find(b => b.trips.length).ev.per[0];
  assert.equal(per.dwell, 180); assert.equal(per.dwellSrc, 'appreso'); assert.equal(p.kpi.learnedDwell, 1);
});
