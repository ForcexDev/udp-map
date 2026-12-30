-- ============================================================================
-- Revierte `campus_centro_geometria_limpia.sql` al estado exacto de la base
-- previa a la limpieza geométrica y de metadatos.
--
-- APLICAR A MANO en el SQL Editor de Supabase si se necesita volver atrás.
-- ============================================================================

begin;

-- ── 1. Restaurar perímetros 2D originales ──────────────────────────────────
update public.faculties
   set lat = -33.4501418, lng = -70.6602275,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6607623,-33.4502156],[-70.660414,-33.4501412],[-70.660454,-33.4499642],[-70.6603375,-33.4499417],[-70.6603218,-33.4496856],[-70.6600524,-33.4496676],[-70.660009,-33.4497641],[-70.6598758,-33.450242],[-70.6598912,-33.4502452],[-70.6598365,-33.45046],[-70.6601146,-33.4505149],[-70.6601473,-33.4503903],[-70.6602329,-33.4504072],[-70.6605832,-33.4504217],[-70.6605828,-33.4503994],[-70.6607249,-33.450426],[-70.6607623,-33.4502156]]]}'::jsonb
 where id = 'salud';

update public.faculties
   set lat = -33.4498516, lng = -70.661699,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6619171,-33.4498194],[-70.6619032,-33.4497923],[-70.6615255,-33.4497174],[-70.6614829,-33.4499267],[-70.6618977,-33.4499679],[-70.6619171,-33.4498194]]]}'::jsonb
 where id = 'educacion';

update public.faculties
   set lat = -33.4501354, lng = -70.6616467,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6618978,-33.4499729],[-70.6614572,-33.4499335],[-70.6614496,-33.4499976],[-70.6614089,-33.4502288],[-70.6613853,-33.4502272],[-70.6613756,-33.4502913],[-70.6618397,-33.4503357],[-70.6618978,-33.4499729]]]}'::jsonb
 where id = 'comunicacion';

update public.faculties
   set lat = -33.4500076, lng = -70.6612277,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6613764,-33.4498375],[-70.6610794,-33.4498012],[-70.6610155,-33.4501506],[-70.6614166,-33.4501959],[-70.6614377,-33.4499741],[-70.6613688,-33.4499624],[-70.6613764,-33.4498375]]]}'::jsonb
 where id = 'medicina-salud';

update public.faculties
   set lat = -33.4508409, lng = -70.6603919,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6606636,-33.4507594],[-70.6601749,-33.4506534],[-70.6601291,-33.4509308],[-70.6606057,-33.4510237],[-70.6606636,-33.4507594]]]}'::jsonb
 where id = 'comercio';

update public.faculties
   set lat = -33.4510273, lng = -70.6601984,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6606057,-33.4510237],[-70.6601291,-33.4509308],[-70.6601398,-33.450896],[-70.6599728,-33.4508631],[-70.6599242,-33.450854],[-70.6598525,-33.4510921],[-70.6601013,-33.4511342],[-70.6601104,-33.4510848],[-70.6605732,-33.4511689],[-70.6606057,-33.4510237]]]}'::jsonb
 where id = 'aulario';

update public.faculties
   set lat = -33.4507615, lng = -70.6600788,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6601749,-33.4506534],[-70.6600305,-33.4506221],[-70.6599728,-33.4508631],[-70.6601398,-33.450896],[-70.6601749,-33.4506534]]]}'::jsonb
 where id = 'cdc';

update public.faculties
   set lat = -33.4507164, lng = -70.6598488,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6600305,-33.4506221],[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6600305,-33.4506221]]]}'::jsonb
 where id = 'auditoria';

update public.faculties
   set lat = -33.4509472, lng = -70.659756,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6598525,-33.4510921],[-70.6599242,-33.450854]]]}'::jsonb
 where id = 'dti';

update public.faculties
   set lat = -33.4513042, lng = -70.6597863,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6601013,-33.4511342],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6599931,-33.4515726],[-70.6601013,-33.4511342]]]}'::jsonb
 where id = 'deportes';

