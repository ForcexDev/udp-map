import { isFixedInfraCategory } from '@/shared/data/campusData'
import type { Pin } from '@/shared/types/database'

// ─────────────────────────────────────────────────────────────────────────────
// Qué pines merecen estar en el mapa según lo cerca que se mira.
//
//   de lejos              lo que está pasando: eventos y reportes.
//   en una facultad       además sus lugares: entradas, casino, biblioteca.
//   en una de sus plantas además lo que solo sirve ahí: escaleras, baños, salas.
//
// Un ascensor visto desde la calle no orienta a nadie y tapa al evento de al
// lado. Se QUITAN y no se atenúan: el desvanecido ya significa «por vencer».
//
// Nada queda inalcanzable: lo elegido desde el buscador o un enlace, y lo que se
// pide con un filtro, se ve siempre.
// ─────────────────────────────────────────────────────────────────────────────

export interface PinDetailContext {
  /** Facultad en la que se está, según zoom y centro. */
  activeFacultyId: string | null
  activeFloor: number | null
  selectedPinId: string | null
  /** Facultades con plantas: solo en ellas se puede «entrar». */
  enterable: ReadonlySet<string>
  /** El mapa está a zoom de facultad, aunque no se haya entrado en ninguna. */
  near: boolean
  /** Hay un filtro puesto, o se elige un punto y conviene ver lo que ya existe. */
  showAll: boolean
}

function isFloorDetail(categoryId: string | null): boolean {
  return isFixedInfraCategory(categoryId) || categoryId === 'bano'
}

export function pinShownAtDetail(
  pin: Pick<Pin, 'id' | 'type' | 'category_id' | 'faculty_id'>,
  ctx: PinDetailContext,
): boolean {
  if (ctx.showAll || pin.id === ctx.selectedPinId) return true
  if (pin.type !== 'place') return true

  // Fuera de una facultad con plantas no hay piso que elegir: basta acercarse.
  if (pin.faculty_id === null || !ctx.enterable.has(pin.faculty_id)) return ctx.near
  if (pin.faculty_id !== ctx.activeFacultyId) return false
  return ctx.activeFloor !== null || !isFloorDetail(pin.category_id)
}
