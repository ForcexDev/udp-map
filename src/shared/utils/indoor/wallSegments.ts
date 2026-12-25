import type { Polygon, Position } from 'geojson'
import { bandAround, localProjection, openRing } from '@/shared/utils/geometry'
import { closestOnSegment, dist } from './projection'
import type { NavNode, Vec2 } from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Corte de muros en los vanos de puerta. Compartido por `/mapa` (escena 3D) y
// `/admin/mapeo` (puerta arrastrable que abre la pared en vivo).
// ─────────────────────────────────────────────────────────────────────────────

/** Una puerta a esta distancia de un borde corta ese muro. */
export const DOOR_ON_WALL_M = 0.35

/** Los bordes de un recinto, con un corte en cada puerta que cae sobre ellos. */
export function wallSegments(ring: Vec2[], doors: Pick<NavNode, 'kind' | 'p' | 'widthM'>[]): [Vec2, Vec2][] {
  const walls: [Vec2, Vec2][] = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const length = dist(a, b)
    if (length < 1e-6) continue
    const cuts: [number, number][] = []
    for (const door of doors) {
      const { point, f } = closestOnSegment(door.p, a, b)
      if (dist(point, door.p) > DOOR_ON_WALL_M) continue
      const half = (door.widthM ?? 0.9) / 2 / length
      cuts.push([Math.max(0, f - half), Math.min(1, f + half)])
    }
    cuts.sort((x, y) => x[0] - y[0])
    let from = 0
    const at = (f: number) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })
    for (const [start, end] of cuts) {
      if (start > from) walls.push([at(from), at(start)])
      from = Math.max(from, end)
    }
    if (from < 1) walls.push([at(from), at(1)])
  }
  return walls
}

/**
 * Convierte un polígono GeoJSON y sus puertas (`[lng, lat]`) en polígonos de
 * muro listos para `fill-extrusion` en MapLibre.
 */
export function areaWallPolygons(
  polygon: Polygon,
  doors: { lng: number; lat: number; width_m?: number | null }[],
  thicknessM = 0.18,
): Polygon[] {
  const rawRing = openRing(polygon.coordinates[0] ?? [])
  if (rawRing.length < 3) return []
  const proj = localProjection(rawRing[0][1], rawRing[0][0])
  const ring = rawRing.map((pos) => proj.toXY(pos))
  const doorNodes = doors.map((d) => ({
    kind: 'door' as const,
    p: proj.toXY([d.lng, d.lat]),
    widthM: d.width_m ?? 0.9,
  }))
  return wallSegments(ring, doorNodes).map(([a, b]) =>
    bandAround(proj.toPosition(a) as Position, proj.toPosition(b) as Position, thicknessM),
  )
}
