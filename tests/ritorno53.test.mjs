import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEnv, DEFAULTS } from '../engine.js';
import { applyCalibration } from '../calibration.js';
import { verificaRientro, guidaContinua } from '../ritorno53.mjs';
import { analizzaAutista } from '../predittivo53.mjs';
/** Audit V5.3: controlli normativi anche sulle tratte di rientro; sequenza multi-giorno. */
const cfg = applyCalibration({ ...DEFAULTS });
const ev = (drive, seg, start = 360) => ({ seg, drive, work: drive, duties: [{ start, end: seg.at(-1).to, drive, work: drive, ext: false, red: false }] });
const g = (from, min) => ({ k: 'guida', from, to: from + min });
test('rientro: dopo guida continua la pausa di 45 min è inserita e posticipa l\'arrivo', () => {
  const e = ev(200, [g(360, 200)]); assert.equal(guidaContinua(e.seg), 200);
  const r = verificaRientro(e, 250, cfg); assert.equal(r.pause, 1); assert.equal(r.fine, 560 + 250 + cfg.breakMin); assert.equal(r.ok, true);
});
test('rientro: guida giornaliera complessiva oltre il massimo → non conforme', () => {
  const e = ev(400, [g(360, 270), { k: 'pausa', from: 630, to: 675 }, g(675, 130)]); const r = verificaRientro(e, 250, cfg); assert.equal(r.ok, false); assert.match(r.motivi[0], /guida giornaliera/);
});
test('rientro: impegno giornaliero oltre il limite ridotto → non conforme; tra 13 e 15 h conta come ridotto', () => {
  const lungo = ev(300, [g(360, 270), { k: 'attesa', from: 630, to: 1000 }, g(1000, 30)]); assert.equal(verificaRientro(lungo, 120, cfg).ridotto, true);
  assert.equal(verificaRientro(ev(300, [g(360, 270), { k: 'attesa', from: 630, to: 1200 }, g(1200, 30)]), 240, cfg).ok, false);
});
test('rientro: lavoro notturno con il rientro oltre 10 h → non conforme', () => {
  const e = ev(420, [g(120, 270), { k: 'pausa', from: 390, to: 435 }, g(435, 150)], 120); const r = verificaRientro(e, 250, cfg); assert.equal(r.ok, false); assert.ok(r.motivi.some(m => /notturno|guida giornaliera/.test(m)));
});
const mkEnv = () => { const L = ['NA', 'T1', 'BASE', 'F', 'G', 'TF'].map(id => ({ id, nome: id, tipo: id === 'NA' ? 'porto' : id === 'F' || id === 'G' ? 'cliente' : 'deposito', porto: id === 'NA' ? 'NA' : null, orari: { '*': [[0, 1440]] }, riposo: true }));
  return makeEnv(L, { NA: { T1: 20, BASE: 30, F: 240, G: 40, TF: 230 }, T1: { BASE: 30, F: 230, G: 35, TF: 225 }, BASE: { F: 250, G: 40, TF: 250 }, F: { G: 230, TF: 15 }, G: { TF: 220 }, TF: {} }, { dwell: () => ({ min: 40, source: 'ipotesi' }) }); };
const tr = (id, data, ora, dest, o = {}) => ({ id, compagnia: 'MSC', formato: '40', tipo: 'diretto', operazione: 'scarico', ritiro: 'NA', destinazione: dest, riconsegna: 'T1', data, ora, ...o });
const drv = (o = {}) => ({ id: 'D1', nome: 'Rossi', base: 'BASE', targa: 'AB123CD', formati: ['20', '40', '40HC', '45'], compagnie: [], ...o });
test('sequenza: il rientro a fine turno notturno viene escluso nell\'intera sequenza (nessun rientro, pernotto obbligato)', () => {
  const T = [tr('a', '2027-01-12', '06:00', 'F', { riconsegna: 'TF' }), { ...tr('b', '2027-01-13', '07:00', 'F'), operazione: 'carico', ritiro: 'TF', riconsegna: 'NA' }];
  const r = analizzaAutista({ driver: drv(), trips: T, env: mkEnv(), cfg, extras: { pernotto: 3500 }, da: '2027-01-12', conSequenze: true });
  const rr = r.sequenze.find(s => s.vec.join('') === 'R'); assert.equal(rr.fattibile, false); assert.match(rr.motivi.join(' '), /notturno|guida giornaliera|impegno/);
});
test('sequenza: ore residue della settimana (guida già svolta) incidono sull\'intera sequenza', () => {
  const T = [tr('a', '2027-01-12', '06:00', 'F', { riconsegna: 'TF' }), { ...tr('b', '2027-01-13', '09:00', 'F'), operazione: 'carico', ritiro: 'TF', riconsegna: 'NA' }];
  const r = analizzaAutista({ driver: drv({ ore: { guidaSettimana: 3300, guidaSettimanaPrec: 0 } }), trips: T, env: mkEnv(), cfg, extras: { pernotto: 3500 }, da: '2027-01-12', conSequenze: true });
  assert.ok(r.sequenze.every(s => !s.fattibile)); assert.ok(r.sequenze.some(s => /settimanale/.test(s.motivi.join(' '))));
});
import { Memory, memStore } from '../memory.js';
test('predittore: le permanenze apprese (stesso hook di env() nella UI) modificano l\'analisi; senza memoria nessun cambiamento', async () => {
  const m = await new Memory(memStore(), { origini: ['reale'] }).load();
  const L = ['NA', 'T1', 'BASE', 'F'].map(id => ({ id, nome: id, tipo: id === 'NA' ? 'porto' : id === 'F' ? 'cliente' : 'deposito', porto: id === 'NA' ? 'NA' : null, orari: { '*': [[0, 1440]] }, riposo: true }));
  const tt = { NA: { T1: 20, BASE: 30, F: 90 }, T1: { BASE: 30, F: 80 }, BASE: { F: 100 }, F: { BASE: 100, T1: 80, NA: 90 } };
  const base = { dwell: () => null }, fatt = hook => makeEnv(L, tt, hook);
  const T = [tr('a', '2027-01-12', '08:00', 'F', { cliente: 'Acme' }), tr('b', '2027-01-13', '08:00', 'F', { cliente: 'Zeta' })], run = env => analizzaAutista({ driver: drv(), trips: T, env, cfg, extras: { pernotto: 3500 }, da: '2027-01-12' });
  const prima = run(fatt(base)).scelta.sequenza[0].fineTurno;
  for (let i = 0; i < 4; i++) await m.registerDwell({ cliente: 'Acme', sito: 'F', op: 'scarico', data: '2027-01-05', arrivo: '08:00', partenza: '11:00', formato: '40', origine: 'reale' });
  const dopo = run(fatt({ dwell: m.dwellHook() })).scelta.sequenza[0].fineTurno;
  assert.ok(dopo > prima, `fine turno ${prima} → ${dopo}`);
});
