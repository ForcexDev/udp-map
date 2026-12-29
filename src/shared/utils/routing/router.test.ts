import { describe, expect, it } from 'vitest'
import { FACULTIES } from '@/shared/data/campusData'
import { mappingDemoDb } from '@/features/mapping/demoStore'
import { demoDb } from '@/features/pins/demoStore'
import type { Area, Building, BuildingFloor, NavEdgeRow, NavNodeRow, Pin } from '@/shared/types/database'
import { rectangleFrom } from '@/shared/utils/geometry'
import {
  STREET_FLAG,
  UnifiedCampusRouter,
  hydrateStreetGraph,
  type NavEndpoint,
  type StreetGraphAsset,
} from './index'

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures de integración end-to-end:
// 1) FIC Producción completo (7 edificios + Patio + 4 áreas núcleo + 13 pines
//    reales con `building_id: null` + 58 nav_nodes huérfanos legados).
// 2) Los 6 escenarios completos del Modo Demo (`supabase === null`).
// ─────────────────────────────────────────────────────────────────────────────

function makeStreetGridForCampus(): StreetGraphAsset {
  // Malla peatonal fiel a las coordenadas reales de Barrio Universitario (Ejército,
  // Vergara, Gorbea, Grajales, República, Alameda) + zona Huechuraba (Santa Clara).
  const q = 1e5
  const oLng = Math.round(-70.6755 * q)
  const oLat = Math.round(-33.463 * q)

  const coordsCentro: [number, number][] = [
    // Eje Av. Ejército Libertador (este de FIC / Medicina)
    [-70.6606, -33.4535], // 0: Ejército / Grajales
    [-70.6606, -33.4528], // 1: Frente E441
    [-70.6606, -33.4520], // 2: Ejército / Gorbea
    [-70.6606, -33.4510], // 3: Ejército / Aulario
    [-70.6612, -33.4486], // 4: Frente Medicina (E233)
    // Eje Calle Vergara (oeste de FIC / V432 / Biblioteca)
    [-70.6619, -33.4535], // 5: Vergara / Grajales
    [-70.6619, -33.4528], // 6: Frente V432
    [-70.6619, -33.4520], // 7: Vergara / Gorbea
    [-70.6619, -33.4513], // 8: Frente Biblioteca (Vergara 324)
    [-70.6619, -33.4495], // 9: Vergara / Alameda sur
    // Eje República (Derecho)
    [-70.6682, -33.4502], // 10: Frente Derecho (República 105)
    [-70.6650, -33.4502], // 11: Conector República - Vergara
  ]

  const nCentro: number[] = []
  for (const [lng, lat] of coordsCentro) {
    nCentro.push(Math.round(lng * q) - oLng, Math.round(lat * q) - oLat)
  }

  const distDm = (a: number, b: number) => {
    const [lo1, la1] = coordsCentro[a]
    const [lo2, la2] = coordsCentro[b]
    const m = Math.hypot((la2 - la1) * 111320, (lo2 - lo1) * 92860)
    return Math.max(10, Math.round(m * 10))
  }

  // [u, v, distDm, flags, nameIdx, hwIdx]
  const rawEdges: [number, number, number, number, number][] = [
    [0, 1, STREET_FLAG.FOOTWAY, 1, 0], // Av. Ejército Libertador
    [1, 2, STREET_FLAG.FOOTWAY, 1, 0],
    [2, 3, STREET_FLAG.FOOTWAY, 1, 0],
    [3, 4, STREET_FLAG.FOOTWAY, 1, 0],
    [5, 6, STREET_FLAG.FOOTWAY, 2, 0], // Vergara
    [6, 7, STREET_FLAG.FOOTWAY, 2, 0],
    [7, 8, STREET_FLAG.FOOTWAY, 2, 0],
    [8, 9, STREET_FLAG.FOOTWAY, 2, 0],
    [0, 5, STREET_FLAG.FOOTWAY | STREET_FLAG.CROSSING, 3, 0], // Grajales
    [2, 7, STREET_FLAG.FOOTWAY | STREET_FLAG.CROSSING, 4, 0], // Gorbea
    [3, 8, STREET_FLAG.FOOTWAY, 5, 0], // Sazié
    [4, 9, STREET_FLAG.FOOTWAY, 6, 0], // Salvador Sanfuentes
    [9, 11, STREET_FLAG.FOOTWAY, 7, 0], // República conector
    [11, 10, STREET_FLAG.FOOTWAY, 7, 0], // Av. República
  ]
  const eCentro: number[] = []
  for (const [u, v, fl, nameIdx, hwIdx] of rawEdges) {
    eCentro.push(u, v, distDm(u, v), fl, nameIdx, hwIdx)
  }

  const hLng = Math.round(-70.6225 * q)
  const hLat = Math.round(-33.4005 * q)
  const coordsHuech: [number, number][] = [
    [-70.6132, -33.3934],
    [-70.6124, -33.3934],
  ]
  const nHuech: number[] = []
  for (const [lng, lat] of coordsHuech) {
    nHuech.push(Math.round(lng * q) - hLng, Math.round(lat * q) - hLat)
  }
  const eHuech = [0, 1, 750, STREET_FLAG.FOOTWAY, 8, 0]

  return {
    v: 1,
    q,
    generatedAt: '2026-12-28',
    highways: ['footway'],
    names: [
      '',
      'Avenida Ejército Libertador',
      'Vergara',
      'Grajales',
      'Gorbea',
      'Sazié',
      'Salvador Sanfuentes',
      'Avenida República',
      'Avenida Santa Clara',
    ],
    zones: [
      {
        id: 'centro',
        bbox: [-70.6755, -33.463, -70.6435, -33.44],
        origin: [oLng, oLat],
        n: nCentro,
        e: eCentro,
        s: [],
        inc: [],
      },
      {
        id: 'huechuraba',
        bbox: [-70.6225, -33.4005, -70.6035, -33.3865],
        origin: [hLng, hLat],
        n: nHuech,
        e: eHuech,
        s: [],
        inc: [],
      },
    ],
  }
}

