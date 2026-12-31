// Directorio maestro verificado de edificios y accesos peatonales UDP
// (Guía del estudiante UDP 2026 + verificación en terreno).
// Las direcciones nunca asignan pines ni perímetros.

export interface AccessInfo {
  /** 'single': acceso único por una calle; 'double': doble frente/salida; 'connected': conexión interna en manzana. */
  kind: 'single' | 'double' | 'connected'
  /** Accesos alternativos o calles conectadas interiormente. */
  secondary?: string[]
  /** Aclaración breve sobre el acceso o conexión interna. */
  note?: string
}

export interface CampusAddress {
  street: string
  aliases: string[]
  // Solo la dirección principal abre la ficha general de la facultad.
  faculty?: string
  unit?: string
  parent?: string
  campus?: string
  access?: AccessInfo
}

export const udpAddresses: CampusAddress[] = [
  {
    faculty: 'ingenieria',
    street: 'Av. Ejército Libertador 441',
    aliases: ['E441', 'FIC', 'Ingeniería Vespertina'],
    access: {
      kind: 'double',
      secondary: ['Vergara 432'],
      note: 'Doble entrada/salida entre Av. Ejército Libertador 441 y Vergara 432',
    },
  },
  {
    faculty: 'medicina',
    street: 'Av. Ejército Libertador 141',
    aliases: ['E141', 'Medicina 1', 'Medicina 1A', 'Medicina 1B', 'E141A', 'E141B', 'Laboratorios de Medicina'],
    access: { kind: 'single' },
  },
  {
    faculty: 'medicina-salud',
    street: 'Av. Ejército Libertador 233',
    aliases: ['E233', 'Medicina 2', 'Sede 233', 'Medicina y Salud'],
    access: {
      kind: 'double',
      secondary: ['Av. Ejército Libertador 219'],
      note: 'Sede compartida de Medicina y Salud y Odontología (incluye Clínica Odontológica en Ejército 219)',
    },
  },
  {
    faculty: 'psicologia',
    street: 'Vergara 275',
    aliases: ['V275'],
    access: { kind: 'single' },
  },
  {
    faculty: 'salud',
    street: 'Av. Manuel Rodríguez Sur 253',
    aliases: [
      'M253',
      'M253A',
      'M253B',
      'M253C',
      'M253E',
      'FSO',
      'FACSyO',
      'Decanato Salud y Odontología',
      'Escuela Vespertina de Administración y Negocios',
    ],
    access: {
      kind: 'double',
      secondary: ['Av. Ejército Libertador 278', 'Grajales 1727'],
      note: 'Acceso principal por Av. Manuel Rodríguez Sur 253 y entradas por Av. Ejército Libertador 278 y Grajales 1727',
    },
  },
  {
    faculty: 'derecho',
    street: 'República 105',
    aliases: ['R105', 'Derecho Pregrado'],
    access: { kind: 'single' },
  },
  {
    faculty: 'postgrado-derecho',
    street: 'República 112',
    aliases: ['R112', 'Decanato Derecho', 'Posgrado Derecho'],
    access: { kind: 'single' },
  },
  {
    faculty: 'arquitectura',
    street: 'República 180',
    aliases: ['R180', 'FAAD'],
    access: {
      kind: 'double',
      secondary: ['Salvador Sanfuentes 2221'],
      note: 'Acceso principal por República 180 y talleres/laboratorios por Salvador Sanfuentes 2221',
    },
  },
  {
    faculty: 'comunicacion',
    street: 'Vergara 240',
    aliases: ['V240', 'FCL'],
    access: { kind: 'single' },
  },
  {
    faculty: 'ciencias-sociales',
    street: 'Av. Ejército Libertador 333',
    aliases: ['E333', 'FCSH', 'Ciencias Sociales y Humanidades', 'Ciencias Sociales e Historia'],
    access: { kind: 'single' },
  },
  {
    faculty: 'educacion',
    street: 'Vergara 210',
    aliases: ['V210', 'Educación 1', 'Biblioteca LEA'],
    access: { kind: 'single' },
  },
  {
    faculty: 'biblioteca',
    street: 'Vergara 324',
    aliases: ['V324', 'BNP', 'Biblioteca Central'],
    access: {
      kind: 'double',
      secondary: ['Av. Ejército Libertador 333'],
      note: 'Acceso principal por Vergara 324 y acceso por Av. Ejército Libertador 333',
    },
  },
  {
    faculty: 'economia',
    street: 'Av. Santa Clara 797',
    aliases: [
      'FAE',
      'FEE',
      'Administración y Economía',
      'Economía y Empresa',
      'Ciudad Empresarial',
      'Edificio Barra',
      'Edificio Cubo',
      'Pregrado',
      'Posgrado',
      'Canchas',
      'Parque deportivo',
    ],
    access: {
      kind: 'double',
      secondary: ['La Rinconada 4750'],
      note: 'Accesos por Av. Santa Clara 797 y portería La Rinconada 4750',
    },
  },
  {
    faculty: 'aulario',
    street: 'Av. Ejército Libertador 326',
    aliases: ['E326', 'Aulario 1', 'Edificio Aulario 1', 'Aulario UDP'],
    access: { kind: 'single' },
  },
  {
    faculty: 'filosofia',
    street: 'Av. Ejército Libertador 260',
    aliases: ['E260', 'Casona de Posgrado', 'Casona Posgrado', 'Casona Posgrados', 'Casona Postgrados'],
    access: { kind: 'single' },
  },
  {
    faculty: 'deportes',
    street: 'Av. Manuel Rodríguez Sur 361',
    aliases: ['M361', 'Centro Deportivo', 'Centro de Deportes y Vida Universitaria', 'Vida Universitaria', 'Gimnasio'],
    access: { kind: 'single' },
  },
  {
    faculty: 'dti',
    street: 'Av. Manuel Rodríguez Sur 333',
    aliases: ['M333', 'DTI', 'Dirección de Tecnologías de Información', 'Tecnologías de Información'],
    access: { kind: 'single' },
  },
  {
    faculty: 'comercio',
    street: 'Av. Ejército Libertador 306',
    aliases: ['E306', 'Aulario 2', 'Edificio Aulario 2', 'Massi-Lab', 'Massi Lab', 'Grajales 1760'],
    access: {
      kind: 'double',
      secondary: ['Grajales 1760'],
      note: 'Edificio de aulas, salas de estudio y Massi-Lab (esquina Ejército y Grajales)',
    },
  },
  {
    faculty: 'cdc',
    street: 'Grajales 1746',
    aliases: [
      'CDC',
      'G1746',
      'Centro de Desarrollo Cognitivo',
      'Centro de Estudios en Psicología Clínica y Psicoterapia',
    ],
    access: { kind: 'single' },
  },
  {
    faculty: 'auditoria',
    street: 'Grajales 1736',
    aliases: ['G1736', 'Escuela de Auditoría', 'Auditoría', 'Sede Centro FAE', 'FAE Centro'],
    access: { kind: 'single' },
  },
  {
    faculty: 'clinica-psicologica',
    street: 'Grajales 1775',
    aliases: ['G1775', 'Clínica Psicológica', 'Clínica Psicológica UDP'],
    access: { kind: 'single' },
  },
  {
    unit: 'Edificio Vergara · FIC',
    parent: 'ingenieria',
    street: 'Vergara 432',
    aliases: ['V432', 'Acceso secundario FIC'],
    access: {
      kind: 'double',
      secondary: ['Av. Ejército Libertador 441'],
    },
  },
  {
    unit: 'Casona · FIC',
    parent: 'ingenieria',
    street: 'Vergara 460',
    aliases: ['V460', 'Casona FIC', 'Plaza del Encuentro'],
    access: {
      kind: 'single',
      note: 'Acceso único por Vergara; colindante a Plaza del Encuentro',
    },
  },
  {
    faculty: 'decanato-psicologia',
    street: 'Grajales 1898',
    aliases: ['G1898', 'Decanato de Psicología', 'Decanato y Posgrado Psicología', 'Posgrado Psicología'],
    access: { kind: 'single' },
  },
  {
    unit: 'Clínica Odontológica',
    parent: 'medicina-salud',
    street: 'Av. Ejército Libertador 219',
    aliases: ['E219', 'Clínica Odontológica UDP', 'Clínica Dental'],
    access: {
      kind: 'connected',
      note: 'Acceso directo por Paseo Ejército dentro del complejo Medicina y Salud (Ejército 233)',
    },
  },
  {
    unit: 'Laboratorios FAAD',
    parent: 'arquitectura',
    campus: 'republica',
    street: 'Salvador Sanfuentes 2221',
    aliases: ['SSF', 'SSF 2221', 'Talleres FAAD', 'Auditorio SSF', 'Pañol'],
    access: { kind: 'single' },
  },
  {
    unit: 'Educación 2',
    parent: 'educacion',
    street: 'Vergara 249',
    aliases: ['V249'],
    access: { kind: 'single' },
  },
  {
    unit: 'Casa Central',
    street: 'Av. Manuel Rodríguez Sur 415',
    aliases: ['M415', 'Rectoría', 'Palacio Piwonka', 'Casa Central UDP'],
    access: {
      kind: 'double',
      secondary: ['Av. Ejército Libertador 412'],
      note: 'Doble frente entre Av. Manuel Rodríguez Sur 415 y Av. Ejército Libertador 412',
    },
  },
  {
    unit: 'Casa Central (Fachada Ejército)',
    street: 'Av. Ejército Libertador 412',
    aliases: ['E412', 'Palacio Piwonka', 'Casa Central UDP', 'Rectoría'],
    access: {
      kind: 'double',
      secondary: ['Av. Manuel Rodríguez Sur 415'],
    },
  },
  {
    unit: 'Edificio Administrativo',
    street: 'Av. Manuel Rodríguez Sur 343',
    aliases: ['M343', 'DAE', 'Bienestar Estudiantil', 'Salud Mental', 'Servicio Atención Psicológica'],
    access: { kind: 'single' },
  },
  {
    unit: 'Estudios Generales',
    street: 'Av. Ejército Libertador 278',
    aliases: ['E278', 'E278A', 'E278B', 'Formación General', 'ex ED'],
    access: { kind: 'single' },
  },
  {
    unit: 'Salas de Estudio Subterráneas',
    street: 'Av. Manuel Rodríguez Sur 278',
    aliases: ['M278', 'Subterráneo -1', 'Formación General'],
    access: {
      kind: 'single',
      note: 'Salas de estudio subterráneas (-1), acceso único por Manuel Rodríguez Sur',
    },
  },
  {
    unit: 'Admisión UDP',
    street: 'Av. Manuel Rodríguez Sur 333',
    aliases: ['M333', 'Admisiones', 'Oficina de Admisión'],
    access: { kind: 'single' },
  },
]
