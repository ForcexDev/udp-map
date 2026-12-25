-- Añade la categoría `biblioteca` (Lugar: estantería con libros, 720 h si la
-- sugiere un estudiante y permanente si la publica mod/admin).
--
-- Aplicar a mano en el SQL Editor de Supabase DESPUÉS de
-- `20261225000200_pin_floor_range.sql`.

begin;

-- ── 1. Fila en `categories` ──────────────────────────────────────────────────
insert into public.categories (id, kind, name, name_en, color, svg_path, ttl_hours)
values (
  'biblioteca',
  'report',
  'Biblioteca',
  'Library',
  '#B45309',
  'M3 2.25 h3.8 v15.75 H3 z M8 4.5 h3.8 v13.5 H8 z M12.9 4.5 l3.6 -1 l3.9 13.7 l-3.6 1 z M2 19.5 h20 v2.25 H2 z',
  720
)
on conflict (id) do update set
  name = excluded.name,
  name_en = excluded.name_en,
  color = excluded.color,
  svg_path = excluded.svg_path,
  ttl_hours = excluded.ttl_hours;

-- ── 2. Permitir `biblioteca` como lugar sugerible por estudiantes en la RPC ──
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
  v_role          text;
  v_created_today integer;
  v_day_start     timestamptz;
  v_ttl_hours     integer;
  v_is_permanent  boolean;
  v_expires_at    timestamptz;
  v_pin           public.pins;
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
      'sala', 'biblioteca', 'computacion', 'casino', 'bano', 'ascensor', 'escalera', 'rampa'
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

  v_is_permanent := (p_type = 'place' and v_role in ('moderator', 'admin'));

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
    coalesce(p_is_official, false),
    case when coalesce(p_is_official, false) then p_official_entity_name else null end,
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

-- ── 3. Permitir `biblioteca` en reclasificación de lugares pendientes ────────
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
           'sala', 'biblioteca', 'computacion', 'casino', 'bano', 'ascensor', 'escalera', 'rampa'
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

commit;

-- Comprobación rápida (las tres columnas deben devolver true).
select
  exists (select 1 from public.categories where id = 'biblioteca') as categoria_biblioteca,
  pg_get_functiondef('public.create_pin_with_daily_limit(public.pin_type,text,text,text,text,double precision,double precision,boolean,text,timestamptz,timestamptz,timestamptz,integer,text,uuid,text,integer)'::regprocedure) like '%''biblioteca''%' as rpc_permite_biblioteca,
  pg_get_functiondef('public.protect_pin_sensitive_fields()'::regprocedure) like '%''biblioteca''%' as trigger_permite_biblioteca;
