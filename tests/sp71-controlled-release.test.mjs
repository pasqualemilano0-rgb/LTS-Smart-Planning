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
const MIG72 = file('supabase/migrations/20270101180820_sp69_multipresa_memory.sql');

const MIG69 = file('supabase/migrations/20261223090000_sp69_continuous_sync.sql'), MIG71 = file('supabase/migrations/20261224090000_sp71_direct_sync.sql');
// Colonne effettive delle 6 tabelle (catalogo verificato in sola lettura), incluse quelle private che non devono mai uscire.
const SCAFFOLD = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, deleted_at timestamptz, banned_until timestamptz, is_anonymous boolean not null default false);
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


const baseTrip=(id,date,amount=1000)=>({id,date,client:'ALFA',city:'NAPOLI',fareCents:amount,services:[]});
const second={secondClient:'BETA',secondCity:'NOLA',secondFareCents:2000,sumPickupFares:true};
const extra=(id,amount,city='SALERNO',client='GAMMA')=>({id,client,city,fareCents:amount});
const trip=(id,date,pickups,sum=true,first=1000)=>({...baseTrip(id,date,first),...second,sumPickupFares:sum,extraPickups:pickups});
const runAt=async(b,at)=>{await b.sql('begin isolation level repeatable read');try{await b.sql('set local role sp69_worker');let r=await b.one('select sp69.run_at($1)',[at]);await b.sql('commit');return r;}catch(e){await b.sql('rollback');throw e;}};
const setTrips=(b,rows,revision=2)=>b.db.query('update public.lts_account_archives set payload=jsonb_set(payload,\'{trips}\',$1::jsonb),revision=$2,updated_at=now() where user_id=$3',[JSON.stringify(rows),revision,DRV]);
const prepare=async b=>{await b.sql(MIG72);assert.equal(await b.one("select has_function_privilege('authenticated','sp69.project_v2(uuid)','EXECUTE')"),false);assert.equal(await b.one("select has_function_privilege('anon','sp69.project_v2(uuid)','EXECUTE')"),false);assert.equal(await b.one("select has_function_privilege('service_role','sp69.project_v2(uuid)','EXECUTE')"),false);assert.equal(await b.one("select has_function_privilege('sp69_worker','sp69.project_v2(uuid)','EXECUTE')"),true);assert.equal(await b.one("select count(*)::int from sp69.events"),0);assert.equal(await b.one('select enabled from sp69.control'),false);assert.equal(await b.one('select manuale or h24 from sp71.controllo'),false);};
const clearProjection=async b=>b.sql('update sp69.control set enabled=false,generation=0,last_slot=null,last_attempt=null,last_ok=null,anomaly=null; update sp71.controllo set manuale=false,h24=false; delete from sp69.events; delete from sp69.archives; delete from sp69.items; delete from sp69.runs;');


