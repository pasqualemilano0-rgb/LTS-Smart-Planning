import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, DEFAULTS } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { valutaCoppia, proposte, registraCombo, statCombo, ordinaConApprendimento, chiaveCombo, pernottoEuro } from '../multiday53.mjs';
const L = ['NA', 'T1', 'C1', 'C2', 'BASE'].map(id => ({ id, nome: id, tipo: id === 'NA' ? 'porto' : id === 'T1' ? 'deposito' : id === 'BASE' ? 'deposito' : 'cliente', porto: id === 'NA' ? 'NA' : null, orari: { '*': [[0, 1440]] } }));
const tt = { NA: { T1: 20, C1: 60, C2: 90, BASE: 100 }, T1: { C1: 55, C2: 85, BASE: 90 }, C1: { C2: 40, BASE: 150 }, C2: { BASE: 160, NA: 90 } };
const env = makeEnv(L, tt, { dwell: () => ({ min: 40, source: 'ipotesi' }) }), cfg = applyCalibration({ ...DEFAULTS });
const drv = { id: 'D1', nome: 'Rossi', base: 'BASE', targa: 'AB123CD', formati: ['20', '40', '40HC', '45'], compagnie: [] };
const imp = (o = {}) => ({ id: 'I1', compagnia: 'MSC', formato: '40', tipo: 'diretto', operazione: 'scarico', ritiro: 'NA', destinazione: 'C1', riconsegna: 'T1', data: '2027-01-12', ora: '07:00', container: 'MSCU1234567', ...o });
const exp = (o = {}) => ({ id: 'E1', compagnia: 'MSC', formato: '40', tipo: 'diretto', operazione: 'carico', ritiro: 'T1', destinazione: 'C2', riconsegna: 'NA', data: '2027-01-13', ora: '08:00', booking: 'BK1', ...o });
const cont = (o = {}) => ({ MSCU1234567: { numero: 'MSCU1234567', compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'AUT-1' }, ...o } });
const base = (o = {}) => ({ driver: drv, env, cfg, byNum: cont(), extras: { pernotto: 3500 }, ...o });
test('Street Turn solo se autorizzato; mai presunto per stessa compagnia', () => {
  const ok = valutaCoppia(imp(), exp(), base()); assert.equal(ok.streetTurn.ammesso, true); assert.ok(ok.opzioni.some(o => o.schema === 'street-turn'));
  for (const [nome, c, e] of [['non autorizzato', cont({ streetTurn: { autorizzato: false } }), exp()], ['senza riferimento', cont({ streetTurn: { autorizzato: true, riferimento: '' } }), exp()], ['compagnia diversa', cont(), exp({ compagnia: 'MAERSK' })], ['formato diverso', cont(), exp({ formato: '20' })], ['container non idoneo', cont({ condizioni: 'danneggiato' }), exp()], ['senza booking', cont(), exp({ booking: '' })], ['scaduto', cont({ scadenzaRiconsegna: '2027-01-12T00:00' }), exp()]]) {
    const r = valutaCoppia(imp(), e, base({ byNum: c })); assert.equal(r.streetTurn.ammesso, false, nome); assert.ok(!r.opzioni.some(o => o.schema === 'street-turn'), nome);
  }
});
test('Street Turn riduce chilometri e costo rispetto allo standard', () => {
  const r = valutaCoppia(imp(), exp(), base()), st = r.opzioni.filter(o => o.schema === 'street-turn' && o.fattibile), sd = r.opzioni.filter(o => o.schema === 'standard' && o.fattibile);
  assert.ok(st.length && sd.length); assert.ok(Math.min(...st.map(o => o.km)) < Math.min(...sd.map(o => o.km)));
});
test('pernotto: suggerito solo se vantaggioso e con tariffa LTS; "non stimabile" se manca', () => {
  const far = { ...drv, base: 'BASE' }, r = valutaCoppia(imp(), exp({ ora: '09:00' }), base({ driver: far }));
  const p = r.opzioni.filter(o => o.opzione === 'pernotto' && o.fattibile), rb = r.opzioni.filter(o => o.opzione === 'rientro-base' && o.fattibile);
  assert.ok(p.length, 'pernotto fattibile'); assert.equal(p[0].compensoPernotto, 35); assert.equal(pernottoEuro({}), null);
  const senza = valutaCoppia(imp(), exp({ ora: '09:00' }), base({ extras: {} })); const po = senza.opzioni.filter(o => o.opzione === 'pernotto');
  assert.ok(po.every(o => !o.fattibile && o.motivi.some(m => /non stimabile/.test(m)))); assert.notEqual(senza.scelta?.opzione, 'pernotto'); assert.equal(senza.suggerisciPernotto, false);
  assert.equal(r.confermaAmministratore, true); void rb;
});
test('pernotto con riposo insufficiente e notti oltre il limite sono rifiutati', () => {
  const r = valutaCoppia(imp(), exp({ ora: '08:00', data: '2027-01-13' }), base({ notti: 2 })); assert.ok(r.opzioni.filter(o => o.opzione === 'pernotto').every(o => !o.fattibile));
  const t = valutaCoppia(imp({ ora: '20:00' }), exp({ ora: '05:00' }), base()); assert.ok(t.opzioni.filter(o => o.opzione === 'rientro-base' || o.opzione === 'pernotto').every(o => !o.fattibile || o.riposoRidotto), 'riposo giornaliero rispettato');
});
test('stesso giorno: prosecuzione; autista indisponibile o con semirimorchio escluso dagli sganci', () => {
  const r = valutaCoppia(imp(), exp({ data: '2027-01-12', ora: '15:00' }), base()); assert.ok(r.opzioni.some(o => o.opzione === 'prosecuzione' && o.fattibile));
  const x = valutaCoppia(imp(), exp(), base({ driver: { ...drv, indisponibile: ['2027-01-13'] } })); assert.equal(x.fattibile, false); assert.match(x.motivi[0], /indisponibile/);
  const y = valutaCoppia(imp({ tipo: 'sgancio' }), exp(), base({ driver: { ...drv, semirimorchio: true } })); assert.equal(y.fattibile, false);
});
test('proposte: solo IMPORT→EXPORT stessa compagnia; senza autista assegnato non si decide', () => {
  const T = [imp(), exp(), exp({ id: 'E2', compagnia: 'MAERSK' })], P = proposte(T, { assign: { I1: 'D1', E1: 'D1', E2: 'D1' }, drivers: [drv], env, cfg, byNum: cont(), extras: { pernotto: 3500 } });
  assert.deepEqual(P.map(p => [p.b, p.streetTurn.ammesso]), [['E1', true]], 'compagnia diversa: nessun accoppiamento; continuità solo ultimo→primo viaggio del giorno dopo'); const N = proposte(T, { assign: {}, drivers: [drv], env, cfg, byNum: cont() }); assert.ok(N.every(p => !p.fattibile));
});
test('combinazioni completate: stima non misurata, idempotenza, nessun bonus empirico', () => {
  let e = null; for (const [i, r] of [10, 12, 8].entries()) e = registraCombo(e, { azienda: 'msc', tipo: 'street-turn', id: 'x' + i, risparmio: r }); assert.equal(registraCombo(e, { azienda: 'msc', tipo: 'street-turn', id: 'x0', risparmio: 99 }).es.length, 3);
  assert.deepEqual([statCombo(e).n, statCombo(e).mediana, statCombo(e).stato], [3, 10, 'stime_non_misurate']); assert.equal(statCombo(null).stato, 'mancante'); assert.equal(registraCombo(null, { azienda: 'a', tipo: 'boh', id: '1', risparmio: 1 }), null);
  const A = { a: 1, compagnia: 'MSC', fattibile: true, risparmio: 5, scelta: { schema: 'street-turn', opzione: 'prosecuzione' } }, B = { a: 2, compagnia: 'MSC', fattibile: false, risparmio: 999, scelta: null }, C = { a: 3, compagnia: 'MSC', fattibile: true, risparmio: 6, scelta: { schema: 'standard', opzione: 'rientro-base' } };
  assert.deepEqual(ordinaConApprendimento([B, C, A], [e]).map(x => x.a), [3, 1, 2]); assert.equal(chiaveCombo('msc', 'pernotto'), 'CMB:MSC|pernotto');
});
