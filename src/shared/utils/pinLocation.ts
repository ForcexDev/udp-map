import type { Pin } from '@/shared/types/database'
import { floorRangesOverlap } from './floorVisibility'

type PinLocation = Pick<
  Pin,
  'id' | 'lat' | 'lng' | 'floor' | 'floor_to' | 'is_permanent' | 'expires_at'
>

/**
 * Indica si unas coordenadas exactas ya pertenecen a un pin vigente cuya
 * planta (o rango multipiso) se solapa con el nuevo. Los pines expirados no
 * reservan la ubicación.
 *
 * La planta forma parte de la identidad del sitio: una impresora en el piso 2 y
 * otra en el 3 de la misma esquina son dos cosas distintas, no un duplicado.
 */
export function isPinLocationOccupied(
  pins: PinLocation[],
  lat: number,
  lng: number,
  floor: number | null,
  excludePinId?: string | null,
  now = Date.now(),
  floorTo: number | null = null,
): boolean {
  return pins.some(
    (pin) =>
      pin.id !== excludePinId &&
      pin.lat === lat &&
      pin.lng === lng &&
      floorRangesOverlap(pin, { floor, floor_to: floorTo }) &&
      (pin.is_permanent || !pin.expires_at || new Date(pin.expires_at).getTime() > now),
  )
}
