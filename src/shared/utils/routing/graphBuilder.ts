import type { Polygon, Position } from 'geojson'
import type {
  Area,
  Building,
  BuildingFloor,
  Faculty,
  NavEdgeRow,
  NavNodeKind,
  NavNodeRow,
  Pin,
} from '@/shared/types/database'
import { isLivePin } from '@/shared/utils/expiry'
import {
  GROUND_LEVEL,
  normalizeFloorRange,
  pinCoversFloor,
} from '@/shared/utils/floorVisibility'
import { haversineMeters, isPointInPolygon } from '@/shared/utils/geo'
import {
  clampToPolygon,
  closestPointOnPolygon,
  metersBetween,
  openRing,
  polygonCentroid,
  smallestContaining,
} from '@/shared/utils/geometry'
import { parseElevator } from '@/shared/utils/indoor/coreShapes'
import type { NavGraph } from '@/shared/utils/indoor/graph'
import { areasToLocal, graphFromRows } from '@/shared/utils/indoor/load'
import { levelIndex, type LocalPlane } from '@/shared/utils/indoor/projection'
import { rectFromRing, type ShaftRect } from '@/shared/utils/indoor/track'
import type { IndoorArea } from '@/shared/utils/indoor/types'
import { normalizeRoomCode } from '@/shared/utils/roomCatalog'
import { foldText } from '@/shared/utils/text'
import {
  fastDistM,
  sliceEdgePolyline,
  type HydratedStreetGraph,
  type StreetSnapResult,
} from './streetGraph'
import {
  STREET_FLAG,
  type LayerSource,
  type NavEndpoint,
  type SegmentEnvironment,
  type SegmentMode,
} from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Constructor del grafo unificado Multi-Capa (Capa 1 OSM + Capa 2 Explícita +
// Capa 3 Sintética) y superposición efímera por consulta (`QueryOverlay`).
//
// Reglas clave preservadas:
// - Nunca muta `HydratedStreetGraph`.
// - Descarta `nav_nodes` cuyo `building_id` no esté vigente en `buildings`.
// - Precedencia Capa 2 vs Capa 3 por `(buildingId, floor)` con >= 2 nodos
//   conectados en una componente útil, nunca a nivel de facultad completa.
// - Envolvente sellada hacia la calle + portales automáticos `Edificio ↔ Patio`.
// - Deduplicación `areas` núcleo ↔ pines verticales conservando `floor..floor_to`.
// - Asimetría honesta: edificios multipiso sin conectores infieren escalera
//   aproximada solo para `fastest`; jamás se inventa un ascensor.
// ─────────────────────────────────────────────────────────────────────────────

export type UnifiedNodeKind =
  | 'street'
  | 'street-split'
  | 'explicit'
  | 'portal'
  | 'corridor'
  | 'courtyard'
  | 'vertical'
  | 'waypoint'
  | 'query'

export type PortalKind = 'entrance' | 'ramp' | 'courtyard-access' | 'inferred-facade'

export interface UnifiedNode {
  id: number
  kind: UnifiedNodeKind
  source: LayerSource
  lng: number
  lat: number
  facultyId: string | null
  buildingId: string | null
  floor: number | null
  label: string | null
  areaId: string | null
  areaName: string | null
  explicitNodeId?: string
  explicitKind?: NavNodeKind
  roomCode?: string | null
  shaft?: string | null
  portalKind?: PortalKind
  pinId?: string | null
  verified: boolean
  wheelchair?: boolean
  rampPinId?: string | null
  rampTitle?: string | null
  rampVerified?: boolean
  unconfirmedRamp?: boolean
  unconfirmedCourtyardAccess?: boolean
  unconfirmedElevatorRange?: boolean
  coreKind?: 'elevator' | 'stairs' | 'ramp'
  streetEdgeId?: number
  distFromU?: number
}

export interface UnifiedEdge {
  id: number
  from: number
  to: number
  distanceM: number
  environment: SegmentEnvironment
  mode: SegmentMode
  layerSource: LayerSource
  stepFree: boolean
  approximate: boolean
  verified: boolean
  facultyId: string | null
  buildingId: string | null
  floor: number | null
  toFloor: number | null
  streetName: string | null
  highway: string | null
  streetFlags: number
  inclinePct: number
  areaName: string | null
  coords: [number, number][] | null
  isEntranceTransition?: boolean
  isCourtyard?: boolean
  portalKind?: PortalKind
  rampTitle?: string | null
  rampPinId?: string | null
  rampVerified?: boolean
  unconfirmedRamp?: boolean
  unconfirmedCourtyardAccess?: boolean
  unconfirmedElevatorRange?: boolean
  unmappedUpperFloor?: boolean
  coreTitle?: string | null
  corePinId?: string | null
  explicitEdgeId?: string | null
  splitFromStreetEdgeId?: number
}

export interface StreetSplitRecord {
  nodeId: number
  edgeId: number
  distFromU: number
  lng: number
  lat: number
}

export interface ExplicitFacultyModel {
  facultyId: string
  graph: NavGraph
  plane: LocalPlane
  areas: IndoorArea[]
  /** Mapa `explicitNodeId -> unifiedNodeId` */
  nodeIdMap: Map<string, number>
  /** Rectángulo de hueco por `explicitNodeId` para la U 3D de escaleras. */
  shaftRectFor: (explicitNodeId: string) => ShaftRect | null
}

export interface PortalRecord {
  nodeId: number
  buildingId: string | null
  facultyId: string | null
  floor: number
  lng: number
  lat: number
  portalKind: PortalKind
  label: string
  pinId: string | null
  verified: boolean
  wheelchair: boolean
  stepFree: boolean
  rampPinId: string | null
  rampTitle: string | null
  rampVerified: boolean
  unconfirmedRamp: boolean
  unconfirmedCourtyardAccess: boolean
  streetConnected: boolean
  courtyardAreaIds: string[]
}

export interface PseudoBuilding {
  id: string
  facultyId: string
  centerLng: number
  centerLat: number
  floors: number[]
}

export interface CampusGraphInput {
  streetGraph: HydratedStreetGraph | null
  faculties: Faculty[]
  buildings: Building[]
  floors: BuildingFloor[]
  areas: Area[]
  navNodes: NavNodeRow[]
  navEdges: NavEdgeRow[]
  infraPins: Pin[]
  nowMs?: number
}

export interface MergedCampusGraph {
  streetGraph: HydratedStreetGraph | null
  streetNodeCount: number
  totalNodeCount: number
  /** Nodos de Capa B indexados por `(id - streetNodeCount)`. */
  overlayNodes: UnifiedNode[]
  /** Adyacencia de Capa B indexada por `nodeId` (0..totalNodeCount-1). */
  extraAdj: (UnifiedEdge[] | undefined)[]
  /** Bitset de aristas OSM base partidas en Capa B (1 = sustituida). */
  supersededStreetEdges: Uint8Array
  /** Splits de Capa B por arista OSM, para que Capa C pueda volver a partirla. */
  splitsByStreetEdge: Map<number, StreetSplitRecord[]>
  /** Ids de sub-aristas de Capa B derivadas de cada arista OSM. */
  splitOverlayEdgeIdsByStreetEdge: Map<number, number[]>
  /** Claves `${buildingId}::${floor}` donde gobierna Capa 2 explícita. */
  explicitFloorKeys: Set<string>
  /** Modelos explícitos por facultad para microdirección e instrucciones Capa 2. */
  explicitModels: Map<string, ExplicitFacultyModel>
  /** Mapa `pinId -> unifiedNodeId` para pines infra ya materializados en Capa B. */
  nodeByPinId: Map<string, number>
  /** Mapa `explicitNodeId -> unifiedNodeId` global. */
  nodeByExplicitId: Map<string, number>
  /** Nodos por `(buildingId, floor)` para enganchar consultas sintéticas. */
  nodesByBuildingFloor: Map<string, number[]>
  /** Nodos por área de patio (`courtyard` / `green`) para enganchar consultas. */
  nodesByCourtyardArea: Map<string, number[]>
  /** Nodos de suelo exterior / grafo de visibilidad 2D por facultad (rodeando edificios). */
  campusGroundNodesByFaculty: Map<string, number[]>
  /** Portales registrados (entradas, rampas, patios, fachadas inferidas). */
  portals: PortalRecord[]
  portalsByBuilding: Map<string, PortalRecord[]>
  portalsByFaculty: Map<string, PortalRecord[]>
  /** Catálogos de referencia (inmutables durante la vida de este grafo). */
  faculties: Faculty[]
  facultyById: Map<string, Faculty>
  buildings: Building[]
  buildingById: Map<string, Building>
  floorsByBuilding: Map<string, BuildingFloor[]>
  areas: Area[]
  areaById: Map<string, Area>
  courtyardAreas: Area[]
  pseudoBuildings: PseudoBuilding[]
  nextEdgeId: number
}

export interface QueryOverlay {
  merged: MergedCampusGraph
  totalNodeCount: number
  queryNodes: UnifiedNode[]
  queryAdj: Map<number, UnifiedEdge[]>
  supersededStreetEdges: Set<number>
  supersededOverlayEdges: Set<number>
  originEntries: { nodeId: number; initialCostSec: number; label: string }[]
  targetEntries: { nodeId: number; label: string }[]
  /** Si el origen GPS cayó en un edificio multipiso y se asumió P1. */
  gpsAssumedGround: { buildingId: string; buildingName: string } | null
  /** Si algún extremo está en piso alto sin edificio ni ascensor mapeado. */
  unmappedUpperFloorTarget: { label: string; floor: number; facultyId: string | null } | null
}

// ── Constantes calibradas (#41 y #44) ───────────────────────────────────────

const RAMP_ENTRANCE_MATCH_M = 15
const RAMP_ENTRANCE_TOKEN_MATCH_M = 20
const EXPLICIT_ENTRANCE_MERGE_M = 8
const CORE_PIN_AREA_DEDUP_M = 8
const CORE_EXPLICIT_DEDUP_M = 6
const CORE_STACK_MERGE_M = 6
const HOST_BUILDING_CORE_M = 15
const HOST_BUILDING_TOKEN_M = 18
const HOST_BUILDING_EXTERIOR_STAIRS_M = 12
const HOST_BUILDING_DUAL_STAIRS_M = 5
const COURTYARD_PORTAL_MATCH_M = 6
const COURTYARD_NEAR_M = 12
const EXTERIOR_STAIRS_COURTYARD_M = 8
const STREET_SNAP_PORTAL_M = 45
const STREET_SNAP_INFERRED_M = 35
/** Debe igualar el radio de cobertura exterior (250 m) para no dejar huecos entre 120 m y 250 m. */
const STREET_SNAP_FALLBACK_M = 250
const PSEUDO_CLUSTER_EPS_M = 45
const SPLIT_MERGE_M = 1.0
const SPLIT_ENDPOINT_SNAP_M = 1.5

const floorKey = (buildingId: string, floor: number) => `${buildingId}::${floor}`

/**
 * Regla anti-falso-portal (`#41`): los pines semilla históricos de facultad
 * (`place-<facultyId>` o sembrados con `category_id = 'entrada'`) tienen
 * `building_id = null`, `floor = null`, `creator_id = null`, coinciden en
 * título con la facultad y están a < 3 m de su chincheta. Jamás cuentan como
 * puerta física ni abren atajos interiores.
 */
export function isFacultyAnchorPin(
  pin: Pick<Pin, 'id' | 'title' | 'building_id' | 'floor' | 'creator_id' | 'lat' | 'lng'>,
  faculties: readonly Faculty[],
): boolean {
  if (pin.building_id !== null || pin.floor !== null || pin.creator_id !== null) return false
  const titleFold = foldText(pin.title).trim()
  for (const f of faculties) {
    if (pin.id === `place-${f.id}`) return true
    const dist = metersBetween([pin.lng, pin.lat], [f.lng, f.lat])
    if (dist >= 3) continue
    if (titleFold === foldText(f.name).trim() || titleFold === foldText(f.name_en).trim()) {
      return true
    }
  }
  return false
}

/** Extrae tokens identificadores de edificio (`E441`, `V432`, `CK`, `V432-SE`, etc.). */
function buildingTokens(building: Building): string[] {
  const raw: string[] = []
  if (building.short_name) raw.push(building.short_name)
  for (const a of building.aliases) raw.push(a)
  const out = new Set<string>()
  for (const item of raw) {
    const clean = foldText(item).trim()
    if (clean.length >= 2) out.add(clean)
  }
  return [...out]
}

function titleMatchesBuilding(title: string | null | undefined, building: Building): boolean {
  if (!title) return false
  const norm = ` ${foldText(title).replace(/[^a-z0-9-]+/g, ' ').trim()} `
  for (const token of buildingTokens(building)) {
    if (norm.includes(` ${token} `)) return true
  }
  return false
}

function buildingSupportsFloor(
  buildingId: string,
  floorsByBuilding: Map<string, BuildingFloor[]>,
  floor: number | null,
  floorTo?: number | null,
): boolean {
  const declared = floorsByBuilding.get(buildingId)
  if (!declared || declared.length === 0) return true
  if (floor === null) return true
  if (floorTo !== null && floorTo !== undefined && floorTo !== floor) {
    // Un conector multipiso (ej. escalera/ascensor `1..5`) requiere al menos 2 pisos
    // compatibles declarados en el edificio; un anexo de 1 planta (ej. C-IEEE) no puede alojarlo.
    const matched = declared.filter((f) => pinCoversFloor({ floor, floor_to: floorTo }, f.level))
    return matched.length >= 2
  }
  return declared.some((f) => pinCoversFloor({ floor, floor_to: floorTo }, f.level))
}

/**
 * Expande un rango `(floor, floorTo)` en lista ordenada de pisos sin incluir el 0.
 */
function expandFloorRange(floor: number, floorTo: number | null | undefined): number[] {
  const { floor: lo, floorTo: hi } = normalizeFloorRange(floor, floorTo)
  if (lo === null) return []
  const top = hi ?? lo
  const levels: number[] = []
  for (let lv = lo; lv <= top; lv++) {
    if (lv !== 0) levels.push(lv)
  }
  return levels.sort((a, b) => levelIndex(a) - levelIndex(b))
}

/** Comprueba si el segmento `a → b` atraviesa el interior (> 0,25 m del borde) de algún edificio prohibido. */
function segmentCrossesBuildings(
  a: [number, number],
  b: [number, number],
  buildings: readonly Building[],
  allowedBuildingIds: ReadonlySet<string>,
): boolean {
  const segLen = metersBetween(a, b)
  const samples = Math.max(7, Math.min(40, Math.ceil(segLen / 2.2)))
  for (const bldg of buildings) {
    if (allowedBuildingIds.has(bldg.id)) continue
    for (let i = 1; i <= samples; i++) {
      const t = i / (samples + 1)
      const pt: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      if (!isPointInPolygon({ lat: pt[1], lng: pt[0] }, bldg.footprint)) continue
      const hit = closestPointOnPolygon(bldg.footprint, pt)
      if (!hit || hit.distanceM > 0.25) return true
    }
  }
  return false
}

/** Comprueba si un punto exterior queda fuera de todas las huellas de edificios. */
function isOutsideAllBuildings(pt: [number, number], buildings: readonly Building[]): boolean {
  for (const b of buildings) {
    if (isPointInPolygon({ lat: pt[1], lng: pt[0] }, b.footprint)) return false
  }
  return true
}

/**
 * Genera puntos de paso exteriores (~1,8 m hacia afuera) alrededor de cada esquina
 * y tramos largos de una huella de edificio para que el grafo peatonal de campus
 * rodee los edificios limpiamente sin atravesarlos.
 */
function outwardCornerWaypoints(
  footprint: Polygon,
  facBuildings: readonly Building[],
  facPolygon: Polygon | null,
): [number, number][] {
  const ring = openRing(footprint.coordinates[0] ?? [])
  if (ring.length < 3) return []
  const center = polygonCentroid(footprint)
  const plane = makeLocalPlaneAt(center[1], center[0])
  const pts = ring.map(([lo, la]) => plane.toLocal(lo, la))
  const m = pts.length

  const isAcceptable = (wp: [number, number]): boolean => {
    if (!isOutsideAllBuildings(wp, facBuildings)) return false
    // Nunca generar puntos de paso fuera del perímetro de la facultad (evita que una ruta
    // bordee un edificio por el exterior de la reja o por el terreno colindante).
    if (facPolygon && !isPointInPolygon({ lat: wp[1], lng: wp[0] }, facPolygon)) {
      return false
    }
    return true
  }

  // Normal unitaria saliente de cada arista `i -> (i+1)%m`.
  const edgeOutNormals: { x: number; y: number }[] = []
  for (let i = 0; i < m; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % m]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) {
      edgeOutNormals.push({ x: 0, y: 0 })
      continue
    }
    let nx = dy / len
    let ny = -dx / len
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const probe = plane.toLngLat({ x: mx + nx * 0.4, y: my + ny * 0.4 })
    if (isPointInPolygon({ lat: probe[1], lng: probe[0] }, footprint)) {
      nx = -nx
      ny = -ny
    }
    edgeOutNormals.push({ x: nx, y: ny })
  }

  const out: [number, number][] = []
  for (let i = 0; i < m; i++) {
    const nPrev = edgeOutNormals[(i - 1 + m) % m]
    const nCurr = edgeOutNormals[i]
    let bx = nPrev.x + nCurr.x
    let by = nPrev.y + nCurr.y
    const blen = Math.hypot(bx, by)
    if (blen < 1e-5) {
      bx = nCurr.x
      by = nCurr.y
    } else {
      bx /= blen
      by /= blen
    }
    for (const off of [1.9, 1.1, 0.55]) {
      const cand = plane.toLngLat({ x: pts[i].x + bx * off, y: pts[i].y + by * off })
      if (isAcceptable(cand)) {
        out.push(cand)
        break
      }
    }
  }
  return out
}

/**
 * Proyecta en línea recta desde una entrada de calle hacia el interior de `b.footprint`
 * perpendicular a la fachada para encontrar la salida natural al patio/campus en la
 * pared opuesta del mismo edificio (p. ej. Entrada Vergara 432 → pared trasera de V432).
 */
function projectStraightThroughBuilding(
  b: Building,
  entryLng: number,
  entryLat: number,
  facBuildings: readonly Building[],
  facPolygon: Polygon | null,
): { wallPt: [number, number]; outsidePt: [number, number] } | null {
  const ring = openRing(b.footprint.coordinates[0] ?? [])
  if (ring.length < 3) return null
  const plane = makeLocalPlaneAt(entryLat, entryLng)
  const pts = ring.map(([lo, la]) => plane.toLocal(lo, la))
  const m = pts.length

  // 1. Encontrar la arista de fachada más cercana a la entrada.
  let bestEdgeIdx = 0
  let bestEdgeDist = Infinity
  let bestProj = { x: 0, y: 0 }
  for (let i = 0; i < m; i++) {
    const a = pts[i]
    const c = pts[(i + 1) % m]
    const dx = c.x - a.x
    const dy = c.y - a.y
    const len2 = dx * dx + dy * dy
    const t = len2 > 1e-9 ? Math.max(0, Math.min(1, (-a.x * dx - a.y * dy) / len2)) : 0
    const px = a.x + dx * t
    const py = a.y + dy * t
    const d = Math.hypot(px, py)
    if (d < bestEdgeDist) {
      bestEdgeDist = d
      bestEdgeIdx = i
      bestProj = { x: px, y: py }
    }
  }

  const ea = pts[bestEdgeIdx]
  const eb = pts[(bestEdgeIdx + 1) % m]
  const edx = eb.x - ea.x
  const edy = eb.y - ea.y
  const elen = Math.hypot(edx, edy)
  if (elen < 1e-6) return null

  // 2. Elegir la normal perpendicular que apunta HACIA ADENTRO de `b.footprint`.
  let nx = edy / elen
  let ny = -edx / elen
  const probeIn = plane.toLngLat({ x: bestProj.x + nx * 1.2, y: bestProj.y + ny * 1.2 })
  if (!isPointInPolygon({ lat: probeIn[1], lng: probeIn[0] }, b.footprint)) {
    nx = -nx
    ny = -ny
  }

  // 3. Trazar rayo `bestProj + t * (nx, ny)` (t > 1.5 m) contra las paredes opuestas de `b`.
  const hits: { t: number; x: number; y: number }[] = []
  for (let i = 0; i < m; i++) {
    if (i === bestEdgeIdx) continue
    const p1 = pts[i]
    const p2 = pts[(i + 1) % m]
    const sx = p2.x - p1.x
    const sy = p2.y - p1.y
    const denom = nx * sy - ny * sx
    if (Math.abs(denom) < 1e-9) continue
    const qpx = p1.x - bestProj.x
    const qpy = p1.y - bestProj.y
    const t = (qpx * sy - qpy * sx) / denom
    const u = (qpx * ny - qpy * nx) / denom
    if (t > 1.5 && u >= -1e-4 && u <= 1 + 1e-4) {
      hits.push({ t, x: bestProj.x + nx * t, y: bestProj.y + ny * t })
    }
  }
  hits.sort((a, bHit) => a.t - bHit.t)

  const checkExitAnchor = (
    wallXY: { x: number; y: number },
    dirX: number,
    dirY: number,
  ): { wallPt: [number, number]; outsidePt: [number, number] } | null => {
    const wallPt = plane.toLngLat(wallXY)
    for (const off of [1.8, 1.1, 0.55]) {
      const cand = plane.toLngLat({ x: wallXY.x + dirX * off, y: wallXY.y + dirY * off })
      if (!isOutsideAllBuildings(cand, facBuildings)) continue
      if (facPolygon) {
        if (!isPointInPolygon({ lat: cand[1], lng: cand[0] }, facPolygon)) {
          const hit = closestPointOnPolygon(facPolygon, cand)
          if (!hit || hit.distanceM > 3) continue
        }
      }
      return { wallPt, outsidePt: cand }
    }
    return null
  }

  for (const h of hits) {
    const ok = checkExitAnchor(h, nx, ny)
    if (ok) return ok
  }

  // Fallback: si el rayo recto choca con otro edificio justo detrás, buscar en los bordes
  // no-fachada el punto con espacio exterior libre más cercano al eje proyectado.
  const refXY = hits[0] ?? { x: bestProj.x + nx * 10, y: bestProj.y + ny * 10 }
  let bestFallback: { wallPt: [number, number]; outsidePt: [number, number]; d: number } | null =
    null
  for (let i = 0; i < m; i++) {
    if (i === bestEdgeIdx) continue
    const p1 = pts[i]
    const p2 = pts[(i + 1) % m]
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) continue
    let onx = dy / len
    let ony = -dx / len
    const mx = (p1.x + p2.x) / 2
    const my = (p1.y + p2.y) / 2
    const pr = plane.toLngLat({ x: mx + onx * 0.4, y: my + ony * 0.4 })
    if (isPointInPolygon({ lat: pr[1], lng: pr[0] }, b.footprint)) {
      onx = -onx
      ony = -ony
    }
    for (const frac of [0.25, 0.5, 0.75]) {
      const wxy = { x: p1.x + dx * frac, y: p1.y + dy * frac }
      const ok = checkExitAnchor(wxy, onx, ony)
      if (!ok) continue
      const d = Math.hypot(wxy.x - refXY.x, wxy.y - refXY.y)
      if (!bestFallback || d < bestFallback.d) {
        bestFallback = { ...ok, d }
      }
    }
  }
  return bestFallback ? { wallPt: bestFallback.wallPt, outsidePt: bestFallback.outsidePt } : null
}

