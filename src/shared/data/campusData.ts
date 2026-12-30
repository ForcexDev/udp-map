import type { Campus, Category, Faculty } from '@/shared/types/database'

// ⚠️ Coordenadas aproximadas de los campus/edificios UDP (Santiago).
// Ajustar en supabase/seed/seed.sql al validar en terreno; este archivo alimenta
// el MODO DEMO (sin Supabase) y sirve de fuente para el seed.

export const CAMPUSES: Campus[] = [
  { id: 'ejercito', name: 'Campus Centro', lat: -33.45129, lng: -70.66103 },
  { id: 'republica', name: 'Campus República', lat: -33.449695, lng: -70.667732 },
  { id: 'huechuraba', name: 'Campus Huechuraba', lat: -33.39337, lng: -70.61283 },
]

const f = (
  id: string,
  name: string,
  name_en: string,
  campus_id: string,
  lat: number,
  lng: number,
  image: string | null = null,
  short_name: string | null = null,
): Faculty => ({
  id,
  name,
  name_en,
  short_name,
  campus_id,
  lat,
  lng,
  // Sin geometría a propósito: los perímetros viven SOLO en la base y llegan
  // con `publishFaculties`. Aquí hubo una copia, y las dos discreparon durante
  // meses sin que nadie lo notara —el cliente no consultaba la tabla, así que
  // la copia mala era invisible— hasta que la fase 7B la destapó.
  polygon: null,
  image,
})

/**
 * El catálogo vivo de facultades.
 *
 * ⚠️ Es un array MUTABLE, no una constante congelada: nace con el catálogo de
 * abajo y `facultyStore.publishFaculties()` lo reemplaza en el sitio con lo que
 * hay en la base al arrancar. Se reemplaza en el sitio, y no se reasigna,
 * porque los ~26 archivos que hacen `FACULTIES.find(...)` guardan esta misma
 * referencia; reasignar la dejaría apuntando al catálogo viejo para siempre.
 *
 * Sembrarlo con el catálogo estático es lo que evita propagar estados de carga:
 * la lista nunca está vacía, y en el peor caso —sin base, o con la consulta
 * caída— enseña exactamente lo de siempre. Quien necesite re-renderizar cuando
 * llegue la lista de la base usa `useFaculties()`.
 */
export const FACULTIES: Faculty[] = [
  f(
    'ingenieria',
    'Facultad de Ingeniería y Ciencias',
    'Faculty of Engineering and Sciences',
    'ejercito',
    -33.45276,
    -70.66105,
    '/fic.png',
    'FIC',
  ),
  f(
    'medicina',
    'Facultad de Medicina',
    'Faculty of Medicine',
    'ejercito',
    -33.44864,
    -70.66134,
    'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=200&h=200&fit=crop&q=60',
    'MED',
  ),
  f(
    'medicina-salud',
    'Facultad de Medicina y Salud',
    'Faculty of Medicine and Health',
    'ejercito',
    -33.449985,
    -70.661215,
    'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=200&h=200&fit=crop&q=60',
    'MYS',
  ),
  f(
    'psicologia',
    'Facultad de Psicología',
    'Faculty of Psychology',
    'ejercito',
    -33.45066,
    -70.66232,
    'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=200&h=200&fit=crop&q=60',
    'PSI',
  ),
  f(
    'salud',
    'Facultad de Salud y Odontología',
    'Faculty of Health and Dentistry',
    'ejercito',
    -33.4502132338048,
    -70.6603284462864,
    'https://images.unsplash.com/photo-1579684385127-1ef15d508118?w=200&h=200&fit=crop&q=60',
    'FACSYO',
  ),
  f(
    'derecho',
    'Facultad de Derecho',
    'Faculty of Law',
    'republica',
    -33.4502188787352,
    -70.6681844018121,
    'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=200&h=200&fit=crop&q=60',
    'DER',
  ),
  f(
    'postgrado-derecho',
    'Facultad de Postgrado Derecho UDP',
    'Postgraduate Law Faculty',
    'republica',
    -33.4500562754381,
    -70.6677788388334,
    'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=200&h=200&fit=crop&q=60',
    'PDER',
  ),
  f(
    'arquitectura',
    'Facultad de Arquitectura, Arte y Diseño',
    'Faculty of Architecture, Art and Design',
    'republica',
    -33.4494756997435,
    -70.6669349979822,
    'https://images.unsplash.com/photo-1503387762-592deb58ef4e?w=200&h=200&fit=crop&q=60',
    'FAAD',
  ),
  f(
    'comunicacion',
    'Facultad de Comunicación y Letras',
    'Faculty of Communication and Letters',
    'ejercito',
    -33.4501,
    -70.66166,
    'https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=200&h=200&fit=crop&q=60',
    'FCL',
  ),
  f(
    'ciencias-sociales',
    'Facultad de Ciencias Sociales y Humanidades',
    'Faculty of Social Sciences and Humanities',
    'ejercito',
    -33.4511241180899,
    -70.6608646153093,
    'https://images.unsplash.com/photo-1531548731165-c6ae86ff6491?w=200&h=200&fit=crop&q=60',
    'FCSH',
  ),
  f(
    'educacion',
    'Facultad de Educación',
    'Faculty of Education',
    'ejercito',
    -33.44991,
    -70.66186,
    'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=200&h=200&fit=crop&q=60',
    'EDU',
  ),
  f(
    'biblioteca',
    'Biblioteca Nicanor Parra',
    'Nicanor Parra Library',
    'ejercito',
    -33.4512852716982,
    -70.6617168264727,
    'https://images.unsplash.com/photo-1521587760476-6c12a4b040da?w=200&h=200&fit=crop&q=60',
    'BNP',
  ),
  f(
    'economia',
    'Facultad de Administración y Economía',
    'Faculty of Administration and Economics',
    'huechuraba',
    -33.39337,
    -70.61283,
    'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=200&h=200&fit=crop&q=60',
    'FAE',
  ),
  f(
    'aulario',
    'Aulario 1',
    'Classrooms 1',
    'ejercito',
    -33.4510273,
    -70.6601984,
    'https://images.unsplash.com/photo-1577896851231-70ef18881754?w=200&h=200&fit=crop&q=60',
    'A1',
  ),
  f(
    'filosofia',
    'Instituto de Filosofía / Casona de Posgrado',
    'Institute of Philosophy / Postgraduate House',
    'ejercito',
    -33.45009,
    -70.6606,
    'https://images.unsplash.com/photo-1457369804613-52c61a468e7d?w=200&h=200&fit=crop&q=60',
    'FIL',
  ),
  f(
    'deportes',
    'Centro de Deportes',
    'Sports Center',
    'ejercito',
    -33.4513042,
    -70.6597863,
    'https://images.unsplash.com/photo-1517649763962-0c623066013b?w=200&h=200&fit=crop&q=60',
    'DEP',
  ),
  f(
    'dti',
    'Oficina DTI',
    'IT Office (DTI)',
    'ejercito',
    -33.4509472,
    -70.659756,
    'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=200&h=200&fit=crop&q=60',
    'DTI',
  ),
  f(
    'comercio',
    'Aulario 2',
    'Classrooms 2',
    'ejercito',
    -33.4508409,
    -70.6603919,
    'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=200&h=200&fit=crop&q=60',
    'A2',
  ),
  f(
    'cdc',
    'Centro de Desarrollo Cognitivo',
    'Cognitive Development Center',
    'ejercito',
    -33.4507615,
    -70.6600788,
    'https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=200&h=200&fit=crop&q=60',
    'CDC',
  ),
  f(
    'auditoria',
    'Escuela de Auditoría',
    'School of Auditing',
    'ejercito',
    -33.4507164,
    -70.6598488,
    'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=200&h=200&fit=crop&q=60',
    'AUD',
  ),
  f(
    'clinica-psicologica',
    'Clínica Psicológica',
    'Psychology Clinic',
    'ejercito',
    -33.4504778,
    -70.6604013,
    'https://images.unsplash.com/photo-1576091160550-2173dba999ef?w=200&h=200&fit=crop&q=60',
    'CPS',
  ),
]

