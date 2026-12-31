import * as maplibregl from 'maplibre-gl'
import type {
  DataDrivenPropertyValueSpecification,
  FilterSpecification,
  Map as MapLibreMap,
} from 'maplibre-gl'
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

// En MapLibre GL JS 6 el worker es un archivo externo (`maplibre-gl-worker.mjs`).
// Vite 8 no lo copia dentro de `.vite/deps/` en dev ni lo detecta por la query
// `?v=...` en build; registrarlo con `?url` asegura que funcione en dev, build y PWA.
if (typeof maplibregl.setWorkerUrl === 'function') {
  maplibregl.setWorkerUrl(maplibreWorkerUrl)
}

/** Estilo vectorial de OpenFreeMap; contrato en docs/referencia/repositorio.md. */
export const MAP_STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty'
export const MAP_STYLE_DARK = 'https://tiles.openfreemap.org/styles/liberty'

// ── Calibración de cámara, zoom y jerarquía de etiquetas ─────────────────────
// Edita estos valores para ajustar a mano el comportamiento del mapa público.
// Escala aproximada en Santiago (lat -33.45°):
//   z15 ≈ 2.0 m/px · z16.3 ≈ 0.81 m/px · z17 ≈ 0.50 m/px · z18 ≈ 0.25 m/px.
//
// Reglas de MapLibre GL JS (evitan fades estirados o saltos tardíos):
// - `interpolate(['zoom'], ...)` en `paint` debe ser una expresión PURA de cámara
//   (solo números literales en salidas, sin `['get', ...]`) para evaluar zooms
//   fraccionarios de forma continua sin estirarse al entero siguiente.
// - `step(['zoom'], ...)` dentro de `layout.text-field` evalúa `Math.floor(zoom)`:
//   mantén enteros exactos en las constantes usadas en `text-field` (18, 19).

/** Límites de cámara del mapa público (`MapView` y `PracticeMap`). */
export const MAP_CAMERA = {
  /** Zoom inicial al abrir `/mapa` o cambiar de sede. */
  defaultZoom: 16.3,
  /** Tope máximo de acercamiento (evita perder contexto o entrar dentro de muros 3D). */
  maxZoom: 20.5,
  /** Inclinación inicial al activar vista 3D (grados). */
  defaultPitch3d: 45,
  /** Inclinación máxima en 3D (grados; >65° produce horizonte roto y deriva de pines). */
  maxPitch3d: 60,
} as const

/** Umbrales de mapeo interior y contexto de facultad (con histéresis). */
export const MAP_INDOOR = {
  /** Zoom desde el que aparecen huellas 2D y patios/áreas mapeadas. */
  mappingMinZoom: 16.0,
  /** Zoom para entrar automáticamente en una facultad y mostrar selector de pisos. */
  enterZoom: 16.6,
  /** Zoom bajo el cual se sale de la facultad activa (histéresis). */
  exitZoom: 16.3,
  /** Margen en metros fuera del perímetro antes de salir de la facultad activa. */
  exitMarginM: 5,
  /** Zoom desde el que aparecen árboles, bancas y mobiliario exterior. */
  outdoorElementsMinZoom: 17.0,
} as const

/**
 * Escalera cartográfica de etiquetas y perímetros por zoom.
 * Mantener orden creciente entre pares `FadeStart < FadeEnd <= MinZoom`.
 */
