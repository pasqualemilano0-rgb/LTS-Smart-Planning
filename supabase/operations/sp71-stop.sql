-- V7.1 arresto immediato: niente aggiornamenti manuali o H24, nessuna lettura client. Dati e proiezioni conservati.
begin;
update sp71.controllo set manuale = false, h24 = false where singleton;
-- Il proprietario della funzione è un ruolo tecnico NOLOGIN.
grant sp71_reader to current_user with set true;
set local role sp71_reader;
revoke execute on function public.sp71_snapshot(bigint, text) from authenticated;
reset role;
revoke sp71_reader from current_user;
commit;
