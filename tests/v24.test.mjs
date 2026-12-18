import test from 'node:test';
import assert from 'node:assert/strict';
import { validateIso6346, STATI, canMove, setStato, normContainer, risk, recoveries, tsOf } from '../containers.js';
import { makeEnv, planTrips, DEFAULTS, normalizeTrip, validateTrip } from '../engine.js';
import { runStrategies, streetTurns } from '../optimizer.js';
import { Memory, memStore } from '../memory.js';
import { demoEnv, demoDrivers } from './sim/demo.js';

const TAB = { A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31, U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38 };
const VAL = c => (c <= '9' ? +c : TAB[c]);
const chk = s => { let t = 0; for (let i = 0; i < 10; i++) t += VAL(s[i]) * Math.pow(2, i); return (t % 11) % 10; };
test('ISO 6346: esempio noto e implementazione indipendente su 2000 numeri', () => {
  assert.equal(validateIso6346('CSQU3054383').ok, true); assert.equal(validateIso6346('csqu 305438-3').ok, true);
  assert.equal(validateIso6346('CSQU3054384').ok, false); assert.equal(validateIso6346('CSQX3054383').ok, false); assert.equal(validateIso6346('').ok, false);
  let s = 7; const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 2000; i++) { const b = [0, 1, 2].map(() => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(r() * 26)]).join('') + 'UJZ'[Math.floor(r() * 3)] + String(Math.floor(r() * 1e6)).padStart(6, '0'); const d = chk(b); assert.equal(validateIso6346(b + d).ok, true, b + d); assert.equal(validateIso6346(b + ((d + 1) % 10)).ok, false); }
});
const base = { numero: 'CSQU3054383', compagnia: 'MSC', formato: '40', direzione: 'import', pienoVuoto: 'pieno', stato: 'in_terminal', posizione: 'NA' };
test('container: validazioni, macchina a stati, storico', () => {
  assert.equal(normContainer(base).errori.length, 0);
  assert.ok(normContainer({ ...base, numero: 'CSQU3054384' }).errori.some(e => /controllo/.test(e)));
  assert.ok(normContainer({ ...base, streetTurn: { autorizzato: true } }).errori.some(e => /Street Turn/.test(e)));
  assert.ok(normContainer({ ...base, stato: 'sganciato_cliente' }).errori.some(e => /Sgancio/.test(e)));
  assert.equal(canMove('riconsegnato', 'in_transito'), false);
  let c = normContainer(base).rec; c = setStato(c, 'in_transito'); c = setStato(c, 'sganciato_cliente', { sganciatoPresso: 'C1', posizione: 'C1' }); c = setStato(c, 'vuoto_da_riconsegnare'); c = setStato(c, 'riconsegnato');
  assert.equal(c.storico.length, 4); assert.throws(() => setStato(c, 'presso_cliente'), /non consentita/);
  assert.ok(STATI.every(s => typeof s === 'string'));
});
test('rischio scadenze: penale solo se inserita, mai stimata', () => {
  const now = tsOf('2026-12-21', '00:00'), c = { ...base, scadenzaRiconsegna: '2026-12-21T12:00' };
  assert.equal(risk(c, now).level, 'warn'); assert.equal(risk(c, now, now + 1440 * 3).level, 'bad');
  const x = risk(c, now, now + 1440 * 3); assert.equal(x.unknown, true); assert.equal(x.expo, 0);
  const y = risk({ ...c, penaleGiornaliera: 50 }, now, tsOf('2026-12-23', '12:00')); assert.equal(y.expo, 100); assert.equal(y.unknown, false);
  assert.equal(risk({ ...c, stato: 'riconsegnato' }, now, now + 99999).level, 'ok');
});
test('recuperi: ordine per urgenza', () => {
  const now = tsOf('2026-12-21', '00:00'), a = { ...base, numero: 'A', stato: 'sganciato_cliente', sganciatoPresso: 'C1', scadenzaRiconsegna: '2026-12-30T00:00' }, b = { ...base, numero: 'B', stato: 'sganciato_cliente', sganciatoPresso: 'C2', scadenzaRiconsegna: '2026-12-21T20:00' }, c = { ...base, numero: 'C', stato: 'in_terminal' };
  assert.deepEqual(recoveries([a, b, c], now).map(x => x.c.numero), ['B', 'A']);
});
const mk = () => { const env = makeEnv([{ id: 'NA', nome: 'Napoli', tipo: 'porto', porto: 'NA' }, { id: 'X', nome: 'X', tipo: 'cliente' }, { id: 'Y', nome: 'Y', tipo: 'cliente' }, { id: 'D', nome: 'Dep', tipo: 'deposito' }], { NA: { X: 30, Y: 35, D: 5 }, X: { NA: 30, Y: 8, D: 35 }, Y: { NA: 35, X: 8, D: 40 }, D: { NA: 5, X: 35, Y: 40 } }); return { env, drivers: [{ id: 'A1', nome: 'A1', base: 'D', formati: ['40'], compagnie: [] }] }; };
const tr = (id, o) => ({ id, cliente: 'C', compagnia: 'MSC', formato: '40', data: '2026-12-22', ora: '08:00', tipo: 'diretto', operazione: 'scarico', priorita: 'normale', ritiro: 'NA', destinazione: 'X', riconsegna: 'NA', valore: 50, ...o });
test('tappa intermedia con appuntamento: rispettata o non assegnata', () => {
  const { env, drivers } = mk(), t = tr('T', { via: [{ sito: 'Y', data: '2026-12-22', ora: '10:00' }] });
  assert.deepEqual(validateTrip(normalizeTrip(t), env), []);
  const p = planTrips([t], drivers, env, DEFAULTS), x = p.byDriver.find(b => b.trips.length).ev.per[0];
  assert.equal(p.unassigned.length, 0); assert.ok(x.end > 10 * 60 + normalizeTrip(t).start - 8 * 60);
  const bad = planTrips([tr('B', { via: [{ sito: 'Y', data: '2026-12-22', ora: '08:10' }] })], drivers, env, DEFAULTS); assert.equal(bad.unassigned.length, 1);
  assert.ok(validateTrip(normalizeTrip(tr('Z', { via: [{ sito: 'Q', data: '2026-12-22', ora: '10:00' }] })), env).length);
});
const pair = (aut, extra = {}) => { const { env, drivers } = mk(); const a = tr('A', { container: 'CSQU3054383', ora: '08:00' }), b = tr('B', { container: 'MSKU0000000', destinazione: 'Y', ora: '08:50', ritiro: 'NA', operazione: 'carico', booking: 'BK1' });
  const byNum = { CSQU3054383: { ...base, direzione: 'import', condizioni: 'idoneo', pienoVuoto: 'pieno', streetTurn: aut ? { autorizzato: true, riferimento: 'RIF-1' } : undefined }, MSKU0000000: { ...base, numero: 'MSKU0000000', condizioni: 'idoneo', direzione: 'export', pienoVuoto: 'vuoto' } };
  return { env, drivers, trips: [a, b], byNum, ...extra }; };
