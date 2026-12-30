-- =============================================================================
-- UDP Map — BASELINE DEL ESQUEMA
-- =============================================================================
-- Fuente de reconstrucción del esquema versionado en un proyecto Supabase vacío.
-- Parte de la lectura de producción registrada el 2026-08-03 y agrega cambios
-- posteriores; no acredita el estado actual de un servicio remoto.
--
-- Las migraciones archivadas conservan historia y no se reaplican con este archivo.
-- Cada cambio de esquema mantiene migración nueva, baseline y referencia:
-- docs/referencia/base-de-datos.md. Operación: docs/guias/despliegue.md.
--
-- Orden sobre un proyecto nuevo:
--   1. supabase/schema/baseline.sql
--   2. supabase/seed/badges.sql
--   3. supabase/seed/seed.sql
--   4. Pasos manuales de docs/guias/despliegue.md: Auth, secretos, funciones,
--      cron y administradores. El esquema no provisiona esa configuración.

-- =============================================================================
-- 1. EXTENSIONES
-- =============================================================================
-- pg_cron y pg_net normalmente se activan desde el dashboard
-- (Database → Extensions) porque necesitan ir en esquemas concretos. Si estas
-- líneas fallan, actívalas ahí y vuelve a ejecutar desde este punto.

create extension if not exists pgcrypto      with schema extensions;
create extension if not exists "uuid-ossp"   with schema extensions;
create extension if not exists pg_cron       with schema pg_catalog;
create extension if not exists pg_net        with schema public;


-- =============================================================================
-- 2. TIPOS
-- =============================================================================
-- Los tres tipos de pin. `report` y `event` los crea cualquier estudiante;
-- `place` admite sugerencias estudiantiles y lugares permanentes del equipo.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'pin_type') then
    create type public.pin_type as enum ('place', 'event', 'report');
  end if;
end $$;

-- Tipo de área del mapeo interior. Determina el color por defecto en el mapa;
-- `areas.color` lo sobreescribe cuando el automático no convenga.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'area_kind') then
    create type public.area_kind as enum (
      'hall',       -- hall de acceso, recepción
      'corridor',   -- pasillo
      'cafeteria',  -- casino, cafetería
      'kiosk',      -- quiosco
      'lab',        -- laboratorio
      'office',     -- secretaría, oficinas
      'service',    -- baños, ascensores, escaleras
      'courtyard',  -- patio, explanada        (exterior)
      'sports',     -- cancha                  (exterior)
      'parking',    -- estacionamiento         (exterior)
      'green',      -- jardín                  (exterior)
      'other',
      'elevator',   -- cubo de ascensor, con altura propia
      'stairs'      -- cubo de escalera, con altura propia
    );
  end if;
end $$;

-- Grafo de navegación interior. Un nodo es un punto donde la persona puede
-- estar o decidir; una arista, un tramo que se puede recorrer.

do $$
begin
  if not exists (select 1 from pg_type where typname = 'nav_node_kind') then
    create type public.nav_node_kind as enum (
      'walk',      -- punto de pasillo, hall o lobby
      'door',      -- vano de puerta (de sala, de núcleo o interior)
      'room',      -- dentro de una sala: es el destino de una ruta
      'stairs',    -- descanso de escalera en una planta
      'elevator',  -- cabina de ascensor en una planta
      'entrance',  -- puerta de fachada: donde se empalma la ruta de calle
      'outdoor'    -- punto exterior (patio, vereda)
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'nav_edge_kind') then
    create type public.nav_edge_kind as enum ('walk', 'stairs', 'elevator');
  end if;
end $$;


-- =============================================================================
-- 3. TABLAS
-- =============================================================================
-- Orden por dependencias: catálogo → identidad → contenido → interacción →
-- moderación → notificaciones.

-- ── 3.1 Catálogo (datos de referencia, se cargan desde seed.sql) ────────────

create table if not exists public.campuses (
  id    text              primary key,
  name  text              not null,
  lat   double precision  not null,
  lng   double precision  not null
);

create table if not exists public.faculties (
  id          text              primary key,
  name        text              not null,
  name_en     text              not null,
  short_name  text              check (short_name is null or char_length(btrim(short_name)) between 1 and 12),
  campus_id   text              not null references public.campuses(id),
  lat         double precision  not null,
  lng         double precision  not null,
  polygon     jsonb,
  image       text
);

create table if not exists public.careers (
  id          serial  primary key,
  faculty_id  text    not null references public.faculties(id),
  name        text    not null,
  name_en     text    not null
);

-- ── Mapeo interior: edificio → planta → área ────────────────────────────────
-- Le dan a un punto del mapa los contenedores que le faltan por debajo de la
-- facultad. Se trazan a mano desde /admin/mapeo.
--
-- Las plantas son una TABLA y no un rango min/max en el edificio: con un rango,
-- añadir un subterráneo a un edificio ya mapeado obliga a recalcular y no hay
-- dónde poner "Zócalo". Los edificios de una facultad varían mucho entre sí.
-- El nivel 0 no existe: la planta baja es el 1 y el primer subterráneo el -1.
--
-- `buildings.code` es el prefijo del código de sala UDP: en E441.1.S101 el
-- edificio es E441. `height_m` solo se rellena para edificios que faltan en
-- OpenStreetMap; al resto ya los levanta en 3D el estilo del mapa.
create table if not exists public.buildings (
  id             text         primary key,
  faculty_id     text         not null references public.faculties(id) on delete cascade,
  name           text         not null check (char_length(name) between 1 and 120),
  short_name     text         check (short_name is null or char_length(short_name) <= 40),
  aliases        text[]       not null default '{}',
  footprint      jsonb        not null,
  default_floor  integer      not null default 1 check (default_floor <> 0),
  height_m       numeric      check (height_m is null or (height_m > 0 and height_m <= 500)),
  color          text         check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  sort_order     integer      not null default 0,
  created_at     timestamptz  not null default now(),
  updated_at     timestamptz  not null default now(),
  -- Cómo termina por arriba en 3D. NULL se dibuja como azotea plana.
  roof_style     text         check (roof_style is null or roof_style in ('flat', 'mansard', 'hip'))
);

create table if not exists public.building_floors (
  building_id  text     not null references public.buildings(id) on delete cascade,
  level        integer  not null check (level <> 0),
  label        text     check (label is null or char_length(label) <= 40),
  primary key (building_id, level)
);

-- El exterior no es una excepción sino un caso del mismo modelo: el patio es un
-- área con building_id y floor en null, y areas_floor_coherent obliga a que
-- esos dos vayan siempre juntos. La clave foránea compuesta impide que un área
-- cuelgue de una planta que no existe; con MATCH SIMPLE no se evalúa cuando
-- building_id es null, que es justo lo que hace falta para el exterior.
create table if not exists public.areas (
  id           uuid         primary key default gen_random_uuid(),
  faculty_id   text         not null references public.faculties(id) on delete cascade,
  building_id  text         references public.buildings(id) on delete cascade,
  floor        integer,
  kind         public.area_kind not null default 'other',
  -- La lista de tipos siempre se queda corta en un edificio real. Con
  -- kind = 'other' este texto lleva el nombre del tipo y es el que se muestra.
  custom_kind  text         check (custom_kind is null or char_length(custom_kind) between 1 and 40),
  name         text         not null check (char_length(name) between 1 and 120),
  polygon      jsonb        not null,
  color        text         check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  sort_order   integer      not null default 0,
  created_at   timestamptz  not null default now(),
  updated_at   timestamptz  not null default now(),
  -- Solo ascensores y escaleras (migración 20261211000000).
  height_m     numeric      check (height_m is null or (height_m > 0 and height_m <= 500)),

  constraint areas_floor_coherent check (
    (building_id is null and floor is null) or
    (building_id is not null and floor is not null)
  ),

  constraint areas_floor_fkey foreign key (building_id, floor)
    references public.building_floors(building_id, level) on delete cascade
);

-- Lo que hay en un patio y no es un lugar: árboles, rejas, cubiertas. Fuera de
-- `areas` porque un área resuelve pines y entra en las rutas. En `stairs` y
-- `ramp` la línea va de abajo hacia arriba.
create table if not exists public.outdoor_elements (
  id           uuid         primary key default gen_random_uuid(),
  faculty_id   text         not null references public.faculties(id) on delete cascade,
  kind         text         not null check (kind in (
    'tree', 'palm', 'lamp', 'bin', 'bollard',
    'bench', 'fence', 'wall', 'stairs', 'ramp',
    'lawn', 'planter', 'slab', 'canopy'
  )),
  geometry     jsonb        not null,
  -- Metros sobre el suelo donde empieza, y altura total a la que llega.
  base_m       numeric      not null default 0 check (base_m >= 0 and base_m <= 100),
  height_m     numeric      not null check (height_m > 0 and height_m <= 100),
  -- Radio de copa en puntos, ancho en líneas. Los polígonos no lo usan.
  size_m       numeric      check (size_m is null or (size_m > 0 and size_m <= 50)),
  color        text         check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  sort_order   integer      not null default 0,
  created_at   timestamptz  not null default now(),
  updated_at   timestamptz  not null default now(),

  constraint outdoor_elements_top_above_base check (height_m > base_m),
  constraint outdoor_elements_geometry_matches_kind check (
    geometry->>'type' is not null and
    geometry->>'type' = case
      when kind in ('tree', 'palm', 'lamp', 'bin', 'bollard') then 'Point'
      when kind in ('bench', 'fence', 'wall', 'stairs', 'ramp') then 'LineString'
      else 'Polygon'
    end
  )
);

-- ── Navegación interior: nodos y aristas ────────────────────────────────────
-- Un grafo explícito, no deducido de los polígonos de `areas`: inferir pasillos
-- de la geometría es frágil, y unas decenas de nodos por planta se rutean y se
-- prueban sin esfuerzo. El editor de /admin/mapeo genera los nodos de pasillo a
-- partir de su eje y de las puertas, y las aristas verticales uniendo los nodos
-- que comparten `shaft` en plantas consecutivas.
--
-- El exterior sigue el modelo de `areas`: building_id y floor null a la vez.
-- Las aristas no tienen sentido; nav_edges_pair_uniq impide repetirlas al revés.
-- Migración 20261023000000.
create table if not exists public.nav_nodes (
  id           uuid         primary key default gen_random_uuid(),
  faculty_id   text         not null references public.faculties(id) on delete cascade,
  building_id  text         references public.buildings(id) on delete cascade,
  floor        integer,
  kind         public.nav_node_kind not null,
  lng          double precision not null,
  lat          double precision not null,
  -- Lo que la persona ve en este punto, con su artículo ("los torniquetes").
  landmark     text         check (landmark is null or char_length(landmark) <= 80),
  -- Solo exterior: por dónde se camina hasta aquí ("la vereda de Vergara").
  via          text         check (via is null or char_length(via) <= 80),
  -- Sala a la que pertenece un nodo `room` o `door`.
  area_id      uuid         references public.areas(id) on delete set null,
  -- Llave con pins.room_code; se compara normalizado, se guarda como se escribió.
  room_code    text         check (room_code is null or char_length(room_code) between 1 and 40),
  -- Núcleo vertical ("ESC-A", "ASC-1") que agrupa sus nodos entre plantas.
  shaft        text         check (shaft is null or char_length(shaft) <= 20),
  -- Ancho del vano: dibuja la puerta y corta el muro en la vista 3D.
  width_m      numeric      check (width_m is null or (width_m > 0 and width_m <= 10)),
  created_at   timestamptz  not null default now(),
  updated_at   timestamptz  not null default now(),

  constraint nav_nodes_floor_coherent check (
    (building_id is null and floor is null) or
    (building_id is not null and floor is not null)
  ),
  constraint nav_nodes_floor_fkey foreign key (building_id, floor)
    references public.building_floors(building_id, level) on delete cascade,
  constraint nav_nodes_vertical_has_shaft check (
    kind not in ('stairs', 'elevator') or shaft is not null
  )
);

create table if not exists public.nav_edges (
  id          uuid     primary key default gen_random_uuid(),
  faculty_id  text     not null references public.faculties(id) on delete cascade,
  a           uuid     not null references public.nav_nodes(id) on delete cascade,
  b           uuid     not null references public.nav_nodes(id) on delete cascade,
  kind        public.nav_edge_kind not null default 'walk',
  -- false = no apta para silla de ruedas. Una escalera nunca lo es.
  step_free   boolean  not null default true,
  constraint nav_edges_not_loop check (a <> b),
  constraint nav_edges_stairs_not_step_free check (kind <> 'stairs' or step_free = false)
);

-- ttl_hours: cuánto vive un reporte de esta categoría antes de expirar.
-- kind distingue las categorías de reporte de las de evento; los lugares
-- (`place`) reutilizan categorías de `report` (las sugerencias de estudiante se
-- acotan en create_pin_with_daily_limit con plazo fijo de 720 h).
create table if not exists public.categories (
  id          text     primary key,
  kind        text     not null check (kind in ('report', 'event')),
  name        text     not null,
  name_en     text     not null,
  color       text     not null,
  svg_path    text,
  ttl_hours   integer
);

create table if not exists public.badges (
  id              text  primary key,
  name            text  not null,
  name_en         text  not null,
  description     text  not null,
  description_en  text  not null
);

-- Correos que reciben rol admin automáticamente al registrarse
-- (lo aplica handle_new_user). Se rellena a mano, no va en el seed.
create table if not exists public.admin_emails (
  email  text  primary key
);


-- ── 3.2 Identidad ───────────────────────────────────────────────────────────

-- Espejo de auth.users con los datos de la aplicación. Lo crea el trigger
-- on_auth_user_created; nunca se inserta desde el cliente.
create table if not exists public.profiles (
  id          uuid         primary key references auth.users(id) on delete cascade,
  email       text         not null unique,
  name        text,
  role        text         not null default 'student'
                           check (role in ('guest', 'student', 'moderator', 'admin')),
  faculty_id  text         references public.faculties(id),
  career      text,
  year        integer,
  karma       integer      not null default 0,
  avatar_url  text,
  created_at  timestamptz  not null default now()
);


-- ── 3.3 Contenido ───────────────────────────────────────────────────────────

-- reports: columna heredada de la v1. Siempre vale 0: nada la incrementa y
-- nada la lee. El sistema real de denuncias es public.content_reports.
create table if not exists public.pins (
  id                    uuid              primary key default gen_random_uuid(),
  type                  public.pin_type   not null,
  title                 text              not null check (char_length(title) between 3 and 80),
  description           text              check (char_length(description) <= 1500),
  category_id           text              references public.categories(id),
  faculty_id            text              references public.faculties(id),
  lat                   double precision  not null,
  lng                   double precision  not null,
  -- floor NO se deduce del punto: desde arriba, el piso 1 y el 3 son el mismo
  -- sitio. Lo elige quien publica. floor_to permite rangos multipiso (p. ej.
  -- Casino Biblioteca en -2 y -1, o ascensores de S1 a 5). building_id y
  -- area_id sí se deducen.
  floor                 integer,
  floor_to              integer,
  constraint pins_floor_range_valid check (
    floor_to is null
    or (floor is not null and floor <> 0 and floor_to <> 0 and floor_to > floor)
  ),
  building_id           text              references public.buildings(id) on delete set null,
  area_id               uuid              references public.areas(id) on delete set null,
  -- Código de sala de la universidad (E441.1.S101, SMV-03). Texto libre: no
  -- decide edificio ni planta, solo sirve para buscar y para cruzar con el
  -- sistema de horarios. Vive en el pin porque un edificio hospeda salas con
  -- esquemas distintos y hay salas sin código.
  room_code             text              check (room_code is null or char_length(room_code) between 1 and 40),
  -- Heredada de la v1, siempre null. La reemplaza building_id.
  building              text,
  creator_id            uuid              references public.profiles(id) on delete set null,
  votes_up              integer           not null default 0,
  votes_down            integer           not null default 0,
  reports               integer           not null default 0,
  is_permanent          boolean           not null default false,
  expires_at            timestamptz,
  starts_at             timestamptz,
  ends_at               timestamptz,
  is_official           boolean           not null default false,
  created_at            timestamptz       not null default now(),
  official_entity_name  text,
  verifier_entity_name  text,
  verified_from         public.pin_type
);

create table if not exists public.pin_photos (
  id          uuid         primary key default gen_random_uuid(),
  pin_id      uuid         not null references public.pins(id) on delete cascade,
  url         text         not null,
  width       integer,
  height      integer,
  created_at  timestamptz  not null default now()
);

