import test from 'node:test';
import assert from 'node:assert/strict';
import { creaIntelligenza } from '../intelligenza70.mjs';
import { proponi } from '../intelligenza70-piani.mjs';
import { suggerimentiDaPiano } from '../viste70.mjs';
import { DEFAULTS, dayIndex } from '../engine.js';
import { rete } from './piani70.mjs';
import { scenario52 } from './simulate-v52.mjs';
/** V7.0 correzioni di sicurezza: controprove indipendenti, solo dati sintetici. */
const G = 1440, D0 = dayIndex('2027-01-01'), ORA = (D0 + 30) * G;
const M = (rev, min = 60, x = {}) => ({ id: 'm', rev, tipo: 'permanenza', origine: 'reale', verificato: true, data: '2027-01-10', ora: '09:00', min, sede: 'S1', op: 'scarico', ...x }), X = rev => ({ id: 'm', rev, eliminato: true });
const crea = () => { const k = { ora: ORA }, ia = creaIntelligenza({ adesso: () => k.ora }); let g = 0; return { k, ia, da: (eventi, x) => ia.applica('f', { generazione: ++g, eventi, ...x }) }; };

test('stesso lotto: cancellazione ed evento di pari revisione, in ogni ordine, non resuscitano la misura', () => {
  for (const prima of [[], [M(1)], [M(3)]]) for (const L of [[X(3), M(3)], [M(3), X(3)], [X(3), M(3, 75), X(3), M(3)], [M(2), X(3), M(3)], [X(3), M(2)], [M(3), X(3), M(1)]]) for (const completa of [false, true]) {
    const { ia, da } = crea(); if (prima.length) da(prima); da(L, { completa }); assert.equal(ia.misure, 0, JSON.stringify([prima, L, completa])); assert.equal(da([M(3)]).superati, 1, 'neppure in una generazione successiva'); assert.equal(ia.misure, 0);
    const y = crea().ia; y.importa(ia.esporta()); y.applica('f', { generazione: 99, eventi: [M(3)] }); assert.equal(y.misure, 0, 'neppure dopo una copia');
    assert.equal(da([M(4, 80)]).nuovi, 1, 'una revisione successiva vale'); assert.equal(ia.misure, 1);
  }
});
test('stesso lotto: revisione successiva alla cancellazione valida in entrambi gli ordini, poi cancellabile', () => {
  for (const L of [[X(3), M(4)], [M(4), X(3)]]) { const { ia, da } = crea(); da([M(3)]); da(L); assert.equal(ia.misure, 1); da([X(4), M(4)]); assert.equal(ia.misure, 0); }
  const { ia, da } = crea(); da([X(3), M(4)]); da([], { completa: true }); assert.equal(ia.misure, 0); da([M(3)]); assert.equal(ia.misure, 0, 'assente alla revisione 4: la 3 eliminata non torna'); da([M(4)]); assert.equal(ia.misure, 1, 'ricomparsa della stessa revisione autorizzata');
});

const R = await rete(3), S = scenario52(3100), QUANDO = dayIndex('2027-01-11') * G, tutti = S.trips.filter(t => t.data === '2027-01-11');
const prova = (cambia, x = {}) => { const trips = structuredClone(tutti), t = trips.find(v => v.id === 'V0019'); cambia(t, trips); const P = proponi(R.IA, { trips, drivers: S.drivers, env: S.env, cfg: { ...DEFAULTS }, ctx: { now: 0 }, quando: QUANDO, strategie: ['base'], viaggi: trips.map(v => v.id), ...x }); return { P, trips, v: P.viaggi.find(y => y.id === 'V0019'), dove: p => p.byDriver.filter(b => b.trips.some(y => y.id === 'V0019' || y.merged?.includes('V0019'))) }; };
const fermo = (v, autista) => assert.deepEqual([v.bloccato, v.iniziato, v.scelta?.autista ?? null, v.alternative, v.fasce], [true, true, autista, [], []]);
const libero = prova(() => {}), altro = S.drivers.find(d => d.id !== libero.v.scelta.autista && libero.v.alternative.some(a => a.autista === d.id)).id;

