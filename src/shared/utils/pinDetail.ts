import type { Pin } from '@/shared/types/database'
import { GROUND_LEVEL, pinCoversFloor } from '@/shared/utils/floorVisibility'

// ═════════════════════════════════════════════════════════════════════════════
// CONFIGURACIÓN DE VISIBILIDAD DE PINES POR ZOOM (LOD)
//
// Edita estos números o mueve una categoría de lista para ajustar cuándo
// aparece cada tipo de pin (aplica por igual en 2D y 3D).
//
// Histéresis (`PIN_LOD_HYSTERESIS`): evita parpadeos al rozar un umbral. Un
// nivel entra al llegar a `z` y solo sale al bajar de `z - PIN_LOD_HYSTERESIS`.
//
// Regla de `CLAUDE.md`: los pines fuera del nivel actual se QUITAN del mapa,
// nunca se atenúan con opacidad (el desvanecido significa «por vencer»).
// ═════════════════════════════════════════════════════════════════════════════

/** Banda de histéresis en unidades de zoom entre entrar y salir de un nivel. */
export const PIN_LOD_HYSTERESIS = 0.3

export const PIN_LOD_ZOOM = {
  /** Tier 1 — Campus / vista general (cubre vista amplia ~15.4 y DEFAULT_ZOOM 16.3). */
  campus: 15.2,
  /** Tier 2 — Manzana / facultad (alineado con nombres de edificios y outdoor a 17.0). */
  faculty: 17.0,
  /** Tier 3 — Edificio / circulación y utilidades (alineado con áreas exteriores a 17.4). */
  building: 17.5,
  /** Tier 4 — Detalle interior en recintos sin selector de plantas (< 2 pisos o sin facultad). */
  detail: 18.0,
  /**
   * Pines en la calle / fuera de facultades (`faculty_id === null`, categorías no
   * interiores). En `0` se ven siempre; sube este valor para ocultarlos de lejos.
   */
  street: 0,
} as const

/**
 * Categorías agrupadas por nivel de detalle.
 * - Los eventos (`type === 'event'`) son Tier 0: visibles a cualquier zoom.
 * - `otro` depende del tipo: `place` entra en Tier 2 (`faculty`) y `report` en Tier 3 (`building`).
 */
export const PIN_LOD_CATEGORIES = {
  /** Tier 1 (Campus): hitos clave que orientan desde lejos. */
  campus: new Set<string>(['entrada', 'casino', 'biblioteca', 'deporte']),
  /** Tier 2 (Manzana / facultad): servicios de facultad y avisos de acceso/calle. */
  faculty: new Set<string>([
    'comida',
    'bicicletero',
    'ping-pong',
    'easter-egg',
    'incidencia',
    'food-truck',
  ]),
  /**
   * Tier 3 (Edificio — circulación y accesibilidad): visibles incluso en «Todo»
   * cuando tocan planta baja/exterior o son multipiso (`floor: -3..5`); los
   * exclusivos de pisos altos o subterráneos esperan a elegir esa planta.
   */
  circulation: new Set<string>(['rampa', 'escalera', 'ascensor']),
  /** Tier 3 (Edificio — utilidades finas y reportes cotidianos). */
  building: new Set<string>([
    'computacion',
    'microondas',
    'agua',
    'impresora',
    'enchufe',
    'sala-libre',
    'ayudantia',
    'estudio',
    'objeto-perdido',
    'objeto-encontrado',
    'silencio',
  ]),
  /**
   * Tier 4 (Alta densidad por planta): en facultades con ≥ 2 pisos esperan a
   * que se elija planta; en recintos de 0–1 piso entran al zoom `detail`.
   */
  floorOnly: new Set<string>(['sala', 'bano']),
} as const

/**
 * Nivel discreto de detalle por zoom:
 * - `0`: Ciudad / inter-campus (solo eventos + calle si `street <= 0`)
 * - `1`: Campus / vista general
 * - `2`: Manzana / facultad
 * - `3`: Edificio / circulación y utilidades
 * - `4`: Detalle interior en recintos sin selector de plantas
 */
export type PinLodTier = 0 | 1 | 2 | 3 | 4

export interface PinLodState {
  tier: PinLodTier
  /** ¿Se muestran los pines callejeros (`faculty_id === null`, no interiores)? */
  street: boolean
}

export interface PinDetailContext {
  /** Nivel de detalle derivado del zoom actual con histéresis (`nextPinLodState`). */
  lodState: PinLodState
  /** Facultad cuyo selector de plantas está activo (solo para contexto de piso). */
  activeFacultyId: string | null
  /** Planta elegida en `activeFacultyId`, o `null` («Todo»). */
  activeFloor: number | null
  selectedPinId: string | null
  /**
   * Facultades con ≥ 2 plantas distintas (coincide con cuando existe `FloorSelector`).
   * Solo en ellas se retienen `sala` y `bano` interiores hasta elegir planta.
   */
  multiFloorFaculties: ReadonlySet<string>
  /**
   * Facultades que ya tienen perímetro trazado (`faculty.polygon !== null`).
   * Evita dibujar pines ancla legacy (`type: 'place', category_id: null`) encima
   * de su etiqueta de facultad.
   */
  tracedFaculties?: ReadonlySet<string>
  /** Hay un filtro puesto, se ubica/mueve un pin o se planifica una ruta. */
  showAll: boolean
}

const TIER_ENTER: readonly number[] = [
  PIN_LOD_ZOOM.campus,
  PIN_LOD_ZOOM.faculty,
  PIN_LOD_ZOOM.building,
  PIN_LOD_ZOOM.detail,
]

