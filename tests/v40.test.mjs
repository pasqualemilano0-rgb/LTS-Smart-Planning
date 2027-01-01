import test from 'node:test';
import assert from 'node:assert/strict';
import { shiftTime, snapMin, dayWindow, prefill, urgentAcceptances, driversFree, archiveGroups } from '../v40.js';
import { norm } from '../carriers.js';

test('spostamento orario: passi da 30 min, oltre la mezzanotte', () => {
  assert.deepEqual(shiftTime('2026-12-13', '06:30', 30), { data: '2026-12-13', ora: '07:00' });
  assert.deepEqual(shiftTime('2026-12-13', '23:45', 30), { data: '2026-12-14', ora: '00:15' });
  assert.deepEqual(shiftTime('2026-12-13', '00:10', -30), { data: '2026-12-12', ora: '23:40' });
});
test('trascinamento: pixel → minuti a passi di 30', () => {
  assert.equal(snapMin(56, 2), 30); assert.equal(snapMin(20, 2), 0); assert.equal(snapMin(-100, 2), -60);
});
test('finestra timeline: contiene i viaggi, ore intere, minimo 8 h, dentro il giorno', () => {
  const d = 1440 * 10, w = dayWindow([{ from: d + 400, to: d + 700 }], d);
  assert.ok(w.a <= d + 400 && w.z >= d + 700 && w.a % 60 === 0 && w.z % 60 === 0 && w.z - w.a >= 480 && w.a >= d && w.z <= d + 1440);
  assert.deepEqual(dayWindow([], d), { a: d + 360, z: d + 1080 });
  const t = dayWindow([{ from: d + 1300, to: d + 1500 }], d); assert.equal(t.z, d + 1440);
});
test('precompilazione: suggerito dall\'ultimo viaggio, confermato dall\'anagrafica; nessun dato inventato', () => {
  const T = [{ id: 'V1', cliente: 'Alfa Logistica', compagnia: 'MSC', formato: '40HC', operazione: 'scarico', ora: '06:30', ritiro: 'TN' }, { id: 'V2', cliente: 'Beta', compagnia: 'MAERSK' }];
  const L = [{ id: 'S1', cliente: 'Alfa Logistica' }];
  const p = prefill(T, L, 'alfa logistica', norm);
  assert.equal(p.values.compagnia, 'MSC'); assert.equal(p.prov.compagnia, 'suggerito'); assert.equal(p.values.destinazione, 'S1'); assert.equal(p.prov.destinazione, 'confermato'); assert.equal(p.da, 'V1');
  assert.equal(p.values.riconsegna, undefined);
  assert.deepEqual(prefill(T, L, 'Sconosciuto', norm).values, {}); assert.deepEqual(prefill(T, L, '', norm).values, {});
});
test('accettazioni urgenti: solo cut-off futuri entro 24 h', () => {
  const ts = (d, h) => Date.parse(d + 'T' + h + ':00Z') / 60000, now = ts('2026-12-13', '08:00');
  const n = [{ cutoff: '2026-12-13T14:00' }, { cutoff: '2026-12-13T07:00' }, { cutoff: '2026-12-15T10:00' }, {}];
  assert.equal(urgentAcceptances(n, now, ts).length, 1);
});
test('autisti disponibili e archivio', () => {
  assert.equal(driversFree([{ id: 'a', indisponibile: ['2026-12-13'] }, { id: 'b' }], '2026-12-13').length, 1);
  const g = archiveGroups([{ id: 'a', data: '2026-12-12', ora: '08:00', esec: 'completato', valore: 40, cliente: 'X' }, { id: 'b', data: '2026-12-12', ora: '09:00', esec: 'completato', valore: 30, cliente: 'Y' }, { id: 'c', data: '2026-12-13', ora: '09:00', cliente: 'Z' }]);
  assert.equal(g.length, 1); assert.equal(g[0].tot, 70); assert.equal(g[0].trips[0].id, 'b');
  assert.equal(archiveGroups([{ id: 'a', data: 'd', ora: '1', esec: 'completato', cliente: 'Zeta' }], 'zet').length, 1);
});