/**
 * Los ids del catálogo de arriba, congelados antes de que nadie pueda
 * rehidratar `FACULTIES`.
 *
 * Sirve para distinguir "facultad de siempre" de "facultad creada desde el
 * editor", que no es lo mismo en todas partes: el selector del perfil filtra
 * las de siempre por si tienen carreras —la Biblioteca Nicanor Parra no es un
 * sitio donde se estudie una carrera— y esa curaduría no se puede aplicar a
 * una facultad que todavía no tiene ninguna cargada.
 */
export const STATIC_FACULTY_IDS: ReadonlySet<string> = new Set(FACULTIES.map((x) => x.id))

export const CAREERS: { faculty_id: string; name: string; name_en: string }[] = [
  // Administración y Economía (ID: economia)
  { faculty_id: 'economia', name: 'Administración Pública', name_en: 'Public Administration' },
  {
    faculty_id: 'economia',
    name: 'Bachillerato en Administración y Economía',
    name_en: 'Baccalaureate in Administration and Economics',
  },
  {
    faculty_id: 'economia',
    name: 'Contador Auditor - Contador Público',
    name_en: 'Auditing and Public Accounting',
  },
  { faculty_id: 'economia', name: 'Ingeniería Comercial', name_en: 'Business Engineering' },
  {
    faculty_id: 'economia',
    name: 'Ingeniería en Control de Gestión',
    name_en: 'Management Control Engineering',
  },

  // Ciencias Sociales y Humanidades (ID: ciencias-sociales)
  {
    faculty_id: 'ciencias-sociales',
    name: 'Administración Pública',
    name_en: 'Public Administration',
  },
  { faculty_id: 'ciencias-sociales', name: 'Antropología', name_en: 'Anthropology' },
  {
    faculty_id: 'ciencias-sociales',
    name: 'Bachillerato en Ciencias Sociales y Humanidades',
    name_en: 'Baccalaureate in Social Sciences and Humanities',
  },
  { faculty_id: 'ciencias-sociales', name: 'Ciencia Política', name_en: 'Political Science' },
  {
    faculty_id: 'ciencias-sociales',
    name: 'Licenciatura en Historia',
    name_en: 'Bachelor in History',
  },
  { faculty_id: 'ciencias-sociales', name: 'Sociología', name_en: 'Sociology' },

  // Arquitectura, Arte y Diseño (ID: arquitectura)
  { faculty_id: 'arquitectura', name: 'Arquitectura', name_en: 'Architecture' },
  { faculty_id: 'arquitectura', name: 'Artes Visuales', name_en: 'Visual Arts' },
  { faculty_id: 'arquitectura', name: 'Diseño', name_en: 'Design' },

  // Comunicación y Letras (ID: comunicacion)
  { faculty_id: 'comunicacion', name: 'Cine de Animación', name_en: 'Animation Cinema' },
  {
    faculty_id: 'comunicacion',
    name: 'Cine y Realización Audiovisual',
    name_en: 'Cinema and Audiovisual Production',
  },
  { faculty_id: 'comunicacion', name: 'Literatura Creativa', name_en: 'Creative Literature' },
  { faculty_id: 'comunicacion', name: 'Periodismo', name_en: 'Journalism' },
  { faculty_id: 'comunicacion', name: 'Publicidad', name_en: 'Advertising' },

  // Derecho (ID: derecho)
  { faculty_id: 'derecho', name: 'Derecho', name_en: 'Law' },

  // Salud y Odontología (ID: salud)
  { faculty_id: 'salud', name: 'Enfermería', name_en: 'Nursing' },
  { faculty_id: 'salud', name: 'Kinesiología', name_en: 'Kinesiology' },
  {
    faculty_id: 'salud',
    name: 'Obstetricia y Neonatología',
    name_en: 'Obstetrics and Neonatology',
  },
  { faculty_id: 'salud', name: 'Odontología', name_en: 'Dentistry' },
  { faculty_id: 'salud', name: 'Tecnología Médica', name_en: 'Medical Technology' },

  // Ingeniería y Ciencias (ID: ingenieria)
  {
    faculty_id: 'ingenieria',
    name: 'Ingeniería Civil en Ciencia de Datos e Inteligencia Artificial',
    name_en: 'Data Science and AI Engineering',
  },
  {
    faculty_id: 'ingenieria',
    name: 'Ingeniería Civil en Informática y Telecomunicaciones',
    name_en: 'IT and Telecommunications Engineering',
  },
  {
    faculty_id: 'ingenieria',
    name: 'Ingeniería Civil en Obras Civiles',
    name_en: 'Civil Engineering',
  },
  {
    faculty_id: 'ingenieria',
    name: 'Ingeniería Civil Industrial',
    name_en: 'Industrial Engineering',
  },
  {
    faculty_id: 'ingenieria',
    name: 'Ingeniería Civil Plan Común',
    name_en: 'Common Core Engineering',
  },

  // Medicina (ID: medicina)
  { faculty_id: 'medicina', name: 'Medicina', name_en: 'Medicine' },

  // Educación (ID: educacion)
  {
    faculty_id: 'educacion',
    name: 'Pedagogía en Educación Diferencial con mención en Desarrollo Cognitivo',
    name_en: 'Special Education in Cognitive Development',
  },
  {
    faculty_id: 'educacion',
    name: 'Pedagogía en Educación General Básica',
    name_en: 'Primary Education',
  },
  {
    faculty_id: 'educacion',
    name: 'Pedagogía en Educación Parvularia',
    name_en: 'Early Childhood Education',
  },
  {
    faculty_id: 'educacion',
    name: 'Pedagogía en Historia y Ciencias Sociales',
    name_en: 'History and Social Sciences Education',
  },
  { faculty_id: 'educacion', name: 'Pedagogía en Inglés', name_en: 'English Education' },
  {
    faculty_id: 'educacion',
    name: 'Pedagogía en Lengua Castellana y Comunicación',
    name_en: 'Spanish Language and Communication Education',
  },
  {
    faculty_id: 'educacion',
    name: 'Pedagogía Media en Matemática',
    name_en: 'High School Mathematics Education',
  },

  // Psicología (ID: psicologia)
  { faculty_id: 'psicologia', name: 'Psicología', name_en: 'Psychology' },
]

