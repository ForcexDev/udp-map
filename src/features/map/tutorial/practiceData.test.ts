import { describe, expect, it } from 'vitest'
import type { Faculty } from '@/shared/types/database'
import { isPointInPolygon } from '@/shared/utils/geo'
import { pinesEnFacultad, pinesPractica } from './practiceData'

function makeFaculty(polygon: Faculty['polygon']): Faculty {
  return {
    id: 'test-fac',
    campus_id: 'ejercito',
    name: 'Facultad de Prueba',
    name_en: 'Test Faculty',
    short_name: 'FP',
    color: '#d1232a',
    description: null,
    lat: -33.45,
    lng: -70.66,
    polygon,
    created_at: new Date().toISOString(),
  } as unknown as Faculty
}

describe('pinesEnFacultad', () => {
  it('mantiene todos los pines dentro de un polígono rectangular estrecho', () => {
    const poly: NonNullable<Faculty['polygon']> = {
      type: 'Polygon',
      coordinates: [
        [
          [-70.6602, -33.4501],
          [-70.6598, -33.4501],
          [-70.6598, -33.4496],
          [-70.6602, -33.4496],
          [-70.6602, -33.4501],
        ],
      ],
    }
    const fac = makeFaculty(poly)
    const moved = pinesEnFacultad(pinesPractica(), fac)
    for (const p of moved) {
      expect(p.faculty_id).toBe('test-fac')
      expect(isPointInPolygon({ lat: p.lat, lng: p.lng }, poly)).toBe(true)
    }
  })

  it('cuando la facultad no tiene polígono, centra el pin protagónico en la chincheta', () => {
    const fac = makeFaculty(null)
    const moved = pinesEnFacultad(pinesPractica(), fac)
    expect(moved[0].lat).toBe(fac.lat)
    expect(moved[0].lng).toBe(fac.lng)
  })
})
