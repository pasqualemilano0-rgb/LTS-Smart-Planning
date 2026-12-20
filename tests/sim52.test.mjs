import test from 'node:test';
import assert from 'node:assert/strict';
import { run52, scenario52 } from './simulate-v52.mjs';
import { planTrips, DEFAULTS } from '../engine.js';
import { applyCalibration } from '../calibration.js';

test('V5.2: 6 scenari × 25 autisti, nessuna violazione, piano indipendente dal numero container', () => {
  const { fail, summary } = run52(6); assert.deepEqual(fail, []); assert.equal(summary.autisti, 25); assert.ok(summary.senzaNumero > 0);
});
test('V5.2: obiettivi 35 €/giorno e 980 €/mese nel piano; ritiro presso terminal/deposito con guida a vuoto', () => {
  const sc = scenario52(3), p = planTrips(sc.trips, sc.drivers, sc.env, applyCalibration({ ...DEFAULTS }));
  assert.equal(p.kpi.targetDay, 38.57); assert.equal(p.kpi.targetMonth, 980); assert.ok(p.kpi.monthProjection > 0);
  const pend = new Set(sc.trips.filter(t => !t.container).map(t => t.id));
  const segs = p.byDriver.flatMap(b => b.ev.seg).filter(g => g.k === 'guida-vuoto' && pend.has(g.trip));
  assert.ok(pend.size > 0 && p.byDriver.some(b => b.trips.some(t => pend.has(t.id))), 'viaggi senza numero assegnati');
  assert.ok(segs.length > 0, 'trasferimento a vuoto verso terminal/deposito per il ritiro');
});
import { causa } from './simulate-v52.mjs';
test('regressione non assegnati: il generatore non produce appuntamenti già fuori orario; resta solo la chiusura di prova e i cicli che non entrano nell’orario', () => {
  const cnt = o => { const { summary } = run52(8, o); return summary; };
  const A = cnt({ feasibile: true }), B = cnt({ feasibile: false });
  assert.ok(A.nonAssegnatiMedi < B.nonAssegnatiMedi, `${A.nonAssegnatiMedi} < ${B.nonAssegnatiMedi}`);
  assert.ok((A.nonAssegnatiPerCausa.fuoriOrarioStruttura ?? 0) < (B.nonAssegnatiPerCausa.fuoriOrarioStruttura ?? 0));
  assert.equal(causa({ code: 'CAPACITA', reason: '' }), 'capacitaAutisti'); assert.equal(causa({ code: 'PORTO_CHIUSO', reason: 'x (chiusura di prova)' }), 'chiusuraDiProva');
});
