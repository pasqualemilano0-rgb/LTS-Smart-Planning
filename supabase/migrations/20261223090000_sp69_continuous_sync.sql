-- LTS Smart Planning V6.9 — Continuous Sync H24 (Fase 1). NON APPLICARE senza approvazione separata:
-- crea ruoli, grant e policy di sola lettura sulle tabelle sorgente del Registro (modifica infrastrutturale).
-- Job spento (control.enabled = false), nessun Cron installato o pianificato da questo file.
-- Riusa il disegno V5.1 (sp51) con i contratti V6.7.1: memoria con parità memoria67.mjs, elenco autorevole,
-- revisioni/firme, riduzioni confermate solo da una nuova lettura in un ciclo successivo.
begin;

create role sp69_runner login password null noinherit;
alter role sp69_runner set default_transaction_isolation = 'repeatable read';
alter role sp69_runner set statement_timeout = '30s';
alter role sp69_runner set lock_timeout = '2s';
create role sp69_worker nologin noinherit;
create role sp69_projection nologin noinherit;
create role sp69_guard nologin noinherit;
grant sp69_worker, sp69_projection, sp69_guard to current_user with set true;

create schema sp69;
revoke all on schema sp69 from public;
grant usage on schema sp69 to sp69_runner, sp69_worker, sp69_projection, sp69_guard, authenticated;
grant select (user_id, role, enabled, removed_at) on public.lts_account_access to sp69_projection, sp69_guard;
grant select (user_id, revision, updated_at, payload) on public.lts_account_archives to sp69_projection;
grant select (id, client, city, cents, revision, updated_at) on public.lts_company_tariffs to sp69_projection;
grant select (service_key, cents, revision, updated_at) on public.lts_company_extra_rates to sp69_projection;
grant select (id, name, city, address, maps_url) on public.lts_shared_maps_customers to sp69_projection;
grant select (id, name, city, address) on public.lts_shared_customers_manual to sp69_projection;
grant execute on function public.lts_admin_verified_totp_factor(uuid) to sp69_guard;
grant execute on function public.lts_session_is_active(uuid, uuid) to sp69_guard;

-- Autisti autorizzati: non rimossi. Attivi = pianificazione e storico; disabilitati = solo storico; rimossi = revocati.
create policy sp69_projection_access on public.lts_account_access for select to sp69_projection
  using (role = 'driver' and removed_at is null);
