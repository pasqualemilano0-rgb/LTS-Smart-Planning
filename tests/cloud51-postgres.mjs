import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');

const db = new PGlite();
const sql = text => db.exec(text);
const scalar = async text => Object.values((await db.query(text)).rows[0])[0];
const ADMIN = '00000000-0000-4000-8000-000000000001';
const DRIVER = '00000000-0000-4000-8000-000000000002';
const SESSION = '00000000-0000-4000-8000-000000000003';
const fixture = { schemaVersion: 1, profile: { firstName: 'Primo', lastName: 'Autista' },
  customers: [{ name: 'Sede', city: 'Napoli', address: 'Via A', phone: 'segreto-fixture' }],
  trips: ['2026-12-01', '2026-12-02', '2026-12-03'].map(date => ({ date, city: 'Napoli' })) };
await sql(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth; grant usage on schema auth to authenticated;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select (auth.jwt()->>'sub')::uuid
  $$;
  create table lts_account_access(user_id uuid primary key, role text, enabled bool, removed_at timestamptz);
  create table lts_account_archives(user_id uuid primary key, revision bigint, updated_at timestamptz, payload jsonb);
  create table lts_company_tariffs(id uuid primary key, client text, city text, cents int, revision bigint, updated_at timestamptz);
  create table lts_company_extra_rates(service_key text primary key, cents int, revision bigint, updated_at timestamptz);
  create table session_fixture(valid bool, factor bool);
  insert into session_fixture values(true,true);
  create function public.lts_session_is_active(uuid,uuid) returns bool language sql stable security definer
    set search_path = pg_catalog as $$ select valid and $2 = '${SESSION}' from public.session_fixture $$;
  create function public.lts_admin_verified_totp_factor(uuid) returns uuid language sql stable security definer
    set search_path = pg_catalog as $$ select case when factor then $1 end from public.session_fixture $$;
  revoke execute on function public.lts_session_is_active(uuid,uuid),public.lts_admin_verified_totp_factor(uuid) from public;
  alter table lts_account_access enable row level security;
  alter table lts_account_archives enable row level security;
  alter table lts_company_tariffs enable row level security;
  alter table lts_company_extra_rates enable row level security;
  insert into lts_account_access values ('${ADMIN}','admin',true,null),('${DRIVER}','driver',true,null);
  insert into lts_account_archives values ('${DRIVER}',1,now(),'${JSON.stringify(fixture)}');
  insert into lts_company_tariffs values ('${SESSION}','Sede','Napoli',5000,1,now());
`);
await sql(await readFile(new URL('../supabase/migrations/20261219180000_smart_planning_cloud.sql', import.meta.url), 'utf8'));

const slot = n => new Date(Date.UTC(2026, 11, 4) + n * 900000).toISOString();
async function run(n) {
  await sql('begin isolation level repeatable read');
  try {
    await sql('set local role sp51_worker');
    const result = await scalar(`select sp51.run_at('${slot(n)}')`);
    await sql('commit');
    return result;
  } catch (e) { await sql('rollback'); throw e; }
}
async function snapshot({ uid = ADMIN, aal = 'aal2', after = null, version = null } = {}) {
  await sql('begin');
  try {
    await sql('set local role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ sub: uid, aal, session_id: SESSION })]);
    return (await db.query('select public.sp51_snapshot($1,$2) as data', [version, after])).rows[0].data;
  } finally { await sql('rollback'); }
}

assert.equal(await run(0), 'disattivato');
await sql('set role sp51_runner');
await assert.rejects(() => scalar('select payload from public.lts_account_archives'), { code: '42501' });
await assert.rejects(() => sql('delete from public.lts_company_tariffs'), { code: '42501' });
await assert.rejects(() => scalar('select sp51.run_at(now())'), { code: '42501' });
await sql('reset role');
await sql('set role anon');
await assert.rejects(() => scalar('select public.sp51_snapshot()'), {code:'42501'});
await sql('reset role');
for (const claim of [{aal:'aal1'}, {uid:DRIVER}]) await assert.rejects(() => snapshot(claim), {code:'42501'});
await sql('update session_fixture set factor = false');
await assert.rejects(() => snapshot(), {code:'42501'});
await sql('update session_fixture set factor = true, valid = false');
await assert.rejects(() => snapshot(), {code:'42501'});
await sql('update session_fixture set valid = true');
await sql('update sp51.control set enabled = true');

assert.equal(await run(0), 'ok');
let initial = await snapshot();
assert.equal(initial.rows.length, 3);
assert.doesNotMatch(JSON.stringify(initial), /segreto-fixture/);
assert.deepEqual(initial.memory, [{city:'NAPOLI',trips:3,days:3}]);
assert.equal(await run(0), 'gia_eseguito');
await sql("update public.lts_account_archives set payload='{}'::jsonb,revision=2");
assert.equal(await run(1), 'ARCHIVIO_NON_VALIDO');
let failed = await snapshot();
assert.equal(failed.version, initial.version);
assert.equal(failed.anomaly, 'ARCHIVIO_NON_VALIDO');
assert.equal((await snapshot({version:initial.version})).unchanged,true);
await sql(`update public.lts_account_archives set payload='${JSON.stringify(fixture)}',revision=3`);
await sql(`update public.lts_account_access set enabled=false where user_id='${DRIVER}'`);
const restricted = await snapshot({version:initial.version});
assert.notEqual(restricted.version, initial.version);
assert.equal(restricted.rows.length,1);
assert.deepEqual(restricted.memory,[]);
await assert.rejects(() => snapshot({version:initial.version,after:'driver:-'}), {code:'PT409'});
await sql(`update public.lts_account_access set enabled=true where user_id='${DRIVER}'`);
assert.equal(await run(2),'ok');
await sql('begin isolation level repeatable read; set local role sp51_runner');
assert.equal(await scalar('select sp51.run()'),'ok');
await sql('rollback');
assert.equal(await scalar('select count(*)::int from sp51.runs'),3);
await sql('revoke execute on function sp51.run() from sp51_runner; set role sp51_runner');
await assert.rejects(() => scalar('select sp51.run()'), {code:'42501'});
await sql('reset role');

const now = Date.now();
for (const [days, count] of [[1,96],[7,672],[30,2880]]) {
  const start = days === 1 ? 3 : days === 7 ? 96 : 672;
  for (let n=start; n<count; n++) assert.equal(await run(n),'ok');
  assert.equal(await scalar('select count(*)::int from sp51.runs'),count);
  assert.equal(await scalar('select sum(archives_read)::int from sp51.runs'),days + 2);
  console.log(`PASS ${days}g · ${count} slot SQL · ${days + 1} riletture riuscite · zero HTTP`);
}
assert.equal(await run(96*95),'ok');
assert.deepEqual((await snapshot()).memory,[]);
assert.ok(await scalar('select count(*)::int from sp51.runs') <= 2881);
await sql('update sp51.control set enabled=false');
assert.equal((await snapshot()).enabled,false);
assert.equal(await run(96*96),'disattivato');
console.log(`PASS MFA, RLS, paginazione revocata, rollback atomico, retention e revoca tecnica · ${Date.now()-now} ms`);
await db.close();
