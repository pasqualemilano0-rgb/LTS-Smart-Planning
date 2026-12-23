#!/usr/bin/env node
/** Collaudo V6.3.0 su dispositivi reali, senza pubblicare: costruisce da Git i pacchetti V6.2 e candidato e li serve dallo stesso indirizzo (Invio = cambia versione). Uso e checklist: docs/V6.3.0-COLLAUDO-DISPOSITIVI.md */
import http from 'node:http';
import https from 'node:https';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { costruisci, filesDi, nomeFile, verificaPacchetto } from './build60.mjs';
export const ROOT = new URL('..', import.meta.url), V62 = 'e485443', V63 = '098a3e9', V66 = 'b4c021d';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
export function pacchetto(ref, dir) {
  const leggi = f => execFileSync('git', ['show', `${ref}:${f}`], { cwd: ROOT, maxBuffer: 1 << 26 });
  for (const f of new Set(['sw.js', ...filesDi(String(leggi('sw.js'))).map(nomeFile)])) { const p = join(dir, f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, leggi(f)); }
  costruisci(dir); return verificaPacchetto(dir);
}
export function servi(stato, tls) { // stato.dir: cartella servita, modificabile a caldo
  const h = (q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = join(stato.dir, u.endsWith('/') ? u + 'index.html' : u); if (u.includes('..') || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(readFileSync(f)); };
  return tls ? https.createServer(tls, h) : http.createServer(h);
}
if (import.meta.url === 'file://' + process.argv[1] || process.argv[1]?.endsWith('collaudo63.mjs')) {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; }, cert = arg('cert'), key = arg('key'), porta = +(arg('porta') || 8630);
  const base = mkdtempSync(join(tmpdir(), 'lts-collaudo-')), V = [V62, arg('ref') || 'HEAD'].map((ref, i) => { const dir = join(base, String(i)), m = pacchetto(ref, dir); return { dir, nome: m.versione, n: Object.keys(m.files).length }; });
  let i = 0; const stato = { dir: V[0].dir }, dice = () => console.log(`In uso: ${V[i].nome} (${V[i].n} file verificati) — Invio per cambiare, Ctrl+C per finire`);
  process.on('exit', () => rmSync(base, { recursive: true, force: true })); process.on('SIGINT', () => process.exit()); process.on('SIGTERM', () => process.exit());
  servi(stato, cert && key ? { cert: readFileSync(cert), key: readFileSync(key) } : null).listen(porta, cert && key ? '0.0.0.0' : '127.0.0.1', () => { console.log(cert && key ? `https://<IP di questo computer>:${porta}/` : `http://localhost:${porta}/`); dice(); });
  process.stdin.on('data', () => { i = 1 - i; stato.dir = V[i].dir; dice(); });
}
