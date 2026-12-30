import { describe, expect, it } from 'vitest'
import { pinShownAtDetail, type PinDetailContext } from './pinDetail'

const far: PinDetailContext = {
  activeFacultyId: null,
  activeFloor: null,
  selectedPinId: null,
  enterable: new Set(['ingenieria', 'biblioteca']),
  near: false,
  showAll: false,
}
const inside = { ...far, near: true, activeFacultyId: 'ingenieria' }
const pin = (category_id: string, over = {}) => ({
  id: category_id,
  type: 'place' as const,
  category_id,
  faculty_id: 'ingenieria' as string | null,
  ...over,
})

describe('pinShownAtDetail', () => {
  it('de lejos deja solo lo que está pasando', () => {
    expect(pinShownAtDetail(pin('entrada'), far)).toBe(false)
    expect(pinShownAtDetail(pin('charla', { type: 'event' }), far)).toBe(true)
    expect(pinShownAtDetail(pin('food-truck', { type: 'report' }), far)).toBe(true)
  })

  it('en la facultad enseña sus lugares, y la infraestructura al elegir planta', () => {
    expect(pinShownAtDetail(pin('casino'), inside)).toBe(true)
    for (const id of ['ascensor', 'escalera', 'rampa', 'sala', 'bano']) {
      expect(pinShownAtDetail(pin(id), inside), id).toBe(false)
      expect(pinShownAtDetail(pin(id), { ...inside, activeFloor: 1 }), id).toBe(true)
    }
  })

  it('no mezcla los lugares de la facultad vecina', () => {
    expect(pinShownAtDetail(pin('casino', { faculty_id: 'biblioteca' }), inside)).toBe(false)
  })

  it('sin plantas que elegir, basta con acercarse', () => {
    for (const faculty_id of ['derecho', null]) {
      expect(pinShownAtDetail(pin('ascensor', { faculty_id }), far)).toBe(false)
      expect(pinShownAtDetail(pin('ascensor', { faculty_id }), { ...far, near: true })).toBe(true)
    }
  })

  it('lo elegido o filtrado se ve siempre', () => {
    expect(pinShownAtDetail(pin('ascensor'), { ...far, selectedPinId: 'ascensor' })).toBe(true)
    expect(pinShownAtDetail(pin('ascensor'), { ...far, showAll: true })).toBe(true)
  })
})
