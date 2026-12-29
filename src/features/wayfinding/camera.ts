import type { JumpToOptions, Map as MapLibreMap, PaddingOptions } from 'maplibre-gl'
import { bearingOf, zMeters, type LocalPlane } from '@/shared/utils/indoor/projection'
import type { Pose } from '@/shared/utils/indoor/track'
import type { UnifiedPose } from '@/shared/utils/routing'

// ─────────────────────────────────────────────────────────────────────────────
// La cámara de la navegación.
//
// Trampas de MapLibre 5 que ya costaron tiempo en el prototipo:
//   · `centerClampedToGround` tiene que estar apagado mientras se navega en 3D:
//     si no, la cámara se clava al suelo y no puede centrarse en un piso 5.
//   · `easeTo` ignora `elevation`; solo `jumpTo` la respeta. Para volar suave a
//     una planta alta, se aplican encuadre y altura juntos.
//   · No usar `map.setPadding()` para la hoja: corta el `easeTo` en curso cada
//     vez que la hoja cambia de alto. El padding va en cada llamada.
// ─────────────────────────────────────────────────────────────────────────────

const WALK_ZOOM_3D = 20
const WALK_ZOOM_2D_INDOOR = 19.4
const WALK_ZOOM_2D_OUTDOOR = 18.2
const WALK_PITCH = 50
/** En escalera y ascensor la cámara se aleja un poco para que se vea el núcleo. */
const CORE_ZOOM = 19.2
const CORE_PITCH = 45
/** Cuánto se acerca el rumbo de la cámara al de la marcha por segundo. */
const BEARING_RATE = 2.6
const ZOOM_RATE = 2
/** La cámara mira a la altura de los ojos, no a los pies. */
const EYE_M = 0.8

/** El hueco que deja la hoja vieja: abajo en móvil, a la derecha en escritorio. */
export function sheetPadding(sheet: HTMLElement | null): PaddingOptions {
  const padding = { top: 40, bottom: 40, left: 24, right: 24 }
  if (!sheet) return padding
  const rect = sheet.getBoundingClientRect()
  if (window.innerWidth >= 640) padding.right = Math.max(40, window.innerWidth - rect.left + 16)
  else padding.bottom = Math.max(40, window.innerHeight - rect.top + 12)
  return padding
}

export interface NavPaddingRefs {
  mode: 'planning' | 'active'
  headerEl?: HTMLElement | null
  sheetEl?: HTMLElement | null
  leftPanelEl?: HTMLElement | null
  bottomBarEl?: HTMLElement | null
}

/**
 * Calcula el padding real del mapa midiendo `getBoundingClientRect()` de la UI
 * visible, diferenciando móvil (header + sheet/bar) y escritorio (panel izq.
 * `w-[388px]` + riel derecho de controles).
 */
export function measureNavPadding({
  mode,
  headerEl,
  sheetEl,
  leftPanelEl,
  bottomBarEl,
}: NavPaddingRefs): PaddingOptions {
  if (typeof window === 'undefined') {
    return { top: 48, bottom: 48, left: 32, right: 32 }
  }
  const vw = window.innerWidth || 1024
  const vh = window.innerHeight || 768
  const isDesktop = vw >= 640

  const clampPair = (a: number, b: number, maxSum: number): [number, number] => {
    const sum = a + b
    if (sum <= maxSum || sum <= 0) return [Math.round(a), Math.round(b)]
    const scale = maxSum / sum
    return [Math.round(a * scale), Math.round(b * scale)]
  }

  if (isDesktop) {
    if (mode === 'planning') {
      const panelRect = leftPanelEl?.getBoundingClientRect()
      const panelRight =
        panelRect && panelRect.width > 0 ? panelRect.right + 28 : 388 + 44
      const [left, right] = clampPair(panelRight, 76, Math.max(160, vw - 180))
      return { top: 44, bottom: 44, left, right }
    }
    // En modo `active` de escritorio, el banner y la barra viven a la izquierda (w-[400px]).
    if (vw >= 900) {
      const bannerRect = headerEl?.getBoundingClientRect()
      const leftWidth =
        bannerRect && bannerRect.width > 0 ? bannerRect.right + 28 : 400 + 44
      const [left, right] = clampPair(leftWidth, 76, Math.max(160, vw - 220))
      return { top: 44, bottom: 44, left, right }
    }
    const headerRect = headerEl?.getBoundingClientRect()
    const bottomRect = bottomBarEl?.getBoundingClientRect()
    const rawTop = headerRect && headerRect.height > 0 ? headerRect.bottom + 24 : 132
    const rawBottom =
      bottomRect && bottomRect.height > 0 ? vh - bottomRect.top + 24 : 108
    const [top, bottom] = clampPair(rawTop, rawBottom, Math.max(160, vh - 160))
    return { top, bottom, left: 32, right: 76 }
  }

  // Móvil (< 640px)
  const headerRect = headerEl?.getBoundingClientRect()
  if (mode === 'planning') {
    const sheetRect = sheetEl?.getBoundingClientRect()
    const rawTop = headerRect && headerRect.height > 0 ? headerRect.bottom + 20 : 148
    const visibleSheetH =
      sheetRect && sheetRect.height > 0 ? Math.max(0, vh - sheetRect.top) : Math.round(vh * 0.34)
    const rawBottom = Math.min(vh * 0.45, Math.max(180, visibleSheetH)) + 20
    const [top, bottom] = clampPair(rawTop, rawBottom, Math.max(160, vh - 180))
    return { top, bottom, left: 28, right: 28 }
  }

  const bottomRect = bottomBarEl?.getBoundingClientRect()
  const rawTop = headerRect && headerRect.height > 0 ? headerRect.bottom + 20 : 128
  const rawBottom = bottomRect && bottomRect.height > 0 ? vh - bottomRect.top + 20 : 104
  const [top, bottom] = clampPair(rawTop, rawBottom, Math.max(160, vh - 180))
  return { top, bottom, left: 28, right: 28 }
}

