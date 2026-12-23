-- LTS Smart Planning V7.1 — Direct Sync: accesso autonomo, indipendente dal ruolo LTS Admin. NON APPLICARE senza approvazione separata.
-- Richiede sp69 (20261223090000). Non modifica tabelle, funzioni, policy o dati del Registro Viaggi; non attiva job, Cron o D1.
-- Accesso: account Supabase Auth dedicato + TOTP verificato + sessione aal2 viva + permesso Smart Planning attivo (sp71.accessi), per ambiti.
-- Client: un'unica API di sola lettura (public.sp71_snapshot) su proiezioni sp69; nessuna lettura diretta di tabelle sp69 o sorgenti.
-- Aggiornamento: manuale server-side (sp71.aggiorna, max 1 per slot di 15 minuti) e H24 (sp69.run via Cron), entrambi spenti.
begin;

create role sp71_reader nologin noinherit;
create role sp71_operatore nologin noinherit;
grant sp71_reader, sp69_worker to current_user with set true;

create schema sp71;
revoke all on schema sp71 from public;
grant usage on schema sp71 to authenticated, sp71_operatore, sp69_worker, sp71_reader;
grant usage on schema sp69 to sp71_reader;

create table sp71.accessi (
  user_id uuid primary key references auth.users (id) on delete cascade,
  ruolo text not null check (ruolo in ('pianificatore', 'piazzale')),
  ambiti text[] not null check (cardinality(ambiti) > 0 and ambiti <@ array['clienti', 'autisti', 'tariffe', 'storico']
    and (ruolo = 'pianificatore' or ambiti <@ array['clienti'])),
  attivo boolean not null default true,
  scade_il timestamptz, revocato_il timestamptz, sessioni_revocate_prima timestamptz,
  aggiornato_il timestamptz not null default now()
);
create table sp71.sessioni_revocate (session_id uuid primary key, user_id uuid not null, revocata_il timestamptz not null default now());
create table sp71.eventi (id bigint generated always as identity primary key, user_id uuid not null, azione text not null, dettaglio jsonb, il timestamptz not null default now());
create table sp71.controllo (singleton boolean primary key default true check (singleton), manuale boolean not null default false, h24 boolean not null default false);
insert into sp71.controllo default values;
alter table sp71.accessi enable row level security;
alter table sp71.sessioni_revocate enable row level security;
alter table sp71.eventi enable row level security;
alter table sp71.controllo enable row level security;
create policy worker on sp71.controllo for select to sp69_worker using (true);
revoke all on all tables in schema sp71 from public, anon, authenticated;
grant select on sp71.controllo to sp69_worker;

-- Ambiti della sessione corrente, null se non autorizzata. Mai il ruolo Registro: solo sp71.accessi e auth.*.
create function sp71.ambiti() returns text[] language plpgsql stable security definer set search_path = '' as $$
declare raw text := nullif(current_setting('request.jwt.claims', true), ''); c jsonb; uid uuid; sid uuid; out text[];
begin
  if raw is null or not pg_input_is_valid(raw, 'jsonb') then return null; end if;
  c := raw::jsonb;
  if jsonb_typeof(c) <> 'object' or c->>'role' is distinct from 'authenticated' or c->>'aal' is distinct from 'aal2'
    or coalesce(c->>'is_anonymous', 'false') <> 'false'
    or not pg_input_is_valid(coalesce(c->>'sub', ''), 'uuid') or not pg_input_is_valid(coalesce(c->>'session_id', ''), 'uuid') then return null; end if;
  uid := (c->>'sub')::uuid; sid := (c->>'session_id')::uuid;
  select a.ambiti into out
  from sp71.accessi a join auth.users u on u.id = a.user_id join auth.sessions s on s.id = sid and s.user_id = a.user_id
  where a.user_id = uid and a.attivo and a.revocato_il is null and (a.scade_il is null or a.scade_il > now())
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now()) and not coalesce(u.is_anonymous, false)
    and s.aal::text = 'aal2' and (s.not_after is null or s.not_after > now())
    and (a.sessioni_revocate_prima is null or s.created_at > a.sessioni_revocate_prima)
    and not exists (select 1 from sp71.sessioni_revocate r where r.session_id = sid)
    and exists (select 1 from auth.mfa_factors f where f.user_id = uid and f.factor_type::text = 'totp' and f.status::text = 'verified');
  return out;
end;
$$;

