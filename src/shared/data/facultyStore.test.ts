import { describe, expect, it } from 'vitest'
import { facultyLabelsGeoJSON, publishFaculties, shortFacultyLabel } from './facultyStore'
import { FACULTIES } from './campusData'

describe('facultyLabelsGeoJSON', () => {
  it('acorta el prefijo de facultad en español e inglés', () => {
    expect(shortFacultyLabel('Facultad de Ingeniería y Ciencias')).toBe('Ingeniería y Ciencias')
    expect(shortFacultyLabel('Faculty of Engineering and Sciences')).toBe(
      'Engineering and Sciences',
    )
    expect(shortFacultyLabel('Biblioteca Nicanor Parra')).toBe('Biblioteca Nicanor Parra')
  })

  it('deriva las etiquetas solo de facultades con polígono trazado', () => {
    const original = FACULTIES.map((f) => ({ ...f }))
    try {
      const poly = {
        type: 'Polygon' as const,
        coordinates: [
          [
            [-70.6615, -33.453],
            [-70.6606, -33.453],
            [-70.6606, -33.4523],
            [-70.6615, -33.4523],
            [-70.6615, -33.453],
          ],
        ],
      }
      publishFaculties(
        original.map((f) => (f.id === 'ingenieria' ? { ...f, polygon: poly } : { ...f, polygon: null })),
      )
      const es = facultyLabelsGeoJSON('es')
      expect(es.features).toHaveLength(1)
      expect(es.features[0].properties).toEqual({
        faculty_id: 'ingenieria',
        label: 'Ingeniería y Ciencias',
      })
      const en = facultyLabelsGeoJSON('en')
      expect(en.features[0].properties?.label).toBe('Engineering and Sciences')
    } finally {
      publishFaculties(original)
    }
  })
})
