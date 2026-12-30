import { udpAddresses } from '@/shared/data/udpAddresses'
import type { Building } from '@/shared/types/database'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { haversineMeters } from '@/shared/utils/geo'
import { floorSpan } from '@/shared/utils/indoor/projection'
import { foldText } from '@/shared/utils/text'
import { runAStar, type AStarResult } from './astar'
import { buildRouteGeoJSON } from './geojson'
import { buildExternalHandoff } from './googleMapsLink'
import {
  buildMergedCampusGraph,
  createQueryOverlay,
  distanceToCampusNetworkM,
  type CampusGraphInput,
  type MergedCampusGraph,
  type PortalRecord,
  type QueryOverlay,
} from './graphBuilder'
import { buildRouteNarrative, buildRouteSegments } from './instructions'
import { findZoneForPoint } from './streetGraph'
import { buildUnifiedTrack } from './track'
import type {
  ComputedRoute,
  ComputeRouteOptions,
  ExternalHandoff,
  NavEndpoint,
  NavProfile,
  RouteComparison,
  RouteComparisonDiff,
} from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Fachada pública `UnifiedCampusRouter`.
//
// Construye Capa B una sola vez por snapshot de datos y calcula ambos perfiles
// (`fastest` + `accessible`, más diagnóstico `accessibleFallback` cuando hay
// barreras y `externalHandoff` + `indoorTailRoute` fuera de cobertura o entre
// campus) en < 5 ms 100% on-device.
// ─────────────────────────────────────────────────────────────────────────────

const OUT_OF_COVERAGE_M = 250
/** ~250 m en grados de latitud para holgura en detección de bbox por zona. */
const ZONE_PAD_DEG = 0.0024

interface ResolvedCoords {
  lat: number
  lng: number
  label: string
  facultyId: string | null
  buildingId: string | null
  floor: number | null
}

interface HandoffEntranceSelection {
  title: string
  address: string | null
  lngLat: [number, number]
  hasRamp: boolean
  buildingId: string | null
  facultyId: string | null
  floor: number
  pinId: string | null
}

export class UnifiedCampusRouter {
  readonly merged: MergedCampusGraph

  constructor(input: CampusGraphInput) {
    this.merged = buildMergedCampusGraph(input)
  }

  /** Estadísticas de diagnóstico para pruebas y telemetría local. */
  getStats() {
    return {
      streetNodes: this.merged.streetNodeCount,
      overlayNodes: this.merged.overlayNodes.length,
      totalNodes: this.merged.totalNodeCount,
      portals: this.merged.portals.length,
      explicitFloors: this.merged.explicitFloorKeys.size,
      pseudoBuildings: this.merged.pseudoBuildings.length,
    }
  }

  /** Calcula una sola ruta para el perfil pedido (atajo sobre `computeComparison`). */
  computeRoute(
    origin: NavEndpoint,
    destination: NavEndpoint,
    profile: NavProfile,
    opts?: ComputeRouteOptions,
  ): ComputedRoute | null {
    const cmp = this.computeComparison(origin, destination, opts)
    return profile === 'accessible' ? (cmp.accessible ?? cmp.accessibleFallback) : cmp.fastest
  }

