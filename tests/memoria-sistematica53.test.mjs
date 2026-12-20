import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoriaAtomica, memAtomico } from '../memoria53.mjs';
import { dimenticaAtomico, potaOrfane, chiaviViaggio, dimenticaInObs } from '../appr53.mjs';
import { snapshot, unisci, salva, carica, tomba } from '../lavoro.js';
import { registra } from '../apprendimento53.mjs';
import { registraAgg, chiaveAgg } from '../aggancio53.mjs';
import { registraCombo, chiaveCombo } from '../multiday53.mjs';
import { registraEsito } from '../predittivo53.mjs';
/** Verifica SISTEMATICA della memoria logistica condivisa: sequenze generate di completamento, modifica, annullamento, cancellazione e sincronizzazione su 2/5/10 schede. Invarianti: (1) nessuna osservazione orfana (viaggio cancellato/annullato) in nessuna categoria; (2) nessuna osservazione perduta per i viaggi completati non toccati da annullamenti; (3) nessun duplicato; (4) schede convergenti. */
const mem = () => { const m = new Map(); return { m, async get(k) { return m.get(k); }, async put(v) { for (const [k, x] of v) m.set(k, structuredClone(x)); }, async tx(ch, fn) { const cur = {}; for (const k of ch) cur[k] = structuredClone(m.get(k)); const o = fn(cur); if (o) for (const [k, x] of o) m.set(k, structuredClone(x)); return o ?? null; } }; };
const condiviso = () => { const m = new Map(), lat = () => new Promise(r => setTimeout(r, Math.random() * 3)); return { async get(k) { await lat(); return structuredClone(m.get(k)); }, async set(k, v) { await lat(); m.set(k, structuredClone(v)); }, async del(k) { m.delete(k); } }; };
const rng = seed => { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; };
const fresh = () => ({ drivers: [], locations: [], trips: [], tt: {}, locks: {}, sospesi: [], cfg: {}, seq: 1 });
const CAT = [
  ['cmp', 'CMP:MSC|ritiro_vuoto|NA', 'ops', (e, k) => registra(e, { azienda: 'MSC', ruolo: 'ritiro_vuoto', struttura: 'NA', data: '2027-01-05', opId: k + ':ritiro_vuoto' }), id => id.replace(/:ritiro_vuoto$/, '')],
  ['agg', chiaveAgg('ACME'), 'es', (e, k) => registraAgg(e, { cliente: 'ACME', id: k, pronti: 1, totali: 2, data: '2027-01-05' }), id => id],
  ['cmb', chiaveCombo('MSC', 'pernotto'), 'es', (e, k) => registraCombo(e, { azienda: 'MSC', tipo: 'pernotto', id: k + '>Z', risparmio: 5, data: '2027-01-05' }), id => id.split('>')[0]],
  ['prd', 'PRD:tempi|*', 'es', (e, k) => registraEsito(e, { id: k, previsto: 60, reale: 66 }), id => id],
];
const testa = (M, k) => M.catalog('profilo', 'did').find(e => e.k === k);
async function impara(M, t) { for (const [flag, k, , reg] of CAT) { const n = reg(testa(M, k), t.uid); if (n) await M.setCatalog('profilo', 'did', { ...n, id: n.k, did: n.k, [flag]: true }, 'reale'); } }
const insiemi = M => Object.fromEntries(CAT.map(([flag, k, lista, , chiave]) => [flag, (M.catalog('profilo', 'did').find(e => e.k === k)?.[lista] ?? []).map(x => chiave(x.id)).sort()]));
async function flush(T) { for (let i = 0; i < 8; i++) { const r = await salva(T.ts, snapshot(T.S), T.cache); if (r && r.conflitto) { unisci(T.S, r.conflitto); T.cache.rev = r.conflitto.rev; continue; } return; } }
async function aggiorna(T) { const s = await carica(T.ts); if (s) { unisci(T.S, s); T.cache.rev = s.rev; } await T.M.sync(); await potaOrfane(T.M, T.S); }
const SEQ = { 2: 334, 5: 333, 10: 333 };
for (const [N, quante] of Object.entries(SEQ)) test(`memoria sistematica con ${N} schede (${quante} sequenze: completamento, modifica, annullamento, cancellazione, sincronizzazione): nessun orfano, nessuna perdita, nessun duplicato, convergenza`, async () => {
  for (let q = 0; q < quante; q++) {
    const r = rng(7919 * +N + q + 1), ts = mem(), ms = condiviso(), at = memAtomico(ms), T = [];
    for (let i = 0; i < +N; i++) T.push({ S: fresh(), cache: { cur: null }, ts, M: await new MemoriaAtomica(at, { origini: ['reale'] }).load() });
    const completi = new Set(), toccati = new Set(), log = []; let n = 0;
    for (let passo = 0; passo < 22; passo++) {
      const ti = Math.floor(r() * T.length), t = T[ti], x = r(), vivi = t.S.trips, v = vivi.length ? vivi[Math.floor(r() * vivi.length)] : null;
      if (x < 0.2) vivi.push({ id: 'V' + String(1 + Math.floor(r() * 6)).padStart(4, '0'), uid: '00000000-0000-4000-a000-' + String(q).padStart(5, '0') + String(n++).padStart(7, '0'), uv: 2, cliente: 'C', compagnia: 'MSC', data: '2027-01-05' });
      else if (x < 0.42 && v && v.esec !== 'completato') { log.push(`T${ti} completa ${v.uid.slice(-7)}`); v.esec = 'completato'; v.tsFine = Date.now() + passo; delete v.undone53; await impara(t.M, v); completi.add(v.uid); }
      else if (x < 0.52 && v?.esec === 'completato') { log.push(`T${ti} annulla ${v.uid.slice(-7)}`); delete v.esec; delete v.tsFine; v.undone53 = Date.now(); toccati.add(v.uid); await dimenticaAtomico(t.M, chiaviViaggio(v)); }
      else if (x < 0.62 && v) { log.push(`T${ti} cancella ${v.uid.slice(-7)}`); vivi.splice(vivi.indexOf(v), 1); tomba(t.S, 't', v.uid, v.id); toccati.add(v.uid); await dimenticaAtomico(t.M, chiaviViaggio(v)); }
      else if (x < 0.70 && v?.esec === 'completato') { log.push(`T${ti} modifica ${v.uid.slice(-7)}`); v.cliente += '*'; await dimenticaAtomico(t.M, chiaviViaggio(v)); await impara(t.M, v); }
      else if (x < 0.85) { log.push(`T${ti} flush`); await flush(t); } else { log.push(`T${ti} aggiorna`); await aggiorna(t); }
    }
    for (let g = 0; g < 3; g++) for (const t of T) { await flush(t); await aggiorna(t); }
    const fin = await new MemoriaAtomica(at, { origini: ['reale'] }).load(), S0 = T[0].S, ok = new Set(S0.trips.filter(v => v.esec === 'completato').map(v => v.uid)), I = insiemi(fin);
    for (const [flag, , , , ] of CAT) {
      assert.equal(new Set(I[flag]).size, I[flag].length, `seq ${q} ${flag}: duplicati`);
      for (const u of I[flag]) assert.ok(ok.has(u), `seq ${q} ${flag}: osservazione orfana ${u} (viaggio cancellato/annullato o non completato) ${JSON.stringify(log)} stato=${JSON.stringify(S0.trips.filter(v => v.uid === u).map(v => [v.esec, v.undone53]))}`);
      for (const u of ok) if (!toccati.has(u)) assert.ok(I[flag].includes(u), `seq ${q} ${flag}: osservazione perduta ${u}`);
    }
    for (const t of T) assert.deepEqual(insiemi(t.M), I, `seq ${q}: scheda non convergente`);
  }
});
test('rimozione dall\'archivio aggiornato: una scheda con catalogo locale obsoleto elimina comunque le osservazioni (nessuna dipendenza dal catalogo locale)', async () => {
  const at = memAtomico(condiviso()), A = await new MemoriaAtomica(at, {}).load(), B = await new MemoriaAtomica(at, {}).load();
  await impara(A, { uid: 'U1' }); await impara(A, { uid: 'U2' }); assert.deepEqual(insiemi(B).prd, [], 'B non ha ancora sincronizzato');
  await dimenticaAtomico(B, ['U1']); await A.sync(); await B.sync(); for (const M of [A, B]) assert.deepEqual(insiemi(M), { cmp: ['U2'], agg: ['U2'], cmb: ['U2'], prd: ['U2'] });
  assert.equal(dimenticaInObs([], ['U1']).length, 0);
});
