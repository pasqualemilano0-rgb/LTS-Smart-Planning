-- DRAFT ONLY: no automatic migration. Replace both sentinel values ONLY after
-- operator approval. Public repository contains no real account identifier.
begin isolation level repeatable read;
set local statement_timeout='60s';
set local lock_timeout='2s';
select set_config('sp71.release_uid','00000000-0000-0000-0000-000000000000',true);
select set_config('sp71.release_until','1970-01-01 00:00:00+00',true);
do $$ declare u uuid := current_setting('sp71.release_uid')::uuid; t timestamptz := current_setting('sp71.release_until')::timestamptz; begin
 if u::text ~ '^0{8}-0{4}-0{4}-0{4}-0{12}$' or t<=now() or t>now()+interval '24 hours' then raise exception 'Autorizzazione temporanea mancante'; end if;
 if not pg_try_advisory_xact_lock(690015,1) then raise exception 'SP69 occupato'; end if;
 if not exists(select 1 from pg_proc where oid='public.sp71_snapshot(bigint,text)'::regprocedure and md5(prosrc)='cba60b146d85782b59e8789b5f3cd55f' and prosecdef and pg_get_userbyid(proowner)='sp71_reader')
 or (select count(*) from sp69.control where not enabled and generation=0 and last_slot is null and last_ok is null and last_attempt is null and anomaly is null)<>1
 or (select count(*) from sp71.controllo where not manuale and not h24)<>1
 or exists(select 1 from sp69.items) or exists(select 1 from sp69.events) or exists(select 1 from sp69.archives) or exists(select 1 from sp69.runs)
 or exists(select 1 from sp71.accessi) or exists(select 1 from pg_extension where extname='pg_cron')
 or has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE') or has_function_privilege('anon','public.sp71_snapshot(bigint,text)','EXECUTE') or has_function_privilege('service_role','public.sp71_snapshot(bigint,text)','EXECUTE')
 or (select rolcanlogin from pg_roles where rolname='sp69_runner') or has_function_privilege('sp69_runner','sp69.run()','EXECUTE')
 or pg_has_role(current_user,'sp71_reader','SET') or pg_has_role(current_user,'sp71_operatore','SET') or pg_has_role(current_user,'sp69_worker','SET')
 or has_schema_privilege('sp71_reader','public','CREATE')
 or not has_function_privilege('authenticated','public.sp69_snapshot(bigint,text)','EXECUTE')
 or not has_function_privilege('authenticated','sp69.memoria()','EXECUTE')
 or (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sp69' and c.relname in ('control','items','events','archives') and has_table_privilege('authenticated',c.oid,'SELECT'))<>4
 then raise exception 'Baseline non inattiva: fermarsi'; end if;
 if not exists(select 1 from auth.users a where a.id=u and a.email_confirmed_at is not null and a.deleted_at is null and not coalesce(a.is_anonymous,false)
 and (a.banned_until is null or a.banned_until<=now()) and exists(select 1 from auth.mfa_factors f where f.user_id=u and f.factor_type::text='totp' and f.status::text='verified'))
 or exists(select 1 from public.lts_account_access where user_id=u)
 or exists(select 1 from auth.sessions where user_id=u)
 then raise exception 'Account dedicato/MFA non valido o sessioni preesistenti'; end if;
end $$;
-- Exclusive account pilot: suspend the legacy *projection* reader, not
-- LTS Admin source tables. Restore these exact existing grants at rollback.
revoke execute on function public.sp69_snapshot(bigint,text),sp69.memoria() from authenticated;
revoke select on sp69.control,sp69.items,sp69.events,sp69.archives from authenticated;
do $$ begin
 if has_function_privilege('authenticated','public.sp69_snapshot(bigint,text)','EXECUTE') or has_function_privilege('authenticated','sp69.memoria()','EXECUTE')
 or exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='sp69' and c.relname in ('control','items','events','archives') and has_any_column_privilege('authenticated',c.oid,'SELECT'))
 then raise exception 'Lettore legacy non isolato';end if;
end $$;
-- One operator-side refresh only; no scheduler nor client write capability.
update sp69.control set enabled=true where singleton;
update sp71.controllo set manuale=true,h24=false where singleton;
grant sp71_operatore to current_user with set true;
set local role sp71_operatore;
do $$ begin
 if sp71.aggiorna() <> 'ok' then raise exception 'Prima generazione non valida: rollback'; end if;
end $$;
reset role;
revoke sp71_operatore from current_user;
update sp71.controllo set manuale=false where singleton;
do $$ begin
 if (select count(*) from sp69.control where enabled and generation=1 and last_ok is not null and anomaly is null)<>1
 or (select count(*) from sp69.items) not between 4 and 4000
 or (select count(distinct kind) from sp69.items)<>4
 or (select count(*) from sp69.events) not between 1 and 60000
 or (select count(*) from sp69.runs where anomaly is null and problems=0)<>1
 then raise exception 'Prima generazione incompleta'; end if;
end $$;
select sp71.concedi(current_setting('sp71.release_uid')::uuid,'pianificatore',array['clienti','autisti','tariffe','storico'],current_setting('sp71.release_until')::timestamptz);
grant sp71_reader to current_user with set true;
set local role sp71_reader;
grant execute on function public.sp71_snapshot(bigint,text) to authenticated;
reset role;
revoke sp71_reader from current_user;
do $$ begin
 if (select count(*) from sp71.accessi where attivo and user_id=current_setting('sp71.release_uid')::uuid and scade_il=current_setting('sp71.release_until')::timestamptz)<>1
 or pg_has_role(current_user,'sp71_reader','SET') or pg_has_role(current_user,'sp71_operatore','SET')
 or has_function_privilege('anon','public.sp71_snapshot(bigint,text)','EXECUTE') or has_function_privilege('service_role','public.sp71_snapshot(bigint,text)','EXECUTE')
 or has_function_privilege('authenticated','sp71.aggiorna()','EXECUTE')
 or (select manuale or h24 from sp71.controllo) then raise exception 'Guardia finale fallita';end if;
end $$;
commit;
