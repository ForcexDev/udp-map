-- ============================================================================
-- Facultad de Psicología (Vergara 275 · Edificio Norte V249)
--
-- Son DATOS, no esquema. Medido sobre satélite Google z=20 calzada con 16 puntos (error validación ±1,3 m). Fachadas y patio contados en Street View y fotos reales de psicologia.udp.cl.
-- APLICAR A MANO en el SQL Editor. Se puede repetir. Deshacer: psicologia_v275.down.sql
-- ============================================================================

begin;

do $$
begin
  if not ((select count(*) from public.faculties where id in ('psicologia')) = 1) then
    raise exception 'Esta base no es la que se midió: no se cambia nada.';
  end if;
end $$;

update public.faculties set lat = -33.4506365, lng = -70.6622916, image = '/places/psicologia-patio.jpg', polygon = '{"type":"Polygon","coordinates":[[[-70.6626107,-33.4503794],[-70.6620593,-33.4503163],[-70.6619688,-33.4508679],[-70.662512,-33.4509801],[-70.6626107,-33.4503794]]]}'::jsonb
  where id = 'psicologia';

-- ── Decanato de Psicología · Grajales 1898 (esquina SE Vergara/Grajales) ──
insert into public.faculties (id, name, name_en, short_name, campus_id, lat, lng, image, polygon)
values (
  'decanato-psicologia',
  'Decanato y Posgrado Psicología',
  'Psychology Dean''s Office & Postgraduate',
  'DPSI',
  'ejercito',
  -33.4510399,
  -70.661671,
  '/places/psicologia-decanato.jpg',
  '{"type":"Polygon","coordinates":[[[-70.6617542,-33.4510058],[-70.6615776,-33.4509732],[-70.6615614,-33.4510674],[-70.6617685,-33.4511057],[-70.6617803,-33.4510373],[-70.6617542,-33.4510058]]]}'::jsonb
)
on conflict (id) do update set
  name = excluded.name,
  name_en = excluded.name_en,
  short_name = excluded.short_name,
  lat = excluded.lat,
  lng = excluded.lng,
  image = excluded.image,
  polygon = excluded.polygon;

insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style)
values (
  'decanato-psicologia-g1898', 'decanato-psicologia', 'Casona Decanato de Psicología', 'G1898',
  array['Grajales 1898', 'Decanato de Psicología', 'Posgrado Psicología'],
  '{"type":"Polygon","coordinates":[[[-70.6617542,-33.4510058],[-70.6615776,-33.4509732],[-70.6615614,-33.4510674],[-70.6617685,-33.4511057],[-70.6617803,-33.4510373],[-70.6617542,-33.4510058]]]}'::jsonb,
  1, 11.4, '#D8D3C9', 'mansard'
)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  aliases = excluded.aliases,
  footprint = excluded.footprint,
  height_m = excluded.height_m,
  color = excluded.color,
  roof_style = excluded.roof_style;

insert into public.building_floors (building_id, level) values
  ('decanato-psicologia-g1898', 1), ('decanato-psicologia-g1898', 2), ('decanato-psicologia-g1898', 3)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style)
values (
  'psicologia-casona-v275', 'psicologia', 'Casona Vergara 275', 'V275',
  array['Vergara 275', 'Casona Psicología', 'Edificio Principal Psicología'],
  '{"type":"Polygon","coordinates":[[[-70.6621523,-33.4504677],[-70.6620368,-33.4504544],[-70.6619688,-33.4508679],[-70.662512,-33.4509801],[-70.6625257,-33.4508967],[-70.6624142,-33.4508737],[-70.6624338,-33.4507542],[-70.6623435,-33.4507438],[-70.6623251,-33.4508553],[-70.6620962,-33.4508082],[-70.6621523,-33.4504677]]]}'::jsonb,
  1, 11.2, '#8A7064', 'mansard'
)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  aliases = excluded.aliases,
  footprint = excluded.footprint,
  height_m = excluded.height_m,
  color = excluded.color,
  roof_style = excluded.roof_style;

insert into public.building_floors (building_id, level) values
  ('psicologia-casona-v275', 1), ('psicologia-casona-v275', 2), ('psicologia-casona-v275', 3)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style)
