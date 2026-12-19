import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createClient as realCreate } from '../lts-client.mjs';
import { apply, wipe, EXTRA_KEYS } from '../lts-import.mjs';
import { createSync, createPeriodic, SYNC, stateSig, previewFresh, suspendReason } from '../sync49.mjs';
const PINS = [createHash('sha256').update('abcdefghijkl.supabase.co').digest('hex')];
const H = 'https://abcdefghijkl.supabase.co/functions/v1/';
const CFG = { loginEndpoint: H + 'lts-phone-auth', reportEndpoint: H + 'lts-company-report', tariffsEndpoint: H + 'lts-company-tariffs', adminRecordsEndpoint: H + 'lts-admin-records' };
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const world = () => ({
  tariffs: [{ id: U(1), client: 'ACME', city: 'NAPOLI', cents: 5000, revision: 1, updatedAt: '2026-01-01' }, { id: U(2), client: 'BETA', city: 'SALERNO', cents: 7000, revision: 1, updatedAt: '2026-01-01' }],
  extras: EXTRA_KEYS.map((k, i) => ({ serviceKey: k, cents: 1000 + i })),
  drivers: [{ id: U(11), name: 'Rossi Mario', status: 'active', counts: { trips: 3 } }, { id: U(12), name: 'Bianchi Luca', status: 'active', counts: { trips: 5 } }],
  archives: { [U(11)]: [{ name: 'Acme', city: 'Napoli', address: 'Via 1' }], [U(12)]: [{ name: 'Beta', city: 'Salerno', address: 'Via 2' }] },
  fail: null, log: [],
});
const mk = w => async (u, o) => {
  const b = JSON.parse(o.body), a = b.action, ok = (j, s = 200) => ({ ok: s < 400, status: s, json: async () => j }); w.log.push(a + (b.driverId ? ':' + b.driverId : ''));
  if (w.net) throw new TypeError('fetch failed');
  if (a === 'login') return ok({ access_token: 't', role: 'admin', user_id: 'u', mfa_verified: true });
  if (w.fail?.[a]) return ok({}, w.fail[a]);
  if (a === 'list' && u.endsWith('tariffs')) return ok({ tariffs: w.tariffs, extraRates: w.extras });
  if (a === 'list') return ok({ drivers: w.drivers });
  if (a === 'read') { if (w.fail?.['read:' + b.driverId]) return ok({}, w.fail['read:' + b.driverId]); return ok({ archive: { state: { customers: w.archives[b.driverId] } } }); }
  if (a === 'overview') return ok({ drivers: [], month: '2026-12' });
  return ok({});
};
const fresh = () => ({ drivers: [], locations: [{ id: 'NA', nome: 'Porto di Napoli', tipo: 'porto' }], trips: [], tt: {}, locks: {}, sospesi: [], priv: { loc: {}, tt: {}, prof: {} } });
async function setup(w = world(), exp = () => {}) { const c = realCreate(CFG, mk(w), exp, PINS); await c.login('1', 'x'); let t = 1e6; const clock = { t, adv: ms => { clock.t += ms; } }; clock.t = t; const sy = createSync({ now: () => clock.t }); return { w, c, sy, clock, S: fresh() }; }
const go = async (x, o) => { const r = await x.sy.run(x.c, x.S, undefined, o); if (!r.blocked && !(r.partial && x.S.live)) apply(x.S, r.data); x.sy.commit(r, x.c); return r; };

