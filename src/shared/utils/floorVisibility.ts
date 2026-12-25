// ─────────────────────────────────────────────────────────────────────────────
// Qué se ve cuando hay una planta activa (y lógica común de pines multipiso).
//
// La planta es un contexto de FACULTAD, no de edificio. Elegir "piso 2" quiere
// decir "enséñame el segundo piso de esta facultad": el de todos sus edificios
// a la vez, no el de uno solo. Un edificio que no tenga ese piso simplemente no
// aporta nada, que es distinto de esconderse.
//
// Un pin multipiso (`floor`..`floor_to`, p. ej. Casino Biblioteca en -2 y -1 o
// un ascensor de S1 a 5) aparece en TODOS los pisos dentro de su rango y solo
// UNA vez en vista «Todo», conservando una única conversación, fotos y votos.
// ─────────────────────────────────────────────────────────────────────────────

/** La planta baja. El 0 no existe: la baja es el 1 y el primer subterráneo, -1. */
export const GROUND_LEVEL = 1

/**
 * Orden horizontal de pisos para barras de pastillas (izquierda → derecha):
 * primero los pisos sobre nivel del suelo en orden ascendente (`1, 2, 3…`) y
 * luego los subterráneos bajando desde la calle (`-1, -2, -3…`, es decir
 * `S1, S2, S3`).
 *
 * Así la barra arranca en `P1` en lugar de llenar el inicio con `S3, S2, S1`.
 * El selector vertical `FloorSelector` conserva su orden físico de ascensor.
 */
export function compareHorizontalFloor(a: number, b: number): number {
  const aPositive = a > 0
  const bPositive = b > 0
  if (aPositive !== bPositive) return aPositive ? -1 : 1
  return aPositive ? a - b : b - a
}

export interface FloorScoped {
  faculty_id: string | null
  floor: number | null
  floor_to?: number | null
}

/**
 * Normaliza un par `(floor, floorTo)`:
 * - `floor === null` → exterior, limpia `floorTo` a `null`.
 * - `floorTo === floor` → colapsa a un solo piso (`floorTo: null`).
 * - `floorTo < floor` → ordena los extremos (`floor < floorTo`).
 */
export function normalizeFloorRange(
  floor: number | null,
  floorTo?: number | null,
): { floor: number | null; floorTo: number | null } {
  if (floor === null) return { floor: null, floorTo: null }
  if (floorTo === null || floorTo === undefined || floorTo === floor) {
    return { floor, floorTo: null }
  }
  return floorTo < floor ? { floor: floorTo, floorTo: floor } : { floor, floorTo }
}

/** ¿Cubre este pin la planta indicada? (El 0 no existe y nunca coincide.) */
export function pinCoversFloor(
  pin: { floor: number | null; floor_to?: number | null },
  targetFloor: number,
): boolean {
  if (targetFloor === 0) return false
  if (pin.floor === null) return targetFloor === GROUND_LEVEL
  const { floor, floorTo } = normalizeFloorRange(pin.floor, pin.floor_to)
  if (floor === null) return targetFloor === GROUND_LEVEL
  if (floorTo === null) return targetFloor === floor
  return targetFloor >= floor && targetFloor <= floorTo
}

/** ¿Se solapan dos pines en planta? Exterior choca con exterior; rangos por intervalo cerrado. */
export function floorRangesOverlap(
  a: { floor: number | null; floor_to?: number | null },
  b: { floor: number | null; floor_to?: number | null },
): boolean {
  const na = normalizeFloorRange(a.floor, a.floor_to)
  const nb = normalizeFloorRange(b.floor, b.floor_to)
  if (na.floor === null && nb.floor === null) return true
  if (na.floor === null || nb.floor === null) return false
  const aHi = na.floorTo ?? na.floor
  const bHi = nb.floorTo ?? nb.floor
  return na.floor <= bHi && nb.floor <= aHi
}

/**
 * Planta más natural al abrir un pin desde búsqueda o enlace:
 * - Si abarca la planta baja (`1`), abre en `1`.
 * - Si es un rango de subterráneos (p. ej. `-2` a `-1`), abre en el más cercano
 *   a la calle (`-1`).
 * - Si es de pisos altos (p. ej. `2` a `4`), abre en el extremo inferior (`2`).
 */
