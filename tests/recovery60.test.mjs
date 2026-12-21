import test from 'node:test';
import assert from 'node:assert/strict';
import { memCore, vista, Archivio, verifica, NS } from '../core60.mjs';
import { snapshot, conMeta, somma, daLegacy } from '../lavoro.js';
import { migra, migraMemoria, daIntegrare, backup, elencaBackup, recupera, rollback, valido, CHIAVI_RECOVERY as K } from '../recovery60.mjs';
/** V6.0 Recovery Manager: migrazione dei vecchi archivi (tutte le combinazioni), backup versionati, recupero da archivi danneggiati e scritture interrotte, rollback verificato. */
const fresh = () => ({ drivers: [{ id: 'D1', nome: 'Rossi' }], locations: [], trips: [], tt: {}, locks: {}, sospesi: [], cfg: {}, seq: 1 });
const U = n => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');
const stato = (n, rev = 1) => { const S = fresh(); for (let i = 1; i <= n; i++) S.trips.push({ id: 'V' + String(i).padStart(4, '0'), uid: U(i), uv: 2, cliente: 'C' + i }); return conMeta(snapshot(S), { rev, writer: 'old' }); };
const rotto = d => ({ ...d, trips: d.trips.slice(0, 1) });
const kv = (o = {}) => { const m = new Map(Object.entries(o)); return { m, get: async k => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); } }; };
const obs = n => Array.from({ length: n }, (_, i) => ({ id: 'M' + (i + 1) + '-aaaaa', tipo: 'profilo', dati: { k: 'x' } }));
const snapM = s => JSON.stringify([...s.m]);

