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

  it('deriva etiquetas, compactLabel y sortKey por área solo de facultades con polígono', () => {
    const original = FACULTIES.map((f) => ({ ...f }))
    try {
      // Lote grande (~6500 m², ~80 m de lado): cabe el nombre completo sin abreviar.
      const largePoly = {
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
      // Lote compacto (~300 m², ~17 m de lado): nombre largo usa `short_name` editable.
      const smallPoly = {
        type: 'Polygon' as const,
        coordinates: [
          [
            [-70.66017, -33.45085],
            [-70.66, -33.45085],
            [-70.66, -33.45068],
            [-70.66017, -33.45068],
            [-70.66017, -33.45085],
          ],
        ],
      }
      publishFaculties(
        original.map((f) => {
          if (f.id === 'ingenieria') return { ...f, polygon: largePoly }
          if (f.id === 'cdc') return { ...f, polygon: smallPoly }
          return { ...f, polygon: null }
        }),
      )

      const es = facultyLabelsGeoJSON('es')
      expect(es.features).toHaveLength(2)

      const fic = es.features.find((f) => f.properties?.faculty_id === 'ingenieria')
      const cdc = es.features.find((f) => f.properties?.faculty_id === 'cdc')

      expect(fic?.properties).toMatchObject({
        faculty_id: 'ingenieria',
        label: 'Ingeniería y Ciencias',
        compactLabel: 'Ingeniería y Ciencias',
      })
      expect(cdc?.properties).toMatchObject({
        faculty_id: 'cdc',
        label: 'Centro de Desarrollo Cognitivo',
        compactLabel: 'CDC',
      })
      // Mayor superficie → sortKey más negativo (mayor prioridad en colisiones MapLibre).
      expect(Number(fic?.properties?.sortKey)).toBeLessThan(Number(cdc?.properties?.sortKey))

      const en = facultyLabelsGeoJSON('en')
      const ficEn = en.features.find((f) => f.properties?.faculty_id === 'ingenieria')
      expect(ficEn?.properties?.label).toBe('Engineering and Sciences')
      expect(ficEn?.properties?.compactLabel).toBe('Engineering and Sciences')
    } finally {
      publishFaculties(original)
    }
  })
})
