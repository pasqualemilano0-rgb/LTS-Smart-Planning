-- DRAFT ONLY. Operator approved refresh, only while the same permit is valid.
begin isolation level repeatable read;
set local statement_timeout='60s';
set local lock_timeout='2s';
select set_config('sp71.release_uid','00000000-0000-0000-0000-000000000000',true);
select set_config('sp71.release_until','1970-01-01 00:00:00+00',true);
do $$ begin
 if not pg_try_advisory_xact_lock(690015,1) then raise exception 'SP69 occupato'; end if;
 if current_setting('sp71.release_until')::timestamptz<=now()
 or (select count(*) from sp71.accessi)<>1
 or not exists(select 1 from sp71.accessi a where a.user_id=current_setting('sp71.release_uid')::uuid and a.attivo and a.revocato_il is null and a.scade_il=current_setting('sp71.release_until')::timestamptz and a.ambiti=array['clienti','autisti','tariffe','storico'])
 or exists(select 1 from sp71.controllo where manuale or h24)
 or not exists(select 1 from auth.users u where u.id=current_setting('sp71.release_uid')::uuid and u.deleted_at is null and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()) and exists(select 1 from auth.mfa_factors f where f.user_id=u.id and f.factor_type::text='totp' and f.status::text='verified'))
 or exists(select 1 from public.lts_account_access where user_id=current_setting('sp71.release_uid')::uuid)
 or not exists(select 1 from sp69.control where enabled and generation>0)
 or exists(select 1 from pg_extension where extname='pg_cron')
 or has_function_privilege('authenticated','public.sp69_snapshot(bigint,text)','EXECUTE')
 or has_function_privilege('authenticated','sp69.memoria()','EXECUTE')
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sp69' and c.relname in ('control','items','events','archives') and has_any_column_privilege('authenticated',c.oid,'SELECT'))
 or pg_has_role(current_user,'sp71_operatore','SET')
 then raise exception 'Finestra non autorizzata'; end if;
end $$;
update sp71.controllo set manuale=true where singleton;
grant sp71_operatore to current_user with set true;
set local role sp71_operatore;
select sp71.aggiorna() as esito;
reset role;
revoke sp71_operatore from current_user;
update sp71.controllo set manuale=false where singleton;
commit;