  /**
   * Calcula ambos perfiles (`fastest` y `accessible`) en paralelo lógico,
   * detecta cobertura / cross-campus, extrae diagnóstico exacto de barreras
   * y prepara `externalHandoff` + `indoorTailRoute` cuando corresponde.
   */
  computeComparison(
    origin: NavEndpoint,
    destination: NavEndpoint,
    opts: ComputeRouteOptions = {},
  ): RouteComparison {
    const t0 = nowMs()

    const origCoords = this.resolveCoords(origin, opts.gpsLocation)
    const destCoords = this.resolveCoords(destination, opts.gpsLocation)

    if (!origCoords || !destCoords) {
      return emptyComparison(nowMs() - t0)
    }

    // 0. Detectar mismo origen y destino antes de trazar una ruta degenerada.
    if (isSameLocation(origin, destination, origCoords, destCoords)) {
      return {
        ...emptyComparison(nowMs() - t0),
        sameLocation: true,
      }
    }

    // 1. Verificar cobertura de red OSM y viajes inter-campus (`centro ↔ huechuraba`).
    const coverage = this.assessCoverage(origCoords, destCoords)
    if (coverage.outOfCoverage || coverage.crossCampus) {
      const entrance = this.selectHandoffEntrance(destCoords, true)
      const handoff = this.buildHandoff(
        coverage.crossCampus ? 'cross-campus' : 'out-of-coverage',
        origCoords,
        entrance,
      )
      const indoorTailRoute = this.computeIndoorTail(handoff, entrance, destination, opts)
      return {
        fastest: null,
        accessible: null,
        accessibleFallback: null,
        externalHandoff: handoff,
        indoorTailRoute,
        outOfCoverage: coverage.outOfCoverage,
        crossCampus: coverage.crossCampus,
        diff: {
          samePath: false,
          extraSeconds: 0,
          extraMeters: 0,
          usesElevator: false,
          usesRamp: false,
          summaryKey: 'blocked',
        },
        computeTimeMs: nowMs() - t0,
      }
    }

    // 2. Superposición efímera de consulta (Capa C) + A* dual.
    const overlay = createQueryOverlay(this.merged, origin, destination, opts.gpsLocation)
    const fastestRes = runAStar(overlay, 'fastest')
    const accessibleRes = runAStar(overlay, 'accessible')
    const relaxedRes = !accessibleRes ? runAStar(overlay, 'accessible-relaxed') : null

    const fastest = fastestRes
      ? this.assembleRoute(fastestRes, 'fastest', 'ok', overlay, origCoords.label, destCoords.label, opts)
      : null
    const accessible = accessibleRes
      ? this.assembleRoute(
          accessibleRes,
          'accessible',
          'ok',
          overlay,
          origCoords.label,
          destCoords.label,
          opts,
        )
      : null
    const accessibleFallback = relaxedRes
      ? this.assembleRoute(
          relaxedRes,
          'accessible',
          'degraded-barriers',
          overlay,
          origCoords.label,
          destCoords.label,
          opts,
        )
      : null

    const diff = computeComparisonDiff(fastest, accessible)

    return {
      fastest,
      accessible,
      accessibleFallback,
      externalHandoff: null,
      indoorTailRoute: null,
      outOfCoverage: false,
      crossCampus: false,
      diff,
      computeTimeMs: nowMs() - t0,
    }
  }

  private resolveCoords(
    ep: NavEndpoint,
    gpsLocation?: { lat: number; lng: number; accuracyM?: number } | null,
  ): ResolvedCoords | null {
    if (ep.kind === 'gps') {
      const lat = ep.lat ?? gpsLocation?.lat
      const lng = ep.lng ?? gpsLocation?.lng
      if (lat === undefined || lng === undefined) return null
      return {
        lat,
        lng,
        label: 'Tu ubicación',
        facultyId: null,
        buildingId: null,
        floor: ep.assumedFloor ?? null,
      }
    }
    if (ep.kind === 'pin') {
      return {
        lat: ep.lat,
        lng: ep.lng,
        label: ep.label,
        facultyId: ep.facultyId,
        buildingId: ep.buildingId,
        floor: ep.floor,
      }
    }
    if (ep.kind === 'building') {
      return {
        lat: ep.lat,
        lng: ep.lng,
        label: ep.label,
        facultyId: ep.facultyId,
        buildingId: ep.buildingId,
        floor: GROUND_LEVEL,
      }
    }
    if (ep.kind === 'area') {
      return {
        lat: ep.lat,
        lng: ep.lng,
        label: ep.label,
        facultyId: ep.facultyId,
        buildingId: ep.buildingId,
        floor: ep.floor,
      }
    }
    if (ep.kind === 'faculty') {
      return {
        lat: ep.lat,
        lng: ep.lng,
        label: ep.label,
        facultyId: ep.facultyId,
        buildingId: null,
        floor: null,
      }
    }
    return {
      lat: ep.lat,
      lng: ep.lng,
      label: ep.label,
      facultyId: ep.facultyId,
      buildingId: ep.buildingId,
      floor: ep.floor,
    }
  }

