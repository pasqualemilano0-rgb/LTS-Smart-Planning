import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, normalizeTrip, planTrips, DEFAULTS, makeEnv } from '../engine.js';
import { compare, completate } from '../learn48.js';
import { registraEsito } from '../learn48w.js';
import { engineCtx, mkTT } from './fx483.mjs';
import { mk, rt, dw, waits } from './fx48.mjs';

/** Integrazione con il motore V3.6 REALE (evaluate/validateTrip/planTrips): nessuna risposta simulata. */
const cl = ['C1', 'C2', 'C3', 'C4'];
const L0 = [{ id: 'T1', nome: 'Terminal SA', tipo: 'terminal', porto: 'SA' }, ...cl.map(i => ({ id: i, nome: 'Cl' + i, tipo: 'cliente' })), { id: 'BS', nome: 'Sede', tipo: 'deposito', porto: 'SA', baseOperativa: true, verificatoIl: '2027-01-01' }];
const TT = mkTT([['T1', 'BS', 10], ['BS', 'C1', 20], ...cl.flatMap(c => [['T1', c, 20], ['BS', c, 20]]), ['C1', 'C2', 200], ['C3', 'C4', 200], ['C1', 'C3', 50], ['C2', 'C4', 50], ['C1', 'C4', 50], ['C2', 'C3', 50]]);
const DRV = { id: 'X', nome: 'Xavier', base: 'BS', formati: ['40'], compagnie: [] };
const BY = { MSCU1234565: { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'R1' } }, MSCU7654321: { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: { autorizzato: true, riferimento: 'R2' } } };
const tr = (id, op, c, ora, o = {}) => ({ id, tipo: 'diretto', operazione: op, data: '2027-02-01', ora, ritiro: 'T1', destinazione: c, riconsegna: 'T1', compagnia: 'MSC', formato: '40', cliente: c, autista: 'X', ...(op === 'carico' ? { booking: 'BK' + id, accettazione: { cutoff: '2027-02-03T12:00' } } : { container: id === 'A' ? 'MSCU1234565' : 'MSCU7654321' }), ...o });
const pair = (a, b, ca, cb, day, o1 = '06:00', o2 = '10:30') => [tr(a, 'scarico', ca, o1, { data: day }), tr(b, 'carico', cb, o2, { data: day, container: a === 'A' ? 'MSCU1234565' : 'MSCU7654321' })];
const seed = async (m, pairs) => {
  await waits(m, 'T1');
  for (const [ca, cb] of pairs) { for (let i = 0; i < 3; i++) { await rt(m, ca, 'T1', 25, 'vuoto', 20); await rt(m, 'T1', cb, 25, 'vuoto', 20); await rt(m, ca, cb, 8, 'vuoto', 200); await rt(m, 'T1', ca, 30, 'pieno', 20); await rt(m, cb, 'T1', 30, 'pieno', 20); } await dw(m, ca, 'scarico'); await dw(m, cb, 'carico'); }
};
const ctx = (o = {}, cfg = {}, L = L0) => { const E = engineCtx(L, TT, cfg); return { locations: L, byNum: BY, isOpen: () => ({ ok: true }), drivers: [DRV], evaluate: E.evaluate, validate: E.validate, cfg: E.cfg, ...o }; };