export const MAP_LABELS = {
  // ── Perímetros y suelo predial de facultades mapeadas ──
  /** Tinte rojo de fondo en mapeadas suaviza entre estos zooms (conserva tinte sutil de recinto). */
  mappedTintFadeStart: 15.8,
  mappedTintFadeEnd: 16.4,
  /** Factor de opacidad del tinte predial a zoom cercano (`0.55 ≈ 0.025` claro / `0.05` oscuro). */
  mappedTintCloseFactor: 0.55,
  /** Contorno predial refuerza sutilmente al acercarse para delimitar facultades con claridad incluso sobre patios. */
  mappedLineFadeStart: 16.65,
  mappedLineFadeEnd: 17.25,
  /** Factor de opacidad del contorno predial a zoom cercano (`1.18 ≈ 0.85` claro / `0.86` oscuro). */
  mappedLineCloseFactor: 1.18,

  // ── Tier 1: Facultades / Sedes (`faculty-perimeter-labels*`) ──
  facultyMinZoom: 14.0,
  /** Transición de color de sedes 0–1 ed. desde rojo institucional hacia pizarra/blanco de edificio. */
  facultyLabelCloseColorStart: 16.8,
  facultyLabelCloseColorEnd: 17.2,
  /** En complejos multi-edificio (≥2 ed.), la etiqueta de facultad se atenúa aquí… */
  multiBuildingFacultyFadeStart: 16.65,
  multiBuildingFacultyFadeEnd: 16.95,
  /** …y se apaga por `maxzoom` aquí (0 caja de colisión fantasma al entrar edificios). */
  multiBuildingFacultyClearZoom: 17,
  /** Entero exacto en que lotes compactos (0–1 ed.) expanden `short_name` → nombre completo. */
  compactFacultyExpandZoom: 18,
  /** Atenuación suave del nombre de facultad (0–1 ed.) al acercarse a salas/pines. */
  facultyCloseSoftenStart: 18.2,
  facultyCloseSoftenEnd: 19.0,
  /** Umbral `chars / sqrt(areaM2)` para usar `short_name` bajo `compactFacultyExpandZoom`. */
  compactLabelDensityThreshold: 0.7,

  // ── Tier 2: Edificios (`mapping-buildings-label`, solo complejos ≥2 ed.) ──
  buildingMinZoom: 17.0,
  buildingFadeEnd: 17.25,
  /** Entero exacto desde el que `short_name` del edificio pasa a su `name` completo. */
  buildingFullNameZoom: 19,

  // ── Tier 3 y 4: Áreas exteriores, salas 2D y núcleos (`mapping-areas-label`) ──
  outdoorAreaMinZoom: 17.3,
  outdoorAreaFadeEnd: 17.6,
  /** Entero exacto desde el que aparecen salas nombradas 2D de la planta por defecto. */
  defaultFloorRoomMinZoom: 18,
  /** Entero exacto desde el que aparecen etiquetas de núcleos (`Ascensor` / `Escalera`) en 2D. */
  coreLabelMinZoom: 19,
} as const

export const DEFAULT_ZOOM = MAP_CAMERA.defaultZoom

const PRIMARY_ROADS = [
  'road_trunk_primary',
  'road_secondary_tertiary',
  'road_link',
  'bridge_trunk_primary',
  'bridge_secondary_tertiary',
  'bridge_link',
  'tunnel_trunk_primary',
  'tunnel_secondary_tertiary',
  'tunnel_link',
] as const

const MOTORWAYS = [
  'road_motorway',
  'road_motorway_link',
  'bridge_motorway',
  'bridge_motorway_link',
  'tunnel_motorway',
  'tunnel_motorway_link',
] as const

const MINOR_ROADS = [
  'road_minor',
  'road_service_track',
  'bridge_street',
  'bridge_service_track',
  'tunnel_minor',
  'tunnel_service_track',
] as const

const ROAD_CASINGS = [
  'road_motorway_casing',
  'road_trunk_primary_casing',
  'road_secondary_tertiary_casing',
  'road_link_casing',
  'road_motorway_link_casing',
  'road_minor_casing',
  'road_service_track_casing',
  'bridge_motorway_casing',
  'bridge_trunk_primary_casing',
  'bridge_secondary_tertiary_casing',
  'bridge_link_casing',
  'bridge_motorway_link_casing',
  'bridge_street_casing',
  'bridge_service_track_casing',
  'bridge_path_pedestrian_casing',
  'tunnel_motorway_casing',
  'tunnel_trunk_primary_casing',
  'tunnel_secondary_tertiary_casing',
  'tunnel_link_casing',
  'tunnel_motorway_link_casing',
  'tunnel_street_casing',
  'tunnel_service_track_casing',
] as const

const HIGHWAY_LABELS = ['highway-name-minor', 'highway-name-major', 'highway-name-path'] as const

const POI_LABELS = ['poi_r20', 'poi_r7', 'poi_r1', 'poi_transit', 'airport'] as const

const BASE_POI_LAYERS = new Set(['poi_r20', 'poi_r7', 'poi_r1'])

/**
 * Clases/subclases de POI del estilo base de OpenStreetMap que chocan con la
 * información propia de UDP Map (birrete `college`/`university`, marco
 * `art_gallery`/`museum` y libro `library`). Se filtran en
 * `poi_r1`/`poi_r7`/`poi_r20` desde el worker antes del layout para evitar
 * parpadeos y conservar paraderos (`poi_transit`), comercios, salud y demás
 * referencias útiles del barrio.
 */
