-- ============================================================================
-- Manzana Salud y Odontología (M253 / G1727 / E278) + Instituto de Filosofía (E260)
--
-- Son DATOS, no esquema: afina perímetros 2D de `salud` y `filosofia`, crea sus
-- 8 edificios con plantas, 2 áreas exteriores y 18 elementos del patio central.
--
-- Medido sobre satelital Google Maps calzada con 14 esquinas OSM/BD (semejanza,
-- 10.49 px/m, error de validación ±1.0 m) y verificado en Google Maps 3D y
-- Street View (ago 2025): E278 adosado sin brecha a Casona 260 y Pabellón
-- Santander adosado al muro sur de Bloque Norte.
--
-- REQUIERE 20261229000000_outdoor_elements y 20261230010000_faculty_short_name.
-- APLICAR A MANO en el SQL Editor (o vía MCP autorizado). Se puede repetir.
-- Deshacer: manzana_salud_filosofia.down.sql
-- ============================================================================

begin;

-- ── Perímetros 2D ajustados ──────────────────────────────────────────────────
update public.faculties
   set lat = -33.4500878, lng = -70.6606072,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6607928,-33.4500268],[-70.660454,-33.4499642],[-70.660414,-33.4501412],[-70.6607623,-33.4502156],[-70.6607928,-33.4500268]]]}'::jsonb
 where id = 'filosofia';

update public.faculties
   set lat = -33.4501476, lng = -70.660227,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6607623,-33.4502156],[-70.660414,-33.4501412],[-70.660454,-33.4499642],[-70.6603375,-33.4499417],[-70.6602495,-33.4499247],[-70.660271,-33.4498317],[-70.6602843,-33.4498343],[-70.6603216,-33.4496995],[-70.6600626,-33.4496496],[-70.6600298,-33.449768],[-70.660009,-33.4497641],[-70.6598758,-33.450242],[-70.6598912,-33.4502452],[-70.6598365,-33.45046],[-70.6601146,-33.4505149],[-70.6601542,-33.4503585],[-70.6602412,-33.4503772],[-70.6603617,-33.4504031],[-70.660473,-33.450427],[-70.6605694,-33.4504477],[-70.6605828,-33.4503994],[-70.6607249,-33.450426],[-70.6607623,-33.4502156]]]}'::jsonb
 where id = 'salud';

-- ── Instituto de Filosofía / Casona de Posgrado (Av. Ejército Libertador 260) ─
insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style, sort_order)
values
  ('filosofia-casona-posgrado', 'filosofia', 'Casona de Posgrado · Filosofía', 'Casona de Posgrado', array['E260', 'Instituto de Filosofía', 'Casona Posgrados']::text[], '{"type":"Polygon","coordinates":[[[-70.6607928,-33.4500268],[-70.660454,-33.4499642],[-70.660414,-33.4501412],[-70.6607623,-33.4502156],[-70.6607928,-33.4500268]]]}'::jsonb, 1, 9.5, '#F2EFE8', 'hip', 0)
on conflict (id) do update set
  name = excluded.name, short_name = excluded.short_name, aliases = excluded.aliases,
  footprint = excluded.footprint, height_m = excluded.height_m, color = excluded.color,
  roof_style = excluded.roof_style;

insert into public.building_floors (building_id, level) values
  ('filosofia-casona-posgrado', 1), ('filosofia-casona-posgrado', 2)
on conflict do nothing;

-- ── Facultad de Salud y Odontología (FACSYO: Edificios A, B, C · E278) ───────
-- Nombres de bloques y pisos (-1 y 1..6 en Edificio A, 1..4 en B y C) alineados
-- con el mapa oficial de la facultad (@ceenf_udp / FACSYO).
update public.faculties
   set short_name = 'FACSYO'
 where id = 'salud';

-- Retira el antiguo ID `salud-pabellon-santander` (ahora Sala Federación de Estudiantes).
delete from public.buildings where id = 'salud-pabellon-santander';

insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style, sort_order)
values
  ('salud-m253-central', 'salud', 'Edificio B · Salud (M253)', 'Edificio B', array['Edificio B', 'EB', 'M253', 'M253B', 'CESIFI', 'FACSYO', 'FSO', 'Salud y Odontología', 'Casino FACSYO']::text[], '{"type":"Polygon","coordinates":[[[-70.6601367,-33.4497881],[-70.660009,-33.4497641],[-70.6598758,-33.450242],[-70.6600014,-33.4502662],[-70.6601367,-33.4497881]]]}'::jsonb, 1, 15.0, '#D4DCE0', 'flat', 0),
  ('salud-g1727-sur', 'salud', 'Edificio A · Salud (G1727)', 'Edificio A', array['Edificio A', 'EA', 'Bloque Sur', 'G1727', 'M253E', 'Decanato FACSYO', 'Sala Alpha']::text[], '{"type":"Polygon","coordinates":[[[-70.6601694,-33.4502983],[-70.6598912,-33.4502452],[-70.6598365,-33.45046],[-70.6601146,-33.4505149],[-70.6601694,-33.4502983]]]}'::jsonb, 1, 21.5, '#444A4D', 'flat', 1),
  ('salud-bloque-norte', 'salud', 'Edificio C · Salud', 'Edificio C', array['Edificio C', 'EC', 'Bloque Norte', 'M253A', 'M253C', 'Departamento de Inglés']::text[], '{"type":"Polygon","coordinates":[[[-70.6603216,-33.4496995],[-70.6600626,-33.4496496],[-70.6600298,-33.449768],[-70.6601367,-33.4497881],[-70.660132,-33.4498049],[-70.6602843,-33.4498343],[-70.6603216,-33.4496995]]]}'::jsonb, 1, 15.0, '#464C50', 'flat', 2),
  ('salud-federacion', 'salud', 'Sala Federación de Estudiantes', 'Federación', array['Sala Federación de Estudiantes', 'Federación', 'FEDEP', 'Pabellón Norte']::text[], '{"type":"Polygon","coordinates":[[[-70.660271,-33.4498317],[-70.6602152,-33.449821],[-70.6601924,-33.4499194],[-70.6602481,-33.4499307],[-70.660271,-33.4498317]]]}'::jsonb, 1, 4.2, '#E8E6E0', 'flat', 3),
  ('salud-cuerpo-gris', 'salud', 'Anexo Interior · E278B', 'Anexo E278B', array['E278B']::text[], '{"type":"Polygon","coordinates":[[[-70.660454,-33.4499642],[-70.6603375,-33.4499417],[-70.6602946,-33.4501182],[-70.660414,-33.4501412],[-70.660454,-33.4499642]]]}'::jsonb, 1, 11.5, '#C4BDB2', 'flat', 4),
  ('salud-anexo-rojo', 'salud', 'Casona Interior · E278A', 'Casona E278A', array['E278A']::text[], '{"type":"Polygon","coordinates":[[[-70.6605009,-33.450176],[-70.6603309,-33.4501439],[-70.6602982,-33.4502745],[-70.6604662,-33.4503066],[-70.6605009,-33.450176]]]}'::jsonb, 1, 8.5, '#D7CEC2', 'hip', 5),
  ('salud-acceso-e278', 'salud', 'Estudios Generales · E278', 'Acceso E278', array['E278', 'Estudios Generales', 'Cenfoto', 'CIEE']::text[], '{"type":"Polygon","coordinates":[[[-70.6607623,-33.4502156],[-70.6605419,-33.4501686],[-70.6605185,-33.4502461],[-70.6606173,-33.4502654],[-70.6605828,-33.4503994],[-70.6607249,-33.450426],[-70.6607623,-33.4502156]]]}'::jsonb, 1, 4.8, '#EFEFED', 'flat', 6)
on conflict (id) do update set
  name = excluded.name, short_name = excluded.short_name, aliases = excluded.aliases,
  footprint = excluded.footprint, height_m = excluded.height_m, color = excluded.color,
  roof_style = excluded.roof_style, sort_order = excluded.sort_order;

insert into public.building_floors (building_id, level) values
  ('salud-m253-central', -1), ('salud-m253-central', 1), ('salud-m253-central', 2), ('salud-m253-central', 3), ('salud-m253-central', 4),
  ('salud-g1727-sur', -1), ('salud-g1727-sur', 1), ('salud-g1727-sur', 2), ('salud-g1727-sur', 3), ('salud-g1727-sur', 4), ('salud-g1727-sur', 5), ('salud-g1727-sur', 6),
  ('salud-bloque-norte', -1), ('salud-bloque-norte', 1), ('salud-bloque-norte', 2), ('salud-bloque-norte', 3), ('salud-bloque-norte', 4),
  ('salud-federacion', 1),
  ('salud-cuerpo-gris', 1), ('salud-cuerpo-gris', 2), ('salud-cuerpo-gris', 3),
  ('salud-anexo-rojo', 1), ('salud-anexo-rojo', 2),
  ('salud-acceso-e278', 1)
on conflict do nothing;

