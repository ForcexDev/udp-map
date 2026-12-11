import type { Polygon, Position } from 'geojson'
import { metersBetween, openRing, polygonFromRing } from '@/shared/utils/geometry'
import { DEFAULT_FLOOR_HEIGHT_M, floorSlabs } from './floorPlan'

// Peldaños y descansos de una escalera, como losas que MapLibre pueda extruir.
// El diseño y la orientación se guardan en `areas.custom_kind`: `u`, `recta:2`…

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
 * en lugar de un bloque sólido.
 */
export function elevatorPieces(
  polygon: Polygon,
  heightM: number,
  floorsAbove: number,
  floors: number[] = [],
  doorSide: number | null = null,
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
      pieces.push({ polygon: quad(u0, u1, v0, v1), base: 0, top: heightM, color: '#5B21B6' })
    }
  }

  // Cabina interior para que el cubo se lea de inmediato como ascensor.
  pieces.push({
    polygon: quad(0.24, 0.76, 0.24, 0.76),
    base: 0.15,
    top: Math.min(heightM, 2.4),
    color: '#C4B5FD',
  })

  // Losas por piso igual que un edificio; si está conectado, usa sus alturas.
  const slabs =
    floors.length > 0
      ? floors.map((top) => ({ base: Math.max(0, top - 0.3), top }))
      : floorSlabs(
          Array.from({ length: Math.max(1, floorsAbove) }, (_, i) => i + 1),
          heightM,
        )
  // Marca visual de la puerta en cada piso sobre el lado elegido.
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
      pieces.push({
        polygon: doorQuad,
        base: slab.top,
        top: Math.min(heightM, slab.top + 1.1),
        color: '#FACC15',
        keepColor: true,
      })
    }
  }

  // Tapa superior del cubo.
  pieces.push({
    polygon: quad(0, 1, 0, 1),
    base: Math.max(0, heightM - 0.25),
    top: heightM,
    color: '#5B21B6',
  })

  return pieces
}

const STEPS_PER_FLIGHT = 7
const THICKNESS_M = 0.2

/** null si la huella no es un cuadrilátero: entonces se pinta como cubo. */
export function stairPieces(
  polygon: Polygon,
  heightM: number,
  design: StairDesign,
  turn = 0,
  /** Alturas de las plantas del edificio conectado; los descansos caen en ellas. */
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
  // Los cuatro giros son las dos puntas por los dos lados.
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

  // Sin edificio conectado, pisos iguales repartidos en la altura.
  const storeys = Math.max(1, Math.round(heightM / DEFAULT_FLOOR_HEIGHT_M))
  const stops =
    floors.length >= 2
      ? floors
      : Array.from({ length: storeys + 1 }, (_, i) => (heightM * i) / storeys)
  // El descanso de la planta de más abajo.
  if (floors.length >= 2) slab(0, 0.2, 0, 1, stops[0])
  for (let s = 0; s < stops.length - 1; s++) {
    const z = stops[s]
    const rise = stops[s + 1] - z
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
