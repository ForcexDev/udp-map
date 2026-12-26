-- Flujo completo de sugerencias de Lugar:
-- 1. Un `place` creado por admin/mod SIN marcar `p_is_official` (salvo `entrada`)
--    nace pendiente de revisión por 30 días (720 h), recorriendo el mismo flujo
--    que una sugerencia estudiantil (útil para aportes personales y pruebas).
-- 2. Cada sugerencia pendiente notifica a administración (`place_suggestion:<id>`)
--    con enlace directo al pin en el mapa (`/mapa?pin=<id>`).
-- 3. `verify_and_make_permanent` conserva la autoría original, acepta una nota
--    amable opcional (`p_note`), marca la sugerencia leída, envía la notificación
--    de aprobación (incluso en auto-prueba) y omite +25 karma en auto-verificación.
-- 4. `unverify_pin` acepta un motivo opcional (`p_reason`) que avisa al autor.
-- 5. `reject_place_suggestion` permite rechazar una sugerencia pendiente con
--    motivo amable y retirar el pin en una sola transacción.
--
-- Aplicar a mano en el SQL Editor de Supabase DESPUÉS de
-- `20261225000300_add_biblioteca_category.sql`.

begin;

-- ── 1. `create_pin_with_daily_limit`: `place` sin oficial nace pendiente ─────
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

  -- Un lugar es permanente directo solo si lo firma el equipo como oficial (o si
  -- es `entrada`, que siempre es infraestructura oficial). Si un admin/mod
  -- apaga «Publicar como Oficial», nace pendiente por 30 días igual que un
  -- estudiante.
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

-- ── 2. Notificar a administración cuando llega un lugar sugerido ─────────────
create or replace function public.notify_admins_about_place_suggestion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_author text;
begin
  if new.type <> 'place' or new.is_permanent then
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
    'Nueva sugerencia · ' || left(new.title, 80),
    coalesce(v_author, 'Estudiante UDP') || ' sugirió este lugar. Revísalo en el mapa.',
    '/mapa?pin=' || new.id::text,
    jsonb_build_object(
      'kind', 'place_suggestion',
      'pinId', new.id,
      'categoryId', new.category_id,
      'pinTitle', left(new.title, 100)
    ),
    'place_suggestion:' || new.id::text
  from public.profiles p
  where p.role = 'admin'
  on conflict (user_id, dedupe_key) do nothing;

  return new;
end;
$fn$;

revoke execute on function public.notify_admins_about_place_suggestion() from public, anon, authenticated;
drop trigger if exists on_place_suggestion_notification on public.pins;
create trigger on_place_suggestion_notification
  after insert on public.pins
  for each row execute function public.notify_admins_about_place_suggestion();

