-- ============================================================================
-- FIC, piso 1 por fuera: explanada, patio techado, jardín y sus elementos.
--
-- Son DATOS, no esquema: corrige huellas y crea zonas de una sola facultad.
-- Medido sobre imagen satelital calzada con 19 esquinas del mapa (error típico
-- 1 m). Van a ojo, desde fotos: escalera, rampa, bancas, faroles, alturas y el
-- reparto interior entre Cofradía, bicicletero e IEEE.
--
-- REQUIERE 20261229000000_outdoor_elements.
-- APLICAR A MANO. Se puede repetir. Deshacer: fic_exterior_piso1.down.sql
-- ============================================================================

begin;

do $$
begin
  if not exists (select 1 from public.areas where id = 'a44470b7-7959-4240-9ca0-eec7eea2f9f3')
     or (select count(*) from public.buildings
         where id in ('ingenieria-e441', 'ingenieria-nucleo-de-astronomia-y-caea')) <> 2 then
    raise exception 'La FIC de esta base no es la que se midió: no se cambia nada.';
  end if;
end $$;

-- El techo de Cofradía e IEEE está unos 4 m al este de donde estaba trazado.
update public.buildings set footprint = '{"type":"Polygon","coordinates":[[[-70.6611103,-33.4527402],[-70.6610543,-33.4527295],[-70.6610274,-33.4528256],[-70.6610845,-33.4528373],[-70.6611103,-33.4527402]]]}'::jsonb
  where id = 'ingenieria-e441';

-- Astronomía se pasaba 2 a 3 m hacia el este y tapaba una jardinera.
update public.buildings set footprint = '{"type":"Polygon","coordinates":[[[-70.661542,-33.4527627],[-70.661303,-33.452725],[-70.6612696,-33.4529226],[-70.6615097,-33.4529594],[-70.661542,-33.4527627]]]}'::jsonb
  where id = 'ingenieria-nucleo-de-astronomia-y-caea';

insert into public.buildings (id, faculty_id, name, short_name, footprint, default_floor, height_m, color)
values ('ingenieria-bodega', 'ingenieria', 'Bodega', 'Bodega', '{"type":"Polygon","coordinates":[[[-70.6611501,-33.452893],[-70.6610758,-33.4528795],[-70.6610478,-33.4530448],[-70.6611189,-33.4530591],[-70.6611501,-33.452893]]]}'::jsonb, 1, 4, '#94A3B8')
on conflict (id) do update set footprint = excluded.footprint;

insert into public.building_floors (building_id, level) values ('ingenieria-bodega', 1)
on conflict do nothing;

update public.buildings set roof_style = 'mansard'
  where id in ('ingenieria-e441-original', 'ingenieria-v432');
update public.buildings set roof_style = 'hip'
  where id = 'ingenieria-nucleo-de-astronomia-y-caea';

-- «Patio» era un rectángulo que incluía la bodega. Conserva su id: puede haber
-- pines que lo usen.
update public.areas set name = 'Jardín', polygon = '{"type":"Polygon","coordinates":[[[-70.6615097,-33.4529594],[-70.6613127,-33.4529293],[-70.6613127,-33.452972],[-70.6612147,-33.4529621],[-70.661138,-33.4529576],[-70.6611189,-33.4530591],[-70.6614796,-33.4531346],[-70.6615097,-33.4529594]]]}'::jsonb
  where id = 'a44470b7-7959-4240-9ca0-eec7eea2f9f3';

delete from public.areas
  where faculty_id = 'ingenieria' and building_id is null
    and name in ('Explanada', 'Patio techado', 'Pasaje sur');
delete from public.areas
  where building_id = 'ingenieria-e441' and floor = 1
    and name in ('Cofradía', 'Bicicletero', 'IEEE');

