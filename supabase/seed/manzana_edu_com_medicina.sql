-- ============================================================================
-- Manzana Oeste (Educación V210 · Comunicación y Letras V240 · Medicina y Salud
-- E233 / Clínica Odontológica E219) + Facultad de Medicina E141
--
-- Son DATOS, no esquema: actualiza perímetros de `educacion`, `comunicacion` y
-- `medicina`, crea la sede compartida `medicina-salud` (Ejército 233 + 219,
-- excluyendo la esquina Sazié × Ejército que no pertenece a UDP), 8 edificios
-- con plantas, patios exteriores y cubiertas apoyadas desde el suelo.
--
-- Medido sobre satelitales Google Maps calzadas con 12 esquinas OSM/BD en
-- Manzana Oeste (afín, 10.80 px/m, validación ±0.5 m) y 5 esquinas en E141
-- (semejanza, 16.23 px/m, validación ±1.2 m), verificado con Google Maps 3D,
-- Street View (ago 2025) y vista aérea 360° UDP Virtual.
--
-- REQUIERE 20261229000000_outdoor_elements y 20261230010000_faculty_short_name.
-- APLICAR A MANO en el SQL Editor (o vía MCP autorizado). Se puede repetir.
-- Deshacer: manzana_edu_com_medicina.down.sql
-- ============================================================================

begin;

-- ── Perímetros 2D actualizados + nueva sede compartida `medicina-salud` ─────
update public.faculties
   set lat = -33.4498551, lng = -70.6616981,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6619171,-33.4498194],[-70.6619032,-33.4497923],[-70.6615255,-33.4497174],[-70.661511,-33.4497884],[-70.6614908,-33.4498879],[-70.6614811,-33.4499356],[-70.6618978,-33.4499729],[-70.6619171,-33.4498194]]]}'::jsonb
 where id = 'educacion';

update public.faculties
   set lat = -33.4501355, lng = -70.6616468,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6618978,-33.4499729],[-70.6614811,-33.4499356],[-70.6614608,-33.4499338],[-70.6614497,-33.449997],[-70.6614137,-33.4502013],[-70.6614089,-33.4502288],[-70.6613853,-33.4502272],[-70.6613756,-33.4502913],[-70.6615959,-33.4503124],[-70.6616213,-33.4503148],[-70.6618397,-33.4503357],[-70.6618872,-33.450039],[-70.6618978,-33.4499729]]]}'::jsonb
 where id = 'comunicacion';

update public.faculties
   set lat = -33.4486869, lng = -70.6613993,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6615461,-33.4486175],[-70.6612924,-33.4485767],[-70.6612536,-33.4487614],[-70.6615095,-33.4487928],[-70.6615461,-33.4486175]]]}'::jsonb
 where id = 'medicina';

insert into public.faculties (id, name, name_en, short_name, campus_id, lat, lng, polygon, image)
values (
  'medicina-salud',
  'Facultad de Medicina y Salud',
  'Faculty of Medicine and Health',
  'MYS',
  'ejercito',
  -33.4500087,
  -70.6612349,
  '{"type":"Polygon","coordinates":[[[-70.6613761,-33.449839],[-70.6611875,-33.449815],[-70.6610794,-33.4498012],[-70.6610595,-33.4499099],[-70.6610155,-33.4501506],[-70.6611236,-33.4501644],[-70.6614137,-33.4502013],[-70.6614608,-33.4499338],[-70.6613604,-33.4499248],[-70.6613761,-33.449839]]]}'::jsonb,
  'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=200&h=200&fit=crop&q=60'
)
on conflict (id) do update set
  name = excluded.name, name_en = excluded.name_en,
  short_name = coalesce(public.faculties.short_name, excluded.short_name),
  campus_id = excluded.campus_id, lat = excluded.lat, lng = excluded.lng,
  polygon = excluded.polygon;

-- Sin pines ancla en la sede nueva (se representa por perímetro y edificios).
delete from public.pins
 where type = 'place' and category_id is null and faculty_id = 'medicina-salud';

-- ── Facultad de Educación (Vergara 210 / esq. Sazié) ─────────────────────────
insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style, sort_order)
values
  ('educacion-v210', 'educacion', 'Facultad de Educación', 'Educación', array['V210', 'Educación 1', 'Biblioteca LEA']::text[], '{"type":"Polygon","coordinates":[[[-70.6619171,-33.4498194],[-70.6619032,-33.4497923],[-70.6615255,-33.4497174],[-70.661511,-33.4497884],[-70.6618247,-33.4498533],[-70.6618111,-33.4499175],[-70.6614908,-33.4498879],[-70.6614811,-33.4499356],[-70.6618978,-33.4499729],[-70.6619171,-33.4498194]]]}'::jsonb, 1, 11.5, '#594A43', 'mansard', 0)
