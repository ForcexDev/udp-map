-- Taxonomía limpia (Lugar / Reporte / Evento) y controles de eventos:
-- 1. Nuevas categorías: `incidencia` (reporte 12 h) y 4 eventos (`taller`,
--    `exposicion`, `cine`, `cultura`). `ayudantia` pasa a `report` (4 h),
--    `sala-libre` ajusta a 4 h y `estudio` a 6 h (`silencio` se conserva en BD
--    para pines históricos pero sale del alta).
-- 2. Estudiantes pueden sugerir toda la infraestructura fija como `place`
--    (incluyendo microondas, agua, impresora, enchufe, bicicletero, comida fija,
--    ping-pong, deporte y otro); `entrada` y `easter-egg` quedan para staff.
-- 3. Eventos: tope de duración (máx. 7 días no oficiales; máx. 60 días oficiales)
--    y aviso automático al buzón de administración al crearse un evento no oficial.
-- 4. `notify_pin_verified` envía un mensaje juguetón/irónico cuando el equipo
--    promueve un reporte normalmente efímero a permanente (indicando que puede
--    revocarse si desaparece).
--
-- Aplicar a mano en el SQL Editor de Supabase DESPUÉS de
-- `20261225000400_place_suggestion_flow.sql`.

begin;

-- ── 1. Catálogo `categories` ─────────────────────────────────────────────────
insert into public.categories (id, kind, name, name_en, color, svg_path, ttl_hours) values
  ('incidencia', 'report', 'Incidencia', 'Issue', '#EA580C', 'M1.75 21 h20.5 L12 3 L1.75 21 z M11 16.5 h2 v2 h-2 z M11 9.5 h2 v5 h-2 z', 12),
  ('taller', 'event', 'Taller', 'Workshop', '#0284C7', 'M21.7 18.9 l-8.2 -8.2 c.8 -2.1 .4 -4.6 -1.3 -6.3 c-1.8 -1.8 -4.5 -2.2 -6.7 -1.1 l3.8 3.8 l-2.2 2.2 l-3.8 -3.8 c-1.1 2.2 -.7 4.9 1.1 6.7 c1.7 1.7 4.2 2.1 6.3 1.3 l8.2 8.2 c.4 .4 1 .4 1.4 0 l1.4 -1.4 c.4 -.4 .4 -1 0 -1.4 z', null),
  ('exposicion', 'event', 'Exposición', 'Exhibition', '#7C3AED', 'M2 3 h20 v18 H2 z M4.5 5.5 v13 h15 v-13 z M5.8 17.2 l3.6 -4.6 l2.8 3.4 l2.4 -3 l3.6 4.2 z M8.5 7.5 a1.6 1.6 0 1 1 0 3.2 a1.6 1.6 0 1 1 0 -3.2 z', null),
  ('cine', 'event', 'Cine', 'Cinema', '#E11D48', 'M2 10.5 h20 v9.5 a1.5 1.5 0 0 1 -1.5 1.5 H3.5 A1.5 1.5 0 0 1 2 20 z M2.2 6.8 l3.8 -1 l1.3 3.2 l-4.5 1.1 z M8.1 5.3 l4.2 -1.1 l1.3 3.2 l-4.2 1.1 z M14.4 3.7 l4.4 -1.1 l1.1 3.2 l-4.2 1.1 z', null),
  ('cultura', 'event', 'Cultura', 'Culture', '#0D9488', 'M8.5 2.5 v12.2 A3.3 3.3 0 1 0 10.8 17.8 V7.8 h7.7 v4.9 A3.3 3.3 0 1 0 20.8 15.8 V2.5 H8.5 z', null)
on conflict (id) do update set
  kind = excluded.kind,
  name = excluded.name,
  name_en = excluded.name_en,
  color = excluded.color,
  svg_path = excluded.svg_path,
  ttl_hours = excluded.ttl_hours;

update public.categories set kind = 'report', ttl_hours = 4 where id = 'ayudantia';
update public.categories set ttl_hours = 4 where id = 'sala-libre';
update public.categories set ttl_hours = 6 where id = 'estudio';