test('migrazione: tutte le combinazioni di sorgenti (stato/prev/nonvuoto validi, danneggiati, assenti, localStorage v1) scelgono il documento valido più recente senza toccare i vecchi archivi', async () => {
  const buono = stato(3, 5), vecchio = stato(2, 3), ls = JSON.stringify({ v: 1, trips: [{ id: 'V1', uid: U(9), cliente: 'LS' }], drivers: [], cfg: {}, seq: 2 });
  const casi = [];
  for (const s of ['ok', 'rotto', null]) for (const p of ['ok', 'rotto', null]) for (const n of ['ok', null]) for (const l of [true, false]) casi.push({ s, p, n, l });
  assert.equal(casi.length, 36);
  for (const c of casi) {
    const lavoro = kv({ ...(c.s && { state: c.s === 'ok' ? buono : rotto(buono) }), ...(c.p && { prev: c.p === 'ok' ? vecchio : rotto(vecchio) }), ...(c.n && { nonvuoto: stato(1, 1) }) }), prima = snapM(lavoro), core = memCore();
    const r = await migra(core, { lavoro, memorie: { reale: kv({ obs: obs(4) }) }, ls: () => (c.l ? ls : null), daLegacy });
    const att = c.s === 'ok' ? 3 : c.p === 'ok' ? 2 : c.n ? 1 : c.l ? 1 : 0, st = await core.get(NS.lavoro + 'state');
    if (att === 0) assert.equal(st, undefined, JSON.stringify(c)); else { assert.equal(valido(st).trips.length, att, JSON.stringify(c)); assert.deepEqual(verifica(valido(st)), []); }
    assert.equal(snapM(lavoro), prima, 'vecchio archivio non modificato'); assert.equal((await core.get(NS.memoria + 'reale:obs')).length, 4);
    assert.equal((await migra(core, { lavoro, memorie: {}, ls: () => null })).migrato, false, 'una sola volta');
  }
});
test('migrazione concorrente da più schede: una sola esecuzione, nessuna duplicazione né perdita', async () => {
  const core = memCore(), lavoro = kv({ state: stato(4, 2) }), src = () => ({ lavoro, memorie: { reale: kv({ obs: obs(3) }) }, ls: () => null });
  const r = await Promise.all(Array.from({ length: 10 }, () => migra(core, src()))); assert.equal(r.filter(x => x.migrato).length, 1);
  assert.equal(valido(await core.get(NS.lavoro + 'state')).trips.length, 4); assert.equal((await core.get(NS.memoria + 'reale:obs')).length, 3); assert.equal((await elencaBackup(core)).length, 1);
});
const pulito = ({ stato, obs }) => ({ stato, obs });
test('scheda di una versione precedente ancora aperta: le sue nuove modifiche vengono integrate una sola volta; le osservazioni dimenticate non risorgono', async () => {
  const core = memCore(), lavoro = kv({ state: stato(2, 1) }), mem = kv({ obs: obs(3) }), src = { lavoro, memorie: { reale: mem }, ls: () => null };
  await migra(core, src); assert.deepEqual(pulito(await daIntegrare(core, src)), { stato: null, obs: {} });
  await core.put([[NS.memoria + 'reale:obs', obs(3).slice(0, 1)]]); // la nuova versione dimentica 2 osservazioni
  assert.deepEqual((await daIntegrare(core, src)).obs, {}); assert.equal((await core.get(NS.memoria + 'reale:obs')).length, 1, 'nessuna resurrezione');
  await lavoro.set('state', stato(3, 2)); await mem.set('obs', [...obs(3), { id: 'M9-zzzzz', tipo: 'profilo', dati: {} }]);
  const d = await daIntegrare(core, src); assert.equal(d.stato.trips.length, 3);
  assert.equal(pulito(await daIntegrare(core, src)).stato.trips.length, 3, 'senza commit del chiamante (crash) il marcatore non c\'è: si ripete');
  await core.tx(d.conferma.chiavi, cur => d.conferma.fn(cur)); assert.deepEqual(d.obs.reale.map(o => o.id), ['M9-zzzzz']); assert.ok((await core.get(NS.memoria + 'reale:obs')).some(o => o.id === 'M9-zzzzz'));
  assert.deepEqual(pulito(await daIntegrare(core, src)), { stato: null, obs: {} }, 'integrazione una sola volta');
});
test('memoria: la migrazione per profilo è indipendente e atomica', async () => {
  const core = memCore(); assert.equal(await migraMemoria(core, 'reale-p1', kv({ obs: obs(2) })), true); assert.equal(await migraMemoria(core, 'reale-p1', kv({ obs: obs(5) })), false);
  assert.equal((await core.get(NS.memoria + 'reale-p1:obs')).length, 2); assert.equal(await migraMemoria(core, 'reale-p2', kv({})), true); assert.equal(await core.get(NS.memoria + 'reale-p2:obs'), undefined);
});
test('backup versionati: anello limitato, automatici solo se cambiano o dopo l’intervallo, documenti non validi rifiutati', async () => {
  const core = memCore(); for (let i = 1; i <= 15; i++) await backup(core, stato(i, i), 'prova', { max: 12 }); const e = await elencaBackup(core); assert.equal(e.length, 12); assert.equal(e[0].viaggi, 4); assert.equal(e[11].viaggi, 15);
  assert.equal((await backup(core, stato(15, 15), 'auto', { auto: true, adesso: Date.now() + 1e9 })).fatto, false, 'identico'); assert.equal((await backup(core, stato(16, 16), 'auto', { auto: true, adesso: Date.now() })).fatto, false, 'troppo recente');
  assert.equal((await backup(core, stato(16, 16), 'auto', { auto: true, adesso: Date.now() + 1e9 })).fatto, true); assert.equal((await backup(core, { v: 9 }, 'x')).fatto, false); assert.equal((await elencaBackup(core)).length, 12);
});
test('recupero: 300 scenari di danneggiamento (stato, copie precedenti, backup) scelgono il documento valido più recente; con tutto danneggiato non inventano dati', async () => {
  let s = 12345; const r = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296;
  for (let q = 0; q < 300; q++) {
    const core = memCore(), copie = [['state', 4], ['prev', 3], ['nonvuoto', 2]].map(([k, n]) => [k, n, r()]); const ring = [stato(1, 1), stato(5, 2)];
    const danni = {}; for (const [k, n, x] of copie) { const d = stato(n, n + 10); danni[k] = x < 0.4 ? 'ok' : x < 0.6 ? 'sum' : x < 0.8 ? 'testo' : 'assente'; if (danni[k] === 'assente') continue; await core.put([[NS.lavoro + k, danni[k] === 'ok' ? d : danni[k] === 'sum' ? rotto(d) : 'garbage{']]); }
    const dr = [r() < 0.5, r() < 0.5]; for (let i = 0; i < 2; i++) if (dr[i]) await backup(core, ring[i], 'b'); else { /* nessun backup */ }
    const rec = await recupera(core), attesi = danni.state === 'ok' ? 4 : danni.prev === 'ok' ? 3 : danni.nonvuoto === 'ok' ? 2 : dr[1] ? 5 : dr[0] ? 1 : 0;
    if (attesi === 0) { assert.ok(['nessuno', 'irrecuperabile'].includes(rec.origine), q + rec.origine); assert.equal(rec.snap, null); continue; }
    assert.equal(rec.snap.trips.length, attesi, q + ' ' + rec.origine + JSON.stringify(danni)); assert.deepEqual(verifica(rec.snap), []); assert.equal(rec.riparato, danni.state !== 'ok');
    assert.equal(valido(await core.get(K.stato)).trips.length, attesi, 'stato riparato scritto'); assert.ok((await core.get(K.stato)).rev > 0);
  }
});
test('scrittura interrotta: una transazione che fallisce a metà non lascia stato parziale; l’archivio resta leggibile e recuperabile', async () => {
  const core = memCore(), a = new Archivio(core, { writer: 'A' }), S = fresh(); S.trips.push({ id: 'V0001', uid: U(1), uv: 2 }); await a.salva(S);
  const prima = JSON.stringify([...core.m]); await assert.rejects(core.tx([K.stato, K.prec], () => { throw new Error('interruzione'); })); assert.equal(JSON.stringify([...core.m]), prima);
  const guasto = { ...core, tx: async () => { throw new Error('quota'); } }, b = new Archivio(guasto, { writer: 'B' }); b.lav = vista(guasto, NS.lavoro); await assert.rejects(b.salva(S)); assert.equal(JSON.stringify([...core.m]), prima);
  assert.equal((await recupera(core)).origine, 'stato');
});
test('rollback verificato: ripristina il backup, conserva lo stato precedente come backup, rifiuta backup alterati e ripristina se la verifica fallisce', async () => {
  const core = memCore(), a = new Archivio(core, { writer: 'A' }); await core.put([[K.stato, stato(5, 7)]]); await backup(core, stato(2, 3), 'vecchio'); await backup(core, stato(3, 4), 'v2');
  const r = await rollback(core, 0); assert.equal(r.viaggi, 2); const st = valido(await core.get(K.stato)); assert.equal(st.trips.length, 2); assert.ok(st.rev > 7); const e = await elencaBackup(core); assert.ok(e.some(x => x.motivo === 'prima-rollback' && x.viaggi === 5));
  const ring = await core.get(K.anello); ring[1].snap.trips[0].cliente = 'MANOMESSO'; await core.put([[K.anello, ring]]); await assert.rejects(rollback(core, 1), /alterato/);
  let letture = 0; const prima = await core.get(K.stato), bad = { ...core, get: async k => (k === K.stato && ++letture === 1 ? { v: 2, trips: [] } : core.get(k)) }; await assert.rejects(rollback(bad, 0), /verifica del rollback/);
  assert.deepEqual(await core.get(K.stato), prima, 'stato precedente ripristinato'); await assert.rejects(rollback(core, 99), /inesistente/);
});