export const HIDDEN_BASE_POI_CLASSES = [
  'college',
  'university',
  'art_gallery',
  'museum',
  'library',
  // Mobiliario urbano y oficinas: el estilo dibuja hasta los basureros.
  'waste_basket',
  'gate',
  'parking',
  'swimming_pool',
  'dog_park',
  'office',
  'car',
] as const

/**
 * Añade exclusión por `class` y `subclass` en las capas POI del estilo base
 * sin afectar el resto de etiquetas. Es idempotente.
 */
export function excludeHiddenBasePois(expr: unknown, layerId: string): unknown {
  if (!BASE_POI_LAYERS.has(layerId)) return expr
  const classes = [...HIDDEN_BASE_POI_CLASSES]
  const serialized = JSON.stringify(expr ?? null)
  if (classes.every((c) => serialized.includes(`"${c}"`))) return expr
  const clauses = [
    ['!', ['match', ['coalesce', ['get', 'class'], ''], classes, true, false]],
    ['!', ['match', ['coalesce', ['get', 'subclass'], ''], classes, true, false]],
  ]
  if (!expr) return ['all', ...clauses]
  return Array.isArray(expr) && expr[0] === 'all'
    ? [...expr, ...clauses]
    : ['all', expr, ...clauses]
}

const PLACE_LABELS = [
  'label_other',
  'label_village',
  'label_town',
  'label_state',
  'label_city',
  'label_city_capital',
  'label_country_3',
  'label_country_2',
  'label_country_1',
] as const

const RAIL_LAYERS = [
  'road_major_rail',
  'road_major_rail_hatching',
  'road_transit_rail',
  'road_transit_rail_hatching',
  'bridge_major_rail',
  'bridge_major_rail_hatching',
  'bridge_transit_rail',
  'bridge_transit_rail_hatching',
  'tunnel_major_rail',
  'tunnel_major_rail_hatching',
  'tunnel_transit_rail',
  'tunnel_transit_rail_hatching',
] as const

/** Escala de las etiquetas del estilo base: un toque más pequeñas que Liberty. */
export const BASE_LABEL_SCALE = 0.92

/**
 * Escala un `text-size` de MapLibre. Un `interpolate`/`step` por zoom tiene que
 * quedar en la raíz de la expresión, así que se escalan sus salidas en vez de
 * envolverlo en `['*', …]`, que el validador rechaza.
 */
export function scaleTextSize(value: unknown, factor: number): unknown {
  const round = (n: number) => Math.round(n * factor * 100) / 100
  if (typeof value === 'number') return round(value)
  if (!Array.isArray(value)) return value
  const [op] = value
  if (op === 'interpolate') {
    // ['interpolate', tipo, entrada, z0, v0, z1, v1, …]
    return value.map((v, i) => (i >= 4 && i % 2 === 0 && typeof v === 'number' ? round(v) : v))
  }
  if (op === 'step') {
    // ['step', entrada, v0, z1, v1, …]
    return value.map((v, i) => (i >= 2 && i % 2 === 0 && typeof v === 'number' ? round(v) : v))
  }
  return value
}

// Tamaño original por mapa y capa: style.load se repite al cambiar el estilo y
// escalar sobre lo ya escalado encogería las etiquetas en cada recarga.
const originalLabelSizes = new WeakMap<MapLibreMap, Map<string, unknown>>()

const NUMERIC_COMPARISON_OPS = new Set(['<', '<=', '>', '>='])

function isBareGet(node: unknown): node is ['get', string] {
  return (
    Array.isArray(node) && node.length === 2 && node[0] === 'get' && typeof node[1] === 'string'
  )
}

function typeofNumberGuardProp(node: unknown): string | null {
  if (
    Array.isArray(node) &&
    node.length === 3 &&
    node[0] === '==' &&
    Array.isArray(node[1]) &&
    node[1].length === 2 &&
    node[1][0] === 'typeof' &&
    isBareGet(node[1][1]) &&
    node[2] === 'number'
  ) {
    return node[1][1][1]
  }
  return null
}

function numericComparisonProp(node: unknown): string | null {
  if (!Array.isArray(node) || node.length !== 3 || typeof node[0] !== 'string') return null
  if (!NUMERIC_COMPARISON_OPS.has(node[0])) return null
  const [, left, right] = node
  if (isBareGet(left) && typeof right === 'number') return left[1]
  if (isBareGet(right) && typeof left === 'number') return right[1]
  return null
}

