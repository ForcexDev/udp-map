import type { Feature, FeatureCollection, Polygon, Position } from 'geojson'
import type { Area, Building, NavNodeRow } from '@/shared/types/database'
import {
  bandAround,
  clampToPolygon,
  closestPointOnPolygon,
  cutHoles,
  localProjection,
  metersBetween,
  openRing,
  polygonFromRing,
  polygonIntersectionAreaM2,
} from '@/shared/utils/geometry'
import { DEFAULT_FLOOR_HEIGHT_M, floorSlabs } from './floorLayout'

// ─────────────────────────────────────────────────────────────────────────────
// Geometría 3D pura para escaleras, ascensores, puertas/puentes y huecos en
// losas. Compartida por `/admin/mapeo` y el mapa público `/mapa` para que los
// dos pinten exactamente la misma estructura escalada al área 2D trazada.
// ─────────────────────────────────────────────────────────────────────────────

export type StairDesign = 'u' | 'recta'

/** `turn` va de 0 a 3: por qué extremo arranca y por qué lado. */
export function parseStair(value: string | null | undefined): {
  design: StairDesign
  turn: number
} {
  const [name, turn] = (value ?? '').split(':')
  return { design: name === 'recta' ? 'recta' : 'u', turn: Number(turn) % 4 || 0 }
}

export const stairValue = (design: StairDesign, turn: number) =>
  turn ? `${design}:${turn}` : design

export interface StairPiece {
  polygon: Polygon
  base: number
  top: number
  color?: string
  /** Mantiene su color propio incluso cuando el área está seleccionada (p. ej. puerta). */
  keepColor?: boolean
}

export interface ElevatorConfig {
  floorsAbove: number
  floorsBelow: number
  doorSide: 0 | 1 | 2 | 3 | null
}

/**
 * Configuración de un ascensor guardada en `areas.custom_kind`: `e:<pisos>:<subt>[:<lado>]`.
 * Sin formato previo (ascensores antiguos), parte con 2 pisos y sin lado de puerta elegido.
 */
export function parseElevator(value: string | null | undefined): ElevatorConfig {
  const parts = (value ?? '').split(':')
  if (parts[0] !== 'e') return { floorsAbove: 2, floorsBelow: 0, doorSide: null }
  const above = Math.max(1, Math.min(40, Number(parts[1]) || 2))
  const below = Math.max(0, Math.min(10, Number(parts[2]) || 0))
  const sideRaw = parts[3]
  const sideNum = sideRaw !== undefined && sideRaw !== '' ? Number(sideRaw) : NaN
  const doorSide =
    Number.isInteger(sideNum) && sideNum >= 0 && sideNum <= 3
      ? (sideNum as 0 | 1 | 2 | 3)
      : null
  return { floorsAbove: above, floorsBelow: below, doorSide }
}

export function elevatorValue(
  floorsAbove: number,
  floorsBelow: number,
  doorSide: number | null,
): string {
  const above = Math.max(1, Math.min(40, Math.trunc(floorsAbove) || 1))
  const below = Math.max(0, Math.min(10, Math.trunc(floorsBelow) || 0))
  return doorSide !== null && doorSide >= 0 && doorSide <= 3
    ? `e:${above}:${below}:${doorSide}`
    : `e:${above}:${below}`
}

/** Punto medio del lado elegido para la puerta del ascensor. */
export function elevatorDoorPoint(polygon: Polygon, doorSide: number): Position | null {
  const ring = openRing(polygon.coordinates[0] ?? [])
  if (ring.length < 4) return null
  const a = ring[doorSide % ring.length]
  const b = ring[(doorSide + 1) % ring.length]
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
}

/**
 * Volumen del ascensor con losas por piso, pilares en las esquinas y cabina,
 * escalado dinámicamente al cuadrilátero trazado en 2D.
 *
 * Si se pasa `floors` (cotas reales con `gap` incluido), las losas y puertas
 * siguen cada planta; si además se pasa `maxTop`, se recorta al piso activo
 * para no sobresalir sobre los pisos ocultos.
 */
