import type { FeatureCollection, LineString, Point } from 'geojson'
import type { Microaddress } from '@/shared/utils/indoor/microaddress'
import type { Translate } from '@/shared/utils/indoor/types'

// ─────────────────────────────────────────────────────────────────────────────
// Contratos del Motor de Ruteo Unificado Multi-Capa (`UnifiedCampusRouter`).
//
// Vive en `shared/utils/routing/` sin dependencias de React ni de MapLibre para
// que el motor, el store y la UI compartan exactamente los mismos tipos sin
// introducir ciclos entre features.
// ─────────────────────────────────────────────────────────────────────────────

export type NavMode = 'idle' | 'planning' | 'picking-endpoint' | 'active'
export type NavProfile = 'fastest' | 'accessible'
export type RouteProfile = NavProfile

export type NavEndpoint =
  | {
      kind: 'gps'
      lat?: number
      lng?: number
      accuracyM?: number
      assumedFloor?: number | null
    }
  | {
      kind: 'pin'
      pinId: string
      label: string
      subtitle?: string
      lat: number
      lng: number
      facultyId: string | null
      buildingId: string | null
      floor: number | null
      floorTo?: number | null
      roomCode?: string | null
      categoryId?: string | null
      areaId?: string | null
    }
  | {
      kind: 'building'
      buildingId: string
      facultyId: string
      label: string
      subtitle?: string
      lat: number
      lng: number
    }
  | {
      kind: 'area'
      areaId: string
      facultyId: string
      buildingId: string | null
      floor: number | null
      label: string
      subtitle?: string
      lat: number
      lng: number
    }
  | {
      kind: 'faculty'
      facultyId: string
      label: string
      subtitle?: string
      lat: number
      lng: number
    }
  | {
      kind: 'coord'
      label: string
      subtitle?: string
      lat: number
      lng: number
      facultyId: string | null
      buildingId: string | null
      floor: number | null
    }

/**
 * Máscara de bits de aristas OSM en `public/data/campus-walk-graph.json`.
 * Alineada 1:1 con el generador (`scripts/build-walk-graph.mjs`).
 */
export const STREET_FLAG = {
  STEPS: 1 << 0,
  WHEELCHAIR_NO: 1 << 1,
  WHEELCHAIR_YES: 1 << 2,
  RAMP: 1 << 3,
  CROSSING: 1 << 4,
  SURFACE_ROUGH: 1 << 5,
  MAJOR_ROAD: 1 << 6,
  FOOTWAY: 1 << 7,
  INDOOR_PASSAGE: 1 << 8,
  BRIDGE: 1 << 9,
  TUNNEL: 1 << 10,
  SERVICE: 1 << 11,
} as const

export const STREET_BRIDGE_OR_TUNNEL = STREET_FLAG.BRIDGE | STREET_FLAG.TUNNEL

export interface StreetGraphZoneAsset {
  id: string
  /** [west, south, east, north] en grados (orden GeoJSON bbox). */
  bbox: [number, number, number, number]
  /** [originLngQuantized, originLatQuantized] = Math.round(deg * q). */
  origin: [number, number]
  /** Pares planos [dLng, dLat, ...] en unidades de 1/q respecto a origin. */
  n: number[]
  /** Tuplas planas de 6 enteros: [u, v, distDm, flags, nameIdx, hwIdx]. */
  e: number[]
  /** Polilíneas intermedias dispersas: [edgeIdx, count, dLng0, dLat0, ...]. */
  s: number[]
  /** Pendientes no nulas dispersas: [edgeIdx, inclinePct, ...]. */
  inc: number[]
}

export interface StreetGraphAsset {
  v: number
  q: number
  generatedAt: string
  highways: string[]
  names: string[]
  zones: StreetGraphZoneAsset[]
}

export interface MetroStation {
  id: string
  name: string
  lines: string[]
  lat: number
  lng: number
}

/**
 * Las 9 estaciones de Metro del entorno Santiago Centro / Barrio Universitario,
 * con coordenadas verificadas contra OSM para sugerencias $0 fuera del campus.
 */
