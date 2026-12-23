-- Rimozione completa V6.9, solo dopo export e autorizzazione. Prima: cron.unschedule('smart-planning-v69') e sp69-stop.sql.
begin;
drop function if exists public.sp69_snapshot(bigint,text);
drop schema if exists sp69 cascade;
drop policy if exists sp69_projection_access on public.lts_account_access;
drop policy if exists sp69_guard_access on public.lts_account_access;
drop policy if exists sp69_projection_archives on public.lts_account_archives;
drop policy if exists sp69_projection_tariffs on public.lts_company_tariffs;
drop policy if exists sp69_projection_extras on public.lts_company_extra_rates;
drop policy if exists sp69_projection_maps on public.lts_shared_maps_customers;
drop policy if exists sp69_projection_manual on public.lts_shared_customers_manual;
grant sp69_runner, sp69_worker, sp69_projection, sp69_guard to current_user with set true;
drop owned by sp69_runner, sp69_worker, sp69_projection, sp69_guard;
drop role sp69_runner, sp69_worker, sp69_projection, sp69_guard;
commit;
