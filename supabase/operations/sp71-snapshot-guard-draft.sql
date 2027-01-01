-- BOZZA: operazione separata; applicare SOLO dopo approvazione e test operatore.
-- Non concede accessi, non abilita RPC, non esegue sync e non legge dati sorgente.
begin;
do $$ begin
  if not exists(select 1 from pg_proc where oid='public.sp71_snapshot(bigint,text)'::regprocedure and md5(prosrc)='210ee82bd7935a7c95d1eedb8cf8b53a' and prosecdef and pg_get_userbyid(proowner)='sp71_reader')
     or exists(select 1 from sp69.control where enabled or generation <> 0)
     or exists(select 1 from sp71.controllo where manuale or h24)
     or exists(select 1 from sp69.items) or exists(select 1 from sp69.events)
     or exists(select 1 from sp69.archives) or exists(select 1 from sp69.runs)
     or exists(select 1 from sp71.accessi where attivo)
     or has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')
     or has_function_privilege('anon','public.sp71_snapshot(bigint,text)','EXECUTE')
     or has_function_privilege('service_role','public.sp71_snapshot(bigint,text)','EXECUTE')
     or has_schema_privilege('sp71_reader','public','CREATE')
     or pg_has_role(current_user,'sp71_reader','SET')
  then raise exception 'Direct Sync deve essere inattivo, cache vuote e RPC chiusa; nessun cambiamento'; end if;
end $$;
grant sp71_reader to current_user with set true;
grant create on schema public to sp71_reader;
set local role sp71_reader;
create or replace function public.sp71_snapshot(p_version bigint default null, p_after text default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare sc text[] := sp71.ambiti(); k text[]; state sp69.control%rowtype; page jsonb := '[]'::jsonb; next_key text;
begin
  if sc is null then raise exception using errcode = '42501', message = 'Accesso Smart Planning non autorizzato'; end if;
  k := array(select x from unnest(array['site', 'driver', 'tariff', 'extra']) x
    where (x = 'site' and 'clienti' = any(sc)) or (x = 'driver' and 'autisti' = any(sc)) or (x in ('tariff', 'extra') and 'tariffe' = any(sc)));
  select * into strict state from sp69.control;
  if p_after is not null and (p_version is null or length(p_after) > 150) then raise exception using errcode = '22023', message = 'Cursore non valido'; end if;
  if p_after is not null and p_version is distinct from state.generation then raise exception using errcode = 'PT409', message = 'Generazione aggiornata'; end if;
  if state.enabled and state.generation > 0 and (p_after is not null or p_version is distinct from state.generation) then
    with cand as materialized (select i.key, i.kind, i.data from sp69.items i where i.kind = any(k) and (p_after is null or i.key > p_after) order by i.key limit 9),
    first_page as (select * from cand order by key limit 8)
    select coalesce(jsonb_agg(to_jsonb(p) order by p.key), '[]'::jsonb), case when (select count(*) from cand) > 8 then max(p.key) end
    into page, next_key from first_page p;
  end if;
  return jsonb_build_object('version', state.generation, 'enabled', state.enabled, 'lastOk', state.last_ok, 'lastAttempt', state.last_attempt,
    'anomaly', state.anomaly, 'rows', page, 'next', next_key, 'unchanged', p_after is null and p_version = state.generation, 'scopes', to_jsonb(sc),
    'memory', case when p_after is null and state.enabled and state.generation > 0 and 'storico' = any(sc) then sp69.memoria() end);
end;
$$;

reset role;
revoke create on schema public from sp71_reader;
revoke sp71_reader from current_user;
do $$ begin
  if not exists(select 1 from pg_proc where oid='public.sp71_snapshot(bigint,text)'::regprocedure and md5(prosrc)='cba60b146d85782b59e8789b5f3cd55f' and prosecdef and pg_get_userbyid(proowner)='sp71_reader')
     or has_function_privilege('authenticated','public.sp71_snapshot(bigint,text)','EXECUTE')
     or has_function_privilege('anon','public.sp71_snapshot(bigint,text)','EXECUTE')
     or has_function_privilege('service_role','public.sp71_snapshot(bigint,text)','EXECUTE')
     or has_schema_privilege('sp71_reader','public','CREATE')
     or pg_has_role(current_user,'sp71_reader','SET')
  then raise exception 'Vincoli sicurezza RPC non rispettati: rollback'; end if;
end $$;
commit;
