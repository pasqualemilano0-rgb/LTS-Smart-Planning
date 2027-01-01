-- SP69/71: compatibilità Multipresa V2 (3–20 prese), solo proiezione e aggregati.
-- Applicare soltanto con proiezione SP69 vuota e sincronizzazione inattiva.
-- Nessun cambiamento a dati sorgente, ACL LTS, grant RPC, flag, cron o Pages.
begin;
do $$ begin
  if exists(select 1 from sp69.control where enabled or generation<>0)
    or exists(select 1 from sp71.controllo where manuale or h24)
    or exists(select 1 from sp69.events) or exists(select 1 from sp69.archives)
    or exists(select 1 from sp69.items) or exists(select 1 from sp69.runs)
    or exists(select 1 from sp71.accessi where attivo)
  then raise exception 'SP69/SP71 devono essere inattivi e le proiezioni vuote; nessuna cancellazione automatica'; end if;
end $$;
alter table sp69.events add column extra_sites jsonb not null default '[]'::jsonb check (jsonb_typeof(extra_sites)='array' and jsonb_array_length(extra_sites)<=18);

create function sp69.project_v2(p_driver uuid)
returns table (trip_id text, day date, c text, l text, c2 text, l2 text, s text[], tot bigint, manca boolean, noto boolean, fp text, extra_sites jsonb)
language plpgsql stable security definer set search_path = pg_catalog as $$
declare doc jsonb;
begin
  select a.payload into doc from public.lts_account_archives a where a.user_id = p_driver;
  if doc is null then return; end if;
  if jsonb_typeof(doc->'trips') is distinct from 'array' then raise exception using errcode = 'P6901', message = 'ARCHIVIO_INCOMPLETO'; end if;
  if jsonb_array_length(doc->'trips') > 25000 then raise exception using errcode = 'P6902', message = 'LIMITE_PILOTA'; end if;
  -- Multipresa V2: reject inconsistent new-format archives, never silently undercount.
  if exists (
    select 1 from jsonb_array_elements(doc->'trips') t(x)
    where x ? 'extraPickups' and (
      jsonb_typeof(x->'extraPickups') is distinct from 'array'
      or jsonb_array_length(case when jsonb_typeof(x->'extraPickups')='array' then x->'extraPickups' else '[]'::jsonb end)>18
      or (jsonb_array_length(case when jsonb_typeof(x->'extraPickups')='array' then x->'extraPickups' else '[]'::jsonb end)>0
        and (sp69.norm(x->>'secondClient')='' or sp69.norm(x->>'secondCity')='' or (x ? 'sumPickupFares' and jsonb_typeof(x->'sumPickupFares') is distinct from 'boolean')))
      or exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(x->'extraPickups')='array' then x->'extraPickups' else '[]'::jsonb end) r(p)
        where jsonb_typeof(p) is distinct from 'object'
          or jsonb_typeof(p->'id') is distinct from 'string' or not coalesce(length(btrim(p->>'id')) between 1 and 128,false)
          or jsonb_typeof(p->'client') is distinct from 'string' or not coalesce(length(sp69.norm(p->>'client')) between 1 and 500,false)
          or jsonb_typeof(p->'city') is distinct from 'string' or not coalesce(length(sp69.norm(p->>'city')) between 1 and 500,false)
          or not sp69.cents_ok(p->'fareCents')
          or case when jsonb_typeof(p->'fareCents')='number' then (p->>'fareCents')::numeric>99999999 else false end
      ) or (select count(*)<>count(distinct btrim(p->>'id')) from jsonb_array_elements(case when jsonb_typeof(x->'extraPickups')='array' then x->'extraPickups' else '[]'::jsonb end) r(p))
    )
  ) then raise exception using errcode='P6901', message='MULTIPRESA_INCOMPLETA'; end if;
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
      || case when coalesce(b.x->>'secondCity', '') <> '' and b.x->'sumPickupFares' is distinct from 'false'::jsonb then array(select sp69.cents(p->'fareCents') from jsonb_array_elements(coalesce(b.x->'extraPickups', '[]'::jsonb)) r(p)) else '{}'::bigint[] end
      || array(select sp69.cents(b.x->'extraCents'->e) from unnest(b.s) e where e <> 'sabatoTrasferta' or b.owner) as p
    from sab b
  ), fin as (
    select q.id, q.day, sp69.norm(q.x->>'client') as c, sp69.norm(q.x->>'city') as l,
      case when q.has2 then sp69.norm(q.x->>'secondClient') else '' end as c2, case when q.has2 then sp69.norm(q.x->>'secondCity') else '' end as l2,
      q.s, (select coalesce(sum(v), 0) from unnest(q.p) v)::bigint as tot, exists (select 1 from unnest(q.p) v where v is null) as manca,
      exists (select 1 from unnest(q.p) v where v is not null) as noto,
      coalesce((select jsonb_agg(jsonb_build_object('c',sp69.norm(p->>'client'),'l',sp69.norm(p->>'city')) order by ord) from jsonb_array_elements(coalesce(q.x->'extraPickups','[]'::jsonb)) with ordinality r(p,ord)),'[]'::jsonb) as more_sites
    from parti q
  )
  select f.id, f.day, f.c, f.l, f.c2, f.l2, f.s, f.tot, f.manca, f.noto,
    case when f.more_sites='[]'::jsonb then md5(concat_ws('|', f.day, f.c, f.l, f.c2, f.l2, array_to_string(f.s, ','), f.tot, f.manca, f.noto))
      else md5(concat_ws('|', f.day, f.c, f.l, f.c2, f.l2, array_to_string(f.s, ','), f.tot, f.manca, f.noto, f.more_sites::text)) end, f.more_sites from fin f;
