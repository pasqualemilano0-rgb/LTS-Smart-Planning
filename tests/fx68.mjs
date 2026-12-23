/** Dati SINTETICI per le prove V6.8 in browser. */
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { iso6346Check } from '../containers.js';
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
export const num = i => { const b = 'TSTU' + (300000 + i); return b + iso6346Check(b); };
export async function avvia() {
  if (!pw) return { skip: 'playwright assente' }; let browser; try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { return { skip: 'Chromium assente' }; }
  const srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')), p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref();
  return { skip: false, browser, url: 'http://localhost:' + srv.address().port + '/', DEV: { desktop: { viewport: { width: 1366, height: 768 } }, android: pw.devices['Pixel 7'], iphone: pw.devices['iPhone 13'], stretto: { ...pw.devices['Pixel 7'], viewport: { width: 320, height: 640 } } }, chiudi: async () => { await browser.close(); srv.close(); } };
}
/** `ora`: orologio fissato nella pagina (ora locale). */
export async function apri(A, ctx, { prep = false, ora = '2037-01-12T10:00:00+01:00' } = {}) {
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.errs = []; p.dlg = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.dlg.push(d.message()); (p.rifiuta ? d.dismiss() : d.accept()).catch(() => {}); });
  if (ora) await p.clock.setFixedTime(new Date(ora)); await p.goto(A.url); await p.waitForFunction(() => window.__lts?.st().ready);
  if (prep) await p.evaluate(async () => {
    const { t, flush, mem } = window.__lts, S = t.S; S.locations.push({ id: 'MAG', nome: 'Piazzale prova', tipo: 'cliente', cliente: 'Piazzale prova' }, { id: 'DEP', nome: 'Deposito prova', tipo: 'deposito', compagnie: ['MSC'], orari: { '*': [[0, 1440]] } }, { id: 'CLI', nome: 'Cliente prova', tipo: 'cliente', cliente: 'Cliente prova' });
    for (const a of S.locations) for (const z of S.locations) if (a.id !== z.id) (S.tt[a.id] ||= {})[z.id] = 40; S.drivers = [0, 1, 2].map(i => ({ id: 'D' + i, nome: 'Autista ' + i, base: 'NA', formati: ['20', '40', '40HC', '45'], compagnie: [], mtd: i ? { earned: 400 * i, giorni: 8, fonte: 'manuale' } : undefined }));
    S.trips = [['09:00', 35], ['12:00', 35], ['15:00', null], ['10:00', 30]].map(([ora, valore], i) => ({ id: 'V000' + (i + 1), data: '2037-01-13', ora, operazione: 'carico', tipo: 'diretto', cliente: 'Cliente prova', compagnia: 'MSC', formato: '40', booking: 'BK1', ritiro: 'DEP', destinazione: 'CLI', riconsegna: 'NA', valore })); S.seq = 5; S.locations.find(l => l.id === 'NA').orari = { '*': [[0, 1440]] };
    await mem().setCatalog('nave', 'cid', { id: 'BK1', booking: 'BK1', nave: 'NAVE PROVA', apertura: '2037-01-01T00:00', cutoff: '2037-01-14T18:00', stato: 'confermato' }, 'reale'); await mem().setCatalog('config', 'cid', { id: 'magazzino', struttura: 'MAG' }, 'reale'); await flush();
  });
  return p;
}
export const vai = (p, m) => p.evaluate(m => { window.__ltsGo('torre'); document.querySelector(`[data-t8m="${m}"]`).click(); }, m);
export const layout = (p, sel = '#t8') => p.evaluate(sel => { const o = [], r = document.querySelector(sel), c = r.getBoundingClientRect(); if (document.documentElement.scrollWidth > innerWidth + 1) o.push('overflow ' + document.documentElement.scrollWidth); for (const x of r.querySelectorAll('button,input,select')) { const b = x.getBoundingClientRect(); if (b.width && !x.closest('[hidden]') && (b.right > c.right + 1 || b.left < c.left - 1)) o.push('fuori ' + (x.name || x.textContent)); if (matchMedia('(max-width:899px)').matches && b.width && x.matches('.btn,.t8-m button,.mz-i button') && b.height < 43.5) o.push('bersaglio piccolo ' + x.textContent); if (x.matches('input:not([type=hidden]),select') && b.width && !x.labels?.length && !x.ariaLabel) o.push('senza etichetta ' + x.name); } if (/undefined|NaN|\bnull\b|\[object/.test(r.innerText)) o.push('valore rotto ' + r.innerText.match(/.{0,30}(undefined|NaN|\bnull\b|\[object).{0,20}/)[0]); return o; }, sel);