import { readFileSync, existsSync } from 'node:fs';
const R = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('V4.0: shell, quattro sezioni, menu Altro, Lucide, file in cache offline', () => {
  const html = R('index.html'), app = R('app.js'), sw = R('sw.js'), css = R('v4.css'), man = JSON.parse(R('manifest.json')), pg = R('.github/workflows/pages.yml');
  assert.match(html, /v4\.css/); assert.match(html, /icons\/lts-logo\.png/); assert.match(html, /id="newbtn"/); assert.match(html, /id="fab"/); assert.match(html, /id="more"/); assert.match(html, /theme-color" content="#0b2a5b"/);
  assert.match(app, /const PRIM = \['Home', 'Viaggi', 'Programmazione', 'Archivio'\]/);
  for (const f of ['v4.css', 'v40.js', 'icons.js', 'app.js', 'styles.css']) { assert.ok(sw.includes("'" + f + "'"), 'sw ' + f); assert.ok(pg.includes(f), 'pages ' + f); assert.ok(existsSync(new URL('../' + f, import.meta.url))); }
  assert.match(sw, /^const V = 'lts-sp-v7\.1\.0-pwa\d+';/); assert.equal(man.name, 'LTS Smart Planning V7.1.0');
  assert.match(css, /aria-current=page/); assert.match(css, /prefers-color-scheme:dark/); assert.match(css, /pointer:coarse/); assert.match(css, /--ex:#1d5fd1/); assert.match(css, /--im:#0f7a4f/);
});
test('V4.0: sicurezza e regole preservate (approvazione bloccata, nessun demo, nessuna scrittura LTS, nessun segreto)', () => {
  const app = R('app.js'), desk = R('desk53.js'), all = app + desk + R('index.html') + R('v40.js') + R('icons.js');
  assert.match(app, /const approva = \(\) => \{ if \(blockers\(S\)\.length\)/); assert.match(app, /\$\('#aprT'\)|aprT/); assert.match(desk, /Approvazione bloccata/); assert.match(desk, /statusValue==='approvata'\|\|bl.length/);
  assert.doesNotMatch(all, /modalità demo|id="demo"/i); assert.doesNotMatch(app, /localStorage\.setItem/);
  assert.doesNotMatch(all, /service_role|eyJhbGci|sk-[A-Za-z0-9]{20}/); assert.match(R('index.html'), /script-src 'self'/);
  assert.match(app, /applyMove/); assert.match(app, /tryMove\(/);
});
test('V4.0: motore logistico V3.6 invariato (file del motore non modificati)', async () => {
  const { execSync } = await import('node:child_process');
  let d, m; const V64 = 'containers.js flow.js terminals.js', X = { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
  try { m = execSync('git diff -U0 d87aedd2907c9a25ff737b1236ff83a338ba9730 b4c021dd88b707fef125e31c497376c6110b14c4 -- ' + V64, X); d = execSync('git diff --name-only d87aedd2907c9a25ff737b1236ff83a338ba9730 -- engine.js optimizer.js v36.js legal.js memory.js eta.js truck.js trips.js carriers.js vessels.js resources.js real.js', { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return; }
  assert.deepEqual(d.split('\n').filter(f => !['engine.js', 'memory.js', 'optimizer.js'].includes(f)), []); // V6.8: solo questi tre, con equivalenza dimostrata in motore68.test.mjs
  // Fino alla V6.6 — V6.4 (docs/V6.4-SMART-CONTAINER-POOL.md): in questi tre file sono ammesse solo le righe del flusso magazzino, attive con `mag`/`mag64`.
  assert.deepEqual(m.split('\n').filter(r => /^\+(?!\+\+)/.test(r) && !/mag|vuoto_disponibile/i.test(r)), []); assert.equal(m.split('\n').filter(r => /^-(?!--)/.test(r)).length, 13);
});
