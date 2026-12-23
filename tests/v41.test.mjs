import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync('app.js', 'utf8'), css = readFileSync('v4.css', 'utf8'), html = readFileSync('index.html', 'utf8');

test('V4.1-1: le operazioni delle schede mobili sono pulsanti reali (non display:contents) con stato aria-pressed', () => {
  assert.doesNotMatch(css, /\.sq button\{[^}]*display:contents/);
  assert.match(css, /\.sq \.opb\{[^}]*display:grid/);
  assert.match(css, /\.sq \.opb:focus-visible\{outline/);
  assert.match(app, /class="opb[^"]*"[^>]*aria-pressed=/);
});
test('V4.1-2: dopo uno spostamento sulla timeline il focus torna sul viaggio spostato', () => {
  const f = app.slice(app.indexOf('function applyMove'), app.indexOf('const moveTrip'));
  assert.match(f, /render\(\);\s*document\.querySelector\(`\.tb\[data-trip="\$\{id\}"\]`\)\?\.focus\(\)/);
});
test('V4.1-3: il pulsante flottante non copre i comandi: Nuovo viaggio è nell’intestazione, FAB sempre nascosto', () => {
  assert.match(css, /\.fab\{display:none!important\}/);
  assert.match(css, /#newbtn\{display:inline-flex/);
  assert.match(app, /#newbtn'\)\.setAttribute\('aria-label', 'Nuovo viaggio'\)/);
});
test('V4.1-4: menu Altro: il focus entra nel menu all’apertura e il tocco esterno lo chiude', () => {
  assert.match(app, /if \(!m\.hidden\) \$\('#more button'\)\?\.focus\(\)/);
  assert.match(app, /addEventListener\('pointerdown'[\s\S]{0,200}m\.hidden = true/);
});
test('V4.1-5: nessuna emoji pittografica residua nell’interfaccia (solo icone Lucide)', () => {
  const m = app.match(/[\u{1F300}-\u{1FAFF}]/gu);
  assert.equal(m, null, 'emoji trovate: ' + m);
});
test('V4.1: versione e cache aggiornate, motore invariato', () => {
  const man = JSON.parse(readFileSync('manifest.json', 'utf8')), v = man.name.match(/^LTS Smart Planning V(\d+\.\d+\.\d+)$/)?.[1];
  assert.equal(v, '6.6.1'); assert.equal(html.match(/<title>(.*?)<\/title>/)[1], man.name);
  assert.equal(readFileSync('sw.js', 'utf8').match(/^const V = '(lts-sp-v[\d.]+)-pwa\d+';/)?.[1], 'lts-sp-v' + v);
  assert.deepEqual([man.id, man.start_url, man.scope, man.short_name, man.display], ['./', './', './', 'Smart Planning', 'standalone'], 'identità PWA invariata');
  assert.match(readFileSync('core60.mjs', 'utf8'), /'lts-sp-core'/, 'archivio IndexedDB invariato');
});
