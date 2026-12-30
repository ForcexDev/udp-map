import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
} from 'maplibre-gl'
import type { Polygon } from 'geojson'
import {
  facultyLabelsGeoJSON,
  facultyPerimeterEntries,
  facultyPerimetersGeoJSON,
} from '@/shared/data/facultyStore'

// ─────────────────────────────────────────────────────────────────
// Capas de facultad (hoy solo Ingeniería):
//  1. faculty-perimeter-fill  → INVISIBLE. Es solo el blanco de clic que abre
//     el feed de la facultad.
//  2. faculty-buildings-3d-*  → edificios 3D dentro del perímetro en
//     rojo sólido uniforme (filtro espacial `within`)
//  3. faculty-perimeter-line  → el CONTORNO, que es lo único que se pinta.
// Referencias: maplibre.org/maplibre-gl-js/docs/examples/display-buildings-in-3d
//
// El perímetro se dibuja, pero no se rellena.
//
// Rellenarlo convertía una hectárea de campus en una mancha plana: tapaba las
// calles, competía con los pines y no decía nada que el contorno no diga mejor.
// El contorno sí hace falta y va a todos los zooms: es lo único que enseña
// dónde empieza y termina una facultad cuando estás lejos y todavía no se ven
// sus edificios, y lo que ancla el mapeo interior cuando estás cerca.
//
// La capa de relleno se queda con opacidad 0 en vez de borrarse:
// `queryRenderedFeatures` sigue devolviéndola —la opacidad de pintado no
// afecta al golpeo— así que tocar dentro del perímetro sigue abriendo el feed
// de la facultad sin necesidad de otro mecanismo.
// ─────────────────────────────────────────────────────────────────

/** Rojo UDP para los edificios de la facultad. */
const FACULTY_RED = '#C22B38'

function facultyStylePalette(dark: boolean) {
  return dark
    ? {
        tint: '#D94854',
        tintOpacity: 0.09,
        line: '#E0525E',
        lineOpacity: 0.72,
        text: '#F5BFC3',
        halo: 'rgba(24, 28, 36, 0.92)',
      }
    : {
        tint: '#C22B38',
        tintOpacity: 0.045,
        line: '#B82936',
        lineOpacity: 0.65,
        text: '#8F1D27',
        halo: 'rgba(255, 255, 255, 0.94)',
      }
}

/**
 * `within` exige que la huella del edificio quede COMPLETA dentro del polígono
 * y el perímetro corre pegado a las fachadas, así que para el filtro se expande
 * el polígono unos metros hacia afuera (desplazando cada vértice desde el
 * centroide). El pintado del interior y el borde usan el polígono original.
 */
function expandPolygon(polygon: Polygon, meters: number): Polygon {
  const M_PER_DEG_LAT = 111_320
  return {
    type: 'Polygon',
    coordinates: polygon.coordinates.map((ring) => {
      const cLng = ring.reduce((s, p) => s + p[0], 0) / ring.length
      const cLat = ring.reduce((s, p) => s + p[1], 0) / ring.length
      const mPerDegLng = M_PER_DEG_LAT * Math.cos((cLat * Math.PI) / 180)
      return ring.map(([lng, lat]) => {
        const dx = (lng - cLng) * mPerDegLng
        const dy = (lat - cLat) * M_PER_DEG_LAT
        const dist = Math.hypot(dx, dy) || 1
        return [
          lng + ((dx / dist) * meters) / mPerDegLng,
          lat + ((dy / dist) * meters) / M_PER_DEG_LAT,
        ]
      })
    }),
  }
}

const PERIMETER_SOURCE = 'faculty-perimeters'
const PERIMETER_LABELS_SOURCE = 'faculty-perimeter-labels'
const FILL_LAYER = 'faculty-perimeter-fill'
const TINT_LAYER = 'faculty-perimeter-tint'
const LINE_LAYER = 'faculty-perimeter-line'
const LABEL_LAYER = 'faculty-perimeter-labels'

