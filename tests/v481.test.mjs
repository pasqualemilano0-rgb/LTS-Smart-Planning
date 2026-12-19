import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compare, totaleRisparmio, kmBetween, storico, calibrazione, completate, learn, isBase } from '../learn48.js';
import { registraEsito } from '../learn48w.js';
import { L, mk, rt, trips, cont, AUT, seedReuse, ctxc, dw, open, DRV, waits } from './fx48.mjs';

const ctxO = (t, c = 'MSC', f = '40', s = 'C2') => ({ tipoStrategia: t, compagnia: c, formato: f, stabilimento: s, terminal: 'T1', deposito: null });
const out = (m, ctx, esito, extra = {}) => m.add({ tipo: 'combinazione', origine: 'reale', eseguita: true, firma: 'f', esito, kmVuoto: null, ctx, ...extra });
const D = { ...trips()[1], id: 'D', ora: '16:00', booking: 'BK2', accettazione: { cutoff: '2027-02-02T12:00' } };
const done = (extra = { container: 'MSCU1234565' }) => trips(extra).map(t => ({ ...t, esec: 'completato' }));
const reg = (m, t, o = {}, c = {}) => registraEsito(m, { id: 'A>B', esito: 'riuscita', autista: 'X', ...o }, { trips: t, locations: L, byNum: AUT, drivers: DRV, ...c });