/**
 * Las facultades que se pueden elegir como propia en el perfil.
 *
 * Del catálogo de siempre entran solo las que tienen carreras: la Biblioteca
 * Nicanor Parra, el Centro de Deportes o la oficina DTI son sitios del campus,
 * no facultades donde alguien estudie, y ofrecerlas ahí es ofrecer una respuesta
 * equivocada.
 *
 * Esa curaduría es una lista escrita a mano, y por eso NO se le aplica a una
 * facultad creada desde `/admin/mapeo`: "no tiene carreras" no distingue "no es
 * académica" de "es nueva y todavía no se le cargó ninguna". Excluirla dejaría
 * una facultad que existe en el mapa y en el foro pero que nadie puede declarar
 * como suya.
 */
export function academicFaculties(faculties: Faculty[]): Faculty[] {
  const withCareers = new Set(CAREERS.map((c) => c.faculty_id))
  return faculties.filter((x) => withCareers.has(x.id) || !STATIC_FACULTY_IDS.has(x.id))
}

export const PLACE_COLOR = '#9d2235'
export const EVENT_COLOR = '#6366f1'

// TTL por categoría (horas) según el plan: efímero por defecto.
export const CATEGORIES: Category[] = [
  {
    id: 'entrada',
    kind: 'report',
    name: 'Entrada',
    name_en: 'Entrance',
    emoji: '🚪',
    color: '#D41F2D',
    svgPath: 'M14.05 1.75 h5.13 q3.08 0 3.08 3.08 v14.35 q0 3.08 -3.07 3.08 h-5.12 v-3.07 h5.13 V4.83 h-5.12 z M1.75 9.95 h9.23 L7.9 6.88 l2.05 -2.05 l7.17 7.17 l-7.17 7.17 l-2.05 -2.05 l3.08 -3.07 H1.75 z',
    ttl_hours: null,
  },

  // Infraestructura fija. Nacen con un mes de plazo —la ventana para que un
  // moderador las verifique— y al verificarse dejan de expirar. `sala` es la
  // sala como LUGAR, distinta de `sala-libre`, que es el aviso de que hay una
  // libre ahora mismo.
  {
    id: 'sala',
    kind: 'report',
    name: 'Sala',
    name_en: 'Room',
    emoji: '🎓',
    color: '#0EA5E9',
    svgPath: 'M1.75 8.74 L12 3.15 l10.25 5.59 l-10.25 5.59 z M5.48 12.47 l6.52 3.73 l6.52 -3.73 v4.66 l-6.52 3.73 l-6.52 -3.73 z M20.39 10.6 h1.86 v7.45 h-1.86 z',
    ttl_hours: 720,
  },
  // Ascensor, rampa y escalera son además la base del ruteo accesible: sin
  // ellas, "cómo llegar" en silla de ruedas solo sabe de veredas y deja a la
  // persona en la puerta de la escalera. `escalera` no es una categoría más
  // de la lista: es la que dice por dónde NO se puede pasar, y sin ella "no
  // hay ascensor" no se distingue de "nadie lo mapeó". Va como pin y no como
  // área porque lo que importa de una escalera es "por aquí se sube", que es
  // un punto; su contorno solo vale la pena en cajas de escalera grandes, y
  // para eso `area_kind` ya tiene 'service'.
  {
    id: 'ascensor',
    kind: 'report',
    name: 'Ascensor',
    name_en: 'Elevator',
    emoji: '🛗',
    color: '#6366F1',
    svgPath:
      'M6.88 1.75 h10.25 a2.05 2.05 0 0 1 2.05 2.05 v16.4 a2.05 2.05 0 0 1 -2.05 2.05 H6.88 a2.05 2.05 0 0 1 -2.05 -2.05 V3.8 a2.05 2.05 0 0 1 2.05 -2.05 z m0 2.05 v16.4 h10.25 V3.8 H6.88 z m5.13 2.56 l3.59 4.1 h-7.17 l3.59 -4.1 z m0 11.79 l-3.59 -4.1 h7.17 l-3.59 4.1 z',
    ttl_hours: 720,
  },
  {
    id: 'rampa',
    kind: 'report',
    name: 'Rampa',
    name_en: 'Ramp',
    emoji: '♿',
    color: '#0D9488',
    svgPath:
      'M9.04 5.41 c.93 -.09 1.64 -.88 1.64 -1.82 C10.7 2.59 9.87 1.77 8.87 1.77 s-1.82 .82 -1.82 1.82 c0 .3 .09 .62 .23 .88 l.64 9.14 h6.7 l2.75 6.43 l3.61 -1.41 l-.56 -1.32 l-2.01 .74 l-2.66 -6.13 l-6.23 .05 l-.09 -1.16 h4.51 v-1.71 h-4.68 L9.04 5.41 z M15.78 18.53 c-1.13 2.23 -3.49 3.7 -6.02 3.7 C6.06 22.23 3.03 19.21 3.03 15.5 c0 -2.61 1.57 -5.02 3.93 -6.08 l.15 1.98 c-1.39 .87 -2.25 2.46 -2.25 4.11 c0 2.69 2.2 4.87 4.87 4.87 c2.46 0 4.55 -1.88 4.85 -4.31 l1.18 2.45 z',
    ttl_hours: 720,
  },
  {
    id: 'escalera',
    kind: 'report',
    name: 'Escalera',
    name_en: 'Stairs',
    emoji: '🪜',
    color: '#475569',
    svgPath: 'M2.78 18.15 h4.1 v-5.12 h5.13 V7.9 h5.13 V3.8 h5.13 v3.08 h-2.05 v4.1 h-5.12 v5.13 h-5.12 v5.13 H2.78 z M3.8 2.78 h7.17 v7.17 L8.41 7.39 L3.8 12 L1.75 9.95 l4.61 -4.61 z',
    ttl_hours: 720,
  },

  // Estudio y Trabajo
  {
    id: 'sala-libre',
    kind: 'report',
    name: 'Sala Libre',
    name_en: 'Free Room',
    emoji: '🟩',
    color: '#10B981',
    svgPath: 'M3.8 22.25 V3.8 q0 -2.05 2.05 -2.05 h12.3 q2.05 0 2.05 2.05 v18.45 z M5.85 12 l5.13 5.13 l7.17 -8.2 l-2.05 -2.05 l-5.12 6.15 l-3.07 -3.07 z',
    ttl_hours: 4,
  },
  {
    id: 'ayudantia',
    kind: 'report',
    name: 'Ayudantía',
    name_en: 'Tutoring',
    emoji: '🧑‍🏫',
    color: '#0ea5e9',
    svgPath:
      'M9.56 2.73 h12.69 v13.67 h-6.83 v-2.93 h3.9 V5.65 H9.56 z M2.73 8.58 a3.42 3.42 0 1 0 6.83 0 a3.42 3.42 0 1 0 -6.83 0 M1.75 21.27 v-4.88 q0 -2.93 3.9 -2.93 h2.93 l5.86 -4.88 l1.95 1.95 l-5.86 5.86 v4.88 z',
    ttl_hours: 4,
  },
  {
    id: 'estudio',
    kind: 'report',
    name: 'Estudio',
    name_en: 'Study',
    emoji: '📖',
    color: '#3B82F6',
    svgPath: 'M1.75 3.44 q5.13 -1.02 9.23 2.05 v15.37 q-4.1 -3.07 -9.22 -2.05 z M13.03 5.49 q4.1 -3.07 9.23 -2.05 v15.37 q-5.12 -1.02 -9.22 2.05 z',
    ttl_hours: 6,
  },
  {
    id: 'biblioteca',
    kind: 'report',
    name: 'Biblioteca',
    name_en: 'Library',
    emoji: '📚',
    color: '#B45309',
    svgPath:
      'M3 2.25 h3.8 v15.75 H3 z M8 4.5 h3.8 v13.5 H8 z M12.9 4.5 l3.6 -1 l3.9 13.7 l-3.6 1 z M2 19.5 h20 v2.25 H2 z',
    ttl_hours: 720,
  },
  {
    id: 'computacion',
    kind: 'report',
    name: 'Sala de computación',
    name_en: 'Computer lab',
    emoji: '💻',
    color: '#06B6D4',
    svgPath:
      'M18.83 17.13 c.94 0 1.7 -.77 1.7 -1.71 L20.54 6.88 c0 -.94 -.77 -1.71 -1.71 -1.71 H5.17 c-.94 0 -1.71 .77 -1.71 1.71 v8.54 c0 .94 .77 1.71 1.71 1.71 H1.75 v1.71 h20.5 v-1.71 h-3.42 z M5.17 6.88 h13.67 v8.54 H5.17 V6.88 z',
    // Misma ventana de un mes que sala/ascensor/rampa/escalera hasta verificarse.
    ttl_hours: 720,
  },
  {
    id: 'silencio',
    kind: 'report',
    name: 'Silencio',
    name_en: 'Silence',
    emoji: '🎵',
    color: '#6366F1',
    svgPath:
      'M1.75 9.07 h3.9 l5.86 -4.88 v15.62 l-5.86 -4.88 H1.75 z M13.46 9.07 l1.95 -1.95 l2.44 2.54 L20.3 7.12 l1.95 1.95 l-2.54 2.54 l2.54 2.54 l-1.95 1.95 l-2.44 -2.54 l-2.44 2.54 l-1.95 -1.95 l2.54 -2.54 z',
    ttl_hours: 12,
  },
  {
    id: 'impresora',
    kind: 'report',
    name: 'Print',
    name_en: 'Print',
    emoji: '🖨️',
    color: '#EC4899',
    svgPath:
      'M5.85 1.75 h12.3 v4.1 H5.85 z M3.8 7.9 h16.4 q2.05 0 2.05 2.05 v7.17 h-4.1 v5.13 H5.85 v-5.12 H1.75 v-7.17 q0 -2.05 2.05 -2.05 M8.41 19.69 h7.17 v-5.12 h-7.17 z M17.13 12 h2.56 v-2.05 H17.13 z',
    ttl_hours: 24,
  },
  {
    id: 'enchufe',
    kind: 'report',
    name: 'Enchufe',
    name_en: 'Outlet',
    emoji: '🔌',
    color: '#2563eb',
    svgPath: 'M5.85 1.75 h3.08 v6.15 h6.15 V1.75 h3.08 v6.15 h2.05 v3.08 h-2.05 v2.05 q0 5.13 -4.61 6.15 v3.08 h-3.07 v-3.07 Q5.85 18.15 5.85 13.03 v-2.05 H3.8 V7.9 h2.05 z',
    ttl_hours: 12,
  },

  // Alimentación e Hidratación
  {
    id: 'comida',
    kind: 'report',
    name: 'Comida',
    name_en: 'Food',
    emoji: '🍕',
    color: '#F59E0B',
    svgPath: 'M2.68 10.14 a9.32 6.52 0 0 1 18.64 0 z M1.75 12 h20.5 v2.8 H1.75 z M2.68 16.66 h18.64 q0 3.73 -3.73 3.73 H6.41 q-3.73 0 -3.73 -3.73',
    ttl_hours: 12,
  },
  {
    id: 'casino',
    kind: 'report',
    name: 'Casino',
    name_en: 'Cafeteria',
    emoji: '🍽️',
    color: '#D41F2D',
    svgPath: 'M2.78 1.75 h2.05 v6.15 h1.54 V1.75 h2.05 v6.15 H9.95 V1.75 h2.05 v7.17 q0 3.08 -3.07 4.1 v9.23 H5.85 v-9.22 q-3.07 -1.02 -3.07 -4.1 z M15.08 13.03 V8.93 q0 -6.15 6.15 -7.17 v20.5 h-3.07 v-9.22 z',
    ttl_hours: 12,
  },
  {
    id: 'food-truck',
    kind: 'report',
    name: 'Food truck',
    name_en: 'Food truck',
    emoji: '🚚',
    color: '#f97316',
    svgPath:
      'M19.45 8.27 h-2.8 V4.55 H3.61 c-1.03 0 -1.86 .84 -1.86 1.86 v10.25 h1.86 c0 1.55 1.25 2.8 2.8 2.8 s2.8 -1.25 2.8 -2.8 h5.59 c0 1.55 1.25 2.8 2.8 2.8 s2.8 -1.25 2.8 -2.8 h1.86 v-4.66 l-2.8 -3.73 z M6.41 18.06 c-.77 0 -1.4 -.62 -1.4 -1.4 s.62 -1.4 1.4 -1.4 s1.4 .62 1.4 1.4 s-.62 1.4 -1.4 1.4 z m12.58 -8.39 l1.83 2.33 H16.66 V9.67 h2.33 z m-1.4 8.39 c-.77 0 -1.4 -.62 -1.4 -1.4 s.62 -1.4 1.4 -1.4 s1.4 .62 1.4 1.4 s-.62 1.4 -1.4 1.4 z',
    ttl_hours: 8,
  },
  {
    id: 'microondas',
    kind: 'report',
    name: 'Microondas',
    name_en: 'Microwave',
    emoji: '🍱',
    color: '#dc2626',
    svgPath:
      'M4.55 4.55 h14.91 q2.8 0 2.8 2.8 v9.32 q0 2.8 -2.8 2.8 H4.55 q-2.8 0 -2.8 -2.8 V7.34 q0 -2.8 2.8 -2.8 M4.08 17.13 H14.8 v-10.25 H4.08 z M17.59 10.14 h2.33 V7.81 H17.59 z M17.59 15.73 h2.33 v-2.33 H17.59 z M5.48 11.07 q1.86 -1.86 3.73 0 t3.73 0 v2.8 q-1.86 1.86 -3.73 0 t-3.73 0 z',
    ttl_hours: 12,
  },
  {
    id: 'agua',
    kind: 'report',
    name: 'Agua',
    name_en: 'Water',
    emoji: '💧',
    color: '#0ea5e9',
    svgPath:
      'M12 1.75 C9.07 5.65 4.19 10.54 4.19 14.44 a7.81 7.81 0 0 0 15.62 0 C19.81 10.54 14.93 5.65 12 1.75 M7.12 14.44 h2.44 q0 2.44 2.44 2.44 V19.32 q-4.88 0 -4.88 -4.88',
    ttl_hours: 24,
  },

  // Infraestructura y Utilidades
  {
    id: 'bano',
    kind: 'report',
    name: 'Baño',
    name_en: 'Restroom',
    emoji: '🚻',
    color: '#8B5CF6',
    svgPath:
      'M3.7 4.92 a2.44 2.44 0 1 0 4.88 0 a2.44 2.44 0 1 0 -4.88 0 M14.44 4.92 a2.44 2.44 0 1 0 4.88 0 a2.44 2.44 0 1 0 -4.88 0 M1.75 9.8 q0 -.98 1.95 -.98 h4.88 q1.95 0 1.95 .98 v4.88 H8.58 v6.83 H3.7 v-6.83 H1.75 z M14.44 8.83 h4.88 l2.93 7.81 h-2.93 v4.88 h-4.88 v-4.88 h-2.93 z',
    ttl_hours: 24,
  },
  {
    id: 'bicicletero',
    kind: 'report',
    name: 'Bicicletero',
    name_en: 'Bike Rack',
    emoji: '🚲',
    color: '#059669',
    svgPath:
      'M14.99 6.66 c.94 0 1.71 -.77 1.71 -1.71 s-.77 -1.71 -1.71 -1.71 s-1.71 .77 -1.71 1.71 s.77 1.71 1.71 1.71 z M6.02 12.21 c-2.39 0 -4.27 1.88 -4.27 4.27 s1.88 4.27 4.27 4.27 s4.27 -1.88 4.27 -4.27 s-1.88 -4.27 -4.27 -4.27 z m0 7.26 c-1.62 0 -2.99 -1.37 -2.99 -2.99 s1.37 -2.99 2.99 -2.99 s2.99 1.37 2.99 2.99 s-1.37 2.99 -2.99 2.99 z m4.95 -8.54 l2.05 -2.05 l.68 .68 c1.11 1.11 2.56 1.79 4.36 1.79 V9.65 c-1.28 0 -2.31 -.51 -3.07 -1.28 l-1.62 -1.62 c-.43 -.34 -.85 -.51 -1.37 -.51 s-.94 .17 -1.2 .51 L8.41 9.14 c-.34 .34 -.51 .77 -.51 1.2 c0 .51 .17 .94 .51 1.2 L11.15 13.92 v4.27 h1.71 v-5.3 l-1.88 -1.96 z M17.98 12.21 c-2.39 0 -4.27 1.88 -4.27 4.27 s1.88 4.27 4.27 4.27 s4.27 -1.88 4.27 -4.27 s-1.88 -4.27 -4.27 -4.27 z m0 7.26 c-1.62 0 -2.99 -1.37 -2.99 -2.99 s1.37 -2.99 2.99 -2.99 s2.99 1.37 2.99 2.99 s-1.37 2.99 -2.99 2.99 z',
    ttl_hours: 24,
  },

  // Recreación
  {
    id: 'ping-pong',
    kind: 'report',
    name: 'Ping Pong',
    name_en: 'Ping Pong',
    emoji: '🏓',
    color: '#D41F2D',
    svgPath:
      'M5.85 8.9 a8.1 8.1 0 1 1 9.53 9.53 z M4.9 10.81 l8.58 8.58 l-4.77 -.95 l-3.81 3.81 l-2.86 -2.86 l3.81 -3.81 z M2.04 4.13 a2.38 2.38 0 1 0 4.77 0 a2.38 2.38 0 1 0 -4.77 0',
    ttl_hours: 12,
  },
  {
    id: 'deporte',
    kind: 'report',
    name: 'Deporte',
    name_en: 'Sports',
    emoji: '⚽',
    color: '#F97316',
    svgPath:
      'M20.78 14.93 L22.25 13.47 L20.78 12 L17.13 15.66 L8.34 6.88 L12 3.22 L10.53 1.75 L9.07 3.22 L7.6 1.75 L5.41 3.94 L3.94 2.48 L2.48 3.94 l1.47 1.47 L1.75 7.6 l1.47 1.47 L1.75 10.53 L3.22 12 L6.88 8.34 L15.66 17.13 L12 20.78 L13.47 22.25 l1.47 -1.47 L16.4 22.25 l2.19 -2.19 l1.47 1.47 l1.47 -1.47 l-1.47 -1.47 L22.25 20.06 l-1.47 -1.47 L19.32 17.13 l1.47 -2.19 z',
    ttl_hours: 12,
  },

  // Otros / Objetos e Incidencias
  {
    id: 'incidencia',
    kind: 'report',
    name: 'Incidencia',
    name_en: 'Issue',
    emoji: '⚠️',
    color: '#EA580C',
    svgPath: 'M1.75 21 h20.5 L12 3 L1.75 21 z M11 16.5 h2 v2 h-2 z M11 9.5 h2 v5 h-2 z',
    ttl_hours: 12,
  },
  {
    id: 'objeto-perdido',
    kind: 'report',
    name: 'Objeto perdido',
    name_en: 'Lost item',
    emoji: '🎒',
    color: '#8b5cf6',
    svgPath:
      'M1.75 9.95 a8.2 8.2 0 1 1 15.07 4.51 L22.25 19.89 L19.89 22.25 l-5.43 -5.43 A8.2 8.2 0 0 1 1.75 9.95 M4.83 9.95 a5.13 5.13 0 1 0 10.25 0 a5.13 5.13 0 1 0 -10.25 0',
    ttl_hours: 72,
  },
  {
    id: 'objeto-encontrado',
    kind: 'report',
    name: 'Objeto encontrado',
    name_en: 'Found item',
    emoji: '🧢',
    color: '#10b981',
    svgPath:
      'M12 1.75 C6.34 1.75 1.75 6.34 1.75 12 s4.59 10.25 10.25 10.25 s10.25 -4.59 10.25 -10.25 S17.66 1.75 12 1.75 z m-2.05 15.37 l-5.12 -5.12 l1.45 -1.45 L9.95 14.22 l7.78 -7.78 L19.17 7.9 l-9.22 9.23 z',
    ttl_hours: 72,
  },
  {
    id: 'easter-egg',
    kind: 'report',
    name: 'Easter Egg',
    name_en: 'Easter Egg',
    emoji: '🥚',
    color: '#a855f7',
    svgPath: 'M3.8 10.98 Q6.88 1.75 12 1.75 t8.2 9.23 l-4.1 -2.05 l-4.1 3.08 l-4.1 -3.07 z M3.8 14.05 l4.1 -2.05 l4.1 3.08 l4.1 -3.07 l4.1 2.05 q0 8.2 -8.2 8.2 t-8.2 -8.2',
    ttl_hours: null,
  },
  {
    id: 'otro',
    kind: 'report',
    name: 'Otro',
    name_en: 'Other',
    emoji: '✨',
    color: '#ec4899',
    svgPath:
      'M12 1.75 C8.03 1.75 4.83 4.96 4.83 8.93 c0 5.38 7.17 13.33 7.17 13.33 s7.17 -7.94 7.17 -13.32 c0 -3.97 -3.21 -7.17 -7.17 -7.17 z m0 9.74 c-1.41 0 -2.56 -1.15 -2.56 -2.56 s1.15 -2.56 2.56 -2.56 s2.56 1.15 2.56 2.56 s-1.15 2.56 -2.56 2.56 z',
    ttl_hours: 24,
  },
  // Categorías de eventos (8 exactas — cuadrícula simétrica 2×4)
  {
    id: 'charla',
    kind: 'event',
    name: 'Charla',
    name_en: 'Talk',
    emoji: '🎤',
    color: '#6366f1',
    svgPath:
      'M8.27 5.48 a3.73 3.73 0 0 1 7.45 0 v5.59 a3.73 3.73 0 0 1 -7.45 0 z M4.55 10.14 h2.33 v.93 a5.13 5.13 0 0 0 10.25 0 v-.93 H19.45 v.93 q0 6.52 -6.06 7.45 v3.73 h-2.8 v-3.73 Q4.55 17.59 4.55 11.07 z',
    ttl_hours: null,
  },
  {
    id: 'feria',
    kind: 'event',
    name: 'Feria',
    name_en: 'Fair',
    emoji: '🎪',
    color: '#eab308',
    svgPath: 'M21.11 2.89 H2.89 v2.28 h18.22 V2.89 z m1.14 11.39 v-2.28 l-1.14 -5.69 H2.89 l-1.14 5.69 v2.28 h1.14 v6.83 h11.39 v-6.83 h4.56 v6.83 h2.28 v-6.83 h1.14 z m-10.25 4.56 H5.17 v-4.56 h6.83 v4.56 z',
    ttl_hours: null,
  },
  {
    id: 'taller',
    kind: 'event',
    name: 'Taller',
    name_en: 'Workshop',
    emoji: '🛠️',
    color: '#0284C7',
    svgPath:
      'M21.7 18.9 l-8.2 -8.2 c.8 -2.1 .4 -4.6 -1.3 -6.3 c-1.8 -1.8 -4.5 -2.2 -6.7 -1.1 l3.8 3.8 l-2.2 2.2 l-3.8 -3.8 c-1.1 2.2 -.7 4.9 1.1 6.7 c1.7 1.7 4.2 2.1 6.3 1.3 l8.2 8.2 c.4 .4 1 .4 1.4 0 l1.4 -1.4 c.4 -.4 .4 -1 0 -1.4 z',
    ttl_hours: null,
  },
  {
    id: 'deporte-evento',
    kind: 'event',
    name: 'Competencia',
    name_en: 'Competition',
    emoji: '🏆',
    color: '#16a34a',
    svgPath:
      'M6.41 2.68 h11.18 v1.86 h4.66 q0 8.39 -5.59 9.32 q-.93 1.86 -3.26 1.86 v2.8 H17.59 v2.8 H6.41 v-2.8 h4.19 v-2.8 Q8.27 15.73 7.34 13.86 Q1.75 12.93 1.75 4.55 h4.66 z M6.41 7.34 H4.55 q0 2.8 1.86 3.73 z M17.59 7.34 v3.73 q1.86 -.93 1.86 -3.73 z',
    ttl_hours: null,
  },
  {
    id: 'exposicion',
    kind: 'event',
    name: 'Exposición',
    name_en: 'Exhibition',
    emoji: '🖼️',
    color: '#7C3AED',
    svgPath:
      'M2 3 h20 v18 H2 z M4.5 5.5 v13 h15 v-13 z M5.8 17.2 l3.6 -4.6 l2.8 3.4 l2.4 -3 l3.6 4.2 z M8.5 7.5 a1.6 1.6 0 1 1 0 3.2 a1.6 1.6 0 1 1 0 -3.2 z',
    ttl_hours: null,
  },
  {
    id: 'cine',
    kind: 'event',
    name: 'Cine',
    name_en: 'Cinema',
    emoji: '🎬',
    color: '#E11D48',
    svgPath:
      'M2 10.5 h20 v9.5 a1.5 1.5 0 0 1 -1.5 1.5 H3.5 A1.5 1.5 0 0 1 2 20 z M2.2 6.8 l3.8 -1 l1.3 3.2 l-4.5 1.1 z M8.1 5.3 l4.2 -1.1 l1.3 3.2 l-4.2 1.1 z M14.4 3.7 l4.4 -1.1 l1.1 3.2 l-4.2 1.1 z',
    ttl_hours: null,
  },
  {
    id: 'cultura',
    kind: 'event',
    name: 'Cultura',
    name_en: 'Culture',
    emoji: '🎭',
    color: '#0D9488',
    svgPath:
      'M8.5 2.5 v12.2 A3.3 3.3 0 1 0 10.8 17.8 V7.8 h7.7 v4.9 A3.3 3.3 0 1 0 20.8 15.8 V2.5 H8.5 z',
    ttl_hours: null,
  },
  {
    id: 'fiesta',
    kind: 'event',
    name: 'Fiesta',
    name_en: 'Party',
    emoji: '🎉',
    color: '#d946ef',
    svgPath: 'M1.75 21.27 L6.63 6.63 l10.74 10.74 z M9.56 2.73 h2.93 v3.9 h-2.93 z M14.44 7.61 l4.88 -4.88 l1.95 1.95 l-4.88 4.88 z M18.35 11.51 h3.9 v2.93 h-3.9 z M5.17 17.37 l3.9 1.95 l2.93 -.98 l-5.86 -3.9 z',
    ttl_hours: null,
  },
]