/**
 * El relleno del perímetro es además el blanco de clic que abre el feed de la
 * facultad, así que su id lo necesita el manejador de clics de `MapView`.
 */
export const PERIMETER_FILL_LAYER = FILL_LAYER
const BUILDINGS_LAYER_PREFIX = 'faculty-buildings-3d-'
const buildingsLayerId = (facultyId: string) => `${BUILDINGS_LAYER_PREFIX}${facultyId}`

/** El source de edificios del estilo cargado, o el de OpenFreeMap por defecto. */
function buildingSourceOf(map: MapLibreMap): { source: string; sourceLayer: string } | null {
  const baseExtrusion = (map.getStyle().layers ?? []).find((l) => l.type === 'fill-extrusion')
  const source = String(
    (baseExtrusion && 'source' in baseExtrusion && baseExtrusion.source) || 'openmaptiles',
  )
  if (!map.getSource(source)) return null
  return {
    source,
    sourceLayer: String(
      (baseExtrusion && 'source-layer' in baseExtrusion && baseExtrusion['source-layer']) ||
        'building',
    ),
  }
}

/**
 * Una capa de edificios 3D por facultad CON perímetro, y ninguna de más.
 *
 * Se sincroniza en vez de solo añadir porque los perímetros ya no son una
 * constante del bundle: llegan de la base y se redibujan desde `/admin/mapeo`.
 * Sin la parte de quitar, redibujar un perímetro dejaría la capa vieja pintando
 * los edificios del trazo anterior encima del nuevo.
 */
function syncBuildingLayers(map: MapLibreMap, source: string, sourceLayer: string) {
  if (!map.getSource(source)) return

  const entries = facultyPerimeterEntries()
  const wanted = new Set(entries.map(([facultyId]) => buildingsLayerId(facultyId)))

  for (const layer of map.getStyle().layers ?? []) {
    if (layer.id.startsWith(BUILDINGS_LAYER_PREFIX) && !wanted.has(layer.id)) {
      map.removeLayer(layer.id)
    }
  }

  for (const [facultyId, polygon] of entries) {
    const id = buildingsLayerId(facultyId)
    // `within` exige la huella COMPLETA dentro, y el perímetro corre pegado a
    // las fachadas: por eso se expande unos metros solo para el filtro.
    const filter = ['within', expandPolygon(polygon, 8)] as unknown as FilterSpecification
    originalFiltersOf(map).set(id, filter)
    if (map.getLayer(id)) {
      map.setFilter(id, withOsmExclusion(map, filter))
      continue
    }
    map.addLayer({
      id,
      type: 'fill-extrusion',
      source,
      'source-layer': sourceLayer,
      minzoom: 14,
      filter: withOsmExclusion(map, filter) ?? undefined,
      paint: {
        'fill-extrusion-color': FACULTY_RED,
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        // Opacidad 1 + sin gradiente vertical = color plano y uniforme.
        'fill-extrusion-opacity': 1,
        'fill-extrusion-vertical-gradient': false,
      },
    })
  }
}

/**
 * Repinta los contornos con los perímetros que haya ahora en `facultyStore`.
 *
 * Se llama cuando el catálogo se rehidrata desde la base, que ocurre DESPUÉS de
 * que el mapa se monte: las capas se crearon con la semilla estática y hay que
 * ponerlas al día. Es idempotente y barato — un `setData` y, como mucho, alta y
 * baja de una capa por facultad.
 */
export function refreshFacultyPerimeters(map: MapLibreMap, language = 'es') {
  const source = map.getSource(PERIMETER_SOURCE) as GeoJSONSource | undefined
  if (!source) return
  source.setData(facultyPerimetersGeoJSON())

  const labelsSource = map.getSource(PERIMETER_LABELS_SOURCE) as GeoJSONSource | undefined
  labelsSource?.setData(facultyLabelsGeoJSON(language))

  const building = buildingSourceOf(map)
  if (building) syncBuildingLayers(map, building.source, building.sourceLayer)
  syncPoiExclusions(map)
}

