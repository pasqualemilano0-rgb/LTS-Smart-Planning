import test from 'node:test';
import assert from 'node:assert/strict';
import { memCore, Archivio, NS } from '../core60.mjs';
import { snapshot, ripristina, tomba, revocaApprovazione } from '../lavoro.js';
import * as R from '../recovery60.mjs';
import { dimenticaAtomico } from '../appr53.mjs';
/** V6.0.1 Integrità transazionale: ogni test riproduce un difetto della V6.0 (6ad06a99) e verifica la correzione. */
const U = n => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');
const fresh = () => ({ drivers: [{ id: 'D1', nome: 'Rossi' }], locations: [], trips: [], tt: {}, locks: {}, sospesi: [], cfg: {}, seq: 1 });
const viaggio = (n, extra = {}) => ({ id: 'V' + String(n).padStart(4, '0'), uid: U(n), uv: 2, cliente: 'C' + n, ...extra });
/** Core con guasto: la (dopo+1)-esima transazione che scrive fallisce prima di applicare qualsiasi scrittura (come un'interruzione IndexedDB). */
const guasto = (inner, dopo) => { let n = 0; const o = { ...inner, scritture: () => n, tx: (k, fn) => inner.tx(k, cur => { const out = fn(cur); if (out?.length && ++n > dopo) throw new Error('guasto iniettato'); return out; }), put: v => (++n > dopo ? Promise.reject(new Error('guasto iniettato')) : inner.put(v)) }; return o; };
const OBS = 'm:reale:obs', nuovaObs = (id, did, es) => ({ id, tipo: 'profilo', origine: 'reale', did, dati: { cmb: true, es: es.map(x => ({ id: x })) }, ts: 1 });
const unita = 'attacca' in Archivio.prototype;

test('D1 unità di lavoro: eliminare un viaggio e dimenticarne l’apprendimento è tutto-o-niente (interruzione a ogni passo)', async () => {
  for (const dopo of [0, 1, 2]) {
    const base = memCore(), core = guasto(base, 99), A = new Archivio(core, { writer: 'A' }), S = fresh(), t = viaggio(1, { esec: 'completato' }); S.trips.push(t);
    await core.put([[OBS, [nuovaObs('M1', 'did', [t.id])]]]); A.attacca?.(S); await A.salva(S);
    const f = guasto(base, dopo), B = new Archivio(f, { writer: 'B' }); B.attacca?.(S); B.cache = A.cache; B.cache.writer = 'B'; B.mem = 'reale';
    tomba(S, 't', t.uid, t.id); S.trips = [];
    try { if (unita) { [t.uid, t.id].forEach(x => B.oblio.add(x)); await B.salva(S); } else { await B.salva(S); await dimenticaAtomico({ trasforma: fn => f.tx([OBS], c => [[OBS, fn(c[OBS] ?? [])]]), now: () => 1 }, [t.uid, t.id]); } } catch {}
    const st = base.m.get(NS.lavoro + "state"), obs = base.m.get(OBS);
    const tombato = !!st.tomb?.['u:' + t.uid], dimenticato = obs.some(o => o.dati.es?.length === 0);
    assert.equal(tombato, dimenticato, `interruzione dopo ${dopo} scritture: eliminazione e apprendimento devono essere atomici`);
  }
});
test('D1 unità di lavoro: completare un viaggio e registrarne l’apprendimento è tutto-o-niente', async () => {
  const base = memCore(), f = guasto(base, 99), A = new Archivio(f, { writer: 'A' }), S = fresh(), t = viaggio(1); S.trips.push(t); A.attacca?.(S); A.mem = 'reale'; await A.salva(S);
  const g = guasto(base, 1), B = new Archivio(g, { writer: 'A' }); B.cache = A.cache; B.attacca?.(S); B.mem = 'reale'; t.esec = 'completato';
  await B.memoria('reale').update('obs', o => [...(o ?? []), nuovaObs('M2', 'did', [t.id])]).catch(() => {}); await B.salva(S).catch(() => {});
  const st = base.m.get(NS.lavoro + 'state'), completato = st.trips[0].esec === 'completato', appreso = (base.m.get(OBS) ?? []).length > 0;
  assert.equal(completato, appreso, 'apprendimento senza viaggio completato (o viceversa)');
});
test('D2 invarianti: un commit che viola le invarianti è bloccato e non scrive nulla', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), S = fresh(); S.trips.push(viaggio(1), { ...viaggio(2), id: viaggio(1).id }); A.attacca?.(S);
  const r = await A.salva(S); assert.equal(r.ok, false, 'commit non bloccato'); assert.ok(r.violazioni.length); assert.equal(core.m.get(NS.lavoro + 'state'), undefined, 'scrittura avvenuta nonostante le violazioni');
  S.trips[1].id = viaggio(2).id; assert.equal((await A.salva(S)).ok, true, 'sbloccato appena le invarianti tornano valide');
});
test('D2 invarianti: un viaggio eliminato (lapide) ancora presente blocca anche la scrittura della memoria dello stesso commit', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), S = fresh(), t = viaggio(1); S.trips.push(t); S.tomb = { ['u:' + t.uid]: '2031-01-01' }; A.attacca?.(S); A.mem = 'reale';
  await A.memoria('reale').update('obs', o => [...(o ?? []), nuovaObs('M1', 'd', [])]).catch(() => {}); assert.equal(core.m.get(OBS), undefined, 'memoria scritta con stato invalido');
});

