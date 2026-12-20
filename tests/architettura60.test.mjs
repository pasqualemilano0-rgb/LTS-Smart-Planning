import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
/** V6.0 architettura: responsabilità separate (interfaccia / sessione / archivio / recupero / salute), nessuna scrittura diretta non controllata, nessuna dipendenza circolare, nessun codice di debug fuori dai blocchi rimossi dalla costruzione pubblicabile. */
const ROOT = new URL('..', import.meta.url).pathname, R = f => readFileSync(ROOT + f, 'utf8');
const sorgenti = readdirSync(ROOT).filter(f => /\.(m?js)$/.test(f) && f !== 'sw.js');
const importi = f => [...R(f).matchAll(/(?:^|\n)\s*import\s[^;]*?from\s+'(\.\/[^']+)'/g)].map(m => m[1].slice(2));

test('nessun accesso diretto agli archivi persistenti fuori dai moduli di persistenza', () => {
  const PERSISTENZA = new Set(['core60.mjs', 'lavoro.js', 'memory.js', 'memoria53.mjs', 'sessione60.mjs', 'recovery60.mjs']);
  for (const f of sorgenti) { const s = R(f); if (/indexedDB\.open|new BroadcastChannel/.test(s)) assert.ok(PERSISTENZA.has(f) || f === 'sessione60.mjs', `${f}: accesso diretto a IndexedDB`); }
  const app = R('app.js'); assert.doesNotMatch(app, /indexedDB\.(open|deleteDatabase)|BroadcastChannel|localStorage\.(setItem|removeItem|clear)/, 'app.js non scrive direttamente');
  assert.doesNotMatch(app, /\b(wkSalva|idbWork|lsStore|idbAtomico|idbCore)\b/, 'app.js non usa archivi né salvataggi diretti');
  assert.doesNotMatch(app, /idbStore\('lts-sp-(meta|work|memory-real)/, 'nessun accesso diretto ai vecchi archivi');
});
test('solo il Data Core scrive lo stato di lavoro (salva/conMeta) e solo recovery/sessione toccano backup e migrazioni', () => {
  for (const f of sorgenti) { if (['core60.mjs', 'lavoro.js', 'recovery60.mjs'].includes(f)) continue; assert.doesNotMatch(R(f), /\bsalva\(\s*[a-zA-Z.]*lav|conMeta\(/, `${f}: scrive lo stato fuori dal Data Core`); }
  for (const f of sorgenti) { if (['recovery60.mjs', 'health60.mjs', 'sessione60.mjs', 'app.js'].includes(f)) continue; assert.doesNotMatch(R(f), /['"]b:ring['"]|NS\.backup|x:mig/, `${f}: tocca backup/migrazioni`); }
});
test('livelli: core ← recovery ← health/sessione ← app; nessun modulo dei livelli bassi importa quelli alti o l’interfaccia', () => {
  const liv = { 'lavoro.js': 0, 'core60.mjs': 1, 'recovery60.mjs': 2, 'health60.mjs': 3, 'sessione60.mjs': 4, 'app.js': 5 };
  for (const [f, l] of Object.entries(liv)) for (const d of importi(f)) { if (d in liv) assert.ok(liv[d] < l || liv[d] === l && false, `${f} (liv ${l}) importa ${d} (liv ${liv[d]})`); assert.notEqual(d, 'app.js'); }
  for (const f of ['core60.mjs', 'recovery60.mjs', 'health60.mjs', 'sessione60.mjs']) assert.doesNotMatch(R(f).replace(/\/\*\*[\s\S]*?\*\//g, ''), /\bdocument\.(getElementById|querySelector|createElement)|\.innerHTML/, `${f}: nessuna interfaccia`);
});
test('nessuna dipendenza circolare tra i moduli', () => {
  const g = Object.fromEntries(sorgenti.map(f => [f, importi(f).filter(d => sorgenti.includes(d))])), stato = {};
  const visita = (f, via) => { if (stato[f] === 2) return; assert.notEqual(stato[f], 1, 'ciclo: ' + [...via, f].join(' → ')); stato[f] = 1; for (const d of g[f] ?? []) visita(d, [...via, f]); stato[f] = 2; };
  for (const f of sorgenti) visita(f, []);
});
test('app.js: persistenza, sincronizzazione e recupero estratti (responsabilità ridotte rispetto alla V5.3)', () => {
  const app = R('app.js'); assert.doesNotMatch(app, /\b(WORK|workReady|workCache|flushSave|openWork|wkAggiorna|wkCanale)\b/); assert.match(app, /creaSessione\(/);
  assert.ok(app.split('\n').length < 1800, 'righe di app.js: ' + app.split('\n').length);
});
test('debug: __lts e __ltsGo solo dentro i blocchi <debug>', () => {
  for (const f of sorgenti) { const s = R(f).replace(/^[ \t]*\/\/ <debug>[\s\S]*?^[ \t]*\/\/ <\/debug>[ \t]*\r?\n?/gm, ''); assert.doesNotMatch(s, /window\.__lts\b|window\.__ltsGo|__lts\s*=/, f); }
});
