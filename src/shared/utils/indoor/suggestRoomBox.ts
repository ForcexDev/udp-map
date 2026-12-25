import type { Polygon, Position } from 'geojson'
import type { Area, AreaKind } from '@/shared/types/database'
import {
  clampToPolygon,
  grainAngle,
  localProjection,
  openRing,
  polygonCentroid,
  rectangleFrom,
  type XY,
} from '@/shared/utils/geometry'

// ─────────────────────────────────────────────────────────────────────────────
// Sugerencia geométrica ACOTADA (determinista, sin IA) de una caja 2D para una
// sala, laboratorio, casino o baño a partir del pin que puso un estudiante.
//
// Regla anti-bloque-gigante:
//   - Dos vecinos cerca en un eje (separación ≤ max)  → 'between' (encaja exacto)
//   - Solo un borde cercano (ej. ventana/sala)         → 'anchored' (pega y usa default)
//   - Sin vecinos cercanos                             → 'default' (cuadradito base)
//
// Las áreas exteriores (`building_id === null`) nunca cuentan como vecinos.
// ─────────────────────────────────────────────────────────────────────────────

export interface RoomSizePreset {
  defaultW: number
  defaultH: number
  maxW: number
  maxH: number
  areaKind: AreaKind
}

export const ROOM_SIZE_PRESETS: Record<string, RoomSizePreset> = {
  sala: { defaultW: 6, defaultH: 5, maxW: 9, maxH: 7, areaKind: 'other' },
  computacion: { defaultW: 8, defaultH: 6, maxW: 11, maxH: 8, areaKind: 'lab' },
  casino: { defaultW: 9, defaultH: 7, maxW: 14, maxH: 10, areaKind: 'cafeteria' },
  biblioteca: { defaultW: 9, defaultH: 7, maxW: 14, maxH: 10, areaKind: 'other' },
  bano: { defaultW: 3.5, defaultH: 3, maxW: 5, maxH: 4, areaKind: 'service' },
}

export interface RoomBoxSuggestion {
  anchor: Position
  widthM: number
  heightM: number
  rotationRad: number
  /** Punto medio de la pared recomendada para la puerta (mirando al pasillo). */
  doorAt: Position | null
  fit: 'between' | 'anchored' | 'default'
}

function rotate(p: XY, rad: number): XY {
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
}

/**
 * Distancia positiva desde el origen `(0, 0)` a lo largo del eje dado hacia un
 * segmento `a → b` en coordenadas locales rotadas (`dir = (+1, 0)`, etc.).
 */
function raySegmentDistance(
  axis: 'x' | 'y',
  sign: 1 | -1,
  a: XY,
  b: XY,
  bandHalfWidth: number,
): number | null {
  const p = axis === 'x' ? a.x : a.y
  const q = axis === 'x' ? b.x : b.y
  const op = axis === 'x' ? a.y : a.x
  const oq = axis === 'x' ? b.y : b.x

  // El segmento tiene que cruzar (o rozar) la franja perpendicular al rayo.
  if (Math.min(op, oq) > bandHalfWidth || Math.max(op, oq) < -bandHalfWidth) return null

  // Si es paralelo al eje transversal, el cruce queda en su coordenada directa.
  if (Math.abs(oq - op) < 1e-6) {
    const t = Math.min(p * sign, q * sign)
    return t > 0.05 ? t : null
  }

  // Punto sobre el segmento más cercano a la coordenada transversal 0.
  const tCross = Math.max(0, Math.min(1, -op / (oq - op)))
  const along = (p + (q - p) * tCross) * sign
  return along > 0.05 ? along : null
}

function resolveAxisSpan(
  negDist: number | null,
  posDist: number | null,
  defLen: number,
  maxLen: number,
): { min: number; max: number; fit: 'between' | 'anchored' | 'default' } {
  const minLen = Math.max(1.5, defLen * 0.4)
  const nearNeg = negDist !== null && negDist <= maxLen ? negDist : null
  const nearPos = posDist !== null && posDist <= maxLen ? posDist : null

  if (nearNeg !== null && nearPos !== null) {
    const span = nearNeg + nearPos
    if (span >= minLen && span <= maxLen) {
      return { min: -nearNeg, max: nearPos, fit: 'between' }
    }
    // Si entre los dos muros cabe demasiado espacio, nos pegamos al más cercano.
    if (nearNeg <= nearPos) {
      return { min: -nearNeg, max: -nearNeg + defLen, fit: 'anchored' }
    }
    return { min: nearPos - defLen, max: nearPos, fit: 'anchored' }
  }

  if (nearNeg !== null) {
    return { min: -nearNeg, max: -nearNeg + defLen, fit: 'anchored' }
  }
  if (nearPos !== null) {
    return { min: nearPos - defLen, max: nearPos, fit: 'anchored' }
  }
  return { min: -defLen / 2, max: defLen / 2, fit: 'default' }
}

