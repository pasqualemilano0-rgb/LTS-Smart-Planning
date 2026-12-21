import test from 'node:test';
import assert from 'node:assert/strict';
import { memCore, vista, Archivio, verifica, ripara, NS } from '../core60.mjs';
import { snapshot, ripristina, tomba, clona, revocaApprovazione, unisci } from '../lavoro.js';
import { MemoriaAtomica } from '../memoria53.mjs';
import { dimenticaAtomico, potaOrfane, chiaviViaggio } from '../appr53.mjs';
import { registra } from '../apprendimento53.mjs';
import { valido } from '../recovery60.mjs';
/** V6.0 Data Core: archivio unico transazionale, invarianti, concorrenza e 10.000 operazioni generate (inserimento, modifica, duplicazione, eliminazione, importazione, approvazione/revoca, completamento) su 2, 5 e 10 schede. */
const fresh = () => ({ drivers: [{ id: 'D1', nome: 'Rossi' }], locations: [], trips: [], tt: {}, locks: {}, sospesi: [], cfg: {}, seq: 1 });
const rng = seed => { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; };
const U = n => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');

test('vista: i prefissi isolano gli spazi e una transazione unica scrive atomicamente più spazi (o nessuno)', async () => {
  const c = memCore(), a = vista(c, NS.lavoro), m = vista(c, NS.memoria + 'reale:');
  await a.put([['k', 1]]); await m.set('k', 2); assert.equal(await a.get('k'), 1); assert.equal(await m.get('k'), 2);
  await c.tx([NS.lavoro + 'k', NS.memoria + 'reale:k'], cur => [[NS.lavoro + 'k', cur[NS.lavoro + 'k'] + 10], [NS.memoria + 'reale:k', cur[NS.memoria + 'reale:k'] + 10]]);
  assert.deepEqual([await a.get('k'), await m.get('k')], [11, 12]);
  await assert.rejects(c.tx(['x'], () => { throw new Error('boom'); })); assert.equal(await c.get('x'), undefined);
  assert.equal(await m.update('k', v => v + 1), 13);
});

test('verifica/ripara: uid duplicati, viaggio eliminato presente, riferimenti orfani, approvazione revocata', () => {
  const t = (id, uid) => ({ id, uid, uv: 2 });
  const s = { trips: [t('V1', U(1)), t('V2', U(1)), t('V3', U(3))], sospesi: [], tomb: { ['u:' + U(3)]: 'x' }, locks: { V9: {} }, prog: { assign: { V9: 'D1', V1: 'D1' }, conf53: { V8: 'a' }, approval: { hash: 'h', at: '2030-01-01' }, revocata: '2030-02-01' } };
  const v = verifica(s); for (const re of [/uid duplicato/, /eliminato ancora presente/, /blocco orfano/, /assegnazione orfana/, /conferma orfana/, /revocata ancora presente/]) assert.ok(v.some(x => re.test(x)), String(re));
  const r = ripara(s); assert.equal(r.rimossi, 4); assert.deepEqual(Object.keys(r.snap.prog.assign), ['V1']); assert.equal(r.snap.prog.approval, null);
});

test('programmazione approvata: sopravvive a salvataggio e riapertura; la revoca successiva non rinasce da una scheda vecchia', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), B = new Archivio(core, { writer: 'B' }), SA = fresh(), SB = fresh();
  SA.trips.push({ id: 'V0001', uid: U(1), uv: 2, cliente: 'X' }); SA.approval = { hash: 'h1', at: '2031-01-01T00:00:00.000Z' }; SA.assign = { V0001: 'D1' }; SA.conf53 = { V0001: 'firma' };
  await A.salva(SA); await B.leggi(); ripristina(SB, B.cache.cur); assert.equal(SB.approval?.hash, 'h1'); assert.deepEqual(SB.assign, { V0001: 'D1' }); assert.deepEqual(SB.conf53, { V0001: 'firma' });
  revocaApprovazione(SB, '2031-01-02T00:00:00.000Z'); await B.salva(SB); await A.aggiorna(SA); assert.equal(SA.approval, null, 'revoca propagata');
  SA.approval = { hash: 'h1', at: '2031-01-01T00:00:00.000Z' }; await A.salva(SA); await B.aggiorna(SB); assert.equal(SB.approval, null, 'approvazione precedente alla revoca non rinasce');
  SB.approval = { hash: 'h2', at: '2031-01-03T00:00:00.000Z' }; await B.salva(SB); await A.aggiorna(SA); assert.equal(SA.approval?.hash, 'h2', 'nuova approvazione successiva alla revoca');
  const C = new Archivio(core, { writer: 'C' }), SC = fresh(); await C.leggi(); ripristina(SC, C.cache.cur); assert.equal(SC.approval?.hash, 'h2');
});