-- ── 2. `create_pin_with_daily_limit`: lugares ampliados + tope de eventos ────
create or replace function public.create_pin_with_daily_limit(
  p_type                 public.pin_type,
  p_title                text,
  p_description          text,
  p_category_id          text,
  p_faculty_id           text,
  p_lat                  double precision,
  p_lng                  double precision,
  p_is_official          boolean,
  p_official_entity_name text,
  p_expires_at           timestamptz,
  p_starts_at            timestamptz,
  p_ends_at              timestamptz,
  p_floor                integer default null,
  p_building_id          text    default null,
  p_area_id              uuid    default null,
  p_room_code            text    default null,
  p_floor_to             integer default null
)
returns setof public.pins
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_role            text;
  v_created_today   integer;
  v_day_start       timestamptz;
  v_ttl_hours       integer;
  v_is_official     boolean;
  v_official_entity text;
  v_is_permanent    boolean;
  v_expires_at      timestamptz;
  v_pin             public.pins;
begin
  if auth.uid() is null then
    raise exception 'Debes iniciar sesión para crear un pin';
  end if;

  v_role := public.user_role();
  if v_role = 'guest' then
    raise exception 'Los invitados no pueden crear pines';
  end if;

  if v_role not in ('moderator', 'admin') then
    perform pg_advisory_xact_lock(hashtext(auth.uid()::text));

    v_day_start := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';

    select count(*)::integer
    into v_created_today
    from public.pin_creation_events
    where creator_id = auth.uid()
      and created_at >= v_day_start
      and created_at < v_day_start + interval '1 day';

    if v_created_today >= 10 then
      raise exception 'DAILY_PIN_LIMIT_REACHED';
    end if;
  end if;

  if p_category_id = 'entrada' and
     (p_type is distinct from 'place' or v_role not in ('moderator', 'admin')) then
    raise exception 'ENTRANCE_REQUIRES_STAFF_PLACE';
  end if;

  if p_type = 'place' and v_role not in ('moderator', 'admin') then
    if p_category_id is null or p_category_id not in (
      'sala', 'biblioteca', 'computacion', 'casino', 'comida', 'bano', 'agua',
      'microondas', 'impresora', 'enchufe', 'bicicletero', 'ascensor',
      'escalera', 'rampa', 'ping-pong', 'deporte', 'otro'
    ) then
      raise exception 'Esta categoría de lugar solo puede publicarla un moderador o administrador';
    end if;
  end if;

  if coalesce(p_is_official, false) and v_role not in ('moderator', 'admin') then
    raise exception 'Solo moderadores y administradores pueden crear contenido oficial';
  end if;

  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Coordenadas del pin inválidas';
  end if;

  v_is_official := (
    v_role in ('moderator', 'admin')
    and (coalesce(p_is_official, false) or p_category_id = 'entrada')
  );
  v_official_entity := case
    when v_is_official then coalesce(
      nullif(trim(p_official_entity_name), ''),
      case v_role when 'admin' then 'Administración UDP' else 'Equipo UDP' end
    )
    else null
  end;
  v_is_permanent := (p_type = 'place' and v_is_official);

  -- Evita eventos eternos en la agenda: máx. 7 días para comunidad y 60 días
  -- para eventos oficiales (p. ej. exposiciones de un mes).
  if p_type = 'event' and p_starts_at is not null and p_ends_at is not null then
    if p_ends_at <= p_starts_at then
      raise exception 'La hora de término debe ser posterior al inicio.';
    end if;
    if not v_is_official and (p_ends_at - p_starts_at) > interval '7 days' then
      raise exception 'EVENT_TOO_LONG_UNOFFICIAL';
    end if;
    if v_is_official and (p_ends_at - p_starts_at) > interval '60 days' then
      raise exception 'EVENT_TOO_LONG_OFFICIAL';
    end if;
  end if;

  if v_is_permanent then
    v_expires_at := null;
  elsif p_type = 'place' then
    v_expires_at := now() + interval '720 hours';
  elsif p_type = 'event' then
    v_expires_at := coalesce(p_ends_at, now() + interval '24 hours');
  else
    select ttl_hours into v_ttl_hours
    from public.categories
    where id = p_category_id;

    v_expires_at := now() + make_interval(hours => coalesce(v_ttl_hours, 24));
  end if;

  insert into public.pins (
    type, title, description, category_id, faculty_id, lat, lng, creator_id,
    is_permanent, expires_at, starts_at, ends_at, is_official, official_entity_name,
    floor, floor_to, building_id, area_id, room_code
  ) values (
    p_type,
    p_title,
    p_description,
    p_category_id,
    p_faculty_id,
    p_lat,
    p_lng,
    auth.uid(),
    v_is_permanent,
    v_expires_at,
    p_starts_at,
    p_ends_at,
    v_is_official,
    v_official_entity,
    p_floor,
    p_floor_to,
    p_building_id,
    p_area_id,
    nullif(trim(p_room_code), '')
  )
  returning * into v_pin;

  insert into public.pin_creation_events (pin_id, creator_id)
  values (v_pin.id, auth.uid());

  return next v_pin;
