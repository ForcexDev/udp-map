-- ============================================================================
-- Campus Centro — Limpieza geométrica, topológica y de metadatos
--
-- Son DATOS, no esquema (sin migración):
--   1. Manzana Salud / Filosofía / Clínica Psicológica: elimina la diagonal NW
--      de Edificio C (175,5 m² vacíos), escuadra Edificio C al eje real 77°/167°,
--      alinea el borde sur de Salud a ras del muro norte de CPS (0,00 m² solape)
--      y retira el solape de Anexo E278B sobre Filosofía (3,47 m²).
--   2. Manzana Educación / Comunicación / Medicina y Salud: escuadra el borde
--      oeste y la muesca NW de Medicina y Salud a ras de Comunicación y del
--      borde real de la terraza E233 (sin mover la cara este de Paseo Ejército
--      ni alterar `oesteMedicinaFacades.ts`) y cierra la brecha de 0,55 m entre
--      Educación y Comunicación.
--   3. Manzana Aulario 1/2 · CDC · Auditoría · DTI · Deportes: alinea vértices
--      compartidos en uniones T (0,14–0,60 m) eliminando todos los solapes de
--      perímetros/edificios (hasta 8,31 m²), sincroniza patios/pavimentos base y
--      acorta «Antejardín y Estacionamiento DTI» → «Antejardín DTI» conservando
--      el UUID del área para no soltar fotos ni pines.
--   4. Biblioteca Nicanor Parra y FCSH: limpieza mínima de metadatos (`color`
--      neutro, `short_name`, `roof_style = 'flat'`, `aliases` y nombre vigente
--      de FCSH) sin tocar IDs ni huellas (`libraryFacades.ts` y pines intactos).
--   5. FIC (`ingenieria`): suaviza los 7 colores neón de `buildings.color` a
--      tonos piedra/pizarra sobrios para `/admin/mapeo` y respaldo 3D.
--
-- Verificado sobre satélite Google z=20 (±0,5–1,0 m), validación Shapely
-- (0,00 m² solapes entre facultades, 0,00 m² edificios fuera de perímetro) y
-- comprobación `streetEdge()` sobre todos los `*Facades.ts`.
--
-- APLICAR A MANO en el SQL Editor de Supabase. Idempotente (se puede repetir).
-- Deshacer: supabase/seed/campus_centro_geometria_limpia.down.sql
-- ============================================================================

begin;

do $$
begin
  if (
    select count(*)
      from public.faculties
     where id in (
       'salud', 'filosofia', 'clinica-psicologica',
       'educacion', 'comunicacion', 'medicina-salud',
       'comercio', 'aulario', 'cdc', 'auditoria', 'dti', 'deportes',
       'biblioteca', 'ciencias-sociales', 'ingenieria'
     )
  ) <> 15 then
    raise exception 'Faltan facultades esperadas de Campus Centro: no se cambia nada.';
  end if;
end $$;

-- ── 1. Perímetros 2D escuadrados y sin solapes (3 manzanas) ───────────────
update public.faculties
   set lat = -33.4501476, lng = -70.660227,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6607623,-33.4502156],[-70.660414,-33.4501412],[-70.660454,-33.4499642],[-70.6603375,-33.4499417],[-70.6602495,-33.4499247],[-70.660271,-33.4498317],[-70.6602843,-33.4498343],[-70.6603216,-33.4496995],[-70.6600626,-33.4496496],[-70.6600298,-33.449768],[-70.660009,-33.4497641],[-70.6598758,-33.450242],[-70.6598912,-33.4502452],[-70.6598365,-33.45046],[-70.6601146,-33.4505149],[-70.6601542,-33.4503585],[-70.6602412,-33.4503772],[-70.6603617,-33.4504031],[-70.660473,-33.450427],[-70.6605694,-33.4504477],[-70.6605828,-33.4503994],[-70.6607249,-33.450426],[-70.6607623,-33.4502156]]]}'::jsonb
 where id = 'salud';

update public.faculties
   set lat = -33.4498551, lng = -70.6616981,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6619171,-33.4498194],[-70.6619032,-33.4497923],[-70.6615255,-33.4497174],[-70.661511,-33.4497884],[-70.6614908,-33.4498879],[-70.6614811,-33.4499356],[-70.6618978,-33.4499729],[-70.6619171,-33.4498194]]]}'::jsonb
 where id = 'educacion';

