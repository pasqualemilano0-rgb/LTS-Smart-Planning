import test from 'node:test';
import assert from 'node:assert/strict';
import { planTrips, DEFAULTS, makeEnv } from '../engine.js';
import { compare, totaleRisparmio, risparmioReale } from '../learn48.js';
import { engineCtx, L0, TT, DRV, tr, pair, seed, ctx } from './fx483.mjs';
import { mk, rt } from './fx48.mjs';

/** Regressioni V4.8.4 con il motore V3.6 REALE (evaluate/validateTrip/planTrips). */
const un = t => ({ ...t, autista: undefined });
const exe = (m, esito, tipo, extra) => m.add({ tipo: 'combinazione', origine: 'reale', eseguita: true, firma: 'f', esito, kmVuoto: null, ctx: { tipoStrategia: tipo, base: null, compagnia: 'MSC', formato: '40', stabilimento: 'C2', terminal: 'T1', deposito: null }, ...extra });

test('V4.8.4-1: viaggio non assegnato: la proposta è proponibile solo se l’integrazione nel turno è verificata dal motore', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2']]); for (let i = 0; i < 3; i++) { await rt(m, 'T1', 'BS', 18, 'vuoto'); await rt(m, 'BS', 'T1', 22, 'vuoto'); } const [A, B] = pair('A', 'B', 'C1', 'C2', '2027-02-01'), E = engineCtx(L0, TT);
  const M = tr('M', 'scarico', 'C1', '12:00', { container: undefined });
  assert.equal(E.evaluate(DRV, [A, M]).ok, true, 'turno esistente valido'); assert.equal(E.evaluate(DRV, [A, un(B), M].map(x => ({ ...x, autista: 'X' })).sort((p, q) => p.ora.localeCompare(q.ora))).ok, false, 'integrare B nel turno viola il motore');
  for (const id of ['A>B', 'A>B~trad']) { const s = compare(m, [A, un(B), M], ctx()).find(x => x.id === id); assert.equal(s.proponibile, false, id + ' ' + JSON.stringify(s.blocchi)); assert.ok(s.blocchi.some(x => /intera programmazione di Xavier.*(APPUNTAMENTO|appuntamento)/.test(x)), JSON.stringify(s.blocchi)); }
  const ok = compare(m, [A, un(B)], ctx()).find(x => x.id === 'A>B~trad'); assert.equal(ok.proponibile, true, JSON.stringify([ok.mancanti, ok.blocchi])); assert.equal(ok.risparmioTipo, 'ipotetico'); assert.ok(ok.vincoli.some(x => /non assegnato.*integrazione nel turno verificata/.test(x)));
  assert.equal(compare(m, [un(A), un(B)], ctx()).find(x => x.id === 'A>B').proponibile, false, 'nessun autista: integrazione non verificabile');
});
test('V4.8.4-2: risparmio incrementale rispetto alla programmazione del motore: km già evitati esclusi', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2']]); const raw = pair('A', 'B', 'C1', 'C2', '2027-02-01').map(({ autista, ...t }) => t), plan = planTrips(raw, [DRV], makeEnv(L0, TT), { ...DEFAULTS }), mine = plan.byDriver.find(b => b.trips.length === 2);
  assert.ok(mine, 'il motore assegna entrambi i viaggi allo stesso autista'); const T = mine.trips.map(t => ({ ...raw.find(r => r.id === t.id), autista: 'X' }));
  const r = compare(m, T, ctx()), trad = r.find(x => x.id === 'A>B~trad'), ru = r.find(x => x.id === 'A>B');
  assert.equal(trad.proponibile, false); assert.equal(trad.risparmioKm, 0); assert.ok(trad.blocchi.some(x => /già evitati dal motore/.test(x)), 'concatenazione già in programmazione');
  assert.equal(ru.risparmioTipo, 'stimato'); assert.equal(ru.risparmio.stimato, 42); assert.equal(ru.risparmio.ipotetico, null); assert.match(ru.risparmioCalc, /incrementale: programmazione attuale 50 km − ottimizzata 8 km/);
  assert.equal(totaleRisparmio(r).km, 42);
});
test('V4.8.4-3: risparmio reale, stimato e ipotetico distinti; il totale conta solo lo stimato', async () => {
  const m = await mk(); await seed(m, [['C1', 'C2'], ['C3', 'C4']]); const P1 = pair('A', 'B', 'C1', 'C2', '2027-02-01'), P2 = pair('C', 'D', 'C3', 'C4', '2027-02-02').map((t, i) => (i ? un(t) : t));
  const r = compare(m, [...P1, ...P2], ctx()), a = r.find(x => x.id === 'A>B'), c = r.find(x => x.id === 'C>D');
  assert.equal(a.risparmioTipo, 'stimato'); assert.equal(c.risparmioTipo, 'ipotetico'); assert.deepEqual([a.risparmio.reale, c.risparmio.reale], [null, null]);
  const tot = totaleRisparmio(r); assert.equal(a.selezionata && c.selezionata, true); assert.equal(tot.km, 42); assert.equal(tot.n, 1); assert.equal(tot.nIpotetici, 1); assert.equal(tot.kmIpotetico, 42);
  for (const v of [10, 20, 30]) await exe(m, 'riuscita', 'riuso', { risparmioStimato: 40, risparmioReale: v });
  await exe(m, 'riuscita', 'riuso', { eseguita: false, risparmioReale: 999 }); await exe(m, 'riuscita', 'concatenazione', { risparmioReale: 5 });
  assert.deepEqual(risparmioReale(m, 'riuso'), { km: 20, n: 3 }); assert.equal(risparmioReale(m, 'concatenazione'), null);
  assert.deepEqual(compare(m, P1, ctx()).find(x => x.id === 'A>B').risparmio.reale, { km: 20, n: 3 });
});
