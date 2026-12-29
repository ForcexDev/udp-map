import { describe, expect, it } from 'vitest'
import {
  STREET_FLAG,
  findZoneForPoint,
  hydrateStreetGraph,
  sliceEdgePolyline,
  snapPointToStreet,
  type StreetGraphAsset,
} from './index'

function makeMiniStreetAsset(): StreetGraphAsset {
  // Dos zonas simples: centro (cuadrícula 100m x 100m con curva, escalera y calle vehicular) y huechuraba.
  const q = 1e5
  const oLng = Math.round(-70.663 * q)
  const oLat = Math.round(-33.454 * q)
  // Nodos centro (dLng, dLat en unidades de 1e-5°):
  // 0: (-70.6620, -33.4530) -> (100, 100)
  // 1: (-70.6610, -33.4530) -> (200, 100) (calle horizontal curva con 1 punto intermedio)
  // 2: (-70.6610, -33.4520) -> (200, 200) (escalera peatonal STEPS|WHEELCHAIR_NO)
  // 3: (-70.6620, -33.4520) -> (100, 200) (vereda FOOTWAY|WHEELCHAIR_YES)
  const centroN = [100, 100, 200, 100, 200, 200, 100, 200]
  // Aristas [u, v, distDm, flags, nameIdx, hwIdx]
  // e0: 0-1, 93m, primary (MAJOR_ROAD), Av. Ejército
  // e1: 1-2, 111m, steps (STEPS|WHEELCHAIR_NO), Escala Norte
  // e2: 2-3, 93m, footway (FOOTWAY|WHEELCHAIR_YES|CROSSING), Paseo Peatonal
  // e3: 3-0, 111m, footway (FOOTWAY|RAMP), Rampa Vergara
  const centroE = [
    0, 1, 930, STREET_FLAG.MAJOR_ROAD, 1, 0,
    1, 2, 1110, STREET_FLAG.STEPS | STREET_FLAG.WHEELCHAIR_NO, 2, 1,
    2, 3, 930, STREET_FLAG.FOOTWAY | STREET_FLAG.WHEELCHAIR_YES | STREET_FLAG.CROSSING, 3, 2,
    3, 0, 1110, STREET_FLAG.FOOTWAY | STREET_FLAG.RAMP, 4, 2,
  ]
  // Forma intermedia en arista 0: 1 punto en (150, 110) -> delta desde u(100,100) = (+50, +10)
  const centroS = [0, 1, 50, 10]
  // Pendiente +8% en arista 3
  const centroInc = [3, 8]

  const hLng = Math.round(-70.615 * q)
  const hLat = Math.round(-33.395 * q)
  const huechN = [200, 150, 300, 150]
  const huechE = [0, 1, 930, STREET_FLAG.FOOTWAY, 5, 2]

  return {
    v: 1,
    q,
    generatedAt: '2026-12-28',
    highways: ['primary', 'steps', 'footway'],
    names: ['', 'Av. Ejército', 'Escala Norte', 'Paseo Peatonal', 'Rampa Vergara', 'Av. Santa Clara'],
    zones: [
      {
        id: 'centro',
        bbox: [-70.6755, -33.463, -70.6435, -33.44],
        origin: [oLng, oLat],
        n: centroN,
        e: centroE,
        s: centroS,
        inc: centroInc,
      },
      {
        id: 'huechuraba',
        bbox: [-70.6225, -33.4005, -70.6035, -33.3865],
        origin: [hLng, hLat],
        n: huechN,
        e: huechE,
        s: [],
        inc: [],
      },
    ],
  }
}

