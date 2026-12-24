-- Aplicar a mano en el SQL Editor de cada entorno.
-- Permite al administrador editar nombre, facultad, carrera y año de ingreso
-- de cualquier perfil sin depender de una política manual en `profiles`, y
-- registra el cambio en `activity_log`.
begin;

alter table public.activity_log
  drop constraint if exists activity_log_action_check;

alter table public.activity_log
  add constraint activity_log_action_check check (action in (
    'pin_created', 'pin_deleted',
    'pin_verified', 'pin_unverified',
    'report_filed', 'report_claimed',
    'report_resolved', 'report_dismissed',
    'role_changed', 'broadcast_sent',
    'push_unsubscribed', 'capability_changed',
    'profile_updated'
  ));

create or replace function public.admin_update_user_profile(
  target_user_id uuid,
  p_name         text default null,
  p_faculty_id   text default null,
  p_career       text default null,
  p_year         integer default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_prev       public.profiles%rowtype;
  v_name       text;
  v_faculty_id text;
  v_career     text;
  v_max_year   integer;
  v_summary    text;
begin
  if public.user_role() <> 'admin' then
    raise exception 'Acceso denegado: solo administradores pueden editar perfiles.';
  end if;

  select * into v_prev
    from public.profiles
   where id = target_user_id;

  if not found then
    raise exception 'Usuario no encontrado con ID: %', target_user_id;
  end if;

  v_name := nullif(btrim(p_name), '');
  if v_name is not null and char_length(v_name) not between 2 and 60 then
    raise exception 'El nombre debe tener entre 2 y 60 caracteres.';
  end if;

  v_faculty_id := nullif(btrim(p_faculty_id), '');
  if v_faculty_id is not null
     and not exists (select 1 from public.faculties where id = v_faculty_id) then
    raise exception 'Facultad inválida: %', v_faculty_id;
  end if;

  v_career := nullif(btrim(p_career), '');
  if v_career is not null and char_length(v_career) > 120 then
    raise exception 'La carrera no puede superar los 120 caracteres.';
  end if;

  v_max_year := extract(year from now())::integer + 1;
  if p_year is not null and p_year not between 1982 and v_max_year then
    raise exception 'El año de ingreso debe estar entre 1982 y %.', v_max_year;
  end if;

  update public.profiles
     set name = v_name,
         faculty_id = v_faculty_id,
         career = v_career,
         year = p_year
   where id = target_user_id;

  v_summary := coalesce(v_name, v_prev.name, v_prev.email)
    || ': ' || coalesce(v_faculty_id, 'sin facultad')
    || case when v_career is not null then ' · ' || v_career else '' end;

  perform public.log_activity(
    'profile_updated',
    v_summary,
    'profile',
    target_user_id,
    jsonb_build_object(
      'old_name', v_prev.name,
      'new_name', v_name,
      'old_faculty_id', v_prev.faculty_id,
      'new_faculty_id', v_faculty_id,
      'old_career', v_prev.career,
      'new_career', v_career,
      'old_year', v_prev.year,
      'new_year', p_year
    )
  );
end;
$fn$;

revoke all on function public.admin_update_user_profile(uuid, text, text, text, integer)
  from public, anon;
grant execute on function public.admin_update_user_profile(uuid, text, text, text, integer)
  to authenticated, service_role;

commit;
