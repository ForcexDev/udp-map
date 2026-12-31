-- =============================================================================
-- Seed reversible: portadas y galerías HD por defecto de facultades, edificios
-- y áreas exteriores (archivos optimizados en `public/places/` y `public/portada-*.jpg`).
--
-- Conserva intactas las fotos subidas manualmente a Supabase Storage y reemplaza
-- los respaldos de stock (Unsplash) y cualquier carga previa de este seed.
-- Reversión: `supabase/seed/fotos_facultades_y_areas.down.sql`.
-- =============================================================================

begin;

-- ── 1. Portada de respaldo (`faculties.image`) en todas las facultades ───────
update public.faculties as f
set image = v.image
from (values
  ('arquitectura', '/places/faad-patio.jpg'),
  ('auditoria', '/places/auditoria.jpg'),
  ('aulario', '/places/aulario-1.jpg'),
  ('biblioteca', '/portada-fachada.jpg'),
  ('cdc', '/places/cdc.jpg'),
  ('ciencias-sociales', '/portada-sociales.jpg'),
  ('clinica-psicologica', '/places/clinica-psicologica-acceso.jpg'),
  ('comercio', '/places/aulario-2.jpg'),
  ('comunicacion', '/places/comunicacion-patio.jpg'),
  ('decanato-psicologia', '/places/psicologia-decanato.jpg'),
  ('deportes', '/places/deportes-fachada.jpg'),
  ('derecho', '/places/derecho-fachada.jpg'),
  ('dti', '/places/dti.jpg'),
  ('economia', '/places/fae-general.jpg'),
  ('educacion', '/places/educacion-fachada.jpg'),
  ('filosofia', '/places/filosofia.jpg'),
  ('ingenieria', '/places/fic-fachada.jpg'),
  ('medicina', '/places/medicina-e141.jpg'),
  ('medicina-salud', '/places/medicina-e233-casona.jpg'),
  ('postgrado-derecho', '/places/postgrado-derecho.jpg'),
  ('psicologia', '/places/psicologia-patio.jpg'),
  ('salud', '/places/salud-patio.jpg')
) as v(id, image)
where f.id = v.id;

-- ── 2. Limpieza idempotente de respaldos stock y filas de este seed ──────────
-- Nunca borra fotos subidas por administradores a Supabase Storage.
delete from public.place_photos
where url like '%images.unsplash.com%'
   or url like '/places/%'
   or url like '/portada-%';

