import { describe, expect, it } from 'vitest'
import { FACULTIES } from '@/shared/data/campusData'
import { sampleRows } from '@/shared/utils/indoor/sampleBuilding'
import {
  UnifiedCampusRouter,
  buildRouteGeoJSON,
  splitRouteGeoJSONByFloor,
  type NavEndpoint,
} from './index'

describe('astar, track y geojson — estado inElevator, perfiles y división por planta', () => {
  const sample = sampleRows('ingenieria')
  const router = new UnifiedCampusRouter({
    streetGraph: null,
    faculties: FACULTIES,
    buildings: [sample.building],
    floors: sample.floors,
    areas: sample.areas,
    navNodes: sample.nodes,
    navEdges: sample.edges,
    infraPins: [],
  })

  const lobbyNode = sample.nodes.find((n) => n.id.endsWith('1:lobby:a'))!
  const s313Node = sample.nodes.find((n) => n.room_code === 'V432.3.S313')!
  const s515Node = sample.nodes.find((n) => n.room_code === 'V432.5.S515')!

  const epFromNode = (node: typeof lobbyNode, label: string): NavEndpoint => ({
    kind: 'pin',
    pinId: `test-${node.id}`,
    label,
    lat: node.lat,
    lng: node.lng,
    facultyId: node.faculty_id,
    buildingId: node.building_id,
    floor: node.floor,
    roomCode: node.room_code,
    areaId: node.area_id,
  })

  it('paga la espera del ascensor una sola vez en viajes multipiso y contrasta escalera vs ascensor', () => {
    // Piso 1 -> Piso 3: escalera (~32 s) gana sobre ascensor (~48 s) en `fastest`,
    // pero `accessible` DEBE tomar ascensor sin usar escaleras.
    const cmp3 = router.computeComparison(
      epFromNode(lobbyNode, 'Lobby'),
      epFromNode(s313Node, 'Sala 313'),
    )
    expect(cmp3.fastest).not.toBeNull()
    expect(cmp3.accessible).not.toBeNull()
    expect(cmp3.fastest!.accessibility.usesStairs).toBe(true)
    expect(cmp3.accessible!.accessibility.usesStairs).toBe(false)
    expect(cmp3.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmp3.accessible!.accessibility.fullyStepFree).toBe(true)

    // Piso 1 -> Piso 5 (4 pisos): 40 s espera + 16 s viaje = 56 s en ascensor
    // vs 4 * 16 s = 64 s en escalera → incluso `fastest` aprovecha el ascensor
    // porque el estado `(nodeId, inElevator)` cobra la espera solo una vez.
    const cmp5 = router.computeComparison(
      epFromNode(lobbyNode, 'Lobby'),
      epFromNode(s515Node, 'Sala 515'),
    )
    expect(cmp5.fastest).not.toBeNull()
    expect(cmp5.accessible).not.toBeNull()
    expect(cmp5.accessible!.floorsTraversed).toBe(4)
    expect(cmp5.accessible!.durationSeconds).toBeLessThan(130)
    expect(cmp5.accessible!.microaddress?.line1).toContain('Vergara 432')
  })

  it('genera UnifiedTrack suave con pose, altura continua z y GeoJSON separado por piso', () => {
    const cmp = router.computeComparison(
      epFromNode(lobbyNode, 'Lobby'),
      epFromNode(s313Node, 'Sala 313'),
    )
    const route = cmp.fastest!
    expect(route.track.duration).toBeGreaterThan(10)

    const pStart = route.track.sample(0)
    const pMid = route.track.sample(route.track.duration * 0.5)
    const pEnd = route.track.sample(route.track.duration)

    expect(pStart.level).toBe(1)
    expect(pEnd.level).toBe(3)
    expect(pMid.z).toBeGreaterThanOrEqual(1)
    expect(pMid.z).toBeLessThanOrEqual(3)
    expect(Number.isFinite(pMid.headingDeg)).toBe(true)

    // GeoJSON por planta separa el piso activo (P1) de otros pisos (P3)
    const bundle = buildRouteGeoJSON(route.segments, route.milestones)
    expect(bundle.lines.features.length).toBeGreaterThan(0)
    expect(bundle.milestones.features.length).toBeGreaterThanOrEqual(2)

    const splitP1 = splitRouteGeoJSONByFloor(route.segments, 1)
    expect(splitP1.activeSolid.features.length).toBeGreaterThan(0)
    expect(splitP1.otherFloors.features.length).toBeGreaterThan(0)
  })
})
