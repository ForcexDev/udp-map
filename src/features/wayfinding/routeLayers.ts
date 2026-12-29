import type { FeatureCollection, Point } from 'geojson'
import type { GeoJSONSource, Map as MapLibreMap, PaddingOptions } from 'maplibre-gl'
import { zMeters } from '@/shared/utils/indoor/projection'
import {
  splitRouteGeoJSONByFloor,
  type ComputedRoute,
  type MilestoneKind,
  type NavProfile,
  type RouteMilestone,
  type UnifiedPose,
} from '@/shared/utils/routing'
import { easeCamera } from './camera'
import { INDOOR_FLOOR_LAYER_PREFIX } from './explodedView'
import { hasLabelOverlay, labelOverlay } from './LabelOverlay'
import { EMPTY_COLLECTION, escapeHtml } from './shapes'

// ─────────────────────────────────────────────────────────────────────────────
// Renderizado 2D y marcadores de ruta unificada sobre MapLibre.
//
// - Cápsula estilo Google Maps × UDP Map: casing blanco/carbón + relleno
//   vibrante (rojo UDP en `fastest`, azul accesible en `accessible`).
// - Tramos de otros pisos en línea punteada sutil; tramos aproximados en
//   puntos redondos honestos; chevrons direccionales sin depender de sprites
//   remotos.
// - Hitos de transferencia (entrada, rampa, ascensor, escalera, patio, origen,
//   destino) montados en `LabelOverlay` (prefijo `nav:`) para NO tocar nunca
//   `el.style.opacity` ni el `transform` de los marcadores de MapLibre.
// ─────────────────────────────────────────────────────────────────────────────

export const NAV_LABEL_PREFIX = 'nav:'
const CHEVRON_IMAGE_ID = 'nav-route-chevron'

export const ROUTE_SOURCE_IDS = {
  other: 'nav-route-other',
  active: 'nav-route-active',
  approx: 'nav-route-approx',
  figure2d: 'nav-route-figure-2d',
} as const

export const ROUTE_LAYER_IDS = {
  inactive: 'nav-route-inactive',
  casing: 'nav-route-casing',
  fill: 'nav-route-fill',
  approxCasing: 'nav-route-approx-casing',
  approx: 'nav-route-approx',
  arrows: 'nav-route-arrows',
  figureHalo: 'nav-route-figure-2d-halo',
  figureDot: 'nav-route-figure-2d-dot',
} as const

export { useNavSceneStore } from './navSceneStore'

export interface RoutePalette {
  fill: string
  casing: string
  inactive: string
  inactiveOpacity: number
  halo: string
}

export function routeColors(profile: NavProfile, dark: boolean): RoutePalette {
  if (profile === 'accessible') {
    return {
      fill: dark ? '#3B82F6' : '#2563EB',
      casing: dark ? '#0F1218' : '#FFFFFF',
      inactive: dark ? '#64748B' : '#94A3B8',
      inactiveOpacity: dark ? 0.5 : 0.55,
      halo: dark ? 'rgba(59,130,246,0.32)' : 'rgba(37,99,235,0.24)',
    }
  }
  return {
    fill: dark ? '#E54553' : '#C22B38',
    casing: dark ? '#0F1218' : '#FFFFFF',
    inactive: dark ? '#64748B' : '#94A3B8',
    inactiveOpacity: dark ? 0.5 : 0.55,
    halo: dark ? 'rgba(229,69,83,0.34)' : 'rgba(194,43,56,0.24)',
  }
}

/**
 * Genera una imagen RGBA 16×16 con un chevron blanco nítido apuntando hacia
 * la derecha (orientación estándar para `symbol-placement: 'line'`).
 */