-- ── 3. Galerías de facultades (`faculty_id`) ─────────────────────────────────
-- Si la facultad ya tiene fotos en Storage, las nuevas se añaden a continuación
-- de `max(sort_order) + 1` para no desplazar la portada curada en Storage.
with base_offset as (
  select faculty_id, coalesce(max(sort_order) + 1, 0) as offset_ord
  from public.place_photos
  where faculty_id is not null
  group by faculty_id
),
seed_faculties(faculty_id, url, width, height, rel_order) as (
  values
    ('arquitectura', '/places/faad-patio.jpg', 1200, 796, 0),
    ('arquitectura', '/places/faad-fachada.jpg', 1200, 800, 1),
    ('arquitectura', '/places/faad-terraza.jpg', 1200, 800, 2),
    ('arquitectura', '/places/faad-taller.jpg', 1200, 800, 3),
    ('auditoria', '/places/auditoria.jpg', 1200, 800, 0),
    ('aulario', '/places/aulario-1.jpg', 1200, 798, 0),
    ('aulario', '/places/aulario-1-lounge.jpg', 1200, 800, 1),
    ('aulario', '/places/aulario-1-atrio.jpg', 1200, 800, 2),
    ('aulario', '/places/aulario-1-terraza.jpg', 1024, 684, 3),
    ('biblioteca', '/places/biblioteca-auditorio.jpg', 1200, 804, 0),
    ('cdc', '/places/cdc.jpg', 932, 517, 0),
    ('ciencias-sociales', '/places/sociales-terraza.jpg', 1200, 804, 0),
    ('ciencias-sociales', '/places/sociales-auditorio.jpg', 1200, 804, 1),
    ('clinica-psicologica', '/places/clinica-psicologica-acceso.jpg', 1200, 800, 0),
    ('clinica-psicologica', '/places/clinica-psicologica-patio.jpg', 1200, 800, 1),
    ('comercio', '/places/aulario-2.jpg', 706, 447, 0),
    ('comercio', '/places/aulario-2-sala.jpg', 1200, 816, 1),
    ('comunicacion', '/places/comunicacion-patio.jpg', 1200, 800, 0),
    ('comunicacion', '/places/comunicacion-acceso.jpg', 1200, 800, 1),
    ('comunicacion', '/places/comunicacion-tv.jpg', 1200, 800, 2),
    ('decanato-psicologia', '/places/psicologia-decanato.jpg', 1200, 772, 0),
    ('deportes', '/places/deportes-fachada.jpg', 921, 511, 0),
    ('deportes', '/places/deportes-gimnasio.jpg', 1200, 816, 1),
    ('deportes', '/places/deportes-ejercicios.jpg', 1200, 804, 2),
    ('deportes', '/places/deportes-pesas.jpg', 1152, 864, 3),
    ('derecho', '/places/derecho-fachada.jpg', 1200, 771, 0),
    ('derecho', '/places/derecho-columnata.jpg', 1200, 781, 1),
    ('derecho', '/places/derecho-atrio.jpg', 1200, 736, 2),
    ('derecho', '/places/derecho-biblioteca.jpg', 1200, 804, 3),
    ('dti', '/places/dti.jpg', 798, 369, 0),
    ('economia', '/places/fae-general.jpg', 1200, 490, 0),
    ('economia', '/places/fae-plaza-acceso.jpg', 1024, 683, 1),
    ('economia', '/places/fae-barra.jpg', 1200, 800, 2),
    ('economia', '/places/fae-cubo.jpg', 1200, 920, 3),
    ('economia', '/places/fae-patio-encuentro.jpg', 1024, 684, 4),
    ('economia', '/places/fae-deportivo.jpg', 1200, 675, 5),
    ('educacion', '/places/educacion-fachada.jpg', 1200, 797, 0),
    ('educacion', '/places/educacion-patio.jpg', 1200, 800, 1),
    ('educacion', '/places/educacion-acceso.jpg', 1200, 800, 2),
    ('educacion', '/places/educacion-puente.jpg', 1200, 771, 3),
    ('filosofia', '/places/filosofia.jpg', 1200, 807, 0),
    ('ingenieria', '/places/fic-fachada.jpg', 1200, 800, 0),
    ('ingenieria', '/portada-patio.jpg', 1200, 800, 1),
    ('medicina', '/places/medicina-e141.jpg', 1200, 691, 0),
    ('medicina-salud', '/places/medicina-e233-casona.jpg', 1200, 800, 0),
    ('medicina-salud', '/places/medicina-e233-arco.jpg', 1200, 797, 1),
    ('medicina-salud', '/places/medicina-e233-atrio.jpg', 1200, 800, 2),
    ('medicina-salud', '/places/medicina-e233-terraza6.jpg', 1200, 816, 3),
    ('medicina-salud', '/places/clinica-odontologica.jpg', 1200, 800, 4),
    ('medicina-salud', '/places/medicina-e233-patio-agua.jpg', 1200, 800, 5),
    ('postgrado-derecho', '/places/postgrado-derecho.jpg', 1200, 800, 0),
    ('postgrado-derecho', '/places/postgrado-derecho-atrio.jpg', 1200, 800, 1),
    ('psicologia', '/places/psicologia-decanato.jpg', 1200, 772, 0),
    ('psicologia', '/places/psicologia-patio.jpg', 1200, 771, 1),
    ('psicologia', '/places/psicologia-patio-pergola.jpg', 1200, 804, 2),
    ('psicologia', '/places/psicologia-aerea.jpg', 1200, 900, 3),
    ('salud', '/places/salud-patio.jpg', 1200, 800, 0),
    ('salud', '/places/salud-patio-norte.jpg', 1200, 800, 1),
    ('salud', '/places/salud-edificio-a.jpg', 1200, 734, 2),
    ('salud', '/places/salud-hall.jpg', 1200, 804, 3),
    ('salud', '/places/salud-patio-columnas.jpg', 1200, 800, 4)
)
insert into public.place_photos (faculty_id, url, width, height, sort_order)
select s.faculty_id, s.url, s.width, s.height, coalesce(b.offset_ord, 0) + s.rel_order
from seed_faculties s
join public.faculties f on f.id = s.faculty_id
left join base_offset b on b.faculty_id = s.faculty_id;