export function categoryById(id: string | null): Category | undefined {
  return CATEGORIES.find((c) => c.id === id)
}

/**
 * Las categorías que describen infraestructura fija: cosas que están ahí
 * siempre. El mapa las dibuja un punto más pequeñas que los avisos (docs/decisiones/arquitectura.md,
 * mapa y marcadores), porque un pin de sala y uno de food truck no pueden competir igual: el
 * segundo es una novedad y el primero es el plano del edificio.
 *
 * Es una lista explícita y no una regla derivada, y las dos derivaciones que
 * parecían obvias ya fallaron:
 *
 * - **"permanente"** no sirve: las facultades también son pines permanentes, y
 *   encogerlas deja el mapa sin sus anclas.
 * - **"permanente y con categoría"** tampoco: en la base las facultades están
 *   sembradas con la categoría `entrada`, así que caían dentro igual.
 *
 * `entrada` queda fuera a propósito aunque también sea fija: una entrada es
 * una referencia para orientarse desde lejos, no un detalle del interior.
 */
const FIXED_INFRA_CATEGORIES = new Set(['sala', 'ascensor', 'rampa', 'escalera'])

export function isFixedInfraCategory(categoryId: string | null): boolean {
  return categoryId !== null && FIXED_INFRA_CATEGORIES.has(categoryId)
}

