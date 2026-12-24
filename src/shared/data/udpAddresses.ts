// Guía del estudiante UDP 2026, pp. 44–45. Fuentes adicionales en
// docs/referencia/repositorio.md. Las direcciones nunca asignan pines ni perímetros.
export interface CampusAddress {
  street: string
  aliases: string[]
  // Solo la dirección principal abre la ficha general de la facultad.
  faculty?: string
  unit?: string
  parent?: string
  campus?: string
}

export const udpAddresses: CampusAddress[] = [
  {
    faculty: 'ingenieria',
    street: 'Av. Ejército Libertador 441',
    aliases: ['E441', 'FIC', 'Ingeniería Vespertina'],
  },
  { faculty: 'medicina', street: 'Av. Ejército Libertador 233', aliases: ['E233', 'Medicina 2'] },
  { faculty: 'psicologia', street: 'Vergara 275', aliases: ['V275'] },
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
      'Escuela Vespertina de Administración y Negocios',
    ],
  },
  { faculty: 'derecho', street: 'República 105', aliases: ['R105'] },
  {
    faculty: 'postgrado-derecho',
    street: 'República 112',
    aliases: ['R112', 'Decanato Derecho', 'Posgrado Derecho'],
  },
  { faculty: 'arquitectura', street: 'República 180', aliases: ['R180', 'FAAD'] },
  { faculty: 'comunicacion', street: 'Vergara 240', aliases: ['V240', 'FCL'] },
  {
    faculty: 'ciencias-sociales',
    street: 'Av. Ejército Libertador 333',
    aliases: ['E333', 'FCSH', 'Ciencias Sociales y Humanidades'],
  },
  { faculty: 'educacion', street: 'Vergara 210', aliases: ['V210', 'Educación 1'] },
  { faculty: 'biblioteca', street: 'Vergara 324', aliases: ['V324', 'BNP', 'Biblioteca Central'] },
  {
    faculty: 'economia',
    street: 'Av. Santa Clara 797',
    aliases: [
      'FAE',
      'FEE',
      'Administración y Economía',
      'Ciudad Empresarial',
      'Pregrado',
      'Posgrado',
      'Canchas',
    ],
  },
  { faculty: 'aulario', street: 'Av. Ejército Libertador 326', aliases: ['E326'] },
  {
    faculty: 'filosofia',
    street: 'Av. Ejército Libertador 260',
    aliases: ['E260', 'Casona Posgrados', 'Casona Postgrados'],
  },
  {
    faculty: 'deportes',
    street: 'Av. Manuel Rodríguez Sur 361',
    aliases: ['M361', 'Centro Deportivo', 'Gimnasio'],
  },
  {
    faculty: 'dti',
    street: 'Av. Manuel Rodríguez Sur 333',
    aliases: ['DTI', 'Tecnologías de Información'],
  },
  { faculty: 'comercio', street: 'Av. Ejército Libertador 306', aliases: ['E306'] },
  {
    unit: 'Edificio Vergara · FIC',
    parent: 'ingenieria',
    street: 'Vergara 432',
    aliases: ['V432'],
  },
  { unit: 'Casona · FIC', parent: 'ingenieria', street: 'Vergara 460', aliases: ['V460'] },
  {
    unit: 'Laboratorios de Medicina',
    parent: 'medicina',
    street: 'Av. Ejército Libertador 141',
    aliases: ['E141', 'Medicina 1', 'E141A', 'E141B'],
  },
  { unit: 'Decanato de Psicología', parent: 'psicologia', street: 'Grajales 1898', aliases: [] },
  { unit: 'Clínica Psicológica', parent: 'psicologia', street: 'Grajales 1775', aliases: [] },
  {
    unit: 'Clínica Odontológica',
    parent: 'salud',
    street: 'Av. Ejército Libertador 219',
    aliases: ['E219', 'Clínica Dental'],
  },
  {
    unit: 'Laboratorios FAAD',
    parent: 'arquitectura',
    campus: 'republica',
    street: 'Salvador Sanfuentes 2221',
    aliases: ['Pañol'],
  },
  { unit: 'Educación 2', parent: 'educacion', street: 'Vergara 249', aliases: ['V249'] },
  {
    unit: 'Centro de Desarrollo Cognitivo',
    parent: 'educacion',
    street: 'Grajales 1746',
    aliases: ['CDC'],
  },
  { unit: 'Casa Central', street: 'Av. Manuel Rodríguez Sur 415', aliases: ['M415', 'Rectoría'] },
  {
    unit: 'Edificio Administrativo',
    street: 'Av. Manuel Rodríguez Sur 343',
    aliases: ['M343', 'Bienestar Estudiantil', 'Servicio Atención Psicológica'],
  },
  {
    unit: 'Estudios Generales',
    street: 'Av. Ejército Libertador 278',
    aliases: ['E278', 'E278A', 'E278B'],
  },
  { unit: 'Admisión UDP', street: 'Av. Manuel Rodríguez Sur 333', aliases: ['Admisiones'] },
]