function guardNumericFilterRec(expr: unknown, guardedProps: ReadonlySet<string>): unknown {
  if (!Array.isArray(expr) || expr.length === 0) return expr
  const [op] = expr

  if (op === 'all') {
    const guarded = new Set(guardedProps)
    let changed = false
    const next: unknown[] = ['all']

    for (let i = 1; i < expr.length; i++) {
      const item = expr[i]
      // Si el estilo ya comprueba `typeof` de esta propiedad (como `boundary_3`),
      // recordarla para no duplicar la guarda en las comparaciones que siguen.
      const alreadyGuarded = typeofNumberGuardProp(item)
      if (alreadyGuarded) {
        guarded.add(alreadyGuarded)
        next.push(item)
        continue
      }

      const prop = numericComparisonProp(item)
      if (prop) {
        if (!guarded.has(prop)) {
          next.push(['==', ['typeof', ['get', prop]], 'number'])
          guarded.add(prop)
          changed = true
        }
        next.push(item)
        continue
      }

      const mapped = guardNumericFilterRec(item, guarded)
      if (mapped !== item) changed = true
      next.push(mapped)
    }
    return changed ? next : expr
  }

  const prop = numericComparisonProp(expr)
  if (prop) {
    if (guardedProps.has(prop)) return expr
    return ['all', ['==', ['typeof', ['get', prop]], 'number'], expr]
  }

  // Fuera de `all` (p. ej. `any`, `!`) una guarda hermana no protege al resto.
  const empty = new Set<string>()
  let changed = false
  const next = expr.map((item, index) => {
    if (index === 0) return item
    const mapped = guardNumericFilterRec(item, empty)
    if (mapped !== item) changed = true
    return mapped
  })
  return changed ? next : expr
}

/**
 * Resguarda las comparaciones numéricas de un filtro MapLibre ante propiedades
 * ausentes (`null`).
 *
 * OpenFreeMap Liberty compara `['<=', ['get', 'ref_length'], 6]` en sus tres
 * capas de escudos viales (`highway-shield-*`, `road_shield_us`) y `rank` en
 * POIs sin verificar antes el tipo; en calles urbanas sin `ref_length` el
 * worker de MapLibre registra `Expected value to be of type number, but found
 * null instead.`. Es idempotente y respeta capas ya protegidas (`boundary_3`).
 */
export function guardNumericFilter(expr: unknown): unknown {
  return guardNumericFilterRec(expr, new Set())
}

/**
 * Parchea expresiones del estilo base OpenFreeMap Liberty que emiten avisos de
 * tipo en el worker cuando una feature no trae `ref_length`, `render_height` o
 * `render_min_height`. Solo toca capas de `openmaptiles` y es idempotente.
 */
export function sanitizeBaseMapStyle(map: MapLibreMap): void {
  if (typeof map.getStyle !== 'function') return
  const layers = map.getStyle()?.layers ?? []

  for (const layer of layers) {
    if (!('source' in layer) || layer.source !== 'openmaptiles') continue

    if ('filter' in layer && typeof map.setFilter === 'function') {
      const guarded = guardNumericFilter(layer.filter)
      const nextFilter = excludeHiddenBasePois(guarded, layer.id)
      if (nextFilter !== layer.filter) {
        try {
          map.setFilter(layer.id, nextFilter as FilterSpecification)
        } catch {
          // Un filtro heredado no convertible conserva su definición original.
        }
      }
    }

    if (
      layer.type === 'fill-extrusion' &&
      'paint' in layer &&
      layer.paint &&
      typeof map.setPaintProperty === 'function'
    ) {
      const paint = layer.paint as Record<string, unknown>
      for (const prop of ['fill-extrusion-height', 'fill-extrusion-base'] as const) {
        if (isBareGet(paint[prop])) {
          safeSetPaint(map, layer.id, prop, ['coalesce', paint[prop], 0])
        }
      }
    }
  }
}

// Prefijos reservados para eventuales sprites propios de la aplicación: si
// faltara alguno de esos, conviene que MapLibre siga avisando en vez de taparlo.
const APP_SPRITE_PREFIXES = ['udp-', 'campus-', 'indoor-', 'mapping-', 'pin-']

/**
 * Sustituye por un píxel transparente los iconos de POI que el estilo base de
 * OpenFreeMap solicita pero su hoja de sprites no incluye (`hackerspace`,
 * `office`, `atm`, `gate`…), evitando avisos repetidos en consola sin ocultar
 * recursos propios de la app.
 */