end;
$$;

revoke all on function sp69.project_v2(uuid) from public, anon, authenticated, service_role;
grant execute on function sp69.project_v2(uuid) to sp69_worker;
grant sp69_projection to current_user with set true;
grant create on schema sp69 to sp69_projection;
alter function sp69.project_v2(uuid) owner to sp69_projection;
revoke create on schema sp69 from sp69_projection;
revoke sp69_projection from current_user;

create or replace function sp69.run_at(p_now timestamptz) returns text language plpgsql security invoker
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
  create temp table if not exists sp69_new (trip_id text, day date, c text, l text, c2 text, l2 text, s text[], tot bigint, manca boolean, noto boolean, fp text, extra_sites jsonb) on commit drop;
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
            truncate sp69_new; insert into sp69_new select * from sp69.project_v2(v.driver_id);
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
        insert into sp69.events(driver_id,trip_id,day,c,l,c2,l2,s,tot,manca,noto,fp,extra_sites) select v.driver_id,x.trip_id,x.day,x.c,x.l,x.c2,x.l2,x.s,x.tot,x.manca,x.noto,x.fp,x.extra_sites from sp69_new x
          where prior.retention_days is null or x.day >= day_utc - prior.retention_days
          on conflict (driver_id, trip_id) do update set day = excluded.day, c = excluded.c, l = excluded.l, c2 = excluded.c2, l2 = excluded.l2,
            s = excluded.s, tot = excluded.tot, manca = excluded.manca, noto = excluded.noto, fp = excluded.fp, extra_sites = excluded.extra_sites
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

create or replace function sp69.memoria() returns jsonb language sql stable set search_path = pg_catalog as $$
  with e as (select e.*, a.active from sp69.events e join sp69.archives a using (driver_id)),
  dd as (select driver_id, day, sum(tot) t, bool_or(manca) m from e group by 1, 2),
  mm as (select driver_id, date_trunc('month', day) mo, sum(tot) t, bool_or(manca) m from e group by 1, 2),
  sedi as (select c, l from e union select c2, l2 from e where l2 <> '' union select p->>'c', p->>'l' from e cross join lateral jsonb_array_elements(e.extra_sites) r(p)),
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

commit;
