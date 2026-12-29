import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { NavGraph } from '@/shared/utils/indoor/graph'
import { makeProjection, zMeters, type LocalPlane } from '@/shared/utils/indoor/projection'
import type { Pose, ShaftRect } from '@/shared/utils/indoor/track'
import type { Route } from '@/shared/utils/indoor/types'
import type { ComputedRoute, NavProfile, UnifiedPose } from '@/shared/utils/routing'
import {
  arrowHead,
  band,
  circle,
  collection,
  EMPTY_COLLECTION,
  PRISM_PAINT,
  type Prism,
} from './shapes'

// ─────────────────────────────────────────────────────────────────────────────
// Capas 3D de la ruta interior: cinta con prisma de contorno, postes
// verticales, destino y figura animada.
//
// Todas llevan el prefijo `indoor-`: así `MapView` no las apaga en modo 2D ni
// las confunde con las cajas de OSM que oculta bajo el edificio.
// ─────────────────────────────────────────────────────────────────────────────

const ROUTE_CASING_SOURCE = 'indoor-route-casing'
const ROUTE_SOURCE = 'indoor-route'
const TARGET_SOURCE = 'indoor-target'
const FIGURE_SOURCE = 'indoor-figure'
const ROUTE_CASING_DIM_LAYER = 'indoor-route-casing-dim'
const ROUTE_CASING_LAYER = 'indoor-route-casing'
const ROUTE_DIM_LAYER = 'indoor-route-dim'
const ROUTE_LAYER = 'indoor-route'
const TARGET_LAYER = 'indoor-target'
const FIGURE_LAYER = 'indoor-figure'

const RED_LIGHT = '#C22B38'
const RED_DARK = '#E54553'
const ACCESSIBLE_LIGHT = '#2563EB'
const ACCESSIBLE_DARK = '#3B82F6'
const ELEVATOR_POLE = '#6366F1'
const STAIRS_POLE = '#475569'
const RAMP_POLE = '#0D9488'

const CASING_WIDTH = 0.85
const RIBBON_WIDTH = 0.55
/** Se alarga la cinta en cada punta para que las esquinas no queden abiertas. */
const RIBBON_EXTEND = 0.27
const POLE_RADIUS = 0.18

function profileRibbonColor(profile: NavProfile, dark: boolean): string {
  if (profile === 'accessible') return dark ? ACCESSIBLE_DARK : ACCESSIBLE_LIGHT
  return dark ? RED_DARK : RED_LIGHT
}

function profileHaloColor(profile: NavProfile): string {
  return profile === 'accessible' ? '#BFDBFE' : '#F4C2C6'
}

/** Cinta y poste de la planta activa enteros; los de otras plantas, al 25 %. */
const onActive = (level: number) =>
  [
    'any',
    ['==', ['get', 'level'], level],
    ['==', ['get', 'part'], 'pole'],
  ] as unknown as FilterSpecification

export function ensureRouteLayers(map: MapLibreMap): void {
  for (const id of [ROUTE_CASING_SOURCE, ROUTE_SOURCE, TARGET_SOURCE, FIGURE_SOURCE]) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY_COLLECTION })
  }
  if (!map.getLayer(ROUTE_CASING_DIM_LAYER)) {
    map.addLayer({
      id: ROUTE_CASING_DIM_LAYER,
      type: 'fill-extrusion',
      source: ROUTE_CASING_SOURCE,
      paint: { ...PRISM_PAINT, 'fill-extrusion-opacity': 0.25 },
    })
  }
  if (!map.getLayer(ROUTE_DIM_LAYER)) {
    map.addLayer({
      id: ROUTE_DIM_LAYER,
      type: 'fill-extrusion',
      source: ROUTE_SOURCE,
      paint: { ...PRISM_PAINT, 'fill-extrusion-opacity': 0.25 },
    })
  }
  if (!map.getLayer(ROUTE_CASING_LAYER)) {
    map.addLayer({
      id: ROUTE_CASING_LAYER,
      type: 'fill-extrusion',
      source: ROUTE_CASING_SOURCE,
      paint: { ...PRISM_PAINT, 'fill-extrusion-opacity': 0.96 },
    })
  }
  if (!map.getLayer(ROUTE_LAYER)) {
    map.addLayer({
      id: ROUTE_LAYER,
      type: 'fill-extrusion',
      source: ROUTE_SOURCE,
      paint: { ...PRISM_PAINT, 'fill-extrusion-opacity': 1 },
    })
  }
  for (const [id, source] of [
    [TARGET_LAYER, TARGET_SOURCE],
    [FIGURE_LAYER, FIGURE_SOURCE],
  ]) {
    if (!map.getLayer(id)) {
      map.addLayer({
        id,
        type: 'fill-extrusion',
        source,
        paint: { ...PRISM_PAINT, 'fill-extrusion-opacity': 1 },
      })
    }
  }
}

