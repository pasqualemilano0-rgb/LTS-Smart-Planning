#!/usr/bin/env node
/** Prove V6.5.0 su motore WebKit reale (WebKitGTK, non Safari/iOS). Richiede: webkit2gtk-driver, xvfb. Uso: xvfb-run -a node scripts/webkit63.mjs [cartella screenshot] */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pacchetto, servi, ROOT, V63 } from './collaudo63.mjs';
const BIN = process.env.MINIBROWSER || '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', D = 'http://127.0.0.1:4555', foto = process.argv[2];
const VISTE = 'dash torre viaggi nuovo turni cal mappa opt abbin genera clitar clienti comp intel aut porti terminal term compensi econ appren appr memv stat ind arch reg sett imp bk d1 lts norm cont inv recup risorse truck menu'.split(' ');
const base = mkdtempSync(join(tmpdir(), 'lts-wk-')), attesa = ms => new Promise(r => setTimeout(r, ms)); let ko = 0;
const ok = (c, m) => { console.log(c ? 'OK ' : 'KO ', m); if (!c) ko++; };
const drv = spawn('WebKitWebDriver', ['--port=4555'], { stdio: 'ignore' });
const w = async (m, p, b) => { const r = await (await fetch(D + p, { method: m, body: b ? JSON.stringify(b) : m === 'POST' ? '{}' : undefined })).json(); if (r.value?.error) throw new Error(r.value.error + ': ' + r.value.message); return r.value; };
const ascolta = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
let id = null;
const js = async (f, ...a) => { const r = await w('POST', `/session/${id}/execute/async`, { script: `const ok = arguments[arguments.length - 1], a = [...arguments].slice(0, -1); Promise.resolve().then(() => (${f})(...a)).then(v => ok({ v }), e => ok({ e: String(e) }));`, args: a }); if (r?.e) throw new Error(r.e); return r?.v; };
const fino = async (f, ...a) => { for (let i = 0; i < 60; i++) { try { const v = await js(f, ...a); if (v) return v; } catch {} await attesa(200); } throw new Error('attesa scaduta: ' + f); };
const vai = u => w('POST', `/session/${id}/url`, { url: u }), scatto = async n => { if (foto) writeFileSync(join(foto, n + '.png'), Buffer.from(await w('GET', `/session/${id}/screenshot`), 'base64')); };
try {
  await attesa(800); id = (await w('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: BIN, args: ['--automation'] } } } })).sessionId; await w('POST', `/session/${id}/window/rect`, { width: 1440, height: 950 });
  // 1. pacchetti reali: V6.3.0 → V6.5.0 → offline → rollback
  const A = join(base, 'a'), B = join(base, 'b'), v = [pacchetto(V63, A).versione, pacchetto('HEAD', B).versione], stato = { dir: A }; let srv = servi(stato); const porta = await ascolta(srv), url = `http://localhost:${porta}/`;
  const pronta = () => fino(() => !!document.querySelector('#view h1')), carica = async () => { await vai(url); await pronta(); await attesa(700); };
  const apri = t => js(t => { [...document.querySelectorAll('[data-t]')].find(x => x.dataset.t === t).click(); return true; }, t), scrivi = o => js(o => { for (const [s, x] of Object.entries(o)) { const e = document.querySelector(s); e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } }, o), clic = s => js(s => { document.querySelector(s).click(); }, s);
  const cache = () => js(async () => { await navigator.serviceWorker.ready; return caches.keys(); }), testo = () => js(() => document.querySelector('main').innerText);
  const archivio = () => js(async () => { const db = await new Promise((r, k) => { const q = indexedDB.open('lts-sp-core'); q.onsuccess = () => r(q.result); q.onerror = () => k(q.error); }); const s = await new Promise(r => { const q = db.transaction('kv').objectStore('kv').get('w:state'); q.onsuccess = () => r(q.result); }); db.close(); return { drivers: s.drivers.length, dati: JSON.stringify([s.trips, s.locations, s.drivers, s.cfg, s.tt]) }; });
  const passa = async (dir, n) => { stato.dir = dir; let k; for (let i = 0; i < 40; i++) { await js(async () => { await (await navigator.serviceWorker.getRegistration()).update(); }); await attesa(250); k = await cache(); if (k.length === 1 && k[0].startsWith(n + '@')) break; } await carica(); return k.length === 1 && k[0].startsWith(n + '@'); };
  await carica(); console.log('   ' + await js(() => navigator.userAgent)); ok((await cache())[0].startsWith(v[0]), 'installata ' + v[0]);
  await apri('clitar'); await scrivi({ '#sf [name=cliente]': 'Alfa', '#sf [name=citta]': 'Nola', '#sf [name=indirizzo]': 'Via Uno 1' }); await clic('#s-save'); await attesa(400);
  await apri('aut'); await scrivi({ '#df [name=nome]': 'Luca', '#df [name=cognome]': 'Rossi', '#df [name=targa]': 'ab123cd', '#df [name=semirimorchio]': 'si' }); await clic('#d-add'); await attesa(1200); await carica(); const a = await archivio();
  ok(a.drivers === 1 && a.dati.includes('Alfa'), 'dati inseriti in V6.3.0');
  ok(await passa(B, v[1]), 'aggiornata a ' + v[1]); ok(await js(() => document.title) === 'LTS Smart Planning V6.5.0', 'titolo V6.5.0'); ok((await archivio()).dati === a.dati, 'archivio IndexedDB identico dopo l’aggiornamento');
  const man = JSON.parse(readFileSync(join(B, 'integrity.json'))).files, h = await js(async () => { const c = await caches.open((await caches.keys())[0]), o = {}; for (const r of await c.keys()) o[new URL(r.url).pathname.slice(1) || 'index.html'] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.match(r)).arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join(''); return o; }), n = Object.keys(man);
  ok(n.length === 63 && n.every(f => h[f] === man[f]), `hash in cache ${n.filter(f => h[f] === man[f]).length}/${n.length}`);
  await new Promise(r => { srv.close(r); srv.closeAllConnections(); }); await carica(); for (const t of ['viaggi', 'turni', 'porti', 'terminal', 'compensi', 'appren', 'arch', 'sett']) await apri(t);
  await apri('clitar'); const c = /Alfa/.test(await testo()); await apri('aut'); ok(c && /Luca Rossi/.test(await testo()), 'offline (server spento): ricarica, sezioni e dati'); ok((await archivio()).dati === a.dati, 'offline: archivio identico');
  srv = servi(stato); await new Promise(r => srv.listen(porta, '127.0.0.1', r)); ok(await passa(A, v[0]) && (await archivio()).dati === a.dati, 'rollback a V6.3.0 con archivio identico'); srv.close(); srv.closeAllConnections();
  // 2. tutte le viste, tre larghezze, due temi (sorgente con funzioni di debug, dati sintetici)
  const s2 = servi({ dir: fileURLToPath(ROOT) }), u2 = `http://localhost:${await ascolta(s2)}/`; await vai(u2 + 'manifest.json');
  for (const [l, a2] of [[1366, 768], [390, 664], [360, 640]]) {
    await js(async (l, a) => { document.body.innerHTML = `<iframe src="/index.html" style="width:${l}px;height:${a}px;border:0"></iframe>`; }, l, a2);
    await fino(() => { const f = frames[0]; if (!f.__lts?.st().ready || !f.document.querySelector('#view h1')) return false; if (!f.errs) { f.errs = []; f.addEventListener('error', e => f.errs.push(e.message)); f.addEventListener('unhandledrejection', e => f.errs.push(String(e.reason))); } return true; });
    await js(() => { const f = frames[0], { t } = f.__lts, S = t.S, d = '2027-01-05', L = ['Salerno', 'Nola', 'Caserta'].map((c, i) => ({ id: 'C' + i, nome: 'Cliente ' + i + ' ' + c, tipo: 'cliente', cliente: 'Cliente ' + i, citta: c })); S.locations.push(...L.filter(x => !S.locations.some(y => y.id === x.id))); for (const a of S.locations) for (const z of S.locations) if (a.id !== z.id) (S.tt[a.id] ||= {})[z.id] = 40; S.drivers = [0, 1, 2].map(i => ({ id: 'D' + i, nome: 'Autista ' + i, base: 'NA', formati: ['20', '40'], compagnie: [] })); S.trips = [['08:00', 'carico', 0, 'NA', 'SA'], ['09:00', 'scarico', 1, 'NA', 'NA'], ['14:00', 'carico', 2, 'SA', 'NA']].map(([ora, operazione, c, da, a], i) => ({ id: 'V000' + (i + 1), data: d, ora, operazione, tipo: 'diretto', cliente: L[c].cliente, compagnia: 'MSC', formato: '40', booking: operazione === 'carico' ? 'BK' + i : undefined, ritiro: da, destinazione: L[c].id, riconsegna: a, valore: 35 })); S.seq = 9; t.invalidatePlan(); f.document.querySelector('#genbtn').click(); });
    for (const tema of ['light', 'dark']) {
      const r = await js(async (V, tema) => { const f = frames[0], d = f.document, out = []; d.documentElement.dataset.theme = tema;
        for (const v of V) { f.__ltsGo(v); await new Promise(r => setTimeout(r, 60)); const T = d.querySelector('#view'); if (d.documentElement.scrollWidth > f.innerWidth) out.push(v + ': overflow'); if (T.querySelectorAll('h1').length !== 1) out.push(v + ': titolo'); if (/undefined|NaN|\[object/.test(T.innerText)) out.push(v + ': valore rotto');
          for (const x of T.querySelectorAll('details')) x.open = true;
          for (const e of T.querySelectorAll('input:not([type=hidden]),select,textarea,button,summary')) { if (e.disabled || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; let b = e.getBoundingClientRect(); if (b.width < 3 || b.height < 3) continue; e.focus(); e.scrollIntoView({ block: 'nearest', inline: 'center' }); b = e.getBoundingClientRect(); const p = d.elementFromPoint(Math.min(f.innerWidth - 2, Math.max(1, b.left + b.width / 2)), b.top + Math.min(b.height / 2, 20)); if (!p || !(e.contains(p) || p.contains(e) || e.labels?.[0]?.contains(p))) out.push(`${v}: ${e.tagName}#${e.id}[${e.name || e.textContent.trim().slice(0, 20)}] coperto da ${p?.tagName}.${p?.className}`); } }
        return [...new Set([...out, ...f.errs])]; }, VISTE, tema);
      ok(!r.length, `${l}px ${tema}: ${VISTE.length} viste ${r.slice(0, 12).join(' | ')}`); if (foto) for (const x of ['dash', 'viaggi', 'nuovo']) { await js(x => { frames[0].__ltsGo(x); frames[0].scrollTo(0, 0); }, x); await scatto(`wk-${l}-${tema}-${x}`); }
    }
  }
  // 3. Clienti: accesso, importazione e scheda reali con risposte LTS sintetiche (fetch sostituita: nessuna richiesta esterna)
  await js(async () => { document.body.innerHTML = '<iframe src="/index.html" style="width:390px;height:664px;border:0"></iframe>'; }); await fino(() => frames[0].__lts?.st().ready && !!frames[0].document.querySelector('#view h1'));
  const c3 = await js(async () => { const f = frames[0], d = f.document, $ = s => d.querySelector(s), M = 'https://maps.app.goo.gl/Fixture1', A = { role: 'admin', user_id: 'uA', mfa_enrolled: true, mfa_verified: true }, az = [], out = {};
    const cond = async g => { for (let i = 0; i < 80; i++) { if (g()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('attesa: ' + g); };
    f.confirm = () => true; f.fetch = async (u, o) => { u = String(u); const b = JSON.parse(o?.body || '{}'), e = u.split('/').pop(); az.push(e + ':' + b.action); return f.Response.json(b.action === 'login' ? { ...A, access_token: 'fixture-1', mfa_verified: false } : b.action === 'mfa-verify' ? { ...A, access_token: 'fixture-2', refresh_token: 'fixture-refresh', expires_in: 3600 } : b.action === 'session' ? { ...A, active: true } : e === 'lts-shared-maps' ? { customers: [{ name: 'ALFA SRL', city: 'NOLA', address: 'VIA UNO 1', mapsUrl: M, source: 'google_maps_link', operationalNotes: '' }] } : e === 'lts-company-tariffs' ? { tariffs: [{ id: '00000000-0000-4000-8000-000000000001', client: 'ALFA SRL', city: 'NOLA', cents: 0, revision: 4 }], extraRates: [] } : e === 'lts-admin-records' ? { drivers: [] } : b.action === 'logout' ? { revoked: true } : {}); };
    f.__ltsGo('lts'); $('#ph').value = '1'; $('#pw').value = 'x'; $('#l-login').click(); await cond(() => $('#otp')); $('#otp').value = '123456'; $('#l-otp').click(); await cond(() => $('#l-prev') && !$('#l-prev').disabled && /verificata/.test($('#lmsg').textContent)); $('#l-prev').click(); await cond(() => $('#l-apply')); $('#l-apply').click(); await cond(() => f.__lts.t.S.live);
    f.__ltsGo('clitar'); $('[data-ci]').click(); await cond(() => $('#ci-card')); out.scheda = $('#ci-card').innerText; out.link = $('#ci-card a')?.getAttribute('href'); out.largo = d.documentElement.scrollWidth <= f.innerWidth; out.mappe = az.filter(x => x.startsWith('lts-shared'));
    f.__ltsGo('lts'); $('#l-out').click(); await new Promise(r => setTimeout(r, 400)); f.__ltsGo('intel'); out.dopo = d.body.innerHTML; return out; });
  ok(/Catalogo aziendale/.test(c3.scheda) && /€ 0 · tariffa valida/.test(c3.scheda) && c3.link === 'https://maps.app.goo.gl/Fixture1' && c3.largo, 'Clienti: importazione e scheda aziendale'); ok(c3.mappe.every(x => x === 'lts-shared-maps:list'), 'Clienti: sola azione list'); ok(!/goo\.gl|ALFA SRL/.test(c3.dopo), 'Clienti: dati rimossi alla disconnessione');
  s2.close(); s2.closeAllConnections();
} catch (e) { ok(false, e.message); } finally { if (id) await w('DELETE', `/session/${id}`).catch(() => {}); drv.kill(); rmSync(base, { recursive: true, force: true }); }
console.log(ko ? `WebKit: ${ko} falliti` : 'WebKit: tutti superati'); process.exit(ko ? 1 : 0);