export const METRO_STATIONS: readonly MetroStation[] = [
  { id: 'los-heroes', name: 'Metro Los Héroes', lines: ['L1', 'L2'], lat: -33.44619, lng: -70.66045 },
  { id: 'toesca', name: 'Metro Toesca', lines: ['L2'], lat: -33.45297, lng: -70.65859 },
  { id: 'republica', name: 'Metro República', lines: ['L1'], lat: -33.44763, lng: -70.66684 },
  { id: 'la-moneda', name: 'Metro La Moneda', lines: ['L1'], lat: -33.44487, lng: -70.65487 },
  {
    id: 'parque-ohiggins',
    name: "Metro Parque O'Higgins",
    lines: ['L2'],
    lat: -33.46085,
    lng: -70.65685,
  },
  {
    id: 'u-de-chile',
    name: 'Metro Universidad de Chile',
    lines: ['L1', 'L3'],
    lat: -33.44387,
    lng: -70.65067,
  },
  {
    id: 'parque-almagro',
    name: 'Metro Parque Almagro',
    lines: ['L3'],
    lat: -33.45139,
    lng: -70.65056,
  },
  {
    id: 'union-latinoamericana',
    name: 'Metro Unión Latinoamericana',
    lines: ['L1'],
    lat: -33.44936,
    lng: -70.67335,
  },
  {
    id: 'santa-lucia',
    name: 'Metro Santa Lucía',
    lines: ['L1'],
    lat: -33.44246,
    lng: -70.64474,
  },
] as const

export type SegmentEnvironment = 'outdoor' | 'indoor' | 'transition'
export type SegmentMode = 'walk' | 'stairs' | 'elevator' | 'ramp' | 'approximate'
export type LayerSource = 'osm' | 'explicit' | 'synthetic' | 'connector'
export type SegmentConfidence = 'mapped' | 'synthetic' | 'approximate'

export interface RouteSegment {
  id: string
  index: number
  environment: SegmentEnvironment
  mode: SegmentMode
  layerSource: LayerSource
  confidence: SegmentConfidence
  facultyId: string | null
  buildingId: string | null
  /** null = exterior / calle */
  floor: number | null
  /** Solo en transiciones verticales (escalera, ascensor, rampa multipiso) */
  toFloor: number | null
  streetName: string | null
  areaName: string | null
  /** Polilínea [lng, lat][] lista para MapLibre GeoJSON */
  coordinates: [number, number][]
  distanceMeters: number
  durationSeconds: number
  stepFree: boolean
  /** true en aproximación honesta sin interior o entrada mapeada */
  approximate: boolean
  /** Ids de Capa 2 para reutilizar cinta 3D, escalera U y microdirección */
  explicitNodeIds?: string[]
}

export type MilestoneKind =
  | 'origin'
  | 'destination'
  | 'entrance'
  | 'exit'
  | 'ramp'
  | 'elevator'
  | 'stairs'
  | 'building'
  | 'courtyard'
  | 'crossing'

export interface RouteMilestone {
  id: string
  kind: MilestoneKind
  lngLat: [number, number]
  facultyId: string | null
  buildingId: string | null
  floor: number | null
  floorFrom?: number | null
  floorTo?: number | null
  label: string
  pinId?: string | null
  verified: boolean
  stepIndex: number
}

export type RouteStepIcon =
  | 'depart'
  | 'straight'
  | 'slight-left'
  | 'slight-right'
  | 'left'
  | 'right'
  | 'uturn'
  | 'entrance'
  | 'exit'
  | 'ramp'
  | 'stairs-up'
  | 'stairs-down'
  | 'elevator'
  | 'courtyard'
  | 'crossing'
  | 'arrive'

export interface RouteStep {
  index: number
  icon: RouteStepIcon
  environment: SegmentEnvironment
  text: string
  detail?: string
  meters: number
  durationSeconds: number
  level: number | null
  toLevel?: number | null
  buildingId: string | null
  buildingName: string | null
  facultyId: string | null
  lngLat: [number, number]
  segmentIndices: number[]
  fromTime: number
  toTime: number
  approximate: boolean
}