export function removeRouteLayers(map: MapLibreMap): void {
  for (const id of [
    FIGURE_LAYER,
    TARGET_LAYER,
    ROUTE_LAYER,
    ROUTE_CASING_LAYER,
    ROUTE_DIM_LAYER,
    ROUTE_CASING_DIM_LAYER,
  ]) {
    if (map.getLayer(id)) map.removeLayer(id)
  }
  for (const id of [ROUTE_CASING_SOURCE, ROUTE_SOURCE, TARGET_SOURCE, FIGURE_SOURCE]) {
    if (map.getSource(id)) map.removeSource(id)
  }
}

/** La planta activa decide qué tramo se ve entero y cuál atenuado. `null` muestra todo entero. */
export function setRouteActiveLevel(map: MapLibreMap, level: number | null): void {
  if (level === null) {
    const showAll = ['==', 1, 1] as unknown as FilterSpecification
    const showNone = ['==', 1, 0] as unknown as FilterSpecification
    if (map.getLayer(ROUTE_LAYER)) map.setFilter(ROUTE_LAYER, showAll)
    if (map.getLayer(ROUTE_CASING_LAYER)) map.setFilter(ROUTE_CASING_LAYER, showAll)
    if (map.getLayer(ROUTE_DIM_LAYER)) map.setFilter(ROUTE_DIM_LAYER, showNone)
    if (map.getLayer(ROUTE_CASING_DIM_LAYER)) map.setFilter(ROUTE_CASING_DIM_LAYER, showNone)
    return
  }
  const activeFilter = onActive(level)
  const dimFilter = ['!', activeFilter] as unknown as FilterSpecification
  if (map.getLayer(ROUTE_LAYER)) map.setFilter(ROUTE_LAYER, activeFilter)
  if (map.getLayer(ROUTE_CASING_LAYER)) map.setFilter(ROUTE_CASING_LAYER, activeFilter)
  if (map.getLayer(ROUTE_DIM_LAYER)) map.setFilter(ROUTE_DIM_LAYER, dimFilter)
  if (map.getLayer(ROUTE_CASING_DIM_LAYER)) map.setFilter(ROUTE_CASING_DIM_LAYER, dimFilter)
}

export interface RouteDrawing {
  route: Route
  graph: NavGraph
  plane: LocalPlane
  gap: number
  shaftRect: (nodeId: string) => ShaftRect | null
}

/** API heredada para `IndoorRouteSheet` (se retirará al cablear `MapPage`). */
export function setRouteData(
  map: MapLibreMap,
  { route, graph, plane, gap, shaftRect }: RouteDrawing,
): void {
  const prisms: Prism[] = []
  const casingPrisms: Prism[] = []
  const node = (i: number) => graph.node(route.nodes[i])

  let i = 0
  while (i < route.kinds.length) {
    const kind = route.kinds[i]
    if (kind === 'walk') {
      const a = node(i)
      const b = node(i + 1)
      const level = a.floor ?? 1
      const z = zMeters(level, gap)
      const casingRing = band(a.p, b.p, CASING_WIDTH, RIBBON_EXTEND)
      if (casingRing) {
        casingPrisms.push({
          rings: [casingRing],
          base: z + 0.1,
          height: z + 0.14,
          color: '#FFFFFF',
          props: { level, part: 'ribbon' },
        })
      }
      const ring = band(a.p, b.p, RIBBON_WIDTH, RIBBON_EXTEND)
      if (ring) {
        prisms.push({
          rings: [ring],
          base: z + 0.14,
          height: z + 0.2,
          color: RED_LIGHT,
          props: { level, part: 'ribbon' },
        })
      }
      i += 1
      continue
    }
    let j = i
    while (j < route.kinds.length && route.kinds[j] === kind) j += 1
    const from = node(i)
    const to = node(j)
    const low = Math.min(zMeters(from.floor ?? 1, gap), zMeters(to.floor ?? 1, gap))
    const high = Math.max(zMeters(from.floor ?? 1, gap), zMeters(to.floor ?? 1, gap))
    const axis = shaftRect(from.id)?.center ?? from.p
    prisms.push({
      rings: [circle(axis, POLE_RADIUS, 10)],
      base: low + 0.14,
      height: high + 0.2,
      color: kind === 'elevator' ? ELEVATOR_POLE : STAIRS_POLE,
      props: { level: from.floor ?? 1, part: 'pole' },
    })
    i = j
  }

  ;(map.getSource(ROUTE_CASING_SOURCE) as GeoJSONSource | undefined)?.setData(
    collection(casingPrisms, plane),
  )
  ;(map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined)?.setData(collection(prisms, plane))

  const target = node(route.nodes.length - 1)
  const zt = zMeters(target.floor ?? 1, gap)
  ;(map.getSource(TARGET_SOURCE) as GeoJSONSource | undefined)?.setData(
    collection(
      [
        { rings: [circle(target.p, 0.5)], base: zt, height: zt + 2.4, color: RED_LIGHT },
        { rings: [circle(target.p, 0.85)], base: zt + 2.4, height: zt + 2.55, color: '#FAF8F5' },
      ],
      plane,
    ),
  )
}