end;
$fn$;

revoke execute on function public.create_pin_with_daily_limit(
  public.pin_type, text, text, text, text, double precision, double precision,
  boolean, text, timestamptz, timestamptz, timestamptz, integer, text, uuid, text, integer
) from public, anon;
grant execute on function public.create_pin_with_daily_limit(
  public.pin_type, text, text, text, text, double precision, double precision,
  boolean, text, timestamptz, timestamptz, timestamptz, integer, text, uuid, text, integer
) to authenticated, service_role;

-- ── 3. `protect_pin_sensitive_fields`: lugares ampliados + tope en UPDATE ────
create or replace function public.protect_pin_sensitive_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.user_role() not in ('moderator', 'admin') then
    new.is_permanent := old.is_permanent;
    new.verified_from := old.verified_from;
    new.created_at := old.created_at;
    if old.is_permanent then
      new.faculty_id := old.faculty_id;
    end if;
    new.verifier_entity_name := old.verifier_entity_name;
    new.is_official := old.is_official;
    new.official_entity_name := old.official_entity_name;
    new.type := old.type;
    new.creator_id := old.creator_id;
    new.reports := old.reports;
    new.building_id := old.building_id;

    if new.floor is distinct from old.floor
       or new.floor_to is distinct from old.floor_to then
      new.area_id := null;
    else
      new.area_id := old.area_id;
    end if;

    if old.is_permanent and new.category_id is distinct from old.category_id then
      raise exception 'No puedes cambiar la categoría de un pin verificado.';
    end if;

    if old.type = 'place'
       and not old.is_permanent
       and new.category_id is distinct from old.category_id
       and (
         new.category_id is null
         or new.category_id not in (
           'sala', 'biblioteca', 'computacion', 'casino', 'comida', 'bano', 'agua',
           'microondas', 'impresora', 'enchufe', 'bicicletero', 'ascensor',
           'escalera', 'rampa', 'ping-pong', 'deporte', 'otro'
         )
       ) then
      raise exception 'Esta categoría de lugar solo puede publicarla un moderador o administrador.';
    end if;

    if new.expires_at is distinct from old.expires_at then
      if old.is_permanent
         or old.type <> 'event'
         or new.expires_at is null
         or new.expires_at is distinct from new.ends_at then
        new.expires_at := old.expires_at;
      end if;
    end if;

    if current_setting('udpmap.vote_rpc', true) is distinct from 'on' then
      new.votes_up := old.votes_up;
      new.votes_down := old.votes_down;
    end if;
  end if;

  if new.type = 'event'
     and new.starts_at is not null
     and new.ends_at is not null
     and (new.starts_at is distinct from old.starts_at
          or new.ends_at is distinct from old.ends_at
          or new.is_official is distinct from old.is_official) then
    if new.ends_at <= new.starts_at then
      raise exception 'La hora de término debe ser posterior al inicio.';
    end if;
    if not coalesce(new.is_official, false) and (new.ends_at - new.starts_at) > interval '7 days' then
      raise exception 'EVENT_TOO_LONG_UNOFFICIAL';
    end if;
    if coalesce(new.is_official, false) and (new.ends_at - new.starts_at) > interval '60 days' then
      raise exception 'EVENT_TOO_LONG_OFFICIAL';
    end if;
  end if;

  if new.category_id = 'entrada' and
     (new.category_id, new.type, new.is_permanent) is distinct from
     (old.category_id, old.type, old.is_permanent) and
     (public.user_role() not in ('moderator', 'admin') or new.type <> 'place' or not new.is_permanent) then
    raise exception 'ENTRANCE_REQUIRES_STAFF_PLACE';
  end if;
  return new;
end;
$fn$;

revoke execute on function public.protect_pin_sensitive_fields() from public, anon, authenticated;