-- ── 2. Restaurar huellas de edificios originales ───────────────────────────
update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6603218,-33.4496856],[-70.6600524,-33.4496676],[-70.6600296,-33.4497689],[-70.6601367,-33.4497881],[-70.6601371,-33.4498053],[-70.6602843,-33.4498343],[-70.6603218,-33.4496856]]]}'::jsonb
 where id = 'salud-bloque-norte';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601367,-33.4497881],[-70.660009,-33.4497641],[-70.6598758,-33.450242],[-70.6600014,-33.4502661],[-70.6601367,-33.4497881]]]}'::jsonb
 where id = 'salud-m253-central';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.660271,-33.4498319],[-70.6602153,-33.4498207],[-70.6601924,-33.4499194],[-70.6602481,-33.4499307],[-70.660271,-33.4498319]]]}'::jsonb
 where id = 'salud-federacion';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.660454,-33.4499642],[-70.6603375,-33.4499417],[-70.6602907,-33.4501341],[-70.6604143,-33.4501582],[-70.660454,-33.4499642]]]}'::jsonb
 where id = 'salud-cuerpo-gris';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6607623,-33.4502156],[-70.6605418,-33.4501687],[-70.6605185,-33.4502461],[-70.6606173,-33.4502654],[-70.6605828,-33.4503994],[-70.6607249,-33.450426],[-70.6607623,-33.4502156]]]}'::jsonb
 where id = 'salud-acceso-e278';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6604406,-33.4505532],[-70.6603293,-33.4505278],[-70.6603616,-33.4504088],[-70.6604729,-33.4504327],[-70.6604406,-33.4505532]]]}'::jsonb
 where id = 'clinica-psicologica-g1775';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6619171,-33.4498194],[-70.6619032,-33.4497923],[-70.6615255,-33.4497174],[-70.66151,-33.4497883],[-70.6618247,-33.4498533],[-70.6618111,-33.4499175],[-70.6614906,-33.4498879],[-70.6614829,-33.4499267],[-70.6618977,-33.4499679],[-70.6619171,-33.4498194]]]}'::jsonb
 where id = 'educacion-v210';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6618841,-33.4500387],[-70.6616619,-33.4500174],[-70.6616214,-33.4503143],[-70.6618397,-33.4503357],[-70.6618841,-33.4500387]]]}'::jsonb
 where id = 'comunicacion-comunicacion-y-letras';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6618978,-33.4499729],[-70.6614572,-33.4499335],[-70.6614496,-33.4499976],[-70.6618841,-33.4500387],[-70.6618978,-33.4499729]]]}'::jsonb
 where id = 'comunicacion-ala-norte';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6616055,-33.4502486],[-70.6613853,-33.4502272],[-70.6613756,-33.4502913],[-70.6615959,-33.4503127],[-70.6616055,-33.4502486]]]}'::jsonb
 where id = 'comunicacion-ala-sur';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6611876,-33.4498144],[-70.6610794,-33.4498012],[-70.6610601,-33.44991],[-70.6611673,-33.4499233],[-70.6611876,-33.4498144]]]}'::jsonb
 where id = 'medicina-salud-clinica-odontologica';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6611673,-33.4499233],[-70.6610601,-33.44991],[-70.6610155,-33.4501506],[-70.6611237,-33.4501638],[-70.6611673,-33.4499233]]]}'::jsonb
 where id = 'medicina-salud-casona-e233';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6614377,-33.4499741],[-70.6613688,-33.4499624],[-70.6613764,-33.4498375],[-70.6611876,-33.4498144],[-70.6611237,-33.4501638],[-70.6614166,-33.4501959],[-70.6614377,-33.4499741]]]}'::jsonb
 where id = 'medicina-salud-edificio-e233';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601398,-33.450896],[-70.6600146,-33.450872],[-70.6599895,-33.4509533],[-70.6601183,-33.4509773],[-70.6601398,-33.450896]]]}'::jsonb
 where id = 'aulario-anexo-norte';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601183,-33.4509773],[-70.6599721,-33.4509502],[-70.6599326,-33.4511041],[-70.6601013,-33.4511342],[-70.6601183,-33.4509773]]]}'::jsonb
 where id = 'aulario-pabellon-interior';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601749,-33.4506534],[-70.6600305,-33.4506221],[-70.6599838,-33.4508021],[-70.6600534,-33.450817],[-70.6600783,-33.4507416],[-70.6601514,-33.4507565],[-70.6601749,-33.4506534]]]}'::jsonb
 where id = 'cdc-grajales-1746';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6600305,-33.4506221],[-70.6598498,-33.4505833],[-70.6597854,-33.4507805],[-70.6598479,-33.4507955],[-70.6598658,-33.4507461],[-70.6599945,-33.4507731],[-70.6600305,-33.4506221]]]}'::jsonb
 where id = 'auditoria-grajales-1736';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6599205,-33.4508714],[-70.6596909,-33.4508265],[-70.6596229,-33.4510471],[-70.6598525,-33.4510921],[-70.6599205,-33.4508714]]]}'::jsonb
 where id = 'dti-m333';