/**
 * Carga la cinta 3D (con contorno cápsula) y los postes verticales para todos
 * los tramos interiores/transición de una `ComputedRoute` multi-facultad.
 */
export function setUnifiedIndoorRouteData(
  map: MapLibreMap,
  route: ComputedRoute,
  opts: { gap: number; liftM?: number; dark: boolean; activeFloor: number | null },
): void {
  const { gap, liftM = 0, dark, activeFloor } = opts
  const ribbonColor = profileRibbonColor(route.profile, dark)
  const casingColor = dark ? '#0F1218' : '#FFFFFF'

  const casingFeatures: Feature<Polygon>[] = []
  const ribbonFeatures: Feature<Polygon>[] = []

  for (const seg of route.segments) {
    if (seg.environment === 'outdoor' && seg.floor === null) continue
    if (seg.coordinates.length === 0) continue

    const anchor = seg.coordinates[0]
    const plane = makeProjection({ lng: anchor[0], lat: anchor[1] })

    const isVertical =
      (seg.mode === 'elevator' || seg.mode === 'stairs' || seg.mode === 'ramp') &&
      seg.toFloor !== null &&
      seg.floor !== null &&
      seg.toFloor !== seg.floor

    if (isVertical) {
      const fromF = seg.floor ?? 1
      const toF = seg.toFloor ?? fromF
      const low = Math.max(0, Math.min(zMeters(fromF, gap), zMeters(toF, gap)) + liftM)
      const high = Math.max(low + 0.5, Math.max(zMeters(fromF, gap), zMeters(toF, gap)) + liftM)
      const center = plane.toLocal(anchor[0], anchor[1])
      const poleColor =
        seg.mode === 'elevator'
          ? ELEVATOR_POLE
          : seg.mode === 'ramp'
            ? RAMP_POLE
            : STAIRS_POLE
      const pole = collection(
        [
          {
            rings: [circle(center, POLE_RADIUS, 12)],
            base: low + 0.14,
            height: high + 0.24,
            color: poleColor,
            props: { level: fromF, part: 'pole' },
          },
        ],
        plane,
      )
      ribbonFeatures.push(...pole.features)
      continue
    }

    if (seg.coordinates.length < 2) continue
    const level = seg.floor ?? 1
    const z = Math.max(0, zMeters(level, gap) + liftM)
    const segCasing: Prism[] = []
    const segRibbon: Prism[] = []

    for (let k = 0; k < seg.coordinates.length - 1; k++) {
      const a = plane.toLocal(seg.coordinates[k][0], seg.coordinates[k][1])
      const b = plane.toLocal(seg.coordinates[k + 1][0], seg.coordinates[k + 1][1])
      const cRing = band(a, b, CASING_WIDTH, RIBBON_EXTEND)
      if (cRing) {
        segCasing.push({
          rings: [cRing],
          base: z + 0.1,
          height: z + 0.14,
          color: casingColor,
          props: { level, part: 'ribbon' },
        })
      }
      const rRing = band(a, b, RIBBON_WIDTH, RIBBON_EXTEND)
      if (rRing) {
        segRibbon.push({
          rings: [rRing],
          base: z + 0.14,
          height: z + 0.21,
          color: ribbonColor,
          props: { level, part: 'ribbon' },
        })
      }
    }

    casingFeatures.push(...collection(segCasing, plane).features)
    ribbonFeatures.push(...collection(segRibbon, plane).features)
  }

  ;(map.getSource(ROUTE_CASING_SOURCE) as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: casingFeatures,
  } as FeatureCollection)
  ;(map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined)?.setData({
    type: 'FeatureCollection',
    features: ribbonFeatures,
  } as FeatureCollection)

  // Baliza 3D en el destino cuando el destino es interior.
  const destMs = route.milestones.find((m) => m.kind === 'destination')
  if (destMs && destMs.floor !== null) {
    const plane = makeProjection({ lng: destMs.lngLat[0], lat: destMs.lngLat[1] })
    const p = plane.toLocal(destMs.lngLat[0], destMs.lngLat[1])
    const zt = Math.max(0, zMeters(destMs.floor, gap) + liftM)
    ;(map.getSource(TARGET_SOURCE) as GeoJSONSource | undefined)?.setData(
      collection(
        [
          { rings: [circle(p, 0.48)], base: zt, height: zt + 2.3, color: ribbonColor },
          { rings: [circle(p, 0.82)], base: zt + 2.3, height: zt + 2.46, color: '#FAF8F5' },
        ],
        plane,
      ),
    )
  } else {
    ;(map.getSource(TARGET_SOURCE) as GeoJSONSource | undefined)?.setData(EMPTY_COLLECTION)
  }

  setRouteActiveLevel(map, activeFloor)
}