/**
 * Agrega las capas de facultad al estilo cargado. Idempotente: se puede
 * llamar de nuevo tras un cambio de estilo sin duplicar capas.
 */
export function addFacultyLayers(map: MapLibreMap, dark = false, language = 'es') {
  const layers = map.getStyle().layers ?? []
  const palette = facultyStylePalette(dark)
  // Un estilo nuevo trae sus capas con sus filtros de fábrica: los guardados
  // eran del anterior.
  originalFilters.delete(map)
  originalPoiFilters.delete(map)
  osmFilterState.delete(map)

  // Capa 3D base del estilo (en OpenFreeMap Liberty: 'building-3d',
  // source 'openmaptiles', source-layer 'building').
  let baseExtrusion = layers.find((l) => l.type === 'fill-extrusion')

  // Fallback: si el estilo no trae edificios 3D, agregarlos (ejemplo
  // display-buildings-in-3d de MapLibre) para poder resaltar encima.
  if (!baseExtrusion && !map.getLayer('building-3d')) {
    if (map.getSource('openmaptiles')) {
      map.addLayer({
        id: 'building-3d',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        'source-layer': 'building',
        minzoom: 14,
        paint: {
          'fill-extrusion-color': 'hsl(35,8%,85%)',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.8,
        },
      })
      baseExtrusion = map.getStyle().layers?.find((l) => l.type === 'fill-extrusion')
    }
  }

  const buildingSource = String(
    (baseExtrusion && 'source' in baseExtrusion && baseExtrusion.source) || 'openmaptiles',
  )
  const buildingSourceLayer = String(
    (baseExtrusion && 'source-layer' in baseExtrusion && baseExtrusion['source-layer']) ||
      'building',
  )

  if (!map.getSource(PERIMETER_SOURCE)) {
    map.addSource(PERIMETER_SOURCE, { type: 'geojson', data: facultyPerimetersGeoJSON() })
  }
  if (!map.getSource(PERIMETER_LABELS_SOURCE)) {
    map.addSource(PERIMETER_LABELS_SOURCE, {
      type: 'geojson',
      data: facultyLabelsGeoJSON(language),
    })
  }

  // 1) Blanco de clic del perímetro. Invisible a propósito: ver el comentario
  //    de cabecera. Va debajo de los edificios 3D.
  if (!map.getLayer(FILL_LAYER)) {
    map.addLayer(
      {
        id: FILL_LAYER,
        type: 'fill',
        source: PERIMETER_SOURCE,
        paint: {
          'fill-color': FACULTY_RED,
          'fill-opacity': 0,
        },
      },
      baseExtrusion?.id,
    )
  }

  // 1b) Tinte sutil de área para distinguir cada facultad del entorno urbano
  //     sin competir con las calles ni con el mapeo interior.
  if (!map.getLayer(TINT_LAYER)) {
    map.addLayer(
      {
        id: TINT_LAYER,
        type: 'fill',
        source: PERIMETER_SOURCE,
        paint: {
          'fill-color': palette.tint,
          'fill-opacity': palette.tintOpacity,
        },
      },
      baseExtrusion?.id,
    )
  } else {
    map.setPaintProperty(TINT_LAYER, 'fill-color', palette.tint)
    map.setPaintProperty(TINT_LAYER, 'fill-opacity', palette.tintOpacity)
  }

  // 2) Edificios 3D dentro del perímetro → rojo sólido uniforme.
  //    `within` selecciona solo las huellas contenidas en el polígono.
  syncBuildingLayers(map, buildingSource, buildingSourceLayer)

  // 3) Contorno fino y sereno, visible en vista de campus y dentro de la facultad.
  const lineWidth: ExpressionSpecification = [
    'interpolate',
    ['linear'],
    ['zoom'],
    14,
    1.3,
    16.5,
    1.6,
    18,
    1.8,
  ]
  if (!map.getLayer(LINE_LAYER)) {
    map.addLayer({
      id: LINE_LAYER,
      type: 'line',
      source: PERIMETER_SOURCE,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': palette.line,
        'line-width': lineWidth,
        'line-opacity': palette.lineOpacity,
      },
    })
  } else {
    map.setPaintProperty(LINE_LAYER, 'line-color', palette.line)
    map.setPaintProperty(LINE_LAYER, 'line-width', lineWidth)
    map.setPaintProperty(LINE_LAYER, 'line-opacity', palette.lineOpacity)
  }

  // 4) Nombre de cada facultad derivado de `FACULTIES` (sin índice paralelo).
  // Centrado dentro de su propio perímetro con padding 0 y escala compacta para
  // que facultades adyacentes (Ciencias Sociales, Filosofía, Comercio, DTI)
  // aparezcan sin exigir zoom extremo y sin salirse de su polígono.
  if (!map.getLayer(LABEL_LAYER)) {
    map.addLayer({
      id: LABEL_LAYER,
      type: 'symbol',
      source: PERIMETER_LABELS_SOURCE,
      minzoom: 14,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Noto Sans Bold'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 14, 9, 15.2, 10, 16.5, 11],
        'text-max-width': 8,
        'text-line-height': 1.1,
        'text-letter-spacing': 0.01,
        'text-padding': 0,
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': palette.text,
        'text-halo-color': palette.halo,
        'text-halo-width': 1.6,
        'text-halo-blur': 0.4,
        'text-opacity': [
          'interpolate',
          ['linear'],
          ['zoom'],
          14,
          0.85,
          15.5,
          0.95,
          17.4,
          0.9,
          18.4,
          0.65,
        ],
      },
    })
  } else {
    map.setPaintProperty(LABEL_LAYER, 'text-color', palette.text)
    map.setPaintProperty(LABEL_LAYER, 'text-halo-color', palette.halo)
  }

  syncPoiExclusions(map)
}