export interface RouteStage {
  kind: 'outdoor' | 'courtyard' | 'entrance' | 'indoor' | 'vertical' | 'arrive'
  label: string
  mode?: 'stairs' | 'elevator' | 'ramp'
  hasRamp?: boolean
  floor?: number | null
  toFloor?: number | null
  buildingId?: string | null
  facultyId?: string | null
  lngLat: [number, number]
  stepIndex: number
}

export type AccessibilityIssueCode =
  | 'no-elevator-for-floor'
  | 'no-ramp-at-entrance'
  | 'steps-on-path'
  | 'unverified-infra'
  | 'unmapped-interior'
  | 'unconfirmed-entrance-ramp'
  | 'unconfirmed-elevator-range'
  | 'unconfirmed-courtyard-access'
  | 'steep-incline'
  | 'rough-surface'
  | 'gps-assumed-ground'

export interface AccessibilityIssue {
  severity: 'blocking' | 'warning'
  code: AccessibilityIssueCode
  buildingId?: string | null
  buildingName?: string | null
  facultyId?: string | null
  floor?: number | null
  messageKey: string
  messageVars?: Record<string, string | number>
  fallbackText: string
}

export interface AccessibilityReport {
  fullyStepFree: boolean
  usesElevator: boolean
  usesRamp: boolean
  usesStairs: boolean
  usesUnverifiedInfra: boolean
  warningKey?: string
  issues: AccessibilityIssue[]
}

export interface ExternalHandoff {
  reason: 'out-of-coverage' | 'cross-campus'
  entranceTitle: string
  entranceAddress: string | null
  entranceLngLat: [number, number]
  entranceHasRamp: boolean
  straightLineMeters: number
  travelMode: 'walking' | 'transit'
  googleMapsUrl: string
  appleMapsUrl: string
  nearestMetro: {
    station: MetroStation
    distanceMeters: number
  } | null
}

export interface UnifiedPose {
  lngLat: [number, number]
  /** Planta continua compatible con `zMeters(z, gap)` en 3D. */
  z: number
  /** Planta discreta; null = exterior. */
  level: number | null
  facultyId: string | null
  buildingId: string | null
  /** Rumbo geográfico (0 = norte, sentido horario). */
  headingDeg: number
  segmentIndex: number
  stepIndex: number
  mode: SegmentMode
  still: boolean
}

export interface UnifiedTrack {
  duration: number
  stepStartTimes: number[]
  sample(t: number): UnifiedPose
}

export interface RouteGeoJSONBundle {
  lines: FeatureCollection<LineString>
  milestones: FeatureCollection<Point>
  bounds: [[number, number], [number, number]]
}

export interface ComputedRoute {
  id: string
  profile: NavProfile
  status: 'ok' | 'degraded-barriers' | 'unreachable'
  originLabel: string
  destinationLabel: string
  distanceMeters: number
  outdoorMeters: number
  indoorMeters: number
  durationSeconds: number
  floorsTraversed: number
  segments: RouteSegment[]
  milestones: RouteMilestone[]
  steps: RouteStep[]
  stages: RouteStage[]
  accessibility: AccessibilityReport
  shortcutLabel: string | null
  bestEntrance: {
    lat: number
    lng: number
    label: string
    hasRamp: boolean
  } | null
  touchedFacultyIds: string[]
  touchedBuildingIds: string[]
  microaddress: Microaddress | null
  geojson: RouteGeoJSONBundle
  track: UnifiedTrack
}

export interface RouteComparisonDiff {
  samePath: boolean
  extraSeconds: number
  extraMeters: number
  usesElevator: boolean
  usesRamp: boolean
  summaryKey:
    | 'same'
    | 'usesElevatorAndRamp'
    | 'usesElevator'
    | 'usesRamp'
    | 'detourOnly'
    | 'blocked'
}

export interface RouteComparison {
  fastest: ComputedRoute | null
  accessible: ComputedRoute | null
  accessibleFallback: ComputedRoute | null
  externalHandoff: ExternalHandoff | null
  indoorTailRoute: ComputedRoute | null
  outOfCoverage: boolean
  crossCampus: boolean
  sameLocation?: boolean
  diff: RouteComparisonDiff
  computeTimeMs: number
}

export interface ComputeRouteOptions {
  gpsLocation?: { lat: number; lng: number; accuracyM?: number } | null
  t?: Translate
  nowMs?: number
}
