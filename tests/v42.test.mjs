import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate, normalizeTrip, DEFAULTS, makeEnv } from '../engine.js';
import { prefill, dayEarn } from '../v40.js';
const app = readFileSync('app.js', 'utf8');
const nz = s => String(s || '').trim().toLowerCase();

test('V4.2-1: la precompilazione cliente non cambia l’operazione scelta e usa l’ultimo viaggio della stessa operazione', () => {
  const trips = [{ id: 'V1', cliente: 'Rossi', operazione: 'carico', compagnia: 'MSC', formato: '40' }, { id: 'V2', cliente: 'Rossi', operazione: 'scarico', compagnia: 'APL', formato: '20' }];
  for (const op of ['carico', 'scarico']) {
    const r = prefill(trips, [], 'Rossi', nz, op);
    assert.equal(r.values.operazione, undefined); assert.equal(r.da, op === 'carico' ? 'V1' : 'V2');
    assert.equal(r.values.compagnia, op === 'carico' ? 'MSC' : 'APL');
  }
  assert.equal(prefill([trips[1]], [], 'Rossi', nz, 'carico').da, null);
  assert.doesNotMatch(app, /pf\.values\.operazione/);
});
test('V4.2-2: spostamenti e modifiche orario agiscono sul viaggio originale, non sulla copia derivata', () => {
  const f = app.slice(app.indexOf('function applyMove'), app.indexOf('const moveTrip'));
  assert.match(f, /const t = S\.trips\.find\(x => x\.id === id\) \|\| TF\(/);
  assert.match(app, /const id = selTrip \|\| form\.unSel, t = S\.trips\.find\(x => x\.id === id\) \|\| TF\(/);
});
const L = [{ id: 'NA', porto: 'NA' }, { id: 'SA', porto: 'SA' }, { id: 'D', porto: null }, { id: 'C', porto: null }];
const env = makeEnv(L, { NA: { SA: 60, D: 30, C: 40 }, SA: { D: 50, C: 45 }, D: { C: 20 } }), cfg = { ...DEFAULTS };
const tr = (id, data, ora) => normalizeTrip({ id, cliente: 'c', compagnia: 'X', formato: '40', data, ora, tipo: 'sgancio', ritiro: 'SA', destinazione: 'NA', riconsegna: '', valore: 10 });
test('V4.2-3: compenso giornaliero = viaggi + navetta riconosciuta dal motore, una per giorno, somma dei giorni = totale motore', () => {
  const trips = [tr('1', '2026-12-21', '08:00'), tr('2', '2026-12-21', '12:00'), tr('3', '2026-12-21', '16:00'), tr('4', '2026-12-22', '08:00')];
  const r = evaluate({ id: 'A', base: 'NA', formati: ['40'], compagnie: [] }, trips, env, cfg); assert.ok(r.ok);
  const val = id => trips.find(t => t.id === id).valore, days = [...new Set(r.navs.map(n => n.day))];
  assert.equal(days.length, 2);
  const tot = days.reduce((q, d) => q + dayEarn(r.per.filter(x => Math.floor(x.begin / 1440) === d), val, r.navs, d, cfg.navettaValue), 0);
  assert.equal(tot, r.earn); assert.equal(r.earn, 40 + 2 * cfg.navettaValue);
  assert.equal(dayEarn(r.per.filter(x => Math.floor(x.begin / 1440) === days[0]), val, r.navs, days[0], cfg.navettaValue), 30 + cfg.navettaValue);
  assert.equal(dayEarn([], val, [], 0, 10), 0);
});
test('V4.2-4: il trascinamento riconosce anche il solo movimento verticale', () => {
  assert.match(app, /Math\.abs\(dx\) > 5 \|\| Math\.abs\(e\.clientY - b\._y0\) > 5/);
});
test('V4.2-5: con condizioni bloccanti l’indicatore non è verde', () => {
  assert.match(app, /verd = p\.unassigned\.length \|\| bl\.length \? 'bad' : allOk \? 'ok' : 'warn'/);
  assert.match(app, /'approvazione bloccata'/);
});
