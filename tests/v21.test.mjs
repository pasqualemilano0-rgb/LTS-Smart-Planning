import test from 'node:test';
import assert from 'node:assert/strict';
import { isOpen, festivi, parseIntervals, carrierProblems, easterDay } from '../terminals.js';
import { seedCarriers, search, suggest, carrierMap } from '../carriers.js';
import { makeEnv, planTrips, DEFAULTS, evaluate, normalizeTrip, validateTrip, dayIndex } from '../engine.js';
import { Memory, memStore } from '../memory.js';
const abs = (d, h, m = 0) => dayIndex(d) * 1440 + h * 60 + m;
const T = { id: 'T1', nome: 'Terminal T1', tipo: 'terminal', porto: 'NA', compagnie: ['MSC'], orari: { '*': [[360, 720], [780, 1200]], 5: [[360, 720]], 6: [] }, ultimoIngresso: { '*': 1140 }, chiusoFestivi: true, straordinarie: [{ data: '2026-12-25', intervalli: [[480, 600]] }], chiusure: [{ data: '2026-12-22', da: 600, a: 660, motivo: 'manutenzione' }, { data: '2026-12-23', motivo: 'sciopero' }], ingresso: 10, uscita: 5 };
test('orari: pausa, ultimo ingresso, sabato, domenica', () => {
  assert.equal(isOpen(T, abs('2026-12-21', 9)).ok, true);
  assert.match(isOpen(T, abs('2026-12-21', 12, 30)).why, /pausa/);
  assert.match(isOpen(T, abs('2026-12-21', 19, 30)).why, /ultimo ingresso/);
  assert.equal(isOpen(T, abs('2026-12-26', 10)).ok, false);
  assert.equal(isOpen(T, abs('2026-12-26', 13)).ok, false);
  assert.match(isOpen(T, abs('2026-12-27', 10)).why, /domenica|dom/);
});
test('festivi, Pasqua, aperture straordinarie, chiusure', () => {
  assert.equal(festivi(2027)['2027-03-29'], 'Lunedì dell’Angelo'); assert.equal(easterDay(2026), Date.UTC(2026, 3, 5) / 86400000);
  assert.match(isOpen(T, abs('2026-12-08', 9)).why, /festività/);
  assert.equal(isOpen(T, abs('2026-12-25', 9)).ok, true);
  assert.match(isOpen(T, abs('2026-12-25', 11)).why, /straordinaria/);
  assert.match(isOpen(T, abs('2026-12-22', 10, 30)).why, /chiusura intermedia/);
  assert.match(isOpen(T, abs('2026-12-23', 9)).why, /sciopero/);
  assert.equal(isOpen({ ...T, chiusoFestivi: false }, abs('2026-12-08', 9)).ok, true);
  assert.equal(isOpen({ id: 'X' }, abs('2026-12-08', 9)).noData, true);
});
test('parseIntervals valida', () => { assert.deepEqual(parseIntervals('06:00-12:00, 13:00-22:00'), [[360, 720], [780, 1320]]); assert.throws(() => parseIntervals('12:00-06:00')); });
const env = (extra = {}) => { const loc = [{ id: 'C1', nome: 'Cliente 1', tipo: 'cliente' }, T, { id: 'T2', nome: 'Terminal T2', tipo: 'terminal', porto: 'NA', compagnie: ['MAERSK'], orari: { '*': [[360, 1320]] } }];
  const tt = { T1: { C1: 20, T2: 5 }, C1: { T1: 20, T2: 20 }, T2: { C1: 20, T1: 5 } }; return makeEnv(loc, tt, extra); };
