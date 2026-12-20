import test from 'node:test';
import assert from 'node:assert/strict';
import { snapshot, sanitize, ripristina, unisci, salva, carica, tomba, clona, CHIAVI, marca } from '../lavoro.js';
/** Verifica SISTEMATICA delle invarianti di integrità dei dati di lavoro (identità, cancellazioni, importazioni, ripristini, concorrenza), non singoli casi. */
const lavoro = () => { const S = fresh(); S.locations.push({ id: 'M1', nome: 'Deposito Manuale', tipo: 'deposito' }); S.drivers.push({ id: 'D1', nome: 'Verdi Paolo', base: 'NA', formati: ['40'], compagnie: [] }); S.trips.push({ id: 'V1', ritiro: 'M1', destinazione: 'NA', riconsegna: 'NA' }); S.locks.V1 = { autista: 'D1' }; S.seq = 2; return S; };
const mem = () => { const m = new Map(); return { m, async get(k) { return m.get(k); }, async put(v) { for (const [k, x] of v) m.set(k, structuredClone(x)); }, async tx(ch, fn) { const cur = {}; for (const k of ch) cur[k] = structuredClone(m.get(k)); const o = fn(cur); if (o) for (const [k, x] of o) m.set(k, structuredClone(x)); return o ?? null; } }; };
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const fresh = () => ({ drivers: [], locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto' }], trips: [], tt: {}, locks: {}, sospesi: [], cfg: {}, seq: 1 });
const leg = (trips, o = {}) => ({ v: 2, salvato: '2026-11-01', tomb: {}, cfg: {}, locations: [], tt: {}, drivers: [], sospesi: [], locks: {}, seq: 100, ...o, trips: trips.map(([id, uid, c]) => ({ id, ...(uid ? { uid } : {}), cliente: c, data: '2027-01-10', ora: '08:00' })) });
const vista = S => JSON.stringify(S.trips.map(t => [t.uid, t.cliente]).sort());
const chiaviViaggi = S => S.trips.map(t => t.uid + '|' + t.cliente).sort();
const perm = a => (a.length <= 1 ? [a] : a.flatMap((x, i) => perm([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p])));
const D = '2026-12-01T00:00:00.000Z';
const SNAP = () => [
  leg([['V1', U(500), 'ACME'], ['V2', U(500), 'BETA'], ['V3', U(500), 'GAMMA'], ['V4', U(501), 'DELTA']]),
  leg([['V2', U(500), 'BETA']]),
  { ...leg([['V1', null, 'ACME'], ['V2', null, 'BETA'], ['V5', null, 'EPSILON']]), v: 1 },
  leg([['V3', U(500), 'GAMMA'], ['V4', U(501), 'DELTA']], { tomb: { ['t:' + U(500)]: D } }),
  leg([['V6', U(777), 'ZETA']], { tomb: { ['t:' + U(501)]: D } }),
];
const LOCALI = { vuoto: () => fresh(), conV3: () => { const S = fresh(); S.trips.push({ id: 'V3', uid: U(500), cliente: 'GAMMA' }); return S; }, conSibling: () => { const S = fresh(); S.trips.push({ id: 'V2', uid: U(500), cliente: 'BETA' }); S.tomb = { ['t:' + U(500)]: D }; return S; } };
test('permutazioni: tutti gli ordini di importazione/ripristino di snapshot legacy (uid duplicati, lapidi, senza uid) danno lo stesso insieme di viaggi, idempotente', () => {
  for (const [nome, mk] of Object.entries(LOCALI)) {
    const viste = new Set(); let n = 0;
    for (const ordine of perm([0, 1, 2, 3, 4])) {
      const S = mk(); for (const i of ordine) ripristina(S, SNAP()[i]); const a = vista(S);
      for (const i of ordine) ripristina(S, SNAP()[i]); assert.equal(vista(S), a, nome + ': importazione ripetuta idempotente ' + ordine);
      assert.equal(new Set(S.trips.map(t => t.uid)).size, S.trips.length, 'uid unici'); assert.equal(new Set(S.trips.map(t => t.id)).size, S.trips.length, 'numerazioni uniche');
      viste.add(a); n++;
    }
    assert.equal(viste.size, 1, nome + ': ' + viste.size + ' risultati diversi su ' + n + ' permutazioni');
  }
});
test('identità legacy stabile: stesso (uid, numerazione) → stesso uid in qualunque snapshot, ordine o composizione; marcatore evita una seconda derivazione', () => {
  const tutti = SNAP().map(x => sanitize(x)), uid = (s, id) => s.trips.find(t => t.id === id)?.uid;
  assert.equal(uid(tutti[0], 'V2'), uid(tutti[1], 'V2'), 'V2 in snapshot di composizione diversa'); assert.equal(uid(tutti[0], 'V3'), uid(tutti[3], 'V3')); assert.equal(uid(tutti[0], 'V4'), uid(tutti[3], 'V4'));
  assert.notEqual(uid(tutti[0], 'V1'), uid(tutti[0], 'V2')); assert.notEqual(uid(tutti[0], 'V1'), uid(tutti[2], 'V1'), 'senza uid ≠ con uid');
  const due = sanitize({ ...tutti[0], sum: undefined }); assert.deepEqual(due.trips.map(t => t.uid), tutti[0].trips.map(t => t.uid), 'idempotente');
});
test('cancellazioni conservate nella migrazione: lapide legacy con sopravvissuto, lapide nuova, backup v1 senza uid; blocchi e assegnazioni dei cancellati rimossi', () => {
  const S = fresh(); ripristina(S, SNAP()[0]); const v1 = S.trips.find(t => t.id === 'V1'); S.locks = { V1: { autista: 'D1' }, V2: { autista: 'D2' } }; S.assign = { V1: 'D1' };
  tomba(S, 't', v1.uid, v1.id); unisci(S, { ...sanitize(SNAP()[0]), sum: undefined }); assert.ok(!S.trips.some(t => t.id === 'V1' && t.lu === U(500)), 'cancellato non ricompare dal vecchio backup');
  ripristina(S, SNAP()[3]); assert.ok(!S.trips.some(t => t.uid === v1.uid)); assert.ok(S.trips.some(t => t.id === 'V3'), 'il sopravvissuto resta'); assert.ok(!S.trips.some(t => t.id === 'V2' && t.lu === U(500)), 'lapide legacy: i duplicati cancellati non tornano');
  assert.equal(S.locks.V1, undefined); assert.equal(S.assign.V1, undefined, 'associazioni dei cancellati rimosse');
  const vecchio = { ...SNAP()[2] }; ripristina(S, vecchio); assert.ok(!S.trips.some(t => t.id === 'V1' && t.lu === ''), 'backup v1 senza uid: nessuna resurrezione');
});
test('resurrezione/duplicazione da vecchi backup: cancellare un viaggio nuovo e reimportare un backup che lo contiene non lo ripristina né lo duplica', () => {
  const S = fresh(); ripristina(S, SNAP()[1]); const t = S.trips[0]; const backup = snapshot(S);
  tomba(S, 't', t.uid, t.id); S.trips = []; ripristina(S, backup); ripristina(S, SNAP()[1]); assert.equal(S.trips.length, 0);
  const T = fresh(); ripristina(T, backup); ripristina(T, backup); ripristina(T, SNAP()[1]); assert.equal(T.trips.length, 1, 'nessuna duplicazione tra backup nuovo e legacy dello stesso viaggio');
});
/* ——— sequenze generate: N schede concorrenti su un archivio condiviso ——— */
const rng = seed => { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; };
const scheda = store => ({ S: fresh(), cache: { cur: null }, store });
async function flush(T) { for (let i = 0; i < 8; i++) { const r = await salva(T.store, snapshot(T.S), T.cache); if (r && r.conflitto) { unisci(T.S, r.conflitto); T.cache.rev = r.conflitto.rev; continue; } return; } throw new Error('flush non converge'); }
async function aggiorna(T) { const s = await carica(T.store); if (s) { unisci(T.S, s); T.cache.rev = s.rev; } }
const nuovoId = S => { let n = Math.max(+S.seq || 1, 1); while ([...S.trips, ...S.sospesi].some(t => t.id === 'V' + String(n).padStart(4, '0'))) n++; S.seq = n + 1; return 'V' + String(n).padStart(4, '0'); };
/** Storia legacy di un vecchio dispositivo: viaggi aggiunti, duplicati (stesso uid), cancellati con lapide `t:`; ogni passo produce uno snapshot (vecchio backup). */
function storiaLegacy(r) {
  const live = []; const tomb = {}, snaps = []; let n = 1; const bk = (v = 2) => snaps.push({ v, salvato: '2026-10-' + String(snaps.length + 1).padStart(2, '0'), tomb: { ...tomb }, cfg: {}, locations: [], tt: {}, drivers: [], sospesi: [], locks: {}, seq: n + 1, trips: live.map(x => ({ ...x })) });
  for (let i = 0, k = 3 + Math.floor(r() * 6); i < k; i++) {
    const q = r();
    if (q < 0.45 || !live.length) live.push({ id: 'V' + n++, uid: U(900 + Math.floor(r() * 4)), cliente: 'L' + n, data: '2027-01-10', ora: '08:00' });
    else if (q < 0.7) { const o = live[Math.floor(r() * live.length)]; live.push({ ...o, id: 'V' + n++, cliente: 'L' + n }); }
    else { const j = Math.floor(r() * live.length), [d] = live.splice(j, 1); tomb['t:' + d.uid] = D; }
    bk();
  }
  return { snaps, finale: live };
}
const SEQ = { 2: 334, 5: 333, 10: 333 };
for (const [N, quante] of Object.entries(SEQ)) {
  test(`sequenze generate con ${N} schede concorrenti (${quante} sequenze: inserimento, modifica, duplicazione, cancellazione, importazione di vecchi backup, ripristino): convergenza, nessuna perdita, nessuna resurrezione, nessun duplicato`, async () => {
    for (let q = 0; q < quante; q++) {
      const r = rng(1000 * +N + q + 1), st = mem(), T = Array.from({ length: +N }, () => scheda(st)), eliminati = new Set(), creati = new Set(), { snaps } = storiaLegacy(r);
      for (let passo = 0; passo < 24; passo++) {
        const t = T[Math.floor(r() * T.length)], x = r();
        if (x < 0.18) { const id = nuovoId(t.S), uid = '00000000-0000-4000-9000-' + String(q * 100 + passo).padStart(6, '0') + String(N).padStart(6, '0'); t.S.trips.push({ id, uid, uv: 2, cliente: 'N' + uid.slice(-8), data: '2027-02-01', ora: '09:00' }); creati.add(uid); }
        else if (x < 0.30 && t.S.trips.length) { const v = t.S.trips[Math.floor(r() * t.S.trips.length)]; v.cliente = v.cliente.replace(/\*?$/, '*'); }
        else if (x < 0.42 && t.S.trips.length) { const v = t.S.trips[Math.floor(r() * t.S.trips.length)], c = clona(v, nuovoId(t.S)); t.S.trips.push(c); creati.add(c.uid); }
        else if (x < 0.56 && t.S.trips.length) { const v = t.S.trips.splice(Math.floor(r() * t.S.trips.length), 1)[0]; tomba(t.S, 't', v.uid, v.id); delete t.S.locks[v.id]; eliminati.add(v.uid); }
        else if (x < 0.72) ripristina(t.S, structuredClone(snaps[Math.floor(r() * snaps.length)]));
        else if (x < 0.80) { const p = await carica(st, CHIAVI.prec); if (p) unisci(t.S, p); }
        else if (x < 0.90) await flush(t); else await aggiorna(t);
      }
      for (let g = 0; g < 3; g++) for (const t of T) { await flush(t); await aggiorna(t); }
      for (const t of T) await flush(t);
      const ref = chiaviViaggi(T[0].S).map(k => k.split('|')[0]).join(',');
      for (const t of T) { assert.equal(chiaviViaggi(t.S).map(k => k.split('|')[0]).join(','), ref, `sequenza ${q}: schede convergenti`); assert.equal(new Set(t.S.trips.map(v => v.uid)).size, t.S.trips.length, 'uid unici'); assert.equal(new Set(t.S.trips.map(v => v.id)).size, t.S.trips.length, 'numerazioni uniche'); for (const v of t.S.trips) assert.ok(!eliminati.has(v.uid), `sequenza ${q}: ${v.id} cancellato è ricomparso`); }
      const fin = new Set(T[0].S.trips.map(v => v.uid)); for (const u of creati) if (!eliminati.has(u)) assert.ok(fin.has(u), `sequenza ${q}: viaggio creato/duplicato perso`);
      for (const t of T) for (const k of Object.keys(t.S.locks)) assert.ok(t.S.trips.some(v => v.id === k), 'nessuna associazione orfana');
    }
  });
}
test('modifica locale non ancora salvata: un\'unione con una copia remota più recente non la perde (la modifica non salvata è la più recente)', async () => {
  const st = mem(), A = scheda(st), B = scheda(st); A.S.trips.push({ id: 'V1', uid: U(1), uv: 2, cliente: 'X', data: '2027-01-01' }); await flush(A); await aggiorna(B);
  B.S.trips[0].cliente = 'Y'; await flush(B); A.S.trips[0].esec = 'completato'; await aggiorna(A);
  assert.equal(A.S.trips[0].esec, 'completato', 'completamento non salvato conservato'); await flush(A); await aggiorna(B); assert.equal(B.S.trips[0].esec, 'completato');
});

test('rinumerazione per conflitto di numero: i viaggi non modificati restano puliti (nessuna falsa modifica locale più recente)', () => {
  const A = fresh(), B = fresh();
  A.trips.push({ id: 'V0002', uid: U(1), uv: 2, cliente: 'X' }, { id: 'V0001', uid: U(2), uv: 2, cliente: 'Z' }); marca(A, '2026-01-01T00:00:00.000Z');
  B.trips.push({ id: 'V0001', uid: U(1), uv: 2, cliente: 'Y' }); marca(B, '2026-01-02T00:00:00.000Z');
  unisci(A, snapshot(B));
  marca(A, '2030-01-01T00:00:00.000Z');
  for (const t of A.trips) assert.ok(t.mod < '2030', `${t.uid}: mod aggiornato senza modifica`);
  assert.equal(A.trips.find(t => t.uid === U(1)).cliente, 'Y');
});
