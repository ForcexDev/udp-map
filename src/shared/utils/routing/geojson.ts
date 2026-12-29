import type { Feature, FeatureCollection, LineString, Point } from 'geojson'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import type { RouteGeoJSONBundle, RouteMilestone, RouteSegment } from './types'

// ─────────────────────────────────────────────────────────────────────────────
// GeoJSON puro para pintar la ruta en MapLibre 2D/3D sin acoplar el motor al
// renderer. Separa tramos del piso activo vs otros pisos vs aproximados, y
// emite los puntos de hitos (entrada, rampa, ascensor, escalera, edificio).
// ─────────────────────────────────────────────────────────────────────────────

export function buildRouteGeoJSON(
  segments: readonly RouteSegment[],
  milestones: readonly RouteMilestone[],
): RouteGeoJSONBundle {
  let minLng = Infinity
  let minLat = Infinity
  let maxLng = -Infinity
  let maxLat = -Infinity

  const touch = ([lng, lat]: [number, number]) => {
    if (lng < minLng) minLng = lng
    if (lng > maxLng) maxLng = lng
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  }

  const lineFeatures: Feature<LineString>[] = []
  for (const seg of segments) {
    if (seg.coordinates.length < 2) continue
    for (const coord of seg.coordinates) touch(coord)
    lineFeatures.push({
      type: 'Feature',
      id: seg.index,
      properties: {
        id: seg.id,
        segmentIndex: seg.index,
        environment: seg.environment,
        mode: seg.mode,
        layerSource: seg.layerSource,
        confidence: seg.confidence,
        facultyId: seg.facultyId,
        buildingId: seg.buildingId,
        floor: seg.floor,
        toFloor: seg.toFloor,
        streetName: seg.streetName,
        areaName: seg.areaName,
        distanceMeters: seg.distanceMeters,
        stepFree: seg.stepFree,
        approximate: seg.approximate,
      },
      geometry: {
        type: 'LineString',
        coordinates: seg.coordinates.map(([lng, lat]) => [lng, lat]),
      },
    })
  }

  const milestoneFeatures: Feature<Point>[] = []
  for (const m of milestones) {
    touch(m.lngLat)
    milestoneFeatures.push({
      type: 'Feature',
      properties: {
        id: m.id,
        kind: m.kind,
        label: m.label,
        facultyId: m.facultyId,
        buildingId: m.buildingId,
        floor: m.floor,
        floorFrom: m.floorFrom ?? null,
        floorTo: m.floorTo ?? null,
        pinId: m.pinId ?? null,
        verified: m.verified,
        stepIndex: m.stepIndex,
      },
      geometry: {
        type: 'Point',
        coordinates: [m.lngLat[0], m.lngLat[1]],
      },
    })
  }

  if (!Number.isFinite(minLng)) {
    minLng = -70.66105
    maxLng = -70.66105
    minLat = -33.45276
    maxLat = -33.45276
  }

  return {
    lines: { type: 'FeatureCollection', features: lineFeatures },
    milestones: { type: 'FeatureCollection', features: milestoneFeatures },
    bounds: [
      [minLng, minLat],
      [maxLng, maxLat],
    ],
  }
}

export interface FloorSplitGeoJSON {
  /** Tramos exteriores + del piso activo que no son aproximados. */
  activeSolid: FeatureCollection<LineString>
  /** Tramos del piso activo (o exteriores) marcados como `approximate`. */
  activeApproximate: FeatureCollection<LineString>
  /** Tramos interiores de otras plantas (se dibujan punteados/atenuados en 2D). */
  otherFloors: FeatureCollection<LineString>
}

/**
 * Clasifica los tramos de una ruta respecto a `activeFloor` para las capas 2D:
 * - Si `activeFloor === null`, el piso visible por defecto es `GROUND_LEVEL` (1).
 * - Los tramos exteriores (`environment === 'outdoor'`) siempre están activos.
 * - Los tramos verticales se muestran activos si tocan el piso visible.
 */
export function splitRouteGeoJSONByFloor(
  segments: readonly RouteSegment[],
  activeFloor: number | null,
): FloorSplitGeoJSON {
  const targetFloor = activeFloor ?? GROUND_LEVEL
  const activeSolid: Feature<LineString>[] = []
  const activeApproximate: Feature<LineString>[] = []
  const otherFloors: Feature<LineString>[] = []

  for (const seg of segments) {
    if (seg.coordinates.length < 2) continue
    const feature: Feature<LineString> = {
      type: 'Feature',
      properties: {
        id: seg.id,
        segmentIndex: seg.index,
        environment: seg.environment,
        mode: seg.mode,
        floor: seg.floor,
        toFloor: seg.toFloor,
        buildingId: seg.buildingId,
        facultyId: seg.facultyId,
        approximate: seg.approximate,
      },
      geometry: {
        type: 'LineString',
        coordinates: seg.coordinates.map(([lng, lat]) => [lng, lat]),
      },
    }

    const isOutdoor = seg.environment === 'outdoor' || seg.floor === null
    const touchesTarget =
      isOutdoor ||
      seg.floor === targetFloor ||
      (seg.toFloor !== null && seg.toFloor === targetFloor)

    if (!touchesTarget) {
      otherFloors.push(feature)
    } else if (seg.approximate || seg.mode === 'approximate') {
      activeApproximate.push(feature)
    } else {
      activeSolid.push(feature)
    }
  }

  return {
    activeSolid: { type: 'FeatureCollection', features: activeSolid },
    activeApproximate: { type: 'FeatureCollection', features: activeApproximate },
    otherFloors: { type: 'FeatureCollection', features: otherFloors },
  }
}