export function elevatorPieces(
  polygon: Polygon,
  heightM: number,
  floorsAbove: number,
  floors: number[] = [],
  doorSide: number | null = null,
  options?: { baseZ?: number; maxTop?: number },
): StairPiece[] | null {
  const ring = openRing(polygon.coordinates[0] ?? [])
  if (ring.length !== 4) return null
  const [a, b, c, d] = ring
  const lerp = (from: Position, to: Position, t: number): Position => [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
  ]
  const quad = (u0: number, u1: number, v0: number, v1: number) => {
    const at = (u: number, v: number) => lerp(lerp(a, b, u), lerp(d, c, u), v)
    return polygonFromRing([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)])
  }

  const baseZ = Math.max(0, options?.baseZ ?? 0)
  const highestStop = floors.length > 0 ? Math.max(...floors) : heightM
  const totalTop = Math.max(
    baseZ + 0.35,
    options?.maxTop !== undefined ? options.maxTop : Math.max(heightM, highestStop),
  )

  const pieces: StairPiece[] = []
  const pillar = 0.14
  for (const [u0, u1] of [
    [0, pillar],
    [1 - pillar, 1],
  ]) {
    for (const [v0, v1] of [
      [0, pillar],
      [1 - pillar, 1],
    ]) {
      pieces.push({ polygon: quad(u0, u1, v0, v1), base: baseZ, top: totalTop, color: '#5B21B6' })
    }
  }

  // Cabina interior para que el cubo se lea de inmediato como ascensor.
  pieces.push({
    polygon: quad(0.24, 0.76, 0.24, 0.76),
    base: baseZ + 0.15,
    top: Math.min(totalTop, baseZ + 2.4),
    color: '#C4B5FD',
  })

  const slabs =
    floors.length > 0
      ? floors
          .filter((top) => top >= baseZ - 0.05 && top <= totalTop + 0.05)
          .map((top) => ({ base: Math.max(baseZ, top - 0.3), top: Math.min(totalTop, top) }))
      : floorSlabs(
          Array.from({ length: Math.max(1, floorsAbove) }, (_, i) => i + 1),
          heightM,
        )
          .filter((s) => s.top <= totalTop + 0.05)
          .map((s) => ({ base: Math.max(baseZ, s.base), top: Math.min(totalTop, s.top) }))

  const doorQuad =
    doorSide === 0
      ? quad(0.25, 0.75, 0, 0.1)
      : doorSide === 1
        ? quad(0.9, 1, 0.25, 0.75)
        : doorSide === 2
          ? quad(0.25, 0.75, 0.9, 1)
          : doorSide === 3
            ? quad(0, 0.1, 0.25, 0.75)
            : null

  for (const slab of slabs) {
    pieces.push({
      polygon: quad(0.05, 0.95, 0.05, 0.95),
      base: slab.base,
      top: slab.top,
      color: '#7C3AED',
    })
    if (doorQuad) {
      const doorTop = Math.min(totalTop, slab.top + 1.1)
      if (doorTop > slab.top) {
        pieces.push({
          polygon: doorQuad,
          base: slab.top,
          top: doorTop,
          color: '#FACC15',
          keepColor: true,
        })
      }
    }
  }

  // Tapa superior del cubo.
  pieces.push({
    polygon: quad(0, 1, 0, 1),
    base: Math.max(baseZ, totalTop - 0.25),
    top: totalTop,
    color: '#5B21B6',
  })

  return pieces
}

const STEPS_PER_FLIGHT = 7
const THICKNESS_M = 0.2

/** null si la huella no es un cuadrilátero: entonces se pinta como prisma simple. */
export function stairPieces(
  polygon: Polygon,
  heightM: number,
  design: StairDesign,
  turn = 0,
  /** Alturas de las plantas del edificio conectado (con `gap` si aplica). */
  floors: number[] = [],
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
  const flipU = turn === 1 || turn === 2
  const flipV = turn >= 2
  const at = (u: number, v: number) => {
    const x = flipU ? 1 - u : u
    return lerp(lerp(a, b, x), lerp(d, c, x), flipV ? 1 - v : v)
  }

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
  const stops =
    floors.length >= 2
      ? [...floors].sort((x, y) => x - y)
      : Array.from({ length: storeys + 1 }, (_, i) => (heightM * i) / storeys)

  if (floors.length >= 2) slab(0, 0.2, 0, 1, stops[0])
  for (let s = 0; s < stops.length - 1; s++) {
    const z = stops[s]
    const rise = stops[s + 1] - z
    const half = z + rise / 2
    if (design === 'u') {
      flight(0.2, 0.8, 0, 0.48, z, half)
      slab(0.8, 1, 0, 1, half)
      flight(0.8, 0.2, 0.52, 1, half, z + rise)
      slab(0, 0.2, 0, 1, z + rise)
    } else {
      const u = (t: number) => (s % 2 === 0 ? t : 1 - t)
      flight(u(0), u(0.4), 0, 1, z, half)
      slab(u(0.4), u(0.6), 0, 1, half)
      flight(u(0.6), u(1), 0, 1, half, z + rise)
    }
  }
  return pieces
}

/**
 * Recorta agujeros en una losa SOLO para los núcleos que realmente se solapan
 * con la huella del edificio. Los núcleos adyacentes por fuera (como los de E441)
 * se ignoran para evitar huecos rotos en el borde.
 */
export function safeCutHoles(footprint: Polygon, cores: Polygon[]): Polygon {
  const inside = cores.filter((core) => polygonIntersectionAreaM2(footprint, core) > 0.25)
  return inside.length > 0 ? cutHoles(footprint, inside) : footprint
}

// ── Puertas y puentes ───────────────────────────────────────────────────────

const DOOR_THICKNESS_M = 0.5
const DOOR_HEIGHT_M = 1.2
const BRIDGE_WIDTH_M = 1.4

/** El vano: una franja corta a lo largo del muro donde está la puerta. */
export function doorPolygon(area: Pick<Area, 'polygon'>, at: Position, widthM: number): Polygon | null {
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
 */
export function doorFeatures(
  doors: NavNodeRow[],
  areas: Area[],
  buildings: Building[],
  floorTop: (buildingId: string, floor: number) => number | undefined,
  isActive: (door: NavNodeRow) => boolean,
  isHidden: (door: NavNodeRow) => boolean,
  isCoreArea: (kind: Area['kind']) => boolean = (kind) =>
    kind === 'elevator' || kind === 'stairs',
): FeatureCollection {
  const features: Feature<Polygon>[] = []
  for (const door of doors) {
    const area = areas.find((a) => a.id === door.area_id)
    if (!area || door.building_id === null || door.floor === null || isHidden(door)) continue
    const at: Position = [door.lng, door.lat]
    const top = floorTop(door.building_id, door.floor)
    if (top === undefined) continue
    const base = top
    const active = isActive(door)

    const building = buildings.find((b) => b.id === door.building_id)
    if (building && isCoreArea(area.kind)) {
      const edge = clampToPolygon(building.footprint, at)
      if (metersBetween(at, edge) > 0.3) {
        features.push({
          type: 'Feature',
          properties: { active, color: '#78716C', base: Math.max(0, base - 0.3), top: base + 0.15 },
          geometry: bandAround(at, edge, BRIDGE_WIDTH_M),
        })
      }
    }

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