const doc = (trips, rev, extra = {}) => { const S = { ...fresh(), drivers: [] }; S.trips = trips; Object.assign(S, extra); return { ...snapshot(S), rev, writer: 'w', id: 'i' + rev }; };
test('D3 rollback: la revisione è controllata dentro la transazione, le eliminazioni non risorgono e lo stato concorrente è conservato nel backup', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), S = fresh(), x = viaggio(1), y = viaggio(2); S.trips.push(x, y); A.attacca?.(S); await A.salva(S);
  await R.backup(core, A.cache.cur, 'prova');
  tomba(S, 't', x.uid, x.id); S.trips = [y]; await A.salva(S);
  const B = new Archivio(core, { writer: 'B' }); await B.leggi(); const SB = fresh(); ripristina(SB, B.cache.cur); SB.trips.push(viaggio(3)); B.attacca?.(SB);
  let iniettato = false; const conc = async keys => { if (!iniettato && keys.includes(NS.lavoro + 'state')) { iniettato = true; await B.salva(SB); } };
  const oTx = core.tx, oPut = core.put; core.tx = async (k, f) => { await conc(k); return oTx(k, f); }; core.put = async v => { await conc(v.map(x => x[0])); return oPut(v); };
  await R.rollback(core, 0).catch(() => {}); core.tx = oTx; core.put = oPut;
  const fin = core.m.get(NS.lavoro + 'state'), ids = fin.trips.map(t => t.id);
  assert.ok(!ids.includes(x.id), 'viaggio eliminato risorto dal rollback'); assert.ok(fin.rev > B.cache.rev, 'revisione non successiva a quella concorrente');
  const anello = core.m.get(NS.backup + 'ring'); assert.ok(anello.some(b => b.motivo === 'prima-rollback' && b.snap.trips.some(t => t.id === viaggio(3).id)), 'modifica concorrente non conservata nel backup di sicurezza');
});
test('D4 backup: comprende anche la memoria logistica ed è verificato dalla somma di controllo', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), S = fresh(); S.trips.push(viaggio(1)); A.attacca?.(S); await A.salva(S); await core.put([[OBS, [nuovaObs('M1', 'd', ['V0001'])]]]);
  await R.backup(core, A.cache.cur, 'prova'); const b = core.m.get(NS.backup + 'ring')[0]; assert.ok(b.mem?.reale?.length === 1, 'memoria assente dal backup');
  await core.put([[OBS, 'danneggiato']]); await R.rollback(core, 0); assert.equal(core.m.get(OBS)?.length, 1, 'memoria non ripristinata');
  const r = core.m.get(NS.backup + 'ring'); r[0].mem.reale.push({ id: 'X' }); core.m.set(NS.backup + 'ring', r); await assert.rejects(R.rollback(core, 0), /alterato/);
});
test('D5 migrazione: lettura fallita del vecchio archivio → nessun marcatore, la migrazione riesce al tentativo successivo', async () => {
  const core = memCore(), legacy = doc([viaggio(1)], 4); let guasta = true;
  const sorg = { lavoro: { get: async k => { if (guasta) throw new Error('lettura'); return k === 'state' ? legacy : null; } }, memorie: { reale: { get: async () => { if (guasta) throw new Error('lettura'); return [nuovaObs('M1', 'd', [])]; } } } };
  await R.migra(core, sorg); assert.equal(core.m.get(NS.meta + 'mig'), undefined, 'marcatore lavoro scritto senza dati'); assert.equal(core.m.get(NS.meta + 'migm:reale'), undefined, 'marcatore memoria scritto senza dati');
  guasta = false; await R.migra(core, sorg); assert.equal(core.m.get(NS.lavoro + 'state')?.trips.length, 1); assert.equal(core.m.get(OBS)?.length, 1);
});
test('D5 migrazione: documento legacy non valido → nessun marcatore; interruzione della transazione → né dati né marcatore', async () => {
  const core = memCore(); await R.migra(core, { lavoro: { get: async () => ({ v: 2, trips: 'x' }) }, memorie: {} }); assert.equal(core.m.get(NS.meta + 'mig'), undefined);
  const base = memCore(), f = guasto(base, 0); await R.migra(f, { lavoro: { get: async k => (k === 'state' ? doc([viaggio(1)], 2) : null) }, memorie: {} }).catch(() => {}); assert.equal(base.m.size, 0);
});
test('D5 migrazione: stato già presente nel nuovo archivio → il vecchio viene integrato (non perso) dal marcatore', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), S = fresh(); S.trips.push(viaggio(9)); A.attacca?.(S); await A.salva(S);
  const sorg = { lavoro: { get: async k => (k === 'state' ? doc([viaggio(1)], 3) : null) }, memorie: {} }; await R.migra(core, sorg); assert.ok(!core.m.get(NS.meta + 'mig').fonti.stato, 'il marcatore dichiara migrato uno stato mai scritto'); const di = await R.daIntegrare(core, sorg);
  assert.ok(di.stato?.trips.some(t => t.uid === U(1)), 'stato legacy perso: non integrato');
});
test('D6 programmazione approvata: il piano è ripristinato per intero; rispetta validità e revoca LTS', () => {
  const S = fresh(), t = viaggio(1); S.trips.push(t); S.assign = { [t.id]: 'D1' }; S.approval = { hash: 'H', at: '2031-01-01T00:00:00.000Z' }; S.plan = { byDriver: [{ driver: { id: 'D1' }, trips: [{ id: t.id }] }], kpi: { x: 1 } }; S.derived = {}; S.pianoApprovato = { hash: 'H', plan: S.plan, derived: {} };
  const sn = JSON.parse(JSON.stringify(snapshot(S))), N = fresh(); ripristina(N, sn); assert.deepEqual(N.pianoApprovato?.plan, S.plan, 'piano approvato non ripristinato');
  const L = fresh(); L.drivers.push({ id: 'LTS1', nome: 'Lts', fonte: 'lts' }); L.trips.push(t); L.assign = { [t.id]: 'LTS1' }; L.approval = S.approval; L.pianoApprovato = S.pianoApprovato; const sl = snapshot(L); assert.equal(sl.prog.approval, null, 'approvazione con autista LTS'); assert.equal(sl.prog.piano ?? null, null, 'piano con autista LTS');
  const V = fresh(); V.trips.push(t); V.assign = S.assign; V.approval = S.approval; V.pianoApprovato = S.pianoApprovato; revocaApprovazione(V, '2031-02-01T00:00:00.000Z'); assert.equal(V.pianoApprovato ?? null, null, 'piano sopravvissuto alla revoca');
  const M = fresh(); M.trips.push(t); const sv = JSON.parse(JSON.stringify(snapshot(S))); sv.prog.piano.hash = 'ALTRO'; ripristina(M, sv); assert.equal(M.pianoApprovato ?? null, null, 'piano con hash diverso dall’approvazione');
});