delete from public.areas
 where faculty_id = 'salud' and building_id is null
   and name in ('Patio Central Salud', 'Patio Arbolado E278');

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon, sort_order) values
  ('salud', null, null, 'courtyard', null, 'Patio Central Salud', '{"type":"Polygon","coordinates":[[[-70.6603375,-33.4499417],[-70.6602495,-33.4499247],[-70.6602481,-33.4499307],[-70.6601924,-33.4499194],[-70.6602152,-33.449821],[-70.660132,-33.4498049],[-70.6600014,-33.4502662],[-70.6601694,-33.4502983],[-70.6601542,-33.4503585],[-70.6602412,-33.4503772],[-70.6602982,-33.4502745],[-70.6603309,-33.4501439],[-70.6602946,-33.4501182],[-70.6603375,-33.4499417]]]}'::jsonb, 0),
  ('salud', null, null, 'green', null, 'Patio Arbolado E278', '{"type":"Polygon","coordinates":[[[-70.6605419,-33.4501686],[-70.660414,-33.4501412],[-70.6602946,-33.4501182],[-70.6603309,-33.4501439],[-70.6605009,-33.450176],[-70.6604662,-33.4503066],[-70.6602982,-33.4502745],[-70.6602412,-33.4503772],[-70.6603617,-33.4504031],[-70.660473,-33.450427],[-70.6605694,-33.4504477],[-70.6605828,-33.4503994],[-70.6606173,-33.4502654],[-70.6605185,-33.4502461],[-70.6605419,-33.4501686]]]}'::jsonb, 1);

delete from public.outdoor_elements where faculty_id = 'salud';

insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order)
values
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6603375,-33.4499417],[-70.6602495,-33.4499247],[-70.6602481,-33.4499307],[-70.6601924,-33.4499194],[-70.6602152,-33.449821],[-70.660132,-33.4498049],[-70.6600014,-33.4502662],[-70.6601694,-33.4502983],[-70.6601542,-33.4503585],[-70.6602412,-33.4503772],[-70.6602982,-33.4502745],[-70.6603309,-33.4501439],[-70.6602946,-33.4501182],[-70.6603375,-33.4499417]]]}'::jsonb, 0, 0.04, null, '#D4D2CD', 0),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6605419,-33.4501686],[-70.660414,-33.4501412],[-70.6602946,-33.4501182],[-70.6603309,-33.4501439],[-70.6605009,-33.450176],[-70.6604662,-33.4503066],[-70.6602982,-33.4502745],[-70.6602412,-33.4503772],[-70.6603617,-33.4504031],[-70.660473,-33.450427],[-70.6605694,-33.4504477],[-70.6605828,-33.4503994],[-70.6606173,-33.4502654],[-70.6605185,-33.4502461],[-70.6605419,-33.4501686]]]}'::jsonb, 0, 0.04, null, '#CDC8BE', 1),
  ('salud', 'lawn', '{"type":"Polygon","coordinates":[[[-70.660295,-33.4501485],[-70.6601971,-33.45013],[-70.6601634,-33.450253],[-70.6602643,-33.4502714],[-70.660295,-33.4501485]]]}'::jsonb, 0, 0.08, null, null, 2),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6602153,-33.4498207],[-70.6601576,-33.4498093],[-70.6601347,-33.4499081],[-70.6601924,-33.4499194],[-70.6602153,-33.4498207]]]}'::jsonb, 3.7, 4.44, null, '#3A4047', 3),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6602123,-33.4498233],[-70.6601607,-33.4498127],[-70.6601388,-33.4499055],[-70.6601904,-33.449916],[-70.6602123,-33.4498233]]]}'::jsonb, 4.42, 4.47, null, '#5E646B', 4),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6601659,-33.449811],[-70.6601576,-33.4498093],[-70.6601557,-33.4498162],[-70.660164,-33.4498178],[-70.6601659,-33.449811]]]}'::jsonb, 0, 3.7, null, '#F2F1ED', 5),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6601429,-33.4499011],[-70.6601346,-33.4498995],[-70.6601326,-33.4499081],[-70.6601409,-33.4499098],[-70.6601429,-33.4499011]]]}'::jsonb, 0, 3.7, null, '#F2F1ED', 6),
  ('salud', 'wall', '{"type":"LineString","coordinates":[[-70.6601924,-33.4499152],[-70.6601388,-33.4499046]]}'::jsonb, 2.35, 3.05, 0.22, '#2B3037', 7),
  ('salud', 'wall', '{"type":"LineString","coordinates":[[-70.6602038,-33.4498679],[-70.6601503,-33.4498574]]}'::jsonb, 2.35, 3.05, 0.22, '#2B3037', 8),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6602972,-33.4499798],[-70.6602827,-33.4499765],[-70.6602789,-33.4499894],[-70.6602933,-33.4499927],[-70.6602972,-33.4499798]]]}'::jsonb, 0, 4.2, null, '#F2F1ED', 9),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6602808,-33.4500374],[-70.6602664,-33.4500342],[-70.6602624,-33.450047],[-70.6602769,-33.4500503],[-70.6602808,-33.4500374]]]}'::jsonb, 0, 4.2, null, '#F2F1ED', 10),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6602613,-33.4500976],[-70.6602469,-33.4500944],[-70.660243,-33.4501072],[-70.6602574,-33.4501104],[-70.6602613,-33.4500976]]]}'::jsonb, 0, 4.2, null, '#F2F1ED', 11),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6602148,-33.4499637],[-70.6602004,-33.4499604],[-70.6601965,-33.4499734],[-70.6602109,-33.4499766],[-70.6602148,-33.4499637]]]}'::jsonb, 0, 4.2, null, '#F2F1ED', 12),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6601983,-33.4500212],[-70.6601839,-33.450018],[-70.66018,-33.4500309],[-70.6601944,-33.4500342],[-70.6601983,-33.4500212]]]}'::jsonb, 0, 4.2, null, '#F2F1ED', 13),
  ('salud', 'slab', '{"type":"Polygon","coordinates":[[[-70.6601788,-33.4500814],[-70.6601644,-33.4500782],[-70.6601605,-33.4500911],[-70.660175,-33.4500944],[-70.6601788,-33.4500814]]]}'::jsonb, 0, 4.2, null, '#F2F1ED', 14),
  ('salud', 'canopy', '{"type":"Polygon","coordinates":[[[-70.6601827,-33.4501868],[-70.66002,-33.4501563],[-70.6600065,-33.4502061],[-70.6601693,-33.4502367],[-70.6601827,-33.4501868]]]}'::jsonb, 0, 11.4, null, '#353B42', 15),
  ('salud', 'wall', '{"type":"LineString","coordinates":[[-70.6601808,-33.4501885],[-70.6601682,-33.450235]]}'::jsonb, 0, 3.2, 0.35, '#F2F1ED', 16),
  ('salud', 'stairs', '{"type":"LineString","coordinates":[[-70.6601606,-33.4502111],[-70.6600514,-33.4501901]]}'::jsonb, 0.1, 3.6, 1.8, '#2B3038', 17),
  ('salud', 'stairs', '{"type":"LineString","coordinates":[[-70.6600513,-33.4501815],[-70.6601604,-33.4502024]]}'::jsonb, 3.6, 7.2, 1.8, '#2B3038', 18),
  ('salud', 'stairs', '{"type":"LineString","coordinates":[[-70.6601606,-33.4502111],[-70.6600514,-33.4501901]]}'::jsonb, 7.2, 10.8, 1.8, '#2B3038', 19),
  ('salud', 'bench', '{"type":"LineString","coordinates":[[-70.6602512,-33.4499923],[-70.6602223,-33.4499868]]}'::jsonb, 0, 0.52, 0.55, '#E8E6E0', 20),
  ('salud', 'bench', '{"type":"LineString","coordinates":[[-70.6602347,-33.45005],[-70.660206,-33.4500443]]}'::jsonb, 0, 0.52, 0.55, '#E8E6E0', 21),
  ('salud', 'bench', '{"type":"LineString","coordinates":[[-70.6602153,-33.4501102],[-70.6601865,-33.4501045]]}'::jsonb, 0, 0.52, 0.55, '#E8E6E0', 22),
  ('salud', 'tree', '{"type":"Point","coordinates":[-70.6602548,-33.4502005]}'::jsonb, 0, 9.5, 4.0, null, 23),
  ('salud', 'tree', '{"type":"Point","coordinates":[-70.6602253,-33.4502737]}'::jsonb, 0, 9.0, 3.81, null, 24),
  ('salud', 'tree', '{"type":"Point","coordinates":[-70.6605297,-33.4503598]}'::jsonb, 0, 8.0, 3.43, null, 25),
  ('salud', 'tree', '{"type":"Point","coordinates":[-70.6604371,-33.4503481]}'::jsonb, 0, 8.0, 3.34, null, 26),
  ('salud', 'tree', '{"type":"Point","coordinates":[-70.6603444,-33.4503322]}'::jsonb, 0, 8.5, 3.62, null, 27);

commit;