on conflict (id) do update set
  name = excluded.name, short_name = excluded.short_name, aliases = excluded.aliases,
  footprint = excluded.footprint, height_m = excluded.height_m, color = excluded.color,
  roof_style = excluded.roof_style;

insert into public.building_floors (building_id, level) values
  ('educacion-v210', 1), ('educacion-v210', 2), ('educacion-v210', 3)
on conflict do nothing;

delete from public.areas where faculty_id = 'educacion' and building_id is null and name = 'Patio Educación';
insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon, sort_order) values
  ('educacion', null, null, 'courtyard', null, 'Patio Educación', '{"type":"Polygon","coordinates":[[[-70.6618247,-33.4498533],[-70.661511,-33.4497884],[-70.6614908,-33.4498879],[-70.6618111,-33.4499175],[-70.6618247,-33.4498533]]]}'::jsonb, 0);

delete from public.outdoor_elements where faculty_id = 'educacion';
insert into public.outdoor_elements (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('educacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6618247,-33.4498533],[-70.661511,-33.4497884],[-70.6614908,-33.4498879],[-70.6618111,-33.4499175],[-70.6618247,-33.4498533]]]}'::jsonb, 0, 0.04, null, '#DDD8CE', 0),
  ('educacion', 'canopy', '{"type":"Polygon","coordinates":[[[-70.6617224,-33.4498316],[-70.6615985,-33.44981],[-70.6615849,-33.4498927],[-70.6617069,-33.4499059],[-70.6617224,-33.4498316]]]}'::jsonb, 0, 4.6, null, '#E5E7EA', 1),
  ('educacion', 'tree', '{"type":"Point","coordinates":[-70.6615524,-33.4498455]}'::jsonb, 0, 7.5, 2.41, null, 2);

-- ── Facultad de Comunicación y Letras (Vergara 240) ──────────────────────────
-- Conserva ID existente `comunicacion-comunicacion-y-letras` y subterráneos
-- `-2, -1` para no romper el pin activo en piso `-1`.
insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style, sort_order)
values
  ('comunicacion-comunicacion-y-letras', 'comunicacion', 'Facultad de Comunicación y Letras', 'Comunicación y Letras', array['V240', 'FCL']::text[], '{"type":"Polygon","coordinates":[[[-70.6618872,-33.450039],[-70.6616619,-33.4500174],[-70.6616213,-33.4503148],[-70.6618397,-33.4503357],[-70.6618872,-33.450039]]]}'::jsonb, 1, 19.0, '#B36A4B', 'flat', 0),
  ('comunicacion-ala-norte', 'comunicacion', 'Ala Norte · Comunicación', 'Ala Norte', array['V240']::text[], '{"type":"Polygon","coordinates":[[[-70.6618978,-33.4499729],[-70.6614608,-33.4499338],[-70.6614497,-33.449997],[-70.6618872,-33.450039],[-70.6618978,-33.4499729]]]}'::jsonb, 1, 8.5, '#B86E50', 'hip', 1),
  ('comunicacion-ala-sur', 'comunicacion', 'Ala Sur · Comunicación', 'Ala Sur', array['V240']::text[], '{"type":"Polygon","coordinates":[[[-70.6616065,-33.4502422],[-70.6613853,-33.4502272],[-70.6613756,-33.4502913],[-70.6615959,-33.4503124],[-70.6616065,-33.4502422]]]}'::jsonb, 1, 8.0, '#A6664B', 'flat', 2)
on conflict (id) do update set
  name = excluded.name, short_name = excluded.short_name, aliases = excluded.aliases,
  footprint = excluded.footprint, height_m = excluded.height_m, color = excluded.color,
  roof_style = excluded.roof_style, sort_order = excluded.sort_order;

delete from public.building_floors
 where building_id = 'comunicacion-comunicacion-y-letras'
   and level in (6, 7)
   and not exists (
     select 1 from public.areas a
      where a.building_id = 'comunicacion-comunicacion-y-letras' and a.floor = building_floors.level
   );

insert into public.building_floors (building_id, level) values
  ('comunicacion-comunicacion-y-letras', -2),
  ('comunicacion-comunicacion-y-letras', -1),
  ('comunicacion-comunicacion-y-letras', 1),
  ('comunicacion-comunicacion-y-letras', 2),
  ('comunicacion-comunicacion-y-letras', 3),
  ('comunicacion-comunicacion-y-letras', 4),
  ('comunicacion-comunicacion-y-letras', 5),
  ('comunicacion-ala-norte', 1), ('comunicacion-ala-norte', 2),
  ('comunicacion-ala-sur', 1), ('comunicacion-ala-sur', 2)