  private assessCoverage(
    orig: ResolvedCoords,
    dest: ResolvedCoords,
  ): { outOfCoverage: boolean; crossCampus: boolean } {
    const sg = this.merged.streetGraph
    if (!sg) {
      // Sin grafo de calle cargado (p. ej. offline antes de cachear): solo podemos rutear
      // si ambos extremos pertenecen a edificios/facultades con red interna conectada.
      const straightM = haversineMeters(
        { lat: orig.lat, lng: orig.lng },
        { lat: dest.lat, lng: dest.lng },
      )
      if (straightM > 2000) return { outOfCoverage: false, crossCampus: true }
      const dOrig = distanceToCampusNetworkM(this.merged, orig.lng, orig.lat)
      const dDest = distanceToCampusNetworkM(this.merged, dest.lng, dest.lat)
      return {
        outOfCoverage: dOrig > OUT_OF_COVERAGE_M || dDest > OUT_OF_COVERAGE_M,
        crossCampus: false,
      }
    }

    const zOrig = findZoneForPoint(sg, orig.lng, orig.lat, ZONE_PAD_DEG)
    const zDest = findZoneForPoint(sg, dest.lng, dest.lat, ZONE_PAD_DEG)

    if (zOrig && zDest && zOrig.id !== zDest.id) {
      return { outOfCoverage: false, crossCampus: true }
    }

    const dOrig = distanceToCampusNetworkM(this.merged, orig.lng, orig.lat)
    const dDest = distanceToCampusNetworkM(this.merged, dest.lng, dest.lat)
    if (!zOrig || !zDest || dOrig > OUT_OF_COVERAGE_M || dDest > OUT_OF_COVERAGE_M) {
      return { outOfCoverage: true, crossCampus: false }
    }

    return { outOfCoverage: false, crossCampus: false }
  }

  /** Selecciona la entrada física óptima del destino para el handoff externo. */
  private selectHandoffEntrance(
    dest: ResolvedCoords,
    preferWheelchair: boolean,
  ): HandoffEntranceSelection {
    const bldgPortals = dest.buildingId
      ? (this.merged.portalsByBuilding.get(dest.buildingId) ?? [])
      : []
    const facPortals = dest.facultyId
      ? (this.merged.portalsByFaculty.get(dest.facultyId) ?? [])
      : []

    const isStreetEntrance = (p: PortalRecord) =>
      (p.portalKind === 'entrance' || p.portalKind === 'ramp') && p.streetConnected
    const isAnyStreetPortal = (p: PortalRecord) => p.streetConnected
    const isRealEntrance = (p: PortalRecord) =>
      p.portalKind === 'entrance' || p.portalKind === 'ramp'

    // Priorizar portales conectados a calle del edificio; si es un edificio interior
    // (como CK, V432-SE o V432-ASTRO) ampliar a los portales a calle de la facultad.
    // Sin grafo OSM (offline) conserva el mismo orden sobre entradas/rampas reales.
    const pool =
      firstNonEmpty(
        bldgPortals.filter(isStreetEntrance),
        facPortals.filter(isStreetEntrance),
        bldgPortals.filter(isAnyStreetPortal),
        facPortals.filter(isAnyStreetPortal),
        bldgPortals.filter(isRealEntrance),
        facPortals.filter(isRealEntrance),
        bldgPortals,
        facPortals,
      ) ?? []

    if (pool.length > 0) {
      const sorted = [...pool].sort((a, b) => {
        if (preferWheelchair && a.wheelchair !== b.wheelchair) return a.wheelchair ? -1 : 1
        const da = haversineMeters({ lat: dest.lat, lng: dest.lng }, { lat: a.lat, lng: a.lng })
        const db = haversineMeters({ lat: dest.lat, lng: dest.lng }, { lat: b.lat, lng: b.lng })
        return da - db
      })
      const best = sorted[0]
      const facId = best.facultyId ?? dest.facultyId
      const bldg = best.buildingId ? this.merged.buildingById.get(best.buildingId) : undefined
      const addr = resolveEntranceAddress(best, bldg, facId)
      return {
        title: best.label,
        address: addr,
        lngLat: [best.lng, best.lat],
        hasRamp: best.wheelchair,
        buildingId: best.buildingId,
        facultyId: facId,
        floor: best.floor,
        pinId: best.pinId,
      }
    }

    const addrEntry = dest.facultyId
      ? udpAddresses.find((a) => a.faculty === dest.facultyId)
      : undefined
    return {
      title: dest.label,
      address: addrEntry?.street ?? null,
      lngLat: [dest.lng, dest.lat],
      hasRamp: false,
      buildingId: dest.buildingId,
      facultyId: dest.facultyId,
      floor: dest.floor ?? GROUND_LEVEL,
      pinId: null,
    }
  }

