import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scenario52 } from './simulate-v52.mjs';
import { apprendimento68, operativo68 } from './simulate-v68.mjs';
import * as E from '../engine.js';
import * as O from '../optimizer.js';
import { Memory, memStore } from '../memory.js';
/** V6.8: a parità di dati (nessun campo V6.8) il motore produce gli STESSI piani della V6.6 pubblicata. */
const V66 = 'b4c021dd88b707fef125e31c497376c6110b14c4', cwd = new URL('..', import.meta.url).pathname; let dir = null; try { execSync(`git cat-file -e ${V66}`, { cwd, stdio: 'ignore' }); dir = mkdtempSync(join(tmpdir(), 'lts66-')); execSync(`git archive ${V66} | tar -x -C ${dir} --wildcards '*.js' '*.mjs' '*.json'`, { cwd, shell: '/bin/bash' }); } catch { dir = null; }
test('motore V6.8 = V6.6 su dati V6.6: piani, motivi, indicatori e ricalcolo identici', { skip: dir ? false : 'commit V6.6 assente (clone parziale)' }, async () => {
  try {
    const e = await import(join(dir, 'engine.js')), o = await import(join(dir, 'optimizer.js')), m = await import(join(dir, 'memory.js')), obs = Array.from({ length: 40 }, (_, i) => ({ tipo: 'percorrenza', id: 'x' + i, ts: i, origine: 'reale', a: 'NA', b: 'C' + (1 + i % 4), previsti: 40, effettivi: 40 + i % 9, data: '2026-12-0' + (1 + i % 9), ora: '09:00' }));
    for (let s = 1; s <= 8; s++) { const sc = scenario52(s), f = async (X, Y, M) => { const mem = await new M(memStore()).load(); mem.obs = obs; const env = X.makeEnv(sc.env.locations, sc.env.tt, { dwell: sc.env.dwell, adj: s % 2 ? mem.etaHook(0.8) : undefined }), p = X.planTrips(sc.trips, sc.drivers, env, X.DEFAULTS), out = [p]; if (s < 3) out.push(Y.replan(sc.trips.slice(0, 40), sc.drivers, env, X.DEFAULTS, { byNum: {} }, { approved: {}, evento: { tipo: 'ritardo', tripId: sc.trips[0].id, minuti: 45 } }).best.plan); return JSON.stringify(out.map(p => [p.kpi, p.unassigned, p.byDriver.map(b => [b.driver.id, b.ev.per, b.ev.seg])])).replace(/"pv":"[^"]*",?/g, '').replace(/,}/g, '}'); };
      assert.equal(await f(E, O, Memory), await f(e, o, m.Memory), 'scenario ' + s); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('apprendimento sintetico 365 giorni (memoria a perdere): P80 e P90 coprono le osservazioni mai viste', async () => { const x = await apprendimento68(1); assert.equal(x.osservazioni, 4380); assert.ok(x.quantili.v68.copertura >= 0.8 && x.quantili.v68p90.copertura >= 0.9, JSON.stringify(x.quantili)); });
test('operatività casuale: conferme doppie, due schede e guasti non violano gli invarianti', async () => { for (let s = 1; s <= 6; s++) assert.deepEqual((await operativo68(s)).err, []); });