-- ── 4. Galerías de edificios mapeados (`building_id`) ────────────────────────
with base_offset as (
  select building_id, coalesce(max(sort_order) + 1, 0) as offset_ord
  from public.place_photos
  where building_id is not null
  group by building_id
),
seed_buildings(building_id, url, width, height, rel_order) as (
  values
    ('auditoria-grajales-1736', '/places/auditoria.jpg', 1200, 800, 0),
    ('aulario-aulario-1', '/places/aulario-1.jpg', 1200, 798, 0),
    ('aulario-aulario-1', '/places/aulario-1-lounge.jpg', 1200, 800, 1),
    ('aulario-aulario-1', '/places/aulario-1-atrio.jpg', 1200, 800, 2),
    ('biblioteca-biblioteca-nicanor-parra', '/portada-fachada.jpg', 1200, 960, 0),
    ('biblioteca-biblioteca-nicanor-parra', '/portada-biblioteca.jpg', 1200, 800, 1),
    ('biblioteca-biblioteca-nicanor-parra', '/places/biblioteca-auditorio.jpg', 1200, 804, 2),
    ('cdc-grajales-1746', '/places/cdc.jpg', 932, 517, 0),
    ('ciencias-sociales-ciencias-sociales-e-historia', '/portada-sociales.jpg', 1200, 798, 0),
    ('ciencias-sociales-ciencias-sociales-e-historia', '/places/sociales-terraza.jpg', 1200, 804, 1),
    ('ciencias-sociales-ciencias-sociales-e-historia', '/places/sociales-auditorio.jpg', 1200, 804, 2),
    ('clinica-psicologica-g1775', '/places/clinica-psicologica-acceso.jpg', 1200, 800, 0),
    ('clinica-psicologica-g1775', '/places/clinica-psicologica-patio.jpg', 1200, 800, 1),
    ('comercio-aulario-2', '/places/aulario-2.jpg', 706, 447, 0),
    ('comercio-aulario-2', '/places/aulario-2-sala.jpg', 1200, 816, 1),
    ('comunicacion-comunicacion-y-letras', '/places/comunicacion-acceso.jpg', 1200, 800, 0),
    ('comunicacion-comunicacion-y-letras', '/places/comunicacion-patio.jpg', 1200, 800, 1),
    ('comunicacion-comunicacion-y-letras', '/places/comunicacion-tv.jpg', 1200, 800, 2),
    ('decanato-psicologia-g1898', '/places/psicologia-decanato.jpg', 1200, 772, 0),
    ('deportes-centro-deportes', '/places/deportes-fachada.jpg', 921, 511, 0),
    ('deportes-centro-deportes', '/places/deportes-gimnasio.jpg', 1200, 816, 1),
    ('deportes-centro-deportes', '/places/deportes-ejercicios.jpg', 1200, 804, 2),
    ('deportes-centro-deportes', '/places/deportes-pesas.jpg', 1152, 864, 3),
    ('dti-m333', '/places/dti.jpg', 798, 369, 0),
    ('economia-barra', '/places/fae-barra.jpg', 1200, 800, 0),
    ('economia-barra', '/places/fae-plaza-acceso.jpg', 1024, 683, 1),
    ('economia-cubo', '/places/fae-cubo.jpg', 1200, 920, 0),
    ('economia-cubo', '/places/fae-cubo-atrio.jpg', 1200, 800, 1),
    ('economia-zocalo', '/places/fae-zocalo-escalera.jpg', 1024, 684, 0),
    ('economia-zocalo', '/places/fae-auditorio.jpg', 1200, 816, 1),
    ('economia-zocalo', '/places/fae-patio-encuentro.jpg', 1024, 684, 2),
    ('educacion-v210', '/places/educacion-fachada.jpg', 1200, 797, 0),
    ('educacion-v210', '/places/educacion-acceso.jpg', 1200, 800, 1),
    ('educacion-v210', '/places/educacion-puente.jpg', 1200, 771, 2),
    ('filosofia-casona-posgrado', '/places/filosofia.jpg', 1200, 807, 0),
    ('ingenieria-e441-original', '/places/fic-fachada.jpg', 1200, 800, 0),
    ('medicina-e141', '/places/medicina-e141.jpg', 1200, 691, 0),
    ('medicina-salud-casona-e233', '/places/medicina-e233-casona.jpg', 1200, 800, 0),
    ('medicina-salud-casona-e233', '/places/medicina-e233-acceso.jpg', 1200, 800, 1),
    ('medicina-salud-clinica-odontologica', '/places/clinica-odontologica.jpg', 1200, 800, 0),
    ('medicina-salud-clinica-odontologica', '/places/clinica-odontologica-interior.jpg', 1200, 800, 1),
    ('medicina-salud-edificio-e233', '/places/medicina-e233-atrio.jpg', 1200, 800, 0),
    ('medicina-salud-edificio-e233', '/places/medicina-e233-terraza6.jpg', 1200, 816, 1),
    ('medicina-salud-edificio-e233', '/places/medicina-e233-escaleras.jpg', 1200, 800, 2),
    ('medicina-salud-edificio-e233', '/places/medicina-e233-arco.jpg', 1200, 797, 3),
    ('medicina-salud-edificio-e233', '/places/medicina-e233-patio-agua.jpg', 1200, 800, 4),
    ('psicologia-casona-v275', '/places/psicologia-patio-pergola.jpg', 1200, 804, 0),
    ('psicologia-casona-v275', '/places/psicologia-aerea.jpg', 1200, 900, 1),
    ('psicologia-edificio-norte', '/places/psicologia-patio.jpg', 1200, 771, 0),
    ('psicologia-edificio-norte', '/places/psicologia-aerea.jpg', 1200, 900, 1),
    ('salud-acceso-e278', '/places/salud-hall.jpg', 1200, 804, 0),
    ('salud-bloque-norte', '/places/salud-patio-norte.jpg', 1200, 800, 0),
    ('salud-bloque-norte', '/places/salud-patio-columnas.jpg', 1200, 800, 1),
    ('salud-federacion', '/places/salud-patio-columnas.jpg', 1200, 800, 0),
    ('salud-g1727-sur', '/places/salud-edificio-a.jpg', 1200, 734, 0),
    ('salud-g1727-sur', '/places/salud-patio.jpg', 1200, 800, 1),
    ('salud-m253-central', '/places/salud-patio.jpg', 1200, 800, 0),
    ('salud-m253-central', '/places/salud-patio-norte.jpg', 1200, 800, 1)
)
insert into public.place_photos (building_id, url, width, height, sort_order)
select s.building_id, s.url, s.width, s.height, coalesce(b.offset_ord, 0) + s.rel_order
from seed_buildings s
join public.buildings bd on bd.id = s.building_id
left join base_offset b on b.building_id = s.building_id;

