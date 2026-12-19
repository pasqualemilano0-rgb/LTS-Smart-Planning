import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, calibrazione, storico, learn, completate } from '../learn48.js';
import { registraEsito } from '../learn48w.js';
import { L, mk, rt, trips, cont, AUT, seedReuse, ctxc, dw, waits, DRV } from './fx48.mjs';

const exe = (m, ctx, esito, extra = {}) => m.add({ tipo: 'combinazione', origine: 'reale', eseguita: true, firma: 'f', esito, kmVuoto: null, ctx, ...extra });
const cx = (t = 'riuso', base = null) => ({ tipoStrategia: t, base, compagnia: 'MSC', formato: '40', stabilimento: 'C2', terminal: 'T1', deposito: null });
const ID = { container: 'MSCU1234565' }, done = (extra = ID) => trips(extra).map(t => ({ ...t, esec: 'completato' }));
const D = { ...trips()[1], id: 'D', ora: '16:00', booking: 'BK2', container: undefined, accettazione: { cutoff: '2027-02-02T12:00' } };
const reg = (m, t, id, o = {}, c = {}) => registraEsito(m, { id, esito: 'riuscita', autista: 'X', ...o }, { trips: t, locations: L, byNum: AUT, drivers: DRV, ...c });
const chain = async m => { await dw(m, 'Alfa', 'scarico'); await waits(m, 'T1', ['import']); for (let i = 0; i < 3; i++) { await rt(m, 'T1', 'BS', 18, 'vuoto'); await rt(m, 'BS', 'T1', 22, 'vuoto'); await rt(m, 'T1', 'C1', 30, 'pieno'); await rt(m, 'C1', 'T1', 30, 'vuoto'); } return [trips()[0], { ...trips()[0], id: 'B', ora: '14:00', cliente: 'Alfa', container: 'X', autista: undefined }]; };