-- Galería de una facultad, de un edificio o de un área exterior (el Patio, una
-- plaza). Exactamente uno de los tres ids va relleno, y el CHECK lo garantiza.
-- FK anulables en vez del par (entity_type, entity_id) para conservar la
-- integridad referencial y el borrado en cascada: un `text` que apunta a tres
-- tablas no puede tener FK. `sort_order` 0 es la portada.
create table if not exists public.place_photos (
  id           uuid         primary key default gen_random_uuid(),
  faculty_id   text         references public.faculties(id) on delete cascade,
  building_id  text         references public.buildings(id) on delete cascade,
  area_id      uuid         references public.areas(id) on delete cascade,
  url          text         not null,
  width        integer,
  height       integer,
  sort_order   integer      not null default 0,
  created_at   timestamptz  not null default now(),
  constraint place_photos_one_owner check (num_nonnulls(faculty_id, building_id, area_id) = 1)
);

create index if not exists place_photos_faculty_idx
  on public.place_photos (faculty_id, sort_order)
  where faculty_id is not null;

create index if not exists place_photos_building_idx
  on public.place_photos (building_id, sort_order)
  where building_id is not null;

create index if not exists place_photos_area_idx
  on public.place_photos (area_id, sort_order)
  where area_id is not null;

create table if not exists public.pin_comments (
  id          uuid         primary key default gen_random_uuid(),
  pin_id      uuid         not null references public.pins(id) on delete cascade,
  author_id   uuid         references public.profiles(id) on delete set null,
  body        text         not null check (char_length(body) between 1 and 400),
  created_at  timestamptz  not null default now(),
  parent_comment_id uuid,
  constraint pin_comments_pin_id_id_key unique (pin_id, id),
  constraint pin_comments_no_self_reply check (parent_comment_id <> id),
  constraint pin_comments_parent_fk foreign key (pin_id, parent_comment_id)
    references public.pin_comments (pin_id, id) on delete set null (parent_comment_id)
);

-- Programa opcional de un evento (bloques horarios). La interfaz edita esto
-- reemplazando el set completo (delete + insert), no hay policy de update.
create table if not exists public.pin_schedule_items (
  id          uuid         primary key default gen_random_uuid(),
  pin_id      uuid         not null references public.pins(id) on delete cascade,
  starts_at   timestamptz  not null,
  ends_at     timestamptz,
  title       text         not null check (char_length(title) between 1 and 120),
  subtitle    text         check (subtitle is null or char_length(subtitle) <= 160),
  sort_order  integer      not null default 0,
  created_at  timestamptz  not null default now()
);

create table if not exists public.floor_plans (
  id             uuid   primary key default gen_random_uuid(),
  place_pin_id   uuid   references public.pins(id) on delete set null,
  faculty_id     text   references public.faculties(id),
  building       text   not null,
  floor          integer not null,
  geojson        jsonb  not null,
  bounds         jsonb,
  image_overlay  text
);


-- ── 3.4 Interacción ─────────────────────────────────────────────────────────

create table if not exists public.pin_votes (
  pin_id   uuid      not null references public.pins(id) on delete cascade,
  user_id  uuid      not null references public.profiles(id) on delete cascade,
  value    smallint  not null check (value in (1, -1)),
  primary key (pin_id, user_id)
);

create table if not exists public.favorites (
  user_id  uuid  not null references public.profiles(id) on delete cascade,
  pin_id   uuid  not null references public.pins(id) on delete cascade,
  primary key (user_id, pin_id)
);

create table if not exists public.event_rsvps (
  pin_id   uuid  not null references public.pins(id) on delete cascade,
  user_id  uuid  not null references public.profiles(id) on delete cascade,
  status   text  not null check (status in ('going', 'interested')),
  -- Cuándo se creó el recordatorio de este evento para esta persona. Es lo que
  -- impide repetirlo: la fila de `notifications` no sirve de barrera porque su
  -- dueño puede borrarla. La escribe solo la base (enqueue_event_reminder);
  -- authenticated tiene INSERT y UPDATE por columnas, sin esta (ver 9.1).
  -- Al final, como la deja la migración 20261021000100.
  reminded_at  timestamptz,
  primary key (pin_id, user_id)
);

-- Bitácora del límite diario de creación de pines. La fila sobrevive al pin
-- (pin_id queda en null si se borra) para que borrar y recrear no reinicie el
-- contador del día.
create table if not exists public.pin_creation_events (
  id          uuid         primary key default gen_random_uuid(),
  pin_id      uuid         references public.pins(id) on delete set null,
  creator_id  uuid         not null references public.profiles(id) on delete cascade,
  created_at  timestamptz  not null default now()
);


-- ── 3.5 Foro ────────────────────────────────────────────────────────────────

create table if not exists public.forum_threads (
  id                    uuid         primary key default gen_random_uuid(),
  faculty_id            text         references public.faculties(id) on delete set null,
  author_id             uuid         not null references public.profiles(id) on delete cascade,
  title                 text         not null,
  content               text         not null,
  tags                  text[]       default '{}'::text[],
  votes_up              integer      default 0,
  votes_down            integer      default 0,
  is_pinned             boolean      default false,
  created_at            timestamptz  not null default timezone('utc', now()),
  updated_at            timestamptz  not null default timezone('utc', now()),
  is_official           boolean      not null default false,
  official_entity_name  text
);

create table if not exists public.forum_comments (
  id                 uuid         primary key default gen_random_uuid(),
  thread_id          uuid         not null references public.forum_threads(id) on delete cascade,
  parent_comment_id  uuid         references public.forum_comments(id) on delete cascade,
  author_id          uuid         not null references public.profiles(id) on delete cascade,
  content            text         not null,
  created_at         timestamptz  not null default timezone('utc', now())
);

create table if not exists public.forum_votes (
  thread_id  uuid     not null references public.forum_threads(id) on delete cascade,
  user_id    uuid     not null references public.profiles(id) on delete cascade,
  value      integer  check (value in (1, -1)),
  primary key (thread_id, user_id)
);


-- ── 3.6 Gamificación ────────────────────────────────────────────────────────

create table if not exists public.user_badges (
  user_id     uuid         not null references public.profiles(id) on delete cascade,
  badge_id    text         not null references public.badges(id) on delete cascade,
  awarded_at  timestamptz  not null default now(),
  primary key (user_id, badge_id)
);


-- ── 3.7 Moderación ──────────────────────────────────────────────────────────

-- snapshot guarda una copia del contenido denunciado para que el admin pueda
-- juzgarlo aunque el autor lo borre mientras tanto.
create table if not exists public.content_reports (
  id                 uuid         primary key default gen_random_uuid(),
  target_type        text         not null check (target_type in ('pin', 'pin_comment', 'forum_thread', 'forum_comment')),
  target_id          uuid         not null,
  reporter_id        uuid         not null references public.profiles(id) on delete cascade,
  reason             text         not null check (reason in ('spam', 'harassment', 'misinformation', 'inappropriate', 'other', 'owner_removal')),
  details            text         check (details is null or char_length(details) <= 1000),
  snapshot           jsonb        not null,
  status             text         not null default 'pending'
                                  check (status in ('pending', 'reviewing', 'resolved', 'dismissed')),
  assigned_to        uuid         references public.profiles(id) on delete set null,
  resolution_action  text         check (resolution_action is null or resolution_action in ('dismiss', 'delete')),
  resolution_note    text         check (resolution_note is null or char_length(resolution_note) <= 1000),
  created_at         timestamptz  not null default now(),
  updated_at         timestamptz  not null default now(),
  resolved_at        timestamptz
);


-- ── 3.8 Notificaciones y push ───────────────────────────────────────────────

-- dedupe_key + user_id es único: evita notificar dos veces el mismo hecho.
create table if not exists public.notifications (
  id          uuid         primary key default gen_random_uuid(),
  user_id     uuid         not null references public.profiles(id) on delete cascade,
  actor_id    uuid         references public.profiles(id) on delete set null,
  -- 'announcement' + 'system' son los avisos de difusión del panel. Tienen tipo
  -- propio porque antes se guardaban como 'achievement'/'profile': un corte de
  -- agua le llegaba a cada estudiante disfrazado de logro y se le mezclaba
  -- entre sus insignias al filtrar.
  type        text         not null check (type in ('achievement', 'forum_reply', 'event_reminder', 'moderation_report', 'moderation_update', 'announcement', 'pin_verified', 'pin_comment', 'event_official')),
  -- 'pins' es TU contenido en el mapa: ni tu perfil, ni el foro, ni un evento.
  category    text         not null check (category in ('profile', 'forum', 'events', 'moderation', 'system', 'pins')),
  audience    text         not null default 'personal' check (audience in ('personal', 'admin')),
  title       text         not null,
  body        text         not null,
  url         text         not null default '/',
  payload     jsonb        not null default '{}'::jsonb,
  dedupe_key  text         not null,
  read_at     timestamptz,
  created_at  timestamptz  not null default now(),
  unique (user_id, dedupe_key)
);

create table if not exists public.push_subscriptions (
  id          uuid         primary key default gen_random_uuid(),
  user_id     uuid         not null references public.profiles(id) on delete cascade,
  endpoint    text         not null unique,
  p256dh      text         not null,
  auth        text         not null,
  user_agent  text,
  created_at  timestamptz  not null default now(),
  updated_at  timestamptz  not null default now()
);

-- Cola de entrega Web Push. La drena la Edge Function send-push, invocada por
-- un cron cada minuto.
--
-- pending → sent | failed | expired. `expired` es "ya no hay a quién enviarla":
-- el servicio push dijo 404/410 o la suscripción se borró antes del envío.
--
-- Reclamar una fila es empujar `next_attempt_at` al futuro (el lease) y contar el
-- intento: claim_push_deliveries. No hay estado `processing`: sin un recuperador
-- se quedaría atascado, mientras que el lease vence solo. El cierre
-- (finish_push_deliveries) solo escribe si `attempts` sigue siendo el reclamado.
--
-- subscription_id es anulable y su FK es SET NULL, no CASCADE: con CASCADE,
-- borrar la suscripción (lo que send-push hace tras un 410) se llevaba también
-- el rastro del fallo. El trigger push_subscriptions_expire_deliveries pasa a
-- `expired` las pendientes antes de que la FK les quite la suscripción; sin él
-- quedarían huérfanas y `pending` para siempre.
--
-- push_host es el HOST del servicio push, nunca el endpoint completo: el
-- endpoint es una URL de capacidad y no tiene por qué sobrevivir a la baja.
create table if not exists public.notification_push_deliveries (
  id               uuid         primary key default gen_random_uuid(),
  notification_id  uuid         not null references public.notifications(id) on delete cascade,
  subscription_id  uuid         references public.push_subscriptions(id) on delete set null,
  status           text         not null default 'pending' check (status in ('pending', 'sent', 'failed', 'expired')),
  attempts         integer      not null default 0 check (attempts >= 0),
  next_attempt_at  timestamptz  not null default now(),
  last_error       text,
  sent_at          timestamptz,
  created_at       timestamptz  not null default now(),
  -- Al final, como la deja la migración 20261021000000, para que el orden de
  -- columnas sea el mismo se reconstruya de una forma o de otra.
  push_host        text,
  unique (notification_id, subscription_id)
);


-- ── 3.9 Limpieza de Storage ─────────────────────────────────────────────────

-- Postgres no puede borrar un archivo de Storage: eliminar la fila de
-- storage.objects quita el metadato pero deja el binario en S3, invisible y
-- facturable. Por eso el trigger sobre pin_photos solo encola la ruta, y el
-- borrado real lo hace la Edge Function storage-gc, que sí habla con esa API.
create table if not exists public.storage_cleanup_queue (
  id            bigserial    primary key,
  bucket_id     text         not null,
  path          text         not null,
  attempts      integer      not null default 0 check (attempts >= 0),
  last_error    text,
  created_at    timestamptz  not null default now(),
  processed_at  timestamptz
);

comment on table public.storage_cleanup_queue is
  'Archivos de Storage pendientes de borrar. La llena un trigger sobre pin_photos y la drena la Edge Function storage-gc.';


-- =============================================================================
-- 4. ÍNDICES
-- =============================================================================
-- Solo los que no crean las constraints. Las claves primarias y las columnas
-- unique ya vienen indexadas.

create index if not exists pins_expires_idx  on public.pins (expires_at);
create index if not exists pins_faculty_idx  on public.pins (faculty_id);
create index if not exists pins_lat_lng_idx  on public.pins (lat, lng);
create index if not exists pins_type_idx     on public.pins (type);
create index if not exists pins_building_floor_idx on public.pins (building_id, floor);
create index if not exists pins_area_idx           on public.pins (area_id);
-- Quien escribe "s101" espera encontrar la S101.
create index if not exists pins_room_code_idx on public.pins (upper(room_code))
  where room_code is not null;

create index if not exists pin_photos_pin_idx         on public.pin_photos (pin_id);
create index if not exists pin_comments_parent_idx on public.pin_comments (pin_id, parent_comment_id);
create index if not exists pin_comments_pin_created_idx on public.pin_comments (pin_id, created_at desc);
create index if not exists pin_schedule_items_pin_starts_idx on public.pin_schedule_items (pin_id, starts_at);

create index if not exists pin_creation_events_creator_day_idx
  on public.pin_creation_events (creator_id, created_at desc);
-- Un pin no puede aparecer dos veces en la bitácora, pero pin_id sí puede ser
-- null (cuando el pin se borró), y de ahí el índice parcial.
create unique index if not exists pin_creation_events_pin_uidx
  on public.pin_creation_events (pin_id) where pin_id is not null;

-- Mapeo interior. El editor y el mapa siempre consultan "lo de esta facultad"
-- o "lo de esta planta de este edificio". El índice de `code` es parcial porque
-- la columna es opcional, y va en mayúsculas para que E441 y e441 choquen.
create index if not exists buildings_faculty_idx on public.buildings (faculty_id);
create index if not exists areas_faculty_idx on public.areas (faculty_id);
create index if not exists areas_building_floor_idx on public.areas (building_id, floor);
create index if not exists outdoor_elements_faculty_idx on public.outdoor_elements (faculty_id);

-- El grafo se carga por facultad. room_code se busca en mayúsculas, como lo
-- compara el cliente; area_id y b cubren las FK que borran en cascada.
create unique index if not exists nav_edges_pair_uniq
  on public.nav_edges (least(a, b), greatest(a, b));
create index if not exists nav_nodes_faculty_idx on public.nav_nodes (faculty_id);
create index if not exists nav_nodes_building_floor_idx on public.nav_nodes (building_id, floor);
create index if not exists nav_nodes_room_code_idx
  on public.nav_nodes (upper(room_code)) where room_code is not null;
create index if not exists nav_nodes_area_idx on public.nav_nodes (area_id) where area_id is not null;
create index if not exists nav_edges_faculty_idx on public.nav_edges (faculty_id);
create index if not exists nav_edges_b_idx on public.nav_edges (b);

create index if not exists idx_forum_threads_created  on public.forum_threads (created_at desc);
create index if not exists idx_forum_threads_faculty  on public.forum_threads (faculty_id);
create index if not exists idx_forum_comments_thread  on public.forum_comments (thread_id);
create index if not exists idx_forum_comments_parent  on public.forum_comments (parent_comment_id);

create table if not exists public.notification_preferences (
  user_id     uuid        not null references public.profiles(id) on delete cascade,
  category    text        not null constraint notification_preferences_category_check
                          check (category in ('profile', 'forum', 'events', 'events_verified', 'moderation', 'system', 'pins')),
  /** Si se guarda la notificación en la campana. */
  in_app      boolean     not null default true,
  /** Si además sale al teléfono. Requiere in_app: no se puede mandar push de
   *  algo que no existe. Lo impone el CHECK de abajo, no la interfaz. */
  push        boolean     not null default true,
  /** Solo para `events_verified`: NULL = solo `profiles.faculty_id`, `['*']` = todo el campus,
   *  o lista explícita de ids de `faculties` (incl. Biblioteca, Deportes, etc.). */
  faculty_ids text[]      null,
  updated_at  timestamptz not null default now(),
  primary key (user_id, category),
  constraint push_needs_in_app check (in_app or not push),
  constraint notification_preferences_faculty_ids_scope check (
    faculty_ids is null
    or (
      category = 'events_verified'
      and array_position(faculty_ids, null) is null
      and coalesce(array_length(faculty_ids, 1), 0) <= 50
    )
  )
);

create table if not exists public.moderator_capabilities (
  user_id     uuid        not null references public.profiles(id) on delete cascade,
  capability  text        not null check (capability in (
                            'mapping',   -- trazar edificios, plantas y áreas
                            'reports',   -- ver y resolver denuncias
                            'verify',    -- verificar pines y alargar plazos
                            'content',   -- editar y borrar contenido ajeno
                            'official'   -- marcar eventos y publicar como entidad
                          )),
  granted_by  uuid        references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (user_id, capability)
);

-- ── 3.9 Registro de actividad ───────────────────────────────────────────────