  private buildHandoff(
    reason: 'out-of-coverage' | 'cross-campus',
    orig: ResolvedCoords,
    entrance: HandoffEntranceSelection,
  ): ExternalHandoff {
    return buildExternalHandoff({
      reason,
      originLat: orig.lat,
      originLng: orig.lng,
      entranceTitle: entrance.title,
      entranceAddress: entrance.address,
      entranceLngLat: entrance.lngLat,
      entranceHasRamp: entrance.hasRamp,
    })
  }

  /** Precalcula la guía interior desde la `handoffEntrance` hasta el destino final. */
  private computeIndoorTail(
    handoff: ExternalHandoff,
    entrance: HandoffEntranceSelection,
    destination: NavEndpoint,
    opts: ComputeRouteOptions,
  ): ComputedRoute | null {
    const destFacultyId =
      destination.kind === 'pin' ||
      destination.kind === 'building' ||
      destination.kind === 'area' ||
      destination.kind === 'faculty' ||
      destination.kind === 'coord'
        ? destination.facultyId
        : null

    // Propagar el `buildingId` real del portal de entrada elegido (ej. `E441`/`V432`),
    // nunca el del destino interior (`CK`), para no saltarse el tramo por el Patio.
    const entranceEp: NavEndpoint = entrance.pinId
      ? {
          kind: 'pin',
          pinId: entrance.pinId,
          label: handoff.entranceTitle,
          lat: handoff.entranceLngLat[1],
          lng: handoff.entranceLngLat[0],
          facultyId: entrance.facultyId ?? destFacultyId,
          buildingId: entrance.buildingId,
          floor: entrance.floor,
        }
      : {
          kind: 'coord',
          label: handoff.entranceTitle,
          lat: handoff.entranceLngLat[1],
          lng: handoff.entranceLngLat[0],
          facultyId: entrance.facultyId ?? destFacultyId,
          buildingId: entrance.buildingId,
          floor: entrance.floor,
        }

    const overlay = createQueryOverlay(this.merged, entranceEp, destination, null)
    const res = runAStar(overlay, 'fastest')
    if (!res || res.edges.length === 0) return null
    const destLabel = destination.kind === 'gps' ? 'Destino' : destination.label
    return this.assembleRoute(
      res,
      'fastest',
      'ok',
      overlay,
      handoff.entranceTitle,
      destLabel,
      opts,
    )
  }

