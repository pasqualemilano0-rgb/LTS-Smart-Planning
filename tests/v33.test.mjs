import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const R = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = R('index.html'), css = R('styles.css'), app = R('app.js'), sw = R('sw.js');
test('V3.3: logo LTS, tema e navigazione presenti e in cache offline', () => {
  assert.ok(existsSync(new URL('../icons/lts-logo.png', import.meta.url))); assert.match(html, /icons\/smart-planning-logo\.png/); assert.match(sw, /icons\/smart-planning-logo\.png/);
  assert.match(html, /id="theme"/); assert.match(html, /id="more"/);
  const version = JSON.parse(R('manifest.json')).name.match(/ V(\d+\.\d+\.\d+)$/)?.[1];
  assert.ok(version);
  assert.match(sw, new RegExp("'lts-sp-v" + version.replace(/\./g, '\\.') + "(-[a-z0-9]+)*'"));
});
test('V3.3: tema scuro e layout responsive (barra inferiore mobile, laterale ≥900px)', () => {
  assert.match(css, /\[data-theme=dark\]/); assert.match(css, /prefers-color-scheme:dark/); assert.match(css, /@media\(min-width:900px\)/); assert.match(css, /#tabs\{position:fixed;left:0;right:0;bottom:0/); assert.match(css, /prefers-reduced-motion/);
});
test('V3.3: tema salvato in IndexedDB (nessun localStorage.setItem), flusso a 3 passi in Home', () => {
  assert.doesNotMatch(app, /localStorage\.setItem/); assert.match(app, /idbStore\('lts-sp-meta'\)\.set\('theme'/);
  for (const t of ['Nuovo viaggio', 'Genera programmazione', 'Approva']) assert.ok(app.includes(t), t);
  assert.match(app, /Indicatori avanzati/);
});
test('V3.3: regole di blocco dell’approvazione non aggirate dalla Home', () => {
  assert.match(app, /const approva = \(\) => \{ if \(blockers\(S\)\.length\)/); assert.match(app, /a2\.onclick = approva/); assert.match(app, /\$\('#apr'\)\.onclick = approva/);
});
test('V3.3: nessuna modalità demo, nessun segreto, nessun asset di terzi', () => {
  assert.doesNotMatch(app + html, /modalità demo|id="demo"/i); assert.doesNotMatch(app + css + html, /teusoft|portpro|trinium|conterminal|mastertrasporti/i);
});