test('V4.8.1-1: nessun doppio conteggio: un viaggio entra in una sola strategia selezionata', async () => {
  const m = await mk(); await seedReuse(m); await rt(m, 'C1', 'C2', 8, 'vuoto'); await dw(m, 'Beta', 'carico');
  const r = compare(m, [...trips(), D], ctxc()), sel = r.filter(s => s.selezionata);
  assert.equal(r.filter(s => s.proponibile).length, 2); assert.equal(sel.length, 1);
  const alt = r.find(s => s.proponibile && !s.selezionata); assert.equal(alt.conflitto, sel[0].id);
  const t = totaleRisparmio(r); assert.equal(t.n, 1); assert.equal(t.km, 42);
  const ids = sel.flatMap(s => [s.a, s.b]); assert.equal(new Set(ids).size, ids.length);
});
test('V4.8.1-2: percorrenze direzionali e per stato: inversa o a pieno non valgono per il vuoto', async () => {
  const m = await mk(); for (let i = 0; i < 3; i++) { await rt(m, 'T1', 'C1', 20, 'pieno'); await rt(m, 'C2', 'T1', 9, 'vuoto'); await rt(m, 'C1', 'C2', 7, undefined); }
  assert.equal(kmBetween(m, 'T1', 'C1', 'vuoto').km, null); assert.equal(kmBetween(m, 'C1', 'T1', 'pieno').km, null); assert.equal(kmBetween(m, 'T1', 'C1', 'pieno').km, 20);
  assert.equal(kmBetween(m, 'T1', 'C2', 'vuoto').km, null, 'inversa'); assert.equal(kmBetween(m, 'C1', 'C2', 'vuoto').km, null, 'senza stato');
  assert.equal(kmBetween(m, 'C1', 'C1', 'vuoto').km, 0, 'stesso luogo: 0 noto');
  assert.deepEqual(learn(m).km.direzionali.map(d => d.a + '>' + d.b + '|' + d.pienoVuoto).sort(), ['C2>T1|vuoto', 'T1>C1|pieno']);
});
const chain = async (m, { base = true, wait = 3 } = {}) => {
  await dw(m, 'Alfa', 'scarico'); for (let i = 0; i < 3; i++) { await rt(m, 'T1', 'BS', 18, 'vuoto'); await rt(m, 'BS', 'T1', 22, 'vuoto'); await rt(m, 'T1', 'C1', 30, 'pieno'); await rt(m, 'C1', 'T1', 30, 'vuoto'); }
  for (let i = 0; i < wait; i++) await m.registerWait({ sito: 'T1', kind: 'terminal', dir: 'import', data: '2027-01-0' + (i + 1), arrivo: '09:00', uscita: '09:30', origine: 'reale' });
  return [{ ...trips()[0], id: 'A' }, { ...trips()[0], id: 'B', ora: '14:00', cliente: 'Alfa', container: 'X', autista: undefined }];
};
test('V4.8.1-3: concatenazione: risparmio solo con base operativa verificata', async () => {
  const m = await mk(), tr = await chain(m), s = compare(m, tr, ctxc())[0];
  assert.equal(s.tipo, 'concatenazione'); assert.equal(s.risparmioKm, 40); assert.match(s.risparmioCalc, /ipotetico.*rientro evitato alla base di Xavier \(Sede\): 18 \+ 22 − 0/); assert.equal(s.proponibile, true, JSON.stringify([s.mancanti, s.blocchi]));
  const nb = compare(m, tr, ctxc({ locations: L.map(l => ({ ...l, verificatoIl: undefined })) }))[0]; assert.equal(nb.risparmioKm, null); assert.equal(nb.proponibile, false); assert.ok(nb.mancanti.some(x => /base operativa di Xavier non verificata/.test(x)));
  assert.equal(isBase({ id: 'x', baseOperativa: true }), false); assert.equal(isBase(L[3]), true);
});
test('V4.8.1-4: evidenze insufficienti (< 3 osservazioni) = non proponibile', async () => {
  const m = await mk(); await seedReuse(m); const cc = o => o.tipo === 'percorrenza' && o.a === 'C1' && o.b === 'C2', keep = m.obs.filter(cc).slice(0, 2); m.obs = m.obs.filter(o => !cc(o)).concat(keep);
  const s = compare(m, trips(), ctxc())[0]; assert.equal(s.proponibile, false); assert.equal(s.attendibilita, 'non valutabile'); assert.ok(s.mancanti.some(x => /evidenze insufficienti/.test(x)));
});
test('V4.8.1-5: permanenze, attese, orari, cut-off ed equità sono verificati', async () => {
  let m = await mk(); await seedReuse(m); const base = compare(m, trips(), ctxc())[0]; assert.equal(base.proponibile, true); assert.match(base.cutoff, /rispettato/);
  const m1 = await mk(); await seedReuse(m1); m1.obs = m1.obs.filter(o => o.tipo !== 'permanenza'); assert.ok(compare(m1, trips(), ctxc())[0].mancanti.some(x => /permanenza cliente/.test(x)));
  const nc = compare(m, trips({ accettazione: undefined }), ctxc())[0]; assert.equal(nc.proponibile, false); assert.ok(nc.mancanti.some(x => /cut-off/.test(x)));
  const late = compare(m, trips({ accettazione: { cutoff: '2027-02-01T12:00' } }), ctxc())[0]; assert.equal(late.proponibile, false); assert.match(late.cutoff, /non rispettato/);
  assert.ok(compare(m, trips(), ctxc({ isOpen: null }))[0].mancanti.some(x => /orari strutture/.test(x)));
  const closed = compare(m, trips(), ctxc({ isOpen: () => ({ ok: false, why: 'chiusura' }) }))[0]; assert.equal(closed.proponibile, false); assert.ok(closed.blocchi.some(x => /chiuso/.test(x)));
  const nd = compare(m, trips(), ctxc({ isOpen: l => ({ ok: true, noData: l.tipo === 'cliente' }) }))[0]; assert.equal(nd.proponibile, true, 'clienti senza orari ammessi'); assert.equal(compare(m, trips(), ctxc({ isOpen: () => ({ ok: true, noData: true }) }))[0].proponibile, false, 'terminal senza orari: non valutabile');
  const mc = await mk(), tr = await chain(mc, { wait: 2 }); assert.ok(compare(mc, tr, ctxc())[0].mancanti.some(x => /attesa presso/.test(x)));
  const eq = compare(m, [...trips({ autista: 'X' }, { autista: 'X' }), { id: 'Z1', autista: 'Y', data: '2027-03-01', ora: '08:00', operazione: 'scarico' }, { id: 'Z2', autista: 'Z', data: '2027-03-01', ora: '08:00', operazione: 'scarico' }], ctxc()).find(s => s.a === 'A');
  assert.equal(eq.proponibile, true, JSON.stringify(eq.blocchi)); assert.match(eq.equita, /verificata/);
  const sq = compare(m, [...trips({ autista: 'X' }, { autista: 'X' }), ...Array.from({ length: 3 }, (_, i) => ({ id: 'Q' + i, autista: 'X', data: '2027-03-01', ora: '08:00', operazione: 'scarico' })), { id: 'Z1', autista: 'Y', data: '2027-03-01', ora: '08:00', operazione: 'scarico' }, { id: 'Z2', autista: 'Z', data: '2027-03-01', ora: '08:00', operazione: 'scarico' }], ctxc()).find(s => s.a === 'A');
  assert.equal(sq.proponibile, false); assert.match(sq.equita, /squilibrio/);
});
test('V4.8.1-6: esiti solo a viaggi completati, una sola volta, km sconosciuti = null', async () => {
  const m = await mk();
  await assert.rejects(reg(m, trips()), /completati/); await assert.rejects(reg(m, trips().map((t, i) => ({ ...t, esec: i ? 'pianificato' : 'completato' }))), /completati/);
  const o = await reg(m, done(), { kmVuoto: '', risparmioReale: null }); assert.equal(o.kmVuoto, null); assert.equal(o.risparmioReale, null); assert.equal(o.rif, 'A>B'); assert.equal(o.origine, 'reale'); assert.equal(o.ctx.tipoStrategia, 'riuso');
  await assert.rejects(reg(m, done()), /già registrato/); assert.equal(m.obs.filter(x => x.tipo === 'combinazione').length, 1);
  await Promise.allSettled([reg(m, done(), {}, {}), reg(m, done(), {}, {})]); assert.equal(m.obs.filter(x => x.tipo === 'combinazione').length, 1);
  assert.equal(learn(m).strategie[0].kmVuoto, null); assert.equal(learn(m).dettaglio.find(d => d.dim === 'compagnia').kmVuoto, null);
  const m2 = await mk(); await assert.rejects(reg(m2, done(), { esito: 'boh' }), /Esito non valido/); await assert.rejects(reg(m2, done(), { kmVuoto: -3 }), /non valido/);
  const m3 = await mk(); await assert.rejects(reg(m3, done(), {}, { byNum: cont({ autorizzato: false }) }), /non autorizzato/); assert.equal(m3.obs.length, 0);
  const m4 = await mk(); await reg(m4, done(), { kmVuoto: 12.5 }); assert.equal(learn(m4).strategie[0].kmVuoto, 12.5);
  assert.equal(completate(m4, done(), { locations: L, byNum: AUT })[0].registrata, true);
});
test('V4.8.1-7: storico differenziato per compagnia, formato, stabilimento, terminal e tipo di strategia', async () => {
  const m = await mk(); for (let i = 0; i < 3; i++) { await out(m, ctxO('riuso'), 'riuscita'); await out(m, ctxO('riuso', 'ZIM'), 'inefficiente'); await out(m, ctxO('concatenazione'), 'inefficiente'); await out(m, ctxO('riuso', 'MSC', '20'), 'inefficiente'); }
  const s = (t, c, f, st) => storico(m, ctxO(t, c, f, st), 'x');
  assert.equal(s('riuso', 'MSC', '40').esito, 'riuscita'); assert.equal(s('riuso', 'ZIM', '40').esito, 'inefficiente'); assert.equal(s('riuso', 'MSC', '20').esito, 'inefficiente'); assert.equal(s('concatenazione', 'MSC', '40').esito, 'inefficiente');
  assert.match(s('riuso', 'MSC', '40').livello, /compagnia\+formato\+stabilimento\+terminal/); assert.equal(s('riuso', 'MSC', '40', 'C9').livello, 'compagnia+formato');
  assert.equal(s('riuso', 'MAERSK', '45', 'C9').livello, 'tipo'); assert.equal(s('riuso', 'MAERSK', '45', 'C9').n, 9);
  const d = learn(m).dettaglio; for (const k of ['tipoStrategia', 'compagnia', 'formato', 'stabilimento', 'terminal']) assert.ok(d.some(x => x.dim === k), k);
  const m2 = await mk(); await out(m2, ctxO('riuso'), 'inefficiente'); assert.equal(storico(m2, ctxO('riuso'), 'x').esito, 'in osservazione');
});
test('V4.8.1-8: le raccomandazioni migliorano con gli esiti reali (calibrazione e tasso di successo)', async () => {
  const m = await mk(); await seedReuse(m); const s0 = compare(m, trips(), ctxc())[0]; assert.equal(s0.risparmioAtteso, 42); assert.equal(s0.calibrazione, null);
  for (let i = 0; i < 3; i++) await out(m, ctxO('riuso'), 'riuscita', { risparmioStimato: 40, risparmioReale: 20 });
  assert.deepEqual(calibrazione(m, 'riuso'), { fattore: 0.5, n: 3 }); const s1 = compare(m, trips(), ctxc())[0];
  assert.equal(s1.risparmioKm, 42); assert.equal(s1.risparmioAtteso, 21); assert.ok(s1.score < s0.score + 1e-9 && s1.score === 21 * (4 / 5));
  assert.equal(calibrazione(await mk(), 'riuso'), null);
});
test('V4.8.1-9: dati LTS mai persistiti: esito rifiutato e nessuna scrittura', async () => {
  const lts = L.map(l => (l.id === 'C2' ? { ...l, fonte: 'lts' } : l)), m = await mk(), t = done(); const p = completate(m, t, { locations: lts, byNum: AUT })[0];
  assert.equal(p.lts, true); await assert.rejects(reg(m, t, {}, { locations: lts }), /LTS/); assert.equal(m.obs.length, 0);
  await assert.rejects(reg(m, t.map(x => ({ ...x, fonte: 'lts' }))), /LTS/); assert.equal(m.obs.length, 0);
  await seedReuse(m); assert.equal(compare(m, trips(), ctxc({ locations: lts }))[0].lts, true);
  const w = readFileSync(new URL('../learn48w.js', import.meta.url), 'utf8'); assert.ok(!/fetch\(|localStorage|XMLHttpRequest|indexedDB/.test(w)); assert.deepEqual([...w.matchAll(/from '(.+?)'/g)].map(x => x[1]), ['./learn48.js']);
});
test('V4.8.1-10: modulo di lettura senza scritture; unico scrittore learn48w.js; motore invariato', () => {
  const r = readFileSync(new URL('../learn48.js', import.meta.url), 'utf8'); assert.ok(!/\.(add|save|setCatalog|registerCombo|remove|purge)\(/.test(r));
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8'); assert.match(app, /registraEsito\(MEM/); assert.ok(!/MEM\.registerCombo/.test(app));
});
