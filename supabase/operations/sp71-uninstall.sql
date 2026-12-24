-- V7.1 rollback allo stato V6.9 (sp69): rimuove solo oggetti sp71, conserva proiezioni sp69, generazione e revisioni.
begin;
grant sp69_worker to current_user with set true;
create or replace function sp69.run() returns text language sql security definer set search_path = pg_catalog as $$ select sp69.run_at(statement_timestamp()) $$;
revoke sp69_worker from current_user;
drop function if exists public.sp71_snapshot(bigint, text);
do $$ declare t text; begin
  foreach t in array array['control', 'items', 'events', 'archives'] loop execute format('drop policy if exists sp71_reader on sp69.%I', t); end loop;
end $$;
drop schema sp71 cascade;
revoke all on schema sp69 from sp71_reader;
revoke all on all tables in schema sp69 from sp71_reader;
revoke execute on function sp69.memoria() from sp71_reader;
drop role sp71_reader;
drop role sp71_operatore;
commit;
