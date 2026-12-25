import type { BuildingFloor } from '@/shared/types/database'
import { FLOOR_HEIGHT_M, levelIndex } from './projection'

// ─────────────────────────────────────────────────────────────────────────────
// Cotas y recuento de plantas compartidos entre `/admin/mapeo` y `/mapa`.
//
// Vive en `shared/utils/indoor/` para que `mapping`, `wayfinding` y `map` no
// se importen mutuamente. Incluye el desplazamiento vertical (`basementLift`)
// que sube subterráneos (-1, -2…) hasta z = 0 porque MapLibre no extruye bajo
// el suelo.
// ─────────────────────────────────────────────────────────────────────────────

/** Límites del formulario de edificio. */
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
 * Plantas que hay que crear y quitar para dejar el edificio con `above` pisos
 * (1…above) y `below` subterráneos (-1…-below). La planta 0 no existe.
 *
 * Una planta con áreas nunca se borra desde aquí: queda en `blocked`.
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

/** Altura de piso en el editor cuando el edificio no define `height_m`. */
export const DEFAULT_FLOOR_HEIGHT_M = 3.5
/** Grosor de cada losa en la vista apilada. */
export const SLAB_THICKNESS_M = 0.35

export interface FloorSlab {
  level: number
  base: number
  top: number
}

/**
 * Paso vertical de piso de un edificio. Si tiene `height_m > 0`, reparte esa
 * altura de manera simétrica entre sus plantas sobre el suelo; si no, usa el
 * respaldo indicado.
 */
export function floorStepM(
  levels: number[],
  buildingHeightM: number | null | undefined,
  fallbackStep = DEFAULT_FLOOR_HEIGHT_M,
): number {
  const above = levels.filter((l) => l > 0)
  const highest = above.length > 0 ? Math.max(...above) : 1
  if (buildingHeightM && Number.isFinite(buildingHeightM) && buildingHeightM > 0) {
    return buildingHeightM / highest
  }
  return fallbackStep
}

/** Elevación necesaria (en metros ≥ 0) para subir un subterráneo hasta z = 0. */
export function targetBasementLiftM(
  viewFloor: number | null,
  stepM: number,
  gap = 0,
): number {
  if (viewFloor === null || viewFloor >= 0) return 0
  return -levelIndex(viewFloor) * (stepM + gap)
}

export interface LevelElevation {
  level: number
  /** Base de la losa (en metros). */
  base: number
  /** Cara superior caminable de la losa. */
  top: number
  /** Separación vertical entre plantas (sin `gap`). */
  step: number
  /** false si la planta queda enterrada bajo z = 0 en el corte actual. */
  visible: boolean
}

/**
 * Cotas verticales para una lista de niveles (incluidos subterráneos).
 *
 * `liftM` se anima suavemente desde `0` hasta `targetBasementLiftM` cuando el
 * usuario baja a `-1` o `-2`, evitando que el subterráneo quede bajo tierra.
 */
export function computeLevelElevations(
  levels: number[],
  options: {
    buildingHeightM?: number | null
    gap?: number
    fallbackStep?: number
    liftM?: number
    slabThickness?: number
    /** `true` apoya la planta 1 en `[0, grosor]` (editor); `false` en `[surface - grosor, surface]` (escena pública). */
    slabAboveSurface?: boolean
  } = {},
): LevelElevation[] {
  const {
    buildingHeightM = null,
    gap = 0,
    fallbackStep = FLOOR_HEIGHT_M,
    liftM = 0,
    slabThickness = SLAB_THICKNESS_M,
    slabAboveSurface = false,
  } = options

  const sorted = [...new Set(levels)].sort((a, b) => levelIndex(a) - levelIndex(b))
  if (sorted.length === 0) return []

  const step = floorStepM(sorted, buildingHeightM, fallbackStep)
  const effectiveThickness = Math.min(slabThickness, step * 0.5)

  return sorted.map((level) => {
    const surface = levelIndex(level) * (step + gap) + liftM
    const visible = surface >= -0.05
    if (slabAboveSurface) {
      const base = Math.max(0, surface)
      return { level, base, top: base + effectiveThickness, step, visible }
    }
    return {
      level,
      base: surface - effectiveThickness,
      top: surface,
      step,
      visible,
    }
  })
}

/**
 * Losas de los pisos sobre el suelo (o también subterráneos cuando se elevan),
 * apiladas a intervalos iguales.
 */
export function floorSlabs(
  levels: number[],
  buildingHeightM: number | null,
  options?: { gap?: number; viewFloor?: number | null; includeBasements?: boolean },
): FloorSlab[] {
  const gap = options?.gap ?? 0
  const viewFloor = options?.viewFloor ?? null
  const includeBasements = options?.includeBasements ?? (viewFloor !== null && viewFloor < 0)
  const step = floorStepM(levels, buildingHeightM, DEFAULT_FLOOR_HEIGHT_M)
  const liftM = includeBasements ? targetBasementLiftM(viewFloor, step, gap) : 0
  const filtered = includeBasements ? levels : levels.filter((l) => l > 0)

  return computeLevelElevations(filtered, {
    buildingHeightM,
    gap,
    fallbackStep: DEFAULT_FLOOR_HEIGHT_M,
    liftM,
    slabThickness: SLAB_THICKNESS_M,
    slabAboveSurface: true,
  })
    .filter((e) => e.visible)
    .map(({ level, base, top }) => ({ level, base, top }))
}
