-- Revierte manzana_edu_com_medicina.sql
begin;
delete from public.outdoor_elements where faculty_id in ('educacion', 'comunicacion', 'medicina-salud', 'medicina');
delete from public.areas where faculty_id in ('educacion', 'comunicacion', 'medicina-salud') and building_id is null;
delete from public.buildings where id in (
  'educacion-v210',
  'comunicacion-ala-norte', 'comunicacion-ala-sur',
  'medicina-salud-clinica-odontologica', 'medicina-salud-casona-e233', 'medicina-salud-edificio-e233',
  'medicina-e141'
);
update public.buildings
   set name = 'Comunicación y Letras', short_name = null,
       aliases = '{}'::text[],
       footprint = '{"type":"Polygon","coordinates":[[[-70.6618979,-33.4500208],[-70.6618377,-33.4503372],[-70.6617932,-33.4503328],[-70.6616583,-33.4503195],[-70.661344,-33.4502884],[-70.6612149,-33.4502757],[-70.6612297,-33.4501733],[-70.6614232,-33.4501955],[-70.6614478,-33.4499814],[-70.6618591,-33.450018],[-70.6618979,-33.4500208]]]}'::jsonb,
       height_m = null,
       color = null,
       roof_style = null
 where id = 'comunicacion-comunicacion-y-letras';
insert into public.building_floors (building_id, level) values
  ('comunicacion-comunicacion-y-letras', 6), ('comunicacion-comunicacion-y-letras', 7)
on conflict do nothing;
delete from public.faculties where id = 'medicina-salud';
update public.faculties set lat = -33.44991, lng = -70.66186, polygon = '{"type":"Polygon","coordinates":[[[-70.661917,-33.4497927],[-70.6618967,-33.4499705],[-70.6614767,-33.4499313],[-70.6615101,-33.4497151],[-70.661917,-33.4497927]]]}'::jsonb where id = 'educacion';
update public.faculties set lat = -33.4501, lng = -70.66166, polygon = '{"type":"Polygon","coordinates":[[[-70.6618979,-33.4500208],[-70.6618377,-33.4503372],[-70.6617932,-33.4503328],[-70.6616583,-33.4503195],[-70.661344,-33.4502884],[-70.6612149,-33.4502757],[-70.6612297,-33.4501733],[-70.6614232,-33.4501955],[-70.6614478,-33.4499814],[-70.6618591,-33.450018],[-70.6618979,-33.4500208]]]}'::jsonb where id = 'comunicacion';
update public.faculties set lat = -33.44864, lng = -70.66134, polygon = '{"type":"Polygon","coordinates":[[[-70.6615492,-33.4486101],[-70.6615162,-33.448796],[-70.6612569,-33.4487625],[-70.6612899,-33.4485745],[-70.6615492,-33.4486101]]]}'::jsonb where id = 'medicina';
commit;
