import test from 'node:test';
import assert from 'node:assert/strict';
import { Memory, memStore } from '../memory.js';
import { learn, compare, kmReport, kmBetween, reliability, totaleRisparmio, signature } from '../learn48.js';
import { readFileSync } from 'node:fs';

const L = [{ id: 'T1', nome: 'Terminal SA', tipo: 'terminal', porto: 'SA' }, { id: 'C1', nome: 'Alfa', tipo: 'cliente' }, { id: 'C2', nome: 'Beta', tipo: 'cliente' }, { id: 'B', nome: 'Sede', tipo: 'base' }];
const mk = async (o = {}) => new Memory(memStore(), { origini: ['reale', 'simulazione', 'stima'], ...o }).load();
const rt = (m, a, b, km, pv, eff = 40, origine = 'reale') => m.registerRoute({ a, b, previsti: 40, effettivi: eff, km, pienoVuoto: pv, origine });
const trips = (extra = {}) => [
  { id: 'A', operazione: 'scarico', data: '2027-02-01', ora: '08:00', ritiro: 'T1', destinazione: 'C1', riconsegna: 'T1', compagnia: 'MSC', formato: '40', container: 'MSCU1234565', cliente: 'Alfa' },
  { id: 'B', operazione: 'carico', data: '2027-02-01', ora: '14:00', ritiro: 'T1', destinazione: 'C2', riconsegna: 'T1', compagnia: 'MSC', formato: '40', booking: 'BK1', cliente: 'Beta', ...extra },
];
const cont = (st) => ({ MSCU1234565: { compagnia: 'MSC', formato: '40', condizioni: 'idoneo', streetTurn: st } });

