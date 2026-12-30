import { describe, expect, it } from 'vitest'
import type { Building, BuildingFloor } from '@/shared/types/database'
import { facultyLevels, multiFloorFacultyIds, resolveElevatedPinBuildingId } from './useMapping'

// El selector de plantas es de la FACULTAD, así que ofrece la unión de las
// plantas de sus edificios. Que el Vergara tenga dos subterráneos y los demás
// ninguno no quita que "el subterráneo de la FIC" exista y se pueda mirar.

const building = (id: string, faculty_id: string): Building =>
  ({
    id,
    faculty_id,
    name: id,
    short_name: id,
    aliases: [],
    footprint: { type: 'Polygon', coordinates: [] },
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 0,
    updated_at: '',
  }) as unknown as Building

const floor = (building_id: string, level: number, label: string | null = null): BuildingFloor =>
  ({ building_id, level, label }) as BuildingFloor

const mapping = {
  buildings: [
    building('v432', 'ingenieria'),
    building('e441', 'ingenieria'),
    building('d1', 'derecho'),
  ],
  floors: [
    floor('v432', -2),
    floor('v432', -1),
    floor('v432', 1),
    floor('v432', 2),
    floor('v432', 3),
    floor('e441', 1),
    floor('e441', 2, 'Entrepiso'),
    floor('d1', 7),
  ],
  areas: [],
}

describe('facultyLevels', () => {
  it('une las plantas de todos los edificios, de arriba abajo', () => {
    const levels = facultyLevels(mapping, 'ingenieria').map((l) => l.level)
    expect(levels).toEqual([3, 2, 1, -1, -2])
  })

  it('cuenta cuántos edificios llegan a cada planta', () => {
    const levels = facultyLevels(mapping, 'ingenieria')
    // Al 1 y al 2 llegan los dos; al subterráneo, solo el Vergara.
    expect(levels.find((l) => l.level === 1)?.buildings).toBe(2)
    expect(levels.find((l) => l.level === 2)?.buildings).toBe(2)
    expect(levels.find((l) => l.level === -2)?.buildings).toBe(1)
  })

  it('conserva la etiqueta que alguien le puso a la planta', () => {
    expect(facultyLevels(mapping, 'ingenieria').find((l) => l.level === 2)?.label).toBe('Entrepiso')
  })

  it('no mezcla facultades', () => {
    expect(facultyLevels(mapping, 'derecho').map((l) => l.level)).toEqual([7])
    expect(facultyLevels(mapping, 'inexistente')).toEqual([])
  })
})

describe('multiFloorFacultyIds', () => {
  it('incluye solo facultades con al menos 2 plantas distintas', () => {
    const withSingleFloor = {
      buildings: [
        ...mapping.buildings,
        building('c1', 'clinica'),
        building('c2', 'clinica'),
        building('p1', 'psicologia'),
      ],
      floors: [
        ...mapping.floors,
        // Dos edificios en la misma facultad, ambos solo en piso 1 → 1 sola planta distinta.
        floor('c1', 1),
        floor('c2', 1),
      ],
      areas: [],
    }
    expect(multiFloorFacultyIds(withSingleFloor)).toEqual(['ingenieria'])
  })

  it('reconoce como multipiso una facultad cuyos 2 pisos están repartidos en edificios distintos', () => {
    const split = {
      buildings: [building('a', 'sede'), building('b', 'sede')],
      floors: [floor('a', 1), floor('b', -1)],
      areas: [],
    }
    expect(multiFloorFacultyIds(split)).toEqual(['sede'])
  })
})

describe('resolveElevatedPinBuildingId', () => {
  const footprint = {
    type: 'Polygon' as const,
    coordinates: [
      [
        [-70.6612, -33.4522],
        [-70.6608, -33.4522],
        [-70.6608, -33.4518],
        [-70.6612, -33.4518],
        [-70.6612, -33.4522],
      ],
    ],
  }
  const geoMapping = {
    buildings: [{ ...building('e441', 'ingenieria'), footprint }],
    floors: [floor('e441', 1), floor('e441', 2)],
    areas: [],
  }
  const elevated = new Set(['e441'])

  it('usa building_id cuando ya está guardado', () => {
    expect(
      resolveElevatedPinBuildingId(
        { building_id: 'e441', faculty_id: 'ingenieria', floor: 2, lat: -33.45, lng: -70.66 },
        geoMapping,
        'ingenieria',
        elevated,
      ),
    ).toBe('e441')
  })

  it('deduce el edificio por huella si building_id es null', () => {
    expect(
      resolveElevatedPinBuildingId(
        { building_id: null, faculty_id: 'ingenieria', floor: null, lat: -33.452, lng: -70.661 },
        geoMapping,
        'ingenieria',
        elevated,
      ),
    ).toBe('e441')
  })

  it('eleva un pin de piso 2 rozando la fachada (≤ 15 m) pero deja en suelo uno exterior de piso 1', () => {
    // ~5 m al este del borde derecho (-70.6608)
    expect(
      resolveElevatedPinBuildingId(
        {
          building_id: null,
          faculty_id: 'ingenieria',
          floor: 2,
          lat: -33.452,
          lng: -70.66075,
        },
        geoMapping,
        'ingenieria',
        elevated,
      ),
    ).toBe('e441')
    expect(
      resolveElevatedPinBuildingId(
        {
          building_id: null,
          faculty_id: 'ingenieria',
          floor: 1,
          lat: -33.452,
          lng: -70.66075,
        },
        geoMapping,
        'ingenieria',
        elevated,
      ),
    ).toBeNull()
  })
})