function buildChevronImageData(): { width: number; height: number; data: Uint8Array } {
  const size = 16
  const data = new Uint8Array(size * size * 4)
  const plot = (x: number, y: number, alpha: number) => {
    const ix = Math.round(x)
    const iy = Math.round(y)
    if (ix < 0 || ix >= size || iy < 0 || iy >= size) return
    const idx = (iy * size + ix) * 4
    const a = Math.min(255, Math.max(data[idx + 3], Math.round(alpha * 255)))
    data[idx] = 255
    data[idx + 1] = 255
    data[idx + 2] = 255
    data[idx + 3] = a
  }
  const drawSeg = (x0: number, y0: number, x1: number, y1: number) => {
    const steps = 20
    for (let i = 0; i <= steps; i++) {
      const f = i / steps
      const cx = x0 + (x1 - x0) * f
      const cy = y0 + (y1 - y0) * f
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const dist = Math.hypot(dx, dy)
          if (dist <= 1.25) plot(cx + dx, cy + dy, Math.max(0, 1 - dist * 0.45))
        }
      }
    }
  }
  drawSeg(5.5, 4, 10.5, 8)
  drawSeg(10.5, 8, 5.5, 12)
  return { width: size, height: size, data }
}

function ensureChevronImage(map: MapLibreMap): boolean {
  if (typeof map.hasImage !== 'function' || typeof map.addImage !== 'function') return false
  try {
    if (!map.hasImage(CHEVRON_IMAGE_ID)) {
      map.addImage(CHEVRON_IMAGE_ID, buildChevronImageData(), { pixelRatio: 2 })
    }
    return true
  } catch {
    return false
  }
}

/**
 * Encuentra el primer layer sobre el que debe ir la ruta 2D: debajo de las
 * losas 3D (`indoor-floor-*`) y de las etiquetas de áreas/edificios para que
 * los rótulos del campus sigan leyéndose intactos y al alternar 2D → 3D la
 * cinta 2D no quede flotando sobre las losas 3D.
 */
function findInsertionBeforeId(map: MapLibreMap): string | undefined {
  const layers = map.getStyle?.()?.layers ?? []
  const firstIndoor = layers.find((l) => l.id.startsWith(INDOOR_FLOOR_LAYER_PREFIX))
  if (firstIndoor) return firstIndoor.id
  if (map.getLayer('mapping-areas-label')) return 'mapping-areas-label'
  if (map.getLayer('mapping-buildings-label')) return 'mapping-buildings-label'
  return undefined
}

