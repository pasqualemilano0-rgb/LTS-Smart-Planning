-- Rimozione completa V5.1, solo dopo export e autorizzazione. Prima: cron.unschedule del job e sp51-stop.sql.
begin;
drop function if exists public.sp51_snapshot(text,text);
drop schema if exists sp51 cascade;
drop policy if exists sp51_projection_access on public.lts_account_access;
drop policy if exists sp51_guard_access on public.lts_account_access;
drop policy if exists sp51_projection_archives on public.lts_account_archives;
drop policy if exists sp51_projection_tariffs on public.lts_company_tariffs;
drop policy if exists sp51_projection_extras on public.lts_company_extra_rates;
grant sp51_runner, sp51_worker, sp51_projection, sp51_guard to current_user with set true;
drop owned by sp51_runner, sp51_worker, sp51_projection, sp51_guard;
drop role sp51_runner, sp51_worker, sp51_projection, sp51_guard;
commit;
