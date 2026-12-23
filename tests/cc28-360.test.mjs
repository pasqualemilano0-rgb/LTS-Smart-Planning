/** PR #28 — foglio del piazzale, coda delle eccezioni e ricerca nel programma: regole pure, dati sintetici. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { firma } from '../assign53.mjs';
import { iso6346Check } from '../containers.js';
import { cercaProgramma, eccezioni, riepiloga } from '../control-center/programma.mjs';
import { impagina, pdfPiazzale } from '../control-center/piazzale-pdf.mjs';
const num = i => { const b = 'TSTU' + (300000 + i); return b + iso6346Check(b); }, D = '2037-01-13';
const viaggio = (i, x = {}) => ({ id: 'V' + i, uid: 'u' + i, data: D, ora: '08:00', operazione: 'scarico', tipo: 'diretto', cliente: 'Cliente Alfa', compagnia: 'MSC', formato: '40', container: num(i), ritiro: 'MAG', destinazione: 'CLI', riconsegna: 'DEP', valore: 1, mag64: { ciclo: 'c' + i, tipo: 'consegna', magazzino: 'MAG' }, ...x }), diretto = (i, x) => { const { mag64, ...t } = viaggio(i, { ritiro: 'TER', ...x }); return t; };
const firmaPr = t => [t.uid, t.data, t.ora, t.ritiro, t.destinazione, t.riconsegna, t.container].join('|');
const cont = (t, fase = 'pieno', pronto = null) => ({ tipo: 'container', cid: t.container, dati: { numero: t.container, compagnia: 'MSC', formato: '40', mag: { ciclo: t.mag64?.ciclo ?? 'x', n: 1, rev: 1, fase, pren: { uid: t.uid }, pronto } } }), MAG = { tipo: 'config', cid: 'magazzino', dati: { id: 'magazzino', struttura: 'MAG' } };
function piano(trips, giro, { approvato = true, plan = null } = {}) {
  const P = { byDriver: plan ?? giro.map(([id, ids]) => ({ driver: { id, nome: 'Autista ' + id }, trips: ids.map(i => structuredClone(trips.find(t => t.id === i))) })) };
  return { rev: 12, trips, drivers: giro.map(([id]) => ({ id, nome: 'Autista ' + id })), locations: [{ id: 'MAG', nome: 'Piazzale' }, { id: 'CLI', nome: 'Cliente Alfa' }], prog: { approval: approvato ? { hash: 'h', at: '2037-01-12T16:10:00.000Z' } : null, piano: approvato ? { hash: 'h', plan: P } : null, assign: Object.fromEntries(giro.flatMap(([id, L]) => L.map(i => [i, id]))), conf53: Object.fromEntries(trips.map(t => [t.id, firma(t)])) } };
}
const azioni = R => R.autisti.flatMap(a => a.righe.map(r => [a.id, r.seq, r.id, r.azione]));

test('foglio: solo passaggi al piazzale, sequenza della giornata, AGGANCIA solo con preparazione confermata', () => {
  const a = diretto(1), b = viaggio(2, { ora: '11:00' }), c = viaggio(3), d = viaggio(4, { ora: '12:00' }), e = viaggio(5, { ora: '15:00' }), f = viaggio(6, { ora: '16:00' }), g = diretto(7, { ora: '17:00', riconsegna: 'MAG', deposito68: { porto: 'TER' } }), ieri = viaggio(8, { data: '2037-01-12' });
  const s = piano([a, b, c, d, e, f, g, ieri], [['A', ['V8', 'V1', 'V2']], ['B', ['V3', 'V4', 'V5', 'V6', 'V7']]]);
  const R = riepiloga(s, [MAG, cont(b, 'pieno', { ts: 1, firma: firmaPr(b) }), cont(c), cont(d, 'scarico'), cont(e, 'pieno', { ts: 1, firma: 'di un altro viaggio' }), cont(ieri)], D);
  assert.deepEqual(azioni(R), [['B', 1, 'V3', 'CARICA'], ['B', 2, 'V4', 'ATTENDI'], ['B', 3, 'V5', 'CARICA'], ['B', 4, 'V6', 'ATTENDI'], ['B', 5, 'V7', 'RIENTRO'], ['A', 2, 'V2', 'AGGANCIA']]);
  assert.deepEqual(R.totali, { domani: 7, senzaAutista: 0, daConfermare: 0, esclusi: 0, aggancia: 1, carica: 2, attendi: 2, rientri: 1 });
});
test('foglio: niente senza conferma; viaggio modificato, riassegnato o completato resta fuori', () => {
  const L = [viaggio(1), viaggio(2, { ora: '10:00' }), viaggio(3, { ora: '12:00' })], G = [['A', ['V1', 'V2']], ['B', ['V3']]], obs = [MAG, ...L.map(t => cont(t))];
  const no = riepiloga(piano(L, G, { approvato: false }), obs, D); assert.equal(no.confermato, null); assert.deepEqual(no.autisti, []); assert.equal(no.totali.esclusi, 3); assert.throws(() => pdfPiazzale(no), /Nessun passaggio confermato/);
  const s = piano(L, G); s.trips = s.trips.map(t => (t.id === 'V1' ? { ...t, ora: '09:00' } : t)); s.prog.assign.V3 = 'A'; const R = riepiloga(s, obs, D); assert.deepEqual(azioni(R), [['A', 2, 'V2', 'CARICA']]); assert.equal(R.totali.esclusi, 2); assert.equal(R.totali.daConfermare, 2);
  const h = piano(L, G); h.prog.piano.hash = 'altro'; assert.equal(riepiloga(h, obs, D).confermato, null); assert.deepEqual(riepiloga(piano(L, G), obs.slice(1), D).autisti, [], 'piazzale non indicato: nulla di presunto'); assert.equal(riepiloga(null, [], D).totali.domani, 0);
});
test('foglio: un viaggio unito che va da cliente a cliente non passa dal piazzale', () => {
  const x = diretto(1), y = viaggio(2, { ora: '12:00', operazione: 'carico', riconsegna: 'TER' }), unito = { ...x, id: 'V1+V2', merged: ['V1', 'V2'], riconsegna: 'TER' }, s = piano([x, y], [['A', []]], { plan: [{ driver: { id: 'A', nome: 'Autista A' }, trips: [unito] }] }), R = riepiloga(s, [MAG, cont(y)], D);
  assert.deepEqual(R.autisti, []); assert.equal(R.totali.daConfermare, 0); assert.equal(R.totali.senzaAutista, 0);
});
test('pdf: A4, ogni passaggio una volta con casella, pagine numerate e intestazioni mai orfane', () => {
  const L = Array.from({ length: 90 }, (_, i) => viaggio(i, { ora: String(6 + (i % 3) * 4).padStart(2, '0') + ':00' })), G = Array.from({ length: 30 }, (_, d) => ['D' + String(d).padStart(2, '0'), [0, 1, 2].map(k => 'V' + (d * 3 + k))]), s = piano(L, G); s.drivers[0].nome = 'x'; s.prog.piano.plan.byDriver[0].driver.nome = 'Autista (Però) \\ con un nome molto lungo che non deve uscire dalla riga del foglio A4 di domani';
  const R = riepiloga(s, [MAG, ...L.map(t => cont(t))], D), t = Buffer.from(pdfPiazzale(R, { ora: 'oggi' })).toString('latin1'), n = +/\/Count (\d+)/.exec(t)[1]; for (const v of L) assert.equal(t.split(`(${v.container})`).length, 2); assert.equal((t.match(/ 15 15 re S/g)).length, 90); assert.equal((t.match(/MediaBox\[0 0 595\.28 841\.89\]/g)).length, n); for (let i = 1; i <= n; i++) assert.ok(t.includes(`(Pagina ${i} di ${n})`)); assert.match(t, /Autista \\\(Per\\362\\\) \\\\ con/); assert.ok(/^[\x00-\x7f]*$/.test(t));
  const xref = +/startxref\n(\d+)/.exec(t)[1]; assert.equal(t.slice(xref, xref + 4), 'xref'); [...t.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(t.slice(+m[1]).startsWith(`${i + 1} 0 obj`)));
  for (const p of impagina(R.autisti)) { assert.ok(p.at(-1).r, 'intestazione orfana'); assert.ok(p[0].autista); assert.ok(p.at(-1).y + 25 <= 842 - 52); }
});
test('eccezioni e ricerca: priorità stabile, piazzale urgente dopo le 17, nessuna voce inventata', () => {
  const T = { domani: 90, senzaAutista: 0, daConfermare: 4, esclusi: 0, aggancia: 0, carica: 7, attendi: 1, rientri: 0 }, q = m => eccezioni({ totali: T }, { minuti: m, torre: { margini: { testo: '2 critici', livello: 'ko' }, booking: { testo: 'Nessun booking', livello: 'gy' } }, anomalie: 3, approvazioni: 0 });
  assert.deepEqual(q(600).map(x => [x.peso, x.n]), [[1, 4], [1, '2 critici'], [2, 7], [2, 1], [3, 3]]); assert.equal(q(1021).find(x => x.n === 7).peso, 1); assert.deepEqual(eccezioni(null), []);
  const L = [viaggio(1, { booking: 'BK-77' }), viaggio(2)], P = riepiloga(piano(L, [['A', ['V1', 'V2']]]), [MAG, cont(L[0]), cont(viaggio(9))], D), c = cercaProgramma(P, (...x) => x.join(' ').includes('BK-77')); assert.deepEqual(c.viaggi.map(t => [t.id, t.autista]), [['V1', 'Autista A']]); assert.deepEqual(cercaProgramma(P, () => true).contenitori.map(x => x.numero), [num(9)], 'già nel viaggio: una voce sola'); assert.deepEqual(cercaProgramma(null, () => true).viaggi, []);
});