-- ── 5. Galerías de áreas exteriores (`area_id`) ──────────────────────────────
-- Se enlaza por `(faculty_id, name)` con `building_id is null` para que el seed
-- siga funcionando aunque una reimportación regenere el UUID del área.
with base_offset as (
  select area_id, coalesce(max(sort_order) + 1, 0) as offset_ord
  from public.place_photos
  where area_id is not null
  group by area_id
),
seed_areas(faculty_id, area_name, url, width, height, rel_order) as (
  values
    ('aulario', 'Patio Aulario', '/places/aulario-1-terraza.jpg', 1024, 684, 0),
    ('comunicacion', 'Patio y Casino Comunicación', '/places/comunicacion-patio.jpg', 1200, 800, 0),
    ('deportes', 'Acceso y Estacionamiento Deportes', '/places/deportes-fachada.jpg', 921, 511, 0),
    ('dti', 'Antejardín DTI', '/places/dti.jpg', 798, 369, 0),
    ('economia', 'Patio de Encuentro', '/places/fae-patio-encuentro.jpg', 1024, 684, 0),
    ('economia', 'Patio de Encuentro', '/places/fae-zocalo-escalera.jpg', 1024, 684, 1),
    ('economia', 'Plaza de Acceso FAE', '/places/fae-plaza-acceso.jpg', 1024, 683, 0),
    ('economia', 'Plaza de Acceso FAE', '/places/fae-general.jpg', 1200, 490, 1),
    ('economia', 'Parque Deportivo FAE', '/places/fae-deportivo.jpg', 1200, 675, 0),
    ('economia', 'Parque Norte FAE', '/places/fae-parque-norte.jpg', 1200, 792, 0),
    ('economia', 'Jardín Oeste FAE', '/places/fae-parque-norte.jpg', 1200, 792, 0),
    ('economia', 'Estacionamiento FAE', '/places/fae-aerea.jpg', 1200, 792, 0),
    ('economia', 'Antejardín Av. Santa Clara', '/places/fae-general.jpg', 1200, 490, 0),
    ('educacion', 'Patio Educación', '/places/educacion-patio.jpg', 1200, 800, 0),
    ('educacion', 'Patio Educación', '/places/educacion-patio-corredor.jpg', 1200, 816, 1),
    ('ingenieria', 'Explanada', '/portada-patio.jpg', 1200, 800, 0),
    ('ingenieria', 'Patio techado', '/places/fic-patio-techado.jpg', 1200, 816, 0),
    ('ingenieria', 'Patio techado', '/portada-galeria.jpg', 900, 1200, 1),
    ('ingenieria', 'Jardín', '/places/fic-jardin.jpg', 1200, 816, 0),
    ('psicologia', 'Patio Central', '/places/psicologia-patio.jpg', 1200, 771, 0),
    ('psicologia', 'Patio Central', '/places/psicologia-patio-pergola.jpg', 1200, 804, 1),
    ('salud', 'Patio Central Salud', '/places/salud-patio.jpg', 1200, 800, 0),
    ('salud', 'Patio Central Salud', '/places/salud-patio-norte.jpg', 1200, 800, 1),
    ('salud', 'Patio Central Salud', '/places/salud-patio-columnas.jpg', 1200, 800, 2)
)
insert into public.place_photos (area_id, url, width, height, sort_order)
select a.id, s.url, s.width, s.height, coalesce(b.offset_ord, 0) + s.rel_order
from seed_areas s
join public.areas a
  on a.faculty_id = s.faculty_id
 and a.name = s.area_name
 and a.building_id is null
left join base_offset b on b.area_id = a.id;

commit;
