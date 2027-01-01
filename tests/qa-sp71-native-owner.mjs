import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import net from 'node:net';
// PostgreSQL nativo 17, cluster temporaneo esclusivo, TCP loopback con SCRAM.
// LTS_QA_PG_BIN=/percorso/bin NODE_PATH=/percorso/node_modules node tests/qa-sp71-native-owner.mjs
// Il test non usa DATABASE_URL, PGHOST, credenziali reali o DB esterni.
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


const {Client}=createRequire(import.meta.url)('pg');
const bin=process.env.LTS_QA_PG_BIN;
assert.ok(bin && ['initdb','pg_ctl','postgres'].every(n=>existsSync(join(bin,n))), 'Indicare LTS_QA_PG_BIN con i binari PostgreSQL 17');
const root=mkdtempSync(join(tmpdir(),'lts-qa-sp71-')), data=join(root,'data'), pwf=join(root,'pw'), log=join(root,'postgres.log');
const password=randomBytes(24).toString('hex'); writeFileSync(pwf,password+'\n',{mode:0o600});
const run=(name,args)=>{const r=spawnSync(join(bin,name),args,{encoding:'utf8',timeout:60000});assert.equal(r.status,0,name+': '+(r.stderr||r.stdout||r.error?.message||''));};
const port=await new Promise((resolve,reject)=>{const s=net.createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
let db, started=false;
const sql=x=>db.query(x);
try{
  run('initdb',['-D',data,'--username=qa_super','--no-locale','--encoding=UTF8','--auth-local=trust','--auth-host=scram-sha-256','--pwfile='+pwf]);
  rmSync(pwf,{force:true});
  run('pg_ctl',['-D',data,'-l',log,'-o',`-h 127.0.0.1 -k '' -p ${port} -c shared_buffers=32MB -c max_connections=12`,'-w','start']); started=true;
  db=new Client({host:'127.0.0.1',port,user:'qa_super',password,database:'postgres',connectionTimeoutMillis:5000,ssl:false}); await db.connect();
  assert.equal((await db.query("select current_database() name,current_user u,version() v")).rows[0].u,'qa_super');
  assert.match((await db.query('show server_version')).rows[0].server_version,/^17\./);
  await sql(SCAFFOLD);
  const setup=`
   create role qa_operator login createrole createdb bypassrls;
   create role qa_auth_owner nologin;
   grant create on database postgres to qa_operator;
   alter schema public owner to qa_operator;
   revoke create on schema public from public;
   alter schema auth owner to qa_auth_owner;
   grant usage on schema auth to qa_operator;
   alter table auth.users owner to qa_auth_owner;
   alter table auth.sessions owner to qa_auth_owner;
   alter table auth.mfa_factors owner to qa_auth_owner;
   alter table auth.users enable row level security;
   alter table auth.sessions enable row level security;
   alter table auth.mfa_factors enable row level security;
   grant select,references on auth.users to qa_operator with grant option;
   grant select,delete on auth.sessions to qa_operator with grant option;
   grant select on auth.mfa_factors to qa_operator with grant option;
   alter table public.lts_account_access owner to qa_operator;
   alter table public.lts_account_archives owner to qa_operator;
   alter table public.lts_company_tariffs owner to qa_operator;
   alter table public.lts_company_extra_rates owner to qa_operator;
   alter table public.lts_shared_maps_customers owner to qa_operator;
   alter table public.lts_shared_customers_manual owner to qa_operator;
   alter table public.lts_revoked_sessions owner to qa_operator;
   alter function public.lts_admin_verified_totp_factor(uuid) owner to qa_operator;
   alter function public.lts_session_is_active(uuid,uuid) owner to qa_operator;
   set session authorization qa_operator;
  `;
  for(const stmt of setup.split(';').map(x=>x.trim()).filter(Boolean)){try{await sql(stmt+';')}catch(e){console.error('SETUP_FAIL',stmt);throw e}}
  console.log('ROLE',JSON.stringify((await db.query('select current_user,rolsuper,rolcreaterole,rolbypassrls from pg_roles where rolname=current_user')).rows));

  const one=async(q)=>Object.values((await db.query(q)).rows[0])[0];
  const sig=async()=>JSON.stringify((await db.query(`select c.relname,c.relacl,c.relrowsecurity,
    (select coalesce(jsonb_agg(jsonb_build_object('name',a.attname,'acl',a.attacl) order by a.attnum),'[]') from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped) column_acls,
    (select coalesce(jsonb_agg(to_jsonb(p) order by p.policyname),'[]') from pg_policies p where p.schemaname='public' and p.tablename=c.relname) policies
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'lts_%' order by c.relname`)).rows);
  const state0=await sig(), schema0=await one("select nspacl::text from pg_namespace where nspname='public'");
  await sql("alter default privileges in schema public grant execute on functions to anon,authenticated,service_role");
  await sql(MIG69);console.log('SP69 PASS');
  await sql(MIG71);console.log('SP71 PASS');
  assert.equal(await one("select has_schema_privilege('sp71_reader','public','CREATE')"),false);
  assert.equal(await one("select nspacl::text from pg_namespace where nspname='public'"),schema0);
  assert.equal(await one("select count(*)::int from pg_roles where rolname like 'sp7%' and (rolsuper or rolcreaterole or rolbypassrls)"),0);
  assert.equal(await one("select has_function_privilege('anon','public.sp71_snapshot(bigint,text)','EXECUTE')"),false);
  assert.equal(await one("select has_function_privilege('service_role','public.sp71_snapshot(bigint,text)','EXECUTE')"),false);
  assert.equal(await one("select has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')"),true);
  assert.equal(await one("select manuale or h24 from sp71.controllo"),false);
  assert.equal(await one("select enabled from sp69.control"),false);
  const sourceTables=['lts_account_access','lts_account_archives','lts_company_tariffs','lts_company_extra_rates','lts_shared_maps_customers','lts_shared_customers_manual'];
  const fingerprints=async()=>Promise.all(sourceTables.map(t=>one(`select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,'[]')) from public.${t} x`)));
  const before=await fingerprints();
  await sql(`select sp71.concedi('${PIAN}','pianificatore',array['clienti','autisti','tariffe','storico'])`);
  // Operations with actual roles; local superuser switches to authenticated for RPC requests.
  await sql('reset session authorization');
  await sql(`insert into auth.sessions values ('${S(1)}','${PIAN}','aal2',now(),null)`);
  const claims={role:'authenticated',sub:PIAN,session_id:S(1),aal:'aal2'};
  const snap=async(c=claims)=>{await sql('begin');try{await sql('set local role authenticated');await db.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(c)]);return await one("select public.sp71_snapshot(null,null)")}finally{await sql('rollback')}};
  await assert.rejects(()=>snap({...claims,aal:'aal1'}),{code:'42501'});
  assert.equal((await snap()).enabled,false);
  await sql('update sp69.control set enabled=true;update sp71.controllo set manuale=true;');
  await sql('begin isolation level repeatable read;set local role sp71_operatore;');assert.equal(await one('select sp71.aggiorna()'),'ok');await sql('commit');
  const result=await snap();assert.equal(result.enabled,true);assert.ok(result.rows.length>=4);assert.doesNotMatch(JSON.stringify(result),/NOTA-PRIVATA|REQ-PRIVATA|MSCU1234565|phone_e164/);
  await sql(`select sp71.revoca('${PIAN}')`);await assert.rejects(()=>snap(),{code:'42501'});
  await sql('set session authorization qa_operator');
  await sql(file('supabase/operations/sp71-stop.sql'));
  assert.equal(await one("select has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')"),false,'stop revoked RPC');
  console.log('SP71 STOP PASS');
  await sql(file('supabase/operations/sp71-uninstall.sql'));console.log('SP71 ROLLBACK PASS');
  await sql(file('supabase/operations/sp69-stop.sql'));
  await sql(file('supabase/operations/sp69-uninstall.sql'));console.log('SP69 ROLLBACK PASS');
  assert.equal(await sig(),state0,'source ACL/policies unchanged');
  assert.deepEqual(await fingerprints(),before,'six source tables unchanged');
  assert.equal(await one("select count(*)::int from pg_roles where rolname like 'sp69_%' or rolname like 'sp71_%'"),0,'no leftover technical roles');
  assert.equal(await one("select nspacl::text from pg_namespace where nspname='public'"),schema0,'public schema ACL unchanged');
  console.log('NATIVE_ROLE_QA_PASS');

}catch(e){console.error('RESTRICTED_FAIL',e.code,e.message);process.exitCode=1}
finally { if(db) await db.end().catch(()=>{}); if(started) run('pg_ctl',['-D',data,'-m','fast','-w','stop']); rmSync(root,{recursive:true,force:true}); }