-- Un log de solo-añadir para administración. Existe porque "actividad" antes se
-- reconstruía leyendo los últimos pines y denuncias VIVOS: lo que se borraba
-- desaparecía del registro, que es justo lo que habría que poder auditar.
--
-- La clave es `bigint identity` y no uuid a propósito: 8 bytes en vez de 16, y
-- al ser de solo-añadir, ordenar por id ya es ordenar por fecha. Tampoco se
-- guarda el contenido — solo un resumen de una línea y los ids—, así que una
-- fila anda por los 150-250 bytes. Se poda con `prune_activity_log`.
create table if not exists public.activity_log (
  id           bigint       generated always as identity primary key,
  -- `set null`: si se borra la cuenta, el hecho ocurrió igual.
  actor_id     uuid         references public.profiles(id) on delete set null,
  action       text         not null check (action in (
                              'pin_created', 'pin_deleted',
                              'pin_verified', 'pin_unverified',
                              'report_filed', 'report_claimed',
                              'report_resolved', 'report_dismissed',
                              'role_changed', 'broadcast_sent',
                              'push_unsubscribed', 'capability_changed',
                              'profile_updated'
                            )),
  target_type  text         check (target_type is null or target_type in ('pin', 'report', 'profile', 'broadcast')),
  target_id    uuid,
  summary      text         not null check (char_length(summary) <= 200),
  metadata     jsonb        not null default '{}'::jsonb,
  created_at   timestamptz  not null default now()
);

create index if not exists activity_log_created_idx
  on public.activity_log (created_at desc);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, category, created_at desc) where read_at is null;

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

create index if not exists notification_deliveries_pending_idx
  on public.notification_push_deliveries (next_attempt_at, created_at) where status = 'pending';
-- Lo usan register_push_subscription (borra por esta columna en cada vuelta a
-- primer plano), el trigger que expira las pendientes y la acción SET NULL de
-- la FK al borrar una suscripción.
create index if not exists notification_deliveries_subscription_idx
  on public.notification_push_deliveries (subscription_id);

create index if not exists storage_cleanup_pending_idx
  on public.storage_cleanup_queue (created_at)
  where processed_at is null;

create index if not exists content_reports_queue_idx
  on public.content_reports (status, created_at desc);
-- Un mismo usuario no puede tener dos denuncias abiertas sobre el mismo
-- contenido; sí puede volver a denunciar una vez resuelta la anterior.
create unique index if not exists content_reports_active_reporter_target_uidx
  on public.content_reports (reporter_id, target_type, target_id)
  where status in ('pending', 'reviewing');


-- =============================================================================
-- 5. FUNCIONES
-- =============================================================================
-- Casi todas son SECURITY DEFINER: se ejecutan con los permisos de postgres,
-- no con los de quien llama. Es lo que permite que un estudiante cree un pin
-- (pasando por el límite diario) sin tener INSERT directo sobre la tabla, y
-- que las políticas RLS puedan leer public.profiles pese a que anon y
-- authenticated no tienen SELECT a nivel de tabla sobre ella.
--
-- Regla: toda función SECURITY DEFINER debe fijar `set search_path`. Sin él,
-- quien llama puede anteponer un esquema propio y hacer que la función use su
-- versión de una tabla. Aquí no hay excepciones.

-- ── 5.1 Rol efectivo del usuario ────────────────────────────────────────────
-- La usan casi todas las políticas RLS. Es SECURITY DEFINER porque lee
-- profiles, sobre la que quien llama no tiene SELECT de tabla. Devuelve
-- 'guest' cuando no hay sesión, para que las políticas puedan comparar
-- siempre contra un texto y nunca contra null.

create or replace function public.user_role()
returns text
language sql
stable
security definer
set search_path = public
as $fn$
  select coalesce((select role from profiles where id = auth.uid()), 'guest')
$fn$;


