-- ============================================================================
-- Deshace fae_huechuraba_fase2.sql con lo que había en la base al medir.
-- OJO: pisa lo que se haya editado después.
-- ============================================================================

begin;

delete from public.outdoor_elements where faculty_id = 'economia';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Corredor Verde Oeste';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Parque Norte FAE';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Antejardín Av. Santa Clara';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Jardín Oeste FAE';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Talud La Rinconada';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Patio de Encuentro';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Estacionamiento FAE';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Parque Deportivo FAE';

delete from public.areas
  where faculty_id = 'economia' and building_id is null and name = 'Plaza de Acceso FAE';

update public.buildings set footprint = '{"type":"Polygon","coordinates":[[[-70.6125799,-33.3932871],[-70.612496,-33.3933057],[-70.6125072,-33.3933381],[-70.6125911,-33.3933195],[-70.6125799,-33.3932871]]]}'::jsonb
  where id = 'economia-modulo-servicios';

commit;
