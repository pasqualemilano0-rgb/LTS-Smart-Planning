#!/usr/bin/env node
/** V6.0 UPDATE MANAGER — costruzione del pacchetto pubblicabile: rimuove le funzioni di debug (`// <debug>` … `// </debug>`) e scrive `integrity.json` (SHA-256 di ogni file del precache del service worker). Uso: node scripts/build60.mjs <cartella>. */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const filesDi = sw => [...sw.match(/const FILES = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
export const nomeFile = f => (f === './' ? 'index.html' : f);
export const sha256 = buf => createHash('sha256').update(buf).digest('hex');
export const togliDebug = src => src.replace(/^[ \t]*\/\/ <debug>[\s\S]*?^[ \t]*\/\/ <\/debug>[ \t]*\r?\n?/gm, '');
export function costruisci(dir) {
  const app = join(dir, 'app.js'); const src = readFileSync(app, 'utf8'), pulito = togliDebug(src);
  if (/__lts\b|__ltsGo/.test(pulito)) throw new Error('funzioni di debug residue nel pacchetto'); writeFileSync(app, pulito);
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8'), files = {};
  for (const f of filesDi(sw)) { if (f === 'sw.js') continue; const n = nomeFile(f), p = join(dir, n); if (!existsSync(p)) throw new Error('file del precache assente: ' + n); files[n] = sha256(readFileSync(p)); }
  const out = { v: 1, versione: sw.match(/const V = '([^']+)'/)[1], files }; writeFileSync(join(dir, 'integrity.json'), JSON.stringify(out, null, 1) + '\n'); return out;
}
if (import.meta.url === 'file://' + process.argv[1]) { const o = costruisci(process.argv[2] || '_site'); console.log('pacchetto', o.versione, Object.keys(o.files).length, 'file con SHA-256'); }
