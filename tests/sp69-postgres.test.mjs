import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createLogisticMemory } from '../memoria67.mjs';
/** V6.9 Fase 1: migrazione sp69 su PostgreSQL 17 (PGlite) con dati SOLO sintetici. Nessuna rete, nessun Cron.
 *  Uso: npm install --prefix DIR --no-save @electric-sql/pglite@0.3.14; NODE_PATH=DIR/node_modules node --test tests/sp69-postgres.test.mjs */
let PGlite = null; try { ({ PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')); } catch {}
const opz = PGlite ? { timeout: 1800000 } : { skip: 'PGlite assente: non eseguito (vedi istruzioni nel file)' };
const U = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), ADMIN = U(900), SESSION = U(901);
const MIG = readFileSync(new URL('../supabase/migrations/20261223090000_sp69_continuous_sync.sql', import.meta.url), 'utf8');
const SCAFFOLD = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create table lts_account_access(user_id uuid primary key, role text, enabled bool, removed_at timestamptz, phone_e164 text);
  create table lts_account_archives(user_id uuid primary key, revision bigint, updated_at timestamptz, payload jsonb);
  create table lts_company_tariffs(id uuid primary key, client text, city text, cents int, revision bigint, updated_at timestamptz);
  create table lts_company_extra_rates(service_key text primary key, cents int, revision bigint, updated_at timestamptz);
  create table lts_shared_maps_customers(id uuid primary key, name text not null, city text, address text, maps_url text, notes text);
  create table lts_shared_customers_manual(id uuid primary key, name text not null, city text not null, address text not null default '', notes text not null default '');
  create table session_fixture(valid bool, factor bool); insert into session_fixture values(true,true);
  create function public.lts_session_is_active(uuid,uuid) returns bool language sql stable security definer
    set search_path = pg_catalog as $$ select valid and $2 = '${SESSION}' from public.session_fixture $$;
  create function public.lts_admin_verified_totp_factor(uuid) returns uuid language sql stable security definer
    set search_path = pg_catalog as $$ select case when factor then $1 end from public.session_fixture $$;
  revoke execute on function public.lts_session_is_active(uuid,uuid), public.lts_admin_verified_totp_factor(uuid) from public;
  do $$ declare t text; begin foreach t in array array['lts_account_access','lts_account_archives','lts_company_tariffs','lts_company_extra_rates','lts_shared_maps_customers','lts_shared_customers_manual'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); end loop; end $$;
  insert into lts_account_access values ('${ADMIN}','admin',true,null,'+390000000000');
  insert into lts_company_tariffs values ('${U(800)}','ALFA','NOLA',5000,1,now());
  insert into lts_company_extra_rates values ('adr',1000,1,now()),('chiaveIgnota',1,1,now());
  insert into lts_shared_maps_customers values ('${U(801)}','Cliente K1','C1','Via Uno','https://maps.app.goo.gl/Fixture1','NOTA-PRIVATA-SEDE'),('${U(802)}','Cliente K2','C2','Via Due','javascript:alert(1)','');
  insert into lts_shared_customers_manual values ('${U(803)}','cliente  k1','c1','Via Tre','');`;
const trip = (id, date, o = {}) => ({ id, date, client: 'Cliente ' + (o.k ?? 'A'), city: o.city ?? 'Napoli', secondClient: o.sc ?? '', secondCity: o.scity ?? '', container: 'MSCU1234567', note: 'NOTA-PRIVATA', phone: '+39333',
  services: o.s ?? [], fareCents: 'f' in o ? o.f : 3500, secondFareCents: o.f2 ?? null, sumPickupFares: o.sum ?? true, extraCents: o.x ?? {}, createdAt: o.ca ?? date + 'T08:00:00Z', updatedAt: date + 'T09:00:00Z' });
const day = n => new Date(Date.UTC(2026, 0, 1) + n * 864e5).toISOString().slice(0, 10);
const CAMPI = ['viaggi', 'autisti', 'autistiInattivi', 'viaggiInattivi', 'dal', 'al', 'giorniConDati', 'autistaGiorni', 'clienti', 'localita', 'importoRegistrato', 'importiMancanti', 'senzaImporto', 'mediaGiornoAutista', 'giorniObiettivo', 'giornateIncomplete', 'mesiObiettivo', 'autistaMesi', 'mesiIncompleti', 'perGiornoSettimana', 'minutiDedotti'];
const pick = o => Object.fromEntries(CAMPI.map(k => [k, o[k]]));

async function banco() {
  const db = new PGlite(), sql = t => db.exec(t), one = async (t, p) => Object.values((await db.query(t, p)).rows[0] ?? {})[0];
  await sql(SCAFFOLD); await sql(MIG);
  const slot = n => new Date(Date.UTC(2026, 0, 1) + n * 900000).toISOString();
  const run = async n => { await sql('begin isolation level repeatable read'); try { await sql('set local role sp69_worker'); const r = await one('select sp69.run_at($1)', [slot(n)]); await sql('commit'); return r; } catch (e) { await sql('rollback'); throw e; } };
  const come = async (claims, q, p) => { await sql('begin'); try { await sql('set local role authenticated'); await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify(claims)]); return (await db.query(q, p)).rows; } finally { await sql('rollback'); } };
  const snap = (v = null, after = null, c = { sub: ADMIN, aal: 'aal2', session_id: SESSION }) => come(c, 'select public.sp69_snapshot($1,$2) d', [v, after]).then(r => r[0].d);
  const memoria = async () => pick((await snap()).memory);
  const archivio = (id, trips, rev, upd = '2026-01-01T00:00:00Z') => db.query(`insert into lts_account_archives values ($1,$2,$3,$4) on conflict (user_id) do update set revision = excluded.revision, updated_at = excluded.updated_at, payload = excluded.payload`, [id, rev, upd, JSON.stringify({ schemaVersion: 1, profile: { firstName: 'Sintetico' }, customers: [], trips })]);
  const autista = (id, enabled = true) => db.query(`insert into lts_account_access values ($1,'driver',$2,null,'+39333') on conflict (user_id) do update set enabled = excluded.enabled`, [id, enabled]);
  return { db, sql, one, run, snap, memoria, archivio, autista, come };
}
/** Riferimento: memoria67 ricostruita da zero sugli stessi archivi (stessa semantica del client V6.7.1). */
const riferimento = (archives, off = new Set()) => { const m = createLogisticMemory(); for (const [id, { trips, rev }] of archives) m.ingest(id, { revision: rev, state: { trips } }, !off.has(id)); return pick(m.summary()); };

test('sp69: casi limite di parità con memoria67 (importi, sabato, seconda presa, null ≠ 0, validità, doppioni)', opz, async () => {
  const b = await banco(); try {
    await b.sql('update sp69.control set enabled = true');
    const sab = { sabatoTrasferta: 1500 }, A = [
      trip('a', '2026-03-07', { s: ['sabatoTrasferta'], x: sab, ca: '2026-03-07T07:00:00Z' }), trip('b', '2026-03-07', { s: ['sabatoTrasferta', 'adr', 'adr'], x: { ...sab, adr: 1000 }, ca: '2026-03-07T10:00:00Z' }),
      trip('c', '2026-03-09', { sc: 'Cliente B', scity: 'Caserta', f2: 2000 }), trip('d', '2026-03-10', { sc: 'Cliente B', scity: 'Caserta', f2: 2000, sum: false }),
      trip('e', '2026-03-11', { f: null }), trip('z', '2026-03-12', { f: 0 }), trip('z', '2026-03-13'), trip('', '2026-03-02'), trip('x', '2026-02-30'), trip('y', '2026-02-04', { f: -5 }),
      trip('w', '2026-02-04', { s: ['sconosciuto'] }), { id: 'v' }, trip('q', '2026-03-14', { s: ['sabatoTrasferta'], x: {}, ca: '' }), trip('r', '2026-03-14', { s: ['sabatoTrasferta'], x: sab }),
      trip('h', '2026-03-15', { f: 1.5 }), trip('i', '2026-03-16', { f: '100' }), trip(' j', '2026-03-17', { k: '  àlfa  srl ' })];
    await b.autista(U(1)); await b.archivio(U(1), A, 3); await b.autista(U(2), false); await b.archivio(U(2), [trip('a', '2026-03-07', { s: ['sabatoTrasferta'], x: sab })], 1);
    assert.equal(await b.run(0), 'ok');
    assert.deepEqual(await b.memoria(), riferimento(new Map([[U(1), { trips: A, rev: 3 }], [U(2), { trips: [trip('a', '2026-03-07', { s: ['sabatoTrasferta'], x: sab })], rev: 1 }]]), new Set([U(2)])));
    const tutto = JSON.stringify((await b.db.query("select (select json_agg(e) from sp69.events e) a, (select json_agg(i) from sp69.items i) b, (select json_agg(r) from sp69.archives r) c")).rows);
    assert.doesNotMatch(tutto, /MSCU1234567|NOTA-PRIVATA|\+39|T08:00|T09:00|javascript:/, 'nessun dato privato o temporale nella memoria derivata');
    const sedi = (await b.snap()).rows.filter(r => r.kind === 'site').map(r => r.data);
    assert.deepEqual(sedi.map(s => [s.fonte, s.mapsUrl, s.omonimo]), [['manual', '', true], ['maps', 'https://maps.app.goo.gl/Fixture1', true], ['maps', '', false]]);
  } finally { await b.db.close(); }
});

test('sp69: sicurezza — MFA/RLS/ruoli, ruolo tecnico senza scritture sulle sorgenti, job spento per default, stop e disinstallazione', opz, async () => {
  const b = await banco(); try {
    assert.equal(await b.run(0), 'disattivato');
    for (const r of ['sp69_runner', 'sp69_worker']) {
      await b.sql('set role ' + r);
      await assert.rejects(() => b.one('select payload from public.lts_account_archives'), { code: '42501' });
      await assert.rejects(() => b.sql('delete from public.lts_company_tariffs'), { code: '42501' });
      await assert.rejects(() => b.sql("update public.lts_account_archives set revision = 9"), { code: '42501' });
      await b.sql('reset role');
    }
    await b.sql('set role anon'); await assert.rejects(() => b.one('select public.sp69_snapshot()'), { code: '42501' }); await b.sql('reset role');
    for (const c of [{ sub: ADMIN, aal: 'aal1', session_id: SESSION }, { sub: U(1), aal: 'aal2', session_id: SESSION }, {}]) await assert.rejects(() => b.snap(null, null, c), { code: '42501' });
    await b.sql('update session_fixture set factor = false'); await assert.rejects(() => b.snap(), { code: '42501' });
    await b.sql('update session_fixture set factor = true, valid = false'); await assert.rejects(() => b.snap(), { code: '42501' });
    await b.sql('update session_fixture set valid = true');
    assert.deepEqual(await b.come({ sub: U(1), aal: 'aal2', session_id: SESSION }, 'select count(*)::int n from sp69.events'), [{ n: 0 }], 'RLS: nessuna riga per non admin');
    const s = await b.snap(); assert.deepEqual([s.enabled, s.rows, s.memory], [false, [], null]);
    assert.equal(await b.one("select count(*)::int from pg_proc where proname = 'schedule'"), 0, 'nessun Cron installato');
    await b.sql("insert into lts_account_access values ('"+U(1)+"','driver',true,null,null)"); await b.archivio(U(1), [trip('a', '2026-01-01')], 1);
    await b.sql('update sp69.control set enabled = true'); assert.equal(await b.run(0), 'ok');
    await b.sql(readFileSync(new URL('../supabase/operations/sp69-stop.sql', import.meta.url), 'utf8')); assert.equal(await b.run(1), 'disattivato');
    await b.sql('set role sp69_runner'); await assert.rejects(() => b.one('select sp69.run()'), { code: '42501' }); await b.sql('reset role');
    const prima = await b.one("select md5(string_agg(t::text, ',' order by t::text)) from (select * from lts_account_archives union all select user_id, null, null, to_jsonb(a) from lts_account_access a) t");
    await b.sql(readFileSync(new URL('../supabase/operations/sp69-uninstall.sql', import.meta.url), 'utf8'));
    assert.deepEqual([await b.one("select count(*)::int from pg_roles where rolname like 'sp69%'"), await b.one("select count(*)::int from pg_namespace where nspname = 'sp69'"), await b.one("select count(*)::int from pg_policies where policyname like 'sp69%'")], [0, 0, 0]);
    assert.equal(await b.one("select md5(string_agg(t::text, ',' order by t::text)) from (select * from lts_account_archives union all select user_id, null, null, to_jsonb(a) from lts_account_access a) t"), prima, 'sorgenti intatte dopo stop e disinstallazione');
  } finally { await b.db.close(); }
});

test('sp69: 25 autisti, 18.200 viaggi, 365 giorni a ciclo giornaliero — parità con memoria67, revoche, riduzioni, incoerenze, rollback', opz, async () => {
  const b = await banco(), t0 = Date.now(); try {
    await b.sql('update sp69.control set enabled = true');
    let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const arch = new Map(), next = new Map(), off = new Set([U(24)]);
    for (let d = 1; d <= 25; d++) {
      const trips = []; for (let i = 0; i < 728; i++) trips.push(trip('T' + i, day(-730 + Math.floor(i * 730 / 728)), { k: 'K' + rnd(60), city: 'C' + rnd(25), s: rnd(5) ? [] : ['adr'], x: { adr: 1000 }, f: rnd(40) ? 3000 + rnd(20) * 100 : null }));
      arch.set(U(d), { trips, rev: 1 }); next.set(U(d), 728); await b.autista(U(d), d !== 24); await b.archivio(U(d), trips, 1);
    }
    const ciclo = g => b.run(g * 96 + 4), scrivi = async (id, upd) => { const a = arch.get(id); await b.archivio(id, a.trips, a.rev, upd ?? day(Math.max(0, a.rev)) + 'T00:00:00Z'); };
    assert.equal(await ciclo(0), 'ok'); const boot = Date.now() - t0;
    assert.deepEqual(await b.memoria(), riferimento(arch, off)); assert.equal((await b.memoria()).viaggi, 18200);
    const gen0 = (await b.snap()).version; assert.equal(await ciclo(0), 'gia_eseguito');
    let cambi = 0, letture = 0;
    for (let g = 1; g <= 365; g++) {
      for (let d = 1; d <= 25; d++) {
        if (rnd(3) || !arch.has(U(d)) || (g === 150 && d === 5) || (g === 180 && d === 6)) continue;
        const id = U(d), a = arch.get(id), op = rnd(10);
        if (op < 7) a.trips.push(trip('T' + next.set(id, next.get(id) + 1).get(id), day(g), { k: 'K' + rnd(60), city: 'C' + rnd(25) }));
        else if (op < 9) { const i = rnd(a.trips.length); a.trips[i] = { ...a.trips[i], fareCents: 2500 + rnd(30) * 100 }; }
        else a.trips.splice(rnd(a.trips.length), 1);
        a.rev++; cambi++; await scrivi(id, day(g) + 'T00:0' + (a.rev % 10) + ':00Z');
      }
      // Anomalia: nessuna generazione mista; resta lo snapshot precedente, marcato obsoleto; poi correzione e nuovo ciclo nello stesso giorno.
      const anomalia = async (atteso, correggi) => {
        const s0 = await b.snap(), m0 = await b.memoria(); assert.equal(await ciclo(g), atteso);
        const s1 = await b.snap(); assert.deepEqual([s1.version, await b.memoria(), s1.anomaly, s1.lastOk], [s0.version, m0, atteso, s0.lastOk], 'giorno ' + g);
        assert.notEqual(s1.lastAttempt, s1.lastOk); await correggi?.(); assert.equal(await b.run(g * 96 + 5), 'ok'); assert.deepEqual(await b.memoria(), riferimento(arch, off));
      };
      if (g === 100) { const a = arch.get(U(3)); a.trips = a.trips.slice(0, 50); a.rev++; await scrivi(U(3), day(g) + 'T01:00:00Z'); await anomalia('RIDUZIONE_ANOMALA'); continue; }
      if (g === 150) { // stessa revisione con contenuto diverso
        const a = arch.get(U(5)), prima = structuredClone(a.trips); a.trips[0] = { ...a.trips[0], fareCents: 99999 };
        await b.db.query('update lts_account_archives set payload = $2 where user_id = $1', [U(5), JSON.stringify({ schemaVersion: 1, profile: {}, customers: [], trips: a.trips })]);
        a.trips = prima; a.rev++; await anomalia('REVISIONE_INCOERENTE', () => scrivi(U(5))); continue;
      }
      if (g === 180) { // archivio fuori contratto: mai trattato come vuoto
        await b.db.query("update lts_account_archives set payload = '{}'::jsonb, revision = revision + 1 where user_id = $1", [U(6)]);
        arch.get(U(6)).rev += 2; await anomalia('INCOMPLETO', () => scrivi(U(6))); continue;
      }
      if (g === 200) { await b.db.query('update lts_account_access set removed_at = now() where user_id = $1', [U(25)]); arch.delete(U(25)); }
      if (g === 250) { // limite superato: tutto annullato
        await b.archivio(U(7), Array.from({ length: 25001 }, (_, i) => trip('X' + i, day(g))), 9999);
        arch.get(U(7)).rev = 10000; await anomalia('LIMITE_PILOTA', () => scrivi(U(7))); continue;
      }
      if (g === 300) { await b.autista(U(23), false); off.add(U(23)); }
      assert.equal(await ciclo(g), 'ok', 'giorno ' + g);
      if (g % 73 === 0) assert.deepEqual(await b.memoria(), riferimento(arch, off), 'giorno ' + g);
    }
    letture = await b.one('select sum(archives_read)::int from sp69.runs');
    const m = await b.memoria(); assert.deepEqual(m, riferimento(arch, off)); assert.deepEqual([m.autisti, m.autistiInattivi], [22, 2]);
    assert.ok((await b.snap()).version > gen0);
    const byte = await b.one("select sum(pg_total_relation_size(x))::bigint from unnest(array['sp69.events'::regclass,'sp69.items'::regclass,'sp69.archives'::regclass,'sp69.runs'::regclass,'sp69.control'::regclass]) x");
    // Paginazione coerente: una nuova generazione invalida il cursore.
    const p1 = await b.snap(); assert.ok(p1.rows.length === 8 && p1.next); await b.db.query("update lts_company_tariffs set cents = 5100, revision = 2"); assert.equal(await ciclo(366), 'ok');
    await assert.rejects(() => b.snap(p1.version, p1.next), { code: 'PT409' });
    console.log(`sp69: bootstrap 18.200 in ${boot} ms; ${cambi} revisioni in 365 cicli; ${letture} letture archivio negli ultimi 30 giorni conservati in runs; spazio sp69 ${(Number(byte) / 1048576).toFixed(1)} MiB; totale ${Date.now() - t0} ms`);
    assert.ok(Number(byte) < 50e6);
  } finally { await b.db.close(); }
});

test('sp69: ciclo ogni 15 minuti per 24 ore senza cambiamenti — una sola lettura archivio, generazione ferma, nessun HTTP', opz, async () => {
  const b = await banco(); try {
    await b.sql('update sp69.control set enabled = true'); await b.autista(U(1)); await b.archivio(U(1), [trip('a', '2026-01-01')], 1);
    for (let n = 0; n < 96; n++) assert.equal(await b.run(n), 'ok');
    assert.deepEqual([await b.one('select sum(archives_read)::int from sp69.runs'), await b.one('select count(*)::int from sp69.runs'), (await b.snap()).version], [1, 96, 1]);
    assert.doesNotMatch(MIG, /net\.http|http_(get|post)|pg_net|service_role[^,;]*grant|cron\.schedule\s*\(/i);
  } finally { await b.db.close(); }
});

test('sp69 contratto centrale: client chiusi, due cicli, nuova apertura autorizzata vede tutti gli aggiornamenti; sessione revocata non ferma il job; rollback per flag conserva dati', opz, async () => {
  const b = await banco(); try {
    await b.sql('update sp69.control set enabled = true'); await b.autista(U(1)); await b.autista(U(2)); await b.autista(U(3));
    for (const i of [1, 2, 3]) await b.archivio(U(i), [trip('a', '2026-01-02'), trip('b', '2026-01-03', { f: 0 })], 1);
    assert.equal(await b.run(0), 'ok'); const g0 = (await b.snap()).version;
    await b.sql("update session_fixture set valid = false"); // nessuna sessione umana attiva: tutti i client chiusi o revocati
    await b.sql(`insert into lts_shared_maps_customers values ('${U(804)}','Cliente Nuovo','C9','Via Nove','https://maps.app.goo.gl/Nuovo',''); update lts_shared_maps_customers set address = 'Via Uno bis' where id = '${U(801)}'; delete from lts_shared_customers_manual where id = '${U(803)}'`);
    await b.sql("update lts_company_tariffs set cents = 5200, revision = 2; update lts_company_extra_rates set cents = 1100, revision = 2 where service_key = 'adr'");
    await b.autista(U(4)); await b.archivio(U(4), [trip('n', '2026-01-04')], 1);
    await b.archivio(U(1), [trip('a', '2026-01-02', { f: 4000 }), trip('b', '2026-01-03', { f: 0 }), trip('c', '2026-01-04', { f: null })], 2, '2026-01-04T00:00:00Z');
    await b.autista(U(2), false); await b.sql(`update lts_account_access set removed_at = now() where user_id = '${U(3)}'`);
    assert.equal(await b.run(1), 'ok'); assert.equal(await b.run(2), 'ok');
    await assert.rejects(() => b.snap(), { code: '42501' }, 'sessione revocata: lettura negata, job attivo');
    await b.sql("update session_fixture set valid = true");
    const righe = []; let s = await b.snap(), v = s.version; assert.ok(v > g0); const m = s.memory;
    for (;;) { righe.push(...s.rows); if (!s.next) break; s = await b.snap(v, s.next); }
    const per = k => righe.filter(r => r.kind === k).map(r => r.data);
    assert.deepEqual(per('site').map(x => [x.name, x.address]).sort(), [['Cliente K1', 'Via Uno bis'], ['Cliente K2', 'Via Due'], ['Cliente Nuovo', 'Via Nove']]);
    assert.deepEqual([per('tariff')[0].cents, per('extra').map(x => [x.serviceKey, x.cents])], [5200, [['adr', 1100]]]);
    assert.deepEqual(per('driver').map(x => [x.id, x.status]).sort(), [[U(1), 'active'], [U(2), 'disabled'], [U(4), 'active']]);
    assert.deepEqual([m.viaggi, m.autisti, m.autistiInattivi, m.importoRegistrato, m.importiMancanti, m.senzaImporto], [6, 2, 1, 4000 + 3500 + 3500, 1, 1]);
    assert.equal(JSON.stringify(righe).includes(U(3)), false, 'autista rimosso revocato');
    const dati = await b.one('select md5(string_agg(e::text, \',\' order by e::text)) from sp69.events e');
    await b.sql('update sp69.control set enabled = false'); assert.deepEqual([(await b.snap()).rows, await b.run(3)], [[], 'disattivato']);
    assert.equal(await b.one('select md5(string_agg(e::text, \',\' order by e::text)) from sp69.events e'), dati, 'rollback per flag: dati e revisioni conservati');
    await b.sql('update sp69.control set enabled = true'); assert.equal((await b.snap()).version, v, 'riattivazione: stessa generazione');
  } finally { await b.db.close(); }
});

test('sp69 Safety Fix: autisti senza archivio inclusi; archivio incompleto = snapshot precedente obsoleto con revoche applicate; catalogo 530 sedi senza troncatura, paginazione coerente', opz, async () => {
  const b = await banco(); try {
    await b.sql('update sp69.control set enabled = true');
    for (const i of [1, 2, 3]) { await b.autista(U(i)); await b.archivio(U(i), [trip('a', '2026-01-02'), trip('b', '2026-01-03')], 1); }
    await b.autista(U(4)); await b.autista(U(5), false); // autorizzati senza archivio
    const sedi = []; for (let i = 0; i < 520; i++) sedi.push(`('${U(10000 + i)}','Cliente ${i}','Città ${i % 40}','Via ${i}','https://maps.app.goo.gl/S${i}','')`);
    await b.sql('insert into lts_shared_maps_customers values ' + sedi.join(','));
    assert.equal(await b.run(0), 'ok');
    const leggi = async () => { const righe = []; let s = await b.snap(); const v = s.version; for (;;) { righe.push(...s.rows); if (!s.next) break; s = await b.snap(v, s.next); } return { righe, v, s }; };
    let { righe, v } = await leggi(); const per = k => righe.filter(r => r.kind === k);
    assert.deepEqual([per('site').length, new Set(righe.map(r => r.key)).size, righe.length], [523, righe.length, 523 + 1 + 1 + 5]);
    assert.deepEqual(per('driver').map(r => [r.data.id, r.data.status, r.data.archivio]).sort(), [[U(1), 'active', true], [U(2), 'active', true], [U(3), 'active', true], [U(4), 'active', false], [U(5), 'disabled', false]]);
    // Paginazione: un cambio di generazione a metà lettura invalida il cursore; nessuna pagina mista.
    const p1 = await b.snap(); await b.sql(`update lts_shared_maps_customers set address = 'Via cambiata' where id = '${U(10003)}'`); assert.equal(await b.run(1), 'ok');
    await assert.rejects(() => b.snap(p1.version, p1.next), { code: 'PT409' });
    const m0 = (await b.snap()).memory, g0 = (await leggi()).v;
    // Ciclo con: archivio incompleto (U1), nuovo viaggio valido (U2), autista rimosso (U3), nuova sede.
    await b.sql(`update lts_account_archives set payload = '{"trips":"rotto"}'::jsonb, revision = 2 where user_id = '${U(1)}'`);
    await b.archivio(U(2), [trip('a', '2026-01-02'), trip('b', '2026-01-03'), trip('c', '2026-01-04')], 2, '2026-01-04T00:00:00Z');
    await b.sql(`update lts_account_access set removed_at = now() where user_id = '${U(3)}'; insert into lts_shared_customers_manual values ('${U(20000)}','Nuovo','X','','')`);
    assert.equal(await b.run(2), 'INCOMPLETO');
    ({ righe, v } = await leggi()); const s = await b.snap();
    assert.ok(v > g0, 'revoca pubblicata'); assert.deepEqual([s.anomaly, s.lastOk === s.lastAttempt], ['INCOMPLETO', false], 'snapshot marcato obsoleto');
    assert.equal(JSON.stringify(righe).includes(U(3)), false, 'revoca applicata'); assert.equal(righe.some(r => r.data.name === 'Nuovo'), false, 'nessuna parte del nuovo ciclo');
    assert.deepEqual([s.memory.viaggi, s.memory.autisti], [m0.viaggi - 2, 2], 'storico U1/U2 precedente intatto, solo U3 revocato');
    assert.equal(await b.run(3), 'INCOMPLETO', 'resta obsoleto finché l’archivio non è coerente');
    await b.archivio(U(1), [trip('a', '2026-01-02')], 3, '2026-01-05T00:00:00Z'); assert.equal(await b.run(4), 'ok');
    const f = await b.snap(); assert.deepEqual([f.anomaly, f.lastOk === f.lastAttempt, f.memory.viaggi], [null, true, 1 + 3]);
    assert.ok((await leggi()).righe.some(r => r.data.name === 'Nuovo'));
    // Oltre il limite pilota del catalogo: errore esplicito, mai troncatura silenziosa.
    const tante = []; for (let i = 0; i < 3500; i++) tante.push(`('${U(30000 + i)}','Extra ${i}','C','','','')`); await b.sql('insert into lts_shared_maps_customers values ' + tante.join(','));
    const g1 = (await b.snap()).version; assert.equal(await b.run(5), 'LIMITE_PILOTA'); assert.equal((await b.snap()).version, g1);
  } finally { await b.db.close(); }
});

test('sp69 Final Safety Fix: snapshot iniziale generazione 0/OFF senza errore; roster completo con nomi; scomparsa autorevole dell’archivio e revoca; nessun grant esteso', opz, async () => {
  const b = await banco(); try {
    const { readCloud } = await import('../cloud51.mjs'), lettore = { cloudPage: (v, after) => b.snap(v ?? null, after ?? null) };
    let s = await b.snap(); assert.deepEqual([s.version, s.enabled, s.rows, s.memory, s.lastOk], [0, false, [], null, null], 'OFF: generazione 0');
    assert.deepEqual(await readCloud(lettore), { info: { enabled: false, lastOk: null, lastAttempt: null, anomaly: null } }, 'nessun errore con job spento');
    await b.sql('update sp69.control set enabled = true'); assert.equal((await b.snap()).version, 0); assert.equal((await readCloud(lettore)).version, undefined, 'acceso ma mai eseguito: nessuno snapshot, nessun errore');
    await b.autista(U(1)); await b.archivio(U(1), [trip('a', '2026-01-02'), trip('b', '2026-01-03')], 1);
    await b.autista(U(2)); await b.archivio(U(2), [trip('c', '2026-01-02')], 1); await b.db.query(`update lts_account_archives set payload = jsonb_set(payload, '{profile}', '{"firstName":"Anna","lastName":"Rossi"}') where user_id = $1`, [U(2)]);
    await b.autista(U(3)); await b.autista(U(4), false);
    assert.equal(await b.run(0), 'ok'); const g1 = (await b.snap()).version; assert.ok(g1 > 0);
    const roster = async () => (await readCloud(lettore)).buckets.driver.map(d => [d.id, d.name, d.status, d.archivio]).sort();
    assert.deepEqual(await roster(), [[U(1), 'Sintetico', 'active', true], [U(2), 'Anna Rossi', 'active', true], [U(3), 'Autista senza nome', 'active', false], [U(4), 'Autista senza nome', 'disabled', false]]);
    // Scomparsa autorevole dell'archivio di U2 (ancora autorizzato): storico derivato rimosso, roster invariato con archivio = false, nuova generazione.
    await b.sql(`delete from lts_account_archives where user_id = '${U(2)}'`); assert.equal(await b.run(1), 'ok'); const g2 = (await b.snap()).version; assert.ok(g2 > g1);
    assert.equal(await b.one(`select count(*)::int from sp69.events where driver_id = '${U(2)}'`), 0); assert.equal(await b.one(`select count(*)::int from sp69.archives where driver_id = '${U(2)}'`), 0);
    assert.deepEqual((await roster()).find(r => r[0] === U(2)), [U(2), 'Anna Rossi', 'active', false]);
    assert.deepEqual(await b.memoria(), riferimento(new Map([[U(1), { trips: [trip('a', '2026-01-02'), trip('b', '2026-01-03')], rev: 1 }]])));
    // Ricomparsa: riletto normalmente.
    await b.archivio(U(2), [trip('d', '2026-01-05')], 2, '2026-01-05T00:00:00Z'); assert.equal(await b.run(2), 'ok'); assert.equal((await b.memoria()).viaggi, 3);
    // Revoca: autista rimosso esce da roster ed eventi nello stesso ciclo.
    await b.sql(`update lts_account_access set removed_at = now() where user_id = '${U(1)}'`); assert.equal(await b.run(3), 'ok');
    assert.equal((await roster()).some(r => r[0] === U(1)), false); assert.equal((await b.memoria()).viaggi, 1);
    // Nessuna estensione dei permessi sulle tabelle sorgente: solo le colonne dichiarate, nessun privilegio di scrittura.
    const priv = (await b.db.query(`select table_name || ':' || column_name || ':' || privilege_type p from information_schema.column_privileges where grantee in ('sp69_projection','sp69_guard','sp69_worker','sp69_runner','authenticated','anon') and table_schema = 'public' order by 1`)).rows.map(r => r.p);
    assert.deepEqual([...new Set(priv)], ['lts_account_access:enabled:SELECT', 'lts_account_access:removed_at:SELECT', 'lts_account_access:role:SELECT', 'lts_account_access:user_id:SELECT', 'lts_account_archives:payload:SELECT', 'lts_account_archives:revision:SELECT', 'lts_account_archives:updated_at:SELECT', 'lts_account_archives:user_id:SELECT',
      'lts_company_extra_rates:cents:SELECT', 'lts_company_extra_rates:revision:SELECT', 'lts_company_extra_rates:service_key:SELECT', 'lts_company_extra_rates:updated_at:SELECT', 'lts_company_tariffs:cents:SELECT', 'lts_company_tariffs:city:SELECT', 'lts_company_tariffs:client:SELECT', 'lts_company_tariffs:id:SELECT', 'lts_company_tariffs:revision:SELECT', 'lts_company_tariffs:updated_at:SELECT',
      'lts_shared_customers_manual:address:SELECT', 'lts_shared_customers_manual:city:SELECT', 'lts_shared_customers_manual:id:SELECT', 'lts_shared_customers_manual:name:SELECT', 'lts_shared_maps_customers:address:SELECT', 'lts_shared_maps_customers:city:SELECT', 'lts_shared_maps_customers:id:SELECT', 'lts_shared_maps_customers:maps_url:SELECT', 'lts_shared_maps_customers:name:SELECT']);
    assert.equal(await b.one(`select count(*)::int from information_schema.table_privileges where grantee like 'sp69%' and table_schema = 'public'`), 0, 'nessun privilegio di tabella intera');
  } finally { await b.db.close(); }
});

test('sp69 volume H24: 30 autisti, 90 viaggi/giorno (32.850 di storico), 7 giorni a 15 minuti con correzioni, cancellazioni, interruzioni e revoche', opz, async () => {
  const b = await banco(), t0 = Date.now(); try {
    await b.sql('update sp69.control set enabled = true');
    const arch = new Map(), off = new Set(); let seq = 0;
    const T = (d, g) => trip('V' + ++seq, day(g), { k: 'K' + (seq % 70), city: 'C' + (seq % 30), f: seq % 37 ? 3000 + (seq % 15) * 100 : null });
    for (let d = 1; d <= 30; d++) { const trips = []; for (let g = -365; g < 0; g++) for (let k = 0; k < 3; k++) trips.push(T(d, g)); arch.set(U(d), { trips, rev: 1 }); await b.autista(U(d)); await b.archivio(U(d), trips, 1); }
    assert.equal(await b.run(0), 'ok'); assert.equal((await b.memoria()).viaggi, 32850); const boot = Date.now() - t0;
    let crash = 0, letture = 0;
    for (let n = 1; n < 7 * 96; n++) {
      const g = Math.floor(n / 96), d = 1 + (n % 30), id = U(d), a = arch.get(id);
      if (a && n % 96 < 90) {
        if (n % 10 === 0) { const i = a.trips.length - 1 - (n % 5); a.trips[i] = { ...a.trips[i], fareCents: 4100 }; } else if (n % 50 === 0) a.trips.splice(n % a.trips.length, 1); else a.trips.push(T(d, g));
        a.rev++; await b.archivio(id, a.trips, a.rev, new Date(Date.UTC(2026, 0, 1) + n * 900000).toISOString());
      }
      if (n === 3 * 96) { await b.sql(`update lts_account_access set removed_at = now() where user_id = '${U(30)}'`); arch.delete(U(30)); }
      if (n === 5 * 96) { await b.autista(U(29), false); off.add(U(29)); }
      if (n % 17 === 0) { // interruzione: ciclo eseguito e poi annullato (crash prima del commit) → nessuna traccia
        const v0 = (await b.snap()).version; await b.sql('begin isolation level repeatable read; set local role sp69_worker');
        await b.one('select sp69.run_at($1)', [new Date(Date.UTC(2026, 0, 1) + n * 900000).toISOString()]); await b.sql('rollback'); crash++;
        assert.equal((await b.snap()).version, v0);
      }
      assert.equal(await b.run(n), 'ok', 'ciclo ' + n);
      if (n % 96 === 95) assert.deepEqual(await b.memoria(), riferimento(arch, off), 'giorno ' + g);
    }
    letture = await b.one('select sum(archives_read)::int from sp69.runs');
    const m = await b.memoria(); assert.deepEqual([m.autisti, m.autistiInattivi], [28, 1]);
    console.log(`sp69 volume: bootstrap 32.850 viaggi in ${boot} ms; 672 cicli, ${crash} interruzioni, ${letture} letture archivio; ${m.viaggi} viaggi finali; totale ${Date.now() - t0} ms`);
  } finally { await b.db.close(); }
});
