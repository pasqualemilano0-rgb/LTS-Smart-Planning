import test from 'node:test';
import assert from 'node:assert/strict';
import { planTrips, DEFAULTS, FORMATI } from '../engine.js';
import { demoEnv, demoDrivers, demoTrips } from './sim/demo.js';
import { verify } from './verify.mjs';
import { applyCalibration } from '../calibration.js';
import { buildDriver, profilo, ripristina, vincoliSemirimorchio, completaPiano, violazioni, collegaStorico, sganciaAggancia, haSemirimorchio, splitName } from '../autisti.js';
import { plan as importPlan } from '../lts-import.mjs';

const ok = r => { assert.equal(r.error, undefined, r.error); return r.driver; };
test('validazione: quattro campi, targa univoca, nessun duplicato per nome (anche invertito)', () => {
  const D = [];
  for (const [i, e] of [[{ nome: '', cognome: 'Rossi', targa: 'AB123CD', semirimorchio: 'no' }, /nome/], [{ nome: 'Mario', cognome: '', targa: 'AB123CD', semirimorchio: 'no' }, /cognome/], [{ nome: 'Mario', cognome: 'Rossi', targa: '', semirimorchio: 'no' }, /targa/], [{ nome: 'Mario', cognome: 'Rossi', targa: '!!', semirimorchio: 'no' }, /Targa non valida/], [{ nome: 'Mario', cognome: 'Rossi', targa: 'AB123CD' }, /Sì\/No/]]) assert.match(buildDriver(D, i).error, e);
  const m = ok(buildDriver(D, { nome: ' Mario ', cognome: 'Rossi', targa: 'ab 123-cd', semirimorchio: 'si' })); D.push(m);
  assert.deepEqual([m.nome, m.targa, m.semirimorchio, m.fonte, m.formati], ['Mario Rossi', 'AB123CD', true, 'manuale', FORMATI]);
  assert.match(buildDriver(D, { nome: 'rossi', cognome: 'MARIO', targa: 'ZZ999ZZ', semirimorchio: 'no' }).error, /Esiste già/); assert.match(buildDriver(D, { nome: 'Luca', cognome: 'Bianchi', targa: 'AB123CD', semirimorchio: 'no' }).error, /Targa già assegnata a Mario Rossi/);
  const e = ok(buildDriver(D, { nome: 'Mario', cognome: 'Rossi', targa: 'XY111ZZ', semirimorchio: 'no' }, { editId: m.id })); assert.equal(e, m); assert.deepEqual([m.targa, m.semirimorchio, m.id], ['XY111ZZ', false, 'M01']);
  assert.equal(ok(buildDriver(D, { nome: 'Luca', cognome: 'Bianchi', targa: 'AA000AA', semirimorchio: 'no' }, { usedIds: ['M02', 'M03'] })).id, 'M04', 'id mai riutilizzato dopo eliminazione');
});
test('autisti LTS: nome importato non modificabile, targa facoltativa, formati e compagnie invariati', () => {
  const l = { id: 'L:abc', ref: 'abc', nome: 'Giulia Verdi', fonte: 'lts', formati: ['40'], compagnie: ['MSC'], base: null };
  const e = ok(buildDriver([l], { nome: 'ALTRO', cognome: 'NOME', targa: '', semirimorchio: 'si' }, { editId: 'L:abc' })); assert.deepEqual([e.nome, e.semirimorchio, e.formati, e.compagnie], ['Giulia Verdi', true, ['40'], ['MSC']]);
  assert.deepEqual(profilo(e), { id: 'L:abc', targa: '', semirimorchio: true, fonte: 'lts' }, 'del nome LTS non si salva nulla'); assert.deepEqual(splitName('Giulia Verdi'), { nomeP: 'Giulia', cognome: 'Verdi' });
});
test('anagrafica salvata e ripristinata senza duplicati; eliminazione persistente', () => {
  const D = []; const m = ok(buildDriver(D, { nome: 'Mario', cognome: 'Rossi', targa: 'AB123CD', semirimorchio: 'si' })); D.push(m); const cat = [profilo(m)];
  let r = ripristina([], cat); assert.deepEqual(r.map(d => [d.id, d.nome, d.targa, d.semirimorchio]), [['M01', 'Mario Rossi', 'AB123CD', true]]); r = ripristina(r, cat); assert.equal(r.length, 1, 'idempotente');
  const l = ripristina([{ id: 'L:abc', ref: 'abc', nome: 'Giulia Verdi', fonte: 'lts' }], [{ id: 'L:abc', targa: 'ZZ111ZZ', semirimorchio: true, fonte: 'lts' }]); assert.deepEqual([l[0].targa, l[0].semirimorchio, l[0].nome], ['ZZ111ZZ', true, 'Giulia Verdi']);
  assert.deepEqual(ripristina(r, [...cat, { id: 'M01', eliminato: true }]), []);
});
const cfg = () => applyCalibration({ ...DEFAULTS });
const scen = () => { const env = demoEnv(5), drivers = demoDrivers(8), trips = demoTrips(env, 3, 20, 2, '2027-01-12', { sgancio: 0.5 }); trips.push({ ...trips[0], id: 'DH1', dh: true, tipo: 'diretto' }); return { env, drivers, trips }; };
test('semirimorchio Sì: nessun sgancio/aggancio/drop&hook; No: può farli', () => {
  const { env, drivers, trips } = scen(); drivers.forEach((d, i) => { d.semirimorchio = i < 4; });
  const vin = vincoliSemirimorchio(trips, drivers, env, cfg()), p = completaPiano(planTrips(vin.trips, drivers, env, cfg(), { locks: vin.locks }), vin);
  assert.deepEqual(violazioni(p), []); assert.deepEqual(verify(p, vin.trips, env), []);
  const R = p.byDriver.flatMap(b => b.trips.filter(sganciaAggancia).map(t => [t.id, b.driver])); assert.ok(R.length > 0 && R.every(([, d]) => !haSemirimorchio(d)), 'solo autisti senza semirimorchio');
  assert.ok(p.byDriver.some(b => haSemirimorchio(b.driver) && b.trips.length), 'con semirimorchio fanno i viaggi diretti'); assert.equal(p.kpi.trips, trips.length);
});
test('tutti con semirimorchio: i viaggi di sgancio/aggancio non sono assegnabili (codice SEMIRIMORCHIO), i diretti sì', () => {
  const { env, drivers, trips } = scen(); drivers.forEach(d => { d.semirimorchio = true; });
  const vin = vincoliSemirimorchio(trips, drivers, env, cfg()), p = completaPiano(planTrips(vin.trips, drivers, env, cfg(), { locks: vin.locks }), vin), n = trips.filter(sganciaAggancia).length;
  assert.equal(p.unassigned.filter(u => u.code === 'SEMIRIMORCHIO').length, n); assert.ok(p.kpi.assigned > 0); assert.deepEqual(violazioni(p), []);
});
test('blocco amministratore su autista con semirimorchio per uno sgancio: segnalato, non applicato', () => {
  const { env, drivers, trips } = scen(); drivers[0].semirimorchio = true; const t = trips.find(sganciaAggancia), vin = vincoliSemirimorchio(trips, drivers, env, cfg(), { [t.id]: drivers[0].id });
  assert.ok(vin.esclusi.some(x => x.id === t.id && x.code === 'SEMIRIMORCHIO')); assert.ok(!(t.id in vin.locks));
});
test('storico LTS: collegamento per identificativo o nome univoco, senza duplicati; maturato mese corrente non sovrascrive l’inserimento manuale', () => {
  const H = { mese: '2027-01', drivers: [{ ref: 'r1', nome: 'Mario Rossi', giorni: 10, viaggi: 14, totale: 346.4, mediaGiorno: 34.64 }, { ref: 'r2', nome: 'Verdi Giulia', giorni: 8, viaggi: 9, totale: 300, mediaGiorno: 37.5 }, { ref: 'r3', nome: 'Anna Neri', giorni: 5, viaggi: 5, totale: 150, mediaGiorno: 30 }, { ref: 'r4', nome: 'Anna Neri', giorni: 1, viaggi: 1, totale: 20, mediaGiorno: 20 }, { ref: 'r5', nome: 'Sconosciuto X', giorni: 2, viaggi: 2, totale: 40, mediaGiorno: 20 }] };
  const S = { live: { history: H }, drivers: [{ id: 'M01', nome: 'Mario Rossi', fonte: 'manuale' }, { id: 'L:r2', ref: 'r2', nome: 'Giulia Verdi', fonte: 'lts' }, { id: 'M02', nome: 'Anna Neri', fonte: 'manuale', mtd: { earned: 55 } }] };
  const r = collegaStorico(S, '2027-01-20'); const by = Object.fromEntries(S.drivers.map(d => [d.id, d]));
  assert.equal(S.drivers.length, 3); assert.equal(by.M01.ref, 'r1'); assert.deepEqual(by.M01.mtd, { earned: 346.4, giorni: 10, fonte: 'lts' }); assert.equal(by['L:r2'].storico.mediaGiorno, 37.5);
  assert.equal(by.M02.ref, undefined, 'omonimi nello storico: nessun collegamento per nome'); assert.deepEqual(by.M02.mtd, { earned: 55 }); assert.ok(r.senzaAutista >= 1);
  const again = structuredClone(S.drivers); collegaStorico(S, '2027-01-20'); assert.deepEqual(S.drivers, again, 'idempotente');
  const old = { live: { history: { ...H, mese: '2026-12' } }, drivers: [{ id: 'M01', nome: 'Mario Rossi', fonte: 'manuale' }] }; collegaStorico(old, '2027-01-20'); assert.equal(old.drivers[0].mtd, undefined); assert.equal(old.drivers[0].storico.mese, '2026-12');
});
test('dopo il collegamento l’importazione LTS non crea un doppione', () => {
  const S = { live: { history: { mese: '2027-01', drivers: [{ ref: 'r1', nome: 'Mario Rossi', giorni: 1, viaggi: 1, totale: 20, mediaGiorno: 20 }] } }, drivers: [{ id: 'M01', nome: 'Mario Rossi', fonte: 'manuale' }], inattivi: [], locations: [], trips: [], sospesi: [] };
  collegaStorico(S, '2027-01-20'); const p = importPlan(S, { driversNew: [{ ref: 'r1', nome: 'Mario Rossi' }], driversComplete: false, activeRefs: new Set(['r1']), locationsNew: [], issues: [], idx: { fares: new Map(), extras: {} } });
  assert.equal(p.drv.add.length, 0); assert.equal(p.drv.same.length + p.drv.link.length + p.drv.update.length, 1);
});