/** Ángulo dominante del edificio o de las salas ya trazadas en esa planta. */
function dominantRotation(buildingFootprint: Polygon | null, sameFloorAreas: Area[]): number {
  const source =
    buildingFootprint && openRing(buildingFootprint.coordinates[0] ?? []).length >= 2
      ? openRing(buildingFootprint.coordinates[0])
      : sameFloorAreas[0]
        ? openRing(sameFloorAreas[0].polygon.coordinates[0] ?? [])
        : []
  return source.length >= 2 ? grainAngle(source) : 0
}

export function suggestRoomBox(params: {
  pin: Position
  categoryId: string | null
  buildingFootprint: Polygon | null
  buildingId: string | null
  floor: number | null
  areas: Area[]
}): RoomBoxSuggestion {
  const { pin, categoryId, buildingFootprint, buildingId, floor, areas } = params
  const preset = ROOM_SIZE_PRESETS[categoryId ?? ''] ?? ROOM_SIZE_PRESETS.sala

  // Solo áreas interiores de la misma planta y edificio (nunca exteriores).
  const neighbors = areas.filter(
    (a) =>
      a.building_id !== null &&
      a.floor !== null &&
      (buildingId === null || a.building_id === buildingId) &&
      (floor === null || a.floor === floor),
  )

  const rotationRad = dominantRotation(buildingFootprint, neighbors)
  const proj = localProjection(pin[1], pin[0])
  const toLocal = (pos: Position) => rotate(proj.toXY(pos), -rotationRad)
  const toWorld = (p: XY) => proj.toPosition(rotate(p, rotationRad))

  const obstacles: Polygon[] = [
    ...(buildingFootprint ? [buildingFootprint] : []),
    ...neighbors.map((a) => a.polygon),
  ]

  let negX: number | null = null
  let posX: number | null = null
  let negY: number | null = null
  let posY: number | null = null
  const updateMin = (cur: number | null, next: number | null) =>
    next === null ? cur : cur === null ? next : Math.min(cur, next)

  for (const poly of obstacles) {
    const ring = openRing(poly.coordinates[0] ?? []).map(toLocal)
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      negX = updateMin(negX, raySegmentDistance('x', -1, a, b, 0.75))
      posX = updateMin(posX, raySegmentDistance('x', 1, a, b, 0.75))
      negY = updateMin(negY, raySegmentDistance('y', -1, a, b, 0.75))
      posY = updateMin(posY, raySegmentDistance('y', 1, a, b, 0.75))
    }
  }

  const spanX = resolveAxisSpan(negX, posX, preset.defaultW, preset.maxW)
  const spanY = resolveAxisSpan(negY, posY, preset.defaultH, preset.maxH)
  const fit: RoomBoxSuggestion['fit'] =
    spanX.fit === 'between' || spanY.fit === 'between'
      ? 'between'
      : spanX.fit === 'anchored' || spanY.fit === 'anchored'
        ? 'anchored'
        : 'default'

  const widthM = Math.max(1.5, spanX.max - spanX.min)
  const heightM = Math.max(1.5, spanY.max - spanY.min)
  let anchor = toWorld({ x: spanX.min, y: spanY.min })
  if (buildingFootprint) {
    const clamped = clampToPolygon(buildingFootprint, anchor)
    if (clamped !== anchor) {
      // Si el ancla asomó, intentamos centrar el rectángulo sobre el pin.
      anchor = toWorld({ x: -widthM / 2, y: -heightM / 2 })
      anchor = clampToPolygon(buildingFootprint, anchor)
    }
  }

  // Puerta sugerida: punto medio del borde más cercano a un pasillo o hall.
  const box = rectangleFrom(anchor, widthM, heightM, rotationRad)
  const boxRing = openRing(box.coordinates[0] ?? [])
  const midpoints: Position[] = boxRing.map((p, i) => {
    const q = boxRing[(i + 1) % boxRing.length]
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
  })
  const corridors = neighbors.filter((a) => a.kind === 'corridor' || a.kind === 'hall')
  let doorAt: Position | null = midpoints[0] ?? null
  if (corridors.length > 0 && midpoints.length > 0) {
    let bestD = Infinity
    for (const mid of midpoints) {
      const mLocal = proj.toXY(mid)
      for (const corr of corridors) {
        const cLocal = proj.toXY(polygonCentroid(corr.polygon))
        const d = Math.hypot(cLocal.x - mLocal.x, cLocal.y - mLocal.y)
        if (d < bestD) {
          bestD = d
          doorAt = mid
        }
      }
    }
  } else if (buildingFootprint && midpoints.length > 0) {
    const bCenter = proj.toXY(polygonCentroid(buildingFootprint))
    let bestD = Infinity
    for (const mid of midpoints) {
      const mLocal = proj.toXY(mid)
      const d = Math.hypot(bCenter.x - mLocal.x, bCenter.y - mLocal.y)
      if (d < bestD) {
        bestD = d
        doorAt = mid
      }
    }
  }

  return { anchor, widthM, heightM, rotationRad, doorAt, fit }
}