const BASE_POI_LAYERS = ['poi_r1', 'poi_r7', 'poi_r20'] as const
const originalPoiFilters = new WeakMap<MapLibreMap, Map<string, FilterSpecification | null>>()

/**
 * Expresión MapLibre que oculta los POIs puntuales de OpenStreetMap (`poi_r1`,
 * `poi_r7`, `poi_r20`) que caen dentro de algún perímetro trazado de facultad
 * (p. ej. `Starbucks` dentro de Biblioteca, `Facultad de Psicología` o
 * `Sociedad Chilena de Ciencia de la Computación`), sin tocar cafés ni comercios
 * de la vereda de enfrente ni `poi_transit` (Metro y paraderos).
 *
 * A diferencia de `building-3d` (polígonos, donde se usa `distance`), los POIs
 * son `Point`/`MultiPoint`, así que `within` sí los evalúa de forma nativa.
 */
export function poiPerimeterExclusionFilter(polygons: Polygon[]): ExpressionSpecification | null {
  const coordinates = polygons
    .filter((p) => Array.isArray(p.coordinates) && (p.coordinates[0]?.length ?? 0) >= 4)
    .map((p) => p.coordinates)
  if (coordinates.length === 0) return null
  return ['!', ['within', { type: 'MultiPolygon', coordinates }]] as ExpressionSpecification
}

function syncPoiExclusions(map: MapLibreMap) {
  if (typeof map.getLayer !== 'function' || typeof map.setFilter !== 'function') return
  let originals = originalPoiFilters.get(map)
  if (!originals) {
    originals = new Map()
    originalPoiFilters.set(map, originals)
  }
  const polygons = facultyPerimeterEntries().map(([, polygon]) => polygon)
  const exclusion = poiPerimeterExclusionFilter(polygons)

  for (const id of BASE_POI_LAYERS) {
    if (!map.getLayer(id)) continue
    if (!originals.has(id)) {
      originals.set(id, typeof map.getFilter === 'function' ? (map.getFilter(id) ?? null) : null)
    }
    const base = originals.get(id) ?? null
    const next = exclusion
      ? ((base ? ['all', base, exclusion] : exclusion) as unknown as FilterSpecification)
      : base
    try {
      map.setFilter(id, next)
    } catch {
      // Un filtro heredado incompatible conserva la visibilidad base.
    }
  }
}

