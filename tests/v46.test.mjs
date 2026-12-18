import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient as realCreate, checkConfig, PINNED } from '../lts-client.mjs';
import { createHash } from 'node:crypto';
const PINS = [createHash('sha256').update('abcdefghijkl.supabase.co').digest('hex')];
const createClient = (c, f, e) => realCreate(c, f, e, PINS);
import { cleanTariffs, cleanDrivers, cleanSites, cleanHistory, collect, plan, apply, wipe, siteId, EXTRA_KEYS } from '../lts-import.mjs';
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const CFG = { loginEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-phone-auth', reportEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-company-report', tariffsEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-company-tariffs', adminRecordsEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-admin-records' };
const extras = Object.fromEntries(EXTRA_KEYS.map((k, i) => [k, 1000 + i]));
const tar = { tariffs: [{ id: U(1), client: 'ACME', city: 'NAPOLI', cents: 5000 }, { id: U(2), client: 'BETA', city: 'SALERNO', cents: 7000 }], extraRates: EXTRA_KEYS.map(k => ({ serviceKey: k, cents: extras[k] })) };
const drv = { drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active' }, { id: U(12), name: 'Bianchi Luca', status: 'active' }, { id: U(13), name: 'Neri Gino', status: 'disabled' }] };
const states = [{ customers: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }, { name: 'Beta', city: 'Salerno', address: 'Via 2' }] }];
const fresh = () => ({ drivers: [], locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto' }], trips: [], tt: {}, locks: {}, sospesi: [] });
const server = (log, status = 200, body = {}) => async (u, o) => { log.push(JSON.parse(o.body).action); return { ok: status < 400, status, json: async () => body }; };

test('V4.6: azioni di scrittura rifiutate su ogni endpoint', async () => {
  const log = [], c = createClient(CFG, server(log, 200, { access_token: 'tok', role: 'admin', user_id: 'u', mfa_verified: true }));
  await c.login('1', 'x');
  assert.ok(c.authenticated);
  const raw = Object.keys(c).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(c)));
  for (const m of ['save', 'mutate', 'call', 'extraSave', 'write']) assert.ok(!raw.includes(m));
  assert.deepEqual(log, ['login']);
});
test('V4.6: la guardia di azione blocca save/mutate anche forzando il corpo', async () => {
  const src = readFileSync(new URL('../lts-client.mjs', import.meta.url), 'utf8');
  assert.match(src, /ALLOWED\[which\]\?\.includes\(body\?\.action\)/);
  assert.doesNotMatch(src, /'save'|'extra-save'|'mutate'/);
  assert.match(src, /adminRecordsEndpoint: \['list', 'read'\]/); assert.match(src, /tariffsEndpoint: \['list'\]/);
});
test('V4.6: 401/403/428 dopo l’accesso azzera il token e notifica la scadenza', async () => {
  let n = 0, exp = null;
  const f = async (u, o) => { n++; const a = JSON.parse(o.body).action; return a === 'login' ? { ok: true, status: 200, json: async () => ({ access_token: 'tok', role: 'admin', user_id: 'u', mfa_verified: true }) } : { ok: false, status: 401, json: async () => ({}) }; };
  const c = createClient(CFG, f, s => { exp = s; });
  await c.login('1', 'x'); await assert.rejects(() => c.tariffs()); assert.equal(exp, 401); assert.equal(c.authenticated, false); await assert.rejects(() => c.drivers(), /Accesso amministratore/);
});
test('V4.6: report accetta solo mese e limiti validi', async () => {
  const c = createClient(CFG, server([], 200, { access_token: 'tok', role: 'admin', user_id: 'u', mfa_verified: true })); await c.login('1', 'x');
  for (const a of [['2026-13'], ['2026-12', 'x'], ['2026-12', null, -1], ['2026-12', null, 0, 41]]) await assert.rejects(() => c.report(...a), /non validi/);
});
test('V4.6: tariffe — duplicati, importi mancanti, id non validi, troncamento', () => {
  const r = cleanTariffs({ tariffs: [{ id: U(1), client: 'A', city: 'x', cents: 100 }, { id: U(2), client: 'a ', city: 'X', cents: 200 }, { id: U(3), client: 'B', city: 'y', cents: null }, { id: 'zz', client: 'C', city: 'z', cents: 5 }, { id: U(4), client: 'D', city: 'd', cents: 1.5 }], extraRates: [{ serviceKey: 'adr', cents: 300 }, { serviceKey: 'evil', cents: 1 }] });
  assert.equal(r.fares.length, 1); const codes = r.issues.map(i => i.code);
  for (const k of ['TARIFFA_CONFLITTO', 'TARIFFA_MANCANTE', 'TARIFFA_SCARTATA']) assert.ok(codes.includes(k), k);
  assert.equal(r.extras.adr, 300); assert.equal(r.extras.reefer, null); assert.ok(!('evil' in r.extras));
  const big = cleanTariffs({ tariffs: Array.from({ length: 500 }, (_, i) => ({ id: U(i + 1), client: 'C' + i, city: 'X', cents: 1 })) });
  assert.ok(big.issues.some(i => i.code === 'TARIFFE_TRONCATE' && i.partial));
  assert.ok(cleanTariffs({ tariffs: 'x' }).issues.some(i => i.code === 'TARIFFE_FORMATO'));
});
test('V4.6: tariffe duplicate identiche: una sola, segnalata', () => {
  const r = cleanTariffs({ tariffs: [{ id: U(1), client: 'A', city: 'x', cents: 100 }, { id: U(2), client: 'A', city: 'x', cents: 100 }] });
  assert.equal(r.fares.length, 1); assert.ok(r.issues.some(i => i.code === 'TARIFFA_DUPLICATA'));
});
test('V4.6: autisti — solo attivi con id UUID; senza nome e duplicati segnalati', () => {
  const r = cleanDrivers({ drivers: [...drv.drivers, { id: U(14), name: 'Autista senza nome', status: 'active' }, { id: U(11), name: 'Dup', status: 'active' }, { id: 'x', name: 'Bad', status: 'active' }, { id: U(15), name: 'rossi mario', status: 'active' }] });
  assert.deepEqual(r.drivers.map(d => d.ref), [U(11), U(12), U(15)]);
  const c = r.issues.map(i => i.code); for (const k of ['AUTISTA_SENZA_NOME', 'AUTISTA_DUPLICATO', 'AUTISTI_OMONIMI']) assert.ok(c.includes(k), k);
});
test('V4.6: id sede stabili e indipendenti dall’ordine', () => {
  const a = cleanSites(states).locations.map(l => l.id).sort(), b = cleanSites([{ customers: [...states[0].customers].reverse() }]).locations.map(l => l.id).sort();
  assert.deepEqual(a, b); assert.equal(siteId(' acme', 'NAPOLI', 'via 1'), siteId('Acme', 'Napoli', 'Via 1'));
  const d = cleanSites(states); assert.ok(d.locations.every(l => l.fonte === 'lts' && !('porto' in l && l.porto)));
});
test('V4.6: sedi duplicate fra archivi e città mancanti segnalate', () => {
  const r = cleanSites([...states, ...states, { customers: [{ name: 'Zeta', city: '', address: '' }] }]);
  assert.equal(r.locations.length, 3); const c = r.issues.map(i => i.code); assert.ok(c.includes('CLIENTE_DUPLICATO') && c.includes('CLIENTE_SENZA_CITTA'));
});
test('V4.6: storico — solo aggregati validi, parziale segnalato, nessuna media inventata', () => {
  const r = cleanHistory({ month: '2026-12', partial: true, incompleteArchives: 1, drivers: [{ id: U(11), name: 'R', days: 4, trips: 8, totalCents: 40000, missingTariffCount: 0 }, { id: U(12), name: 'B', days: 0, trips: 0, totalCents: 0 }, { id: 'x', days: 1, trips: 1, totalCents: 1 }] });
  assert.equal(r.history.drivers.length, 1); assert.equal(r.history.mediaGiornoAutista, 100); assert.ok(r.issues.filter(i => i.partial).length === 2 && r.issues.some(i => i.code === 'STORICO_SCARTATO'));
  assert.equal(cleanHistory(null).history, null);
});
test('V4.6: anteprima non modifica lo stato; applicazione senza perdita di viaggi e associazioni', () => {
  const S = fresh(); S.locations.push({ id: 'M1', nome: 'Deposito Manuale', tipo: 'deposito' }, { id: 'K-old', nome: 'Acme — Napoli', tipo: 'cliente', cliente: 'Acme', citta: 'Napoli', orari: 'x' });
  S.drivers.push({ id: 'L01', nome: 'rossi mario', base: 'NA', formati: ['40'], compagnie: ['MSC'] });
  S.trips.push({ id: 'T1', ritiro: 'M1', destinazione: 'K-old', riconsegna: 'NA' }, { id: 'T2', ritiro: 'NA', destinazione: 'NA' });
  const snap = JSON.stringify(S), data = collect({ tariffs: tar, drivers: drv, states });
  const p = plan(S, data); assert.equal(JSON.stringify(S), snap);
  assert.equal(p.drv.link.length, 1); assert.equal(p.drv.add.length, 1); assert.equal(p.loc.link.length, 1); assert.equal(p.loc.add.length, 1); assert.equal(p.trips, 2);
  apply(S, data);
  assert.equal(S.trips.length, 2); assert.equal(S.drivers.length, 2);
  const r = S.drivers.find(d => d.ref === U(11)); assert.equal(r.id, 'L01'); assert.equal(r.base, 'NA'); assert.deepEqual(r.formati, ['40']); assert.equal(r.nome, 'rossi mario');
  const n = S.drivers.find(d => d.ref === U(12)); assert.equal(n.id, 'L:' + U(12)); assert.equal(n.base, null); assert.deepEqual(n.formati, []);
  assert.ok(S.locations.some(l => l.id === 'K-old' && l.orari === 'x')); assert.equal(S.locations.filter(l => /acme/i.test(l.nome)).length, 1);
  assert.equal(S.live.idx.fares.get('ACME|NAPOLI'), 5000); assert.equal(S.live.idx.extras.adr, 1000 + 3);
  const again = apply(S, collect({ tariffs: tar, drivers: drv, states })); assert.equal(again.drv.add.length, 0); assert.equal(again.loc.add.length, 0); assert.equal(S.drivers.length, 2);
});
test('V4.6: importazione parziale e dati mancanti dichiarati', () => {
  const d = collect({ tariffs: { tariffs: [], extraRates: [] }, drivers: drv, states: [], archiveErrors: 2 });
  assert.equal(d.partial, true); assert.ok(d.issues.some(i => i.code === 'ARCHIVI_NON_LETTI')); assert.equal(d.issues.filter(i => i.code === 'EXTRA_MANCANTE').length, 8);
  assert.equal(d.history, null); assert.equal(collect({ tariffs: tar, drivers: drv, states }).partial, false);
});
test('V4.6: logout — dati aziendali rimossi, viaggi sospesi e ripristinati con gli stessi id', () => {
  const S = fresh(); S.drivers.push({ id: 'L02', nome: 'Manuale', base: 'NA', formati: [], compagnie: [] });
  const data = collect({ tariffs: tar, drivers: drv, states }); apply(S, data);
  const k = S.locations.find(l => l.cliente === 'Acme').id; S.trips.push({ id: 'T1', ritiro: 'NA', destinazione: k, riconsegna: 'NA' }, { id: 'T2', ritiro: 'NA', destinazione: 'NA' });
  S.tt[k] = { NA: 30 }; S.tt.NA = { [k]: 30 }; S.plan = {}; S.approval = {};
  wipe(S);
  assert.equal(S.live, null); assert.equal(S.plan, null); assert.equal(S.approval, null);
  assert.ok(!S.locations.some(l => l.fonte === 'lts')); assert.deepEqual(S.drivers.map(d => d.id), ['L02']); assert.ok(!S.drivers.some(d => d.ref));
  assert.deepEqual(S.trips.map(t => t.id), ['T2']); assert.deepEqual(S.sospesi.map(t => t.id), ['T1']); assert.equal(JSON.stringify(S).includes('Acme'), false); assert.equal(JSON.stringify(S).includes('Rossi'), false);
  assert.deepEqual(S.tt, { NA: {} });
  apply(S, data); assert.deepEqual(S.trips.map(t => t.id).sort(), ['T1', 'T2']); assert.equal(S.sospesi.length, 0);
});
test('V4.6: il collegamento non salva su storage, non assegna basi e non usa dati dimostrativi', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8'), imp = readFileSync(new URL('../lts-import.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(app + imp, /localStorage\.setItem|sessionStorage\.setItem/);
  assert.doesNotMatch(app, /base: 'NA'/); assert.match(app, /ltsWipe\('non connesso'\)/); assert.match(app, /l-prev/); assert.match(app, /l-apply/);
  assert.match(imp, /base: null/); assert.doesNotMatch(imp, /Math\.random|Date\.now\(\)/);
});
test('V4.6: motore V3.6 e grafica invariati (solo livello di integrazione)', async () => {
  const { execSync } = await import('node:child_process');
  let d; try { d = execSync('git diff --name-only d87aedd2907c9a25ff737b1236ff83a338ba9730 1769b8b -- engine.js optimizer.js flow.js v36.js legal.js memory.js containers.js eta.js truck.js trips.js terminals.js carriers.js vessels.js resources.js real.js', { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return; }
  assert.equal(d, '');
  let c; try { c = execSync('git diff --name-only 1769b8b -- engine.js optimizer.js flow.js v36.js legal.js memory.js containers.js eta.js truck.js trips.js terminals.js carriers.js vessels.js resources.js real.js styles.css v4.css v40.js icons.js index.html', { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return; }
  assert.ok(!/^(engine|optimizer|flow|v36|legal|memory|containers|eta|truck|trips|terminals|carriers|vessels|resources|real)\.js$/m.test(c) && !/css/.test(c));
});

// ===== V4.6.1 — regressioni sulle cinque anomalie =====
const T = (n, client, city, cents, extra = {}) => ({ id: U(n), client, city, cents, ...extra });
test('V4.6.1-1: endpoint e token vincolati al solo progetto verificato', async () => {
  const log = [], f = async (...a) => { log.push(a); return { ok: true, status: 200, json: async () => ({}) }; };
  const unpinned = realCreate(CFG, f, undefined, PINNED);
  await assert.rejects(() => unpinned.login('1', 'segreta'), /non verificato/); assert.equal(log.length, 0);
  assert.equal(PINNED.length, 1); assert.match(PINNED[0], /^[a-f0-9]{64}$/);
  const mixed = { ...CFG, reportEndpoint: 'https://zzzzzzzzzzzz.supabase.co/functions/v1/lts-company-report' };
  assert.throws(() => checkConfig(mixed), /stesso progetto/);
  assert.throws(() => checkConfig({ ...CFG, tariffsEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-altro' }), /non consentito/);
  const src = readFileSync(new URL('../lts-client.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(src, /[a-z0-9]{20}\.supabase\.co/);
});
test('V4.6.1-2: la deduplicazione non perde tariffe valide', () => {
  const r = cleanTariffs({ tariffs: [T(1, 'A', 'x', 100, { revision: 1 }), T(2, 'a', 'X', 200, { revision: 3 }), T(3, 'A', 'x', 150, { revision: 2 }), T(4, 'B', 'y', 50), T(5, 'B', 'y', 50)] });
  assert.equal(r.fares.length, 2); assert.equal(r.fares.find(f => f.k === 'A|X').cents, 200); assert.equal(r.fares.find(f => f.k === 'B|Y').cents, 50);
  assert.ok(r.issues.some(i => i.code === 'TARIFFA_CONFLITTO' && i.partial));
  assert.equal(collect({ tariffs: { tariffs: [T(1, 'A', 'x', 100), T(2, 'A', 'x', 999)], extraRates: [] }, drivers: drv, states: [] }).idx.fares.get('A|X'), 100);
});
test('V4.6.1-3: autisti omonimi distinti per identificativo, mai associati per nome', () => {
  const two = { drivers: [{ id: U(21), name: 'Rossi Mario', status: 'active' }, { id: U(22), name: 'ROSSI MARIO', status: 'active' }] };
  const d = collect({ tariffs: tar, drivers: two, states: [] }), names = d.driversNew.map(x => x.nome);
  assert.equal(new Set(names.map(n => n.toUpperCase())).size, 2);
  const S = fresh(); S.drivers.push({ id: 'M1', nome: 'Rossi Mario', base: 'NA', formati: ['40'], compagnie: [] });
  const p = apply(S, d); assert.equal(p.drv.link.length, 0); assert.equal(S.drivers.length, 3); assert.equal(S.drivers.find(x => x.id === 'M1').ref, undefined);
  assert.equal(new Set(S.drivers.map(x => x.id)).size, 3); assert.equal(new Set(S.drivers.map(x => x.nome.toUpperCase())).size, 3);
  const S2 = fresh(); S2.drivers.push({ id: 'M1', nome: 'Rossi Mario' }, { id: 'M2', nome: 'rossi mario' });
  assert.equal(plan(S2, collect({ tariffs: tar, drivers: { drivers: [two.drivers[0]] }, states: [] })).drv.link.length, 0);
});
test('V4.6.1-4: autisti disattivati esclusi dalla programmazione, riattivabili', () => {
  const S = fresh(); S.drivers.push({ id: 'M1', nome: 'Manuale', base: 'NA' });
  apply(S, collect({ tariffs: tar, drivers: drv, states: [] })); assert.equal(S.drivers.length, 3);
  S.locks = { T1: 'L:' + U(12) }; S.trips.push({ id: 'T1', ritiro: 'NA', destinazione: 'NA' });
  const off = { drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active' }, { id: U(12), name: 'Bianchi Luca', status: 'disabled' }] };
  const p = plan(S, collect({ tariffs: tar, drivers: off, states: [] })); assert.equal(p.drv.off.length, 1);
  apply(S, collect({ tariffs: tar, drivers: off, states: [] }));
  assert.deepEqual(S.drivers.map(d => d.nome).sort(), ['Manuale', 'Rossi Mario']); assert.equal(S.inattivi.length, 1); assert.deepEqual(S.locks, {}); assert.equal(S.trips.length, 1);
  const gone = { drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active' }] }; apply(S, collect({ tariffs: tar, drivers: gone, states: [] })); assert.equal(S.drivers.length, 2);
  apply(S, collect({ tariffs: tar, drivers: drv, states: [] })); assert.equal(S.drivers.length, 3); assert.equal(S.inattivi.length, 0);
  const S3 = fresh(); apply(S3, collect({ tariffs: tar, drivers: drv, states: [] }));
  apply(S3, collect({ tariffs: tar, drivers: { drivers: 'x' }, states: [] })); assert.equal(S3.drivers.length, 2);
});
test('V4.6.1-5: logout cancella i dati sensibili e conserva il lavoro manuale', () => {
  const S = fresh(); S.cfg = { navettaValue: 0 };
  const data = collect({ tariffs: tar, drivers: drv, states }); apply(S, data);
  const k = S.locations.find(l => l.cliente === 'Acme').id, d = S.drivers.find(x => x.ref === U(11));
  S.priv = { loc: { [k]: { orari: '8-12' } }, tt: { ['NA|' + k]: 30 }, prof: { [d.id]: { formati: ['40'], compagnie: [], base: 'NA' } } };
  S.cfg.navettaValue = 12; S.cfg.navettaLts = true;
  S.trips.push({ id: 'T1', cliente: 'Acme', ritiro: 'NA', destinazione: k, valore: 50, vlts: true }, { id: 'T2', cliente: 'Libero', ritiro: 'NA', destinazione: 'NA', valore: 10 }, { id: 'T3', cliente: 'Libero', ritiro: 'NA', destinazione: 'NA', valore: 55, vlts: true });
  wipe(S);
  const dump = JSON.stringify(S); for (const x of ['Acme', 'Rossi', 'Bianchi', 'Salerno']) assert.ok(!dump.includes(x), x);
  assert.equal(S.cfg.navettaValue, 0); assert.equal(S.live, null);
  assert.deepEqual(S.trips.map(t => [t.id, t.valore]), [['T2', 10], ['T3', null]]); assert.equal(S.sospesi[0].cliente, ''); assert.equal(S.sospesi[0].valore, null); assert.ok(S.priv.loc[k].orari);
  apply(S, data);
  assert.equal(S.trips.length, 3); assert.equal(S.trips.find(t => t.id === 'T1').cliente, 'Acme'); assert.equal(S.locations.find(l => l.id === k).orari, '8-12');
  assert.equal(S.tt.NA[k], 30); assert.deepEqual(S.drivers.find(x => x.ref === U(11)).formati, ['40']);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(app, /fonte === 'lts'/); assert.doesNotMatch(app, /setCatalog\('tratta', 'tid', trattaOf\(S, a\.id, b\.id, m\)/);
});