test('programmazione approvata: l’eliminazione di un viaggio toglie assegnazioni e conferme (nessun riferimento orfano)', async () => {
  const core = memCore(), A = new Archivio(core, { writer: 'A' }), S = fresh();
  S.trips.push({ id: 'V0001', uid: U(1), uv: 2 }, { id: 'V0002', uid: U(2), uv: 2 }); S.approval = { hash: 'h', at: '2031-01-01T00:00:00.000Z' }; S.assign = { V0001: 'D1', V0002: 'D1' }; S.conf53 = { V0001: 'a', V0002: 'b' };
  tomba(S, 't', U(2), 'V0002'); S.trips.splice(1, 1); const r = await A.salva(S); assert.deepEqual(r.violazioni, []);
  const st = await A.leggi(); assert.deepEqual(Object.keys(st.prog.assign), ['V0001']); assert.deepEqual(Object.keys(st.prog.conf53), ['V0001']);
});

const SEQ = { 2: 134, 5: 133, 10: 133 }, PASSI = 25; let OPS = 0, CK = 0;
for (const [N, quante] of Object.entries(SEQ)) test(`${N} schede, ${quante} sequenze × ${PASSI} operazioni generate: nessuna perdita, duplicazione o resurrezione; approvazione e memoria coerenti; schede convergenti`, async () => {
  for (let q = 0; q < quante; q++) {
    const r = rng(104729 * +N + q + 1), core = memCore(), T = [], creati = new Set(), eliminati = new Set(); let n = 0, ap = 0;
    for (let i = 0; i < +N; i++) { const arch = new Archivio(core, { writer: 'W' + i }), S = fresh(); T.push({ S, arch, M: null, storia: [] }); }
    for (const t of T) t.M = await new MemoriaAtomica(t.arch.memoria('reale'), { origini: ['reale'] }).load();
    const memCmp = async (t, v) => { const k = 'CMP:MSC|ritiro_vuoto|NA', e = t.M.catalog('profilo', 'did').find(x => x.k === k), nn = registra(e, { azienda: 'MSC', ruolo: 'ritiro_vuoto', struttura: 'NA', data: '2027-01-05', opId: v.uid + ':ritiro_vuoto' }); if (nn) await t.M.setCatalog('profilo', 'did', { ...nn, id: nn.k, did: nn.k, cmp: true }, 'reale'); };
    for (let passo = 0; passo < PASSI; passo++) {
      const t = T[Math.floor(r() * T.length)], S = t.S, x = r(), vivi = S.trips, v = vivi.length ? vivi[Math.floor(r() * vivi.length)] : null; OPS++;
      if (x < 0.18) { const uid = U(q * 1000 + n++); S.trips.push({ id: 'V' + String(S.seq++).padStart(4, '0'), uid, uv: 2, cliente: 'C' + n, esec: undefined }); creati.add(uid); }
      else if (x < 0.30 && v) { v.cliente += '*'; }
      else if (x < 0.38 && v) { const c = clona(v, 'V' + String(S.seq++).padStart(4, '0')); c.uid = U(q * 1000 + n++); S.trips.push(c); creati.add(c.uid); }
      else if (x < 0.48 && v) { S.trips.splice(S.trips.indexOf(v), 1); tomba(S, 't', v.uid, v.id); eliminati.add(v.uid); await dimenticaAtomico(t.M, chiaviViaggio(v)); }
      else if (x < 0.56 && v && v.esec !== 'completato') { v.esec = 'completato'; await memCmp(t, v); }
      else if (x < 0.64 && t.storia.length) { const o = T[Math.floor(r() * T.length)].storia; if (o.length) ripristina(S, structuredClone(o[Math.floor(r() * o.length)])); }
      else if (x < 0.70) { S.approval = { hash: 'h' + ++ap, at: new Date(Date.UTC(2040, 0, 1) + (++CK) * 1000).toISOString() }; S.assign = Object.fromEntries(S.trips.map(z => [z.id, 'D1'])); S.conf53 = { ...S.assign }; }
      else if (x < 0.74) revocaApprovazione(S, new Date(Date.UTC(2040, 0, 1) + (++CK) * 1000).toISOString());
      else if (x < 0.88) { const rep = await t.arch.salva(S); t.storia.push(structuredClone(snapshot(S))); if (t.storia.length > 4) t.storia.shift(); assert.ok(rep.ok); }
      else { await t.arch.aggiorna(S); await t.M.sync(); await potaOrfane(t.M, S); }
    }
    let giri = 0; for (; giri < 30; giri++) { let scritto = 0; for (const t of T) { const r = await t.arch.salva(t.S); if (r.snap) scritto++; await t.arch.aggiorna(t.S); await t.M.sync(); await potaOrfane(t.M, t.S); } if (!scritto && giri > 1) break; }
    assert.ok(giri < 30, `seq ${q}: nessuna quiescenza (le schede continuano a riscriversi a vicenda)`);
    const vis = t => t.S.trips.map(z => z.uid).sort(), ref = vis(T[0]), msg = `seq ${q}`;
    for (const t of T) { assert.deepEqual(vis(t), ref, msg + ': schede non convergenti'); assert.deepEqual(verifica(snapshot(t.S)), [], msg + ': invarianti'); }
    assert.equal(new Set(ref).size, ref.length, msg + ': uid duplicati');
    for (const u of ref) assert.ok(!eliminati.has(u), msg + ': viaggio eliminato risorto ' + u);
    for (const u of creati) if (!eliminati.has(u)) assert.ok(ref.includes(u), msg + ': viaggio perduto ' + u);
    const st = await T[0].arch.leggi(); assert.ok(valido(st), msg + ': stato archiviato non valido'); assert.deepEqual(verifica(st), []);
    const ap0 = T[0].S.approval; for (const t of T) assert.equal(JSON.stringify(t.S.approval ?? null), JSON.stringify(ap0 ?? null), msg + ': approvazione divergente');
  }
});
test('conteggio operazioni generate ≥ 10.000', () => assert.ok(OPS >= 10000, 'operazioni: ' + OPS));

