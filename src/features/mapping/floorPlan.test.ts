import { describe, expect, it } from 'vitest'
import { DEFAULT_FLOOR_HEIGHT_M, countFloors, floorSlabs, planFloors } from './floorPlan'

const floors = (...levels: number[]) => levels.map((level) => ({ level }))
const empty = () => 0

describe('planFloors', () => {
  it('crea de una vez los pisos y subterráneos que faltan, sin planta 0', () => {
    const plan = planFloors(floors(1), { above: 4, below: 2 }, empty)
    expect(plan.add).toEqual([-2, -1, 2, 3, 4])
    expect(plan.remove).toEqual([])
  })

  it('quita las plantas vacías que sobran', () => {
    const plan = planFloors(floors(-1, 1, 2, 3), { above: 2, below: 0 }, empty)
    expect(plan.add).toEqual([])
    expect(plan.remove).toEqual([-1, 3])
  })

  it('no quita una planta con áreas: la deja bloqueada', () => {
    // Borrarla se llevaría sus salas en cascada sin que nadie lo confirmara.
    const plan = planFloors(floors(1, 2, 3), { above: 1, below: 0 }, (l) => (l === 3 ? 5 : 0))
    expect(plan.remove).toEqual([2])
    expect(plan.blocked).toEqual([3])
  })

  it('un edificio siempre conserva al menos el piso 1', () => {
    const plan = planFloors(floors(1), { above: 0, below: 0 }, empty)
    expect(plan.remove).toEqual([])
  })

  it('no hace nada si ya coincide', () => {
    expect(planFloors(floors(-1, 1, 2), { above: 2, below: 1 }, empty)).toEqual({
      add: [],
      remove: [],
      blocked: [],
    })
  })

  it('countFloors separa pisos y subterráneos', () => {
    expect(countFloors([-2, -1, 1, 2, 3])).toEqual({ above: 3, below: 2 })
  })
})

describe('floorSlabs', () => {
  it('reparte la altura del edificio entre sus pisos', () => {
    const slabs = floorSlabs([1, 2, 3, 4], 14)
    expect(slabs.map((s) => s.base)).toEqual([0, 3.5, 7, 10.5])
    // El último piso queda bajo el techo, no encima.
    expect(slabs[3].top).toBeLessThan(14)
  })

  it('sin altura usa la altura de piso por defecto', () => {
    expect(floorSlabs([1, 2], null).map((s) => s.base)).toEqual([0, DEFAULT_FLOOR_HEIGHT_M])
  })

  it('no dibuja subterráneos', () => {
    expect(floorSlabs([-1, 1], 3).map((s) => s.level)).toEqual([1])
  })

  it('un hueco en la numeración conserva la altura de cada nivel', () => {
    // Si falta el piso 2, el 3 sigue a la altura del 3.
    expect(floorSlabs([1, 3], 9).map((s) => s.base)).toEqual([0, 6])
  })
})