/**
 * Encuentra el único punto de acceso al patio/campus más limpio para un edificio interior
 * (sin entrada propia a la calle), asegurando espacio exterior libre de otros edificios.
 */
function pickSingleCampusDoorForBuilding(
  b: Building,
  targetPts: readonly [number, number][],
  facBuildings: readonly Building[],
  facPolygon: Polygon | null,
): { wallPt: [number, number]; outsidePt: [number, number] } | null {
  const ring = openRing(b.footprint.coordinates[0] ?? [])
  if (ring.length < 3) return null
  const center = polygonCentroid(b.footprint)
  const plane = makeLocalPlaneAt(center[1], center[0])
  const pts = ring.map(([lo, la]) => plane.toLocal(lo, la))
  const m = pts.length

  let best: { wallPt: [number, number]; outsidePt: [number, number]; score: number } | null = null

  for (let i = 0; i < m; i++) {
    const p1 = pts[i]
    const p2 = pts[(i + 1) % m]
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    const len = Math.hypot(dx, dy)
    if (len < 1e-6) continue
    let nx = dy / len
    let ny = -dx / len
    const mx = (p1.x + p2.x) / 2
    const my = (p1.y + p2.y) / 2
    const pr = plane.toLngLat({ x: mx + nx * 0.4, y: my + ny * 0.4 })
    if (isPointInPolygon({ lat: pr[1], lng: pr[0] }, b.footprint)) {
      nx = -nx
      ny = -ny
    }

    for (const frac of [0.3, 0.5, 0.7]) {
      const wxy = { x: p1.x + dx * frac, y: p1.y + dy * frac }
      const wallPt = plane.toLngLat(wxy)
      let outsidePt: [number, number] | null = null
      for (const off of [1.8, 1.1, 0.55]) {
        const cand = plane.toLngLat({ x: wxy.x + nx * off, y: wxy.y + ny * off })
        if (!isOutsideAllBuildings(cand, facBuildings)) continue
        if (facPolygon && !isPointInPolygon({ lat: cand[1], lng: cand[0] }, facPolygon)) {
          const hit = closestPointOnPolygon(facPolygon, cand)
          if (!hit || hit.distanceM > 3) continue
        }
        outsidePt = cand
        break
      }
      if (!outsidePt) continue

      let score = 0
      if (targetPts.length > 0) {
        let minD = Infinity
        for (const tp of targetPts) {
          const d = metersBetween(outsidePt, tp)
          if (d < minD) minD = d
        }
        score = minD
      }
      // Preferir el punto medio de la pared cuando las distancias empatan
      if (frac === 0.5) score -= 0.4
      if (!best || score < best.score) {
        best = { wallPt, outsidePt, score }
      }
    }
  }
  return best ? { wallPt: best.wallPt, outsidePt: best.outsidePt } : null
}

/** Comprueba si un segmento queda dentro (o rozando el borde ≤ 0,25 m) de un polígono. */
function segmentInsidePolygon(a: [number, number], b: [number, number], polygon: Polygon): boolean {
  const len = metersBetween(a, b)
  const samples = Math.max(6, Math.min(40, Math.ceil(len / 2.0)))
  for (let i = 1; i <= samples; i++) {
    const t = i / (samples + 1)
    const pt: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    if (isPointInPolygon({ lat: pt[1], lng: pt[0] }, polygon)) continue
    const hit = closestPointOnPolygon(polygon, pt)
    if (!hit || hit.distanceM > 0.25) return false
  }
  return true
}

/**
 * Genera puntos interiores junto a cada esquina cóncava (vértice reflejo) de un edificio
 * en L/U (ej. Biblioteca Nicanor Parra o E441), para que las rutas interiores doblen por
 * dentro de la huella sin salirse nunca por el borde exterior.
 */
function inwardReflexWaypoints(polygon: Polygon): [number, number][] {
  const ring = openRing(polygon.coordinates[0] ?? [])
  if (ring.length < 4) return []
  const center = polygonCentroid(polygon)
  const plane = makeLocalPlaneAt(center[1], center[0])
  const pts = ring.map(([lo, la]) => plane.toLocal(lo, la))
  const m = pts.length

  // Área con signo para conocer la orientación del anillo en el plano local (y hacia el sur).
  let signedArea2 = 0
  for (let i = 0; i < m; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % m]
    signedArea2 += a.x * b.y - b.x * a.y
  }
  if (Math.abs(signedArea2) < 1e-4) return []
  const orientSign = signedArea2 > 0 ? 1 : -1

  const out: [number, number][] = []
  for (let i = 0; i < m; i++) {
    const prev = pts[(i - 1 + m) % m]
    const curr = pts[i]
    const next = pts[(i + 1) % m]

    const e1x = curr.x - prev.x
    const e1y = curr.y - prev.y
    const e2x = next.x - curr.x
    const e2y = next.y - curr.y
    const l1 = Math.hypot(e1x, e1y)
    const l2 = Math.hypot(e2x, e2y)
    if (l1 < 0.5 || l2 < 0.5) continue

    const cross = (e1x * e2y - e1y * e2x) / (l1 * l2)
    // Esquina cóncava: el giro tiene signo contrario a la orientación global del polígono.
    if (cross * orientSign >= -0.08) continue

    // Vectores unitarios desde `curr` hacia ambos bordes adyacentes; en una esquina refleja,
    // la bisectriz interior apunta en dirección opuesta a su suma.
    const u1x = -e1x / l1
    const u1y = -e1y / l1
    const u2x = e2x / l2
    const u2y = e2y / l2
    let bx = -(u1x + u2x)
    let by = -(u1y + u2y)
    const blen = Math.hypot(bx, by)
    if (blen < 1e-4) continue
    bx /= blen
    by /= blen

    for (const off of [2.2, 1.4, 0.8]) {
      const cand = plane.toLngLat({ x: curr.x + bx * off, y: curr.y + by * off })
      if (!isPointInPolygon({ lat: cand[1], lng: cand[0] }, polygon)) continue
      const dup = out.some((p) => metersBetween(p, cand) < 1.5)
      if (!dup) out.push(cand)
      break
    }
  }
  return out
}

/**
 * Detecta si dos huellas de edificios de la misma facultad comparten una pared común
 * (separación <= 0,65 m a lo largo de >= 1,5 m) y devuelve un par de puntos interiores
 * enfrentados a cada lado del muro para conectar plantas altas / subterráneos compartidos
 * (ej. E441 P2 ↔ CK P2 en FIC).
 */
function sharedWallPassage(
  polyA: Polygon,
  polyB: Polygon,
): { inA: [number, number]; inB: [number, number]; spanM: number } | null {
  const rA = openRing(polyA.coordinates[0] ?? [])
  const rB = openRing(polyB.coordinates[0] ?? [])
  if (rA.length < 3 || rB.length < 3) return null

  const cA = polygonCentroid(polyA)
  const plane = makeLocalPlaneAt(cA[1], cA[0])
  const pA = rA.map(([lo, la]) => plane.toLocal(lo, la))
  const pB = rB.map(([lo, la]) => plane.toLocal(lo, la))

  let best: { inA: [number, number]; inB: [number, number]; spanM: number } | null = null

  for (let i = 0; i < pA.length; i++) {
    const a0 = pA[i]
    const a1 = pA[(i + 1) % pA.length]
    const adx = a1.x - a0.x
    const ady = a1.y - a0.y
    const lenA = Math.hypot(adx, ady)
    if (lenA < 1.5) continue
    const ux = adx / lenA
    const uy = ady / lenA
    // Normal unitaria de la arista A
    const nx = -uy
    const ny = ux

    for (let j = 0; j < pB.length; j++) {
      const b0 = pB[j]
      const b1 = pB[(j + 1) % pB.length]
      const bdx = b1.x - b0.x
      const bdy = b1.y - b0.y
      const lenB = Math.hypot(bdx, bdy)
      if (lenB < 1.5) continue
      const bx = bdx / lenB
      const by = bdy / lenB
      // Exigir paredes aproximadamente paralelas (~<= 20°)
      if (Math.abs(ux * bx + uy * by) < 0.94) continue

      const d0 = Math.abs((b0.x - a0.x) * nx + (b0.y - a0.y) * ny)
      const d1 = Math.abs((b1.x - a0.x) * nx + (b1.y - a0.y) * ny)
      if (Math.max(d0, d1) > 0.65) continue

      const t0 = (b0.x - a0.x) * ux + (b0.y - a0.y) * uy
      const t1 = (b1.x - a0.x) * ux + (b1.y - a0.y) * uy
      const lo = Math.max(0, Math.min(t0, t1))
      const hi = Math.min(lenA, Math.max(t0, t1))
      const spanM = hi - lo
      if (spanM < 1.5) continue
      if (best && spanM <= best.spanM) continue

      const tm = (lo + hi) / 2
      const wallXY = { x: a0.x + ux * tm, y: a0.y + uy * tm }

      // Empujar levemente hacia el interior de cada huella perpendicular al muro compartido.
      const probeIn = (poly: Polygon, sign: 1 | -1): [number, number] | null => {
        for (const off of [0.9, 0.5, 0.25]) {
          const cand = plane.toLngLat({ x: wallXY.x + nx * sign * off, y: wallXY.y + ny * sign * off })
          if (isPointInPolygon({ lat: cand[1], lng: cand[0] }, poly)) return cand
        }
        return null
      }

      const inA = probeIn(polyA, 1) ?? probeIn(polyA, -1)
      const inB = probeIn(polyB, -1) ?? probeIn(polyB, 1)
      if (inA && inB) {
        best = { inA, inB, spanM }
      }
    }
  }
  return best
}

/**
 * Encuentra el punto más cercano entre una huella de edificio y un polígono de patio,
 * prefiriendo el punto medio de la arista compartida/frente al patio.
 */
function closestBoundaryContact(
  buildingPoly: Polygon,
  courtyardPoly: Polygon,
): { buildingPt: [number, number]; courtyardPt: [number, number]; distanceM: number } | null {
  const bRing = openRing(buildingPoly.coordinates[0] ?? [])
  const cRing = openRing(courtyardPoly.coordinates[0] ?? [])
  if (bRing.length < 3 || cRing.length < 3) return null

  interface Candidate {
    bPt: [number, number]
    cPt: [number, number]
    dist: number
    isMidpoint: boolean
  }
  const candidates: Candidate[] = []

  // Evaluar puntos medios de aristas y vértices del edificio contra el patio.
  for (let i = 0; i < bRing.length; i++) {
    const p0 = bRing[i]
    const p1 = bRing[(i + 1) % bRing.length]
    const mid: [number, number] = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]

    for (const [pt, isMid] of [
      [mid, true] as const,
      [[p0[0], p0[1]] as [number, number], false] as const,
    ]) {
      if (isPointInPolygon({ lat: pt[1], lng: pt[0] }, courtyardPoly)) {
        candidates.push({ bPt: pt, cPt: pt, dist: 0, isMidpoint: isMid })
      } else {
        const hit = closestPointOnPolygon(courtyardPoly, pt)
        if (hit) {
          candidates.push({
            bPt: pt,
            cPt: [hit.position[0], hit.position[1]],
            dist: hit.distanceM,
            isMidpoint: isMid,
          })
        }
      }
    }
  }

  // También evaluar vértices y puntos medios del patio contra el edificio.
  for (let i = 0; i < cRing.length; i++) {
    const p0 = cRing[i]
    const p1 = cRing[(i + 1) % cRing.length]
    const mid: [number, number] = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
    for (const [pt, isMid] of [
      [mid, true] as const,
      [[p0[0], p0[1]] as [number, number], false] as const,
    ]) {
      if (isPointInPolygon({ lat: pt[1], lng: pt[0] }, buildingPoly)) {
        candidates.push({ bPt: pt, cPt: pt, dist: 0, isMidpoint: isMid })
      } else {
        const hit = closestPointOnPolygon(buildingPoly, pt)
        if (hit) {
          candidates.push({
            bPt: [hit.position[0], hit.position[1]],
            cPt: pt,
            dist: hit.distanceM,
            isMidpoint: isMid,
          })
        }
      }
    }
  }

  if (candidates.length === 0) return null
  candidates.sort((a, b) => {
    if (Math.abs(a.dist - b.dist) > 0.35) return a.dist - b.dist
    if (a.isMidpoint !== b.isMidpoint) return a.isMidpoint ? -1 : 1
    return a.dist - b.dist
  })
  const best = candidates[0]
  return { buildingPt: best.bPt, courtyardPt: best.cPt, distanceM: best.dist }
}

/** Construye un punto interior garantizado dentro de `polygon` (centroide o vértice desplazado). */
function safeInteriorPoint(polygon: Polygon): [number, number] {
  const c = polygonCentroid(polygon)
  if (isPointInPolygon({ lat: c[1], lng: c[0] }, polygon)) return [c[0], c[1]]
  const clamped = clampToPolygon(polygon, c)
  return [clamped[0], clamped[1]]
}

/** Desplaza un punto `distM` desde `from` hacia `target`. */
function nudgeTowards(
  from: [number, number],
  target: [number, number],
  distM: number,
): [number, number] {
  const d = metersBetween(from, target)
  if (d < 1e-6) return from
  const f = Math.min(0.45, distM / d)
  return [from[0] + (target[0] - from[0]) * f, from[1] + (target[1] - from[1]) * f]
}

// ─────────────────────────────────────────────────────────────────────────────
// Construcción de Capa B (`buildMergedCampusGraph`)
// ─────────────────────────────────────────────────────────────────────────────

