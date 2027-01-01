import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createLogisticMemory } from '../memoria67.mjs';
/** V7.1 Direct Sync: migrazioni sp69 + sp71 su PostgreSQL 17 (PGlite), colonne reali delle 6 tabelle sorgente, dati SOLO sintetici. Nessuna rete, nessun Cron.
 *  Uso: npm install --prefix DIR --no-save @electric-sql/pglite@0.3.14; NODE_PATH=DIR/node_modules node --test tests/sp71-postgres.test.mjs */
let PGlite = null; try { ({ PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')); } catch {}
const opz = PGlite ? { timeout: 600000 } : { skip: 'PGlite assente: non eseguito (vedi istruzioni nel file)' };
const U = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), S = i => '00000000-0000-4000-9000-' + String(i).padStart(12, '0');
const [PIAN, PIAZ, ADMIN, NOMFA, DRV] = [U(1), U(2), U(3), U(4), U(10)];
const file = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const MIG72 = file('supabase/migrations/20270101180820_sp69_multipresa_memory.sql');
const ROLLBACK = file('supabase/operations/sp69-multipresa-rollback.sql');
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


const baseTrip=(id,date,amount=1000)=>({id,date,client:'ALFA',city:'NAPOLI',fareCents:amount,services:[]});
const second={secondClient:'BETA',secondCity:'NOLA',secondFareCents:2000,sumPickupFares:true};
const extra=(id,amount,city='SALERNO',client='GAMMA')=>({id,client,city,fareCents:amount});
const trip=(id,date,pickups,sum=true,first=1000)=>({...baseTrip(id,date,first),...second,sumPickupFares:sum,extraPickups:pickups});
const runAt=async(b,at)=>{await b.sql('begin isolation level repeatable read');try{await b.sql('set local role sp69_worker');let r=await b.one('select sp69.run_at($1)',[at]);await b.sql('commit');return r;}catch(e){await b.sql('rollback');throw e;}};
const setTrips=(b,rows,revision=2)=>b.db.query('update public.lts_account_archives set payload=jsonb_set(payload,\'{trips}\',$1::jsonb),revision=$2,updated_at=now() where user_id=$3',[JSON.stringify(rows),revision,DRV]);
const prepare=async b=>{await b.sql(MIG72);assert.equal(await b.one("select has_function_privilege('authenticated','sp69.project_v2(uuid)','EXECUTE')"),false);assert.equal(await b.one("select has_function_privilege('anon','sp69.project_v2(uuid)','EXECUTE')"),false);assert.equal(await b.one("select has_function_privilege('service_role','sp69.project_v2(uuid)','EXECUTE')"),false);assert.equal(await b.one("select has_function_privilege('sp69_worker','sp69.project_v2(uuid)','EXECUTE')"),true);assert.equal(await b.one("select count(*)::int from sp69.events"),0);assert.equal(await b.one('select enabled from sp69.control'),false);assert.equal(await b.one('select manuale or h24 from sp71.controllo'),false);};
const clearProjection=async b=>b.sql('update sp69.control set enabled=false,generation=0,last_slot=null,last_attempt=null,last_ok=null,anomaly=null; update sp71.controllo set manuale=false,h24=false; delete from sp69.events; delete from sp69.archives; delete from sp69.items; delete from sp69.runs;');
test('Multipresa V2: 1/2/3/20, flat, missing vs zero, siti unici, servizi non duplicati e sabato',opz,async()=>{const b=await banco();try{
 const t=[baseTrip('one','2026-12-01',1500),{...baseTrip('two','2026-12-02',1500),...second}, {...trip('three','2026-12-05',[extra('e1',2500)]),services:['adr','sabatoTrasferta'],extraCents:{adr:300,sabatoTrasferta:1000},createdAt:'2026-12-05T07:00:00Z'}, {...trip('flat','2026-12-05',[extra('e2',9999,'AVELLINO','DELTA')],false,2500),services:['sabatoTrasferta'],extraCents:{sabatoTrasferta:1000},createdAt:'2026-12-05T09:00:00Z'},trip('missing','2026-12-06',[extra('e3',null,'CASERTA','EPSILON')]),trip('twenty','2026-12-07',Array.from({length:18},(_,i)=>extra('k'+i,100*(i+1),'CITY '+i,'CLIENT '+i))),trip('zero','2026-12-08',[extra('e4',0,'ROMA','ZETA')])];
 await setTrips(b,t);const source=await b.one('select md5(payload::text) from lts_account_archives');await prepare(b);await b.sql('update sp69.control set enabled=true');assert.equal(await runAt(b,'2027-01-01T10:00:00Z'),'ok');
 const rows=(await b.db.query('select trip_id,tot::int,manca,noto,extra_sites from sp69.events order by trip_id')).rows;const by=Object.fromEntries(rows.map(x=>[x.trip_id,x]));assert.equal(rows.length,7);assert.equal(by.one.tot,1500);assert.equal(by.two.tot,3500);assert.equal(by.three.tot,6800);assert.equal(by.flat.tot,2500);assert.equal(by.missing.tot,3000);assert.equal(by.missing.manca,true);assert.equal(by.twenty.tot,20100);assert.equal(by.twenty.extra_sites.length,18);assert.equal(by.zero.tot,3000);assert.equal(by.zero.manca,false);assert.equal(by.three.extra_sites[0].c,'GAMMA');assert.equal(by.flat.extra_sites[0].l,'AVELLINO');assert.equal(Object.keys(by.three.extra_sites[0]).sort().join(','),'c,l');
 const m=await b.one('select sp69.memoria()');const local=createLogisticMemory();assert.equal(local.ingest(DRV,{revision:2,state:{trips:t}}).esito,'applicato');const aggregate=local.summary();for(const k of Object.keys(m))assert.deepEqual(m[k],aggregate[k],k);assert.equal(m.viaggi,7);assert.equal(m.importoRegistrato,40400);assert.equal(m.importiMancanti,1);assert.equal(m.clienti,24);assert.equal(m.localita,24);assert.equal(m.autistaGiorni,6);assert.equal(m.minutiDedotti,0);assert.equal(await b.one('select md5(payload::text) from lts_account_archives'),source);
 await b.sql(`select sp71.concedi('${PIAN}','pianificatore',array['storico']);`);await b.sessione(S(1),PIAN);const snap=await b.snap(b.cl(PIAN,S(1)));assert.deepEqual(snap.scopes,['storico']);assert.deepEqual(snap.rows,[]);assert.equal(snap.memory.importoRegistrato,40400);assert.equal(snap.memory.clienti,24);assert.ok(!JSON.stringify(snap).includes('GAMMA'));assert.ok(!JSON.stringify(snap).includes(DRV));assert.ok(!JSON.stringify(snap).includes('three'));
 await b.sql(`select sp71.revoca('${PIAN}');`);await assert.rejects(b.snap(b.cl(PIAN,S(1))),NEGATO);await assert.rejects(b.sql(ROLLBACK),/SP69\/SP71 devono essere inattivi/);await b.sql('rollback');await clearProjection(b);await b.sql(ROLLBACK);assert.equal(await b.one("select count(*)::int from information_schema.columns where table_schema='sp69' and table_name='events' and column_name='extra_sites'"),0);assert.equal(await b.one("select count(*)::int from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='sp69' and p.proname='project_v2'"),0);assert.equal(await b.one('select md5(payload::text) from lts_account_archives'),source);assert.equal(await b.one('select enabled from sp69.control'),false);
 }finally{await b.db.close();}});

test('Multipresa V2: 6 archivi malformati bloccano la generazione, niente dati parziali',opz,async()=>{const b=await banco();try{await prepare(b);await setTrips(b,[trip('good','2026-12-01',[extra('x',100)])]);await b.sql('update sp69.control set enabled=true');assert.equal(await runAt(b,'2027-01-01T10:00:00Z'),'ok');const good=await b.one('select sp69.memoria()');let i=0;const bad=[{...trip('bad','2026-12-01',[]),extraPickups:null},trip('bad','2026-12-01',Array.from({length:19},(_,i)=>extra('i'+i,1))),trip('bad','2026-12-01',[extra('x',100),extra('x',200)]),{...trip('bad','2026-12-01',[extra('x',100)]),secondCity:''},trip('bad','2026-12-01',[extra('x',-1)]),trip('bad','2026-12-01',[extra('x',10,'','GAMMA')])];for(const badTrip of bad){i++;await setTrips(b,[badTrip],2+i);const time=new Date(Date.parse('2027-01-01T10:00:00Z')+i*900000).toISOString();assert.equal(await runAt(b,time),'INCOMPLETO');assert.deepEqual(await b.one('select sp69.memoria()'),good);assert.equal(await b.one('select generation::int from sp69.control'),1);}assert.equal(await b.one('select count(*)::int from sp69.events'),1);}finally{await b.db.close();}});

test('Multipresa V2: modificare solo terza presa aggiorna fingerprint e aggregati; rollback a lettore legacy',opz,async()=>{const b=await banco();try{await prepare(b);await setTrips(b,[trip('change','2026-12-01',[extra('x',500)])]);await b.sql('update sp69.control set enabled=true');assert.equal(await runAt(b,'2027-01-01T10:00:00Z'),'ok');let fp=await b.one('select fp from sp69.events');assert.equal((await b.one('select sp69.memoria()')).importoRegistrato,3500);await setTrips(b,[trip('change','2026-12-01',[extra('x',700,'POMPEI','OMEGA')])],3);assert.equal(await runAt(b,'2027-01-01T10:15:00Z'),'ok');assert.notEqual(await b.one('select fp from sp69.events'),fp);assert.equal((await b.one('select sp69.memoria()')).importoRegistrato,3700);assert.equal(await b.one("select extra_sites->0->>'l' from sp69.events"),'POMPEI');assert.equal(await b.one('select generation::int from sp69.control'),2);await clearProjection(b);await b.sql(ROLLBACK);await setTrips(b,[baseTrip('legacy','2026-12-01',1500)],4);await b.sql('update sp69.control set enabled=true');assert.equal(await runAt(b,'2027-01-01T10:30:00Z'),'ok');assert.equal((await b.one('select sp69.memoria()')).importoRegistrato,1500);}finally{await b.db.close();}});

test('Multipresa V2: operatore non-superuser, ownership/grant e rollback senza membership SET residua',opz,async()=>{
 const db=new PGlite(),sql=t=>db.exec(t),one=async t=>Object.values((await db.query(t)).rows[0])[0];try{
 await sql(SCAFFOLD);
 await sql(MIG69);await sql(MIG71);
 // PGlite's template1 cannot be granted database CREATE to a non-superuser;
 // install the already-tested base as superuser, then model the exact ownership
 // and ADMIN-only membership required by the new migration and rollback.
 const setup=`create role qa_operator login createrole createdb bypassrls;
 alter schema sp69 owner to qa_operator; alter schema sp71 owner to qa_operator;
 alter table sp69.control owner to qa_operator; alter table sp69.items owner to qa_operator;
 alter table sp69.events owner to qa_operator; alter table sp69.archives owner to qa_operator; alter table sp69.runs owner to qa_operator;
 alter table sp71.accessi owner to qa_operator; alter table sp71.controllo owner to qa_operator;
 alter function sp69.run_at(timestamptz) owner to qa_operator; alter function sp69.memoria() owner to qa_operator;
 grant sp69_projection to qa_operator with admin true, inherit false, set false;
 grant select on public.lts_account_archives to qa_operator;
 set session authorization qa_operator;`;
 for(const stmt of setup.split(';').map(x=>x.trim()).filter(Boolean))await sql(stmt+';');
 assert.equal(await one('select rolsuper from pg_roles where rolname=current_user'),false);
 const source=await one('select md5(payload::text) from lts_account_archives');const acl=await one("select md5(string_agg(c.relname||coalesce(c.relacl::text,''),',' order by c.relname)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'lts_%'");
 await sql(MIG72);assert.equal(await one("select pg_has_role(current_user,'sp69_projection','SET')"),false);assert.equal(await one("select has_schema_privilege('sp69_projection','sp69','CREATE')"),false);assert.equal(await one("select pg_get_userbyid(proowner) from pg_proc where oid='sp69.project_v2(uuid)'::regprocedure"),'sp69_projection');assert.equal(await one("select has_function_privilege('authenticated','sp69.project_v2(uuid)','EXECUTE')"),false);
 await sql(ROLLBACK);assert.equal(await one("select pg_has_role(current_user,'sp69_projection','SET')"),false);assert.equal(await one("select count(*)::int from pg_proc where proname='project_v2'"),0);assert.equal(await one('select md5(payload::text) from lts_account_archives'),source);assert.equal(await one("select md5(string_agg(c.relname||coalesce(c.relacl::text,''),',' order by c.relname)) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname like 'lts_%'"),acl);
 }finally{await db.close();}
});