test('V4.9: prima sincronizzazione = tutto nuovo, nessun errore, endpoint solo di lettura', async () => {
  const x = await setup(), r = await go(x);
  assert.ok(r.first); assert.equal(r.delta.tariffs.added.length, 2); assert.equal(r.delta.drivers.added.length, 2); assert.equal(r.delta.sites.added.length, 2);
  assert.deepEqual([...new Set(x.w.log)].sort(), ['list', 'login', 'read:' + U(11), 'read:' + U(12)].sort());
  assert.equal(x.S.drivers.length, 2);
});
test('V4.9: seconda sincronizzazione senza variazioni → nessun delta, archivi riusati (differenziale)', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000); x.w.log.length = 0;
  const r = await go(x);
  assert.ok(r.unchanged); assert.equal(r.total, 0); assert.equal(r.delta.archivi.read, 0); assert.equal(r.delta.archivi.reused, 2);
  assert.ok(!x.w.log.some(a => a.startsWith('read')));
});
test('V4.9: variazioni → solo l’archivio dell’autista cambiato è riletto; tariffa variata e autista rinominato segnalati', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000); x.w.log.length = 0;
  x.w.tariffs[0] = { ...x.w.tariffs[0], cents: 5500, revision: 2 }; x.w.drivers[0] = { ...x.w.drivers[0], name: 'Rossi Mario Jr', counts: { trips: 4 } }; x.w.archives[U(11)].push({ name: 'Gamma', city: 'Caserta', address: 'Via 3' });
  const r = await go(x);
  assert.deepEqual(x.w.log.filter(a => a.startsWith('read')), ['read:' + U(11)]);
  assert.equal(r.delta.tariffs.changed.length, 1); assert.ok(r.anomalies.some(a => a.code === 'TARIFFA_VARIATA' && /50\.00.*55\.00/.test(a.msg)));
  assert.ok(r.anomalies.some(a => a.code === 'AUTISTA_RINOMINATO')); assert.equal(r.delta.sites.added.length, 1);
  assert.equal(x.S.drivers.length, 2, 'stesso id LTS: aggiornato, non duplicato');
});
test('V4.9: ogni 5 sincronizzazioni lettura completa', async () => {
  const x = await setup(); for (let i = 0; i < 5; i++) { await go(x); x.clock.adv(60000); }
  x.w.log.length = 0; const r = await go(x); assert.ok(r.delta.completa); assert.equal(r.delta.archivi.read, 2);
});
test('V4.9: tariffa azzerata → segnalata, mai stimata; indirizzo variato → duplicato da verificare, sede precedente e viaggi intatti', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000);
  x.S.trips.push({ id: 'T1', ritiro: 'NA', destinazione: [...x.S.locations].find(l => l.fonte === 'lts').id, riconsegna: 'NA' });
  x.w.tariffs[1] = { ...x.w.tariffs[1], cents: null, revision: 2 }; x.w.drivers[1] = { ...x.w.drivers[1], counts: { trips: 6 } }; x.w.archives[U(12)] = [{ name: 'Beta', city: 'Salerno', address: 'Via NUOVA 9' }];
  const n0 = x.S.locations.length, r = await go(x);
  assert.ok(r.anomalies.some(a => a.code === 'TARIFFA_RIMOSSA' && /mai stimata/.test(a.msg)));
  assert.ok(r.anomalies.some(a => a.code === 'INDIRIZZO_VARIATO')); assert.equal(x.S.locations.length, n0 + 1); assert.equal(x.S.trips.length, 1);
});
test('V4.9: dati manuali protetti — sede omonima manuale non toccata, autista manuale omonimo associato una volta', async () => {
  const x = await setup(); x.S.locations.push({ id: 'M1', nome: 'Acme — Napoli', tipo: 'cliente', note: 'manuale' }); x.S.drivers.push({ id: 'D1', nome: 'Rossi Mario', base: 'NA', formati: ['40'], compagnie: [] });
  const r = await go(x);
  assert.ok(r.anomalies.some(a => a.code === 'CONFLITTO_SEDE_MANUALE')); assert.ok(r.anomalies.some(a => a.code === 'AUTISTA_ASSOCIATO'));
  assert.deepEqual(x.S.locations.find(l => l.id === 'M1'), { id: 'M1', nome: 'Acme — Napoli', tipo: 'cliente', note: 'manuale' });
  const d = x.S.drivers.find(d => d.id === 'D1'); assert.equal(d.base, 'NA'); assert.deepEqual(d.formati, ['40']); assert.equal(x.S.drivers.filter(d => /Rossi/.test(d.nome)).length, 1);
});
test('V4.9: riduzione anomala (liste svuotate) bloccata, nulla applicato, snapshot invariato', async () => {
  const w = world(); for (let i = 3; i <= 12; i++) w.tariffs.push({ id: U(100 + i), client: 'C' + i, city: 'X', cents: 100 * i, revision: 1, updatedAt: '2026-01-01' });
  const x = await setup(w); await go(x); x.clock.adv(60000); const nL = x.S.locations.length;
  w.tariffs = w.tariffs.slice(0, 3); const r = await x.sy.run(x.c, x.S);
  assert.ok(r.blocked); assert.ok(r.anomalies.some(a => a.code === 'RIDUZIONE_ANOMALA' && a.sev === 'block')); assert.equal(x.sy.commit(r, x.c), false);
  assert.equal(x.S.locations.length, nL);
});
test('V4.9: limite richieste 429 sugli archivi → parziale, dati precedenti mantenuti, nessuna lettura oltre', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000);
  x.w.drivers = x.w.drivers.map(d => ({ ...d, counts: { trips: 99 } })); x.w.fail = { ['read:' + U(11)]: 429 }; x.w.log.length = 0;
  const r = await go(x), n0 = x.sy.info().syncs;
  assert.ok(r.partial); assert.ok(x.sy.info().wait > 0, 'backoff dopo 429 sugli archivi'); assert.equal(x.sy.info().syncs, n0); assert.ok(r.anomalies.some(a => a.code === 'LIMITE_API')); assert.equal(x.w.log.filter(a => a.startsWith('read')).length, 1); assert.equal(r.delta.archivi.reused, 2);
});
test('V4.9: 429 sull’elenco → backoff esponenziale e rifiuto delle richieste ravvicinate', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000); x.w.fail = { list: 429 };
  await assert.rejects(() => x.sy.run(x.c, x.S), e => e.status === 429); const w1 = x.sy.info().wait; assert.ok(w1 >= SYNC.backoffBase);
  x.w.fail = null; x.clock.adv(1000); x.w.log.length = 0; await assert.rejects(() => x.sy.run(x.c, x.S), e => e.code === 'LIMITE'); assert.equal(x.w.log.length, 0, 'nessuna chiamata di rete durante il backoff');
  x.clock.adv(w1 + 1); await go(x); assert.equal(x.sy.info().fails, 0);
});
test('V4.9: intervallo minimo fra sincronizzazioni e guardia anti-concorrenza', async () => {
  const x = await setup(); await go(x);
  await assert.rejects(() => x.sy.run(x.c, x.S), e => e.code === 'LIMITE');
  x.clock.adv(60000); const p = x.sy.run(x.c, x.S); await assert.rejects(() => x.sy.run(x.c, x.S), e => e.code === 'IN_CORSO'); await p;
});
test('V4.9: sessione scaduta (401) → client azzerato, notifica, nessun dato applicato', async () => {
  let exp = null; const x = await setup(world(), s => { exp = s; }); x.w.fail = { list: 401 };
  await assert.rejects(() => x.sy.run(x.c, x.S), e => e.status === 401); assert.equal(exp, 401); assert.equal(x.c.authenticated, false); assert.equal(x.S.drivers.length, 0);
  await assert.rejects(() => x.sy.run(x.c, x.S), /Accesso amministratore/);
});
test('V4.9: logout durante la lettura → sessione terminata, snapshot non confermato', async () => {
  const x = await setup(); const p = x.sy.run(x.c, x.S, async () => { x.c.abort(); return {}; });
  await assert.rejects(p, e => e.ended); assert.equal(x.sy.info().lastOk, null);
});
test('V4.9: rete assente → errore di rete, backoff, dati precedenti conservati', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000); x.w.net = true; const n = x.S.drivers.length;
  await assert.rejects(() => x.sy.run(x.c, x.S), TypeError); assert.equal(x.S.drivers.length, n); assert.ok(x.sy.info().lastOk); assert.ok(x.sy.info().lastErr);
});
test('V4.9: wipe svuota snapshot, cronologia e tempi; dati LTS rimossi anche dallo stato', async () => {
  const x = await setup(); await go(x); x.sy.wipe(); const i = x.sy.info();
  assert.deepEqual([i.lastOk, i.syncs, i.first, i.hist.length], [null, 0, true, 0]); wipe(x.S); assert.equal(x.S.drivers.length, 0); assert.ok(!x.S.live);
});
test('V4.9: commit rifiutato se la sessione è cambiata', async () => {
  const x = await setup(); const r = await x.sy.run(x.c, x.S); x.c.abort(); assert.equal(x.sy.commit(r, x.c), false);
});
test('V4.9: aggiornamento periodico disattivato di default; si ferma dopo errori ripetuti; stop azzera il timer', async () => {
  const T = []; const per = createPeriodic({ setT: (f, ms) => { T.push({ f, ms }); return T.length; }, clearT: () => {} });
  assert.equal(per.active, false); assert.equal(T.length, 0);
  assert.throws(() => per.start(1, async () => {}), /non consentito/);
  let n = 0; per.start(5, async () => { n++; throw new Error('x'); }); assert.equal(T.at(-1).ms, 300000);
  for (let i = 0; i < SYNC.maxFails; i++) await T.at(-1).f(); assert.equal(n, SYNC.maxFails); assert.equal(per.active, false);
  per.start(15, async () => {}); await T.at(-1).f(); assert.ok(per.active); per.stop(); assert.equal(per.active, false);
});
test('V4.9: nessun endpoint nuovo né scrittura; autenticazione e TOTP invariati (client non modificato)', () => {
  const s = readFileSync(new URL('../sync49.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(s, /fetch\(|localStorage|indexedDB|mutate|'save'|extra-save/);
  assert.match(s, /client\.tariffs\(\)/); assert.match(s, /client\.drivers\(\)/); assert.match(s, /client\.archive\(/);
});
test('V4.9: UI — pulsante, indicatori e periodico spento di default; stato non persistito', () => {
  const a = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(a, /id="l-sync"/); assert.match(a, /Sincronizza ora/); assert.match(a, /id="s-ult"/); assert.match(a, /<option value="0"\$\{per\.active \? '' : ' selected'\}>disattivato/);
  assert.match(a, /per\.stop\(\); sync\.wipe\(\); ltsRes = null;/);
  assert.doesNotMatch(a, /localStorage\.setItem\([^)]*(sync|lts)/i);
});

const REP = (g = 3) => ({ drivers: [{ id: U(11), name: 'Rossi Mario', days: g, trips: 9, totalCents: 30000 }], month: '2026-12' });
const PORTS = (c = ['MSC'], d = ['DEP1']) => ({ compagnie: c, depositi: d });
const ex = (r, p) => async () => ({ report: r, ports: p });
const codes = r => r.anomalies.map(a => a.code);
async function two(mut, e1, e2, w) { const x = await setup(w); x.clock.adv(0); const r1 = await x.sy.run(x.c, x.S, e1); apply(x.S, r1.data); x.sy.commit(r1, x.c); x.clock.adv(60000); mut?.(x.w); const r2 = await x.sy.run(x.c, x.S, e2 ?? e1); return { x, r1, r2 }; }

test('V4.9 anomalia STORICO_VARIATO: compensi/giorni cambiati', async () => {
  const { r2 } = await two(null, ex(REP(3), PORTS()), ex(REP(4), PORTS()));
  assert.ok(codes(r2).includes('STORICO_VARIATO')); assert.equal(r2.delta.history.changed.length, 1); assert.equal(r2.total, 1);
});
test('V4.9 anomalie COMPAGNIA_NUOVA/RIMOSSA e DEPOSITO_NUOVO/RIMOSSO', async () => {
  const { r2 } = await two(null, ex(REP(), PORTS(['MSC'], ['DEP1'])), ex(REP(), PORTS(['MAERSK'], ['DEP2'])));
  for (const c of ['COMPAGNIA_NUOVA', 'COMPAGNIA_RIMOSSA', 'DEPOSITO_NUOVO', 'DEPOSITO_RIMOSSO']) assert.ok(codes(r2).includes(c), c);
  assert.ok(!r2.unchanged);
});
test('V4.9: storico/porti invariati → nessuna variazione; storico o porti assenti → parziale, non cancellano il precedente', async () => {
  const a = await two(null, ex(REP(), PORTS()), ex(REP(), PORTS())); assert.ok(a.r2.unchanged);
  const b = await two(null, ex(REP(), PORTS()), ex(null, null)); assert.ok(b.r2.partial); assert.ok(codes(b.r2).includes('STORICO_ASSENTE') && codes(b.r2).includes('PORTI_ASSENTI'));
  assert.equal(b.r2.delta.history.removed.length, 0); assert.equal(b.r2.delta.ports.removed.length, 0);
});
test('V4.9: sincronizzazione parziale non sostituisce l’ultimo snapshot completo valido', async () => {
  const { x, r2 } = await two(null, ex(REP(), PORTS()), ex(null, null)); const n = x.sy.info().syncs, t = x.sy.info().lastOk;
  assert.equal(x.sy.commit(r2, x.c), false); assert.equal(x.sy.info().syncs, n); assert.equal(x.sy.info().lastOk, t); assert.ok(x.sy.info().lastPartial);
  x.clock.adv(60000); const r3 = await x.sy.run(x.c, x.S, ex(REP(), PORTS())); assert.ok(r3.unchanged, 'confronto con lo snapshot completo precedente');
});
test('V4.9 429: su report storico → backoff e LIMITE_API', async () => {
  const { x, r2 } = await two(null, ex(REP(), PORTS()), async () => { throw Object.assign(new Error('429'), { status: 429 }); });
  assert.ok(codes(r2).includes('LIMITE_API')); assert.ok(x.sy.info().wait >= SYNC.backoffBase); await assert.rejects(() => x.sy.run(x.c, x.S), e => e.code === 'LIMITE');
});
test('V4.9 429: su porti → backoff; il commit non azzera il backoff', async () => {
  const { x, r2 } = await two(null, ex(REP(), PORTS()), async () => ({ report: REP(), ports: PORTS(), limited: true }));
  assert.ok(x.sy.info().wait > 0); x.sy.commit(r2, x.c); assert.ok(x.sy.info().wait > 0); assert.ok(x.sy.info().fails >= 1);
});
test('V4.9: il backoff vale per tutti gli endpoint e non è aggirabile con force', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000); x.w.fail = { list: 429 }; await assert.rejects(() => x.sy.run(x.c, x.S));
  x.w.fail = null; x.w.log.length = 0; await assert.rejects(() => x.sy.run(x.c, x.S, undefined, { force: true }), e => e.code === 'LIMITE'); assert.equal(x.w.log.length, 0);
});
test('V4.9 anomalia EXTRA_VARIATO', async () => {
  const { r2 } = await two(w => { w.extras[0] = { ...w.extras[0], cents: 9999 }; }); assert.ok(codes(r2).includes('EXTRA_VARIATO')); assert.equal(r2.delta.extras.changed.length, 1);
});
test('V4.9 anomalia AUTISTA_NON_PIU_ATTIVO (conserva viaggi)', async () => {
  const { x, r2 } = await two(w => { w.drivers[1] = { ...w.drivers[1], status: 'disabled' }; }); assert.ok(codes(r2).includes('AUTISTA_NON_PIU_ATTIVO'));
  apply(x.S, r2.data); assert.equal(x.S.drivers.filter(d => /Bianchi/.test(d.nome)).length, 0); assert.equal(x.S.inattivi.length, 1);
});
test('V4.9 anomalia SEDE_NON_PIU_IN_LTS: sede conservata', async () => {
  const { x, r2 } = await two(w => { w.drivers[1] = { ...w.drivers[1], counts: { trips: 9 } }; w.archives[U(12)] = []; }); assert.ok(codes(r2).includes('SEDE_NON_PIU_IN_LTS'));
  const n = x.S.locations.length; apply(x.S, r2.data); assert.equal(x.S.locations.length, n);
});
test('V4.9 anomalie TARIFFA_VARIATA, TARIFFA_RIMOSSA, AUTISTA_RINOMINATO, INDIRIZZO_VARIATO insieme', async () => {
  const { r2 } = await two(w => { w.tariffs[0] = { ...w.tariffs[0], cents: 1, revision: 2 }; w.tariffs.splice(1, 1); w.drivers[0] = { ...w.drivers[0], name: 'Altro Nome' }; w.drivers[1] = { ...w.drivers[1], counts: { trips: 7 } }; w.archives[U(12)] = [{ name: 'Beta', city: 'Salerno', address: 'Altra via' }]; });
  for (const c of ['TARIFFA_VARIATA', 'TARIFFA_RIMOSSA', 'AUTISTA_RINOMINATO', 'INDIRIZZO_VARIATO']) assert.ok(codes(r2).includes(c), c);
});
test('V4.9 anomalie CONFLITTO_SEDE_MANUALE e AUTISTA_ASSOCIATO (già coperte) + RIDUZIONE_ANOMALA autisti', async () => {
  const w = world(); for (let i = 20; i < 26; i++) w.drivers.push({ id: U(i), name: 'Aut ' + i, status: 'active', counts: null });
  const { r2 } = await two(w2 => { w2.drivers = w2.drivers.slice(0, 2); }, undefined, undefined, w); assert.ok(r2.blocked); assert.ok(codes(r2).includes('RIDUZIONE_ANOMALA'));
});
test('V4.9: anteprima obsoleta — stato locale, sincronizzazioni o età cambiati', async () => {
  const S = fresh(), t0 = 1e6, pv = { sig: stateSig(S), n: 0, t: t0 };
  assert.ok(previewFresh(pv, S, 0, t0 + 1000));
  S.trips.push({ id: 'T' }); assert.equal(previewFresh(pv, S, 0, t0 + 1000), false, 'viaggio aggiunto a mano');
  const S2 = fresh(), p2 = { sig: stateSig(S2), n: 0, t: t0 }; S2.drivers.push({ id: 'D', nome: 'X' }); assert.equal(previewFresh(p2, S2, 0, t0), false, 'autista aggiunto');
  const S3 = fresh(), p3 = { sig: stateSig(S3), n: 0, t: t0 }; assert.equal(previewFresh(p3, S3, 1, t0), false, 'nuova sincronizzazione'); assert.equal(previewFresh(p3, S3, 0, t0 + 700000), false, 'troppo vecchia'); assert.equal(previewFresh(null, S3, 0), false);
});
test('V4.9: periodico sospeso con modifiche manuali, app inattiva o in background', () => {
  assert.equal(suspendReason({}), ''); assert.match(suspendReason({ editing: true }), /manuale/); assert.match(suspendReason({ hidden: true }), /background/);
  assert.match(suspendReason({ idleMs: 700000 }), /inattiva/); assert.equal(suspendReason({ idleMs: 1000 }), ''); assert.match(suspendReason({ busy: true }), /corso/);
  const a = readFileSync(new URL('../app.js', import.meta.url), 'utf8'); assert.match(a, /if \(auto && pause\(false\)\) return true;/); assert.match(a, /doSync\(true\)/);
});
test('V4.9: dopo 429 su un archivio extra() non viene eseguito e nessuna altra richiesta parte', async () => {
  const x = await setup(); await go(x); x.clock.adv(60000); x.w.drivers = x.w.drivers.map(d => ({ ...d, counts: { trips: 50 } })); x.w.fail = { ['read:' + U(11)]: 429 }; x.w.log.length = 0; let called = 0;
  const r = await x.sy.run(x.c, x.S, async () => { called++; return {}; });
  assert.equal(called, 0); assert.ok(r.limited); assert.deepEqual(x.w.log.filter(a => !a.startsWith('list')), ['read:' + U(11)]); assert.ok(x.sy.info().wait > 0);
});
test('V4.9: doSync(auto) non confonde il proprio ltsBusy con una sospensione', () => {
  const a = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  assert.match(a, /if \(auto && pause\(false\)\) return true;/); assert.match(a, /if \(auto && pause\(false\)\) \{ ltsMsg/); assert.doesNotMatch(a, /if \(auto && pause\(\)\)/);
  assert.match(a, /sync\.hit\(\)/); assert.match(a, /if \(limited\) break;/);
});