test('V4.8.2-1: l’orario del viaggio è l’appuntamento al ritiro (semantica motore): tempi calcolati dal ritiro', async () => {
  const m = await mk(); await seedReuse(m); const r = compare(m, trips(), ctxc());
  const ru = r.find(s => s.tipo === 'riuso_autorizzato'), tr = r.find(s => s.id === 'A>B~trad');
  assert.match(ru.puntualita, /275 min/); assert.ok(ru.proponibile);
  assert.match(tr.puntualita, /compatibile/); // 08:00 + attesa 30 + 40 + dwell 60 + 40 + attesa 30 → riconsegna 11:20, ritiro successivo 14:00
  const mc = await mk(), t = await chain(mc), c = compare(mc, t, ctxc())[0]; assert.match(c.puntualita, /175 min/);
  const late = compare(mc, [t[0], { ...t[1], ora: '10:00' }], ctxc())[0]; assert.equal(late.proponibile, false); assert.match(late.puntualita, /non compatibile \(.* min dopo l’appuntamento\)/);
});
test('V4.8.2-2: verifica dell’intero percorso: ritiro, cliente, riconsegna, attese e trasferimenti', async () => {
  const calls = [], m = await mk(); await seedReuse(m); const s = compare(m, trips(), ctxc({ isOpen: (l, abs) => { calls.push([l.id, abs % 1440]); return { ok: true }; } })).find(x => x.tipo === 'riuso_autorizzato');
  assert.ok(s.proponibile); const at = (id, min) => calls.some(c => c[0] === id && c[1] === min);
  assert.ok(at('T1', 480), 'ritiro 08:00'); assert.ok(at('C1', 550), 'cliente A dopo ritiro e percorrenza'); assert.ok(at('C2', 650), 'cliente B dopo il trasferimento'); assert.ok(at('T1', 770), 'riconsegna export');
  const mc = await mk(), t = await chain(mc); mc.obs = mc.obs.filter(o => !(o.tipo === 'percorrenza' && o.a === 'C1' && o.b === 'T1'));
  assert.ok(compare(mc, t, ctxc())[0].mancanti.some(x => /percorrenza vuoto .*Alfa→Terminal SA/.test(x)));
  const m3 = await mk(), t3 = await chain(m3); m3.obs = m3.obs.filter(o => o.tipo !== 'terminale'); assert.ok(compare(m3, t3, ctxc())[0].mancanti.some(x => /attesa presso Terminal SA/.test(x)));
  const m4 = await mk(), t4 = await chain(m4); await rt(m4, 'T1', 'D1', 5, 'vuoto'); const far = [t4[0], { ...t4[1], ritiro: 'D1' }]; assert.ok(compare(m4, far, ctxc({ locations: L.map(l => (l.id === 'D1' ? { ...l, porto: 'SA' } : l)) }))[0].mancanti.some(x => /percorrenza vuoto .*→Deposito/.test(x)), 'trasferimento successivo');
  const m5 = await mk(), t5 = await chain(m5), cl = compare(m5, t5, ctxc({ isOpen: (l, abs) => ({ ok: !(l.id === 'T1' && abs % 1440 >= 640 && abs % 1440 < 700), why: 'pausa' }) }))[0]; assert.ok(cl.blocchi.some(x => /riconsegna: Terminal SA chiuso/.test(x)));
});
test('V4.8.2-3: riposi (motore), disponibilità e compatibilità dei mezzi', async () => {
  const m = await mk(); await seedReuse(m); let seq = null;
  const bad = compare(m, trips(), ctxc({ evaluate: () => ({ ok: false, code: 'LIMITE_IMPEGNO', reason: 'oltre 780' }) })).find(x => x.tipo === 'riuso_autorizzato'); assert.equal(bad.proponibile, false); assert.ok(bad.blocchi.some(x => /LIMITE_IMPEGNO/.test(x)));
  compare(m, trips(), ctxc({ evaluate: (d, s) => { seq = s; return { ok: true }; } })); assert.equal(seq.length, 2);
  const none = compare(m, trips(), ctxc({ evaluate: null })).find(x => x.tipo === 'riuso_autorizzato'); assert.ok(none.mancanti.some(x => /motore normativo non disponibile/.test(x)));
  const nd = compare(m, trips({ autista: undefined }, { autista: undefined }), ctxc()).find(x => x.tipo === 'riuso_autorizzato'); assert.equal(nd.proponibile, false); assert.ok(nd.mancanti.some(x => /autista non assegnato/.test(x)));
  const f20 = compare(m, trips(), ctxc({ drivers: [{ ...DRV[0], formati: ['20'] }] })).find(x => x.tipo === 'riuso_autorizzato'); assert.ok(f20.blocchi.some(x => /non compatibile con formato/.test(x)));
  const ind = compare(m, trips(), ctxc({ drivers: [{ ...DRV[0], indisponibile: ['2027-02-01'] }] })).find(x => x.tipo === 'riuso_autorizzato'); assert.ok(ind.blocchi.some(x => /indisponibile/.test(x)));
  let reuseSeq = null; compare(m, trips(), ctxc({ evaluate: (d, s) => { if (s[0].tipo === 'sgancio') reuseSeq = s; return { ok: true }; } }));
  assert.equal(reuseSeq[0].riconsegna, undefined); assert.equal(reuseSeq[1].ritiro, 'C1'); assert.equal(reuseSeq[1].tipo, 'diretto');
});
test('V4.8.2-4: riutilizzo vietato con container diverso da quello assegnato all’export o incompatibile', async () => {
  const m = await mk(); await seedReuse(m);
  const diff = compare(m, trips({ container: 'TGHU7654321' }), ctxc()).find(x => x.id === 'A>B'); assert.equal(diff.tipo, 'riuso_non_autorizzato'); assert.equal(diff.proponibile, false); assert.ok(diff.autorizzazioni.some(x => /già assegnato al container TGHU7654321/.test(x)));
  const same = compare(m, trips({ container: 'MSCU1234565' }), ctxc()).find(x => x.id === 'A>B'); assert.equal(same.tipo, 'riuso_autorizzato'); assert.equal(same.proponibile, true);
  for (const x of [{ compagnia: 'ZIM' }, { formato: '20' }]) assert.equal(compare(m, trips(x), ctxc()).find(s => s.id === 'A>B').tipo, 'riuso_non_autorizzato');
  assert.equal(compare(m, trips(), ctxc({ byNum: cont({ autorizzato: true, riferimento: 'R', }) })).find(s => s.id === 'A>B').tipo, 'riuso_autorizzato');
  assert.equal(compare(m, trips(), ctxc({ byNum: { MSCU1234565: { ...AUT.MSCU1234565, condizioni: 'danneggiato' } } })).find(s => s.id === 'A>B').proponibile, false);
});
test('V4.8.2-5: concatenazione tradizionale sempre emessa come alternativa allo street turn non autorizzato', async () => {
  const m = await mk(); await seedReuse(m); for (let i = 0; i < 3; i++) { await rt(m, 'T1', 'BS', 18, 'vuoto'); await rt(m, 'BS', 'T1', 22, 'vuoto'); }
  const r = compare(m, trips(), ctxc({ byNum: cont({ autorizzato: false }) })), ru = r.find(x => x.id === 'A>B'), tr = r.find(x => x.id === 'A>B~trad');
  assert.equal(ru.proponibile, false); assert.equal(tr.tipo, 'concatenazione'); assert.match(tr.etichetta, /alternativa tradizionale/); assert.equal(tr.proponibile, false, 'già la programmazione attuale: nessun risparmio incrementale'); assert.ok(tr.blocchi.some(x => /già evitati dal motore/.test(x)));
  const un = compare(m, trips({ autista: undefined }), ctxc({ byNum: cont({ autorizzato: false }) })).find(x => x.id === 'A>B~trad'); assert.equal(un.proponibile, true, JSON.stringify([un.mancanti, un.blocchi])); assert.equal(un.selezionata, true); assert.equal(un.risparmioKm, 40); assert.equal(un.risparmioTipo, 'ipotetico');
  const ok = compare(m, trips(), ctxc()); assert.equal(ok.filter(x => x.selezionata).length, 1, 'una sola tra street turn e alternativa');
});
test('V4.8.2-6: esiti incompatibili sullo stesso viaggio rifiutati; sequenze lecite ammesse', async () => {
  const m = await mk(), t = [...done(), { ...D, esec: 'completato' }];
  await reg(m, t, 'A>B'); await assert.rejects(reg(m, t, 'A>D'), /incompatibile.*già associato/); assert.equal(m.obs.length, 1);
  await reg(m, t, 'B>D', { autista: 'X' }); assert.equal(m.obs.length, 2, 'B successore di A e predecessore di D: lecito');
  const m2 = await mk(); await reg(m2, [...done(), { ...D, esec: 'completato', ora: '07:00', id: 'C' }], 'C>B').catch(() => null); const n = m2.obs.length;
  if (n) await assert.rejects(reg(m2, [...done(), { ...D, esec: 'completato', ora: '07:00', id: 'C' }], 'A>B'), /già registrato|già associato/);
  const m3 = await mk(); await assert.rejects(reg(m3, done(), 'A>B', { esito: 'riuscita', risparmioReale: -5, risparmioStimato: 40 }), /perdita/); assert.equal(m3.obs.length, 0);
});
test('V4.8.2-7: si apprende solo da strategie realmente eseguite (autista, container coerente, nessun esito presunto)', async () => {
  const m = await mk(); await assert.rejects(reg(m, done(), 'A>B', { autista: undefined }), /Autista esecutore/); await assert.rejects(reg(m, done(), 'A>B', { autista: 'Z' }), /Autista esecutore/);
  await assert.rejects(reg(m, done(), 'A>B', {}, { drivers: [{ ...DRV[0], formati: ['20'] }] }), /non compatibile/);
  const nc = completate(m, done({}), { locations: L, byNum: AUT })[0]; assert.notEqual(nc.tipo, 'riuso_autorizzato', 'container EXPORT non assegnato = riuso non eseguito');
  const o = await reg(m, done(), 'A>B'); assert.equal(o.eseguita, true); assert.deepEqual(o.viaggi, ['A', 'B']); assert.equal(o.autista, 'X');
  await m.add({ tipo: 'combinazione', origine: 'reale', firma: 'p', esito: 'inefficiente', ctx: cx() });
  for (let i = 0; i < 4; i++) await m.add({ tipo: 'combinazione', origine: 'reale', eseguita: false, firma: 'p', esito: 'inefficiente', ctx: cx() });
  assert.equal(storico(m, cx()).n, 1); assert.equal(learn(m).sezioni.combinazioni, 1); assert.equal(calibrazione(m, 'riuso'), null);
});
test('V4.8.2-8: anche le esecuzioni in perdita sono apprese e bloccano la strategia', async () => {
  const m = await mk(); await seedReuse(m); const t = done();
  const o = await reg(m, t, 'A>B', { esito: 'inefficiente', risparmioStimato: 40, risparmioReale: -12 }); assert.equal(o.risparmioReale, -12);
  for (let i = 0; i < 2; i++) await exe(m, cx(), 'inefficiente', { risparmioStimato: 40, risparmioReale: -10 });
  const c = calibrazione(m, 'riuso'); assert.ok(c.fattore < 0 && c.n === 3);
  const s = compare(m, trips(ID), ctxc()).find(x => x.id === 'A>B'); assert.equal(s.proponibile, false); assert.ok(s.blocchi.some(x => /in perdita/.test(x)) && s.blocchi.some(x => /storico inefficiente/.test(x)));
});
test('V4.8.2-9: il risparmio delle concatenazioni usa la base operativa effettiva dell’autista', async () => {
  const m = await mk(), t = await chain(m); for (let i = 0; i < 3; i++) { await rt(m, 'T1', 'B2', 10, 'vuoto'); await rt(m, 'B2', 'T1', 12, 'vuoto'); }
  const L2 = [...L, { id: 'B2', nome: 'Base Nord', tipo: 'deposito', baseOperativa: true, verificatoIl: '2027-01-02' }, { id: 'B3', nome: 'Base 3', tipo: 'deposito', baseOperativa: true }];
  const dX = { ...DRV[0] }, dY = { id: 'Y', nome: 'Yara', base: 'B2', formati: ['40'], compagnie: [] }, dZ = { id: 'Z', nome: 'Zeno', base: 'B3', formati: ['40'], compagnie: [] };
  const run = (id, d) => compare(m, t.map((x, i) => ({ ...x, autista: i ? undefined : id })), ctxc({ locations: L2, drivers: [dX, dY, dZ] }))[0];
  assert.equal(run('X').risparmioKm, 40); assert.match(run('X').risparmioCalc, /Xavier \(Sede\)/); assert.equal(run('Y').risparmioKm, 22); assert.match(run('Y').risparmioCalc, /Yara \(Base Nord\)/);
  const z = run('Z'); assert.equal(z.risparmioKm, null); assert.ok(z.mancanti.some(x => /base operativa di Zeno non verificata/.test(x)));
  assert.ok(compare(m, t.map(x => ({ ...x, autista: undefined })), ctxc({ drivers: [dX] }))[0].mancanti.some(x => /autista non assegnato: base operativa effettiva/.test(x)));
  assert.equal(run('Y').ctx.base, 'B2'); assert.equal(run('X').ctx.base, 'BS');
});