update public.faculties
   set lat = -33.4501355, lng = -70.6616468,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6618978,-33.4499729],[-70.6614811,-33.4499356],[-70.6614608,-33.4499338],[-70.6614497,-33.449997],[-70.6614137,-33.4502013],[-70.6614089,-33.4502288],[-70.6613853,-33.4502272],[-70.6613756,-33.4502913],[-70.6615959,-33.4503124],[-70.6616213,-33.4503148],[-70.6618397,-33.4503357],[-70.6618872,-33.450039],[-70.6618978,-33.4499729]]]}'::jsonb
 where id = 'comunicacion';

update public.faculties
   set lat = -33.4500087, lng = -70.6612349,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6613761,-33.449839],[-70.6611875,-33.449815],[-70.6610794,-33.4498012],[-70.6610595,-33.4499099],[-70.6610155,-33.4501506],[-70.6611236,-33.4501644],[-70.6614137,-33.4502013],[-70.6614608,-33.4499338],[-70.6613604,-33.4499248],[-70.6613761,-33.449839]]]}'::jsonb
 where id = 'medicina-salud';

update public.faculties
   set lat = -33.4508409, lng = -70.6603919,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6606636,-33.4507594],[-70.6601749,-33.4506534],[-70.6601577,-33.4507572],[-70.6601349,-33.4508954],[-70.6601291,-33.4509308],[-70.6606057,-33.4510237],[-70.6606636,-33.4507594]]]}'::jsonb
 where id = 'comercio';

update public.faculties
   set lat = -33.4510271, lng = -70.6601997,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6606057,-33.4510237],[-70.6601291,-33.4509308],[-70.6601349,-33.4508954],[-70.6600148,-33.4508715],[-70.6599728,-33.4508631],[-70.6599242,-33.450854],[-70.659919,-33.4508711],[-70.6598538,-33.4510872],[-70.6599331,-33.4511022],[-70.6601013,-33.4511342],[-70.6601104,-33.4510848],[-70.6605732,-33.4511689],[-70.6606057,-33.4510237]]]}'::jsonb
 where id = 'aulario';

update public.faculties
   set lat = -33.4507607, lng = -70.6600777,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6601749,-33.4506534],[-70.6600305,-33.4506221],[-70.6599944,-33.4507731],[-70.6599873,-33.4508027],[-70.6599728,-33.4508631],[-70.6600148,-33.4508715],[-70.6601349,-33.4508954],[-70.6601577,-33.4507572],[-70.6601749,-33.4506534]]]}'::jsonb
 where id = 'cdc';

update public.faculties
   set lat = -33.4507164, lng = -70.6598488,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6600305,-33.4506221],[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599873,-33.4508027],[-70.6599944,-33.4507731],[-70.6600305,-33.4506221]]]}'::jsonb
 where id = 'auditoria';

update public.faculties
   set lat = -33.4509459, lng = -70.6597559,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596239,-33.4510435],[-70.6596648,-33.4510513],[-70.6598538,-33.4510872],[-70.659919,-33.4508711],[-70.6599242,-33.450854]]]}'::jsonb
 where id = 'dti';

update public.faculties
   set lat = -33.4513042, lng = -70.6597863,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6601013,-33.4511342],[-70.6599331,-33.4511022],[-70.6598538,-33.4510872],[-70.6596648,-33.4510513],[-70.6596239,-33.4510435],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595424,-33.4514835],[-70.6599931,-33.4515726],[-70.6601013,-33.4511342]]]}'::jsonb
 where id = 'deportes';

