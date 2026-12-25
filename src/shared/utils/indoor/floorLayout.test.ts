import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FLOOR_HEIGHT_M,
  computeLevelElevations,
  floorSlabs,
  floorStepM,
  targetBasementLiftM,
} from './floorLayout'

describe('floorLayout', () => {
  it('reparte simétricamente la altura del edificio entre los pisos sobre el suelo', () => {
    const levels = [-1, 1, 2, 3, 4, 5]
    expect(floorStepM(levels, 30)).toBeCloseTo(6)
    expect(floorStepM(levels, 0)).toBe(DEFAULT_FLOOR_HEIGHT_M)
    expect(floorStepM(levels, null)).toBe(DEFAULT_FLOOR_HEIGHT_M)
  })

  it('eleva subterráneos (-1 y -2) hasta z = 0 sin generar losas negativas visibles', () => {
    const levels = [-2, -1, 1, 2, 3]
    const step = floorStepM(levels, 12)
    expect(step).toBeCloseTo(4)

    const lift1 = targetBasementLiftM(-1, step)
    expect(lift1).toBeCloseTo(4)
    const elevated1 = computeLevelElevations(levels, {
      buildingHeightM: 12,
      liftM: lift1,
      slabAboveSurface: true,
    })
    const b1 = elevated1.find((e) => e.level === -1)!
    const b2 = elevated1.find((e) => e.level === -2)!
    expect(b1.visible).toBe(true)
    expect(b1.base).toBeCloseTo(0)
    expect(b2.visible).toBe(false)

    const lift2 = targetBasementLiftM(-2, step)
    const slabs2 = floorSlabs(levels, 12, { viewFloor: -2 })
    expect(lift2).toBeCloseTo(8)
    expect(slabs2.find((s) => s.level === -2)?.base).toBeCloseTo(0)
    expect(slabs2.every((s) => s.base >= 0)).toBe(true)
  })
})