test('revoca LTS: assegnazioni a autisti derivati da LTS cadono con l’approvazione; quelle a dati propri restano', () => {
  const S = fresh(); S.drivers.push({ id: 'L1', nome: 'Autista LTS', fonte: 'lts' }); S.trips.push({ id: 'V0001', uid: U(1), uv: 2, cliente: 'X' }, { id: 'V0002', uid: U(2), uv: 2, cliente: 'Y' });
  S.assign = { V0001: 'D1', V0002: 'L1' }; S.conf53 = { V0001: 'a', V0002: 'b' }; S.approval = { hash: 'h', at: '2031-01-01T00:00:00.000Z' };
  const sn = snapshot(S); assert.deepEqual(sn.prog.assign, { V0001: 'D1' }); assert.equal(sn.prog.approval, null, 'approvazione non più valida: dati LTS revocati'); assert.ok(!JSON.stringify(sn).includes('Autista LTS'));
  S.assign = { V0001: 'D1' }; const ok = snapshot(S); assert.equal(ok.prog.approval.hash, 'h'); assert.deepEqual(verifica(ok), []);
});

test('quiescenza: due schede con gli stessi dati in ordine diverso non si riscrivono a vicenda (confronto indipendente dall’ordine)', async () => {
  const core = memCore(), a = new Archivio(core, { writer: 'A' }), b = new Archivio(core, { writer: 'B' }), SA = fresh(), SB = fresh(); const t = n => ({ id: 'V000' + n, uid: U(n), uv: 2, cliente: 'C' + n });
  SA.trips.push(t(1), t(2), t(3)); for (let i = 0; i < 3; i++) for (const [x, S] of [[a, SA], [b, SB]]) { await x.salva(S); await x.aggiorna(S); } assert.deepEqual(SB.trips.map(x => x.uid), SA.trips.map(x => x.uid)); SB.trips.reverse(); const r = await b.salva(SB); assert.equal(r.snap, undefined, 'nessuna scrittura per solo cambio d’ordine'); SA.trips.reverse(); assert.equal((await a.salva(SA)).snap, undefined);
  let scritture = 0; for (let i = 0; i < 6; i++) { for (const [x, S] of [[a, SA], [b, SB]]) { if ((await x.salva(S)).snap) scritture++; await x.aggiorna(S); } } assert.equal(scritture, 0);
});
