import test from 'node:test';
import assert from 'node:assert/strict';
import { somma, snapshot, sanitize, ripristina, salva, carica, daLegacy, autistiDaProfili, haContenuto, CHIAVI } from '../lavoro.js';
import { collect, apply, wipe } from '../lts-import.mjs';
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const tar = { tariffs: [{ id: U(1), client: 'ACME', city: 'NAPOLI', cents: 5000 }], extraRates: [] };
const drv = { drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active' }, { id: U(12), name: 'Bianchi Luca', status: 'active' }] };
const states = [{ customers: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }] }];
const fresh = () => ({ drivers: [], locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto' }], trips: [], tt: {}, locks: {}, sospesi: [], cfg: { svcOk: true }, seq: 1 });
const mem = () => { const m = new Map(); return { m, async get(k) { return m.get(k); }, async put(v) { for (const [k, x] of v) m.set(k, structuredClone(x)); }, async tx(ch, fn) { const cur = {}; for (const k of ch) cur[k] = structuredClone(m.get(k)); const o = fn(cur); if (o) for (const [k, x] of o) m.set(k, structuredClone(x)); return o ?? null; } }; };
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

test('concorrenza: scheda con stato obsoleto non sovrascrive; conflitto → unione additiva e revisione crescente', async () => {
  const st = mem(), A = { cur: null }, B = { cur: null };
  const sa = lavoro(); assert.equal(await salva(st, snapshot(sa), A), true); B.rev = A.rev; B.cur = A.cur;
  sa.trips.push({ id: 'V2', ritiro: 'M1', destinazione: 'NA', data: '2027-01-06' }); assert.equal(await salva(st, snapshot(sa), A), true);
  const sb = fresh(); sb.locations.push({ id: 'M1', nome: 'Deposito Manuale', tipo: 'deposito' }); ripristina(sb, B.cur); sb.trips.push({ id: 'V3', ritiro: 'M1', destinazione: 'NA', data: '2027-01-07' });
  const r = await salva(st, snapshot(sb), B); assert.ok(r.conflitto); assert.ok(r.conflitto.trips.some(t => t.id === 'V2'));
  assert.deepEqual((await carica(st)).trips.map(t => t.id).sort(), ['V1', 'V2']);
  ripristina(sb, r.conflitto); B.rev = r.conflitto.rev; B.cur = null;
  assert.equal(await salva(st, snapshot(sb), B), true);
  const f = await carica(st); assert.deepEqual(f.trips.map(t => t.id).sort(), ['V1', 'V2', 'V3']); assert.ok(f.rev > r.conflitto.rev); assert.ok(f.id && f.writer);
});
test('concorrenza: scritture simultanee atomiche, nessun aggiornamento perso', async () => {
  const st = mem(), mk = id => { const S = lavoro(); S.trips.push({ id, ritiro: 'M1', destinazione: 'NA', data: '2027-01-06' }); return S; };
  const c = [{ cur: null }, { cur: null }, { cur: null }], S = ['VA', 'VB', 'VC'].map(mk);
  const dai = async (s, k) => { for (let i = 0; i < 5; i++) { const r = await salva(st, snapshot(s), k); if (!r?.conflitto) return; ripristina(s, r.conflitto); k.rev = r.conflitto.rev; k.cur = null; } };
  await Promise.all(S.map((s, i) => dai(s, c[i])));
  const ids = (await carica(st)).trips.map(t => t.id); for (const k of ['VA', 'VB', 'VC']) assert.ok(ids.includes(k), k);
});
test('integrità: somma di controllo errata → copia scartata, recupero da precedente', async () => {
  const st = mem(), c = { cur: null }, S = lavoro(); await salva(st, snapshot(S), c); S.trips.push({ id: 'V9', ritiro: 'M1', destinazione: 'NA' }); await salva(st, snapshot(S), c);
  const x = st.m.get(CHIAVI.stato); x.trips.pop(); assert.notEqual(x.sum, somma(x)); assert.equal(sanitize(x), null);
  const r = await carica(st); assert.deepEqual(r.trips.map(t => t.id), ['V1']);
});
test('backup protetto: file importato con dati LTS non reintroduce sedi, autisti, tariffe né compensi LTS', () => {
  const sn = snapshot(lavoro());
  sn.locations.push({ id: 'L1', nome: 'Cliente LTS', tipo: 'cliente', fonte: 'lts', cliente: 'ACME' }); sn.drivers.push({ id: 'DL', nome: 'Rossi Mario', fonte: 'lts' });
  sn.trips.push({ id: 'V7', ritiro: 'L1', destinazione: 'NA', cliente: 'ACME', valore: 50 }, { id: 'V8', ritiro: 'M1', destinazione: 'NA', valore: 80, vlts: true }); sn.tt.L1 = { NA: 20 }; delete sn.sum;
  const r = sanitize(sn); assert.ok(!r.locations.some(l => l.fonte === 'lts')); assert.ok(!r.drivers.some(d => d.fonte === 'lts')); assert.ok(!r.trips.some(t => t.id === 'V7'));
  const t8 = r.trips.find(t => t.id === 'V8'); assert.equal(t8.valore, null); assert.ok(!('vlts' in t8)); assert.ok(!r.tt.L1);
  const s7 = r.sospesi.find(t => t.id === 'V7'); assert.equal(s7.cliente, '');
});
test('revoca: lo stato salvato subito dopo wipe non contiene dati, tariffe, compensi né storico LTS; il lavoro manuale resta', async () => {
  const S = lavoro(); S.locations.push({ id: 'L1', nome: 'Cliente LTS', tipo: 'cliente', fonte: 'lts', cliente: 'ACME' }); S.drivers.push({ id: 'DL', nome: 'Rossi Mario', fonte: 'lts' });
  S.trips.push({ id: 'V7', ritiro: 'L1', destinazione: 'NA', cliente: 'ACME', valore: 50, vlts: true }); S.live = { idx: {}, history: [{ x: 1 }], ports: [] };
  const st = mem(), c = { cur: null }; await salva(st, snapshot(S), c);
  wipe(S); await salva(st, snapshot(S), c);
  for (const k of [CHIAVI.stato, CHIAVI.prec]) { const j = JSON.stringify(st.m.get(k)) ?? ''; assert.ok(!/ACME|Rossi Mario|"id":"L1"|history|vlts/.test(j), k + ': ' + (/ACME|Rossi Mario|"id":"L1"|history|vlts/.exec(j) ?? [''])[0]); }
  const f = await carica(st); assert.ok(f.trips.some(t => t.id === 'V1')); assert.ok(f.drivers.some(d => d.nome === 'Verdi Paolo'));
});
import { unisci, ripulisci, tomba, marca } from '../lavoro.js';
const base = () => { const S = fresh(); S.locations.push({ id: 'M1', nome: 'Deposito Manuale', tipo: 'deposito' }); return S; };
test('audit #13: due bozze già aperte con la stessa numerazione (V0001) non si sovrascrivono: uid distinti, nessun viaggio perso', async () => {
  const st = mem(), A = { cur: null }, B = { cur: null }, a = base(), b = base();
  a.trips.push({ id: 'V0001', ritiro: 'M1', destinazione: 'NA', data: '2027-01-05', note: 'A' }); b.trips.push({ id: 'V0001', ritiro: 'M1', destinazione: 'NA', data: '2027-01-06', note: 'B' }); a.seq = b.seq = 2;
  await salva(st, snapshot(a), A); let r = await salva(st, snapshot(b), B); assert.ok(r.conflitto); const rp = unisci(b, r.conflitto); B.rev = r.conflitto.rev; B.cur = r.conflitto;
  assert.equal(rp.rinumerati.length, 1); await salva(st, snapshot(b), B); const f = await carica(st); assert.deepEqual(f.trips.map(t => t.note).sort(), ['A', 'B']); assert.equal(new Set(f.trips.map(t => t.id)).size, 2); assert.equal(new Set(f.trips.map(t => t.uid)).size, 2);
  unisci(a, f); assert.deepEqual(a.trips.map(t => t.note).sort(), ['A', 'B'], 'la scheda A converge senza perdere nulla'); assert.equal(new Set(a.trips.map(t => t.id)).size, 2);
});
test('audit #13: cancellazione con scheda B obsoleta in background → il viaggio cancellato NON ricompare (tombstone)', async () => {
  const st = mem(), A = { cur: null }, B = { cur: null }, a = base(); a.trips.push({ id: 'V0001', ritiro: 'M1', destinazione: 'NA', note: 'X' }); a.seq = 2;
  await salva(st, snapshot(a), A); const b = base(); unisci(b, A.cur); B.rev = A.rev; B.cur = A.cur; assert.equal(b.trips.length, 1);
  tomba(a, 't', a.trips[0].uid); a.trips = []; await salva(st, snapshot(a), A);
  b.trips.push({ id: 'V0002', ritiro: 'M1', destinazione: 'NA', note: 'nuovo' }); const r = await salva(st, snapshot(b), B); assert.ok(r.conflitto); const rp = unisci(b, r.conflitto); assert.equal(rp.eliminati, 1); B.rev = r.conflitto.rev; B.cur = null; await salva(st, snapshot(b), B);
  assert.deepEqual((await carica(st)).trips.map(t => t.note), ['nuovo']); const N = base(); unisci(N, await carica(st), 1); const bk = sanitize(st.m.get(CHIAVI.prec)); unisci(N, bk); assert.ok(!N.trips.some(t => t.note === 'X'), 'neppure dal backup precedente');
});
test('audit #13: conflitto sullo stesso viaggio risolto in modo esplicito (modifica più recente), con resoconto', () => {
  const S = base(); S.trips.push({ id: 'V0001', ritiro: 'M1', destinazione: 'NA', note: 'locale' }); marca(S, '2027-01-01T10:00:00Z'); const snap = structuredClone(snapshot(S)); snap.trips[0].note = 'remoto'; snap.trips[0].mod = '2027-01-01T12:00:00Z'; snap.trips[0]._h = 'altro';
  const rp = unisci(S, sanitize({ ...snap, sum: undefined })); assert.equal(rp.conflitti.length, 1); assert.equal(S.trips[0].note, 'remoto'); S.trips[0].mod = '2027-01-01T13:00:00Z'; const snap2 = sanitize({ ...snap, sum: undefined }); snap2.trips[0].note = 'vecchio'; unisci(S, snap2); assert.equal(S.trips[0].note, 'remoto', 'a parità o con locale più recente vince il locale');
});
test('audit #13: tariffa navetta LTS (€42), maturato e storico LTS non sopravvivono a snapshot, ripristino, revoca e backup', async () => {
  const S = lavoro(); S.cfg.navettaValue = 42; S.cfg.navettaLts = true; S.drivers[0].storico = { mese: '2027-01', totale: 900 }; S.drivers[0].mtd = { earned: 800, giorni: 10, fonte: 'lts' }; S.drivers[0].ref = 'X1';
  const sn = snapshot(S); assert.ok(!sn.cfg.navettaValue, 'navetta LTS non salvata'); assert.ok(!sn.cfg.navettaLts); assert.ok(!JSON.stringify(sn).includes('900') && !JSON.stringify(sn).includes('"earned"'));
  const old = structuredClone(sn); old.v = 1; old.cfg.navettaValue = 42; old.drivers[0].storico = { totale: 900 }; old.drivers[0].mtd = { earned: 800, fonte: 'lts' }; delete old.sum; const N = fresh(); unisci(N, sanitize(old)); assert.ok(!N.cfg.navettaValue); assert.ok(!N.drivers[0].storico && !N.drivers[0].mtd);
  wipe(S); assert.ok(!S.cfg.navettaValue && !S.drivers[0].storico && !S.drivers[0].mtd);
  const st = mem(); st.m.set(CHIAVI.stato, { ...old, sum: undefined }); st.m.set(CHIAVI.prec, { ...old, sum: undefined }); await ripulisci(st); for (const k of [CHIAVI.stato, CHIAVI.prec]) { const j = JSON.stringify(st.m.get(k)); assert.ok(!/navettaValue":42|storico|"earned"/.test(j), k); }
  const m = { ...sn }; m.drivers = [{ id: 'M2', nome: 'Manuale', mtd: { earned: 100, fonte: 'manuale' } }]; assert.equal(sanitize({ ...m, sum: undefined }).drivers[0].mtd.earned, 100, 'dato manuale preservato');
});

test('duplicazione: clona() assegna nuovo uid e numero, l\'originale resta; marca() ripara uid duplicati già salvati', async () => {
  const { clona, marca } = await import('../lavoro.js');
  const S = lavoro(); marca(S); const o = S.trips[0], uid0 = o.uid, c = clona(o, 'V9'); assert.notEqual(c.uid, uid0); assert.equal(o.uid, uid0); assert.equal(c.id, 'V9'); assert.ok(!('mod' in c) && !('_h' in c));
  S.trips.push({ ...o, id: 'V2' }); marca(S); assert.equal(new Set(S.trips.map(t => t.uid)).size, 2); assert.equal(S.trips[0].uid, uid0);
  const st = mem(); await salva(st, snapshot(S), { cur: null }); const N = fresh(); ripristina(N, await carica(st)); assert.deepEqual(N.trips.map(t => t.uid), S.trips.map(t => t.uid));
});

const legacy = (extra = {}) => { const base = { v: 2, salvato: '2026-12-01', tomb: {}, cfg: {}, locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto' }], tt: {}, drivers: [{ id: 'D1', nome: 'Verdi Paolo', base: 'NA', formati: ['40'], compagnie: [] }], seq: 4, locks: { V2: { autista: 'D1' } }, sospesi: [], rev: 3, writer: 'x', id: 'a', trips: [
  { id: 'V1', uid: U(500), cliente: 'ACME', data: '2027-01-10', ora: '08:00' }, { id: 'V2', uid: U(500), cliente: 'BETA', data: '2027-01-11', ora: '09:00' }, { id: 'V3', uid: U(500), cliente: 'GAMMA', data: '2027-01-12', ora: '10:00' }, { id: 'V4', uid: U(501), cliente: 'DELTA', data: '2027-01-13', ora: '11:00' }], ...extra }; base.sum = somma(base); return base; };
test('archivi precedenti con uid duplicati: normalizzazione prima di ripristino/unione, nessun viaggio perso, idempotente, riferimenti coerenti', async () => {
  const { normalizzaUid } = await import('../lavoro.js');
  const a = sanitize(legacy()), b = sanitize(legacy({ rev: 9, id: 'b' }));
  assert.equal(new Set(a.trips.map(t => t.uid)).size, 4); assert.equal(a.trips.find(t => t.id === 'V1').uid, U(500), 'l\'originale (numerazione più bassa) mantiene l\'uid');
  assert.deepEqual(a.trips.map(t => t.uid), b.trips.map(t => t.uid), 'riparazione deterministica: stesso risultato in ogni archivio');
  const S = fresh(); ripristina(S, legacy()); assert.deepEqual(S.trips.map(t => t.id).sort(), ['V1', 'V2', 'V3', 'V4']); assert.deepEqual(S.locks.V2, { autista: 'D1' });
  const prima = JSON.stringify(S.trips.map(t => [t.id, t.uid, t.cliente]));
  ripristina(S, legacy()); ripristina(S, legacy({ rev: 9, id: 'b' })); assert.equal(JSON.stringify(S.trips.map(t => [t.id, t.uid, t.cliente])), prima, 'ripristino ripetuto o da un secondo archivio: idempotente, nessun duplicato');
  const st = mem(); st.m.set(CHIAVI.stato, structuredClone(legacy())); const L = await carica(st); assert.equal(new Set(L.trips.map(t => t.uid)).size, 4, 'caricamento da archivio');
  const loc = fresh(); loc.trips = [{ id: 'V1', uid: U(7), cliente: 'X' }, { id: 'V2', uid: U(7), cliente: 'Y' }]; const rep = ripristina(loc, legacy({ trips: [] })); assert.equal(loc.trips.length, 2); assert.equal(new Set(loc.trips.map(t => t.uid)).size, 2, 'duplicati nello stato locale riparati prima dell\'unione');
  const t = { ['t:' + U(500)]: '2026-12-02' }; const l = [{ id: 'V1', uid: U(500) }, { id: 'V2', uid: U(500) }]; assert.equal(normalizzaUid(l, t), 1); assert.deepEqual(t, {}, 'lapide ambigua rimossa');
  assert.equal(normalizzaUid(l, t), 0, 'seconda esecuzione: nessuna modifica');
});
