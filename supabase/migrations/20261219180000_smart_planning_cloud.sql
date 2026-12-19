begin;

create role sp51_runner login password null noinherit;
alter role sp51_runner set default_transaction_isolation = 'repeatable read';
alter role sp51_runner set statement_timeout = '30s';
alter role sp51_runner set lock_timeout = '2s';
create role sp51_worker nologin noinherit;
create role sp51_projection nologin noinherit;
create role sp51_guard nologin noinherit;
grant sp51_worker, sp51_projection, sp51_guard to current_user with set true;

create schema sp51;
revoke all on schema sp51 from public;
grant usage on schema sp51 to sp51_runner, sp51_worker, sp51_projection, sp51_guard, authenticated;
grant select (user_id, role, enabled, removed_at) on public.lts_account_access to sp51_projection, sp51_guard;
grant select (user_id, revision, updated_at, payload) on public.lts_account_archives to sp51_projection;
grant select (id, client, city, cents, revision, updated_at) on public.lts_company_tariffs to sp51_projection;
grant select (service_key, cents, revision, updated_at) on public.lts_company_extra_rates to sp51_projection;
grant execute on function public.lts_admin_verified_totp_factor(uuid) to sp51_guard;
grant execute on function public.lts_session_is_active(uuid, uuid) to sp51_guard;

create policy sp51_projection_access on public.lts_account_access for select to sp51_projection
  using (role = 'driver' and enabled and removed_at is null);
