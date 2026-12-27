import test from 'node:test';
import assert from 'node:assert/strict';
import { registraEsito, fattoreAppreso, storicoWorkflow53 } from '../predittivo53.mjs';
import { autistiDaProfili } from '../lavoro.js';

test('intervalli workflow conservati senza correggere le percorrenze, indipendentemente dal campione', () => {
  let e = null;
  for (const [i, r] of [[1, 66], [2, 72], [3, 60]]) { e = registraEsito(e, { id: 'V' + i, previsto: 60, reale: r }); if (i < 3) assert.equal(fattoreAppreso(e), 1); }
  assert.equal(fattoreAppreso(e), 1); assert.equal(storicoWorkflow53(e).rapportoMedianoDescrittivo,1.1); assert.equal(e.es[0].fonte,'stati_workflow');
  assert.equal(registraEsito(e, { id: 'V1', previsto: 60, reale: 300 }).es.length, 3);
  let x = null; for (let i = 0; i < 4; i++) x = registraEsito(x, { id: 'X' + i, previsto: 10, reale: 100 });
  assert.equal(fattoreAppreso(x), 1); assert.equal(storicoWorkflow53(x).rapportoMedianoDescrittivo,10);
});

test('i profili di apprendimento non diventano autisti', () => {
  assert.deepEqual(autistiDaProfili([{ k: 'PRD:tempi|*', prd: true, es: [] }, { k: 'Mario Rossi' }], []).map(a => a.nome), ['Mario Rossi']);
});
