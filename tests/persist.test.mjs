import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, sanitize, ripristina, salva, carica, daLegacy, autistiDaProfili, haContenuto, CHIAVI } from '../lavoro.js';
import { collect, apply, wipe } from '../lts-import.mjs';
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const tar = { tariffs: [{ id: U(1), client: 'ACME', city: 'NAPOLI', cents: 5000 }], extraRates: [] };
const drv = { drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active' }, { id: U(12), name: 'Bianchi Luca', status: 'active' }] };
const states = [{ customers: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }] }];
const fresh = () => ({ drivers: [], locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto' }], trips: [], tt: {}, locks: {}, sospesi: [], cfg: { svcOk: true }, seq: 1 });
const mem = () => { const m = new Map(); return { m, async get(k) { return m.get(k); }, async put(v) { for (const [k, x] of v) m.set(k, structuredClone(x)); } }; };
const lavoro = () => { const S = fresh(); S.locations.push({ id: 'M1', nome: 'Deposito Manuale', tipo: 'deposito' }); S.drivers.push({ id: 'D1', nome: 'Verdi Paolo', base: 'NA', formati: ['40'], compagnie: [] }); S.trips.push({ id: 'V1', ritiro: 'M1', destinazione: 'NA', riconsegna: 'NA' }); S.locks.V1 = { autista: 'D1' }; S.seq = 2; return S; };

test('persistenza: viaggi, autisti, sedi, lock, seq e impostazioni sopravvivono a salva→carica→ripristina', async () => {
  const st = mem(), S = lavoro(); await salva(st, snapshot(S), { cur: null });
  const N = fresh(); ripristina(N, await carica(st));
  assert.deepEqual(N.trips.map(t => t.id), ['V1']); assert.deepEqual(N.drivers.map(d => d.nome), ['Verdi Paolo']);
  assert.ok(N.locations.some(l => l.id === 'M1')); assert.deepEqual(N.locks.V1, { autista: 'D1' }); assert.equal(N.cfg.svcOk, true); assert.ok(N.seq >= 2);
});
test('persistenza: ripristino additivo, mai sovrascrive né duplica; ripetibile', async () => {
  const st = mem(); await salva(st, snapshot(lavoro()), { cur: null });
  const N = fresh(); N.drivers.push({ id: 'X', nome: 'verdi paolo', base: 'SA' }); N.trips.push({ id: 'V1', ritiro: 'NA', destinazione: 'NA' });
  const s = await carica(st); ripristina(N, s); ripristina(N, s);
  assert.equal(N.drivers.length, 1); assert.equal(N.drivers[0].base, 'SA'); assert.equal(N.trips.length, 1); assert.equal(N.trips[0].ritiro, 'NA');
});
test('persistenza: dati malformati scartati senza errori', () => {
  assert.equal(sanitize(null), null); assert.equal(sanitize({ v: 99 }), null);
  const s = sanitize({ v: 1, trips: [{ id: 'a' }, { x: 1 }, null], drivers: [{ id: 'd' }, { id: 'e', nome: 'N' }], locations: 'x', seq: 'zz' });
  assert.equal(s.trips.length, 1); assert.equal(s.drivers.length, 1); assert.equal(s.locations.length, 0); assert.equal(s.seq, 1);
});
test('separazione LTS: lo snapshot non contiene dati LTS; i viaggi che li toccano diventano sospesi senza nomi cliente', () => {
  const S = lavoro(); apply(S, collect({ tariffs: tar, drivers: drv, states }));
  const lts = S.locations.find(l => l.fonte === 'lts'); assert.ok(lts); S.trips.push({ id: 'V2', ritiro: 'NA', destinazione: lts.id, riconsegna: 'NA' });
  const snap = snapshot(S);
  assert.ok(!snap.locations.some(l => l.fonte === 'lts')); assert.ok(!snap.drivers.some(d => d.fonte === 'lts' || d.ref));
  assert.ok(!snap.trips.some(t => t.id === 'V2')); assert.ok(snap.sospesi.some(t => t.id === 'V2'));
  assert.ok(!JSON.stringify(snap).includes('Acme')); assert.ok(snap.trips.some(t => t.id === 'V1')); assert.ok(snap.drivers.some(d => d.id === 'D1'));
});
test('separazione LTS: revoca sessione (wipe) lascia i dati manuali; la sync dopo il ripristino non li sovrascrive né duplica', async () => {
  const S = lavoro(); apply(S, collect({ tariffs: tar, drivers: drv, states })); wipe(S);
  assert.ok(S.trips.some(t => t.id === 'V1') && S.drivers.some(d => d.id === 'D1') && !S.drivers.some(d => d.fonte === 'lts'));
  const st = mem(); await salva(st, snapshot(lavoro()), { cur: null });
  const N = fresh(); ripristina(N, await carica(st)); const nd = N.drivers.length, nt = N.trips.length;
  apply(N, collect({ tariffs: tar, drivers: drv, states })); apply(N, collect({ tariffs: tar, drivers: drv, states }));
  assert.equal(N.trips.length, nt); assert.ok(N.drivers.find(d => d.id === 'D1' && d.base === 'NA')); assert.equal(N.drivers.length, nd + 2);
  assert.equal(N.drivers.filter(d => /verdi/i.test(d.nome)).length, 1);
});
test('rotazione: precedente e ultima copia con dati; un salvataggio vuoto non cancella la copia con dati', async () => {
  const st = mem(), c = { cur: null }, S = lavoro(); await salva(st, snapshot(S), c);
  assert.equal(await salva(st, snapshot(S), c), false);
  await salva(st, snapshot(fresh()), c);
  assert.equal((await carica(st)).trips.length, 0); assert.equal((await carica(st, CHIAVI.prec)).trips.length, 1); assert.equal((await carica(st, CHIAVI.nonvuoto)).trips.length, 1);
  assert.ok(haContenuto(await carica(st, CHIAVI.nonvuoto)));
});
test('recupero: vecchia chiave localStorage e autisti dai profili memoria', () => {
  const l = daLegacy(JSON.stringify({ trips: [{ id: 'V9' }], drivers: [{ id: 'D9', nome: 'Rossi' }], seq: 10, locks: {} }));
  assert.equal(l.trips.length, 1); assert.equal(l.seq, 10); assert.equal(daLegacy('{rotto'), null);
  const r = autistiDaProfili([{ k: 'ROSSI MARIO', formati: ['40'] }, { k: 'VERDI PAOLO' }, { k: 'MSC', cmp: true }, { k: 'X', aut: true }], [{ nome: 'Verdi Paolo' }]);
  assert.equal(r.length, 1); assert.equal(r[0].nome, 'Rossi Mario'); assert.ok(r[0].recuperato); assert.deepEqual(r[0].formati, ['40']);
});