/** Figura heredada para `IndoorRouteSheet`. */
export function setFigure(map: MapLibreMap, pose: Pose, plane: LocalPlane, gap: number): void {
  const z = zMeters(pose.z, gap)
  const prisms: Prism[] = [
    { rings: [circle(pose.p, 0.85, 18)], base: z + 0.02, height: z + 0.06, color: '#F4C2C6' },
    {
      rings: [arrowHead(pose.p, pose.heading, 1.25, 0.38)],
      base: z + 0.02,
      height: z + 0.09,
      color: RED_LIGHT,
    },
    { rings: [circle(pose.p, 0.3)], base: z + 0.08, height: z + 1.1, color: RED_LIGHT },
    { rings: [circle(pose.p, 0.22)], base: z + 1.15, height: z + 1.55, color: '#FAF8F5' },
  ]
  if (pose.kind === 'elevator') {
    const half = 0.8
    prisms.push({
      rings: [
        [
          { x: pose.p.x - half, y: pose.p.y - half },
          { x: pose.p.x + half, y: pose.p.y - half },
          { x: pose.p.x + half, y: pose.p.y + half },
          { x: pose.p.x - half, y: pose.p.y + half },
        ],
      ],
      base: z - 0.12,
      height: z,
      color: '#F5C542',
    })
  }
  ;(map.getSource(FIGURE_SOURCE) as GeoJSONSource | undefined)?.setData(collection(prisms, plane))
}

/** Figura 3D unificada a partir de `UnifiedPose` (usa color del perfil activo). */
export function setUnifiedFigure(
  map: MapLibreMap,
  pose: UnifiedPose,
  opts: { gap: number; liftM?: number; profile: NavProfile; dark: boolean },
): void {
  const { gap, liftM = 0, profile, dark } = opts
  const plane = makeProjection({ lng: pose.lngLat[0], lat: pose.lngLat[1] })
  const p = { x: 0, y: 0 }
  const z = pose.level !== null ? Math.max(0, zMeters(pose.z, gap) + liftM) : 0.05
  const color = profileRibbonColor(profile, dark)
  const rad = (pose.headingDeg * Math.PI) / 180
  // `bearingOf` mide horario desde el norte (+y hacia el sur en LocalPlane).
  const heading = { x: Math.sin(rad), y: -Math.cos(rad) }

  const prisms: Prism[] = [
    {
      rings: [circle(p, 0.85, 18)],
      base: z + 0.02,
      height: z + 0.06,
      color: profileHaloColor(profile),
    },
    {
      rings: [arrowHead(p, heading, 1.25, 0.38)],
      base: z + 0.02,
      height: z + 0.09,
      color,
    },
    { rings: [circle(p, 0.3)], base: z + 0.08, height: z + 1.1, color },
    { rings: [circle(p, 0.22)], base: z + 1.15, height: z + 1.55, color: '#FAF8F5' },
  ]
  if (pose.mode === 'elevator') {
    const half = 0.8
    prisms.push({
      rings: [
        [
          { x: -half, y: -half },
          { x: half, y: -half },
          { x: half, y: half },
          { x: -half, y: half },
        ],
      ],
      base: Math.max(0, z - 0.12),
      height: z,
      color: '#F5C542',
    })
  }
  ;(map.getSource(FIGURE_SOURCE) as GeoJSONSource | undefined)?.setData(collection(prisms, plane))
}

export function clearUnifiedFigure(map: MapLibreMap): void {
  ;(map.getSource(FIGURE_SOURCE) as GeoJSONSource | undefined)?.setData(EMPTY_COLLECTION)
}
