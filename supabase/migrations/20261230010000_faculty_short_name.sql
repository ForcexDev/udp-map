-- ============================================================================
-- Abreviación editable en facultades (`faculties.short_name`) + depuración de
-- nombres visibles en mapa y sedes.
--
-- Permite editar desde `/admin/contenido` (Facultades) y `/admin/mapeo` la sigla
-- que aparece en el selector de pisos (`FloorSelector` e `IndoorTopBar`), evitando
-- acrónimos automáticos confusos como «EASC».
--
-- También alinea los nombres de edificios/sedes de la manzana Aulario/Grajales
-- para mostrar nombres legibles en el mapa y conservar códigos de calle (`E306`,
-- `E326`, `G1746`, `G1736`, `M333`, `M361`, `G1775`) en `aliases` para búsqueda.
--
-- APLICAR A MANO en el SQL Editor de Supabase (o vía MCP autorizado).
-- Deshacer: 20261230010000_faculty_short_name.down.sql
-- ============================================================================

alter table public.faculties
  add column if not exists short_name text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'faculties_short_name_length'
      and conrelid = 'public.faculties'::regclass
  ) then
    alter table public.faculties
      add constraint faculties_short_name_length
      check (short_name is null or char_length(btrim(short_name)) between 1 and 12);
  end if;
end $$;

-- ── Nombres limpios y siglas iniciales por facultad / sede ──────────────────
update public.faculties set short_name = 'FIC' where id = 'ingenieria' and short_name is null;
update public.faculties set short_name = 'MED' where id = 'medicina' and short_name is null;
update public.faculties set short_name = 'PSI' where id = 'psicologia' and short_name is null;
update public.faculties set short_name = 'FACSYO' where id = 'salud' and short_name is null;
update public.faculties set short_name = 'DER' where id = 'derecho' and short_name is null;
update public.faculties set short_name = 'PDER' where id = 'postgrado-derecho' and short_name is null;
update public.faculties set short_name = 'FAAD' where id = 'arquitectura' and short_name is null;
update public.faculties set short_name = 'FCL' where id = 'comunicacion' and short_name is null;
update public.faculties set short_name = 'FCSH' where id = 'ciencias-sociales' and short_name is null;
update public.faculties set short_name = 'EDU' where id = 'educacion' and short_name is null;
update public.faculties set short_name = 'BNP' where id = 'biblioteca' and short_name is null;
update public.faculties set short_name = 'FIL' where id = 'filosofia' and short_name is null;

update public.faculties
   set name = 'Facultad de Administración y Economía',
       name_en = 'Faculty of Administration and Economics',
       short_name = coalesce(short_name, 'FAE')
 where id = 'economia';

update public.faculties
   set name = 'Aulario 1',
       name_en = 'Classrooms 1',
       short_name = coalesce(short_name, 'A1')
 where id = 'aulario';

update public.faculties
   set name = 'Aulario 2',
       name_en = 'Classrooms 2',
       short_name = coalesce(short_name, 'A2')
 where id = 'comercio';

update public.faculties
   set name = 'Centro de Deportes',
       name_en = 'Sports Center',
       short_name = coalesce(short_name, 'DEP')
 where id = 'deportes';

update public.faculties
   set name = 'Oficina DTI',
       name_en = 'IT Office (DTI)',
       short_name = coalesce(short_name, 'DTI')
 where id = 'dti';

update public.faculties
   set name = 'Centro de Desarrollo Cognitivo',
       name_en = 'Cognitive Development Center',
       short_name = coalesce(short_name, 'CDC')
 where id = 'cdc';

update public.faculties
   set name = 'Escuela de Auditoría',
       name_en = 'School of Auditing',
       short_name = coalesce(short_name, 'AUD')
 where id = 'auditoria';

update public.faculties
   set name = 'Clínica Psicológica',
       name_en = 'Psychology Clinic',
       short_name = coalesce(short_name, 'CPS')
 where id = 'clinica-psicologica';

-- ── Nombres legibles en mapa para edificios ya mapeados (códigos en aliases) ─
update public.buildings
   set name = 'Aulario 2',
       short_name = 'Aulario 2',
       aliases = array['E306', 'G1760', 'Aulario 2 UDP']
 where id = 'comercio-aulario-2';

update public.buildings
   set name = 'Aulario 1',
       short_name = 'Aulario 1',
       aliases = array['E326', 'Aulario 1 UDP']
 where id = 'aulario-aulario-1';

update public.buildings
   set name = 'Pabellón Interior Aulario 1',
       short_name = 'Pabellón A1',
       aliases = array['Aulario Int.', 'Pabellón Interior Aulario']
 where id = 'aulario-pabellon-interior';

update public.buildings
   set name = 'Anexo Norte Aulario 1',
       short_name = 'Anexo A1',
       aliases = array['Anexo Norte Aulario']
 where id = 'aulario-anexo-norte';

update public.buildings
   set name = 'Centro de Desarrollo Cognitivo',
       short_name = 'Centro de Desarrollo Cognitivo',
       aliases = array['G1746', 'CDC']
 where id = 'cdc-grajales-1746';

update public.buildings
   set name = 'Escuela de Auditoría',
       short_name = 'Escuela de Auditoría',
       aliases = array['G1736', 'Sede Centro FAE', 'Escuela de Auditoría · FAE']
 where id = 'auditoria-grajales-1736';

update public.buildings
   set name = 'Oficina DTI',
       short_name = 'Oficina DTI',
       aliases = array['M333', 'DTI']
 where id = 'dti-m333';

update public.buildings
   set name = 'Centro de Deportes',
       short_name = 'Centro de Deportes',
       aliases = array['M361', 'Centro de Deportes UDP', 'Gimnasio']
 where id = 'deportes-centro-deportes';

update public.buildings
   set name = 'Clínica Psicológica',
       short_name = 'Clínica Psicológica',
       aliases = array['G1775', 'Clínica Psicológica UDP']
 where id = 'clinica-psicologica-g1775';
