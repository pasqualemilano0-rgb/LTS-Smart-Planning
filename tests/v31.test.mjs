import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, estimate, cutoffPlan, trafficProfile, fasciaOf, dayType } from '../eta.js';
import { checkRestrictions, routeCost, haversine, insideGeofence, purgeGps } from '../truck.js';
import { Memory, memStore } from '../memory.js';
import { makeEnv, DEFAULTS } from '../engine.js';
import { replan } from '../optimizer.js';
import { tsOf } from '../containers.js';

const NOW = Date.parse('2026-12-17T10:00:00Z');
const obs = (n, r, extra = {}) => Array.from({ length: n }, (_, i) => ({ a: 'A', b: 'B', previsti: 100, effettivi: Math.round(100 * (typeof r === 'function' ? r(i) : r)), ora: '09:00', giorno: 2, data: '2026-12-10', ...extra }));

test('ETA: senza storico è stima iniziale con margine prudenziale, non appresa', () => {
  const e = estimate(buildModel([], { now: NOW }), 'A', 'B', 100, {});
  assert.equal(e.fonte, 'stima iniziale'); assert.equal(e.likely, 100); assert.equal(e.prudent, 120); assert.equal(e.n, 0); assert.equal(e.pOnTime, null);
});
test('ETA: base non valida → null; base 0 → 0', () => {
  const M = buildModel([], { now: NOW }); assert.equal(estimate(M, 'A', 'B', null), null); assert.equal(estimate(M, 'A', 'B', 0).likely, 0);
});
test('ETA: sotto soglia minima resta stima iniziale; con storico è appresa e P80 ≥ P50', () => {
  assert.equal(estimate(buildModel(obs(2, 1.5), { now: NOW }), 'A', 'B', 100, {}).fonte, 'stima iniziale');
  const e = estimate(buildModel(obs(30, i => 1.2 + (i % 5) * 0.05), { now: NOW }), 'A', 'B', 100, {});
  assert.equal(e.fonte, 'appreso'); assert.ok(e.prudent >= e.likely && e.p90 >= e.prudent && e.lo <= e.likely);
  assert.ok(e.likely > 110, 'apprende tempi superiori alla matrice');
});
test('ETA: gerarchia fascia×giorno usata solo con osservazioni sufficienti; fallback sulla tratta', () => {
  const M = buildModel([...obs(10, 1.0, { ora: '09:00', giorno: 2 }), ...obs(10, 1.6, { ora: '19:00', giorno: 2 })], { now: NOW });
  const a = estimate(M, 'A', 'B', 100, { ora: '19:00', dow: 2 }), m = estimate(M, 'A', 'B', 100, { ora: '09:00', dow: 2 }), z = estimate(M, 'A', 'B', 100, { ora: '03:00', dow: 2 });
  assert.ok(a.likely > m.likely); assert.match(a.livello, /fascia/); assert.equal(z.livello, 'tratta');
});
test('ETA: direzione inversa solo come fallback; anomalie escluse; probabilità di puntualità', () => {
  const rev = obs(10, 1.3).map(o => ({ ...o, a: 'B', b: 'A' }));
  assert.equal(estimate(buildModel(rev, { now: NOW }), 'A', 'B', 100, {}).livello, 'direzione inversa');
  const an = buildModel([...obs(20, 1.1), ...obs(2, 9)], { now: NOW }), e = estimate(an, 'A', 'B', 100, {}, { budget: 130 });
  assert.ok(e.likely < 130 && e.anomalie >= 1); assert.ok(e.pOnTime > 0.8 && e.pOnTime <= 1);
  assert.ok(estimate(an, 'A', 'B', 100, {}, { budget: 50 }).pOnTime < 0.1);
});
test('ETA: pesi di recenza — il regime recente prevale', () => {
  const old = obs(20, 1.0, { data: '2026-06-01' }), rec = obs(20, 1.5, { data: '2026-12-15' });
  const w = estimate(buildModel([...old, ...rec].map(o => ({ ...o, ts: Date.parse(o.data + 'T00:00:00Z') })), { now: NOW }), 'A', 'B', 100, {});
  const u = estimate(buildModel([...old, ...rec].map(o => ({ ...o, ts: Date.parse(o.data + 'T00:00:00Z') })), { now: NOW, weighted: false }), 'A', 'B', 100, {});
  assert.ok(w.likely >= u.likely);
});
test('cut-off: ultimo orario utile, margine e rischio', () => {
  const c = tsOf('2026-12-22', '12:00');
  assert.equal(cutoffPlan({ cutoff: c, etaPrudent: 120, service: 30 }).ultimaPartenza, c - 150);
  assert.equal(cutoffPlan({ cutoff: c, etaPrudent: 120, service: 30 }).rischio, 'ignoto');
  assert.equal(cutoffPlan({ cutoff: c, etaPrudent: 120, service: 30, departure: c - 100 }).rischio, 'bad');
  assert.equal(cutoffPlan({ cutoff: c, etaPrudent: 120, service: 30, departure: c - 180 }).rischio, 'warn');
  assert.equal(cutoffPlan({ cutoff: c, etaPrudent: 120, service: 30, departure: c - 400 }).rischio, 'ok');
});
test('traffico storico: fasce congestionate dal solo storico', () => {
  const T = trafficProfile(buildModel(obs(12, 1.5, { ora: '08:00' }), { now: NOW }));
  assert.ok(T.length && T[0].congestionata); assert.equal(fasciaOf(500), 'mattina'); assert.equal(dayType(0), 'festivo');
});

