import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, dayIndex } from '../engine.js';
import { trasferte } from '../aggancio53.mjs';
import { calcolaCompensi, compensazioni, programmatiDaPiano, rotazioni } from '../compensi70.mjs';
import { proponi } from '../intelligenza70-piani.mjs';
import { streetTurns } from '../optimizer.js';
import { banco, causa, conRotazioni, esegui, pianificabili, rete } from './piani70.mjs';
import { scenario52 } from './simulate-v52.mjs';
/** V7.0 benchmark e rotazioni: solo dati sintetici. */
const G = '2027-01-11', D0 = dayIndex(G) * 1440;
const sc = { env: { loc: { X: {}, C: {}, Z: { nome: 'Z', orari: { '*': [[360, 720]] } } }, tt: { X: { C: 45 }, C: { X: 45, Z: 45 }, Z: { X: 45 } } } };
const T = (id, ora, o = {}) => ({ id, cliente: 'ALFA', data: G, ora, tipo: 'diretto', operazione: 'scarico', ritiro: 'X', destinazione: 'C', riconsegna: 'Z', valore: 35, ...o });
/** Piano minimo: `via` = partenza prevista (assoluta) verso il ritiro, base C a 45 minuti. */
const piano = V => ({ cfg: { ...DEFAULTS, tolerance: 15 }, unassigned: [], byDriver: V.map(([t, via], i) => ({ driver: { id: 'D' + i, base: 'C' }, trips: [t], ev: { earn: t.valore, navs: [], per: [{ id: t.id, begin: via + 45 }], seg: [{ trip: t.id, from: via }] } })) });
const vero = { viaggio: () => 45, sosta: () => 60, porto: () => 0 }, esiti = V => esegui(piano(V), V.map(v => v[0]), sc, vero, 'x');

test('due viaggi, uno insieme in ritardo e a terminal chiuso: 1 riuscito, 1 non riuscito contato una volta', () => {
  const o = esiti([[T('A', '08:00'), D0 + 400], [T('B', '08:00'), D0 + 700]]); assert.deepEqual([o.assegnati, o.riusciti, o.ritardoEChiuso, o.soloRitardo, o.soloChiuso, o.inRitardo, o.chiusi], [2, 1, 1, 0, 0, 1, 1]);
});
test('esiti esclusivi: riuscito, solo ritardo, solo chiuso, entrambi', () => {
  const o = esiti([[T('A', '08:00'), D0 + 400], [T('B', '07:00'), D0 + 460], [T('C', '11:00'), D0 + 580], [T('D', '08:00'), D0 + 700]]); assert.deepEqual([o.riusciti, o.soloRitardo, o.soloChiuso, o.ritardoEChiuso, o.inRitardo, o.chiusi], [1, 1, 1, 1, 2, 2]); assert.equal(o.compensi, 140);
});
test('cause di mancata assegnazione: una per richiesta', () => {
  assert.equal(causa({ code: 'CAPACITA', reason: 'nessun autista: APPUNTAMENTO×3, LIMITE_GUIDA×12' }), 'CAPACITA/LIMITE_GUIDA'); assert.equal(causa({ code: 'PORTO_CHIUSO', reason: 'x' }), 'PORTO_CHIUSO'); assert.equal(causa({ code: 'IMPOSSIBILE_DA_SOLO', reason: 'non eseguibile: riconsegna: DEP: chiuso' }), 'IMPOSSIBILE_DA_SOLO/RICONSEGNA_CHIUSA');  assert.equal(causa({ code: 'IMPOSSIBILE_DA_SOLO', reason: 'non eseguibile: destinazione: SA: chiuso' }), 'IMPOSSIBILE_DA_SOLO/RICONSEGNA_CHIUSA');
});

