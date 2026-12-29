import { describe, expect, it } from 'vitest'
import type { Area, Building, BuildingFloor, Faculty, NavEdgeRow, NavNodeRow, Pin } from '@/shared/types/database'
import { FACULTIES } from '@/shared/data/campusData'
import { rectangleFrom } from '@/shared/utils/geometry'
import {
  buildMergedCampusGraph,
  createQueryOverlay,
  isFacultyAnchorPin,
  runAStar,
} from './index'

function makePin(overrides: Partial<Pin> & Pick<Pin, 'id' | 'title' | 'lat' | 'lng'>): Pin {
  return {
    type: 'place',
    description: null,
    category_id: null,
    faculty_id: 'ingenieria',
    floor: null,
    floor_to: null,
    building_id: null,
    area_id: null,
    room_code: null,
    building: null,
    creator_id: 'mod-1',
    votes_up: 0,
    votes_down: 0,
    reports: 0,
    is_permanent: true,
    expires_at: null,
    starts_at: null,
    ends_at: null,
    is_official: true,
    created_at: new Date().toISOString(),
    ...overrides,
  }
}

describe('graphBuilder — reglas de fusión Capa 1/2/3, envolvente sellada y núcleos', () => {
  const ficFaculty: Faculty = FACULTIES.find((f) => f.id === 'ingenieria')!

  it('isFacultyAnchorPin descarta pines ancla semilla sin rechazar entradas reales', () => {
    const legacyAnchor = makePin({
      id: 'legacy-fic',
      title: ficFaculty.name,
      category_id: 'entrada',
      building_id: null,
      floor: null,
      creator_id: null,
      lat: ficFaculty.lat,
      lng: ficFaculty.lng,
    })
    const realEntrance = makePin({
      id: 'fic-real-ent',
      title: 'Entrada Ej. Libertador 441',
      category_id: 'entrada',
      building_id: 'E441',
      floor: 1,
      creator_id: 'mod-1',
      lat: ficFaculty.lat,
      lng: ficFaculty.lng,
    })
    expect(isFacultyAnchorPin(legacyAnchor, FACULTIES)).toBe(true)
    expect(isFacultyAnchorPin(realEntrance, FACULTIES)).toBe(false)
  })

  it('descarta nav_nodes huérfanos de building_id inactivo sin apagar edificios vigentes en Capa 3', () => {
    const bldg: Building = {
      id: 'E441',
      faculty_id: 'ingenieria',
      name: 'Ejército 441',
      short_name: 'E441',
      aliases: [],
      footprint: rectangleFrom([-70.6609, -33.4530], 20, 30),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [
      { building_id: 'E441', level: 1, label: null },
      { building_id: 'E441', level: 2, label: null },
    ]
    const orphanNodes: NavNodeRow[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `old-${idx}`,
      faculty_id: 'ingenieria',
      building_id: 'ingenieria-e441-original',
      floor: 1,
      kind: idx === 0 ? 'entrance' : 'walk',
      lng: -70.6608 + idx * 0.00001,
      lat: -33.4529,
      landmark: null,
      via: null,
      area_id: null,
      room_code: null,
      shaft: null,
      width_m: null,
    }))
    const orphanEdges: NavEdgeRow[] = Array.from({ length: 9 }, (_, idx) => ({
      id: `old-e-${idx}`,
      faculty_id: 'ingenieria',
      a: `old-${idx}`,
      b: `old-${idx + 1}`,
      kind: 'walk',
      step_free: true,
    }))

    const merged = buildMergedCampusGraph({
      streetGraph: null,
      faculties: [ficFaculty],
      buildings: [bldg],
      floors,
      areas: [],
      navNodes: orphanNodes,
      navEdges: orphanEdges,
      infraPins: [],
    })

    expect(merged.explicitFloorKeys.size).toBe(0)
    expect(merged.nodeByExplicitId.size).toBe(0)
    // E441 P1 y P2 corren íntegros en Capa 3 con escalera interior inferida para fastest
    expect(merged.nodesByBuildingFloor.get('E441::1')?.length).toBeGreaterThan(0)
    expect(merged.nodesByBuildingFloor.get('E441::2')?.length).toBeGreaterThan(0)
  })

  it('asocia Ascensor y Rampa con building_id: null por proximidad + token y deduplica área núcleo <= 8 m', () => {
    const e441: Building = {
      id: 'E441',
      faculty_id: 'ingenieria',
      name: 'Ejército 441',
      short_name: 'E441',
      aliases: ['Ejército 441'],
      footprint: rectangleFrom([-70.6609, -33.4530], 20, 30),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [1, 2, 3, 4, 5].map((level) => ({
      building_id: 'E441',
      level,
      label: null,
    }))
    // Área núcleo `elevator` sin building_id y ligeramente fuera de la huella (~3 m al oeste)
    const coreArea: Area = {
      id: 'area-asc-e441',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      kind: 'elevator',
      custom_kind: null,
      name: 'Ascensor',
      polygon: rectangleFrom([-70.66094, -33.4529], 3, 3),
      color: null,
      sort_order: 0,
    }
    const entrancePin = makePin({
      id: 'pin-ent-e441',
      title: 'Entrada Ej. Libertador 441',
      category_id: 'entrada',
      building_id: 'E441',
      floor: 1,
      lng: -70.6607,
      lat: -33.45285,
    })
    // Rampa E441 con building_id: null y floor: null, a ~6 m de la entrada
    const rampPin = makePin({
      id: 'pin-rampa-e441',
      title: 'Rampa E441',
      category_id: 'rampa',
      building_id: null,
      floor: null,
      lng: -70.66064,
      lat: -33.45285,
    })
    // Ascensor E441 con building_id: null, rango 1..5, a ~2 m del área núcleo
    const elevPin = makePin({
      id: 'pin-asc-e441',
      title: 'Ascensor E441',
      category_id: 'ascensor',
      building_id: null,
      floor: 1,
      floor_to: 5,
      lng: -70.66093,
      lat: -33.45289,
    })

    const merged = buildMergedCampusGraph({
      streetGraph: null,
      faculties: [ficFaculty],
      buildings: [e441],
      floors,
      areas: [coreArea],
      navNodes: [],
      navEdges: [],
      infraPins: [entrancePin, rampPin, elevPin],
    })

    // Rampa E441 calificó la entrada como wheelchair = true
    const portal = merged.portalsByBuilding.get('E441')?.find((p) => p.pinId === 'pin-ent-e441')
    expect(portal?.wheelchair).toBe(true)
    expect(portal?.rampPinId).toBe('pin-rampa-e441')

    // Deduplicado: solo 1 nodo vertical por piso en E441 (no duplicó área + pin)
    const p4Verts = (merged.nodesByBuildingFloor.get('E441::4') ?? [])
      .map((id) => merged.overlayNodes[id - merged.streetNodeCount])
      .filter((n) => n.kind === 'vertical' && n.coreKind === 'elevator')
    expect(p4Verts).toHaveLength(1)
    expect(p4Verts[0].pinId).toBe('pin-asc-e441')
  })

  it('penaliza pines place pendientes (!is_permanent) con aviso unverified-infra e ignora reports efímeros', () => {
    const bldg: Building = {
      id: 'B1',
      faculty_id: 'ingenieria',
      name: 'Edificio B1',
      short_name: 'B1',
      aliases: [],
      footprint: rectangleFrom([-70.661, -33.453], 20, 20),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [
      { building_id: 'B1', level: 1, label: null },
      { building_id: 'B1', level: 3, label: null },
    ]
    const pendingElevator = makePin({
      id: 'pend-asc',
      title: 'Ascensor sugerido',
      category_id: 'ascensor',
      type: 'place',
      is_permanent: false,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      building_id: 'B1',
      floor: 1,
      floor_to: 3,
      lng: -70.6609,
      lat: -33.4529,
    })
    const ephemeralReportElev = makePin({
      id: 'rep-asc',
      title: 'Ascensor reporte falso',
      category_id: 'ascensor',
      type: 'report',
      is_permanent: false,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      building_id: 'B1',
      floor: 1,
      floor_to: 3,
      lng: -70.66085,
      lat: -33.4529,
    })

    const merged = buildMergedCampusGraph({
      streetGraph: null,
      faculties: [ficFaculty],
      buildings: [bldg],
      floors,
      areas: [],
      navNodes: [],
      navEdges: [],
      infraPins: [pendingElevator, ephemeralReportElev],
    })

    // El report efímero no debe haberse materializado
    expect(merged.nodeByPinId.has('rep-asc')).toBe(false)
    expect(merged.nodeByPinId.has('pend-asc')).toBe(true)

    const overlay = createQueryOverlay(
      merged,
      {
        kind: 'pin',
        pinId: 'p1',
        label: 'Piso 1',
        lat: -33.45295,
        lng: -70.66092,
        facultyId: 'ingenieria',
        buildingId: 'B1',
        floor: 1,
      },
      {
        kind: 'pin',
        pinId: 'p3',
        label: 'Piso 3',
        lat: -33.45295,
        lng: -70.66092,
        facultyId: 'ingenieria',
        buildingId: 'B1',
        floor: 3,
      },
    )
    const acc = runAStar(overlay, 'accessible')
    expect(acc).not.toBeNull()
    expect(acc!.accessibility.usesElevator).toBe(true)
    expect(acc!.accessibility.usesUnverifiedInfra).toBe(true)
    expect(acc!.accessibility.issues.some((i) => i.code === 'unverified-infra')).toBe(true)
  })

  it('impide teletransportación: un ascensor -1..5 NO cubre subterráneo -2', () => {
    const bldg: Building = {
      id: 'B2',
      faculty_id: 'ingenieria',
      name: 'Edificio B2',
      short_name: 'B2',
      aliases: [],
      footprint: rectangleFrom([-70.661, -33.453], 20, 20),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [-2, -1, 1, 2].map((level) => ({
      building_id: 'B2',
      level,
      label: null,
    }))
    const elev = makePin({
      id: 'b2-asc',
      title: 'Ascensor B2',
      category_id: 'ascensor',
      building_id: 'B2',
      floor: -1,
      floor_to: 2,
      lng: -70.6609,
      lat: -33.4529,
    })
    const stairs = makePin({
      id: 'b2-esc',
      title: 'Escalera B2',
      category_id: 'escalera',
      building_id: 'B2',
      floor: -2,
      floor_to: 2,
      lng: -70.66088,
      lat: -33.4529,
    })

    const merged = buildMergedCampusGraph({
      streetGraph: null,
      faculties: [ficFaculty],
      buildings: [bldg],
      floors,
      areas: [],
      navNodes: [],
      navEdges: [],
      infraPins: [elev, stairs],
    })

    const overlay = createQueryOverlay(
      merged,
      {
        kind: 'pin',
        pinId: 'orig-p1',
        label: 'P1',
        lat: -33.45292,
        lng: -70.66092,
        facultyId: 'ingenieria',
        buildingId: 'B2',
        floor: 1,
      },
      {
        kind: 'pin',
        pinId: 'dest-s2',
        label: 'Subt 2',
        lat: -33.45292,
        lng: -70.66092,
        facultyId: 'ingenieria',
        buildingId: 'B2',
        floor: -2,
      },
    )

    const fast = runAStar(overlay, 'fastest')
    const acc = runAStar(overlay, 'accessible')
    const diag = runAStar(overlay, 'accessible-relaxed')

    expect(fast).not.toBeNull()
    expect(acc).toBeNull()
    expect(diag).not.toBeNull()
    expect(diag!.accessibility.issues.some((i) => i.code === 'no-elevator-for-floor')).toBe(true)
  })
})