function makeProdPin(overrides: Partial<Pin> & Pick<Pin, 'id' | 'title' | 'lat' | 'lng'>): Pin {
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
    creator_id: 'admin-prod',
    votes_up: 0,
    votes_down: 0,
    reports: 0,
    is_permanent: true,
    expires_at: null,
    starts_at: null,
    ends_at: null,
    is_official: true,
    created_at: '2026-12-01T12:00:00Z',
    ...overrides,
  }
}

/** Construye el fixture completo de FIC producción (#43 + #44 + #47). */
function buildFicProductionFixture() {
  // Manzana FIC entre Calle Vergara (-70.6619) y Av. Ejército (-70.6606), lat -33.4531..-33.4525
  // Ancho total ~115 m (lng), alto ~66 m (lat).
  const bE441: Building = {
    id: 'E441',
    faculty_id: 'ingenieria',
    name: 'Edificio Ejército 441',
    short_name: 'E441',
    aliases: ['Ejército 441'],
    // Lado este (junto a Av. Ejército): lng -70.66095 .. -70.66073 (~20 m ancho), lat -33.45305 .. -33.45258 (~52 m alto)
    footprint: rectangleFrom([-70.66095, -33.45305], 20, 52),
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 0,
  }
  const bV432: Building = {
    id: 'V432',
    faculty_id: 'ingenieria',
    name: 'Edificio Vergara 432',
    short_name: 'V432',
    aliases: ['Vergara 432'],
    // Lado oeste (junto a Vergara): lng -70.66182 .. -70.66160 (~20 m ancho), lat -33.45305 .. -33.45258 (~52 m alto)
    footprint: rectangleFrom([-70.66182, -33.45305], 20, 52),
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 1,
  }
  const bCK: Building = {
    id: 'CK',
    faculty_id: 'ingenieria',
    name: 'Casino y Kiosco',
    short_name: 'CK',
    aliases: ['Casino FIC'],
    // Edificio interior en el sector norte del Patio
    footprint: rectangleFrom([-70.66145, -33.45274], 18, 14),
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 2,
  }
  const bV432SE: Building = {
    id: 'V432-SE',
    faculty_id: 'ingenieria',
    name: 'Anexo Sur-Este V432',
    short_name: 'V432-SE',
    aliases: [],
    footprint: rectangleFrom([-70.66155, -33.45305], 14, 12),
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 3,
  }
  const bV432Astro: Building = {
    id: 'V432-ASTRO',
    faculty_id: 'ingenieria',
    name: 'Observatorio y Astro',
    short_name: 'V432-ASTRO',
    aliases: [],
    footprint: rectangleFrom([-70.66155, -33.45290], 12, 10),
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 4,
  }
  const bRobotica: Building = {
    id: 'Edificio',
    faculty_id: 'ingenieria',
    name: 'Edificio',
    short_name: 'Edificio',
    aliases: ['Robotica'],
    footprint: rectangleFrom([-70.66120, -33.45305], 14, 12),
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 5,
  }
  const bCIEEE: Building = {
    id: 'C-IEEE',
    faculty_id: 'ingenieria',
    name: 'Centro IEEE',
    short_name: 'C-IEEE',
    aliases: [],
    footprint: rectangleFrom([-70.66120, -33.45270], 12, 10),
    default_floor: 1,
    height_m: null,
    color: null,
    sort_order: 6,
  }

  const buildings = [bE441, bV432, bCK, bV432SE, bV432Astro, bRobotica, bCIEEE]

  const floors: BuildingFloor[] = [
    ...[1, 2, 3, 4, 5].map((level) => ({ building_id: 'E441', level, label: null })),
    ...[-3, -2, -1, 1, 2, 3, 4, 5].map((level) => ({ building_id: 'V432', level, label: null })),
    ...[-1, 1, 2].map((level) => ({ building_id: 'V432-SE', level, label: null })),
    ...[1, 2].map((level) => ({ building_id: 'V432-ASTRO', level, label: null })),
    ...[1, 2].map((level) => ({ building_id: 'CK', level, label: null })),
    ...[1, 2].map((level) => ({ building_id: 'Edificio', level, label: null })),
    { building_id: 'C-IEEE', level: 1, label: null },
  ]

  // Patio central tocando todos los edificios entre V432 y E441
  const patioArea: Area = {
    id: 'area-patio-fic',
    faculty_id: 'ingenieria',
    building_id: null,
    floor: null,
    kind: 'courtyard',
    custom_kind: null,
    name: 'Patio',
    polygon: rectangleFrom([-70.66160, -33.45303], 60, 48),
    color: null,
    sort_order: 0,
  }

  // 4 áreas núcleo con building_id: null (igual que en FIC prod)
  const coreAreas: Area[] = [
    {
      id: 'core-asc-e441',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      kind: 'elevator',
      custom_kind: null,
      name: 'Ascensor',
      polygon: rectangleFrom([-70.66098, -33.45282], 3, 3),
      color: null,
      sort_order: 1,
    },
    {
      id: 'core-esc-e441',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      kind: 'stairs',
      custom_kind: null,
      name: 'Escalera',
      polygon: rectangleFrom([-70.66092, -33.45294], 3, 4),
      color: null,
      sort_order: 2,
    },
    {
      id: 'core-asc-v432',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      kind: 'elevator',
      custom_kind: 'e:5:3',
      name: 'Ascensor',
      polygon: rectangleFrom([-70.66172, -33.45282], 3, 3),
      color: null,
      sort_order: 3,
    },
    {
      id: 'core-esc-v432',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      kind: 'stairs',
      custom_kind: null,
      name: 'Escalera',
      polygon: rectangleFrom([-70.66172, -33.45294], 3, 4),
      color: null,
      sort_order: 4,
    },
  ]

  // 13 pines reales de FIC prod
  const pins: Pin[] = [
    makeProdPin({
      id: 'fic-prod-ent-e441',
      title: 'Entrada Ej. Libertador 441',
      category_id: 'entrada',
      building_id: 'E441',
      floor: 1,
      lng: -70.66074,
      lat: -33.45282,
    }),
    makeProdPin({
      id: 'fic-prod-ent-v432',
      title: 'Entrada Vergara 432',
      category_id: 'entrada',
      building_id: 'V432',
      floor: 1,
      lng: -70.66181,
      lat: -33.45282,
    }),
    // Rampa E441 con building_id: null, floor: null (fuera de huella!)
    makeProdPin({
      id: 'fic-prod-rampa-e441',
      title: 'Rampa E441',
      category_id: 'rampa',
      building_id: null,
      floor: null,
      lng: -70.66068,
      lat: -33.45280,
    }),
    makeProdPin({
      id: 'fic-prod-rampa-v432',
      title: 'Rampa V432',
      category_id: 'rampa',
      building_id: 'V432',
      floor: 1,
      lng: -70.66183,
      lat: -33.45280,
    }),
    // Ascensor E441 con building_id: null (levemente fuera de la huella!)
    makeProdPin({
      id: 'fic-prod-asc-e441',
      title: 'Ascensor E441',
      category_id: 'ascensor',
      building_id: null,
      floor: 1,
      floor_to: 5,
      lng: -70.66097,
      lat: -33.45281,
    }),
    makeProdPin({
      id: 'fic-prod-asc-v432',
      title: 'Ascensor V432',
      category_id: 'ascensor',
      building_id: 'V432',
      floor: -3,
      floor_to: 5,
      lng: -70.66171,
      lat: -33.45281,
    }),
    makeProdPin({
      id: 'fic-prod-esc-e441',
      title: 'Escaleras de Emergencia E441',
      category_id: 'escalera',
      building_id: 'E441',
      floor: 1,
      floor_to: 5,
      lng: -70.66091,
      lat: -33.45293,
    }),
    makeProdPin({
      id: 'fic-prod-esc-v432',
      title: 'Escaleras de emergencia V432',
      category_id: 'escalera',
      building_id: 'V432',
      floor: 1,
      floor_to: 5,
      lng: -70.66171,
      lat: -33.45293,
    }),
    // Escaleras exteriores con building_id: null
    makeProdPin({
      id: 'fic-prod-esc-ext',
      title: 'Escaleras de Emergencia Exteriores',
      category_id: 'escalera',
      building_id: null,
      floor: 1,
      floor_to: 5,
      lng: -70.66099,
      lat: -33.45265,
    }),
    makeProdPin({
      id: 'fic-prod-casino',
      title: 'Casino FIC',
      category_id: 'casino',
      building_id: 'CK',
      floor: 2,
      lng: -70.66136,
      lat: -33.45268,
    }),
    makeProdPin({
      id: 'fic-prod-kiosko',
      title: 'Kiosko FIC',
      category_id: 'comida',
      building_id: 'CK',
      floor: 1,
      lng: -70.66136,
      lat: -33.45268,
    }),
    makeProdPin({
      id: 'fic-prod-pingpong',
      title: 'Mesa de Ping Pong',
      category_id: 'ping-pong',
      building_id: null,
      floor: null,
      lng: -70.66130,
      lat: -33.45285,
    }),
    makeProdPin({
      id: 'fic-prod-evento',
      title: 'Inauguración UDP MAP',
      type: 'event',
      category_id: 'cultura',
      building_id: null,
      floor: null,
      lng: -70.66128,
      lat: -33.45286,
    }),
  ]

  // 58 nav_nodes huérfanos y 48 nav_edges legados apuntando a `ingenieria-e441-original`
  const orphanNavNodes: NavNodeRow[] = Array.from({ length: 58 }, (_, i) => ({
    id: `legacy-e441-${i}`,
    faculty_id: 'ingenieria',
    building_id: 'ingenieria-e441-original',
    floor: (i % 5) + 1,
    kind: i === 0 ? 'entrance' : 'walk',
    lng: -70.66085 + (i % 5) * 0.00001,
    lat: -33.45295 + Math.floor(i / 5) * 0.00001,
    landmark: null,
    via: null,
    area_id: null,
    room_code: null,
    shaft: null,
    width_m: null,
  }))
  const orphanNavEdges: NavEdgeRow[] = Array.from({ length: 48 }, (_, i) => ({
    id: `legacy-edge-${i}`,
    faculty_id: 'ingenieria',
    a: `legacy-e441-${i}`,
    b: `legacy-e441-${i + 1}`,
    kind: 'walk',
    step_free: true,
  }))

  const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
  const router = new UnifiedCampusRouter({
    streetGraph,
    faculties: FACULTIES,
    buildings,
    floors,
    areas: [patioArea, ...coreAreas],
    navNodes: orphanNavNodes,
    navEdges: orphanNavEdges,
    infraPins: pins,
  })

  return { router, pins, buildings }
}

