-- ============================================================================
-- Manzana Aulario 1 y 2 · Grajales · DTI · Centro de Deportes + Clínica Psicológica
--
-- Son DATOS, no esquema: actualiza 4 perímetros 2D (comercio, aulario, dti,
-- deportes), agrega 3 sedes indexadas con perímetro 2D (cdc, auditoria,
-- clinica-psicologica), 9 edificios, sus plantas, áreas exteriores y elementos.
--
-- Medido sobre mosaico satelital Google Maps 20z calzado con 15 esquinas OSM
-- (semejanza, 6.18 px/m, error de validación ±1.0 m). Pisos, vanos, colores y
-- mobiliario exterior contados desde Street View (ago 2025) y fotos de terreno.
--
-- REQUIERE 20261229000000_outdoor_elements.
-- APLICAR A MANO en el SQL Editor. Se puede repetir.
-- Deshacer: manzana_aulario_grajales.down.sql
-- ============================================================================

begin;

do $$
begin
  if (select count(*) from public.faculties where id in ('comercio', 'aulario', 'dti', 'deportes')) <> 4 then
    raise exception 'Esta base no tiene las cuatro facultades base de la manzana (comercio, aulario, dti, deportes): no se cambia nada.';
  end if;
end $$;

-- ── Perímetros 2D actualizados (Aulario 2, Aulario 1, DTI, Centro de Deportes) ──
update public.faculties set lat = -33.4508409, lng = -70.6603919, polygon = '{"type":"Polygon","coordinates":[[[-70.6606636,-33.4507594],[-70.6601749,-33.4506534],[-70.6601577,-33.4507572],[-70.6601349,-33.4508954],[-70.6601291,-33.4509308],[-70.6606057,-33.4510237],[-70.6606636,-33.4507594]]]}'::jsonb
  where id = 'comercio';
update public.faculties set lat = -33.4510271, lng = -70.6601997, polygon = '{"type":"Polygon","coordinates":[[[-70.6606057,-33.4510237],[-70.6601291,-33.4509308],[-70.6601349,-33.4508954],[-70.6600148,-33.4508715],[-70.6599728,-33.4508631],[-70.6599242,-33.450854],[-70.659919,-33.4508711],[-70.6598538,-33.4510872],[-70.6599331,-33.4511022],[-70.6601013,-33.4511342],[-70.6601104,-33.4510848],[-70.6605732,-33.4511689],[-70.6606057,-33.4510237]]]}'::jsonb
  where id = 'aulario';
update public.faculties set lat = -33.4509459, lng = -70.6597559, polygon = '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596239,-33.4510435],[-70.6596648,-33.4510513],[-70.6598538,-33.4510872],[-70.659919,-33.4508711],[-70.6599242,-33.450854]]]}'::jsonb
  where id = 'dti';
update public.faculties set lat = -33.4513042, lng = -70.6597863, polygon = '{"type":"Polygon","coordinates":[[[-70.6601013,-33.4511342],[-70.6599331,-33.4511022],[-70.6598538,-33.4510872],[-70.6596648,-33.4510513],[-70.6596239,-33.4510435],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595424,-33.4514835],[-70.6599931,-33.4515726],[-70.6601013,-33.4511342]]]}'::jsonb
  where id = 'deportes';