create policy sp51_guard_access on public.lts_account_access for select to sp51_guard
  using ((role = 'driver' and enabled and removed_at is null) or user_id::text = (select case when pg_input_is_valid(nullif(current_setting('request.jwt.claims', true), ''), 'jsonb') then nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub' end));
create policy sp51_projection_archives on public.lts_account_archives for select to sp51_projection
  using (user_id in (select a.user_id from public.lts_account_access a));
create policy sp51_projection_tariffs on public.lts_company_tariffs for select to sp51_projection using (true);
create policy sp51_projection_extras on public.lts_company_extra_rates for select to sp51_projection using (true);

create table sp51.control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  generation bigint not null default 0,
  last_slot timestamptz,
  last_ok timestamptz,
  last_attempt timestamptz,
  anomaly text
);
insert into sp51.control default values;
create table sp51.archives (
  driver_id uuid primary key,
  revision bigint,
  updated_at timestamptz,
  read_day date
);
create table sp51.items (
  key text primary key,
  kind text not null check (kind in ('driver','site','tariff','extra')),
  driver_id uuid,
  data jsonb not null check (octet_length(data::text) <= 1650)
);
create index sp51_items_driver on sp51.items (driver_id);
create table sp51.observations (
  driver_id uuid not null,
  day date not null,
  city text not null,
  trips integer not null check (trips > 0),
  primary key (driver_id, day, city)
);
create table sp51.runs (
  slot timestamptz primary key,
  ended_at timestamptz not null default clock_timestamp(),
  archives_read integer not null,
  anomaly text
);

create function sp51.can_read() returns boolean language plpgsql stable security definer
set search_path = pg_catalog as $$
declare raw text := nullif(current_setting('request.jwt.claims', true), ''); c jsonb; uid uuid; sid uuid;
begin
  if raw is null or not pg_input_is_valid(raw, 'jsonb') then return false; end if;
  c := raw::jsonb;
  if c->>'aal' is distinct from 'aal2' or c->>'sub' is null or c->>'session_id' is null
    or not pg_input_is_valid(c->>'sub', 'uuid') or not pg_input_is_valid(c->>'session_id', 'uuid') then return false; end if;
  uid := (c->>'sub')::uuid; sid := (c->>'session_id')::uuid;
  return exists (select 1 from public.lts_account_access a
      where a.user_id = uid and a.role = 'admin' and a.enabled and a.removed_at is null)
    and public.lts_admin_verified_totp_factor(uid) is not null
    and coalesce(public.lts_session_is_active(uid, sid), false);
end;
$$;

create function sp51.active_drivers() returns setof uuid language sql stable security definer
set search_path = pg_catalog as $$
  select a.user_id from public.lts_account_access a
    where a.role = 'driver' and a.enabled and a.removed_at is null and sp51.can_read();
$$;

do $$
declare t text;
begin
  foreach t in array array['control','archives','items','observations','runs'] loop
    execute format('alter table sp51.%I enable row level security', t);
    execute format('alter table sp51.%I force row level security', t);
    execute format('create policy worker on sp51.%I to sp51_worker using (true) with check (true)', t);
  end loop;
end;
$$;
grant select on sp51.control, sp51.items, sp51.observations to authenticated;
grant select on sp51.control to sp51_worker;
grant update (generation,last_slot,last_ok,last_attempt,anomaly) on sp51.control to sp51_worker;
grant select,insert,update,delete on sp51.archives,sp51.items,sp51.observations,sp51.runs to sp51_worker;
create policy read_control on sp51.control for select to authenticated using ((select sp51.can_read()));
create policy read_items on sp51.items for select to authenticated
  using ((select sp51.can_read()) and (driver_id is null or driver_id in (select sp51.active_drivers())));
create policy read_observations on sp51.observations for select to authenticated
  using ((select sp51.can_read()) and driver_id in (select sp51.active_drivers()));

create function sp51.archive_versions()
returns table (driver_id uuid, revision bigint, updated_at timestamptz)
language sql stable security definer set search_path = pg_catalog as $$
  select d.user_id, a.revision, a.updated_at
  from public.lts_account_access d left join public.lts_account_archives a on a.user_id = d.user_id
  where d.role = 'driver' and d.enabled and d.removed_at is null
  limit 201;
$$;

create function sp51.catalog()
returns table (key text, kind text, data jsonb)
language sql stable security definer set search_path = pg_catalog as $$
  (select 'tariff:' || t.id, 'tariff', jsonb_build_object(
    'id',t.id,'client',t.client,'city',t.city,'cents',t.cents,'revision',t.revision,'updatedAt',t.updated_at)
   from public.lts_company_tariffs t limit 501)
  union all
  (select 'extra:' || x.service_key, 'extra', jsonb_build_object(
    'serviceKey',x.service_key,'cents',x.cents,'revision',x.revision,'updatedAt',x.updated_at)
   from public.lts_company_extra_rates x
   where x.service_key in ('facchinaggioBilico','facchinaggioReefer','reefer','adr','pernotto','sabatoPorto','sabatoTrasferta','preOrario'));
$$;

create function sp51.project_archive(p_driver uuid, p_day date)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare doc jsonb; sites jsonb; observations jsonb; driver_name text;
begin
  select a.payload into doc from public.lts_account_archives a where a.user_id = p_driver;
  if doc is null then
    return jsonb_build_object('driver','Autista senza nome','sites','[]'::jsonb,'observations','[]'::jsonb);
  end if;
  if doc->'schemaVersion' is distinct from '1'::jsonb
    or jsonb_typeof(doc->'profile') is distinct from 'object'
    or jsonb_typeof(doc->'customers') is distinct from 'array'
    or jsonb_typeof(doc->'trips') is distinct from 'array' then
    raise exception using errcode = 'P5101', message = 'ARCHIVIO_NON_VALIDO';
  end if;
  if jsonb_array_length(doc->'customers') > 2000 or jsonb_array_length(doc->'trips') > 25000 then
    raise exception using errcode = 'P5102', message = 'LIMITE_PILOTA';
  end if;
  if exists (select 1 from jsonb_array_elements(doc->'customers') s
    where jsonb_typeof(s->'name') is distinct from 'string'
      or length(btrim(s->>'name')) not between 1 and 200
      or length(s->>'city') > 200 or length(s->>'address') > 1000)
    or exists (select 1 from jsonb_array_elements(doc->'trips') t
      where not coalesce(t->>'date' ~ '^20[0-9]{2}-[0-9]{2}-[0-9]{2}$'
        and pg_input_is_valid(t->>'date','date'),false)) then
    raise exception using errcode = 'P5101', message = 'ARCHIVIO_NON_VALIDO';
  end if;
  driver_name := left(btrim(concat_ws(' ', doc#>>'{profile,firstName}',doc#>>'{profile,lastName}')),120);
  select coalesce(jsonb_agg(z.item order by z.ord),'[]'::jsonb) into sites from (
    select ord, jsonb_build_object('name',s->>'name','city',s->>'city','address',s->>'address') as item
    from jsonb_array_elements(doc->'customers') with ordinality as x(s,ord)) z
  where octet_length(z.item::text) <= 1650;
  select coalesce(jsonb_agg(to_jsonb(o)),'[]'::jsonb) into observations from (
    select (t->>'date')::date as day, upper(btrim(t->>'city')) as city, count(*)::int as trips
    from jsonb_array_elements(doc->'trips') t
    where (t->>'date')::date between p_day - 89 and p_day
      and length(btrim(t->>'city')) between 1 and 200
    group by 1,2
  ) o;
  return jsonb_build_object('driver',coalesce(nullif(driver_name,''),'Autista senza nome'),
    'sites',sites,'observations',observations);
end;
$$;

create function sp51.run_at(p_now timestamptz) returns text language plpgsql security invoker
set search_path = pg_catalog as $$
declare
  slot_now timestamptz := date_bin(interval '15 minutes', p_now, timestamptz '2000-01-01 00:00Z');
  day_utc date := (p_now at time zone 'UTC')::date;
  prior sp51.control%rowtype;
  versions jsonb;
  record_version record;
  projected jsonb;
  changed boolean := false;
  affected integer;
  archive_reads integer := 0;
  daily_reads integer := 0;
  outcome text;
begin
  if current_setting('transaction_isolation') not in ('repeatable read','serializable') then
    raise exception 'Il job richiede uno snapshot REPEATABLE READ';
  end if;
  if not pg_try_advisory_xact_lock(510015, 1) then return 'occupato'; end if;
  select * into strict prior from sp51.control;
  if not prior.enabled then return 'disattivato'; end if;
  if prior.last_slot is not null and prior.last_slot >= slot_now then return 'gia_eseguito'; end if;
  begin
    select coalesce(jsonb_agg(to_jsonb(v)),'[]'::jsonb) into versions from sp51.archive_versions() v;
    if jsonb_array_length(versions) > 200 then
      raise exception using errcode = 'P5102', message = 'LIMITE_PILOTA';
    end if;
    delete from sp51.items i where i.driver_id is not null and not exists (
      select 1 from jsonb_to_recordset(versions) v(driver_id uuid) where v.driver_id = i.driver_id);
    changed := changed or found;
    delete from sp51.observations o where o.day < day_utc - 89 or not exists (
      select 1 from jsonb_to_recordset(versions) v(driver_id uuid) where v.driver_id = o.driver_id);
    changed := changed or found;
    delete from sp51.archives a where not exists (
      select 1 from jsonb_to_recordset(versions) v(driver_id uuid) where v.driver_id = a.driver_id);
    for record_version in
      select v.driver_id, v.revision, v.updated_at,
        (a.driver_id is null or (a.revision,a.updated_at) is distinct from (v.revision,v.updated_at)) as must
      from jsonb_to_recordset(versions) v(driver_id uuid, revision bigint, updated_at timestamptz)
      left join sp51.archives a using (driver_id)
      where a.driver_id is null or (a.revision,a.updated_at) is distinct from (v.revision,v.updated_at)
        or a.read_day is distinct from day_utc
      order by 4 desc, a.read_day nulls first, v.driver_id
    loop
      if not record_version.must then
        exit when daily_reads >= 40;
        daily_reads := daily_reads + 1;
      end if;
      archive_reads := archive_reads + 1;
      projected := sp51.project_archive(record_version.driver_id, day_utc);
      delete from sp51.items where driver_id = record_version.driver_id;
      insert into sp51.items values ('driver:' || record_version.driver_id, 'driver', record_version.driver_id,
        jsonb_build_object('id',record_version.driver_id,'name',projected->>'driver','status','active'));
      insert into sp51.items
        select 'site:' || record_version.driver_id || ':' || ord, 'site', record_version.driver_id, data
        from jsonb_array_elements(projected->'sites') with ordinality as s(data,ord);
      delete from sp51.observations where driver_id = record_version.driver_id;
      insert into sp51.observations
        select record_version.driver_id, o.day,o.city,o.trips
        from jsonb_to_recordset(projected->'observations') o(day date,city text,trips integer);
      insert into sp51.archives values (record_version.driver_id,record_version.revision,record_version.updated_at,day_utc)
        on conflict (driver_id) do update set revision = excluded.revision, updated_at = excluded.updated_at, read_day = excluded.read_day;
      changed := true;
    end loop;
    with catalog as materialized (select * from sp51.catalog()),
    removed as (delete from sp51.items i where i.kind in ('tariff','extra')
      and not exists (select 1 from catalog c where c.key = i.key) returning 1),
    saved as (insert into sp51.items (key,kind,data) select key,kind,data from catalog
      on conflict (key) do update set data = excluded.data where sp51.items.data is distinct from excluded.data returning 1)
    select (select count(*) from removed) + (select count(*) from saved) into affected;
    changed := changed or affected > 0;
    if (select count(*) from sp51.items where kind = 'tariff') >= 500
      or (select count(*) from sp51.items) > 4000
      or (select count(*) from sp51.observations) > 18000
      or (select sum(pg_total_relation_size(x)) from unnest(array[
        'sp51.control'::regclass,'sp51.items'::regclass,'sp51.archives'::regclass,
        'sp51.observations'::regclass,'sp51.runs'::regclass]) x) > 50000000 then
      raise exception using errcode = 'P5102', message = 'LIMITE_PILOTA';
    end if;
    update sp51.control set generation = generation + case when changed then 1 else 0 end,
      last_ok = p_now, last_slot = slot_now, last_attempt = p_now, anomaly = null;
  exception
    when sqlstate 'P5101' then outcome := 'ARCHIVIO_NON_VALIDO';
    when sqlstate 'P5102' or check_violation then outcome := 'LIMITE_PILOTA';
    when serialization_failure or deadlock_detected then raise;
    when others then outcome := 'ERRORE_SINCRONIZZAZIONE';
  end;
  if outcome is not null then
    update sp51.control set last_slot = slot_now, last_attempt = p_now, anomaly = outcome;
  end if;
  insert into sp51.runs(slot,ended_at,archives_read,anomaly) values (slot_now,p_now,archive_reads,outcome);
  delete from sp51.runs where slot < slot_now - interval '30 days';
  return coalesce(outcome,'ok');
end;
$$;

create function sp51.run() returns text language sql security definer
set search_path = pg_catalog as $$ select sp51.run_at(statement_timestamp()) $$;

create function public.sp51_snapshot(p_version text default null, p_after text default null)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare
  state sp51.control%rowtype;
  version text;
  page jsonb := '[]'::jsonb;
  next_key text;
  learned jsonb := '[]'::jsonb;
begin
  if sp51.can_read() is distinct from true then
    raise exception using errcode = '42501', message = 'Sessione LTS non autorizzata';
  end if;
  select * into strict state from sp51.control;
  if p_after is not null and (p_version is null or length(p_after) > 150) then
    raise exception using errcode = '22023', message = 'Cursore non valido';
  end if;
  select state.generation || ':' || md5(coalesce(string_agg(i.key,',' order by i.key),''))
    into version from sp51.items i where i.kind = 'driver';
  if p_after is not null and p_version is distinct from version then
    raise exception using errcode = 'PT409', message = 'Generazione aggiornata';
  end if;
  if state.enabled and state.last_ok is not null and (p_after is not null or p_version is distinct from version) then
    with candidates as materialized (
      select i.key, i.kind, i.data from sp51.items i
      where p_after is null or i.key > p_after order by i.key limit 9
    ), first_page as (select * from candidates order by key limit 8)
    select coalesce(jsonb_agg(to_jsonb(p) order by p.key),'[]'::jsonb),
      case when (select count(*) from candidates) > 8 then max(p.key) end
    into page,next_key from first_page p;
    if p_after is null then
      select coalesce(jsonb_agg(to_jsonb(m) order by m.trips desc,m.city),'[]'::jsonb) into learned from (
        select city,sum(trips)::int as trips,count(distinct day)::int as days
        from sp51.observations group by city having sum(trips) >= 3
        order by trips desc,city limit 20
      ) m;
    end if;
  end if;
  return jsonb_build_object('version',version,'enabled',state.enabled,'lastOk',state.last_ok,
    'lastAttempt',state.last_attempt,'anomaly',state.anomaly,'rows',page,'next',next_key,
    'memory',learned,'unchanged',p_after is null and p_version = version);
end;
$$;

revoke all on all functions in schema sp51 from public;
revoke all on function public.sp51_snapshot(text,text) from public, anon, service_role;
grant execute on function public.sp51_snapshot(text,text), sp51.can_read(), sp51.active_drivers() to authenticated;
grant execute on function sp51.archive_versions(), sp51.catalog(), sp51.project_archive(uuid,date), sp51.run_at(timestamptz) to sp51_worker;
grant execute on function sp51.run() to sp51_runner;
-- Ownership requires CREATE during transfer only.
grant create on schema sp51 to sp51_guard, sp51_projection, sp51_worker;
alter function sp51.can_read() owner to sp51_guard;
alter function sp51.active_drivers() owner to sp51_guard;
alter function sp51.archive_versions() owner to sp51_projection;
alter function sp51.catalog() owner to sp51_projection;
alter function sp51.project_archive(uuid,date) owner to sp51_projection;
alter function sp51.run() owner to sp51_worker;
revoke create on schema sp51 from sp51_guard, sp51_projection, sp51_worker;
revoke sp51_worker, sp51_projection, sp51_guard from current_user;

commit;