-- ── 2. Huellas de edificios ajustadas (100 % compatibles con *Facades.ts) ──
update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6603216,-33.4496995],[-70.6600626,-33.4496496],[-70.6600298,-33.449768],[-70.6601367,-33.4497881],[-70.660132,-33.4498049],[-70.6602843,-33.4498343],[-70.6603216,-33.4496995]]]}'::jsonb
 where id = 'salud-bloque-norte';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601367,-33.4497881],[-70.660009,-33.4497641],[-70.6598758,-33.450242],[-70.6600014,-33.4502662],[-70.6601367,-33.4497881]]]}'::jsonb
 where id = 'salud-m253-central';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.660271,-33.4498317],[-70.6602152,-33.449821],[-70.6601924,-33.4499194],[-70.6602481,-33.4499307],[-70.660271,-33.4498317]]]}'::jsonb
 where id = 'salud-federacion';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.660454,-33.4499642],[-70.6603375,-33.4499417],[-70.6602946,-33.4501182],[-70.660414,-33.4501412],[-70.660454,-33.4499642]]]}'::jsonb
 where id = 'salud-cuerpo-gris';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6607623,-33.4502156],[-70.6605419,-33.4501686],[-70.6605185,-33.4502461],[-70.6606173,-33.4502654],[-70.6605828,-33.4503994],[-70.6607249,-33.450426],[-70.6607623,-33.4502156]]]}'::jsonb
 where id = 'salud-acceso-e278';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6604406,-33.4505532],[-70.6603293,-33.4505278],[-70.6603604,-33.4504081],[-70.6604717,-33.450432],[-70.6604406,-33.4505532]]]}'::jsonb
 where id = 'clinica-psicologica-g1775';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6619171,-33.4498194],[-70.6619032,-33.4497923],[-70.6615255,-33.4497174],[-70.661511,-33.4497884],[-70.6618247,-33.4498533],[-70.6618111,-33.4499175],[-70.6614908,-33.4498879],[-70.6614811,-33.4499356],[-70.6618978,-33.4499729],[-70.6619171,-33.4498194]]]}'::jsonb
 where id = 'educacion-v210';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6618872,-33.450039],[-70.6616619,-33.4500174],[-70.6616213,-33.4503148],[-70.6618397,-33.4503357],[-70.6618872,-33.450039]]]}'::jsonb
 where id = 'comunicacion-comunicacion-y-letras';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6618978,-33.4499729],[-70.6614608,-33.4499338],[-70.6614497,-33.449997],[-70.6618872,-33.450039],[-70.6618978,-33.4499729]]]}'::jsonb
 where id = 'comunicacion-ala-norte';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6616065,-33.4502422],[-70.6613853,-33.4502272],[-70.6613756,-33.4502913],[-70.6615959,-33.4503124],[-70.6616065,-33.4502422]]]}'::jsonb
 where id = 'comunicacion-ala-sur';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6611875,-33.449815],[-70.6610794,-33.4498012],[-70.6610595,-33.4499099],[-70.6611676,-33.4499237],[-70.6611875,-33.449815]]]}'::jsonb
 where id = 'medicina-salud-clinica-odontologica';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6611676,-33.4499237],[-70.6610595,-33.4499099],[-70.6610155,-33.4501506],[-70.6611236,-33.4501644],[-70.6611676,-33.4499237]]]}'::jsonb
 where id = 'medicina-salud-casona-e233';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6614608,-33.4499338],[-70.6613604,-33.4499248],[-70.6613761,-33.449839],[-70.6611875,-33.449815],[-70.6611236,-33.4501644],[-70.6614137,-33.4502013],[-70.6614608,-33.4499338]]]}'::jsonb
 where id = 'medicina-salud-edificio-e233';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601349,-33.4508954],[-70.6600148,-33.4508715],[-70.6599895,-33.4509534],[-70.6601234,-33.4509777],[-70.6601291,-33.4509308],[-70.6601349,-33.4508954]]]}'::jsonb
 where id = 'aulario-anexo-norte';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601234,-33.4509777],[-70.6599895,-33.4509534],[-70.6599721,-33.4509502],[-70.6599331,-33.4511022],[-70.6601013,-33.4511342],[-70.6601104,-33.4510848],[-70.6601234,-33.4509777]]]}'::jsonb
 where id = 'aulario-pabellon-interior';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601749,-33.4506534],[-70.6600305,-33.4506221],[-70.6599944,-33.4507731],[-70.6599873,-33.4508027],[-70.6600534,-33.450817],[-70.6600783,-33.4507416],[-70.6601577,-33.4507572],[-70.6601749,-33.4506534]]]}'::jsonb
 where id = 'cdc-grajales-1746';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6600305,-33.4506221],[-70.6598498,-33.4505833],[-70.6597854,-33.4507805],[-70.6598479,-33.4507955],[-70.6598658,-33.4507461],[-70.6599944,-33.4507731],[-70.6600305,-33.4506221]]]}'::jsonb
 where id = 'auditoria-grajales-1736';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.659919,-33.4508711],[-70.6596909,-33.4508265],[-70.6596239,-33.4510435],[-70.6598538,-33.4510872],[-70.659919,-33.4508711]]]}'::jsonb
 where id = 'dti-m333';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601013,-33.4511342],[-70.6596648,-33.4510513],[-70.6595424,-33.4514835],[-70.6599931,-33.4515726],[-70.6601013,-33.4511342]]]}'::jsonb
 where id = 'deportes-centro-deportes';

