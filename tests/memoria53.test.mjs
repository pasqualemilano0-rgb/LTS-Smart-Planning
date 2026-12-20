import test from 'node:test';
import assert from 'node:assert/strict';
import { Memory, memStore } from '../memory.js';
import { MemoriaAtomica, memAtomico, unisci3 } from '../memoria53.mjs';
import { registra, annulla } from '../apprendimento53.mjs';
import { registraAgg, dimenticaAgg } from '../aggancio53.mjs';
import { registraCombo, dimenticaCombo } from '../multiday53.mjs';
import { registraEsito } from '../predittivo53.mjs';
/** Memoria logistica condivisa da più schede: nessuna perdita di osservazioni né sovrascrittura da cataloghi obsoleti, per tutte le categorie. Archivio condiviso con latenza asimmetrica per forzare gli interleaving. */
const condiviso = () => { const m = new Map(); const lat = () => new Promise(r => setTimeout(r, Math.random() * 6)); return { async get(k) { await lat(); return structuredClone(m.get(k)); }, async set(k, v) { await lat(); m.set(k, structuredClone(v)); }, async del(k) { m.delete(k); } }; };
const schede = async (Cls, n = 2) => { const st = condiviso(), at = memAtomico(st), v = []; for (let i = 0; i < n; i++) v.push(await new Cls(Cls === Memory ? st : at, { origini: ['reale'] }).load()); return { st, v }; };
const testa = (M, k) => M.catalog('profilo', 'did').find(e => e.k === k);
const salva = (M, e, extra) => M.setCatalog('profilo', 'did', { ...e, id: e.k, did: e.k, ...extra }, 'reale');
const CAT = {
  cmp: { k: 'CMP:MSC|ritiro_vuoto|NA', extra: { cmp: true }, lista: 'ops', reg: (e, i) => registra(e, { azienda: 'MSC', ruolo: 'ritiro_vuoto', struttura: 'NA', data: '2027-01-0' + i, opId: 'V' + i + ':ritiro' }), id: i => 'V' + i + ':ritiro', del: (e, i) => annulla(e, 'V' + i + ':ritiro') },
  agg: { k: 'AGG:ACME', extra: { agg: true }, lista: 'es', reg: (e, i) => registraAgg(e, { cliente: 'ACME', id: 'A' + i, pronti: 1, totali: 3, data: '2027-01-0' + i }), id: i => 'A' + i, del: (e, i) => dimenticaAgg(e, ['A' + i]) },
  cmb: { k: 'CMB:MSC|pernotto', extra: { cmb: true }, lista: 'es', reg: (e, i) => registraCombo(e, { azienda: 'MSC', tipo: 'pernotto', id: 'A' + i + '>B' + i, risparmio: 5, data: '2027-01-0' + i }), id: i => 'A' + i + '>B' + i, del: (e, i) => dimenticaCombo(e, ['A' + i]) },
  prd: { k: 'PRD:tempi|*', extra: { prd: true }, lista: 'es', reg: (e, i) => registraEsito(e, { id: 'V' + i, previsto: 60, reale: 66 }), id: i => 'V' + i, del: (e, i) => ({ ...e, es: e.es.filter(x => x.id !== 'V' + i) }) },
};
for (const [nome, C] of Object.entries(CAT)) {
  const scrivi = async (M, i) => { const n = C.reg(testa(M, C.k), i); await salva(M, n, C.extra); };
  test(`memoria: ${nome} — registrazioni simultanee da due schede (cataloghi obsoleti) non si perdono; con la memoria precedente SÌ`, async () => {
    for (const [Cls, atteso] of [[Memory, false], [MemoriaAtomica, true]]) {
      const { v: [A, B] } = await schede(Cls); await Promise.all([scrivi(A, 1), scrivi(B, 2)]);
      const C0 = await new Memory(A.store.get ? A.store : A.store, { origini: ['reale'] }).load(), ids = (testa(C0, C.k)?.[C.lista] ?? []).map(x => x.id);
      assert.equal(ids.includes(C.id(1)) && ids.includes(C.id(2)), atteso, Cls.name + ' ' + ids);
    }
  });
  test(`memoria: ${nome} — annullamento in una scheda e aggiunta nell'altra: l'annullamento resta, l'aggiunta non si perde; stessa osservazione da due schede non si duplica`, async () => {
    const { v: [A, B] } = await schede(MemoriaAtomica); await scrivi(A, 1); await B.sync(); await scrivi(B, 3);
    await Promise.all([salva(A, C.del(testa(A, C.k), 1), C.extra), scrivi(B, 2)]); await A.sync(); await B.sync();
    for (const M of [A, B]) { const ids = testa(M, C.k)[C.lista].map(x => x.id); assert.ok(!ids.includes(C.id(1)), 'annullata'); assert.ok(ids.includes(C.id(2)) && ids.includes(C.id(3))); }
    await Promise.all([scrivi(A, 4), scrivi(B, 4)]); await A.sync(); await B.sync(); assert.equal(testa(A, C.k)[C.lista].filter(x => x.id === C.id(4)).length, 1, 'nessun duplicato');
    assert.deepEqual(testa(A, C.k)[C.lista].map(x => x.id).sort(), testa(B, C.k)[C.lista].map(x => x.id).sort(), 'schede convergenti');
  });
}
test('memoria: osservazioni semplici, correzioni e annullamenti da più schede convergono senza perdite', async () => {
  const { v: [A, B, C] } = await schede(MemoriaAtomica, 3);
  await Promise.all([A.add({ tipo: 'ritardo', origine: 'reale', causa: 'porto', porto: 'NA', minuti: 10 }), B.add({ tipo: 'ritardo', origine: 'reale', causa: 'porto', porto: 'NA', minuti: 20 }), C.add({ tipo: 'ritardo', origine: 'reale', causa: 'porto', porto: 'SA', minuti: 30 })]);
  for (const M of [A, B, C]) await M.sync(); assert.deepEqual([A, B, C].map(M => M.obs.length), [3, 3, 3]);
  const id = A.obs[0].id; await Promise.all([A.correct(id, { minuti: 99 }), B.purge('ritardo').catch(() => {})]); for (const M of [A, B, C]) await M.sync();
  assert.ok([A, B, C].every(M => M.obs.filter(o => o.tipo === 'ritardo').every(o => o.annullata)), 'purge (annullamento) vince'); assert.deepEqual([A, B, C].map(M => M.obs.length), [A, B, C].map(() => A.obs.length));
});
test('memoria: ripristino/sostituzione esplicita dell\'intero archivio resta una sostituzione; scritture durante il salvataggio non si perdono', async () => {
  const { v: [A, B] } = await schede(MemoriaAtomica); await A.add({ tipo: 'ritardo', origine: 'reale', causa: 'porto', porto: 'NA', minuti: 1 }); await B.sync();
  A.obs = []; await A.save(); assert.equal(A.obs.length, 0, 'sostituzione');
  const p = A.add({ tipo: 'ritardo', origine: 'reale', causa: 'porto', porto: 'NA', minuti: 2 }), q = A.add({ tipo: 'ritardo', origine: 'reale', causa: 'porto', porto: 'NA', minuti: 3 }); await Promise.all([p, q]); await A.sync(); assert.equal(A.obs.length, 2);
});
test('unisci3: liste per id, rimozioni di entrambe le parti, scalari con locale vincente', () => {
  assert.deepEqual(unisci3({ es: [{ id: 1 }, { id: 2 }], n: 1 }, { es: [{ id: 1 }, { id: 2 }, { id: 3 }], n: 5 }, { es: [{ id: 2 }, { id: 4 }], n: 1 }), { es: [{ id: 2 }, { id: 4 }, { id: 3 }], n: 5 });
});