insert into public.areas (faculty_id, building_id, floor, kind, custom_kind, name, polygon) values
  ('ingenieria', null, null, 'courtyard', null, 'Explanada', '{"type":"Polygon","coordinates":[[[-70.6613482,-33.4526181],[-70.6613278,-33.4527286],[-70.661303,-33.452725],[-70.6612696,-33.4529226],[-70.6613127,-33.4529293],[-70.6613127,-33.452972],[-70.6612147,-33.4529621],[-70.661138,-33.4529576],[-70.6611501,-33.452893],[-70.6610758,-33.4528795],[-70.6610801,-33.4528606],[-70.6610845,-33.4528373],[-70.6611103,-33.4527402],[-70.6610543,-33.4527295],[-70.6610575,-33.4527178],[-70.6610317,-33.4527133],[-70.6610446,-33.4526639],[-70.6609219,-33.4526432],[-70.6609197,-33.4525336],[-70.6610758,-33.4525642],[-70.6613482,-33.4526181]]]}'::jsonb),
  ('ingenieria', null, null, 'courtyard', null, 'Patio techado', '{"type":"Polygon","coordinates":[[[-70.6609197,-33.4525336],[-70.6606893,-33.452486],[-70.6606559,-33.4526414],[-70.6609079,-33.4526908],[-70.6609219,-33.4526432],[-70.6609197,-33.4525336]]]}'::jsonb),
  ('ingenieria', null, null, 'courtyard', null, 'Pasaje sur', '{"type":"Polygon","coordinates":[[[-70.6610801,-33.4528606],[-70.6606441,-33.4527744],[-70.6606559,-33.4527304],[-70.6610328,-33.4528076],[-70.6610274,-33.4528256],[-70.6610845,-33.4528373],[-70.6610801,-33.4528606]]]}'::jsonb),
  ('ingenieria', 'ingenieria-e441', 1, 'other', 'Organización estudiantil', 'Cofradía', '{"type":"Polygon","coordinates":[[[-70.6611103,-33.4527402],[-70.6610812,-33.4527346],[-70.6610548,-33.4528312],[-70.6610845,-33.4528373],[-70.6611103,-33.4527402]]]}'::jsonb),
  ('ingenieria', 'ingenieria-e441', 1, 'corridor', null, 'Bicicletero', '{"type":"Polygon","coordinates":[[[-70.6610812,-33.4527346],[-70.6610666,-33.4527318],[-70.6610399,-33.4528281],[-70.6610548,-33.4528312],[-70.6610812,-33.4527346]]]}'::jsonb),
  ('ingenieria', 'ingenieria-e441', 1, 'other', 'Organización estudiantil', 'IEEE', '{"type":"Polygon","coordinates":[[[-70.6610666,-33.4527318],[-70.6610543,-33.4527295],[-70.6610274,-33.4528256],[-70.6610399,-33.4528281],[-70.6610666,-33.4527318]]]}'::jsonb);