  private assembleRoute(
    res: AStarResult,
    profile: NavProfile,
    status: ComputedRoute['status'],
    overlay: QueryOverlay,
    originLabel: string,
    destinationLabel: string,
    opts: ComputeRouteOptions,
  ): ComputedRoute {
    const { segments, edgeToSegment } = buildRouteSegments(res, overlay)
    const narrative = buildRouteNarrative({
      result: res,
      edgeToSegment,
      overlay,
      originLabel,
      destinationLabel,
      t: opts.t,
    })
    const track = buildUnifiedTrack(segments, narrative.steps, this.merged, profile)
    const geojson = buildRouteGeoJSON(segments, narrative.milestones)

    let outdoorMeters = 0
    let indoorMeters = 0
    let floorsTraversed = 0
    const facultySet = new Set<string>()
    const buildingSet = new Set<string>()

    for (const seg of segments) {
      if (seg.environment === 'outdoor') outdoorMeters += seg.distanceMeters
      else indoorMeters += seg.distanceMeters
      if (seg.floor !== null && seg.toFloor !== null && seg.floor !== seg.toFloor) {
        floorsTraversed += floorSpan(seg.floor, seg.toFloor)
      }
      if (seg.facultyId) facultySet.add(seg.facultyId)
      if (seg.buildingId) buildingSet.add(seg.buildingId)
    }

    const routeId = `${profile}:${res.nodeIds[0]}->${res.nodeIds[res.nodeIds.length - 1]}:${Math.round(res.totalDistanceMeters)}`

    return {
      id: routeId,
      profile,
      status,
      originLabel,
      destinationLabel,
      distanceMeters: Math.round(res.totalDistanceMeters),
      outdoorMeters: Math.round(outdoorMeters),
      indoorMeters: Math.round(indoorMeters),
      durationSeconds: Math.round(res.totalDurationSeconds),
      floorsTraversed,
      segments,
      milestones: narrative.milestones,
      steps: narrative.steps,
      stages: narrative.stages,
      accessibility: res.accessibility,
      shortcutLabel: narrative.shortcutLabel,
      bestEntrance: narrative.bestEntrance,
      touchedFacultyIds: [...facultySet],
      touchedBuildingIds: [...buildingSet],
      microaddress: narrative.microaddress,
      geojson,
      track,
    }
  }
}

export function createUnifiedCampusRouter(input: CampusGraphInput): UnifiedCampusRouter {
  return new UnifiedCampusRouter(input)
}

function computeComparisonDiff(
  fastest: ComputedRoute | null,
  accessible: ComputedRoute | null,
): RouteComparisonDiff {
  if (!accessible) {
    return {
      samePath: false,
      extraSeconds: 0,
      extraMeters: 0,
      usesElevator: false,
      usesRamp: false,
      summaryKey: 'blocked',
    }
  }
  if (!fastest) {
    return {
      samePath: false,
      extraSeconds: 0,
      extraMeters: 0,
      usesElevator: accessible.accessibility.usesElevator,
      usesRamp: accessible.accessibility.usesRamp,
      summaryKey: accessible.accessibility.usesElevator
        ? accessible.accessibility.usesRamp
          ? 'usesElevatorAndRamp'
          : 'usesElevator'
        : accessible.accessibility.usesRamp
          ? 'usesRamp'
          : 'same',
    }
  }

  const extraSeconds = Math.max(0, accessible.durationSeconds - fastest.durationSeconds)
  const extraMeters = Math.max(0, accessible.distanceMeters - fastest.distanceMeters)
  const usesElevator = accessible.accessibility.usesElevator
  const usesRamp = accessible.accessibility.usesRamp

  const sameGeom =
    Math.abs(accessible.distanceMeters - fastest.distanceMeters) <= 2 &&
    accessible.accessibility.usesElevator === fastest.accessibility.usesElevator &&
    accessible.accessibility.usesStairs === fastest.accessibility.usesStairs

  let summaryKey: RouteComparisonDiff['summaryKey']
  if (usesElevator && usesRamp) summaryKey = 'usesElevatorAndRamp'
  else if (usesElevator) summaryKey = 'usesElevator'
  else if (usesRamp) summaryKey = 'usesRamp'
  else if (sameGeom) summaryKey = 'same'
  else summaryKey = 'detourOnly'

  return {
    samePath: sameGeom,
    extraSeconds,
    extraMeters,
    usesElevator,
    usesRamp,
    summaryKey,
  }
}

