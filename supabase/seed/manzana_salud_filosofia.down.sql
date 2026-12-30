-- Revierte manzana_salud_filosofia.sql
begin;
delete from public.outdoor_elements where faculty_id in ('salud', 'filosofia');
delete from public.areas where faculty_id = 'salud' and building_id is null and name in ('Patio Central Salud', 'Patio Arbolado E278');
delete from public.buildings where id in (
  'filosofia-casona-posgrado',
  'salud-m253-central', 'salud-g1727-sur', 'salud-bloque-norte',
  'salud-federacion', 'salud-pabellon-santander', 'salud-cuerpo-gris', 'salud-anexo-rojo', 'salud-acceso-e278'
);
update public.faculties
   set lat = -33.45009, lng = -70.6606,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6604498,-33.4499617],[-70.6604041,-33.4501411],[-70.6607577,-33.4502168],[-70.6607928,-33.4500354],[-70.6604498,-33.4499617]]]}'::jsonb
 where id = 'filosofia';
update public.faculties
   set lat = -33.4502132338048, lng = -70.6603284462864,
       polygon = '{"type":"Polygon","coordinates":[[[-70.6607551,-33.4502214],[-70.6604027,-33.4501413],[-70.660448,-33.4499622],[-70.6603207,-33.4499389],[-70.6603782,-33.4497016],[-70.6600502,-33.4496288],[-70.6598111,-33.4504645],[-70.6601217,-33.4505271],[-70.6601758,-33.4503452],[-70.6605859,-33.4504281],[-70.6606156,-33.4503393],[-70.6607307,-33.4503655],[-70.6607551,-33.4502214]]]}'::jsonb
 where id = 'salud';
commit;