-- ── Nuevas sedes indexadas con perímetro 2D (CDC, Auditoría FAE, Clínica Psicológica) ──
insert into public.faculties (id, name, name_en, campus_id, lat, lng, polygon, image)
values ('cdc', 'Centro de Desarrollo Cognitivo', 'Cognitive Development Center', 'ejercito', -33.4507607, -70.6600777, '{"type":"Polygon","coordinates":[[[-70.6601749,-33.4506534],[-70.6600305,-33.4506221],[-70.6599944,-33.4507731],[-70.6599873,-33.4508027],[-70.6599728,-33.4508631],[-70.6600148,-33.4508715],[-70.6601349,-33.4508954],[-70.6601577,-33.4507572],[-70.6601749,-33.4506534]]]}'::jsonb, 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=200&h=200&fit=crop&q=60')
on conflict (id) do update set
  name = excluded.name, name_en = excluded.name_en, campus_id = excluded.campus_id,
  lat = excluded.lat, lng = excluded.lng, polygon = excluded.polygon;
insert into public.faculties (id, name, name_en, campus_id, lat, lng, polygon, image)
values ('auditoria', 'Escuela de Auditoría · Sede Centro FAE', 'School of Auditing · Downtown Campus FAE', 'ejercito', -33.4507164, -70.6598488, '{"type":"Polygon","coordinates":[[[-70.6600305,-33.4506221],[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599873,-33.4508027],[-70.6599944,-33.4507731],[-70.6600305,-33.4506221]]]}'::jsonb, 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=200&h=200&fit=crop&q=60')
on conflict (id) do update set
  name = excluded.name, name_en = excluded.name_en, campus_id = excluded.campus_id,
  lat = excluded.lat, lng = excluded.lng, polygon = excluded.polygon;
insert into public.faculties (id, name, name_en, campus_id, lat, lng, polygon, image)
values ('clinica-psicologica', 'Clínica Psicológica UDP', 'UDP Psychology Clinic', 'ejercito', -33.4504778, -70.6604013, '{"type":"Polygon","coordinates":[[[-70.6604406,-33.4505532],[-70.6603293,-33.4505278],[-70.6603617,-33.4504031],[-70.660473,-33.450427],[-70.6604406,-33.4505532]]]}'::jsonb, 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=200&h=200&fit=crop&q=60')
on conflict (id) do update set
  name = excluded.name, name_en = excluded.name_en, campus_id = excluded.campus_id,
  lat = excluded.lat, lng = excluded.lng, polygon = excluded.polygon;
-- Las sedes nuevas se representan solo por su perímetro/área (sin pines ancla).
delete from public.pins
  where type = 'place' and category_id is null
    and faculty_id in ('cdc', 'auditoria', 'clinica-psicologica');

-- ── Aulario 2 UDP (Ejército 306) ──
insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('comercio-aulario-2', 'comercio', 'Aulario 2 UDP', 'E306', '{"type":"Polygon","coordinates":[[[-70.6606636,-33.4507594],[-70.6601749,-33.4506534],[-70.6601291,-33.4509308],[-70.6606057,-33.4510237],[-70.6606636,-33.4507594]]]}'::jsonb, 1, 9.5, '#2E3238', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('comercio-aulario-2', 1), ('comercio-aulario-2', 2)
on conflict do nothing;

-- ── Aulario 1 UDP (Ejército 326) y patio interior ──
insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('aulario-aulario-1', 'aulario', 'Aulario 1 UDP', 'E326', '{"type":"Polygon","coordinates":[[[-70.6606057,-33.4510237],[-70.6601291,-33.4509308],[-70.6601104,-33.4510848],[-70.6605732,-33.4511689],[-70.6606057,-33.4510237]]]}'::jsonb, 1, 16, '#2B3038', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('aulario-aulario-1', 1), ('aulario-aulario-1', 2), ('aulario-aulario-1', 3), ('aulario-aulario-1', 4)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('aulario-pabellon-interior', 'aulario', 'Pabellón Interior Aulario', 'Aulario Int.', '{"type":"Polygon","coordinates":[[[-70.6601234,-33.4509777],[-70.6599895,-33.4509534],[-70.6599721,-33.4509502],[-70.6599331,-33.4511022],[-70.6601013,-33.4511342],[-70.6601104,-33.4510848],[-70.6601234,-33.4509777]]]}'::jsonb, 1, 11, '#383E47', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('aulario-pabellon-interior', 1), ('aulario-pabellon-interior', 2), ('aulario-pabellon-interior', 3)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('aulario-anexo-norte', 'aulario', 'Anexo Norte Aulario', 'Anexo A1', '{"type":"Polygon","coordinates":[[[-70.6601349,-33.4508954],[-70.6600148,-33.4508715],[-70.6599895,-33.4509534],[-70.6601234,-33.4509777],[-70.6601291,-33.4509308],[-70.6601349,-33.4508954]]]}'::jsonb, 1, 4.5, '#7B8088', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('aulario-anexo-norte', 1)
on conflict do nothing;

delete from public.areas
  where faculty_id = 'aulario' and building_id is null and name = 'Patio Aulario';

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values
  ('aulario', null, null, 'courtyard', null, 'Patio Aulario', '{"type":"Polygon","coordinates":[[[-70.6600148,-33.4508715],[-70.6599728,-33.4508631],[-70.6599242,-33.450854],[-70.659919,-33.4508711],[-70.6598538,-33.4510872],[-70.6599331,-33.4511022],[-70.6599721,-33.4509502],[-70.6599895,-33.4509534],[-70.6600148,-33.4508715]]]}'::jsonb);

delete from public.outdoor_elements where faculty_id = 'aulario';

insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('aulario', 'slab', '{"type":"Polygon","coordinates":[[[-70.6600148,-33.4508715],[-70.6599728,-33.4508631],[-70.6599242,-33.450854],[-70.659919,-33.4508711],[-70.6598538,-33.4510872],[-70.6599331,-33.4511022],[-70.6599721,-33.4509502],[-70.6599895,-33.4509534],[-70.6600148,-33.4508715]]]}'::jsonb, 0, 0.04, null, '#DED8CE', 0),
  ('aulario', 'slab', '{"type":"Polygon","coordinates":[[[-70.6599899,-33.4509068],[-70.6599586,-33.4509007],[-70.6599514,-33.4509298],[-70.6599827,-33.4509358],[-70.6599899,-33.4509068]]]}'::jsonb, 2.4, 2.55, null, '#F3F1EC', 1),
  ('aulario', 'slab', '{"type":"Polygon","coordinates":[[[-70.6599792,-33.4509445],[-70.6599478,-33.4509385],[-70.6599406,-33.4509676],[-70.659972,-33.4509735],[-70.6599792,-33.4509445]]]}'::jsonb, 2.4, 2.55, null, '#F3F1EC', 2),
  ('aulario', 'slab', '{"type":"Polygon","coordinates":[[[-70.6599404,-33.4509879],[-70.6599091,-33.4509819],[-70.659902,-33.451011],[-70.6599332,-33.4510169],[-70.6599404,-33.4509879]]]}'::jsonb, 2.4, 2.55, null, '#F3F1EC', 3),
  ('aulario', 'slab', '{"type":"Polygon","coordinates":[[[-70.6599297,-33.4510256],[-70.6598983,-33.4510196],[-70.6598912,-33.4510487],[-70.6599224,-33.4510546],[-70.6599297,-33.4510256]]]}'::jsonb, 2.4, 2.55, null, '#F3F1EC', 4),
  ('aulario', 'slab', '{"type":"Polygon","coordinates":[[[-70.6599189,-33.4510633],[-70.6598876,-33.4510573],[-70.6598805,-33.4510864],[-70.6599117,-33.4510923],[-70.6599189,-33.4510633]]]}'::jsonb, 2.4, 2.55, null, '#F3F1EC', 5),
  ('aulario', 'tree', '{"type":"Point","coordinates":[-70.6599971,-33.4508893]}'::jsonb, 0, 5.5, 1.46, null, 6);

-- ── Centro de Desarrollo Cognitivo (Grajales 1746) ──
insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('cdc-grajales-1746', 'cdc', 'Centro de Desarrollo Cognitivo', 'G1746', '{"type":"Polygon","coordinates":[[[-70.6601749,-33.4506534],[-70.6600305,-33.4506221],[-70.6599944,-33.4507731],[-70.6599873,-33.4508027],[-70.6600534,-33.450817],[-70.6600783,-33.4507416],[-70.6601577,-33.4507572],[-70.6601749,-33.4506534]]]}'::jsonb, 1, 11, '#E6E2D9', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('cdc-grajales-1746', 1), ('cdc-grajales-1746', 2), ('cdc-grajales-1746', 3)
on conflict do nothing;

delete from public.areas
  where faculty_id = 'cdc' and building_id is null and name = 'Patio CDC';

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values
  ('cdc', null, null, 'green', null, 'Patio CDC', '{"type":"Polygon","coordinates":[[[-70.6601577,-33.4507572],[-70.6600783,-33.4507416],[-70.6600534,-33.450817],[-70.6599873,-33.4508027],[-70.6599728,-33.4508631],[-70.6600148,-33.4508715],[-70.6601349,-33.4508954],[-70.6601577,-33.4507572]]]}'::jsonb);

delete from public.outdoor_elements where faculty_id = 'cdc';

insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('cdc', 'slab', '{"type":"Polygon","coordinates":[[[-70.6601577,-33.4507572],[-70.6600783,-33.4507416],[-70.6600534,-33.450817],[-70.6599873,-33.4508027],[-70.6599728,-33.4508631],[-70.6600148,-33.4508715],[-70.6601349,-33.4508954],[-70.6601577,-33.4507572]]]}'::jsonb, 0, 0.04, null, '#D6D1C7', 0),
  ('cdc', 'lawn', '{"type":"Polygon","coordinates":[[[-70.6601443,-33.4507681],[-70.6600818,-33.4507561],[-70.6600603,-33.4508257],[-70.6599907,-33.4508123],[-70.6599815,-33.4508573],[-70.6601329,-33.4508873],[-70.6601443,-33.4507681]]]}'::jsonb, 0, 0.08, null, null, 1),
  ('cdc', 'tree', '{"type":"Point","coordinates":[-70.660109,-33.4508261]}'::jsonb, 0, 7, 2.27, null, 2),
  ('cdc', 'tree', '{"type":"Point","coordinates":[-70.6600148,-33.45084]}'::jsonb, 0, 6, 1.94, null, 3);

-- ── Escuela de Auditoría · Sede Centro FAE (Grajales 1736) ──
insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('auditoria-grajales-1736', 'auditoria', 'Escuela de Auditoría · FAE', 'G1736', '{"type":"Polygon","coordinates":[[[-70.6600305,-33.4506221],[-70.6598498,-33.4505833],[-70.6597854,-33.4507805],[-70.6598479,-33.4507955],[-70.6598658,-33.4507461],[-70.6599944,-33.4507731],[-70.6600305,-33.4506221]]]}'::jsonb, 1, 8.5, '#E8E4DC', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('auditoria-grajales-1736', 1), ('auditoria-grajales-1736', 2)
on conflict do nothing;

delete from public.areas
  where faculty_id = 'auditoria' and building_id is null and name = 'Patio y Plaza Esquina';

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values
  ('auditoria', null, null, 'courtyard', null, 'Patio y Plaza Esquina', '{"type":"Polygon","coordinates":[[[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599873,-33.4508027],[-70.6599944,-33.4507731],[-70.6598658,-33.4507461],[-70.6598479,-33.4507955],[-70.6597854,-33.4507805],[-70.6598498,-33.4505833]]]}'::jsonb);

delete from public.outdoor_elements where faculty_id = 'auditoria';

insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('auditoria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599873,-33.4508027],[-70.6599944,-33.4507731],[-70.6598658,-33.4507461],[-70.6598479,-33.4507955],[-70.6597854,-33.4507805],[-70.6598498,-33.4505833]]]}'::jsonb, 0, 0.04, null, '#DDD6CB', 0),
  ('auditoria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6598462,-33.4505861],[-70.6597626,-33.4505827],[-70.6597187,-33.4506188],[-70.659665,-33.4508002],[-70.6596806,-33.4508033],[-70.6597309,-33.4506291],[-70.6597694,-33.4505944],[-70.6598427,-33.4505977],[-70.6598462,-33.4505861]]]}'::jsonb, 0, 1.6, null, '#507842', 1),
  ('auditoria', 'fence', '{"type":"LineString","coordinates":[[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806]]}'::jsonb, 0, 2.4, null, '#3A4048', 2),
  ('auditoria', 'tree', '{"type":"Point","coordinates":[-70.6597271,-33.4506524]}'::jsonb, 0, 7.5, 2.27, null, 3),
  ('auditoria', 'tree', '{"type":"Point","coordinates":[-70.6597022,-33.4507248]}'::jsonb, 0, 7.5, 2.27, null, 4),
  ('auditoria', 'tree', '{"type":"Point","coordinates":[-70.6596843,-33.4507829]}'::jsonb, 0, 7.5, 2.27, null, 5);

-- ── Oficina DTI y Admisión (Manuel Rodríguez Sur 333) ──
insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('dti-m333', 'dti', 'Oficina DTI y Admisión', 'M333', '{"type":"Polygon","coordinates":[[[-70.659919,-33.4508711],[-70.6596909,-33.4508265],[-70.6596239,-33.4510435],[-70.6598538,-33.4510872],[-70.659919,-33.4508711]]]}'::jsonb, 1, 8.5, '#34383C', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('dti-m333', 1), ('dti-m333', 2)
on conflict do nothing;

delete from public.areas
  where faculty_id = 'dti' and building_id is null and name in ('Antejardín y Estacionamiento DTI', 'Antejardín DTI');

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values
  ('dti', null, null, 'courtyard', null, 'Antejardín DTI', '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596239,-33.4510435],[-70.6596909,-33.4508265],[-70.659919,-33.4508711],[-70.6599242,-33.450854]]]}'::jsonb);

delete from public.outdoor_elements where faculty_id = 'dti';

insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('dti', 'slab', '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596239,-33.4510435],[-70.6596909,-33.4508265],[-70.659919,-33.4508711],[-70.6599242,-33.450854]]]}'::jsonb, 0, 0.04, null, '#D4D1CC', 0),
  ('dti', 'lawn', '{"type":"Polygon","coordinates":[[[-70.6596482,-33.4509339],[-70.6596273,-33.4509294],[-70.6596021,-33.4510267],[-70.659623,-33.4510311],[-70.6596482,-33.4509339]]]}'::jsonb, 0, 0.08, null, null, 1),
  ('dti', 'planter', '{"type":"Polygon","coordinates":[[[-70.6596803,-33.4508381],[-70.6596595,-33.4508336],[-70.6596486,-33.4508758],[-70.6596695,-33.4508802],[-70.6596803,-33.4508381]]]}'::jsonb, 0, 1.2, null, '#4A723D', 2),
  ('dti', 'stairs', '{"type":"LineString","coordinates":[[-70.6596275,-33.4509047],[-70.6596589,-33.4509107]]}'::jsonb, 0, 0.65, 2.2, null, 3),
  ('dti', 'ramp', '{"type":"LineString","coordinates":[[-70.6596198,-33.4509918],[-70.6596483,-33.4509222]]}'::jsonb, 0, 0.65, 1.4, null, 4),
  ('dti', 'fence', '{"type":"LineString","coordinates":[[-70.6596562,-33.450806],[-70.6595881,-33.4510367]]}'::jsonb, 0, 2.4, null, '#4B5159', 5),
  ('dti', 'tree', '{"type":"Point","coordinates":[-70.6596733,-33.4508526]}'::jsonb, 0, 5.5, 1.62, null, 6);

-- ── Centro de Deportes UDP (Manuel Rodríguez Sur 361) ──
insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('deportes-centro-deportes', 'deportes', 'Centro de Deportes UDP', 'M361', '{"type":"Polygon","coordinates":[[[-70.6601013,-33.4511342],[-70.6596648,-33.4510513],[-70.6595424,-33.4514835],[-70.6599931,-33.4515726],[-70.6601013,-33.4511342]]]}'::jsonb, 1, 15, '#DCD8D0', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('deportes-centro-deportes', 1), ('deportes-centro-deportes', 2), ('deportes-centro-deportes', 3), ('deportes-centro-deportes', 4)
on conflict do nothing;

delete from public.areas
  where faculty_id = 'deportes' and building_id is null and name = 'Acceso y Estacionamiento Deportes';

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values
  ('deportes', null, null, 'courtyard', null, 'Acceso y Estacionamiento Deportes', '{"type":"Polygon","coordinates":[[[-70.6596648,-33.4510513],[-70.6596239,-33.4510435],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595424,-33.4514835],[-70.6596648,-33.4510513]]]}'::jsonb);

delete from public.outdoor_elements where faculty_id = 'deportes';

insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('deportes', 'slab', '{"type":"Polygon","coordinates":[[[-70.6596648,-33.4510513],[-70.6596239,-33.4510435],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595424,-33.4514835],[-70.6596648,-33.4510513]]]}'::jsonb, 0, 0.04, null, '#C4C6C8', 0),
  ('deportes', 'slab', '{"type":"Polygon","coordinates":[[[-70.6595539,-33.4513752],[-70.6595087,-33.4513662],[-70.6595015,-33.4513953],[-70.6595468,-33.4514042],[-70.6595539,-33.4513752]]]}'::jsonb, 2.7, 2.85, null, '#F0EFEA', 1),
  ('deportes', 'slab', '{"type":"Polygon","coordinates":[[[-70.6595432,-33.4514101],[-70.659498,-33.4514011],[-70.6594908,-33.4514301],[-70.659536,-33.4514391],[-70.6595432,-33.4514101]]]}'::jsonb, 2.7, 2.85, null, '#F0EFEA', 2),
  ('deportes', 'bench', '{"type":"LineString","coordinates":[[-70.6595972,-33.4512098],[-70.6595864,-33.4512475]]}'::jsonb, 0, 0.85, 0.6, '#C4623C', 3),
  ('deportes', 'bench', '{"type":"LineString","coordinates":[[-70.6595792,-33.4512736],[-70.6595684,-33.4513114]]}'::jsonb, 0, 0.85, 0.6, '#C4623C', 4),
  ('deportes', 'bench', '{"type":"LineString","coordinates":[[-70.6595578,-33.4513317],[-70.6595488,-33.4513607]]}'::jsonb, 0, 0.85, 0.6, '#C4623C', 5),
  ('deportes', 'fence', '{"type":"LineString","coordinates":[[-70.6595881,-33.4510367],[-70.6594626,-33.4514677]]}'::jsonb, 0, 2.5, null, '#4B5159', 6),
  ('deportes', 'palm', '{"type":"Point","coordinates":[-70.6594943,-33.4514301]}'::jsonb, 0, 10.5, 3.56, null, 7),
  ('deportes', 'tree', '{"type":"Point","coordinates":[-70.6596225,-33.4510936]}'::jsonb, 0, 8, 2.43, null, 8);

-- ── Clínica Psicológica UDP (Grajales 1775) ──
insert into public.buildings
  (id, faculty_id, name, short_name, footprint, default_floor, height_m, color, roof_style)
values ('clinica-psicologica-g1775', 'clinica-psicologica', 'Clínica Psicológica UDP', 'G1775', '{"type":"Polygon","coordinates":[[[-70.6604406,-33.4505532],[-70.6603293,-33.4505278],[-70.6603604,-33.4504081],[-70.6604717,-33.450432],[-70.6604406,-33.4505532]]]}'::jsonb, 1, 10.5, '#F0EFEA', 'flat')
on conflict (id) do update set footprint = excluded.footprint, height_m = excluded.height_m;

insert into public.building_floors (building_id, level) values
  ('clinica-psicologica-g1775', 1), ('clinica-psicologica-g1775', 2), ('clinica-psicologica-g1775', 3)
on conflict do nothing;

commit;
