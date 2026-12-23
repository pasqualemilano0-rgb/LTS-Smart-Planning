-- Eseguire solo dopo autorizzazione al provisioning e collaudo del ruolo nel Cron gestito.
begin;
grant usage on schema cron to sp69_runner;
grant execute on function cron.schedule_in_database(text,text,text,text,text,boolean) to sp69_runner;
grant sp69_runner to current_user with set true;
set local role sp69_runner;
select cron.schedule_in_database(
  'smart-planning-v69', '*/15 * * * *',
  'SELECT sp69.run()',
  current_database(), null, false
);
reset role;
revoke sp69_runner from current_user;
revoke execute on function cron.schedule_in_database(text,text,text,text,text,boolean) from sp69_runner;
revoke usage on schema cron from sp69_runner;
commit;
