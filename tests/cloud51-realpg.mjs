/** Prova su PostgreSQL reale (>=16) con ruolo proprietario NON superuser e senza grant option su `auth`, come in Supabase.
 *  Uso: PGHOST=/tmp PGPORT=55432 PGUSER=postgres node tests/cloud51-realpg.mjs  (crea e distrugge il database `sp51_t`). */
import { spawnSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const root = new URL('..', import.meta.url).pathname;
const ADMIN = '00000000-0000-4000-8000-000000000001', DRIVER = '00000000-0000-4000-8000-000000000002', SESSION = '00000000-0000-4000-8000-000000000003';
const psql = (sql, { db = 'sp51_t', user = process.env.PGUSER || 'postgres', file = null } = {}) => {
  const r = spawnSync('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', user, '-d', db, ...(file ? ['-f', file] : ['-c', sql])], { encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() };
};
const must = (sql, o) => { const r = psql(sql, o); assert.ok(r.ok, r.err + ' <- ' + sql.slice(0, 90)); return r.out; };
const SU = process.env.PGUSER || 'postgres';
psql('drop database if exists sp51_t', { db: 'postgres' });
for (const r of ['sp51_runner', 'sp51_worker', 'sp51_projection', 'sp51_guard', 'sbadmin', 'anon', 'authenticated', 'service_role', 'authadmin']) psql(`drop role if exists ${r}`, { db: 'postgres' });
must('create database sp51_t', { db: 'postgres' });
const fx = readFileSync(root + 'tests/cloud51-fixture.sql', 'utf8').replace(/^create role sbadmin login createrole;.*$/m, m => m + ' grant create, connect on database sp51_t to sbadmin;');
must(fx, {});
let r = psql('', { user: 'sbadmin', file: root + 'supabase/migrations/20261219180000_smart_planning_cloud.sql' });
assert.ok(r.ok, r.err); assert.doesNotMatch(r.err, /WARNING/, 'nessun privilegio non concesso (es. schema auth senza grant option)');
const claims = (sub, aal = 'aal2') => `select set_config('request.jwt.claims','${JSON.stringify({ sub, aal, session_id: SESSION })}',true)`;
const as = (role, sub, body, aal) => psql(`begin; set local role ${role}; ${sub ? claims(sub, aal) + ';' : ''} ${body}; rollback;`);
const run = (ts, role = 'sp51_worker') => must(`set role ${role}; begin isolation level repeatable read; select sp51.run_at('${ts}'); commit;`).split('\n').find(x => x && !/^(SET|BEGIN|COMMIT)/.test(x));
must('update sp51.control set enabled = true');

// MFA/RLS: lettura consentita solo ad admin aal2 con TOTP e sessione valide
assert.equal(run('2026-12-04T00:00:00Z'), 'ok');
const snap = (sub, aal) => as('authenticated', sub, "select public.sp51_snapshot()->>'version'", aal);
assert.ok(snap(ADMIN).ok, snap(ADMIN).err);
for (const [sub, aal] of [[ADMIN, 'aal1'], [DRIVER, 'aal2']]) assert.match(snap(sub, aal).err, /42501|non autorizzata/, `${sub} ${aal}`);
assert.match(as('anon', null, 'select public.sp51_snapshot()').err, /permission denied/);
assert.match(as('authenticated', null, 'select public.sp51_snapshot()').err, /non autorizzata/);
assert.match(as('authenticated', ADMIN, "select set_config('request.jwt.claims','{rotto',true); select public.sp51_snapshot()").err, /non autorizzata|invalid|malformed|json/i);
must('update session_fixture set factor=false'); assert.match(snap(ADMIN).err, /non autorizzata/); must('update session_fixture set factor=true, valid=false'); assert.match(snap(ADMIN).err, /non autorizzata/); must('update session_fixture set valid=true');
// active_drivers non rivela UUID a chi non è admin autorizzato
assert.equal(as('authenticated', DRIVER, 'select count(*) from sp51.active_drivers()').out.split('\n').find(x => /^\d+$/.test(x)), '0');
assert.equal(as('authenticated', ADMIN, 'select count(*) from sp51.active_drivers()').out.split('\n').find(x => /^\d+$/.test(x)), '1');
// matrice privilegi
for (const role of ['anon', 'authenticated', 'service_role', 'sp51_runner']) for (const t of ['control', 'archives', 'items', 'observations', 'runs']) if (role !== 'authenticated' || ['archives', 'runs'].includes(t) || true) {
  const w = must(`select has_table_privilege('${role}','sp51.${t}','insert,update,delete,truncate')`); assert.equal(w, 'f', `${role} scrive su ${t}`);
}
assert.equal(must("select has_table_privilege('anon','sp51.items','select')"), 'f');
assert.equal(must("select has_table_privilege('service_role','sp51.items','select')"), 'f');
assert.equal(as('authenticated', DRIVER, 'select count(*) from sp51.items').out.split('\n').find(x => /^\d+$/.test(x)), '0', 'autista senza righe');
assert.match(as('authenticated', ADMIN, 'select * from sp51.archives').err, /permission denied/);
assert.match(psql("set role sp51_runner; select payload from public.lts_account_archives").err, /permission denied/);
assert.match(psql("set role sp51_runner; select sp51.run_at(now())").err, /permission denied/);
assert.equal(must("select count(*) from pg_roles where rolname like 'sp51%' and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb)"), '0');
assert.equal(must("select count(*) from pg_authid where rolname='sp51_runner' and rolcanlogin and rolpassword is null"), '1');

// archivi ostili: sede enorme o con byte multipli non bloccano la sincronizzazione degli altri dati
const big = { schemaVersion: 1, profile: { firstName: 'X', lastName: 'Y' }, trips: [], customers: [
  { name: 'Ok', city: 'Napoli', address: 'Via 1' }, { name: 'è'.repeat(200), city: '😀'.repeat(200), address: '"'.repeat(1000) }] };
must(`update public.lts_account_archives set revision=2, payload='${JSON.stringify(big).replace(/'/g, "''")}'::jsonb`);
assert.equal(run('2026-12-04T00:15:00Z'), 'ok');
assert.equal(must("select count(*) from sp51.items where kind='site'"), '1', 'sede oversize scartata, le altre pubblicate');

// retention giornaliera con tetto di 40 riletture non obbligatorie per ciclo
must(`insert into lts_account_access select ('00000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'driver',true,null from generate_series(100,199) g;
  insert into lts_account_archives select ('00000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,1,now(),'{"schemaVersion":1,"profile":{},"customers":[],"trips":[]}' from generate_series(100,199) g`, { user: 'sbadmin' });
assert.equal(run('2026-12-04T00:30:00Z'), 'ok');
assert.equal(must('select archives_read from sp51.runs order by slot desc limit 1'), '100', 'archivi nuovi: lettura obbligatoria');
const reads = [];
for (const ts of ['2026-12-05T00:00:00Z', '2026-12-05T00:15:00Z', '2026-12-05T00:30:00Z', '2026-12-05T00:45:00Z']) { run(ts); reads.push(+must('select archives_read from sp51.runs order by slot desc limit 1')); }
assert.deepEqual(reads, [40, 40, 21, 0], 'tetto 40 riletture giornaliere per ciclo, completamento nel giorno, nessuna rilettura ripetuta');

// concorrenza fra connessioni distinte nello stesso slot
await new Promise(res => {
  const slotSql = "set role sp51_worker; begin isolation level repeatable read; select sp51.run_at('2026-12-06T00:00:00Z'); select pg_sleep(0.5); commit;";
  const out = []; let n = 0;
  for (let i = 0; i < 2; i++) { const p = spawn('psql', ['-X', '-At', '-U', SU, '-d', 'sp51_t', '-c', slotSql]); let o = ''; p.stdout.on('data', d => (o += d)); p.stderr.on('data', d => (o += d)); p.on('close', () => { out.push(o); if (++n === 2) { globalThis.__conc = out; res(); } }); }
});
const conc = globalThis.__conc.join('|');
assert.equal((conc.match(/\bok\b/g) || []).length, 1, 'un solo ciclo pubblica: ' + conc);
assert.equal(must("select count(*) from sp51.runs where slot='2026-12-06T00:00:00Z'"), '1');

// interruzione a metà ciclo: nulla di parziale
const before = must('select generation::text||last_ok from sp51.control');
must(`update public.lts_account_archives set revision=9 where user_id='${DRIVER}'`, { user: 'sbadmin' });
r = psql("set role sp51_worker; begin isolation level repeatable read; select sp51.run_at('2026-12-07T00:00:00Z'); select pg_terminate_backend(pg_backend_pid());");
assert.equal(must('select generation::text||last_ok from sp51.control'), before, 'transazione interrotta: stato invariato');
assert.equal(run('2026-12-07T00:00:00Z'), 'ok', 'ripresa idempotente');

// rollback: disinstallazione completa, sorgenti intatte
const nSrc = must('select count(*) from lts_account_access');
r = psql('', { user: 'sbadmin', file: root + 'supabase/operations/sp51-uninstall.sql' }); assert.ok(r.ok, r.err);
assert.equal(must("select count(*) from pg_roles where rolname like 'sp51%'"), '0');
assert.equal(must("select count(*) from pg_namespace where nspname='sp51'"), '0');
assert.equal(must("select count(*) from pg_policies where policyname like 'sp51%'"), '0');
assert.equal(must("select count(*) from pg_proc where proname like 'sp51%'"), '0');
assert.equal(must("select count(*) from information_schema.column_privileges where grantee like 'sp51%'"), '0');
assert.equal(must('select count(*) from lts_account_access'), nSrc);
console.log('PASS PostgreSQL reale: privilegi non superuser, MFA/RLS, archivi ostili, tetto riletture, concorrenza, interruzione, rollback');
psql('drop database if exists sp51_t', { db: 'postgres' });
