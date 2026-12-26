-- Selección personalizada de facultades/espacios para avisos de eventos
-- oficiales y verificados (`events_verified`).
--
-- Problema real: lugares sin carreras como Biblioteca Nicanor Parra, Aulario o
-- Centro de Deportes no pueden figurar en `profiles.faculty_id`, así que sus
-- eventos verificados u oficiales no avisaban a nadie; además, un estudiante
-- no podía seguir eventos de facultades vecinas (p. ej. Sociales o Comunicación).
--
-- Contrato de `notification_preferences.faculty_ids`:
--   - NULL           → comportamiento por defecto («Solo mi facultad», vía `profiles.faculty_id`).
--   - ARRAY['*']     → todo el campus (incluye eventos verificados sin facultad asignada).
--   - ARRAY['id', …] → solo las facultades/edificios elegidos.
--
-- Aplicar a mano en el SQL Editor de Supabase DESPUÉS de
-- `20261225000700_verify_events_and_event_push_prefs.sql`.

begin;

-- ── 1. Columna `faculty_ids` en `notification_preferences` ───────────────────
alter table public.notification_preferences
  add column if not exists faculty_ids text[] null;

alter table public.notification_preferences
  drop constraint if exists notification_preferences_faculty_ids_scope;

alter table public.notification_preferences
  add constraint notification_preferences_faculty_ids_scope
  check (
    faculty_ids is null
    or (
      category = 'events_verified'
      and array_position(faculty_ids, null) is null
      and coalesce(array_length(faculty_ids, 1), 0) <= 50
    )
  );

-- ── 2. `notify_faculty_official_event`: respeta el alcance personalizado ─────
create or replace function public.notify_faculty_official_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_persona   record;
  v_cuando    text;
  v_facultad  text;
  v_label     text;
begin
  -- Solo eventos oficiales o verificados. Un evento sin facultad sigue llegando
  -- a quienes eligieron «Todo el campus» (`'*'`).
  if new.type <> 'event'
     or not (coalesce(new.is_official, false) or new.verifier_entity_name is not null) then
    return new;
  end if;

  -- En UPDATE, solo cuando CRUZA a oficial o verificado (evita repetir avisos al editar).
  if tg_op = 'UPDATE'
     and (coalesce(old.is_official, false) or old.verifier_entity_name is not null) then
    return new;
  end if;

  if new.faculty_id is not null then
    select name into v_facultad from public.faculties where id = new.faculty_id;
  end if;

  v_cuando := case
    when new.starts_at is null then ''
    else ' · ' || to_char(new.starts_at at time zone 'America/Santiago', 'DD/MM HH24:MI')
  end;
  v_label := case when coalesce(new.is_official, false) then ': evento oficial' else ': evento verificado' end;

  for v_persona in
    select p.id
    from public.profiles p
    left join public.notification_preferences pref
      on pref.user_id = p.id
     and pref.category = 'events_verified'
    where p.id <> coalesce(new.creator_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and coalesce(pref.in_app, true)
      and (
        case
          when pref.faculty_ids is null then
            new.faculty_id is not null and p.faculty_id = new.faculty_id
          when '*' = any(pref.faculty_ids) then
            true
          else
            new.faculty_id is not null and new.faculty_id = any(pref.faculty_ids)
        end
      )
  loop
    perform public.create_notification(
      v_persona.id,
      'event_official',
      'events',
      coalesce(v_facultad, 'UDP') || v_label,
      left(new.title, 90) || v_cuando,
      '/eventos?event=' || new.id::text,
      'event_official:' || new.id::text,
      jsonb_build_object(
        'pinId', new.id,
        'facultyId', new.faculty_id,
        'verified', not coalesce(new.is_official, false)
      ),
      new.creator_id
    );
  end loop;

  return new;
end;
$fn$;

revoke execute on function public.notify_faculty_official_event() from public, anon, authenticated;

commit;

-- Comprobación rápida (las dos columnas deben devolver true).
select
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'notification_preferences'
      and column_name = 'faculty_ids'
  ) as col_faculty_ids,
  pg_get_functiondef('public.notify_faculty_official_event()'::regprocedure) like '%pref.faculty_ids%' as trigger_usa_faculty_ids;