// ── Edificios vistos por dentro ─────────────────────────────────────────────
//
// Mientras un edificio se ve por dentro en 3D —navegando o con los pisos
// separados— su caja de OSM, y la roja de la facultad, lo tapan entero. Se
// excluyen SOLO esas huellas. El prototipo quitaba todas las extrusiones del
// estilo, y en la aplicación eso rompería el 3D del resto del campus.

export type OsmBuildingFilter =
  | { mode: 'all' }
  | { mode: 'none' }
  | {
      mode: 'faculty'
      facultyPolygon: Polygon | null
      excludedFootprints: Polygon[]
    }

/**
 * Filtro MapLibre que excluye cualquier polígono OSM (`building-3d`) que toque
 * o solape alguna huella ya modelada en 3D.
 *
 * Se usa `distance` y NO `within`: en MapLibre GL JS, `within` solo evalúa
 * `Point` y `LineString` y devuelve siempre `false` para geometrías `Polygon`
 * (como `building-3d`), por lo que `['!', ['within', …]]` nunca ocultaba
 * ningún edificio OSM. `distance` sí implementa `polygonToGeometryDistance` y
 * devuelve `0` cuando un bloque OSM intersecta cualquier huella del
 * `MultiPolygon`, incluso si el bloque OSM sobresale del edificio trazado.
 */
export function osmExclusionFilter(polygons: Polygon[]): ExpressionSpecification | null {
  const coordinates = polygons
    .filter((p) => Array.isArray(p.coordinates) && (p.coordinates[0]?.length ?? 0) >= 4)
    .map((p) => p.coordinates)
  if (coordinates.length === 0) return null
  return ['>', ['distance', { type: 'MultiPolygon', coordinates }], 0] as ExpressionSpecification
}

const osmFilterState = new WeakMap<MapLibreMap, OsmBuildingFilter>()
const originalFilters = new WeakMap<MapLibreMap, Map<string, FilterSpecification | null>>()

function originalFiltersOf(map: MapLibreMap): Map<string, FilterSpecification | null> {
  let filters = originalFilters.get(map)
  if (!filters) {
    filters = new Map()
    originalFilters.set(map, filters)
  }
  return filters
}

function withOsmExclusion(
  map: MapLibreMap,
  filter: FilterSpecification | null,
): FilterSpecification | null {
  const state = osmFilterState.get(map)
  if (!state || state.mode === 'all') return filter
  if (state.mode === 'none') return ['==', ['literal', 1], 0] as unknown as FilterSpecification

  // Al acercarse dentro de una facultad ya modelada en 3D se apagan los bloques
  // OSM vecinos para dejar la vista interior completamente despejada.
  if (state.facultyPolygon) {
    return ['==', ['literal', 1], 0] as unknown as FilterSpecification
  }

  const exclusion = osmExclusionFilter(state.excludedFootprints)
  if (!exclusion) return filter
  return (filter ? ['all', filter, exclusion] : exclusion) as unknown as FilterSpecification
}

