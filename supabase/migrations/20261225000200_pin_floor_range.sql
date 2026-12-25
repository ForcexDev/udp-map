-- Pines multipiso (`pins.floor_to`): permite que un mismo pin ocupe un rango
-- continuo de plantas (p. ej. Casino Biblioteca en -2 y -1, o un ascensor de
-- S1 a Piso 5) sin duplicar marcadores ni dividir comentarios, fotos y votos.
--
-- Aplicar a mano en el SQL Editor de Supabase.

begin;

-- ── 1. Columna y restricción de rango ────────────────────────────────────────
alter table public.pins
  add column if not exists floor_to integer;

alter table public.pins
  drop constraint if exists pins_floor_range_valid;

alter table public.pins
  add constraint pins_floor_range_valid check (
    floor_to is null
    or (floor is not null and floor <> 0 and floor_to <> 0 and floor_to > floor)
  );

-- ── 2. Ocupación única por solape de rango de plantas ────────────────────────
create or replace function public.prevent_occupied_pin_location()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_new_lo integer;
  v_new_hi integer;
begin
  if tg_op = 'UPDATE'
    and new.lat is not distinct from old.lat
    and new.lng is not distinct from old.lng
    and new.floor is not distinct from old.floor
    and new.floor_to is not distinct from old.floor_to then
    return new;
  end if;

  if not (new.is_permanent or new.expires_at is null or new.expires_at > now()) then
    return new;
  end if;

  -- Serializa altas concurrentes sobre la misma coordenada para cubrir rangos
  -- que puedan solaparse aunque sus extremos inferiores sean distintos.
  perform pg_advisory_xact_lock(
    hashtext(new.lat::text || ':' || new.lng::text)
  );

  -- Normaliza extremos localmente porque este trigger corre antes que
  -- trg_validate_pin_floor (orden alfabético).
  if new.floor is not null then
    v_new_lo := least(new.floor, coalesce(new.floor_to, new.floor));
    v_new_hi := greatest(new.floor, coalesce(new.floor_to, new.floor));
  end if;

  if exists (
    select 1
    from public.pins as existing
    where existing.id is distinct from new.id
      and existing.lat = new.lat
      and existing.lng = new.lng
      and (
        (existing.floor is null and new.floor is null)
        or (
          existing.floor is not null
          and new.floor is not null
          and least(existing.floor, coalesce(existing.floor_to, existing.floor)) <= v_new_hi
          and greatest(existing.floor, coalesce(existing.floor_to, existing.floor)) >= v_new_lo
        )
      )
      and (
        existing.is_permanent
        or existing.expires_at is null
        or existing.expires_at > now()
      )
  ) then
    raise exception 'PIN_LOCATION_OCCUPIED';
  end if;

  return new;
end;
$fn$;

drop trigger if exists trg_prevent_occupied_pin_location_update on public.pins;
create trigger trg_prevent_occupied_pin_location_update
  before update of lat, lng, floor, floor_to on public.pins
  for each row execute function public.prevent_occupied_pin_location();

-- ── 3. Protección de campos editables por el autor ───────────────────────────
create or replace function public.protect_pin_sensitive_fields()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.user_role() not in ('moderator', 'admin') then
    -- Campos que el autor no decide nunca.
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
           'sala', 'computacion', 'casino', 'bano', 'ascensor', 'escalera', 'rampa'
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
  -- No se bloquean votos ni actualizaciones ajenas a la clasificación de filas históricas.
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

-- ── 4. Normalización y validación de `floor` y `floor_to` ────────────────────
create or replace function public.validate_pin_floor()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_tmp   integer;
  v_level integer;
begin
  -- Sin planta principal, es exterior: limpia cualquier `floor_to` residual.
  if new.floor is null then
    new.floor_to := null;
    return new;
  end if;

  -- El 0 no existe: la baja es el 1 y el primer subterráneo el -1.
  if new.floor = 0 or new.floor_to = 0 then
    raise exception 'La planta 0 no existe: usa 1 para la planta baja y -1 para el subterráneo.';
  end if;

  -- Normaliza el rango: mismo piso se colapsa a null y extremos invertidos se
  -- ordenan de menor a mayor (`floor < floor_to`).
  if new.floor_to is not null then
    if new.floor_to = new.floor then
      new.floor_to := null;
    elsif new.floor_to < new.floor then
      v_tmp := new.floor;
      new.floor := new.floor_to;
      new.floor_to := v_tmp;
    end if;
  end if;

  -- Valida ambos extremos (`floor` y, si aplica, `floor_to`).
  foreach v_level in array (
    case
      when new.floor_to is null then array[new.floor]
      else array[new.floor, new.floor_to]
    end
  ) loop
    if new.building_id is not null then
      if not exists (
        select 1
        from public.building_floors
        where building_id = new.building_id
          and level = v_level
      ) then
        raise exception 'INVALID_FLOOR_FOR_BUILDING';
      end if;
    elsif new.faculty_id is not null
       and exists (select 1 from public.buildings where faculty_id = new.faculty_id)
       and not exists (
         select 1
         from public.building_floors f
         join public.buildings b on b.id = f.building_id
         where b.faculty_id = new.faculty_id
           and f.level = v_level
       ) then
      raise exception 'FLOOR_NOT_IN_FACULTY';
    end if;
  end loop;

  return new;
end;
$fn$;

drop trigger if exists trg_validate_pin_floor on public.pins;
create trigger trg_validate_pin_floor
  before insert or update of floor, floor_to, building_id, faculty_id on public.pins
  for each row execute function public.validate_pin_floor();

-- ── 5. RPC de creación con `p_floor_to` opcional (sin sobrecarga ambigua) ────
drop function if exists public.create_pin_with_daily_limit(
  public.pin_type, text, text, text, text, double precision, double precision,
  boolean, text, timestamptz, timestamptz, timestamptz, integer, text, uuid, text
);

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
      'sala', 'computacion', 'casino', 'bano', 'ascensor', 'escalera', 'rampa'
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

-- ── 6. Aviso de edición de lugar verificado también al cambiar `floor_to` ────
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
    case when old.floor is distinct from new.floor
           or old.floor_to is distinct from new.floor_to then 'piso' end,
    case when old.room_code is distinct from new.room_code then 'código' end
  ], null);
  if cardinality(fields) = 0 then return new; end if;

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
  after update of title, description, floor, floor_to, room_code on public.pins
  for each row execute function public.notify_verified_place_edit();

commit;

-- Comprobación rápida (las tres columnas deben devolver true).
select
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'pins' and column_name = 'floor_to'
  ) as columna_floor_to,
  pg_get_functiondef('public.validate_pin_floor()'::regprocedure) like '%floor_to%' as trigger_valida_rango,
  pg_get_functiondef('public.create_pin_with_daily_limit(public.pin_type,text,text,text,text,double precision,double precision,boolean,text,timestamptz,timestamptz,timestamptz,integer,text,uuid,text,integer)'::regprocedure) like '%p_floor_to%' as rpc_acepta_floor_to;