test('V4.8.3-1: base di riferimento: motore reale valida lo schedule e lo street turn è proponibile', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2']]); const t = pair('A', 'B', 'C1', 'C2', '2027-02-01'), E = engineCtx(L0, TT);
  assert.equal(E.evaluate(DRV, t).ok, true, 'programmazione di base valida nel motore reale');
  const s = compare(m, t, ctx()).find(x => x.id === 'A>B'); assert.equal(s.tipo, 'riuso_autorizzato'); assert.equal(s.proponibile, true, JSON.stringify([s.mancanti, s.blocchi])); assert.equal(s.selezionata, true);
});
test('V4.8.3-2: validazione sull’intera programmazione: viaggio intermedio incompatibile blocca la proposta', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2']]); await dw(m, 'C1', 'scarico');
  const t = [...pair('A', 'B', 'C1', 'C2', '2027-02-01', '06:00', '13:00'), tr('M', 'scarico', 'C1', '09:30', { container: undefined })], E = engineCtx(L0, TT);
  assert.equal(E.evaluate(DRV, [...t].sort((a, b) => a.ora.localeCompare(b.ora))).ok, true, 'base valida con il viaggio intermedio');
  const s = compare(m, t, ctx()), ru = s.find(x => x.id === 'A>B');
  assert.equal(ru.proponibile, false); assert.ok(ru.blocchi.some(x => /intera programmazione di Xavier.*APPUNTAMENTO/.test(x)), JSON.stringify(ru.blocchi));
  const seqs = []; compare(m, t, ctx({ evaluate: (d, q) => { seqs.push(q.map(x => x.id)); return E.evaluate(d, q); } }));
  assert.ok(seqs.some(q => q.includes('M') && q.includes('A') && q.includes('B')), 'precedenti, intermedi e successivi nella stessa verifica');
  const trad = s.find(x => x.id === 'A>B~trad'); assert.ok(trad.blocchi.some(x => /viaggi intermedi/.test(x)));
});
test('V4.8.3-3: programmazione già non valida nel motore: nessuna strategia proponibile', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2']]); const t = [...pair('A', 'B', 'C1', 'C2', '2027-02-01'), tr('Z', 'scarico', 'C3', '06:10', { container: undefined })];
  const s = compare(m, t, ctx()).find(x => x.id === 'A>B'); assert.equal(s.proponibile, false); assert.ok(s.blocchi.some(x => /già non valida/.test(x)));
});
test('V4.8.3-4: validazione congiunta: due strategie valide singolarmente ma non insieme (motore reale, guida settimanale)', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2'], ['C3', 'C4']]); const cfg = { weekDrive: 400 };
  const P1 = pair('A', 'B', 'C1', 'C2', '2027-02-01'), P2 = pair('C', 'D', 'C3', 'C4', '2027-02-02'), E = engineCtx(L0, TT, cfg);
  assert.equal(E.evaluate(DRV, [...P1, ...P2]).ok, true, 'base valida');
  for (const P of [P1, P2]) { const r = compare(m, P, ctx({}, cfg)).find(x => x.tipo === 'riuso_autorizzato'); assert.equal(r.proponibile, true, JSON.stringify(r.blocchi)); }
  const all = compare(m, [...P1, ...P2], ctx({}, cfg)), ru = all.filter(x => x.tipo === 'riuso_autorizzato');
  assert.equal(ru.length, 2); assert.equal(ru.filter(x => x.selezionata).length, 1, 'una sola strategia selezionabile'); const out = ru.find(x => !x.selezionata);
  assert.equal(out.proponibile, false); assert.match(out.conflitto, /validazione congiunta/); assert.ok(out.blocchi.some(x => /validazione congiunta.*guida settimanale/.test(x)));
  assert.equal(all.filter(x => x.selezionata && x.tipo === 'riuso_autorizzato' && x.mod).length, 1);
  const sel = all.filter(x => x.selezionata).flatMap(x => x.mod ? [x.mod.a1, x.mod.b1] : []); assert.equal(E.evaluate(DRV, [...sel, ...[...P1, ...P2].filter(t => !sel.some(s => s.id === t.id) && !all.filter(x => x.selezionata).some(x => [x.a, x.b].includes(t.id)))].sort((a, b) => (a.data + a.ora).localeCompare(b.data + b.ora))).ok, true, 'insieme selezionato valido nel motore');
});
test('V4.8.3-5: compatibilità effettiva di terminal, compagnie e container (validazione del motore)', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2']]); const t = pair('A', 'B', 'C1', 'C2', '2027-02-01'), run = (T1, by = BY) => compare(m, t, ctx({ byNum: by }, {}, L0.map(l => (l.id === 'T1' ? { ...l, ...T1 } : l)))).find(x => x.id === 'A>B');
  assert.equal(run({}).proponibile, true);
  const zim = run({ compagnie: ['ZIM'] }); assert.equal(zim.proponibile, false); assert.ok(zim.blocchi.some(x => /compatibilità A: .*non serve MSC/.test(x)));
  const f20 = run({ formati: ['20'] }); assert.equal(f20.proponibile, false); assert.ok(f20.blocchi.some(x => /formato 40/.test(x)));
  const op = run({ operazioni: ['ritiro_pieno', 'riconsegna_vuoto', 'ritiro_vuoto'] }); assert.equal(op.proponibile, false); assert.ok(op.blocchi.some(x => /consegna_pieno|consegna container pieno|Consegna container pieno/i.test(x)));
  const cz = run({}, { MSCU1234565: { ...BY.MSCU1234565, compagnia: 'ZIM' } }); assert.equal(cz.proponibile, false); assert.equal(cz.tipo, 'riuso_non_autorizzato');
  const cf = run({}, { MSCU1234565: { ...BY.MSCU1234565, formato: '20' } }); assert.equal(cf.proponibile, false);
  const nov = compare(m, t, ctx({ validate: null })).find(x => x.id === 'A>B'); assert.equal(nov.proponibile, false); assert.ok(nov.mancanti.some(x => /compatibilità di terminal/.test(x)));
});
test('V4.8.3-6: dati LTS mai persistiti, inclusi autisti e basi operative', async () => {
  const E = engineCtx(L0, TT), t = pair('A', 'B', 'C1', 'C2', '2027-02-01').map(x => ({ ...x, esec: 'completato' })), go = (drivers, L = L0) => registraEsito(m, { id: 'A>B', esito: 'riuscita', autista: 'X' }, { trips: t, locations: L, byNum: BY, drivers });
  let m = await mk();
  for (const d of [{ ...DRV, fonte: 'lts' }, { ...DRV, ref: 'uuid-1' }]) await assert.rejects(go([d]), /Autista o base da LTS/);
  await assert.rejects(go([DRV], L0.map(l => (l.id === 'BS' ? { ...l, fonte: 'lts' } : l))), /Autista o base da LTS/);
  await assert.rejects(go([DRV], L0.map(l => (l.id === 'C2' ? { ...l, fonte: 'lts' } : l))), /LTS/);
  assert.equal(m.obs.length, 0); const s = compare(await seedM(), pair('A', 'B', 'C1', 'C2', '2027-02-01'), ctx({ drivers: [{ ...DRV, fonte: 'lts' }] })).find(x => x.id === 'A>B'); assert.equal(s.lts, true);
  const o = await go([DRV]); assert.equal(m.obs.length, 1); assert.ok(!/uuid|lts/i.test(JSON.stringify(o))); void E;
  async function seedM() { const q = await mk(); await seed(q, [['C1', 'C2']]); return q; }
});
test('V4.8.3-7: il motore V3.6 reale pianifica lo stesso schedule (planTrips) senza violazioni sul piano di base', async () => {
  const E = engineCtx(L0, TT), plan = planTrips([...pair('A', 'B', 'C1', 'C2', '2027-02-01')], [DRV], makeEnv(L0, TT), { ...DEFAULTS }); assert.equal(plan.unassigned?.length ?? 0, 0); assert.ok(plan.byDriver.some(b => b.trips.length === 2)); assert.equal(E.evaluate(DRV, plan.byDriver.find(b => b.trips.length === 2).trips).ok, true);
});
