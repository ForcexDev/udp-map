import type { Polygon, Position } from 'geojson'
import { metersBetween, openRing, polygonFromRing } from '@/shared/utils/geometry'
import { DEFAULT_FLOOR_HEIGHT_M } from './floorPlan'

// Peldaños y descansos de una escalera, como losas que MapLibre pueda extruir.
// El diseño se guarda en `areas.custom_kind`.

export type StairDesign = 'u' | 'recta'

export interface StairPiece {
  polygon: Polygon
  base: number
  top: number
}

const STEPS_PER_FLIGHT = 7
const THICKNESS_M = 0.2

/** null si la huella no es un cuadrilátero: entonces se pinta como cubo. */
export function stairPieces(
  polygon: Polygon,
  heightM: number,
  design: StairDesign,
): StairPiece[] | null {
  const ring = openRing(polygon.coordinates[0] ?? [])
  if (ring.length !== 4) return null
  const [p0, p1, p2, p3] = ring
  // `u` corre por el lado largo y `v` por el corto.
  const alongFirst = metersBetween(p0, p1) >= metersBetween(p1, p2)
  const [a, b, c, d] = alongFirst ? [p0, p1, p2, p3] : [p1, p2, p3, p0]
  const lerp = (from: Position, to: Position, t: number): Position => [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
  ]
  const at = (u: number, v: number) => lerp(lerp(a, b, u), lerp(d, c, u), v)

  const pieces: StairPiece[] = []
  const slab = (u0: number, u1: number, v0: number, v1: number, top: number) =>
    pieces.push({
      polygon: polygonFromRing([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]),
      base: Math.max(0, top - THICKNESS_M),
      top: Math.max(THICKNESS_M, top),
    })
  const flight = (u0: number, u1: number, v0: number, v1: number, z0: number, z1: number) => {
    for (let i = 0; i < STEPS_PER_FLIGHT; i++) {
      const from = u0 + ((u1 - u0) * i) / STEPS_PER_FLIGHT
      const to = u0 + ((u1 - u0) * (i + 1)) / STEPS_PER_FLIGHT
      slab(from, to, v0, v1, z0 + ((z1 - z0) * (i + 1)) / STEPS_PER_FLIGHT)
    }
  }

  const storeys = Math.max(1, Math.round(heightM / DEFAULT_FLOOR_HEIGHT_M))
  const rise = heightM / storeys
  for (let s = 0; s < storeys; s++) {
    const z = s * rise
    const half = z + rise / 2
    if (design === 'u') {
      // Sube por un lado, descanso al fondo y vuelve por el otro.
      flight(0.2, 0.8, 0, 0.48, z, half)
      slab(0.8, 1, 0, 1, half)
      flight(0.8, 0.2, 0.52, 1, half, z + rise)
      slab(0, 0.2, 0, 1, z + rise)
    } else {
      // Recta con descanso al medio; cada piso va en sentido contrario.
      const u = (t: number) => (s % 2 === 0 ? t : 1 - t)
      flight(u(0), u(0.4), 0, 1, z, half)
      slab(u(0.4), u(0.6), 0, 1, half)
      flight(u(0.6), u(1), 0, 1, half, z + rise)
    }
  }
  return pieces
}