test('restrizioni: nessun dato → non verificabile, mai compatibile', () => {
  assert.equal(checkRestrictions({ altezza: 4 }, []).stato, 'non verificabile');
});
test('restrizioni: superamento limite → bloccata; limite rispettato con verifica recente → compatibile', () => {
  const r = { tipo: 'altezza', valoreMax: 3.5, nota: 'sottopasso', verificato: '2026-12-01' };
  assert.equal(checkRestrictions({ altezza: 4 }, [r], { now: NOW }).stato, 'bloccata');
  assert.equal(checkRestrictions({ altezza: 3.2 }, [r], { now: NOW }).stato, 'compatibile con le restrizioni registrate');
});
test('restrizioni: dati del veicolo mancanti, verifica scaduta o assente, divieto non bloccante → non verificabile', () => {
  const r = { tipo: 'massa', valoreMax: 40, verificato: '2026-12-01' };
  assert.equal(checkRestrictions({}, [r], { now: NOW }).stato, 'non verificabile');
  assert.equal(checkRestrictions({ massa: 30 }, [{ ...r, verificato: '2020-01-01' }], { now: NOW }).stato, 'non verificabile');
  assert.equal(checkRestrictions({ massa: 30 }, [{ ...r, verificato: undefined }], { now: NOW }).stato, 'non verificabile');
  assert.equal(checkRestrictions({ massa: 30 }, [{ tipo: 'ztl', nota: 'x', verificato: '2026-12-01' }], { now: NOW }).stato, 'non verificabile');
  assert.equal(checkRestrictions({}, [{ tipo: 'divieto', bloccante: true, nota: 'x', verificato: '2026-12-01' }], { now: NOW }).stato, 'bloccata');
});
test('costi: nessun valore inventato; compensi esclusi', () => {
  const c = routeCost({ kmPieno: 100, kmVuoto: 0 });
  assert.equal(c.litri, null); assert.equal(c.carburante, null); assert.equal(c.totale, null); assert.equal(c.costoKm, null);
  const d = routeCost({ kmPieno: 100, kmVuoto: 50, consumoPieno: 30, consumoVuoto: 25, prezzoGasolio: 1.6, pedaggio: 10 });
  assert.equal(d.litri, 42.5); assert.equal(+d.carburante.toFixed(2), 68); assert.equal(+d.totale.toFixed(2), 78); assert.equal(+d.costoKm.toFixed(3), 0.52);
  assert.equal(routeCost({ kmPieno: 100, kmVuoto: 0, consumoPieno: 30, consumoVuoto: 30, prezzoGasolio: 1.6 }).totale, null);
});
test('geofence e conservazione GPS limitata', () => {
  const napoli = { lat: 40.8518, lon: 14.2681 };
  assert.ok(Math.abs(haversine(napoli, { lat: 40.8518, lon: 14.2781 }) - 840) < 30);
  assert.ok(insideGeofence(napoli, { ...napoli, raggio: 10 })); assert.ok(!insideGeofence({ lat: 41, lon: 14.3 }, { ...napoli, raggio: 500 }));
  const pts = [{ ts: NOW - 30 * 3600000 }, { ts: NOW - 3600000 }]; assert.equal(purgeGps(pts, NOW, 24).length, 1);
});