export function setMappedFacultiesStyle(
  map: MapLibreMap,
  mappedFacultyIds: string[],
  dark: boolean,
): void {
  const palette = facultyStylePalette(dark)
  const hasMapped = mappedFacultyIds.length > 0

  if (map.getLayer(TINT_LAYER)) {
    map.setPaintProperty(
      TINT_LAYER,
      'fill-opacity',
      hasMapped
        ? [
            'step',
            ['zoom'],
            palette.tintOpacity,
            16,
            [
              'case',
              ['in', ['get', 'faculty_id'], ['literal', mappedFacultyIds]],
              0,
              palette.tintOpacity,
            ],
          ]
        : palette.tintOpacity,
    )
  }

  if (map.getLayer(LINE_LAYER)) {
    map.setPaintProperty(
      LINE_LAYER,
      'line-opacity',
      hasMapped
        ? [
            'step',
            ['zoom'],
            palette.lineOpacity,
            16,
            [
              'case',
              ['in', ['get', 'faculty_id'], ['literal', mappedFacultyIds]],
              0,
              palette.lineOpacity,
            ],
          ]
        : palette.lineOpacity,
    )
  }

  if (map.getLayer(LABEL_LAYER)) {
    map.setPaintProperty(
      LABEL_LAYER,
      'text-opacity',
      hasMapped
        ? [
            'step',
            ['zoom'],
            0.92,
            16,
            ['case', ['in', ['get', 'faculty_id'], ['literal', mappedFacultyIds]], 0, 0.88],
            18.4,
            ['case', ['in', ['get', 'faculty_id'], ['literal', mappedFacultyIds]], 0, 0.65],
          ]
        : ['interpolate', ['linear'], ['zoom'], 14, 0.85, 15.5, 0.95, 17.4, 0.9, 18.4, 0.65],
    )
  }
}

/**
 * Controla qué cajas de OSM se muestran en 3D.
 * Acepta el nuevo `OsmBuildingFilter` o la lista clásica de huellas excluidas.
 */
export function setBaseBuildingsHidden(
  map: MapLibreMap,
  filterOrFootprints: Polygon[] | OsmBuildingFilter,
): void {
  const next: OsmBuildingFilter = Array.isArray(filterOrFootprints)
    ? filterOrFootprints.length === 0
      ? { mode: 'all' }
      : { mode: 'faculty', facultyPolygon: null, excludedFootprints: filterOrFootprints }
    : filterOrFootprints

  const prev = osmFilterState.get(map)
  if (next.mode === 'all' && (!prev || prev.mode === 'all')) return
  osmFilterState.set(map, next)
  const originals = originalFiltersOf(map)
  for (const layer of map.getStyle().layers ?? []) {
    const isExtrusion = layer.type === 'fill-extrusion'
    const isBase2dBuilding =
      (layer.type === 'fill' || layer.type === 'line') &&
      'source-layer' in layer &&
      layer['source-layer'] === 'building'
    if (!isExtrusion && !isBase2dBuilding) continue
    // Las capas propias no son cajas de OSM: el volumen manual y el interior 3D.
    if (
      layer.id === 'mapping-buildings-3d' ||
      layer.id.startsWith('indoor-') ||
      layer.id.startsWith('outdoor-')
    )
      continue
    if (!originals.has(layer.id)) originals.set(layer.id, map.getFilter(layer.id) ?? null)
    const baseFilter = originals.get(layer.id) ?? null
    // En 2D (`building`), solo ocultamos las huellas OSM que pisan edificios
    // propios para no duplicar contornos, conservando las manzanas vecinas.
    let nextFilter: FilterSpecification | null
    if (isBase2dBuilding) {
      const exclusion =
        next.mode === 'faculty' ? osmExclusionFilter(next.excludedFootprints) : null
      nextFilter = exclusion
        ? ((baseFilter ? ['all', baseFilter, exclusion] : exclusion) as unknown as FilterSpecification)
        : baseFilter
    } else {
      nextFilter = withOsmExclusion(map, baseFilter)
    }
    // Solo se toca el filtro y nunca `visibility`: el modo 2D/3D es el único
    // dueño de encender o apagar `fill-extrusion` (`setBuildingsVisible`).
    try {
      map.setFilter(layer.id, nextFilter)
    } catch {
      // Un filtro heredado del estilo con sintaxis antigua no se puede combinar
      // con una expresión; ese edificio seguirá tapando, no rompe el mapa.
    }
  }
}
