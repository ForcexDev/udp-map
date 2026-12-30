-- ============================================================================
-- Elementos exteriores: lo que hay en un patio y no es una zona ni un edificio.
--
-- Árboles, jardineras, rejas, cubiertas, escaleras sueltas. No van en `areas`
-- porque un área es un LUGAR: tiene nombre, resuelve dónde cae un pin y entra
-- en el cálculo de rutas. Un farol guardado como área se convertiría en destino.
--
-- La geometría es GeoJSON y su tipo depende de lo que se dibuja: punto (árbol,
-- farol), línea (reja, banca, escalera) o polígono (jardinera, cubierta). En
-- `stairs` y `ramp` la línea va de ABAJO hacia ARRIBA: de ahí sale hacia dónde
-- suben. `kind` es texto con CHECK y no un enum: la lista va a crecer.
--
-- Es decoración: ni la búsqueda ni las rutas la leen. Lectura pública y
-- escritura con la capacidad `mapping`, como el resto del mapeo.
--
-- De paso, `buildings.roof_style` dice cómo termina cada edificio por arriba.
--
-- REQUIERE 20260831000200 (has_capability).
-- APLICAR A MANO. Deshacer: 20261229000000_outdoor_elements.down.sql
-- ============================================================================

-- NULL se dibuja como azotea plana.
alter table public.buildings add column if not exists roof_style text
  check (roof_style is null or roof_style in ('flat', 'mansard', 'hip'));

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

create index if not exists outdoor_elements_faculty_idx on public.outdoor_elements (faculty_id);

drop trigger if exists outdoor_elements_updated_at on public.outdoor_elements;
create trigger outdoor_elements_updated_at
  before update on public.outdoor_elements
  for each row execute function public.set_notification_updated_at();

alter table public.outdoor_elements enable row level security;

drop policy if exists outdoor_elements_read on public.outdoor_elements;
create policy outdoor_elements_read on public.outdoor_elements for select using (true);

drop policy if exists outdoor_elements_write on public.outdoor_elements;
create policy outdoor_elements_write on public.outdoor_elements
  for all using (public.has_capability('mapping'))
  with check (public.has_capability('mapping'));

grant all on public.outdoor_elements to anon, authenticated;