function pinEp(pin: Pin): NavEndpoint {
  return {
    kind: 'pin',
    pinId: pin.id,
    label: pin.title,
    lat: pin.lat,
    lng: pin.lng,
    facultyId: pin.faculty_id,
    buildingId: pin.building_id,
    floor: pin.floor,
    floorTo: pin.floor_to ?? null,
    roomCode: pin.room_code,
    categoryId: pin.category_id,
    areaId: pin.area_id,
  }
}

describe('UnifiedCampusRouter — Fixture real FIC Producción', () => {
  const { router, pins } = buildFicProductionFixture()
  const byId = (id: string) => pins.find((p) => p.id === id)!

  it('descarta los 58 nav_nodes huérfanos y mantiene activos los 7 edificios', () => {
    expect(router.merged.explicitFloorKeys.size).toBe(0)
    expect(router.merged.nodeByExplicitId.size).toBe(0)
    expect(router.getStats().portals).toBeGreaterThanOrEqual(7)
  })

  it('Entrada E441 → Casino FIC (CK P2) vía Patio: fastest ok, accessible avisa honestamente no-elevator-for-floor', () => {
    const cmp = router.computeComparison(
      pinEp(byId('fic-prod-ent-e441')),
      pinEp(byId('fic-prod-casino')),
    )

    expect(cmp.outOfCoverage).toBe(false)
    expect(cmp.computeTimeMs).toBeLessThan(25)

    // Fastest cruza E441 → Patio → CK P1 → CK P2 (escalera interior aproximada)
    expect(cmp.fastest).not.toBeNull()
    expect(cmp.fastest!.touchedBuildingIds).toContain('E441')
    expect(cmp.fastest!.touchedBuildingIds).toContain('CK')
    expect(cmp.fastest!.segments.some((s) => s.areaName === 'Patio')).toBe(true)
    expect(cmp.fastest!.steps.some((s) => s.approximate && s.icon === 'stairs-up')).toBe(true)

    // Accessible jamás inventa un ascensor en CK: devuelve null + diagnóstico exacto
    expect(cmp.accessible).toBeNull()
    expect(cmp.accessibleFallback).not.toBeNull()
    expect(cmp.accessibleFallback!.status).toBe('degraded-barriers')
    expect(
      cmp.accessibleFallback!.accessibility.issues.some(
        (i) =>
          i.severity === 'blocking' &&
          i.code === 'no-elevator-for-floor' &&
          i.buildingId === 'CK' &&
          i.floor === 2,
      ),
    ).toBe(true)

    // En cambio, Kiosko FIC (CK P1) sí es alcanzable en accesible vía Patio
    const cmpKiosko = router.computeComparison(
      pinEp(byId('fic-prod-ent-e441')),
      pinEp(byId('fic-prod-kiosko')),
    )
    expect(cmpKiosko.accessible).not.toBeNull()
    expect(cmpKiosko.accessible!.accessibility.fullyStepFree).toBe(true)
  })

  it('Entrada E441 ↔ Entrada V432 usa atajo por Patio (con Rampa E441 y Rampa V432 en accesible)', () => {
    const cmp = router.computeComparison(
      pinEp(byId('fic-prod-ent-e441')),
      pinEp(byId('fic-prod-ent-v432')),
    )

    expect(cmp.fastest).not.toBeNull()
    expect(cmp.accessible).not.toBeNull()

    // Cruza por Patio en lugar de rodear la manzana por Grajales/Gorbea (> 200 m)
    expect(cmp.fastest!.distanceMeters).toBeLessThan(150)
    expect(cmp.fastest!.segments.some((s) => s.areaName === 'Patio')).toBe(true)
    expect(cmp.fastest!.shortcutLabel).toContain('Patio')

    expect(cmp.accessible!.distanceMeters).toBeLessThan(150)
    expect(cmp.accessible!.segments.some((s) => s.areaName === 'Patio')).toBe(true)

    // Además, viniendo desde Av. Ejército hacia Calle Vergara cruza por Rampa E441 y Rampa V432
    const streetCmp = router.computeComparison(
      {
        kind: 'coord',
        label: 'Av. Ejército',
        lat: -33.45282,
        lng: -70.6606,
        facultyId: null,
        buildingId: null,
        floor: null,
      },
      {
        kind: 'coord',
        label: 'Calle Vergara',
        lat: -33.45282,
        lng: -70.6619,
        facultyId: null,
        buildingId: null,
        floor: null,
      },
    )
    expect(streetCmp.accessible).not.toBeNull()
    expect(streetCmp.accessible!.distanceMeters).toBeLessThan(170)
    expect(streetCmp.accessible!.accessibility.usesRamp).toBe(true)
    expect(streetCmp.accessible!.shortcutLabel).toContain('Patio')
  })

  it('V432 S3 → V432 P5 usa Ascensor V432 (-3..5) cubriendo exactamente 7 pisos sin piso 0', () => {
    const cmp = router.computeComparison(
      {
        kind: 'pin',
        pinId: 'v432-s3',
        label: 'Subterráneo 3 V432',
        lat: -33.45285,
        lng: -70.66170,
        facultyId: 'ingenieria',
        buildingId: 'V432',
        floor: -3,
      },
      {
        kind: 'pin',
        pinId: 'v432-p5',
        label: 'Piso 5 V432',
        lat: -33.45285,
        lng: -70.66170,
        facultyId: 'ingenieria',
        buildingId: 'V432',
        floor: 5,
      },
    )

    expect(cmp.accessible).not.toBeNull()
    expect(cmp.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmp.accessible!.accessibility.usesStairs).toBe(false)
    expect(cmp.accessible!.floorsTraversed).toBe(7)
    expect(cmp.accessible!.steps.some((s) => s.text.includes('Ascensor V432'))).toBe(true)
  })

  it('E441 P1 → E441 P4 encuentra Ascensor E441 pese a tener building_id: null', () => {
    const cmp = router.computeComparison(
      {
        kind: 'pin',
        pinId: 'e441-p1',
        label: 'Hall E441 P1',
        lat: -33.45282,
        lng: -70.66084,
        facultyId: 'ingenieria',
        buildingId: 'E441',
        floor: 1,
      },
      {
        kind: 'pin',
        pinId: 'e441-p4',
        label: 'Sala E441 P4',
        lat: -33.45282,
        lng: -70.66084,
        facultyId: 'ingenieria',
        buildingId: 'E441',
        floor: 4,
      },
    )

    expect(cmp.fastest).not.toBeNull()
    expect(cmp.accessible).not.toBeNull()
    expect(cmp.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmp.accessible!.accessibility.fullyStepFree).toBe(true)
    expect(cmp.accessible!.steps.some((s) => s.text.includes('Ascensor E441'))).toBe(true)
    expect(cmp.accessible!.floorsTraversed).toBe(3)
  })
})

