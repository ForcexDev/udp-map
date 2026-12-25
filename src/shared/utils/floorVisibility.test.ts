import { describe, expect, it } from 'vitest'
import {
  areaVisibleOnFloor,
  compareHorizontalFloor,
  floorRangesOverlap,
  formatFloorRange,
  normalizeFloorRange,
  pinCoversFloor,
  pinFloorBadge,
  pinVisibleOnFloor,
  preferredPinFloor,
} from './floorVisibility'

// La planta es un contexto de FACULTAD: elegir el 2 enseña el segundo piso de
// todos sus edificios a la vez, y deja fuera lo que no esté en él.

const FIC = 'ingenieria'

describe('compareHorizontalFloor', () => {
  it('ordena pisos positivos primero (P1, P2…) y luego subterráneos bajando (S1, S2…)', () => {
    expect([-3, -2, -1, 1, 2, 3, 4].sort(compareHorizontalFloor)).toEqual([
      1, 2, 3, 4, -1, -2, -3,
    ])
    expect([5, 1, -2, 3, -1].sort(compareHorizontalFloor)).toEqual([1, 3, 5, -1, -2])
    expect([-3, -1, -2].sort(compareHorizontalFloor)).toEqual([-1, -2, -3])
  })
})

describe('normalizeFloorRange', () => {
  it('limpia floorTo cuando el pin es exterior o repite el mismo piso', () => {
    expect(normalizeFloorRange(null, 2)).toEqual({ floor: null, floorTo: null })
    expect(normalizeFloorRange(2, 2)).toEqual({ floor: 2, floorTo: null })
    expect(normalizeFloorRange(-1, null)).toEqual({ floor: -1, floorTo: null })
  })

  it('ordena extremos invertidos de menor a mayor', () => {
    expect(normalizeFloorRange(-1, -2)).toEqual({ floor: -2, floorTo: -1 })
    expect(normalizeFloorRange(5, 1)).toEqual({ floor: 1, floorTo: 5 })
    expect(normalizeFloorRange(-2, -1)).toEqual({ floor: -2, floorTo: -1 })
  })
})

describe('pinCoversFloor y floorRangesOverlap', () => {
  it('cubre todas las plantas del rango y nunca coincide con la planta 0', () => {
    const ascensor = { floor: -1, floor_to: 3 }
    expect(pinCoversFloor(ascensor, -1)).toBe(true)
    expect(pinCoversFloor(ascensor, 0)).toBe(false)
    expect(pinCoversFloor(ascensor, 1)).toBe(true)
    expect(pinCoversFloor(ascensor, 2)).toBe(true)
    expect(pinCoversFloor(ascensor, 3)).toBe(true)
    expect(pinCoversFloor(ascensor, 4)).toBe(false)
    expect(pinCoversFloor(ascensor, -2)).toBe(false)
  })

  it('detecta solapes de intervalos cerrados y separa rangos disjuntos', () => {
    expect(floorRangesOverlap({ floor: -2, floor_to: -1 }, { floor: -1, floor_to: 2 })).toBe(true)
    expect(floorRangesOverlap({ floor: -2, floor_to: -1 }, { floor: -2, floor_to: null })).toBe(true)
    expect(floorRangesOverlap({ floor: -2, floor_to: -1 }, { floor: 1, floor_to: 2 })).toBe(false)
    expect(floorRangesOverlap({ floor: null, floor_to: null }, { floor: 1, floor_to: 2 })).toBe(false)
    expect(floorRangesOverlap({ floor: null, floor_to: null }, { floor: null, floor_to: null })).toBe(true)
  })
})

describe('preferredPinFloor, pinFloorBadge y formatFloorRange', () => {
  it('elige el piso más natural al abrir un pin multipiso', () => {
    // Casino Biblioteca (-2 y -1): abre en -1 (más cercano a la calle)
    expect(preferredPinFloor({ floor: -2, floor_to: -1 })).toBe(-1)
    // Ascensor (-1 a 5): abarca planta baja → abre en 1
    expect(preferredPinFloor({ floor: -1, floor_to: 5 })).toBe(1)
    // Auditorio pisos 2 y 3: abre en el inferior (2)
    expect(preferredPinFloor({ floor: 2, floor_to: 3 })).toBe(2)
    expect(preferredPinFloor({ floor: null, floor_to: null })).toBeNull()
  })

  it('genera insignias compactas para marcadores', () => {
    expect(pinFloorBadge(null, null)).toBeNull()
    expect(pinFloorBadge(-1, null)).toBe('S1')
    expect(pinFloorBadge(2, null)).toBe('2')
    expect(pinFloorBadge(-2, -1)).toBe('S2-1')
    expect(pinFloorBadge(-1, -2)).toBe('S2-1')
    expect(pinFloorBadge(1, 5)).toBe('1-5')
    expect(pinFloorBadge(-1, 4)).toBe('S1-4')
  })

  it('formatea texto legible en español respetando etiquetas personalizadas en un solo piso', () => {
    const labelOf = (n: number) => (n === -1 ? 'Zócalo' : n < 0 ? `Subt. ${Math.abs(n)}` : `Piso ${n}`)
    expect(formatFloorRange(null, null, labelOf)).toBeNull()
    expect(formatFloorRange(-1, null, labelOf)).toBe('Zócalo')
    expect(formatFloorRange(-2, -1, labelOf)).toBe('Subt. 1 y 2')
    expect(formatFloorRange(-3, -1, labelOf)).toBe('Subt. 1 a 3')
    expect(formatFloorRange(2, 3, labelOf)).toBe('Pisos 2 y 3')
    expect(formatFloorRange(1, 5, labelOf)).toBe('Pisos 1 a 5')
    expect(formatFloorRange(-1, 4, labelOf)).toBe('Subt. 1 a Piso 4')
  })
})

