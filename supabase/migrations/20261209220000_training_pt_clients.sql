-- Clienti PT: persone seguite da un istruttore che NON sono iscritte in palestra.
-- Hanno solo i dati minimi per la scheda; se poi si iscrivono si collegano al
-- cliente (customers) e le loro schede passano all'iscritto.
-- Idempotente: si puo' rieseguire senza effetti ulteriori.

create table if not exists public.pt_clients (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (length(btrim(first_name)) > 0),
  last_name text,
  phone text,
  email text,
  notes text,
  -- compilato quando la persona diventa iscritta in palestra
  customer_id uuid references public.customers(id) on delete set null,
  is_active boolean not null default true,
  created_by text,
  created_at timestamptz not null default now()
);

create index if not exists pt_clients_customer_id_idx on public.pt_clients (customer_id) where customer_id is not null;
create index if not exists pt_clients_name_idx on public.pt_clients (lower(first_name), lower(last_name));

-- Come le altre tabelle: nessun accesso diretto dal browser, solo API server (service role).
alter table public.pt_clients enable row level security;
revoke all on public.pt_clients from anon, authenticated;

alter table public.training_programs
  add column if not exists pt_client_id uuid references public.pt_clients(id) on delete restrict;

create index if not exists training_programs_pt_client_id_idx on public.training_programs (pt_client_id) where pt_client_id is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'training_programs_one_client_check') then
    alter table public.training_programs
      add constraint training_programs_one_client_check
      check (not (customer_id is not null and pt_client_id is not null));
  end if;
end $$;

-- Salvataggio atomico: la scheda e' di un iscritto (customer_id) oppure di un cliente PT (pt_client_id).
create or replace function public.save_training_program_atomic(payload jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  pid uuid;
  day_item jsonb;
  ex_item jsonb;
  new_day_id uuid;
  d_idx int := 0;
  e_idx int;
  cust uuid := nullif(payload->>'customer_id', '')::uuid;
  pt uuid := nullif(payload->>'pt_client_id', '')::uuid;
begin
  if cust is null and pt is null then raise exception 'customer_id or pt_client_id required'; end if;
  if cust is not null and pt is not null then raise exception 'customer_id and pt_client_id are mutually exclusive'; end if;
  if coalesce(payload->>'title', '') = '' then raise exception 'title required'; end if;

  if coalesce(payload->>'program_id', '') = '' then
    insert into public.training_programs (customer_id, pt_client_id, title, goal, description, coach_name, level, starts_at, ends_at, is_active)
    values (
      cust, pt, payload->>'title',
      nullif(payload->>'goal', ''), nullif(payload->>'description', ''), nullif(payload->>'coach_name', ''),
      nullif(payload->>'level', ''), nullif(payload->>'starts_at', '')::date, nullif(payload->>'ends_at', '')::date, true
    ) returning id into pid;
  else
    pid := (payload->>'program_id')::uuid;
    update public.training_programs set
      customer_id = cust,
      pt_client_id = pt,
      title = payload->>'title',
      goal = nullif(payload->>'goal', ''),
      description = nullif(payload->>'description', ''),
      coach_name = nullif(payload->>'coach_name', ''),
      level = nullif(payload->>'level', ''),
      starts_at = nullif(payload->>'starts_at', '')::date,
      ends_at = nullif(payload->>'ends_at', '')::date
    where id = pid;
    if not found then raise exception 'program % not found', pid; end if;
    delete from public.training_program_days where program_id = pid;
  end if;

  for day_item in select * from jsonb_array_elements(coalesce(payload->'days', '[]'::jsonb)) loop
    d_idx := d_idx + 1;
    insert into public.training_program_days (program_id, day_name, sort_order)
    values (pid, coalesce(nullif(day_item->>'title', ''), 'Giorno ' || d_idx), d_idx)
    returning id into new_day_id;

    e_idx := 0;
    for ex_item in select * from jsonb_array_elements(coalesce(day_item->'exercises', '[]'::jsonb)) loop
      e_idx := e_idx + 1;
      if coalesce(ex_item->>'exercise_id', '') = '' then raise exception 'exercise_id required'; end if;
      insert into public.training_day_exercises
        (day_id, exercise_id, sort_order, sets, reps, rir, rest_seconds, target_load, notes, exercise_kind, superset_with_next)
      values (
        new_day_id, (ex_item->>'exercise_id')::uuid, e_idx,
        nullif(ex_item->>'sets', ''), nullif(ex_item->>'reps', ''), nullif(ex_item->>'rir', ''),
        nullif(ex_item->>'rest_seconds', '')::int, nullif(ex_item->>'target_load', ''), nullif(ex_item->>'notes', ''),
        nullif(ex_item->>'exercise_kind', ''), coalesce((ex_item->>'superset_with_next')::boolean, false)
      );
    end loop;
  end loop;

  return pid;
end;
$function$;

-- Come per le altre funzioni (migrazione 20260901...): non eseguibile dai ruoli pubblici.
revoke all on function public.save_training_program_atomic(jsonb) from public, anon, authenticated;