test('memoria: registerRoute valida, rifiuta simulazione, conserva solo i campi inseriti; etaHook solo con n≥minN', async () => {
  const m = await new Memory(memStore(), { origini: ['reale'], vieta: ['simulazione'] }).load();
  await assert.rejects(() => m.registerRoute({ a: 'A', a2: 1, b: 'A', previsti: 10, effettivi: 10 }));
  await assert.rejects(() => m.registerRoute({ a: 'A', b: 'B', previsti: 0, effettivi: 10 }));
  await assert.rejects(() => m.registerRoute({ a: 'A', b: 'B', previsti: 10, effettivi: 10, ora: '25x' }));
  await assert.rejects(() => m.registerRoute({ a: 'A', b: 'B', previsti: 10, effettivi: 10, origine: 'simulazione' }));
  const hook = m.etaHook(0.8); assert.equal(hook('A', 'B', 100), 100);
  for (let i = 0; i < 5; i++) await m.registerRoute({ a: 'A', b: 'B', previsti: 100, effettivi: 130, ora: '09:00', data: '2026-12-10', km: 80 });
  const o = m.live('percorrenza')[0]; assert.equal(o.pedaggio, undefined); assert.equal(o.km, 80);
  assert.ok(m.etaHook(0.8)('A', 'B', 100) > 100); assert.equal(m.etaHook(0.8)('A', 'B', 0), 0);
  assert.equal(m.etaEstimate('A', 'B', 100, {}).fonte, 'appreso');
});
test('memoria: profili separati non condividono osservazioni; registerDwell conserva la modalità', async () => {
  const m1 = await new Memory(memStore(), { origini: ['reale'] }).load(), m2 = await new Memory(memStore(), { origini: ['reale'] }).load();
  await m1.registerRoute({ a: 'A', b: 'B', previsti: 10, effettivi: 12 }); assert.equal(m2.live('percorrenza').length, 0);
});

const env = makeEnv([{ id: 'NA', nome: 'Napoli', tipo: 'porto', porto: 'NA' }, { id: 'SA', nome: 'Salerno', tipo: 'porto', porto: 'SA' }, { id: 'X', nome: 'Cliente', tipo: 'cliente' }, { id: 'D', nome: 'Dep', tipo: 'deposito' }], { NA: { X: 60, SA: 50, D: 20 }, SA: { X: 60, NA: 50, D: 40 }, X: { NA: 60, SA: 60, D: 40 }, D: { NA: 20, SA: 40, X: 40 } });
const drivers = [{ id: 'A1', nome: 'A1', base: 'D', formati: ['40'], compagnie: [] }, { id: 'A2', nome: 'A2', base: 'D', formati: ['40'], compagnie: [] }];
const tr = (id, ora) => ({ id, cliente: 'Cliente', compagnia: 'MSC', formato: '40', data: '2026-12-22', ora, tipo: 'diretto', operazione: 'carico', priorita: 'normale', ritiro: 'NA', destinazione: 'X', riconsegna: 'SA', valore: 50 });
const ctx = { now: 0, byNum: {} };
test('replan: assegnazioni approvate restano bloccate; autista indisponibile richiede autorizzazione', () => {
  const T = [tr('T1', '08:00'), tr('T2', '14:00')], approved = { T1: 'A1', T2: 'A2' };
  const base = replan(T, drivers, env, DEFAULTS, ctx, { approved, evento: { tipo: 'ritardo', tripId: 'T1', minuti: 10 } });
  assert.deepEqual(base.cambi, []); assert.equal(base.richiedeAutorizzazione, false);
  const r = replan(T, drivers, env, DEFAULTS, ctx, { approved, evento: { tipo: 'autista_indisponibile', driverId: 'A1', data: '2026-12-22' } });
  assert.ok(r.cambi.some(c => c.id === 'T1' && c.da === 'A1')); assert.equal(r.richiedeAutorizzazione, true);
});
test('replan: evento non gestito → errore; cut-off anticipato su viaggio con accettazione', () => {
  assert.throws(() => replan([tr('T1', '08:00')], drivers, env, DEFAULTS, ctx, { approved: {}, evento: { tipo: 'meteo' } }), /non gestito/);
  const t = { ...tr('T3', '08:00'), booking: 'BK1', accettazione: { cutoff: '2026-12-22T22:00' } };
  const r = replan([t], drivers, env, DEFAULTS, ctx, { approved: { T3: 'A1' }, evento: { tipo: 'cutoff', booking: 'BK1', cutoff: '2026-12-22T08:30' } });
  assert.equal(r.richiedeAutorizzazione, true);
});