test('Street Turn: mai senza autorizzazione esplicita, mai se la compagnia lo vieta o il viaggio è bloccato', () => {
  const s = pair(false); assert.equal(streetTurns(s.trips, s.byNum, s.env, DEFAULTS, {}).length, 0);
  const a = pair(true); assert.equal(streetTurns(a.trips, a.byNum, a.env, DEFAULTS, {}).length, 1);
  assert.equal(streetTurns(a.trips, a.byNum, a.env, DEFAULTS, { carrierAllows: () => false }).length, 0);
  assert.equal(streetTurns(a.trips, a.byNum, a.env, DEFAULTS, { locked: { A: 'A1' } }).length, 0);
  const noRef = pair(true); noRef.byNum.CSQU3054383.streetTurn.riferimento = ''; assert.equal(streetTurns(noRef.trips, noRef.byNum, noRef.env, DEFAULTS, {}).length, 0);
  const diff = pair(true); diff.trips[1].compagnia = 'MAERSK'; assert.equal(streetTurns(diff.trips, diff.byNum, diff.env, DEFAULTS, {}).length, 0);
});
test('strategie: la migliore non è peggiore della base e Street Turn solo se autorizzato', () => {
  for (const aut of [false, true]) { const s = pair(aut), R = runStrategies(s.trips, s.drivers, s.env, DEFAULTS, { now: tsOf('2026-12-21', '00:00'), byNum: s.byNum }); assert.ok(R.best.m.score <= R.base.m.score); assert.equal((R.best.plan.merges || []).length > 0 && !aut, false); assert.ok(R.why.length >= 2); }
});
test('finestra di disponibilità: il viaggio non assegnabile all’orario nominale viene collocato nella finestra', () => {
  const { env, drivers } = mk(); const ts = [tr('A', { ora: '08:00' }), tr('B', { ora: '08:00', finestra: { da: '2026-12-22T07:00', a: '2026-12-23T18:00' }, container: 'CSQU3054383' })];
  const p0 = planTrips(ts, drivers, env, DEFAULTS); assert.equal(p0.unassigned.length, 1);
  const R = runStrategies(ts, drivers, env, DEFAULTS, { now: tsOf('2026-12-21', '00:00'), byNum: { CSQU3054383: base } });
  assert.equal(R.best.plan.unassigned.length, 0);
  const b = R.best.trips.find(t => t.id === 'B'), w = [tsOf('2026-12-22', '07:00'), tsOf('2026-12-23', '18:00')], st = normalizeTrip(b).start; assert.ok(st >= w[0] && st <= w[1]);
});
test('memoria: container locali, recupero appreso, nessun dato simulato', async () => {
  const m = await new Memory(memStore(), { origini: ['reale'], vieta: ['simulazione'] }).load();
  await m.setCatalog('container', 'cid', { id: 'CSQU3054383', numero: 'CSQU3054383' }, 'reale'); assert.equal(m.catalog('container', 'cid').length, 1);
  await assert.rejects(() => m.setCatalog('container', 'cid', { id: 'X' }, 'simulazione'));
  assert.equal(m.summary().totale, 0);
  for (const g of [2, 3, 4]) await m.registerRecovery({ cliente: 'Acme', giorni: g });
  assert.equal(m.recoveryDays('acme').giorni, 3); assert.equal(m.recoveryDays('altro').giorni, null);
  await m.purge('container'); assert.equal(m.catalog('container', 'cid').length, 0);
});
