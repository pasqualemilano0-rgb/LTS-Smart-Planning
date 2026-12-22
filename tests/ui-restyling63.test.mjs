import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
/** V6.3 restyling: tutte le viste su PC, Android e iPhone nei due temi, contrasto, campi e pulsanti mai coperti, navette in Imprevisti, viaggi senza orario (Chromium in emulazione). */
let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch {}
const ROOT = new URL('..', import.meta.url).pathname, MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let browser = null, srv = null, url = '', skip = false;
if (!pw) skip = 'playwright assente'; else {
  try { browser = await pw.chromium.launch({ timeout: 15000 }); } catch { skip = 'Chromium assente'; }
  if (!skip) { srv = http.createServer((q, r) => { const f = join(ROOT, normalize(q.url.split('?')[0]).replace(/^\/+$/, 'index.html')); const p = existsSync(f) && !f.endsWith('/') ? f : join(ROOT, 'index.html'); r.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p)); }); await new Promise(r => srv.listen(0, r)); srv.unref(); url = 'http://localhost:' + srv.address().port + '/'; }
}
after(async () => { await browser?.close(); srv?.close(); });
const DEV = { desktop: { viewport: { width: 1366, height: 768 } }, android: pw?.devices['Pixel 7'], iphone: pw?.devices['iPhone 13'], stretto: { ...pw?.devices['Pixel 7'], viewport: { width: 320, height: 568 } } };
const VISTE = 'dash torre viaggi nuovo turni cal mappa opt abbin genera clitar clienti comp intel aut porti terminal term compensi econ appren appr memv stat ind arch reg sett imp bk d1 lts norm cont inv recup risorse truck menu'.split(' ');
const go = (p, t) => p.evaluate(t => window.__ltsGo(t), t);
const apri = async (dev, tema = 'light', dati = true) => {
  const ctx = await browser.newContext({ ...DEV[dev], locale: 'it-IT', colorScheme: tema, serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(8000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  await p.goto(url); await p.waitForFunction(() => window.__lts?.st().ready);
  if (dati) await p.evaluate(() => {
    const { t } = window.__lts, S = t.S, d = '2027-01-05', L = ['Salerno', 'Nola', 'Caserta'].map((c, i) => ({ id: 'C' + i, nome: 'Cliente ' + i + ' ' + c, tipo: 'cliente', cliente: 'Cliente ' + i, citta: c })); S.locations.push(...L);
    for (const a of S.locations) for (const z of S.locations) if (a.id !== z.id) (S.tt[a.id] ||= {})[z.id] = 40;
    S.drivers = [0, 1, 2].map(i => ({ id: 'D' + i, nome: 'Autista ' + i, base: 'NA', formati: ['20', '40'], compagnie: [] }));
    S.trips = [['08:00', 'carico', 0, 'NA', 'SA'], ['09:00', 'scarico', 1, 'NA', 'NA'], ['14:00', 'carico', 2, 'SA', 'NA']].map(([ora, operazione, c, da, a], i) => ({ id: 'V000' + (i + 1), data: d, ora, operazione, tipo: 'diretto', cliente: L[c].cliente, compagnia: 'MSC', formato: '40', booking: operazione === 'carico' ? 'BK' + i : undefined, ritiro: da, destinazione: L[c].id, riconsegna: a, valore: 35 })); S.seq = 9;
    t.invalidatePlan(); document.querySelector('#genbtn').click();
  });
  return { ctx, p };
};

test('V6.3 Imprevisti: «navette conteggiate» mostra il numero del piano, mai «undefined»', { skip }, async () => {
  const { ctx, p } = await apri('desktop'); try {
    const leggi = async () => { await go(p, 'genera'); return p.locator('.kpi', { hasText: 'navette conteggiate' }).locator('b').innerText(); };
    const reali = () => p.evaluate(() => window.__lts.t.S.plan.byDriver.reduce((n, b) => n + b.ev.navs.filter(x => x.credited).length, 0));
    assert.equal(await leggi(), String(await reali()));
    await p.evaluate(() => { const b = window.__lts.t.S.plan.byDriver[0]; b.ev.navs = [{ day: 1, credited: true }, { day: 1, credited: false }, { day: 2, credited: true }]; for (const x of window.__lts.t.S.plan.byDriver.slice(1)) x.ev.navs = []; });
    assert.equal(await leggi(), '2', 'solo quelle conteggiate (1 al giorno per autista)'); assert.doesNotMatch(await p.locator('#view').innerText(), /undefined|NaN/); assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
test('V6.3 Home: viaggi di archivi precedenti senza orario non bloccano nessuna vista', { skip }, async () => {
  const { ctx, p } = await apri('desktop', 'light', false); try {
    await p.evaluate(() => { window.__lts.t.S.trips = ['ALFA', 'BETA'].map((cliente, i) => ({ id: 'V000' + i, cliente, data: '2027-01-05' })); });
    for (const v of VISTE) { await go(p, v); assert.doesNotMatch(await p.locator('#view').innerText(), /undefined|NaN/, v); } await go(p, 'dash'); assert.match(await p.locator('.dtb').innerText(), /ALFA[\s\S]*BETA/); assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
for (const dev of ['desktop', 'android', 'iphone', 'stretto']) for (const tema of ['light', 'dark']) test(`V6.3 [${dev}, ${tema}]: ogni vista con un titolo, nessun overflow, nessun valore rotto, contrasto leggibile`, { skip }, async () => {
  const { ctx, p } = await apri(dev, tema); try {
    for (const v of VISTE) {
      await go(p, v);
      const r = await p.evaluate(() => {
        const rgb = s => { const m = s.match(/[\d.]+/g).map(Number); return s.startsWith('color(') ? [m[0] * 255, m[1] * 255, m[2] * 255, m[3] ?? 1] : [m[0], m[1], m[2], m[3] ?? 1]; }, lum = c => { const [r, g, b] = c.map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
        const su = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])), fondo = e => { const s = []; for (; e; e = e.parentElement) { const st = getComputedStyle(e); if (st.backgroundImage !== 'none' && !st.backgroundImage.includes('linear')) return null; const c = rgb(st.backgroundColor); s.push(c); if (c[3] === 1) break; } return s.reverse().reduce((b, c) => su(c, b), [255, 255, 255]); };
        const male = []; for (const e of document.querySelectorAll('#view *, #tabs *')) {
          if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('svg,[disabled],option,.mono')) continue; const b = e.getBoundingClientRect(); if (b.width < 3 || b.height < 3) continue;
          const st = getComputedStyle(e), bg = fondo(e); if (!bg) continue; const c = su(rgb(st.color), bg), [a, z] = [lum(c), lum(bg)].sort((x, y) => y - x), k = (a + .05) / (z + .05), g = parseFloat(st.fontSize), grande = g >= 24 || (g >= 18.6 && +st.fontWeight >= 700);
          if (k < (grande ? 3 : 4.5)) male.push(`${e.tagName}.${e.className} «${e.textContent.trim().slice(0, 24)}» ${k.toFixed(2)}`);
        }
        return { over: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll('#view h1').length, rotto: /undefined|NaN|\[object/.test(document.querySelector('#view').innerText), male: [...new Set(male)] };
      });
      assert.ok(r.over <= 0, `${v}: overflow ${r.over}`); assert.equal(r.h1, 1, v + ': titolo'); assert.equal(r.rotto, false, v + ': valore rotto'); assert.deepEqual(r.male, [], v + ': contrasto');
    }
    assert.deepEqual(p.errs, []);
  } finally { await ctx.close(); }
});
for (const dev of ['desktop', 'android', 'iphone', 'stretto']) test(`V6.3 [${dev}]: campi e pulsanti di ogni vista mai coperti da barre o pulsanti fissi`, { skip }, async () => {
  const { ctx, p } = await apri(dev); try {
    for (const v of VISTE) {
      await go(p, v);
      const coperti = await p.evaluate(() => {
        for (const d of document.querySelectorAll('#view details')) d.open = true;
        const out = []; for (const e of document.querySelectorAll('#view :is(input:not([type=hidden]),select,textarea,button,summary)')) {
          if (e.disabled || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; let b = e.getBoundingClientRect(); if (b.width < 3 || b.height < 3) continue;
          e.focus(); e.scrollIntoView({ block: 'nearest', inline: 'center' }); b = e.getBoundingClientRect(); const x = Math.min(innerWidth - 2, Math.max(1, b.left + b.width / 2)), y = b.top + Math.min(b.height / 2, 20), t = document.elementFromPoint(x, y);
          if (!t || !(e.contains(t) || t.contains(e) || e.labels?.[0]?.contains(t))) out.push(`${e.tagName}#${e.id}[${e.name || e.textContent.trim().slice(0, 20)}] sotto ${t?.tagName}.${t?.className}`);
        } return [...new Set(out)];
      });
      assert.deepEqual(coperti, [], v);
    }
  } finally { await ctx.close(); }
});
