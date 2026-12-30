-- ============================================================================
-- Revierte 20261230000000_udp_official_catalog_fixes.sql
-- ============================================================================

update public.faculties
   set name    = 'Facultad de Comercio',
       name_en = 'Faculty of Commerce'
 where id = 'comercio';

update public.faculties
   set name    = 'Aulario UDP',
       name_en = 'UDP Classrooms'
 where id = 'aulario';

update public.faculties
   set name    = 'Facultad de Ciencias Sociales e Historia',
       name_en = 'Faculty of Social Sciences and History'
 where id = 'ciencias-sociales';

update public.faculties
   set name    = 'Facultad de Economía y Empresa',
       name_en = 'Faculty of Economics and Business'
 where id = 'economia';

update public.faculties
   set name    = 'Instituto de Filosofía',
       name_en = 'Institute of Philosophy'
 where id = 'filosofia';

update public.pins
   set title = 'Facultad de Comercio'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'comercio'
   and title = 'Aulario 2 UDP';

update public.pins
   set title = 'Aulario UDP'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'aulario'
   and title = 'Aulario 1 UDP';

update public.pins
   set title = 'Facultad de Ciencias Sociales e Historia'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'ciencias-sociales'
   and title = 'Facultad de Ciencias Sociales y Humanidades';

update public.pins
   set title = 'Entrada Ej. Libertador 333 - Ciencias Sociales e Historia'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'ciencias-sociales'
   and title = 'Entrada Ej. Libertador 333 - Ciencias Sociales y Humanidades';

update public.pins
   set title = 'Facultad de Economía y Empresa'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'economia'
   and title = 'Facultad de Administración y Economía (FAE)';

update public.pins
   set title = 'Instituto de Filosofía'
 where type = 'place'
   and is_permanent = true
   and is_official = true
   and faculty_id = 'filosofia'
   and title = 'Instituto de Filosofía / Casona de Posgrado';