describe('pinVisibleOnFloor', () => {
  it('sin planta activa se ve todo', () => {
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: 3 }, FIC, null)).toBe(true)
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: null }, FIC, null)).toBe(true)
  })

  it('con el piso 2 puesto, solo los del piso 2 de esa facultad', () => {
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: 2 }, FIC, 2)).toBe(true)
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: 3 }, FIC, 2)).toBe(false)
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: -1 }, FIC, 2)).toBe(false)
  })

  it('un pin multipiso aparece en todas las plantas de su rango y se oculta fuera', () => {
    const casinoBiblio = { faculty_id: FIC, floor: -2, floor_to: -1 }
    expect(pinVisibleOnFloor(casinoBiblio, FIC, null)).toBe(true)
    expect(pinVisibleOnFloor(casinoBiblio, FIC, -2)).toBe(true)
    expect(pinVisibleOnFloor(casinoBiblio, FIC, -1)).toBe(true)
    expect(pinVisibleOnFloor(casinoBiblio, FIC, 1)).toBe(false)
  })

  it('un pin de exterior cuenta como planta baja', () => {
    // A ras de suelo el patio es contexto; desde el segundo piso es ruido.
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: null }, FIC, 1)).toBe(true)
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: null }, FIC, 2)).toBe(false)
    expect(pinVisibleOnFloor({ faculty_id: FIC, floor: null }, FIC, -1)).toBe(false)
  })

  it('los pines de otras facultades no se tocan', () => {
    // Elegir el piso 3 de Ingeniería no puede vaciar el resto del mapa.
    expect(pinVisibleOnFloor({ faculty_id: 'derecho', floor: null }, FIC, 3)).toBe(true)
    expect(pinVisibleOnFloor({ faculty_id: 'derecho', floor: 1 }, FIC, 3)).toBe(true)
    expect(pinVisibleOnFloor({ faculty_id: null, floor: null }, FIC, 3)).toBe(true)
  })
})

describe('areaVisibleOnFloor', () => {
  const defaultFloorOf = () => 1

  it('el exterior se ve siempre, en cualquier planta', () => {
    const patio = { faculty_id: FIC, building_id: null, floor: null }
    for (const floor of [null, 1, 2, -1]) {
      expect(areaVisibleOnFloor(patio, FIC, floor, defaultFloorOf)).toBe(true)
    }
  })

  it('sin planta activa, cada edificio enseña la suya por defecto', () => {
    const baja = { faculty_id: FIC, building_id: 'e441', floor: 1 }
    const tercero = { faculty_id: FIC, building_id: 'e441', floor: 3 }
    expect(areaVisibleOnFloor(baja, FIC, null, defaultFloorOf)).toBe(true)
    expect(areaVisibleOnFloor(tercero, FIC, null, defaultFloorOf)).toBe(false)
  })

  it('con el piso 2 puesto, el piso 2 de todos los edificios', () => {
    const unEdificio = { faculty_id: FIC, building_id: 'e441', floor: 2 }
    const otro = { faculty_id: FIC, building_id: 'v432', floor: 2 }
    expect(areaVisibleOnFloor(unEdificio, FIC, 2, defaultFloorOf)).toBe(true)
    expect(areaVisibleOnFloor(otro, FIC, 2, defaultFloorOf)).toBe(true)
    expect(areaVisibleOnFloor({ ...otro, floor: 1 }, FIC, 2, defaultFloorOf)).toBe(false)
  })

  it('otra facultad se queda en su planta por defecto', () => {
    const ajena = { faculty_id: 'derecho', building_id: 'd1', floor: 1 }
    expect(areaVisibleOnFloor(ajena, FIC, 3, defaultFloorOf)).toBe(true)
    expect(areaVisibleOnFloor({ ...ajena, floor: 3 }, FIC, 3, defaultFloorOf)).toBe(false)
  })
})