export function ensureNavRouteLayers(
  map: MapLibreMap,
  profile: NavProfile,
  dark: boolean,
): void {
  const colors = routeColors(profile, dark)
  const beforeId = findInsertionBeforeId(map)

  for (const id of Object.values(ROUTE_SOURCE_IDS)) {
    if (!map.getSource(id)) {
      map.addSource(id, { type: 'geojson', data: EMPTY_COLLECTION })
    }
  }

  if (!map.getLayer(ROUTE_LAYER_IDS.inactive)) {
    map.addLayer(
      {
        id: ROUTE_LAYER_IDS.inactive,
        type: 'line',
        source: ROUTE_SOURCE_IDS.other,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colors.inactive,
          'line-width': 4,
          'line-opacity': colors.inactiveOpacity,
          'line-dasharray': [1.2, 2.0],
        },
      },
      beforeId,
    )
  } else {
    map.setPaintProperty(ROUTE_LAYER_IDS.inactive, 'line-color', colors.inactive)
    map.setPaintProperty(ROUTE_LAYER_IDS.inactive, 'line-opacity', colors.inactiveOpacity)
  }

  if (!map.getLayer(ROUTE_LAYER_IDS.casing)) {
    map.addLayer(
      {
        id: ROUTE_LAYER_IDS.casing,
        type: 'line',
        source: ROUTE_SOURCE_IDS.active,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colors.casing,
          'line-opacity': 0.96,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 7.5, 18, 10.5, 20, 12.5],
        },
      },
      beforeId,
    )
  } else {
    map.setPaintProperty(ROUTE_LAYER_IDS.casing, 'line-color', colors.casing)
  }

  if (!map.getLayer(ROUTE_LAYER_IDS.fill)) {
    map.addLayer(
      {
        id: ROUTE_LAYER_IDS.fill,
        type: 'line',
        source: ROUTE_SOURCE_IDS.active,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colors.fill,
          'line-opacity': 0.98,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 4.5, 18, 6.5, 20, 8],
        },
      },
      beforeId,
    )
  } else {
    map.setPaintProperty(ROUTE_LAYER_IDS.fill, 'line-color', colors.fill)
  }

  if (!map.getLayer(ROUTE_LAYER_IDS.approxCasing)) {
    map.addLayer(
      {
        id: ROUTE_LAYER_IDS.approxCasing,
        type: 'line',
        source: ROUTE_SOURCE_IDS.approx,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colors.casing,
          'line-opacity': 0.9,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 6.5, 18, 9, 20, 10.5],
          'line-dasharray': [0.1, 1.8],
        },
      },
      beforeId,
    )
  } else {
    map.setPaintProperty(ROUTE_LAYER_IDS.approxCasing, 'line-color', colors.casing)
  }

  if (!map.getLayer(ROUTE_LAYER_IDS.approx)) {
    map.addLayer(
      {
        id: ROUTE_LAYER_IDS.approx,
        type: 'line',
        source: ROUTE_SOURCE_IDS.approx,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colors.fill,
          'line-opacity': 0.92,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 4, 18, 5.5, 20, 6.5],
          'line-dasharray': [0.1, 1.8],
        },
      },
      beforeId,
    )
  } else {
    map.setPaintProperty(ROUTE_LAYER_IDS.approx, 'line-color', colors.fill)
  }

  if (ensureChevronImage(map) && !map.getLayer(ROUTE_LAYER_IDS.arrows)) {
    map.addLayer(
      {
        id: ROUTE_LAYER_IDS.arrows,
        type: 'symbol',
        source: ROUTE_SOURCE_IDS.active,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 56,
          'icon-image': CHEVRON_IMAGE_ID,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 15, 0.72, 18, 0.9, 20, 1.05],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': 0.9,
        },
      },
      beforeId,
    )
  }

  if (!map.getLayer(ROUTE_LAYER_IDS.figureHalo)) {
    map.addLayer({
      id: ROUTE_LAYER_IDS.figureHalo,
      type: 'circle',
      source: ROUTE_SOURCE_IDS.figure2d,
      paint: {
        'circle-radius': 14,
        'circle-color': colors.fill,
        'circle-opacity': 0.22,
      },
    })
  } else {
    map.setPaintProperty(ROUTE_LAYER_IDS.figureHalo, 'circle-color', colors.fill)
  }

  if (!map.getLayer(ROUTE_LAYER_IDS.figureDot)) {
    map.addLayer({
      id: ROUTE_LAYER_IDS.figureDot,
      type: 'circle',
      source: ROUTE_SOURCE_IDS.figure2d,
      paint: {
        'circle-radius': 7,
        'circle-color': colors.fill,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': '#FFFFFF',
      },
    })
  } else {
    map.setPaintProperty(ROUTE_LAYER_IDS.figureDot, 'circle-color', colors.fill)
  }
}

/**
 * Actualiza los datos GeoJSON de la ruta en 2D.
 * En modo `3d`, pinta solo los tramos exteriores a ras de suelo porque los
 * tramos interiores los eleva `indoorLayers.ts`.
 */
export function setNavRouteData(
  map: MapLibreMap,
  route: ComputedRoute,
  opts: { activeFloor: number | null; is3d: boolean; dark: boolean },
): void {
  ensureNavRouteLayers(map, route.profile, opts.dark)

  const segmentsFor2d = opts.is3d
    ? route.segments.filter((s) => s.environment === 'outdoor' || s.floor === null)
    : route.segments

  const split = splitRouteGeoJSONByFloor(segmentsFor2d, opts.activeFloor)
  ;(map.getSource(ROUTE_SOURCE_IDS.active) as GeoJSONSource | undefined)?.setData(split.activeSolid)
  ;(map.getSource(ROUTE_SOURCE_IDS.approx) as GeoJSONSource | undefined)?.setData(
    split.activeApproximate,
  )
  ;(map.getSource(ROUTE_SOURCE_IDS.other) as GeoJSONSource | undefined)?.setData(split.otherFloors)
}

/** Punto animado en 2D durante la simulación del recorrido. */
export function setNav2dFigure(map: MapLibreMap, pose: UnifiedPose | null): void {
  const src = map.getSource(ROUTE_SOURCE_IDS.figure2d) as GeoJSONSource | undefined
  if (!src) return
  if (!pose) {
    src.setData(EMPTY_COLLECTION)
    return
  }
  const fc: FeatureCollection<Point> = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { heading: pose.headingDeg },
        geometry: { type: 'Point', coordinates: pose.lngLat },
      },
    ],
  }
  src.setData(fc)
}