-- Gestione permessi: solo titolare (SQL server-side). Nessuna grant a ruoli client. Ogni azione è registrata.
create function sp71.concedi(p_user uuid, p_ruolo text, p_ambiti text[], p_scade timestamptz default null) returns void language sql security definer set search_path = '' as $$
  insert into sp71.accessi (user_id, ruolo, ambiti, scade_il) values (p_user, p_ruolo, p_ambiti, p_scade)
    on conflict (user_id) do update set ruolo = excluded.ruolo, ambiti = excluded.ambiti, scade_il = excluded.scade_il, attivo = true, revocato_il = null, aggiornato_il = now();
  insert into sp71.eventi (user_id, azione, dettaglio) values (p_user, 'concedi', jsonb_build_object('ruolo', p_ruolo, 'ambiti', p_ambiti, 'scade', p_scade));
$$;
create function sp71.revoca(p_user uuid) returns void language sql security definer set search_path = '' as $$
  update sp71.accessi set attivo = false, revocato_il = now(), sessioni_revocate_prima = now(), aggiornato_il = now() where user_id = p_user;
  insert into sp71.eventi (user_id, azione) values (p_user, 'revoca');
$$;
create function sp71.revoca_sessioni(p_user uuid) returns void language sql security definer set search_path = '' as $$
  update sp71.accessi set sessioni_revocate_prima = now(), aggiornato_il = now() where user_id = p_user;
  insert into sp71.eventi (user_id, azione) values (p_user, 'revoca_sessioni');
$$;
create function sp71.revoca_sessione(p_user uuid, p_session uuid) returns void language sql security definer set search_path = '' as $$
  insert into sp71.sessioni_revocate (session_id, user_id) values (p_session, p_user) on conflict do nothing;
  insert into sp71.eventi (user_id, azione, dettaglio) values (p_user, 'revoca_sessione', jsonb_build_object('session', p_session));
$$;

-- Lettura client: stessa generazione coerente e paginazione di sp69, righe e memoria filtrate per ambito. Solo aggregati, nessun evento o archivio.
create function public.sp71_snapshot(p_version bigint default null, p_after text default null)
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
    'memory', case when p_after is null and state.generation > 0 and 'storico' = any(sc) then sp69.memoria() end);
end;
$$;

-- Lettore dedicato: solo SELECT sulle proiezioni sp69 (nessun accesso alle sorgenti del Registro).
do $$
declare t text;
begin
  foreach t in array array['control', 'items', 'events', 'archives'] loop
    execute format('create policy sp71_reader on sp69.%I for select to sp71_reader using (true)', t);
    execute format('grant select on sp69.%I to sp71_reader', t);
  end loop;
end;
$$;
grant execute on function sp69.memoria() to sp71_reader;

-- Niente accesso diretto del client alle tabelle sp69 né al vecchio lettore riservato all'amministratore.
drop policy read_control on sp69.control;
drop policy read_items on sp69.items;
drop policy read_events on sp69.events;
drop policy read_archives on sp69.archives;
revoke select on sp69.control, sp69.items, sp69.events, sp69.archives from authenticated;
revoke execute on function public.sp69_snapshot(bigint, text), sp69.can_read(), sp69.memoria() from authenticated;

-- Aggiornamento manuale controllato (spento): stesso job sp69, stesse garanzie (snapshot REPEATABLE READ, slot di 15 minuti, generazione atomica).
create function sp71.aggiorna() returns text language plpgsql security definer set search_path = pg_catalog as $$
begin
  if not (select manuale from sp71.controllo) then return 'manuale_spento'; end if;
  return sp69.run_at(statement_timestamp());
end;
$$;
-- H24 (spento): il Cron chiama sp69.run(), ora subordinato anche a sp71.controllo.h24.
create or replace function sp69.run() returns text language sql security definer set search_path = pg_catalog as $$
  select case when (select h24 from sp71.controllo) then sp69.run_at(statement_timestamp()) else 'h24_spento' end
$$;

revoke all on all functions in schema sp71 from public;
revoke all on function public.sp71_snapshot(bigint, text) from public, anon, service_role;
grant execute on function public.sp71_snapshot(bigint, text) to authenticated;
grant execute on function sp71.ambiti() to sp71_reader;
grant execute on function sp71.aggiorna() to sp71_operatore;
grant create on schema sp71 to sp69_worker;
alter function public.sp71_snapshot(bigint, text) owner to sp71_reader;
alter function sp71.aggiorna() owner to sp69_worker;
revoke create on schema sp71 from sp69_worker;
revoke sp69_worker, sp71_reader from current_user;

commit;
