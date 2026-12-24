-- Bloque B (parte 1): habilita a estudiantes para publicar sugerencias de tipo
-- `place` en 6 categorías de infraestructura fija, con vigencia de 30 días
-- (720 h) pendiente de verificación. Moderadores y administradores siguen
-- creando lugares permanentes directos (incluyendo `entrada`).
--
-- Aplicar a mano en el SQL Editor de Supabase.

-- Alinea el TTL de la tabla con el catálogo del cliente (`campusData.ts`).
update public.categories
   set ttl_hours = 720
 where id = 'computacion'
   and coalesce(ttl_hours, 0) <> 720;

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
  p_room_code            text    default null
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

  -- Moderadores y administradores no tienen rate limit. Para el resto,
  -- serializa las creaciones del mismo usuario para evitar superar el límite
  -- con solicitudes simultáneas.
  if v_role not in ('moderator', 'admin') then
    perform pg_advisory_xact_lock(hashtext(auth.uid()::text));

    -- El límite se calcula siempre con días UTC, independientemente de la
    -- zona horaria configurada en la sesión de Postgres.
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

  -- Estudiantes pueden sugerir `place` solo en infraestructura permitida;
  -- `entrada` y cualquier otra categoría siguen reservadas a mod/admin.
  if p_type = 'place' and v_role not in ('moderator', 'admin') then
    if p_category_id is null or p_category_id not in (
      'sala', 'computacion', 'casino', 'ascensor', 'escalera', 'rampa'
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

  -- El plazo no se acepta del cliente: se deduce del rol, tipo y categoría.
  v_is_permanent := (p_type = 'place' and v_role in ('moderator', 'admin'));

  if v_is_permanent then
    v_expires_at := null;
  elsif p_type = 'place' then
    -- Sugerencia de lugar de estudiante: visible desde el inicio con 30 días
    -- pendiente de verificación humana.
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
    floor, building_id, area_id, room_code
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
  boolean, text, timestamptz, timestamptz, timestamptz, integer, text, uuid, text
) from public, anon;
grant execute on function public.create_pin_with_daily_limit(
  public.pin_type, text, text, text, text, double precision, double precision,
  boolean, text, timestamptz, timestamptz, timestamptz, integer, text, uuid, text
) to authenticated, service_role;

-- Verificar = graduar un reporte o un lugar sugerido pendiente a permanente.
create or replace function public.verify_and_make_permanent(
  p_pin uuid,
  p_verifier_name text default 'Centro de Alumnos FIC'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pin            public.pins;
  v_verified_count integer;
begin
  if public.user_role() not in ('moderator', 'admin') then
    raise exception 'Solo moderadores y administradores pueden verificar pines.';
  end if;

  select * into v_pin from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Pin no encontrado.';
  end if;

  if v_pin.is_permanent then
    raise exception 'Este pin ya está verificado.';
  end if;

  if v_pin.type not in ('report', 'place') then
    raise exception 'Solo se pueden verificar reportes o lugares pendientes.';
  end if;

  update public.pins
  set is_permanent = true,
      type = 'place',
      expires_at = null,
      verifier_entity_name = coalesce(nullif(trim(p_verifier_name), ''), 'Centro de Alumnos UDP')
  where id = p_pin;

  if v_pin.creator_id is not null then
    perform public.adjust_karma(v_pin.creator_id, 25);

    select count(*) into v_verified_count
    from public.pins
    where creator_id = v_pin.creator_id and verifier_entity_name is not null;

    if v_verified_count >= 2 then
      insert into public.user_badges (user_id, badge_id)
      values (v_pin.creator_id, 'verified_creator')
      on conflict (user_id, badge_id) do nothing;
    end if;
  end if;
end;
$fn$;

revoke execute on function public.verify_and_make_permanent(uuid, text) from public, anon;
grant execute on function public.verify_and_make_permanent(uuid, text) to authenticated, service_role;

-- Cierra el desvío por UPDATE directo: sin esto, un estudiante podía crear un
-- `place` permitido (ej. `sala`) y luego hacer PATCH a `category_id = 'entrada'`
-- o cualquier categoría fuera de la lista mientras is_permanent fuera false.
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
    new.verifier_entity_name := old.verifier_entity_name;
    new.is_official := old.is_official;
    new.official_entity_name := old.official_entity_name;
    new.type := old.type;
    new.creator_id := old.creator_id;
    new.reports := old.reports;
    new.building_id := old.building_id;

    if new.floor is distinct from old.floor then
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
           'sala', 'computacion', 'casino', 'ascensor', 'escalera', 'rampa'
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
  return new;
end;
$fn$;
