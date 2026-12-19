import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudCoverage } from '../memory-bridge.mjs';
import { Memory, memStore } from '../memory.js';

test('ponte memoria cloud/apprendimento: frequenze dal cloud, tempi solo se misurati', async () => {
  const mem = await new Memory(memStore()).load();
  for (const [a, p] of [['08:00', '09:00'], ['09:00', '10:30'], ['10:00', '10:45']]) await mem.registerDwell({ cliente: 'X', sito: 'X — Nola', op: 'scarico', data: '2026-12-01', arrivo: a, partenza: p, origine: 'reale' });
  await mem.registerDwell({ cliente: 'Y', sito: 'Y — Caserta', op: 'scarico', data: '2026-12-01', arrivo: '08:00', partenza: '09:00', origine: 'stima' });
  const c = cloudCoverage(mem, [{ city: 'Nola', trips: 14, days: 9 }, { city: 'Caserta', trips: 4, days: 3 }, { city: 'Avellino', trips: 2, days: 2 }, { city: 5 }]);
  assert.deepEqual(c.map(x => [x.city, x.frequenza, x.misure, x.permanenzaMediana, x.daRaccogliere]), [['Nola', 'alta', 3, 60, false], ['Caserta', 'bassa', 0, 'non valutabile', true], ['Avellino', 'non valutabile', 0, 'non valutabile', true]]);
});
test('senza memoria locale: nessun tempo inventato', () => {
  assert.equal(cloudCoverage(null, [{ city: 'Nola', trips: 5, days: 4 }])[0].permanenzaMediana, 'non valutabile');
});