-- ── 3. Áreas exteriores y pavimentos `slab` base sincronizados ────────────
update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6603375,-33.4499417],[-70.6602495,-33.4499247],[-70.6602481,-33.4499307],[-70.6601924,-33.4499194],[-70.6602152,-33.449821],[-70.660132,-33.4498049],[-70.6600014,-33.4502662],[-70.6601694,-33.4502983],[-70.6601542,-33.4503585],[-70.6602412,-33.4503772],[-70.6602982,-33.4502745],[-70.6603309,-33.4501439],[-70.6602946,-33.4501182],[-70.6603375,-33.4499417]]]}'::jsonb
 where faculty_id = 'salud'
   and building_id is null
   and name = 'Patio Central Salud';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6603375,-33.4499417],[-70.6602495,-33.4499247],[-70.6602481,-33.4499307],[-70.6601924,-33.4499194],[-70.6602152,-33.449821],[-70.660132,-33.4498049],[-70.6600014,-33.4502662],[-70.6601694,-33.4502983],[-70.6601542,-33.4503585],[-70.6602412,-33.4503772],[-70.6602982,-33.4502745],[-70.6603309,-33.4501439],[-70.6602946,-33.4501182],[-70.6603375,-33.4499417]]]}'::jsonb
 where faculty_id = 'salud'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6605419,-33.4501686],[-70.660414,-33.4501412],[-70.6602946,-33.4501182],[-70.6603309,-33.4501439],[-70.6605009,-33.450176],[-70.6604662,-33.4503066],[-70.6602982,-33.4502745],[-70.6602412,-33.4503772],[-70.6603617,-33.4504031],[-70.660473,-33.450427],[-70.6605694,-33.4504477],[-70.6605828,-33.4503994],[-70.6606173,-33.4502654],[-70.6605185,-33.4502461],[-70.6605419,-33.4501686]]]}'::jsonb
 where faculty_id = 'salud'
   and building_id is null
   and name = 'Patio Arbolado E278';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6605419,-33.4501686],[-70.660414,-33.4501412],[-70.6602946,-33.4501182],[-70.6603309,-33.4501439],[-70.6605009,-33.450176],[-70.6604662,-33.4503066],[-70.6602982,-33.4502745],[-70.6602412,-33.4503772],[-70.6603617,-33.4504031],[-70.660473,-33.450427],[-70.6605694,-33.4504477],[-70.6605828,-33.4503994],[-70.6606173,-33.4502654],[-70.6605185,-33.4502461],[-70.6605419,-33.4501686]]]}'::jsonb
 where faculty_id = 'salud'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 1;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6618247,-33.4498533],[-70.661511,-33.4497884],[-70.6614908,-33.4498879],[-70.6618111,-33.4499175],[-70.6618247,-33.4498533]]]}'::jsonb
 where faculty_id = 'educacion'
   and building_id is null
   and name = 'Patio Educación';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6618247,-33.4498533],[-70.661511,-33.4497884],[-70.6614908,-33.4498879],[-70.6618111,-33.4499175],[-70.6618247,-33.4498533]]]}'::jsonb
 where faculty_id = 'educacion'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6616619,-33.4500174],[-70.6614497,-33.449997],[-70.6614137,-33.4502013],[-70.6614089,-33.4502288],[-70.6616065,-33.4502422],[-70.6615959,-33.4503124],[-70.6616213,-33.4503148],[-70.6616619,-33.4500174]]]}'::jsonb
 where faculty_id = 'comunicacion'
   and building_id is null
   and name = 'Patio y Casino Comunicación';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6616619,-33.4500174],[-70.6614497,-33.449997],[-70.6614137,-33.4502013],[-70.6614089,-33.4502288],[-70.6616065,-33.4502422],[-70.6615959,-33.4503124],[-70.6616213,-33.4503148],[-70.6616619,-33.4500174]]]}'::jsonb
 where faculty_id = 'comunicacion'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6600148,-33.4508715],[-70.6599728,-33.4508631],[-70.6599242,-33.450854],[-70.659919,-33.4508711],[-70.6598538,-33.4510872],[-70.6599331,-33.4511022],[-70.6599721,-33.4509502],[-70.6599895,-33.4509534],[-70.6600148,-33.4508715]]]}'::jsonb
 where faculty_id = 'aulario'
   and building_id is null
   and name = 'Patio Aulario';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6600148,-33.4508715],[-70.6599728,-33.4508631],[-70.6599242,-33.450854],[-70.659919,-33.4508711],[-70.6598538,-33.4510872],[-70.6599331,-33.4511022],[-70.6599721,-33.4509502],[-70.6599895,-33.4509534],[-70.6600148,-33.4508715]]]}'::jsonb
 where faculty_id = 'aulario'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6601577,-33.4507572],[-70.6600783,-33.4507416],[-70.6600534,-33.450817],[-70.6599873,-33.4508027],[-70.6599728,-33.4508631],[-70.6600148,-33.4508715],[-70.6601349,-33.4508954],[-70.6601577,-33.4507572]]]}'::jsonb
 where faculty_id = 'cdc'
   and building_id is null
   and name = 'Patio CDC';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6601577,-33.4507572],[-70.6600783,-33.4507416],[-70.6600534,-33.450817],[-70.6599873,-33.4508027],[-70.6599728,-33.4508631],[-70.6600148,-33.4508715],[-70.6601349,-33.4508954],[-70.6601577,-33.4507572]]]}'::jsonb
 where faculty_id = 'cdc'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599873,-33.4508027],[-70.6599944,-33.4507731],[-70.6598658,-33.4507461],[-70.6598479,-33.4507955],[-70.6597854,-33.4507805],[-70.6598498,-33.4505833]]]}'::jsonb
 where faculty_id = 'auditoria'
   and building_id is null
   and name = 'Patio y Plaza Esquina';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599873,-33.4508027],[-70.6599944,-33.4507731],[-70.6598658,-33.4507461],[-70.6598479,-33.4507955],[-70.6597854,-33.4507805],[-70.6598498,-33.4505833]]]}'::jsonb
 where faculty_id = 'auditoria'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