-- ── 4. Aviso a administración al publicarse un evento no oficial ─────────────
create or replace function public.notify_admins_about_unofficial_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_author text;
begin
  if new.type <> 'event' or coalesce(new.is_official, false) then
    return new;
  end if;

  if new.creator_id is not null then
    select nullif(trim(name), '') into v_author
    from public.profiles
    where id = new.creator_id;
  end if;

  insert into public.notifications
    (user_id, actor_id, type, category, audience, title, body, url, payload, dedupe_key)
  select
    p.id,
    new.creator_id,
    'moderation_update',
    'moderation',
    'admin',
    'Nuevo evento · ' || left(new.title, 80),
    coalesce(v_author, 'Estudiante UDP') || ' publicó un evento. Revísalo en el mapa.',
    '/mapa?pin=' || new.id::text,
    jsonb_build_object(
      'kind', 'unofficial_event',
      'pinId', new.id,
      'categoryId', new.category_id,
      'pinTitle', left(new.title, 100)
    ),
    'unofficial_event:' || new.id::text
  from public.profiles p
  where p.role = 'admin'
  on conflict (user_id, dedupe_key) do nothing;

  return new;
end;
$fn$;

revoke execute on function public.notify_admins_about_unofficial_event() from public, anon, authenticated;
drop trigger if exists on_unofficial_event_notification on public.pins;
create trigger on_unofficial_event_notification
  after insert on public.pins
  for each row execute function public.notify_admins_about_unofficial_event();

-- ── 5. `notify_pin_verified`: toque irónico si un reporte temporal se fija ───
create or replace function public.notify_pin_verified()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_note               text;
  v_self               boolean;
  v_ephemeral_promoted boolean;
  v_title              text;
  v_body               text;
begin
  if new.is_permanent is not distinct from old.is_permanent then return new; end if;
  if not new.is_permanent then return new; end if;
  if new.creator_id is null then return new; end if;

  v_note := nullif(trim(coalesce(current_setting('udpmap.verify_note', true), '')), '');
  v_self := (current_setting('udpmap.self_verify', true) = 'on')
            or (new.creator_id = auth.uid());
  v_ephemeral_promoted := (
    new.verified_from = 'report'
    and new.category_id in (
      'sala-libre', 'ayudantia', 'estudio', 'food-truck',
      'incidencia', 'objeto-perdido', 'objeto-encontrado', 'silencio'
    )
  );

  if v_ephemeral_promoted then
    v_title := '¡Ascenso inesperado a permanente!';
    v_body := '“' || left(new.title, 80)
      || '” era temporal, pero al equipo le gustó tanto que lo dejó permanente en el mapa (ojo: se puede revocar si desaparece)'
      || case when v_self then '.' else '. Ganaste +25 de karma.' end;
  else
    v_title := '¡Tu lugar fue verificado!';
    v_body := '“' || left(new.title, 80) || '” ya es permanente en el mapa'
      || case when v_self then '.' else '. Ganaste +25 de karma. ¡Gracias por aportar!' end;
  end if;

  if v_note is not null then
    v_body := v_body || ' · ' || left(v_note, 220);
  end if;

  perform public.create_notification(
    new.creator_id,
    'pin_verified',
    'pins',
    v_title,
    v_body,
    '/mapa?pin=' || new.id::text,
    'pin_verified:' || new.id::text,
    jsonb_build_object(
      'kind', 'pin_verified',
      'pinId', new.id,
      'pinTitle', left(new.title, 100),
      'verifier', coalesce(new.verifier_entity_name, 'Administración UDP'),
      'karma', case when v_self then 0 else 25 end,
      'note', v_note,
      'ephemeralPromoted', v_ephemeral_promoted
    ),
    auth.uid()
  );
  return new;
end;
$fn$;

revoke execute on function public.notify_pin_verified() from public, anon, authenticated;

commit;

-- Comprobación rápida (las cuatro columnas deben devolver true).
select
  (select count(*) = 5 from public.categories where id in ('incidencia', 'taller', 'exposicion', 'cine', 'cultura')) as nuevas_categorias,
  (select kind = 'report' and ttl_hours = 4 from public.categories where id = 'ayudantia') as ayudantia_en_reporte,
  exists (select 1 from pg_trigger where tgname = 'on_unofficial_event_notification') as trigger_evento_admin,
  pg_get_functiondef('public.notify_pin_verified()'::regprocedure) like '%ephemeralPromoted%' as aviso_ascenso_temporal;