update public.buildings
   set footprint = '{"type":"Polygon","coordinates":[[[-70.6601013,-33.4511342],[-70.6596647,-33.4510517],[-70.6595426,-33.4514828],[-70.6599931,-33.4515726],[-70.6601013,-33.4511342]]]}'::jsonb
 where id = 'deportes-centro-deportes';

-- ── 3. Restaurar áreas exteriores y pavimentos `slab` originales ───────────
update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6603375,-33.4499417],[-70.6602624,-33.4499271],[-70.6602481,-33.4499307],[-70.6601924,-33.4499194],[-70.6602153,-33.4498207],[-70.6601371,-33.4498053],[-70.6601367,-33.4497881],[-70.6600014,-33.4502661],[-70.6601694,-33.4502983],[-70.6601473,-33.4503903],[-70.6602329,-33.4504072],[-70.6602982,-33.4502745],[-70.6602907,-33.4501341],[-70.6603375,-33.4499417]]]}'::jsonb
 where faculty_id = 'salud'
   and building_id is null
   and name = 'Patio Central Salud';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6603375,-33.4499417],[-70.6602624,-33.4499271],[-70.6602481,-33.4499307],[-70.6601924,-33.4499194],[-70.6602153,-33.4498207],[-70.6601371,-33.4498053],[-70.6601367,-33.4497881],[-70.6600014,-33.4502661],[-70.6601694,-33.4502983],[-70.6601473,-33.4503903],[-70.6602329,-33.4504072],[-70.6602982,-33.4502745],[-70.6602907,-33.4501341],[-70.6603375,-33.4499417]]]}'::jsonb
 where faculty_id = 'salud'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6605418,-33.4501687],[-70.6605009,-33.450176],[-70.6604662,-33.4503066],[-70.6602982,-33.4502745],[-70.6602329,-33.4504072],[-70.6605832,-33.4504217],[-70.6605828,-33.4503994],[-70.6606173,-33.4502654],[-70.6605185,-33.4502461],[-70.6605418,-33.4501687]]]}'::jsonb
 where faculty_id = 'salud'
   and building_id is null
   and name = 'Patio Arbolado E278';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6605418,-33.4501687],[-70.6605009,-33.450176],[-70.6604662,-33.4503066],[-70.6602982,-33.4502745],[-70.6602329,-33.4504072],[-70.6605832,-33.4504217],[-70.6605828,-33.4503994],[-70.6606173,-33.4502654],[-70.6605185,-33.4502461],[-70.6605418,-33.4501687]]]}'::jsonb
 where faculty_id = 'salud'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 1;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6618247,-33.4498533],[-70.66151,-33.4497883],[-70.6614906,-33.4498879],[-70.6618111,-33.4499175],[-70.6618247,-33.4498533]]]}'::jsonb
 where faculty_id = 'educacion'
   and building_id is null
   and name = 'Patio Educación';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6618247,-33.4498533],[-70.66151,-33.4497883],[-70.6614906,-33.4498879],[-70.6618111,-33.4499175],[-70.6618247,-33.4498533]]]}'::jsonb
 where faculty_id = 'educacion'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6616619,-33.4500174],[-70.6614496,-33.4499976],[-70.6614089,-33.4502288],[-70.6616055,-33.4502486],[-70.6615959,-33.4503127],[-70.6616214,-33.4503143],[-70.6616619,-33.4500174]]]}'::jsonb
 where faculty_id = 'comunicacion'
   and building_id is null
   and name = 'Patio y Casino Comunicación';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6616619,-33.4500174],[-70.6614496,-33.4499976],[-70.6614089,-33.4502288],[-70.6616055,-33.4502486],[-70.6615959,-33.4503127],[-70.6616214,-33.4503143],[-70.6616619,-33.4500174]]]}'::jsonb
 where faculty_id = 'comunicacion'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6600146,-33.450872],[-70.6599242,-33.450854],[-70.6598525,-33.4510921],[-70.6599326,-33.4511041],[-70.6599721,-33.4509502],[-70.6599895,-33.4509533],[-70.6600146,-33.450872]]]}'::jsonb
 where faculty_id = 'aulario'
   and building_id is null
   and name = 'Patio Aulario';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6600146,-33.450872],[-70.6599242,-33.450854],[-70.6598525,-33.4510921],[-70.6599326,-33.4511041],[-70.6599721,-33.4509502],[-70.6599895,-33.4509533],[-70.6600146,-33.450872]]]}'::jsonb
 where faculty_id = 'aulario'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6601514,-33.4507565],[-70.6600783,-33.4507416],[-70.6600534,-33.450817],[-70.6599838,-33.4508021],[-70.6599728,-33.4508631],[-70.6601398,-33.450896],[-70.6601514,-33.4507565]]]}'::jsonb
 where faculty_id = 'cdc'
   and building_id is null
   and name = 'Patio CDC';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6601514,-33.4507565],[-70.6600783,-33.4507416],[-70.6600534,-33.450817],[-70.6599838,-33.4508021],[-70.6599728,-33.4508631],[-70.6601398,-33.450896],[-70.6601514,-33.4507565]]]}'::jsonb
 where faculty_id = 'cdc'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599945,-33.4507731],[-70.6598658,-33.4507461],[-70.6598479,-33.4507955],[-70.6597854,-33.4507805],[-70.6598498,-33.4505833]]]}'::jsonb
 where faculty_id = 'auditoria'
   and building_id is null
   and name = 'Patio y Plaza Esquina';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6598498,-33.4505833],[-70.6597591,-33.4505799],[-70.6597136,-33.4506173],[-70.6596562,-33.450806],[-70.6599242,-33.450854],[-70.6599728,-33.4508631],[-70.6599945,-33.4507731],[-70.6598658,-33.4507461],[-70.6598479,-33.4507955],[-70.6597854,-33.4507805],[-70.6598498,-33.4505833]]]}'::jsonb
 where faculty_id = 'auditoria'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set name = 'Antejardín y Estacionamiento DTI',
       polygon = '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596229,-33.4510471],[-70.6596909,-33.4508265],[-70.6599205,-33.4508714],[-70.6599242,-33.450854]]]}'::jsonb
 where faculty_id = 'dti'
   and building_id is null
   and name in ('Antejardín y Estacionamiento DTI', 'Antejardín DTI');

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6599242,-33.450854],[-70.6596562,-33.450806],[-70.6595881,-33.4510367],[-70.6596229,-33.4510471],[-70.6596909,-33.4508265],[-70.6599205,-33.4508714],[-70.6599242,-33.450854]]]}'::jsonb
 where faculty_id = 'dti'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

