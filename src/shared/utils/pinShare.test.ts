import { describe, expect, it } from 'vitest'
import { buildPinShareText, dedupeIndoorParts } from './pinShare'
import { parseTypedTime } from '@/shared/ui/CustomTimePicker'

describe('buildPinShareText', () => {
  it('arma un mensaje limpio con categoría, título, facultad, fecha, descripción y enlace', () => {
    const text = buildPinShareText({
      type: 'event',
      title: 'Democracia en la era de la IA',
      description: '  1ra Conferencia de Comunicación Política  ',
      typeLabel: 'Evento',
      categoryName: 'Charla',
      facultyName: 'Facultad de Comunicación y Letras',
      eventDate: '14 ene, 09:00 - 16:00',
      url: 'https://udp-map.vercel.app/mapa?pin=abc',
    })

    expect(text).toBe(
      [
        'Charla — Democracia en la era de la IA',
        'Facultad de Comunicación y Letras · 14 ene, 09:00 - 16:00',
        '1ra Conferencia de Comunicación Política',
        '',
        'https://udp-map.vercel.app/mapa?pin=abc',
      ].join('\n'),
    )
  })

  it('usa el tipo como prefijo si no hay categoría y evita repetir facultad igual al título', () => {
    const text = buildPinShareText({
      type: 'place',
      title: 'Biblioteca Nicanor Parra',
      description: null,
      typeLabel: 'Lugar',
      categoryName: null,
      facultyName: 'Biblioteca Nicanor Parra',
      floorLabel: 'Piso 1',
      url: 'https://udp-map.vercel.app/mapa?pin=bnp',
    })

    expect(text).toBe(
      ['Lugar — Biblioteca Nicanor Parra', 'Piso 1', '', 'https://udp-map.vercel.app/mapa?pin=bnp'].join(
        '\n',
      ),
    )
  })

  it('recorta descripciones muy largas con puntos suspensivos', () => {
    const text = buildPinShareText({
      type: 'report',
      title: 'Food truck afuera de FIC',
      description: 'a'.repeat(220),
      typeLabel: 'Reporte',
      categoryName: 'Food truck',
      url: 'https://udp-map.vercel.app/mapa?pin=ft',
    })

    const lines = text.split('\n')
    expect(lines[0]).toBe('Food truck — Food truck afuera de FIC')
    expect(lines[1].length).toBeLessThanOrEqual(160)
    expect(lines[1].endsWith('…')).toBe(true)
    expect(lines[3]).toBe('https://udp-map.vercel.app/mapa?pin=ft')
  })

  it('dedupeIndoorParts quita el edificio si ya está contenido en el nombre de la facultad', () => {
    expect(
      dedupeIndoorParts('Facultad de Comunicación y Letras', ['Comunicación y Letras', 'Subterráneo']),
    ).toEqual(['Subterráneo'])
    expect(
      dedupeIndoorParts('Facultad de Ingeniería y Ciencias', ['Edificio Ejército 441', 'Piso 2']),
    ).toEqual(['Edificio Ejército 441', 'Piso 2'])
  })
})

describe('parseTypedTime', () => {
  it('acepta formatos escritos a mano como 930, 1115, 9:30, 14 y rechaza horas inválidas', () => {
    expect(parseTypedTime('930')).toBe('09:30')
    expect(parseTypedTime('1115')).toBe('11:15')
    expect(parseTypedTime('9:05')).toBe('09:05')
    expect(parseTypedTime('14')).toBe('14:00')
    expect(parseTypedTime('09.45')).toBe('09:45')
    expect(parseTypedTime('')).toBe('')
    expect(parseTypedTime('25:00')).toBeNull()
    expect(parseTypedTime('12:70')).toBeNull()
  })
})
