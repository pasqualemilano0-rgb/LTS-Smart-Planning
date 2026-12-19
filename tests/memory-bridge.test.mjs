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

test('regressione: sede per identificativo → comune; niente corrispondenze per sottostringa; solo osservazioni reali valide', async () => {
  const mem = await new Memory(memStore()).load(), locs = [{ id: 'K:aaa', citta: 'Nola' }, { id: 'K:bbb', citta: 'Casanola' }, { id: 'K:ccc', citta: 'Caserta' }];
  for (const [site, a, p] of [['K:aaa', '08:00', '09:00'], ['K:aaa', '09:00', '10:30'], ['K:aaa', '10:00', '10:45'], ['K:bbb', '08:00', '12:00'], ['K:bbb', '08:00', '12:00'], ['K:bbb', '08:00', '12:00']]) await mem.registerDwell({ cliente: 'X', sito: site, op: 'scarico', data: '2026-12-01', arrivo: a, partenza: p, origine: 'reale' });
  const r = Object.fromEntries(cloudCoverage(mem, [{ city: 'Nola', trips: 14, days: 9 }, { city: 'Casanola', trips: 9, days: 5 }, { city: 'Caserta', trips: 6, days: 4 }], locs).map(x => [x.city, x]));
  assert.deepEqual([r.Nola.misure, r.Nola.permanenzaMediana], [3, 60]); assert.deepEqual([r.Casanola.misure, r.Casanola.permanenzaMediana], [3, 240]);
  assert.deepEqual([r.Caserta.misure, r.Caserta.permanenzaMediana, r.Caserta.daRaccogliere], [0, 'non valutabile', true]);
  assert.equal(cloudCoverage(mem, [{ city: 'Nola', trips: 1, days: 1 }], [])[0].misure, 0, 'senza anagrafica nessuna associazione per id');
});
