import { describe, expect, it } from 'vitest'
import { rectangleFrom } from '@/shared/utils/geometry'
import { elevatorPieces, safeCutHoles, stairPieces } from './coreShapes'

describe('coreShapes', () => {
  const building = rectangleFrom([-70.661, -33.452], 30, 20, 0)
  const insideCore = rectangleFrom([-70.6609, -33.4519], 3, 2.5, 0)
  const outsideCore = rectangleFrom([-70.662, -33.452], 3, 2.5, 0)

  it('safeCutHoles solo perfora la losa para núcleos que intersectan el edificio', () => {
    const withInside = safeCutHoles(building, [insideCore, outsideCore])
    expect(withInside.coordinates).toHaveLength(2)

    const onlyOutside = safeCutHoles(building, [outsideCore])
    expect(onlyOutside.coordinates).toHaveLength(1)
  })

  it('stairPieces acompaña los niveles con gap y se escala al área 2D', () => {
    const small = rectangleFrom([-70.661, -33.452], 3, 2, 0)
    const large = rectangleFrom([-70.661, -33.452], 6, 4, 0)
    const stopsWithGap = [0, 10.6, 21.2]
    const piecesSmall = stairPieces(small, 21.2, 'u', 0, stopsWithGap)
    const piecesLarge = stairPieces(large, 21.2, 'u', 0, stopsWithGap)
    expect(piecesSmall).not.toBeNull()
    expect(piecesLarge).not.toBeNull()
    expect(Math.max(...piecesSmall!.map((p) => p.top))).toBeCloseTo(21.2)
  })

  it('elevatorPieces recorta altura y puertas al piso máximo activo', () => {
    const shaft = rectangleFrom([-70.661, -33.452], 2.5, 2.5, 0)
    const pieces = elevatorPieces(shaft, 20, 5, [0, 3.6, 7.2, 10.8], 1, {
      baseZ: 0,
      maxTop: 7.2,
    })
    expect(pieces).not.toBeNull()
    expect(Math.max(...pieces!.map((p) => p.top))).toBeCloseTo(7.2)
    expect(pieces!.some((p) => p.keepColor && p.color === '#FACC15')).toBe(true)
  })
})
