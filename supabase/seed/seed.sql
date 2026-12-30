-- ═══════════════════════════════════════════════════════════════
-- Seed: campus, facultades (→ place pins), carreras, categorías,
-- plano indoor demo y lista de admins.
-- ⚠️ Sincronizado automáticamente desde campusData.ts
-- ═══════════════════════════════════════════════════════════════

insert into campuses (id, name, lat, lng) values
  ('ejercito', 'Campus Centro', -33.45129, -70.66103),
  ('republica', 'Campus República', -33.449695, -70.667732),
  ('huechuraba', 'Campus Huechuraba', -33.39337, -70.61283)
on conflict (id) do nothing;

insert into faculties (id, name, name_en, short_name, campus_id, lat, lng, image) values
  ('ingenieria', 'Facultad de Ingeniería y Ciencias', 'Faculty of Engineering and Sciences', 'FIC', 'ejercito', -33.45276, -70.66105, '/fic.png'),
  ('medicina', 'Facultad de Medicina', 'Faculty of Medicine', 'MED', 'ejercito', -33.44864, -70.66134, 'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=200&h=200&fit=crop&q=60'),
  ('medicina-salud', 'Facultad de Medicina y Salud', 'Faculty of Medicine and Health', 'MYS', 'ejercito', -33.449985, -70.661215, 'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=200&h=200&fit=crop&q=60'),
  ('psicologia', 'Facultad de Psicología', 'Faculty of Psychology', 'PSI', 'ejercito', -33.45066, -70.66232, 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=200&h=200&fit=crop&q=60'),
  ('salud', 'Facultad de Salud y Odontología', 'Faculty of Health and Dentistry', 'FACSYO', 'ejercito', -33.4502132338048, -70.6603284462864, 'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=200&h=200&fit=crop&q=60'),
  ('derecho', 'Facultad de Derecho', 'Faculty of Law', 'DER', 'republica', -33.4502188787352, -70.6681844018121, 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=200&h=200&fit=crop&q=60'),
  ('postgrado-derecho', 'Facultad de Postgrado Derecho UDP', 'Postgraduate Law Faculty', 'PDER', 'republica', -33.4500562754381, -70.6677788388334, 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=200&h=200&fit=crop&q=60'),
  ('arquitectura', 'Facultad de Arquitectura, Arte y Diseño', 'Faculty of Architecture, Art and Design', 'FAAD', 'republica', -33.4494756997435, -70.6669349979822, 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?w=200&h=200&fit=crop&q=60'),
  ('comunicacion', 'Facultad de Comunicación y Letras', 'Faculty of Communication and Letters', 'FCL', 'ejercito', -33.4501, -70.66166, 'https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=200&h=200&fit=crop&q=60'),
  ('ciencias-sociales', 'Facultad de Ciencias Sociales y Humanidades', 'Faculty of Social Sciences and Humanities', 'FCSH', 'ejercito', -33.4511241180899, -70.6608646153093, 'https://images.unsplash.com/photo-1531548731165-c6ae86ff6491?w=200&h=200&fit=crop&q=60'),
  ('educacion', 'Facultad de Educación', 'Faculty of Education', 'EDU', 'ejercito', -33.44991, -70.66186, 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=200&h=200&fit=crop&q=60'),
  ('biblioteca', 'Biblioteca Nicanor Parra', 'Nicanor Parra Library', 'BNP', 'ejercito', -33.4512852716982, -70.6617168264727, 'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?w=200&h=200&fit=crop&q=60'),
  ('economia', 'Facultad de Administración y Economía', 'Faculty of Administration and Economics', 'FAE', 'huechuraba', -33.39337, -70.61283, 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=200&h=200&fit=crop&q=60'),
  ('aulario', 'Aulario 1', 'Classrooms 1', 'A1', 'ejercito', -33.4510273, -70.6601984, 'https://images.unsplash.com/photo-1577896851231-70ef18881754?w=200&h=200&fit=crop&q=60'),
  ('filosofia', 'Instituto de Filosofía / Casona de Posgrado', 'Institute of Philosophy / Postgraduate House', 'FIL', 'ejercito', -33.45009, -70.6606, 'https://images.unsplash.com/photo-1457369804613-52c61a468e7d?w=200&h=200&fit=crop&q=60'),
  ('deportes', 'Centro de Deportes', 'Sports Center', 'DEP', 'ejercito', -33.4513042, -70.6597863, 'https://images.unsplash.com/photo-1517649763962-0c623066013b?w=200&h=200&fit=crop&q=60'),
  ('dti', 'Oficina DTI', 'IT Office (DTI)', 'DTI', 'ejercito', -33.4509472, -70.659756, 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=200&h=200&fit=crop&q=60'),
  ('comercio', 'Aulario 2', 'Classrooms 2', 'A2', 'ejercito', -33.4508409, -70.6603919, 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=200&h=200&fit=crop&q=60'),
  ('cdc', 'Centro de Desarrollo Cognitivo', 'Cognitive Development Center', 'CDC', 'ejercito', -33.4507615, -70.6600788, 'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=200&h=200&fit=crop&q=60'),
  ('auditoria', 'Escuela de Auditoría', 'School of Auditing', 'AUD', 'ejercito', -33.4507164, -70.6598488, 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=200&h=200&fit=crop&q=60'),
  ('clinica-psicologica', 'Clínica Psicológica', 'Psychology Clinic', 'CPS', 'ejercito', -33.4504778, -70.6604013, 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=200&h=200&fit=crop&q=60')
on conflict (id) do nothing;

insert into careers (faculty_id, name, name_en) values
  ('economia', 'Administración Pública', 'Public Administration'),
  ('economia', 'Bachillerato en Administración y Economía', 'Baccalaureate in Administration and Economics'),
  ('economia', 'Contador Auditor - Contador Público', 'Auditing and Public Accounting'),
  ('economia', 'Ingeniería Comercial', 'Business Engineering'),
  ('economia', 'Ingeniería en Control de Gestión', 'Management Control Engineering'),
  ('ciencias-sociales', 'Administración Pública', 'Public Administration'),
  ('ciencias-sociales', 'Antropología', 'Anthropology'),
  ('ciencias-sociales', 'Bachillerato en Ciencias Sociales y Humanidades', 'Baccalaureate in Social Sciences and Humanities'),
  ('ciencias-sociales', 'Ciencia Política', 'Political Science'),
  ('ciencias-sociales', 'Licenciatura en Historia', 'Bachelor in History'),
  ('ciencias-sociales', 'Sociología', 'Sociology'),
  ('arquitectura', 'Arquitectura', 'Architecture'),
  ('arquitectura', 'Artes Visuales', 'Visual Arts'),
  ('arquitectura', 'Diseño', 'Design'),
  ('comunicacion', 'Cine de Animación', 'Animation Cinema'),
  ('comunicacion', 'Cine y Realización Audiovisual', 'Cinema and Audiovisual Production'),
  ('comunicacion', 'Literatura Creativa', 'Creative Literature'),
  ('comunicacion', 'Periodismo', 'Journalism'),
  ('comunicacion', 'Publicidad', 'Advertising'),
  ('derecho', 'Derecho', 'Law'),
  ('salud', 'Enfermería', 'Nursing'),
  ('salud', 'Kinesiología', 'Kinesiology'),
  ('salud', 'Obstetricia y Neonatología', 'Obstetrics and Neonatology'),
  ('salud', 'Odontología', 'Dentistry'),
  ('salud', 'Tecnología Médica', 'Medical Technology'),
  ('ingenieria', 'Ingeniería Civil en Ciencia de Datos e Inteligencia Artificial', 'Data Science and AI Engineering'),
  ('ingenieria', 'Ingeniería Civil en Informática y Telecomunicaciones', 'IT and Telecommunications Engineering'),
  ('ingenieria', 'Ingeniería Civil en Obras Civiles', 'Civil Engineering'),
  ('ingenieria', 'Ingeniería Civil Industrial', 'Industrial Engineering'),
  ('ingenieria', 'Ingeniería Civil Plan Común', 'Common Core Engineering'),
  ('medicina', 'Medicina', 'Medicine'),
  ('educacion', 'Pedagogía en Educación Diferencial con mención en Desarrollo Cognitivo', 'Special Education in Cognitive Development'),
  ('educacion', 'Pedagogía en Educación General Básica', 'Primary Education'),
  ('educacion', 'Pedagogía en Educación Parvularia', 'Early Childhood Education'),
  ('educacion', 'Pedagogía en Historia y Ciencias Sociales', 'History and Social Sciences Education'),
  ('educacion', 'Pedagogía en Inglés', 'English Education'),
  ('educacion', 'Pedagogía en Lengua Castellana y Comunicación', 'Spanish Language and Communication Education'),
  ('educacion', 'Pedagogía Media en Matemática', 'High School Mathematics Education'),
  ('psicologia', 'Psicología', 'Psychology');

insert into categories (id, kind, name, name_en, color, svg_path, ttl_hours) values
  ('entrada', 'report', 'Entrada', 'Entrance', '#D41F2D', 'M14.05 1.75 h5.13 q3.08 0 3.08 3.08 v14.35 q0 3.08 -3.07 3.08 h-5.12 v-3.07 h5.13 V4.83 h-5.12 z M1.75 9.95 h9.23 L7.9 6.88 l2.05 -2.05 l7.17 7.17 l-7.17 7.17 l-2.05 -2.05 l3.08 -3.07 H1.75 z', null),
  ('sala', 'report', 'Sala', 'Room', '#0EA5E9', 'M1.75 8.74 L12 3.15 l10.25 5.59 l-10.25 5.59 z M5.48 12.47 l6.52 3.73 l6.52 -3.73 v4.66 l-6.52 3.73 l-6.52 -3.73 z M20.39 10.6 h1.86 v7.45 h-1.86 z', 720),
  ('ascensor', 'report', 'Ascensor', 'Elevator', '#6366F1', 'M6.88 1.75 h10.25 a2.05 2.05 0 0 1 2.05 2.05 v16.4 a2.05 2.05 0 0 1 -2.05 2.05 H6.88 a2.05 2.05 0 0 1 -2.05 -2.05 V3.8 a2.05 2.05 0 0 1 2.05 -2.05 z m0 2.05 v16.4 h10.25 V3.8 H6.88 z m5.13 2.56 l3.59 4.1 h-7.17 l3.59 -4.1 z m0 11.79 l-3.59 -4.1 h7.17 l-3.59 4.1 z', 720),
  ('rampa', 'report', 'Rampa', 'Ramp', '#0D9488', 'M9.04 5.41 c.93 -.09 1.64 -.88 1.64 -1.82 C10.7 2.59 9.87 1.77 8.87 1.77 s-1.82 .82 -1.82 1.82 c0 .3 .09 .62 .23 .88 l.64 9.14 h6.7 l2.75 6.43 l3.61 -1.41 l-.56 -1.32 l-2.01 .74 l-2.66 -6.13 l-6.23 .05 l-.09 -1.16 h4.51 v-1.71 h-4.68 L9.04 5.41 z M15.78 18.53 c-1.13 2.23 -3.49 3.7 -6.02 3.7 C6.06 22.23 3.03 19.21 3.03 15.5 c0 -2.61 1.57 -5.02 3.93 -6.08 l.15 1.98 c-1.39 .87 -2.25 2.46 -2.25 4.11 c0 2.69 2.2 4.87 4.87 4.87 c2.46 0 4.55 -1.88 4.85 -4.31 l1.18 2.45 z', 720),
  ('escalera', 'report', 'Escalera', 'Stairs', '#475569', 'M2.78 18.15 h4.1 v-5.12 h5.13 V7.9 h5.13 V3.8 h5.13 v3.08 h-2.05 v4.1 h-5.12 v5.13 h-5.12 v5.13 H2.78 z M3.8 2.78 h7.17 v7.17 L8.41 7.39 L3.8 12 L1.75 9.95 l4.61 -4.61 z', 720),
  ('sala-libre', 'report', 'Sala Libre', 'Free Room', '#10B981', 'M3.8 22.25 V3.8 q0 -2.05 2.05 -2.05 h12.3 q2.05 0 2.05 2.05 v18.45 z M5.85 12 l5.13 5.13 l7.17 -8.2 l-2.05 -2.05 l-5.12 6.15 l-3.07 -3.07 z', 4),
  ('ayudantia', 'report', 'Ayudantía', 'Tutoring', '#0ea5e9', 'M9.56 2.73 h12.69 v13.67 h-6.83 v-2.93 h3.9 V5.65 H9.56 z M2.73 8.58 a3.42 3.42 0 1 0 6.83 0 a3.42 3.42 0 1 0 -6.83 0 M1.75 21.27 v-4.88 q0 -2.93 3.9 -2.93 h2.93 l5.86 -4.88 l1.95 1.95 l-5.86 5.86 v4.88 z', 4),
  ('estudio', 'report', 'Estudio', 'Study', '#3B82F6', 'M1.75 3.44 q5.13 -1.02 9.23 2.05 v15.37 q-4.1 -3.07 -9.22 -2.05 z M13.03 5.49 q4.1 -3.07 9.23 -2.05 v15.37 q-5.12 -1.02 -9.22 2.05 z', 6),
  ('biblioteca', 'report', 'Biblioteca', 'Library', '#B45309', 'M3 2.25 h3.8 v15.75 H3 z M8 4.5 h3.8 v13.5 H8 z M12.9 4.5 l3.6 -1 l3.9 13.7 l-3.6 1 z M2 19.5 h20 v2.25 H2 z', 720),
  ('computacion', 'report', 'Sala de computación', 'Computer lab', '#06B6D4', 'M18.83 17.13 c.94 0 1.7 -.77 1.7 -1.71 L20.54 6.88 c0 -.94 -.77 -1.71 -1.71 -1.71 H5.17 c-.94 0 -1.71 .77 -1.71 1.71 v8.54 c0 .94 .77 1.71 1.71 1.71 H1.75 v1.71 h20.5 v-1.71 h-3.42 z M5.17 6.88 h13.67 v8.54 H5.17 V6.88 z', 720),
  ('silencio', 'report', 'Silencio', 'Silence', '#6366F1', 'M1.75 9.07 h3.9 l5.86 -4.88 v15.62 l-5.86 -4.88 H1.75 z M13.46 9.07 l1.95 -1.95 l2.44 2.54 L20.3 7.12 l1.95 1.95 l-2.54 2.54 l2.54 2.54 l-1.95 1.95 l-2.44 -2.54 l-2.44 2.54 l-1.95 -1.95 l2.54 -2.54 z', 12),
  ('impresora', 'report', 'Print', 'Print', '#EC4899', 'M5.85 1.75 h12.3 v4.1 H5.85 z M3.8 7.9 h16.4 q2.05 0 2.05 2.05 v7.17 h-4.1 v5.13 H5.85 v-5.12 H1.75 v-7.17 q0 -2.05 2.05 -2.05 M8.41 19.69 h7.17 v-5.12 h-7.17 z M17.13 12 h2.56 v-2.05 H17.13 z', 24),
  ('enchufe', 'report', 'Enchufe', 'Outlet', '#2563eb', 'M5.85 1.75 h3.08 v6.15 h6.15 V1.75 h3.08 v6.15 h2.05 v3.08 h-2.05 v2.05 q0 5.13 -4.61 6.15 v3.08 h-3.07 v-3.07 Q5.85 18.15 5.85 13.03 v-2.05 H3.8 V7.9 h2.05 z', 12),
  ('comida', 'report', 'Comida', 'Food', '#F59E0B', 'M2.68 10.14 a9.32 6.52 0 0 1 18.64 0 z M1.75 12 h20.5 v2.8 H1.75 z M2.68 16.66 h18.64 q0 3.73 -3.73 3.73 H6.41 q-3.73 0 -3.73 -3.73', 12),
  ('casino', 'report', 'Casino', 'Cafeteria', '#D41F2D', 'M2.78 1.75 h2.05 v6.15 h1.54 V1.75 h2.05 v6.15 H9.95 V1.75 h2.05 v7.17 q0 3.08 -3.07 4.1 v9.23 H5.85 v-9.22 q-3.07 -1.02 -3.07 -4.1 z M15.08 13.03 V8.93 q0 -6.15 6.15 -7.17 v20.5 h-3.07 v-9.22 z', 12),
  ('food-truck', 'report', 'Food truck', 'Food truck', '#f97316', 'M19.45 8.27 h-2.8 V4.55 H3.61 c-1.03 0 -1.86 .84 -1.86 1.86 v10.25 h1.86 c0 1.55 1.25 2.8 2.8 2.8 s2.8 -1.25 2.8 -2.8 h5.59 c0 1.55 1.25 2.8 2.8 2.8 s2.8 -1.25 2.8 -2.8 h1.86 v-4.66 l-2.8 -3.73 z M6.41 18.06 c-.77 0 -1.4 -.62 -1.4 -1.4 s.62 -1.4 1.4 -1.4 s1.4 .62 1.4 1.4 s-.62 1.4 -1.4 1.4 z m12.58 -8.39 l1.83 2.33 H16.66 V9.67 h2.33 z m-1.4 8.39 c-.77 0 -1.4 -.62 -1.4 -1.4 s.62 -1.4 1.4 -1.4 s1.4 .62 1.4 1.4 s-.62 1.4 -1.4 1.4 z', 8),
  ('microondas', 'report', 'Microondas', 'Microwave', '#dc2626', 'M4.55 4.55 h14.91 q2.8 0 2.8 2.8 v9.32 q0 2.8 -2.8 2.8 H4.55 q-2.8 0 -2.8 -2.8 V7.34 q0 -2.8 2.8 -2.8 M4.08 17.13 H14.8 v-10.25 H4.08 z M17.59 10.14 h2.33 V7.81 H17.59 z M17.59 15.73 h2.33 v-2.33 H17.59 z M5.48 11.07 q1.86 -1.86 3.73 0 t3.73 0 v2.8 q-1.86 1.86 -3.73 0 t-3.73 0 z', 12),
  ('agua', 'report', 'Agua', 'Water', '#0ea5e9', 'M12 1.75 C9.07 5.65 4.19 10.54 4.19 14.44 a7.81 7.81 0 0 0 15.62 0 C19.81 10.54 14.93 5.65 12 1.75 M7.12 14.44 h2.44 q0 2.44 2.44 2.44 V19.32 q-4.88 0 -4.88 -4.88', 24),
  ('bano', 'report', 'Baño', 'Restroom', '#8B5CF6', 'M3.7 4.92 a2.44 2.44 0 1 0 4.88 0 a2.44 2.44 0 1 0 -4.88 0 M14.44 4.92 a2.44 2.44 0 1 0 4.88 0 a2.44 2.44 0 1 0 -4.88 0 M1.75 9.8 q0 -.98 1.95 -.98 h4.88 q1.95 0 1.95 .98 v4.88 H8.58 v6.83 H3.7 v-6.83 H1.75 z M14.44 8.83 h4.88 l2.93 7.81 h-2.93 v4.88 h-4.88 v-4.88 h-2.93 z', 24),
  ('bicicletero', 'report', 'Bicicletero', 'Bike Rack', '#059669', 'M14.99 6.66 c.94 0 1.71 -.77 1.71 -1.71 s-.77 -1.71 -1.71 -1.71 s-1.71 .77 -1.71 1.71 s.77 1.71 1.71 1.71 z M6.02 12.21 c-2.39 0 -4.27 1.88 -4.27 4.27 s1.88 4.27 4.27 4.27 s4.27 -1.88 4.27 -4.27 s-1.88 -4.27 -4.27 -4.27 z m0 7.26 c-1.62 0 -2.99 -1.37 -2.99 -2.99 s1.37 -2.99 2.99 -2.99 s2.99 1.37 2.99 2.99 s-1.37 2.99 -2.99 2.99 z m4.95 -8.54 l2.05 -2.05 l.68 .68 c1.11 1.11 2.56 1.79 4.36 1.79 V9.65 c-1.28 0 -2.31 -.51 -3.07 -1.28 l-1.62 -1.62 c-.43 -.34 -.85 -.51 -1.37 -.51 s-.94 .17 -1.2 .51 L8.41 9.14 c-.34 .34 -.51 .77 -.51 1.2 c0 .51 .17 .94 .51 1.2 L11.15 13.92 v4.27 h1.71 v-5.3 l-1.88 -1.96 z M17.98 12.21 c-2.39 0 -4.27 1.88 -4.27 4.27 s1.88 4.27 4.27 4.27 s4.27 -1.88 4.27 -4.27 s-1.88 -4.27 -4.27 -4.27 z m0 7.26 c-1.62 0 -2.99 -1.37 -2.99 -2.99 s1.37 -2.99 2.99 -2.99 s2.99 1.37 2.99 2.99 s-1.37 2.99 -2.99 2.99 z', 24),
  ('ping-pong', 'report', 'Ping Pong', 'Ping Pong', '#D41F2D', 'M5.85 8.9 a8.1 8.1 0 1 1 9.53 9.53 z M4.9 10.81 l8.58 8.58 l-4.77 -.95 l-3.81 3.81 l-2.86 -2.86 l3.81 -3.81 z M2.04 4.13 a2.38 2.38 0 1 0 4.77 0 a2.38 2.38 0 1 0 -4.77 0', 12),
  ('deporte', 'report', 'Deporte', 'Sports', '#F97316', 'M20.78 14.93 L22.25 13.47 L20.78 12 L17.13 15.66 L8.34 6.88 L12 3.22 L10.53 1.75 L9.07 3.22 L7.6 1.75 L5.41 3.94 L3.94 2.48 L2.48 3.94 l1.47 1.47 L1.75 7.6 l1.47 1.47 L1.75 10.53 L3.22 12 L6.88 8.34 L15.66 17.13 L12 20.78 L13.47 22.25 l1.47 -1.47 L16.4 22.25 l2.19 -2.19 l1.47 1.47 l1.47 -1.47 l-1.47 -1.47 L22.25 20.06 l-1.47 -1.47 L19.32 17.13 l1.47 -2.19 z', 12),
  ('incidencia', 'report', 'Incidencia', 'Issue', '#EA580C', 'M1.75 21 h20.5 L12 3 L1.75 21 z M11 16.5 h2 v2 h-2 z M11 9.5 h2 v5 h-2 z', 12),
  ('objeto-perdido', 'report', 'Objeto perdido', 'Lost item', '#8b5cf6', 'M1.75 9.95 a8.2 8.2 0 1 1 15.07 4.51 L22.25 19.89 L19.89 22.25 l-5.43 -5.43 A8.2 8.2 0 0 1 1.75 9.95 M4.83 9.95 a5.13 5.13 0 1 0 10.25 0 a5.13 5.13 0 1 0 -10.25 0', 72),
  ('objeto-encontrado', 'report', 'Objeto encontrado', 'Found item', '#10b981', 'M12 1.75 C6.34 1.75 1.75 6.34 1.75 12 s4.59 10.25 10.25 10.25 s10.25 -4.59 10.25 -10.25 S17.66 1.75 12 1.75 z m-2.05 15.37 l-5.12 -5.12 l1.45 -1.45 L9.95 14.22 l7.78 -7.78 L19.17 7.9 l-9.22 9.23 z', 72),
  ('easter-egg', 'report', 'Easter Egg', 'Easter Egg', '#a855f7', 'M3.8 10.98 Q6.88 1.75 12 1.75 t8.2 9.23 l-4.1 -2.05 l-4.1 3.08 l-4.1 -3.07 z M3.8 14.05 l4.1 -2.05 l4.1 3.08 l4.1 -3.07 l4.1 2.05 q0 8.2 -8.2 8.2 t-8.2 -8.2', null),
  ('otro', 'report', 'Otro', 'Other', '#ec4899', 'M12 1.75 C8.03 1.75 4.83 4.96 4.83 8.93 c0 5.38 7.17 13.33 7.17 13.33 s7.17 -7.94 7.17 -13.32 c0 -3.97 -3.21 -7.17 -7.17 -7.17 z m0 9.74 c-1.41 0 -2.56 -1.15 -2.56 -2.56 s1.15 -2.56 2.56 -2.56 s2.56 1.15 2.56 2.56 s-1.15 2.56 -2.56 2.56 z', 24),
  ('charla', 'event', 'Charla', 'Talk', '#6366f1', 'M8.27 5.48 a3.73 3.73 0 0 1 7.45 0 v5.59 a3.73 3.73 0 0 1 -7.45 0 z M4.55 10.14 h2.33 v.93 a5.13 5.13 0 0 0 10.25 0 v-.93 H19.45 v.93 q0 6.52 -6.06 7.45 v3.73 h-2.8 v-3.73 Q4.55 17.59 4.55 11.07 z', null),
  ('feria', 'event', 'Feria', 'Fair', '#eab308', 'M21.11 2.89 H2.89 v2.28 h18.22 V2.89 z m1.14 11.39 v-2.28 l-1.14 -5.69 H2.89 l-1.14 5.69 v2.28 h1.14 v6.83 h11.39 v-6.83 h4.56 v6.83 h2.28 v-6.83 h1.14 z m-10.25 4.56 H5.17 v-4.56 h6.83 v4.56 z', null),
  ('taller', 'event', 'Taller', 'Workshop', '#0284C7', 'M21.7 18.9 l-8.2 -8.2 c.8 -2.1 .4 -4.6 -1.3 -6.3 c-1.8 -1.8 -4.5 -2.2 -6.7 -1.1 l3.8 3.8 l-2.2 2.2 l-3.8 -3.8 c-1.1 2.2 -.7 4.9 1.1 6.7 c1.7 1.7 4.2 2.1 6.3 1.3 l8.2 8.2 c.4 .4 1 .4 1.4 0 l1.4 -1.4 c.4 -.4 .4 -1 0 -1.4 z', null),
  ('deporte-evento', 'event', 'Competencia', 'Competition', '#16a34a', 'M6.41 2.68 h11.18 v1.86 h4.66 q0 8.39 -5.59 9.32 q-.93 1.86 -3.26 1.86 v2.8 H17.59 v2.8 H6.41 v-2.8 h4.19 v-2.8 Q8.27 15.73 7.34 13.86 Q1.75 12.93 1.75 4.55 h4.66 z M6.41 7.34 H4.55 q0 2.8 1.86 3.73 z M17.59 7.34 v3.73 q1.86 -.93 1.86 -3.73 z', null),
  ('exposicion', 'event', 'Exposición', 'Exhibition', '#7C3AED', 'M2 3 h20 v18 H2 z M4.5 5.5 v13 h15 v-13 z M5.8 17.2 l3.6 -4.6 l2.8 3.4 l2.4 -3 l3.6 4.2 z M8.5 7.5 a1.6 1.6 0 1 1 0 3.2 a1.6 1.6 0 1 1 0 -3.2 z', null),
  ('cine', 'event', 'Cine', 'Cinema', '#E11D48', 'M2 10.5 h20 v9.5 a1.5 1.5 0 0 1 -1.5 1.5 H3.5 A1.5 1.5 0 0 1 2 20 z M2.2 6.8 l3.8 -1 l1.3 3.2 l-4.5 1.1 z M8.1 5.3 l4.2 -1.1 l1.3 3.2 l-4.2 1.1 z M14.4 3.7 l4.4 -1.1 l1.1 3.2 l-4.2 1.1 z', null),
  ('cultura', 'event', 'Cultura', 'Culture', '#0D9488', 'M8.5 2.5 v12.2 A3.3 3.3 0 1 0 10.8 17.8 V7.8 h7.7 v4.9 A3.3 3.3 0 1 0 20.8 15.8 V2.5 H8.5 z', null),
  ('fiesta', 'event', 'Fiesta', 'Party', '#d946ef', 'M1.75 21.27 L6.63 6.63 l10.74 10.74 z M9.56 2.73 h2.93 v3.9 h-2.93 z M14.44 7.61 l4.88 -4.88 l1.95 1.95 l-4.88 4.88 z M18.35 11.51 h3.9 v2.93 h-3.9 z M5.17 17.37 l3.9 1.95 l2.93 -.98 l-5.86 -3.9 z', null)
on conflict (id) do nothing;

-- ── Facultades como pines `place` permanentes ──
insert into pins (type, title, faculty_id, lat, lng, is_permanent, is_official)
select 'place', f.name, f.id, f.lat, f.lng, true, true
from faculties f
where not exists (
  select 1 from pins p where p.type = 'place' and p.faculty_id = f.id
);

-- ── Admins iniciales ──
-- No van aquí: son correos de personas reales y este archivo está en el
-- repositorio. Se insertan a mano tras un reset, y ANTES de que esas personas
-- se registren, porque el rol admin se asigna en el alta y no después:
--
--   insert into admin_emails (email) values ('alguien@mail.udp.cl');
--
-- Ver el procedimiento en docs/guias/despliegue.md.
