-- ============================================================================
-- Correcciones de catálogo oficial UDP en `faculties` y sus pines ancla.
--
-- Se conservan los IDs existentes (`comercio`, `aulario`, `ciencias-sociales`,
-- `economia`, `filosofia`) porque están referenciados por pines, edificios,
-- áreas, nodos de navegación, perfiles, hilos de foro y preferencias.
--
-- Cambios:
--   1) `comercio` (Av. Ejército Libertador 306): "Facultad de Comercio" → "Aulario 2 UDP"
--   2) `aulario`  (Av. Ejército Libertador 326): "Aulario UDP" → "Aulario 1 UDP"
--   3) `ciencias-sociales` (Av. Ejército Libertador 333):
--      "Facultad de Ciencias Sociales e Historia" → "Facultad de Ciencias Sociales y Humanidades"
--   4) `economia` (Av. Santa Clara 797):
--      "Facultad de Economía y Empresa" → "Facultad de Administración y Economía (FAE)"
--   5) `filosofia` (Av. Ejército Libertador 260):
--      "Instituto de Filosofía" → "Instituto de Filosofía / Casona de Posgrado"
--
-- APLICAR A MANO en el SQL Editor de Supabase.
-- Deshacer: 20261230000000_udp_official_catalog_fixes.down.sql
-- ============================================================================

update public.faculties
   set name    = 'Aulario 2 UDP',
       name_en = 'UDP Classrooms 2'
 where id = 'comercio';

update public.faculties
   set name    = 'Aulario 1 UDP',
       name_en = 'UDP Classrooms 1'
 where id = 'aulario';

update public.faculties
   set name    = 'Facultad de Ciencias Sociales y Humanidades',
       name_en = 'Faculty of Social Sciences and Humanities'
 where id = 'ciencias-sociales';

update public.faculties
   set name    = 'Facultad de Administración y Economía (FAE)',
       name_en = 'Faculty of Administration and Economics (FAE)'
 where id = 'economia';

update public.faculties
   set name    = 'Instituto de Filosofía / Casona de Posgrado',
       name_en = 'Institute of Philosophy / Postgraduate House'
 where id = 'filosofia';

-- Sincronizar el título de los pines ancla oficiales sembrados para cada ficha.
update public.pins
   set title = 'Aulario 2 UDP'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'comercio'
   and title = 'Facultad de Comercio';

update public.pins
   set title = 'Aulario 1 UDP'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'aulario'
   and title = 'Aulario UDP';

update public.pins
   set title = 'Facultad de Ciencias Sociales y Humanidades'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'ciencias-sociales'
   and title = 'Facultad de Ciencias Sociales e Historia';

update public.pins
   set title = 'Entrada Ej. Libertador 333 - Ciencias Sociales y Humanidades'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'ciencias-sociales'
   and title = 'Entrada Ej. Libertador 333 - Ciencias Sociales e Historia';

update public.pins
   set title = 'Facultad de Administración y Economía (FAE)'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'economia'
   and title = 'Facultad de Economía y Empresa';

update public.pins
   set title = 'Instituto de Filosofía / Casona de Posgrado'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'filosofia'
   and title = 'Instituto de Filosofía';
