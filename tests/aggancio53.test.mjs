import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, DEFAULTS, normalizeTrip, validateTrip, planTrips } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { vincoliSemirimorchio } from '../autisti.js';
import { nuovoAggancio, inAttesa, statoAgg, STATO_AGG, disponibili, bilancio, alternative, segnaArrivo, confermaAggancio, nessunPronto, duplicati, vistaMotore, registraAgg, statAgg, dimenticaAgg, valutaAggancio, trasferte } from '../aggancio53.mjs';
const cfg = applyCalibration({ ...DEFAULTS });
const L = [{ id: 'C1', nome: 'Cliente Uno', tipo: 'cliente', cliente: 'UNO', orari: { '*': [[0, 1440]] } }, { id: 'TM', nome: 'Terminal', tipo: 'deposito', orari: { '*': [[0, 1440]] } }, { id: 'NA', nome: 'Napoli', tipo: 'porto', porto: 'NA', orari: { '*': [[0, 1440]] } }, { id: 'SA', nome: 'Salerno', tipo: 'porto', porto: 'SA', orari: { '*': [[0, 1440]] } }, { id: 'BASE', nome: 'Base', tipo: 'deposito', orari: { '*': [[0, 1440]] } }];
const tt = { C1: { TM: 40, NA: 60, SA: 30, BASE: 50 }, TM: { C1: 40, NA: 20, SA: 70, BASE: 30 }, NA: { C1: 60, TM: 20, SA: 70, BASE: 30 }, SA: { C1: 30, TM: 70, NA: 70, BASE: 80 }, BASE: { C1: 50, TM: 30, NA: 30, SA: 80 } };
const env = makeEnv(L, tt, {});
const num = i => 'MSCU' + String(1000000 + i).padStart(7, '0'), NOW = Date.parse('2027-01-12T08:00:00Z');
const pool = (n, { pronti = 0, stimati = 0 } = {}) => Array.from({ length: n }, (_, i) => ({ numero: num(i), stato: 'sganciato_cliente', sganciatoPresso: 'C1', direzione: i % 2 ? 'export' : 'import', compagnia: 'MSC', formato: '40', riconsegnaA: 'TM', ...(i < pronti ? { prontoConfermato: true } : i < pronti + stimati ? { disponibilePerAggancio: '2027-01-12T15:00' } : {}) }));
test('aggancio senza targa né container: stato AGGANCIO DA CONFERMARE, nessun campo obbligatorio sconosciuto', () => {
  const t = nuovoAggancio(1, { sito: 'C1', cliente: 'Cliente Uno', data: '2027-01-12', ora: '10:00' });
  assert.equal(inAttesa(t), true); assert.equal(statoAgg(t), STATO_AGG); assert.ok(!t.container && !t.targa && !t.compagnia && !t.formato); assert.equal(t.valore, null);
});
for (const N of [3, 5, 10]) {
  test(`${N} semirimorchi sganciati presso lo stesso cliente: nessuna assegnazione presunta, stima ≠ conferma, nessuna doppia assegnazione`, () => {
    const P = pool(N, { pronti: Math.floor(N / 2), stimati: N - Math.floor(N / 2) }), trips = Array.from({ length: N }, (_, i) => nuovoAggancio(i + 1, { sito: 'C1', cliente: 'Cliente Uno', data: '2027-01-12', ora: String(8 + i).padStart(2, '0') + ':00' }));
    const b = bilancio(P, trips, 'C1', NOW); assert.equal(b.richiesti, N); assert.equal(b.pronti, Math.floor(N / 2)); assert.equal(b.stimati, N - Math.floor(N / 2)); assert.equal(b.scoperti, N - b.pronti, 'la stima non conta come pronto');
    assert.ok(trips.every(t => !t.container), 'nessun semirimorchio presunto');
    assert.ok(alternative(P, trips, 'C1', NOW).some(a => a.tipo === 'attendi' && a.conferma === false));
    assert.match(confermaAggancio(trips, 'A0001', num(0), { containers: P }).error, /arrivo/);
    const usati = new Set(); for (const t of trips.slice(0, N)) { segnaArrivo(t, NOW); const libero = disponibili(P, trips, 'C1', NOW, t.id), c = [...libero.pronti, ...libero.stimati].find(x => !usati.has(x.numero)); const r = confermaAggancio(trips, t.id, c.numero, { containers: P, now: NOW }); assert.ok(r.ok, r.error); usati.add(c.numero); assert.deepEqual(r.daAggiornare, ['valore', 'percorrenza']); }
    assert.equal(usati.size, N, 'ogni aggancio identifica un semirimorchio diverso'); assert.equal(new Set(trips.map(t => t.container)).size, N);
    const extra = nuovoAggancio(99, { sito: 'C1', cliente: 'Cliente Uno', data: '2027-01-12', ora: '20:00' }); segnaArrivo(extra, NOW); trips.push(extra);
    assert.match(confermaAggancio(trips, 'A0099', num(0), { containers: P }).error, /già nel viaggio/); assert.equal(bilancio(P, trips, 'C1', NOW).oltreDisponibili, 1);
    assert.ok(alternative(P, trips, 'C1', NOW).some(a => a.tipo === 'sovrapprenotazione'));
  });
}
test('conferma aggiorna destinazione, compagnia, formato, direzione; resta una sola assegnazione per container', () => {
  const P = pool(3, { pronti: 3 }), t = nuovoAggancio(1, { sito: 'C1', cliente: 'Cliente Uno', data: '2027-01-12', ora: '10:00' }); segnaArrivo(t, NOW);
  const r = confermaAggancio([t], 'A0001', num(1), { containers: P, now: NOW }); assert.ok(r.ok); assert.deepEqual([t.container, t.compagnia, t.formato, t.operazione, t.destinazione, t.riconsegna], [num(1), 'MSC', '40', 'carico', 'TM', 'TM']); assert.equal(t.agg53.stato, 'confermato'); assert.equal(inAttesa(t), false);
  assert.match(confermaAggancio([t], 'A0001', num(2), { containers: P }).error, /non è un aggancio da confermare/);
});
test('nessun semirimorchio pronto all\'arrivo: torna da riprogrammare con alternative; esito appreso a 0', () => {
  const P = pool(3, { stimati: 3 }), t = nuovoAggancio(1, { sito: 'C1', cliente: 'Cliente Uno', data: '2027-01-12', ora: '10:00' }); assert.ok(nessunPronto(t).error); segnaArrivo(t, NOW);
  const r = nessunPronto(t, { containers: P, trips: [t], now: NOW }); assert.ok(r.ok); assert.ok(r.alternative.some(a => a.tipo === 'riprogramma')); assert.equal(t.agg53.pronti, 0); const e = registraAgg(null, { cliente: 'Uno', id: t.id, pronti: 0, totali: 3, data: '2027-01-12' }); assert.equal(statAgg(e).pronti, 0);
});
test('ritiri duplicati: due agganci identici presso lo stesso cliente allo stesso orario', () => {
  const a = nuovoAggancio(1, { sito: 'C1', cliente: 'U', data: '2027-01-12', ora: '10:00' }), b = nuovoAggancio(2, { sito: 'C1', cliente: 'U', data: '2027-01-12', ora: '10:00' }); assert.deepEqual(duplicati([a, b]), [['A0001', 'A0002']]);
});
test('apprendimento per cliente: probabilità di disponibilità, permanenza, frequenza; annullamento rimuove', () => {
  let e = null; [[1, 3, 30], [0, 3, 50], [2, 4, 40], [1, 5, 35]].forEach(([p, t, m], i) => { e = registraAgg(e, { cliente: 'Uno', id: 'A' + i, pronti: p, totali: t, permanenzaMin: m, data: `2027-01-${String(5 + i).padStart(2, '0')}`, riconsegna: 'TM' }); });
  const s = statAgg(e); assert.equal(s.n, 4); assert.equal(s.pronti, 3); assert.equal(s.probPronto, 0.667); assert.equal(s.permanenzaMediana, 37.5); assert.ok(s.frequenzaSettimana > 0); assert.equal(s.riconsegna, 'TM'); assert.equal(s.stato, 'confermato');
  assert.equal(statAgg(registraAgg(null, { cliente: 'Uno', id: 'x', pronti: 1, totali: 1, data: '2027-01-05' })).stato, 'stimato'); assert.equal(registraAgg(e, { cliente: 'Uno', id: 'A0', pronti: 1, totali: 3, permanenzaMin: 31, data: '2027-01-05' }).es.length, 4, 'idempotente per id');
  assert.equal(dimenticaAgg(e, ['A1', 'A2']).es.length, 2);
});
test('vista per il motore: pianificabile senza dati noti, mai salvata né con valore; autisti con semirimorchio fisso esclusi', () => {
  const t = nuovoAggancio(1, { sito: 'C1', cliente: 'Cliente Uno', data: '2027-01-12', ora: '10:00' }), drv = { id: 'D1', nome: 'Rossi', base: 'BASE', targa: 'AB123CD', formati: ['20', '40', '40HC', '45'], compagnie: [] }, v = vistaMotore(t, { containers: [], trips: [t], driver: drv, env });
  assert.deepEqual(validateTrip(normalizeTrip(v), env), []); assert.equal(v._stima, true); assert.equal(v.valore, null); assert.ok(!t.compagnia && !t.formato, 'il viaggio reale resta vuoto');
  const p = planTrips([v], [drv], env, cfg); assert.equal(p.unassigned.length, 0);
  const fisso = { ...drv, id: 'D2', semirimorchio: true }, vin = vincoliSemirimorchio([v], [fisso], env, cfg, {}); assert.equal(vin.trips.length, 0); assert.equal(vin.esclusi.length, 1);
});
test('valutazione: ore di guida, pernotto/compenso solo da LTS, confronto Napoli/Salerno, semirimorchio fisso escluso', () => {
  const drv = { id: 'D1', nome: 'Rossi', base: 'BASE', targa: 'AB123CD', formati: ['20', '40', '40HC', '45'], compagnie: [] }, prev = { id: 'P1', cliente: 'X', compagnia: 'MSC', formato: '40', tipo: 'diretto', operazione: 'scarico', ritiro: 'NA', destinazione: 'C1', riconsegna: 'TM', data: '2027-01-12', ora: '06:00' };
  const hook = nuovoAggancio(1, { sito: 'C1', cliente: 'Cliente Uno', data: '2027-01-13', ora: '09:00' }), r = valutaAggancio(prev, hook, { driver: drv, env, cfg, extras: { pernotto: 3500 } });
  assert.equal(r.stimaNonConfermata, true); assert.ok(r.opzioni.length > 0); assert.equal(r.naSa, false);
  const r2 = valutaAggancio({ ...prev, ritiro: 'SA', destinazione: 'C1' }, { ...hook, ritiro: 'NA' }, { driver: drv, env, cfg, extras: {} }); assert.equal(r2.naSa, true);
  assert.equal(valutaAggancio(prev, hook, { driver: { ...drv, semirimorchio: true }, env, cfg }).fattibile, false);
});
test('una sola trasferta per sgancio + aggancio dello stesso cliente, stesso autista e giorno', () => {
  const s = { id: 'V1', tipo: 'sgancio', cliente: 'Uno', data: '2027-01-12' }, h = { ...nuovoAggancio(2, { sito: 'C1', cliente: 'Uno', data: '2027-01-12', ora: '15:00' }) };
  assert.equal(trasferte([s, h], { V1: 'D1', A0002: 'D1' }), 1); assert.equal(trasferte([s, h], { V1: 'D1', A0002: 'D2' }), 2); assert.equal(trasferte([s, { ...h, data: '2027-01-13' }], { V1: 'D1', A0002: 'D1' }), 2);
});
import { statoSemirimorchio } from '../aggancio53.mjs';
/** Audit V5.3 Critical Stabilization */
test('audit: dopo il completamento del viaggio precedente lo stesso semirimorchio non è più offerto né confermabile (doppio ritiro)', () => {
  const P = pool(3, { pronti: 3 }), t1 = nuovoAggancio(1, { sito: 'C1', cliente: 'Uno', data: '2027-01-12', ora: '09:00' }); segnaArrivo(t1, NOW); assert.ok(confermaAggancio([t1], 'A0001', num(0), { containers: P, now: NOW }).ok);
  t1.esec = 'completato'; t1.tsFine = NOW + 3600e3; const t2 = nuovoAggancio(2, { sito: 'C1', cliente: 'Uno', data: '2027-01-13', ora: '09:00' }); segnaArrivo(t2, NOW + 864e5);
  const d = disponibili(P, [t1, t2], 'C1', NOW + 864e5, t2.id); assert.ok(![...d.pronti, ...d.stimati, ...d.sconosciuti].some(c => c.numero === num(0))); assert.match(confermaAggancio([t1, t2], 'A0002', num(0), { containers: P }).error, /già stato agganciato e riconsegnato/);
  const nuovoSgancio = P.map(c => c.numero === num(0) ? { ...c, ultimoSgancioTs: NOW + 7200e3 } : c); assert.ok(disponibili(nuovoSgancio, [t1, t2], 'C1', NOW + 864e5, t2.id).pronti.some(c => c.numero === num(0)), 'un nuovo sgancio registrato lo rende di nuovo disponibile');
});
test('audit: ciclo di vita del semirimorchio sganciato → da verificare → pronto → impegnato → agganciato → in viaggio → riconsegnato', () => {
  const c = { numero: num(0), stato: 'sganciato_cliente', sganciatoPresso: 'C1', direzione: 'import', compagnia: 'MSC', formato: '40', riconsegnaA: 'TM' }; assert.equal(statoSemirimorchio(c, []), 'sganciato');
  assert.equal(statoSemirimorchio({ ...c, disponibilePerAggancio: '2027-01-12T15:00' }, []), 'da_verificare'); assert.equal(statoSemirimorchio({ ...c, prontoConfermato: true }, []), 'pronto');
  const t = { id: 'A1', container: num(0), recupero: true, agg53: { stato: 'da_confermare' }, data: '2027-01-12' }; assert.equal(statoSemirimorchio(c, [t]), 'impegnato');
  t.agg53.stato = 'confermato'; assert.equal(statoSemirimorchio(c, [t]), 'agganciato'); t.esec = 'in_viaggio'; assert.equal(statoSemirimorchio(c, [t]), 'in_viaggio'); t.esec = 'completato'; assert.equal(statoSemirimorchio(c, [t]), 'riconsegnato');
});
test('audit: «nessuno pronto» invalida la disponibilità dichiarata e produce sempre alternative', () => {
  const P = pool(2, { pronti: 2 }), t = nuovoAggancio(1, { sito: 'C1', cliente: 'Uno', data: '2027-01-12', ora: '09:00' }); segnaArrivo(t, NOW);
  const r = nessunPronto(t, { containers: P, trips: [t], now: NOW }); assert.ok(r.ok); assert.deepEqual(r.invalida.sort(), [num(0), num(1)]); assert.ok(r.containers.every(c => c.prontoConfermato === false)); assert.equal(bilancio(r.containers, [t], 'C1', NOW).pronti, 0); assert.ok(r.alternative.length > 0);
});
test('audit: le alternative non propongono stabilimenti con soli semirimorchi già impegnati', () => {
  const P = [...pool(1, { pronti: 1 }), { ...pool(1, { pronti: 1 })[0], numero: num(7), sganciatoPresso: 'NA' }], t = nuovoAggancio(1, { sito: 'C1', cliente: 'Uno', data: '2027-01-12', ora: '09:00' }), occ = { id: 'X1', container: num(7), esec: undefined, data: '2027-01-12' };
  P[0] = { ...P[0], prontoConfermato: false, disponibilePerAggancio: undefined }; const alt = alternative(P, [t, occ], 'C1', NOW); assert.ok(!alt.some(a => a.tipo === 'altro_stabilimento'), 'NA ha un solo semirimorchio ed è impegnato'); assert.ok(alternative(P, [t], 'C1', NOW).some(a => a.tipo === 'altro_stabilimento' && a.sito === 'NA'));
});
test('audit: riconsegna mancante nel catalogo indicata durante la conferma', () => {
  const P = pool(1, { pronti: 1 }).map(c => ({ ...c, riconsegnaA: undefined })), t = nuovoAggancio(1, { sito: 'C1', cliente: 'Uno', data: '2027-01-12', ora: '09:00' }); segnaArrivo(t, NOW);
  assert.match(confermaAggancio([t], 'A0001', num(0), { containers: P }).error, /riconsegna/); assert.ok(confermaAggancio([t], 'A0001', num(0), { containers: P, riconsegna: 'TM' }).ok); assert.equal(t.destinazione, 'TM');
});
test('audit: nessun semirimorchio specifico è preassegnato; la vista motore non contiene numero né targa', () => {
  const P = pool(5, { pronti: 2 }), t = nuovoAggancio(1, { sito: 'C1', cliente: 'Uno', data: '2027-01-12', ora: '09:00' }), v = vistaMotore(t, { containers: P, trips: [t], env });
  assert.ok(!v.container && !v.targa && !v.agg53.numero); assert.ok(!t.container);
});
