-- Verificación de eventos y preferencia granular `events_verified`:
-- 1. Agrega `events_verified` a `notification_preferences.category` con defecto
--    `in_app = true`, `push = false`: los eventos verificados/oficiales siempre
--    aparecen en la campana de Avisos, y solo envían push al teléfono a quien
--    active el interruptor de push en «Qué avisos quiero».
-- 2. Silencia el push del aviso interno `unofficial_event` para que los eventos
--    no oficiales queden en el buzón de `/admin/moderacion` sin sonar push.
-- 3. Nuevas RPC `verify_event(p_pin, p_note)` y `unverify_event(p_pin, p_reason)`
--    para aprobar o desverificar eventos comunitarios en 1 toque, conservando
--    su autoría y su fecha de término (sin hacerlos permanentes).
-- 4. Extiende `notify_faculty_official_event` y `on_official_event_notification`
--    para avisar a la facultad también cuando un evento se verifica.
--
-- Aplicar a mano en el SQL Editor de Supabase DESPUÉS de
-- `20261225000600_moderator_delete_pin_and_unverify_notice.sql`.

begin;

-- ── 1. Ampliar `notification_preferences.category` con `events_verified` ─────
do $do$
declare
  v_name text;
begin
  for v_name in
    select conname
    from pg_constraint
    where conrelid = 'public.notification_preferences'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%category%'
  loop
    execute format('alter table public.notification_preferences drop constraint %I', v_name);
  end loop;
end;
$do$;

alter table public.notification_preferences
  add constraint notification_preferences_category_check
  check (category in ('profile', 'forum', 'events', 'events_verified', 'moderation', 'system', 'pins'));

