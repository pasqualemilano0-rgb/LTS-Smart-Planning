import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaClienti, maturato } from '../clienti65.mjs';
import { collect, apply, wipe, idUsati } from '../lts-import.mjs';
import { snapshot, sanitize, ripristina } from '../lavoro.js';
import { makeEnv, DEFAULTS } from '../engine.js';
import { iso6346Check } from '../containers.js';
import { OPS, applica, valutaRiuso, valutaRiconsegna, suggerimenti } from '../magazzino64.mjs';
/** V6.6 integrazione D1 Safety + Magazzino + Clienti: solo dati sintetici. */
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'), sede = n => ({ name: n, city: 'NOLA', address: 'VIA ' + n, mapsUrl: '', source: 'manual' }), N = 'TSTU300001' + iso6346Check('TSTU300001');
const leggi = (S, nomi, rev = 1) => apply(S, collect({ tariffs: { tariffs: [['ALFA', 5000], ['MAGA', 9900]].map(([client, cents], i) => ({ id: U(i + 1), client, city: 'NOLA', cents: cents * rev, revision: rev, updatedAt: '2037-01-01T00:00:00Z' })), extraRates: [] }, drivers: { drivers: [] }, states: [], catalogo: { customers: nomi.map(sede) }, usati: idUsati(S, []) }));
const prepara = () => {
  const S = { drivers: [], inattivi: [], locations: [{ id: 'NA', nome: 'Porto', tipo: 'porto', orari: { '*': [[0, 1440]] } }, { id: 'DEP', nome: 'Deposito', tipo: 'deposito', compagnie: ['MSC'] }], trips: [], sospesi: [], tt: {}, cfg: {}, locks: {}, tomb: {}, seq: 2, priv: { loc: {}, tt: {}, prof: {} } }; leggi(S, ['ALFA', 'MAGA']);
  const id = n => S.locations.find(l => l.cliente === n).id, A = id('ALFA'), G = id('MAGA'); for (const a of S.locations) for (const b of S.locations) if (a !== b) (S.tt[a.id] ??= {})[b.id] = 30;
  const CI = creaClienti({ S, blocchi: () => [], esc: String, MEM: { catalog: () => [] }, sync: { info: () => ({}) }, form: () => ({}) });
  const t = { id: 'V0001', uid: 'u-1', uv: 2, cliente: 'ALFA', compagnia: 'MSC', formato: '40', data: '2037-01-12', ora: '09:00', tipo: 'diretto', operazione: 'carico', priorita: 'normale', booking: 'B1', ritiro: 'DEP', destinazione: A, riconsegna: 'NA' }; CI.applica(t); S.trips.push(t);
  const c = { numero: N, compagnia: 'MSC', formato: '40', direzione: 'import', pienoVuoto: 'vuoto', stato: 'vuoto_disponibile', condizioni: 'idoneo', riconsegnaA: 'DEP', scadenzaRiconsegna: '2037-01-20T18:00', streetTurn: { autorizzato: true, riferimento: 'AUT-1' }, storico: [], mag: { ciclo: 'c1', n: 1, rev: 1, fase: 'vuoto', intento: 'riutilizzo', pren: null } };
  const x = () => ({ now: Date.parse('2037-01-04T08:00:00Z'), env: makeEnv(S.locations, S.tt), cfg: DEFAULTS, drivers: [{ id: 'D', base: 'NA', formati: ['40'], compagnie: [] }], navi: { B1: { apertura: '2037-01-01T00:00', cutoff: '2037-01-31T18:00' } }, magazzino: G, fermo: CI.fermo });
  return { S, CI, A, G, t, c, x };
};
test('riserva dal magazzino: compenso, revisione e maturato restano dell’ordine del cliente, anche dopo disconnessione e backup', () => {
  const { S, CI, A, G, t, c, x } = prepara(); assert.deepEqual([t.valore, t.vlts], [50, true]); const firma = t.tfirma;
  const r = OPS.riserva(c, S, { uid: 'u-1', conferma: true }, x()), annulla = applica(S, r.viaggi); assert.deepEqual([t.ritiro, t.container, t.valore, t.tfirma], [G, N, 50, firma]);
  assert.equal(CI.autoValue(t), 50, 'mai la tariffa del magazzino'); assert.equal(CI.autoValue({ ...t, ritiro: 'DEP' }), 50); CI.applica(t); assert.deepEqual([t.valore, t.tfirma], [50, firma]);
  const fatto = [{ ...t, esec: 'completato' }]; assert.deepEqual([maturato(fatto, A).euro, maturato(fatto, G).viaggi], [50, 0]);
  const salvato = JSON.stringify(snapshot(S)); assert.doesNotMatch(salvato, /ALFA|MAGA|"valore":50/); const giro = rev => { const Z = structuredClone({ ...S, live: undefined }); Z.live = S.live; wipe(Z); leggi(Z, ['ALFA', 'MAGA'], rev); return Z.trips[0]; };
  const u = giro(1); assert.deepEqual([u.id, u.uid, u.valore, u.container, u.mag64], ['V0001', 'u-1', 50, N, t.mag64]); assert.equal(giro(2).valore, null, 'revisione cambiata: importo da rileggere, mai quello nuovo');
  const B = { ...prepara().S, trips: [] }; ripristina(B, sanitize(JSON.parse(salvato))); leggi(B, ['ALFA', 'MAGA']); assert.deepEqual([B.trips[0]?.valore, B.trips[0]?.mag64], [50, t.mag64], 'importazione del backup');
  annulla(); assert.deepEqual([t.ritiro, t.container, t.valore], ['DEP', undefined, 50]);
});
test('sede rimossa dal catalogo: ordine e riconsegna non proposti né prenotabili dal magazzino; riattivazione', () => {
  const { S, G, t, c, x } = prepara(), re = /rimossi dal catalogo/; assert.equal(suggerimenti(c, S, x()).ok.length, 1);
  leggi(S, ['MAGA']); assert.equal(suggerimenti(c, S, x()).ok.length, 0); assert.match(valutaRiuso(c, t, S, x()).blocchi.join(), re); assert.throws(() => OPS.riserva(c, S, { uid: 'u-1', conferma: true }, x()), re); assert.deepEqual([S.trips.length, t.valore, t.container], [1, 50, undefined]);
  leggi(S, ['ALFA', 'MAGA']); assert.equal(suggerimenti(c, S, x()).ok.length, 1);
  applica(S, OPS.riserva(c, S, { uid: 'u-1', conferma: true }, x()).viaggi); leggi(S, ['ALFA']); assert.equal(S.locations.find(l => l.id === G)?.rimossa, true, 'magazzino in uso conservato');
  const d = { ...c, numero: 'ALTRO', mag: { ...c.mag, ciclo: 'c2', intento: 'riconsegna' } }; assert.match(valutaRiconsegna(d, { data: '2037-01-12', ora: '10:00', terminal: 'DEP' }, S, x()).blocchi.join(), re);
});
test('versione, precache e pubblicazione comprendono i moduli delle tre PR', () => {
  const leggiF = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), sw = leggiF('sw.js'), pg = leggiF('.github/workflows/pages.yml'); assert.match(sw, /^const V = 'lts-sp-v6\.9\.1-pwa25';/);
  for (const f of ['magazzino64.mjs', 'magazzino64-ui.mjs', 'clienti65.mjs', 'condiviso69.mjs', 'continuita661.mjs', 'memoria67.mjs', 'd1/client.mjs', 'd1/integrazione.mjs']) assert.ok(sw.includes(`'${f}'`) && pg.includes(f), f);
  assert.match(leggiF('app.js'), /if \(!editing\(\)\) render\(\);/, 'D1 non ridisegna durante una modifica');
});
