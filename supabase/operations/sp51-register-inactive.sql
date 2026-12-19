-- Eseguire solo dopo autorizzazione al provisioning e collaudo del ruolo nel Cron gestito.
begin;
grant usage on schema cron to sp51_runner;
grant execute on function cron.schedule_in_database(text,text,text,text,text,boolean) to sp51_runner;
grant sp51_runner to current_user with set true;
set local role sp51_runner;
select cron.schedule_in_database(
  'smart-planning-v51', '*/15 * * * *',
  'SELECT sp51.run()',
  current_database(), null, false
);
reset role;
revoke sp51_runner from current_user;
revoke execute on function cron.schedule_in_database(text,text,text,text,text,boolean) from sp51_runner;
revoke usage on schema cron from sp51_runner;
commit;
