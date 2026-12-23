import type { Feature, FeatureCollection, Polygon, Position } from 'geojson'
import type { Area, Building, NavNodeRow } from '@/shared/types/database'
import {
  bandAround,
  clampToPolygon,
  closestPointOnPolygon,
  localProjection,
  metersBetween,
  openRing,
} from '@/shared/utils/geometry'
import { isCoreKind } from './areaStyles'

// Puertas y puentes del editor, como polígonos que MapLibre pueda extruir.

const DOOR_THICKNESS_M = 0.5
const DOOR_HEIGHT_M = 1.2
const BRIDGE_WIDTH_M = 1.4

/** El vano: una franja corta a lo largo del muro donde está la puerta. */
function doorPolygon(area: Area, at: Position, widthM: number): Polygon | null {
  const hit = closestPointOnPolygon(area.polygon, at)
  if (!hit) return null
  const ring = openRing(area.polygon.coordinates[0])
  const proj = localProjection(at[1], at[0])
  const from = proj.toXY(ring[hit.edgeIndex])
  const to = proj.toXY(ring[(hit.edgeIndex + 1) % ring.length])
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const dx = ((to.x - from.x) / length) * (widthM / 2)
  const dy = ((to.y - from.y) / length) * (widthM / 2)
  return bandAround(
    proj.toPosition({ x: -dx, y: -dy }),
    proj.toPosition({ x: dx, y: dy }),
    DOOR_THICKNESS_M,
  )
}

/**
 * Las puertas y, cuando la de un ascensor o escalera queda fuera del edificio,
 * el puente que la une con el piso.
 *
 * `active` marca lo que es de la planta que se está viendo: en plano solo se
 * pinta eso.
 */
export function doorFeatures(
  doors: NavNodeRow[],
  areas: Area[],
  buildings: Building[],
  floorTop: (buildingId: string, floor: number) => number | undefined,
  isActive: (door: NavNodeRow) => boolean,
  isHidden: (door: NavNodeRow) => boolean,
): FeatureCollection {
  const features: Feature<Polygon>[] = []
  for (const door of doors) {
    const area = areas.find((a) => a.id === door.area_id)
    if (!area || door.building_id === null || door.floor === null || isHidden(door)) continue
    const at: Position = [door.lng, door.lat]
    const top = floorTop(door.building_id, door.floor)
    const base = top ?? 0
    const active = isActive(door)

    const building = buildings.find((b) => b.id === door.building_id)
    if (building && isCoreKind(area.kind)) {
      const edge = clampToPolygon(building.footprint, at)
      if (metersBetween(at, edge) > 0.3) {
        features.push({
          type: 'Feature',
          properties: { active, color: '#78716C', base: Math.max(0, base - 0.3), top: base + 0.15 },
          geometry: bandAround(at, edge, BRIDGE_WIDTH_M),
        })
      }
    }

    // Las puertas de otras plantas no se dibujan: se verían a través de las losas.
    const shape = active ? doorPolygon(area, at, door.width_m ?? 0.9) : null
    if (shape) {
      features.push({
        type: 'Feature',
        properties: { active, color: '#FACC15', base, top: base + DOOR_HEIGHT_M },
        geometry: shape,
      })
    }
  }
  return { type: 'FeatureCollection', features }
}