-- ── 3. `verify_and_make_permanent`: nota amable opcional y prueba sin karma ──
drop function if exists public.verify_and_make_permanent(uuid, text);
create or replace function public.verify_and_make_permanent(
  p_pin           uuid,
  p_verifier_name text default 'Equipo UDP',
  p_note          text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pin            public.pins;
  v_verified_count integer;
  v_self_verify    boolean;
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

  if v_pin.expires_at is null or v_pin.expires_at <= now() then
    raise exception 'PIN_EXPIRED';
  end if;
  if v_pin.category_id = 'entrada' then
    raise exception 'ENTRANCE_REQUIRES_STAFF_PLACE';
  end if;

  if v_pin.type not in ('report', 'place') then
    raise exception 'Solo se pueden verificar reportes o lugares pendientes.';
  end if;

  v_self_verify := (v_pin.creator_id is not null and v_pin.creator_id = auth.uid());

  perform set_config('udpmap.verify_note', coalesce(nullif(trim(p_note), ''), ''), true);
  perform set_config('udpmap.self_verify', case when v_self_verify then 'on' else 'off' end, true);

  update public.pins
  set is_permanent = true,
      verified_from = v_pin.type,
      type = 'place',
      expires_at = null,
      verifier_entity_name = case public.user_role() when 'admin' then 'Administración UDP' else 'Equipo UDP' end
  where id = p_pin;

  -- Marca leída la alerta de sugerencia pendiente para el equipo.
  update public.notifications
  set read_at = now()
  where dedupe_key = 'place_suggestion:' || p_pin::text
    and read_at is null;

  -- Auto-verificarse (p. ej. al probar el flujo desde admin) no suma karma.
  if v_pin.creator_id is not null and not v_self_verify then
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

revoke execute on function public.verify_and_make_permanent(uuid, text, text) from public, anon;
grant execute on function public.verify_and_make_permanent(uuid, text, text) to authenticated, service_role;

-- ── 4. `notify_pin_verified`: aviso amable con nota y soporte de auto-prueba ─
create or replace function public.notify_pin_verified()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_note text;
  v_self boolean;
  v_body text;
begin
  if new.is_permanent is not distinct from old.is_permanent then return new; end if;
  if not new.is_permanent then return new; end if;
  if new.creator_id is null then return new; end if;

  v_note := nullif(trim(coalesce(current_setting('udpmap.verify_note', true), '')), '');
  v_self := (current_setting('udpmap.self_verify', true) = 'on')
            or (new.creator_id = auth.uid());

  v_body := '“' || left(new.title, 80) || '” ya es permanente en el mapa'
    || case when v_self then '.' else '. Ganaste +25 de karma. ¡Gracias por aportar!' end;
  if v_note is not null then
    v_body := v_body || ' · ' || left(v_note, 220);
  end if;

  perform public.create_notification(
    new.creator_id,
    'pin_verified',
    'pins',
    '¡Tu lugar fue verificado!',
    v_body,
    '/mapa?pin=' || new.id::text,
    'pin_verified:' || new.id::text,
    jsonb_build_object(
      'kind', 'pin_verified',
      'pinId', new.id,
      'pinTitle', left(new.title, 100),
      'verifier', coalesce(new.verifier_entity_name, 'Administración UDP'),
      'karma', case when v_self then 0 else 25 end,
      'note', v_note
    ),
    auth.uid()
  );
  return new;
end;
$fn$;

revoke execute on function public.notify_pin_verified() from public, anon, authenticated;

-- ── 5. `unverify_pin`: motivo opcional y consistencia de karma ───────────────
drop function if exists public.unverify_pin(uuid, integer);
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
  if v_pin.creator_id is not null and v_reason is not null then
    perform public.create_notification(
      v_pin.creator_id,
      'moderation_update',
      'pins',
      'Se retiró la verificación de tu lugar',
      '“' || left(v_pin.title, 80) || '” volvió a tener plazo: ' || left(v_reason, 220),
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

-- ── 6. `reject_place_suggestion`: rechazar sugerencia pendiente con motivo ───
create or replace function public.reject_place_suggestion(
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
    raise exception 'Solo moderadores y administradores pueden rechazar sugerencias.';
  end if;

  select * into v_pin from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Pin no encontrado.';
  end if;

  if v_pin.type <> 'place' or v_pin.is_permanent then
    raise exception 'Solo se pueden rechazar sugerencias de lugar pendientes.';
  end if;

  update public.notifications
  set read_at = now()
  where dedupe_key = 'place_suggestion:' || p_pin::text
    and read_at is null;

  v_reason := nullif(trim(p_reason), '');
  if v_pin.creator_id is not null then
    v_body := case
      when v_reason is not null then
        '“' || left(v_pin.title, 80) || '” no pudo sumarse al mapa: ' || left(v_reason, 220)
      else
        '“' || left(v_pin.title, 80) || '” no pudo sumarse al mapa por ahora. ¡Gracias por avisar!'
    end;

    perform public.create_notification(
      v_pin.creator_id,
      'moderation_update',
      'pins',
      'Sobre tu sugerencia de lugar',
      v_body,
      '/mapa',
      'place_rejected:' || v_pin.id::text,
      jsonb_build_object(
        'kind', 'place_rejected',
        'pinTitle', left(v_pin.title, 100),
        'reason', v_reason
      ),
      auth.uid()
    );
  end if;

  delete from public.pins where id = p_pin;
end;
$fn$;

revoke execute on function public.reject_place_suggestion(uuid, text) from public, anon;
grant execute on function public.reject_place_suggestion(uuid, text) to authenticated, service_role;

commit;

-- Comprobación rápida (las cuatro columnas deben devolver true).
select
  exists (
    select 1 from pg_trigger where tgname = 'on_place_suggestion_notification'
  ) as trigger_sugerencia_admin,
  pg_get_functiondef('public.create_pin_with_daily_limit(public.pin_type,text,text,text,text,double precision,double precision,boolean,text,timestamptz,timestamptz,timestamptz,integer,text,uuid,text,integer)'::regprocedure) like '%v_is_official%' as rpc_pendiente_sin_oficial,
  pg_get_functiondef('public.verify_and_make_permanent(uuid,text,text)'::regprocedure) like '%p_note%' as rpc_verificar_con_nota,
  pg_get_functiondef('public.reject_place_suggestion(uuid,text)'::regprocedure) like '%place_rejected%' as rpc_rechazar_sugerencia;
