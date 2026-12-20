import test from 'node:test';
import assert from 'node:assert/strict';
import { searchCustomers, siteTariff } from '../customer-search.mjs';
import { tariffIndex } from '../lts-adapter.mjs';

const L = [
  { id: 'a', tipo: 'cliente', cliente: 'De Matteis', citta: 'Nola', nome: 'De Matteis — Nola' },
  { id: 'b', tipo: 'cliente', cliente: 'De Matteis', citta: 'Avellino', nome: 'De Matteis — Avellino' },
  { id: 'c', tipo: 'cliente', cliente: 'Òrion Srl', citta: 'Caserta', nome: 'Orion — Caserta' },
  { id: 'd', tipo: 'terminal', nome: 'Terminal' }];
const idx = tariffIndex({ tariffs: [{ client: 'DE MATTEIS', city: 'NOLA', cents: 5100 }], extraRates: [] });
test('ricerca: prefisso, parola, città, accenti; solo clienti', () => {
  assert.deepEqual(searchCustomers(L, idx, 'de mat').map(c => c.cliente), ['De Matteis']);
  assert.deepEqual(searchCustomers(L, idx, 'orion').map(c => c.cliente), ['Òrion Srl']);
  assert.deepEqual(searchCustomers(L, idx, 'caserta').map(c => c.cliente), ['Òrion Srl']);
  assert.equal(searchCustomers(L, idx, 'matteis')[0].cliente, 'De Matteis');
  assert.equal(searchCustomers(L, idx, 'zzz').length, 0); assert.equal(searchCustomers(L, idx, '').length, 2);
});
test('tariffe ufficiali associate alla sede; mancante = null, mai stimata', () => {
  const m = searchCustomers(L, idx, 'de matteis')[0];
  assert.equal(m.sedi.find(s => s.citta === 'Nola').tariffa, 51); assert.equal(m.sedi.find(s => s.citta === 'Avellino').tariffa, null);
  assert.equal(siteTariff(L[0], idx), 51); assert.equal(siteTariff(L[1], idx), null); assert.equal(siteTariff(L[0], null), null);
});
