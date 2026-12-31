import { describe, expect, it } from 'vitest'
import { FACULTIES } from '@/shared/data/campusData'
import { udpAddresses } from '@/shared/data/udpAddresses'
import { sampleRows } from '@/shared/utils/indoor/sampleBuilding'
import { searchPlaces } from './placeSearch'

const search = (q: string) => searchPlaces(FACULTIES, [], q, 'es')

describe('Directorio UDP', () => {
  it('incluye el catálogo verificado de direcciones y cubre cada ficha inicial', () => {
    expect(new Set(udpAddresses.map((a) => a.street)).size).toBe(32)
    expect(udpAddresses.flatMap((a) => (a.faculty ? [a.faculty] : [])).sort()).toEqual(
      FACULTIES.map((f) => f.id).sort(),
    )
    for (const entry of udpAddresses) {
      const matches = search(entry.street)
      expect(
        matches.some(
          (r) =>
            r.address === entry.street &&
            (entry.unit ? r.title === entry.unit : r.faculty?.id === entry.faculty),
        ),
        entry.street,
      ).toBe(true)
    }
  })
  it.each([
    ['FIC', 'ingenieria'],
    ['ejercito 441', 'ingenieria'],
    ['Av. Ejército Libertador N° 441', 'ingenieria'],
    ['E441', 'ingenieria'],
    ['vergara324', 'biblioteca'],
    ['324 Vergara UDP', 'biblioteca'],
    ['BNP', 'biblioteca'],
    ['Manuel Rodriguez 253', 'salud'],
    ['M253A', 'salud'],
    ['Santa Clara 797', 'economia'],
    ['República 112', 'postgrado-derecho'],
    ['FAAD', 'arquitectura'],
    ['DTI', 'dti'],
    ['Ejército 141', 'medicina'],
    ['Ejército 233', 'medicina-salud'],
    ['V210', 'educacion'],
    ['Rodríguez Sur 361', 'deportes'],
    ['306', 'comercio'],
    ['Aulario 2', 'comercio'],
    ['Massi-Lab', 'comercio'],
    ['Aulario 1', 'aulario'],
    ['Grajales 1746', 'cdc'],
    ['CDC', 'cdc'],
    ['Grajales 1736', 'auditoria'],
    ['Escuela de Auditoría', 'auditoria'],
    ['Grajales 1775', 'clinica-psicologica'],
    ['Clínica Psicológica', 'clinica-psicologica'],
    ['Grajales 1898', 'decanato-psicologia'],
    ['Decanato de Psicología', 'decanato-psicologia'],
    ['FACSyO', 'salud'],
    ['Biblioteca LEA', 'educacion'],
    ['FAE', 'economia'],
    ['Ciencias Sociales y Humanidades', 'ciencias-sociales'],
    ['Casona de Posgrado', 'filosofia'],
  ])('encuentra %s', (q, id) => {
    expect(search(q)[0]?.faculty?.id).toBe(id)
  })
  it('indexa los accesos adicionales y sedes anexas verificadas', () => {
    expect(search('Ejército 412')[0]?.title).toBe('Casa Central (Fachada Ejército)')
    expect(search('Manuel Rodríguez 278')[0]?.title).toBe('Salas de Estudio Subterráneas')
    expect(search('Grajales 1736')[0]?.title).toBe('Escuela de Auditoría')
    expect(search('Auditorio SSF')[0]?.address).toBe('Salvador Sanfuentes 2221')
  })
  it('no confunde FIC con oficina ni edificio', () => {
    for (const q of ['FIC', 'F.I.C.', 'fic udp']) {
      expect(
        search(q)
          .map((r) => r.address)
          .sort(),
      ).toEqual(['Av. Ejército Libertador 441', 'Vergara 432', 'Vergara 460'])
    }
  })
  it('ordena la calle por numeración y distingue DTI de Admisión', () => {
    expect(search('vergara').map((r) => r.address)).toEqual(
      [210, 240, 249, 275, 324, 432, 460].map((n) => 'Vergara ' + n),
    )
    expect(search('manuel rodriguez 333').map((r) => r.title)).toEqual([
      'Oficina DTI',
      'Admisión UDP',
    ])
    expect(search('vergara 999')).toEqual([])
  })
  it('muestra el edificio exacto una vez con nombre, calle o alias', () => {
    const { building } = sampleRows('ingenieria')
    for (const q of ['V432', 'Vergara 432', 'fic 432', 'Torre Norte']) {
      const hits = searchPlaces(FACULTIES, [{ ...building, aliases: ['Torre Norte'] }], q, 'es')
      expect(hits).toHaveLength(1)
      expect(hits[0].building?.id).toBe(building.id)
    }
  })
  it('no redirige a la sede principal cuando falta la huella o pertenece a otra facultad', () => {
    const { building } = sampleRows('derecho')
    const result = searchPlaces(FACULTIES, [building], 'fic 432', 'es')[0]
    expect(result.faculty).toBeUndefined()
    expect(result.building).toBeUndefined()
    expect(result.address).toBe('Vergara 432')
    expect(result).not.toHaveProperty('url')
    expect(search('E278B')[0].title).toBe('Estudios Generales')
  })
  it('limita el menú lateral a fichas navegables incluso con búsqueda', () => {
    expect(searchPlaces(FACULTIES, [], 'fic', 'es', 'faculties').map((r) => r.faculty?.id)).toEqual(
      ['ingenieria'],
    )
    expect(searchPlaces(FACULTIES, [], 'Admisión', 'es', 'faculties')).toEqual([])
    expect(search('').every((r) => r.faculty)).toBe(true)
  })
  it('encuentra facultades con doble acceso al buscar por cualquiera de sus calles', () => {
    const inLugares = (q: string) => searchPlaces(FACULTIES, [], q, 'es', 'faculties')
    const ejercitoLugares = inLugares('ejercito')
    expect(ejercitoLugares.find((r) => r.faculty?.id === 'biblioteca')?.address).toBe(
      'Av. Ejército Libertador 333',
    )
    expect(ejercitoLugares.find((r) => r.faculty?.id === 'salud')?.address).toBe(
      'Av. Ejército Libertador 278',
    )
    const grajalesLugares = inLugares('grajales')
    expect(grajalesLugares.find((r) => r.faculty?.id === 'salud')?.address).toBe('Grajales 1727')
    expect(grajalesLugares.find((r) => r.faculty?.id === 'comercio')?.address).toBe('Grajales 1760')
    expect(inLugares('rinconada').find((r) => r.faculty?.id === 'economia')?.address).toBe(
      'La Rinconada 4750',
    )
    // En el buscador del mapa también aparece Biblioteca al buscar por Ejército.
    expect(search('ejercito').some((r) => r.faculty?.id === 'biblioteca')).toBe(true)
  })
  it('encuentra cada dirección secundaria bajo su ficha y conserva el número para copiar', () => {
    const directory = (q: string) => searchPlaces(FACULTIES, [], q, 'es', 'faculties')
    for (const entry of udpAddresses.filter((a) => a.parent)) {
      const hits = directory(entry.street)
      expect(hits, entry.street).toHaveLength(1)
      expect(hits[0].faculty?.id).toBe(entry.parent)
      expect(hits[0].address).toBe(entry.street)
    }
    for (const q of ['V432', 'Belgrano 432', 'FIC 432', '432']) {
      expect(directory(q)[0]).toMatchObject({
        faculty: { id: 'ingenieria' },
        address: 'Vergara 432',
      })
    }
    expect(directory('FIC')[0].address).toContain('441')
    expect(directory('Vergara').filter((r) => r.faculty?.id === 'ingenieria')).toHaveLength(1)
    expect(directory('Estudios Generales')).toEqual([])
  })
  it('busca anexos por el código o la calle sin mover la ubicación al edificio principal', () => {
    const { building } = sampleRows('ingenieria')
    const study = { ...building, id: 'study', name: 'Salas de Estudio', short_name: 'V432-SE' }
    const astro = { ...building, id: 'astro', name: 'Astronomía', short_name: 'V432-ASTRO' }
    for (const q of [
      'sala de estudio',
      'salas de estudio',
      'Vergara 432 S',
      'V432-SE',
      'Vergara 432 SE',
    ]) {
      const results = searchPlaces(FACULTIES, [building, study, astro], q, 'es')
      expect(results[0]?.building?.id, q).toBe('study')
      expect(results.some((r) => r.building?.id === 'astro')).toBe(false)
    }
    expect(
      searchPlaces(FACULTIES, [building, study, astro], 'Vergara 432', 'es').map(
        (r) => r.building?.id,
      ),
    ).toEqual([building.id, 'astro', 'study'])
  })
  it('respeta las altas y bajas del catálogo y busca en ambos idiomas', () => {
    const custom = {
      ...FACULTIES[0],
      id: 'nuevo',
      name: 'Centro de Música',
      name_en: 'Music Center',
    }
    expect(searchPlaces([custom], [], 'musica', 'en')[0].title).toBe('Music Center')
    expect(searchPlaces([custom], [], 'vergara 324', 'en')).toEqual([])
  })
})