const S = (id, o = {}) => ({ ...T(id, '08:00'), tipo: 'sgancio', riconsegna: '', ...o }), H = (id, o = {}) => ({ ...T(id, '11:00'), recupero: true, ritiro: 'C', destinazione: 'Z', container: 'TGHU0000001', ...o });
const P = (V, chi, x = {}) => programmatiDaPiano({ cfg: { navettaValue: 10 }, byDriver: [...new Set(V.map(chi))].filter(Boolean).map(id => { const trips = V.filter(t => chi(t) === id && t.esec !== 'completato'); return { driver: { id }, trips, ev: { navs: x.navs ?? [], per: trips.map(t => ({ id: t.id, begin: D0 + 480 })) } }; }) }, V, { oggi: '2027-01-10', mese: '2027-01', registratoAl: x.al }), tot = L => L.reduce((a, p) => a + p.cents, 0);
test('una sola trasferta per rotazione dello stesso cliente, giorno e autista; altrimenti due', () => {
  const uno = () => 'D1', chi = t => t.autista, casi = [[[S('S'), H('H')], uno, 3500], [[S('S'), H('H', { cliente: ' alfa ' })], uno, 3500], [[S('S'), H('H', { cliente: 'BETA' })], uno, 7000], [[S('S'), H('H', { data: '2027-01-12' })], uno, 7000], [[S('S', { autista: 'D1' }), H('H', { autista: 'D2' })], chi, 7000], [[S('S'), H('H'), H('K')], uno, 7000], [[S('S'), S('Q'), H('H'), H('K')], uno, 7000], [[T('A', '08:00'), T('B', '12:00')], uno, 7000]];
  for (const [V, c, atteso] of casi) { assert.equal(tot(P(V, c)), atteso, JSON.stringify(V.map(t => t.id))); if (V.every(t => t.recupero || t.tipo === 'sgancio')) assert.equal(trasferte(V, Object.fromEntries(V.map(t => [t.id, c(t)]))) * 3500, atteso, 'stessa regola di aggancio53'); }
  assert.equal(tot(P([S('S'), H('H', { valore: null })], uno)), 3500, 'aggancio senza importo: non mancante'); assert.deepEqual(P([S('S', { valore: null }), H('H', { valore: null })], uno).map(p => p.cents), [null, 0]); assert.equal(tot(P([S('S'), H('H', { valore: 50 })], uno)), 5000); assert.equal(tot(P([S('S'), H('H')], uno, { navs: [{ trip: 'H', credited: true }] })), 4500, 'navetta conservata');
});
test('sgancio concluso o già registrato: l’aggancio programmato non aggiunge una seconda trasferta', () => {
  const V = [S('S', { esec: 'completato', autista: 'D1' }), H('H', { valore: 50 })], c = () => 'D1'; assert.deepEqual(P(V, c).map(p => [p.id, p.cents]).sort(), [['H', 0], ['S', 3500]]); assert.deepEqual(P(V, c, { al: { D1: G } }).map(p => [p.id, p.cents]), [['H', 0]]);
  assert.equal(rotazioni([S('S'), H('H')], () => null).size, 0, 'senza autista nessuna coppia');
});
test('compensazioni: una rotazione non viene separata', () => {
  const s = scenario52(4242), D = s.drivers.slice(0, 4), drop = s.trips.find(t => t.tipo === 'sgancio' && t.data === G), hook = { ...drop, id: 'R1', recupero: true, tipo: 'diretto', ritiro: drop.destinazione, destinazione: 'DEP', riconsegna: 'DEP', operazione: 'scarico', ora: '14:00', container: 'TGHU0000001' }, env = s.env, cfg = { ...DEFAULTS, targetDay: 35, targetMonth: 980 };
  const vuoto = { cfg, unassigned: [], byDriver: D.map(d => ({ driver: d, trips: [], ev: { ok: true, per: [], navs: [], seg: [], empty: 0, earn: 0 } })) }, dati = calcolaCompensi({ autisti: D, archivi: new Map(D.map(d => [d.id, { trips: [] }])), cfg, oggi: '2027-01-10' }), f = V => compensazioni(dati, { piano: vuoto, viaggi: V, env, adesso: 0 }).flatMap(p => [p.proposta, ...p.alternative].map(x => x.viaggio));
  assert.ok(f([drop]).includes(drop.id), 'da solo è proponibile'); assert.deepEqual(f([drop, hook]), []);
});

