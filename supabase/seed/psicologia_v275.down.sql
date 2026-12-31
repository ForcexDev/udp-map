-- ============================================================================
-- Deshace psicologia_v275.sql con lo que había en la base al medir.
-- OJO: pisa lo que se haya editado después.
-- ============================================================================

begin;

delete from public.place_photos
  where faculty_id = 'decanato-psicologia' or building_id = 'decanato-psicologia-g1898';
delete from public.buildings where id = 'decanato-psicologia-g1898';
delete from public.faculties where id = 'decanato-psicologia';

delete from public.outdoor_elements where faculty_id = 'psicologia';

delete from public.areas
  where faculty_id = 'psicologia' and building_id is null and name = 'Patio Poniente';

delete from public.areas
  where faculty_id = 'psicologia' and building_id is null and name = 'Patio Central';

delete from public.buildings where id = 'psicologia-anexo-poniente';

delete from public.buildings where id = 'psicologia-edificio-norte';

delete from public.buildings where id = 'psicologia-casona-v275';

update public.faculties set lat = -33.45066, lng = -70.66232, polygon = '{"type":"Polygon","coordinates":[[[-70.6625259,-33.4509769],[-70.6619878,-33.4508662],[-70.6620683,-33.4503521],[-70.6626388,-33.4504068],[-70.6625258,-33.4509769]]]}'::jsonb
  where id = 'psicologia';

commit;
