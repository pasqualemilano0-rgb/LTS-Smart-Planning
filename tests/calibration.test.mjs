import test from 'node:test';
import assert from 'node:assert/strict';
import { CALIBRATION as C, monthFromTargets, applyCalibration } from '../calibration.js';
import { DEFAULTS, needDaily } from '../engine.js';

test('obiettivi: 22 feriali × 38,57 + 2 sabati × 65,73 = 980', () => {
  assert.equal(C.weekdayTarget, 38.57); assert.equal(monthFromTargets(), 980); assert.equal(C.monthTarget, 980);
  assert.ok(Object.isFrozen(C));
});
test('applyCalibration: configurazione reale senza toccare il motore', () => {
  const cfg = applyCalibration({ ...DEFAULTS });
  assert.deepEqual([cfg.targetDay, cfg.targetMonth, cfg.monthDays, cfg.remainingDays, cfg.saturdaysWorked], [38.57, 980, 24, 24, 2]);
  assert.ok(Math.abs(needDaily(cfg, { mtd: { earned: 0 } }) - 980 / 24) < 1e-9);
});
test('nessun dato riservato nei file di calibrazione', async () => {
  const { readFileSync } = await import('node:fs');
  const t = readFileSync(new URL('../calibration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(t, /\b(241|164|4\.?861|1\.?162)\b/);
});
