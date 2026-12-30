import { useSyncExternalStore } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { initialPinLodState, nextPinLodState, type PinLodState } from '@/shared/utils/pinDetail'

// ─────────────────────────────────────────────────────────────────────────────
// La instancia del mapa público, para quien pinta encima sin ser `MapView`.
//
// La navegación interior dibuja capas, mueve la cámara y coloca etiquetas en
// cada frame. Pasar eso por props re-renderizaría la pantalla del mapa sesenta
// veces por segundo, e importar de `features/map` añadiría otro ciclo entre
// dominios. `MapView` publica aquí el mapa y avisa cada vez que termina de
// cargar un estilo, porque `setStyle` (el modo oscuro) borra las capas propias.
// ─────────────────────────────────────────────────────────────────────────────

let current: MapLibreMap | null = null
let styleEpoch = 0
let lodState: PinLodState = initialPinLodState(16.3)
const listeners = new Set<() => void>()
const lodListeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function notifyLod() {
  for (const listener of lodListeners) listener()
}

export function publishMap(map: MapLibreMap | null): void {
  current = map
  if (map === null) styleEpoch = 0
  notify()
}

/** Lo llama `MapView` al terminar cada 'style.load', con sus capas ya creadas. */
export function markMapStyleLoaded(): void {
  styleEpoch += 1
  notify()
}

/**
 * Actualiza el nivel discreto de detalle de pines según el zoom actual del mapa.
 * Con histéresis: solo notifica a `MapView` e `IndoorScene` al cruzar de banda,
 * nunca en cada frame de un gesto de zoom.
 */
export function updateMapLodZoom(zoom: number, reset = false): void {
  const next = reset ? initialPinLodState(zoom) : nextPinLodState(zoom, lodState)
  if (next.tier === lodState.tier && next.street === lodState.street) return
  lodState = next
  notifyLod()
}

export function currentMap(): MapLibreMap | null {
  return current
}

/**
 * ¿Acepta capas el estilo ahora mismo? Entre un `setStyle` y su 'style.load' el
 * mapa lanza una excepción, y dentro de un efecto eso desmonta la pantalla.
 * Quien se retire aquí no pierde nada: la carga sube la época y lo repite.
 *
 * No es `isStyleLoaded()`, que también da false mientras quedan teselas.
 */
export function canPaint(map: MapLibreMap): boolean {
  return Boolean(map.getStyle())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function subscribeLod(listener: () => void): () => void {
  lodListeners.add(listener)
  return () => lodListeners.delete(listener)
}

/**
 * Cuántos estilos se han cargado en el mapa actual (0 = ninguno todavía). Un
 * efecto que dependa de esto vuelve a crear sus capas tras un `setStyle`.
 */
export function useMapStyleEpoch(): number {
  return useSyncExternalStore(subscribe, () => styleEpoch)
}

/** Estado discreto de LOD de pines compartido entre 2D (`MapView`) y 3D (`IndoorScene`). */
export function useMapLodState(): PinLodState {
  return useSyncExternalStore(subscribeLod, () => lodState)
}
