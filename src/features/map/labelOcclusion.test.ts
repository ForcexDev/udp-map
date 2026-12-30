import { describe, expect, it } from 'vitest'
import type { Polygon } from 'geojson'
import { makeProjection } from '@/shared/utils/indoor/projection'
import { occludedLabels } from './labelOcclusion'

const plane = makeProjection({ lng: -70.661, lat: -33.4527 })
/** Cuadrado de 10 m centrado a `east` metros. */
const block = (east: number): Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [-5, -5],
      [5, -5],
      [5, 5],
      [-5, 5],
      [-5, -5],
    ].map(([x, y]) => plane.toLngLat({ x: east + x, y })),
  ],
})
const tower = { id: 'tower', polygon: block(20), heightM: 20 }
const back = { id: 'back', polygon: block(0) }

/** Cámara a `east` metros del centro y `altitudeM` de alto. */
const from = (east: number, altitudeM: number) => {
  const [lng, lat] = plane.toLngLat({ x: east, y: 0 })
  return { lng, lat, altitudeM }
}

describe('occludedLabels', () => {
  it('tapa el nombre que queda detrás, no el del edificio de delante', () => {
    expect(occludedLabels([back, tower], [tower], from(100, 60))).toEqual(['back'])
  })

  it('lo devuelve al girar al otro lado o al mirar desde arriba', () => {
    expect(occludedLabels([back], [tower], from(-100, 60))).toEqual([])
    expect(occludedLabels([back], [tower], from(60, 100))).toEqual([])
    expect(occludedLabels([back], [tower], from(0, 100))).toEqual([])
  })

  it('un edificio bajo no tapa lo que se ve por encima', () => {
    const low = { ...tower, heightM: 4 }
    expect(occludedLabels([back], [low], from(100, 60))).toEqual([])
  })
})
