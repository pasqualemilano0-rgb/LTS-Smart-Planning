-- DRAFT ONLY. Exact same approved account and deadline; initial baseline is empty.
-- Stop access first within transaction, delete only SP69 disposable projection.
begin;
set local statement_timeout='60s'; set local lock_timeout='2s';
select set_config('sp71.release_uid','00000000-0000-0000-0000-000000000000',true);
select set_config('sp71.release_until','1970-01-01 00:00:00+00',true);
do $$ declare u uuid := current_setting('sp71.release_uid')::uuid; begin
 if not pg_try_advisory_xact_lock(690015,1) then raise exception 'SP69 occupato'; end if;
 if u::text ~ '^0{8}-0{4}-0{4}-0{4}-0{12}$'
 or (select count(*) from sp71.accessi)<>1
 or not exists(select 1 from sp71.accessi where user_id=u and scade_il=current_setting('sp71.release_until')::timestamptz and ambiti=array['clienti','autisti','tariffe','storico'])
 or exists(select 1 from public.lts_account_access where user_id=u)
 or exists(select 1 from sp71.controllo where h24)
 or exists(select 1 from pg_extension where extname='pg_cron')
 or exists(select 1 from sp69.archives where read_id<0)
 or not exists(select 1 from sp69.runs)
 then raise exception 'Rilascio non riconosciuto: non cancellare'; end if;
 perform sp71.revoca(u);
 delete from auth.sessions where user_id=u and created_at >= (select min(slot) from sp69.runs);
 delete from sp71.accessi where user_id=u;
end $$;
update sp71.controllo set manuale=false,h24=false where singleton;
grant sp71_reader to current_user with set true;
set local role sp71_reader;
revoke execute on function public.sp71_snapshot(bigint,text) from authenticated;
reset role;
revoke sp71_reader from current_user;
delete from sp69.events;
delete from sp69.archives;
delete from sp69.items;
delete from sp69.runs;
update sp69.control set enabled=false,generation=0,last_slot=null,last_ok=null,last_attempt=null,anomaly=null where singleton;
do $$ begin
 if exists(select 1 from sp69.items) or exists(select 1 from sp69.events) or exists(select 1 from sp69.archives) or exists(select 1 from sp69.runs) or exists(select 1 from sp71.accessi)
 or exists(select 1 from sp69.control where enabled or generation<>0)
 or exists(select 1 from sp71.controllo where manuale or h24)
 or has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')
 or pg_has_role(current_user,'sp71_reader','SET') then raise exception 'Rollback incompleto';end if;
end $$;
commit;
