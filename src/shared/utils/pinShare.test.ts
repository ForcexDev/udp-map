import { describe, expect, it } from 'vitest'
import { buildPinShareText } from './pinShare'

describe('buildPinShareText', () => {
  it('incluye tipo, categoría, título, fecha, ubicación, descripción y cierre en eventos', () => {
    const text = buildPinShareText({
      type: 'event',
      title: 'Feria de Innovación FIC',
      description: '  Formación académica, redes profesionales y nuevas ideas.  ',
      typeLabel: 'Evento',
      categoryName: 'Feria',
      eventDate: '26 dic, 10:00 - 18:00',
      locationParts: ['Facultad de Ingeniería y Ciencias', 'Piso 2'],
      ctaLabel: 'Ver en UDP Map:',
    })

    expect(text).toBe(
      [
        'Evento · Feria',
        'Feria de Innovación FIC',
        '26 dic, 10:00 - 18:00 · Facultad de Ingeniería y Ciencias · Piso 2',
        'Formación académica, redes profesionales y nuevas ideas.',
        'Ver en UDP Map:',
      ].join('\n'),
    )
  })

  it('evita duplicar la facultad si coincide con el título del pin', () => {
    const text = buildPinShareText({
      type: 'place',
      title: 'Biblioteca Nicanor Parra',
      description: null,
      typeLabel: 'Lugar',
      categoryName: 'Biblioteca',
      locationParts: ['Biblioteca Nicanor Parra', 'Piso 1'],
      ctaLabel: 'Ver en UDP Map:',
    })

    expect(text).toBe(
      ['Lugar · Biblioteca', 'Biblioteca Nicanor Parra', 'Piso 1', 'Ver en UDP Map:'].join('\n'),
    )
  })

  it('recorta descripciones muy largas con puntos suspensivos', () => {
    const longDesc = 'a'.repeat(240)
    const text = buildPinShareText({
      type: 'report',
      title: 'Food truck afuera de FIC',
      description: longDesc,
      typeLabel: 'Reporte',
      categoryName: 'Food truck',
      ctaLabel: 'Ver en UDP Map:',
    })

    const lines = text.split('\n')
    expect(lines[0]).toBe('Reporte · Food truck')
    expect(lines[1]).toBe('Food truck afuera de FIC')
    expect(lines[2].length).toBeLessThanOrEqual(180)
    expect(lines[2].endsWith('…')).toBe(true)
    expect(lines[3]).toBe('Ver en UDP Map:')
  })
})