create policy sp69_guard_access on public.lts_account_access for select to sp69_guard
  using ((role = 'driver' and removed_at is null) or user_id::text = (select case when pg_input_is_valid(nullif(current_setting('request.jwt.claims', true), ''), 'jsonb') then nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub' end));
create policy sp69_projection_archives on public.lts_account_archives for select to sp69_projection
  using (user_id in (select a.user_id from public.lts_account_access a));
create policy sp69_projection_tariffs on public.lts_company_tariffs for select to sp69_projection using (true);
create policy sp69_projection_extras on public.lts_company_extra_rates for select to sp69_projection using (true);
create policy sp69_projection_maps on public.lts_shared_maps_customers for select to sp69_projection using (true);
create policy sp69_projection_manual on public.lts_shared_customers_manual for select to sp69_projection using (true);

create sequence sp69.lettura;
create table sp69.control (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  retention_days integer check (retention_days is null or retention_days >= 90),
  generation bigint not null default 0,
  last_slot timestamptz, last_ok timestamptz, last_attempt timestamptz, anomaly text
);
insert into sp69.control default values;
create table sp69.archives (
  driver_id uuid primary key, active boolean not null, revision bigint, updated_at timestamptz,
  sig text not null, read_id bigint not null, read_day date not null, n integer not null,
  pend_rev bigint, pend_sig text, pend_read bigint
);
create table sp69.events (
  driver_id uuid not null, trip_id text not null check (length(trip_id) between 1 and 200), day date not null,
  c text not null, l text not null, c2 text not null, l2 text not null, s text[] not null,
  tot bigint not null, manca boolean not null, noto boolean not null, fp text not null,
  primary key (driver_id, trip_id)
);
create table sp69.items (
  key text primary key, kind text not null check (kind in ('driver','site','tariff','extra')),
  driver_id uuid, data jsonb not null check (octet_length(data::text) <= 2048)
);
create index sp69_items_driver on sp69.items (driver_id);
create table sp69.runs (
  slot timestamptz primary key, ended_at timestamptz not null, read_id bigint not null,
  archives_read integer not null, problems integer not null, anomaly text
);

create function sp69.norm(v text) returns text language sql immutable set search_path = pg_catalog as $$
  select upper(regexp_replace(btrim(normalize(coalesce(v, ''), nfc), E' \t\n\r\f\v'), '\s+', ' ', 'g'))
$$;
create function sp69.cents_ok(v jsonb) returns boolean language sql immutable set search_path = pg_catalog as $$
  select v is null or jsonb_typeof(v) = 'null' or (jsonb_typeof(v) = 'number' and (v::text)::numeric = trunc((v::text)::numeric)
    and (v::text)::numeric between 0 and 9007199254740991)
$$;
create function sp69.cents(v jsonb) returns bigint language sql immutable set search_path = pg_catalog as $$
  select case when jsonb_typeof(v) = 'number' then (v::text)::bigint end
$$;

create function sp69.can_read() returns boolean language plpgsql stable security definer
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

-- Elenco autorevole: un solo SELECT, limite 201 (oltre 200 l'elenco non è usato per revoche).
create function sp69.drivers()
returns table (driver_id uuid, active boolean, revision bigint, updated_at timestamptz, present boolean)
language sql stable security definer set search_path = pg_catalog as $$
  select d.user_id, d.enabled, a.revision, a.updated_at, a.user_id is not null
  from public.lts_account_access d left join public.lts_account_archives a on a.user_id = d.user_id
  where d.role = 'driver' and d.removed_at is null
  limit 201;
$$;
create function sp69.profile_name(p_driver uuid) returns text language sql stable security definer set search_path = pg_catalog as $$
  select coalesce(nullif(left(btrim(concat_ws(' ', a.payload#>>'{profile,firstName}', a.payload#>>'{profile,lastName}')), 120), ''), 'Autista senza nome')
  from public.lts_account_archives a where a.user_id = p_driver
$$;
-- Firma del contenuto: calcolata solo per gli archivi da leggere o da riverificare (una volta al giorno), mai a ogni ciclo.
create function sp69.sig(p_driver uuid) returns text language sql stable security definer set search_path = pg_catalog as $$
  select md5(a.payload::text) from public.lts_account_archives a where a.user_id = p_driver
$$;

-- Proiezione minima di un archivio (parità memoria67.mjs): nessun container, telefono, nota, documento o timestamp.
-- null = archivio assente; eccezione P6901 = archivio fuori contratto (mai trattato come vuoto).
create function sp69.project(p_driver uuid)
returns table (trip_id text, day date, c text, l text, c2 text, l2 text, s text[], tot bigint, manca boolean, noto boolean, fp text)
language plpgsql stable security definer set search_path = pg_catalog as $$
declare doc jsonb;
begin
  select a.payload into doc from public.lts_account_archives a where a.user_id = p_driver;
  if doc is null then return; end if;
  if jsonb_typeof(doc->'trips') is distinct from 'array' then raise exception using errcode = 'P6901', message = 'ARCHIVIO_INCOMPLETO'; end if;
  if jsonb_array_length(doc->'trips') > 25000 then raise exception using errcode = 'P6902', message = 'LIMITE_PILOTA'; end if;
  return query
  with raw as (
    select ord, x from jsonb_array_elements(doc->'trips') with ordinality r(x, ord)
  ), ok as (
    select ord, x, x->>'id' as id, (x->>'date')::date as day,
      array(select distinct e collate "C" from jsonb_array_elements_text(coalesce(nullif(x->'services', 'null'::jsonb), '[]'::jsonb)) e order by 1) as s
    from raw
    where jsonb_typeof(x) = 'object' and jsonb_typeof(x->'id') = 'string' and length(x->>'id') between 1 and 200
      and coalesce(x->>'date' ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$' and pg_input_is_valid(x->>'date', 'date'), false)
      and sp69.norm(x->>'client') <> '' and sp69.norm(x->>'city') <> ''
      and jsonb_typeof(coalesce(nullif(x->'services', 'null'::jsonb), '[]'::jsonb)) = 'array'
      and not exists (select 1 from jsonb_array_elements(coalesce(nullif(x->'services', 'null'::jsonb), '[]'::jsonb)) e
        where jsonb_typeof(e) <> 'string' or e #>> '{}' not in ('facchinaggioBilico','facchinaggioReefer','reefer','adr','pernotto','sabatoPorto','sabatoTrasferta','preOrario')
          or not sp69.cents_ok(x->'extraCents'->(e #>> '{}')))
      and sp69.cents_ok(x->'fareCents') and sp69.cents_ok(x->'secondFareCents')
  ), uno as (
    select distinct on (id collate "C") * from ok order by id collate "C", ord
  ), sab as (
    select u.*, 'sabatoTrasferta' = any(u.s) and row_number() over (partition by u.day, 'sabatoTrasferta' = any(u.s)
      order by (u.x->'extraCents'->'sabatoTrasferta') is not null and jsonb_typeof(u.x->'extraCents'->'sabatoTrasferta') <> 'null' desc,
        coalesce(u.x->>'createdAt', '') collate "C", u.id collate "C") = 1 as owner
    from uno u
  ), parti as (
    select b.*, coalesce(b.x->>'secondCity', '') <> '' as has2,
      array[sp69.cents(b.x->'fareCents')]
      || case when coalesce(b.x->>'secondCity', '') <> '' and b.x->'sumPickupFares' is distinct from 'false'::jsonb then array[sp69.cents(b.x->'secondFareCents')] else '{}'::bigint[] end
      || array(select sp69.cents(b.x->'extraCents'->e) from unnest(b.s) e where e <> 'sabatoTrasferta' or b.owner) as p
    from sab b
  ), fin as (
    select q.id, q.day, sp69.norm(q.x->>'client') as c, sp69.norm(q.x->>'city') as l,
      case when q.has2 then sp69.norm(q.x->>'secondClient') else '' end as c2, case when q.has2 then sp69.norm(q.x->>'secondCity') else '' end as l2,
      q.s, (select coalesce(sum(v), 0) from unnest(q.p) v)::bigint as tot, exists (select 1 from unnest(q.p) v where v is null) as manca,
      exists (select 1 from unnest(q.p) v where v is not null) as noto
    from parti q
  )
  select f.id, f.day, f.c, f.l, f.c2, f.l2, f.s, f.tot, f.manca, f.noto,
    md5(concat_ws('|', f.day, f.c, f.l, f.c2, f.l2, array_to_string(f.s, ','), f.tot, f.manca, f.noto)) from fin f;
end;
$$;

create function sp69.catalog()
returns table (key text, kind text, data jsonb)
language sql stable security definer set search_path = pg_catalog as $$
  with sedi as (
    (select 'site:maps:' || m.id as key, m.name, m.city, coalesce(m.address, '') as address, coalesce(m.maps_url, '') as maps_url, 'maps' as fonte from public.lts_shared_maps_customers m)
    union all
    (select 'site:manual:' || m.id, m.name, m.city, m.address, '', 'manual' from public.lts_shared_customers_manual m)
  )
  (select s.key, 'site', jsonb_build_object('name', s.name, 'city', s.city, 'address', left(s.address, 1000),
     'mapsUrl', case when s.maps_url ~ '^https://(maps\.app\.goo\.gl|(www\.)?google\.[a-z.]+/maps)/' then s.maps_url else '' end, 'fonte', s.fonte,
     'omonimo', count(*) over (partition by sp69.norm(s.name), sp69.norm(s.city)) > 1)
   from sedi s)
  union all
  (select 'tariff:' || t.id, 'tariff', jsonb_build_object('id', t.id, 'client', t.client, 'city', t.city, 'cents', t.cents, 'revision', t.revision, 'updatedAt', t.updated_at)
   from public.lts_company_tariffs t)
  union all
  (select 'extra:' || x.service_key, 'extra', jsonb_build_object('serviceKey', x.service_key, 'cents', x.cents, 'revision', x.revision, 'updatedAt', x.updated_at)
   from public.lts_company_extra_rates x
   where x.service_key in ('facchinaggioBilico','facchinaggioReefer','reefer','adr','pernotto','sabatoPorto','sabatoTrasferta','preOrario'));
$$;

-- Riepilogo della memoria (stessi campi e regole di memoria67.summary: denominatori su giornate/mesi con viaggi, null ≠ 0).
create function sp69.memoria() returns jsonb language sql stable set search_path = pg_catalog as $$
  with e as (select e.*, a.active from sp69.events e join sp69.archives a using (driver_id)),
  dd as (select driver_id, day, sum(tot) t, bool_or(manca) m from e group by 1, 2),
  mm as (select driver_id, date_trunc('month', day) mo, sum(tot) t, bool_or(manca) m from e group by 1, 2),
  sedi as (select c, l from e union select c2, l2 from e where l2 <> ''),
  k as (select count(*) n, coalesce(sum(tot), 0) cent, count(*) filter (where manca) manc, count(*) filter (where not noto) senza from e)
  select jsonb_build_object(
    'viaggi', k.n, 'autisti', (select count(distinct driver_id) from e where active),
    'autistiInattivi', (select count(distinct driver_id) from e where not active), 'viaggiInattivi', (select count(*) from e where not active),
    'dal', (select min(day) from e), 'al', (select max(day) from e), 'giorniConDati', (select count(distinct day) from e),
    'autistaGiorni', (select count(*) from dd), 'clienti', (select count(distinct c) from sedi), 'localita', (select count(distinct l) from sedi),
    'importoRegistrato', case when k.n > 0 and k.senza = k.n then null else k.cent end, 'importiMancanti', k.manc, 'senzaImporto', k.senza,
    'mediaGiornoAutista', case when k.n = 0 or k.senza = k.n then null else round(k.cent::numeric / (select count(*) from dd)) end,
    'giorniObiettivo', (select count(*) from dd where t >= 3500), 'giornateIncomplete', (select count(*) from dd where m),
    'mesiObiettivo', (select count(*) from mm where t >= 98000), 'autistaMesi', (select count(*) from mm), 'mesiIncompleti', (select count(*) from mm where m),
    'perGiornoSettimana', (select jsonb_agg((select count(*) from e where extract(dow from day) = g) order by o) from unnest(array[1,2,3,4,5,6,0]) with ordinality u(g, o)),
    'minutiDedotti', 0)
  from k;
$$;

do $$
declare t text;
begin
  foreach t in array array['control','archives','events','items','runs'] loop
    execute format('alter table sp69.%I enable row level security', t);
    execute format('alter table sp69.%I force row level security', t);
    execute format('create policy worker on sp69.%I to sp69_worker using (true) with check (true)', t);
  end loop;
end;
$$;
grant select on sp69.control, sp69.items, sp69.events, sp69.archives to authenticated;
grant select on sp69.control to sp69_worker;
grant update (generation, last_slot, last_ok, last_attempt, anomaly) on sp69.control to sp69_worker;
grant select, insert, update, delete on sp69.archives, sp69.events, sp69.items, sp69.runs to sp69_worker;
grant usage on sequence sp69.lettura to sp69_worker;
create policy read_control on sp69.control for select to authenticated using ((select sp69.can_read()));
create policy read_items on sp69.items for select to authenticated using ((select sp69.can_read()));
create policy read_events on sp69.events for select to authenticated using ((select sp69.can_read()));
create policy read_archives on sp69.archives for select to authenticated using ((select sp69.can_read()));

create function sp69.run_at(p_now timestamptz) returns text language plpgsql security invoker
set search_path = pg_catalog as $$
declare
  slot_now timestamptz := date_bin(interval '15 minutes', p_now, timestamptz '2000-01-01 00:00Z');
  day_utc date := (p_now at time zone 'UTC')::date;
  prior sp69.control%rowtype; rid bigint; v record; prev sp69.archives%rowtype;
  n_new integer; revoked boolean := false; changed boolean := false; reads integer := 0; daily integer := 0;
  outcome text; affected integer; issue text; sg text; nm text;
  p_ids uuid[] := '{}'; p_revs bigint[] := '{}'; p_sigs text[] := '{}';
begin
  if current_setting('transaction_isolation') not in ('repeatable read','serializable') then
    raise exception 'Il job richiede uno snapshot REPEATABLE READ';
  end if;
  if not pg_try_advisory_xact_lock(690015, 1) then return 'occupato'; end if;
  select * into strict prior from sp69.control;
  if not prior.enabled then return 'disattivato'; end if;
  if prior.last_slot is not null and prior.last_slot >= slot_now then return 'gia_eseguito'; end if;
  rid := nextval('sp69.lettura');
  create temp table if not exists sp69_list (driver_id uuid primary key, active boolean, revision bigint, updated_at timestamptz, present boolean) on commit drop;
  create temp table if not exists sp69_new (trip_id text, day date, c text, l text, c2 text, l2 text, s text[], tot bigint, manca boolean, noto boolean, fp text) on commit drop;
  truncate sp69_list;
  insert into sp69_list select * from sp69.drivers();
  if (select count(*) from sp69_list) > 200 then
    outcome := 'LIMITE_PILOTA';
  else
    -- Revoche sempre applicate: autisti assenti dall'elenco autorevole (rimossi o non più autisti).
    delete from sp69.events e where not exists (select 1 from sp69_list l where l.driver_id = e.driver_id);
    revoked := found;
    delete from sp69.items i where i.driver_id is not null and not exists (select 1 from sp69_list l where l.driver_id = i.driver_id);
    revoked := revoked or found;
    delete from sp69.archives a where not exists (select 1 from sp69_list l where l.driver_id = a.driver_id);
    -- Scomparsa autorevole dell'archivio (autista ancora autorizzato, archivio rimosso nel Registro): storico derivato rimosso, l'autista resta nel roster con archivio = false.
    delete from sp69.events e using sp69_list l where l.driver_id = e.driver_id and not l.present;
    revoked := revoked or found;
    delete from sp69.archives a using sp69_list l where l.driver_id = a.driver_id and not l.present;
    -- Nuova generazione solo se TUTTI gli archivi da leggere sono coerenti: altrimenti nulla di parziale (sottotransazione annullata).
    begin
      for v in
        select l.*, a.driver_id is null or (a.revision, a.updated_at) is distinct from (l.revision, l.updated_at) or a.pend_rev is not null as must
        from sp69_list l left join sp69.archives a using (driver_id)
        where l.present and (a.driver_id is null or (a.revision, a.updated_at) is distinct from (l.revision, l.updated_at)
          or a.pend_rev is not null or a.read_day is distinct from day_utc or a.active is distinct from l.active)
        order by 6 desc, a.read_day nulls first, l.driver_id
      loop
        select * into prev from sp69.archives where driver_id = v.driver_id;
        sg := sp69.sig(v.driver_id);
        if prev.driver_id is not null and not v.must and prev.sig = sg then
          update sp69.archives set read_day = day_utc, read_id = rid, active = v.active where driver_id = v.driver_id;
          changed := changed or prev.active is distinct from v.active;
          continue;
        end if;
        if not v.must then exit when daily >= 40; daily := daily + 1; end if;
        reads := reads + 1; issue := null;
        if prev.driver_id is not null and prev.revision is not null and (v.revision is null or v.revision < prev.revision) then issue := 'revisione precedente';
        elsif prev.driver_id is not null and v.revision = prev.revision and sg <> prev.sig and prev.pend_rev is null then issue := 'revisione incoerente';
        end if;
        if issue is null then
          begin
            truncate sp69_new; insert into sp69_new select * from sp69.project(v.driver_id);
          exception when sqlstate 'P6901' then issue := 'incompleto';
          end;
        end if;
        if issue is null then
          select count(*) into n_new from sp69_new;
          if prev.driver_id is not null and prev.n >= 10 and n_new < prev.n * 0.5
            and not (prev.pend_rev is not distinct from v.revision and prev.pend_sig = sg and prev.pend_read < rid) then
            p_ids := p_ids || v.driver_id; p_revs := p_revs || v.revision; p_sigs := p_sigs || sg;
            issue := 'riduzione anomala';
          end if;
        end if;
        if issue is not null then outcome := coalesce(outcome, upper(replace(issue, ' ', '_'))); continue; end if;
        delete from sp69.events e where e.driver_id = v.driver_id and not exists (select 1 from sp69_new x where x.trip_id = e.trip_id);
        insert into sp69.events select v.driver_id, x.* from sp69_new x
          where prior.retention_days is null or x.day >= day_utc - prior.retention_days
          on conflict (driver_id, trip_id) do update set day = excluded.day, c = excluded.c, l = excluded.l, c2 = excluded.c2, l2 = excluded.l2,
            s = excluded.s, tot = excluded.tot, manca = excluded.manca, noto = excluded.noto, fp = excluded.fp
          where sp69.events.fp is distinct from excluded.fp;
        insert into sp69.archives values (v.driver_id, v.active, v.revision, v.updated_at, sg, rid, day_utc, n_new, null, null, null)
          on conflict (driver_id) do update set active = excluded.active, revision = excluded.revision, updated_at = excluded.updated_at, sig = excluded.sig,
            read_id = excluded.read_id, read_day = excluded.read_day, n = excluded.n, pend_rev = null, pend_sig = null, pend_read = null;
        nm := sp69.profile_name(v.driver_id);
        insert into sp69.items values ('driver:' || v.driver_id, 'driver', v.driver_id, jsonb_build_object('id', v.driver_id, 'name', nm))
          on conflict (key) do update set data = sp69.items.data || jsonb_build_object('name', nm);
        changed := true;
      end loop;
      if outcome is not null then raise exception using errcode = 'P6903', message = outcome; end if;
      -- Tutti gli autisti autorizzati, anche senza archivio: attivi = pianificazione, disabilitati = solo storico.
      with up as (insert into sp69.items (key, kind, driver_id, data)
        select 'driver:' || l.driver_id, 'driver', l.driver_id, jsonb_build_object('id', l.driver_id, 'name', coalesce(i.data->>'name', 'Autista senza nome'),
          'status', case when l.active then 'active' else 'disabled' end, 'archivio', l.present)
        from sp69_list l left join sp69.items i on i.key = 'driver:' || l.driver_id
        on conflict (key) do update set data = excluded.data where sp69.items.data is distinct from excluded.data returning 1)
      select count(*) into affected from up;
      changed := changed or affected > 0;
      if prior.retention_days is not null then delete from sp69.events where day < day_utc - prior.retention_days; changed := changed or found; end if;
      with cat as materialized (select * from sp69.catalog()),
      removed as (delete from sp69.items i where i.kind in ('site','tariff','extra') and not exists (select 1 from cat c where c.key = i.key) returning 1),
      saved as (insert into sp69.items (key, kind, data) select key, kind, data from cat
        on conflict (key) do update set data = excluded.data where sp69.items.data is distinct from excluded.data returning 1)
      select (select count(*) from removed) + (select count(*) from saved) into affected;
      changed := changed or affected > 0;
      if (select count(*) from sp69.items) > 4000 or (select count(*) from sp69.events) > 60000
        or (select sum(pg_total_relation_size(x)) from unnest(array['sp69.control'::regclass,'sp69.items'::regclass,'sp69.archives'::regclass,'sp69.events'::regclass,'sp69.runs'::regclass]) x) > 50000000 then
        raise exception using errcode = 'P6902', message = 'LIMITE_PILOTA';
      end if;
    exception
      when sqlstate 'P6903' then changed := false;
      when sqlstate 'P6902' or check_violation then changed := false; outcome := 'LIMITE_PILOTA';
      when serialization_failure or deadlock_detected or query_canceled or lock_not_available then raise;
      when others then changed := false; outcome := 'ERRORE_SINCRONIZZAZIONE';
    end;
    -- Riduzioni sospette: segnate anche se la generazione è annullata, confermate solo da una nuova lettura in un ciclo successivo.
    update sp69.archives a set pend_rev = x.r, pend_sig = x.s, pend_read = rid
      from unnest(p_ids, p_revs, p_sigs) x(i, r, s)
      where a.driver_id = x.i and (a.pend_sig is distinct from x.s or a.pend_rev is distinct from x.r);
  end if;
  -- Puntatore di generazione nella stessa transazione; con anomalie resta lo snapshot precedente (meno le revoche), marcato obsoleto.
  update sp69.control set generation = generation + case when changed or revoked then 1 else 0 end,
    last_ok = case when outcome is null then p_now else last_ok end, last_slot = slot_now, last_attempt = p_now, anomaly = outcome;
  insert into sp69.runs values (slot_now, p_now, rid, reads, case when outcome is null then 0 else 1 end, outcome);
  delete from sp69.runs where slot < slot_now - interval '30 days';
  return coalesce(outcome, 'ok');
end;
$$;

create function sp69.run() returns text language sql security definer
set search_path = pg_catalog as $$ select sp69.run_at(statement_timestamp()) $$;

-- Lettura client: generazione coerente, pagine da 8 righe, memoria solo aggregata, ritardo dichiarato.
create function public.sp69_snapshot(p_version bigint default null, p_after text default null)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog as $$
declare state sp69.control%rowtype; page jsonb := '[]'::jsonb; next_key text;
begin
  if sp69.can_read() is distinct from true then raise exception using errcode = '42501', message = 'Sessione LTS non autorizzata'; end if;
  select * into strict state from sp69.control;
  if p_after is not null and (p_version is null or length(p_after) > 150) then raise exception using errcode = '22023', message = 'Cursore non valido'; end if;
  if p_after is not null and p_version is distinct from state.generation then raise exception using errcode = 'PT409', message = 'Generazione aggiornata'; end if;
  if state.enabled and state.generation > 0 and (p_after is not null or p_version is distinct from state.generation) then
    with cand as materialized (select i.key, i.kind, i.data from sp69.items i where p_after is null or i.key > p_after order by i.key limit 9),
    first_page as (select * from cand order by key limit 8)
    select coalesce(jsonb_agg(to_jsonb(p) order by p.key), '[]'::jsonb), case when (select count(*) from cand) > 8 then max(p.key) end
    into page, next_key from first_page p;
  end if;
  return jsonb_build_object('version', state.generation, 'enabled', state.enabled, 'lastOk', state.last_ok, 'lastAttempt', state.last_attempt,
    'anomaly', state.anomaly, 'rows', page, 'next', next_key, 'unchanged', p_after is null and p_version = state.generation,
    'memory', case when p_after is null and state.generation > 0 then sp69.memoria() end);
end;
$$;

revoke all on all functions in schema sp69 from public;
revoke all on function public.sp69_snapshot(bigint, text) from public, anon, service_role;
grant execute on function sp69.norm(text), sp69.cents_ok(jsonb), sp69.cents(jsonb) to sp69_projection, sp69_worker, authenticated;
grant execute on function public.sp69_snapshot(bigint, text), sp69.can_read(), sp69.memoria() to authenticated;
grant execute on function sp69.drivers(), sp69.sig(uuid), sp69.profile_name(uuid), sp69.catalog(), sp69.project(uuid), sp69.run_at(timestamptz), sp69.memoria() to sp69_worker;
grant execute on function sp69.run() to sp69_runner;
grant create on schema sp69 to sp69_guard, sp69_projection, sp69_worker;
alter function sp69.can_read() owner to sp69_guard;
alter function sp69.drivers() owner to sp69_projection;
alter function sp69.catalog() owner to sp69_projection;
alter function sp69.sig(uuid) owner to sp69_projection;
alter function sp69.profile_name(uuid) owner to sp69_projection;
alter function sp69.project(uuid) owner to sp69_projection;
alter function sp69.run() owner to sp69_worker;
revoke create on schema sp69 from sp69_guard, sp69_projection, sp69_worker;
revoke sp69_worker, sp69_projection, sp69_guard from current_user;

commit;
