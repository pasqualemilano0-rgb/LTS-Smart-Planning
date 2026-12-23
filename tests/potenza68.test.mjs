import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, DEFAULTS, planTrips, evaluate, normalizeTrip, travel, dayIndex } from '../engine.js';
import { Memory, memStore } from '../memory.js';
import { memCore, Archivio } from '../core60.mjs';
import { MemoriaAtomica } from '../memoria53.mjs';
import { ripristina } from '../lavoro.js';
import { ricalcolaMirato, simulaRitardi, margini, attesaCliente, tratta, equitaPreventiva, viaggiUtili, creaRevisione, applicaRevisione, osservazioniRevisione, revisioni } from '../potenza68.mjs';
import { verify } from './verify.mjs';
/** V6.8 — moduli 1 (imprevisti), 2 (tempi contestuali) e 5 (equità). Solo dati sintetici. */
const G = '2027-01-12', LOC = [{ id: 'BASE', nome: 'Base', tipo: 'deposito' }, { id: 'MAG', nome: 'Piazzale', tipo: 'cliente', cliente: 'Piazzale' }, { id: 'DEP', nome: 'Deposito', tipo: 'deposito' }, { id: 'NA', nome: 'Porto', tipo: 'terminal', orari: { '*': [[0, 1440]] } }, { id: 'CLI', nome: 'Cliente', tipo: 'cliente', cliente: 'Cliente' }];
const TT = Object.fromEntries(LOC.map(a => [a.id, Object.fromEntries(LOC.filter(b => b !== a).map(b => [b.id, 40]))])), D = n => Array.from({ length: n }, (_, i) => ({ id: 'D' + i, nome: 'Autista ' + i, base: 'BASE', formati: ['20', '40'], compagnie: [] }));
const T = (i, ora, o = {}) => ({ id: 'V' + i, uid: 'u' + i, cliente: 'Cliente', compagnia: 'MSC', formato: '40', data: G, ora, tipo: 'diretto', operazione: 'carico', priorita: 'normale', booking: 'BK', ritiro: 'DEP', destinazione: 'CLI', riconsegna: 'NA', valore: 30, ...o });
const base = (trips, n = 2, o = {}) => ({ trips, drivers: D(n), env: makeEnv(LOC, TT), cfg: DEFAULTS, magazzino: 'MAG', ...o });
const m0 = dayIndex(G) * 1440, CUT = c => ({ accettazione: { cutoff: c } });

