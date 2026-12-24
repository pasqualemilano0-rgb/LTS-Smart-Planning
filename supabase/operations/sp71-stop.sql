-- V7.1 arresto immediato: niente aggiornamenti manuali o H24, nessuna lettura client. Dati e proiezioni conservati.
begin;
update sp71.controllo set manuale = false, h24 = false where singleton;
revoke execute on function public.sp71_snapshot(bigint, text) from authenticated;
commit;