test('V4.8-1: l’apprendimento usa solo dati reali verificati: simulati/stimati e annullati esclusi', async () => {
  const m = await mk();
  await m.registerDwell({ cliente: 'Alfa', op: 'scarico', data: '2027-01-05', arrivo: '08:00', partenza: '09:00', formato: '40', origine: 'reale' });
  await m.registerDwell({ cliente: 'Alfa', op: 'scarico', data: '2027-01-06', arrivo: '08:00', partenza: '12:00', formato: '40', origine: 'simulazione' });
  await m.registerDwell({ cliente: 'Alfa', op: 'scarico', data: '2027-01-07', arrivo: '08:00', partenza: '12:00', formato: '40', origine: 'stima' });
  const r = await m.registerDwell({ cliente: 'Alfa', op: 'scarico', data: '2027-01-08', arrivo: '08:00', partenza: '12:00', formato: '40', origine: 'reale' }); await m.remove(r.id);
  const l = learn(m); assert.equal(l.clienti[0].scarico.n, 1); assert.equal(l.clienti[0].scarico.media, 60); assert.equal(l.escluse, 2 + 0);
});
test('V4.8-2: dati mancanti = non valutabile, mai zero presunto', async () => {
  const m = await mk(), l = learn(m);
  assert.equal(l.km.kmPieno, null); assert.equal(l.km.kmVuoto, null); assert.equal(l.km.quotaVuoto, null); assert.equal(l.km.attendibilita, 'non valutabile');
  assert.ok(l.strutture.every(s => s.media == null && s.attendibilita === 'non valutabile')); assert.equal(l.sgancio.media, null);
  await m.registerDwell({ cliente: 'Z', op: 'carico', data: '2027-01-05', arrivo: '08:00', partenza: '09:00', formato: '20', origine: 'reale' });
  assert.equal(learn(m).clienti[0].carico.attendibilita, 'non valutabile');
  assert.equal(reliability(2), 'non valutabile'); assert.equal(reliability(3), 'bassa'); assert.equal(reliability(6), 'media'); assert.equal(reliability(12), 'alta');
});
test('V4.8-3: percorrenze senza km non diventano 0; km pieno/vuoto solo se dichiarati', async () => {
  const m = await mk(); await rt(m, 'T1', 'C1', undefined, 'pieno'); await rt(m, 'T1', 'C1', 30, undefined); let k = kmReport(m);
  assert.equal(k.n, 0); assert.equal(k.senzaKm, 2); assert.equal(k.kmPieno, null);
  await rt(m, 'T1', 'C1', 30, 'pieno'); await rt(m, 'C1', 'T1', 10, 'vuoto'); k = kmReport(m);
  assert.deepEqual([k.kmPieno, k.kmVuoto, k.quotaVuoto], [30, 10, 25]);
  await rt(m, 'C1', 'C2', 99, 'vuoto', 40, 'simulazione'); assert.equal(kmReport(m).kmVuoto, 10);
});
test('V4.8-4: strategie riuscite e inefficienti dalle combinazioni reali', async () => {
  const m = await mk(), f = signature('IMPORT + EXPORT', 'T1', 'T1');
  for (let i = 0; i < 3; i++) await m.registerCombo({ firma: f, esito: 'riuscita', kmVuoto: 5 });
  for (let i = 0; i < 3; i++) await m.registerCombo({ firma: 'x|A>B', esito: 'inefficiente', kmVuoto: 40 });
  await m.registerCombo({ firma: 'y|A>B', esito: 'riuscita', origine: 'simulazione' });
  const s = learn(m).strategie, g = n => s.find(x => x.firma === n);
  assert.equal(g(f).esito, 'riuscita'); assert.equal(g('x|A>B').esito, 'inefficiente'); assert.equal(g('x|A>B').kmVuoto, 120); assert.equal(g('y|A>B'), undefined);
});
test('V4.8-5: riutilizzo container mai applicabile senza autorizzazione della compagnia', async () => {
  const m = await mk(); for (const [a, b, k] of [['C1', 'T1', 25], ['T1', 'C2', 25], ['C1', 'C2', 8]]) for (let i = 0; i < 3; i++) await rt(m, a, b, k, 'vuoto');
  const no = compare(m, trips(), { locations: L, byNum: cont({ autorizzato: false }) })[0], si = compare(m, trips(), { locations: L, byNum: cont({ autorizzato: true, riferimento: 'RIF-1' }) })[0];
  assert.equal(no.tipo, 'riuso_non_autorizzato'); assert.equal(no.applicabile, false); assert.ok(no.autorizzazioni.some(x => /non autorizzato/.test(x)));
  assert.equal(si.tipo, 'riuso_autorizzato'); assert.equal(si.applicabile, true);
  assert.equal(si.risparmioKm, 42); assert.equal(si.attendibilita, 'bassa'); assert.match(si.risparmioCalc, /25 \+ 25 − 8/);
  assert.match(si.approvazione, /manuale/); assert.ok(si.vincoli.length); assert.ok(si.motivazione);
});
test('V4.8-6: senza km appresi il risparmio è non valutabile (null), mai 0', async () => {
  const m = await mk(), s = compare(m, trips(), { locations: L, byNum: cont({ autorizzato: true, riferimento: 'R' }) })[0];
  assert.equal(s.risparmioKm, null); assert.equal(s.attendibilita, 'non valutabile'); assert.equal(s.risparmioCalc, 'non valutabile'); assert.equal(totaleRisparmio([s]).km, null);
});
test('V4.8-7: strategia con storico inefficiente o orari incompatibili non è proposta come applicabile', async () => {
  const m = await mk(); for (const [a, b, k] of [['C1', 'T1', 25], ['T1', 'C2', 25], ['C1', 'C2', 8]]) for (let i = 0; i < 3; i++) await rt(m, a, b, k, 'vuoto', 600);
  const by = cont({ autorizzato: true, riferimento: 'R' }), p = compare(m, trips(), { locations: L, byNum: by })[0];
  assert.equal(p.applicabile, false); assert.match(p.puntualita, /non compatibile/);
  const m2 = await mk(); for (let i = 0; i < 3; i++) await m2.registerCombo({ firma: signature('IMPORT + EXPORT', 'T1', 'T1'), esito: 'inefficiente', kmVuoto: 30 });
  const q = compare(m2, trips(), { locations: L, byNum: by })[0]; assert.equal(q.storico, 'inefficiente'); assert.equal(q.applicabile, false);
});
test('V4.8-8: ordinamento per km a vuoto risparmiati senza peggiorare fattibilità', async () => {
  const m = await mk(), tr = [...trips({ destinazione: 'C1', ritiro: 'T1' }), { id: 'D', operazione: 'carico', data: '2027-02-01', ora: '16:00', ritiro: 'T1', destinazione: 'C2', riconsegna: 'T1', compagnia: 'MSC', formato: '40', booking: 'BK2' }];
  for (const [a, b, k] of [['C1', 'T1', 25], ['T1', 'C2', 25], ['C1', 'C2', 8]]) for (let i = 0; i < 3; i++) await rt(m, a, b, k, 'vuoto');
  const r = compare(m, tr, { locations: L, byNum: cont({ autorizzato: true, riferimento: 'R' }) }); const app = r.filter(x => x.applicabile);
  assert.ok(r.findIndex(x => !x.applicabile) === -1 || r.findIndex(x => !x.applicabile) >= app.length);
  for (let i = 1; i < app.length; i++) assert.ok((app[i - 1].risparmioKm ?? -1) >= (app[i].risparmioKm ?? -1));
});
test('V4.8-9: equità e nessuna approvazione automatica', async () => {
  const m = await mk(), s = compare(m, trips({ autista: 'X' }).map((t, i) => ({ ...t, autista: i ? 'Y' : 'X' })), { locations: L, byNum: cont({ autorizzato: true, riferimento: 'R' }) })[0];
  assert.match(s.equita, /da verificare/); assert.match(s.approvazione, /nessuna applicazione automatica/);
  assert.ok(!('applica' in s) && !('approvata' in s));
});
test('V4.8-10: il modulo non modifica la memoria (sola lettura) e l’isolamento dal motore V3.6', async () => {
  const m = await mk(); await rt(m, 'T1', 'C1', 30, 'pieno'); const before = JSON.stringify(m.obs); learn(m); compare(m, trips(), { locations: L }); kmBetween(m, 'T1', 'C1');
  assert.equal(JSON.stringify(m.obs), before);
  const src = readFileSync(new URL('../learn48.js', import.meta.url), 'utf8');
  assert.ok(!/\.(add|save|setCatalog|registerCombo|remove|purge)\(/.test(src)); assert.ok(!/fetch\(|localStorage|XMLHttpRequest/.test(src));
  assert.deepEqual([...src.matchAll(/from '(.+?)'/g)].map(x => x[1]).sort(), ['./flow.js', './memory.js']);
});
