import test from 'node:test';
import assert from 'node:assert/strict';
import { valida, effettivi, attiva, parziali, riferimenti, nomeAut, dismessi, compensi } from '../sostituzioni53.mjs';
const D = [{ id: 'A', nome: 'Rossi Mario', targa: 'AB123CD', semirimorchio: true }, { id: 'B', nome: 'Bianchi Luca', targa: 'LB456EF', semirimorchio: false }];
const mk = o => valida({ autista: 'A', tipo: 'semirimorchio', valore: 'no', dal: '2026-12-10', al: '2026-12-12', ...o }, D, o._es ?? []);
test('valida: periodo, targa, sovrapposizioni', () => {
  assert.ok(mk({}).ok); assert.match(mk({ al: '2026-12-01' }).error, /precede/); assert.match(mk({ dal: '' }).error, /data/);
  assert.match(mk({ tipo: 'mezzo', valore: 'LB456EF' }).error, /già assegnata/); assert.match(mk({ tipo: 'mezzo', valore: '!!' }).error, /Targa/);
  const s = mk({}).ok; assert.match(mk({ _es: [s], dal: '2026-12-11', al: '2026-12-20' }).error, /Esiste già/);
  assert.ok(mk({ _es: [s], dal: '2026-12-13', al: '2026-12-20' }).ok);
});
test('effettivi: valgono solo nel periodo, anagrafica intatta', () => {
  const s = mk({}).ok, m = mk({ tipo: 'mezzo', valore: 'zz 999 zz' }).ok;
  assert.equal(effettivi(D, [s, m], '2026-12-11')[0].semirimorchio, false); assert.equal(effettivi(D, [s, m], '2026-12-11')[0].targa, 'ZZ999ZZ');
  assert.equal(effettivi(D, [s, m], '2026-12-13')[0].semirimorchio, true); assert.equal(D[0].semirimorchio, true); assert.equal(D[0].targa, 'AB123CD');
  assert.ok(attiva(s, '2026-12-10') && attiva(s, '2026-12-12') && !attiva(s, '2026-12-09'));
  assert.equal(parziali([s], '2026-12-11', '2026-12-15').length, 1); assert.equal(parziali([s], '2026-12-10', '2026-12-12').length, 0);
});
test('riferimenti storici protetti', () => {
  const T = [{ id: 't1', autista: 'A', esec: 'completato' }, { id: 't2', esec: 'completato' }, { id: 't3' }];
  assert.equal(riferimenti('A', T, { t2: 'A' }), 2); assert.equal(riferimenti('B', T, {}), 0);
  const cat = [{ id: 'A', eliminato: true, nome: 'Rossi Mario' }]; assert.deepEqual(dismessi(cat), [{ id: 'A', nome: 'Rossi Mario' }]); assert.equal(nomeAut('A', [], cat), 'Rossi Mario'); assert.equal(nomeAut('Z', [], cat), 'Z');
});
test('compensi: maturato / programmato / stimato distinti, nessuna stima inventata', () => {
  const e = { id: 'A', nome: 'R', maturato: 300, giornateLavorate: 8, giornateDisponibili: 14, mediaGiornaliera: 37.5, senzaTariffa: 1 };
  const c = compensi(e, 80, 2); assert.equal(c.maturato, 300); assert.equal(c.programmato, 80); assert.equal(c.stimato, 80 + 300 + 12 * 37.5);
  assert.equal(compensi({ ...e, giornateLavorate: 2 }, 0, 0).stimato, null); assert.equal(compensi({ ...e, mediaGiornaliera: null }, 0, 0).stimato, null);
});