function isSameLocation(
  a: NavEndpoint,
  b: NavEndpoint,
  ca: ResolvedCoords,
  cb: ResolvedCoords,
): boolean {
  if (a.kind === 'pin' && b.kind === 'pin' && a.pinId === b.pinId) return true
  if (a.kind === 'building' && b.kind === 'building' && a.buildingId === b.buildingId) return true
  if (a.kind === 'faculty' && b.kind === 'faculty' && a.facultyId === b.facultyId) return true
  if (a.kind === 'area' && b.kind === 'area' && a.areaId === b.areaId) return true

  const distM = haversineMeters({ lat: ca.lat, lng: ca.lng }, { lat: cb.lat, lng: cb.lng })
  if (distM >= 2.5) return false

  // Puntos distintos en el mismo edificio pero en distinta planta (ej. S3 → P5 o Kiosko P1 → Casino P2)
  // NO son el mismo lugar aunque compartan (lat, lng).
  const flA = ca.floor ?? GROUND_LEVEL
  const flB = cb.floor ?? GROUND_LEVEL
  if (flA !== flB) return false

  return ca.buildingId === cb.buildingId || ca.buildingId === null || cb.buildingId === null
}

function emptyComparison(computeTimeMs: number): RouteComparison {
  return {
    fastest: null,
    accessible: null,
    accessibleFallback: null,
    externalHandoff: null,
    indoorTailRoute: null,
    outOfCoverage: false,
    crossCampus: false,
    diff: {
      samePath: false,
      extraSeconds: 0,
      extraMeters: 0,
      usesElevator: false,
      usesRamp: false,
      summaryKey: 'blocked',
    },
    computeTimeMs,
  }
}

function firstNonEmpty<T>(...lists: T[][]): T[] | null {
  for (const list of lists) {
    if (list.length > 0) return list
  }
  return null
}

/**
 * Empareja la entrada elegida con la dirección exacta de su edificio (ej. `Vergara 432`
 * para `Entrada Vergara 432` en FIC, en lugar de caer siempre a `Av. Ejército Libertador 441`).
 */
function resolveEntranceAddress(
  portal: PortalRecord,
  building: Building | undefined,
  facultyId: string | null,
): string | null {
  const facEntries = facultyId
    ? udpAddresses.filter((a) => a.faculty === facultyId || a.parent === facultyId)
    : udpAddresses

  const haystack = ` ${[
    portal.label,
    building?.short_name ?? '',
    building?.name ?? '',
    ...(building?.aliases ?? []),
  ]
    .filter(Boolean)
    .map((s) => foldText(s).replace(/[^a-z0-9-]+/g, ' ').trim())
    .join(' ')} `

  const matchesStreet = (entry: (typeof udpAddresses)[number]): boolean => {
    const streetFold = foldText(entry.street)
      .replace(/^av\.\s*|^avenida\s*/i, '')
      .replace(/[^a-z0-9-]+/g, ' ')
      .trim()
    if (streetFold.length >= 4 && haystack.includes(` ${streetFold} `)) return true
    const streetNum = streetFold.match(/\b\d{2,4}\b/)?.[0]
    if (streetNum && haystack.includes(` ${streetNum} `)) {
      const words = streetFold.split(' ').filter((w) => w.length >= 4 && !/^\d+$/.test(w))
      if (words.some((w) => haystack.includes(` ${w.slice(0, 4)}`))) return true
    }
    return false
  }

  const matchesAlias = (entry: (typeof udpAddresses)[number]): boolean =>
    entry.aliases.some((alias) => {
      const token = foldText(alias).replace(/[^a-z0-9-]+/g, ' ').trim()
      return token.length >= 2 && haystack.includes(` ${token} `)
    })

  // 1. Coincidencia explícita de calle dentro de la facultad o sus sedes anexas (`parent`).
  const streetInFac = facEntries.find(matchesStreet)
  if (streetInFac) return streetInFac.street

  // 2. Coincidencia de código/alias de edificio (anexos `parent` antes que siglas generales).
  const unitAlias = facEntries.find((e) => e.parent === facultyId && matchesAlias(e))
  if (unitAlias) return unitAlias.street
  const facAlias = facEntries.find(matchesAlias)
  if (facAlias) return facAlias.street

  // 3. Si el título indica otra calle del catálogo (p. ej. acceso compartido por Ej. Libertador 333).
  const streetAny = udpAddresses.find(matchesStreet)
  if (streetAny) return streetAny.street

  // 4. Respaldo: dirección principal de la facultad.
  return facultyId ? (udpAddresses.find((a) => a.faculty === facultyId)?.street ?? null) : null
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}