/**
 * Categorías que un estudiante puede publicar como `place` (visible 30 días
 * pendiente de verificación). `entrada` y `easter-egg` quedan reservadas a
 * moderadores/admins; las categorías efímeras viven solo en la pestaña Reporte.
 */
export const STUDENT_PLACE_CATEGORY_IDS: ReadonlySet<string> = new Set([
  'sala',
  'biblioteca',
  'computacion',
  'casino',
  'comida',
  'bano',
  'agua',
  'microondas',
  'impresora',
  'enchufe',
  'bicicletero',
  'ascensor',
  'escalera',
  'rampa',
  'ping-pong',
  'deporte',
  'otro',
])

export const PLACE_CATEGORY_IDS: ReadonlySet<string> = new Set([
  ...STUDENT_PLACE_CATEGORY_IDS,
  'entrada',
  'easter-egg',
])

/** 8 categorías exactas de la pestaña Reporte (efímeras; sin infraestructura fija ni `silencio`). */
export const REPORT_CATEGORY_IDS: ReadonlySet<string> = new Set([
  'sala-libre',
  'ayudantia',
  'estudio',
  'food-truck',
  'incidencia',
  'objeto-perdido',
  'objeto-encontrado',
  'otro',
])

/** Categorías normalmente temporales: admin puede fijarlas si decide hacerlo, con aviso previo. */
export const EPHEMERAL_REPORT_CATEGORY_IDS: ReadonlySet<string> = new Set([
  'sala-libre',
  'ayudantia',
  'estudio',
  'food-truck',
  'incidencia',
  'objeto-perdido',
  'objeto-encontrado',
  'silencio',
])