/** Encuadra el interior con su elevación en una sola actualización. */
export function easeCamera(map: MapLibreMap, options: JumpToOptions, elevation: number): void {
  // Cambiar la elevación en cada frame cancela el easeTo de MapLibre.
  // Primero encuadramos la ruta; la altura del centro se aplica en el mismo salto.
  map.jumpTo({ ...options, elevation })
}

export interface FollowState {
  bearing: number | null
  zoom: number | null
  pitch: number | null
}

export function newFollowState(): FollowState {
  return { bearing: null, zoom: null, pitch: null }
}

/**
 * Un frame de cámara que sigue a la figura clásica (hoja heredada).
 */
export function followPose(
  map: MapLibreMap,
  pose: Pose,
  plane: LocalPlane,
  gap: number,
  state: FollowState,
  dt: number,
  padding: PaddingOptions,
  instant: boolean,
): void {
  const vertical = pose.kind === 'stairs' || pose.kind === 'elevator'
  const approach = (current: number | null, target: number, rate: number) =>
    current === null || instant || dt === 0
      ? target
      : current + (target - current) * Math.min(1, dt * rate)

  let bearing = state.bearing ?? map.getBearing()
  if (!vertical) {
    // Por el camino corto: de 350° a 10° son 20°, no 340°.
    const delta = ((bearingOf(pose.heading) - bearing + 540) % 360) - 180
    bearing =
      instant || dt === 0 ? bearing + delta : bearing + delta * Math.min(1, dt * BEARING_RATE)
  }
  state.bearing = bearing
  state.zoom = approach(state.zoom, vertical ? CORE_ZOOM : WALK_ZOOM_3D, ZOOM_RATE)
  state.pitch = approach(state.pitch, vertical ? CORE_PITCH : WALK_PITCH, ZOOM_RATE)

  map.jumpTo({
    center: plane.toLngLat(pose.p),
    zoom: state.zoom,
    pitch: state.pitch,
    bearing,
    elevation: zMeters(pose.z, gap) + EYE_M,
    padding,
  })
}

/**
 * Un frame de cámara que sigue a una `UnifiedPose` tanto en 2D como en 3D.
 * En escalera y ascensor mantiene el rumbo fijo para evitar giros bruscos.
 */
export function followUnifiedPose(
  map: MapLibreMap,
  pose: UnifiedPose,
  gap: number,
  state: FollowState,
  dt: number,
  padding: PaddingOptions,
  opts: { instant: boolean; is3d: boolean },
): void {
  const { instant, is3d } = opts
  const vertical = pose.mode === 'stairs' || pose.mode === 'elevator'
  const approach = (current: number | null, target: number, rate: number) =>
    current === null || instant || dt === 0
      ? target
      : current + (target - current) * Math.min(1, dt * rate)

  let bearing = state.bearing ?? map.getBearing()
  if (is3d && !vertical) {
    const delta = ((pose.headingDeg - bearing + 540) % 360) - 180
    bearing =
      instant || dt === 0 ? bearing + delta : bearing + delta * Math.min(1, dt * BEARING_RATE)
  }
  state.bearing = bearing

  const targetZoom = is3d
    ? vertical
      ? CORE_ZOOM
      : WALK_ZOOM_3D
    : pose.level !== null
      ? WALK_ZOOM_2D_INDOOR
      : WALK_ZOOM_2D_OUTDOOR
  const targetPitch = is3d ? (vertical ? CORE_PITCH : WALK_PITCH) : 0

  state.zoom = approach(state.zoom, targetZoom, ZOOM_RATE)
  state.pitch = approach(state.pitch, targetPitch, ZOOM_RATE)

  if (is3d) {
    const elevation = pose.level !== null ? zMeters(pose.z, gap) + EYE_M : EYE_M
    map.jumpTo({
      center: pose.lngLat,
      zoom: state.zoom,
      pitch: state.pitch,
      bearing,
      elevation,
      padding,
    })
  } else {
    map.jumpTo({
      center: pose.lngLat,
      zoom: state.zoom,
      pitch: 0,
      bearing: map.getBearing(),
      padding,
    })
  }
}

/** Enfoca un paso, etapa o hito concreto respetando modo 2D/3D y reduce-motion. */
export function focusStepCamera(
  map: MapLibreMap,
  lngLat: [number, number],
  opts: {
    floor: number | null
    is3d: boolean
    gap: number
    padding: PaddingOptions
    reduceMotion: boolean
    zoom?: number
  },
): void {
  const targetZoom =
    opts.zoom ??
    (opts.is3d
      ? opts.floor !== null
        ? 19.6
        : 18.6
      : opts.floor !== null
        ? 19.2
        : 18.2)
  if (opts.is3d) {
    const elev = opts.floor !== null ? zMeters(opts.floor, opts.gap) + EYE_M : 0
    easeCamera(
      map,
      {
        center: lngLat,
        zoom: Math.max(map.getZoom(), targetZoom),
        pitch: Math.max(map.getPitch(), 45),
        bearing: map.getBearing(),
        padding: opts.padding,
      },
      elev,
    )
    return
  }
  map.easeTo({
    center: lngLat,
    zoom: Math.max(Math.min(map.getZoom(), targetZoom), Math.min(targetZoom, 18.8)),
    padding: opts.padding,
    duration: opts.reduceMotion ? 0 : 480,
  })
}
