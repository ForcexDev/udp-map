import { describe, expect, it } from 'vitest'
import { ringArea } from '@/shared/utils/indoor/projection'
import type { SceneBuilding } from './explodedView'
import { buildFacadePrisms, insetRing } from './facade'

const square = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 20, y: 10 },
  { x: 0, y: 10 },
]
const building: SceneBuilding = {
  id: 'b',
  footprint: square,
  levels: [-1, 1, 2, 3, 4, 5],
  heightM: 20,
}
const top = (roof: 'flat' | 'mansard' | 'hip') =>
  Math.max(...buildFacadePrisms(building, { dark: false, roof }).map((p) => p.height))

describe('insetRing', () => {
  it('encoge igual en los dos sentidos del anillo', () => {
    for (const ring of [square, [...square].reverse()]) {
      expect(Math.abs(ringArea(insetRing(ring, 1)!))).toBeCloseTo(18 * 8)
    }
  })

  it('no se da la vuelta si el edificio es más angosto que el retranqueo', () => {
    expect(insetRing(square, 6)).toBeNull()
  })

  it('respeta los rincones de una planta en L', () => {
    const l = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]
    expect(insetRing(l, 1)![3]).toEqual({ x: 9, y: 9 })
  })
})

describe('buildFacadePrisms', () => {
  it('la mansarda es la última planta: no hace más alto el edificio', () => {
    expect(top('mansard')).toBeLessThan(20.5)
    expect(top('flat')).toBeLessThan(20.5)
    expect(top('hip')).toBeGreaterThan(20.5)
  })

  it('no dibuja subterráneos ni edificios que solo tienen subterráneo', () => {
    const prisms = buildFacadePrisms(building, { dark: false })
    expect(Math.min(...prisms.map((p) => p.base))).toBe(0)
    expect(buildFacadePrisms({ ...building, levels: [-1] }, { dark: false })).toEqual([])
  })

  it('el frontis modelado se pega al lado que mira a la calle', () => {
    for (const footprint of [square, [...square].reverse()]) {
      const e441 = { ...building, id: 'ingenieria-e441-original', footprint }
      const xs = buildFacadePrisms(e441, { dark: false, roof: 'mansard' }).flatMap((p) =>
        p.rings.flat().map((v) => v.x),
      )
      // Ejército queda al este: las cornisas salen por ahí y no por el oeste.
      expect(Math.max(...xs)).toBeGreaterThan(20.6)
      expect(Math.min(...xs)).toBeGreaterThan(-0.3)
    }
  })

  it('cada pieza lleva su edificio, que es lo que abre la ficha al tocarla', () => {
    const prisms = buildFacadePrisms(building, { dark: true, roof: 'mansard' })
    expect(prisms.every((p) => p.props?.buildingId === 'b')).toBe(true)
  })
})