/** Categorías retiradas del alta pero conservadas en el catálogo para pines históricos. */
export const DEPRECATED_CATEGORY_IDS: ReadonlySet<string> = new Set(['silencio'])

export const MAX_UNOFFICIAL_EVENT_DAYS = 7
export const MAX_OFFICIAL_EVENT_DAYS = 60

export function isStudentPlaceCategory(categoryId: string | null): boolean {
  return categoryId !== null && STUDENT_PLACE_CATEGORY_IDS.has(categoryId)
}

export function isPlaceCategory(categoryId: string | null): boolean {
  return categoryId !== null && PLACE_CATEGORY_IDS.has(categoryId)
}

export function isReportCategory(categoryId: string | null): boolean {
  return categoryId !== null && REPORT_CATEGORY_IDS.has(categoryId)
}

export function isEphemeralReportCategory(categoryId: string | null): boolean {
  return categoryId !== null && EPHEMERAL_REPORT_CATEGORY_IDS.has(categoryId)
}

// El mapeo interior (edificios, plantas y áreas) vive en las tablas `buildings`,
// `building_floors` y `areas`, y se traza desde /admin/mapeo. Aquí no queda nada
// de eso: los planos demo que había eran rectángulos inventados a 694 m del
// edificio real de Ingeniería, así que se dibujaban en otra manzana.
