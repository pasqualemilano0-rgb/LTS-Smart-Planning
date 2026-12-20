import test from 'node:test';
import assert from 'node:assert/strict';
import { run53 } from './simulate-v53.mjs';
test('V5.3: 4 scenari × 25 autisti identici per i due motori: nessuna violazione, equità migliore, viaggi assegnati non peggiori in media', () => {
  const { fail, summary: s } = run53(4); assert.deepEqual(fail, []); assert.equal(s.autisti, 25);
  assert.ok(s.dispersioneProiezione.nuovo < s.dispersioneProiezione.precedente); assert.ok(s.gini.nuovo < s.gini.precedente); assert.ok(s.assegnati.nuovo >= s.assegnati.precedente - 0.5);
  assert.ok(s.guidaVuotoMin.nuovo <= s.guidaVuotoMin.precedente + 150);
});