-- ── 5.2 Alta de usuario ─────────────────────────────────────────────────────
-- Único punto donde se crea una fila en profiles. Rechaza cualquier correo
-- que no sea @mail.udp.cl y concede rol admin si el correo está en
-- admin_emails.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if lower(new.email) not like '%@mail.udp.cl' then
    raise exception 'Solo cuentas @mail.udp.cl pueden registrarse en UDP Map';
  end if;
  insert into public.profiles (id, email, name, avatar_url, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url',
    case
      when exists (select 1 from admin_emails where email = lower(new.email)) then 'admin'
      else 'student'
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$fn$;


-- ── 5.3 Protección de campos ────────────────────────────────────────────────
-- Estos tres triggers son la segunda línea de defensa. RLS decide QUIÉN puede
-- tocar una fila; estos deciden QUÉ COLUMNAS puede tocar. Sin ellos, la
-- política pins_owner_update dejaría a un estudiante marcarse el pin como
-- verificado u oficial editando su propio pin.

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

-- Mover un pin de sitio es permiso de moderador, y hasta el 2026-08-26 eso solo
-- lo comprobaba la interfaz: era el único permiso del proyecto en esa situación.
-- `pins_owner_update` deja al autor escribir su fila y protect_pin_sensitive_fields
-- protege `building_id` y `area_id` pero no `lat`/`lng`, así que un PATCH movía
-- el pin y dejaba el edificio viejo colgando.
--
-- Va en un trigger aparte y no como dos líneas más en protect_pin_sensitive_fields
-- por el orden: los BEFORE se disparan por orden alfabético y `prevent` va antes
-- que `protect`, así que mover a un punto ocupado habría respondido
-- PIN_LOCATION_OCCUPIED en vez de "te falta el permiso". `authorize` ordena antes
-- que los dos.
--
-- Exime a service_role, al revés que validate_pin_floor, y la diferencia no es un
-- descuido: una planta inexistente está mal la escriba quien la escriba, mientras
-- que "quién puede mover un pin" no significa nada frente a la llave que ES la
-- administración. Bloquearla solo haría fallar el mantenimiento a mano. `anon` no
-- se cuela por ahí: las dos políticas de UPDATE sobre `pins` exigen ser el autor
-- o ser moderador, y sin sesión no se cumple ninguna.
create or replace function public.authorize_pin_move()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  -- El trigger va acotado a `update of lat, lng`, pero eso dispara también
  -- cuando se escribe el mismo valor. Mover es cambiar de sitio.
  if new.lat is not distinct from old.lat
     and new.lng is not distinct from old.lng then
    return new;
  end if;

  -- Sin sesión no hay a quién pedirle permiso: es service_role o el SQL Editor.
  if auth.uid() is null then
    return new;
  end if;

  if public.user_role() in ('moderator', 'admin') then
    return new;
  end if;

  raise exception 'Mover un pin de sitio es permiso de moderador.';
end;
$fn$;


-- La planta de un pin tiene que existir de verdad.
--
-- Está en un trigger y no dentro de create_pin_with_daily_limit por dos razones.
-- Una: `floor` es de los pocos campos que el autor escribe con un UPDATE directo
-- a la tabla —protect_pin_sensitive_fields lo deja pasar a propósito— así que
-- validar solo al crear no cierra nada. Dos: los triggers también se disparan
-- para service_role, o sea que cubren lo que se escribe a mano desde el SQL
-- Editor, que es por donde entraron los primeros pines en plantas inexistentes.
--
-- El daño de no tener esto no es de seguridad: es que el pin se vuelve
-- INVISIBLE. El selector solo ofrece los niveles que existen en building_floors
-- (`facultyLevels`) y un pin se ve si su planta es la activa
-- (`pinVisibleOnFloor`), así que una planta que nadie declaró no tiene chip que
-- la seleccione. El pin existe, gasta cupo diario y no lo ve ni su autor.
--
-- Es más laxa que la FK de `areas` a propósito: un área siempre se dibuja dentro
-- de un edificio, un pin puede tener planta sin edificio.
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

-- INVOKER conserva el rol que ejecuta el UPDATE, también dentro de una RPC DEFINER.
create or replace function public.protect_profile_privileged_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $fn$
begin
  if public.user_role() = 'admin'
     or (auth.jwt() ->> 'role') = 'service_role'
     or current_user in ('postgres', 'service_role', 'supabase_admin', 'dashboard_user', 'supabase_owner')
     or pg_has_role(current_user, 'postgres', 'member') then
    return new;
  end if;

  if new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.created_at is distinct from old.created_at
     or new.id is distinct from old.id then
    raise exception 'No autorizado para modificar campos protegidos del perfil.';
  end if;

  if new.karma is distinct from old.karma
     and current_setting('udpmap.internal_karma_update', true) is distinct from 'on' then
    raise exception 'No autorizado para modificar el karma del perfil directamente.';
  end if;

  return new;
end;
$fn$;

create or replace function public.protect_thread_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if public.user_role() = any (array['moderator', 'admin']) then
    return new;
  end if;

  if new.is_pinned is distinct from old.is_pinned
     or new.is_official is distinct from old.is_official
     or new.official_entity_name is distinct from old.official_entity_name
     or new.author_id is distinct from old.author_id then
    raise exception 'No autorizado para modificar campos protegidos del hilo.';
  end if;

  if (new.votes_up is distinct from old.votes_up or new.votes_down is distinct from old.votes_down)
     and current_setting('udpmap.vote_rpc', true) is distinct from 'on' then
    raise exception 'No autorizado para modificar contadores de votos del hilo fuera de la RPC de votación.';
  end if;

  return new;
end;
$fn$;

-- Los contadores de votos solo se tocan dentro de vote_pin / vote_thread, que
-- ponen la marca de sesión udpmap.vote_rpc antes de escribir.
create or replace function public.protect_vote_counters()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if (
    new.votes_up is distinct from old.votes_up
    or new.votes_down is distinct from old.votes_down
  ) and current_setting('udpmap.vote_rpc', true) is distinct from 'on' then
    raise exception 'Los contadores de votos solo pueden modificarse mediante la RPC de votación';
  end if;
  return new;
end;
$fn$;


-- ── 5.4 Reglas de negocio de los pines ──────────────────────────────────────

-- Dos pines vivos no pueden ocupar exactamente la misma coordenada. Un pin ya
-- expirado no reserva su sitio. El advisory lock serializa las creaciones
-- simultáneas sobre el mismo punto.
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

  perform pg_advisory_xact_lock(
    hashtext(new.lat::text || ':' || new.lng::text)
  );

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

create or replace function public.validate_rsvp_targets_event()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $fn$
begin
  if not exists (
    select 1 from public.pins where id = new.pin_id and type = 'event'
  ) then
    raise exception 'Solo se puede hacer RSVP a pines de tipo evento';
  end if;
  return new;
end;
$fn$;

-- Único camino de creación de pines. No existe política de INSERT sobre
-- public.pins: se crea aquí o no se crea. Aplica el límite de 10 al día
-- (moderadores y admins exentos), restringe `place` y el marcado oficial a
-- moderadores, y deja constancia en pin_creation_events.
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

  -- El plazo no se acepta del cliente: se deduce del rol, tipo y si es oficial.
  -- Un lugar es permanente directo solo si lo firma el equipo como oficial (o
  -- si es `entrada`); si admin/mod apaga «Publicar como Oficial», nace pendiente
  -- por 30 días igual que una sugerencia de estudiante.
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
    -- Sugerencia de lugar pendiente de verificación humana (30 días).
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

-- Extender y verificar son decisiones sobre el pin concreto, no sobre su
-- categoría: la misma categoría puede describir algo fijo del campus ("el
-- casino está acá") o algo que está pasando ahora ("hay fila en el casino"), y
-- eso solo lo sabe quien lee el pin. Por eso al moderador se le ofrecen las dos
-- opciones y no hay ninguna regla automática que las reparta.
create or replace function public.extend_pin_ttl(p_pin uuid, p_hours integer default 24)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pin public.pins;
begin
  if public.user_role() not in ('moderator', 'admin') then
    raise exception 'Solo moderadores y administradores pueden extender el plazo de un pin.';
  end if;

  if p_hours is null or p_hours <= 0 or p_hours > 720 then
    raise exception 'El plazo a extender debe estar entre 1 y 720 horas.';
  end if;

  select * into v_pin from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Pin no encontrado.';
  end if;

  if v_pin.is_permanent then
    raise exception 'Este pin es permanente: no tiene plazo que extender.';
  end if;

  update public.pins
  set expires_at = greatest(coalesce(expires_at, now()), now()) + make_interval(hours => p_hours)
  where id = p_pin;
end;
$fn$;

-- Verificar = graduar un reporte o un lugar sugerido pendiente a permanente.
-- Premia al autor con 25 de karma y, al segundo pin verificado, con la insignia de Cartógrafo.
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

  update public.notifications
  set read_at = now()
  where dedupe_key = 'place_suggestion:' || p_pin::text
    and read_at is null;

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

-- El camino de vuelta. Verificar es un juicio humano, así que va a haber
-- errores; sin esto, un moderador equivocado solo podía borrar el pin y con él
-- el aporte del estudiante. Devuelve los 25 de karma, pero NO retira la
-- insignia de Cartógrafo: en este proyecto los badges son permanentes una vez
-- obtenidos y no se rompe esa regla por un caso raro.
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

  -- Un lugar creado directamente por un moderador nunca fue un reporte, así que
  -- no hay verificación que deshacer. Se reconoce por el verificador.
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
    perform public.create_notification(
      v_pin.creator_id,
      'moderation_update',
      'pins',
      'Se retiró la verificación de tu lugar',
      case
        when v_reason is not null then
          '“' || left(v_pin.title, 80) || '” volvió a tener plazo: ' || left(v_reason, 220)
        else
          '“' || left(v_pin.title, 80) || '” dejó de ser permanente y volvió a tener plazo temporal.'
      end,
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


-- ── 5.4ter Asistencia a eventos ─────────────────────────────────────────────
-- `event_rsvps` no la puede leer nadie salvo sus propias filas: quién va a qué
-- evento es dato personal, y hasta el 2026-08-26 la política de lectura era
-- `using (true)`. Estas dos funciones son las dos lecturas que sí tienen
-- sentido, cada una con su dueño. Son SECURITY DEFINER porque leen una tabla
-- que ya nadie lee directamente, así que la autorización va dentro.

-- El conteo agregado, para cualquiera. Un número no dice de nadie dónde va a
-- estar. Se devuelve exacto y es la interfaz la que decide desde qué número lo
-- enseña — eso es diseño, no privacidad: "2 personas van" dice "esto no le
-- importa a nadie" más fuerte que no decir nada.
create or replace function public.event_rsvp_counts(p_pin_ids uuid[])
returns table (pin_id uuid, going integer, interested integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  -- Endpoint público con la lista puesta por el navegador: conviene que no
  -- pueda pedir el campus entero de una vez.
  if p_pin_ids is null or array_length(p_pin_ids, 1) is null then
    return;
  end if;
  if array_length(p_pin_ids, 1) > 200 then
    raise exception 'Demasiados eventos en una sola consulta (máximo 200).';
  end if;

  return query
    select r.pin_id,
           count(*) filter (where r.status = 'going')::integer,
           count(*) filter (where r.status = 'interested')::integer
      from public.event_rsvps r
     where r.pin_id = any (p_pin_ids)
     group by r.pin_id;
end;
$fn$;

-- La lista de nombres, solo para quien organiza. Moderador no basta a
-- propósito: el eje de ese rol es "contenido y mapa", y una lista de asistentes
-- no es contenido, es dónde va a estar un grupo de personas.
create or replace function public.event_attendees(p_pin_id uuid)
returns table (user_id uuid, name text, avatar_url text, status text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not exists (
    select 1
      from public.pins p
     where p.id = p_pin_id
       and p.type = 'event'
       and (p.creator_id = auth.uid() or public.user_role() = 'admin')
  ) then
    raise exception 'Solo quien organiza el evento puede ver quién va.';
  end if;

  return query
    select r.user_id, pr.name, pr.avatar_url, r.status
      from public.event_rsvps r
      join public.profiles pr on pr.id = r.user_id
     where r.pin_id = p_pin_id
     -- "Iré" antes que "Me interesa": para preparar algo, la confirmación pesa
     -- más que la intención.
     order by (r.status = 'going') desc, pr.name nulls last;
end;
$fn$;


-- ── 5.4bis Fotos: límite y limpieza ─────────────────────────────────────────

-- El máximo de 5 fotos por pin. Va en un trigger AFTER y no BEFORE a propósito:
-- dentro de un INSERT de varias filas, un BEFORE no ve las que la misma
-- sentencia acaba de insertar y contaría de menos. El advisory lock cierra el
-- hueco de dos subidas simultáneas sobre el mismo pin.
-- Mismo criterio que el de los pines: AFTER porque un BEFORE no ve las filas
-- que la propia sentencia acaba de insertar, y advisory lock para dos subidas
-- simultáneas. El tope es 10 y no 5 porque una galería es material curado por
-- la administración, no fotos sacadas al vuelo para un reporte.
create or replace function public.enforce_place_photo_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_count integer;
  v_owner text;
begin
  v_owner := coalesce(
    'faculty:' || new.faculty_id,
    'building:' || new.building_id,
    'area:' || new.area_id
  );
  perform pg_advisory_xact_lock(hashtext('place_photos:' || v_owner));

  -- Los tres ids entran en el recuento. Con solo dos, las fotos de todas las
  -- áreas caían en el mismo cajón (faculty_id null, building_id null) y el tope
  -- de 10 se agotaba entre áreas que no tienen nada que ver.
  select count(*) into v_count
  from public.place_photos
  where faculty_id is not distinct from new.faculty_id
    and building_id is not distinct from new.building_id
    and area_id is not distinct from new.area_id;

  if v_count > 10 then
    raise exception 'Una galería no puede tener más de 10 fotos.';
  end if;

  return null;
end;
$fn$;

revoke execute on function public.enforce_place_photo_limit() from public, anon, authenticated;

create or replace function public.enforce_pin_photo_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('pin_photos:' || new.pin_id::text));

  select count(*) into v_count
  from public.pin_photos
  where pin_id = new.pin_id;

  if v_count > 5 then
    raise exception 'Un pin no puede tener más de 5 fotos.';
  end if;

  return null;
end;
$fn$;

-- Los cuatro caminos por los que desaparece un pin —borrado por su autor, panel
-- de administración, resolución de una denuncia y el cron de expiración—
-- terminan en lo mismo: una fila de pin_photos que se va. Un único trigger los
-- cubre a todos, incluidos los borrados en cascada.
create or replace function public.enqueue_pin_photo_cleanup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_path text;
begin
  -- La URL pública es .../object/public/pin-photos/pins/<uid>/<uuid>.jpg y lo
  -- que necesita la API de Storage es solo lo que va tras el bucket.
  v_path := split_part(old.url, '/pin-photos/', 2);

  -- Una URL con otra forma no se encola: mejor un archivo de más que un borrado
  -- con una ruta mal deducida.
  if v_path is null or v_path = '' then
    return null;
  end if;

  insert into public.storage_cleanup_queue (bucket_id, path)
  values ('pin-photos', v_path);

  return null;
end;
$fn$;

create or replace function public.enqueue_place_photo_cleanup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_path text;
begin
  v_path := split_part(old.url, '/pin-photos/', 2);

  if v_path is null or v_path = '' then
    return null;
  end if;

  insert into public.storage_cleanup_queue (bucket_id, path)
  values ('pin-photos', v_path);

  return null;
end;
$fn$;



-- ── 5.5 Votación ────────────────────────────────────────────────────────────
-- Votar dos veces lo mismo retira el voto. El bloqueo FOR UPDATE sobre el pin
-- serializa los votos concurrentes para que el recuento no se desincronice.
-- set_config('udpmap.vote_rpc') es lo que autoriza a estas dos funciones —y
-- solo a ellas— a escribir los contadores.

create or replace function public.vote_pin(p_pin uuid, p_value smallint)
returns table (votes_up integer, votes_down integer, user_vote smallint)
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_previous   smallint;
  v_votes_up   integer;
  v_votes_down integer;
begin
  if auth.uid() is null or public.user_role() = 'guest' then
    raise exception 'Debes iniciar sesión con tu correo UDP para votar';
  end if;
  if p_value not in (1, -1) then
    raise exception 'Voto inválido';
  end if;

  perform 1 from public.pins where id = p_pin for update;
  if not found then
    raise exception 'Pin no encontrado';
  end if;

  select vote.value
  into v_previous
  from public.pin_votes as vote
  where vote.pin_id = p_pin and vote.user_id = auth.uid();

  if v_previous = p_value then
    delete from public.pin_votes
    where pin_id = p_pin and user_id = auth.uid();
  else
    insert into public.pin_votes (pin_id, user_id, value)
    values (p_pin, auth.uid(), p_value)
    on conflict (pin_id, user_id) do update set value = excluded.value;
  end if;

  select
    count(*) filter (where vote.value = 1)::integer,
    count(*) filter (where vote.value = -1)::integer
  into v_votes_up, v_votes_down
  from public.pin_votes as vote
  where vote.pin_id = p_pin;

  perform set_config('udpmap.vote_rpc', 'on', true);
  update public.pins
  set votes_up = v_votes_up, votes_down = v_votes_down
  where id = p_pin;

  return query
  select
    v_votes_up,
    v_votes_down,
    (select vote.value from public.pin_votes as vote
     where vote.pin_id = p_pin and vote.user_id = auth.uid());
end;
$fn$;

create or replace function public.vote_thread(p_thread uuid, p_value integer)
returns table (votes_up integer, votes_down integer, user_vote integer)
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_previous   integer;
  v_votes_up   integer;
  v_votes_down integer;
begin
  if auth.uid() is null or public.user_role() = 'guest' then
    raise exception 'Debes iniciar sesión con tu correo UDP para votar';
  end if;
  if p_value not in (1, -1) then
    raise exception 'Voto inválido';
  end if;

  perform 1 from public.forum_threads where id = p_thread for update;
  if not found then
    raise exception 'Hilo no encontrado';
  end if;

  select vote.value
  into v_previous
  from public.forum_votes as vote
  where vote.thread_id = p_thread and vote.user_id = auth.uid();

  if v_previous = p_value then
    delete from public.forum_votes
    where thread_id = p_thread and user_id = auth.uid();
  else
    insert into public.forum_votes (thread_id, user_id, value)
    values (p_thread, auth.uid(), p_value)
    on conflict (thread_id, user_id) do update set value = excluded.value;
  end if;

  select
    count(*) filter (where vote.value = 1)::integer,
    count(*) filter (where vote.value = -1)::integer
  into v_votes_up, v_votes_down
  from public.forum_votes as vote
  where vote.thread_id = p_thread;

  perform set_config('udpmap.vote_rpc', 'on', true);
  update public.forum_threads
  set votes_up = v_votes_up, votes_down = v_votes_down
  where id = p_thread;

  return query
  select
    v_votes_up,
    v_votes_down,
    (select vote.value from public.forum_votes as vote
     where vote.thread_id = p_thread and vote.user_id = auth.uid());
end;
$fn$;


-- ── 5.6 Karma e insignias ───────────────────────────────────────────────────
-- adjust_karma es el único camino legítimo para tocar profiles.karma: pone la
-- marca de sesión que protect_profile_privileged_fields exige.
-- Las insignias no se retiran nunca: todos los check_* insertan pero ninguno
-- borra, a propósito.

create or replace function public.adjust_karma(p_user_id uuid, p_amount integer)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if p_user_id is not null then
    perform set_config('udpmap.internal_karma_update', 'on', true);
    update public.profiles
    set karma = greatest(0, karma + p_amount)
    where id = p_user_id;
  end if;
end;
$fn$;

create or replace function public.check_explorer_badge(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_count integer;
begin
  if p_user_id is null then return; end if;
  select count(*) into v_count from public.pins where creator_id = p_user_id;
  if v_count >= 5 then
    insert into public.user_badges (user_id, badge_id)
    values (p_user_id, 'explorer')
    on conflict do nothing;
  end if;
end;
$fn$;

create or replace function public.check_guardian_badge(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_count integer;
begin
  if p_user_id is null then return; end if;
  select (
    (select count(*) from public.pin_votes where user_id = p_user_id) +
    (select count(*) from public.forum_votes where user_id = p_user_id)
  ) into v_count;
  if v_count >= 10 then
    insert into public.user_badges (user_id, badge_id)
    values (p_user_id, 'guardian')
    on conflict do nothing;
  end if;
end;
$fn$;

create or replace function public.check_host_badge(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_count integer;
begin
  if p_user_id is null then return; end if;
  select count(*) into v_count
  from public.pins
  where creator_id = p_user_id and type = 'event';
  if v_count >= 2 then
    insert into public.user_badges (user_id, badge_id)
    values (p_user_id, 'host')
    on conflict do nothing;
  end if;
end;
$fn$;

create or replace function public.check_photographer_badge(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_count integer;
begin
  if p_user_id is null then return; end if;
  select count(*) into v_count
  from public.pin_photos ph
  join public.pins p on ph.pin_id = p.id
  where p.creator_id = p_user_id;
  if v_count >= 3 then
    insert into public.user_badges (user_id, badge_id)
    values (p_user_id, 'photographer')
    on conflict do nothing;
  end if;
end;
$fn$;

create or replace function public.check_pioneer_badge(p_user_id uuid, p_karma integer)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if p_user_id is null then return; end if;
  if p_karma >= 100 then
    insert into public.user_badges (user_id, badge_id)
    values (p_user_id, 'pioneer')
    on conflict do nothing;
  end if;
end;
$fn$;

-- Disparadores de karma. Un voto positivo vale +10 al autor y uno negativo
-- -2; cambiar de signo son 12 puntos de diferencia en un solo movimiento.

create or replace function public.on_pin_vote_change_karma()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_creator_id uuid;
begin
  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    select creator_id into v_creator_id from public.pins where id = new.pin_id;
  else
    select creator_id into v_creator_id from public.pins where id = old.pin_id;
  end if;

  if v_creator_id is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.value = 1 then
      perform public.adjust_karma(v_creator_id, 10);
    elsif new.value = -1 then
      perform public.adjust_karma(v_creator_id, -2);
    end if;
  elsif tg_op = 'UPDATE' then
    if old.value <> new.value then
      if new.value = 1 then
        perform public.adjust_karma(v_creator_id, 12);
      else
        perform public.adjust_karma(v_creator_id, -12);
      end if;
    end if;
  elsif tg_op = 'DELETE' then
    if old.value = 1 then
      perform public.adjust_karma(v_creator_id, -10);
    elsif old.value = -1 then
      perform public.adjust_karma(v_creator_id, 2);
    end if;
  end if;

  return null;
end;
$fn$;

create or replace function public.on_forum_vote_change_karma()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_author_id uuid;
begin
  if tg_op = 'INSERT' or tg_op = 'UPDATE' then
    select author_id into v_author_id from public.forum_threads where id = new.thread_id;
  else
    select author_id into v_author_id from public.forum_threads where id = old.thread_id;
  end if;

  if v_author_id is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    if new.value = 1 then
      perform public.adjust_karma(v_author_id, 10);
    elsif new.value = -1 then
      perform public.adjust_karma(v_author_id, -2);
    end if;
  elsif tg_op = 'UPDATE' then
    if old.value <> new.value then
      if new.value = 1 then
        perform public.adjust_karma(v_author_id, 12);
      else
        perform public.adjust_karma(v_author_id, -12);
      end if;
    end if;
  elsif tg_op = 'DELETE' then
    if old.value = 1 then
      perform public.adjust_karma(v_author_id, -10);
    elsif old.value = -1 then
      perform public.adjust_karma(v_author_id, 2);
    end if;
  end if;

  return null;
end;
$fn$;

create or replace function public.on_pin_badge_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if tg_op = 'INSERT' then
    perform public.check_explorer_badge(new.creator_id);
    if new.type = 'event' then
      perform public.check_host_badge(new.creator_id);
    end if;
  elsif tg_op = 'DELETE' then
    perform public.check_explorer_badge(old.creator_id);
    if old.type = 'event' then
      perform public.check_host_badge(old.creator_id);
    end if;
  end if;
  return null;
end;
$fn$;

create or replace function public.on_pin_photo_badge_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_creator_id uuid;
begin
  if tg_op = 'INSERT' then
    select creator_id into v_creator_id from public.pins where id = new.pin_id;
    if v_creator_id is not null then
      perform public.check_photographer_badge(v_creator_id);
    end if;
  elsif tg_op = 'DELETE' then
    select creator_id into v_creator_id from public.pins where id = old.pin_id;
    if v_creator_id is not null then
      perform public.check_photographer_badge(v_creator_id);
    end if;
  end if;
  return null;
end;
$fn$;

create or replace function public.on_pin_vote_badge_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if tg_op = 'INSERT' then
    perform public.check_guardian_badge(new.user_id);
  elsif tg_op = 'DELETE' then
    perform public.check_guardian_badge(old.user_id);
  end if;
  return null;
end;
$fn$;

create or replace function public.on_forum_vote_badge_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if tg_op = 'INSERT' then
    perform public.check_guardian_badge(new.user_id);
  elsif tg_op = 'DELETE' then
    perform public.check_guardian_badge(old.user_id);
  end if;
  return null;
end;
$fn$;

create or replace function public.on_profile_badge_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if old.karma <> new.karma then
    perform public.check_pioneer_badge(new.id, new.karma);
  end if;
  return null;
end;
$fn$;


-- ── 5.7 Notificaciones ──────────────────────────────────────────────────────
-- create_notification es el único camino: authenticated no tiene INSERT sobre
-- notifications. El on conflict do nothing sobre (user_id, dedupe_key) es lo
-- que impide notificar dos veces el mismo hecho.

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

  -- Los avisos de trabajo del equipo NO son opcionales: quien modera tiene que
  -- enterarse de una denuncia. Silenciarlos sería dejar la cola sin vigilar sin
  -- que nadie decida hacerlo.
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

-- Al nacer una notificación se encola una entrega por cada suscripción push
-- del destinatario. El envío real lo hace la Edge Function send-push.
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

create or replace function public.notify_pin_comment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_pin    record;
  v_actor  text;
begin
  select creator_id, title into v_pin from public.pins where id = new.pin_id;
  if v_pin.creator_id is null then return new; end if;
  -- Comentar lo tuyo no se notifica a ti mismo.
  if v_pin.creator_id = new.author_id then return new; end if;

  select coalesce(name, 'Alguien') into v_actor from public.profiles where id = new.author_id;

  -- El dedupe lleva el id del comentario: dos comentarios distintos en el mismo
  -- pin son dos avisos. Agruparlos por pin silenciaría el segundo, que suele
  -- ser el que corrige al primero.
  perform public.create_notification(
    v_pin.creator_id,
    'pin_comment',
    'pins',
    'Nuevo comentario en tu publicación',
    coalesce(v_actor, 'Alguien') || ' comentó en “' || left(v_pin.title, 60) || '”',
    '/mapa?pin=' || new.pin_id::text,
    'pin_comment:' || new.id::text,
    jsonb_build_object('pinId', new.pin_id, 'commentId', new.id),
    new.author_id
  );
  return new;
end;
$fn$;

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

create or replace function public.has_capability(p_capability text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case
    when public.user_role() = 'admin' then true
    when public.user_role() <> 'moderator' then false
    else exists (
      select 1 from public.moderator_capabilities
       where user_id = auth.uid() and capability = p_capability
    )
  end;
$fn$;

create or replace function public.admin_set_capability(
  p_user_id    uuid,
  p_capability text,
  p_granted    boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_rol    text;
  v_nombre text;
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden repartir permisos.';
  end if;

  select role, name into v_rol, v_nombre from public.profiles where id = p_user_id;
  if v_rol is null then
    raise exception 'Usuario no encontrado.';
  end if;
  -- Conceder capacidades a un estudiante crearía un moderador encubierto: con
  -- permisos reales y sin el rol que se lo explique a nadie que mire la lista.
  if v_rol <> 'moderator' then
    raise exception 'Los permisos se reparten entre moderadores. % tiene rol %.', coalesce(v_nombre, 'Esa persona'), v_rol;
  end if;

  if p_granted then
    insert into public.moderator_capabilities (user_id, capability, granted_by)
    values (p_user_id, p_capability, auth.uid())
    on conflict (user_id, capability) do nothing;
  else
    delete from public.moderator_capabilities
     where user_id = p_user_id and capability = p_capability;
  end if;

  perform public.log_activity(
    'capability_changed',
    coalesce(v_nombre, 'Sin nombre') || ': ' || (case when p_granted then '+' else '−' end) || p_capability,
    'profile',
    p_user_id,
    jsonb_build_object('capability', p_capability, 'granted', p_granted)
  );
end;
$fn$;

create or replace function public.admin_user_capabilities(p_user_id uuid)
returns table (capability text, granted_at timestamptz)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden ver los permisos de otro.';
  end if;
  return query
    select c.capability, c.created_at
      from public.moderator_capabilities c
     where c.user_id = p_user_id
     order by c.capability;
end;
$fn$;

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

  -- En UPDATE, solo cuando CRUZA a oficial o verificado.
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
  -- interno sin generar ruido de push en el teléfono.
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

-- Al borrar una suscripción (410 de send-push, desactivar, cerrar sesión, baja
-- por admin, cascade desde profiles), sus entregas pendientes pasan a `expired`.
-- BEFORE y no AFTER: en AFTER la acción SET NULL de la FK ya habría vaciado
-- subscription_id y no habría qué expirar. SECURITY DEFINER porque quien borra es
-- `authenticated`, que no tiene permisos sobre la cola.
create or replace function public.expire_pending_push_deliveries()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  -- `coalesce` porque una fila puede haber entrado sin host (insertada a mano, o
  -- encolada por la versión anterior de queue_notification_push mientras se
  -- aplicaba la 20261021000000): es la última oportunidad de apuntarlo, porque en
  -- cuanto la suscripción se borre ya no hay de dónde sacarlo.
  update public.notification_push_deliveries
     set status = 'expired',
         last_error = 'suscripción borrada antes del envío',
         push_host = coalesce(push_host, split_part(old.endpoint, '/', 3))
   where subscription_id = old.id and status = 'pending';
  return old;
end;
$fn$;

create or replace function public.set_notification_updated_at()
returns trigger
language plpgsql
set search_path = public
as $fn$
begin
  new.updated_at = now();
  return new;
end;
$fn$;

create or replace function public.notify_forum_reply()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_recipient    uuid;
  v_thread_title text;
  v_actor_name   text;
begin
  select title into v_thread_title
  from public.forum_threads
  where id = new.thread_id;

  if new.parent_comment_id is null then
    select author_id into v_recipient
    from public.forum_threads
    where id = new.thread_id;
  else
    select author_id into v_recipient
    from public.forum_comments
    where id = new.parent_comment_id;
  end if;

  if v_recipient is null or v_recipient = new.author_id then return new; end if;

  select coalesce(name, 'Alguien') into v_actor_name
  from public.profiles
  where id = new.author_id;

  perform public.create_notification(
    v_recipient,
    'forum_reply',
    'forum',
    'Nueva respuesta en el foro',
    v_actor_name || ' respondió en “' || left(coalesce(v_thread_title, 'tu hilo'), 80) || '”',
    '/foro?thread=' || new.thread_id::text,
    'forum_reply:' || new.id::text,
    jsonb_build_object(
      'threadId', new.thread_id,
      'commentId', new.id,
      'parentCommentId', new.parent_comment_id
    ),
    new.author_id,
    'personal'
  );
  return new;
end;
$fn$;

create or replace function public.notify_badge_awarded()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_badge public.badges%rowtype;
begin
  select * into v_badge from public.badges where id = new.badge_id;

  perform public.create_notification(
    new.user_id,
    'achievement',
    'profile',
    'Nuevo logro desbloqueado',
    coalesce(v_badge.name, 'Obtuviste una nueva insignia'),
    '/perfil?tab=badges',
    'achievement:' || new.badge_id,
    jsonb_build_object('badgeId', new.badge_id),
    null,
    'personal'
  );
  return new;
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

-- Solo avisa si el evento cae dentro de los próximos 20 días, y una vez por
-- asistencia: la marca es `event_rsvps.reminded_at`, no la fila de
-- `notifications`, que su dueño puede borrar.
create or replace function public.enqueue_event_reminder(p_user_id uuid, p_pin_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_event           public.pins%rowtype;
  v_notification_id uuid;
  v_dedupe          text;
begin
  -- Ya se avisó de esta asistencia, aunque la persona haya borrado el aviso.
  if exists (
    select 1 from public.event_rsvps
     where user_id = p_user_id and pin_id = p_pin_id and reminded_at is not null
  ) then
    return false;
  end if;

  select * into v_event
  from public.pins
  where id = p_pin_id
    and type = 'event'
    and starts_at > now()
    and starts_at <= now() + interval '20 days';

  if not found then return false; end if;

  v_dedupe := 'event_reminder:' || v_event.id::text;

  v_notification_id := public.create_notification(
    p_user_id,
    'event_reminder',
    'events',
    'Evento próximo',
    '“' || left(v_event.title, 100) || '” comienza el ' ||
      to_char(v_event.starts_at at time zone 'America/Santiago', 'DD/MM a las HH24:MI'),
    '/eventos?event=' || v_event.id::text,
    v_dedupe,
    jsonb_build_object('pinId', v_event.id, 'startsAt', v_event.starts_at),
    v_event.creator_id,
    'personal'
  );

  -- create_notification devuelve null tanto si el aviso ya existía (dedupe) como
  -- si las preferencias lo silencian. Solo el primer caso cuenta como avisado.
  if v_notification_id is not null
     or exists (
       select 1 from public.notifications
        where user_id = p_user_id and dedupe_key = v_dedupe
     ) then
    update public.event_rsvps
       set reminded_at = now()
     where user_id = p_user_id and pin_id = p_pin_id and reminded_at is null;
  end if;

  -- Sigue contando solo los avisos RECIÉN creados, como antes.
  return v_notification_id is not null;
end;
$fn$;

create or replace function public.notify_event_rsvp_in_window()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
begin
  perform public.enqueue_event_reminder(new.user_id, new.pin_id);
  return new;
end;
$fn$;

-- La llama el cron `udp-map-event-reminders` cada minuto. La comprobación de rol
-- usa `<>` a propósito y NO debe pasar a `is distinct from`: pg_cron corre sin
-- JWT, auth.role() es null, la condición da null (no true) y el cron pasa. Un
-- estudiante ('authenticated') o un visitante ('anon') sí caen en la excepción.
create or replace function public.enqueue_upcoming_event_notifications()
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_row     record;
  v_created integer := 0;
begin
  if auth.role() <> 'service_role' and public.user_role() <> 'admin' then
    raise exception 'Solo el servicio o un administrador puede generar recordatorios';
  end if;

  for v_row in
    select rsvp.user_id, rsvp.pin_id
    from public.event_rsvps rsvp
    join public.pins event on event.id = rsvp.pin_id
    where event.type = 'event'
      and event.starts_at > now()
      and event.starts_at <= now() + interval '20 days'
      and rsvp.reminded_at is null
  loop
    if public.enqueue_event_reminder(v_row.user_id, v_row.pin_id) then
      v_created := v_created + 1;
    end if;
  end loop;

  return v_created;
end;
$fn$;

/**
 * Reclama hasta `p_limit` entregas listas y las reserva `p_lease_seconds`.
 *
 * Devuelve lo que hace falta para enviar, incluidas las claves de la suscripción
 * (`p256dh`, `auth`): por eso solo `service_role` puede llamarla, y por eso la
 * comprobación de dentro no se fía del GRANT.
 *
 * `attempts` es el número de ESTE intento, ya incrementado. Si quien reclama
 * muere a mitad, la fila vuelve a ser reclamable al vencer el lease con el
 * intento contado, y el fencing de finish_push_deliveries impide que un cierre
 * atrasado pise a la ejecución que la reclamó después.
 *
 * `p_notification_id` limita el reclamo a los envíos de un aviso concreto.
 */
create or replace function public.claim_push_deliveries(
  p_limit           integer default 50,
  p_lease_seconds   integer default 120,
  p_notification_id uuid    default null
)
returns table (
  delivery_id     uuid,
  attempts        integer,
  notification_id uuid,
  title           text,
  body            text,
  url             text,
  type            text,
  category        text,
  payload         jsonb,
  subscription_id uuid,
  endpoint        text,
  p256dh          text,
  auth            text
)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
begin
  -- `is distinct from` y no `<>`: con `<>` un auth.role() nulo daría null, el
  -- `if` no se cumpliría y la función dejaría pasar a cualquiera.
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servicio puede reclamar entregas de push.';
  end if;

  -- Los topes también protegen: un lease de segundos devolvería las filas a la
  -- cola con el lote a medias, y uno de horas atascaría las de una ejecución
  -- muerta.
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'p_limit tiene que estar entre 1 y 200, y llegó: %', p_limit;
  end if;
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'p_lease_seconds tiene que estar entre 30 y 900, y llegó: %', p_lease_seconds;
  end if;

  return query
  with candidatas as (
    select d.id
      from public.notification_push_deliveries d
     where d.status = 'pending'
       and d.next_attempt_at <= now()
       and d.subscription_id is not null
       and (p_notification_id is null or d.notification_id = p_notification_id)
     order by d.created_at
     limit p_limit
       for update skip locked
  )
  update public.notification_push_deliveries d
     set next_attempt_at = now() + make_interval(secs => p_lease_seconds),
         attempts = d.attempts + 1
    from candidatas c, public.notifications n, public.push_subscriptions s
   where d.id = c.id
     and n.id = d.notification_id
     and s.id = d.subscription_id
  returning d.id, d.attempts, n.id, n.title, n.body, n.url, n.type, n.category,
            n.payload, s.id, s.endpoint, s.p256dh, s.auth;
end;
$fn$;

/**
 * Cierra un lote de una vez.
 *
 * `p_results` es un array de { id, attempts, status, next_attempt_at, last_error }
 * con `status` en sent | failed | expired | pending (pending = reintento, y
 * entonces `next_attempt_at` es obligatorio).
 *
 * Devuelve los ids que SÍ cerró. Los que faltan en la respuesta es que otra
 * ejecución los reclamó después, o que el trigger los expiró: no hay nada que
 * hacer con ellos y no es un error.
 *
 * `attempts` no se toca: ya se contó al reclamar.
 */
create or replace function public.finish_push_deliveries(p_results jsonb)
returns table (delivery_id uuid)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servicio puede cerrar entregas de push.';
  end if;

  if p_results is null or jsonb_typeof(p_results) <> 'array' then
    raise exception 'p_results tiene que ser un array JSON de resultados.';
  end if;

  -- Todo o nada: un estado desconocido aborta el lote entero en vez de cerrar la
  -- mitad. Quien llama es send-push, y un estado así es un error suyo que tiene
  -- que verse, no una fila que se cierra mal en silencio.
  if exists (
    select 1
      from jsonb_to_recordset(p_results)
        as r(id uuid, attempts integer, status text, next_attempt_at timestamptz, last_error text)
     where r.status is null
        or r.status not in ('sent', 'failed', 'expired', 'pending')
        or (r.status = 'pending' and r.next_attempt_at is null)
  ) then
    raise exception 'Resultado de entrega inválido: estado desconocido, o reintento sin next_attempt_at.';
  end if;

  return query
  update public.notification_push_deliveries d
     set status = r.status,
         next_attempt_at = case when r.status = 'pending' then r.next_attempt_at else d.next_attempt_at end,
         last_error = case when r.status = 'sent' then null else left(r.last_error, 1000) end,
         sent_at = case when r.status = 'sent' then now() else d.sent_at end
    from jsonb_to_recordset(p_results)
      as r(id uuid, attempts integer, status text, next_attempt_at timestamptz, last_error text)
   where d.id = r.id
     and d.attempts = r.attempts
     and d.status = 'pending'
  returning d.id;
end;
$fn$;

-- `p_old_endpoint` es el último endpoint que el servidor le confirmó a este
-- navegador. Si cambió (reinstalar la PWA, borrar datos del sitio), se retira la
-- suscripción vieja y se mueve a la nueva lo que tuviera pendiente. Solo se busca
-- entre las suscripciones DE QUIEN LLAMA: es un dato que manda el cliente, y sin
-- ese filtro cualquiera podría retirar el dispositivo de otra persona. La firma de
-- cuatro argumentos no existe: dos candidatas confundirían a PostgREST.
create or replace function public.register_push_subscription(
  p_endpoint     text,
  p_p256dh       text,
  p_auth         text,
  p_user_agent   text default null,
  p_old_endpoint text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id     uuid;
  v_old_id uuid;
begin
  if auth.uid() is null or public.user_role() = 'guest' then
    raise exception 'Debes iniciar sesión para activar notificaciones';
  end if;
  if nullif(trim(p_endpoint), '') is null
    or nullif(trim(p_p256dh), '') is null
    or nullif(trim(p_auth), '') is null then
    raise exception 'Suscripción Web Push inválida';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, p_user_agent)
  on conflict (endpoint) do update set
    user_id = auth.uid(),
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent,
    updated_at = now()
  returning id into v_id;

  -- Si el mismo navegador cambia de usuario, elimina entregas del dueño anterior
  -- antes de que puedan enviarse al usuario nuevo.
  delete from public.notification_push_deliveries delivery
  using public.notifications notification
  where delivery.subscription_id = v_id
    and notification.id = delivery.notification_id
    and notification.user_id <> auth.uid();

  -- El navegador entregó un endpoint nuevo y el cliente recuerda el anterior: la
  -- suscripción vieja ya no sirve, pero lo que le quedaba por enviar sí. Solo la
  -- de quien llama: el endpoint viejo lo manda el cliente.
  if nullif(trim(p_old_endpoint), '') is not null and p_old_endpoint <> p_endpoint then
    select id into v_old_id
      from public.push_subscriptions
     where endpoint = p_old_endpoint
       and user_id = auth.uid();

    if v_old_id is not null then
      update public.notification_push_deliveries delivery
         set subscription_id = v_id,
             push_host = split_part(p_endpoint, '/', 3)
       where delivery.subscription_id = v_old_id
         and delivery.status = 'pending'
         and exists (
           select 1 from public.notifications notification
            where notification.id = delivery.notification_id
              and notification.user_id = auth.uid()
         )
         and not exists (
           select 1 from public.notification_push_deliveries ya
            where ya.notification_id = delivery.notification_id
              and ya.subscription_id = v_id
         );

      -- El trigger BEFORE DELETE expira las pendientes que no se pudieron mover.
      delete from public.push_subscriptions where id = v_old_id;
    end if;
  end if;

  return v_id;
end;
$fn$;

/**
 * Borra por edad lo que ya no sirve de la cola de push y de los avisos.
 * Devuelve cuántas filas se llevó cada cosa: { "deliveries": n, "notifications": m }.
 *
 * `sent` y `expired` a los 30 días, `failed` a los 90; avisos leídos a los 180 y
 * no leídos a 365, por `created_at`. Las entregas que se van por cascada con su
 * aviso no entran en `deliveries`. Es segura porque la idempotencia del
 * recordatorio de eventos vive en `event_rsvps.reminded_at`, no en el aviso.
 *
 * La llama el cron `udp-map-prune-push-history` (sin JWT: auth.role() es null) y
 * service_role. Todo lo demás se niega por dentro, no solo por el GRANT.
 */
create or replace function public.prune_push_history()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_deliveries    integer;
  v_notifications integer;
begin
  -- pg_cron corre sin JWT: auth.role() es null. Cualquier otro rol que no sea el
  -- del servicio se niega.
  if auth.role() is not null and auth.role() <> 'service_role' then
    raise exception 'Solo el servicio puede purgar el historial de push.';
  end if;

  delete from public.notification_push_deliveries
   where (status in ('sent', 'expired') and created_at < now() - interval '30 days')
      or (status = 'failed' and created_at < now() - interval '90 days');
  get diagnostics v_deliveries = row_count;

  delete from public.notifications
   where (read_at is not null and created_at < now() - interval '180 days')
      or (read_at is null and created_at < now() - interval '365 days');
  get diagnostics v_notifications = row_count;

  return jsonb_build_object('deliveries', v_deliveries, 'notifications', v_notifications);
end;
$fn$;


-- ── 5.8 Panel de administración ─────────────────────────────────────────────
-- Todas comprueban el rol dentro de la función: son SECURITY DEFINER, así que
-- el permiso de EXECUTE no basta como control de acceso.

create or replace function public.admin_set_user_role(target_user_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $fn$
declare
  caller_role text;
begin
  caller_role := public.user_role();
  if caller_role <> 'admin' then
    raise exception 'Acceso denegado: solo administradores pueden cambiar roles.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'No puedes modificar tu propio rol desde el panel.';
  end if;

  if new_role not in ('student', 'moderator', 'admin') then
    raise exception 'Rol inválido especificado: %', new_role;
  end if;

  if not exists (select 1 from public.profiles where id = target_user_id) then
    raise exception 'Usuario no encontrado con ID: %', target_user_id;
  end if;

  update public.profiles
  set role = new_role
  where id = target_user_id;
end;
$fn$;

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

create or replace function public.admin_count_push_subscribers()
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
begin
  if public.user_role() <> 'admin' then
    raise exception 'Acceso denegado: solo administradores pueden ver este conteo.';
  end if;

  return (select count(*)::integer from public.push_subscriptions);
end;
$fn$;

create or replace function public.admin_push_subscribers()
returns table (
  user_id      uuid,
  name         text,
  role         text,
  endpoint     text,
  user_agent   text,
  created_at   timestamptz,
  updated_at   timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden ver quién recibe los avisos.';
  end if;

  return query
    select s.user_id, p.name, p.role, s.endpoint, s.user_agent, s.created_at, s.updated_at
      from public.push_subscriptions s
      left join public.profiles p on p.id = s.user_id
     order by p.name nulls last, s.created_at desc;
end;
$fn$;

create or replace function public.admin_delete_push_subscription(p_endpoint text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_borradas integer;
  v_dueno    uuid;
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden dar de baja un dispositivo.';
  end if;

  select user_id into v_dueno from public.push_subscriptions where endpoint = p_endpoint;
  if v_dueno is null then
    return false;
  end if;

  delete from public.push_subscriptions where endpoint = p_endpoint;
  get diagnostics v_borradas = row_count;

  -- Dar de baja el aparato de otra persona es una acción de administración
  -- sobre alguien, así que queda registrada como cualquier otra.
  if v_borradas > 0 then
    perform public.log_activity(
      'push_unsubscribed',
      'Dispositivo dado de baja',
      'profile',
      v_dueno,
      '{}'::jsonb
    );
  end if;

  return v_borradas > 0;
end;
$fn$;

create or replace function public.admin_broadcast_push_notification(
  p_title text,
  p_body  text,
  p_url   text default '/'
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_sub   record;
  v_count integer := 0;
  v_key   text;
  v_url   text;
  v_id    uuid;
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden enviar avisos de difusión.';
  end if;

  if nullif(trim(p_title), '') is null then
    raise exception 'El aviso necesita un título.';
  end if;

  if nullif(trim(p_body), '') is null then
    raise exception 'El aviso necesita un mensaje.';
  end if;

  -- Los mismos topes que el panel (maxLength 60 y 180). El payload cifrado no
  -- puede pasar de 3993 B y el híbrido repite el texto; un RPC directo no pasa
  -- por el panel.
  if char_length(p_title) > 60 then
    raise exception 'El título del aviso no puede pasar de 60 caracteres, y llegó con %.', char_length(p_title);
  end if;

  if char_length(p_body) > 180 then
    raise exception 'El mensaje del aviso no puede pasar de 180 caracteres, y llegó con %.', char_length(p_body);
  end if;

  -- El destino tiene que ser una ruta DE ESTA aplicación. Sin esto, un aviso
  -- podría mandar a toda la universidad a una web ajena con un toque, que es
  -- exactamente la forma de un ataque de phishing servido por nosotros mismos.
  v_url := coalesce(nullif(trim(p_url), ''), '/');
  if v_url !~ '^/[A-Za-z0-9/_?=&%.-]*$' then
    raise exception 'El destino del aviso tiene que ser una ruta interna, y llegó: %', v_url;
  end if;

  -- Una clave por difusión. Con el segundo de la época, dos difusiones en el
  -- mismo segundo compartían clave y la segunda no llegaba a nadie. El unique es
  -- (user_id, dedupe_key), así que la misma clave para todos los destinatarios
  -- de ESTA difusión no choca entre sí.
  v_key := 'announcement_' || gen_random_uuid()::text;

  for v_sub in select distinct user_id from public.push_subscriptions loop
    v_id := public.create_notification(
      v_sub.user_id, 'announcement', 'system',
      p_title, p_body, v_url, v_key
    );
    -- null = no se creó (la persona silenció los avisos del sistema): no cuenta.
    if v_id is not null then
      v_count := v_count + 1;
    end if;
  end loop;

  -- `broadcast_sent` estaba declarado en el CHECK de activity_log desde la
  -- migración anterior y no lo escribía nadie.
  perform public.log_activity(
    'broadcast_sent',
    p_title,
    'broadcast',
    null,
    jsonb_build_object('destinatarios', v_count, 'url', v_url)
  );

  return v_count;
end;
$fn$;

-- Probar el push sin despertar a nadie más. Antes la única vía era la difusión
-- de arriba, que recorre TODAS las suscripciones: "a ver si me llega a mí" le
-- sonaba el teléfono a la universidad entera, así que no se probaba nunca.
create or replace function public.admin_send_test_push_to_self()
returns uuid
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_id uuid;
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden lanzar una prueba de push.';
  end if;

  -- Una clave por prueba: repetirla tiene que volver a sonar, y el unique
  -- (user_id, dedupe_key) descartaría en silencio un duplicado. Con el segundo
  -- de la época, dos pruebas en el mismo segundo chocaban (20261021000100).
  select public.create_notification(
    auth.uid(),
    'announcement',
    'system',
    'Prueba de notificación',
    'Si ves esto en tu pantalla de bloqueo, el push funciona en este dispositivo.',
    '/',
    'self_push_test_' || gen_random_uuid()::text
  ) into v_id;

  return v_id;
end;
$fn$;

/**
 * Cuántas entregas de los últimos `p_days` días hay en cada estado, una fila por
 * host del servicio push y los que más fallan primero. Para ver de un vistazo qué
 * servicio es el que rechaza. Se agrupa aquí y no en el cliente: así la pantalla
 * pinta las filas tal cual llegan.
 *
 * `last_at` es la creación de la entrega más reciente del host, y `last_error`
 * el último error no nulo. El error se devuelve con cualquier URL recortada a su
 * host: las entregas anteriores a 4eae308 podían guardar el endpoint entero, que
 * es una URL de capacidad que identifica un dispositivo.
 *
 * LA VENTANA NO ES SIMÉTRICA CON LA PURGA. `p_days` admite hasta 90, pero
 * prune_push_history (20261021000200) borra las entregas `sent` y `expired` a
 * los 30 días y las `failed` a los 90. Con `p_days` mayor que 30 la consulta
 * todavía ve todos los fallos y ya no ve los envíos ni las caducidades de más de
 * 30 días, así que las proporciones entre estados se inclinan hacia `failed`.
 * Para comparar estados, 30 días o menos; de 31 a 90 solo sirve para rastrear
 * fallos. Las `pending` no se purgan por edad. No se acota `p_days` a 30
 * porque los `failed` se guardan 90 días justamente para poder mirarlos.
 *
 * Solo admin, comprobado dentro: el GRANT no es control de acceso.
 */
create or replace function public.admin_push_delivery_stats(p_days integer default 7)
returns table (
  host       text,
  sent       integer,
  failed     integer,
  expired    integer,
  pending    integer,
  last_at    timestamptz,
  last_error text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
#variable_conflict use_column
declare
  v_days integer;
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden ver el estado de las entregas push.';
  end if;

  v_days := least(greatest(coalesce(p_days, 7), 1), 90);

  return query
    select coalesce(d.push_host, '(sin host)'),
           (count(*) filter (where d.status = 'sent'))::integer,
           (count(*) filter (where d.status = 'failed'))::integer,
           (count(*) filter (where d.status = 'expired'))::integer,
           (count(*) filter (where d.status = 'pending'))::integer,
           max(d.created_at),
           regexp_replace(
             (array_agg(d.last_error order by d.created_at desc)
                filter (where d.last_error is not null))[1],
             '(https?://[^/[:space:]]+)/[^[:space:]]*', '\1/…', 'g')
      from public.notification_push_deliveries d
     where d.created_at >= now() - make_interval(days => v_days)
     group by 1
     order by 3 desc, count(*) desc, 1;
end;
$fn$;


-- ── 5.9 Moderación de contenido ─────────────────────────────────────────────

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

create or replace function public.claim_moderation_report(p_report_id uuid)
returns public.content_reports
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_report public.content_reports;
begin
  if public.user_role() <> 'admin' then raise exception 'Acceso exclusivo para administradores'; end if;

  update public.content_reports
  set status = 'reviewing', assigned_to = auth.uid()
  where id = p_report_id and status in ('pending', 'reviewing')
    and (assigned_to is null or assigned_to = auth.uid())
  returning * into v_report;

  if v_report.id is null then raise exception 'El reporte ya está asignado o resuelto'; end if;
  return v_report;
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


-- ── 5.10 Registro de actividad ──────────────────────────────────────────────

-- Va aquí, con el resto de funciones, y no al final del archivo: los triggers
-- de la sección 6 y los permisos de la 9.7 la nombran, y definida después hacía
-- fallar la reconstrucción desde cero.

create or replace function public.log_activity(
  p_action      text,
  p_summary     text,
  p_target_type text default null,
  p_target_id   uuid default null,
  p_metadata    jsonb default '{}'::jsonb,
  p_actor_id    uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  insert into public.activity_log (actor_id, action, target_type, target_id, summary, metadata)
  values (
    coalesce(p_actor_id, auth.uid()),
    p_action,
    p_target_type,
    p_target_id,
    left(p_summary, 200),
    coalesce(p_metadata, '{}'::jsonb)
  );
exception when others then
  -- Un fallo del registro NO puede tumbar la operación que lo generó. Que no
  -- se apunte que se creó un pin es molesto; que no se pueda crear el pin
  -- porque el registro falló es inaceptable.
  raise warning 'activity_log: no se pudo registrar % (%)', p_action, sqlerrm;
end;
$fn$;


-- Las funciones de los triggers que lo alimentan

create or replace function public.trg_log_pin_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(
      'pin_created', new.title, 'pin', new.id,
      jsonb_build_object('type', new.type, 'category', new.category_id),
      new.creator_id
    );
    return new;
  end if;

  if tg_op = 'DELETE' then
    -- El actor es quien BORRA, que no siempre es quien creó: puede ser un
    -- moderador resolviendo una denuncia. Por eso el autor va en metadata.
    perform public.log_activity(
      'pin_deleted', old.title, 'pin', old.id,
      jsonb_build_object('type', old.type, 'creator_id', old.creator_id)
    );
    return old;
  end if;

  -- UPDATE: solo interesa el cruce de la verificación.
  if new.is_permanent and not old.is_permanent then
    perform public.log_activity(
      'pin_verified', new.title, 'pin', new.id,
      jsonb_build_object('creator_id', new.creator_id)
    );
  elsif old.is_permanent and not new.is_permanent then
    perform public.log_activity(
      'pin_unverified', new.title, 'pin', new.id,
      jsonb_build_object('creator_id', new.creator_id)
    );
  end if;
  return new;
end;
$fn$;

create or replace function public.trg_log_report_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_accion text;
begin
  if tg_op = 'INSERT' then
    perform public.log_activity(
      'report_filed', 'Denuncia por ' || new.reason, 'report', new.id,
      jsonb_build_object('target_type', new.target_type, 'target_id', new.target_id),
      new.reporter_id
    );
    return new;
  end if;

  if new.status is not distinct from old.status then return new; end if;

  v_accion := case new.status
    when 'reviewing' then 'report_claimed'
    when 'resolved'  then 'report_resolved'
    when 'dismissed' then 'report_dismissed'
    else null
  end;
  if v_accion is null then return new; end if;

  perform public.log_activity(
    v_accion, 'Denuncia por ' || new.reason, 'report', new.id,
    jsonb_build_object('accion', new.resolution_action, 'target_type', new.target_type)
  );
  return new;
end;
$fn$;

create or replace function public.trg_log_role_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if new.role is not distinct from old.role then return new; end if;
  perform public.log_activity(
    'role_changed',
    coalesce(new.name, 'Sin nombre') || ': ' || old.role || ' → ' || new.role,
    'profile', new.id,
    jsonb_build_object('de', old.role, 'a', new.role)
  );
  return new;
end;
$fn$;

create or replace function public.prune_activity_log(p_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_borradas integer;
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden podar el registro.';
  end if;
  if p_days < 7 then
    raise exception 'La ventana mínima del registro es de 7 días.';
  end if;

  delete from public.activity_log
   where created_at < now() - make_interval(days => p_days);
  get diagnostics v_borradas = row_count;
  return v_borradas;
end;
$fn$;


-- Lo que se lee desde el panel
--
-- Va por función y no por SELECT directo para poder traer el nombre de quien
-- actuó sin exponer `profiles` entera ni obligar al cliente a un join.

create or replace function public.admin_activity_log(p_limit integer default 100)
returns table (
  id          bigint,
  actor_id    uuid,
  actor_name  text,
  action      text,
  target_type text,
  target_id   uuid,
  summary     text,
  metadata    jsonb,
  created_at  timestamptz
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if public.user_role() <> 'admin' then
    raise exception 'Solo los administradores pueden ver el registro de actividad.';
  end if;

  return query
    select l.id, l.actor_id, p.name, l.action, l.target_type, l.target_id,
           l.summary, l.metadata, l.created_at
      from public.activity_log l
      left join public.profiles p on p.id = l.actor_id
     order by l.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$fn$;


-- =============================================================================
-- 6. TRIGGERS
-- =============================================================================

-- Alta de usuario (sobre el esquema auth, gestionado por Supabase).
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Pines
--
-- El nombre de cada uno importa: Postgres dispara los BEFORE por orden
-- alfabético. `authorize` < `prevent` < `protect` < `validate`, que es
-- justamente el orden en el que hay que resolverlos.
drop trigger if exists trg_authorize_pin_move on public.pins;
create trigger trg_authorize_pin_move
  before update of lat, lng on public.pins
  for each row execute function public.authorize_pin_move();

drop trigger if exists trg_prevent_occupied_pin_location_insert on public.pins;
create trigger trg_prevent_occupied_pin_location_insert
  before insert on public.pins
  for each row execute function public.prevent_occupied_pin_location();

drop trigger if exists trg_prevent_occupied_pin_location_update on public.pins;
create trigger trg_prevent_occupied_pin_location_update
  before update of lat, lng, floor, floor_to on public.pins
  for each row execute function public.prevent_occupied_pin_location();

drop trigger if exists trg_protect_pin_sensitive_fields on public.pins;
create trigger trg_protect_pin_sensitive_fields
  before update on public.pins
  for each row execute function public.protect_pin_sensitive_fields();

drop trigger if exists trg_protect_pin_vote_counters on public.pins;
create trigger trg_protect_pin_vote_counters
  before update of votes_up, votes_down on public.pins
  for each row execute function public.protect_vote_counters();

-- El nombre importa: Postgres dispara los triggers BEFORE en orden alfabético y
-- este tiene que correr DESPUÉS de trg_protect_pin_sensitive_fields, que
-- revierte `building_id` al valor viejo cuando quien edita no es moderador.
-- Validar antes compararía la planta contra un edificio que no va a quedar
-- escrito. `trg_validate_...` ordena después de `trg_protect_...` por la v.
drop trigger if exists trg_validate_pin_floor on public.pins;
create trigger trg_validate_pin_floor
  before insert or update of floor, floor_to, building_id, faculty_id on public.pins
  for each row execute function public.validate_pin_floor();

drop trigger if exists on_pin_badge on public.pins;
create trigger on_pin_badge
  after insert or delete on public.pins
  for each row execute function public.on_pin_badge_trigger();

-- Perfiles
drop trigger if exists trg_protect_profile_privileged_fields on public.profiles;
create trigger trg_protect_profile_privileged_fields
  before update on public.profiles
  for each row execute function public.protect_profile_privileged_fields();

drop trigger if exists on_profile_badge on public.profiles;
create trigger on_profile_badge
  after update on public.profiles
  for each row execute function public.on_profile_badge_trigger();

-- Fotos
drop trigger if exists on_pin_photo_badge on public.pin_photos;
create trigger on_pin_photo_badge
  after insert or delete on public.pin_photos
  for each row execute function public.on_pin_photo_badge_trigger();

drop trigger if exists trg_enforce_pin_photo_limit on public.pin_photos;
create trigger trg_enforce_pin_photo_limit
  after insert on public.pin_photos
  for each row execute function public.enforce_pin_photo_limit();

drop trigger if exists trg_enforce_place_photo_limit on public.place_photos;
create trigger trg_enforce_place_photo_limit
  after insert on public.place_photos
  for each row execute function public.enforce_place_photo_limit();

drop trigger if exists on_pin_photo_deleted on public.pin_photos;
create trigger on_pin_photo_deleted
  after delete on public.pin_photos
  for each row execute function public.enqueue_pin_photo_cleanup();

drop trigger if exists on_place_photo_deleted on public.place_photos;
create trigger on_place_photo_deleted
  after delete on public.place_photos
  for each row execute function public.enqueue_place_photo_cleanup();

-- Votos
drop trigger if exists on_pin_vote_karma on public.pin_votes;
create trigger on_pin_vote_karma
  after insert or delete or update on public.pin_votes
  for each row execute function public.on_pin_vote_change_karma();

drop trigger if exists on_pin_vote_badge on public.pin_votes;
create trigger on_pin_vote_badge
  after insert or delete on public.pin_votes
  for each row execute function public.on_pin_vote_badge_trigger();

drop trigger if exists on_forum_vote_karma on public.forum_votes;
create trigger on_forum_vote_karma
  after insert or delete or update on public.forum_votes
  for each row execute function public.on_forum_vote_change_karma();

drop trigger if exists on_forum_vote_badge on public.forum_votes;
create trigger on_forum_vote_badge
  after insert or delete on public.forum_votes
  for each row execute function public.on_forum_vote_badge_trigger();

-- Foro
drop trigger if exists trg_protect_thread_privileged_fields on public.forum_threads;
create trigger trg_protect_thread_privileged_fields
  before update on public.forum_threads
  for each row execute function public.protect_thread_privileged_fields();

drop trigger if exists trg_protect_forum_vote_counters on public.forum_threads;
create trigger trg_protect_forum_vote_counters
  before update of votes_up, votes_down on public.forum_threads
  for each row execute function public.protect_vote_counters();

drop trigger if exists on_forum_comment_notification on public.forum_comments;
create trigger on_forum_comment_notification
  after insert on public.forum_comments
  for each row execute function public.notify_forum_reply();

-- Eventos
drop trigger if exists trg_validate_rsvp_targets_event on public.event_rsvps;
create trigger trg_validate_rsvp_targets_event
  before insert or update of pin_id on public.event_rsvps
  for each row execute function public.validate_rsvp_targets_event();

drop trigger if exists on_event_rsvp_notification on public.event_rsvps;
create trigger on_event_rsvp_notification
  after insert or update of status on public.event_rsvps
  for each row execute function public.notify_event_rsvp_in_window();

-- Insignias
drop trigger if exists on_user_badge_notification on public.user_badges;
create trigger on_user_badge_notification
  after insert on public.user_badges
  for each row execute function public.notify_badge_awarded();

-- Notificaciones y moderación
-- Registro de actividad
drop trigger if exists on_pin_activity_log on public.pins;
create trigger on_pin_activity_log
  after insert or delete or update of is_permanent on public.pins
  for each row execute function public.trg_log_pin_activity();
drop trigger if exists on_report_activity_log on public.content_reports;
create trigger on_report_activity_log
  after insert or update of status on public.content_reports
  for each row execute function public.trg_log_report_activity();
drop trigger if exists on_role_change_activity_log on public.profiles;
create trigger on_role_change_activity_log
  after update of role on public.profiles
  for each row execute function public.trg_log_role_change();

drop trigger if exists on_official_event_notification on public.pins;
create trigger on_official_event_notification
  after insert or update of is_official, verifier_entity_name on public.pins
  for each row execute function public.notify_faculty_official_event();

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
  after update of title, description, floor, floor_to, room_code on public.pins
  for each row execute function public.notify_verified_place_edit();

drop trigger if exists on_pin_verified_notification on public.pins;
create trigger on_pin_verified_notification
  after update of is_permanent on public.pins
  for each row execute function public.notify_pin_verified();

drop trigger if exists on_place_suggestion_notification on public.pins;
create trigger on_place_suggestion_notification
  after insert on public.pins
  for each row execute function public.notify_admins_about_place_suggestion();

drop trigger if exists on_unofficial_event_notification on public.pins;
create trigger on_unofficial_event_notification
  after insert on public.pins
  for each row execute function public.notify_admins_about_unofficial_event();

drop trigger if exists on_pin_comment_notification on public.pin_comments;
create trigger on_pin_comment_notification
  after insert on public.pin_comments
  for each row execute function public.notify_pin_comment();

drop trigger if exists on_notification_queue_push on public.notifications;
create trigger on_notification_queue_push
  after insert on public.notifications
  for each row execute function public.queue_notification_push();

drop trigger if exists content_reports_updated_at on public.content_reports;
create trigger content_reports_updated_at
  before update on public.content_reports
  for each row execute function public.set_notification_updated_at();

drop trigger if exists on_content_report_notification on public.content_reports;
create trigger on_content_report_notification
  after insert on public.content_reports
  for each row execute function public.notify_admins_about_report();

drop trigger if exists buildings_updated_at on public.buildings;
create trigger buildings_updated_at
  before update on public.buildings
  for each row execute function public.set_notification_updated_at();

drop trigger if exists areas_updated_at on public.areas;
create trigger areas_updated_at
  before update on public.areas
  for each row execute function public.set_notification_updated_at();

drop trigger if exists outdoor_elements_updated_at on public.outdoor_elements;
create trigger outdoor_elements_updated_at
  before update on public.outdoor_elements
  for each row execute function public.set_notification_updated_at();

drop trigger if exists nav_nodes_updated_at on public.nav_nodes;
create trigger nav_nodes_updated_at
  before update on public.nav_nodes
  for each row execute function public.set_notification_updated_at();

drop trigger if exists push_subscriptions_updated_at on public.push_subscriptions;
create trigger push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute function public.set_notification_updated_at();

-- BEFORE DELETE: tiene que correr antes de la acción SET NULL de la FK, que es
-- AFTER y vaciaría subscription_id. Cubre todos los caminos de borrado.
drop trigger if exists push_subscriptions_expire_deliveries on public.push_subscriptions;
create trigger push_subscriptions_expire_deliveries
  before delete on public.push_subscriptions
  for each row execute function public.expire_pending_push_deliveries();


-- =============================================================================
-- 7. VISTA PÚBLICA DE PERFILES
-- =============================================================================
-- profiles no expone SELECT de tabla a anon ni a authenticated: el acceso va
-- por permisos de columna (sección 9) y por esta vista, que deja fuera el
-- correo. security_invoker = true hace que se apliquen los permisos y las
-- políticas de quien consulta, no las del dueño de la vista.

create or replace view public.profiles_public
  with (security_invoker = true)
  as
  select id, name, avatar_url, role, karma, faculty_id, career, year, created_at
  from public.profiles;


-- =============================================================================
-- 8. ROW LEVEL SECURITY
-- =============================================================================
-- RLS activo en las 34 tablas. Tres de ellas quedan a propósito sin ninguna
-- política (pin_creation_events, notification_push_deliveries y
-- storage_cleanup_queue): son internas, solo las tocan funciones SECURITY
-- DEFINER y service_role.
--
-- Las políticas usan el rol `public` de Postgres (todos los roles) y filtran
-- por user_role(), no por el rol de conexión. Un guest es un usuario sin fila
-- en profiles, no un rol de base de datos.

alter table public.campuses                     enable row level security;
alter table public.faculties                    enable row level security;
alter table public.careers                      enable row level security;
alter table public.buildings                    enable row level security;
alter table public.building_floors              enable row level security;
alter table public.areas                        enable row level security;
alter table public.outdoor_elements             enable row level security;
alter table public.nav_nodes                    enable row level security;
alter table public.nav_edges                    enable row level security;
alter table public.categories                   enable row level security;
alter table public.badges                       enable row level security;
alter table public.admin_emails                 enable row level security;
alter table public.profiles                     enable row level security;
alter table public.pins                         enable row level security;
alter table public.pin_photos                   enable row level security;
alter table public.place_photos                 enable row level security;
alter table public.pin_comments                 enable row level security;
alter table public.pin_schedule_items            enable row level security;
alter table public.floor_plans                  enable row level security;
alter table public.pin_votes                    enable row level security;
alter table public.favorites                    enable row level security;
alter table public.event_rsvps                  enable row level security;
alter table public.pin_creation_events          enable row level security;
alter table public.forum_threads                enable row level security;
alter table public.forum_comments               enable row level security;
alter table public.forum_votes                  enable row level security;
alter table public.user_badges                  enable row level security;
alter table public.content_reports              enable row level security;
alter table public.notifications                enable row level security;
alter table public.activity_log                 enable row level security;
alter table public.notification_preferences     enable row level security;
alter table public.moderator_capabilities       enable row level security;
alter table public.push_subscriptions           enable row level security;
alter table public.notification_push_deliveries enable row level security;
alter table public.storage_cleanup_queue         enable row level security;


-- ── 8.1 Catálogo: lo lee todo el mundo, lo escribe un admin ─────────────────

drop policy if exists campuses_read on public.campuses;
create policy campuses_read on public.campuses for select using (true);

drop policy if exists faculties_read on public.faculties;
create policy faculties_read on public.faculties for select using (true);

-- El catálogo lo escribe un admin desde /admin/mapeo: crear una facultad y
-- trazar su perímetro. El WITH CHECK va explícito aunque el FOR ALL lo derive
-- de su USING, porque esta tabla sí se escribe desde la app.
drop policy if exists faculties_admin on public.faculties;
create policy faculties_admin on public.faculties
  for all using (public.user_role() = 'admin')
  with check (public.user_role() = 'admin');

-- Galerías: lectura pública, escritura solo admin. La comprobación va aquí y
-- no solo en el cliente: esconder el botón de editar no impide llamar al
-- endpoint.
drop policy if exists place_photos_read on public.place_photos;
create policy place_photos_read on public.place_photos for select using (true);

drop policy if exists place_photos_admin on public.place_photos;
create policy place_photos_admin on public.place_photos
  for all using (public.user_role() = 'admin');

drop policy if exists careers_read on public.careers;
create policy careers_read on public.careers for select using (true);

drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories for select using (true);

drop policy if exists badges_read_all on public.badges;
create policy badges_read_all on public.badges for select using (true);

drop policy if exists floor_plans_read on public.floor_plans;
create policy floor_plans_read on public.floor_plans for select using (true);

drop policy if exists floor_plans_admin on public.floor_plans;
create policy floor_plans_admin on public.floor_plans
  for all using (public.has_capability('mapping'));

-- Mapeo interior: lo lee todo el mundo, incluido un invitado, porque sin eso el
-- mapa no puede dibujar el interior de un edificio. Lo escribe quien modera.
drop policy if exists buildings_read on public.buildings;
create policy buildings_read on public.buildings for select using (true);

drop policy if exists buildings_write on public.buildings;
create policy buildings_write on public.buildings
  for all using (public.has_capability('mapping'))
  with check (public.has_capability('mapping'));

drop policy if exists building_floors_read on public.building_floors;
create policy building_floors_read on public.building_floors for select using (true);

drop policy if exists building_floors_write on public.building_floors;
create policy building_floors_write on public.building_floors
  for all using (public.has_capability('mapping'))
  with check (public.has_capability('mapping'));

drop policy if exists areas_read on public.areas;
create policy areas_read on public.areas for select using (true);

drop policy if exists areas_write on public.areas;
create policy areas_write on public.areas
  for all using (public.has_capability('mapping'))
  with check (public.has_capability('mapping'));

drop policy if exists outdoor_elements_read on public.outdoor_elements;
create policy outdoor_elements_read on public.outdoor_elements for select using (true);

drop policy if exists outdoor_elements_write on public.outdoor_elements;
create policy outdoor_elements_write on public.outdoor_elements
  for all using (public.has_capability('mapping'))
  with check (public.has_capability('mapping'));

-- El grafo de navegación sigue la misma regla: sin lectura pública, un
-- invitado no podría pedir "cómo llegar".
drop policy if exists nav_nodes_read on public.nav_nodes;
create policy nav_nodes_read on public.nav_nodes for select using (true);

drop policy if exists nav_nodes_write on public.nav_nodes;
create policy nav_nodes_write on public.nav_nodes
  for all using (public.has_capability('mapping'))
  with check (public.has_capability('mapping'));

drop policy if exists nav_edges_read on public.nav_edges;
create policy nav_edges_read on public.nav_edges for select using (true);

drop policy if exists nav_edges_write on public.nav_edges;
create policy nav_edges_write on public.nav_edges
  for all using (public.has_capability('mapping'))
  with check (public.has_capability('mapping'));

-- La lista de correos con rol admin solo la ve un admin.
drop policy if exists admin_emails_admin on public.admin_emails;
create policy admin_emails_admin on public.admin_emails
  for select using (public.user_role() = 'admin');


-- ── 8.2 Perfiles ────────────────────────────────────────────────────────────
-- Tres políticas de lectura que se suman (son permissive): cualquiera ve las
-- filas, y las columnas sensibles las corta el permiso de columna, no la RLS.

drop policy if exists profiles_read_public on public.profiles;
create policy profiles_read_public on public.profiles for select using (true);

drop policy if exists profiles_read_own on public.profiles;
create policy profiles_read_own on public.profiles for select using (id = auth.uid());

drop policy if exists profiles_read_admin on public.profiles;
create policy profiles_read_admin on public.profiles
  for select using (public.user_role() = 'admin');

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Creada a mano en el dashboard, no venía de ninguna migración. Permite al
-- admin editar cualquier perfil desde el panel.
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles
  for update using (public.user_role() = 'admin');


-- ── 8.3 Pines ───────────────────────────────────────────────────────────────
-- No hay política de INSERT: crear un pin pasa obligatoriamente por
-- create_pin_with_daily_limit.

drop policy if exists pins_read on public.pins;
create policy pins_read on public.pins for select using (true);

drop policy if exists pins_owner_update on public.pins;
create policy pins_owner_update on public.pins
  for update using (creator_id = auth.uid()) with check (creator_id = auth.uid());

drop policy if exists pins_mod_update on public.pins;
create policy pins_mod_update on public.pins
  for update using (public.user_role() = any (array['moderator', 'admin']));

drop policy if exists pins_owner_delete on public.pins;
create policy pins_owner_delete on public.pins
  for delete using (
    (creator_id = auth.uid() and not is_permanent)
    or public.user_role() in ('moderator', 'admin')
  );


-- ── 8.4 Fotos de pines ──────────────────────────────────────────────────────

drop policy if exists photos_read on public.pin_photos;
create policy photos_read on public.pin_photos for select using (true);

drop policy if exists photos_insert on public.pin_photos;
create policy photos_insert on public.pin_photos
  for insert with check (
    public.user_role() <> 'guest'
    and (
      exists (select 1 from public.pins where pins.id = pin_photos.pin_id and pins.creator_id = auth.uid())
      or public.user_role() = any (array['moderator', 'admin'])
    )
  );

drop policy if exists photos_delete on public.pin_photos;
create policy photos_delete on public.pin_photos
  for delete using (
    exists (select 1 from public.pins where pins.id = pin_photos.pin_id and pins.creator_id = auth.uid())
    or public.user_role() = any (array['moderator', 'admin'])
  );


-- ── 8.5 Comentarios de pines ────────────────────────────────────────────────

drop policy if exists comments_read on public.pin_comments;
create policy comments_read on public.pin_comments for select using (true);

drop policy if exists comments_write on public.pin_comments;
create policy comments_write on public.pin_comments
  for insert with check (
    auth.uid() is not null
    and author_id = auth.uid()
    and public.user_role() <> 'guest'
  );

drop policy if exists comments_delete on public.pin_comments;
create policy comments_delete on public.pin_comments
  for delete using (
    author_id = auth.uid()
    or public.user_role() = any (array['moderator', 'admin'])
  );


-- ── 8.5.1 Programa de eventos ───────────────────────────────────────────────
-- Sin policy de update: el autor reemplaza el set completo (delete + insert),
-- igual que con las fotos del pin.

drop policy if exists schedule_read on public.pin_schedule_items;
create policy schedule_read on public.pin_schedule_items for select using (true);

drop policy if exists schedule_insert on public.pin_schedule_items;
create policy schedule_insert on public.pin_schedule_items
  for insert with check (
    public.user_role() <> 'guest'
    and (
      exists (select 1 from public.pins where pins.id = pin_schedule_items.pin_id and pins.creator_id = auth.uid())
      or public.user_role() = any (array['moderator', 'admin'])
    )
  );

drop policy if exists schedule_delete on public.pin_schedule_items;
create policy schedule_delete on public.pin_schedule_items
  for delete using (
    exists (select 1 from public.pins where pins.id = pin_schedule_items.pin_id and pins.creator_id = auth.uid())
    or public.user_role() = any (array['moderator', 'admin'])
  );


-- ── 8.6 Votos de pines ──────────────────────────────────────────────────────
-- Cada quien ve solo su propio voto; el recuento agregado vive en las columnas
-- votes_up / votes_down del pin.

drop policy if exists votes_read_own on public.pin_votes;
create policy votes_read_own on public.pin_votes for select using (user_id = auth.uid());

drop policy if exists votes_upsert on public.pin_votes;
create policy votes_upsert on public.pin_votes
  for insert with check (user_id = auth.uid() and public.user_role() <> 'guest');

drop policy if exists votes_update_own on public.pin_votes;
create policy votes_update_own on public.pin_votes
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());


-- ── 8.7 Favoritos y asistencia a eventos ────────────────────────────────────

drop policy if exists favorites_all_own on public.favorites;
create policy favorites_all_own on public.favorites
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.user_role() <> 'guest');

-- Sin política de lectura pública: quién va a qué evento es dato personal. Se
-- lee por `event_rsvp_counts` (el número, para todos) y `event_attendees` (la
-- lista, solo para quien organiza). La de abajo es `for all`, así que incluye
-- el SELECT de las filas propias: saber a qué eventos vas tú no dependía de la
-- pública.
drop policy if exists event_rsvps_read on public.event_rsvps;

drop policy if exists event_rsvps_all_own on public.event_rsvps;
create policy event_rsvps_all_own on public.event_rsvps
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.user_role() <> 'guest');


-- ── 8.8 Foro ────────────────────────────────────────────────────────────────
-- Marcar un hilo como oficial exige ser moderador y poner un nombre de entidad
-- no vacío; eso se valida en la propia política de INSERT.

drop policy if exists threads_read_all on public.forum_threads;
create policy threads_read_all on public.forum_threads for select using (true);

drop policy if exists threads_insert_auth on public.forum_threads;
create policy threads_insert_auth on public.forum_threads
  for insert with check (
    auth.uid() is not null
    and public.user_role() <> 'guest'
    and author_id = auth.uid()
    and (
      (coalesce(is_official, false) = false and official_entity_name is null)
      or (
        coalesce(is_official, false) = true
        and public.user_role() = any (array['moderator', 'admin'])
        and nullif(trim(both from official_entity_name), '') is not null
      )
    )
  );

drop policy if exists threads_update_owner_or_mod on public.forum_threads;
create policy threads_update_owner_or_mod on public.forum_threads
  for update using (
    author_id = auth.uid() or public.user_role() = any (array['moderator', 'admin'])
  ) with check (
    author_id = auth.uid() or public.user_role() = any (array['moderator', 'admin'])
  );

drop policy if exists threads_delete_owner_or_mod on public.forum_threads;
create policy threads_delete_owner_or_mod on public.forum_threads
  for delete using (
    author_id = auth.uid() or public.user_role() = any (array['moderator', 'admin'])
  );

drop policy if exists comments_read_all on public.forum_comments;
create policy comments_read_all on public.forum_comments for select using (true);

drop policy if exists comments_insert_auth on public.forum_comments;
create policy comments_insert_auth on public.forum_comments
  for insert with check (
    auth.uid() is not null
    and public.user_role() <> 'guest'
    and author_id = auth.uid()
  );

drop policy if exists comments_update_owner on public.forum_comments;
create policy comments_update_owner on public.forum_comments
  for update using (author_id = auth.uid()) with check (author_id = auth.uid());

drop policy if exists comments_delete_owner_or_mod on public.forum_comments;
create policy comments_delete_owner_or_mod on public.forum_comments
  for delete using (
    author_id = auth.uid() or public.user_role() = any (array['moderator', 'admin'])
  );

drop policy if exists votes_read_own on public.forum_votes;
create policy votes_read_own on public.forum_votes for select using (user_id = auth.uid());

drop policy if exists votes_insert_own on public.forum_votes;
create policy votes_insert_own on public.forum_votes
  for insert with check (user_id = auth.uid() and public.user_role() <> 'guest');

drop policy if exists votes_update_own on public.forum_votes;
create policy votes_update_own on public.forum_votes
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.user_role() <> 'guest');

drop policy if exists votes_delete_own on public.forum_votes;
create policy votes_delete_own on public.forum_votes
  for delete using (user_id = auth.uid());


-- ── 8.9 Insignias ───────────────────────────────────────────────────────────
-- Se leen públicamente (aparecen en el perfil de cualquiera) y solo las
-- conceden funciones internas.

drop policy if exists user_badges_read_all on public.user_badges;
create policy user_badges_read_all on public.user_badges for select using (true);


-- ── 8.10 Moderación y notificaciones ────────────────────────────────────────

drop policy if exists content_reports_read_own_or_admin on public.content_reports;
create policy content_reports_read_own_or_admin on public.content_reports
  for select using (reporter_id = auth.uid() or public.has_capability('reports'));

drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications
  for select using (user_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists notifications_delete_own on public.notifications;
create policy notifications_delete_own on public.notifications
  for delete using (user_id = auth.uid());

drop policy if exists notification_preferences_own on public.notification_preferences;
create policy notification_preferences_own on public.notification_preferences
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.user_role() <> 'guest');

drop policy if exists moderator_capabilities_read on public.moderator_capabilities;
create policy moderator_capabilities_read on public.moderator_capabilities
  for select using (user_id = auth.uid() or public.user_role() = 'admin');

drop policy if exists activity_log_read_admin on public.activity_log;
create policy activity_log_read_admin on public.activity_log
  for select using (public.user_role() = 'admin');

drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.user_role() <> 'guest');


-- =============================================================================
-- 9. PERMISOS
-- =============================================================================
-- Supabase concede por defecto ALL sobre todo public a anon y authenticated,
-- de modo que RLS es lo único que separa a un anónimo de cada tabla. Aquí se
-- fija explícitamente qué tiene cada rol, en vez de heredarlo.

-- 9.1 Catálogo y contenido público: permisos por defecto de Supabase.
grant all on public.campuses      to anon, authenticated;
grant all on public.faculties     to anon, authenticated;
grant all on public.careers       to anon, authenticated;
grant all on public.categories    to anon, authenticated;
grant all on public.badges        to anon, authenticated;
grant all on public.admin_emails  to anon, authenticated;
grant all on public.floor_plans   to anon, authenticated;
grant all on public.buildings       to anon, authenticated;
grant all on public.building_floors to anon, authenticated;
grant all on public.areas           to anon, authenticated;
grant all on public.outdoor_elements to anon, authenticated;
grant all on public.nav_nodes       to anon, authenticated;
grant all on public.nav_edges       to anon, authenticated;
revoke all on public.pins from public, anon, authenticated;
grant select on public.pins to anon, authenticated;
grant update, delete on public.pins to authenticated;
grant all on public.pin_photos    to anon, authenticated;
grant all on public.place_photos  to anon, authenticated;
grant all on public.pin_comments  to anon, authenticated;
grant all on public.pin_schedule_items to anon, authenticated;
grant all on public.favorites     to anon, authenticated;
grant all on public.event_rsvps   to anon, authenticated;
grant all on public.forum_threads to anon, authenticated;
grant all on public.forum_comments to anon, authenticated;
grant all on public.user_badges   to anon, authenticated;
grant all on public.profiles_public to anon, authenticated;

-- `event_rsvps` es la excepción de este bloque: INSERT y UPDATE van por columnas
-- para que nadie pueda escribir `reminded_at`, que es solo de la base. Poner la
-- propia marca apagaría el recordatorio; borrarla lo reabriría. Son las tres
-- columnas que escribe el upsert del cliente. Migración 20261021000100.
revoke insert, update on public.event_rsvps from anon, authenticated;
grant insert (pin_id, user_id, status), update (pin_id, user_id, status)
  on public.event_rsvps to anon, authenticated;

-- 9.2 Votos.
-- ATENCIÓN: la migración 20260721000003 revocó INSERT/UPDATE/DELETE a anon y
-- authenticated sobre estas dos tablas, para que votar pasara solo por las RPC
-- vote_pin y vote_thread. En producción los permisos están otra vez completos:
-- alguien reaplicó un GRANT masivo sobre el esquema public. Se reproduce el
-- estado real; el candado se restaura en la tanda de arreglos.
grant all on public.pin_votes   to anon, authenticated;
grant all on public.forum_votes to anon, authenticated;

-- 9.3 Perfiles: sin SELECT de tabla. La lectura va por columnas, de modo que
-- el correo solo lo ve un usuario autenticado y nunca un anónimo.
revoke select on public.profiles from anon, authenticated;
grant insert, delete, truncate, references, trigger on public.profiles to anon, authenticated;
-- Un permiso de tabla o de columna previo anularía la restricción por columnas.
revoke update on public.profiles from public, anon, authenticated;
do $profile_update_acl$
declare
  v_columns text;
begin
  select string_agg(quote_ident(attname), ', ' order by attnum) into v_columns
  from pg_attribute
  where attrelid = 'public.profiles'::regclass and attnum > 0 and not attisdropped;
  execute format('revoke update (%s) on public.profiles from public, anon, authenticated', v_columns);
end;
$profile_update_acl$;
grant update (name, avatar_url, faculty_id, career, year) on public.profiles to authenticated;
grant select (id, name, avatar_url, role, karma, faculty_id, career, year, created_at, email)
  on public.profiles to authenticated;
grant select (id, name, avatar_url, role, karma, faculty_id, career, year, created_at)
  on public.profiles to anon;

-- 9.4 Tablas donde escribir pasa siempre por una RPC.
revoke all on public.content_reports    from anon, authenticated;
grant select, references, trigger, truncate on public.content_reports to authenticated;

-- El registro no se escribe ni se borra desde la API: entra por `log_activity`
-- (SECURITY DEFINER) y sale por la poda. Un log que sus sujetos pueden editar
-- no audita nada.
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;

revoke all on public.notifications from anon, authenticated;
grant select, delete, references, trigger, truncate on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete, references, trigger, truncate on public.push_subscriptions to authenticated;

-- 9.5 Tablas internas: ni anon ni authenticated las ven.
revoke all on public.pin_creation_events          from anon, authenticated;
revoke all on public.notification_push_deliveries from anon, authenticated;
revoke all on public.storage_cleanup_queue        from anon, authenticated;
revoke all on sequence public.storage_cleanup_queue_id_seq from anon, authenticated;

-- 9.6 Secuencias.
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

-- 9.7 EXECUTE. Por defecto Postgres concede EXECUTE a PUBLIC en cada función
-- nueva, así que hay que revocarlo explícitamente y volver a conceder solo lo
-- necesario. Las funciones internas (karma, insignias, notificaciones,
-- protecciones) no las puede invocar nadie desde la API.

revoke execute on all functions in schema public from public, anon, authenticated;

-- Cualquiera, incluido un visitante sin sesión.
grant execute on function public.user_role() to public, anon, authenticated, service_role;
grant execute on function public.protect_vote_counters() to public, anon, authenticated, service_role;
grant execute on function public.set_notification_updated_at() to public, anon, authenticated, service_role;
grant execute on function public.authorize_pin_move() to anon, authenticated, service_role;
grant execute on function public.event_rsvp_counts(uuid[]) to anon, authenticated, service_role;
grant execute on function public.event_attendees(uuid) to authenticated, service_role;
grant execute on function public.prevent_occupied_pin_location() to anon, authenticated, service_role;
grant execute on function public.validate_rsvp_targets_event() to anon, authenticated, service_role;
grant execute on function public.create_pin_with_daily_limit(
  public.pin_type, text, text, text, text, double precision, double precision,
  boolean, text, timestamptz, timestamptz, timestamptz, integer, text, uuid, text, integer
) to authenticated, service_role;

-- Solo con sesión iniciada.
grant execute on function public.vote_pin(uuid, smallint)                    to authenticated, service_role;
grant execute on function public.vote_thread(uuid, integer)                  to authenticated, service_role;
grant execute on function public.extend_pin_ttl(uuid, integer)               to authenticated, service_role;
grant execute on function public.verify_and_make_permanent(uuid, text, text) to authenticated, service_role;
grant execute on function public.unverify_pin(uuid, integer, text)           to authenticated, service_role;
grant execute on function public.moderator_delete_pin(uuid, text)            to authenticated, service_role;
grant execute on function public.verify_event(uuid, text)                    to authenticated, service_role;
grant execute on function public.unverify_event(uuid, text)                  to authenticated, service_role;
grant execute on function public.reject_place_suggestion(uuid, text)         to authenticated, service_role;
grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated, service_role;
grant execute on function public.create_content_report(text, uuid, text, text)      to authenticated, service_role;
grant execute on function public.claim_moderation_report(uuid)               to authenticated, service_role;
grant execute on function public.resolve_moderation_report(uuid, text, text) to authenticated, service_role;
grant execute on function public.admin_set_user_role(uuid, text)             to authenticated, service_role;
revoke all on function public.admin_update_user_profile(uuid, text, text, text, integer) from public, anon;
grant execute on function public.admin_update_user_profile(uuid, text, text, text, integer) to authenticated, service_role;
grant execute on function public.admin_count_push_subscribers()              to authenticated, service_role;
grant execute on function public.admin_broadcast_push_notification(text, text, text) to authenticated, service_role;
grant execute on function public.admin_send_test_push_to_self() to authenticated, service_role;
grant execute on function public.admin_push_delivery_stats(integer) to authenticated, service_role;
grant execute on function public.admin_push_subscribers() to authenticated, service_role;
grant execute on function public.has_capability(text) to anon, authenticated, service_role;
grant execute on function public.admin_set_capability(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.admin_user_capabilities(uuid) to authenticated, service_role;
-- Solo el servicio: es SECURITY DEFINER y no mira auth.uid(), de modo que con
-- EXECUTE para authenticated dejaba leer las preferencias de cualquiera. La usan
-- create_notification y queue_notification_push, que son definer y no la
-- necesitan concedida a quien las dispara. Migración 20261021000100.
grant execute on function public.wants_notification(uuid, text, text) to service_role;
revoke all on public.notification_preferences from anon, authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
revoke all on public.moderator_capabilities from anon, authenticated;
grant select on public.moderator_capabilities to authenticated;
grant execute on function public.admin_delete_push_subscription(text) to authenticated, service_role;
grant execute on function public.admin_activity_log(integer) to authenticated, service_role;
grant execute on function public.prune_activity_log(integer) to authenticated, service_role;
revoke all on function public.log_activity(text, text, text, uuid, jsonb, uuid) from anon, authenticated;




-- Solo el servicio (cron y Edge Functions). Las dos de la cola de push devuelven
-- p256dh y auth de las suscripciones: nadie más puede llamarlas. El revoke masivo
-- de 9.7 ya les quitó public, anon y authenticated porque se definen antes que él;
-- la función de trigger expire_pending_push_deliveries queda sin concesión.
grant execute on function public.enqueue_upcoming_event_notifications() to service_role;
grant execute on function public.claim_push_deliveries(integer, integer, uuid) to service_role;
grant execute on function public.finish_push_deliveries(jsonb) to service_role;
-- La purga corre desde pg_cron (sin JWT, como dueño de la función) y desde el
-- servicio. Se niega por dentro a cualquier otro rol.
grant execute on function public.prune_push_history() to service_role;


-- =============================================================================
-- 10. STORAGE
-- =============================================================================
-- Un único bucket público. La ruta es pins/{user_id}/{uuid}.jpg y las
-- políticas se apoyan en ese segundo segmento para saber de quién es el
-- archivo: por eso la ruta no es libre.
--
-- Hoy el bucket no impone límite de tamaño ni lista de tipos permitidos: la
-- compresión a 1200 px y JPEG 0.75 ocurre solo en el navegador.

insert into storage.buckets (id, name, public)
values ('pin-photos', 'pin-photos', true)
on conflict (id) do nothing;

drop policy if exists pin_photos_public_read on storage.objects;
create policy pin_photos_public_read on storage.objects
  for select using (bucket_id = 'pin-photos');

drop policy if exists pin_photos_upload on storage.objects;
create policy pin_photos_upload on storage.objects
  for insert with check (
    bucket_id = 'pin-photos'
    and public.user_role() <> 'guest'
    and (storage.foldername(name))[1] = 'pins'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists pin_photos_delete_own on storage.objects;
create policy pin_photos_delete_own on storage.objects
  for delete using (
    bucket_id = 'pin-photos'
    and (
      (storage.foldername(name))[2] = auth.uid()::text
      or public.user_role() = any (array['moderator', 'admin'])
    )
  );

drop policy if exists place_photos_upload on storage.objects;
create policy place_photos_upload on storage.objects
  for insert with check (
    bucket_id = 'pin-photos'
    and public.user_role() = 'admin'
    and (storage.foldername(name))[1] = 'places'
  );

drop policy if exists place_photos_delete on storage.objects;
create policy place_photos_delete on storage.objects
  for delete using (
    bucket_id = 'pin-photos'
    and public.user_role() = 'admin'
    and (storage.foldername(name))[1] = 'places'
  );


-- =============================================================================
-- 11. REALTIME
-- =============================================================================
-- Tablas que emiten eventos por websocket a los clientes suscritos.

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

alter publication supabase_realtime add table public.pins;
alter publication supabase_realtime add table public.pin_comments;
alter publication supabase_realtime add table public.forum_threads;
alter publication supabase_realtime add table public.forum_comments;
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.content_reports;


-- =============================================================================
-- 12. TAREAS PROGRAMADAS (no se crean aquí)
-- =============================================================================
-- Los cron jobs no van en este archivo porque dos (el #2, send-push, y el #3,
-- storage-gc) dependen de secretos de Vault, que están cifrados y no se pueden
-- exportar. Se crean a mano después de un reset; el procedimiento completo
-- está en docs/referencia/base-de-datos.md.
--
--   #1  expire-pins                    cada 30 min
--       delete from pins where is_permanent = false and expires_at < now()
--
--   #2  udp-map-send-push-every-minute cada minuto
--       net.http_post a la Edge Function send-push, leyendo de Vault los
--       secretos udp_map_project_url y udp_map_send_push_cron_secret, con
--       timeout_milliseconds := 10000 (el de pg_net por defecto es 5000).
--       Su SQL está en supabase/migrations/20261021000200_push_cron_jobs.sql
--
--   #3  udp-map-storage-gc             cada 10 min
--       net.http_post a la Edge Function storage-gc, que vacía
--       storage_cleanup_queue. Reutiliza los mismos dos secretos.
--       Su SQL está en supabase/migrations/20260803120500_schedule_storage_gc.sql
--
--   #4  udp-map-event-reminders        cada minuto
--       select public.enqueue_upcoming_event_notifications()
--       Antes lo hacía send-push en cada pasada. Es SQL puro, sin Vault.
--
--   #5  udp-map-prune-push-history     diario, 04:17 UTC
--       select public.prune_push_history()
--       Borra por edad entregas (sent/expired 30 días, failed 90) y avisos
--       (leídos 180 días, no leídos 365). Sin Vault.
--       Los #4 y #5 están en supabase/migrations/20261021000200_push_cron_jobs.sql
--
-- =============================================================================
-- FIN DEL BASELINE
-- =============================================================================
