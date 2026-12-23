-- Ascensores y escaleras como áreas con altura propia. Se trazan desde
-- /admin/mapeo como un cubo sin edificio ni planta (building_id y floor null);
-- sus puertas son nodos `door` de nav_nodes con area_id apuntando al cubo.

alter type public.area_kind add value if not exists 'elevator';
alter type public.area_kind add value if not exists 'stairs';

alter table public.areas
  add column if not exists height_m numeric
  check (height_m is null or (height_m > 0 and height_m <= 500));