export function preferredPinFloor(pin: {
  floor: number | null
  floor_to?: number | null
}): number | null {
  const { floor, floorTo } = normalizeFloorRange(pin.floor, pin.floor_to)
  if (floor === null) return null
  if (floorTo === null) return floor
  if (floor <= GROUND_LEVEL && floorTo >= GROUND_LEVEL) return GROUND_LEVEL
  return floorTo < 0 ? floorTo : floor
}

function shortFloorToken(level: number): string {
  return level < 0 ? `S${Math.abs(level)}` : String(level)
}

/**
 * Insignia compacta para la esquina del marcador:
 * - Un piso: `S1`, `2`
 * - Dos o más subterráneos: `S2-1` (4 caracteres, no tapa el icono)
 * - Otros rangos: `1-5`, `S1-4`
 */
export function pinFloorBadge(floor: number | null, floorTo?: number | null): string | null {
  const { floor: lo, floorTo: hi } = normalizeFloorRange(floor, floorTo)
  if (lo === null) return null
  if (hi === null) return shortFloorToken(lo)
  if (lo < 0 && hi < 0) return `S${Math.abs(lo)}-${Math.abs(hi)}`
  return `${shortFloorToken(lo)}-${shortFloorToken(hi)}`
}

/**
 * Texto legible para fichas y breadcrumbs:
 * - Un piso: usa `labelOf(level)` (respeta etiquetas personalizadas como «Zócalo»).
 * - Dos subterráneos seguidos (`-2` y `-1`): `Subt. 1 y 2`.
 * - Más subterráneos (`-3` a `-1`): `Subt. 1 a 3`.
 * - Dos pisos seguidos (`2` y `3`): `Pisos 2 y 3`.
 * - Más pisos (`1` a `5`): `Pisos 1 a 5`.
 * - Cruza planta baja (`-1` a `4`): `Subt. 1 a Piso 4`.
 */
export function formatFloorRange(
  floor: number | null,
  floorTo: number | null | undefined,
  labelOf: (level: number) => string,
): string | null {
  const { floor: lo, floorTo: hi } = normalizeFloorRange(floor, floorTo)
  if (lo === null) return null
  if (hi === null) return labelOf(lo)
  if (lo < 0 && hi < 0) {
    const topSub = Math.abs(hi)
    const botSub = Math.abs(lo)
    return hi - lo === 1 ? `Subt. ${topSub} y ${botSub}` : `Subt. ${topSub} a ${botSub}`
  }
  if (lo > 0 && hi > 0) {
    return hi - lo === 1 ? `Pisos ${lo} y ${hi}` : `Pisos ${lo} a ${hi}`
  }
  return `Subt. ${Math.abs(lo)} a Piso ${hi}`
}

/**
 * ¿Se ve este pin con la planta activa puesta?
 *
 * Un pin sin planta es de exterior —una entrada, un food truck, el bicicletero—
 * y cuenta como planta baja: a ras de suelo se ve junto con los del piso 1, y
 * desde el segundo hacia arriba desaparece, porque desde el segundo piso el
 * patio no es contexto, es ruido.
 *
 * Los pines de OTRAS facultades no se tocan: la planta activa describe una
 * facultad concreta y no tiene por qué vaciar el resto del mapa.
 */
export function pinVisibleOnFloor(
  pin: FloorScoped,
  activeFacultyId: string | null,
  activeFloor: number | null,
): boolean {
  if (activeFloor === null || activeFacultyId === null) return true
  if (pin.faculty_id !== activeFacultyId) return true
  return pinCoversFloor(pin, activeFloor)
}

interface AreaScoped {
  faculty_id: string
  building_id: string | null
  floor: number | null
}

/**
 * ¿Se ve esta área?
 *
 * Las áreas exteriores —patio, cancha, bicicletero— se ven SIEMPRE, en todas
 * las plantas y a todos los zooms. Son suelo, no una planta: si el patio se
 * apaga al subir al segundo piso, el mapa pierde la referencia de dónde está
 * parado el edificio.
 *
 * Sin planta activa, cada edificio enseña la suya por defecto. Enseñarlas todas
 * superpuestas dibujaría el interior de cuatro pisos uno encima de otro.
 */
export function areaVisibleOnFloor(
  area: AreaScoped,
  activeFacultyId: string | null,
  activeFloor: number | null,
  defaultFloorOf: (buildingId: string) => number | undefined,
): boolean {
  if (area.building_id === null) return true
  if (activeFloor === null || area.faculty_id !== activeFacultyId) {
    return area.floor === defaultFloorOf(area.building_id)
  }
  return area.floor === activeFloor
}