export function installMissingSpriteFallback(map: MapLibreMap): () => void {
  if (typeof map.on !== 'function') return () => {}
  const onMissing = (event: { id?: string }) => {
    const id = event?.id
    if (!id || APP_SPRITE_PREFIXES.some((prefix) => id.startsWith(prefix))) return
    if (typeof map.hasImage === 'function' && map.hasImage(id)) return
    if (typeof map.addImage !== 'function') return
    try {
      map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) })
    } catch {
      // Ignorar si el mapa está desmontándose o el estilo en transición.
    }
  }
  map.on('styleimagemissing', onMissing)
  return () => {
    if (typeof map.off === 'function') map.off('styleimagemissing', onMissing)
  }
}

/** Reduce un poco las etiquetas del estilo base (calles, POI, lugares). */
export function shrinkBaseMapLabels(map: MapLibreMap, factor = BASE_LABEL_SCALE): void {
  if (
    typeof map.getStyle !== 'function' ||
    typeof map.getLayoutProperty !== 'function' ||
    typeof map.setLayoutProperty !== 'function'
  ) {
    return
  }
  let originals = originalLabelSizes.get(map)
  if (!originals) {
    originals = new Map()
    originalLabelSizes.set(map, originals)
  }
  for (const layer of map.getStyle()?.layers ?? []) {
    if (layer.type !== 'symbol' || layer.source !== 'openmaptiles') continue
    if (!originals.has(layer.id)) {
      const size = map.getLayoutProperty(layer.id, 'text-size')
      if (size === undefined) continue
      originals.set(layer.id, size)
    }
    try {
      map.setLayoutProperty(
        layer.id,
        'text-size',
        scaleTextSize(
          originals.get(layer.id),
          factor,
        ) as DataDrivenPropertyValueSpecification<number>,
      )
    } catch {
      // Una expresión no prevista conserva el tamaño del estilo.
    }
  }
}

function safeSetPaint(map: MapLibreMap, layerId: string, prop: string, value: unknown) {
  try {
    if (map.getLayer(layerId)) {
      map.setPaintProperty(layerId, prop as never, value as never)
    }
  } catch {
    // Ignorar si la capa no existe en el estilo cargado o durante tests unitarios
  }
}

/**
 * Estiliza las capas base de OpenFreeMap Liberty para replicar la estética de
 * **Mapbox Standard** tanto en modo Día (manzanas crema cálido `#F7ECE2`,
 * edificios beige `#EFE5DC` con borde `#DDD0C2`, calles en azul-pizarra
 * `#B0B8C9` / `#8C9BB0` y parques verde menta `#A3E6A1`) como en modo Noche
 * (manzanas pizarra oscura `#1E222B`, edificios `#242934` con borde `#161922`,
 * calles acero `#4D5666` / `#647084` y parques verde bosque `#3D5245`).
 */
