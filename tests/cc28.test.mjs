/** PR #28 — controlli statici e di dominio del Control Center: nessun browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { ADMIN, AREE, MENU, PLANNING, RUOLI, consentita } from '../control-center/pagine.mjs';
import { cercaIn, differenze } from '../control-center/modifica-assistita.mjs';
import { preparaRegistro } from '../scripts/cc-preview.mjs';
const leggi = f => readFile(new URL('../' + f, import.meta.url), 'utf8');
let reg = null, motivo = ''; try { reg = await preparaRegistro(); } catch (e) { motivo = 'Registro fissato non disponibile: ' + e.message; }
const conReg = { skip: reg ? false : motivo };
const rotte = [...MENU.flatMap(g => g[1].map(v => v[2])), ...Object.values(AREE).flatMap(a => a.schede.flatMap(s => [s.vai, s.az[1], ...(s.altri ?? []).map(x => x[1])]))];

test('ogni vista di Planning e di Admin è raggiungibile dal portale', async () => {
  const app = await leggi('app.js'); for (const r of new Set(rotte)) assert.ok(consentita('admin', r), r);
  for (const k of Object.keys(PLANNING)) { assert.ok(rotte.includes('planning/' + k) || ['torre.margini', 'dash'].includes(k), 'non collegata: ' + k); if (!k.includes('.')) assert.match(app, new RegExp(`\\b${k}\\b`)); }
  for (const k of Object.keys(ADMIN)) assert.ok(rotte.includes('admin/' + k), k);
  const riga = /^const VIEWS = \{(.*)\};?$/m.exec(app)[1].replace(/`.*?`/g, ''), viste = [...riga.matchAll(/(?:^|, )\s*(\w+)(?=[:,]| *$)/g)].map(m => m[1]); assert.ok(viste.length > 25, 'viste lette: ' + viste.length); for (const v of viste) if (!['lts', 'menu'].includes(v)) assert.ok(v in PLANNING, 'vista di Planning assente: ' + v);
});
test('ruoli proposti: nessun accesso a rotte amministrative o economiche', () => {
  for (const r of ['programmatore', 'operatore']) { for (const k of Object.keys(ADMIN)) assert.equal(consentita(r, 'admin/' + k), false); for (const k of ['compensi', 'econ', 'torre.equita', 'clitar', 'lts']) assert.equal(consentita(r, 'planning/' + k), false, r + k); assert.equal(consentita(r, 'amministrazione'), false); assert.equal(consentita(r, 'correzione'), false); }
  assert.deepEqual(Object.keys(PLANNING).filter(k => RUOLI.operatore.planning(k)).sort(), ['cont', 'inv', 'recup', 'torre.piazzale']);
  assert.equal(consentita('inesistente', ''), false); assert.equal(consentita('admin', 'admin/toString'), false);
});
test('inventario: file, rotte e prove esistono; ciò che non è pari è dichiarato', async () => {
  const inv = JSON.parse(await leggi('control-center/inventario.json')), man = JSON.parse(await leggi('control-center/registro-manifest.json')), prove = await leggi('tests/cc28-browser.test.mjs'), mock = await leggi('control-center/anteprima/backend.mjs');
  for (const x of inv) {
    assert.ok(['pari', 'nuovo', 'presente', 'app attuale', 'non attivo', 'proposta'].includes(x.stato), x.stato); if (x.portale !== null) assert.ok(consentita('admin', x.portale), x.funzione);
    if (['pari', 'nuovo'].includes(x.stato)) assert.ok(prove.includes(`test('${x.prova}:`), x.funzione + ' senza prova'); else assert.ok(x.nota, x.funzione + ' senza nota');
    if (!(x.file in man.files)) await leggi(x.file).catch(() => assert.ok(x.file.startsWith('documenti/'), x.file)); for (const e of x.endpoint) { const [f, a] = e.split(':'); assert.ok(mock.includes(`'${f}'`), e); if (!['read', 'mutate', 'save', 'upload', 'insights'].includes(a)) assert.ok(mock.includes(`'${a}'`), e); }
  }
});
test('isolamento: portale non pubblicato, fuori dal service worker, senza segreti né rete esterna', async () => {
  const pub = (await leggi('.github/workflows/pages.yml')) + (await leggi('sw.js')) + (await leggi('index.html')) + (await leggi('app.js')); assert.ok(!/control-center/.test(pub));
  for (const f of await readdir(new URL('../control-center/', import.meta.url), { recursive: true })) if (/\.(m?js|html|css|json)$/.test(f)) { const t = await leggi('control-center/' + f); assert.ok(!/service_role|eyJ[A-Za-z0-9_-]{20}|sb_(secret|publishable)_|@gmail|localStorage/.test(t), f); }
  const html = await leggi('control-center/index.html'); assert.match(html, /connect-src 'self'/); assert.ok(html.indexOf('rete-isolata.js') < html.indexOf('portale.mjs')); assert.ok(!/<script(?![^>]*src)/.test(html));
});
test('registro fissato: impronte verificate e stessa istanza del modulo sessione', conReg, async () => {
  assert.equal(reg.commit ?? JSON.parse(await leggi('control-center/registro-manifest.json')).commit, '4ae6ef2bb09c669f129f5d18a26e7b31a7d3d270');
  const { readFile: rf } = await import('node:fs/promises'), dir = reg.base instanceof URL ? reg.base.pathname : reg.base, admin = await rf(dir + '/amministratore/admin.mjs', 'utf8'), idx = await rf(dir + '/amministratore/index.html', 'utf8'), p = await leggi('control-center/portale.mjs'), css = await leggi('control-center/registro-layer.css');
  const v = /account-access\.mjs\?v=[\w-]+/.exec(admin)[0]; assert.ok(p.includes(v)); for (const s of ['admin.mjs?v=', 'admin-area-choice.mjs?v=', 'dashboard-mobile-nav.mjs?v=']) assert.ok(p.includes(new RegExp(s.replace(/[.?]/g, '\\$&') + '[\\w-]+').exec(idx)[0]), s);
  const nomi = [...idx.matchAll(/rel="stylesheet"[^>]*href="([^"?]+)/g)].map(m => m[1].split('/').pop()), miei = [...css.matchAll(/([\w-]+\.css)"\)? layer/g)].map(m => m[1]); assert.deepEqual(miei, nomi);
});
test('ricerca: container ambiguo segnalato, date italiane, accenti e nessuna apertura arbitraria', () => {
  const V = [{ id: 'x1', driverName: 'Autista A', date: '2037-01-12', client: 'CLIENTE È', city: 'NOLA', container: 'CNTR-DEMO-01' }, { id: 'x2', driverName: 'Autista B', date: '2037-01-12', client: 'ALFA', city: 'NAPOLI', container: 'CNTR DEMO 01' }];
  const r = cercaIn('cntrdemo01', { viaggi: V }); assert.equal(r.viaggi.length, 2); assert.equal(r.ambigui, true); assert.equal(cercaIn('12/01/2037 autista b', { viaggi: V }).viaggi[0].id, 'x2'); assert.equal(cercaIn('cliente e nola', { viaggi: V }).viaggi.length, 1); assert.deepEqual(cercaIn('  ', { viaggi: V }).viaggi, []);
});
test('differenze: campi e servizi, mai la nota privata; mancante diverso da zero', () => {
  const b = { date: '2037-01-12', client: 'A', city: 'B', container: 'C', fareCents: null, note: 'x', services: [], extraCents: {} }, S = [{ key: 'adr', label: 'ADR' }];
  assert.deepEqual(differenze(b, { ...b, note: 'altro' }, S), []); const d = differenze(b, { ...b, fareCents: 0, services: ['adr'], extraCents: { adr: 2000 } }, S); assert.deepEqual(d.map(x => x.k), ['fareCents', 'adr']); assert.equal(d[0].prima, '—'); assert.match(d[0].dopo, /0,00/); assert.match(d[1].dopo, /Sì.*20,00/);
});
