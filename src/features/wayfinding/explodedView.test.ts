import { describe, expect, it } from 'vitest'
import type { Polygon } from 'geojson'
import type { Area, Building } from '@/shared/types/database'
import { NavGraph } from '@/shared/utils/indoor/graph'
import { openRing } from '@/shared/utils/geometry'
import { projectionAround } from '@/shared/utils/indoor/projection'
import { buildSampleBuilding, SAMPLE_FOOTPRINT } from '@/shared/utils/indoor/sampleBuilding'
import type { NavNode } from '@/shared/utils/indoor/types'
import { buildCoreFeatures, buildFloorPrisms, floorOpacity, wallSegments } from './explodedView'

const door = (x: number, y: number, widthM = 1): NavNode =>
  ({ id: `d${x}`, kind: 'door', p: { x, y }, widthM }) as NavNode

describe('vista por plantas', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ]

  it('corta el muro en el vano de cada puerta', () => {
    const walls = wallSegments(square, [door(5, 0, 2)])
    const top = walls.filter(([a, b]) => a.y === 0 && b.y === 0)
    expect(top.map(([a, b]) => [a.x, b.x])).toEqual([
      [0, 4],
      [6, 10],
    ])
    expect(walls).toHaveLength(5)
  })

  it('ignora puertas lejos del borde', () => {
    expect(wallSegments(square, [door(5, 5)])).toHaveLength(4)
  })

  it('apaga más las plantas de arriba cuando se navega y difumina las inferiores', () => {
    expect(floorOpacity(4, 4, true, false)).toBe(1)
    expect(floorOpacity(5, 4, true, true)).toBe(0)
    expect(floorOpacity(5, 4, false, true)).toBe(0.28)
    expect(floorOpacity(5, 4, false, false)).toBe(0)
    expect(floorOpacity(1, 4, true, false)).toBe(0.22)
    expect(floorOpacity(1, 4, false, true)).toBe(0.22)
    // En vista «Todo» (active = null), todas las plantas permanecen visibles apiladas (estilo mapeo 0.78).
    expect(floorOpacity(5, null, false, false)).toBeCloseTo(0.78)
    expect(floorOpacity(1, null, false, false)).toBeCloseTo(0.78)
  })

  it('separa las plantas sumando el gap a cada altura y da volumen real al piso 1', () => {
    const sample = buildSampleBuilding()
    const graph = new NavGraph(sample.nodes, sample.edges)
    const input = {
      buildings: [{ id: 'V432', footprint: SAMPLE_FOOTPRINT, levels: [1, 2, 3, 4, 5] }],
      areas: sample.areas,
      graph,
      dark: false,
    }
    const prismsAt0 = buildFloorPrisms({ ...input, gap: 0 })
    const slab1 = prismsAt0.find(
      (p) => p.props?.level === 1 && Math.abs(p.height - p.base - 0.35) < 1e-6,
    )
    expect(slab1?.base).toBeCloseTo(0)
    expect(slab1?.height).toBeCloseTo(0.35)

    const slabTop = (gap: number, level: number) =>
      Math.max(
        ...buildFloorPrisms({ ...input, gap })
          .filter((p) => p.props?.level === level && Math.abs(p.height - p.base - 0.35) < 1e-6)
          .map((p) => p.height),
      )
    expect(slabTop(0, 4)).toBeCloseTo(3 * 3.6 + 0.35)
    expect(slabTop(7, 4)).toBeCloseTo(3 * (3.6 + 7) + 0.35)
    // Desde el piso 2 la losa lleva agujeros en los núcleos.
    const slab2 = prismsAt0.find((p) => p.props?.level === 2 && p.rings.length > 1)
    expect(slab2?.rings).toHaveLength(3)
  })

  it('conserva el color del edificio, perfora losas con núcleos 2D sin grafo y aplana escalera en piso 1', () => {
    const buildingPoly: Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-70.6612, -33.4522],
          [-70.6608, -33.4522],
          [-70.6608, -33.4518],
          [-70.6612, -33.4518],
          [-70.6612, -33.4522],
        ],
      ],
    }
    const stairPoly: Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-70.66105, -33.45205],
          [-70.66095, -33.45205],
          [-70.66095, -33.45195],
          [-70.66105, -33.45195],
          [-70.66105, -33.45205],
        ],
      ],
    }
    const plane = projectionAround(
      openRing(buildingPoly.coordinates[0]).map(([lng, lat]) => ({ lng, lat })),
    )
    const footprint = openRing(buildingPoly.coordinates[0]).map(([lng, lat]) =>
      plane.toLocal(lng, lat),
    )

    const prisms = buildFloorPrisms({
      buildings: [
        {
          id: 'e441',
          footprint,
          rawFootprint: buildingPoly,
          levels: [1, 2, 3],
          color: '#6366F1',
        },
      ],
      areas: [],
      graph: null,
      gap: 0,
      dark: false,
      corePolygons: [stairPoly],
      plane,
    })

    const slab1 = prisms.find((p) => p.props?.level === 1)
    const slab3 = prisms.find((p) => p.props?.level === 3)
    expect(slab1?.color).toBe('#6366F1')
    expect(slab1?.rings).toHaveLength(1)
    expect(slab3?.rings).toHaveLength(2)

    const rawBuilding: Building = {
      id: 'e441',
      faculty_id: 'ingenieria',
      name: 'E441',
      short_name: 'E441',
      aliases: [],
      footprint: buildingPoly,
      default_floor: 1,
      height_m: null,
      color: '#6366F1',
      sort_order: 0,
    }
    const stairArea: Area = {
      id: 'stair-1',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      kind: 'stairs',
      custom_kind: 'u:0',
      name: 'Escalera',
      polygon: stairPoly,
      color: null,
      height_m: null,
      sort_order: 0,
    }
    const floor1Cores = buildCoreFeatures({
      cores: [stairArea],
      buildings: [rawBuilding],
      floors: [
        { building_id: 'e441', level: 1 },
        { building_id: 'e441', level: 2 },
        { building_id: 'e441', level: 3 },
      ],
      doors: [],
      activeLevel: 1,
      gap: 0,
      liftM: 0,
      focusedBuildingId: null,
      dark: false,
    })
    expect(floor1Cores.features).toHaveLength(1)
    expect(Number(floor1Cores.features[0].properties?.top)).toBeLessThanOrEqual(0.5)
  })
})