export function applyMapThemePalette(map: MapLibreMap, dark = false): void {
  if (typeof map.getLayer !== 'function' || typeof map.setPaintProperty !== 'function') return

  const p = dark
    ? {
        // Mapbox Standard Night
        bg: '#1E222B',
        residential: '#1E222B',
        school: '#2B282E',
        hospital: '#29242C',
        sand: '#25262E',
        park: '#3D5245',
        parkOutline: '#465E4F',
        grass: '#3A4F42',
        wood: '#34483B',
        pitch: '#41584A',
        water: '#18283B',
        buildingFill: '#242934',
        buildingOutline: '#151821',
        building3d: '#282E3B',
        roadMinor: '#4D5666',
        roadPrimary: '#576173',
        roadMotorway: '#647084',
        roadCasing: '#2E3440',
        pedestrian: '#555F70',
        rail: '#3B4252',
        roadLabel: '#E2E8F0',
        roadHalo: 'rgba(24, 28, 38, 0.92)',
        poiLabel: '#CBD5E1',
        poiHalo: 'rgba(20, 24, 33, 0.92)',
        placeLabel: '#E2E8F0',
      }
    : {
        // Mapbox Standard Day
        bg: '#F7ECE2',
        residential: '#F6EBE0',
        school: '#EFE0CA',
        hospital: '#F5E4E0',
        sand: '#F2E5D2',
        park: '#A3E6A1',
        parkOutline: '#8FD98D',
        grass: '#A6E7A4',
        wood: '#92DC90',
        pitch: '#ADEAA9',
        water: '#8CC2F5',
        buildingFill: '#EFE5DC',
        buildingOutline: '#DDD0C2',
        building3d: '#EDE2D7',
        roadMinor: '#B0B8C9',
        roadPrimary: '#A7B1C4',
        roadMotorway: '#8C9BB0',
        roadCasing: '#949FB3',
        pedestrian: '#E9EDF2',
        rail: '#9BA5B7',
        roadLabel: '#333C4D',
        roadHalo: 'rgba(255, 255, 255, 0.85)',
        poiLabel: '#475569',
        poiHalo: 'rgba(255, 255, 255, 0.92)',
        placeLabel: '#1E293B',
      }

  safeSetPaint(map, 'background', 'background-color', p.bg)
  safeSetPaint(map, 'landuse_residential', 'fill-color', p.residential)
  safeSetPaint(map, 'landuse_school', 'fill-color', p.school)
  safeSetPaint(map, 'landuse_hospital', 'fill-color', p.hospital)
  safeSetPaint(map, 'landcover_sand', 'fill-color', p.sand)

  safeSetPaint(map, 'park', 'fill-color', p.park)
  safeSetPaint(map, 'park', 'fill-opacity', 0.88)
  safeSetPaint(map, 'park', 'fill-outline-color', p.parkOutline)
  safeSetPaint(map, 'park_outline', 'line-color', p.parkOutline)
  safeSetPaint(map, 'landcover_grass', 'fill-color', p.grass)
  safeSetPaint(map, 'landcover_grass', 'fill-opacity', 0.65)
  safeSetPaint(map, 'landcover_wood', 'fill-color', p.wood)
  safeSetPaint(map, 'landuse_pitch', 'fill-color', p.pitch)
  safeSetPaint(map, 'landuse_track', 'fill-color', p.pitch)
  safeSetPaint(map, 'landuse_cemetery', 'fill-color', p.pitch)

  safeSetPaint(map, 'water', 'fill-color', p.water)
  safeSetPaint(map, 'waterway_river', 'line-color', p.water)
  safeSetPaint(map, 'waterway_other', 'line-color', p.water)
  safeSetPaint(map, 'waterway_tunnel', 'line-color', p.water)

  safeSetPaint(map, 'building', 'fill-color', p.buildingFill)
  safeSetPaint(map, 'building', 'fill-outline-color', p.buildingOutline)
  safeSetPaint(map, 'building-3d', 'fill-extrusion-color', p.building3d)
  // De lejos (vista de campus) los edificios OSM conservan solidez normal;
  // recién al acercarse mucho a una facultad se difuminan para dar protagonismo
  // al interior mapeado.
  safeSetPaint(map, 'building-3d', 'fill-extrusion-opacity', [
    'interpolate',
    ['linear'],
    ['zoom'],
    14,
    dark ? 0.88 : 0.86,
    16.3,
    dark ? 0.82 : 0.78,
    17.3,
    dark ? 0.36 : 0.3,
  ])

  for (const id of MINOR_ROADS) {
    safeSetPaint(map, id, 'line-color', p.roadMinor)
  }
  for (const id of PRIMARY_ROADS) {
    safeSetPaint(map, id, 'line-color', p.roadPrimary)
  }
  for (const id of MOTORWAYS) {
    safeSetPaint(map, id, 'line-color', p.roadMotorway)
  }
  for (const id of ROAD_CASINGS) {
    safeSetPaint(map, id, 'line-color', p.roadCasing)
  }
  for (const id of RAIL_LAYERS) {
    safeSetPaint(map, id, 'line-color', p.rail)
  }

  safeSetPaint(map, 'road_path_pedestrian', 'line-color', p.pedestrian)
  safeSetPaint(map, 'bridge_path_pedestrian', 'line-color', p.pedestrian)
  safeSetPaint(map, 'tunnel_path_pedestrian', 'line-color', p.pedestrian)

  for (const id of HIGHWAY_LABELS) {
    safeSetPaint(map, id, 'text-color', p.roadLabel)
    safeSetPaint(map, id, 'text-halo-color', p.roadHalo)
    safeSetPaint(map, id, 'text-halo-width', 1.4)
  }
  for (const id of POI_LABELS) {
    safeSetPaint(map, id, 'text-color', p.poiLabel)
    safeSetPaint(map, id, 'text-halo-color', p.poiHalo)
    safeSetPaint(map, id, 'text-halo-width', 1.2)
  }
  for (const id of PLACE_LABELS) {
    safeSetPaint(map, id, 'text-color', p.placeLabel)
    safeSetPaint(map, id, 'text-halo-color', p.poiHalo)
  }
}