update public.areas
   set polygon = '{"type":"Polygon","coordinates":[[[-70.6596647,-33.4510517],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595426,-33.4514828],[-70.6596647,-33.4510517]]]}'::jsonb
 where faculty_id = 'deportes'
   and building_id is null
   and name = 'Acceso y Estacionamiento Deportes';

update public.outdoor_elements
   set geometry = '{"type":"Polygon","coordinates":[[[-70.6596647,-33.4510517],[-70.6595881,-33.4510367],[-70.6594626,-33.4514677],[-70.6595426,-33.4514828],[-70.6596647,-33.4510517]]]}'::jsonb
 where faculty_id = 'deportes'
   and kind = 'slab'
   and base_m = 0
   and height_m <= 0.1
   and sort_order = 0;

-- ── 4. Restaurar metadatos originales de Biblioteca y FCSH ─────────────────
update public.buildings
   set name = 'Biblioteca Nicanor Parra',
       short_name = null,
       aliases = array[]::text[],
       color = null,
       roof_style = null
 where id = 'biblioteca-biblioteca-nicanor-parra';

update public.buildings
   set name = 'Ciencias Sociales e Historia',
       short_name = null,
       aliases = array[]::text[],
       color = null,
       roof_style = null
 where id = 'ciencias-sociales-ciencias-sociales-e-historia';

-- ── 5. Restaurar `buildings.color` originales de FIC ───────────────────────
update public.buildings
   set color = '#b22424'
 where id = 'ingenieria-e441-original';

update public.buildings
   set color = '#a41e1e'
 where id = 'ingenieria-v432';

update public.buildings
   set color = '#204dd5'
 where id = 'ingenieria-nucleo-de-astronomia-y-caea';

update public.buildings
   set color = '#3b26d9'
 where id = 'ingenieria-v432-se';

update public.buildings
   set color = '#3b26d9'
 where id = 'ingenieria-casino-y-kiosco';

update public.buildings
   set color = '#0a088c'
 where id = 'ingenieria-edificio';

update public.buildings
   set color = '#ffae00'
 where id = 'ingenieria-e441';

commit;