on conflict do nothing;

delete from public.areas where faculty_id = 'comunicacion' and building_id is null and name = 'Patio y Casino Comunicación';
insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon, sort_order) values
  ('comunicacion', null, null, 'courtyard', null, 'Patio y Casino Comunicación', '{"type":"Polygon","coordinates":[[[-70.6616619,-33.4500174],[-70.6614497,-33.449997],[-70.6614137,-33.4502013],[-70.6614089,-33.4502288],[-70.6616065,-33.4502422],[-70.6615959,-33.4503124],[-70.6616213,-33.4503148],[-70.6616619,-33.4500174]]]}'::jsonb, 0);

delete from public.outdoor_elements where faculty_id = 'comunicacion';
insert into public.outdoor_elements (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6616619,-33.4500174],[-70.6614497,-33.449997],[-70.6614137,-33.4502013],[-70.6614089,-33.4502288],[-70.6616065,-33.4502422],[-70.6615959,-33.4503124],[-70.6616213,-33.4503148],[-70.6616619,-33.4500174]]]}'::jsonb, 0, 0.04, null, '#D4D2CC', 0),
  ('comunicacion', 'canopy', '{"type":"Polygon","coordinates":[[[-70.6616344,-33.4500326],[-70.6614595,-33.4500162],[-70.6614362,-33.4501799],[-70.6616132,-33.4501963],[-70.6616344,-33.4500326]]]}'::jsonb, 0, 12.0, null, '#434A52', 1),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615942,-33.4500622],[-70.6615706,-33.4500606],[-70.6615687,-33.4500757],[-70.6615924,-33.4500774],[-70.6615942,-33.4500622]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 2),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615353,-33.4500564],[-70.6615116,-33.4500548],[-70.6615097,-33.45007],[-70.6615334,-33.4500716],[-70.6615353,-33.4500564]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 3),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6614861,-33.4500515],[-70.6614625,-33.4500499],[-70.6614606,-33.4500651],[-70.6614841,-33.4500667],[-70.6614861,-33.4500515]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 4),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615845,-33.4501128],[-70.6615609,-33.4501112],[-70.661559,-33.4501264],[-70.6615826,-33.450128],[-70.6615845,-33.4501128]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 5),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615255,-33.4501071],[-70.6615019,-33.4501055],[-70.6615,-33.4501207],[-70.6615237,-33.4501223],[-70.6615255,-33.4501071]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 6),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6614764,-33.4501022],[-70.6614528,-33.4501005],[-70.6614509,-33.4501157],[-70.6614745,-33.4501173],[-70.6614764,-33.4501022]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 7),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615748,-33.4501609],[-70.6615512,-33.4501593],[-70.6615493,-33.4501745],[-70.6615729,-33.4501761],[-70.6615748,-33.4501609]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 8),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615158,-33.4501552],[-70.6614922,-33.4501535],[-70.6614903,-33.4501687],[-70.6615139,-33.4501703],[-70.6615158,-33.4501552]]]}'::jsonb, 0.65, 0.78, null, '#2E333A', 9),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615932,-33.450058],[-70.6615716,-33.4500563],[-70.6615706,-33.4500615],[-70.6615922,-33.4500631],[-70.6615932,-33.450058]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 10),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615342,-33.4500522],[-70.6615126,-33.4500506],[-70.6615116,-33.4500557],[-70.6615332,-33.4500573],[-70.6615342,-33.4500522]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 11),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6614851,-33.4500473],[-70.6614635,-33.4500457],[-70.6614625,-33.4500508],[-70.6614841,-33.4500524],[-70.6614851,-33.4500473]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 12),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615835,-33.4501086],[-70.6615619,-33.450107],[-70.6615609,-33.450112],[-70.6615826,-33.4501137],[-70.6615835,-33.4501086]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 13),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615245,-33.4501029],[-70.6615029,-33.4501013],[-70.6615019,-33.4501063],[-70.6615236,-33.4501079],[-70.6615245,-33.4501029]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 14),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6614754,-33.4500979],[-70.6614538,-33.4500963],[-70.6614528,-33.4501013],[-70.6614745,-33.450103],[-70.6614754,-33.4500979]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 15),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615738,-33.4501567],[-70.6615522,-33.4501551],[-70.6615512,-33.4501602],[-70.6615729,-33.4501618],[-70.6615738,-33.4501567]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 16),
  ('comunicacion', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615148,-33.4501509],[-70.6614932,-33.4501493],[-70.6614922,-33.4501544],[-70.6615139,-33.4501561],[-70.6615148,-33.4501509]]]}'::jsonb, 0.38, 0.5, null, '#C82A35', 17),
  ('comunicacion', 'tree', '{"type":"Point","coordinates":[-70.661632,-33.4502291]}'::jsonb, 0, 6.5, 2.04, null, 18);

