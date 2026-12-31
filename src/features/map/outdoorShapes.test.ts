import { describe, expect, it } from 'vitest'
import type { OutdoorElement } from '@/shared/types/database'
import { makeProjection } from '@/shared/utils/indoor/projection'
import { isPointInPolygon } from '@/shared/utils/geo'
import { outdoorShapes } from './outdoorShapes'
import { visibleOutdoorElements } from './outdoorLayers'
import { elementShadow } from './shadows'

const plane = makeProjection({ lng: -70.661, lat: -33.4527 })
const at = (x: number, y: number) => plane.toLngLat({ x, y })

function element(over: Partial<OutdoorElement>): OutdoorElement {
  return {
    id: 'e',
    faculty_id: 'ingenieria',
    kind: 'tree',
    geometry: { type: 'Point', coordinates: at(0, 0) },
    base_m: 0,
    height_m: 6,
    size_m: 2,
    color: null,
    sort_order: 0,
    ...over,
  }
}

const top = (el: OutdoorElement) =>
  Math.max(...outdoorShapes(el).solid.map((f) => Number(f.properties?.height)))

describe('outdoorShapes', () => {
  it('cada elemento llega exactamente a su altura declarada', () => {
    const line = { type: 'LineString' as const, coordinates: [at(0, 0), at(4, 0)] }
    const ring = [at(0, 0), at(8, 0), at(8, 6), at(0, 6), at(0, 0)]
    const polygon = { type: 'Polygon' as const, coordinates: [ring] }
    for (const el of [
      element({ kind: 'tree' }),
      element({ kind: 'palm' }),
      element({ kind: 'lamp' }),
      element({ kind: 'bin' }),
      element({ kind: 'bench', geometry: line }),
      element({ kind: 'fence', geometry: line }),
      element({ kind: 'wall', geometry: line }),
      element({ kind: 'stairs', geometry: line }),
      element({ kind: 'ramp', geometry: line }),
      element({ kind: 'planter', geometry: polygon }),
      element({ kind: 'canopy', geometry: polygon }),
    ]) {
      expect(top(el), el.kind).toBeCloseTo(6)
    }
  })

  it('la escalera sube del primer punto al último', () => {
    const { solid } = outdoorShapes(
      element({
        kind: 'stairs',
        geometry: { type: 'LineString', coordinates: [at(0, 0), at(6, 0)] },
        height_m: 3.4,
      }),
    )
    const lngOf = (i: number) => solid[i].geometry.coordinates[0][0][0]
    expect(lngOf(solid.length - 1)).toBeGreaterThan(lngOf(0))
    expect(solid[solid.length - 1].properties?.height).toBeGreaterThan(solid[0].properties?.height)
  })

  it('ninguna viga cruza por dentro de una abertura de la cubierta', () => {
    const hole = [at(4, 4), at(7, 4), at(7, 7), at(4, 7), at(4, 4)]
    const { solid } = outdoorShapes(
      element({
        kind: 'canopy',
        geometry: {
          type: 'Polygon',
          coordinates: [[at(0, 0), at(12, 0), at(12, 12), at(0, 12), at(0, 0)], hole],
        },
      }),
    )
    const [lng, lat] = at(5.5, 5.5)
    expect(solid.some((f) => isPointInPolygon({ lng, lat }, f.geometry))).toBe(false)
  })

  it('retira el patio solo al mirar otra planta de su facultad', () => {
    const all = [element({}), element({ faculty_id: 'medicina' })]
    expect(visibleOutdoorElements(all, 'ingenieria', null)).toHaveLength(2)
    expect(visibleOutdoorElements(all, 'ingenieria', 1)).toHaveLength(2)
    expect(visibleOutdoorElements(all, 'ingenieria', 3)).toEqual([all[1]])
  })

  it('omite los volúmenes 3D cuando includeSolid es false pero conserva la planta 2D', () => {
    const shapes = outdoorShapes(element({ kind: 'tree' }), false, { includeSolid: false })
    expect(shapes.flat.length).toBeGreaterThan(0)
    expect(shapes.solid).toHaveLength(0)
  })

  it('mantiene acotado el presupuesto de prismas y sombras en árboles, palmeras y rejas', () => {
    const tree = element({ kind: 'tree', height_m: 8, size_m: 3 })
    const palm = element({ kind: 'palm', height_m: 9, size_m: 3.3 })
    const fence = element({
      kind: 'fence',
      geometry: { type: 'LineString', coordinates: [at(0, 0), at(10, 0)] },
      height_m: 2.2,
    })
    expect(outdoorShapes(tree).solid.length).toBeLessThanOrEqual(18)
    expect(elementShadow(tree).length).toBeLessThanOrEqual(16)
    expect(outdoorShapes(palm).solid.length).toBeLessThanOrEqual(35)
    expect(outdoorShapes(fence).solid.length).toBeLessThanOrEqual(24)
  })
})