describe('streetGraph — hidratación CSR, grilla espacial y cortes virtuales', () => {
  it('hidrata zonas, coordenadas cuantizadas, polilíneas dispersas, flags y pendientes exactas', () => {
    const graph = hydrateStreetGraph(makeMiniStreetAsset())
    expect(graph.nodeCount).toBe(6)
    expect(graph.edgeCount).toBe(5)
    expect(graph.zones.map((z) => z.id)).toEqual(['centro', 'huechuraba'])

    // Verificar reconstrucción exacta de la polilínea curva en arista 0
    const coords0 = graph.getEdgeCoords(0)
    expect(coords0).toHaveLength(3)
    expect(coords0[0][0]).toBeCloseTo(-70.662, 5)
    expect(coords0[0][1]).toBeCloseTo(-33.453, 5)
    expect(coords0[1][0]).toBeCloseTo(-70.6615, 5)
    expect(coords0[1][1]).toBeCloseTo(-33.4529, 5)
    expect(coords0[2][0]).toBeCloseTo(-70.661, 5)

    // Verificar flags exactos del contrato #48 y pendientes
    expect(graph.isEdgeAccessible(0)).toBe(true)
    expect(graph.isEdgeAccessible(1)).toBe(false) // STEPS | WHEELCHAIR_NO
    expect(graph.edgeFlags[2] & STREET_FLAG.FOOTWAY).toBe(STREET_FLAG.FOOTWAY)
    expect(graph.edgeFlags[2] & STREET_FLAG.CROSSING).toBe(STREET_FLAG.CROSSING)
    expect(graph.edgeFlags[3] & STREET_FLAG.RAMP).toBe(STREET_FLAG.RAMP)
    expect(graph.edgeIncline[3]).toBe(8)
    expect(graph.getEdgeName(0)).toBe('Av. Ejército')
    expect(graph.getEdgeHighway(1)).toBe('steps')
  })

  it('detecta zonas O(1) y distingue Centro, Huechuraba y fuera de cobertura', () => {
    const graph = hydrateStreetGraph(makeMiniStreetAsset())
    expect(findZoneForPoint(graph, -70.6615, -33.4525)?.id).toBe('centro')
    expect(findZoneForPoint(graph, -70.6128, -33.3934)?.id).toBe('huechuraba')
    expect(findZoneForPoint(graph, -70.58, -33.42)).toBeNull()
  })

  it('proyecta puntos a la calle más cercana y respeta accessibleOnly', () => {
    const graph = hydrateStreetGraph(makeMiniStreetAsset())
    // Punto a 5 m de la escalera (arista 1 en lng = -70.6610, lat = -33.4525)
    const anySnap = snapPointToStreet(graph, -70.66105, -33.4525, { maxDistM: 120 })
    expect(anySnap?.edgeId).toBe(1)
    expect(anySnap!.distM).toBeLessThan(10)

    // En accessibleOnly debe evitar la escalera (arista 1) y enganchar a una arista accesible
    const accSnap = snapPointToStreet(graph, -70.66105, -33.4525, {
      maxDistM: 120,
      accessibleOnly: true,
    })
    expect(accSnap).not.toBeNull()
    expect(accSnap!.edgeId).not.toBe(1)
    expect(graph.isEdgeAccessible(accSnap!.edgeId)).toBe(true)
  })

  it('reutiliza el vértice existente cuando la proyección cae a < 1.5 m de un extremo', () => {
    const graph = hydrateStreetGraph(makeMiniStreetAsset())
    const snap = snapPointToStreet(graph, -70.662005, -33.453005, { maxDistM: 30 })
    expect(snap?.snappedNodeId).toBe(0)
  })

  it('corta polilíneas sin mutar el grafo base y detecta cruces de vía vehicular', () => {
    const graph = hydrateStreetGraph(makeMiniStreetAsset())
    const original = graph.getEdgeCoords(0)
    const slice = sliceEdgePolyline(original, 20, 75, 93)
    expect(slice.length).toBeGreaterThanOrEqual(2)
    expect(original).toHaveLength(3) // inmutable

    // Cruzar Av. Ejército (arista 0, primary) de sur a norte debe marcar cruce vehicular
    expect(
      graph.segmentCrossesVehicularStreet([-70.6615, -33.4535], [-70.6615, -33.4525]),
    ).toBe(true)
    // Cruzar solo la vereda (arista 2, footway) NO es vía vehicular
    expect(
      graph.segmentCrossesVehicularStreet([-70.6615, -33.4522], [-70.6615, -33.4518]),
    ).toBe(false)
  })
})