-- ── 2. `wants_notification`: `events_verified` nace con App ON y Push OFF ────
create or replace function public.wants_notification(
  p_user_id  uuid,
  p_category text,
  p_channel  text  -- 'in_app' | 'push'
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select coalesce(
    (select case when p_channel = 'push' then pref.push else pref.in_app end
       from public.notification_preferences pref
      where pref.user_id = p_user_id and pref.category = p_category),
    case when p_category = 'events_verified' and p_channel = 'push' then false else true end
  );
$fn$;

revoke execute on function public.wants_notification(uuid, text, text) from public, anon, authenticated;
grant execute on function public.wants_notification(uuid, text, text) to service_role;

-- ── 3. `create_notification` y `queue_notification_push`: enrutar preferencia ─
create or replace function public.create_notification(
  p_user_id    uuid,
  p_type       text,
  p_category   text,
  p_title      text,
  p_body       text,
  p_url        text,
  p_dedupe_key text,
  p_payload    jsonb default '{}'::jsonb,
  p_actor_id   uuid  default null,
  p_audience   text  default 'personal'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id       uuid;
  v_pref_cat text;
begin
  if p_user_id is null then return null; end if;

  v_pref_cat := case when p_type = 'event_official' then 'events_verified' else p_category end;

  if p_audience = 'personal' and not public.wants_notification(p_user_id, v_pref_cat, 'in_app') then
    return null;
  end if;

  insert into public.notifications (
    user_id, actor_id, type, category, audience, title, body, url, payload, dedupe_key
  ) values (
    p_user_id, p_actor_id, p_type, p_category, p_audience,
    p_title, p_body, coalesce(p_url, '/'), coalesce(p_payload, '{}'::jsonb), p_dedupe_key
  )
  on conflict (user_id, dedupe_key) do nothing
  returning id into v_id;

  return v_id;
end;
$fn$;

revoke execute on function public.create_notification(
  uuid, text, text, text, text, text, text, jsonb, uuid, text
) from public, anon, authenticated;

create or replace function public.queue_notification_push()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pref_cat text;
begin
  -- Las correcciones de autores y eventos no oficiales quedan en el buzón
  -- interno de administración sin generar ruido de push en el teléfono.
  if new.audience = 'admin'
     and new.payload->>'kind' in ('verified_place_edit', 'unofficial_event') then
    return new;
  end if;

  v_pref_cat := case when new.type = 'event_official' then 'events_verified' else new.category end;

  if new.audience = 'personal'
     and not public.wants_notification(new.user_id, v_pref_cat, 'push') then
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

revoke execute on function public.queue_notification_push() from public, anon, authenticated;

-- ── 4. `notify_faculty_official_event`: cubre eventos oficiales y verificados ─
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
  -- Solo eventos con facultad a la que avisar, cuando son oficiales o verificados.
  if new.type <> 'event'
     or new.faculty_id is null
     or not (coalesce(new.is_official, false) or new.verifier_entity_name is not null) then
    return new;
  end if;

  -- En UPDATE, solo cuando CRUZA a oficial o verificado (evita repetir avisos al editar).
  if tg_op = 'UPDATE'
     and (coalesce(old.is_official, false) or old.verifier_entity_name is not null) then
    return new;
  end if;

  select name into v_facultad from public.faculties where id = new.faculty_id;

  v_cuando := case
    when new.starts_at is null then ''
    else ' · ' || to_char(new.starts_at at time zone 'America/Santiago', 'DD/MM HH24:MI')
  end;
  v_label := case when coalesce(new.is_official, false) then ': evento oficial' else ': evento verificado' end;

  for v_persona in
    select id from public.profiles
     where faculty_id = new.faculty_id
       and id <> coalesce(new.creator_id, '00000000-0000-0000-0000-000000000000'::uuid)
  loop
    perform public.create_notification(
      v_persona.id,
      'event_official',
      'events',
      coalesce(v_facultad, 'Tu facultad') || v_label,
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

drop trigger if exists on_official_event_notification on public.pins;
create trigger on_official_event_notification
  after insert or update of is_official, verifier_entity_name on public.pins
  for each row execute function public.notify_faculty_official_event();

-- ── 5. `verify_event` y `unverify_event` (verificación sin volverlo permanente)
create or replace function public.verify_event(
  p_pin  uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pin         public.pins;
  v_self_verify boolean;
  v_verifier    text;
  v_note        text;
  v_body        text;
begin
  if public.user_role() not in ('moderator', 'admin') then
    raise exception 'Solo moderadores y administradores pueden verificar eventos.';
  end if;

  select * into v_pin from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Evento no encontrado.';
  end if;

  if v_pin.type <> 'event' then
    raise exception 'Solo se pueden verificar pines de tipo evento.';
  end if;

  if coalesce(v_pin.is_official, false) or v_pin.verifier_entity_name is not null then
    raise exception 'Este evento ya es oficial o está verificado.';
  end if;

  if v_pin.ends_at is not null and v_pin.ends_at <= now() then
    raise exception 'PIN_EXPIRED';
  end if;

  v_verifier := case public.user_role() when 'admin' then 'Administración UDP' else 'Equipo UDP' end;
  v_self_verify := (v_pin.creator_id is not null and v_pin.creator_id = auth.uid());
  v_note := nullif(trim(p_note), '');

  -- Conserva `is_permanent = false`, `type = 'event'` y `ends_at`/`expires_at`.
  update public.pins
  set verifier_entity_name = v_verifier
  where id = p_pin;

  update public.notifications
  set read_at = now()
  where dedupe_key = 'unofficial_event:' || p_pin::text
    and read_at is null;

  if v_pin.creator_id is not null and not v_self_verify then
    perform public.adjust_karma(v_pin.creator_id, 25);
  end if;

  if v_pin.creator_id is not null then
    v_body := '“' || left(v_pin.title, 80) || '” ahora aparece verificado en UDP Map'
      || case when v_self_verify then '.' else '. Ganaste +25 de karma. ¡Gracias por organizarlo!' end;
    if v_note is not null then
      v_body := v_body || ' · ' || left(v_note, 220);
    end if;

    perform public.create_notification(
      v_pin.creator_id,
      'pin_verified',
      'events',
      '¡Tu evento fue verificado!',
      v_body,
      '/mapa?pin=' || v_pin.id::text,
      'event_verified:' || v_pin.id::text,
      jsonb_build_object(
        'kind', 'event_verified',
        'isEvent', true,
        'pinId', v_pin.id,
        'pinTitle', left(v_pin.title, 100),
        'verifier', v_verifier,
        'karma', case when v_self_verify then 0 else 25 end,
        'note', v_note
      ),
      auth.uid()
    );
  end if;
end;
$fn$;

revoke execute on function public.verify_event(uuid, text) from public, anon;
grant execute on function public.verify_event(uuid, text) to authenticated, service_role;

create or replace function public.unverify_event(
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
    raise exception 'Solo moderadores y administradores pueden quitar la verificación de un evento.';
  end if;

  select * into v_pin from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Evento no encontrado.';
  end if;

  if v_pin.type <> 'event' or v_pin.verifier_entity_name is null or coalesce(v_pin.is_official, false) then
    raise exception 'Este evento no tiene una verificación que deshacer.';
  end if;

  update public.pins
  set verifier_entity_name = null
  where id = p_pin;

  if v_pin.creator_id is not null and v_pin.creator_id <> auth.uid() then
    perform public.adjust_karma(v_pin.creator_id, -25);
  end if;

  v_reason := nullif(trim(p_reason), '');
  if v_pin.creator_id is not null then
    v_body := case
      when v_reason is not null then
        '“' || left(v_pin.title, 80) || '” dejó de aparecer verificado: ' || left(v_reason, 220)
      else
        '“' || left(v_pin.title, 80) || '” dejó de aparecer verificado, pero sigue publicado en la agenda.'
    end;

    perform public.create_notification(
      v_pin.creator_id,
      'moderation_update',
      'events',
      'Se retiró la verificación de tu evento',
      v_body,
      '/mapa?pin=' || v_pin.id::text,
      'event_unverified:' || v_pin.id::text || ':' || extract(epoch from now())::bigint::text,
      jsonb_build_object(
        'kind', 'pin_unverified',
        'isEvent', true,
        'pinId', v_pin.id,
        'pinTitle', left(v_pin.title, 100),
        'reason', left(v_reason, 220)
      ),
      auth.uid()
    );
  end if;
end;
$fn$;

revoke execute on function public.unverify_event(uuid, text) from public, anon;
grant execute on function public.unverify_event(uuid, text) to authenticated, service_role;

commit;

-- Comprobación rápida (las cuatro columnas deben devolver true).
select
  exists (select 1 from pg_proc where proname = 'verify_event' and pronamespace = 'public'::regnamespace) as rpc_verify_event,
  exists (select 1 from pg_proc where proname = 'unverify_event' and pronamespace = 'public'::regnamespace) as rpc_unverify_event,
  pg_get_constraintdef((select oid from pg_constraint where conname = 'notification_preferences_category_check' and conrelid = 'public.notification_preferences'::regclass)) like '%events_verified%' as pref_events_verified,
  pg_get_functiondef('public.wants_notification(uuid,text,text)'::regprocedure) like '%events_verified%' as push_opcional_por_defecto;