describe('UnifiedCampusRouter — Los 6 escenarios del Modo Demo', () => {
  const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
  const mapping = mappingDemoDb.snapshot()
  const nav = mappingDemoDb.allNavSnapshot()
  const router = new UnifiedCampusRouter({
    streetGraph,
    faculties: FACULTIES,
    buildings: mapping.buildings,
    floors: mapping.floors,
    areas: mapping.areas,
    navNodes: nav.nodes,
    navEdges: nav.edges,
    infraPins: demoDb.pins,
  })

  const demoPin = (id: string) => {
    const p = demoDb.pins.find((x) => x.id === id)
    if (!p) throw new Error(`Demo pin missing: ${id}`)
    return pinEp(p)
  }

  it('Escenario 1 — Calle OSM ↔ Sala explícita V432: Biblioteca → Sala 413', () => {
    const cmp = router.computeComparison(demoPin('bib-entrada-1'), demoPin('v432-s413'))
    expect(cmp.fastest).not.toBeNull()
    expect(cmp.accessible).not.toBeNull()
    expect(cmp.fastest!.outdoorMeters).toBeGreaterThan(50)
    expect(cmp.fastest!.indoorMeters).toBeGreaterThan(10)
    expect(cmp.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmp.accessible!.accessibility.usesStairs).toBe(false)
    expect(cmp.accessible!.microaddress?.line1).toContain('Vergara 432')
  })

  it('Escenario 2 — Pin-a-Pin explícito: Auditorio V432 (P3) → Sala 515 (P5)', () => {
    const cmp = router.computeComparison(demoPin('v432-au'), demoPin('v432-s515'))
    expect(cmp.fastest).not.toBeNull()
    expect(cmp.accessible).not.toBeNull()
    expect(cmp.fastest!.floorsTraversed).toBe(2)
    expect(cmp.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmp.accessible!.accessibility.usesStairs).toBe(false)
  })

  it('Escenario 3 — Pin-a-Pin sintético multipiso: Entrada FIC → Casino FIC (Sub -3)', () => {
    const cmp = router.computeComparison(demoPin('fic-entrada-1'), demoPin('fic-casino-s3'))
    expect(cmp.fastest).not.toBeNull()
    expect(cmp.accessible).not.toBeNull()
    expect(cmp.fastest!.floorsTraversed).toBe(3)
    expect(cmp.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmp.accessible!.accessibility.usesStairs).toBe(false)
  })

  it('Escenario 4 — Explícito ↔ Sintético vía patio: Sala 413 (V432) → Sala 101 (FIC)', () => {
    const cmp = router.computeComparison(demoPin('v432-s413'), demoPin('fic-101'))
    expect(cmp.fastest).not.toBeNull()
    expect(cmp.accessible).not.toBeNull()
    expect(cmp.fastest!.touchedBuildingIds).toContain('V432')
    expect(cmp.accessible!.accessibility.usesStairs).toBe(false)
  })

  it('Escenario 5 — Calle pura entre facultades sin mapeo interior: Derecho → Medicina', () => {
    const derecho = FACULTIES.find((f) => f.id === 'derecho')!
    const medicina = FACULTIES.find((f) => f.id === 'medicina')!
    const cmp = router.computeComparison(
      {
        kind: 'faculty',
        facultyId: derecho.id,
        label: derecho.name,
        lat: derecho.lat,
        lng: derecho.lng,
      },
      {
        kind: 'faculty',
        facultyId: medicina.id,
        label: medicina.name,
        lat: medicina.lat,
        lng: medicina.lng,
      },
    )
    expect(cmp.fastest).not.toBeNull()
    expect(cmp.accessible).not.toBeNull()
    expect(cmp.fastest!.distanceMeters).toBeGreaterThan(400)
    expect(cmp.fastest!.steps.length).toBeGreaterThanOrEqual(2)
  })

  it('Escenario 6 — Barrera en piso alto sin ascensor + fuera de cobertura + cross-campus', () => {
    // 6A. Pin en piso 3 de Biblioteca sin ascensor mapeado → accessible bloqueado con aviso honesto
    const bibUpperPin: NavEndpoint = {
      kind: 'pin',
      pinId: 'bib-p3-estudio',
      label: 'Grupo Cálculo II (Piso 3)',
      lat: -33.451285,
      lng: -70.661717,
      facultyId: 'biblioteca',
      buildingId: null,
      floor: 3,
    }
    const cmpBarrier = router.computeComparison(demoPin('fic-entrada-1'), bibUpperPin)
    expect(cmpBarrier.fastest).not.toBeNull()
    expect(cmpBarrier.accessible).toBeNull()
    expect(cmpBarrier.accessibleFallback).not.toBeNull()
    expect(
      cmpBarrier.accessibleFallback!.accessibility.issues.some(
        (i) => i.code === 'no-elevator-for-floor',
      ),
    ).toBe(true)

    // 6B. Origen GPS fuera de Santiago Centro (Providencia) → externalHandoff + indoorTailRoute
    const cmpOutside = router.computeComparison(
      { kind: 'gps', lat: -33.425, lng: -70.61 },
      demoPin('v432-s413'),
    )
    expect(cmpOutside.outOfCoverage).toBe(true)
    expect(cmpOutside.crossCampus).toBe(false)
    expect(cmpOutside.externalHandoff).not.toBeNull()
    expect(cmpOutside.externalHandoff!.travelMode).toBe('transit')
    expect(cmpOutside.externalHandoff!.nearestMetro).not.toBeNull()
    expect(cmpOutside.indoorTailRoute).not.toBeNull()

    // 6C. Cross-campus: Centro → Economía Huechuraba
    const economia = FACULTIES.find((f) => f.id === 'economia')!
    const cmpCross = router.computeComparison(demoPin('fic-entrada-1'), {
      kind: 'faculty',
      facultyId: economia.id,
      label: economia.name,
      lat: economia.lat,
      lng: economia.lng,
    })
    expect(cmpCross.crossCampus).toBe(true)
    expect(cmpCross.externalHandoff).not.toBeNull()
    expect(cmpCross.externalHandoff!.travelMode).toBe('transit')
    expect(cmpCross.externalHandoff!.googleMapsUrl).toContain('travelmode=transit')
  })
})