const drv = [{ id: 'A1', nome: 'A1', base: 'C1', formati: ['40'], compagnie: [] }];
const trip = (o) => ({ id: 'V1', cliente: 'X', compagnia: 'MSC', formato: '40', data: '2026-12-21', ora: '08:00', tipo: 'diretto', ritiro: 'T1', destinazione: 'C1', riconsegna: 'T1', valore: 50, ...o });
const run = (t, e = env()) => planTrips([t], drv, e, { ...DEFAULTS, portHours: {} });
test('terminal chiuso al ritiro', () => { const r = run(trip({ ora: '12:30' })); assert.equal(r.unassigned[0].code, 'PORTO_CHIUSO'); assert.match(r.unassigned[0].reason, /pausa/); });
test('ritiro durante festivo', () => { const r = run(trip({ data: '2026-12-08' })); assert.match(r.unassigned[0].reason, /festività/); });
test('apertura straordinaria consente il viaggio il 25/12', () => { const r = run(trip({ data: '2026-12-25', ora: '08:30', tipo: 'sgancio', riconsegna: '' })); assert.equal(r.unassigned.length, 0); assert.match(run(trip({ data: '2026-12-25', ora: '08:30' })).unassigned[0].reason, /straordinaria/); });
test('riconsegna incompatibile: terminal chiuso all’arrivo', () => { const r = run(trip({ ora: '10:30', riconsegna: 'T1' })); assert.match(r.unassigned[0].reason, /riconsegna.*pausa/); });
test('riconsegna oltre ultimo ingresso', () => { const r = run(trip({ ora: '17:30' })); assert.match(r.unassigned[0].reason, /riconsegna.*ultimo ingresso/); });
test('terminal non serve la compagnia', () => { const r = run(trip({ riconsegna: 'T2' })); assert.equal(r.unassigned[0].code, 'TERMINAL_INCOMPATIBILE'); assert.match(r.unassigned[0].reason, /T2|Terminal T2/); const r2 = run(trip({ compagnia: 'Maersk' })); assert.equal(r2.unassigned[0].code, 'TERMINAL_INCOMPATIBILE'); });
test('regole di ritiro/riconsegna della compagnia', () => {
  const carr = carrierMap([{ id: 'MSC', nome: 'MSC', ritiro: ['T1'], riconsegna: ['T2'], formati: ['40'] }]);
  const e = env({ carr }); assert.equal(carrierProblems(e, normalizeTrip(trip({}))).some(x => x[0] === 'COMPAGNIA_INCOMPATIBILE'), true);
  assert.equal(carrierProblems(e, normalizeTrip(trip({ formato: '20' }))).some(x => /formato/.test(x[1])), true);
});
test('tempi ingresso/uscita del terminal entrano nel servizio', () => { const r = run(trip({})); const s = r.byDriver[0].ev.seg.filter(x => x.k === 'servizio' && x.a === 'T1'); assert.equal(s[0].to - s[0].from, 15); });
test('verificatore: nessun piano valido finisce in terminal chiuso', () => { const r = run(trip({ ora: '09:00' })); assert.equal(r.unassigned.length, 0); assert.equal(isOpen(T, r.byDriver[0].ev.per[0].begin).ok, true); });
test('catalogo compagnie: ricerca, priorità, suggerimenti', () => {
  const c = seedCarriers(); assert.equal(c.length, 29); assert.ok(c.slice(0, 19).every(x => x.nome) && c.find(x => x.id === 'GRIMALDI').gruppo.includes('Finnlines'));
  assert.equal(search(c, 'mscu')[0].id, 'MSC'); assert.equal(search(c, 'hapag')[0].id, 'HAPAG'); assert.equal(search(c, 'x-pr')[0].id, 'X-PRESS');
  assert.ok(c.every(x => x.logo === null && x.verificato === null && x.porti.NA === 'non verificato'));
  c[1].porti.SA = 'verificato'; assert.equal(search(c, '')[0].id, 'MAERSK');
  const s = suggest({ ...c[0], nome: 'MSC' }, env().locations); assert.equal(s.find(x => x.id === 'T1').stato, 'compatibile'); assert.equal(s.find(x => x.id === 'T2').stato, 'incompatibile');
});
test('memoria terminal: apprendimento per fascia, convenienza e persistenza catalogo', async () => {
  const st = memStore(), m = await new Memory(st, { origini: ['simulazione'] }).load();
  for (let i = 0; i < 5; i++) await m.registerTerminal({ sito: 'T1', data: '2026-11-1' + i, arrivo: '08:00', uscita: '09:00', origine: 'simulazione', nota: i === 0 ? 'coda varco' : '' });
  for (let i = 0; i < 4; i++) await m.registerTerminal({ sito: 'T1', data: '2026-11-0' + (i + 1), arrivo: '15:00', uscita: '15:20', origine: 'simulazione' });
  assert.equal(m.termExtra('T1', 8 * 60, 15), 45); assert.equal(m.termExtra('T1', 15 * 60, 15), 5); assert.equal(m.termExtra('T1', 3 * 60, 15), null);
  const s = m.termStats('T1'); assert.equal(s.convenienti[0].fascia, 'pomeriggio'); assert.deepEqual(s.critiche, ['coda varco']);
  const r1 = run(trip({ ora: '08:00' }), env({ term: m.termHook() })), r0 = run(trip({ ora: '08:00' }));
  assert.ok(r1.byDriver[0].ev.engaged > r0.byDriver[0].ev.engaged);
  await m.setCatalog('compagnia', 'cid', { id: 'MSC', nome: 'MSC', regole: 'x' }); await m.setCatalog('compagnia', 'cid', { id: 'MSC', nome: 'MSC', regole: 'y' });
  const m2 = await new Memory(st, { origini: ['simulazione'] }).load(); assert.equal(m2.catalog('compagnia', 'cid')[0].regole, 'y'); assert.equal(m2.summary().totale, 9);
  const j = m.exportJSON(), m3 = await new Memory(memStore(), { origini: ['simulazione'] }).load(); await m3.importJSON(j); assert.equal(m3.catalog('compagnia', 'cid').length, 1);
});
import { verify } from './verify.mjs';
import { rng } from '../engine.js';
test('proprietà: 600 viaggi casuali su terminal con orari, festivi e chiusure → nessuna violazione secondo il verificatore', () => {
  const r = rng(7), pick = a => a[Math.floor(r() * a.length)];
  const T2 = { ...T, compagnie: [] }, T3 = { id: 'T3', nome: 'T3', tipo: 'deposito', porto: 'NA', orari: { '*': [[480, 1020]], 6: [] }, chiusoFestivi: true, ultimoIngresso: { '*': 990 } };
  const loc = [{ id: 'C1', nome: 'C1', tipo: 'cliente' }, { id: 'C2', nome: 'C2', tipo: 'cliente' }, T2, T3], tt = {}; for (const a of loc) { tt[a.id] = {}; for (const b of loc) if (a.id !== b.id) tt[a.id][b.id] = 15 + ((a.id.charCodeAt(0) + b.id.charCodeAt(1)) % 25); }
  const e = makeEnv(loc, tt), ds = Array.from({ length: 6 }, (_, i) => ({ id: 'D' + i, nome: 'D' + i, base: 'C1', formati: ['40'], compagnie: [] }));
  const days = ['2026-12-07', '2026-12-08', '2026-12-22', '2026-12-23', '2026-12-25', '2026-12-26', '2026-12-27'];
  const trips = Array.from({ length: 600 }, (_, i) => ({ id: 'V' + i, cliente: 'X', compagnia: 'MSC', formato: '40', data: pick(days), ora: String(Math.floor(r() * 24)).padStart(2, '0') + ':' + pick(['00', '30']), tipo: r() < 0.5 ? 'diretto' : 'sgancio', ritiro: pick(['T1', 'T3', 'C1']), destinazione: pick(['C1', 'C2', 'T3']), riconsegna: pick(['T1', 'T3', 'C2']), valore: 30 })).map(t => (t.tipo === 'sgancio' ? { ...t, riconsegna: '' } : t));
  const p = planTrips(trips, ds, e, { ...DEFAULTS, portHours: {} });
  assert.deepEqual(verify(p, trips, e), []);
  assert.ok(p.unassigned.length > 50 && p.byDriver.some(b => b.trips.length));
  assert.ok(p.unassigned.some(u => /festività/.test(u.reason)) && p.unassigned.some(u => /pausa|fuori orario/.test(u.reason)));
});
