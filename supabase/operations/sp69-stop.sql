-- Arresto applicativo. Sospendere anche il job Cron con il suo operatore autorizzato.
begin;
update sp69.control set enabled = false where singleton;
revoke execute on function sp69.run() from sp69_runner;
commit;