export function buildMergedCampusGraph(input: CampusGraphInput): MergedCampusGraph {
  const { streetGraph, faculties, buildings, floors, areas } = input
  const nowMs = input.nowMs ?? Date.now()
  const streetNodeCount = streetGraph?.nodeCount ?? 0
  const streetEdgeCount = streetGraph?.edgeCount ?? 0

  const facultyById = new Map(faculties.map((f) => [f.id, f]))
  const buildingById = new Map(buildings.map((b) => [b.id, b]))
  const activeBuildingIds = new Set(buildings.map((b) => b.id))
  const areaById = new Map(areas.map((a) => [a.id, a]))

  const floorsByBuilding = new Map<string, BuildingFloor[]>()
  for (const fl of floors) {
    if (!activeBuildingIds.has(fl.building_id)) continue
    const list = floorsByBuilding.get(fl.building_id)
    if (list) list.push(fl)
    else floorsByBuilding.set(fl.building_id, [fl])
  }
  for (const list of floorsByBuilding.values()) {
    list.sort((a, b) => levelIndex(a.level) - levelIndex(b.level))
  }

  const courtyardAreas = areas.filter(
    (a) => a.building_id === null && (a.kind === 'courtyard' || a.kind === 'green'),
  )

  const overlayNodes: UnifiedNode[] = []
  const extraAdj: (UnifiedEdge[] | undefined)[] = Array.from({ length: streetNodeCount })
  const supersededStreetEdges = new Uint8Array(streetEdgeCount)
  const splitsByStreetEdge = new Map<number, StreetSplitRecord[]>()
  const splitOverlayEdgeIdsByStreetEdge = new Map<number, number[]>()
  const explicitFloorKeys = new Set<string>()
  const explicitModels = new Map<string, ExplicitFacultyModel>()
  const nodeByPinId = new Map<string, number>()
  const nodeByExplicitId = new Map<string, number>()
  const nodesByBuildingFloor = new Map<string, number[]>()
  const nodesByCourtyardArea = new Map<string, number[]>()
  const campusGroundNodesByFaculty = new Map<string, number[]>()
  const portals: PortalRecord[] = []
  const portalByNodeId = new Map<number, PortalRecord>()
  const portalsByBuilding = new Map<string, PortalRecord[]>()
  const portalsByFaculty = new Map<string, PortalRecord[]>()
  const pseudoBuildings: PseudoBuilding[] = []

  let nextEdgeId = 1

  const addNode = (partial: Omit<UnifiedNode, 'id'>): UnifiedNode => {
    const id = streetNodeCount + overlayNodes.length
    const node: UnifiedNode = { id, ...partial }
    overlayNodes.push(node)
    extraAdj.push(undefined)
    if (node.buildingId && node.floor !== null) {
      const k = floorKey(node.buildingId, node.floor)
      const list = nodesByBuildingFloor.get(k)
      if (list) list.push(id)
      else nodesByBuildingFloor.set(k, [id])
    }
    return node
  }

  const getNode = (id: number): { lng: number; lat: number } => {
    if (id < streetNodeCount && streetGraph) {
      return { lng: streetGraph.nodeLng[id], lat: streetGraph.nodeLat[id] }
    }
    const n = overlayNodes[id - streetNodeCount]
    return { lng: n.lng, lat: n.lat }
  }

  const pushAdj = (u: number, edge: UnifiedEdge) => {
    const list = extraAdj[u]
    if (list) list.push(edge)
    else extraAdj[u] = [edge]
  }

  const addUndirectedEdge = (
    a: number,
    b: number,
    props: Omit<UnifiedEdge, 'id' | 'from' | 'to' | 'distanceM'> & { distanceM?: number },
  ): [UnifiedEdge, UnifiedEdge] => {
    const pa = getNode(a)
    const pb = getNode(b)
    const dist = props.distanceM ?? fastDistM(pa.lat, pa.lng, pb.lat, pb.lng)
    const forwardCoords =
      props.coords ??
      ([
        [pa.lng, pa.lat],
        [pb.lng, pb.lat],
      ] as [number, number][])
    const reverseCoords = [...forwardCoords].reverse() as [number, number][]
    const idFwd = nextEdgeId++
    const idRev = nextEdgeId++
    const fwd: UnifiedEdge = {
      ...props,
      id: idFwd,
      from: a,
      to: b,
      distanceM: dist,
      coords: forwardCoords,
    }
    const rev: UnifiedEdge = {
      ...props,
      id: idRev,
      from: b,
      to: a,
      distanceM: dist,
      floor: props.toFloor ?? props.floor,
      toFloor: props.toFloor !== null ? props.floor : null,
      inclinePct: -props.inclinePct,
      coords: reverseCoords,
    }
    pushAdj(a, fwd)
    pushAdj(b, rev)
    return [fwd, rev]
  }

  /** Registra un punto de corte virtual sobre una arista OSM (se materializa al final). */
  const ensureStreetSplitNode = (snap: StreetSnapResult): number => {
    if (!streetGraph) return -1
    if (snap.snappedNodeId !== null) return snap.snappedNodeId
    const list = splitsByStreetEdge.get(snap.edgeId) ?? []
    for (const existing of list) {
      if (Math.abs(existing.distFromU - snap.distFromU) <= SPLIT_MERGE_M) {
        return existing.nodeId
      }
    }
    const node = addNode({
      kind: 'street-split',
      source: 'osm',
      lng: snap.lng,
      lat: snap.lat,
      facultyId: null,
      buildingId: null,
      floor: null,
      label: streetGraph.getEdgeName(snap.edgeId),
      areaId: null,
      areaName: null,
      verified: true,
      streetEdgeId: snap.edgeId,
      distFromU: snap.distFromU,
    })
    list.push({
      nodeId: node.id,
      edgeId: snap.edgeId,
      distFromU: snap.distFromU,
      lng: snap.lng,
      lat: snap.lat,
    })
    splitsByStreetEdge.set(snap.edgeId, list)
    return node.id
  }

  /** Conecta un nodo exterior/portal a la calle OSM más cercana sin cruzar otros edificios. */
  const connectNodeToStreet = (
    nodeId: number,
    lng: number,
    lat: number,
    allowedBuildingIds: ReadonlySet<string>,
    maxDistM: number,
    opts: {
      stepFree: boolean
      verified: boolean
      isEntranceTransition?: boolean
      portalKind?: PortalKind
      rampTitle?: string | null
      rampPinId?: string | null
      rampVerified?: boolean
      unconfirmedRamp?: boolean
      preferAccessibleStreet?: boolean
    },
  ): boolean => {
    if (!streetGraph) return false
    const accept = (cand: StreetSnapResult) =>
      !segmentCrossesBuildings([lng, lat], [cand.lng, cand.lat], buildings, allowedBuildingIds)

    let snap = streetGraph.snapPointToStreets(lng, lat, {
      maxDistM,
      accessibleOnly: opts.preferAccessibleStreet,
      acceptCandidate: accept,
      maxCandidates: 1,
    })[0]

    if (!snap && opts.preferAccessibleStreet) {
      snap = streetGraph.snapPointToStreets(lng, lat, {
        maxDistM,
        accessibleOnly: false,
        acceptCandidate: accept,
        maxCandidates: 1,
      })[0]
    }
    if (!snap) return false

    const streetNodeId = ensureStreetSplitNode(snap)
    if (streetNodeId < 0) return false
    const streetAccessible = streetGraph.isEdgeAccessible(snap.edgeId)
    addUndirectedEdge(nodeId, streetNodeId, {
      environment: opts.isEntranceTransition ? 'transition' : 'outdoor',
      mode: opts.portalKind === 'ramp' ? 'ramp' : 'walk',
      layerSource: 'connector',
      stepFree: opts.stepFree && streetAccessible,
      approximate: opts.portalKind === 'inferred-facade',
      verified: opts.verified,
      facultyId: null,
      buildingId: null,
      floor: null,
      toFloor: null,
      streetName: streetGraph.getEdgeName(snap.edgeId),
      highway: streetGraph.getEdgeHighway(snap.edgeId),
      streetFlags: streetGraph.edgeFlags[snap.edgeId],
      inclinePct: 0,
      areaName: null,
      coords: null,
      isEntranceTransition: opts.isEntranceTransition,
      portalKind: opts.portalKind,
      rampTitle: opts.rampTitle ?? null,
      rampPinId: opts.rampPinId ?? null,
      rampVerified: opts.rampVerified,
      unconfirmedRamp: opts.unconfirmedRamp,
    })

    // Si el snap más cercano era inaccesible pero el portal es accesible, también
    // tendemos un puente a la calle accesible más cercana dentro de maxDistM.
    if (!streetAccessible && opts.stepFree) {
      const accSnap = streetGraph.snapPointToStreets(lng, lat, {
        maxDistM,
        accessibleOnly: true,
        acceptCandidate: accept,
        maxCandidates: 1,
      })[0]
      if (accSnap && accSnap.edgeId !== snap.edgeId) {
        const accStreetId = ensureStreetSplitNode(accSnap)
        if (accStreetId >= 0) {
          addUndirectedEdge(nodeId, accStreetId, {
            environment: opts.isEntranceTransition ? 'transition' : 'outdoor',
            mode: opts.portalKind === 'ramp' ? 'ramp' : 'walk',
            layerSource: 'connector',
            stepFree: true,
            approximate: opts.portalKind === 'inferred-facade',
            verified: opts.verified,
            facultyId: null,
            buildingId: null,
            floor: null,
            toFloor: null,
            streetName: streetGraph.getEdgeName(accSnap.edgeId),
            highway: streetGraph.getEdgeHighway(accSnap.edgeId),
            streetFlags: streetGraph.edgeFlags[accSnap.edgeId],
            inclinePct: 0,
            areaName: null,
            coords: null,
            isEntranceTransition: opts.isEntranceTransition,
            portalKind: opts.portalKind,
            rampTitle: opts.rampTitle ?? null,
            rampPinId: opts.rampPinId ?? null,
            rampVerified: opts.rampVerified,
            unconfirmedRamp: opts.unconfirmedRamp,
          })
        }
      }
    }
    return true
  }

  const registerPortal = (portal: PortalRecord) => {
    portals.push(portal)
    portalByNodeId.set(portal.nodeId, portal)
    if (portal.buildingId) {
      const list = portalsByBuilding.get(portal.buildingId)
      if (list) list.push(portal)
      else portalsByBuilding.set(portal.buildingId, [portal])
    }
    if (portal.facultyId) {
      const list = portalsByFaculty.get(portal.facultyId)
      if (list) list.push(portal)
      else portalsByFaculty.set(portal.facultyId, [portal])
    }
  }

  const addToCourtyard = (areaId: string, nodeId: number) => {
    const list = nodesByCourtyardArea.get(areaId)
    if (list) {
      if (!list.includes(nodeId)) list.push(nodeId)
    } else {
      nodesByCourtyardArea.set(areaId, [nodeId])
    }
  }

  // ── 1. Filtrar pines de infraestructura vivos (ignorar reports efímeros y anclas) ──

  const liveInfraPins = input.infraPins.filter(
    (p) =>
      p.type === 'place' &&
      isLivePin(p, nowMs) &&
      (p.category_id === 'entrada' ||
        p.category_id === 'rampa' ||
        p.category_id === 'ascensor' ||
        p.category_id === 'escalera') &&
      !isFacultyAnchorPin(p, faculties),
  )

  const entrancePins = liveInfraPins.filter((p) => p.category_id === 'entrada')
  const rampPins = liveInfraPins.filter((p) => p.category_id === 'rampa')
  const verticalPins = liveInfraPins.filter(
    (p) => p.category_id === 'ascensor' || p.category_id === 'escalera',
  )

  // ── 2. Capa 2: cargar nav_nodes/nav_edges descartando huérfanos (#44 regla 1) ──

  const validNavNodes = input.navNodes.filter(
    (n) => n.building_id === null || activeBuildingIds.has(n.building_id),
  )
  const validNavNodeById = new Map(validNavNodes.map((n) => [n.id, n]))
  const validNavEdges = input.navEdges.filter(
    (e) => validNavNodeById.has(e.a) && validNavNodeById.has(e.b) && e.a !== e.b,
  )

  // Adyacencia de Capa 2 para detectar nodos conectados y componentes útiles.
  const navAdj = new Map<string, NavEdgeRow[]>()
  for (const e of validNavEdges) {
    const la = navAdj.get(e.a)
    if (la) la.push(e)
    else navAdj.set(e.a, [e])
    const lb = navAdj.get(e.b)
    if (lb) lb.push(e)
    else navAdj.set(e.b, [e])
  }

  // Componentes conexas de Capa 2; solo se activan si tienen >= 2 nodos y
  // alcanzan al menos un nodo útil (`entrance | room | stairs | elevator`).
  const visitedNav = new Set<string>()
  const survivingExplicitNodeIds = new Set<string>()
  const floorConnectedCount = new Map<string, number>()

  for (const row of validNavNodes) {
    if (visitedNav.has(row.id)) continue
    const neighbors = navAdj.get(row.id)
    if (!neighbors || neighbors.length === 0) continue

    const comp: NavNodeRow[] = []
    const queue = [row.id]
    visitedNav.add(row.id)
    for (let h = 0; h < queue.length; h++) {
      const cur = validNavNodeById.get(queue[h])!
      comp.push(cur)
      for (const e of navAdj.get(cur.id) ?? []) {
        const nextId = e.a === cur.id ? e.b : e.a
        if (visitedNav.has(nextId)) continue
        visitedNav.add(nextId)
        queue.push(nextId)
      }
    }

    const hasNavigableNetwork = comp.some(
      (n) => n.kind === 'entrance' || n.kind === 'walk',
    )
    const hasUsefulKind = comp.some(
      (n) =>
        n.kind === 'entrance' ||
        n.kind === 'room' ||
        n.kind === 'stairs' ||
        n.kind === 'elevator',
    )
    if (comp.length < 2 || !hasUsefulKind) continue

    for (const n of comp) {
      survivingExplicitNodeIds.add(n.id)
      // Solo marcamos `(buildingId, floor)` como explícito-exclusivo cuando la
      // componente tiene al menos una `entrance` o pasillo (`walk`). Un puñado
      // de nodos aislados `door`/`stairs`/`elevator` (p. ej. borrador parcial
      // en E441) nunca debe apagar la conectividad sintética de la planta.
      if (hasNavigableNetwork && n.building_id !== null && n.floor !== null) {
        const k = floorKey(n.building_id, n.floor)
        floorConnectedCount.set(k, (floorConnectedCount.get(k) ?? 0) + 1)
      }
    }
  }

  // Un `(buildingId, floor)` es explícito solo si tiene >= 2 nodos conectados.
  for (const [k, count] of floorConnectedCount) {
    if (count >= 2) explicitFloorKeys.add(k)
  }

  // Inyectar nodos y aristas de Capa 2 en el grafo unificado y construir modelos
  // por facultad para microdirección e instrucciones detalladas.
  const explicitByFaculty = new Map<string, { nodes: NavNodeRow[]; edges: NavEdgeRow[] }>()
  for (const row of validNavNodes) {
    if (!survivingExplicitNodeIds.has(row.id)) continue
    const area = row.area_id ? areaById.get(row.area_id) : undefined
    const uNode = addNode({
      kind: row.kind === 'entrance' ? 'portal' : 'explicit',
      source: 'explicit',
      lng: row.lng,
      lat: row.lat,
      facultyId: row.faculty_id,
      buildingId: row.building_id,
      floor: row.floor,
      label: row.landmark ?? area?.name ?? row.room_code ?? null,
      areaId: row.area_id,
      areaName: area?.name ?? null,
      explicitNodeId: row.id,
      explicitKind: row.kind,
      roomCode: row.room_code,
      shaft: row.shaft,
      portalKind: row.kind === 'entrance' ? 'entrance' : undefined,
      verified: true,
      wheelchair: row.kind === 'entrance' ? undefined : undefined,
    })
    nodeByExplicitId.set(row.id, uNode.id)

    const entry = explicitByFaculty.get(row.faculty_id)
    if (entry) entry.nodes.push(row)
    else explicitByFaculty.set(row.faculty_id, { nodes: [row], edges: [] })
  }

  for (const edge of validNavEdges) {
    if (!survivingExplicitNodeIds.has(edge.a) || !survivingExplicitNodeIds.has(edge.b)) continue
    const ua = nodeByExplicitId.get(edge.a)!
    const ub = nodeByExplicitId.get(edge.b)!
    const na = validNavNodeById.get(edge.a)!
    const nb = validNavNodeById.get(edge.b)!
    const entry = explicitByFaculty.get(edge.faculty_id)
    if (entry) entry.edges.push(edge)

    const isOutdoor = na.building_id === null && nb.building_id === null
    const isTransition =
      (na.building_id === null) !== (nb.building_id === null) ||
      na.kind === 'entrance' ||
      nb.kind === 'entrance'
    const env: SegmentEnvironment = isOutdoor
      ? 'outdoor'
      : isTransition && edge.kind === 'walk'
        ? 'transition'
        : 'indoor'
    const mode: SegmentMode =
      edge.kind === 'stairs' ? 'stairs' : edge.kind === 'elevator' ? 'elevator' : 'walk'
    const areaName =
      (na.area_id ? areaById.get(na.area_id)?.name : null) ??
      (nb.area_id ? areaById.get(nb.area_id)?.name : null) ??
      null

    addUndirectedEdge(ua, ub, {
      environment: env,
      mode,
      layerSource: 'explicit',
      stepFree: edge.kind === 'stairs' ? false : edge.step_free,
      approximate: false,
      verified: true,
      facultyId: edge.faculty_id,
      buildingId: na.building_id ?? nb.building_id,
      floor: na.floor ?? nb.floor,
      toFloor: edge.kind === 'walk' ? null : (nb.floor ?? na.floor),
      streetName: na.via ?? nb.via ?? null,
      highway: null,
      streetFlags: 0,
      inclinePct: 0,
      areaName,
      coords: null,
      isEntranceTransition:
        (na.kind === 'entrance' && nb.building_id === null) ||
        (nb.kind === 'entrance' && na.building_id === null),
      coreTitle:
        edge.kind === 'stairs' || edge.kind === 'elevator'
          ? (na.landmark ?? nb.landmark ?? null)
          : null,
      explicitEdgeId: edge.id,
    })
  }

  for (const [facultyId, rows] of explicitByFaculty) {
    const facAreas = areas.filter((a) => a.faculty_id === facultyId)
    const { graph, plane } = graphFromRows(rows.nodes, rows.edges, { areas: facAreas })
    const localAreas = areasToLocal(facAreas, plane)
    const nodeIdMap = new Map<string, number>()
    for (const r of rows.nodes) {
      const uid = nodeByExplicitId.get(r.id)
      if (uid !== undefined) nodeIdMap.set(r.id, uid)
    }

    // Precomputar rectángulos de huecos de escalera para `stairsU` en `track.ts`.
    const stairAreas = localAreas.filter((a) => a.kind === 'stairs' || a.kind === 'service')
    const shaftRectCache = new Map<string, ShaftRect | null>()
    const shaftRectFor = (explicitNodeId: string): ShaftRect | null => {
      if (shaftRectCache.has(explicitNodeId)) return shaftRectCache.get(explicitNodeId) ?? null
      const gNode = graph.nodes.get(explicitNodeId)
      if (!gNode) return null
      let best: ShaftRect | null = null
      let bestDist = 6
      for (const a of stairAreas) {
        if (a.buildingId !== null && gNode.buildingId !== null && a.buildingId !== gNode.buildingId)
          continue
        if (a.floor !== null && gNode.floor !== null && a.floor !== gNode.floor) continue
        const rect = rectFromRing(a.ring)
        if (!rect) continue
        const d = Math.hypot(rect.center.x - gNode.p.x, rect.center.y - gNode.p.y)
        if (d < bestDist) {
          bestDist = d
          best = rect
        }
      }
      shaftRectCache.set(explicitNodeId, best)
      return best
    }

    explicitModels.set(facultyId, {
      facultyId,
      graph,
      plane,
      areas: localAreas,
      nodeIdMap,
      shaftRectFor,
    })
  }

  // ── 3. Resolver host building de pines/áreas y crear pseudo-edificios si faltan huellas ──

  const resolveHostBuildingId = (item: {
    lng: number
    lat: number
    facultyId: string | null
    buildingId: string | null
    floor: number | null
    floorTo?: number | null
    title?: string | null
    areaId?: string | null
    maxDistM: number
    tokenMaxDistM?: number
  }): { primary: string | null; secondary: string | null; distM: number; inside: boolean } => {
    if (item.buildingId && activeBuildingIds.has(item.buildingId)) {
      return { primary: item.buildingId, secondary: null, distM: 0, inside: true }
    }

    // Puerta explícita vinculada al área núcleo
    if (item.areaId) {
      const door = validNavNodes.find(
        (n) => n.kind === 'door' && n.area_id === item.areaId && n.building_id !== null,
      )
      if (door?.building_id && activeBuildingIds.has(door.building_id)) {
        return { primary: door.building_id, secondary: null, distM: 0, inside: true }
      }
    }

    const scoped = item.facultyId
      ? buildings.filter((b) => b.faculty_id === item.facultyId)
      : buildings

    const contained = smallestContaining(
      scoped.map((b) => ({ ...b, polygon: b.footprint })),
      item.lng,
      item.lat,
    )
    if (contained) {
      return { primary: contained.id, secondary: null, distM: 0, inside: true }
    }

    const tokenLimit = item.tokenMaxDistM ?? item.maxDistM
    const scored: {
      id: string
      dist: number
      tokenMatch: boolean
      floorMatch: boolean
    }[] = []

    for (const b of scoped) {
      const hit = closestPointOnPolygon(b.footprint, [item.lng, item.lat])
      if (!hit) continue
      const tokenMatch = titleMatchesBuilding(item.title, b)
      const limit = tokenMatch ? tokenLimit : item.maxDistM
      if (hit.distanceM > limit) continue
      const floorMatch = buildingSupportsFloor(b.id, floorsByBuilding, item.floor, item.floorTo)
      scored.push({ id: b.id, dist: hit.distanceM, tokenMatch, floorMatch })
    }

    if (scored.length === 0) {
      return { primary: null, secondary: null, distM: Infinity, inside: false }
    }

    scored.sort((a, b) => {
      if (a.tokenMatch !== b.tokenMatch) return a.tokenMatch ? -1 : 1
      if (a.floorMatch !== b.floorMatch) return a.floorMatch ? -1 : 1
      return a.dist - b.dist
    })

    const first = scored[0]
    const second =
      scored.length > 1 &&
      scored[1].floorMatch &&
      first.dist <= HOST_BUILDING_DUAL_STAIRS_M &&
      scored[1].dist <= HOST_BUILDING_DUAL_STAIRS_M
        ? scored[1].id
        : null
    return { primary: first.id, secondary: second, distM: first.dist, inside: false }
  }

  // Resolver host de pines infra y agrupar pines sin edificio real en pseudo-edificios
  // (con veto de cruce de calle vehicular) para que facultades sin huella dibujada aún
  // ruteen con sus pines `entrada`/`rampa`/`ascensor`/`escalera` (ej. FIC demo).
  const pinHostMap = new Map<string, { primary: string | null; secondary: string | null; inside: boolean }>()
  const unassignedInfraPins: Pin[] = []

  for (const pin of liveInfraPins) {
    const maxDist =
      pin.category_id === 'rampa'
        ? RAMP_ENTRANCE_MATCH_M
        : pin.category_id === 'ascensor'
          ? HOST_BUILDING_CORE_M
          : HOST_BUILDING_EXTERIOR_STAIRS_M
    const tokenDist =
      pin.category_id === 'rampa' ? RAMP_ENTRANCE_TOKEN_MATCH_M : HOST_BUILDING_TOKEN_M
    const resolved = resolveHostBuildingId({
      lng: pin.lng,
      lat: pin.lat,
      facultyId: pin.faculty_id,
      buildingId: pin.building_id,
      floor: pin.floor,
      floorTo: pin.floor_to,
      title: pin.title,
      maxDistM: maxDist,
      tokenMaxDistM: tokenDist,
    })
    pinHostMap.set(pin.id, {
      primary: resolved.primary,
      secondary: resolved.secondary,
      inside: resolved.inside,
    })
    if (resolved.primary === null && pin.faculty_id !== null) {
      unassignedInfraPins.push(pin)
    }
  }

  // Clustering ε=45 m con veto de cruce de vía vehicular para pines infra sin edificio real.
  const unassignedByFaculty = new Map<string, Pin[]>()
  for (const p of unassignedInfraPins) {
    const list = unassignedByFaculty.get(p.faculty_id!)
    if (list) list.push(p)
    else unassignedByFaculty.set(p.faculty_id!, [p])
  }

  for (const [facId, facPins] of unassignedByFaculty) {
    const visited = new Uint8Array(facPins.length)
    let clusterIdx = 0
    for (let i = 0; i < facPins.length; i++) {
      if (visited[i]) continue
      const comp: Pin[] = [facPins[i]]
      visited[i] = 1
      for (let h = 0; h < comp.length; h++) {
        const cur = comp[h]
        for (let j = 0; j < facPins.length; j++) {
          if (visited[j]) continue
          const cand = facPins[j]
          const d = fastDistM(cur.lat, cur.lng, cand.lat, cand.lng)
          if (d > PSEUDO_CLUSTER_EPS_M) continue
          if (
            streetGraph &&
            streetGraph.segmentCrossesVehicularStreet([cur.lng, cur.lat], [cand.lng, cand.lat])
          ) {
            continue
          }
          visited[j] = 1
          comp.push(cand)
        }
      }

      // Solo crear pseudo-edificio si hay al menos un pin multipiso/interior o >= 2 infra pins.
      const hasIndoorOrMulti =
        comp.length >= 2 ||
        comp.some((p) => p.category_id === 'ascensor' || p.category_id === 'escalera')
      if (!hasIndoorOrMulti) continue

      const pseudoId = `syn-bldg:${facId}:${clusterIdx++}`
      const floorSet = new Set<number>([GROUND_LEVEL])
      let sumLng = 0
      let sumLat = 0
      for (const p of comp) {
        sumLng += p.lng
        sumLat += p.lat
        pinHostMap.set(p.id, { primary: pseudoId, secondary: null, inside: true })
        if (p.floor !== null) {
          for (const lv of expandFloorRange(p.floor, p.floor_to)) floorSet.add(lv)
        }
      }
      pseudoBuildings.push({
        id: pseudoId,
        facultyId: facId,
        centerLng: sumLng / comp.length,
        centerLat: sumLat / comp.length,
        floors: [...floorSet].sort((a, b) => levelIndex(a) - levelIndex(b)),
      })
    }
  }

  // ── 4. Coser Capa 2 (outdoor y entrance) a calle OSM y patios, y registrar portales Capa 2 ──

  const explicitPortalNodes: { row: NavNodeRow; portal: PortalRecord }[] = []

  for (const row of validNavNodes) {
    if (!survivingExplicitNodeIds.has(row.id)) continue
    const uid = nodeByExplicitId.get(row.id)!

    if (row.kind === 'outdoor') {
      connectNodeToStreet(uid, row.lng, row.lat, new Set(), STREET_SNAP_PORTAL_M, {
        stepFree: true,
        verified: true,
      })
      for (const c of courtyardAreas) {
        if (c.faculty_id !== row.faculty_id) continue
        if (
          isPointInPolygon({ lat: row.lat, lng: row.lng }, c.polygon) ||
          (closestPointOnPolygon(c.polygon, [row.lng, row.lat])?.distanceM ?? Infinity) <=
            COURTYARD_NEAR_M
        ) {
          addToCourtyard(c.id, uid)
        }
      }
    } else if (row.kind === 'entrance') {
      const hasOutdoorNeighbor = (navAdj.get(row.id) ?? []).some((e) => {
        const otherId = e.a === row.id ? e.b : e.a
        return validNavNodeById.get(otherId)?.kind === 'outdoor'
      })
      const allowed = new Set<string>(row.building_id ? [row.building_id] : [])
      let streetConnected = hasOutdoorNeighbor
      if (!hasOutdoorNeighbor) {
        streetConnected = connectNodeToStreet(
          uid,
          row.lng,
          row.lat,
          allowed,
          STREET_SNAP_PORTAL_M,
          {
            stepFree: true,
            verified: true,
            isEntranceTransition: true,
            portalKind: 'entrance',
          },
        )
      }
      const nearCourtyards: string[] = []
      for (const c of courtyardAreas) {
        if (c.faculty_id !== row.faculty_id) continue
        if (
          isPointInPolygon({ lat: row.lat, lng: row.lng }, c.polygon) ||
          (closestPointOnPolygon(c.polygon, [row.lng, row.lat])?.distanceM ?? Infinity) <=
            COURTYARD_NEAR_M
        ) {
          nearCourtyards.push(c.id)
          addToCourtyard(c.id, uid)
        }
      }
      const portal: PortalRecord = {
        nodeId: uid,
        buildingId: row.building_id,
        facultyId: row.faculty_id,
        floor: row.floor ?? GROUND_LEVEL,
        lng: row.lng,
        lat: row.lat,
        portalKind: 'entrance',
        label: row.landmark ?? 'Entrada',
        pinId: null,
        verified: true,
        wheelchair: false,
        stepFree: true,
        rampPinId: null,
        rampTitle: null,
        rampVerified: false,
        unconfirmedRamp: false,
        unconfirmedCourtyardAccess: false,
        streetConnected,
        courtyardAreaIds: nearCourtyards,
      }
      registerPortal(portal)
      explicitPortalNodes.push({ row, portal })
    }
  }

  // ── 5. Pines `entrada` (Capa 3) + fusión con Capa 2 si distan <= 8 m ──

  const mergedEntrancePinIds = new Set<string>()
  for (const pin of entrancePins) {
    const hostId = pinHostMap.get(pin.id)?.primary ?? null
    const pFloor = pin.floor ?? GROUND_LEVEL

    // ¿Se fusiona con una entrada explícita de Capa 2 a <= 8 m?
    let mergedExplicit: PortalRecord | null = null
    let bestD = EXPLICIT_ENTRANCE_MERGE_M
    for (const { portal } of explicitPortalNodes) {
      if (portal.buildingId !== hostId || portal.floor !== pFloor) continue
      const d = fastDistM(pin.lat, pin.lng, portal.lat, portal.lng)
      if (d <= bestD) {
        bestD = d
        mergedExplicit = portal
      }
    }
    if (mergedExplicit) {
      mergedExplicit.pinId = pin.id
      if (!mergedExplicit.label || mergedExplicit.label === 'Entrada') {
        mergedExplicit.label = pin.title
      }
      nodeByPinId.set(pin.id, mergedExplicit.nodeId)
      mergedEntrancePinIds.add(pin.id)
      continue
    }

    const portalNode = addNode({
      kind: 'portal',
      source: 'synthetic',
      lng: pin.lng,
      lat: pin.lat,
      facultyId: pin.faculty_id,
      buildingId: hostId,
      floor: pFloor,
      label: pin.title,
      areaId: pin.area_id,
      areaName: pin.area_id ? (areaById.get(pin.area_id)?.name ?? null) : null,
      portalKind: 'entrance',
      pinId: pin.id,
      verified: pin.is_permanent,
      wheelchair: false,
    })
    nodeByPinId.set(pin.id, portalNode.id)

    // Si el edificio tiene Capa 2 en este piso y el pin entrada está > 8 m de las
    // entradas explícitas, enlazarlo al nodo explícito walk/door/entrance más cercano (<= 20 m).
    if (hostId && explicitFloorKeys.has(floorKey(hostId, pFloor))) {
      let bestTarget = -1
      let bestDist = 20
      for (const nid of nodesByBuildingFloor.get(floorKey(hostId, pFloor)) ?? []) {
        const n = overlayNodes[nid - streetNodeCount]
        if (n.source !== 'explicit') continue
        if (n.explicitKind !== 'walk' && n.explicitKind !== 'door' && n.explicitKind !== 'entrance')
          continue
        const d = fastDistM(pin.lat, pin.lng, n.lat, n.lng)
        if (d < bestDist) {
          bestDist = d
          bestTarget = nid
        }
      }
      if (bestTarget >= 0) {
        addUndirectedEdge(portalNode.id, bestTarget, {
          environment: 'indoor',
          mode: 'walk',
          layerSource: 'connector',
          stepFree: true,
          approximate: false,
          verified: pin.is_permanent,
          facultyId: pin.faculty_id,
          buildingId: hostId,
          floor: pFloor,
          toFloor: null,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: null,
          coords: null,
        })
      }
    }

    const nearCourtyards: string[] = []
    for (const c of courtyardAreas) {
      if (pin.faculty_id && c.faculty_id !== pin.faculty_id) continue
      if (
        isPointInPolygon({ lat: pin.lat, lng: pin.lng }, c.polygon) ||
        (closestPointOnPolygon(c.polygon, [pin.lng, pin.lat])?.distanceM ?? Infinity) <=
          COURTYARD_NEAR_M
      ) {
        nearCourtyards.push(c.id)
        addToCourtyard(c.id, portalNode.id)
      }
    }

    registerPortal({
      nodeId: portalNode.id,
      buildingId: hostId,
      facultyId: pin.faculty_id,
      floor: pFloor,
      lng: pin.lng,
      lat: pin.lat,
      portalKind: 'entrance',
      label: pin.title,
      pinId: pin.id,
      verified: pin.is_permanent,
      wheelchair: false,
      stepFree: true,
      rampPinId: null,
      rampTitle: null,
      rampVerified: false,
      unconfirmedRamp: false,
      unconfirmedCourtyardAccess: false,
      streetConnected: false,
      courtyardAreaIds: nearCourtyards,
    })
  }

  // ── 6. Calificación con pines `rampa` (#41 + #44 regla 2) ──
  // Busca por `faculty_id` y distancia 2D <= 15 m (o <= 20 m con token de título),
  // SIN exigir `rampa.building_id === entrada.building_id` ni `rampa.floor !== null`.

  const verticalRampPins: Pin[] = []

  for (const rampa of rampPins) {
    let bestPortal: PortalRecord | null = null
    let bestScore = Infinity

    for (const portal of portals) {
      if (portal.portalKind !== 'entrance') continue
      if (rampa.faculty_id && portal.facultyId && rampa.faculty_id !== portal.facultyId) continue
      if (rampa.floor !== null && !pinCoversFloor(rampa, portal.floor)) continue
      const d = fastDistM(rampa.lat, rampa.lng, portal.lat, portal.lng)
      const bldg = portal.buildingId ? buildingById.get(portal.buildingId) : undefined
      const tokenMatch = bldg ? titleMatchesBuilding(rampa.title, bldg) : false
      const maxD = tokenMatch ? RAMP_ENTRANCE_TOKEN_MATCH_M : RAMP_ENTRANCE_MATCH_M
      if (d > maxD) continue
      const score = d - (tokenMatch ? 4 : 0)
      if (score < bestScore) {
        bestScore = score
        bestPortal = portal
      }
    }

    if (bestPortal) {
      bestPortal.wheelchair = true
      bestPortal.stepFree = true
      bestPortal.rampPinId = rampa.id
      bestPortal.rampTitle = rampa.title
      bestPortal.rampVerified = rampa.is_permanent
      const portalNode = overlayNodes[bestPortal.nodeId - streetNodeCount]
      portalNode.wheelchair = true
      portalNode.rampPinId = rampa.id
      portalNode.rampTitle = rampa.title
      portalNode.rampVerified = rampa.is_permanent
      nodeByPinId.set(rampa.id, bestPortal.nodeId)
      continue
    }

    // Subcaso multipiso (`rampa` conectando plantas distintas, p. ej. -1..1)
    if (
      rampa.floor !== null &&
      rampa.floor_to !== null &&
      rampa.floor_to !== undefined &&
      rampa.floor !== rampa.floor_to
    ) {
      verticalRampPins.push(rampa)
      continue
    }

    // Subcaso exterior/planta baja independiente dentro de <= 15 m de edificio o patio
    const hostId = pinHostMap.get(rampa.id)?.primary ?? null
    const nearCourtyards: string[] = []
    for (const c of courtyardAreas) {
      if (rampa.faculty_id && c.faculty_id !== rampa.faculty_id) continue
      if (
        isPointInPolygon({ lat: rampa.lat, lng: rampa.lng }, c.polygon) ||
        (closestPointOnPolygon(c.polygon, [rampa.lng, rampa.lat])?.distanceM ?? Infinity) <=
          COURTYARD_NEAR_M
      ) {
        nearCourtyards.push(c.id)
      }
    }

    if (hostId !== null || nearCourtyards.length > 0) {
      const pFloor = rampa.floor ?? GROUND_LEVEL
      const rampNode = addNode({
        kind: 'portal',
        source: 'synthetic',
        lng: rampa.lng,
        lat: rampa.lat,
        facultyId: rampa.faculty_id,
        buildingId: hostId,
        floor: pFloor,
        label: rampa.title,
        areaId: rampa.area_id,
        areaName: null,
        portalKind: 'ramp',
        pinId: rampa.id,
        verified: rampa.is_permanent,
        wheelchair: true,
        rampPinId: rampa.id,
        rampTitle: rampa.title,
        rampVerified: rampa.is_permanent,
      })
      nodeByPinId.set(rampa.id, rampNode.id)
      for (const cid of nearCourtyards) addToCourtyard(cid, rampNode.id)
      registerPortal({
        nodeId: rampNode.id,
        buildingId: hostId,
        facultyId: rampa.faculty_id,
        floor: pFloor,
        lng: rampa.lng,
        lat: rampa.lat,
        portalKind: 'ramp',
        label: rampa.title,
        pinId: rampa.id,
        verified: rampa.is_permanent,
        wheelchair: true,
        stepFree: true,
        rampPinId: rampa.id,
        rampTitle: rampa.title,
        rampVerified: rampa.is_permanent,
        unconfirmedRamp: false,
        unconfirmedCourtyardAccess: false,
        streetConnected: false,
        courtyardAreaIds: nearCourtyards,
      })
    }
  }

  // Calificar entradas sin rampa según política #41 1.3.B.3 y conectar portales Capa 3 a calle OSM.
  for (const portal of portals) {
    const siblings = portal.buildingId ? (portalsByBuilding.get(portal.buildingId) ?? []) : []
    const buildingHasRampEntrance = siblings.some((p) => p.wheelchair)

    if (!portal.wheelchair && portal.portalKind === 'entrance') {
      if (buildingHasRampEntrance) {
        // Otra entrada del mismo edificio SÍ tiene rampa → forzar la entrada con rampa en `accessible`.
        portal.stepFree = false
      } else {
        // Ninguna entrada del edificio tiene rampa registrada → permitir con aviso honesto.
        portal.stepFree = true
        portal.unconfirmedRamp = true
      }
      const pNode = overlayNodes[portal.nodeId - streetNodeCount]
      pNode.unconfirmedRamp = portal.unconfirmedRamp
    }

    // Conectar portales sintéticos (`entrada` / `rampa`) a la calle OSM más cercana (<= 45 m)
    // sin atravesar otro edificio.
    const pNode = overlayNodes[portal.nodeId - streetNodeCount]
    if (pNode.source === 'synthetic') {
      const allowed = new Set<string>(portal.buildingId ? [portal.buildingId] : [])
      portal.streetConnected = connectNodeToStreet(
        portal.nodeId,
        portal.lng,
        portal.lat,
        allowed,
        STREET_SNAP_PORTAL_M,
        {
          stepFree: portal.stepFree,
          verified: portal.verified && (!portal.rampPinId || portal.rampVerified),
          isEntranceTransition: true,
          portalKind: portal.portalKind,
          rampTitle: portal.rampTitle,
          rampPinId: portal.rampPinId,
          rampVerified: portal.rampVerified,
          unconfirmedRamp: portal.unconfirmedRamp,
          preferAccessibleStreet: portal.wheelchair,
        },
      )
    } else if (pNode.source === 'explicit') {
      // Aplicar calificación de rampa / barrera / aviso en ambos sentidos de
      // toda transición exterior de entradas explícitas (sin pisar un `stepFree = false`
      // ya marcado manualmente por un moderador).
      const applyPortalMeta = (edge: UnifiedEdge) => {
        if (portal.wheelchair) {
          edge.rampTitle = portal.rampTitle
          edge.rampPinId = portal.rampPinId
          edge.rampVerified = portal.rampVerified
          edge.unconfirmedRamp = false
          if (portal.rampPinId && !portal.rampVerified) {
            edge.verified = false
          }
        } else if (portal.portalKind === 'entrance') {
          if (!portal.stepFree) {
            edge.stepFree = false
            edge.unconfirmedRamp = false
          } else if (portal.unconfirmedRamp && edge.stepFree) {
            edge.unconfirmedRamp = true
          }
        }
      }

      for (const edge of extraAdj[portal.nodeId] ?? []) {
        if (!edge.isEntranceTransition) continue
        applyPortalMeta(edge)
        for (const rev of extraAdj[edge.to] ?? []) {
          if (rev.to === portal.nodeId && rev.isEntranceTransition) {
            applyPortalMeta(rev)
          }
        }
      }
    }
  }

  // ── 7. Envolvente sellada + Eje recto de entradas + Puerta única de edificios interiores
  //       + Grafo de visibilidad 2D alrededor de edificios por facultad ──

  const facultiesWithStreetEntrance = new Set<string>()
  for (const p of portals) {
    if (p.streetConnected && p.facultyId) facultiesWithStreetEntrance.add(p.facultyId)
  }

  const stitchExplicitPortalIfNeeded = (bId: string, portalFloor: number, bNode: UnifiedNode) => {
    if (!explicitFloorKeys.has(floorKey(bId, portalFloor))) return
    let bestExp = -1
    let bestD = 25
    for (const nid of nodesByBuildingFloor.get(floorKey(bId, portalFloor)) ?? []) {
      const n = overlayNodes[nid - streetNodeCount]
      if (n.source !== 'explicit') continue
      const d = fastDistM(bNode.lat, bNode.lng, n.lat, n.lng)
      if (d < bestD) {
        bestD = d
        bestExp = nid
      }
    }
    if (bestExp >= 0) {
      addUndirectedEdge(bNode.id, bestExp, {
        environment: 'indoor',
        mode: 'walk',
        layerSource: 'connector',
        stepFree: true,
        approximate: false,
        verified: true,
        facultyId: bNode.facultyId,
        buildingId: bId,
        floor: portalFloor,
        toFloor: null,
        streetName: null,
        highway: null,
        streetFlags: 0,
        inclinePct: 0,
        areaName: null,
        coords: null,
      })
    }
  }

  const courtyardConnectedBuildings = new Set<string>()
  const buildingsByFaculty = new Map<string, Building[]>()
  for (const b of buildings) {
    const list = buildingsByFaculty.get(b.faculty_id)
    if (list) list.push(b)
    else buildingsByFaculty.set(b.faculty_id, [b])
  }

  for (const [facId, facBuildings] of buildingsByFaculty) {
    const facCourtyards = courtyardAreas.filter((c) => c.faculty_id === facId)
    const facPolygon = facultyById.get(facId)?.polygon ?? null
    const primaryCourtyard = facCourtyards[0] ?? null
    const primaryCourtyardName = primaryCourtyard?.name ?? 'Patio interior'

    const campusGroundNodeIds: number[] = []
    const addCampusGroundNode = (nodeId: number) => {
      if (!campusGroundNodeIds.includes(nodeId)) campusGroundNodeIds.push(nodeId)
      if (primaryCourtyard) addToCourtyard(primaryCourtyard.id, nodeId)
    }

    // Sembrar también anclas interiores de áreas `courtyard`/`green` (fuera de edificios).
    for (const c of facCourtyards) {
      for (const nid of nodesByCourtyardArea.get(c.id) ?? []) addCampusGroundNode(nid)
      const cCenter = safeInteriorPoint(c.polygon)
      if (isOutsideAllBuildings(cCenter, facBuildings)) {
        const cn = addNode({
          kind: 'courtyard',
          source: 'synthetic',
          lng: cCenter[0],
          lat: cCenter[1],
          facultyId: facId,
          buildingId: null,
          floor: null,
          label: c.name,
          areaId: c.id,
          areaName: c.name,
          verified: true,
        })
        addToCourtyard(c.id, cn.id)
        addCampusGroundNode(cn.id)
      }
    }

    // 7A. Puntos de paso exteriores rodeando cada esquina de los edificios de la facultad
    //     para que A* camine SIEMPRE por fuera de edificios no-destino (ej. rodear V432-ASTRO).
    for (const b of facBuildings) {
      const wps = outwardCornerWaypoints(b.footprint, facBuildings, facPolygon)
      for (const wp of wps) {
        // Deduplicar waypoints exteriores a <= 1.8 m entre sí para mantener el grafo liviano.
        const dup = campusGroundNodeIds.some((nid) => {
          const p = getNode(nid)
          return fastDistM(p.lat, p.lng, wp[1], wp[0]) <= 1.8
        })
        if (dup) continue
        const wpNode = addNode({
          kind: 'courtyard',
          source: 'synthetic',
          lng: wp[0],
          lat: wp[1],
          facultyId: facId,
          buildingId: null,
          floor: null,
          label: primaryCourtyardName,
          areaId: primaryCourtyard?.id ?? null,
          areaName: primaryCourtyardName,
          verified: true,
        })
        addCampusGroundNode(wpNode.id)
      }
    }

    const rearAnchorPts: [number, number][] = []
    for (const c of facCourtyards) {
      rearAnchorPts.push(safeInteriorPoint(c.polygon))
    }

    // 7B. Edificios con entrada a la calle (ej. V432, E441): proyectar eje recto desde cada
    //     entrada hasta la pared opuesta que da al patio/campus, creando un pasillo interior
    //     directo y recto `Entrada ↔ Patio` (sin zigzaguear ni atravesar edificios vecinos).
    const streetBuildings: Building[] = []
    const interiorBuildings: Building[] = []
    for (const b of facBuildings) {
      const bPortals = portalsByBuilding.get(b.id) ?? []
      const hasStreet = bPortals.some((p) => p.streetConnected)
      if (hasStreet) streetBuildings.push(b)
      else interiorBuildings.push(b)
    }

    for (const b of streetBuildings) {
      if (facBuildings.length < 2 && facCourtyards.length === 0) continue
      const bPortals = portalsByBuilding.get(b.id) ?? []
      const streetEntrances = bPortals.filter(
        (p) => p.streetConnected && (p.portalKind === 'entrance' || p.portalKind === 'ramp'),
      )

      // Si ya existe una entrada explícita/real mirando al patio (no conectada a calle), enlazarla.
      const existingPatioPortals = bPortals.filter(
        (p) => !p.streetConnected && (p.portalKind === 'entrance' || p.portalKind === 'ramp'),
      )
      for (const ep of existingPatioPortals) {
        courtyardConnectedBuildings.add(b.id)
        addCampusGroundNode(ep.nodeId)
        rearAnchorPts.push([ep.lng, ep.lat])
      }

      for (const ent of streetEntrances) {
        const proj = projectStraightThroughBuilding(b, ent.lng, ent.lat, facBuildings, facPolygon)
        if (!proj) continue
        courtyardConnectedBuildings.add(b.id)

        const bBackNode = addNode({
          kind: 'portal',
          source: 'synthetic',
          lng: proj.wallPt[0],
          lat: proj.wallPt[1],
          facultyId: facId,
          buildingId: b.id,
          floor: GROUND_LEVEL,
          label: `Acceso ${b.short_name || b.name} (${primaryCourtyardName})`,
          areaId: primaryCourtyard?.id ?? null,
          areaName: primaryCourtyardName,
          portalKind: 'courtyard-access',
          verified: true,
          wheelchair: true,
          unconfirmedCourtyardAccess: true,
        })
        const cBackNode = addNode({
          kind: 'courtyard',
          source: 'synthetic',
          lng: proj.outsidePt[0],
          lat: proj.outsidePt[1],
          facultyId: facId,
          buildingId: null,
          floor: null,
          label: primaryCourtyardName,
          areaId: primaryCourtyard?.id ?? null,
          areaName: primaryCourtyardName,
          verified: true,
        })

        // Pasillo recto interior `Entrada ↔ Puerta al patio` dentro del edificio de la entrada.
        if (!explicitFloorKeys.has(floorKey(b.id, GROUND_LEVEL))) {
          addUndirectedEdge(ent.nodeId, bBackNode.id, {
            environment: 'indoor',
            mode: 'walk',
            layerSource: 'synthetic',
            stepFree: true,
            approximate: false,
            verified: true,
            facultyId: facId,
            buildingId: b.id,
            floor: GROUND_LEVEL,
            toFloor: null,
            streetName: null,
            highway: null,
            streetFlags: 0,
            inclinePct: 0,
            areaName: b.short_name || b.name,
            coords: [
              [ent.lng, ent.lat],
              [bBackNode.lng, bBackNode.lat],
            ],
          })
        } else {
          stitchExplicitPortalIfNeeded(b.id, GROUND_LEVEL, bBackNode)
        }

        addUndirectedEdge(bBackNode.id, cBackNode.id, {
          environment: 'transition',
          mode: 'walk',
          layerSource: 'synthetic',
          stepFree: true,
          approximate: false,
          verified: true,
          facultyId: facId,
          buildingId: null,
          floor: null,
          toFloor: null,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: primaryCourtyardName,
          coords: null,
          isEntranceTransition: true,
          isCourtyard: true,
          portalKind: 'courtyard-access',
          unconfirmedCourtyardAccess: true,
        })

        addCampusGroundNode(cBackNode.id)
        rearAnchorPts.push(proj.outsidePt)

        registerPortal({
          nodeId: bBackNode.id,
          buildingId: b.id,
          facultyId: facId,
          floor: GROUND_LEVEL,
          lng: bBackNode.lng,
          lat: bBackNode.lat,
          portalKind: 'courtyard-access',
          label: bBackNode.label ?? b.name,
          pinId: null,
          verified: true,
          wheelchair: true,
          stepFree: true,
          rampPinId: null,
          rampTitle: null,
          rampVerified: false,
          unconfirmedRamp: false,
          unconfirmedCourtyardAccess: true,
          streetConnected: false,
          courtyardAreaIds: primaryCourtyard ? [primaryCourtyard.id] : [],
        })
      }
    }

    // 7C. Edificios interiores SIN entrada a calle (ej. V432-ASTRO, CK, Edificio/Robótica,
    //     C-IEEE, V432-SE): exactamente UNA puerta única hacia el patio/campus. Al ser hojas
    //     con 1 sola salida, ninguna ruta puede usarlos jamás como túnel de paso.
    for (const b of interiorBuildings) {
      if (facBuildings.length < 2 && facCourtyards.length === 0) continue

      // Si el edificio toca directamente un área `courtyard`, priorizar ese contacto.
      let doorChoice: { wallPt: [number, number]; outsidePt: [number, number]; area: Area | null } | null =
        null
      for (const c of facCourtyards) {
        const contact = closestBoundaryContact(b.footprint, c.polygon)
        if (!contact || contact.distanceM > COURTYARD_PORTAL_MATCH_M) continue
        // Asegurar que el ancla exterior quede fuera de todas las huellas de edificios.
        const outPt: [number, number] = contact.courtyardPt
        if (!isOutsideAllBuildings(outPt, facBuildings)) {
          const fallback = pickSingleCampusDoorForBuilding(
            b,
            [safeInteriorPoint(c.polygon)],
            facBuildings,
            facPolygon,
          )
          if (fallback) {
            doorChoice = { ...fallback, area: c }
            break
          }
        } else {
          doorChoice = { wallPt: contact.buildingPt, outsidePt: outPt, area: c }
          break
        }
      }

      if (!doorChoice) {
        const picked = pickSingleCampusDoorForBuilding(b, rearAnchorPts, facBuildings, facPolygon)
        if (picked) doorChoice = { ...picked, area: primaryCourtyard }
      }
      if (!doorChoice) continue

      courtyardConnectedBuildings.add(b.id)
      const doorAreaName = doorChoice.area?.name ?? primaryCourtyardName
      const bDoorNode = addNode({
        kind: 'portal',
        source: 'synthetic',
        lng: doorChoice.wallPt[0],
        lat: doorChoice.wallPt[1],
        facultyId: facId,
        buildingId: b.id,
        floor: GROUND_LEVEL,
        label: `Acceso ${b.short_name || b.name} (${doorAreaName})`,
        areaId: doorChoice.area?.id ?? null,
        areaName: doorAreaName,
        portalKind: 'courtyard-access',
        verified: true,
        wheelchair: true,
        unconfirmedCourtyardAccess: true,
      })
      const cDoorNode = addNode({
        kind: 'courtyard',
        source: 'synthetic',
        lng: doorChoice.outsidePt[0],
        lat: doorChoice.outsidePt[1],
        facultyId: facId,
        buildingId: null,
        floor: null,
        label: doorAreaName,
        areaId: doorChoice.area?.id ?? null,
        areaName: doorAreaName,
        verified: true,
      })

      addUndirectedEdge(bDoorNode.id, cDoorNode.id, {
        environment: 'transition',
        mode: 'walk',
        layerSource: 'synthetic',
        stepFree: true,
        approximate: false,
        verified: true,
        facultyId: facId,
        buildingId: null,
        floor: null,
        toFloor: null,
        streetName: null,
        highway: null,
        streetFlags: 0,
        inclinePct: 0,
        areaName: doorAreaName,
        coords: null,
        isEntranceTransition: true,
        isCourtyard: true,
        portalKind: 'courtyard-access',
        unconfirmedCourtyardAccess: true,
      })

      stitchExplicitPortalIfNeeded(b.id, GROUND_LEVEL, bDoorNode)
      if (doorChoice.area) addToCourtyard(doorChoice.area.id, cDoorNode.id)
      addCampusGroundNode(cDoorNode.id)

      registerPortal({
        nodeId: bDoorNode.id,
        buildingId: b.id,
        facultyId: facId,
        floor: GROUND_LEVEL,
        lng: bDoorNode.lng,
        lat: bDoorNode.lat,
        portalKind: 'courtyard-access',
        label: bDoorNode.label ?? b.name,
        pinId: null,
        verified: true,
        wheelchair: true,
        stepFree: true,
        rampPinId: null,
        rampTitle: null,
        rampVerified: false,
        unconfirmedRamp: false,
        unconfirmedCourtyardAccess: true,
        streetConnected: false,
        courtyardAreaIds: doorChoice.area ? [doorChoice.area.id] : [],
      })
    }

    // 7D. Grafo de visibilidad 2D sobre `campusGroundNodeIds`: une todos los puntos
    //     exteriores del campus cuya línea recta NO cruza ninguna huella de edificio.
    const emptyAllowed = new Set<string>()
    for (let i = 0; i < campusGroundNodeIds.length; i++) {
      const aId = campusGroundNodeIds[i]
      const pa = getNode(aId)
      for (let j = i + 1; j < campusGroundNodeIds.length; j++) {
        const bId = campusGroundNodeIds[j]
        const pb = getNode(bId)
        const d = fastDistM(pa.lat, pa.lng, pb.lat, pb.lng)
        if (d < 0.3 || d > 110) continue
        if (segmentCrossesBuildings([pa.lng, pa.lat], [pb.lng, pb.lat], facBuildings, emptyAllowed))
          continue
        addUndirectedEdge(aId, bId, {
          environment: 'outdoor',
          mode: 'walk',
          layerSource: 'synthetic',
          stepFree: true,
          approximate: false,
          verified: true,
          facultyId: facId,
          buildingId: null,
          floor: null,
          toFloor: null,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: primaryCourtyardName,
          coords: null,
          isCourtyard: true,
        })
      }
    }

    campusGroundNodesByFaculty.set(facId, campusGroundNodeIds)
  }

  for (const b of buildings) {
    const bPortals = portalsByBuilding.get(b.id) ?? []
    const hasRealPortal = bPortals.some(
      (p) => p.portalKind === 'entrance' || p.portalKind === 'ramp',
    )
    const hasStreetPortal = bPortals.some((p) => p.streetConnected)
    const bordersCourtyard = courtyardConnectedBuildings.has(b.id)

    // Edificio interior: 0 entradas a calle + conectado a patio/red interior del campus
    // + otro edificio de la facultad tiene entrada a calle. Permanece SELLADO hacia la calle.
    const isInteriorBuilding =
      !hasStreetPortal &&
      bordersCourtyard &&
      facultiesWithStreetEntrance.has(b.faculty_id)

    if (!hasRealPortal && !isInteriorBuilding && streetGraph) {
      // Edificio aislado con huella trazada pero sin entrada todavía: exactamente 1 portal inferido.
      const centroid = safeInteriorPoint(b.footprint)
      const allowed = new Set<string>([b.id])
      const snap = streetGraph.snapPointToStreets(centroid[0], centroid[1], {
        maxDistM: STREET_SNAP_INFERRED_M + 25,
        maxCandidates: 1,
        acceptCandidate: (cand) => {
          const facadeHit = closestPointOnPolygon(b.footprint, [cand.lng, cand.lat])
          if (!facadeHit || facadeHit.distanceM > STREET_SNAP_INFERRED_M) return false
          return !segmentCrossesBuildings(
            [facadeHit.position[0], facadeHit.position[1]],
            [cand.lng, cand.lat],
            buildings,
            allowed,
          )
        },
      })[0]
      if (snap) {
        const facadeHit = closestPointOnPolygon(b.footprint, [snap.lng, snap.lat])
        if (facadeHit) {
          const inferredNode = addNode({
            kind: 'portal',
            source: 'synthetic',
            lng: facadeHit.position[0],
            lat: facadeHit.position[1],
            facultyId: b.faculty_id,
            buildingId: b.id,
            floor: GROUND_LEVEL,
            label: `Acceso ${b.short_name || b.name}`,
            areaId: null,
            areaName: null,
            portalKind: 'inferred-facade',
            verified: false,
            wheelchair: false,
            unconfirmedRamp: true,
          })
          const connected = connectNodeToStreet(
            inferredNode.id,
            inferredNode.lng,
            inferredNode.lat,
            allowed,
            STREET_SNAP_INFERRED_M,
            {
              stepFree: true,
              verified: false,
              isEntranceTransition: true,
              portalKind: 'inferred-facade',
              unconfirmedRamp: true,
            },
          )
          registerPortal({
            nodeId: inferredNode.id,
            buildingId: b.id,
            facultyId: b.faculty_id,
            floor: GROUND_LEVEL,
            lng: inferredNode.lng,
            lat: inferredNode.lat,
            portalKind: 'inferred-facade',
            label: inferredNode.label ?? b.name,
            pinId: null,
            verified: false,
            wheelchair: false,
            stepFree: true,
            rampPinId: null,
            rampTitle: null,
            rampVerified: false,
            unconfirmedRamp: true,
            unconfirmedCourtyardAccess: false,
            streetConnected: connected,
            courtyardAreaIds: [],
          })
        }
      }
    }
  }

  // ── 8. Núcleos verticales (áreas núcleo + pines `ascensor`/`escalera` + rampas multipiso) ──

  interface VerticalCoreSpec {
    buildingId: string
    facultyId: string | null
    kind: 'elevator' | 'stairs' | 'ramp'
    lng: number
    lat: number
    floors: number[]
    /** Pisos físicamente observados por pines/rango confirmado, para no perder `unconfirmedRange`. */
    observedFloors?: number[]
    label: string
    pinId: string | null
    areaId: string | null
    verified: boolean
    approximate: boolean
    unconfirmedRange: boolean
    connectToCourtyard: boolean
  }

  const coresByBuilding = new Map<string, VerticalCoreSpec[]>()
  const pushCore = (spec: VerticalCoreSpec) => {
    const list = coresByBuilding.get(spec.buildingId)
    if (list) list.push(spec)
    else coresByBuilding.set(spec.buildingId, [spec])
  }

  const declaredLevelsOf = (bldgId: string): number[] => {
    const realFloors = floorsByBuilding.get(bldgId)
    if (realFloors && realFloors.length > 0) return realFloors.map((f) => f.level)
    const pseudo = pseudoBuildings.find((pb) => pb.id === bldgId)
    return pseudo ? pseudo.floors : []
  }

  // 8A. Áreas núcleo (`area.kind === 'elevator' | 'stairs'`)
  const coreAreas = areas.filter((a) => a.kind === 'elevator' || a.kind === 'stairs')
  for (const area of coreAreas) {
    const center = polygonCentroid(area.polygon)
    const resolved = resolveHostBuildingId({
      lng: center[0],
      lat: center[1],
      facultyId: area.faculty_id,
      buildingId: area.building_id,
      floor: null,
      title: area.name,
      areaId: area.id,
      maxDistM: HOST_BUILDING_CORE_M,
      tokenMaxDistM: HOST_BUILDING_TOKEN_M,
    })
    const targets = [resolved.primary, resolved.secondary].filter((x): x is string => x !== null)
    for (const bId of targets) {
      const declared = declaredLevelsOf(bId)
      let covered: number[] = []
      if (area.kind === 'elevator') {
        const cfg = parseElevator(area.custom_kind)
        const rawFloors: number[] = []
        for (let lv = -cfg.floorsBelow; lv <= cfg.floorsAbove; lv++) {
          if (lv !== 0) rawFloors.push(lv)
        }
        covered =
          declared.length > 0
            ? declared.filter((lv) => rawFloors.includes(lv))
            : rawFloors.sort((a, b) => levelIndex(a) - levelIndex(b))
        // Si custom_kind no traía formato `e:...` y el edificio tiene más pisos declarados,
        // esperar a que un pin deduplicado aporte el rango exacto (por defecto pisos sobre suelo).
        if (!area.custom_kind?.startsWith('e:') && declared.length > 0) {
          covered = declared.filter((lv) => lv >= 1)
        }
      } else {
        covered = declared.length > 0 ? [...declared] : [1, 2]
      }
      if (covered.length < 2) continue

      const nearCourtyard =
        area.kind === 'stairs' &&
        !resolved.inside &&
        courtyardAreas.some(
          (c) =>
            c.faculty_id === area.faculty_id &&
            (isPointInPolygon({ lat: center[1], lng: center[0] }, c.polygon) ||
              (closestPointOnPolygon(c.polygon, [center[0], center[1]])?.distanceM ?? Infinity) <=
                EXTERIOR_STAIRS_COURTYARD_M),
        )

      pushCore({
        buildingId: bId,
        facultyId: area.faculty_id,
        kind: area.kind === 'elevator' ? 'elevator' : 'stairs',
        lng: center[0],
        lat: center[1],
        floors: covered.sort((a, b) => levelIndex(a) - levelIndex(b)),
        label: area.name || (area.kind === 'elevator' ? 'Ascensor' : 'Escalera'),
        pinId: null,
        areaId: area.id,
        verified: true,
        approximate: false,
        unconfirmedRange: area.kind === 'elevator' && !area.custom_kind?.startsWith('e:'),
        connectToCourtyard: nearCourtyard,
      })
    }
  }

  // 8B. Pines verticales (`ascensor`, `escalera`) + rampas multipiso, deduplicando contra áreas (<= 8 m)
  // y agrupando pines solitarios apilados (<= 6 m)
  const allVerticalPins = [...verticalPins, ...verticalRampPins]
  for (const pin of allVerticalPins) {
    const hostInfo = pinHostMap.get(pin.id)
    if (!hostInfo || !hostInfo.primary) continue
    const kind: 'elevator' | 'stairs' | 'ramp' =
      pin.category_id === 'ascensor'
        ? 'elevator'
        : pin.category_id === 'rampa'
          ? 'ramp'
          : 'stairs'

    const targetBldgs = [hostInfo.primary, hostInfo.secondary].filter((x): x is string => x !== null)
    for (const bId of targetBldgs) {
      const declared = declaredLevelsOf(bId)
      const norm = normalizeFloorRange(pin.floor, pin.floor_to)
      let pinFloors: number[] = []
      let unconfirmedRange = false

      if (norm.floor !== null && norm.floorTo !== null) {
        // Nivel 1: rango explícito `floor..floor_to`
        const expanded = expandFloorRange(norm.floor, norm.floorTo)
        pinFloors =
          declared.length > 0 ? expanded.filter((lv) => declared.includes(lv)) : expanded
        // Nunca inventar pisos superiores sobre un edificio vecino declarado de 1 planta
        // (solo expandir si no tiene pisos declarados o el pin apunta explícitamente a él).
        if (pinFloors.length < 2 && (declared.length === 0 || pin.building_id === bId)) {
          pinFloors = expanded
        }
      } else if (norm.floor !== null) {
        // Verificar si se agrupa con otro pin solitario apilado (<= 6 m) o se infiere conservadoramente
        const existingCores = coresByBuilding.get(bId) ?? []
        const stacked = existingCores.find(
          (c) =>
            c.kind === kind &&
            c.areaId === null &&
            fastDistM(pin.lat, pin.lng, c.lat, c.lng) <= CORE_STACK_MERGE_M,
        )
        if (stacked) {
          const allLevels = new Set([...stacked.floors, norm.floor])
          const sorted = [...allLevels].sort((a, b) => levelIndex(a) - levelIndex(b))
          const lo = sorted[0]
          const hi = sorted[sorted.length - 1]
          stacked.floors =
            declared.length > 0
              ? declared.filter(
                  (lv) => levelIndex(lv) >= levelIndex(lo) && levelIndex(lv) <= levelIndex(hi),
                )
              : sorted
          const observedSet = new Set([...(stacked.observedFloors ?? []), norm.floor])
          const observedSorted = [...observedSet].sort((a, b) => levelIndex(a) - levelIndex(b))
          stacked.observedFloors = observedSorted
          stacked.verified = stacked.verified || pin.is_permanent
          // Solo confirmar el rango si los pines observados cubren ambos extremos
          // del rango resultante; si el extremo fue inferido, conservar `unconfirmedRange`.
          if (stacked.unconfirmedRange) {
            const coversBothEnds =
              observedSorted.length >= 2 &&
              stacked.floors.length >= 2 &&
              observedSorted[0] === stacked.floors[0] &&
              observedSorted[observedSorted.length - 1] === stacked.floors[stacked.floors.length - 1]
            if (coversBothEnds) stacked.unconfirmedRange = false
          }
          continue
        }

        if (kind === 'stairs' || kind === 'ramp') {
          pinFloors =
            declared.length >= 2
              ? [...declared]
              : norm.floor === GROUND_LEVEL
                ? [1, 2]
                : expandFloorRange(norm.floor, GROUND_LEVEL)
          unconfirmedRange = true
        } else {
          // Regla conservadora de accesibilidad para ascensor sin `floor_to`:
          // nunca inventar cobertura hacia subterráneos más profundos que `pin.floor`.
          const maxAbove = declared.length > 0 ? Math.max(...declared, GROUND_LEVEL) : GROUND_LEVEL
          const minAllowed = norm.floor < 0 ? norm.floor : GROUND_LEVEL
          pinFloors =
            declared.length > 0
              ? declared.filter((lv) => lv >= minAllowed && lv <= maxAbove)
              : expandFloorRange(minAllowed, maxAbove)
          unconfirmedRange = true
        }
      } else {
        // `floor === null` en pin vertical
        pinFloors =
          kind === 'elevator'
            ? declared.filter((lv) => lv >= GROUND_LEVEL)
            : declared.length >= 2
              ? [...declared]
              : [1, 2]
        unconfirmedRange = true
      }

      if (pinFloors.length < 2) continue

      const nearCourtyard =
        kind === 'stairs' &&
        !hostInfo.inside &&
        courtyardAreas.some(
          (c) =>
            (!pin.faculty_id || c.faculty_id === pin.faculty_id) &&
            (isPointInPolygon({ lat: pin.lat, lng: pin.lng }, c.polygon) ||
              (closestPointOnPolygon(c.polygon, [pin.lng, pin.lat])?.distanceM ?? Infinity) <=
                EXTERIOR_STAIRS_COURTYARD_M),
        )

      // Deduplicación `area` núcleo ↔ pin vertical (<= 8 m en mismo edificio)
      const existingCores = coresByBuilding.get(bId) ?? []
      let matchedCore: VerticalCoreSpec | null = null
      let bestDist = CORE_PIN_AREA_DEDUP_M
      for (const core of existingCores) {
        if (core.kind !== kind) continue
        const area = core.areaId ? areaById.get(core.areaId) : undefined
        const d = area
          ? isPointInPolygon({ lat: pin.lat, lng: pin.lng }, area.polygon)
            ? 0
            : (closestPointOnPolygon(area.polygon, [pin.lng, pin.lat])?.distanceM ?? Infinity)
          : fastDistM(pin.lat, pin.lng, core.lat, core.lng)
        if (d <= bestDist) {
          bestDist = d
          matchedCore = core
        }
      }

      if (matchedCore) {
        // Conservar el rango explícito `floor..floor_to` del pin y su título,
        // sin degradar la verificación de un área núcleo ya trazada por admin.
        matchedCore.pinId = pin.id
        matchedCore.label = pin.title
        matchedCore.verified = matchedCore.verified || pin.is_permanent
        if (norm.floor !== null && norm.floorTo !== null) {
          matchedCore.floors = pinFloors
          matchedCore.observedFloors = pinFloors
          matchedCore.unconfirmedRange = false
        }
        if (nearCourtyard) matchedCore.connectToCourtyard = true
      } else {
        pushCore({
          buildingId: bId,
          facultyId: pin.faculty_id,
          kind,
          lng: pin.lng,
          lat: pin.lat,
          floors: pinFloors.sort((a, b) => levelIndex(a) - levelIndex(b)),
          observedFloors:
            norm.floor !== null && norm.floorTo !== null
              ? pinFloors
              : norm.floor !== null
                ? [norm.floor]
                : [],
          label: pin.title,
          pinId: pin.id,
          areaId: pin.area_id,
          verified: pin.is_permanent,
          approximate: false,
          unconfirmedRange,
          connectToCourtyard: nearCourtyard,
        })
      }
    }
  }

  // 8C. Asimetría honesta (#44 regla 4): edificios multipiso con 0 conectores verticales
  // mapeados sintetizan escalera interior aproximada (`stepFree: false`) SOLO para `fastest`.
  // Jamás se inventa un ascensor para `accessible`.
  for (const b of buildings) {
    const declared = declaredLevelsOf(b.id)
    if (declared.length < 2) continue
    const explicitCovered = declared.every((lv) => explicitFloorKeys.has(floorKey(b.id, lv)))
    if (explicitCovered) continue

    const existing = coresByBuilding.get(b.id) ?? []
    const floorsReachedByStairsOrElev = new Set<number>()
    for (const c of existing) {
      for (const lv of c.floors) floorsReachedByStairsOrElev.add(lv)
    }
    const missingAnyFloor = declared.some((lv) => !floorsReachedByStairsOrElev.has(lv))
    if (existing.length === 0 || missingAnyFloor) {
      const center = safeInteriorPoint(b.footprint)
      pushCore({
        buildingId: b.id,
        facultyId: b.faculty_id,
        kind: 'stairs',
        lng: center[0],
        lat: center[1],
        floors: [...declared].sort((a, b) => levelIndex(a) - levelIndex(b)),
        label: `Escalera interior (${b.short_name || b.name})`,
        pinId: null,
        areaId: null,
        verified: true,
        approximate: true,
        unconfirmedRange: false,
        connectToCourtyard: false,
      })
    }
  }

  // 8D. Materializar nodos y aristas verticales de cada núcleo (estrictamente dentro de su buildingId)
  for (const [bId, cores] of coresByBuilding) {
    const bldg = buildingById.get(bId)
    for (const core of cores) {
      const sortedFloors = [...new Set(core.floors)].sort((a, b) => levelIndex(a) - levelIndex(b))
      if (sortedFloors.length < 2) continue

      const stopNodeIds: { floor: number; nodeId: number }[] = []

      for (const lv of sortedFloors) {
        // ¿Existe ya un nodo explícito de shaft del mismo tipo a <= 6 m en (bId, lv)?
        let reusedExplicitId = -1
        if (explicitFloorKeys.has(floorKey(bId, lv))) {
          let bestD = CORE_EXPLICIT_DEDUP_M
          for (const nid of nodesByBuildingFloor.get(floorKey(bId, lv)) ?? []) {
            const n = overlayNodes[nid - streetNodeCount]
            if (n.source !== 'explicit') continue
            if (
              (core.kind === 'elevator' && n.explicitKind === 'elevator') ||
              (core.kind === 'stairs' && n.explicitKind === 'stairs')
            ) {
              const d = fastDistM(core.lat, core.lng, n.lat, n.lng)
              if (d <= bestD) {
                bestD = d
                reusedExplicitId = nid
              }
            }
          }
        }

        if (reusedExplicitId >= 0) {
          stopNodeIds.push({ floor: lv, nodeId: reusedExplicitId })
          if (core.pinId && !nodeByPinId.has(core.pinId)) {
            nodeByPinId.set(core.pinId, reusedExplicitId)
          }
          continue
        }

        const stopNode = addNode({
          kind: 'vertical',
          source: 'synthetic',
          lng: core.lng,
          lat: core.lat,
          facultyId: core.facultyId,
          buildingId: bId,
          floor: lv,
          label: core.label,
          areaId: core.areaId,
          areaName: core.label,
          pinId: core.pinId,
          verified: core.verified,
          coreKind: core.kind,
          unconfirmedElevatorRange: core.kind === 'elevator' ? core.unconfirmedRange : undefined,
        })
        stopNodeIds.push({ floor: lv, nodeId: stopNode.id })
        if (core.pinId) {
          const existingId = nodeByPinId.get(core.pinId)
          const existingNode =
            existingId !== undefined ? overlayNodes[existingId - streetNodeCount] : undefined
          if (
            existingId === undefined ||
            (lv === GROUND_LEVEL && existingNode?.floor !== GROUND_LEVEL)
          ) {
            nodeByPinId.set(core.pinId, stopNode.id)
          }
        }

        // Si el núcleo quedó levemente fuera de la huella del edificio (ej. `Ascensor E441`),
        // creamos un descansillo sobre el borde de la huella para que la circulación interior
        // conecte limpio sin cortar por fuera del edificio.
        let floorAnchorId = stopNode.id
        let floorAnchorLng = core.lng
        let floorAnchorLat = core.lat
        if (bldg && !isPointInPolygon({ lat: core.lat, lng: core.lng }, bldg.footprint)) {
          const hit = closestPointOnPolygon(bldg.footprint, [core.lng, core.lat])
          if (hit && hit.distanceM > 0.5) {
            const landing = addNode({
              kind: 'waypoint',
              source: 'synthetic',
              lng: hit.position[0],
              lat: hit.position[1],
              facultyId: bldg.faculty_id,
              buildingId: bId,
              floor: lv,
              label: core.label,
              areaId: null,
              areaName: null,
              verified: core.verified,
            })
            addUndirectedEdge(stopNode.id, landing.id, {
              environment: 'indoor',
              mode: 'walk',
              layerSource: 'synthetic',
              stepFree: true,
              approximate: core.approximate,
              verified: core.verified,
              facultyId: bldg.faculty_id,
              buildingId: bId,
              floor: lv,
              toFloor: null,
              streetName: null,
              highway: null,
              streetFlags: 0,
              inclinePct: 0,
              areaName: bldg.short_name || bldg.name,
              coords: null,
            })
            floorAnchorId = landing.id
            floorAnchorLng = landing.lng
            floorAnchorLat = landing.lat
          }
        }

        // En edificios mixtos (Capa 2 en este piso y Capa 3 en otros pisos), Step 9
        // omite los pisos explícitos: coser el núcleo sintético al nodo explícito
        // caminable más cercano de `(bId, lv)` para que los pisos sintéticos sean alcanzables.
        if (explicitFloorKeys.has(floorKey(bId, lv))) {
          let bestWalkExp = -1
          let bestWalkDist = Infinity
          let bestAnyExp = -1
          let bestAnyDist = Infinity
          for (const nid of nodesByBuildingFloor.get(floorKey(bId, lv)) ?? []) {
            const n = overlayNodes[nid - streetNodeCount]
            if (n.source !== 'explicit') continue
            const d = fastDistM(floorAnchorLat, floorAnchorLng, n.lat, n.lng)
            if (d < bestAnyDist) {
              bestAnyDist = d
              bestAnyExp = nid
            }
            if (
              (n.explicitKind === 'walk' ||
                n.explicitKind === 'door' ||
                n.explicitKind === 'entrance') &&
              d < bestWalkDist
            ) {
              bestWalkDist = d
              bestWalkExp = nid
            }
          }
          const targetExp = bestWalkExp >= 0 ? bestWalkExp : bestAnyExp
          if (targetExp >= 0) {
            addUndirectedEdge(floorAnchorId, targetExp, {
              environment: 'indoor',
              mode: 'walk',
              layerSource: 'connector',
              stepFree: true,
              approximate: core.approximate,
              verified: core.verified,
              facultyId: core.facultyId,
              buildingId: bId,
              floor: lv,
              toFloor: null,
              streetName: null,
              highway: null,
              streetFlags: 0,
              inclinePct: 0,
              areaName: null,
              coords: null,
            })
          }
        }

        // Escaleras exteriores en P1 también se conectan al Patio y al grafo peatonal
        // exterior de la facultad (esquivando huellas) para que salir desde la escalera
        // hacia el patio rodee edificios contiguos en lugar de atravesarlos.
        if (core.connectToCourtyard && lv === GROUND_LEVEL) {
          for (const c of courtyardAreas) {
            if (core.facultyId && c.faculty_id !== core.facultyId) continue
            const inside = isPointInPolygon({ lat: core.lat, lng: core.lng }, c.polygon)
            const hit = inside ? null : closestPointOnPolygon(c.polygon, [core.lng, core.lat])
            if (inside || (hit && hit.distanceM <= EXTERIOR_STAIRS_COURTYARD_M)) {
              addToCourtyard(c.id, stopNode.id)
            }
          }
        }
        if (
          core.kind === 'stairs' &&
          lv === GROUND_LEVEL &&
          core.facultyId &&
          bldg &&
          !isPointInPolygon({ lat: core.lat, lng: core.lng }, bldg.footprint)
        ) {
          const facBuildings = buildingsByFaculty.get(core.facultyId) ?? []
          const groundIds = campusGroundNodesByFaculty.get(core.facultyId)
          if (groundIds && groundIds.length > 0 && isOutsideAllBuildings([core.lng, core.lat], facBuildings)) {
            const facCourtyardName =
              courtyardAreas.find((c) => c.faculty_id === core.facultyId)?.name ?? 'Patio interior'
            const emptyAllowed = new Set<string>()
            for (const gId of groundIds) {
              if (gId === stopNode.id) continue
              const gp = getNode(gId)
              const d = fastDistM(core.lat, core.lng, gp.lat, gp.lng)
              if (d < 0.3 || d > 110) continue
              if (
                segmentCrossesBuildings(
                  [core.lng, core.lat],
                  [gp.lng, gp.lat],
                  facBuildings,
                  emptyAllowed,
                )
              ) {
                continue
              }
              addUndirectedEdge(stopNode.id, gId, {
                environment: 'outdoor',
                mode: 'walk',
                layerSource: 'synthetic',
                stepFree: true,
                approximate: false,
                verified: core.verified,
                facultyId: core.facultyId,
                buildingId: null,
                floor: null,
                toFloor: null,
                streetName: null,
                highway: null,
                streetFlags: 0,
                inclinePct: 0,
                areaName: facCourtyardName,
                coords: null,
                isCourtyard: true,
              })
            }
            if (!groundIds.includes(stopNode.id)) groundIds.push(stopNode.id)
          }
        }
      }

      // Enlazar paradas consecutivas estrictamente dentro de `bId`.
      for (let i = 0; i < stopNodeIds.length - 1; i++) {
        const a = stopNodeIds[i]
        const b = stopNodeIds[i + 1]
        // Si ambos ya pertenecen a Capa 2 explícita y ya existe arista vertical, no duplicar.
        const aNode = overlayNodes[a.nodeId - streetNodeCount]
        const bNode = overlayNodes[b.nodeId - streetNodeCount]
        if (
          aNode.source === 'explicit' &&
          bNode.source === 'explicit' &&
          (extraAdj[a.nodeId] ?? []).some((e) => e.to === b.nodeId)
        ) {
          continue
        }
        const isStepFree = core.kind === 'elevator' || core.kind === 'ramp'
        addUndirectedEdge(a.nodeId, b.nodeId, {
          environment: 'indoor',
          mode: core.kind,
          layerSource: 'synthetic',
          stepFree: isStepFree,
          approximate: core.approximate,
          verified: core.verified,
          facultyId: core.facultyId,
          buildingId: bId,
          floor: a.floor,
          toFloor: b.floor,
          distanceM: 0,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: core.label,
          coords: [
            [core.lng, core.lat],
            [core.lng, core.lat],
          ],
          coreTitle: core.label,
          corePinId: core.pinId,
          unconfirmedElevatorRange: core.kind === 'elevator' ? core.unconfirmedRange : undefined,
        })
      }
    }
  }

  // ── 8E. Pasos interiores compartidos en plantas altas / subterráneos entre edificios adyacentes ──
  // En facultades compuestas por cuerpos contiguos (p. ej. E441 ↔ CK ↔ Edificio ↔ V432-SE ↔ V432
  // en FIC), los pisos superiores y subterráneos compartidos conectan por pasillo interior a través
  // de la pared común: así un cuerpo sin ascensor propio (como Casino FIC en CK P2) hereda acceso
  // libre de escaleras desde el ascensor del edificio adyacente (Ascensor E441 en P2).
  // No se aplica a Piso 1 para no abrir túneles de paso indebidos en planta baja (p. ej. V432-ASTRO).
  const buildingsByFacForWall = new Map<string, Building[]>()
  for (const b of buildings) {
    const arr = buildingsByFacForWall.get(b.faculty_id)
    if (arr) arr.push(b)
    else buildingsByFacForWall.set(b.faculty_id, [b])
  }
  for (const [facId, facBldgs] of buildingsByFacForWall) {
    if (facBldgs.length < 2) continue
    for (let i = 0; i < facBldgs.length; i++) {
      for (let j = i + 1; j < facBldgs.length; j++) {
        const bA = facBldgs[i]
        const bB = facBldgs[j]
        const fA = declaredLevelsOf(bA.id)
        const fBSet = new Set(declaredLevelsOf(bB.id))
        const commonNonGround = fA.filter(
          (lv) =>
            lv !== GROUND_LEVEL &&
            fBSet.has(lv) &&
            !explicitFloorKeys.has(floorKey(bA.id, lv)) &&
            !explicitFloorKeys.has(floorKey(bB.id, lv)),
        )
        if (commonNonGround.length === 0) continue

        const passage = sharedWallPassage(bA.footprint, bB.footprint)
        if (!passage) continue

        for (const lv of commonNonGround) {
          const nA = addNode({
            kind: 'waypoint',
            source: 'synthetic',
            lng: passage.inA[0],
            lat: passage.inA[1],
            facultyId: facId,
            buildingId: bA.id,
            floor: lv,
            label: `Paso ${bA.short_name || bA.name} – ${bB.short_name || bB.name}`,
            areaId: null,
            areaName: bA.short_name || bA.name,
            verified: true,
          })
          const nB = addNode({
            kind: 'waypoint',
            source: 'synthetic',
            lng: passage.inB[0],
            lat: passage.inB[1],
            facultyId: facId,
            buildingId: bB.id,
            floor: lv,
            label: `Paso ${bB.short_name || bB.name} – ${bA.short_name || bA.name}`,
            areaId: null,
            areaName: bB.short_name || bB.name,
            verified: true,
          })
          addUndirectedEdge(nA.id, nB.id, {
            environment: 'indoor',
            mode: 'walk',
            layerSource: 'synthetic',
            stepFree: true,
            approximate: false,
            verified: true,
            facultyId: facId,
            buildingId: bB.id,
            floor: lv,
            toFloor: null,
            streetName: null,
            highway: null,
            streetFlags: 0,
            inclinePct: 0,
            areaName: bB.short_name || bB.name,
            coords: [passage.inA, passage.inB],
          })
        }
      }
    }
  }

  // ── 9. Circulación horizontal sintética por cada `(buildingId, floor)` no explícito ──

  const connectFloorSynthetic = (bldg: Building | null, bId: string, floor: number) => {
    const key = floorKey(bId, floor)
    if (explicitFloorKeys.has(key)) return

    const floorNodeIds = [...(nodesByBuildingFloor.get(key) ?? [])]
    if (floorNodeIds.length === 0) return
    const reflexPts = bldg ? inwardReflexWaypoints(bldg.footprint) : []
    if (floorNodeIds.length < 2 && reflexPts.length === 0) return

    // ¿Hay áreas `corridor` o `hall` trazadas en este `(bId, floor)`?
    const circAreas = bldg
      ? areas.filter(
          (a) =>
            a.building_id === bId &&
            a.floor === floor &&
            (a.kind === 'corridor' || a.kind === 'hall'),
        )
      : []

    if (circAreas.length > 0 && bldg) {
      const spineNodesByArea: { area: Area; nodeIds: number[] }[] = []
      for (const area of circAreas) {
        const center = safeInteriorPoint(area.polygon)
        const cNode = addNode({
          kind: 'corridor',
          source: 'synthetic',
          lng: center[0],
          lat: center[1],
          facultyId: bldg.faculty_id,
          buildingId: bId,
          floor,
          label: area.name,
          areaId: area.id,
          areaName: area.name,
          verified: true,
        })
        const ids = [cNode.id]
        // Extraer extremos del eje principal para pasillos largos
        const ring = openRing(area.polygon.coordinates[0] ?? [])
        if (ring.length >= 4) {
          const plane = makeLocalPlaneAt(center[1], center[0])
          const rect = rectFromRing(ring.map(([lo, la]) => plane.toLocal(lo, la)))
          if (rect && rect.halfLength > 3) {
            const inset = Math.min(1.5, rect.halfLength * 0.25)
            const span = Math.max(0.5, rect.halfLength - inset)
            const endA = plane.toLngLat({
              x: rect.center.x - rect.u.x * span,
              y: rect.center.y - rect.u.y * span,
            })
            const endB = plane.toLngLat({
              x: rect.center.x + rect.u.x * span,
              y: rect.center.y + rect.u.y * span,
            })
            for (const endPt of [endA, endB]) {
              if (!isPointInPolygon({ lat: endPt[1], lng: endPt[0] }, area.polygon)) continue
              const eNode = addNode({
                kind: 'corridor',
                source: 'synthetic',
                lng: endPt[0],
                lat: endPt[1],
                facultyId: bldg.faculty_id,
                buildingId: bId,
                floor,
                label: area.name,
                areaId: area.id,
                areaName: area.name,
                verified: true,
              })
              addUndirectedEdge(cNode.id, eNode.id, {
                environment: 'indoor',
                mode: 'walk',
                layerSource: 'synthetic',
                stepFree: true,
                approximate: false,
                verified: true,
                facultyId: bldg.faculty_id,
                buildingId: bId,
                floor,
                toFloor: null,
                streetName: null,
                highway: null,
                streetFlags: 0,
                inclinePct: 0,
                areaName: area.name,
                coords: null,
              })
              ids.push(eNode.id)
            }
          }
        }
        spineNodesByArea.push({ area, nodeIds: ids })
      }

      // Unir pasillos/halls adyacentes (<= 1.5 m entre bordes)
      for (let i = 0; i < spineNodesByArea.length; i++) {
        for (let j = i + 1; j < spineNodesByArea.length; j++) {
          const contact = closestBoundaryContact(
            spineNodesByArea[i].area.polygon,
            spineNodesByArea[j].area.polygon,
          )
          if (!contact || contact.distanceM > 1.5) continue
          const aId = closestNodeInList(
            spineNodesByArea[i].nodeIds,
            contact.buildingPt[0],
            contact.buildingPt[1],
            getNode,
          )
          const bIdNode = closestNodeInList(
            spineNodesByArea[j].nodeIds,
            contact.courtyardPt[0],
            contact.courtyardPt[1],
            getNode,
          )
          if (aId >= 0 && bIdNode >= 0) {
            addUndirectedEdge(aId, bIdNode, {
              environment: 'indoor',
              mode: 'walk',
              layerSource: 'synthetic',
              stepFree: true,
              approximate: false,
              verified: true,
              facultyId: bldg.faculty_id,
              buildingId: bId,
              floor,
              toFloor: null,
              streetName: null,
              highway: null,
              streetFlags: 0,
              inclinePct: 0,
              areaName: spineNodesByArea[i].area.name,
              coords: null,
            })
          }
        }
      }

      // Conectar cada nodo del piso (portales, núcleos) al nodo de espina más cercano
      const allSpine = spineNodesByArea.flatMap((x) => x.nodeIds)
      for (const nid of floorNodeIds) {
        const n = overlayNodes[nid - streetNodeCount]
        if (n.kind === 'corridor') continue
        const target = closestNodeInList(allSpine, n.lng, n.lat, getNode)
        if (target >= 0 && target !== nid) {
          addUndirectedEdge(nid, target, {
            environment: 'indoor',
            mode: 'walk',
            layerSource: 'synthetic',
            stepFree: true,
            approximate: false,
            verified: true,
            facultyId: bldg.faculty_id,
            buildingId: bId,
            floor,
            toFloor: null,
            streetName: null,
            highway: null,
            streetFlags: 0,
            inclinePct: 0,
            areaName: overlayNodes[target - streetNodeCount].areaName,
            coords: null,
          })
        }
      }
      return
    }

    // Sin pasillos/halls dibujados: visibilidad intra-huella con punto interior + esquinas cóncavas
    // para que edificios en L/U (Biblioteca Nicanor Parra, E441) nunca recorten por fuera de su borde.
    const waypoints: number[] = []
    if (bldg) {
      const center = safeInteriorPoint(bldg.footprint)
      const interiorPts: [number, number][] = [center, ...inwardReflexWaypoints(bldg.footprint)]
      for (const pt of interiorPts) {
        const wNode = addNode({
          kind: 'waypoint',
          source: 'synthetic',
          lng: pt[0],
          lat: pt[1],
          facultyId: bldg.faculty_id,
          buildingId: bId,
          floor,
          label: bldg.short_name || bldg.name,
          areaId: null,
          areaName: bldg.short_name || bldg.name,
          verified: true,
        })
        waypoints.push(wNode.id)
      }
    }

    const pool = [...floorNodeIds, ...waypoints]
    for (let i = 0; i < pool.length; i++) {
      const aId = pool[i]
      const na = overlayNodes[aId - streetNodeCount]
      for (let j = i + 1; j < pool.length; j++) {
        const bIdNode = pool[j]
        const nb = overlayNodes[bIdNode - streetNodeCount]
        if (
          bldg &&
          !segmentInsidePolygon([na.lng, na.lat], [nb.lng, nb.lat], bldg.footprint)
        ) {
          continue
        }
        if (
          !bldg &&
          streetGraph &&
          streetGraph.segmentCrossesVehicularStreet([na.lng, na.lat], [nb.lng, nb.lat])
        ) {
          continue
        }
        addUndirectedEdge(aId, bIdNode, {
          environment: 'indoor',
          mode: 'walk',
          layerSource: 'synthetic',
          stepFree: true,
          approximate: false,
          verified: true,
          facultyId: na.facultyId ?? nb.facultyId,
          buildingId: bId,
          floor,
          toFloor: null,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: bldg ? bldg.short_name || bldg.name : null,
          coords: null,
        })
      }
    }

    // Garantizar conectividad si algún nodo quedó aislado (ej. pin justo en el borde de un muro)
    // conectándolo al waypoint interior más cercano de la huella.
    if (bldg && waypoints.length > 0) {
      for (const nid of floorNodeIds) {
        if ((extraAdj[nid] ?? []).some((e) => e.buildingId === bId && e.floor === floor && e.mode === 'walk')) {
          continue
        }
        const n = overlayNodes[nid - streetNodeCount]
        const nearestWp = closestNodeInList(waypoints, n.lng, n.lat, getNode)
        const targetWp = nearestWp >= 0 ? nearestWp : waypoints[0]
        addUndirectedEdge(nid, targetWp, {
          environment: 'indoor',
          mode: 'walk',
          layerSource: 'synthetic',
          stepFree: true,
          approximate: false,
          verified: true,
          facultyId: bldg.faculty_id,
          buildingId: bId,
          floor,
          toFloor: null,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: bldg.short_name || bldg.name,
          coords: null,
        })
      }
    }
  }

  for (const [key] of nodesByBuildingFloor) {
    const sep = key.lastIndexOf('::')
    const bId = key.slice(0, sep)
    const lv = Number(key.slice(sep + 2))
    connectFloorSynthetic(buildingById.get(bId) ?? null, bId, lv)
  }

  // ── 10. Visibilidad intra-patio (`courtyard` / `green`, esquivando edificios) ──

  for (const c of courtyardAreas) {
    const cNodes = [...(nodesByCourtyardArea.get(c.id) ?? [])]
    if (cNodes.length < 2) continue

    // Inyectar centroide y esquinas desplazadas hacia afuera de edificios interiores
    // para que las rutas rodeen edificios dentro del patio (ej. `CK`) sin cruzar muros.
    const waypoints: number[] = []
    const centroid = polygonCentroid(c.polygon)
    const blockedSet = new Set<string>()
    const insideAnyBuilding = (lng: number, lat: number) =>
      buildings.some((b) => isPointInPolygon({ lat, lng }, b.footprint))

    if (
      isPointInPolygon({ lat: centroid[1], lng: centroid[0] }, c.polygon) &&
      !insideAnyBuilding(centroid[0], centroid[1])
    ) {
      const wn = addNode({
        kind: 'courtyard',
        source: 'synthetic',
        lng: centroid[0],
        lat: centroid[1],
        facultyId: c.faculty_id,
        buildingId: null,
        floor: null,
        label: c.name,
        areaId: c.id,
        areaName: c.name,
        verified: true,
      })
      waypoints.push(wn.id)
      addToCourtyard(c.id, wn.id)
    }

    for (const b of buildings) {
      if (b.faculty_id !== c.faculty_id) continue
      const contact = closestBoundaryContact(b.footprint, c.polygon)
      if (!contact || contact.distanceM > COURTYARD_PORTAL_MATCH_M) continue
      const bCenter = polygonCentroid(b.footprint)
      for (const v of openRing(b.footprint.coordinates[0] ?? [])) {
        // Desplazar 1.6 m hacia afuera del centroide del edificio
        const d = metersBetween([bCenter[0], bCenter[1]], [v[0], v[1]])
        if (d < 1e-6) continue
        const factor = (d + 1.6) / d
        const outPt: [number, number] = [
          bCenter[0] + (v[0] - bCenter[0]) * factor,
          bCenter[1] + (v[1] - bCenter[1]) * factor,
        ]
        if (
          isPointInPolygon({ lat: outPt[1], lng: outPt[0] }, c.polygon) &&
          !insideAnyBuilding(outPt[0], outPt[1])
        ) {
          const wn = addNode({
            kind: 'courtyard',
            source: 'synthetic',
            lng: outPt[0],
            lat: outPt[1],
            facultyId: c.faculty_id,
            buildingId: null,
            floor: null,
            label: c.name,
            areaId: c.id,
            areaName: c.name,
            verified: true,
          })
          waypoints.push(wn.id)
          addToCourtyard(c.id, wn.id)
        }
      }
    }

    const pool = [...cNodes, ...waypoints]
    for (let i = 0; i < pool.length; i++) {
      const aId = pool[i]
      const pa = getNode(aId)
      for (let j = i + 1; j < pool.length; j++) {
        const bIdNode = pool[j]
        const pb = getNode(bIdNode)
        if (segmentCrossesBuildings([pa.lng, pa.lat], [pb.lng, pb.lat], buildings, blockedSet)) {
          continue
        }
        const aNode = overlayNodes[aId - streetNodeCount]
        const bNode = overlayNodes[bIdNode - streetNodeCount]
        const aPortal = portalByNodeId.get(aId)
        const bPortal = portalByNodeId.get(bIdNode)
        const entrancePortal =
          aPortal?.portalKind === 'entrance'
            ? aPortal
            : bPortal?.portalKind === 'entrance'
              ? bPortal
              : undefined
        const isPortalCross =
          aNode.portalKind === 'courtyard-access' ||
          bNode.portalKind === 'courtyard-access' ||
          entrancePortal !== undefined
        const stepFree =
          (aPortal?.portalKind === 'entrance' ? aPortal.stepFree : true) &&
          (bPortal?.portalKind === 'entrance' ? bPortal.stepFree : true)
        const unconfirmedRamp =
          (aPortal?.portalKind === 'entrance' && aPortal.unconfirmedRamp) ||
          (bPortal?.portalKind === 'entrance' && bPortal.unconfirmedRamp)
        addUndirectedEdge(aId, bIdNode, {
          environment: isPortalCross ? 'transition' : 'outdoor',
          mode: 'walk',
          layerSource: 'synthetic',
          stepFree,
          approximate: false,
          verified: true,
          facultyId: c.faculty_id,
          buildingId: null,
          floor: null,
          toFloor: null,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: c.name,
          coords: null,
          isCourtyard: true,
          isEntranceTransition: isPortalCross,
          portalKind: entrancePortal
            ? 'entrance'
            : isPortalCross
              ? 'courtyard-access'
              : undefined,
          rampTitle: entrancePortal?.rampTitle ?? null,
          rampPinId: entrancePortal?.rampPinId ?? null,
          rampVerified: entrancePortal?.rampVerified,
          unconfirmedRamp: unconfirmedRamp || undefined,
          unconfirmedCourtyardAccess:
            aNode.unconfirmedCourtyardAccess || bNode.unconfirmedCourtyardAccess,
        })
      }
    }
  }

  // En facultades con Capa 2 `outdoor` (como `out:patio` en demo V432) y un pseudo-edificio
  // sintético cercano sin área `Patio` dibujada, conectar por patio virtual sin cruzar calles.
  for (const row of validNavNodes) {
    if (!survivingExplicitNodeIds.has(row.id) || row.kind !== 'outdoor') continue
    const outUid = nodeByExplicitId.get(row.id)!
    for (const pb of pseudoBuildings) {
      if (pb.facultyId !== row.faculty_id) continue
      const p1Nodes = nodesByBuildingFloor.get(floorKey(pb.id, GROUND_LEVEL)) ?? []
      let bestId = -1
      let bestD = 45
      for (const nid of p1Nodes) {
        const pn = overlayNodes[nid - streetNodeCount]
        const d = fastDistM(row.lat, row.lng, pn.lat, pn.lng)
        if (d > bestD) continue
        if (
          streetGraph &&
          streetGraph.segmentCrossesVehicularStreet([row.lng, row.lat], [pn.lng, pn.lat])
        ) {
          continue
        }
        if (segmentCrossesBuildings([row.lng, row.lat], [pn.lng, pn.lat], buildings, new Set())) {
          continue
        }
        bestD = d
        bestId = nid
      }
      if (bestId >= 0) {
        addUndirectedEdge(outUid, bestId, {
          environment: 'outdoor',
          mode: 'walk',
          layerSource: 'connector',
          stepFree: true,
          approximate: false,
          verified: true,
          facultyId: row.faculty_id,
          buildingId: null,
          floor: null,
          toFloor: null,
          streetName: null,
          highway: null,
          streetFlags: 0,
          inclinePct: 0,
          areaName: row.landmark ?? 'Patio',
          coords: null,
          isCourtyard: true,
        })
      }
    }
  }

  // ── 11. Materializar particiones virtuales de aristas OSM en Capa B (sin mutar Capa 1) ──

  if (streetGraph) {
    for (const [edgeId, splits] of splitsByStreetEdge) {
      supersededStreetEdges[edgeId] = 1
      splits.sort((a, b) => a.distFromU - b.distFromU)
      const u = streetGraph.edgeU[edgeId]
      const v = streetGraph.edgeV[edgeId]
      const totalLen = streetGraph.edgeLengthM[edgeId]
      const fullCoords = streetGraph.getEdgeCoords(edgeId)
      const flags = streetGraph.edgeFlags[edgeId]
      const stepFree = (flags & (STREET_FLAG.STEPS | STREET_FLAG.WHEELCHAIR_NO)) === 0
      const streetName = streetGraph.getEdgeName(edgeId)
      const highway = streetGraph.getEdgeHighway(edgeId)
      const inclinePct = streetGraph.edgeIncline[edgeId]
      const mode: SegmentMode =
        (flags & STREET_FLAG.STEPS) !== 0
          ? 'stairs'
          : (flags & STREET_FLAG.RAMP) !== 0
            ? 'ramp'
            : 'walk'

      const chain: { nodeId: number; dist: number }[] = [
        { nodeId: u, dist: 0 },
        ...splits.map((s) => ({ nodeId: s.nodeId, dist: s.distFromU })),
        { nodeId: v, dist: totalLen },
      ]

      const createdIds: number[] = []
      for (let i = 0; i < chain.length - 1; i++) {
        const a = chain[i]
        const b = chain[i + 1]
        if (a.nodeId === b.nodeId) continue
        const segLen = Math.max(0.1, b.dist - a.dist)
        const subCoords = sliceEdgePolyline(fullCoords, a.dist, b.dist, totalLen)
        const [fwd, rev] = addUndirectedEdge(a.nodeId, b.nodeId, {
          distanceM: segLen,
          environment: 'outdoor',
          mode,
          layerSource: 'osm',
          stepFree,
          approximate: false,
          verified: true,
          facultyId: null,
          buildingId: null,
          floor: null,
          toFloor: null,
          streetName,
          highway,
          streetFlags: flags,
          inclinePct,
          areaName: null,
          coords: subCoords,
          splitFromStreetEdgeId: edgeId,
        })
        createdIds.push(fwd.id, rev.id)
      }
      splitOverlayEdgeIdsByStreetEdge.set(edgeId, createdIds)
    }
  }

  return {
    streetGraph,
    streetNodeCount,
    totalNodeCount: streetNodeCount + overlayNodes.length,
    overlayNodes,
    extraAdj,
    supersededStreetEdges,
    splitsByStreetEdge,
    splitOverlayEdgeIdsByStreetEdge,
    explicitFloorKeys,
    explicitModels,
    nodeByPinId,
    nodeByExplicitId,
    nodesByBuildingFloor,
    nodesByCourtyardArea,
    campusGroundNodesByFaculty,
    portals,
    portalsByBuilding,
    portalsByFaculty,
    faculties,
    facultyById,
    buildings,
    buildingById,
    floorsByBuilding,
    areas,
    areaById,
    courtyardAreas,
    pseudoBuildings,
    nextEdgeId,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Capa C — Superposición efímera por consulta (`createQueryOverlay`)
// ─────────────────────────────────────────────────────────────────────────────

export function createQueryOverlay(
  merged: MergedCampusGraph,
  origin: NavEndpoint,
  destination: NavEndpoint,
  gpsLocation?: { lat: number; lng: number; accuracyM?: number } | null,
): QueryOverlay {
  const { streetGraph, streetNodeCount, totalNodeCount: baseNodeCount } = merged
  const queryNodes: UnifiedNode[] = []
  const queryAdj = new Map<number, UnifiedEdge[]>()
  const supersededStreetEdges = new Set<number>()
  const supersededOverlayEdges = new Set<number>()
  const querySplitsByStreetEdge = new Map<number, StreetSplitRecord[]>()

  let nextEdgeId = merged.nextEdgeId + 1
  let gpsAssumedGround: QueryOverlay['gpsAssumedGround'] = null
  let unmappedUpperFloorTarget: QueryOverlay['unmappedUpperFloorTarget'] = null

  const getCoord = (id: number): { lng: number; lat: number } => {
    if (id < streetNodeCount && streetGraph) {
      return { lng: streetGraph.nodeLng[id], lat: streetGraph.nodeLat[id] }
    }
    if (id < baseNodeCount) {
      const n = merged.overlayNodes[id - streetNodeCount]
      return { lng: n.lng, lat: n.lat }
    }
    const q = queryNodes[id - baseNodeCount]
    return { lng: q.lng, lat: q.lat }
  }

  const addQueryNode = (partial: Omit<UnifiedNode, 'id'>): UnifiedNode => {
    const id = baseNodeCount + queryNodes.length
    const node: UnifiedNode = { id, ...partial }
    queryNodes.push(node)
    return node
  }

  const pushQAdj = (u: number, e: UnifiedEdge) => {
    const list = queryAdj.get(u)
    if (list) list.push(e)
    else queryAdj.set(u, [e])
  }

  const addQueryEdge = (
    a: number,
    b: number,
    props: Omit<UnifiedEdge, 'id' | 'from' | 'to' | 'distanceM'> & { distanceM?: number },
  ) => {
    const pa = getCoord(a)
    const pb = getCoord(b)
    const dist = props.distanceM ?? fastDistM(pa.lat, pa.lng, pb.lat, pb.lng)
    const fwdCoords =
      props.coords ??
      ([
        [pa.lng, pa.lat],
        [pb.lng, pb.lat],
      ] as [number, number][])
    const revCoords = [...fwdCoords].reverse() as [number, number][]
    const fwd: UnifiedEdge = {
      ...props,
      id: nextEdgeId++,
      from: a,
      to: b,
      distanceM: dist,
      coords: fwdCoords,
    }
    const rev: UnifiedEdge = {
      ...props,
      id: nextEdgeId++,
      from: b,
      to: a,
      distanceM: dist,
      floor: props.toFloor ?? props.floor,
      toFloor: props.toFloor !== null ? props.floor : null,
      inclinePct: -props.inclinePct,
      coords: revCoords,
    }
    pushQAdj(a, fwd)
    pushQAdj(b, rev)
  }

  const ensureQueryStreetSplit = (snap: StreetSnapResult): number => {
    if (!streetGraph) return -1
    if (snap.snappedNodeId !== null) return snap.snappedNodeId
    // Reutilizar split existente en Capa B si está a <= 1 m
    for (const existing of merged.splitsByStreetEdge.get(snap.edgeId) ?? []) {
      if (Math.abs(existing.distFromU - snap.distFromU) <= SPLIT_MERGE_M) return existing.nodeId
    }
    // Reutilizar split existente en Capa C si está a <= 1 m
    const qList = querySplitsByStreetEdge.get(snap.edgeId) ?? []
    for (const existing of qList) {
      if (Math.abs(existing.distFromU - snap.distFromU) <= SPLIT_MERGE_M) return existing.nodeId
    }
    const splitNode = addQueryNode({
      kind: 'street-split',
      source: 'osm',
      lng: snap.lng,
      lat: snap.lat,
      facultyId: null,
      buildingId: null,
      floor: null,
      label: streetGraph.getEdgeName(snap.edgeId),
      areaId: null,
      areaName: null,
      verified: true,
      streetEdgeId: snap.edgeId,
      distFromU: snap.distFromU,
    })
    qList.push({
      nodeId: splitNode.id,
      edgeId: snap.edgeId,
      distFromU: snap.distFromU,
      lng: snap.lng,
      lat: snap.lat,
    })
    querySplitsByStreetEdge.set(snap.edgeId, qList)
    return splitNode.id
  }

  /** Conecta un nodo de consulta exterior a la(s) arista(s) OSM más cercanas. */
  const attachToStreet = (
    qNodeId: number,
    lng: number,
    lat: number,
    opts: {
      approximate: boolean
      unmappedUpperFloor?: boolean
      buildingId?: string | null
      facultyId?: string | null
      floor?: number | null
      maxCandidates?: number
    },
  ): boolean => {
    if (!streetGraph) return false
    const maxCandidates = opts.maxCandidates ?? 2
    const snaps = streetGraph.snapPointToStreets(lng, lat, {
      maxDistM: STREET_SNAP_FALLBACK_M,
      maxCandidates,
      candidateDeltaM: 10,
    })
    if (snaps.length === 0) return false

    // Si ninguno es accesible, incluir también la arista accesible más cercana.
    if (!snaps.some((s) => streetGraph.isEdgeAccessible(s.edgeId))) {
      const acc = streetGraph.snapPointToStreets(lng, lat, {
        maxDistM: STREET_SNAP_FALLBACK_M,
        accessibleOnly: true,
        maxCandidates: 1,
      })[0]
      if (acc) snaps.push(acc)
    }

    for (const snap of snaps) {
      const sId = ensureQueryStreetSplit(snap)
      if (sId < 0) continue
      const streetAcc = streetGraph.isEdgeAccessible(snap.edgeId)
      addQueryEdge(qNodeId, sId, {
        environment: 'outdoor',
        mode: opts.approximate && snap.distM > 8 ? 'approximate' : 'walk',
        layerSource: 'connector',
        stepFree: streetAcc && !opts.unmappedUpperFloor,
        approximate: opts.approximate && (snap.distM > 8 || Boolean(opts.unmappedUpperFloor)),
        verified: true,
        facultyId: opts.facultyId ?? null,
        buildingId: opts.buildingId ?? null,
        floor: opts.floor ?? null,
        toFloor: null,
        streetName: streetGraph.getEdgeName(snap.edgeId),
        highway: streetGraph.getEdgeHighway(snap.edgeId),
        streetFlags: streetGraph.edgeFlags[snap.edgeId],
        inclinePct: 0,
        areaName: null,
        coords: null,
        unmappedUpperFloor: opts.unmappedUpperFloor,
      })
    }
    return true
  }

  /** Conecta un punto en `(buildingId, floor)` al grafo explícito o sintético del piso. */
  const attachToBuildingFloor = (
    lng: number,
    lat: number,
    buildingId: string,
    floor: number,
    label: string,
    facultyId: string | null,
    roomCode?: string | null,
    areaId?: string | null,
  ): number | null => {
    const key = floorKey(buildingId, floor)

    // 1. Capa 2 explícita: match exacto por roomCode, areaId, o nodo walk/room cercano (<= 30 m).
    if (merged.explicitFloorKeys.has(key)) {
      const floorNodes = merged.nodesByBuildingFloor.get(key) ?? []
      if (roomCode) {
        const normCode = normalizeRoomCode(roomCode)
        for (const nid of floorNodes) {
          const n = merged.overlayNodes[nid - streetNodeCount]
          if (n.roomCode && normalizeRoomCode(n.roomCode) === normCode) return nid
        }
      }
      if (areaId) {
        for (const nid of floorNodes) {
          const n = merged.overlayNodes[nid - streetNodeCount]
          if (n.explicitKind === 'room' && n.areaId === areaId) return nid
        }
      }
      let bestId = -1
      let bestDist = 30
      for (const nid of floorNodes) {
        const n = merged.overlayNodes[nid - streetNodeCount]
        if (n.source !== 'explicit') continue
        if (n.explicitKind !== 'walk' && n.explicitKind !== 'room' && n.explicitKind !== 'entrance')
          continue
        const d = fastDistM(lat, lng, n.lat, n.lng)
        if (d < bestDist) {
          bestDist = d
          bestId = nid
        }
      }
      if (bestId >= 0) return bestId
    }

    // 2. Capa 3 sintética: enganchar al piso `(buildingId, floor)` sin cruzar muros de otros edificios.
    const floorNodes = merged.nodesByBuildingFloor.get(key) ?? []
    if (floorNodes.length === 0) return null

    const qNode = addQueryNode({
      kind: 'query',
      source: 'synthetic',
      lng,
      lat,
      facultyId,
      buildingId,
      floor,
      label,
      areaId: areaId ?? null,
      areaName: null,
      verified: true,
    })

    const bldg = merged.buildingById.get(buildingId)
    let linked = 0
    // Conectar a los nodos visibles del piso (priorizando pasillos, portales y núcleos cercanos).
    const sorted = [...floorNodes]
      .map((nid) => {
        const n = merged.overlayNodes[nid - streetNodeCount]
        return { nid, n, dist: fastDistM(lat, lng, n.lat, n.lng) }
      })
      .sort((a, b) => a.dist - b.dist)

    for (const { nid, n, dist } of sorted) {
      if (bldg && !segmentInsidePolygon([lng, lat], [n.lng, n.lat], bldg.footprint)) {
        continue
      }
      addQueryEdge(qNode.id, nid, {
        distanceM: dist,
        environment: 'indoor',
        mode: 'walk',
        layerSource: 'synthetic',
        stepFree: true,
        approximate: false,
        verified: true,
        facultyId,
        buildingId,
        floor,
        toFloor: null,
        streetName: null,
        highway: null,
        streetFlags: 0,
        inclinePct: 0,
        areaName: bldg ? bldg.short_name || bldg.name : null,
        coords: null,
      })
      linked++
      if (linked >= 8) break
    }

    // Fallback si el edificio es muy cóncavo o el pin quedó justo en el borde: conectar al más cercano.
    if (linked === 0 && sorted.length > 0) {
      const closest = sorted[0]
      addQueryEdge(qNode.id, closest.nid, {
        distanceM: closest.dist,
        environment: 'indoor',
        mode: 'walk',
        layerSource: 'synthetic',
        stepFree: true,
        approximate: false,
        verified: true,
        facultyId,
        buildingId,
        floor,
        toFloor: null,
        streetName: null,
        highway: null,
        streetFlags: 0,
        inclinePct: 0,
        areaName: bldg ? bldg.short_name || bldg.name : null,
        coords: null,
      })
    }

    return qNode.id
  }

  /** Conecta un punto exterior en un patio/campus al grafo de visibilidad 2D (esquivando huellas). */
  const attachToCampusGround = (
    lng: number,
    lat: number,
    facultyId: string,
    area: Area | null,
    label: string,
  ): number | null => {
    const groundSet = new Set<number>(merged.campusGroundNodesByFaculty.get(facultyId) ?? [])
    if (area) {
      for (const nid of merged.nodesByCourtyardArea.get(area.id) ?? []) groundSet.add(nid)
    }
    const cNodes = [...groundSet]
    if (cNodes.length === 0) return null
    const areaName = area?.name ?? 'Patio'
    const qNode = addQueryNode({
      kind: 'query',
      source: 'synthetic',
      lng,
      lat,
      facultyId,
      buildingId: null,
      floor: null,
      label,
      areaId: area?.id ?? null,
      areaName,
      verified: true,
    })

    const facBuildings = merged.buildings.filter((b) => b.faculty_id === facultyId)
    const blocked = new Set<string>()
    let linked = 0
    const sorted = cNodes
      .map((nid) => {
        const p = getCoord(nid)
        return { nid, p, dist: fastDistM(lat, lng, p.lat, p.lng) }
      })
      .sort((a, b) => a.dist - b.dist)

    for (const { nid, p, dist } of sorted) {
      if (dist > 110) break
      if (segmentCrossesBuildings([lng, lat], [p.lng, p.lat], facBuildings, blocked)) continue
      addQueryEdge(qNode.id, nid, {
        distanceM: dist,
        environment: 'outdoor',
        mode: 'walk',
        layerSource: 'synthetic',
        stepFree: true,
        approximate: false,
        verified: true,
        facultyId,
        buildingId: null,
        floor: null,
        toFloor: null,
        streetName: null,
        highway: null,
        streetFlags: 0,
        inclinePct: 0,
        areaName,
        coords: null,
        isCourtyard: true,
      })
      linked++
      if (linked >= 12) break
    }
    if (linked === 0 && sorted.length > 0) {
      addQueryEdge(qNode.id, sorted[0].nid, {
        distanceM: sorted[0].dist,
        environment: 'outdoor',
        mode: 'walk',
        layerSource: 'synthetic',
        stepFree: true,
        approximate: false,
        verified: true,
        facultyId,
        buildingId: null,
        floor: null,
        toFloor: null,
        streetName: null,
        highway: null,
        streetFlags: 0,
        inclinePct: 0,
        areaName,
        coords: null,
        isCourtyard: true,
      })
    }
    return qNode.id
  }

  const attachToCourtyard = (
    lng: number,
    lat: number,
    area: Area,
    label: string,
  ): number | null => attachToCampusGround(lng, lat, area.faculty_id, area, label)

  /**
   * Conecta cualquier punto exterior dentro del perímetro de una facultad (GPS, pin o
   * «Elegir en el mapa») a su red peatonal interior de campus sin saltar a calles lejanas.
   */
  const tryAttachToFacultyGround = (
    lng: number,
    lat: number,
    hintFacultyId: string | null,
    label: string,
  ): number | null => {
    let facId = hintFacultyId
    if (!facId) {
      const containing = merged.faculties.find(
        (f) => f.polygon && isPointInPolygon({ lat, lng }, f.polygon),
      )
      facId = containing?.id ?? null
    }
    if (!facId) return null
    if ((merged.campusGroundNodesByFaculty.get(facId)?.length ?? 0) === 0) return null
    const facPoly = merged.facultyById.get(facId)?.polygon ?? null
    if (facPoly && !isPointInPolygon({ lat, lng }, facPoly)) return null
    const primaryArea = merged.courtyardAreas.find((c) => c.faculty_id === facId) ?? null
    return attachToCampusGround(lng, lat, facId, primaryArea, label)
  }

  /** Encuentra el edificio (real o pseudo-edificio) de un punto interior. */
  const resolveEndpointBuilding = (
    lng: number,
    lat: number,
    facultyId: string | null,
    explicitBuildingId: string | null,
    floor: number | null,
    floorTo?: number | null,
  ): string | null => {
    if (explicitBuildingId && merged.buildingById.has(explicitBuildingId)) {
      return explicitBuildingId
    }
    const scoped = facultyId
      ? merged.buildings.filter((b) => b.faculty_id === facultyId)
      : merged.buildings
    const inside = smallestContaining(
      scoped.map((b) => ({ ...b, polygon: b.footprint })),
      lng,
      lat,
    )
    if (inside) return inside.id

    // Proximidad a edificio real con pisos compatibles (<= 15 m)
    if (floor !== null) {
      let bestId: string | null = null
      let bestD = 15
      for (const b of scoped) {
        if (!buildingSupportsFloor(b.id, merged.floorsByBuilding, floor, floorTo)) continue
        const hit = closestPointOnPolygon(b.footprint, [lng, lat])
        if (hit && hit.distanceM < bestD) {
          bestD = hit.distanceM
          bestId = b.id
        }
      }
      if (bestId) return bestId
    }

    // Pseudo-edificio de la facultad dentro de <= 55 m sin cruzar vía vehicular
    if (facultyId && floor !== null) {
      let bestPb: string | null = null
      let bestD = 55
      for (const pb of merged.pseudoBuildings) {
        if (pb.facultyId !== facultyId) continue
        const d = fastDistM(lat, lng, pb.centerLat, pb.centerLng)
        if (d >= bestD) continue
        if (
          streetGraph &&
          streetGraph.segmentCrossesVehicularStreet([lng, lat], [pb.centerLng, pb.centerLat])
        ) {
          continue
        }
        bestD = d
        bestPb = pb.id
      }
      if (bestPb) return bestPb
    }
    return null
  }

  /** Resuelve cualquier `NavEndpoint` a una lista de nodos del grafo unificado. */
  const resolveEndpointNodes = (
    ep: NavEndpoint,
    role: 'origin' | 'destination',
  ): { nodeId: number; initialCostSec: number; label: string }[] => {
    // 1. GPS
    if (ep.kind === 'gps') {
      const lat = ep.lat ?? gpsLocation?.lat
      const lng = ep.lng ?? gpsLocation?.lng
      const accuracyM = ep.accuracyM ?? gpsLocation?.accuracyM ?? 15
      if (lat === undefined || lng === undefined) return []
      const label = 'Tu ubicación'

      // ¿Dentro de un edificio mapeado?
      const insideBldg = smallestContaining(
        merged.buildings.map((b) => ({ ...b, polygon: b.footprint })),
        lng,
        lat,
      )
      if (insideBldg) {
        if (ep.assumedFloor !== undefined && ep.assumedFloor !== null) {
          const nid = attachToBuildingFloor(
            lng,
            lat,
            insideBldg.id,
            ep.assumedFloor,
            label,
            insideBldg.faculty_id,
          )
          if (nid !== null) return [{ nodeId: nid, initialCostSec: 0, label }]
        } else if (accuracyM <= 25) {
          const entries: { nodeId: number; initialCostSec: number; label: string }[] = []
          const gNid = attachToBuildingFloor(
            lng,
            lat,
            insideBldg.id,
            GROUND_LEVEL,
            label,
            insideBldg.faculty_id,
          )
          if (gNid !== null) entries.push({ nodeId: gNid, initialCostSec: 0, label })
          // Si está a <= 12 m de una entrada del edificio, ofrecerla también.
          for (const p of merged.portalsByBuilding.get(insideBldg.id) ?? []) {
            const d = fastDistM(lat, lng, p.lat, p.lng)
            if (d <= 12) entries.push({ nodeId: p.nodeId, initialCostSec: d / 1.3, label })
          }
          if (entries.length > 0) {
            const bFloors = merged.floorsByBuilding.get(insideBldg.id) ?? []
            if (role === 'origin' && bFloors.length > 1) {
              gpsAssumedGround = {
                buildingId: insideBldg.id,
                buildingName: insideBldg.short_name || insideBldg.name,
              }
            }
            return entries
          }
        }
      }

      // ¿Dentro de un patio mapeado o del suelo interior de una facultad?
      const insideCourtyard = smallestContaining(merged.courtyardAreas, lng, lat)
      if (insideCourtyard) {
        const nid = attachToCourtyard(lng, lat, insideCourtyard, label)
        if (nid !== null) return [{ nodeId: nid, initialCostSec: 0, label }]
      }
      const gpsCampusNid = tryAttachToFacultyGround(lng, lat, null, label)
      if (gpsCampusNid !== null) return [{ nodeId: gpsCampusNid, initialCostSec: 0, label }]

      const qNode = addQueryNode({
        kind: 'query',
        source: 'connector',
        lng,
        lat,
        facultyId: null,
        buildingId: null,
        floor: null,
        label,
        areaId: null,
        areaName: null,
        verified: true,
      })
      if (attachToStreet(qNode.id, lng, lat, { approximate: false, maxCandidates: 2 })) {
        return [{ nodeId: qNode.id, initialCostSec: 0, label }]
      }
      return []
    }

    // 2. Pin
    if (ep.kind === 'pin') {
      // ¿Ya existe como nodo infra materializado en Capa B (entrada/rampa/ascensor/escalera)?
      const existingNode = merged.nodeByPinId.get(ep.pinId)
      if (existingNode !== undefined) {
        return [{ nodeId: existingNode, initialCostSec: 0, label: ep.label }]
      }

      // ¿Pin con código de sala en Capa 2?
      if (ep.roomCode) {
        const normCode = normalizeRoomCode(ep.roomCode)
        for (const n of merged.overlayNodes) {
          if (n.roomCode && normalizeRoomCode(n.roomCode) === normCode) {
            return [{ nodeId: n.id, initialCostSec: 0, label: ep.label }]
          }
        }
      }

      // ¿Pin en un edificio real o pseudo-edificio?
      const hostBId = resolveEndpointBuilding(
        ep.lng,
        ep.lat,
        ep.facultyId,
        ep.buildingId,
        ep.floor,
        ep.floorTo,
      )
      if (hostBId !== null) {
        const floorsToTry =
          ep.floor !== null ? expandFloorRange(ep.floor, ep.floorTo) : [GROUND_LEVEL]
        const entries: { nodeId: number; initialCostSec: number; label: string }[] = []
        for (const lv of floorsToTry) {
          const nid = attachToBuildingFloor(
            ep.lng,
            ep.lat,
            hostBId,
            lv,
            ep.label,
            ep.facultyId,
            ep.roomCode,
            ep.areaId,
          )
          if (nid !== null) entries.push({ nodeId: nid, initialCostSec: 0, label: ep.label })
        }
        if (entries.length > 0) return entries
      }

      // ¿Pin en un patio (`Mesa de Ping Pong` en Patio FIC) o en el suelo interior del campus?
      const insideCourtyard = smallestContaining(merged.courtyardAreas, ep.lng, ep.lat)
      if (insideCourtyard) {
        const nid = attachToCourtyard(ep.lng, ep.lat, insideCourtyard, ep.label)
        if (nid !== null) return [{ nodeId: nid, initialCostSec: 0, label: ep.label }]
      }
      if (ep.floor === null) {
        const campusNid = tryAttachToFacultyGround(ep.lng, ep.lat, ep.facultyId, ep.label)
        if (campusNid !== null) return [{ nodeId: campusNid, initialCostSec: 0, label: ep.label }]
      }

      // Pin en facultad/lugar sin interior mapeado:
      // si la facultad tiene una entrada real cercana (< 35 m) y es un piso alto sin ascensor,
      // conectar por esa entrada o calle OSM con marca honesta `approximate`.
      const isUpperUnmapped = ep.floor !== null && ep.floor !== GROUND_LEVEL
      if (isUpperUnmapped) {
        unmappedUpperFloorTarget = {
          label: ep.label,
          floor: ep.floor!,
          facultyId: ep.facultyId,
        }
      }
      const qNode = addQueryNode({
        kind: 'query',
        source: 'connector',
        lng: ep.lng,
        lat: ep.lat,
        facultyId: ep.facultyId,
        buildingId: null,
        floor: ep.floor,
        label: ep.label,
        areaId: ep.areaId ?? null,
        areaName: null,
        verified: true,
      })

      // Si hay una entrada real de la misma facultad a <= 40 m, preferir entrar por ella.
      if (ep.facultyId) {
        const facEntrances = (merged.portalsByFaculty.get(ep.facultyId) ?? []).filter(
          (p) =>
            (p.portalKind === 'entrance' || p.portalKind === 'ramp') &&
            fastDistM(ep.lat, ep.lng, p.lat, p.lng) <= 40,
        )
        if (facEntrances.length > 0) {
          for (const ent of facEntrances) {
            addQueryEdge(qNode.id, ent.nodeId, {
              environment: 'indoor',
              mode: 'approximate',
              layerSource: 'connector',
              stepFree: !isUpperUnmapped,
              approximate: true,
              verified: true,
              facultyId: ep.facultyId,
              buildingId: ent.buildingId,
              floor: ep.floor,
              toFloor: null,
              streetName: null,
              highway: null,
              streetFlags: 0,
              inclinePct: 0,
              areaName: null,
              coords: null,
              unmappedUpperFloor: isUpperUnmapped,
            })
          }
          return [{ nodeId: qNode.id, initialCostSec: 0, label: ep.label }]
        }
      }

      if (
        attachToStreet(qNode.id, ep.lng, ep.lat, {
          approximate: true,
          unmappedUpperFloor: isUpperUnmapped,
          facultyId: ep.facultyId,
          floor: ep.floor,
          maxCandidates: 2,
        })
      ) {
        return [{ nodeId: qNode.id, initialCostSec: 0, label: ep.label }]
      }
      return []
    }

    // 3. Building
    if (ep.kind === 'building') {
      const bPortals = merged.portalsByBuilding.get(ep.buildingId) ?? []
      if (bPortals.length > 0) {
        return bPortals.map((p) => ({ nodeId: p.nodeId, initialCostSec: 0, label: ep.label }))
      }
      const gNid = attachToBuildingFloor(
        ep.lng,
        ep.lat,
        ep.buildingId,
        GROUND_LEVEL,
        ep.label,
        ep.facultyId,
      )
      if (gNid !== null) return [{ nodeId: gNid, initialCostSec: 0, label: ep.label }]
      const qNode = addQueryNode({
        kind: 'query',
        source: 'connector',
        lng: ep.lng,
        lat: ep.lat,
        facultyId: ep.facultyId,
        buildingId: ep.buildingId,
        floor: GROUND_LEVEL,
        label: ep.label,
        areaId: null,
        areaName: null,
        verified: true,
      })
      if (
        attachToStreet(qNode.id, ep.lng, ep.lat, {
          approximate: true,
          buildingId: ep.buildingId,
          facultyId: ep.facultyId,
          maxCandidates: 2,
        })
      ) {
        return [{ nodeId: qNode.id, initialCostSec: 0, label: ep.label }]
      }
      return []
    }

    // 4. Area
    if (ep.kind === 'area') {
      const area = merged.areaById.get(ep.areaId)
      if (area && (area.kind === 'courtyard' || area.kind === 'green')) {
        const nid = attachToCourtyard(ep.lng, ep.lat, area, ep.label)
        if (nid !== null) return [{ nodeId: nid, initialCostSec: 0, label: ep.label }]
      }
      if (ep.buildingId !== null && ep.floor !== null) {
        const nid = attachToBuildingFloor(
          ep.lng,
          ep.lat,
          ep.buildingId,
          ep.floor,
          ep.label,
          ep.facultyId,
          null,
          ep.areaId,
        )
        if (nid !== null) return [{ nodeId: nid, initialCostSec: 0, label: ep.label }]
      }
      const qNode = addQueryNode({
        kind: 'query',
        source: 'connector',
        lng: ep.lng,
        lat: ep.lat,
        facultyId: ep.facultyId,
        buildingId: ep.buildingId,
        floor: ep.floor,
        label: ep.label,
        areaId: ep.areaId,
        areaName: ep.label,
        verified: true,
      })
      if (
        attachToStreet(qNode.id, ep.lng, ep.lat, {
          approximate: true,
          facultyId: ep.facultyId,
          maxCandidates: 2,
        })
      ) {
        return [{ nodeId: qNode.id, initialCostSec: 0, label: ep.label }]
      }
      return []
    }

    // 5. Faculty
    if (ep.kind === 'faculty') {
      const facPortals = (merged.portalsByFaculty.get(ep.facultyId) ?? []).filter(
        (p) => p.portalKind === 'entrance' || p.portalKind === 'ramp',
      )
      if (facPortals.length > 0) {
        return facPortals.map((p) => ({ nodeId: p.nodeId, initialCostSec: 0, label: ep.label }))
      }
      const qNode = addQueryNode({
        kind: 'query',
        source: 'connector',
        lng: ep.lng,
        lat: ep.lat,
        facultyId: ep.facultyId,
        buildingId: null,
        floor: null,
        label: ep.label,
        areaId: null,
        areaName: null,
        verified: true,
      })
      if (
        attachToStreet(qNode.id, ep.lng, ep.lat, {
          approximate: true,
          facultyId: ep.facultyId,
          maxCandidates: 2,
        })
      ) {
        return [{ nodeId: qNode.id, initialCostSec: 0, label: ep.label }]
      }
      return []
    }

    // 6. Coord
    const hostBId = resolveEndpointBuilding(
      ep.lng,
      ep.lat,
      ep.facultyId,
      ep.buildingId,
      ep.floor,
    )
    if (hostBId !== null) {
      const nid = attachToBuildingFloor(
        ep.lng,
        ep.lat,
        hostBId,
        ep.floor ?? GROUND_LEVEL,
        ep.label,
        ep.facultyId,
      )
      if (nid !== null) return [{ nodeId: nid, initialCostSec: 0, label: ep.label }]
    }
    const insideCourtyard = smallestContaining(merged.courtyardAreas, ep.lng, ep.lat)
    if (insideCourtyard) {
      const nid = attachToCourtyard(ep.lng, ep.lat, insideCourtyard, ep.label)
      if (nid !== null) return [{ nodeId: nid, initialCostSec: 0, label: ep.label }]
    }
    if (ep.floor === null) {
      const campusNid = tryAttachToFacultyGround(ep.lng, ep.lat, ep.facultyId, ep.label)
      if (campusNid !== null) return [{ nodeId: campusNid, initialCostSec: 0, label: ep.label }]
    }
    const qNode = addQueryNode({
      kind: 'query',
      source: 'connector',
      lng: ep.lng,
      lat: ep.lat,
      facultyId: ep.facultyId,
      buildingId: ep.buildingId,
      floor: ep.floor,
      label: ep.label,
      areaId: null,
      areaName: null,
      verified: true,
    })
    if (
      attachToStreet(qNode.id, ep.lng, ep.lat, {
        approximate: false,
        facultyId: ep.facultyId,
        maxCandidates: 2,
      })
    ) {
      return [{ nodeId: qNode.id, initialCostSec: 0, label: ep.label }]
    }
    return []
  }

  const originEntries = resolveEndpointNodes(origin, 'origin')
  const targetEntries = resolveEndpointNodes(destination, 'destination')

  // Si origen y destino son ambos puntos exteriores dentro de la misma facultad con línea de vista
  // despejada (sin cruzar edificios), conectarlos directo para evitar desvíos por esquinas vecinas.
  if (originEntries.length === 1 && targetEntries.length === 1) {
    const oId = originEntries[0].nodeId
    const tId = targetEntries[0].nodeId
    if (oId >= baseNodeCount && tId >= baseNodeCount && oId !== tId) {
      const on = queryNodes[oId - baseNodeCount]
      const tn = queryNodes[tId - baseNodeCount]
      if (
        on.facultyId &&
        on.facultyId === tn.facultyId &&
        on.buildingId === null &&
        tn.buildingId === null &&
        on.floor === null &&
        tn.floor === null
      ) {
        const facBuildings = merged.buildings.filter((b) => b.faculty_id === on.facultyId)
        const dist = fastDistM(on.lat, on.lng, tn.lat, tn.lng)
        if (
          dist >= 0.5 &&
          dist <= 110 &&
          !segmentCrossesBuildings([on.lng, on.lat], [tn.lng, tn.lat], facBuildings, new Set())
        ) {
          addQueryEdge(oId, tId, {
            distanceM: dist,
            environment: 'outdoor',
            mode: 'walk',
            layerSource: 'synthetic',
            stepFree: true,
            approximate: false,
            verified: true,
            facultyId: on.facultyId,
            buildingId: null,
            floor: null,
            toFloor: null,
            streetName: null,
            highway: null,
            streetFlags: 0,
            inclinePct: 0,
            areaName: on.areaName ?? tn.areaName ?? 'Patio',
            coords: null,
            isCourtyard: true,
          })
        }
      }
    }
  }

  // Materializar splits efímeros de Capa C sobre aristas OSM (reemplazando tanto la
  // arista base como cualquier sub-arista de Capa B en esa misma arista OSM).
  if (streetGraph) {
    for (const [edgeId, qSplits] of querySplitsByStreetEdge) {
      supersededStreetEdges.add(edgeId)
      for (const oldOverlayEdgeId of merged.splitOverlayEdgeIdsByStreetEdge.get(edgeId) ?? []) {
        supersededOverlayEdges.add(oldOverlayEdgeId)
      }
      const combined = [...(merged.splitsByStreetEdge.get(edgeId) ?? []), ...qSplits].sort(
        (a, b) => a.distFromU - b.distFromU,
      )
      const u = streetGraph.edgeU[edgeId]
      const v = streetGraph.edgeV[edgeId]
      const totalLen = streetGraph.edgeLengthM[edgeId]
      const fullCoords = streetGraph.getEdgeCoords(edgeId)
      const flags = streetGraph.edgeFlags[edgeId]
      const stepFree = (flags & (STREET_FLAG.STEPS | STREET_FLAG.WHEELCHAIR_NO)) === 0
      const streetName = streetGraph.getEdgeName(edgeId)
      const highway = streetGraph.getEdgeHighway(edgeId)
      const inclinePct = streetGraph.edgeIncline[edgeId]
      const mode: SegmentMode =
        (flags & STREET_FLAG.STEPS) !== 0
          ? 'stairs'
          : (flags & STREET_FLAG.RAMP) !== 0
            ? 'ramp'
            : 'walk'

      const chain: { nodeId: number; dist: number }[] = [
        { nodeId: u, dist: 0 },
        ...combined.map((s) => ({ nodeId: s.nodeId, dist: s.distFromU })),
        { nodeId: v, dist: totalLen },
      ]

      for (let i = 0; i < chain.length - 1; i++) {
        const a = chain[i]
        const b = chain[i + 1]
        if (a.nodeId === b.nodeId) continue
        const segLen = Math.max(0.1, b.dist - a.dist)
        addQueryEdge(a.nodeId, b.nodeId, {
          distanceM: segLen,
          environment: 'outdoor',
          mode,
          layerSource: 'osm',
          stepFree,
          approximate: false,
          verified: true,
          facultyId: null,
          buildingId: null,
          floor: null,
          toFloor: null,
          streetName,
          highway,
          streetFlags: flags,
          inclinePct,
          areaName: null,
          coords: sliceEdgePolyline(fullCoords, a.dist, b.dist, totalLen),
        })
      }
    }
  }

  return {
    merged,
    totalNodeCount: baseNodeCount + queryNodes.length,
    queryNodes,
    queryAdj,
    supersededStreetEdges,
    supersededOverlayEdges,
    originEntries,
    targetEntries,
    gpsAssumedGround,
    unmappedUpperFloorTarget,
  }
}

// ── Utilidades internas ─────────────────────────────────────────────────────

function closestNodeInList(
  ids: readonly number[],
  lng: number,
  lat: number,
  getNode: (id: number) => { lng: number; lat: number },
): number {
  let best = -1
  let bestD = Infinity
  for (const id of ids) {
    const p = getNode(id)
    const d = fastDistM(lat, lng, p.lat, p.lng)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

function makeLocalPlaneAt(lat: number, lng: number) {
  const mPerDegLng = 111_320 * Math.cos((lat * Math.PI) / 180)
  return {
    toLocal: (lo: number, la: number) => ({
      x: (lo - lng) * mPerDegLng,
      y: -(la - lat) * 111_320,
    }),
    toLngLat: (p: { x: number; y: number }): [number, number] => [
      lng + p.x / mPerDegLng,
      lat - p.y / 111_320,
    ],
  }
}

/** Obtiene metadatos normalizados de cualquier nodo (Capa 1, 2, 3 o Consulta). */
export function resolveUnifiedNode(overlay: QueryOverlay, nodeId: number): UnifiedNode {
  const { merged } = overlay
  const { streetGraph, streetNodeCount, totalNodeCount: baseNodeCount } = merged
  if (nodeId < streetNodeCount && streetGraph) {
    return {
      id: nodeId,
      kind: 'street',
      source: 'osm',
      lng: streetGraph.nodeLng[nodeId],
      lat: streetGraph.nodeLat[nodeId],
      facultyId: null,
      buildingId: null,
      floor: null,
      label: null,
      areaId: null,
      areaName: null,
      verified: true,
    }
  }
  if (nodeId < baseNodeCount) {
    return merged.overlayNodes[nodeId - streetNodeCount]
  }
  return overlay.queryNodes[nodeId - baseNodeCount]
}

/** Distancia aproximada de un endpoint a la red peatonal para detectar cobertura. */
export function distanceToCampusNetworkM(
  merged: MergedCampusGraph,
  lng: number,
  lat: number,
): number {
  let best = Infinity
  if (merged.streetGraph) {
    const snap = merged.streetGraph.snapPointToStreets(lng, lat, {
      maxDistM: 300,
      maxCandidates: 1,
    })[0]
    if (snap) best = Math.min(best, snap.distM)
  }
  for (const b of merged.buildings) {
    if (isPointInPolygon({ lat, lng }, b.footprint)) return 0
    const hit = closestPointOnPolygon(b.footprint, [lng, lat])
    if (hit) best = Math.min(best, hit.distanceM)
  }
  for (const p of merged.portals) {
    const d = haversineMeters({ lat, lng }, { lat: p.lat, lng: p.lng })
    if (d < best) best = d
  }
  return best
}

// Re-exportar helper útil para tests de geometría de contacto
export { nudgeTowards, SPLIT_ENDPOINT_SNAP_M, type Position }
