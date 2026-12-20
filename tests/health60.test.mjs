import test from 'node:test';
import assert from 'node:assert/strict';
import { memCore, Archivio, NS } from '../core60.mjs';
import { sanifica, registra, leggiRegistro, diagnosi, registraAnomalie, MAX_LOG, AREE } from '../health60.mjs';
import { MemoriaAtomica } from '../memoria53.mjs';
import { tomba } from '../lavoro.js';
/** V6.0 Health Monitor: autodiagnosi di persistenza, memoria, sincronizzazione e programmazione; registro sanificato (nessun dato di lavoro, nessun identificativo). */
const U = n => '00000000-0000-4000-9000-' + String(n).padStart(12, '0');
const fresh = () => ({ drivers: [{ id: 'D1', nome: 'Rossi' }], locations: [], trips: [], tt: {}, locks: {}, sospesi: [], cfg: {}, seq: 1 });
const ko = d => d.controlli.filter(c => !c.ok).map(c => c.codice);

test('registro sanificato: lista bianca di campi, codici validi, nessun testo libero né identificativo; anello limitato', async () => {
  const sporco = { area: 'persistenza', codice: 'invarianti', n: 3, nome: 'Mario Rossi', container: 'MSCU1234567', email: 'a@b.it', uid: U(1), t: 0 };
  const s = sanifica(sporco); assert.deepEqual(Object.keys(s).sort(), ['area', 'codice', 'n', 't']); assert.doesNotMatch(JSON.stringify(s), /Mario|MSCU|a@b|0000000/);
  for (const x of [null, {}, { area: 'altro', codice: 'x' }, { area: 'memoria', codice: 'Codice Con Spazi' }, { area: 'memoria', codice: 'MSCU1234567 ' }, { area: 'memoria', codice: 'a'.repeat(41) }]) assert.equal(sanifica(x), null);
  assert.equal(sanifica({ area: 'memoria', codice: 'x', n: 'Mario' }).n, 0); assert.equal(sanifica({ area: 'memoria', codice: 'x', n: 1e12 }).n, 1e6);
  const core = memCore(); for (let i = 0; i < MAX_LOG + 50; i++) await registra(core, { area: AREE[i % 5], codice: 'prova-' + (i % 7), n: i }); assert.equal((await leggiRegistro(core)).length, MAX_LOG);
  assert.equal(await registra(core, { area: 'x', codice: 'y' }), false);
});
test('diagnosi su dati integri: nessuna anomalia in alcuna area', async () => {
  const core = memCore(), a = new Archivio(core, { writer: 'A' }), S = fresh(); S.trips.push({ id: 'V0001', uid: U(1), uv: 2 }); S.assign = { V0001: 'D1' }; S.approval = { hash: 'h', at: '2031-01-01T00:00:00.000Z' }; await a.salva(S);
  const M = await new MemoriaAtomica(a.memoria('reale'), { origini: ['reale'] }).load(), d = await diagnosi({ S, archivio: a, core, MEM: M }); assert.equal(d.stato, 'ok', JSON.stringify(ko(d))); assert.deepEqual(new Set(d.controlli.map(c => c.area)), new Set(['persistenza', 'memoria', 'sincronizzazione', 'programmazione']));
});
test('diagnosi: rileva archivio danneggiato, invarianti violate, osservazioni orfane, scheda indietro, assegnazioni e approvazioni incoerenti — e registra solo codici', async () => {
  const core = memCore(), a = new Archivio(core, { writer: 'A' }), b = new Archivio(core, { writer: 'B' }), S = fresh(), S2 = fresh(); S.trips.push({ id: 'V0001', uid: U(1), uv: 2 }); await a.salva(S);
  const M = await new MemoriaAtomica(a.memoria('reale'), { origini: ['reale'] }).load();
  await M.setCatalog('profilo', 'did', { k: 'PRD:tempi|*', id: 'PRD:tempi|*', did: 'PRD:tempi|*', prd: true, es: [{ id: U(7), previsto: 1, reale: 2 }] }, 'reale'); tomba(S, 't', U(7), 'V0007');
  S.assign = { V9999: 'D1', V0001: 'ZZ' }; S.approval = { hash: 'h', at: '2031-01-01T00:00:00.000Z' }; S.revocata = '2031-02-01T00:00:00.000Z'; S.locks = { V8888: {} };
  await b.salva(S2); await core.put([[NS.lavoro + 'state', { v: 2, trips: 'GUASTO' }]]);
  const d = await diagnosi({ S, archivio: a, core, MEM: M }), k = ko(d); for (const c of ['archivio-valido', 'invarianti', 'osservazioni-orfane', 'assegnazioni-valide', 'approvazione-coerente']) assert.ok(k.includes(c), c + ' in ' + k);
  assert.equal(d.stato, 'errore'); const n = await registraAnomalie(core, d); assert.equal(n, k.length); const log = await leggiRegistro(core); assert.ok(log.length >= n); for (const e of log) { assert.deepEqual(Object.keys(e).sort(), ['area', 'codice', 'n', 't']); assert.doesNotMatch(JSON.stringify(e), /V9999|ZZ|0000000|PRD/); }
});
test('diagnosi: scheda indietro rispetto alla revisione archiviata → anomalia di sincronizzazione', async () => {
  const core = memCore(), a = new Archivio(core, { writer: 'A' }), b = new Archivio(core, { writer: 'B' }), SA = fresh(), SB = fresh(); SA.trips.push({ id: 'V0001', uid: U(1), uv: 2 }); await a.salva(SA); await b.aggiorna(SB); SB.trips.push({ id: 'V0002', uid: U(2), uv: 2 }); await b.salva(SB);
  const d = await diagnosi({ S: SA, archivio: a, core, MEM: null }); assert.ok(ko(d).includes('revisione-aggiornata')); assert.equal(d.stato, 'attenzione'); await a.aggiorna(SA); assert.equal((await diagnosi({ S: SA, archivio: a, core, MEM: null })).stato, 'ok');
});
