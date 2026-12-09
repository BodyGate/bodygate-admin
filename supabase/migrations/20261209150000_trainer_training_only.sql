-- Gli istruttori (ruolo "trainer") possono usare solo il Training.
-- Resta l'unico permesso manage_training; tutti gli altri vengono tolti.
-- Idempotente: si puo' rieseguire senza effetti ulteriori.

do $$
declare
  trainer_id uuid;
  training_id uuid;
begin
  select id into trainer_id from public.staff_roles where role_key = 'trainer';
  select id into training_id from public.staff_permissions where permission_key = 'manage_training';

  if trainer_id is null or training_id is null then
    raise notice 'Ruolo trainer o permesso manage_training non trovati: nessuna modifica.';
    return;
  end if;

  delete from public.staff_role_permissions
  where role_id = trainer_id
    and permission_id <> training_id;

  insert into public.staff_role_permissions (role_id, permission_id)
  select trainer_id, training_id
  where not exists (
    select 1 from public.staff_role_permissions
    where role_id = trainer_id and permission_id = training_id
  );
end $$;
