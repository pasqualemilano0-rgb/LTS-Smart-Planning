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
  assert.match(html, /<title>LTS Smart Planning V5.1.0<\/title>/);
  assert.match(readFileSync('sw.js', 'utf8'), /lts-sp-v5\.1\.0/);
  assert.match(readFileSync('manifest.json', 'utf8'), /V5.1.0/);
});