test('V6.1 residuo A: l’oblio dell’apprendimento resta in sospeso finché la memoria non è leggibile (mai scartato senza effetto)', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), S = fresh(), t = viaggio(1); S.trips.push(t); A.attacca(S); A.mem = 'reale'; await core.put([[OBS, 'danneggiata']]);
  tomba(S, 't', t.uid, t.id); S.trips = []; A.oblio.add(t.uid); A.oblio.add(t.id); assert.equal((await A.salva(S)).ok, true);
  assert.equal(A.oblio.size, 2, 'oblio scartato senza essere applicato');
  await core.put([[OBS, [nuovaObs('M1', 'did', [t.id])]]]); S.cfg = { x: 1 }; await A.salva(S);
  assert.equal(A.oblio.size, 0); assert.ok(core.m.get(OBS).some(o => o.dati.es?.length === 0), 'oblio applicato appena la memoria è valida');
});
test('V6.1 residuo B: la migrazione della memoria non si blocca per una voce legacy non valida (le valide sono copiate, la voce scartata è contata)', async () => {
  const core = memCore(), buona = nuovaObs('M1', 'd', []);
  const f = await R.migraMemoria(core, 'reale', { get: async () => [buona, { senzaId: 1 }] });
  assert.equal(f, true, 'migrazione bloccata'); assert.deepEqual(core.m.get(OBS).map(o => o.id), ['M1']); assert.equal(core.m.get(NS.meta + 'migm:reale').scartate, 1);
});