values (
  'psicologia-edificio-norte', 'psicologia', 'Edificio Norte (V249)', 'Norte',
  array['Vergara 249', 'V249', 'Educación 2', 'Aulario Psicología', 'Pabellón Norte'],
  '{"type":"Polygon","coordinates":[[[-70.6626107,-33.4503794],[-70.6620593,-33.4503163],[-70.6620368,-33.4504544],[-70.6625879,-33.4505173],[-70.6626107,-33.4503794]]]}'::jsonb,
  1, 12.4, '#8E949A', 'flat'
)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  aliases = excluded.aliases,
  footprint = excluded.footprint,
  height_m = excluded.height_m,
  color = excluded.color,
  roof_style = excluded.roof_style;

insert into public.building_floors (building_id, level) values
  ('psicologia-edificio-norte', 1), ('psicologia-edificio-norte', 2), ('psicologia-edificio-norte', 3)
on conflict do nothing;

insert into public.buildings
  (id, faculty_id, name, short_name, aliases, footprint, default_floor, height_m, color, roof_style)
values (
  'psicologia-anexo-poniente', 'psicologia', 'Anexo Poniente', 'Anexo W',
  array['Cafetería Psicología', 'Casino Psicología'],
  '{"type":"Polygon","coordinates":[[[-70.6624675,-33.4506761],[-70.662412,-33.4506698],[-70.662399,-33.4507501],[-70.6624542,-33.4507564],[-70.6624675,-33.4506761]]]}'::jsonb,
  1, 3.8, '#8C9B8A', 'flat'
)
on conflict (id) do update set
  name = excluded.name,
  short_name = excluded.short_name,
  aliases = excluded.aliases,
  footprint = excluded.footprint,
  height_m = excluded.height_m,
  color = excluded.color,
  roof_style = excluded.roof_style;

insert into public.building_floors (building_id, level) values
  ('psicologia-anexo-poniente', 1)
on conflict do nothing;

delete from public.areas
  where faculty_id = 'psicologia' and building_id is null and name = 'Patio Central';

delete from public.areas
  where faculty_id = 'psicologia' and building_id is null and name = 'Patio Poniente';

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values
  ('psicologia', null, null, 'courtyard', null, 'Patio Central', '{"type":"Polygon","coordinates":[[[-70.6624954,-33.4505069],[-70.6621523,-33.4504677],[-70.6620962,-33.4508082],[-70.6623251,-33.4508553],[-70.6623435,-33.4507438],[-70.662399,-33.4507501],[-70.662412,-33.4506698],[-70.6624675,-33.4506761],[-70.6624954,-33.4505069]]]}'::jsonb),
  ('psicologia', null, null, 'courtyard', null, 'Patio Poniente', '{"type":"Polygon","coordinates":[[[-70.6625879,-33.4505173],[-70.6624954,-33.4505069],[-70.6624675,-33.4506761],[-70.6624542,-33.4507564],[-70.6624338,-33.4507542],[-70.6624142,-33.4508737],[-70.6625257,-33.4508967],[-70.6625879,-33.4505173]]]}'::jsonb);

delete from public.outdoor_elements where faculty_id = 'psicologia';

insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('psicologia', 'slab', '{"type":"Polygon","coordinates":[[[-70.6624954,-33.4505069],[-70.6621523,-33.4504677],[-70.6620962,-33.4508082],[-70.6623251,-33.4508553],[-70.6623435,-33.4507438],[-70.662399,-33.4507501],[-70.662412,-33.4506698],[-70.6624675,-33.4506761],[-70.6624954,-33.4505069]]]}'::jsonb, 0, 0.04, null, '#DFD0B2', 0),
  ('psicologia', 'slab', '{"type":"Polygon","coordinates":[[[-70.6625879,-33.4505173],[-70.6624954,-33.4505069],[-70.6624675,-33.4506761],[-70.6624542,-33.4507564],[-70.6624338,-33.4507542],[-70.6624142,-33.4508737],[-70.6625257,-33.4508967],[-70.6625879,-33.4505173]]]}'::jsonb, 0, 0.04, null, '#CCC5B8', 1),
  ('psicologia', 'planter', '{"type":"Polygon","coordinates":[[[-70.6624903,-33.4505295],[-70.6624062,-33.4505198],[-70.662384,-33.4506542],[-70.6624683,-33.4506639],[-70.6624903,-33.4505295]]]}'::jsonb, 0, 0.5, null, '#D5CEC0', 2),
  ('psicologia', 'planter', '{"type":"Polygon","coordinates":[[[-70.6623797,-33.4505168],[-70.6623291,-33.4505109],[-70.6623069,-33.4506455],[-70.6623574,-33.4506513],[-70.6623797,-33.4505168]]]}'::jsonb, 0, 0.5, null, '#D5CEC0', 3),
  ('psicologia', 'planter', '{"type":"Polygon","coordinates":[[[-70.6623009,-33.4505037],[-70.6621806,-33.4504898],[-70.6621584,-33.4506243],[-70.6622787,-33.4506382],[-70.6623009,-33.4505037]]]}'::jsonb, 0, 0.5, null, '#D5CEC0', 4),
  ('psicologia', 'planter', '{"type":"Polygon","coordinates":[[[-70.6623568,-33.4506695],[-70.6623328,-33.450667],[-70.6623294,-33.450687],[-70.6623538,-33.4506898],[-70.6623568,-33.4506695]]]}'::jsonb, 0, 0.45, null, '#CFC7B8', 5),
  ('psicologia', 'canopy', '{"type":"Polygon","coordinates":[[[-70.6623406,-33.4507393],[-70.662124,-33.4507147],[-70.6621089,-33.4508065],[-70.6623224,-33.4508507],[-70.6623406,-33.4507393]]]}'::jsonb, 0, 6.8, null, '#EAECE8', 6),
  ('psicologia', 'canopy', '{"type":"Polygon","coordinates":[[[-70.6625696,-33.4505997],[-70.6625142,-33.4505934],[-70.6625035,-33.4506577],[-70.662559,-33.450664],[-70.6625696,-33.4505997]]]}'::jsonb, 0, 3.2, null, '#5E4E45', 7),
  ('psicologia', 'bench', '{"type":"LineString","coordinates":[[-70.6622598,-33.4506483],[-70.6622263,-33.4506444]]}'::jsonb, 0, 0.85, 0.55, '#6E4A36', 8),
  ('psicologia', 'bench', '{"type":"LineString","coordinates":[[-70.6624472,-33.4506718],[-70.6624136,-33.4506679]]}'::jsonb, 0, 0.85, 0.55, '#6E4A36', 9),
  ('psicologia', 'lamp', '{"type":"Point","coordinates":[-70.6621689,-33.4507032]}'::jsonb, 0, 3.8, 0.28, '#353B42', 10),
  ('psicologia', 'lamp', '{"type":"Point","coordinates":[-70.6622905,-33.4507048]}'::jsonb, 0, 3.8, 0.28, '#353B42', 11),
  ('psicologia', 'lamp', '{"type":"Point","coordinates":[-70.6623463,-33.4507127]}'::jsonb, 0, 3.8, 0.28, '#353B42', 12),
  ('psicologia', 'tree', '{"type":"Point","coordinates":[-70.6622009,-33.4507801]}'::jsonb, 0, 13.5, 4.06, null, 13),
  ('psicologia', 'tree', '{"type":"Point","coordinates":[-70.6623026,-33.450725]}'::jsonb, 0, 12.2, 3.16, null, 14),
  ('psicologia', 'tree', '{"type":"Point","coordinates":[-70.6622122,-33.4505956]}'::jsonb, 0, 7.5, 3.16, null, 15),
  ('psicologia', 'tree', '{"type":"Point","coordinates":[-70.6623579,-33.4505708]}'::jsonb, 0, 6.5, 2.03, null, 16),
  ('psicologia', 'tree', '{"type":"Point","coordinates":[-70.6624675,-33.4506353]}'::jsonb, 0, 4.8, 1.81, null, 17),
  ('psicologia', 'tree', '{"type":"Point","coordinates":[-70.662466,-33.4508299]}'::jsonb, 0, 6.0, 2.26, null, 18);

commit;