test('ricalcolo mirato: tocca solo il viaggio colpito, propone alternative valide e conserva il resto', () => {
  const a = base([T(1, '08:00'), T(2, '11:30'), T(3, '08:00')], 3, { assign: { V1: 'D0', V2: 'D0', V3: 'D1' }, confermati: { V2: 'D0' } }), snap = JSON.stringify(a);
  const r = ricalcolaMirato({ ...a, evento: { tipo: 'attesa_cliente', tripId: 'V1', minuti: 120 } });
  assert.equal(JSON.stringify(a), snap, 'nessun effetto sugli originali'); assert.deepEqual(r.colpiti.map(c => c.id), ['V2']); assert.equal(r.richiedeAutorizzazione, true); assert.deepEqual([r.assign.V1, r.assign.V3], ['D0', 'D1']);
  const tipi = r.colpiti[0].opzioni.map(o => o.tipo); assert.ok(['sostituzione', 'sequenza', 'piazzale', 'rinvio'].every(t => tipi.includes(t)), tipi.join()); assert.deepEqual(verify(r.plan, r.trips, a.env), []); assert.equal(r.nonAssegnati.length, 0);
  for (const o of r.colpiti[0].opzioni) { const q = ricalcolaMirato({ ...a, evento: { tipo: 'attesa_cliente', tripId: 'V1', minuti: 120 }, scelte: { V2: o.tipo } }); assert.equal(q.colpiti[0].scelta, o.tipo); assert.equal(q.nonAssegnati.length, 0, o.tipo); assert.deepEqual(verify(q.plan, q.trips, a.env), []); assert.ok(o.margine >= 0 && (o.cutoff == null || o.cutoff >= 0)); }
  const no = ricalcolaMirato({ ...a, evento: { tipo: 'attesa_cliente', tripId: 'V1', minuti: 120 }, scelte: { V2: 'nessuna' } }); assert.equal(no.colpiti[0].scelta, null); assert.equal(no.assign.V2, undefined);
});
test('ricalcolo: iniziati mai spostati, semirimorchio rispettato, impossibile resta impossibile', () => {
  const a = base([T(1, '08:00', { esec: 'in_viaggio' })], 2, { assign: { V1: 'D0' } }), e = { tipo: 'autista_indisponibile', driverId: 'D0', data: G };
  let r = ricalcolaMirato({ ...a, evento: e }); assert.deepEqual([r.colpiti.length, r.inCorso[0].id], [0, 'V1']);
  r = ricalcolaMirato({ ...a, trips: [T(1, '08:00')], evento: e }); assert.equal(r.assign.V1, 'D1');
  r = ricalcolaMirato({ ...a, trips: [T(1, '08:00')], evento: e, ammesso: d => d.id !== 'D1' }); assert.ok(!r.colpiti[0].opzioni.some(o => o.driver === 'D1'));
  r = ricalcolaMirato({ ...a, drivers: D(1), trips: [T(1, '08:00', CUT('2027-01-12T12:00'))], evento: e, magazzino: '' }); assert.equal(r.colpiti[0].opzioni.length, 0); assert.equal(r.assign.V1, undefined, 'mai reso fattibile');
});
test('ricalcolo: terminal chiuso, accettazione modificata, container non pronto, rientro in ritardo', () => {
  const a = base([T(1, '08:00'), T(2, '12:00', CUT('2027-01-13T20:00'))], 2, { assign: { V1: 'D0', V2: 'D1' } });
  let r = ricalcolaMirato({ ...a, evento: { tipo: 'terminal_chiuso', sito: 'NA', data: G, da: 540, a: 660 } }); assert.deepEqual(r.colpiti.map(c => c.id), ['V1']); assert.ok(r.colpiti[0].opzioni.length); assert.equal(verify(r.plan, r.trips, makeEnv(LOC.map(l => (l.id === 'NA' ? { ...l, chiusure: [{ data: G, da: 540, a: 660 }] } : l)), TT)).length, 0);
  r = ricalcolaMirato({ ...a, evento: { tipo: 'accettazione', booking: 'BK', cutoff: '2027-01-12T13:00' } }); assert.ok(r.colpiti.some(c => c.id === 'V2'));
  const c = { ...T(1, '08:00'), container: 'X1' }; r = ricalcolaMirato({ ...a, trips: [c], byNum: { X1: { numero: 'X1' } }, evento: { tipo: 'container_non_disponibile', numero: 'X1', fino: '2027-01-12T10:00' } }); assert.equal(r.colpiti[0].motivo, 'container non pronto'); for (const o of r.colpiti[0].opzioni) assert.ok((o.patch.data ?? G) > G || (o.patch.ora ?? '08:00') >= '10:00');
  r = ricalcolaMirato({ ...a, trips: [T(1, '08:00'), T(2, '11:30')], assign: { V1: 'D0', V2: 'D0' }, evento: { tipo: 'ritardo_rientro', tripId: 'V1', minuti: 240 } }); assert.deepEqual(r.colpiti.map(c => c.id), ['V2']);
});
test('cut-off al minuto e passaggio al giorno successivo', () => {
  const t = T(1, '08:00'), a = base([t], 1, { assign: { V1: 'D0' } }), fine = evaluate(a.drivers[0], [normalizeTrip(t)], a.env, a.cfg).per[0].end, iso = m => new Date(m * 6e4).toISOString().slice(0, 16), prova = c => ricalcolaMirato({ ...a, evento: { tipo: 'accettazione', booking: 'BK', cutoff: iso(c) } }).colpiti.length;
  const lim = [-1, 0, 1].map(k => prova(fine + k)); assert.deepEqual(lim, [1, 0, 0]);
  const n = T(2, '22:30', CUT('2027-01-13T01:09')), b = base([n], 1), e = evaluate(b.drivers[0], [normalizeTrip(n)], b.env, b.cfg), z = e.ok ? e.per[0].end : null; assert.ok(z == null || z <= m0 + 1440 + 69);
  const ok = evaluate(b.drivers[0], [normalizeTrip({ ...n, ...CUT('2027-01-13T23:00') })], b.env, b.cfg); assert.ok(ok.ok && ok.per[0].end > m0 + 1440, 'termina il giorno dopo entro il cut-off');
});
test('simulazioni +15/+30/+60/+120: dichiarate, nessuna memoria né dato modificato; attesa cliente mai inventata', async () => {
  const mem = await new Memory(memStore()).load(), a = base([T(1, '08:00'), T(2, '11:30')], 2, { assign: { V1: 'D0', V2: 'D0' }, mem }), s = JSON.stringify([a.trips, mem.obs]), L = simulaRitardi(a, ['V1']);
  assert.deepEqual(L.map(x => [x.minuti, x.simulazione]), [[15, true], [30, true], [60, true], [120, true]]); assert.equal(JSON.stringify([a.trips, mem.obs]), s); assert.ok(L[3].colpiti.length >= L[0].colpiti.length); assert.deepEqual(attesaCliente(mem, T(1, '08:00')), { misurata: false, n: 0 });
});
test('ETA contestuale: direzioni distinte, fascia, pieno/vuoto, inverso solo come stima, anomalie escluse', async () => {
  const mem = await new Memory(memStore()).load(), add = (a, b, eff, o = {}) => mem.registerRoute({ a, b, previsti: 60, effettivi: eff, data: '2027-01-05', ora: '09:00', origine: 'reale', ...o });
  for (let i = 0; i < 12; i++) { await add('A', 'B', 90 + i % 3, { dir: 'export', pienoVuoto: 'pieno' }); await add('A', 'B', 60 + i % 3, { ora: '15:00', dir: 'export', pienoVuoto: 'vuoto' }); } await add('A', 'B', 600);
  const w = (h, o) => ({ at: dayIndex('2027-01-12') * 1440 + h * 60, ...o }), mat = mem.etaInfo('A', 'B', 60, w(9, { dir: 'export', pv: 'pieno' })), pom = mem.etaInfo('A', 'B', 60, w(15, { dir: 'export', pv: 'vuoto' })), inv = mem.etaInfo('B', 'A', 60, w(9)), nul = mem.etaInfo('C', 'A', 60, w(9));
  assert.ok(mat.p50 >= 88 && pom.p50 <= 65, mat.p50 + '/' + pom.p50); assert.ok(mat.p50 <= mat.p80 && mat.p80 <= mat.p90 && mat.p90 < 200); assert.deepEqual([inv.fonte, inv.affidabilita, inv.min >= 60], ['stima da direzione inversa', 'bassa', true]); assert.deepEqual([nul.fonte, nul.n, nul.p80, nul.p90], ['stima', 0, 72, 84]); assert.equal(mat.ultima, '2027-01-05');
  assert.equal(mem.etaCtx(0.8)('C', 'A', 60, w(9)), 60); assert.equal(mem.etaCtx(0.9, { prudente: true })('C', 'A', 60, w(9)), 84);
  const n = mem.obs.length; await assert.rejects(new MemoriaAtomica(memStore(), { origini: ['reale'], vieta: ['simulazione'] }).load().then(x => x.registerRoute({ a: 'A', b: 'B', previsti: 60, effettivi: 90, origine: 'simulazione' }))); assert.equal(mem.obs.length, n);
  const env = makeEnv([{ id: 'A' }, { id: 'B' }], { A: { B: 60 } }); assert.equal(tratta(env, mem, 'B', 'A', w(9)).affidabilita, 'bassa');
});
test('motore contestuale: senza osservazioni il piano è identico a quello senza contesto', async () => {
  const mem = await new Memory(memStore()).load(), a = base([T(1, '08:00'), T(2, '11:30'), T(3, '14:00')], 2), p = planTrips(a.trips, a.drivers, a.env, a.cfg), q = planTrips(a.trips, a.drivers, makeEnv(LOC, TT, { adj: mem.etaCtx(0.8) }), a.cfg), s = x => JSON.stringify([x.kpi, x.byDriver.map(b => b.ev.per)]); assert.equal(s(q), s(p)); assert.deepEqual(verify(q, a.trips, makeEnv(LOC, TT, { adj: mem.etaCtx(0.8) })), []);
});
test('margini: appuntamento, chiusura, cut-off e tenuta P90', async () => {
  const mem = await new Memory(memStore()).load(), t = T(1, '08:00', CUT('2027-01-12T11:00')), L = LOC.map(l => (l.id === 'NA' ? { ...l, orari: { '*': [[0, 720]] } } : l)), env = makeEnv(L, TT), p = planTrips([t], D(1), env, DEFAULTS), fine = p.byDriver[0].ev.per[0].end, [m] = margini(p, env, makeEnv(L, TT, { adj: mem.etaCtx(0.9, { prudente: true }) }), DEFAULTS, mem);
  assert.equal(m.cutoff, m0 + 660 - fine); assert.equal(m.chiusura, m0 + 720 - fine); assert.ok(m.finePrudente == null || m.finePrudente > m.fine); assert.equal(m.affidabilita, 'nessuna');
});
test('orari datati validi anche senza orario ordinario', () => { const L = LOC.map(l => (l.id === 'CLI' ? { ...l, chiusure: [{ data: G, da: null, a: null, motivo: 'chiuso' }] } : l)), p = planTrips([T(1, '08:00')], D(1), makeEnv(L, TT), DEFAULTS); assert.equal(p.kpi.assigned, 0); assert.match(p.unassigned[0].reason, /chius/i); });
test('equità: verificato, completato, programmato e mancante separati; nessun doppio conteggio né giudizio su dati incompleti', () => {
  const dr = D(3); dr[0].mtd = { earned: 500, giorni: 9, fonte: 'lts', al: '2027-01-10' }; dr[1].mtd = { earned: 500, giorni: 9, fonte: 'manuale' };
  const tr = [T(1, '08:00', { esec: 'completato', data: '2027-01-09', autista: 'D0' }), T(2, '08:00', { esec: 'completato', data: '2027-01-11', autista: 'D0' }), T(3, '08:00', { esec: 'completato', data: '2027-01-09', autista: 'D1' }), T(4, '10:00', { valore: null }), T(5, '11:00')], e = equitaPreventiva({ drivers: dr, trips: tr, assign: { V4: 'D0', V5: 'D2' }, cfg: { ...DEFAULTS, targetDay: 35 }, oggi: G }), R = Object.fromEntries(e.righe.map(r => [r.id, r]));
  assert.deepEqual([R.D0.verificato, R.D0.completati, R.D0.programmato, R.D0.senzaImporto, R.D0.fonteMaturato], [500, 30, 0, 1, 'Registro Viaggi']); assert.ok(R.D1.doppio && R.D1.incompleto.length); assert.equal(R.D2.verificato, null); assert.ok(R.D2.incompleto.some(x => /non disponibile/.test(x))); assert.ok(e.fabbisogno.euro > 0 && e.fabbisogno.viaggi > 0); assert.deepEqual([e.obiettivo.feriale, e.obiettivo.mensile], [35, 980]);
});
test('viaggi utili: mai iniziati o bloccati, sequenze valide, vuoto non aumentato per gli spostamenti', () => {
  const tr = [T(1, '08:00'), T(2, '12:00'), T(3, '16:00')], env = makeEnv(LOC, TT), p = planTrips(tr, D(2), env, DEFAULTS, { locks: { V1: 'D0', V2: 'D0', V3: 'D0' } }), eco = [{ id: 'D0', proiezione: 900 }, { id: 'D1', proiezione: 0 }], u = viaggiUtili('D1', { plan: p, trips: tr, env, cfg: DEFAULTS, eco });
  for (const x of u) assert.ok(x.vuoto <= 0 && x.valore > 0); assert.equal(viaggiUtili('D1', { plan: p, trips: tr, env, cfg: DEFAULTS, eco, bloccati: { V1: 1, V2: 1, V3: 1 } }).length, 0);
});
test('viaggi utili: il programmato già compreso nella proiezione non conta due volte', () => {
  const tr = [T(1, '08:00'), T(2, '13:00')], env = makeEnv(LOC, TT), p = planTrips(tr, D(2), env, DEFAULTS, { locks: { V1: 'D0', V2: 'D0' } }), f = a => viaggiUtili('D1', { plan: p, trips: tr, env, cfg: DEFAULTS, eco: [{ id: 'D0', proiezione: a }, { id: 'D1', proiezione: 100 }] }).length;
  assert.deepEqual([f(129), f(130)].map(Boolean), [false, true]);
});
test('revisione: accettazione e annullamento esatti in una transazione, rifiutati se i dati cambiano, persistenti alla riapertura', async () => {
  const core = memCore(), apri = async () => { const S = { cfg: {}, locations: structuredClone(LOC), tt: TT, drivers: D(2), inattivi: [], trips: [], sospesi: [], seq: 1, locks: {}, tomb: {}, priv: { loc: {}, tt: {}, prof: {} } }, arch = new Archivio(core).attacca(S); arch.mem = 'reale'; const s = await arch.leggi(); if (s) ripristina(S, s); const mem = await new MemoriaAtomica(arch.memoria('reale'), { origini: ['reale'], vieta: ['simulazione'] }).load(); return { S, arch, mem, unita: async x => { const r = await arch.salva(S, { prima: x.prima, obs: { nome: 'reale', f: x.f } }); assert.ok(r.ok); await mem.sync(); } }; };
  const A = await apri(), { S, mem } = A; S.trips = [T(1, '08:00'), T(2, '11:30')]; S.locks = { V2: 'D0' }; const assign = { V1: 'D0', V2: 'D0' }; await A.arch.salva(S); const puliti = () => JSON.stringify([S.trips.map(({ _h, mod, uv, ...t }) => t), S.locks, S.drivers, S.locations.map(l => l.chiusure ?? null)]), s0 = puliti();
  const arg = () => ({ trips: S.trips, drivers: S.drivers, env: makeEnv(S.locations, TT), cfg: DEFAULTS, magazzino: 'MAG', assign, confermati: S.locks });
  for (const evento of [{ tipo: 'attesa_cliente', tripId: 'V1', minuti: 120 }, { tipo: 'autista_indisponibile', driverId: 'D0', data: G }, { tipo: 'terminal_chiuso', sito: 'NA', data: G, da: 540, a: 700, motivo: 'avviso' }]) {
    const viste = arg().trips, ris = ricalcolaMirato({ ...arg(), evento }), rv = creaRevisione({ S, obs: mem.obs, viste, ris, assignPrima: assign, now: 1 }), n = mem.obs.length;
    await A.unita({ prima: () => applicaRevisione(S, rv, 'dopo'), f: o => osservazioniRevisione(o ?? [], rv, 'dopo', 1, S) }); assert.equal(revisioni(mem.obs)[0].stato, 'accettata'); assert.notEqual(puliti(), s0); if (ris.assign.V2) assert.equal(S.locks.V2, ris.assign.V2); if (evento.tipo === 'terminal_chiuso') assert.equal(mem.catalog('anagrafica', 'lid').at(-1).chiusure.length, 1);
    const B = await apri(); assert.equal(JSON.stringify(revisioni(B.mem.obs)[0].evento), JSON.stringify(evento)); assert.equal(B.S.trips.length, 2);
    const last = revisioni(mem.obs)[0]; S.trips[0].ora = '08:05'; if (last.trips.some(t => t.id === 'V1' && 'ora' in t.dopo)) assert.throws(() => applicaRevisione(S, last, 'prima'), /modificato/); S.trips[0].ora = '08:00';
    await A.unita({ prima: () => applicaRevisione(S, last, 'prima'), f: o => osservazioniRevisione(o, last, 'prima', 2, S) }); assert.equal(puliti(), s0, evento.tipo); assert.equal(revisioni(mem.obs)[0].stato, 'annullata'); assert.ok(mem.obs.length > n + 1);
  }
  assert.deepEqual(revisioni(mem.obs).map(r => r.n), [3, 2, 1]);
});
test('ricalcolo: la consegna diretta di un pieno al piazzale rispetta la finestra corrente', () => {
  const t = T(1, '08:00', { riconsegna: 'MAG', deposito68: { porto: 'NA' } }), a = base([t], 2, { assign: { V1: 'D0' } }), ev = { tipo: 'autista_indisponibile', driverId: 'D0', data: G }, dir = acc => ricalcolaMirato({ ...a, evento: ev, accettato: () => acc }).colpiti[0].opzioni.some(o => o.tipo === 'diretta');
  assert.deepEqual([null, {}, { accettazione: { apertura: '2027-01-12T06:00', cutoff: '2027-01-12T20:00' } }, { accettazione: { apertura: '2027-01-14T08:00' } }, { accettazione: { cutoff: '2027-01-12T07:00' } }].map(dir), [false, true, true, false, false]);
});
