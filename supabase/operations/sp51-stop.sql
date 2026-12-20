-- Arresto applicativo. Sospendere anche il job Cron con il suo operatore autorizzato.
begin;
update sp51.control set enabled = false where singleton;
revoke execute on function sp51.run() from sp51_runner;
commit;
