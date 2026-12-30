// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { FACULTIES } from '@/shared/data/campusData'
import { mappingDemoDb } from '@/features/mapping/demoStore'
import { demoDb } from '@/features/pins/demoStore'
import type { Area, Building, BuildingFloor, NavEdgeRow, NavNodeRow, Pin } from '@/shared/types/database'
import { isPointInPolygon } from '@/shared/utils/geo'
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
function buildFicProductionFixture(options?: {
  streetGraph?: ReturnType<typeof hydrateStreetGraph> | null
}) {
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

  const streetGraph =
    options && 'streetGraph' in options
      ? (options.streetGraph ?? null)
      : hydrateStreetGraph(makeStreetGridForCampus())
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
  // Warm-up de JIT para que `computeTimeMs < 25` mida el algoritmo y no la
  // compilación inicial bajo carga paralela de workers.
  router.computeComparison(pinEp(byId('fic-prod-ent-e441')), pinEp(byId('fic-prod-casino')))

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

describe('UnifiedCampusRouter — Regresiones P1/P2 (offline, handoff interior, mixto Capa 2+3 y rampas explícitas)', () => {
  it('(a) degrada limpiamente con streetGraph: null manteniendo ruteo interior y narrando Patio → CK', () => {
    const { router, pins } = buildFicProductionFixture({ streetGraph: null })
    const byId = (id: string) => pins.find((p) => p.id === id)!

    expect(router.merged.streetGraph).toBeNull()

    // E441 → Casino FIC (CK P2) vía Patio sin grafo de calles
    const cmpCasino = router.computeComparison(
      pinEp(byId('fic-prod-ent-e441')),
      pinEp(byId('fic-prod-casino')),
    )
    expect(cmpCasino.outOfCoverage).toBe(false)
    expect(cmpCasino.fastest).not.toBeNull()
    expect(cmpCasino.fastest!.touchedBuildingIds).toContain('E441')
    expect(cmpCasino.fastest!.touchedBuildingIds).toContain('CK')
    expect(cmpCasino.fastest!.segments.some((s) => s.areaName === 'Patio')).toBe(true)
    // Aunque contact.distanceM <= 0.5, debe narrar «Cruza Patio» e «Ingresa a CK»
    expect(
      cmpCasino.fastest!.steps.some((s) => s.icon === 'courtyard' && /Patio/.test(s.text)),
    ).toBe(true)
    expect(
      cmpCasino.fastest!.steps.some(
        (s) => s.icon === 'entrance' && s.buildingId === 'CK' && /CK/.test(s.text),
      ),
    ).toBe(true)
    expect(cmpCasino.accessible).toBeNull()
    expect(cmpCasino.accessibleFallback).not.toBeNull()

    // Kiosko FIC (CK P1) accesible sin streetGraph
    const cmpKiosko = router.computeComparison(
      pinEp(byId('fic-prod-ent-e441')),
      pinEp(byId('fic-prod-kiosko')),
    )
    expect(cmpKiosko.accessible).not.toBeNull()
    expect(cmpKiosko.accessible!.accessibility.fullyStepFree).toBe(true)

    // Handoff externo offline para edificio interior CK sigue apuntando a entrada a calle real
    const cmpOfflineOutside = router.computeComparison(
      { kind: 'gps', lat: -33.425, lng: -70.61 },
      pinEp(byId('fic-prod-casino')),
    )
    expect(cmpOfflineOutside.crossCampus).toBe(true)
    expect(cmpOfflineOutside.externalHandoff).not.toBeNull()
    expect(cmpOfflineOutside.externalHandoff!.entranceTitle).toMatch(
      /Entrada (Ej\. Libertador 441|Vergara 432)/,
    )
    expect(cmpOfflineOutside.indoorTailRoute).not.toBeNull()
    expect(cmpOfflineOutside.indoorTailRoute!.segments.some((s) => s.areaName === 'Patio')).toBe(
      true,
    )
  })

  it('(b) externalHandoff + indoorTailRoute para CK · Casino FIC elige Entrada E441/V432 y cruza Patio hasta CK', () => {
    const { router, pins } = buildFicProductionFixture()
    const casino = pins.find((p) => p.id === 'fic-prod-casino')!

    const cmp = router.computeComparison({ kind: 'gps', lat: -33.425, lng: -70.61 }, pinEp(casino))

    expect(cmp.outOfCoverage).toBe(true)
    expect(cmp.externalHandoff).not.toBeNull()
    expect(cmp.externalHandoff!.entranceTitle).toMatch(/Entrada (Ej\. Libertador 441|Vergara 432)/)
    expect(cmp.externalHandoff!.entranceTitle).not.toContain('Acceso CK')
    expect(cmp.externalHandoff!.entranceHasRamp).toBe(true)

    expect(cmp.indoorTailRoute).not.toBeNull()
    const tail = cmp.indoorTailRoute!
    // Debe entrar por el edificio perimetral elegido (E441 o V432), cruzar Patio y entrar a CK
    expect(
      tail.touchedBuildingIds.includes('E441') || tail.touchedBuildingIds.includes('V432'),
    ).toBe(true)
    expect(tail.touchedBuildingIds).toContain('CK')
    expect(tail.segments.some((s) => s.areaName === 'Patio')).toBe(true)
    expect(tail.steps.some((s) => s.icon === 'courtyard' && /Patio/.test(s.text))).toBe(true)
    expect(
      tail.steps.some((s) => s.icon === 'entrance' && s.buildingId === 'CK' && /CK/.test(s.text)),
    ).toBe(true)
  })

  it('(c) edificio mixto Capa 2 (P1 explícito) + Capa 3 (P2 sintético) cose el núcleo vertical y alcanza P2', () => {
    const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
    const bMix: Building = {
      id: 'MIX',
      faculty_id: 'ingenieria',
      name: 'Edificio Mixto',
      short_name: 'MIX',
      aliases: [],
      footprint: rectangleFrom([-70.66095, -33.45305], 20, 40),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [
      { building_id: 'MIX', level: 1, label: null },
      { building_id: 'MIX', level: 2, label: null },
    ]
    // Capa 2 explícita SOLO en P1, sin ningún shaft explícito
    const navNodes: NavNodeRow[] = [
      {
        id: 'mix-ent',
        faculty_id: 'ingenieria',
        building_id: 'MIX',
        floor: 1,
        kind: 'entrance',
        lng: -70.66074,
        lat: -33.45285,
        landmark: 'Entrada MIX',
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: 2,
      },
      {
        id: 'mix-hall',
        faculty_id: 'ingenieria',
        building_id: 'MIX',
        floor: 1,
        kind: 'walk',
        lng: -70.66084,
        lat: -33.45285,
        landmark: 'Hall MIX',
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: 2,
      },
      {
        id: 'mix-r101',
        faculty_id: 'ingenieria',
        building_id: 'MIX',
        floor: 1,
        kind: 'room',
        lng: -70.66090,
        lat: -33.45285,
        landmark: 'Sala M101',
        via: null,
        area_id: null,
        room_code: 'MIX.1.M101',
        shaft: null,
        width_m: null,
      },
    ]
    const navEdges: NavEdgeRow[] = [
      {
        id: 'mix-e1',
        faculty_id: 'ingenieria',
        a: 'mix-ent',
        b: 'mix-hall',
        kind: 'walk',
        step_free: true,
      },
      {
        id: 'mix-e2',
        faculty_id: 'ingenieria',
        a: 'mix-hall',
        b: 'mix-r101',
        kind: 'walk',
        step_free: true,
      },
    ]
    const elevPin = makeProdPin({
      id: 'mix-asc',
      title: 'Ascensor MIX',
      category_id: 'ascensor',
      building_id: 'MIX',
      floor: 1,
      floor_to: 2,
      lng: -70.66084,
      lat: -33.45274,
    })
    const rampPin = makeProdPin({
      id: 'mix-ramp',
      title: 'Rampa MIX',
      category_id: 'rampa',
      building_id: 'MIX',
      floor: 1,
      lng: -70.66073,
      lat: -33.45285,
    })

    const routerWithElev = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bMix],
      floors,
      areas: [],
      navNodes,
      navEdges,
      infraPins: [elevPin, rampPin],
    })
    expect(routerWithElev.merged.explicitFloorKeys.has('MIX::1')).toBe(true)
    expect(routerWithElev.merged.explicitFloorKeys.has('MIX::2')).toBe(false)

    const p2Dest: NavEndpoint = {
      kind: 'pin',
      pinId: 'mix-p2-lab',
      label: 'Laboratorio P2',
      lat: -33.45280,
      lng: -70.66085,
      facultyId: 'ingenieria',
      buildingId: 'MIX',
      floor: 2,
    }
    const streetOrig: NavEndpoint = {
      kind: 'coord',
      label: 'Av. Ejército',
      lat: -33.45285,
      lng: -70.6606,
      facultyId: null,
      buildingId: null,
      floor: null,
    }

    const cmpElev = routerWithElev.computeComparison(streetOrig, p2Dest)
    expect(cmpElev.fastest).not.toBeNull()
    expect(cmpElev.accessible).not.toBeNull()
    expect(cmpElev.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmpElev.accessible!.accessibility.fullyStepFree).toBe(true)
    expect(cmpElev.accessible!.floorsTraversed).toBe(1)

    // Sin ascensor ni escalera mapeada: escalera inferida (Step 8C) cosida a P1 explícito
    // permite fastest a P2 y bloquea honestamente accessible.
    const routerNoCore = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bMix],
      floors,
      areas: [],
      navNodes,
      navEdges,
      infraPins: [rampPin],
    })
    const cmpNoCore = routerNoCore.computeComparison(streetOrig, p2Dest)
    expect(cmpNoCore.fastest).not.toBeNull()
    expect(cmpNoCore.fastest!.floorsTraversed).toBe(1)
    expect(cmpNoCore.accessible).toBeNull()
    expect(cmpNoCore.accessibleFallback).not.toBeNull()
    expect(
      cmpNoCore.accessibleFallback!.accessibility.issues.some(
        (i) => i.code === 'no-elevator-for-floor' && i.buildingId === 'MIX' && i.floor === 2,
      ),
    ).toBe(true)
  })

  it('(d) entrada explícita (Capa 2) sin rampa bloquea en accesible si existe otra con rampa, o advierte si es la única', () => {
    const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
    const bExp: Building = {
      id: 'EXP2',
      faculty_id: 'ingenieria',
      name: 'Edificio Explícito',
      short_name: 'EXP2',
      aliases: [],
      footprint: rectangleFrom([-70.66095, -33.45305], 20, 52),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [{ building_id: 'EXP2', level: 1, label: null }]
    const navNodesTwoEnt: NavNodeRow[] = [
      {
        id: 'exp-out-n',
        faculty_id: 'ingenieria',
        building_id: null,
        floor: null,
        kind: 'outdoor',
        lng: -70.66065,
        lat: -33.45265,
        landmark: 'Vereda Norte',
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: null,
      },
      {
        id: 'exp-ent-noramp',
        faculty_id: 'ingenieria',
        building_id: 'EXP2',
        floor: 1,
        kind: 'entrance',
        lng: -70.66074,
        lat: -33.45265,
        landmark: 'Entrada Norte (peldaños)',
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: 2,
      },
      {
        id: 'exp-hall-n',
        faculty_id: 'ingenieria',
        building_id: 'EXP2',
        floor: 1,
        kind: 'walk',
        lng: -70.66084,
        lat: -33.45265,
        landmark: null,
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: 2,
      },
      {
        id: 'exp-hall-s',
        faculty_id: 'ingenieria',
        building_id: 'EXP2',
        floor: 1,
        kind: 'walk',
        lng: -70.66084,
        lat: -33.45300,
        landmark: null,
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: 2,
      },
      {
        id: 'exp-ent-ramp',
        faculty_id: 'ingenieria',
        building_id: 'EXP2',
        floor: 1,
        kind: 'entrance',
        lng: -70.66074,
        lat: -33.45300,
        landmark: 'Entrada Sur con Rampa',
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: 2,
      },
      {
        id: 'exp-out-s',
        faculty_id: 'ingenieria',
        building_id: null,
        floor: null,
        kind: 'outdoor',
        lng: -70.66065,
        lat: -33.45300,
        landmark: 'Vereda Sur',
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: null,
      },
      {
        id: 'exp-room',
        faculty_id: 'ingenieria',
        building_id: 'EXP2',
        floor: 1,
        kind: 'room',
        lng: -70.66090,
        lat: -33.45265,
        landmark: 'Sala Norte',
        via: null,
        area_id: null,
        room_code: 'EXP2.1.S101',
        shaft: null,
        width_m: null,
      },
    ]
    const navEdgesTwoEnt: NavEdgeRow[] = [
      { id: 'ee1', faculty_id: 'ingenieria', a: 'exp-out-n', b: 'exp-ent-noramp', kind: 'walk', step_free: true },
      { id: 'ee2', faculty_id: 'ingenieria', a: 'exp-ent-noramp', b: 'exp-hall-n', kind: 'walk', step_free: true },
      { id: 'ee3', faculty_id: 'ingenieria', a: 'exp-hall-n', b: 'exp-room', kind: 'walk', step_free: true },
      { id: 'ee4', faculty_id: 'ingenieria', a: 'exp-hall-n', b: 'exp-hall-s', kind: 'walk', step_free: true },
      { id: 'ee5', faculty_id: 'ingenieria', a: 'exp-hall-s', b: 'exp-ent-ramp', kind: 'walk', step_free: true },
      { id: 'ee6', faculty_id: 'ingenieria', a: 'exp-ent-ramp', b: 'exp-out-s', kind: 'walk', step_free: true },
    ]
    const southRamp = makeProdPin({
      id: 'exp-rampa-sur',
      title: 'Rampa Sur EXP2',
      category_id: 'rampa',
      building_id: 'EXP2',
      floor: 1,
      lng: -70.66071,
      lat: -33.45300,
    })

    // 1. Con otra entrada provista de rampa: accessible desvía por Entrada Sur en ambos sentidos
    const routerTwoEnt = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bExp],
      floors,
      areas: [],
      navNodes: navNodesTwoEnt,
      navEdges: navEdgesTwoEnt,
      infraPins: [southRamp],
    })
    const northStreet: NavEndpoint = {
      kind: 'coord',
      label: 'Av. Ejército Norte',
      lat: -33.45265,
      lng: -70.66060,
      facultyId: null,
      buildingId: null,
      floor: null,
    }
    const roomDest: NavEndpoint = {
      kind: 'pin',
      pinId: 'exp-room-pin',
      label: 'Sala Norte',
      lat: -33.45265,
      lng: -70.66090,
      facultyId: 'ingenieria',
      buildingId: 'EXP2',
      floor: 1,
      roomCode: 'EXP2.1.S101',
    }

    const cmpEnter = routerTwoEnt.computeComparison(northStreet, roomDest)
    expect(cmpEnter.fastest).not.toBeNull()
    expect(cmpEnter.accessible).not.toBeNull()
    expect(cmpEnter.accessible!.distanceMeters).toBeGreaterThan(cmpEnter.fastest!.distanceMeters + 25)
    expect(cmpEnter.accessible!.accessibility.usesRamp).toBe(true)
    expect(cmpEnter.accessible!.accessibility.fullyStepFree).toBe(true)

    const cmpExit = routerTwoEnt.computeComparison(roomDest, northStreet)
    expect(cmpExit.fastest).not.toBeNull()
    expect(cmpExit.accessible).not.toBeNull()
    expect(cmpExit.accessible!.distanceMeters).toBeGreaterThan(cmpExit.fastest!.distanceMeters + 25)
    expect(cmpExit.accessible!.accessibility.usesRamp).toBe(true)

    // 2. Sin ninguna rampa registrada en el edificio: permite pasar con aviso `unconfirmed-entrance-ramp`
    const routerNoRamp = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bExp],
      floors,
      areas: [],
      navNodes: navNodesTwoEnt.slice(0, 3).concat(navNodesTwoEnt[6]),
      navEdges: navEdgesTwoEnt.slice(0, 3),
      infraPins: [],
    })
    const cmpWarn = routerNoRamp.computeComparison(northStreet, roomDest)
    expect(cmpWarn.accessible).not.toBeNull()
    expect(
      cmpWarn.accessible!.accessibility.issues.some((i) => i.code === 'unconfirmed-entrance-ramp'),
    ).toBe(true)
  })

  it('preserva verified al deduplicar área núcleo admin ↔ pin comunitario y conserva unconfirmedRange al apilar pines sin floor_to', () => {
    const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
    const bCore: Building = {
      id: 'CORE5',
      faculty_id: 'ingenieria',
      name: 'Edificio Cinco Pisos',
      short_name: 'CORE5',
      aliases: [],
      footprint: rectangleFrom([-70.66095, -33.45305], 20, 40),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [1, 2, 3, 4, 5].map((level) => ({
      building_id: 'CORE5',
      level,
      label: null,
    }))
    const adminElevArea: Area = {
      id: 'core5-asc-area',
      faculty_id: 'ingenieria',
      building_id: 'CORE5',
      floor: null,
      kind: 'elevator',
      custom_kind: 'e:5:0',
      name: 'Ascensor Admin',
      polygon: rectangleFrom([-70.66086, -33.45290], 3, 3),
      color: null,
      sort_order: 0,
    }
    // Sugerencia estudiantil (is_permanent: false) sobre el área verificada por admin
    const studentElevPin = makeProdPin({
      id: 'core5-asc-sug',
      title: 'Ascensor Principal',
      category_id: 'ascensor',
      building_id: 'CORE5',
      floor: 1,
      floor_to: 5,
      lng: -70.66085,
      lat: -33.45289,
      is_permanent: false,
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    })
    const routerDedup = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bCore],
      floors,
      areas: [adminElevArea],
      navNodes: [],
      navEdges: [],
      infraPins: [studentElevPin],
    })
    const p1: NavEndpoint = {
      kind: 'pin',
      pinId: 'c5-p1',
      label: 'Hall P1',
      lat: -33.45285,
      lng: -70.66084,
      facultyId: 'ingenieria',
      buildingId: 'CORE5',
      floor: 1,
    }
    const p5: NavEndpoint = {
      kind: 'pin',
      pinId: 'c5-p5',
      label: 'Sala P5',
      lat: -33.45285,
      lng: -70.66084,
      facultyId: 'ingenieria',
      buildingId: 'CORE5',
      floor: 5,
    }
    const cmpDedup = routerDedup.computeComparison(p1, p5)
    expect(cmpDedup.accessible).not.toBeNull()
    expect(cmpDedup.accessible!.accessibility.usesUnverifiedInfra).toBe(false)

    // Pines verticales solitarios apilados (P1 y P3 sin floor_to) sobre edificio de 5 pisos:
    // no debe perder `unconfirmedRange` al inferir hasta P5.
    const stackPin1 = makeProdPin({
      id: 'c5-stack-1',
      title: 'Ascensor Norte',
      category_id: 'ascensor',
      building_id: 'CORE5',
      floor: 1,
      floor_to: null,
      lng: -70.66084,
      lat: -33.45282,
    })
    const stackPin3 = makeProdPin({
      id: 'c5-stack-3',
      title: 'Ascensor Norte',
      category_id: 'ascensor',
      building_id: 'CORE5',
      floor: 3,
      floor_to: null,
      lng: -70.66084,
      lat: -33.45282,
    })
    const routerStacked = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bCore],
      floors,
      areas: [],
      navNodes: [],
      navEdges: [],
      infraPins: [stackPin1, stackPin3],
    })
    const cmpStacked = routerStacked.computeComparison(p1, p5)
    expect(cmpStacked.accessible).not.toBeNull()
    expect(
      cmpStacked.accessible!.accessibility.issues.some(
        (i) => i.code === 'unconfirmed-elevator-range',
      ),
    ).toBe(true)
  })

  it('(f) red interior de campus une edificios separados del polígono Patio y nodos nav_nodes parciales sin entrance/walk no bloquean E441', () => {
    const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
    // E441 al este, CK al norte (separado del Patio sur por >25 m), V432 al oeste, Patio solo al sur
    const e441: Building = {
      id: 'E441-LIVE',
      faculty_id: 'ingenieria',
      name: 'Edificio Ejército 441',
      short_name: 'E441',
      aliases: [],
      footprint: rectangleFrom([-70.66080, -33.45295], 16, 36),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const ck: Building = {
      id: 'CK-LIVE',
      faculty_id: 'ingenieria',
      name: 'Casino y Kiosco',
      short_name: 'CK',
      aliases: [],
      footprint: rectangleFrom([-70.66102, -33.45274], 14, 14),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 1,
    }
    const v432: Building = {
      id: 'V432-LIVE',
      faculty_id: 'ingenieria',
      name: 'Edificio Vergara 432',
      short_name: 'V432',
      aliases: [],
      footprint: rectangleFrom([-70.66134, -33.45295], 16, 36),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 2,
    }
    const patioSur: Area = {
      id: 'patio-sur',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      name: 'Patio',
      kind: 'courtyard',
      custom_kind: null,
      polygon: rectangleFrom([-70.66118, -33.45318], 20, 12),
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [
      { building_id: 'E441-LIVE', level: 1, label: null },
      { building_id: 'CK-LIVE', level: 1, label: null },
      { building_id: 'CK-LIVE', level: 2, label: null },
      { building_id: 'V432-LIVE', level: 1, label: null },
    ]
    // Nodos parciales sin `entrance` ni `walk` (como el borrador incompleto de E441 en producción)
    const stubNodes: NavNodeRow[] = [
      {
        id: 'stub-s1',
        faculty_id: 'ingenieria',
        building_id: 'E441-LIVE',
        floor: 1,
        kind: 'stairs',
        lng: -70.66072,
        lat: -33.45280,
        landmark: 'Escalera borrador',
        via: null,
        area_id: null,
        room_code: null,
        shaft: 'ESC',
        width_m: 1.5,
      },
      {
        id: 'stub-d1',
        faculty_id: 'ingenieria',
        building_id: 'E441-LIVE',
        floor: 1,
        kind: 'door',
        lng: -70.66074,
        lat: -33.45282,
        landmark: 'Puerta borrador',
        via: null,
        area_id: null,
        room_code: null,
        shaft: null,
        width_m: 1,
      },
    ]
    const stubEdges: NavEdgeRow[] = [
      {
        id: 'stub-e1',
        faculty_id: 'ingenieria',
        a: 'stub-s1',
        b: 'stub-d1',
        kind: 'walk',
        step_free: true,
      },
    ]
    const entE441 = makeProdPin({
      id: 'ent-e441-live',
      title: 'Entrada Ej. Libertador 441',
      category_id: 'entrada',
      building_id: 'E441-LIVE',
      floor: 1,
      lng: -70.66062,
      lat: -33.45280,
    })
    const entV432 = makeProdPin({
      id: 'ent-v432-live',
      title: 'Entrada Vergara 432',
      category_id: 'entrada',
      building_id: 'V432-LIVE',
      floor: 1,
      lng: -70.66135,
      lat: -33.45280,
    })
    const rampaE441 = makeProdPin({
      id: 'rampa-e441-live',
      title: 'Rampa E441',
      category_id: 'rampa',
      building_id: null,
      floor: null,
      lng: -70.66065,
      lat: -33.45280,
    })
    const rampaV432 = makeProdPin({
      id: 'rampa-v432-live',
      title: 'Rampa V432',
      category_id: 'rampa',
      building_id: 'V432-LIVE',
      floor: 1,
      lng: -70.66132,
      lat: -33.45280,
    })

    const router = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [e441, ck, v432],
      floors,
      areas: [patioSur],
      navNodes: stubNodes,
      navEdges: stubEdges,
      infraPins: [entE441, entV432, rampaE441, rampaV432],
    })

    const epE441: NavEndpoint = {
      kind: 'pin',
      pinId: entE441.id,
      label: entE441.title,
      lat: entE441.lat,
      lng: entE441.lng,
      facultyId: 'ingenieria',
      buildingId: 'E441-LIVE',
      floor: 1,
    }
    const epV432: NavEndpoint = {
      kind: 'pin',
      pinId: entV432.id,
      label: entV432.title,
      lat: entV432.lat,
      lng: entV432.lng,
      facultyId: 'ingenieria',
      buildingId: 'V432-LIVE',
      floor: 1,
    }
    const epCasino: NavEndpoint = {
      kind: 'pin',
      pinId: 'casino-live',
      label: 'Casino FIC',
      lat: -33.45267,
      lng: -70.66095,
      facultyId: 'ingenieria',
      buildingId: 'CK-LIVE',
      floor: 2,
    }

    // Ruta A: E441 -> Casino FIC (CK P2) debe conectar por red interior y avisar falta de ascensor
    const cmpA = router.computeComparison(epE441, epCasino)
    expect(cmpA.fastest).not.toBeNull()
    expect(cmpA.fastest!.touchedBuildingIds).toContain('CK-LIVE')
    expect(cmpA.accessible).toBeNull()
    expect(cmpA.accessibleFallback?.accessibility.warningKey).toBe('wayfinder.v2.barrierNoElevator')

    // Ruta B: E441 -> V432 debe cortar por el campus interior (< 140 m) en vez de dar la vuelta exterior
    const cmpB = router.computeComparison(epE441, epV432)
    expect(cmpB.fastest).not.toBeNull()
    expect(cmpB.fastest!.distanceMeters).toBeLessThan(140)
    expect(cmpB.accessible).not.toBeNull()
    expect(cmpB.accessible!.distanceMeters).toBeLessThan(140)
  })

  it('(g) Ping Pong → Entrada V432 rodea V432-ASTRO por el patio y cruza recto por dentro de V432 sin atravesar edificios ajenos', () => {
    const { router, pins, buildings } = buildFicProductionFixture()
    const byId = (id: string) => pins.find((p) => p.id === id)!
    const astro = buildings.find((b) => b.id === 'V432-ASTRO')!

    const cmpV432 = router.computeComparison(
      pinEp(byId('fic-prod-pingpong')),
      pinEp(byId('fic-prod-ent-v432')),
    )
    expect(cmpV432.fastest).not.toBeNull()
    expect(cmpV432.accessible).not.toBeNull()

    for (const route of [cmpV432.fastest!, cmpV432.accessible!]) {
      // Solo puede entrar al edificio propio de la entrada (V432), nunca a V432-ASTRO ni a otros edificios
      expect(route.touchedBuildingIds).toEqual(['V432'])
      expect(route.distanceMeters).toBeLessThan(130)

      // Ningún segmento exterior ni transición puede muestrear puntos dentro de V432-ASTRO
      for (const seg of route.segments) {
        if (seg.buildingId === 'V432') continue
        for (let i = 0; i < seg.coordinates.length - 1; i++) {
          const [aLng, aLat] = seg.coordinates[i]
          const [bLng, bLat] = seg.coordinates[i + 1]
          for (const t of [0.25, 0.5, 0.75]) {
            const lng = aLng + (bLng - aLng) * t
            const lat = aLat + (bLat - aLat) * t
            expect(isPointInPolygon({ lat, lng }, astro.footprint)).toBe(false)
          }
        }
      }
    }

    // Y hacia Casino FIC (CK) tampoco debe usar E441, V432-ASTRO ni Edificio como túnel de paso
    const cmpCasino = router.computeComparison(
      pinEp(byId('fic-prod-pingpong')),
      pinEp(byId('fic-prod-casino')),
    )
    expect(cmpCasino.fastest).not.toBeNull()
    expect(cmpCasino.fastest!.touchedBuildingIds).toEqual(['CK'])
    expect(cmpCasino.accessible).toBeNull()
  })

  it('(h) mismo origen y destino devuelve sameLocation: true sin ruta rebote; coord interior del campus no sale a la calle', () => {
    const { router, pins } = buildFicProductionFixture()
    const pp = pins.find((p) => p.id === 'fic-prod-pingpong')!

    const same = router.computeComparison(pinEp(pp), pinEp(pp))
    expect(same.sameLocation).toBe(true)
    expect(same.fastest).toBeNull()
    expect(same.accessible).toBeNull()

    // Punto `coord` elegido en el pasillo abierto entre V432-ASTRO y C-IEEE (fuera de edificios)
    const coordToPp = router.computeComparison(
      {
        kind: 'coord',
        label: 'Facultad de Ingeniería y Ciencias',
        lat: -33.45276,
        lng: -70.66131,
        facultyId: 'ingenieria',
        buildingId: null,
        floor: null,
      },
      pinEp(pp),
    )
    expect(coordToPp.fastest).not.toBeNull()
    expect(coordToPp.fastest!.touchedBuildingIds).toEqual([])
    expect(coordToPp.fastest!.distanceMeters).toBeLessThan(35)
  })

  it('(i) cuerpos contiguos con muro compartido en P2 (E441 ↔ CK) heredan el ascensor en Sin escaleras y edificio en L dobla por dentro', () => {
    const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
    // E441 al este y CK contiguo pegado 0,00 m al oeste compartiendo pared en P1 y P2
    const bE441: Building = {
      id: 'ADJ-E441',
      faculty_id: 'ingenieria',
      name: 'Edificio Ejército 441',
      short_name: 'E441',
      aliases: [],
      footprint: rectangleFrom([-70.66095, -33.45295], 18, 30),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    // Borde oeste de E441 es lng -70.66095: colocar CK pegado exactamente a ese borde
    const mPerDegLng = 111_320 * Math.cos((-33.4528 * Math.PI) / 180)
    const ckW = 16 / mPerDegLng
    const bCK: Building = {
      id: 'ADJ-CK',
      faculty_id: 'ingenieria',
      name: 'Casino y Kiosco',
      short_name: 'CK',
      aliases: [],
      footprint: {
        type: 'Polygon',
        coordinates: [
          [
            [-70.66095 - ckW, -33.45295],
            [-70.66095, -33.45295],
            [-70.66095, -33.45275],
            [-70.66095 - ckW, -33.45275],
            [-70.66095 - ckW, -33.45295],
          ],
        ],
      },
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 1,
    }
    // Edificio cóncavo en L (como Biblioteca Nicanor Parra): bloque oeste + brazo estrecho al noreste
    const bLShape: Building = {
      id: 'L-BIB',
      faculty_id: 'biblioteca',
      name: 'Biblioteca Nicanor Parra',
      short_name: 'Biblioteca',
      aliases: [],
      footprint: {
        type: 'Polygon',
        coordinates: [
          [
            [-70.66170, -33.45150],
            [-70.66120, -33.45150],
            [-70.66120, -33.45132],
            [-70.66080, -33.45132],
            [-70.66080, -33.45120],
            [-70.66170, -33.45120],
            [-70.66170, -33.45150],
          ],
        ],
      },
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }

    const floors: BuildingFloor[] = [
      { building_id: 'ADJ-E441', level: 1, label: null },
      { building_id: 'ADJ-E441', level: 2, label: null },
      { building_id: 'ADJ-CK', level: 1, label: null },
      { building_id: 'ADJ-CK', level: 2, label: null },
      { building_id: 'L-BIB', level: 1, label: null },
    ]
    const entE441 = makeProdPin({
      id: 'adj-ent-441',
      title: 'Entrada Ej. 441',
      category_id: 'entrada',
      building_id: 'ADJ-E441',
      floor: 1,
      lng: -70.66076,
      lat: -33.45282,
    })
    const rampE441 = makeProdPin({
      id: 'adj-ramp-441',
      title: 'Rampa E441',
      category_id: 'rampa',
      building_id: 'ADJ-E441',
      floor: 1,
      lng: -70.66075,
      lat: -33.45282,
    })
    const ascE441 = makeProdPin({
      id: 'adj-asc-441',
      title: 'Ascensor E441',
      category_id: 'ascensor',
      building_id: 'ADJ-E441',
      floor: 1,
      floor_to: 2,
      lng: -70.66086,
      lat: -33.45284,
    })
    const entBib = makeProdPin({
      id: 'l-bib-ent',
      title: 'Entrada Ej. 333',
      category_id: 'entrada',
      faculty_id: 'biblioteca',
      building_id: 'L-BIB',
      floor: 1,
      lng: -70.66081,
      lat: -33.45126,
    })

    const router = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bE441, bCK, bLShape],
      floors,
      areas: [],
      navNodes: [],
      navEdges: [],
      infraPins: [entE441, rampE441, ascE441, entBib],
    })

    // 1. Entrada 441 → Casino FIC (ADJ-CK P2) debe funcionar en Sin escaleras usando Ascensor E441 + paso P2
    const cmpCasino = router.computeComparison(pinEp(entE441), {
      kind: 'pin',
      pinId: 'adj-casino',
      label: 'Casino FIC',
      lat: -33.45285,
      lng: -70.66095 - ckW / 2,
      facultyId: 'ingenieria',
      buildingId: 'ADJ-CK',
      floor: 2,
    })
    expect(cmpCasino.accessible).not.toBeNull()
    expect(cmpCasino.accessible!.accessibility.usesElevator).toBe(true)
    expect(cmpCasino.accessible!.accessibility.fullyStepFree).toBe(true)
    expect(cmpCasino.accessible!.touchedBuildingIds).toContain('ADJ-E441')
    expect(cmpCasino.accessible!.touchedBuildingIds).toContain('ADJ-CK')

    // 2. Entrada Ej. 333 → Feria en el bloque suroeste del edificio en L no debe salirse por la muesca exterior
    const cmpL = router.computeComparison(pinEp(entBib), {
      kind: 'pin',
      pinId: 'l-bib-feria',
      label: 'Feria',
      lat: -33.45144,
      lng: -70.66145,
      facultyId: 'biblioteca',
      buildingId: 'L-BIB',
      floor: 1,
    })
    expect(cmpL.fastest).not.toBeNull()
    for (const seg of cmpL.fastest!.segments) {
      if (seg.buildingId !== 'L-BIB') continue
      for (let i = 0; i < seg.coordinates.length - 1; i++) {
        const [aLng, aLat] = seg.coordinates[i]
        const [bLng, bLat] = seg.coordinates[i + 1]
        for (const t of [0.25, 0.5, 0.75]) {
          const lng = aLng + (bLng - aLng) * t
          const lat = aLat + (bLat - aLat) * t
          expect(isPointInPolygon({ lat, lng }, bLShape.footprint)).toBe(true)
        }
      }
    }
  })

  it('escalera exterior multipiso no se asigna a edificio vecino de 1 piso (C-IEEE) y lo rodea hacia el patio + handoff usa dirección exacta del edificio', () => {
    const streetGraph = hydrateStreetGraph(makeStreetGridForCampus())
    // Replicar disposición FIC: E441 (5 pisos) al este, anexo C-IEEE (1 piso) a ~2 m al oeste,
    // escalera exterior 1..5 justo al norte de C-IEEE / borde oeste de E441, V432 al oeste y Patio al sur.
    const bE441: Building = {
      id: 'EXT-E441',
      faculty_id: 'ingenieria',
      name: 'Edificio Ejercito 441',
      short_name: 'E441',
      aliases: [],
      footprint: rectangleFrom([-70.66102, -33.45286], 20, 22),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const bCieee: Building = {
      id: 'EXT-CIEEE',
      faculty_id: 'ingenieria',
      name: 'Cofradía y IEEE',
      short_name: 'C-IEEE',
      aliases: [],
      footprint: rectangleFrom([-70.66114, -33.45286], 8, 14),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 1,
    }
    const bV432: Building = {
      id: 'EXT-V432',
      faculty_id: 'ingenieria',
      name: 'Edificio Vergara 432',
      short_name: 'V432',
      aliases: [],
      footprint: rectangleFrom([-70.66155, -33.45276], 18, 16),
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 2,
    }
    const patioArea: Area = {
      id: 'ext-patio',
      faculty_id: 'ingenieria',
      building_id: null,
      floor: null,
      name: 'Patio',
      kind: 'courtyard',
      custom_kind: null,
      polygon: rectangleFrom([-70.66150, -33.45312], 42, 22),
      color: null,
      sort_order: 0,
    }
    const floors: BuildingFloor[] = [
      ...[1, 2, 3, 4, 5].map((lv) => ({ building_id: 'EXT-E441', level: lv, label: null })),
      { building_id: 'EXT-CIEEE', level: 1, label: null },
      ...[1, 2, 3].map((lv) => ({ building_id: 'EXT-V432', level: lv, label: null })),
    ]
    const entV432 = makeProdPin({
      id: 'ext-ent-v432',
      title: 'Entrada Vergara 432',
      category_id: 'entrada',
      building_id: 'EXT-V432',
      floor: 1,
      lng: -70.66154,
      lat: -33.45268,
    })
    const rampV432 = makeProdPin({
      id: 'ext-ramp-v432',
      title: 'Rampa V432',
      category_id: 'rampa',
      building_id: 'EXT-V432',
      floor: 1,
      lng: -70.66152,
      lat: -33.45268,
    })
    const extStairs = makeProdPin({
      id: 'ext-stairs-pin',
      title: 'Escaleras de Emergencia Exteriores',
      category_id: 'escalera',
      building_id: null,
      floor: 1,
      floor_to: 5,
      lng: -70.66104,
      lat: -33.45271,
    })
    const pingPong: NavEndpoint = {
      kind: 'pin',
      pinId: 'ext-ping-pong',
      label: 'Mesa de Ping Pong',
      lat: -33.45304,
      lng: -70.66126,
      facultyId: 'ingenieria',
      buildingId: null,
      floor: null,
    }

    const router = new UnifiedCampusRouter({
      streetGraph,
      faculties: FACULTIES,
      buildings: [bE441, bCieee, bV432],
      floors,
      areas: [patioArea],
      navNodes: [],
      navEdges: [],
      infraPins: [entV432, rampV432, extStairs],
    })

    // 1. El nodo de Escaleras Exteriores pertenece a E441 (5 pisos), jamás al anexo C-IEEE (1 piso).
    const stairsNodeId = router.merged.nodeByPinId.get(extStairs.id)
    expect(stairsNodeId).toBeDefined()
    const stairsNode = router.merged.overlayNodes[stairsNodeId! - router.merged.streetNodeCount]
    expect(stairsNode.buildingId).toBe('EXT-E441')

    // 2. Ruta Escaleras Exteriores → Mesa de Ping Pong rodea C-IEEE sin cruzar su huella.
    const cmp = router.computeComparison(pinEp(extStairs), pingPong)
    expect(cmp.fastest).not.toBeNull()
    expect(cmp.fastest!.touchedBuildingIds).not.toContain('EXT-CIEEE')
    for (const seg of cmp.fastest!.segments) {
      for (let i = 0; i < seg.coordinates.length - 1; i++) {
        const [aLng, aLat] = seg.coordinates[i]
        const [bLng, bLat] = seg.coordinates[i + 1]
        for (const t of [0.15, 0.35, 0.5, 0.65, 0.85]) {
          const lng = aLng + (bLng - aLng) * t
          const lat = aLat + (bLat - aLat) * t
          expect(isPointInPolygon({ lat, lng }, bCieee.footprint)).toBe(false)
        }
      }
    }

    // 3. Handoff externo hacia Mesa de Ping Pong elige Entrada Vergara 432 con calle exacta `Vergara 432`.
    const cmpFar = router.computeComparison({ kind: 'gps', lat: -33.35, lng: -70.55 }, pingPong)
    expect(cmpFar.externalHandoff).not.toBeNull()
    expect(cmpFar.externalHandoff!.entranceTitle).toBe('Entrada Vergara 432')
    expect(cmpFar.externalHandoff!.entranceAddress).toBe('Vergara 432')
  })
})
