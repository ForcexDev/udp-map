import type { BuildingFloor } from '@/shared/types/database'

// ─────────────────────────────────────────────────────────────────────────────
// Cuántos pisos y subterráneos tiene un edificio, en vez de agregarlos de a uno.
//
// Los botones del árbol siguen existiendo para el caso raro (una planta
// suelta, un entrepiso con nombre). Esto cubre el común: «tiene 5 pisos y un
// subterráneo» se escribe una vez al crear el edificio.
// ─────────────────────────────────────────────────────────────────────────────

/** Límites del formulario. Ningún edificio del campus se acerca a ellos. */
export const MAX_FLOORS_ABOVE = 40
export const MAX_FLOORS_BELOW = 10

export interface FloorCounts {
  above: number
  below: number
}

/** Pisos sobre el suelo y subterráneos que tiene hoy un edificio. */
export function countFloors(levels: number[]): FloorCounts {
  return {
    above: levels.filter((l) => l > 0).length,
    below: levels.filter((l) => l < 0).length,
  }
}

/**
 * Plantas que hay que crear y quitar para que el edificio quede con `above`
 * pisos (1…above) y `below` subterráneos (-1…-below). La planta 0 no existe.
 *
 * Una planta con áreas NO se quita nunca desde aquí: va a `blocked`. Borrarla
 * se lleva sus salas en cascada, y bajar un número en un formulario no es un
 * gesto que avise de eso. Se quita desde el árbol, que pide confirmación
 * diciendo cuántas áreas se pierden.
 */
export function planFloors(
  existing: Pick<BuildingFloor, 'level'>[],
  counts: FloorCounts,
  areasOnLevel: (level: number) => number,
): { add: number[]; remove: number[]; blocked: number[] } {
  const above = clamp(counts.above, 1, MAX_FLOORS_ABOVE)
  const below = clamp(counts.below, 0, MAX_FLOORS_BELOW)

  const wanted = new Set<number>()
  for (let l = 1; l <= above; l++) wanted.add(l)
  for (let l = 1; l <= below; l++) wanted.add(-l)

  const have = new Set(existing.map((f) => f.level))
  const add = [...wanted].filter((l) => !have.has(l)).sort((a, b) => a - b)
  const extra = [...have].filter((l) => !wanted.has(l)).sort((a, b) => a - b)

  return {
    add,
    remove: extra.filter((l) => areasOnLevel(l) === 0),
    blocked: extra.filter((l) => areasOnLevel(l) > 0),
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

/** Altura de piso cuando el edificio no tiene altura propia (`height_m`). */
export const DEFAULT_FLOOR_HEIGHT_M = 3.5
/** Grosor de cada losa en la vista apilada. */
export const SLAB_THICKNESS_M = 0.35

export interface FloorSlab {
  level: number
  base: number
  top: number
}

/**
 * Losas de los pisos sobre el suelo, apiladas a intervalos iguales.
 *
 * Con altura del edificio, el intervalo es esa altura repartida entre los
 * pisos: el último queda bajo el techo y no por encima. Sin altura, cada piso
 * mide `DEFAULT_FLOOR_HEIGHT_M`. Los subterráneos no se dibujan: MapLibre no
 * extruye bajo el suelo, y una losa negativa se aplastaría en la planta baja.
 */
export function floorSlabs(levels: number[], buildingHeightM: number | null): FloorSlab[] {
  const above = [...new Set(levels.filter((l) => l > 0))].sort((a, b) => a - b)
  if (above.length === 0) return []
  const highest = above[above.length - 1]
  const step =
    buildingHeightM && buildingHeightM > 0 ? buildingHeightM / highest : DEFAULT_FLOOR_HEIGHT_M
  return above.map((level) => {
    const base = (level - 1) * step
    return { level, base, top: base + Math.min(SLAB_THICKNESS_M, step * 0.5) }
  })
}