test('V0019, scenario52(3100): libero ha alternative; in corso o concluso resta al suo autista senza approvati', () => {
  assert.ok(libero.v.alternative.length && libero.v.fasce.length && !libero.v.bloccato);
  for (const esec of ['in_viaggio', 'sganciato', 'pronto_agganciare', 'da_riconsegnare', 'completato']) {
    const a = prova(t => { t.esec = esec; t.autista = altro; }); fermo(a.v, altro); for (const p of [a.P.piano, a.P.attuale]) { const b = a.dove(p); assert.deepEqual(b.map(x => x.driver.id), [altro]); const o = b[0].trips.find(t => t.id === 'V0019'); assert.deepEqual([o.data, o.ora, o.container], ['2027-01-11', '07:00', 'MSKU1000180']); }
    assert.ok(!suggerimentiDaPiano(a.P).some(s => s.id.endsWith(':V0019')));
  }
  fermo(prova(t => { t.esec = 'in_viaggio'; }, { assegnati: { V0019: altro } }).v, altro); fermo(prova(t => { t.esec = 'in_viaggio'; t.autista = altro; }, { approvati: { V0019: libero.v.scelta.autista } }).v, altro);
});
test('viaggio iniziato senza autista noto: mai assegnato d’ufficio', () => {
  for (const [esec, autista] of [['in_viaggio'], ['completato'], ['in_viaggio', 'NON-ATTIVO']]) { const a = prova(t => { t.esec = esec; if (autista) t.autista = autista; }); fermo(a.v, autista ?? null); assert.equal(a.dove(a.P.piano).length + a.dove(a.P.attuale).length, 0); if (!autista) assert.match(a.v.nonAssegnato, /già iniziato/); }
});
test('viaggio iniziato: orario fermo con finestra, disponibilità del container e tutte le strategie', () => {
  const a = prova(t => { t.esec = 'in_viaggio'; t.autista = altro; t.finestra = { da: '2027-01-11T06:00', a: '2027-01-11T18:00' }; }, { strategie: undefined, ctx: { now: 0, byNum: { MSKU1000180: { numero: 'MSKU1000180', dispPrevista: '2027-01-11T12:00' } } } });
  fermo(a.v, altro); for (const p of [a.P.piano, a.P.attuale]) { const b = a.dove(p); assert.deepEqual(b.map(x => [x.driver.id, x.trips.find(t => t.id === 'V0019').ora]), [[altro, '07:00']]); }
});
test('viaggio in corso non rappresentabile dal motore: autista confermato e nessuna nuova proposta per lui', () => {
  const a = prova(t => { t.esec = 'in_viaggio'; t.autista = altro; t.formato = 'IGNOTO'; }); fermo(a.v, altro);
  assert.ok(![a.P.piano, a.P.attuale].some(p => p.byDriver.some(b => b.driver.id === altro && b.trips.length))); assert.ok(a.P.viaggi.every(v => v.id === 'V0019' || v.scelta?.autista !== altro && v.alternative.every(y => y.autista !== altro)));
});

const gelato = (o, via = 'p') => { assert.ok(Object.isFrozen(o), via); for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') gelato(v, via + '.' + k); };
const forza = p => { for (const f of [() => { p.p80 = 1; }, () => { p.contesto.sede = 'ALTRA'; }, () => { p.b[1] = 1; }, () => { p.b.push(1); }, () => { delete p.contesto.op; }]) assert.throws(f, TypeError); };
test('previsioni immutabili a ogni livello: registra, coppie, esporta e importa', () => {
  const { k, ia, da } = crea(); da(Array.from({ length: 30 }, (_, i) => M(0, 50 + i, { id: 'e' + i, rif: undefined }))); const x = { sede: 'S1', op: 'scarico' }, at = ORA + 600, p = ia.registra('P', 'permanenza', x, at, { soglia: 90 }), snap = JSON.stringify(p);
  gelato(p); forza(p); x.sede = 'ALTRA'; assert.equal(ia.registra('P', 'permanenza', { sede: 'S2', op: 'carico' }, at), p); const copia = ia.esporta();
  k.ora = at + 200; da([M(0, 77, { id: 'esito', data: '2027-01-31', ora: '10:00', rif: 'P' })]); const c = ia.coppie('permanenza'); assert.equal(c.length, 1); gelato(c[0].p); forza(c[0].p); c[0].y = 1; assert.equal(ia.coppie('permanenza')[0].y, 77);
  const n = creaIntelligenza({ adesso: () => k.ora }); n.importa(ia.esporta()); const q = n.coppie('permanenza')[0].p; gelato(q); forza(q); assert.equal(JSON.stringify(q), snap); assert.equal(JSON.stringify(c[0].p), snap);
  const z = JSON.parse(copia); assert.equal(typeof z.dati, 'string');
});
test('importazione: una copia con lo stesso identificativo non sostituisce né cancella una previsione registrata', () => {
  const fai = min => { const c = crea(); c.da(Array.from({ length: 30 }, (_, i) => M(0, min + i, { id: 'e' + i }))); return c.ia; }, Q = { sede: 'S1', op: 'scarico' }, a = fai(50), b = fai(200), vuota = a.esporta(), at = ORA + 600, p = a.registra('P', 'permanenza', Q, at), altra = b.registra('P', 'permanenza', Q, at); assert.notEqual(p.p80, altra.p80);
  for (const t of [b.esporta(), vuota]) for (const conserva of [true, false]) { a.importa(t, { conserva }); assert.equal(a.registra('P', 'permanenza', Q, at), p); }
});
