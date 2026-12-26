-- Moderación amable con motivo al retirar pines y aviso siempre en desverificación:
-- 1. Nueva RPC `moderator_delete_pin(p_pin, p_reason)` para que moderadores y
--    administradores puedan retirar un pin indicando un motivo opcional que
--    llega al autor (`payload.kind = 'pin_deleted'`).
-- 2. `unverify_pin` notifica siempre al autor al retirar la verificación
--    (incluso si no se escribe motivo), para que reciba la tarjeta explicativa.
-- 3. `resolve_moderation_report` también avisa al autor del pin cuando una
--    denuncia termina retirando su pin del mapa (`payload.kind = 'pin_deleted'`).
--
-- Aplicar a mano en el SQL Editor de Supabase DESPUÉS de
-- `20261225000500_taxonomy_and_event_controls.sql`.

begin;

-- ── 1. `moderator_delete_pin`: retiro de pin con motivo opcional al autor ────
create or replace function public.moderator_delete_pin(
  p_pin    uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pin    public.pins;
  v_reason text;
  v_body   text;
begin
  if public.user_role() not in ('moderator', 'admin') then
    raise exception 'Solo moderadores y administradores pueden retirar pines con motivo.';
  end if;

  select * into v_pin from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Pin no encontrado.';
  end if;

  update public.notifications
  set read_at = now()
  where dedupe_key in ('place_suggestion:' || p_pin::text, 'unofficial_event:' || p_pin::text)
    and read_at is null;

  v_reason := nullif(trim(p_reason), '');
  -- Al borrar un pin ajeno siempre se avisa al autor; si alguien del equipo
  -- borra uno propio, solo se avisa cuando escribió motivo explícito (útil para probar).
  if v_pin.creator_id is not null and (v_pin.creator_id <> auth.uid() or v_reason is not null) then
    v_body := case
      when v_reason is not null then
        'El equipo retiró “' || left(v_pin.title, 80) || '” del mapa: ' || left(v_reason, 220)
      else
        'El equipo retiró “' || left(v_pin.title, 80) || '” del mapa.'
    end;

    perform public.create_notification(
      v_pin.creator_id,
      'moderation_update',
      'pins',
      'Tu pin fue retirado',
      v_body,
      '/mapa',
      'pin_deleted:' || v_pin.id::text,
      jsonb_build_object(
        'kind', 'pin_deleted',
        'pinTitle', left(v_pin.title, 100),
        'reason', left(v_reason, 220)
      ),
      auth.uid()
    );
  end if;

  delete from public.pins where id = p_pin;
end;
$fn$;

revoke execute on function public.moderator_delete_pin(uuid, text) from public, anon;
grant execute on function public.moderator_delete_pin(uuid, text) to authenticated, service_role;

-- ── 2. `unverify_pin`: notifica siempre al autor (con o sin motivo escrito) ──
create or replace function public.unverify_pin(
  p_pin    uuid,
  p_hours  integer default 24,
  p_reason text    default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pin    public.pins;
  v_reason text;
  v_body   text;
begin
  if public.user_role() not in ('moderator', 'admin') then
    raise exception 'Solo moderadores y administradores pueden quitar la verificación de un pin.';
  end if;

  if p_hours is null or p_hours <= 0 or p_hours > 720 then
    raise exception 'El nuevo plazo debe estar entre 1 y 720 horas.';
  end if;

  select * into v_pin from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Pin no encontrado.';
  end if;

  if not v_pin.is_permanent then
    raise exception 'Este pin no está verificado.';
  end if;

  if v_pin.verifier_entity_name is null or v_pin.category_id = 'entrada' then
    raise exception 'Este lugar no proviene de una verificación; no hay nada que deshacer.';
  end if;

  update public.pins
  set is_permanent = false,
      type = coalesce(v_pin.verified_from, 'report'),
      verified_from = null,
      verifier_entity_name = null,
      expires_at = now() + make_interval(hours => p_hours)
  where id = p_pin;

  if v_pin.creator_id is not null and v_pin.creator_id <> auth.uid() then
    perform public.adjust_karma(v_pin.creator_id, -25);
  end if;

  v_reason := nullif(trim(p_reason), '');
  if v_pin.creator_id is not null then
    v_body := case
      when v_reason is not null then
        '“' || left(v_pin.title, 80) || '” volvió a tener plazo: ' || left(v_reason, 220)
      else
        '“' || left(v_pin.title, 80) || '” dejó de ser permanente y volvió a tener plazo temporal.'
    end;

    perform public.create_notification(
      v_pin.creator_id,
      'moderation_update',
      'pins',
      'Se retiró la verificación de tu lugar',
      v_body,
      '/mapa?pin=' || v_pin.id::text,
      'pin_unverified:' || v_pin.id::text || ':' || extract(epoch from now())::bigint::text,
      jsonb_build_object(
        'kind', 'pin_unverified',
        'pinId', v_pin.id,
        'pinTitle', left(v_pin.title, 100),
        'reason', left(v_reason, 220)
      ),
      auth.uid()
    );
  end if;
end;
$fn$;

revoke execute on function public.unverify_pin(uuid, integer, text) from public, anon;
grant execute on function public.unverify_pin(uuid, integer, text) to authenticated, service_role;

-- ── 3. `resolve_moderation_report`: avisa también al autor si se retira su pin ─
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
  v_report      public.content_reports;
  v_pin_creator uuid;
  v_pin_title   text;
  v_reason      text;
  v_pin_body    text;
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
    if v_report.target_type = 'pin' then
      select creator_id, title into v_pin_creator, v_pin_title
      from public.pins
      where id = v_report.target_id;
    end if;

    case v_report.target_type
      when 'pin' then delete from public.pins where id = v_report.target_id;
      when 'pin_comment' then delete from public.pin_comments where id = v_report.target_id;
      when 'forum_thread' then delete from public.forum_threads where id = v_report.target_id;
      when 'forum_comment' then delete from public.forum_comments where id = v_report.target_id;
    end case;
  end if;

  v_reason := nullif(trim(p_note), '');

  update public.content_reports
  set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end,
      assigned_to = auth.uid(),
      resolution_action = p_action,
      resolution_note = v_reason,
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

  if v_pin_creator is not null and v_pin_creator <> v_report.reporter_id then
    v_pin_body := case
      when v_reason is not null then
        'El equipo retiró “' || left(coalesce(v_pin_title, 'tu pin'), 80) || '” del mapa: ' || left(v_reason, 220)
      else
        'El equipo retiró “' || left(coalesce(v_pin_title, 'tu pin'), 80) || '” del mapa tras una revisión.'
    end;

    perform public.create_notification(
      v_pin_creator,
      'moderation_update',
      'pins',
      'Tu pin fue retirado',
      v_pin_body,
      '/mapa',
      'pin_deleted:' || v_report.target_id::text,
      jsonb_build_object(
        'kind', 'pin_deleted',
        'pinTitle', left(coalesce(v_pin_title, 'Tu pin'), 100),
        'reason', left(v_reason, 220)
      ),
      auth.uid(),
      'personal'
    );
  end if;

  return v_report;
end;
$fn$;

revoke execute on function public.resolve_moderation_report(uuid, text, text) from public, anon;
grant execute on function public.resolve_moderation_report(uuid, text, text) to authenticated, service_role;

commit;

-- Comprobación rápida (las tres columnas deben devolver true).
select
  exists (select 1 from pg_proc where proname = 'moderator_delete_pin' and pronamespace = 'public'::regnamespace) as rpc_moderator_delete_pin,
  pg_get_functiondef('public.unverify_pin(uuid,integer,text)'::regprocedure) like '%dejó de ser permanente%' as unverify_siempre_avisa,
  pg_get_functiondef('public.resolve_moderation_report(uuid,text,text)'::regprocedure) like '%pin_deleted%' as reporte_avisa_al_autor;