/** Colores oficiales por hito de transferencia (alineados con `campusData.ts`). */
function milestoneAccent(kind: MilestoneKind): string {
  switch (kind) {
    case 'entrance':
    case 'exit':
      return '#D41F2D'
    case 'ramp':
      return '#0D9488'
    case 'elevator':
      return '#6366F1'
    case 'stairs':
      return '#475569'
    case 'courtyard':
      return '#65A30D'
    default:
      return '#57534E'
  }
}

const TRANSFER_KINDS = new Set<MilestoneKind>([
  'entrance',
  'ramp',
  'elevator',
  'stairs',
  'courtyard',
])

/**
 * Monta origen, destino y hasta 5 píldoras de transferencia en `LabelOverlay`
 * con prefijo `nav:`. Compara por `html` internamente en `LabelOverlay.set`,
 * sin reconstruir DOM en cada frame ni tocar `el.style.opacity`.
 */
export function syncRouteMilestoneOverlay(
  map: MapLibreMap,
  route: ComputedRoute,
  opts: {
    is3d: boolean
    gap: number
    liftM?: number
    dark: boolean
    originIsGps: boolean
    onSelectMilestone?: (milestone: RouteMilestone) => void
  },
): void {
  const { is3d, gap, liftM = 0, dark, originIsGps, onSelectMilestone } = opts
  const overlay = labelOverlay(map)
  const colors = routeColors(route.profile, dark)
  const wanted = new Set<string>()

  const altitudeOf = (floor: number | null, extraM: number) =>
    is3d ? (floor !== null ? Math.max(0, zMeters(floor, gap) + liftM) + extraM : extraM) : 0

  // 1. Origen (omitido si es GPS: MapView ya pinta el punto de ubicación).
  const originMs = route.milestones.find((m) => m.kind === 'origin')
  if (originMs && !originIsGps) {
    const id = `${NAV_LABEL_PREFIX}origin`
    wanted.add(id)
    overlay.set(id, {
      lngLat: originMs.lngLat,
      altitude: altitudeOf(originMs.floor, 0.9),
      anchor: 'center',
      html: `<span class="flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.28)]" style="border:3px solid ${colors.fill}"></span>`,
    })
  }

  // 2. Destino: gota editorial + píldora compacta.
  const destMs = route.milestones.find((m) => m.kind === 'destination')
  if (destMs) {
    const id = `${NAV_LABEL_PREFIX}destination`
    wanted.add(id)
    const floorTag =
      destMs.floor !== null
        ? destMs.floor < 0
          ? ` · S${Math.abs(destMs.floor)}`
          : ` · P${destMs.floor}`
        : ''
    const shortTitle =
      destMs.label.length > 22 ? `${destMs.label.slice(0, 21)}…` : destMs.label
    overlay.set(id, {
      lngLat: destMs.lngLat,
      altitude: altitudeOf(destMs.floor, 2.6),
      anchor: 'bottom',
      html: `<div class="flex flex-col items-center gap-1"><span class="rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-tight whitespace-nowrap text-white shadow-md tabular-nums" style="background:${colors.fill}">${escapeHtml(shortTitle + floorTag)}</span><svg width="24" height="32" viewBox="0 0 28 38" aria-hidden="true" style="filter:drop-shadow(0 4px 8px rgba(28,25,23,0.28))"><path d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9 11.4 21.1 12 21.7a.7.7 0 0 0 1 0c.6-.6 12-12.7 12-21.7C26.5 7.1 20.9 1.5 14 1.5Z" fill="${colors.fill}" stroke="#ffffff" stroke-width="2.2"/><circle cx="14" cy="14" r="4.2" fill="#ffffff"/></svg></div>`,
      onClick: onSelectMilestone ? () => onSelectMilestone(destMs) : undefined,
    })
  }

  // 3. Píldoras de transferencia clave (máx. 4, omitiendo las cercanas al origen,
  //    destino o entre sí para que nunca se encimen sobre el mapa).
  const distM = (a: [number, number], b: [number, number]) =>
    Math.hypot((a[1] - b[1]) * 111_320, (a[0] - b[0]) * 92_900)
  const kept: RouteMilestone[] = []
  for (const ms of route.milestones) {
    if (!TRANSFER_KINDS.has(ms.kind)) continue
    if (originMs && distM(ms.lngLat, originMs.lngLat) <= 18) continue
    if (destMs && distM(ms.lngLat, destMs.lngLat) <= 18) continue
    if (kept.some((k) => distM(ms.lngLat, k.lngLat) <= 22)) continue
    kept.push(ms)
    if (kept.length >= 4) break
  }
  const transfers = kept

  const pillSurface = dark
    ? 'bg-[#1E222D]/95 text-stone-100 border-white/15'
    : 'bg-white/95 text-stone-900 border-[#E5DEC9]'

  for (const ms of transfers) {
    const id = `${NAV_LABEL_PREFIX}ms:${ms.id}`
    wanted.add(id)
    const dotColor = milestoneAccent(ms.kind)
    const text = ms.label.length > 24 ? `${ms.label.slice(0, 23)}…` : ms.label
    overlay.set(id, {
      lngLat: ms.lngLat,
      altitude: altitudeOf(ms.floor, 1.5),
      anchor: 'bottom',
      html: `<button type="button" class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold leading-none whitespace-nowrap shadow-sm tabular-nums ${pillSurface}"><span class="h-2 w-2 rounded-full shrink-0" style="background:${dotColor}"></span><span>${escapeHtml(text)}</span></button>`,
      onClick: onSelectMilestone ? () => onSelectMilestone(ms) : undefined,
    })
  }

  for (const id of overlay.ids(NAV_LABEL_PREFIX)) {
    if (!wanted.has(id)) overlay.remove(id)
  }
}