-- ── Sede compartida Medicina y Salud (Ejército 233 + Clínica Odontológica 219) ─
insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style, sort_order)
values
  ('medicina-salud-clinica-odontologica', 'medicina-salud', 'Clínica Odontológica', 'Clínica Odontológica', array['E219', 'Clínica Odontológica UDP', 'Clínica Dental']::text[], '{"type":"Polygon","coordinates":[[[-70.6611875,-33.449815],[-70.6610794,-33.4498012],[-70.6610595,-33.4499099],[-70.6611676,-33.4499237],[-70.6611875,-33.449815]]]}'::jsonb, 1, 13.0, '#F1EFEA', 'flat', 0),
  ('medicina-salud-casona-e233', 'medicina-salud', 'Casona Ejército 233', 'Ejército 233', array['E233', 'Medicina 2', 'Sede 233']::text[], '{"type":"Polygon","coordinates":[[[-70.6611676,-33.4499237],[-70.6610595,-33.4499099],[-70.6610155,-33.4501506],[-70.6611236,-33.4501644],[-70.6611676,-33.4499237]]]}'::jsonb, 1, 11.8, '#F2EFE9', 'flat', 1),
  ('medicina-salud-edificio-e233', 'medicina-salud', 'Medicina y Salud (E233)', 'Medicina y Salud', array['E233', 'Terraza 6° Piso', 'Medicina', 'Salud y Odontología']::text[], '{"type":"Polygon","coordinates":[[[-70.6614608,-33.4499338],[-70.6613604,-33.4499248],[-70.6613761,-33.449839],[-70.6611875,-33.449815],[-70.6611236,-33.4501644],[-70.6614137,-33.4502013],[-70.6614608,-33.4499338]]]}'::jsonb, 1, 16.0, '#D7D3CB', 'flat', 2)
on conflict (id) do update set
  name = excluded.name, short_name = excluded.short_name, aliases = excluded.aliases,
  footprint = excluded.footprint, height_m = excluded.height_m, color = excluded.color,
  roof_style = excluded.roof_style, sort_order = excluded.sort_order;

insert into public.building_floors (building_id, level) values
  ('medicina-salud-clinica-odontologica', 1), ('medicina-salud-clinica-odontologica', 2), ('medicina-salud-clinica-odontologica', 3),
  ('medicina-salud-casona-e233', 1), ('medicina-salud-casona-e233', 2), ('medicina-salud-casona-e233', 3),
  ('medicina-salud-edificio-e233', -1), ('medicina-salud-edificio-e233', 1), ('medicina-salud-edificio-e233', 2), ('medicina-salud-edificio-e233', 3),
  ('medicina-salud-edificio-e233', 4), ('medicina-salud-edificio-e233', 5), ('medicina-salud-edificio-e233', 6)
on conflict do nothing;

-- Limpia el antiguo hall exterior separado (ahora integrado en el volumen escalonado de E233).
delete from public.areas where faculty_id = 'medicina-salud' and building_id is null;
delete from public.outdoor_elements where faculty_id = 'medicina-salud';

-- ── Facultad de Medicina · Sede Ejército 141 ─────────────────────────────────
insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style, sort_order)
values
  ('medicina-e141', 'medicina', 'Facultad de Medicina', 'Medicina', array['E141', 'Medicina 1', 'Laboratorios de Medicina', 'E141A', 'E141B']::text[], '{"type":"Polygon","coordinates":[[[-70.6615461,-33.4486175],[-70.6612924,-33.4485767],[-70.6612536,-33.4487614],[-70.6615095,-33.4487928],[-70.6615461,-33.4486175]]]}'::jsonb, 1, 11.4, '#A56D56', 'mansard', 0)
on conflict (id) do update set
  name = excluded.name, short_name = excluded.short_name, aliases = excluded.aliases,
  footprint = excluded.footprint, height_m = excluded.height_m, color = excluded.color,
  roof_style = excluded.roof_style;

insert into public.building_floors (building_id, level) values
  ('medicina-e141', 1), ('medicina-e141', 2), ('medicina-e141', 3)
on conflict do nothing;

commit;
