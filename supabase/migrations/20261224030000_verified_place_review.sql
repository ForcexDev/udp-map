-- Paso 2. Requiere 20261224020000. Reutiliza Revisión sin habilitar autodenuncias.
begin;

drop policy if exists pins_owner_delete on public.pins;
create policy pins_owner_delete on public.pins
  for delete using (
    (creator_id = auth.uid() and not is_permanent)
    or public.user_role() in ('moderator', 'admin')
  );

alter table public.content_reports drop constraint if exists content_reports_reason_check;
alter table public.content_reports add constraint content_reports_reason_check
  check (reason in ('spam', 'harassment', 'misinformation', 'inappropriate', 'other', 'owner_removal'));

create or replace function public.create_content_report(
  p_target_type text,
  p_target_id   uuid,
  p_reason      text,
  p_details     text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_reporter    uuid := auth.uid();
  v_snapshot    jsonb;
  v_author_id   uuid;
  v_existing_id uuid;
  v_report_id   uuid;
begin
  if v_reporter is null or public.user_role() = 'guest' then
    raise exception 'Debes iniciar sesión para reportar contenido';
  end if;
  if p_target_type not in ('pin', 'pin_comment', 'forum_thread', 'forum_comment') then
    raise exception 'Tipo de contenido inválido';
  end if;
  if p_reason not in ('spam', 'harassment', 'misinformation', 'inappropriate', 'other', 'owner_removal') then
    raise exception 'Motivo inválido';
  end if;
  if char_length(coalesce(p_details, '')) > 1000 then
    raise exception 'El detalle no puede superar 1000 caracteres';
  end if;

  if p_reason = 'owner_removal' then
    if p_target_type is distinct from 'pin' then
      raise exception 'INVALID_REMOVAL_TARGET';
    end if;
    perform 1 from public.pins
    where id = p_target_id and creator_id = v_reporter and type = 'place' and is_permanent
    for update;
    if not found then raise exception 'INVALID_REMOVAL_TARGET'; end if;
  end if;

  select id into v_existing_id
  from public.content_reports
  where reporter_id = v_reporter
    and target_type = p_target_type
    and target_id = p_target_id
    and status in ('pending', 'reviewing')
  limit 1;
  if v_existing_id is not null then return v_existing_id; end if;

  case p_target_type
    when 'pin' then
      select creator_id,
        jsonb_build_object('title', title, 'content', description, 'type', type, 'categoryId', category_id)
      into v_author_id, v_snapshot
      from public.pins where id = p_target_id;
    when 'pin_comment' then
      select author_id,
        jsonb_build_object('content', body, 'pinId', pin_id)
      into v_author_id, v_snapshot
      from public.pin_comments where id = p_target_id;
    when 'forum_thread' then
      select author_id,
        jsonb_build_object('title', title, 'content', content, 'facultyId', faculty_id)
      into v_author_id, v_snapshot
      from public.forum_threads where id = p_target_id;
    when 'forum_comment' then
      select author_id,
        jsonb_build_object('content', content, 'threadId', thread_id, 'parentCommentId', parent_comment_id)
      into v_author_id, v_snapshot
      from public.forum_comments where id = p_target_id;
  end case;

  if v_snapshot is null then raise exception 'El contenido ya no existe'; end if;
  if v_author_id = v_reporter and p_reason <> 'owner_removal' then raise exception 'No puedes reportar tu propio contenido'; end if;

  insert into public.content_reports (
    target_type, target_id, reporter_id, reason, details, snapshot
  ) values (
    p_target_type, p_target_id, v_reporter, p_reason, nullif(trim(p_details), ''), v_snapshot
  ) returning id into v_report_id;

  return v_report_id;
end;
$fn$;

create or replace function public.notify_admins_about_report()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_admin record;
begin
  for v_admin in select id from public.profiles where role = 'admin' loop
    perform public.create_notification(
      v_admin.id,
      'moderation_report',
      'moderation',
      case when new.reason = 'owner_removal' then 'Solicitud de eliminación de lugar' else 'Nuevo contenido reportado' end,
      case when new.reason = 'owner_removal' then 'El autor solicita retirar un lugar verificado.'
        else 'Hay un reporte de ' || replace(new.target_type, '_', ' ') || ' esperando revisión.' end,
      '/moderacion?report=' || new.id::text,
      'moderation_report:' || new.id::text,
      jsonb_build_object('reportId', new.id, 'targetType', new.target_type, 'reason', new.reason),
      new.reporter_id,
      'admin'
    );
  end loop;
  return new;
end;
$fn$;

create or replace function public.resolve_moderation_report(
  p_report_id uuid,
  p_action    text,
  p_note      text default null
)
returns public.content_reports
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_report public.content_reports;
begin
  if public.user_role() <> 'admin' then raise exception 'Acceso exclusivo para administradores'; end if;
  if p_action is null or p_action not in ('dismiss', 'delete') then raise exception 'Acción inválida'; end if;
  if char_length(coalesce(p_note, '')) > 1000 then raise exception 'La nota no puede superar 1000 caracteres'; end if;

  select * into v_report from public.content_reports where id = p_report_id for update;
  if v_report.id is null then raise exception 'Reporte inexistente'; end if;
  if v_report.status in ('resolved', 'dismissed') then raise exception 'El reporte ya fue resuelto'; end if;

  if v_report.reason = 'owner_removal' and p_action = 'delete' then
    delete from public.pins where id = v_report.target_id and type = 'place'
      and is_permanent and creator_id = v_report.reporter_id;
    if not found then raise exception 'INVALID_REMOVAL_TARGET'; end if;
  elsif p_action = 'delete' then
    case v_report.target_type
      when 'pin' then delete from public.pins where id = v_report.target_id;
      when 'pin_comment' then delete from public.pin_comments where id = v_report.target_id;
      when 'forum_thread' then delete from public.forum_threads where id = v_report.target_id;
      when 'forum_comment' then delete from public.forum_comments where id = v_report.target_id;
    end case;
  end if;

  update public.content_reports
  set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
      assigned_to = auth.uid(),
      resolution_action = p_action,
      resolution_note = nullif(trim(p_note), ''),
      resolved_at = now()
  where id = p_report_id
  returning * into v_report;

  perform public.create_notification(
    v_report.reporter_id,
    'moderation_update',
    'profile',
    case when v_report.reason = 'owner_removal' then 'Solicitud de eliminación revisada'
      else 'Revisión de reporte completada' end,
    case
      when v_report.reason = 'owner_removal' and p_action = 'delete' then 'Se eliminó el lugar que solicitaste retirar.'
      when v_report.reason = 'owner_removal' then 'El equipo decidió conservar el lugar en el mapa.'
      when p_action = 'delete' then 'El contenido reportado fue eliminado.'
      else 'El reporte fue revisado y descartado.'
    end,
    '/perfil',
    'moderation_update:' || v_report.id::text,
    jsonb_build_object('reportId', v_report.id, 'action', p_action),
    auth.uid(),
    'personal'
  );

  return v_report;
end;
$fn$;

create or replace function public.queue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  -- Las correcciones de autores solo aparecen en la bandeja interna.
  if new.audience = 'admin' and new.payload->>'kind' = 'verified_place_edit' then
    return new;
  end if;
  if new.audience = 'personal'
     and not public.wants_notification(new.user_id, new.category, 'push') then
    return new;
  end if;

  insert into public.notification_push_deliveries (notification_id, subscription_id, push_host)
  select new.id, subscription.id, split_part(subscription.endpoint, '/', 3)
  from public.push_subscriptions subscription
  where subscription.user_id = new.user_id
  on conflict do nothing;
  return new;
end;
$fn$;

create or replace function public.notify_verified_place_edit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  fields text[];
begin
  if not old.is_permanent or not new.is_permanent or new.type <> 'place'
     or auth.uid() is null or new.creator_id is distinct from auth.uid()
     or public.user_role() <> 'student' then return new; end if;

  fields := array_remove(array[
    case when old.title is distinct from new.title then 'nombre' end,
    case when old.description is distinct from new.description then 'descripción' end,
    case when old.floor is distinct from new.floor then 'piso' end,
    case when old.room_code is distinct from new.room_code then 'código' end
  ], null);
  if cardinality(fields) = 0 then return new; end if;

  -- Un aviso por lugar y administrador. Otra edición lo vuelve a marcar pendiente.
  insert into public.notifications
    (user_id, actor_id, type, category, audience, title, body, url, payload, dedupe_key)
  select id, auth.uid(), 'moderation_update', 'moderation', 'admin',
    'Lugar editado · ' || new.title, 'El autor actualizó ' || array_to_string(fields, ', ') || '.',
    '/mapa?pin=' || new.id::text,
    jsonb_build_object('kind', 'verified_place_edit', 'pinId', new.id, 'fields', fields),
    'verified_place_edit:' || new.id::text
  from public.profiles where role = 'admin'
  on conflict (user_id, dedupe_key) do update
    set title = excluded.title, body = excluded.body, payload = excluded.payload,
        actor_id = excluded.actor_id, created_at = now(), read_at = null;
  return new;
end;
$fn$;

revoke execute on function public.notify_verified_place_edit() from public, anon, authenticated;
drop trigger if exists on_verified_place_edit on public.pins;
create trigger on_verified_place_edit
  after update of title, description, floor, room_code on public.pins
  for each row execute function public.notify_verified_place_edit();

revoke execute on function public.create_content_report(text, uuid, text, text),
  public.resolve_moderation_report(uuid, text, text),
  public.notify_admins_about_report(), public.queue_notification_push() from public, anon;
grant execute on function public.create_content_report(text, uuid, text, text),
  public.resolve_moderation_report(uuid, text, text) to authenticated, service_role;

commit;

-- Comprobación de solo lectura. Todas las columnas deben devolver true.
select
  exists (select from pg_trigger where tgrelid='public.pins'::regclass and tgname='on_verified_place_edit' and tgenabled in ('O','A')) as aviso_activo,
  exists (select from pg_policies where schemaname='public' and tablename='pins' and policyname='pins_owner_delete' and qual ilike '%not is_permanent%')
    and not exists (select from pg_policies where schemaname='public' and tablename='pins' and cmd in ('DELETE','ALL') and permissive='PERMISSIVE' and policyname<>'pins_owner_delete') as borrado_protegido,
  exists (select from pg_constraint where conrelid='public.content_reports'::regclass and pg_get_constraintdef(oid) like '%owner_removal%') as solicitud_disponible,
  (select count(*)=2 and bool_and(not has_function_privilege('anon',p.oid,'EXECUTE') and has_function_privilege('authenticated',p.oid,'EXECUTE') and p.prosrc like '%owner_removal%')
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('create_content_report','resolve_moderation_report')) as permisos_correctos;