test('rilascio manuale: limite 24h, MFA, generazione, rinnovo controllato e rollback',opz,async()=>{const b=await banco();try{
 await prepare(b);
 await b.sql(`update auth.users set email='planner@example.test',email_confirmed_at=now() where id='${PIAN}'; alter role sp69_runner nologin; revoke execute on function sp69.run() from sp69_runner; grant sp71_reader to current_user with set true; set role sp71_reader; revoke execute on function public.sp71_snapshot(bigint,text) from authenticated; reset role; revoke sp71_reader from current_user;`);
 const t=[baseTrip('one','2026-11-01',1500),trip('three','2026-11-02',[extra('e1',2500)]),trip('missing','2026-11-03',[extra('e2',null,'CASERTA','OMEGA')])];await setTrips(b,t);
 const tables=['lts_account_access','lts_account_archives','lts_company_tariffs','lts_company_extra_rates','lts_shared_maps_customers','lts_shared_customers_manual'];
 const sig=()=>Promise.all(tables.map(t=>b.one(`select md5(coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text)::text,'[]')) from public.${t} x`)));
 const src=await sig();
 await b.sql(`create role qa_operator login createrole createdb bypassrls;
 alter schema public owner to qa_operator; grant create on schema sp69 to qa_operator;
 alter table sp69.control owner to qa_operator; alter table sp69.items owner to qa_operator; alter table sp69.events owner to qa_operator; alter table sp69.archives owner to qa_operator;
 alter function public.sp69_snapshot(bigint,text) owner to qa_operator; alter function sp69.memoria() owner to qa_operator;
 grant usage on schema sp69,sp71,auth to qa_operator;
 grant select on auth.users,auth.mfa_factors to qa_operator;
 grant select,insert,delete on auth.sessions to qa_operator;
 grant select on all tables in schema public to qa_operator;
 grant select,insert,update,delete on all tables in schema sp69,sp71 to qa_operator;
 grant execute on function sp71.concedi(uuid,text,text[],timestamptz),sp71.revoca(uuid),sp69.memoria() to qa_operator;
 grant sp69_worker,sp71_reader,sp71_operatore to qa_operator with admin true,inherit false,set false; grant authenticated to qa_operator with inherit false,set true;
 set session authorization qa_operator;`);
 await b.sql(file('supabase/operations/sp71-snapshot-guard-draft.sql'));
 const act=file('supabase/operations/sp71-controlled-release-draft.sql'), ref=file('supabase/operations/sp71-controlled-refresh-draft.sql'), rb=file('supabase/operations/sp71-controlled-rollback-draft.sql');
 const until=await b.one("select (now()+interval '20 minutes')::text");const tooLate=await b.one("select (now()+interval '25 hours')::text");
 const bind=(s,u=PIAN,t=until)=>s.replaceAll('00000000-0000-0000-0000-000000000000',u).replaceAll('1970-01-01 00:00:00+00',t);
 const no=async (q,re)=>{await assert.rejects(b.sql(q),re);await b.sql('rollback');};
 await no(act,/Autorizzazione temporanea mancante/);
 await no(bind(act,PIAN,tooLate),/Autorizzazione temporanea mancante/);
 await no(bind(act,NOMFA),/Account dedicato/);
 const legacyAcl=()=>b.one("select md5(string_agg(x,',' order by x)) from (select relname||a::text x from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) a where n.nspname='sp69' and c.relname in ('control','items','events','archives') union all select proname||a::text from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid in ('public.sp69_snapshot(bigint,text)'::regprocedure,'sp69.memoria()'::regprocedure)) s");
 const aclBefore=await legacyAcl();
 await b.sql(bind(act));assert.equal(await b.one("select has_function_privilege('authenticated','public.sp69_snapshot(bigint,text)','EXECUTE')"),false);assert.equal(await b.one("select has_function_privilege('authenticated','sp69.memoria()','EXECUTE')"),false);assert.equal(await b.one("select has_table_privilege('authenticated','sp69.events','SELECT')"),false);assert.equal(await b.one('select generation::int from sp69.control'),1);
 assert.equal(await b.one('select not manuale and not h24 from sp71.controllo'),true);
 assert.equal(await b.one('select count(*)::int from sp69.items'),5);
 assert.equal(await b.one('select count(*)::int from sp69.events'),3);
 assert.equal(await b.one('select count(*)::int from sp69.runs'),1);
 await b.sessione(S(1),PIAN);const snap=await b.snap(b.cl(PIAN,S(1)));assert.equal(snap.memory.viaggi,3);assert.equal(snap.memory.importoRegistrato,10000);assert.equal(snap.rows.length,5);assert.deepEqual(snap.scopes,['clienti','autisti','tariffe','storico']);assert.doesNotMatch(JSON.stringify(snap),/NOTA-|REQ-PRIVATA|MSCU1234565/);
 await assert.rejects(b.snap(b.cl(PIAN,S(1),{aal:'aal1'})),NEGATO);
 await assert.rejects(b.snap(b.cl(NOMFA,S(1))),NEGATO);
 await no(bind(act),/Baseline non inattiva/);
 await no(bind(ref,PIAN,'1970-01-01 00:00:00+00'),/Finestra non autorizzata/);
 await b.sql(bind(ref));assert.equal(await b.one('select count(*)::int from sp69.runs'),1);assert.equal(await b.one('select manuale or h24 from sp71.controllo'),false);
 await no(bind(rb,NOMFA),/Rilascio non riconosciuto/);
 await b.sql(bind(rb));assert.equal(await b.one('select count(*)::int from auth.sessions'),0);
 assert.equal(await b.one('select count(*)::int from sp69.items'),0);assert.equal(await b.one('select count(*)::int from sp69.events'),0);assert.equal(await b.one('select count(*)::int from sp69.archives'),0);assert.equal(await b.one('select count(*)::int from sp69.runs'),0);assert.equal(await b.one('select count(*)::int from sp71.accessi'),0);assert.equal(await b.one('select enabled from sp69.control'),false);assert.equal(await b.one("select has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')"),false);
 assert.deepEqual(await sig(),src);assert.equal(await legacyAcl(),aclBefore);assert.equal(await b.one('select count(*)::int from sp71.eventi'),2);
 }finally{await b.db.close();}});