-- Conserva el UUID del área DTI para preservar fotos (`place_photos`) y pines.
update public.areas
   set name = 'Antejardín DTI',
       polygon = '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596239,-33.4510435],[-70.6596909,-33.4508265],[-70.659919,-33.4508711],[-70.6599242,-33.450854]]]}'::jsonb
 where faculty_id = 'dti'
   and building_id is null
   and name in ('Antejardín y Estacionamiento DTI', 'Antejardín DTI');

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596239,-33.4510435],[-70.6596909,-33.4508265],[-70.659919,-33.4508711],[-70.6599242,-33.450854]]]}'::jsonb
 where faculty_id = 'dti'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6596648,-33.4510513],[-70.6596239,-33.4510435],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595424,-33.4514835],[-70.6596648,-33.4510513]]]}'::jsonb
 where faculty_id = 'deportes'
   and building_id is null
   and name = 'Acceso y Estacionamiento Deportes';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6596648,-33.4510513],[-70.6596239,-33.4510435],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595424,-33.4514835],[-70.6596648,-33.4510513]]]}'::jsonb
 where faculty_id = 'deportes'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

-- ── 4. Biblioteca Nicanor Parra y FCSH (limpieza mínima sin tocar huellas) ─
update public.buildings
   set name = 'Biblioteca Nicanor Parra',
       short_name = 'BNP',
       aliases = array['BNP', 'V324', 'E333', 'Biblioteca Nicanor Parra']::text[],
       color = '#9E978C',
       roof_style = 'flat'
 where id = 'biblioteca-biblioteca-nicanor-parra';

update public.buildings
   set name = 'Facultad de Ciencias Sociales y Humanidades',
       short_name = 'FCSH',
       aliases = array['FCSH', 'E333', 'Ciencias Sociales e Historia']::text[],
       color = '#A6A29A',
       roof_style = 'flat'
 where id = 'ciencias-sociales-ciencias-sociales-e-historia';

-- ── 5. FIC: tonos arquitectónicos sobrios en `buildings.color` ─────────────
update public.buildings
   set color = '#A89F91'
 where id = 'ingenieria-e441-original';

update public.buildings
   set color = '#8F8A80'
 where id = 'ingenieria-v432';

update public.buildings
   set color = '#B5ADA0'
 where id = 'ingenieria-nucleo-de-astronomia-y-caea';

update public.buildings
   set color = '#6E747E'
 where id = 'ingenieria-v432-se';

update public.buildings
   set color = '#7D746A'
 where id = 'ingenieria-casino-y-kiosco';

update public.buildings
   set color = '#646E7A'
 where id = 'ingenieria-edificio';

update public.buildings
   set color = '#8A7F72'
 where id = 'ingenieria-e441';

commit;
