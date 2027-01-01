import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
/** V7.1 Direct Sync: migrazioni sp69 + sp71 su PostgreSQL 17 (PGlite), colonne reali delle 6 tabelle sorgente, dati SOLO sintetici. Nessuna rete, nessun Cron.
 *  Uso: npm install --prefix DIR --no-save @electric-sql/pglite@0.3.14; NODE_PATH=DIR/node_modules node --test tests/sp71-postgres.test.mjs */
let PGlite = null; try { ({ PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')); } catch {}
const opz = PGlite ? { timeout: 600000 } : { skip: 'PGlite assente: non eseguito (vedi istruzioni nel file)' };
const U = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), S = i => '00000000-0000-4000-9000-' + String(i).padStart(12, '0');
const [PIAN, PIAZ, ADMIN, NOMFA, DRV] = [U(1), U(2), U(3), U(4), U(10)];
const file = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const MIG69 = file('supabase/migrations/20261223090000_sp69_continuous_sync.sql'), MIG71 = file('supabase/migrations/20261224090000_sp71_direct_sync.sql');
// Colonne effettive delle 6 tabelle (catalogo verificato in sola lettura), incluse quelle private che non devono mai uscire.
const SCAFFOLD = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users(id uuid primary key, deleted_at timestamptz, banned_until timestamptz, is_anonymous boolean not null default false);
  create table auth.sessions(id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade, aal text, created_at timestamptz not null, not_after timestamptz);
  create table auth.mfa_factors(id uuid primary key, user_id uuid not null references auth.users(id) on delete cascade, factor_type text not null, status text not null, created_at timestamptz default now());
  create table lts_account_access(user_id uuid primary key references auth.users(id), phone_e164 text unique, role text check (role in ('admin','driver')), enabled boolean not null default true,
    phone_verified_at timestamptz, created_at timestamptz not null default now(), removed_at timestamptz, sessions_revoked_before timestamptz);
  create table lts_account_archives(user_id uuid primary key references auth.users(id), revision bigint not null default 0, payload jsonb, last_request_id text, updated_at timestamptz not null default now());
  create table lts_company_tariffs(id uuid primary key, client text, city text, cents int, updated_by uuid, created_at timestamptz default now(), updated_at timestamptz default now(), revision bigint default 1);
  create table lts_company_extra_rates(service_key text primary key, cents int, revision bigint default 1, updated_at timestamptz default now(), updated_by uuid);
  create table lts_shared_maps_customers(id uuid primary key, identity_key text, name text not null, city text, address text, maps_url text, created_by uuid, created_at timestamptz default now(), notes text default '', site_key text);
  create table lts_shared_customers_manual(id uuid primary key, name text not null, city text not null, address text not null default '', notes text not null default '', created_by uuid, created_at timestamptz default now(), updated_at timestamptz default now());
  create table lts_revoked_sessions(session_id uuid primary key, user_id uuid, revoked_at timestamptz default now());
  create function public.lts_admin_verified_totp_factor(p_user_id uuid) returns uuid language sql stable security definer set search_path = '' as $$
    select f.id from auth.mfa_factors f join public.lts_account_access a on a.user_id = f.user_id
    where a.user_id = p_user_id and a.role = 'admin' and a.enabled and f.factor_type = 'totp' and f.status = 'verified' order by f.created_at limit 1 $$;
  create function public.lts_session_is_active(p_user_id uuid, p_session_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
    select exists(select 1 from auth.sessions s join public.lts_account_access a on a.user_id = s.user_id where s.id = p_session_id and s.user_id = p_user_id
      and a.enabled and a.removed_at is null and (a.sessions_revoked_before is null or s.created_at > a.sessions_revoked_before)
      and not exists (select 1 from public.lts_revoked_sessions r where r.session_id = s.id)) $$;
  revoke execute on function public.lts_session_is_active(uuid,uuid), public.lts_admin_verified_totp_factor(uuid) from public;
  do $$ declare t text; begin foreach t in array array['lts_account_access','lts_account_archives','lts_company_tariffs','lts_company_extra_rates','lts_shared_maps_customers','lts_shared_customers_manual'] loop
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); end loop; end $$;
  insert into auth.users(id) values ('${PIAN}'),('${PIAZ}'),('${ADMIN}'),('${NOMFA}'),('${DRV}');
  insert into auth.mfa_factors values ('${U(101)}','${PIAN}','totp','verified'),('${U(102)}','${PIAZ}','totp','verified'),('${U(103)}','${ADMIN}','totp','verified'),('${U(104)}','${NOMFA}','totp','unverified');
  insert into lts_account_access(user_id, phone_e164, role) values ('${ADMIN}','+390000000001','admin'),('${DRV}','+390000000002','driver');
  insert into lts_company_tariffs(id, client, city, cents, updated_by) values ('${U(800)}','ALFA','NOLA',5000,'${ADMIN}');
  insert into lts_company_extra_rates(service_key, cents) values ('adr',1000);
  insert into lts_shared_maps_customers(id, identity_key, name, city, address, maps_url, notes, site_key) values ('${U(801)}','IDK-PRIVATA','Cliente K1','C1','Via Uno','https://maps.app.goo.gl/Fixture1','NOTA-PRIVATA-SEDE','SITE-KEY-PRIVATA');
  insert into lts_shared_customers_manual(id, name, city, address, notes) values ('${U(803)}','Cliente K2','C2','Via Tre','NOTA-MANUALE');
  insert into lts_account_archives(user_id, revision, payload, last_request_id) values ('${DRV}', 1, '{"schemaVersion":1,"profile":{"firstName":"Mario","lastName":"Prova"},"customers":[],"trips":[
    {"id":"t1","date":"2026-01-02","client":"Cliente K1","city":"C1","container":"MSCU1234565","note":"NOTA-VIAGGIO","fareCents":3500,"services":[]}]}', 'REQ-PRIVATA');`;

async function banco(conV71 = true) {
  const db = new PGlite(), sql = t => db.exec(t), one = async (t, p) => Object.values((await db.query(t, p)).rows[0] ?? {})[0];
  await sql(SCAFFOLD); await sql(MIG69); if (conV71) await sql(MIG71);
  const sessione = (id, uid, o = {}) => db.query('insert into auth.sessions values ($1,$2,$3,$4,$5)', [id, uid, o.aal ?? 'aal2', o.at ?? new Date().toISOString(), o.fino ?? null]);
  const tx = async (ruolo, claims, q, p) => { await sql('begin'); try { await sql('set local role ' + ruolo); if (claims !== undefined) await db.query("select set_config('request.jwt.claims',$1,true)", [typeof claims === 'string' ? claims : JSON.stringify(claims)]); return (await db.query(q, p)).rows; } finally { await sql('rollback'); } };
  const cl = (sub, session_id, o = {}) => ({ role: 'authenticated', sub, session_id, aal: 'aal2', ...o });
  const snap = (c, v = null, after = null) => tx('authenticated', c, 'select public.sp71_snapshot($1,$2) d', [v, after]).then(r => r[0].d);
  const manuale = async () => { await sql('begin isolation level repeatable read'); try { await sql('set local role sp71_operatore'); const r = await one('select sp71.aggiorna()'); await sql('commit'); return r; } catch (e) { await sql('rollback'); throw e; } };
  return { db, sql, one, sessione, tx, cl, snap, manuale };
}
const NEGATO = { code: '42501' };

test('sp71: accesso indipendente dal ruolo LTS Admin — MFA, sessione aal2, permessi per ambito, revoche, nessun accesso diretto', opz, async () => {
  const b = await banco(); try {
    // Aggiornamento manuale controllato e H24: spenti per default.
    assert.equal(await b.manuale(), 'manuale_spento');
    await b.sql('update sp71.controllo set manuale = true'); assert.equal(await b.manuale(), 'disattivato', 'pubblicazione sp69 spenta');
    await b.sql('update sp69.control set enabled = true'); assert.equal(await b.manuale(), 'ok'); assert.equal(await b.manuale(), 'gia_eseguito', 'massimo un ciclo per slot');
    await b.sql('begin isolation level repeatable read'); await b.sql('set local role sp69_runner'); assert.equal(await b.one('select sp69.run()'), 'h24_spento'); await b.sql('rollback');
    for (const r of ['authenticated', 'anon']) for (const q of ['select sp71.aggiorna()', "select sp71.concedi('" + PIAN + "','pianificatore',array['clienti'])", "select sp71.revoca('" + PIAN + "')", 'select sp71.ambiti()', 'select * from sp71.accessi', 'select sp69.run()'])
      await assert.rejects(() => b.tx(r, b.cl(PIAN, S(1)), q), NEGATO, r + ': ' + q);

    await b.sessione(S(1), PIAN); await b.sessione(S(2), PIAN); await b.sessione(S(3), ADMIN); await b.sessione(S(4), NOMFA); await b.sessione(S(5), PIAZ);
    await b.sql(`select sp71.concedi('${PIAN}','pianificatore',array['clienti','autisti','tariffe','storico']); select sp71.concedi('${NOMFA}','pianificatore',array['clienti']); select sp71.concedi('${PIAZ}','piazzale',array['clienti'])`);
    await assert.rejects(() => b.sql(`select sp71.concedi('${PIAZ}','piazzale',array['clienti','tariffe'])`), { code: '23514' }, 'piazzale: solo clienti');
    await assert.rejects(() => b.sql(`select sp71.concedi('${PIAN}','pianificatore',array['archivi'])`), { code: '23514' });
    const p = await b.snap(b.cl(PIAN, S(1)));
    assert.deepEqual([p.enabled, p.scopes, [...new Set(p.rows.map(r => r.kind))].sort(), p.memory.viaggi], [true, ['clienti', 'autisti', 'tariffe', 'storico'], ['driver', 'extra', 'site', 'tariff'], 1]);
    const y = await b.snap(b.cl(PIAZ, S(5))); assert.deepEqual([[...new Set(y.rows.map(r => r.kind))], y.memory], [['site'], null], 'piazzale: niente autisti, tariffe, storico');
    assert.doesNotMatch(JSON.stringify([p, y]), /MSCU|NOTA-|\+39|IDK-|SITE-KEY|REQ-PRIVATA|updated_by|created_by/, 'minimizzazione');

    // LTS Admin con TOTP e sessione aal2 ma senza permesso Smart Planning: negato su sp71. Il pianificatore non ha il lettore V6.9 né le sorgenti.
    await assert.rejects(() => b.snap(b.cl(ADMIN, S(3))), NEGATO);
    for (const q of ['select public.sp69_snapshot()', 'select payload from public.lts_account_archives', 'select * from public.lts_company_tariffs'])
      await assert.rejects(() => b.tx('authenticated', b.cl(PIAN, S(1)), q), NEGATO, q);
    for (const t of ['items', 'events', 'archives', 'control']) assert.equal((await b.tx('authenticated', b.cl(PIAN, S(1)), 'select count(*)::int n from sp69.' + t))[0].n, 0, 'RLS V6.9: nessuna riga sp69 senza ruolo LTS');
    await assert.rejects(() => b.tx('anon', {}, 'select public.sp71_snapshot()'), NEGATO);

    // Attestazioni non valide o sessione non conforme.
    await b.sessione(S(6), PIAN, { aal: 'aal1' }); await b.sessione(S(7), PIAN, { fino: '2020-01-01T00:00:00Z' });
    for (const [c, why] of [[b.cl(PIAN, S(1), { aal: 'aal1' }), 'aal1'], [b.cl(PIAN, S(3)), 'sessione di un altro'], [b.cl(PIAN, S(9)), 'sessione inesistente'], [b.cl(PIAN, S(6)), 'sessione aal1'],
      [b.cl(PIAN, S(7)), 'sessione scaduta'], [b.cl(PIAN, S(1), { is_anonymous: true }), 'anonimo'], [b.cl(PIAN, S(1), { role: 'anon' }), 'ruolo'], [{}, 'vuoto'], ['{rotto', 'malformato'],
      [b.cl('x', S(1)), 'sub'], [b.cl(NOMFA, S(4)), 'TOTP non verificato']]) await assert.rejects(() => b.snap(c), NEGATO, why);
    await b.sql(`update auth.users set banned_until = now() + interval '1 day' where id = '${PIAN}'`); await assert.rejects(() => b.snap(b.cl(PIAN, S(1))), NEGATO, 'utente sospeso');
    await b.sql(`update auth.users set banned_until = null where id = '${PIAN}'; update sp71.accessi set scade_il = now() - interval '1 minute' where user_id = '${PIAN}'`); await assert.rejects(() => b.snap(b.cl(PIAN, S(1))), NEGATO, 'permesso scaduto');
    await b.sql(`update sp71.accessi set scade_il = null where user_id = '${PIAN}'`);

    // Revoche: singola sessione, tutte le sessioni, permesso; uscita (sessione Auth eliminata).
    await b.sql(`select sp71.revoca_sessione('${PIAN}','${S(1)}')`); await assert.rejects(() => b.snap(b.cl(PIAN, S(1))), NEGATO); assert.equal((await b.snap(b.cl(PIAN, S(2)))).enabled, true);
    await b.sql(`select sp71.revoca_sessioni('${PIAN}')`); await assert.rejects(() => b.snap(b.cl(PIAN, S(2))), NEGATO);
    await new Promise(r => setTimeout(r, 5)); await b.sessione(S(11), PIAN); assert.equal((await b.snap(b.cl(PIAN, S(11)))).enabled, true, 'nuovo accesso dopo la revoca delle sessioni');
    await b.sql(`select sp71.revoca('${PIAN}')`); await assert.rejects(() => b.snap(b.cl(PIAN, S(11))), NEGATO);
    await new Promise(r => setTimeout(r, 5)); await b.sessione(S(12), PIAN); await assert.rejects(() => b.snap(b.cl(PIAN, S(12))), NEGATO, 'permesso revocato');
    await b.sql(`select sp71.concedi('${PIAN}','pianificatore',array['clienti'])`); await assert.rejects(() => b.snap(b.cl(PIAN, S(11))), NEGATO, 'sessioni anteriori alla revoca restano negate');
    assert.deepEqual((await b.snap(b.cl(PIAN, S(12)))).scopes, ['clienti'], 'riconcessione con ambiti ridotti');
    await b.sql(`delete from auth.sessions where id = '${S(12)}'`); await assert.rejects(() => b.snap(b.cl(PIAN, S(12))), NEGATO, 'uscita');
    assert.deepEqual((await b.db.query('select azione from sp71.eventi order by id')).rows.map(r => r.azione), ['concedi', 'concedi', 'concedi', 'revoca_sessione', 'revoca_sessioni', 'revoca', 'concedi']);
    // Lo stato Registro (accesso, sessioni revocate) non è mai stato scritto.
    assert.deepEqual([await b.one('select count(*)::int from lts_revoked_sessions'), await b.one('select count(*)::int from lts_account_access where sessions_revoked_before is not null')], [0, 0]);
  } finally { await b.db.close(); }
});

test('sp71: paginazione per ambito, generazione coerente, arresto e rollback allo stato V6.9 senza perdite', opz, async () => {
  const b = await banco(); try {
    const v = [];
    for (let i = 0; i < 20; i++) v.push(`('${U(900 + i)}','Cliente P${String(i).padStart(2, '0')}','C${i}','Via ${i}','')`);
    await b.sql(`insert into lts_shared_customers_manual(id, name, city, address, notes) values ${v.join(',')}; update sp69.control set enabled = true; update sp71.controllo set manuale = true`);
    assert.equal(await b.manuale(), 'ok'); await b.sessione(S(1), PIAZ); await b.sql(`select sp71.concedi('${PIAZ}','piazzale',array['clienti'])`);
    const c = b.cl(PIAZ, S(1)), prima = await b.snap(c), righe = [...prima.rows]; let pag = prima;
    while (pag.next) { pag = await b.snap(c, prima.version, pag.next); assert.ok(pag.rows.length <= 8); righe.push(...pag.rows); }
    assert.equal(righe.length, 22); assert.ok(righe.every(r => r.kind === 'site'));
    assert.equal((await b.snap(c, prima.version)).unchanged, true);
    await b.sql("update sp69.control set generation = generation + 1"); await assert.rejects(() => b.snap(c, prima.version, prima.next), { code: 'PT409' });
    await assert.rejects(() => b.snap(c, null, prima.next), { code: '22023' });

    const stato = () => b.one("select md5((select json_agg(i order by key)::text from sp69.items i) || (select json_agg(e order by driver_id, trip_id)::text from sp69.events e) || (select row_to_json(x)::text from sp69.control x))");
    const sorgenti = () => b.one("select md5((select json_agg(a order by user_id)::text from lts_account_archives a) || (select json_agg(a order by user_id)::text from lts_account_access a))");
    const [s0, f0] = [await stato(), await sorgenti()];
    await b.sql(file('supabase/operations/sp71-stop.sql'));
    await assert.rejects(() => b.snap(c), NEGATO); assert.equal(await b.manuale(), 'manuale_spento');
    await b.sql(file('supabase/operations/sp71-uninstall.sql'));
    assert.deepEqual([await stato(), await sorgenti()], [s0, f0], 'proiezioni, generazione e sorgenti conservate');
    assert.deepEqual([await b.one("select count(*)::int from pg_namespace where nspname = 'sp71'"), await b.one("select count(*)::int from pg_roles where rolname like 'sp71%'"), await b.one("select count(*)::int from pg_proc where proname = 'sp71_snapshot'")], [0, 0, 0]);
    await b.sessione(S(3), ADMIN);
    const a = await b.tx('authenticated', b.cl(ADMIN, S(3)), 'select public.sp69_snapshot() d'); assert.equal(a[0].d.enabled, true, 'lettore V6.9 ripristinato');
    await b.sql('begin isolation level repeatable read'); await b.sql('set local role sp69_runner'); assert.notEqual(await b.one('select sp69.run()'), 'h24_spento'); await b.sql('rollback');
  } finally { await b.db.close(); }
});

test('sp71: continuità V6.9 — installazione additiva, lettore sp69_snapshot identico prima, durante e dopo il rollback', opz, async () => {
  const b = await banco(false); try {
    await b.sql("update sp69.control set enabled = true"); await b.sessione(S(3), ADMIN);
    const run = async () => { await b.sql('begin isolation level repeatable read'); try { await b.sql('set local role sp69_runner'); return await b.one('select sp69.run()'); } finally { await b.sql('commit'); } };
    const v69 = async () => { const c = b.cl(ADMIN, S(3)), p = (await b.tx('authenticated', c, 'select public.sp69_snapshot() d'))[0].d, rows = [...p.rows]; let q = p;
      while (q.next) { q = (await b.tx('authenticated', c, 'select public.sp69_snapshot($1,$2) d', [p.version, q.next]))[0].d; rows.push(...q.rows); }
      const n = t => b.tx('authenticated', c, 'select count(*)::int n from sp69.' + t).then(r => r[0].n);
      return JSON.stringify({ version: p.version, enabled: p.enabled, rows, memory: p.memory, tabelle: [await n('items'), await n('events'), await n('archives'), await n('control')] }); };
    assert.equal(await run(), 'ok'); const prima = await v69(); assert.match(prima, /Cliente K1/);
    const grant = "select md5(string_agg(grantee || privilege_type || table_name, ',' order by grantee, table_name, privilege_type)) from information_schema.role_table_grants where table_schema = 'sp69'";
    const pol = "select md5(string_agg(policyname || tablename || array_to_string(roles, '+') || coalesce(qual, ''), ',' order by tablename, policyname)) from pg_policies where schemaname = 'sp69' and policyname like 'read_%'";
    const fn = "select md5(string_agg(p.proname || coalesce(array_to_string(p.proacl, '+'), ''), ',' order by p.proname)) from pg_proc p where p.proname in ('sp69_snapshot', 'can_read', 'memoria')";
    const acl = async () => [await b.one(grant.replace("table_schema = 'sp69'", "table_schema = 'sp69' and grantee in ('authenticated','anon')")), await b.one(pol), await b.one(fn)];
    const acl0 = await acl();
    await b.sql(MIG71);
    assert.equal(await v69(), prima, 'V6.9 identico con sp71 installato (Direct Sync OFF)'); assert.deepEqual((await acl()).slice(0, 2), acl0.slice(0, 2), 'policy e grant V6.9 invariati');
    assert.equal(await run(), 'h24_spento', 'H24 subordinato a sp71.controllo (spento)');
    await assert.rejects(() => b.snap(b.cl(ADMIN, S(3))), NEGATO, 'sp71 senza permesso: negato');
    await b.sql(`select sp71.concedi('${ADMIN}','pianificatore',array['clienti'])`); const d = await b.snap(b.cl(ADMIN, S(3)));
    assert.deepEqual([d.version, [...new Set(d.rows.map(x => x.kind))]], [JSON.parse(prima).version, ['site']], 'Direct Sync attivo: stessa generazione, solo ambiti concessi');
    assert.equal(await v69(), prima, 'V6.9 identico anche con Direct Sync attivo');
    await b.sql(file('supabase/operations/sp71-stop.sql')); await b.sql(file('supabase/operations/sp71-uninstall.sql'));
    assert.equal(await v69(), prima, 'V6.9 identico dopo il rollback'); assert.deepEqual(await acl(), acl0, 'ACL V6.9 identiche dopo il rollback');
    assert.equal(await b.one("select count(*)::int from pg_policies where schemaname = 'sp69' and policyname = 'sp71_reader'"), 0);
    assert.equal(await run(), 'gia_eseguito', 'job V6.9 di nuovo indipendente da sp71 (slot già eseguito)');
  } finally { await b.db.close(); }
});

test('Direct Sync finale: multipresa, quattro ambiti coordinati e stop server senza memoria residua', opz, async () => {
  const b=await banco();try{
    await b.sql(file('supabase/migrations/20270101180820_sp69_multipresa_memory.sql'));
    await b.db.query(`update lts_account_archives set payload=jsonb_set(payload,'{trips,0}',(payload->'trips'->0)||$1::jsonb) where user_id=$2`,
      [JSON.stringify({secondClient:'Cliente K2',secondCity:'C2',secondFareCents:2000,sumPickupFares:true,extraPickups:[{id:'p3',client:'Cliente K3',city:'C3',fareCents:1500}]}),DRV]);
    const src=async()=>b.one("select md5((select json_agg(a order by user_id)::text from lts_account_archives a)||(select json_agg(a order by user_id)::text from lts_account_access a)||(select json_agg(a order by id)::text from lts_company_tariffs a))");
    const f0=await src();
    await b.sql('update sp69.control set enabled=true; update sp71.controllo set manuale=true');assert.equal(await b.manuale(),'ok');
    await b.sessione(S(1),PIAN);await b.sql(`select sp71.concedi('${PIAN}','pianificatore',array['clienti','autisti','tariffe','storico'])`);
    const c=b.cl(PIAN,S(1));let page=await b.snap(c),rows=[...page.rows],mem=page.memory;const version=page.version;
    while(page.next){page=await b.snap(c,version,page.next);rows.push(...page.rows)}
    assert.deepEqual([...new Set(rows.map(i=>i.kind))].sort(),['driver','extra','site','tariff']);
    assert.equal(mem.viaggi,1);assert.equal(mem.importoRegistrato,7000);assert.equal(mem.clienti,3);
    assert.doesNotMatch(JSON.stringify({rows,mem}),/NOTA-PRIVATA-SEDE|MSCU1234565|NOTA-VIAGGIO|REQ-PRIVATA/);
    // Repro prima della correzione, esclusivamente nel DB sintetico.
    await b.sql('update sp69.control set enabled=false');assert.equal((await b.snap(c)).memory.viaggi,1);
    // Esegui solamente il DDL della correzione nella fixture attiva, per dimostrare
    // il comportamento del corpo della funzione. Il test successivo verifica gli
    // script operativi completi e i vincoli di inattività.
    const guard=file('supabase/operations/sp71-snapshot-guard-draft.sql');
    const start=guard.indexOf('create or replace function public.sp71_snapshot'),end=guard.indexOf('\n$$;',start)+4;
    await b.sql('grant sp71_reader to current_user with set true; grant create on schema public to sp71_reader; set role sp71_reader;');
    await b.sql(guard.slice(start,end));
    await b.sql('reset role; revoke create on schema public from sp71_reader; revoke sp71_reader from current_user;');
    const stopped=await b.snap(c);assert.equal(stopped.enabled,false);assert.equal(stopped.memory,null);assert.deepEqual(stopped.rows,[]);
    await b.sql('update sp69.control set enabled=true');assert.equal((await b.snap(c)).memory.importoRegistrato,7000);
    assert.equal(await src(),f0);
  }finally{await b.db.close()}
});

test('Direct Sync finale: guard/rollback da operatore non-superuser mantengono RPC chiusa, flag e ACL identici', opz, async () => {
  const b=await banco();try{
    await b.sql(file('supabase/operations/sp71-stop.sql'));
    await b.sql(`create role qa_guard_operator login createrole bypassrls noinherit;
      grant usage on schema sp69,sp71,public to qa_guard_operator;
      grant select on sp69.control,sp69.items,sp69.events,sp69.archives,sp69.runs,sp71.controllo,sp71.accessi to qa_guard_operator;
      grant select on lts_account_archives,lts_account_access,lts_company_tariffs,lts_company_extra_rates,lts_shared_maps_customers,lts_shared_customers_manual to qa_guard_operator;
      grant create on schema public to qa_guard_operator with grant option;
      grant sp71_reader to qa_guard_operator with admin true, inherit false, set false`);
    const acl=()=>b.one(`select md5(jsonb_build_object('fn',(select proacl from pg_proc where oid='public.sp71_snapshot(bigint,text)'::regprocedure),'schema',(select nspacl from pg_namespace where nspname='public'),'membership',(select jsonb_agg(to_jsonb(m) order by grantor) from pg_auth_members m where roleid=(select oid from pg_roles where rolname='sp71_reader') and member=(select oid from pg_roles where rolname='qa_guard_operator')))::text)`);
    const fingerprint=async()=>Promise.all(['lts_account_archives','lts_account_access','lts_company_tariffs','lts_company_extra_rates','lts_shared_maps_customers','lts_shared_customers_manual'].map(t=>b.one(`select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,'[]')) from public.${t} x`)));
    await b.sql('set session authorization qa_guard_operator');assert.equal(await b.one('select rolsuper from pg_roles where rolname=current_user'),false);
    const a0=await acl(), f0=await fingerprint(), body=()=>b.one("select md5(prosrc) from pg_proc where oid='public.sp71_snapshot(bigint,text)'::regprocedure");
    assert.equal(await body(),'210ee82bd7935a7c95d1eedb8cf8b53a');
    await b.sql(file('supabase/operations/sp71-snapshot-guard-draft.sql'));
    assert.equal(await body(),'cba60b146d85782b59e8789b5f3cd55f');assert.equal(await acl(),a0);
    assert.equal(await b.one("select has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')"),false);
    assert.equal(await b.one("select has_schema_privilege('sp71_reader','public','CREATE')"),false);
    assert.equal(await b.one("select pg_has_role(current_user,'sp71_reader','SET')"),false);
    assert.equal(await b.one("select enabled or generation<>0 from sp69.control"),false);
    assert.equal(await b.one("select manuale or h24 from sp71.controllo"),false);
    await b.sql(file('supabase/operations/sp71-snapshot-guard-rollback-draft.sql'));
    assert.equal(await body(),'210ee82bd7935a7c95d1eedb8cf8b53a');assert.equal(await acl(),a0);assert.deepEqual(await fingerprint(),f0);
    assert.equal(await b.one("select has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')"),false);
  }finally{await b.db.close()}
});