const R = await rete(3);
test('numero da agganciare: solo quello comunicato dal cliente, mai scelto o sostituito; compenso unico nella proposta', () => {
  const D = scenario52(3100), base = D.trips.filter(t => t.data === G), trips = conRotazioni(base, R.sc, 3100), hook = trips.filter(t => t.recupero); assert.ok(hook.length > 2); delete hook[0].container; hook[1].container = 'TGHU7654321'; hook[1].booking = 'BK1'; hook[1].operazione = 'carico'; hook[1].destinazione = hook[1].riconsegna = 'NA';
  // container importati riutilizzabili e presenti dal cliente: nessuno deve comparire sull'aggancio
  const byNum = { ALTR0000001: { numero: 'ALTR0000001', stato: 'sganciato_cliente', sganciatoPresso: hook[0].ritiro, prontoConfermato: true, compagnia: hook[0].compagnia, formato: hook[0].formato }, TGHU7654321: { numero: 'TGHU7654321', direzione: 'export', pienoVuoto: 'vuoto', compagnia: hook[1].compagnia, formato: hook[1].formato } };
  const presa = { ...base.find(t => t.tipo === 'diretto' && t.operazione === 'scarico'), id: 'IMP', ora: '07:00', compagnia: hook[1].compagnia, formato: hook[1].formato, container: 'IMPU0000001' }; byNum.IMPU0000001 = { numero: 'IMPU0000001', direzione: 'import', compagnia: presa.compagnia, formato: presa.formato, condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'R' } }; trips.push(presa);
  const snap = JSON.stringify(trips), x = proponi(R.IA, { trips, drivers: D.drivers, env: D.env, cfg: { ...DEFAULTS }, ctx: { now: 0, byNum }, quando: D0, viaggi: trips.map(t => t.id) }); assert.equal(JSON.stringify(trips), snap);
  for (const p of [x.piano, x.attuale]) for (const b of p.byDriver) for (const t of b.trips) { assert.ok(!t.merged?.some(id => hook.some(h => h.id === id)), 'aggancio mai fuso con un altro container'); const o = trips.find(y => y.id === t.id); if (o?.recupero) assert.deepEqual([t.container, t.booking], [o.container, o.booking]); }
  const v = id => x.viaggi.find(y => y.id === id); assert.equal(v(hook[0].id).numeroAggancio, 'da comunicare dal cliente'); assert.equal(v(hook[1].id).numeroAggancio, 'comunicato dal cliente'); assert.equal(v(base[0].id).numeroAggancio, null); assert.ok(!JSON.stringify(x.viaggi).includes('ALTR0000001'));
  const c = x.viaggi.filter(y => y.scelta?.rotazione); assert.ok(c.length >= 2 && c.length % 2 === 0); for (const y of c) { const z = v(y.scelta.rotazione); assert.equal(z.scelta.rotazione, y.id); assert.equal(z.scelta.autista, y.scelta.autista); assert.equal(Math.min(y.scelta.compenso, z.scelta.compenso), 0); }
});
test('aggancio con booking accanto a un import riutilizzabile: il motore lo fonderebbe, la proposta conserva il numero del cliente', () => {
  const D = scenario52(3100), z = { cliente: 'X', compagnia: 'Compagnia B', formato: '40', data: G, tipo: 'diretto', valore: 30 }, byNum = { IMPU0000001: { numero: 'IMPU0000001', direzione: 'import', compagnia: 'Compagnia B', formato: '40', condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'R' } }, TGHU7654321: { numero: 'TGHU7654321', direzione: 'export', pienoVuoto: 'vuoto', compagnia: 'Compagnia B', formato: '40' } };
  const trips = [{ ...z, id: 'IMP', ora: '07:00', operazione: 'scarico', ritiro: 'NA', destinazione: 'C2', riconsegna: 'DEP', container: 'IMPU0000001' }, { ...z, id: 'HK', ora: '10:00', dh: true, recupero: true, operazione: 'carico', ritiro: 'C1', destinazione: 'NA', riconsegna: 'NA', container: 'TGHU7654321', booking: 'BK1' }];
  assert.equal(streetTurns(trips, byNum, D.env, DEFAULTS, {}).length, 1); const x = proponi(R.IA, { trips, drivers: D.drivers, env: D.env, cfg: { ...DEFAULTS }, ctx: { now: 0, byNum }, quando: D0, strategie: ['avanzata'], viaggi: ['HK'] });
  for (const p of [x.piano, x.attuale]) assert.deepEqual(p.byDriver.flatMap(b => b.trips).filter(t => t.id.includes('HK')).map(t => [t.id, t.container, t.booking]), [['HK', 'TGHU7654321', 'BK1']]);
});
test('banco con rotazioni: conteggi quadrati, richieste senza numero fuori dal piano, nessun container sostituito', async () => {
  const b = await banco(3, 6, true); assert.deepEqual(b.err, []); assert.ok(b.righe.some(r => r.B.rotazioni && r.B.doppiEvitati > 0)); assert.ok(b.righe.some(r => r.B.cause.NUMERO_NON_COMUNICATO)); for (const r of b.righe) assert.equal(r.B.richieste, r.viaggi); const t = conRotazioni(scenario52(3001).trips, R.sc, 3001); assert.ok(pianificabili(t).every(x => !x.recupero || x.container)); assert.ok(pianificabili(t).length < t.length);
});
