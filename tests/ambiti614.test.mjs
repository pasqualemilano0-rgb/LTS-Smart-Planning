import test from 'node:test';
import assert from 'node:assert/strict';
import { memCore, apriAmbito, scegliAmbito, idAmbito, NS, AMBITO_BASE, AMBITO } from '../core60.mjs';
/** V6.1.4 — ambiti (account, profilo): archivi separati, migrazione dei dati esistenti senza perdite né attribuzioni. */
const banco = () => { const dischi = new Map(), apri = async n => memCore(dischi.get(n) ?? dischi.set(n, new Map()).get(n)); return { dischi, apri, reg: memCore(new Map()) }; };
const copia = m => JSON.stringify([...m.entries()].sort());
const legacy = async b => { await b.reg.put([[NS.meta + 'profile', 'p0'], [NS.lavoro + 'state', { trips: [{ id: 'V1' }] }], [NS.memoria + 'reale-p0:obs', [{ id: 'a' }]], [NS.memoria + 'reale-p1:obs', [{ id: 'b' }]], [NS.memoria + 'reale-p2:obs', [{ id: 'c' }]]]); };
test('dati esistenti: restano in posto (ambito base), nessuna copia né attribuzione automatica', async () => {
  const b = banco(); await legacy(b); const prima = copia(b.reg.m); const a = await apriAmbito(b.reg, b.apri); assert.equal(a.base, true); assert.equal(a.core, b.reg); assert.deepEqual(a.ambito, { account: null, profilo: 'p0' }); assert.equal(b.dischi.size, 0, 'nessun archivio creato');
  assert.deepEqual([...b.reg.m.keys()].filter(k => k !== AMBITO_BASE).sort(), [NS.lavoro + 'state', NS.memoria + 'reale-p0:obs', NS.memoria + 'reale-p1:obs', NS.memoria + 'reale-p2:obs', NS.meta + 'profile'].sort(), 'nessuna chiave aggiunta o rimossa'); assert.equal(copia(new Map([...b.reg.m].filter(([k]) => k !== AMBITO_BASE))), prima); assert.deepEqual(await b.reg.get(AMBITO_BASE), { account: null, profilo: 'p0' });
});
test('altro profilo senza account: memoria del proprio profilo copiata per nome di chiave, nessun viaggio, originale intatto', async () => {
  const b = banco(); await legacy(b); await apriAmbito(b.reg, b.apri); const prima = copia(b.reg.m); await scegliAmbito(b.reg, { account: null, profilo: 'p1' }); const a = await apriAmbito(b.reg, b.apri);
  assert.equal(a.base, false); assert.notEqual(a.core, b.reg); assert.deepEqual(await a.core.get(NS.memoria + 'reale-p1:obs'), [{ id: 'b' }]); assert.equal(await a.core.get(NS.memoria + 'reale-p0:obs'), undefined); assert.equal(await a.core.get(NS.memoria + 'reale-p2:obs'), undefined); assert.equal(await a.core.get(NS.lavoro + 'state'), undefined, 'i viaggi non sono attribuiti a un altro profilo');
  assert.equal(JSON.stringify((await b.reg.chiavi()).filter(k => k !== NS.meta + 'ambito').sort()), JSON.stringify([...b.reg.m.keys()].filter(k => k !== NS.meta + 'ambito').sort())); assert.deepEqual(await b.reg.get(NS.lavoro + 'state'), { trips: [{ id: 'V1' }] }); assert.deepEqual(await b.reg.get(NS.memoria + 'reale-p0:obs'), [{ id: 'a' }]); void prima;
});
test('account: archivio proprio e vuoto; A → B → A e riavvio ritrovano ciascuno i propri dati', async () => {
  const b = banco(); await legacy(b); await scegliAmbito(b.reg, { account: 'A', profilo: 'p0' }); const A = await apriAmbito(b.reg, b.apri); assert.equal(await A.core.get(NS.lavoro + 'state'), undefined); assert.equal(await A.core.get(NS.memoria + 'reale-p0:obs'), undefined, 'nessuna attribuzione dei dati storici'); await A.core.put([['k', 'dati-A'], ['d1:x:coda', [1, 2, 3]]]);
  await scegliAmbito(b.reg, { account: 'B', profilo: 'p0' }); const B = await apriAmbito(b.reg, b.apri); assert.equal(await B.core.get('k'), undefined); assert.equal(await B.core.get('d1:x:coda'), undefined); await B.core.put([['k', 'dati-B']]); assert.notEqual(A.id, B.id);
  await scegliAmbito(b.reg, { account: 'A', profilo: 'p0' }); const A2 = await apriAmbito(b.reg, b.apri); assert.equal(await A2.core.get('k'), 'dati-A'); assert.deepEqual(await A2.core.get('d1:x:coda'), [1, 2, 3]); assert.equal(A2.id, A.id);
  const riavvio = await apriAmbito(b.reg, b.apri); assert.equal(await riavvio.core.get('k'), 'dati-A'); assert.equal(await B.core.get('k'), 'dati-B'); assert.equal((await b.reg.get(NS.lavoro + 'state')).trips.length, 1, 'archivio storico intatto');
  assert.notEqual(await idAmbito({ account: 'A', profilo: 'p0' }), await idAmbito({ account: 'A', profilo: 'p1' })); assert.notEqual(await idAmbito({ account: null, profilo: 'A' }), await idAmbito({ account: 'A', profilo: '' }));
});
test('aperture concorrenti dello stesso ambito: un solo archivio, nessuna duplicazione', async () => {
  const b = banco(); await legacy(b); await scegliAmbito(b.reg, { account: 'A', profilo: '' }); const r = await Promise.all([apriAmbito(b.reg, b.apri), apriAmbito(b.reg, b.apri), apriAmbito(b.reg, b.apri)]); assert.equal(new Set(r.map(x => x.id)).size, 1); assert.equal(b.dischi.size, 1);
  await Promise.all([scegliAmbito(b.reg, { account: 'B', profilo: '' }), scegliAmbito(b.reg, { account: 'C', profilo: '' })]); const f = await apriAmbito(b.reg, b.apri); assert.ok(['B', 'C'].includes(f.ambito.account), 'registro coerente: vince una sola scelta');
});
test('V6.1.5 integrità: un archivio intestato a un altro ambito non viene mai aperto al posto di quello richiesto', async () => {
  const b = banco(); await scegliAmbito(b.reg, { account: 'A', profilo: '' }); const a = await apriAmbito(b.reg, b.apri);
  await scegliAmbito(b.reg, { account: 'B', profilo: '' }); const nb = 'lts-sp-a-' + (await idAmbito({ account: 'B', profilo: '' }));
  b.dischi.set(nb, b.dischi.get('lts-sp-a-' + a.id)); await assert.rejects(apriAmbito(b.reg, b.apri), /altro ambito/);
  assert.equal((await b.reg.get(AMBITO)).account, 'B', 'nessun ripiego automatico');
});
