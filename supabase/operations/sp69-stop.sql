-- Arresto applicativo. Sospendere anche il job Cron con il suo operatore autorizzato.
begin;
update sp69.control set enabled = false where singleton;
-- Il proprietario della funzione è un ruolo tecnico NOLOGIN.
grant sp69_worker to current_user with set true;
set local role sp69_worker;
revoke execute on function sp69.run() from sp69_runner;
reset role;
revoke sp69_worker from current_user;
commit;
