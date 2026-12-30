-- ============================================================================
-- FAE Huechuraba — Fase 1 (límites y edificios por satélite)
--
-- Son DATOS, no esquema. Calibrado sobre mosaico ortogonal 20z de Google Maps contra vías OSM (error ±0.23 m). Huellas de edificios altos corregidas por paralaje techo→pie de muro.
-- APLICAR A MANO en el SQL Editor. Se puede repetir. Deshacer: fae_huechuraba_fase1.down.sql
-- ============================================================================

begin;

do $$
begin
  if not ((select count(*) from public.faculties where id = 'economia') = 1) then
    raise exception 'Esta base no es la que se midió: no se cambia nada.';
  end if;
end $$;

-- ── Perímetro 2D actualizado de FAE Huechuraba (23 521 m², ajustado al cerco real) ──
update public.faculties
set polygon = '{"type":"Polygon","coordinates":[[[-70.612823,-33.3943514],[-70.6136327,-33.3936787],[-70.6135031,-33.3933602],[-70.6131453,-33.3925208],[-70.6130334,-33.3921445],[-70.6127649,-33.3921795],[-70.6124897,-33.3922493],[-70.6120191,-33.3923599],[-70.6119597,-33.392609],[-70.6119441,-33.3928233],[-70.6119526,-33.3928731],[-70.6119863,-33.3930144],[-70.6121254,-33.3933096],[-70.6123419,-33.3936453],[-70.6125694,-33.3940273],[-70.6127304,-33.3942704],[-70.612823,-33.3943514]]]}'::jsonb
where id = 'economia';

-- ── Edificios medidos por satélite 20z (huellas corregidas por paralaje techo→base) ──

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('economia-barra', 'economia', 'Edificio Aulas (Barra FAE)', 'Aulas', '{"type":"Polygon","coordinates":[[[-70.6126256,-33.3936369],[-70.6125169,-33.3936752],[-70.6128032,-33.3942437],[-70.6129119,-33.3942054],[-70.6126256,-33.3936369]]]}'::jsonb, 1, 26.5, '#9E9B94', null)
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('economia-barra', -1), ('economia-barra', 1), ('economia-barra', 2), ('economia-barra', 3), ('economia-barra', 4), ('economia-barra', 5), ('economia-barra', 6), ('economia-barra', 7)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('economia-cubo', 'economia', 'Edificio Cubo FAE', 'Cubo', '{"type":"Polygon","coordinates":[[[-70.6132627,-33.3935006],[-70.612997,-33.3935299],[-70.6130324,-33.3937581],[-70.6132996,-33.3937288],[-70.6132627,-33.3935006]]]}'::jsonb, 1, 24.5, '#A39F97', null)
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('economia-cubo', -1), ('economia-cubo', 1), ('economia-cubo', 2), ('economia-cubo', 3), ('economia-cubo', 4), ('economia-cubo', 5), ('economia-cubo', 6), ('economia-cubo', 7)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('economia-zocalo', 'economia', 'Zócalo y Auditorio FAE', 'Zócalo', '{"type":"Polygon","coordinates":[[[-70.6130154,-33.3936504],[-70.6128242,-33.3936993],[-70.6127383,-33.3935858],[-70.6126256,-33.3936369],[-70.6128772,-33.394137],[-70.6129941,-33.3941021],[-70.6128825,-33.3938034],[-70.6130324,-33.3937581],[-70.6130154,-33.3936504]]]}'::jsonb, 1, 5.5, '#7E8285', null)
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('economia-zocalo', -1), ('economia-zocalo', 1)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('economia-porteria-rinconada', 'economia', 'Portería La Rinconada 4750', 'Portería 4750', '{"type":"Polygon","coordinates":[[[-70.6120075,-33.3928244],[-70.611958,-33.3928326],[-70.6119664,-33.3928638],[-70.6120159,-33.3928557],[-70.6120075,-33.3928244]]]}'::jsonb, 1, 3.2, '#4A433E', null)
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('economia-porteria-rinconada', 1)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('economia-modulo-servicios', 'economia', 'Módulo de Servicios FAE', 'Servicios', '{"type":"Polygon","coordinates":[[[-70.6125799,-33.3932871],[-70.612496,-33.3933057],[-70.6125072,-33.3933381],[-70.6125911,-33.3933195],[-70.6125799,-33.3932871]]]}'::jsonb, 1, 3.0, '#8C8D8E', null)
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('economia-modulo-servicios', 1)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('economia-porteria-santaclara', 'economia', 'Portería Av. Santa Clara', 'Portería', '{"type":"Polygon","coordinates":[[[-70.6133153,-33.3938539],[-70.6132865,-33.3938783],[-70.6133086,-33.3938968],[-70.6133374,-33.3938724],[-70.6133153,-33.3938539]]]}'::jsonb, 1, 2.8, '#4E5255', null)
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('economia-porteria-santaclara', 1)
on conflict do nothing;

commit;
