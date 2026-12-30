-- ============================================================================
-- Deshace manzana_aulario_grajales.sql con lo que había en la base al medir.
-- OJO: pisa lo que se haya editado después en estas 7 sedes.
-- ============================================================================

begin;

-- ── Deshacer comercio ──
delete from public.buildings where id = 'comercio-aulario-2';

-- ── Deshacer aulario ──
delete from public.outdoor_elements where faculty_id = 'aulario';

delete from public.areas
  where faculty_id = 'aulario' and building_id is null and name = 'Patio Aulario';

delete from public.buildings where id = 'aulario-anexo-norte';

delete from public.buildings where id = 'aulario-pabellon-interior';

delete from public.buildings where id = 'aulario-aulario-1';

-- ── Deshacer cdc ──
delete from public.outdoor_elements where faculty_id = 'cdc';

delete from public.areas
  where faculty_id = 'cdc' and building_id is null and name = 'Patio CDC';

delete from public.buildings where id = 'cdc-grajales-1746';

-- ── Deshacer auditoria ──
delete from public.outdoor_elements where faculty_id = 'auditoria';

delete from public.areas
  where faculty_id = 'auditoria' and building_id is null and name = 'Patio y Plaza Esquina';

delete from public.buildings where id = 'auditoria-grajales-1736';

-- ── Deshacer dti ──
delete from public.outdoor_elements where faculty_id = 'dti';

delete from public.areas
  where faculty_id = 'dti' and building_id is null and name in ('Antejardín y Estacionamiento DTI', 'Antejardín DTI');

delete from public.buildings where id = 'dti-m333';

-- ── Deshacer deportes ──
delete from public.outdoor_elements where faculty_id = 'deportes';

delete from public.areas
  where faculty_id = 'deportes' and building_id is null and name = 'Acceso y Estacionamiento Deportes';

delete from public.buildings where id = 'deportes-centro-deportes';

-- ── Deshacer clinica-psicologica ──
delete from public.buildings where id = 'clinica-psicologica-g1775';

-- ── Eliminar sedes nuevas y sus pines place ──
delete from public.pins where type = 'place' and faculty_id in ('cdc', 'auditoria', 'clinica-psicologica');
delete from public.faculties where id in ('cdc', 'auditoria', 'clinica-psicologica');

-- ── Restaurar perímetros 2D originales ──
update public.faculties set lat = -33.4508949239208, lng = -70.6606009331726, polygon = '{"type":"Polygon","coordinates":[[[-70.6606104,-33.4509786],[-70.6606413,-33.4508397],[-70.660196,-33.4507652],[-70.6601523,-33.4509041],[-70.6606097,-33.4509785]]]}'::jsonb
  where id = 'comercio';
update public.faculties set lat = -33.4510030750051, lng = -70.6603667547514, polygon = '{"type":"Polygon","coordinates":[[[-70.6606097,-33.4509824],[-70.6605834,-33.4510969],[-70.6601225,-33.4510213],[-70.6601479,-33.4509103],[-70.6606088,-33.4509831]]]}'::jsonb
  where id = 'aulario';
update public.faculties set lat = -33.4509322062588, lng = -70.6597607833481, polygon = '{"type":"Polygon","coordinates":[[[-70.6596758,-33.4507993],[-70.6597937,-33.4508217],[-70.6598018,-33.4507937],[-70.6599276,-33.4508182],[-70.6598668,-33.4510417],[-70.6600982,-33.4510858],[-70.6600844,-33.451143],[-70.6600774,-33.4511715],[-70.6600741,-33.4511858],[-70.6600722,-33.451193],[-70.6600701,-33.4512022],[-70.6596611,-33.4511249],[-70.6596787,-33.4510606],[-70.6596069,-33.4510466],[-70.6596758,-33.4507993]]]}'::jsonb
  where id = 'dti';
update public.faculties set lat = -33.4513333530393, lng = -70.6595911336277, polygon = '{"type":"Polygon","coordinates":[[[-70.6600011,-33.451545],[-70.6600705,-33.451201],[-70.6595486,-33.4511041],[-70.6594465,-33.4514434],[-70.6599981,-33.4515484],[-70.6600011,-33.451545]]]}'::jsonb
  where id = 'deportes';

commit;
