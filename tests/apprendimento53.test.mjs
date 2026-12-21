import test from 'node:test';
import assert from 'node:assert/strict';
import { registra, annulla, classifica, suggerimenti, stat, misura, annullaMisura, stima, eRiposo, peso, errorePiano } from '../apprendimento53.mjs';
const NOW = Date.parse('2026-12-01T00:00:00Z'), op = (az, ruolo, st, d, id) => ({ azienda: az, ruolo, struttura: st, data: d, opId: id });
const build = ops => { const m = new Map(); for (const o of ops) { const r = registra(m.get(`${o.azienda}|${o.ruolo}|${o.struttura}`), o); if (r) m.set(`${o.azienda}|${o.ruolo}|${o.struttura}`, r); } return [...m.values()]; };
test('registra: idempotente, rifiuta dati non validi, ruoli separati', () => {
  assert.equal(registra(null, op('MSC', 'x', 'T1', '2026-11-01', 'a')), null);
  assert.equal(registra(null, op('MSC', 'ritiro_vuoto', 'T1', 'zz', 'a')), null);
  const e = registra(null, op('msc', 'ritiro_vuoto', 'T1', '2026-11-01', 'a')); assert.equal(registra(e, op('msc', 'ritiro_vuoto', 'T1', '2026-11-01', 'a')).ops.length, 1);
  const E = build([op('MSC', 'ritiro_vuoto', 'T1', '2026-11-01', 'a'), op('MSC', 'riconsegna_vuoto', 'T2', '2026-11-02', 'b')]);
  assert.equal(classifica(E, 'MSC', 'ritiro_vuoto', NOW)[0].struttura, 'T1'); assert.equal(classifica(E, 'MSC', 'riconsegna_vuoto', NOW)[0].struttura, 'T2'); assert.equal(classifica(E, 'MSC', 'ritiro_pieno', NOW).length, 0);
});
test('classifica: più terminal per compagnia, peso recente, affidabilità, correzione', () => {
  const ops = [...Array(6)].map((_, i) => op('MSC', 'ritiro_vuoto', 'OLD', `2026-0${1 + (i % 3)}-10`, 'o' + i)).concat([...Array(5)].map((_, i) => op('MSC', 'ritiro_vuoto', 'NEW', `2026-11-${10 + i}`, 'n' + i)));
  const c = classifica(build(ops), 'MSC', 'ritiro_vuoto', NOW);
  assert.equal(c.length, 2); assert.equal(c[0].struttura, 'NEW', 'le osservazioni recenti pesano di più'); assert.ok(c[0].quota > c[1].quota); assert.equal(c[1].affidabilita, 'media');
  assert.ok(peso('2026-11-30', NOW) > peso('2026-01-01', NOW));
  const E = build(ops), e = E.find(x => x.struttura === 'NEW'); assert.equal(annulla(e, 'n0').ops.length, 4); assert.equal(annulla(e, 'zz'), e);
  assert.deepEqual(suggerimenti(build([op('X', 'ritiro_vuoto', 'T', '2026-11-01', '1')]), 'X', NOW).ritiro_vuoto, [], 'sotto soglia: nessun suggerimento');
});
test('stat: mediana, percentili, outlier esclusi, stato confermato/stimato/mancante', () => {
  assert.equal(stat([]).stato, 'mancante'); assert.equal(stat([10, 12]).stato, 'stimato');
  const s = stat([30, 32, 31, 29, 33, 30, 31, 500]); assert.equal(s.scartati, 1); assert.equal(s.mediana, 31); assert.equal(s.stato, 'confermato'); assert.ok(s.p90 < 40 && s.margine >= 0);
});
test('misura: duplicati, correzione, annullamento; attesa mai riposo', () => {
  let e = misura(null, 'attesa_min', 'T1', { id: 'a', v: 40, d: '2026-11-01' }); e = misura(e, 'attesa_min', 'T1', { id: 'a', v: 45, d: '2026-11-01' }); e = misura(e, 'attesa_min', 'T1', { id: 'b', v: 50, d: '2026-11-02' });
  assert.equal(e.vals.length, 2); assert.equal(e.vals.find(x => x.id === 'a').v, 45); assert.equal(annullaMisura(e, 'b').vals.length, 1);
  assert.equal(e.riposo, false); assert.equal(stima(e).riposo, false); assert.equal(eRiposo(e), false);
  assert.equal(misura(null, 'sconosciuta', 'k', { id: 'x', v: 1 }), null); assert.equal(misura(null, 'attesa_min', 'k', { id: 'x', v: NaN }), null);
  assert.equal(stima(null).stato, 'mancante');
});
test('errorePiano', () => { assert.deepEqual(errorePiano(40, 44), { assoluto: 4, relativo: 0.1 }); assert.equal(errorePiano(NaN, 3), null); });
import { esporta, importa, SERVER_ATTIVO } from '../apprendimento53.mjs';
test('sincronizzazione server predisposta ma non attiva: unione idempotente, payload minimale', () => {
  assert.equal(SERVER_ATTIVO, false);
  const a = registra(null, op('MSC', 'ritiro_vuoto', 'T1', '2026-11-01', 'a')), b = registra(null, op('MSC', 'ritiro_vuoto', 'T1', '2026-11-02', 'b'));
  const p = esporta([b]); assert.deepEqual(Object.keys(p.righe[0]).sort(), ['azienda', 'k', 'ops', 'ruolo', 'struttura']);
  const m1 = importa([a], p), m2 = importa(m1, p); assert.equal(m1[0].ops.length, 2); assert.deepEqual(m2, m1);
  assert.throws(() => importa([], { schema: 'x', righe: [] }));
});
