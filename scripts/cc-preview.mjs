/** Anteprima ISOLATA del Control Center unificato (solo 127.0.0.1, nessun servizio reale).
 *   node scripts/cc-preview.mjs [porta]     avvia l'anteprima
 *   node scripts/cc-preview.mjs --manifest  rigenera control-center/registro-manifest.json dal clone LTS_REGISTRO_DIR
 * Il codice Admin reale NON è copiato nel repository: è letto dal commit fissato (clone locale LTS_REGISTRO_DIR oppure raw.githubusercontent.com, in sola lettura) e verificato con SHA-256. */
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, extname, posix, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { creaBackend } from '../control-center/anteprima/backend.mjs';

const ROOT = resolve(fileURLToPath(new URL('../', import.meta.url))), CACHE = resolve(ROOT, '.cc-cache'), MANIFEST = resolve(ROOT, 'control-center/registro-manifest.json');
const REPO = 'pasqualemilano0-rgb/LTS-Registro-Viaggi', REG = '/LTS-Registro-Viaggi/', PLA = '/LTS-Smart-Planning/';
const MIME = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.pdf': 'application/pdf' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; worker-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";
const sha = b => createHash('sha256').update(b).digest('hex');
const leggiManifest = async () => JSON.parse(await readFile(MANIFEST, 'utf8'));