delete from public.outdoor_elements where faculty_id = 'ingenieria';
insert into public.outdoor_elements
  (faculty_id, kind, geometry, base_m, height_m, size_m, color, sort_order) values
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6613482,-33.4526181],[-70.6613278,-33.4527286],[-70.661303,-33.452725],[-70.6612696,-33.4529226],[-70.6613127,-33.4529293],[-70.6613127,-33.452972],[-70.6612147,-33.4529621],[-70.661138,-33.4529576],[-70.6611501,-33.452893],[-70.6610758,-33.4528795],[-70.6610801,-33.4528606],[-70.6610845,-33.4528373],[-70.6611103,-33.4527402],[-70.6610543,-33.4527295],[-70.6610575,-33.4527178],[-70.6610317,-33.4527133],[-70.6610446,-33.4526639],[-70.6609219,-33.4526432],[-70.6609197,-33.4525336],[-70.6610758,-33.4525642],[-70.6613482,-33.4526181]]]}'::jsonb, 0, 0.04, null, '#EADCCB', 0),
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6609197,-33.4525336],[-70.6606893,-33.452486],[-70.6606559,-33.4526414],[-70.6609079,-33.4526908],[-70.6609219,-33.4526432],[-70.6609197,-33.4525336]]]}'::jsonb, 0, 0.04, null, '#E2D6CA', 1),
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6610801,-33.4528606],[-70.6606441,-33.4527744],[-70.6606559,-33.4527304],[-70.6610328,-33.4528076],[-70.6610274,-33.4528256],[-70.6610845,-33.4528373],[-70.6610801,-33.4528606]]]}'::jsonb, 0, 0.04, null, '#D6D3CD', 2),
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6615097,-33.4529594],[-70.6613127,-33.4529293],[-70.6613127,-33.452972],[-70.6612147,-33.4529621],[-70.661138,-33.4529576],[-70.6611189,-33.4530591],[-70.6614796,-33.4531346],[-70.6615097,-33.4529594]]]}'::jsonb, 0, 0.04, null, '#B7DB95', 3),
  ('ingenieria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6611803,-33.4526854],[-70.6611275,-33.4526765],[-70.6611135,-33.4527456],[-70.6611404,-33.4527528],[-70.6611447,-33.4527241],[-70.6611717,-33.4527205],[-70.6611803,-33.4526854]]]}'::jsonb, 0, 0.6, null, null, 4),
  ('ingenieria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6611674,-33.4527995],[-70.6611458,-33.4527959],[-70.6611329,-33.4528615],[-70.6611577,-33.4528642],[-70.6611674,-33.4527995]]]}'::jsonb, 0, 0.4, null, null, 5),
  ('ingenieria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6613192,-33.4527133],[-70.6612427,-33.4526989],[-70.6612373,-33.452725],[-70.6612933,-33.4527339],[-70.6612955,-33.4527214],[-70.6613213,-33.4527241],[-70.6613192,-33.4527133]]]}'::jsonb, 0, 0.6, null, null, 6),
  ('ingenieria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6612901,-33.4527474],[-70.6612266,-33.4527339],[-70.6612223,-33.4528013],[-70.6612836,-33.4528013],[-70.6612901,-33.4527474]]]}'::jsonb, 0, 0.5, null, null, 7),
  ('ingenieria', 'lawn', '{"type":"Polygon","coordinates":[[[-70.6612718,-33.4528444],[-70.6612395,-33.4528462],[-70.6612255,-33.4528651],[-70.6612653,-33.4528822],[-70.6612718,-33.4528444]]]}'::jsonb, 0, 0.08, null, null, 8),
  ('ingenieria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6610952,-33.4526531],[-70.6609316,-33.4526181],[-70.6609251,-33.4526396],[-70.6610457,-33.4526603],[-70.6610866,-33.4526792],[-70.6610952,-33.4526531]]]}'::jsonb, 0, 0.5, null, null, 9),
  ('ingenieria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6611684,-33.4526001],[-70.6612115,-33.4526091],[-70.6612072,-33.4526244],[-70.6611641,-33.4526154],[-70.6611684,-33.4526001]]]}'::jsonb, 0, 0.6, null, null, 10),
  ('ingenieria', 'planter', '{"type":"Polygon","coordinates":[[[-70.6609499,-33.4525633],[-70.6609283,-33.4525588],[-70.660923,-33.4525767],[-70.6609445,-33.4525812],[-70.6609499,-33.4525633]]]}'::jsonb, 0, 0.3, null, null, 11),
  ('ingenieria', 'lawn', '{"type":"Polygon","coordinates":[[[-70.6614914,-33.4530178],[-70.6613827,-33.4530007],[-70.6613547,-33.4530573],[-70.6613935,-33.4531058],[-70.6614764,-33.4530969],[-70.6614914,-33.4530178]]]}'::jsonb, 0, 0.08, null, null, 12),
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6612201,-33.4528067],[-70.6612282,-33.4528079],[-70.6612353,-33.4528113],[-70.6612406,-33.4528166],[-70.6612434,-33.452823],[-70.6612434,-33.4528299],[-70.6612406,-33.4528364],[-70.6612353,-33.4528416],[-70.6612282,-33.452845],[-70.6612201,-33.4528462],[-70.6612201,-33.4528067]]]}'::jsonb, 0, 0.15, null, null, 13),
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6612201,-33.4528112],[-70.6612264,-33.4528121],[-70.6612319,-33.4528148],[-70.661236,-33.4528188],[-70.6612381,-33.4528238],[-70.6612381,-33.4528291],[-70.661236,-33.4528341],[-70.6612319,-33.4528382],[-70.6612264,-33.4528408],[-70.6612201,-33.4528417],[-70.6612201,-33.4528112]]]}'::jsonb, 0, 0.3, null, null, 14),
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.6612201,-33.4528157],[-70.6612245,-33.4528163],[-70.6612284,-33.4528182],[-70.6612313,-33.4528211],[-70.6612328,-33.4528246],[-70.6612328,-33.4528283],[-70.6612313,-33.4528319],[-70.6612284,-33.4528347],[-70.6612245,-33.4528366],[-70.6612201,-33.4528373],[-70.6612201,-33.4528157]]]}'::jsonb, 0, 0.45, null, null, 15),
  ('ingenieria', 'canopy', '{"type":"Polygon","coordinates":[[[-70.6609079,-33.4525327],[-70.6606925,-33.4524887],[-70.6606624,-33.4526342],[-70.6608648,-33.4526756],[-70.6609079,-33.4525327]],[[-70.6607615,-33.452504],[-70.6607378,-33.4524995],[-70.660727,-33.4525273],[-70.6607615,-33.4525345],[-70.6607615,-33.452504]],[[-70.6607399,-33.452592],[-70.6607087,-33.4525848],[-70.6607022,-33.4526163],[-70.6607378,-33.4526235],[-70.6607399,-33.452592]],[[-70.660868,-33.4526235],[-70.6608422,-33.452619],[-70.66084,-33.4526342],[-70.660868,-33.4526414],[-70.660868,-33.4526235]]]}'::jsonb, 0, 15, null, null, 16),
  ('ingenieria', 'canopy', '{"type":"Polygon","coordinates":[[[-70.6611114,-33.4527357],[-70.6611189,-33.4527061],[-70.6610791,-33.452698],[-70.6610715,-33.4527286],[-70.6611114,-33.4527357]]]}'::jsonb, 0, 3.4, null, null, 17),
  ('ingenieria', 'slab', '{"type":"Polygon","coordinates":[[[-70.661289,-33.4528022],[-70.6612643,-33.4528022],[-70.6612621,-33.4528301],[-70.6612847,-33.452831],[-70.661289,-33.4528022]]]}'::jsonb, 4.05, 4.2, null, '#D8B98A', 18),
  ('ingenieria', 'stairs', '{"type":"LineString","coordinates":[[-70.661106,-33.4525839],[-70.6611534,-33.4525934]]}'::jsonb, 0, 3.4, 1.6, null, 19),
  ('ingenieria', 'ramp', '{"type":"LineString","coordinates":[[-70.6609897,-33.4525714],[-70.6609951,-33.4525507]]}'::jsonb, 0, 0.25, 2.2, null, 20),
  ('ingenieria', 'fence', '{"type":"LineString","coordinates":[[-70.6613127,-33.452972],[-70.661275,-33.4529684]]}'::jsonb, 0, 2, null, null, 21),
  ('ingenieria', 'fence', '{"type":"LineString","coordinates":[[-70.6612481,-33.4529657],[-70.6612147,-33.4529621]]}'::jsonb, 0, 2, null, null, 22),
  ('ingenieria', 'wall', '{"type":"LineString","coordinates":[[-70.661078,-33.4528588],[-70.6606484,-33.4527744]]}'::jsonb, 0, 2.4, 0.25, null, 23),
  ('ingenieria', 'wall', '{"type":"LineString","coordinates":[[-70.6610834,-33.4528391],[-70.661078,-33.4528777]]}'::jsonb, 0, 2.4, 0.25, null, 24),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6609854,-33.4526306]}'::jsonb, 0, 11, 3.8, null, 25),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.66105,-33.4526459]}'::jsonb, 0, 10, 3.2, null, 26),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6609445,-33.4526253]}'::jsonb, 0, 9, 2.6, null, 27),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6611211,-33.4526019]}'::jsonb, 0, 6, 1.8, null, 28),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6610392,-33.4525749]}'::jsonb, 0, 5, 1.5, null, 29),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6612567,-33.4527681]}'::jsonb, 0, 5.5, 2.6, null, 30),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6613407,-33.4530097]}'::jsonb, 0, 8, 3, null, 31),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6612729,-33.4530358]}'::jsonb, 0, 7, 2.6, null, 32),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6611932,-33.4530007]}'::jsonb, 0, 7, 2.4, null, 33),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6611835,-33.4529307]}'::jsonb, 0, 7, 2.4, null, 34),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6614591,-33.4530699]}'::jsonb, 0, 6, 2, null, 35),
  ('ingenieria', 'tree', '{"type":"Point","coordinates":[-70.6611458,-33.4528669]}'::jsonb, 0, 4, 1.3, null, 36),
  ('ingenieria', 'palm', '{"type":"Point","coordinates":[-70.6611609,-33.4527887]}'::jsonb, 0, 9, 3.3, null, 37),
  ('ingenieria', 'palm', '{"type":"Point","coordinates":[-70.661148,-33.4526962]}'::jsonb, 0, 5, 2.2, null, 38),
  ('ingenieria', 'palm', '{"type":"Point","coordinates":[-70.6612686,-33.4527142]}'::jsonb, 0, 4, 1.5, null, 39),
  ('ingenieria', 'bench', '{"type":"LineString","coordinates":[[-70.6610328,-33.4525669],[-70.6610134,-33.4525633]]}'::jsonb, 0, 0.9, 0.55, null, 40),
  ('ingenieria', 'bench', '{"type":"LineString","coordinates":[[-70.6610672,-33.452574],[-70.6610478,-33.4525705]]}'::jsonb, 0, 0.9, 0.55, null, 41),
  ('ingenieria', 'bench', '{"type":"LineString","coordinates":[[-70.6609574,-33.4525929],[-70.660938,-33.4525893]]}'::jsonb, 0, 0.9, 0.55, null, 42),
  ('ingenieria', 'lamp', '{"type":"Point","coordinates":[-70.6609542,-33.4525723]}'::jsonb, 0, 4, null, null, 43),
  ('ingenieria', 'lamp', '{"type":"Point","coordinates":[-70.6612029,-33.4529109]}'::jsonb, 0, 4, null, null, 44),
  ('ingenieria', 'bin', '{"type":"Point","coordinates":[-70.6609606,-33.4525812]}'::jsonb, 0, 1, 0.28, null, 45),
  ('ingenieria', 'bollard', '{"type":"Point","coordinates":[-70.6611566,-33.4526262]}'::jsonb, 0, 0.7, 0.18, null, 46),
  ('ingenieria', 'bollard', '{"type":"Point","coordinates":[-70.6611081,-33.4526414]}'::jsonb, 0, 0.7, 0.18, null, 47),
  ('ingenieria', 'bollard', '{"type":"Point","coordinates":[-70.66119,-33.4526765]}'::jsonb, 0, 0.7, 0.18, null, 48),
  ('ingenieria', 'fence', '{"type":"LineString","coordinates":[[-70.6615081,-33.4529621],[-70.6614801,-33.4531319]]}'::jsonb, 0, 2.4, null, '#2F343C', 49);

commit;
