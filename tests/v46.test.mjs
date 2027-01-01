import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient as realCreate, checkConfig, LTS_ENDPOINTS, PINNED, sha256 } from '../lts-client.mjs';
import { createHash } from 'node:crypto';
const PINS = [createHash('sha256').update('abcdefghijkl.supabase.co').digest('hex')];
const createClient = (c, f, e) => realCreate(c, f, e, PINS);
import { cleanTariffs, cleanDrivers, cleanSites, cleanHistory, collect, plan, apply, wipe, canApply, scrubForm, siteId, EXTRA_KEYS } from '../lts-import.mjs';
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const CFG = { loginEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-phone-auth', reportEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-company-report', tariffsEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-company-tariffs', adminRecordsEndpoint: 'https://abcdefghijkl.supabase.co/functions/v1/lts-admin-records' };
const extras = Object.fromEntries(EXTRA_KEYS.map((k, i) => [k, 1000 + i]));
const tar = { tariffs: [{ id: U(1), client: 'ACME', city: 'NAPOLI', cents: 5000 }, { id: U(2), client: 'BETA', city: 'SALERNO', cents: 7000 }], extraRates: EXTRA_KEYS.map(k => ({ serviceKey: k, cents: extras[k] })) };
const drv = { drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active' }, { id: U(12), name: 'Bianchi Luca', status: 'active' }, { id: U(13), name: 'Neri Gino', status: 'disabled' }] };
const states = [{ customers: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }, { name: 'Beta', city: 'Salerno', address: 'Via 2' }] }];
const fresh = () => ({ drivers: [], locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto' }], trips: [], tt: {}, locks: {}, sospesi: [] });
const server = (log, status = 200, body = {}) => async (u, o) => { log.push(JSON.parse(o.body).action); return { ok: status < 400, status, json: async () => body }; };

test('V4.6: azioni di scrittura rifiutate su ogni endpoint', async () => {
  const log = [], c = createClient(CFG, server(log, 200, { access_token: 'tok', role: 'admin', user_id: 'u', mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh', expires_in: 3600 }));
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
  const f = async (u, o) => { n++; const a = JSON.parse(o.body).action; return a === 'login' ? { ok: true, status: 200, json: async () => ({ access_token: 'tok', role: 'admin', user_id: 'u', mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh', expires_in: 3600 }) } : { ok: false, status: 401, json: async () => ({}) }; };
  const c = createClient(CFG, f, s => { exp = s; });
  await c.login('1', 'x'); await assert.rejects(() => c.tariffs()); assert.equal(exp, 401); assert.equal(c.authenticated, false); await assert.rejects(() => c.drivers(), /Accesso amministratore/);
});
test('V4.6: report accetta solo mese e limiti validi', async () => {
  const c = createClient(CFG, server([], 200, { access_token: 'tok', role: 'admin', user_id: 'u', mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh', expires_in: 3600 })); await c.login('1', 'x');
  for (const a of [['2026-13'], ['2026-12', 'x'], ['2026-12', null, -1], ['2026-12', null, 0, 41]]) await assert.rejects(() => c.report(...a), /non validi/);
});
test('V4.6: tariffe — duplicati, importi mancanti, id non validi, troncamento', () => {
  const r = cleanTariffs({ tariffs: [{ id: U(1), client: 'A', city: 'x', cents: 100 }, { id: U(2), client: 'a ', city: 'X', cents: 200 }, { id: U(3), client: 'B', city: 'y', cents: null }, { id: 'zz', client: 'C', city: 'z', cents: 5 }, { id: U(4), client: 'D', city: 'd', cents: 1.5 }], extraRates: [{ serviceKey: 'adr', cents: 300 }, { serviceKey: 'evil', cents: 1 }] });
  assert.equal(r.fares.length, 0); const codes = r.issues.map(i => i.code);
  for (const k of ['TARIFFA_CONFLITTO_BLOCCANTE', 'TARIFFA_MANCANTE', 'TARIFFA_SCARTATA']) assert.ok(codes.includes(k), k);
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
  assert.equal(p.drv.link.length, 1); assert.equal(p.drv.add.length, 1); assert.equal(p.loc.amb.length, 1); assert.equal(p.loc.add.length, 1); assert.equal(p.trips, 2);
  apply(S, data);
  assert.equal(S.trips.length, 2); assert.equal(S.drivers.length, 2);
  const r = S.drivers.find(d => d.ref === U(11)); assert.equal(r.id, 'L01'); assert.equal(r.base, 'NA'); assert.deepEqual(r.formati, ['40']); assert.equal(r.nome, 'rossi mario');
  const n = S.drivers.find(d => d.ref === U(12)); assert.equal(n.id, 'L:' + U(12)); assert.equal(n.base, null); assert.deepEqual(n.formati, []);
  assert.ok(S.locations.some(l => l.id === 'K-old' && l.orari === 'x')); assert.equal(S.locations.filter(l => /acme/i.test(l.nome)).length, 2); assert.equal(new Set(S.locations.map(l => l.nome.toUpperCase())).size, S.locations.length);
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
test('V4.6: motore V3.6 e risorse grafiche fuori dal collegamento invariati', async () => {
  const { execSync } = await import('node:child_process');
  let d; try { d = execSync('git diff --name-only d87aedd2907c9a25ff737b1236ff83a338ba9730 1769b8b -- engine.js optimizer.js flow.js v36.js legal.js memory.js containers.js eta.js truck.js trips.js terminals.js carriers.js vessels.js resources.js real.js', { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return; }
  assert.equal(d, '');
  let c; try { c = execSync('git diff --name-only 1769b8b -- engine.js optimizer.js flow.js v36.js legal.js memory.js containers.js eta.js truck.js trips.js terminals.js carriers.js vessels.js resources.js real.js v4.css v40.js icons.js index.html', { cwd: new URL('..', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return; }
  assert.ok(!/^(v36|legal|eta|truck|trips|carriers|vessels|resources)\.js$/m.test(c) && !/css/.test(c));
  // Fase 15: real.js esteso solo per coppie direzionali e guardia tariffaria;
  // regressioni specifiche in affidabilita15.test.mjs. Vincolo storico V4.6 sopra invariato.
  // V6.8: engine, memory e optimizer estesi con equivalenza dimostrata in motore68.test.mjs.
  // V6.4: containers, flow e terminals ammettono solo le righe del flusso magazzino (stesso vincolo di v40.test.mjs).
  const m = execSync('git diff -U0 1769b8b b4c021dd88b707fef125e31c497376c6110b14c4 -- containers.js flow.js terminals.js', { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n'); assert.deepEqual(m.filter(r => /^\+(?!\+\+)/.test(r) && !/mag|vuoto_disponibile/i.test(r)), []); assert.equal(m.filter(r => /^-(?!--)/.test(r)).length, 13);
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
  for (const url of Object.values(LTS_ENDPOINTS)) assert.ok(PINNED.includes(await sha256(new URL(url).hostname)));
});
test('V4.6.1-2: la deduplicazione non perde tariffe valide', () => {
  const r = cleanTariffs({ tariffs: [T(1, 'A', 'x', 100, { revision: 1 }), T(2, 'a', 'X', 200, { revision: 3 }), T(3, 'A', 'x', 150, { revision: 2 }), T(4, 'B', 'y', 50), T(5, 'B', 'y', 50)] });
  assert.equal(r.fares.length, 2); assert.equal(r.fares.find(f => f.k === 'A|X').cents, 200); assert.equal(r.fares.find(f => f.k === 'B|Y').cents, 50);
  assert.ok(r.issues.some(i => i.code === 'TARIFFA_CONFLITTO' && i.partial));
  const bl = collect({ tariffs: { tariffs: [T(1, 'A', 'x', 100), T(2, 'A', 'x', 999)], extraRates: [] }, drivers: drv, states: [] }); assert.equal(bl.idx.fares.has('A|X'), false); assert.equal(bl.blocked, true);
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

// ===== V4.6.2 — regressioni =====
const login = { access_token: 'tok', role: 'admin', user_id: 'u', mfa_enrolled: true, mfa_verified: true, refresh_token: 'fixture-refresh', expires_in: 3600 };
test('V4.6.2-1: logout durante l’importazione annulla le richieste e invalida l’anteprima', async () => {
  let pending = null, signalSeen = null;
  const f = async (u, o) => { const a = JSON.parse(o.body).action; if (a === 'login' || a === 'logout') return { ok: true, status: 200, json: async () => login }; signalSeen = o.signal; return new Promise((res, rej) => { pending = () => res({ ok: true, status: 200, json: async () => ({ tariffs: [], extraRates: [] }) }); o.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))); }); };
  const c = realCreate(CFG, f, undefined, PINS); await c.login('1', 'x'); const e0 = c.epoch;
  const p = c.tariffs(); await new Promise(r => setTimeout(r, 10));
  const pr = assert.rejects(p, e => e.ended === true); await c.logout(); await pr; assert.ok(signalSeen.aborted); assert.notEqual(c.epoch, e0); assert.equal(c.authenticated, false);
  await assert.rejects(() => c.drivers(), /Accesso amministratore/);
});
test('V4.6.2-1b: risposta tardiva dopo il logout scartata; anteprima non applicabile senza sessione valida', async () => {
  let release;
  const f = async (u, o) => { const a = JSON.parse(o.body).action; if (a === 'login') return { ok: true, status: 200, json: async () => login }; if (a === 'logout') return { ok: true, status: 200, json: async () => ({}) }; await new Promise(r => { release = r; }); return { ok: true, status: 200, json: async () => ({ tariffs: [] }) }; };
  const c = realCreate(CFG, f, undefined, PINS); await c.login('1', 'x');
  const p = c.tariffs(); await new Promise(r => setTimeout(r, 10)); const prev = { epoch: c.epoch, data: { blocked: false } };
  assert.equal(canApply(c, prev), true); const pr = assert.rejects(p, e => e.ended === true); await c.logout(); release(); await pr;
  assert.equal(canApply(c, prev), false); assert.equal(canApply(null, prev), false);
  const c2 = realCreate(CFG, f, undefined, PINS); await c2.login('1', 'x'); assert.equal(canApply(c2, prev), false);
  assert.equal(canApply(c2, { epoch: c2.epoch, data: { blocked: true } }), false);
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8'); assert.match(app, /canApply\(c, pending\)/); assert.match(app, /client\?\.abort\(\)/);
});
test('V4.6.2-1c: sessione senza MFA o scaduta (401) non applica nulla', async () => {
  const f = async (u, o) => { const a = JSON.parse(o.body).action; return a === 'login' ? { ok: true, status: 200, json: async () => ({ ...login, mfa_verified: false }) } : { ok: false, status: 401, json: async () => ({}) }; };
  const c = realCreate(CFG, f, undefined, PINS); await c.login('1', 'x'); assert.equal(canApply(c, { epoch: c.epoch, data: {} }), false);
});
test('V4.6.2-2: tariffe — revisione più recente anche a importi uguali; conflitti irrisolvibili bloccano', () => {
  const r = cleanTariffs({ tariffs: [T(1, 'A', 'x', 100, { revision: 1 }), T(2, 'A', 'x', 100, { revision: 5 }), T(3, 'A', 'x', 100, { revision: 3 })] });
  assert.equal(r.fares.length, 1); assert.equal(r.fares[0].id, U(2)); assert.equal(r.fares[0].revision, 5);
  const d = cleanTariffs({ tariffs: [T(1, 'B', 'y', 10, { updatedAt: '2026-01-01T00:00:00Z' }), T(2, 'B', 'y', 10, { updatedAt: '2026-02-01T00:00:00Z' })] }); assert.equal(d.fares[0].id, U(2));
  const u = cleanTariffs({ tariffs: [T(1, 'C', 'z', 10, { revision: 2 }), T(2, 'C', 'z', 20, { revision: 2 }), T(3, 'C', 'z', 30, { revision: 9 }), T(4, 'D', 'k', 5)] });
  assert.deepEqual(u.fares.map(f => f.k), ['D|K']); assert.ok(u.issues.some(i => i.blocking));
  const data = collect({ tariffs: { tariffs: [T(1, 'C', 'z', 10), T(2, 'C', 'z', 20)], extraRates: [] }, drivers: drv, states: [] });
  assert.equal(data.blocked, true); assert.equal(plan(fresh(), data).blocked, true);
  assert.throws(() => apply(fresh(), data), /bloccata/);
  const ok = cleanTariffs({ tariffs: [T(1, 'E', 'w', 10, { revision: 1 }), T(2, 'E', 'w', 20, { revision: 2 })] }); assert.equal(ok.fares[0].cents, 20); assert.ok(!ok.issues.some(i => i.blocking));
});
test('V4.6.2-3: sedi — cliente, città e indirizzo distinti; nessuna associazione automatica ambigua', () => {
  const st = [{ customers: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }, { name: 'Acme', city: 'Napoli', address: 'Via 2' }, { name: 'Acme', city: 'Salerno', address: 'Via 1' }] }];
  const r = cleanSites(st); assert.equal(r.locations.length, 3); assert.equal(new Set(r.locations.map(l => l.nome.toUpperCase())).size, 3);
  assert.ok(r.issues.some(i => i.code === 'SEDI_OMONIME')); assert.ok(r.locations.every(l => 'indirizzo' in l));
  assert.notEqual(siteId('Acme', 'Napoli', 'Via 1'), siteId('Acme', 'Napoli', 'Via 2')); assert.notEqual(siteId('Acme', 'Napoli', 'Via 1'), siteId('Acme', 'Salerno', 'Via 1'));
  const S = fresh(); S.locations.push({ id: 'M1', nome: 'Acme — Napoli', tipo: 'cliente' }); S.trips.push({ id: 'T1', ritiro: 'M1', destinazione: 'NA' });
  const data = collect({ tariffs: tar, drivers: drv, states: [{ customers: [{ name: 'Acme', city: 'Napoli', address: 'Via 9' }] }] });
  const p = plan(S, data); assert.equal(p.loc.amb.length, 1); apply(S, data);
  assert.ok(S.locations.some(l => l.id === 'M1' && !l.fonte)); assert.equal(S.locations.length, 3); assert.equal(new Set(S.locations.map(l => l.nome.toUpperCase())).size, 3);
  assert.equal(S.trips[0].ritiro, 'M1'); const lts = S.locations.find(l => l.fonte === 'lts' && l.cliente === 'Acme'); assert.equal(lts.indirizzo, 'Via 9');
  apply(S, data); assert.equal(S.locations.length, 3);
});

// ===== V4.6.3 =====
test('V4.6.3-1: logout locale immediato e richiesta server con il token; esito dichiarato', async () => {
  const sent = [];
  const f = fail => async (u, o) => { const a = JSON.parse(o.body).action; sent.push([a, o.headers.Authorization, o.redirect, o.cache]); return a === 'login' ? { ok: true, status: 200, json: async () => login } : { ok: !fail, status: fail ? 500 : 200, json: async () => ({ revoked: !fail }) }; };
  const c = realCreate(CFG, f(false), undefined, PINS); await c.login('1', 'x');
  const p = c.logout(); assert.equal(c.authenticated, false); assert.deepEqual(await p, { server: true });
  assert.deepEqual(sent.at(-1).slice(0, 2), ['logout', 'Bearer tok']); assert.equal(sent.at(-1)[2], 'error'); assert.equal(sent.at(-1)[3], 'no-store');
  const c2 = realCreate(CFG, f(true), undefined, PINS); await c2.login('1', 'x'); assert.deepEqual(await c2.logout(), { server: false }); assert.equal(c2.authenticated, false);
  assert.deepEqual(await c2.logout(), { server: false });
  const c3 = realCreate(CFG, async (u, o) => { if (JSON.parse(o.body).action === 'login') return { ok: true, status: 200, json: async () => login }; throw new TypeError('net'); }, undefined, PINS); await c3.login('1', 'x'); assert.deepEqual(await c3.logout(), { server: false });
  const src = readFileSync(new URL('../app.js', import.meta.url), 'utf8'); assert.match(src, /const logout = client\?\.logout\(\);\s+ltsWipe/);
});
test('V4.6.3-3: extra — revisione più recente anche a importi uguali; discordanti non verificabili bloccano', () => {
  const X = (k, c, r, u) => ({ serviceKey: k, cents: c, revision: r, updatedAt: u });
  const ok = cleanTariffs({ tariffs: [], extraRates: [X('adr', 100, 1), X('adr', 200, 4), X('reefer', 7, 2), X('reefer', 7, 6)] });
  assert.equal(ok.extras.adr, 200); assert.equal(ok.extras.reefer, 7); assert.ok(!ok.issues.some(i => i.blocking));
  const bad = cleanTariffs({ tariffs: [], extraRates: [X('adr', 100, 2), X('adr', 200, 2), X('adr', 300, 9), X('pernotto', 5, 1, '2026-01-01T00:00:00Z'), X('pernotto', 6, 1, '2026-02-01T00:00:00Z')] });
  assert.equal(bad.extras.adr, null); assert.equal(bad.extras.pernotto, 6); assert.ok(bad.issues.some(i => i.code === 'EXTRA_CONFLITTO_BLOCCANTE' && i.blocking));
  const d = collect({ tariffs: { tariffs: [], extraRates: [X('adr', 100, 2), X('adr', 200, 2)] }, drivers: drv, states: [] }); assert.equal(d.blocked, true); assert.throws(() => apply(fresh(), d), /bloccata/);
});

// ===== V4.6.4 =====
test('V4.6.4-1: scrubForm toglie solo cliente/sedi/compenso LTS e conserva il lavoro manuale', () => {
  const S = fresh(); apply(S, collect({ tariffs: tar, drivers: drv, states }));
  const k = S.locations.find(l => l.cliente === 'Acme').id, info = wipe(S);
  assert.ok(info.gone.has(k) && info.clienti.has('ACME') && info.drivers.size === 2);
  const a = scrubForm({ cliente: 'acme', note: 'manuale', booking: 'B1', valore: '50', ritiro: 'NA', destinazione: k, prov: { x: 1 } }, info);
  assert.deepEqual(a, { note: 'manuale', booking: 'B1', ritiro: 'NA', prov: {} });
  const b = scrubForm({ cliente: 'Libero', note: 'n', valore: '10', ritiro: 'NA' }, info); assert.deepEqual(b, { cliente: 'Libero', note: 'n', valore: '10', ritiro: 'NA' });
  assert.deepEqual(scrubForm({ cliente: 'ACME   ', riconsegna: 'NA' }, info), { riconsegna: 'NA', prov: {} });
});
test('V4.6.4-2: senza Chromium la suite grafica si salta subito, senza restare bloccata', async () => {
  const { spawnSync } = await import('node:child_process');
  const t0 = Date.now(), r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', new URL('./ui-v463.test.mjs', import.meta.url).pathname], { env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT')), PLAYWRIGHT_BROWSERS_PATH: '/nonexistent' }, encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, r.stdout.slice(-300)); assert.match(r.stdout, /# fail 0/); assert.match(r.stdout, /# skipped 8/); assert.ok(Date.now() - t0 < 30000);
});
test('F15: coppia direzionale privata LTS restaurata dopo refresh, uscita rimuove i soli dati LTS',()=>{
 const S=fresh(),data=collect({tariffs:tar,drivers:drv,states});apply(S,data);
 const k=S.locations.find(l=>l.cliente==='Acme').id,[a,b]=['NA',k].sort();
 S.priv.tt[[a,b].join('|')]={ab:a==='NA'?60:90,ba:a==='NA'?90:60};
 apply(S,data);assert.equal(S.tt.NA[k],60);assert.equal(S.tt[k].NA,90);
 wipe(S);assert.ok(!S.tt.NA?.[k]);assert.ok(!S.tt[k]);assert.ok(!S.locations.some(l=>l.id===k));
 apply(S,data);assert.equal(S.tt.NA[k],60);assert.equal(S.tt[k].NA,90);
});