/** Sorgente grezza di un file del Registro al commit fissato: clone locale, altrimenti rete in sola lettura. */
async function sorgente(commit, f) {
  const dir = process.env.LTS_REGISTRO_DIR;
  if (dir) { try { return execFileSync('git', ['-C', dir, 'show', `${commit}:${f}`], { maxBuffer: 32 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return readFile(resolve(dir, f)); } }
  const url = `https://raw.githubusercontent.com/${REPO}/${commit}/${f}`;
  try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); if (r.ok) return Buffer.from(await r.arrayBuffer()); } catch { /* si prova con curl, che rispetta il proxy dell'ambiente */ }
  return execFileSync('curl', ['-fsS', '--max-time', '30', url], { maxBuffer: 32 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
}
/** Copia verificata in .cc-cache/ (esclusa da Git). Un solo hash diverso blocca l'anteprima. */
export async function preparaRegistro() {
  const { commit, files } = await leggiManifest(), base = resolve(CACHE, commit), voci = Object.entries(files);
  const uno = async ([f, h]) => {
    const p = resolve(base, f); try { if (sha(await readFile(p)) === h) return; } catch { /* da scaricare */ }
    const b = await sorgente(commit, f); if (sha(b) !== h) throw new Error('integrità non verificata: ' + f);
    await mkdir(dirname(p), { recursive: true }); const t = p + '.' + process.pid + '.tmp'; await writeFile(t, b); await rename(t, p);
  };
  for (let i = 0; i < voci.length; i += 8) await Promise.all(voci.slice(i, i + 8).map(uno));
  return { base, commit, files };
}
/** Chiusura dei file: import statici e dinamici, fogli di stile e immagini della pagina Admin. */
async function generaManifest() {
  const dir = process.env.LTS_REGISTRO_DIR; if (!dir) throw new Error('Impostare LTS_REGISTRO_DIR sul clone del Registro.');
  const { commit } = await leggiManifest().catch(() => ({ commit: process.env.LTS_REGISTRO_COMMIT })), files = {}, coda = ['amministratore/index.html', 'shared/admin-record-operations.mjs', 'supabase/functions/lts-payroll/pdf-security.mjs'];
  while (coda.length) {
    const f = coda.shift(); if (files[f]) continue; let b; try { b = await sorgente(commit, f); } catch { continue; }
    files[f] = sha(b); if (!/\.(mjs|css|html)$/.test(f)) continue; const t = b.toString('utf8'), rif = [];
    if (f.endsWith('.mjs')) for (const m of t.matchAll(/(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]|new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url/g)) rif.push(m[1] ?? m[2]);
    if (f.endsWith('.css')) for (const m of t.matchAll(/url\(\s*['"]?([^'")]+)/g)) rif.push(m[1]);
    if (f.endsWith('.html')) for (const m of t.matchAll(/(?:src|href)="([^"#]+)"|data-origin-(?:modules|preload)="([^"]+)"/g)) rif.push(...(m[1] ?? m[2]).split(/\s+/));
    for (const r of rif) { const p = r.split(/[?#]/)[0]; if (!p || /^[a-z]+:/i.test(p) || p.endsWith('/')) continue; const n = p.startsWith(REG) ? p.slice(REG.length) : p.startsWith('/') ? null : posix.normalize(posix.join(posix.dirname(f), p)); if (n && !n.startsWith('..') && /\.[a-z]+$/.test(n) && n !== 'amministratore/sw.js') coda.push(n); }
  }
  await writeFile(MANIFEST, JSON.stringify({ repository: REPO, commit, files: Object.fromEntries(Object.entries(files).sort()) }, null, 1) + '\n'); return Object.keys(files).length;
}
/** Avvia il server. `registro` consente ai collaudi di riusare la copia già verificata. */
export async function avviaAnteprima({ porta = 0, registro, ora, mfaIscritta } = {}) {
  const reg = registro ?? await preparaRegistro(), mod = f => import(pathToFileURL(resolve(reg.base, f)));
  const [domain, op, pdf] = await Promise.all([mod('shared/domain.mjs'), mod('shared/admin-record-operations.mjs'), mod('supabase/functions/lts-payroll/pdf-security.mjs')]);
  const backend = creaBackend({ domain, applyAdminRecordEdit: op.applyAdminRecordEdit, validatePayrollPdf: pdf.validatePayrollPdf, ora, mfaIscritta });
  const server = createServer(async (req, res) => {
    let csp = CSP; const fine = (s, b = '', t = 'text/plain; charset=utf-8') => res.writeHead(s, { 'Content-Type': t, 'Cache-Control': 'no-store', 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }).end(b);
    try {
      const host = (req.headers.host || '').replace(/:\d+$/, ''); if (!['127.0.0.1', 'localhost'].includes(host)) return fine(403, 'Solo locale');
      const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      if (path.startsWith('/__mock/')) {
        if (path === '/__mock/github') return fine(200, JSON.stringify(backend.github()), MIME['.json']);
        const fn = /^\/__mock\/functions\/v1\/([a-z-]+)$/.exec(path)?.[1]; if (!fn || req.method !== 'POST') return fine(405, '{"error":"Metodo non consentito."}', MIME['.json']);
        if (req.headers.origin !== 'http://' + req.headers.host) return fine(403, '{"error":"Origine non autorizzata."}', MIME['.json']);
        const parti = []; let n = 0; for await (const c of req) { n += c.length; if (n > 9 << 20) return fine(413, '{"error":"Dati troppo grandi."}', MIME['.json']); parti.push(c); }
        const r = await backend.gestisci(fn, req.headers, Buffer.concat(parti)); if (r === backend.MAI) return req.destroy(); // risposta persa dopo l'esecuzione
        return r.pdf ? fine(200, r.pdf, MIME['.pdf']) : fine(r.status, JSON.stringify(r.json), MIME['.json']);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return fine(405);
      if (path === '/' || path === PLA || path === PLA + 'control-center') return res.writeHead(302, { Location: PLA + 'control-center/', 'Cache-Control': 'no-store' }).end();
      if (path.startsWith(REG)) { const f = path.slice(REG.length); return reg.files[f] ? fine(200, await readFile(resolve(reg.base, f)), MIME[extname(f)] || 'application/octet-stream') : fine(404); }
      if (!path.startsWith(PLA)) return fine(404);
      let f = path.slice(PLA.length); if (f.endsWith('/')) f += 'index.html';
      const p = resolve(ROOT, f); // il service worker di Planning è escluso: il suo ambito controllerebbe il portale
      if (!p.startsWith(ROOT + sep) || f === 'sw.js' || !MIME[extname(f)] || /(^|\/)(\.|node_modules|tests|scripts|anteprima)/.test(f)) return fine(404);
      if (!f.startsWith('control-center/')) csp = CSP.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"); // Planning usa stili in linea
      return fine(200, await readFile(p), MIME[extname(f)]);
    } catch (e) { return res.headersSent ? res.destroy() : fine(e?.code === 'ENOENT' || e?.code === 'EISDIR' ? 404 : 500); }
  });
  await new Promise((ok, ko) => server.once('error', ko).listen(porta, '127.0.0.1', ok));
  const origine = 'http://127.0.0.1:' + server.address().port;
  return { origine, url: origine + PLA + 'control-center/', backend, registro: reg, chiudi: () => new Promise(r => { server.close(r); server.closeAllConnections(); }) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--manifest') console.log('File nel manifesto:', await generaManifest());
  else { const a = await avviaAnteprima({ porta: +process.argv[2] || 8628 }), { ADMIN } = await import('../control-center/anteprima/dati.mjs'); console.log(`Anteprima isolata: ${a.url}\nAccesso dimostrativo: ${ADMIN.phone} / ${ADMIN.password} · codice ${ADMIN.codice}`); }
}
