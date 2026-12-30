-- ============================================================================
-- Revierte 20261230010000_faculty_short_name.sql
-- ============================================================================

alter table public.faculties
  drop constraint if exists faculties_short_name_length;

alter table public.faculties
  drop column if exists short_name;

update public.faculties
   set name = 'Aulario 1 UDP',
       name_en = 'UDP Classrooms 1'
 where id = 'aulario';

update public.faculties
   set name = 'Aulario 2 UDP',
       name_en = 'UDP Classrooms 2'
 where id = 'comercio';

update public.faculties
   set name = 'Escuela de Auditoría · Sede Centro FAE',
       name_en = 'School of Auditing · Downtown Campus FAE'
 where id = 'auditoria';

update public.faculties
   set name = 'Clínica Psicológica UDP',
       name_en = 'UDP Psychology Clinic'
 where id = 'clinica-psicologica';

update public.buildings set name = 'Aulario 2 UDP', short_name = 'E306', aliases = '{}' where id = 'comercio-aulario-2';
update public.buildings set name = 'Aulario 1 UDP', short_name = 'E326', aliases = '{}' where id = 'aulario-aulario-1';
update public.buildings set name = 'Pabellón Interior Aulario', short_name = 'Aulario Int.', aliases = '{}' where id = 'aulario-pabellon-interior';
update public.buildings set name = 'Anexo Norte Aulario', short_name = 'Anexo A1', aliases = '{}' where id = 'aulario-anexo-norte';
update public.buildings set name = 'Centro de Desarrollo Cognitivo', short_name = 'G1746', aliases = '{}' where id = 'cdc-grajales-1746';
update public.buildings set name = 'Escuela de Auditoría · FAE', short_name = 'G1736', aliases = '{}' where id = 'auditoria-grajales-1736';
update public.buildings set name = 'Oficina DTI y Admisión', short_name = 'M333', aliases = '{}' where id = 'dti-m333';
update public.buildings set name = 'Centro de Deportes UDP', short_name = 'M361', aliases = '{}' where id = 'deportes-centro-deportes';
update public.buildings set name = 'Clínica Psicológica UDP', short_name = 'G1775', aliases = '{}' where id = 'clinica-psicologica-g1775';