/**
 * Encuadra la ruta completa usando el padding medido de la UI (móvil o panel
 * izquierdo de escritorio). Expande ligeramente rutas puntuales.
 */
export function fitRouteBounds(
  map: MapLibreMap,
  route: ComputedRoute,
  padding: PaddingOptions,
  opts: { reduceMotion?: boolean; is3d?: boolean; gap?: number } = {},
): void {
  const [[minLng, minLat], [maxLng, maxLat]] = route.geojson.bounds
  const eps = 0.00022
  const bounds: [[number, number], [number, number]] = [
    [minLng === maxLng ? minLng - eps : minLng, minLat === maxLat ? minLat - eps : minLat],
    [minLng === maxLng ? maxLng + eps : maxLng, minLat === maxLat ? maxLat + eps : maxLat],
  ]

  if (opts.is3d) {
    const cam = map.cameraForBounds(bounds, {
      padding,
      maxZoom: 19.5,
      bearing: map.getBearing(),
    })
    if (cam) {
      const startFloor = route.steps[0]?.level ?? null
      const elev = startFloor !== null ? zMeters(startFloor, opts.gap ?? 0) : 0
      easeCamera(
        map,
        {
          center: cam.center,
          zoom: cam.zoom,
          bearing: cam.bearing,
          pitch: Math.max(map.getPitch(), 45),
          padding,
        },
        elev,
      )
    }
    return
  }

  map.fitBounds(bounds, {
    padding,
    maxZoom: 19.5,
    duration: opts.reduceMotion ? 0 : 700,
  })
}

/** Limpia todas las capas, fuentes y etiquetas `nav:` de la ruta. */
export function removeRouteLayers(map: MapLibreMap): void {
  const layerOrder = [
    ROUTE_LAYER_IDS.figureDot,
    ROUTE_LAYER_IDS.figureHalo,
    ROUTE_LAYER_IDS.arrows,
    ROUTE_LAYER_IDS.approx,
    ROUTE_LAYER_IDS.approxCasing,
    ROUTE_LAYER_IDS.fill,
    ROUTE_LAYER_IDS.casing,
    ROUTE_LAYER_IDS.inactive,
  ]
  for (const id of layerOrder) {
    if (map.getLayer(id)) map.removeLayer(id)
  }
  for (const id of Object.values(ROUTE_SOURCE_IDS)) {
    if (map.getSource(id)) map.removeSource(id)
  }
  if (hasLabelOverlay(map)) {
    labelOverlay(map).clear(NAV_LABEL_PREFIX)
  }
}
