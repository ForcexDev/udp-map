import { describe, expect, it } from 'vitest'
import type { Area } from '@/shared/types/database'
import { localProjection, rectangleFrom } from '@/shared/utils/geometry'
import { ROOM_SIZE_PRESETS, suggestRoomBox } from './suggestRoomBox'

const ORIGIN: [number, number] = [-70.661, -33.452]
const proj = localProjection(ORIGIN[1], ORIGIN[0])

function makeArea(id: string, x: number, y: number, w: number, h: number, overrides: Partial<Area> = {}): Area {
  return {
    id,
    faculty_id: 'ingenieria',
    building_id: 'e441',
    floor: 1,
    kind: 'other',
    custom_kind: null,
    name: id,
    polygon: rectangleFrom(proj.toPosition({ x, y }), w, h, 0),
    color: null,
    sort_order: 0,
    ...overrides,
  }
}

describe('suggestRoomBox', () => {
  const building = rectangleFrom(ORIGIN, 40, 20, 0)

  it('usa tamaño base centrado cuando no hay vecinos cercanos', () => {
    const pin = proj.toPosition({ x: 20, y: 10 })
    const res = suggestRoomBox({
      pin,
      categoryId: 'sala',
      buildingFootprint: building,
      buildingId: 'e441',
      floor: 1,
      areas: [],
    })
    expect(res.fit).toBe('default')
    expect(res.widthM).toBeCloseTo(ROOM_SIZE_PRESETS.sala.defaultW, 1)
    expect(res.heightM).toBeCloseTo(ROOM_SIZE_PRESETS.sala.defaultH, 1)
  })

  it('se pega al vecino cercano y NO crea un bloque gigante hacia el espacio abierto', () => {
    // Sala vecina a la derecha (x = 12..18); a la izquierda todo vacío hasta x = 0.
    const rightNeighbor = makeArea('vecina-der', 12, 6, 6, 8)
    const pin = proj.toPosition({ x: 10.5, y: 10 })
    const res = suggestRoomBox({
      pin,
      categoryId: 'sala',
      buildingFootprint: building,
      buildingId: 'e441',
      floor: 1,
      areas: [rightNeighbor],
    })
    expect(res.fit).toBe('anchored')
    expect(res.widthM).toBeCloseTo(ROOM_SIZE_PRESETS.sala.defaultW, 1)
    expect(res.widthM).toBeLessThanOrEqual(ROOM_SIZE_PRESETS.sala.maxW)
  })

  it('se encaja exacto entre dos salas vecinas si el hueco es razonable', () => {
    const left = makeArea('izq', 5, 6, 4, 8) // borde derecho en x = 9
    const right = makeArea('der', 16, 6, 4, 8) // borde izquierdo en x = 16 (hueco = 7 m)
    const pin = proj.toPosition({ x: 12.5, y: 10 })
    const res = suggestRoomBox({
      pin,
      categoryId: 'sala',
      buildingFootprint: building,
      buildingId: 'e441',
      floor: 1,
      areas: [left, right],
    })
    expect(res.fit).toBe('between')
    expect(res.widthM).toBeCloseTo(7, 1)
  })

  it('ignora áreas exteriores y apunta la puerta hacia un pasillo cercano', () => {
    const patio = makeArea('patio', 11, 5, 1, 10, {
      building_id: null,
      floor: null,
      kind: 'courtyard',
    })
    const corridor = makeArea('pasillo', 10, 14, 20, 3, { kind: 'corridor' })
    const pin = proj.toPosition({ x: 20, y: 10 })
    const res = suggestRoomBox({
      pin,
      categoryId: 'bano',
      buildingFootprint: building,
      buildingId: 'e441',
      floor: 1,
      areas: [patio, corridor],
    })
    expect(res.widthM).toBeCloseTo(ROOM_SIZE_PRESETS.bano.defaultW, 1)
    expect(res.doorAt).not.toBeNull()
    const doorXY = proj.toXY(res.doorAt!)
    // El pasillo está en y = 14..17 (sur/norte según +y), así que la puerta cae en el borde +y.
    expect(doorXY.y).toBeGreaterThan(10)
  })
})
