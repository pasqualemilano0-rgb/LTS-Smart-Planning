import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, planTrips, DEFAULTS, normalizeTrip, validateTrip, evaluate } from '../engine.js';
import { candidates, link, windowOfLink, changes, departureRisk } from '../vessels.js';
import { assignTrailers, checkResources, parseCsv } from '../resources.js';
import { inventory, presumed, normContainer, canMove, STATI_UI, tsOf } from '../containers.js';
import { runStrategies, rolling, alns, availAdjust } from '../optimizer.js';

const env = makeEnv([{ id: 'NA', nome: 'Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Salerno', tipo: 'porto', porto: 'SA' }, { id: 'X', nome: 'De Matteis', tipo: 'cliente' }, { id: 'D', nome: 'Dep', tipo: 'deposito' }], { NA: { X: 30, SA: 50, D: 5 }, SA: { X: 40, NA: 50, D: 50 }, X: { NA: 30, SA: 40, D: 35 }, D: { NA: 5, SA: 50, X: 35 } });
const drivers = [{ id: 'A1', nome: 'A1', base: 'D', formati: ['40'], compagnie: [] }, { id: 'A2', nome: 'A2', base: 'D', formati: ['40'], compagnie: [] }];
const tr = (id, o) => ({ id, cliente: 'De Matteis', compagnia: 'MSC', formato: '40', data: '2026-12-22', ora: '08:00', tipo: 'diretto', operazione: 'carico', priorita: 'normale', ritiro: 'NA', destinazione: 'X', riconsegna: 'SA', valore: 50, ...o });
test('accettazione carico: riconsegna oltre il cut-off o prima dell’apertura non viene pianificata', () => {
  const ok = tr('A', { accettazione: { apertura: '2026-12-22T09:00', cutoff: '2026-12-22T20:00' } });
  assert.equal(planTrips([ok], drivers, env, DEFAULTS).unassigned.length, 0);
  const late = planTrips([tr('B', { accettazione: { apertura: '2026-12-21T09:00', cutoff: '2026-12-22T09:00' } })], drivers, env, DEFAULTS); assert.equal(late.unassigned.length, 1);
  const early = planTrips([tr('C', { accettazione: { apertura: '2026-12-23T09:00', cutoff: '2026-12-23T20:00' } })], drivers, env, DEFAULTS); assert.equal(early.unassigned.length, 1);
  assert.ok(validateTrip(normalizeTrip(tr('Z', { accettazione: { apertura: '2026-12-23T09:00', cutoff: '2026-12-22T20:00' } })), env).length);
});
test('Drop & Hook: nessun tempo di scarico diretto', () => {
  const d = planTrips([tr('D', { dh: true })], drivers, env, DEFAULTS).byDriver.find(b => b.trips.length).ev.per[0], n = planTrips([tr('N')], drivers, env, DEFAULTS).byDriver.find(b => b.trips.length).ev.per[0];
  assert.equal(d.dwell, DEFAULTS.serviceSgancio); assert.equal(n.dwell, DEFAULTS.serviceDiretto); assert.ok(d.end < n.end);
});
test('navetta Napoli–Salerno conteggiata una sola volta al giorno', () => {
  const ts = [tr('N1', { ritiro: 'NA', destinazione: 'X', riconsegna: 'SA', ora: '06:00' }), tr('N2', { ritiro: 'NA', destinazione: 'X', riconsegna: 'SA', ora: '12:00' })];
  const p = planTrips(ts, [drivers[0]], env, DEFAULTS); assert.ok(p.byDriver[0].ev.navs.filter(n => n.credited).length <= 1);
});
test('nave: candidati per compagnia, nessuna associazione automatica sul booking', () => {
  const righe = { conateco: [{ nave: 'ALFA', compagnia: 'MSC', apertura: '2026-12-22 08:00', chiusura: '2026-12-23 12:00' }, { nave: 'BETA', compagnia: 'MSC', apertura: '2026-12-24 08:00', chiusura: '2026-12-25 12:00' }, { nave: 'GAMMA', compagnia: 'MAERSK', apertura: '', chiusura: '' }] };
  const now = tsOf('2026-12-22', '00:00'), c = candidates(righe, { compagnia: 'MSC' }, now, now);
  assert.equal(c.length, 2); assert.equal(link('BK1', c).stato, 'ambiguo'); assert.equal(windowOfLink(link('BK1', c)), null);
  assert.equal(link('BK1', c.slice(0, 1)).stato, 'stimato'); assert.equal(link('BK1', c, c[1]).stato, 'confermato'); assert.equal(windowOfLink(link('BK1', c, c[1])).cutoff, '2026-12-25T12:00');
  assert.equal(link('BK2', candidates(righe, { compagnia: 'ZIM' }, now)).stato, 'non disponibile');
  assert.equal(candidates(righe, { compagnia: 'MSC' }, now + 1000, now)[0].stato, 'non aggiornato');
  assert.deepEqual(changes(c[0], { ...c[0], cutoff: '2026-12-23T08:00' }).map(x => x.campo), ['cutoff']);
  assert.equal(departureRisk({ cutoff: '2026-12-23T12:00' }, now, tsOf('2026-12-24', '00:00')).level, 'bad'); assert.equal(departureRisk({}, now).level, 'ignoto');
});
test('semirimorchi: nessuna doppia assegnazione e carenza segnalata', () => {
  const ts = [tr('A', { ora: '08:00' }), tr('B', { ora: '08:00' })], p = planTrips(ts, drivers, env, DEFAULTS), of = id => normalizeTrip(ts.find(t => t.id === id));
  assert.equal(assignTrailers(p, [{ id: 'S1' }], of).unmet.length, 1); assert.equal(assignTrailers(p, [{ id: 'S1' }, { id: 'S2' }], of).unmet.length, 0);
  assert.equal(assignTrailers(p, [{ id: 'S1', guasto: true }, { id: 'S2' }], of).unmet.length, 1);
  assert.equal(checkResources(p, of).length, 0);
});
test('CSV: separatori, virgolette, colonne mancanti', () => {
  const r = parseCsv('cliente;compagnia;formato;data;ora;ritiro;destinazione\n"Rossi; srl";MSC;40;2026-12-22;08:00;NA;X\n'); assert.equal(r.missing.length, 0); assert.equal(r.rows[0].cliente, 'Rossi; srl');
  assert.deepEqual(parseCsv('cliente,compagnia\nA,B').missing.includes('formato'), true);
});
test('inventario predittivo: disponibilità presunta non confermabile, nuovi stati', () => {
  const now = tsOf('2026-12-21', '10:00'), base = { numero: 'X', compagnia: 'MSC', formato: '40', direzione: 'export', pienoVuoto: 'vuoto', posizione: 'NA' };
  const L = [{ ...base, numero: 'A', stato: 'da_ritirare', dispPrevista: '2026-12-21T09:00' }, { ...base, numero: 'B', stato: 'non_disponibile', dispPrevista: '2026-12-23T09:00' }, { ...base, numero: 'C', stato: 'da_ritirare', dispPrevista: '2026-12-21T09:00', dispConfermata: '2026-12-21T09:00' }, { ...base, numero: 'D', stato: 'pronto_aggancio' }];
  const I = inventory(L, now); assert.deepEqual(I.presunti.map(c => c.numero).sort(), ['A', 'B']); assert.equal(I.prossimi.length, 1); assert.equal(I.pronti.length, 1); assert.equal(presumed(L[2], now), false);
  assert.equal(STATI_UI.length, 15); assert.equal(canMove('pronto_aggancio', 'aggancio_programmato'), true); assert.equal(canMove('completato', 'in_viaggio'), false);
  assert.equal(normContainer({ ...base, numero: 'CSQU3054383', stato: 'da_ritirare', dispPrevista: 'xx' }).errori.length, 1);
});
test('nessun ritiro prima della disponibilità del container', () => {
  const byNum = { CSQU3054383: { numero: 'CSQU3054383', dispPrevista: '2026-12-22T12:00' } };
  const a = availAdjust([tr('A', { container: 'CSQU3054383' }), tr('B', { container: 'CSQU3054383', finestra: { da: '2026-12-22T06:00', a: '2026-12-23T20:00' } })], byNum);
  assert.equal(a.held.length, 1); assert.equal(a.held[0].id, 'A'); assert.equal(a.trips[0].ora, '12:00');
});
test('ALNS e rolling horizon: piani validi, mai peggiori del numero di non assegnati iniziale', () => {
  const ts = Array.from({ length: 12 }, (_, i) => tr('T' + i, { ora: String(6 + (i % 6) * 2).padStart(2, '0') + ':00', data: i < 6 ? '2026-12-22' : '2026-12-23' })), b = planTrips(ts, drivers, env, DEFAULTS);
  const a = alns(b, ts, drivers, env, DEFAULTS, {}, 1, 8); if (a) assert.ok(a.unassigned.length <= b.unassigned.length);
  const r = rolling(ts, drivers, env, DEFAULTS); for (const x of r.byDriver) assert.equal(x.ev.ok, true);
  const R = runStrategies(ts, drivers, env, DEFAULTS, { now: tsOf('2026-12-21', '00:00'), byNum: {} }, { seed: 3 }); assert.ok(R.risultati.length >= 10); assert.ok(R.best.m.score <= R.base.m.score);
});
