import { describe, expect, it } from 'vitest'
import { ringArea } from '@/shared/utils/indoor/projection'
import type { SceneBuilding } from './explodedView'
import { buildFacadePrisms, insetRing } from './facade'
import { buildingVolumes } from './streetFacades'

const square = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 20, y: 10 },
  { x: 0, y: 10 },
]
const building: SceneBuilding = {
  id: 'b',
  footprint: square,
  levels: [-1, 1, 2, 3, 4, 5],
  heightM: 20,
}
const top = (roof: 'flat' | 'mansard' | 'hip') =>
  Math.max(...buildFacadePrisms(building, { dark: false, roof }).map((p) => p.height))

describe('insetRing', () => {
  it('encoge igual en los dos sentidos del anillo', () => {
    for (const ring of [square, [...square].reverse()]) {
      expect(Math.abs(ringArea(insetRing(ring, 1)!))).toBeCloseTo(18 * 8)
    }
  })

  it('no se da la vuelta si el edificio es más angosto que el retranqueo', () => {
    expect(insetRing(square, 6)).toBeNull()
  })

  it('respeta los rincones de una planta en L', () => {
    const l = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]
    expect(insetRing(l, 1)![3]).toEqual({ x: 9, y: 9 })
  })
})

describe('buildFacadePrisms', () => {
  it('la mansarda es la última planta: no hace más alto el edificio', () => {
    expect(top('mansard')).toBeLessThan(20.5)
    expect(top('flat')).toBeLessThan(20.5)
    expect(top('hip')).toBeGreaterThan(20.5)
  })

  it('no dibuja subterráneos ni edificios que solo tienen subterráneo', () => {
    const prisms = buildFacadePrisms(building, { dark: false })
    expect(Math.min(...prisms.map((p) => p.base))).toBe(0)
    expect(buildFacadePrisms({ ...building, levels: [-1] }, { dark: false })).toEqual([])
  })

  it('el frontis modelado se pega al lado que mira a la calle', () => {
    for (const footprint of [square, [...square].reverse()]) {
      const e441 = { ...building, id: 'ingenieria-e441-original', footprint }
      const xs = buildFacadePrisms(e441, { dark: false, roof: 'mansard' }).flatMap((p) =>
        p.rings.flat().map((v) => v.x),
      )
      // Ejército queda al este: las cornisas salen por ahí y no por el oeste.
      expect(Math.max(...xs)).toBeGreaterThan(20.6)
      expect(Math.min(...xs)).toBeGreaterThan(-0.3)
    }
  })

  it('cada pieza lleva su edificio, que es lo que abre la ficha al tocarla', () => {
    const prisms = buildFacadePrisms(building, { dark: true, roof: 'mansard' })
    expect(prisms.every((p) => p.props?.buildingId === 'b')).toBe(true)
  })
})

describe('Biblioteca Nicanor Parra', () => {
  // Planta en L como la real: bloque a Vergara (oeste) y brazo a Ejército (este).
  const l = [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 10 },
    { x: 85, y: 10 },
    { x: 85, y: 22 },
    { x: 50, y: 22 },
    { x: 50, y: 32 },
    { x: 0, y: 32 },
  ]
  const id = 'biblioteca-biblioteca-nicanor-parra'

  it('baja hacia Ejército y conserva toda la superficie', () => {
    const volumes = buildingVolumes(id, l, 20)
    expect(volumes.map((v) => v.height)).toEqual([8, 11.4, 20])
    const total = volumes.reduce((sum, v) => sum + Math.abs(ringArea(v.ring)), 0)
    expect(total).toBeCloseTo(Math.abs(ringArea(l)))
  })

  it('el frontis compartido no se sale del tramo de cada edificio', () => {
    const library = { ...building, id, footprint: l, levels: [1, 2, 3, 4, 5, 6] }
    const front = buildFacadePrisms(library, { dark: false })
      .flatMap((p) => p.rings.flat())
      .filter((v) => v.x > 85.1)
    expect(front.length).toBeGreaterThan(0)
    expect(Math.min(...front.map((v) => v.y))).toBeGreaterThanOrEqual(10 - 1e-6)
    expect(Math.max(...front.map((v) => v.y))).toBeLessThanOrEqual(22 + 1e-6)
  })

  it('un edificio sin escalones es un solo volumen', () => {
    expect(buildingVolumes('otro', l, 20)).toEqual([{ ring: l, height: 20 }])
  })
})

describe('Manzana Aulario 1 y 2 · Grajales · DTI · Deportes · Clínica Psicológica', () => {
  // Rectángulo orientado con el eje de la manzana (~13°): norte = Grajales,
  // oeste = Ejército, este = Manuel Rodríguez, sur = fachada Clínica.
  const block = [
    { x: 0, y: 0 },
    { x: 40, y: -9 },
    { x: 45, y: 16 },
    { x: 5, y: 25 },
  ]

  it.each([
    ['comercio-aulario-2', [1, 2], 9.5, 'west-north'],
    ['aulario-aulario-1', [1, 2, 3, 4], 16, 'west'],
    ['aulario-pabellon-interior', [1, 2, 3], 11, 'east'],
    ['cdc-grajales-1746', [1, 2, 3], 11, 'north'],
    ['auditoria-grajales-1736', [1, 2], 8.5, 'north-east'],
    ['dti-m333', [1, 2], 8.5, 'east'],
    ['deportes-centro-deportes', [1, 2, 3, 4], 15, 'east'],
    ['clinica-psicologica-g1775', [1, 2, 3], 10.5, 'south'],
  ] as const)('%s proyecta su frontis hacia la calle correcta en ambos sentidos del anillo', (id, levels, heightM, side) => {
    for (const footprint of [block, [...block].reverse()]) {
      const prisms = buildFacadePrisms(
        { id, footprint, levels: [...levels], heightM },
        { dark: false },
      )
      expect(prisms.length).toBeGreaterThan(20)
      expect(prisms.length).toBeLessThan(800)
      expect(prisms.every((p) => p.props?.buildingId === id)).toBe(true)
      const verts = prisms.flatMap((p) => p.rings.flat())
      if (side.includes('west')) expect(Math.min(...verts.map((v) => v.x))).toBeLessThan(-0.1)
      if (side.includes('east')) expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(45.1)
      if (side.includes('north')) expect(Math.min(...verts.map((v) => v.y))).toBeLessThan(-9.1)
      if (side.includes('south')) expect(Math.max(...verts.map((v) => v.y))).toBeGreaterThan(25.1)
    }
  })
})