/** Calcula el estado inicial de LOD para un zoom concreto (sin estado previo). */
export function initialPinLodState(zoom: number): PinLodState {
  return nextPinLodState(zoom, { tier: 0, street: false })
}

/**
 * Avanza o retrocede el estado discreto de LOD aplicando histéresis.
 * Devuelve la misma referencia si nada cambió, para evitar renders en React.
 */
export function nextPinLodState(zoom: number, current: PinLodState): PinLodState {
  let tier: number = current.tier
  while (tier < TIER_ENTER.length) {
    const enter = TIER_ENTER[tier]
    if (enter === undefined || zoom < enter) break
    tier += 1
  }
  while (tier > 0) {
    const enter = TIER_ENTER[tier - 1]
    if (enter === undefined || enter <= 0 || zoom >= enter - PIN_LOD_HYSTERESIS) break
    tier -= 1
  }
  const nextTier = tier as PinLodTier
  const street =
    PIN_LOD_ZOOM.street <= 0
      ? true
      : zoom >=
        (current.street ? PIN_LOD_ZOOM.street - PIN_LOD_HYSTERESIS : PIN_LOD_ZOOM.street)
  if (nextTier === current.tier && street === current.street) return current
  return { tier: nextTier, street }
}

/** ¿Es un pin callejero (fuera de facultad y sin planta interior) de categoría orientadora? */
function isStreetPin(
  pin: Pick<Pin, 'type' | 'category_id' | 'faculty_id' | 'floor'>,
): boolean {
  if (pin.faculty_id !== null || pin.floor !== null) return false
  const cat = pin.category_id
  if (cat === null) return false
  if (PIN_LOD_CATEGORIES.campus.has(cat) || PIN_LOD_CATEGORIES.faculty.has(cat)) return true
  return cat === 'otro' && pin.type === 'place'
}

export function pinShownAtDetail(
  pin: Pick<Pin, 'id' | 'type' | 'category_id' | 'faculty_id' | 'floor' | 'floor_to'>,
  ctx: PinDetailContext,
): boolean {
  // Nada queda inalcanzable: seleccionado, filtrado, colocación o selección de ruta.
  if (ctx.showAll || pin.id === ctx.selectedPinId) return true

  // Tier 0: eventos visibles a cualquier zoom.
  if (pin.type === 'event') return true

  const cat = pin.category_id

  // Pines ancla legacy de facultad (`place` sin categoría): en facultades ya
  // trazadas duplican el perímetro y su etiqueta, así que se omiten salvo filtro/selección.
  if (pin.type === 'place' && cat === null) {
    if (pin.faculty_id !== null && ctx.tracedFaculties?.has(pin.faculty_id)) return false
    const onActiveFloor =
      ctx.activeFloor !== null &&
      pin.faculty_id !== null &&
      pin.faculty_id === ctx.activeFacultyId
    return onActiveFloor || ctx.lodState.tier >= 2
  }

  // Atajo de planta activa: elegir un piso en la facultad activa desbloquea de
  // inmediato todos los niveles (2–4) para esa facultad; `pinVisibleOnFloor`
  // recorta después a la planta concreta.
  if (
    ctx.activeFloor !== null &&
    pin.faculty_id !== null &&
    pin.faculty_id === ctx.activeFacultyId
  ) {
    return true
  }

  // Pines callejeros (fuera de facultades, no interiores): orientan desde lejos.
  if (isStreetPin(pin) && ctx.lodState.street) return true

  // Tier 1 — Campus / vista general.
  if (cat !== null && PIN_LOD_CATEGORIES.campus.has(cat)) {
    return ctx.lodState.tier >= 1
  }

  // Tier 2 — Manzana / facultad.
  if (cat !== null && PIN_LOD_CATEGORIES.faculty.has(cat)) {
    return ctx.lodState.tier >= 2
  }
  if (cat === 'otro' && pin.type === 'place') {
    return ctx.lodState.tier >= 2
  }

  // Tier 3 — Circulación y accesibilidad (`rampa`, `escalera`, `ascensor`).
  if (cat !== null && PIN_LOD_CATEGORIES.circulation.has(cat)) {
    if (ctx.lodState.tier < 3) return false
    if (pin.faculty_id !== null && ctx.multiFloorFaculties.has(pin.faculty_id)) {
      return pin.floor === null || pinCoversFloor(pin, GROUND_LEVEL)
    }
    return true
  }

  // Tier 3 — Utilidades finas y reportes cotidianos.
  if (cat !== null && PIN_LOD_CATEGORIES.building.has(cat)) {
    return ctx.lodState.tier >= 3
  }
  if (cat === 'otro' && pin.type === 'report') {
    return ctx.lodState.tier >= 3
  }

  // Tier 4 — Alta densidad por planta (`sala`, `bano`).
  if (cat !== null && PIN_LOD_CATEGORIES.floorOnly.has(cat)) {
    // Un baño exterior (`floor: null`) no se apila entre plantas: entra en Tier 3.
    if (cat === 'bano' && pin.floor === null) return ctx.lodState.tier >= 3
    if (pin.faculty_id !== null && ctx.multiFloorFaculties.has(pin.faculty_id)) {
      return false
    }
    return ctx.lodState.tier >= 4
  }

  // Respaldo seguro para categorías futuras aún no clasificadas.
  return pin.type === 'place' ? ctx.lodState.tier >= 2 : ctx.lodState.tier >= 3
}
