import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { Area, Building, BuildingFloor } from '@/shared/types/database'
import {
  BUILDING_COLOR,
  UNDEFINED_ROOM,
  buildingHeightM,
  getAreaStyle,
  isCoreKind,
} from '@/features/mapping/areaStyles'
import { areaVisibleOnFloor, GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { polygonAreaM2 } from '@/shared/utils/geometry'
import { FLOOR_HEIGHT_M } from '@/shared/utils/indoor/projection'
import { MAP_INDOOR, MAP_LABELS } from './mapConfig'

// ─────────────────────────────────────────────────────────────────────────────
// El mapeo interior pintado en el mapa público.
//
// Las huellas y áreas entran suaves desde `MAPPING_MIN_ZOOM` (16), mientras las
// etiquetas siguen la escalera cartográfica definida en `mapConfig.ts`:
//
//   zoom ≥ 16.0  huellas 2D y áreas (mandan las etiquetas de facultad).
//   zoom ≥ 17.0  nombres cortos de edificios en complejos multi-edificio (≥2 ed.).
//   zoom ≥ 17.3  nombres de áreas exteriores (patios, jardines, explanadas).
//   zoom ≥ 18.0  salas nombradas 2D de la planta por defecto (si hay planta
//                activa, ya asoman desde 17.4 al elegir piso).
//   zoom ≥ 19.0  nombres completos de edificios y núcleos (`Ascensor`/`Escalera`).
//
// En facultades de 1 solo edificio (incluido «Pisos rápidos»), la etiqueta de
// facultad representa la sede a todos los zooms y `hideLabel` suprime la
// etiqueta del único edificio para evitar duplicados y cajas fantasma.
// ─────────────────────────────────────────────────────────────────────────────

const BUILDINGS_SOURCE = 'mapping-buildings'
const AREAS_SOURCE = 'mapping-areas'

export const BUILDING_FILL_LAYER = 'mapping-buildings-fill'
export const AREA_FILL_LAYER = 'mapping-areas-fill'

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

/**
 * A partir de aquí se ve el mapeo: huellas y áreas a la vez. Más lejos que esto
 * un edificio de 40 m cabe en el dedo y lo único que sitúa la facultad es el
 * contorno de su perímetro, que no tiene umbral.
 */
export const MAPPING_MIN_ZOOM = MAP_INDOOR.mappingMinZoom

/**
 * Por debajo de este zoom no se entra en ninguna facultad y no hay selector de
 * plantas. Más lejos que esto la facultad entera cabe en el dedo y elegir un
 * piso no significa nada porque no se distingue nada.
 */
export const INDOOR_MIN_ZOOM = MAP_INDOOR.enterZoom

/**
 * Y no se sale hasta bajar de aquí. El margen evita parpadeos cuando el gesto
 * de zoom se queda rondando el umbral.
 */
export const INDOOR_EXIT_ZOOM = MAP_INDOOR.exitZoom

/** Cuánto se agranda el perímetro antes de dar a alguien por fuera. */
export const INDOOR_EXIT_MARGIN_M = MAP_INDOOR.exitMarginM

export { buildingHeightM }

/**
 * Altura del volumen arquitectónico 3D en vista lejana (`mapping-buildings-3d`).
 * Si el edificio declara `height_m > 0` usa ese valor; si no pero ya tiene
 * plantas mapeadas, estima `pisos_sobre_suelo × FLOOR_HEIGHT_M` para que al
 * reemplazar OSM nunca desaparezca en un hueco plano.
 */
export function building3dMassHeight(building: Building, floors: BuildingFloor[]): number {
  const explicit = buildingHeightM(building)
  if (explicit > 0) return explicit
  const own = floors.filter((f) => f.building_id === building.id)
  if (own.length === 0) return 0
  const above = own.filter((f) => f.level > 0).length
  return Math.max(1, above) * FLOOR_HEIGHT_M
}

/**
 * Tono arquitectónico sobrio para edificios mapeados en el mapa público (los
 * colores vivos de `buildings.color` se conservan solo en `/admin/mapeo`).
 */
export function publicBuilding3dColor(dark: boolean): string {
  return dark ? '#384152' : '#E8EBF0'
}

type BuildingVisualState = 'hidden' | 'dimmed' | 'highlighted' | 'normal'

function buildingFeature(
  building: Building,
  height: number,
  dimmed: boolean,
  in3d: boolean,
  activeFloorSelected: boolean,
  labelOpacity: number,
  hideLabel: boolean,
): Feature<Polygon> {
  const areaM2 = polygonAreaM2(building.footprint)
  const visualState: BuildingVisualState = in3d
    ? 'hidden'
    : dimmed
      ? 'dimmed'
      : activeFloorSelected
        ? 'highlighted'
        : 'normal'
  return {
    type: 'Feature',
    id: building.id,
    properties: {
      id: building.id,
      facultyId: building.faculty_id,
      name: building.name,
      shortName: building.short_name || building.name,
      color: building.color ?? BUILDING_COLOR,
      height,
      in3d,
      visualState,
      // Cuando `IndoorScene` dibuja este edificio en 3D, su huella 2D plana se
      // oculta (opacidad 0). En 2D la paleta arquitectónica se gobierna por
      // `visualState` en las capas de pintura; estas propiedades conservan la
      // semántica de estado para compatibilidad de pruebas y diagnóstico.
      opacity: in3d ? 0 : dimmed ? 0.03 : activeFloorSelected ? 0.24 : 0.09,
      lineOpacity: in3d ? 0 : dimmed ? 0.14 : activeFloorSelected ? 0.95 : 0.72,
      lineWidth: activeFloorSelected && !dimmed ? 2 : 1.3,
      dimmed,
      textOpacity: labelOpacity,
      hideLabel,
      sortKey: -Math.round(areaM2),
    },
    geometry: building.footprint,
  }
}

type AreaLabelScope = 'outdoor' | 'indoor' | 'core'

function areaFeature(
  area: Area,
  outdoorDimmed = false,
  onActiveFloor = false,
  suppressLabel = false,
): Feature<Polygon> {
  const style = getAreaStyle(area.kind)
  const core = isCoreKind(area.kind)
  const scope: AreaLabelScope = core ? 'core' : area.building_id === null ? 'outdoor' : 'indoor'
  const areaM2 = polygonAreaM2(area.polygon)
  const trimmed = area.name.trim()
  const hiddenIndoorKind =
    scope === 'indoor' &&
    (trimmed === '' ||
      trimmed === UNDEFINED_ROOM ||
      area.kind === 'corridor' ||
      area.kind === 'service')
  const label = hiddenIndoorKind ? '' : trimmed
  const hideLabel = suppressLabel || label === ''
  const sortKey =
    scope === 'core'
      ? 20_000
      : scope === 'outdoor'
        ? -Math.round(areaM2)
        : 10_000 - Math.round(areaM2)
  return {
    type: 'Feature',
    id: area.id,
    properties: {
      id: area.id,
      facultyId: area.faculty_id,
      kind: area.kind,
      isOutdoor: scope === 'outdoor',
      hasCustomColor: area.color !== null,
      name: area.name,
      label,
      scope,
      onActiveFloor,
      hideLabel,
      sortKey,
      // El tipo libre solo aplica a `other`; en núcleos (escaleras/ascensores)
      // `custom_kind` guarda la configuración interna (`u:1`, `e:5:0:0`).
      kindLabel: area.kind === 'other' && area.custom_kind ? area.custom_kind : style.label,
      color: area.color ?? style.color,
      isCore: core,
      dimmed: outdoorDimmed,
      opacity: outdoorDimmed ? 0.04 : style.opacity,
      lineOpacity: outdoorDimmed ? 0.15 : 0.75,
      textOpacity: suppressLabel ? 0 : outdoorDimmed ? 0.25 : 1,
    },
    geometry: area.polygon,
  }
}

/**
 * Paleta arquitectónica 2D unificada para edificios del mapa público.
 * Desacopla el 2D de `buildings.color` (pensado para fachadas 3D claras y
 * `/admin/mapeo`) para que ningún edificio desaparezca crema-sobre-crema ni
 * salga en colores chillones al azar.
 */
function building2dPaint(dark: boolean): {
  fillColor: ExpressionSpecification
  fillOpacity: ExpressionSpecification
  lineColor: ExpressionSpecification
  lineWidth: ExpressionSpecification
  lineOpacity: ExpressionSpecification
} {
  const p = dark
    ? {
        fillNormal: '#2E3545',
        fillHighlight: '#384154',
        fillDimmed: '#242935',
        lineNormal: '#66738A',
        lineHighlight: '#E0525E',
        lineDimmed: '#475266',
        lineDimmedOpacity: 0.3,
      }
    : {
        fillNormal: '#E2D9CE',
        fillHighlight: '#F0E4E1',
        fillDimmed: '#EDE6DD',
        lineNormal: '#8B8175',
        lineHighlight: '#B82936',
        lineDimmed: '#B8AEA2',
        lineDimmedOpacity: 0.35,
      }
  return {
    fillColor: [
      'match',
      ['get', 'visualState'],
      'highlighted',
      p.fillHighlight,
      'dimmed',
      p.fillDimmed,
      p.fillNormal,
    ],
    fillOpacity: [
      'match',
      ['get', 'visualState'],
      'hidden',
      0,
      'dimmed',
      0.48,
      'highlighted',
      0.95,
      0.92,
    ],
    lineColor: [
      'match',
      ['get', 'visualState'],
      'highlighted',
      p.lineHighlight,
      'dimmed',
      p.lineDimmed,
      p.lineNormal,
    ],
    lineWidth: ['match', ['get', 'visualState'], 'highlighted', 1.9, 'dimmed', 1.1, 1.2],
    lineOpacity: [
      'match',
      ['get', 'visualState'],
      'hidden',
      0,
      'dimmed',
      p.lineDimmedOpacity,
      'highlighted',
      0.95,
      0.85,
    ],
  }
}

/**
 * Paleta 2D sobria para áreas exteriores (`courtyard` travertino vs `green`
 * salvia) respetando `areas.color` manual si fue definido en `/admin/mapeo`.
 */
function area2dPaint(dark: boolean): {
  fillColor: ExpressionSpecification
  fillOpacity: ExpressionSpecification
  lineColor: ExpressionSpecification
  lineWidth: ExpressionSpecification
  lineOpacity: ExpressionSpecification
} {
  const p = dark
    ? {
        courtyardFill: '#282F3C',
        courtyardOpacity: 0.52,
        courtyardLine: '#475266',
        greenFill: '#3F6248',
        greenOpacity: 0.42,
        greenLine: '#568061',
        parkingFill: '#2C323E',
        parkingOpacity: 0.45,
        parkingLine: '#475266',
        sportsFill: '#335C7A',
        sportsOpacity: 0.35,
        sportsLine: '#4B7C9E',
      }
    : {
        courtyardFill: '#DDD4C6',
        courtyardOpacity: 0.48,
        courtyardLine: '#B5ABA0',
        greenFill: '#8FB876',
        greenOpacity: 0.3,
        greenLine: '#6F9A58',
        parkingFill: '#C4BCB0',
        parkingOpacity: 0.32,
        parkingLine: '#9F9689',
        sportsFill: '#6FA6C9',
        sportsOpacity: 0.24,
        sportsLine: '#578CAE',
      }
  const useOutdoorDefault: ExpressionSpecification = [
    'all',
    ['boolean', ['get', 'isOutdoor'], false],
    ['!', ['boolean', ['get', 'hasCustomColor'], false]],
  ]
  return {
    fillColor: [
      'case',
      useOutdoorDefault,
      [
        'match',
        ['get', 'kind'],
        'courtyard',
        p.courtyardFill,
        'green',
        p.greenFill,
        'parking',
        p.parkingFill,
        'sports',
        p.sportsFill,
        ['get', 'color'],
      ],
      ['get', 'color'],
    ],
    fillOpacity: [
      'case',
      ['boolean', ['get', 'dimmed'], false],
      0.08,
      useOutdoorDefault,
      [
        'match',
        ['get', 'kind'],
        'courtyard',
        p.courtyardOpacity,
        'green',
        p.greenOpacity,
        'parking',
        p.parkingOpacity,
        'sports',
        p.sportsOpacity,
        ['coalesce', ['get', 'opacity'], 0.16],
      ],
      ['coalesce', ['get', 'opacity'], 0.16],
    ],
    lineColor: [
      'case',
      useOutdoorDefault,
      [
        'match',
        ['get', 'kind'],
        'courtyard',
        p.courtyardLine,
        'green',
        p.greenLine,
        'parking',
        p.parkingLine,
        'sports',
        p.sportsLine,
        ['get', 'color'],
      ],
      ['get', 'color'],
    ],
    lineWidth: ['case', ['boolean', ['get', 'isOutdoor'], false], 0.9, 1.1],
    lineOpacity: [
      'case',
      ['boolean', ['get', 'dimmed'], false],
      0.12,
      ['boolean', ['get', 'isOutdoor'], false],
      0.42,
      ['coalesce', ['get', 'lineOpacity'], 0.6],
    ],
  }
}

/**
 * Colores del texto de áreas exteriores y salas (Tier 3/4), legibles sobre
 * patios en claro y oscuro pero subordinados a edificios y facultades.
 * El atenuado por planta inactiva va en `text-color` (expresión pura de datos)
 * para que `text-opacity` sea puro de cámara y no se estire a zooms enteros.
 */
function labelPaint(dark: boolean): {
  'text-color': ExpressionSpecification
  'text-halo-color': ExpressionSpecification
} {
  const normal = dark ? '#E2E8F0' : '#475569'
  const dimmed = dark ? 'rgba(226, 232, 240, 0.26)' : 'rgba(71, 85, 105, 0.26)'
  const halo = dark ? 'rgba(18, 22, 30, 0.92)' : 'rgba(255, 255, 255, 0.94)'
  const dimmedHalo = dark ? 'rgba(18, 22, 30, 0.26)' : 'rgba(255, 255, 255, 0.35)'
  return {
    'text-color': ['case', ['boolean', ['get', 'dimmed'], false], dimmed, normal],
    'text-halo-color': ['case', ['boolean', ['get', 'dimmed'], false], dimmedHalo, halo],
  }
}

/**
 * Colores del texto de edificios en complejos multi-edificio (Tier 2).
 * En modo claro usa pizarra arquitectónica (`#1E293B`) para reservar el rojo
 * institucional exclusivamente a las etiquetas de facultad (Tier 1).
 */
function buildingLabelPaint(dark: boolean): {
  'text-color': ExpressionSpecification
  'text-halo-color': ExpressionSpecification
} {
  const normal = dark ? '#F4F4F5' : '#1E293B'
  const dimmed = dark ? 'rgba(244, 244, 245, 0.28)' : 'rgba(30, 41, 59, 0.28)'
  const halo = dark ? 'rgba(20, 24, 33, 0.95)' : '#ffffff'
  const dimmedHalo = dark ? 'rgba(20, 24, 33, 0.28)' : 'rgba(255, 255, 255, 0.35)'
  return {
    'text-color': ['case', ['boolean', ['get', 'dimmed'], false], dimmed, normal],
    'text-halo-color': ['case', ['boolean', ['get', 'dimmed'], false], dimmedHalo, halo],
  }
}

export function addMappingLayers(map: MapLibreMap, dark = false): void {
  const label = labelPaint(dark)
  const buildingLabel = buildingLabelPaint(dark)
  const b2d = building2dPaint(dark)
  const a2d = area2dPaint(dark)
  if (!map.getSource(BUILDINGS_SOURCE)) {
    map.addSource(BUILDINGS_SOURCE, { type: 'geojson', data: EMPTY })
  }
  if (!map.getSource(AREAS_SOURCE)) {
    map.addSource(AREAS_SOURCE, { type: 'geojson', data: EMPTY })
  }

  if (!map.getLayer(BUILDING_FILL_LAYER)) {
    map.addLayer({
      id: BUILDING_FILL_LAYER,
      type: 'fill',
      source: BUILDINGS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      paint: {
        'fill-color': b2d.fillColor,
        'fill-opacity': b2d.fillOpacity,
        'fill-opacity-transition': { duration: 220, delay: 0 },
      },
    })
  } else {
    map.setPaintProperty(BUILDING_FILL_LAYER, 'fill-color', b2d.fillColor)
    map.setPaintProperty(BUILDING_FILL_LAYER, 'fill-opacity', b2d.fillOpacity)
  }

  if (!map.getLayer('mapping-buildings-line')) {
    map.addLayer({
      id: 'mapping-buildings-line',
      type: 'line',
      source: BUILDINGS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      paint: {
        'line-color': b2d.lineColor,
        'line-width': b2d.lineWidth,
        'line-opacity': b2d.lineOpacity,
        'line-opacity-transition': { duration: 220, delay: 0 },
      },
    })
  } else {
    map.setPaintProperty('mapping-buildings-line', 'line-color', b2d.lineColor)
    map.setPaintProperty('mapping-buildings-line', 'line-width', b2d.lineWidth)
    map.setPaintProperty('mapping-buildings-line', 'line-opacity', b2d.lineOpacity)
  }

  if (!map.getLayer(AREA_FILL_LAYER)) {
    map.addLayer({
      id: AREA_FILL_LAYER,
      type: 'fill',
      source: AREAS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      paint: {
        'fill-color': a2d.fillColor,
        'fill-opacity': a2d.fillOpacity,
        'fill-opacity-transition': { duration: 220, delay: 0 },
      },
    })
  } else {
    map.setPaintProperty(AREA_FILL_LAYER, 'fill-color', a2d.fillColor)
    map.setPaintProperty(AREA_FILL_LAYER, 'fill-opacity', a2d.fillOpacity)
  }

  if (!map.getLayer('mapping-areas-line')) {
    map.addLayer({
      id: 'mapping-areas-line',
      type: 'line',
      source: AREAS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      paint: {
        'line-color': a2d.lineColor,
        'line-width': a2d.lineWidth,
        'line-opacity': a2d.lineOpacity,
        'line-opacity-transition': { duration: 220, delay: 0 },
      },
    })
  } else {
    map.setPaintProperty('mapping-areas-line', 'line-color', a2d.lineColor)
    map.setPaintProperty('mapping-areas-line', 'line-width', a2d.lineWidth)
    map.setPaintProperty('mapping-areas-line', 'line-opacity', a2d.lineOpacity)
  }

  // Volumen 3D para edificios mapeados sin losas de IndoorScene (misma
  // translucidez 0.75 y acabado limpio sin degradado que `/admin/mapeo`).
  if (!map.getLayer('mapping-buildings-3d')) {
    map.addLayer({
      id: 'mapping-buildings-3d',
      type: 'fill-extrusion',
      source: BUILDINGS_SOURCE,
      minzoom: 14,
      filter: ['>', ['get', 'height'], 0],
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-height': ['get', 'height'],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.75,
        'fill-extrusion-vertical-gradient': false,
      },
    })
  } else {
    map.setPaintProperty('mapping-buildings-3d', 'fill-extrusion-color', ['get', 'color'])
  }

  // Etiquetas de áreas (Tier 3 exteriores / Tier 4 salas 2D) van ANTES que
  // `mapping-buildings-label` para ceder siempre paso a edificios y facultades.
  // Los cortes en `text-field` usan enteros exactos (18 / 19) porque MapLibre
  // evalúa `layout.text-field` por `Math.floor(zoom)`; la entrada suave en 17.4
  // la gobiernan `minzoom` y `text-opacity` (que sí son continuos).
  if (!map.getLayer('mapping-areas-label')) {
    map.addLayer({
      id: 'mapping-areas-label',
      type: 'symbol',
      source: AREAS_SOURCE,
      minzoom: MAP_LABELS.outdoorAreaMinZoom,
      filter: ['all', ['!=', ['get', 'hideLabel'], true], ['!=', ['get', 'label'], '']],
      layout: {
        'text-field': [
          'step',
          ['zoom'],
          [
            'case',
            [
              'any',
              ['==', ['get', 'scope'], 'outdoor'],
              [
                'all',
                ['==', ['get', 'scope'], 'indoor'],
                ['boolean', ['get', 'onActiveFloor'], false],
              ],
            ],
            ['get', 'label'],
            '',
          ],
          MAP_LABELS.defaultFloorRoomMinZoom,
          ['case', ['!=', ['get', 'scope'], 'core'], ['get', 'label'], ''],
          MAP_LABELS.coreLabelMinZoom,
          ['get', 'label'],
        ],
        'text-size': ['interpolate', ['linear'], ['zoom'], 17.3, 9.8, 18.4, 10.8],
        'text-font': ['Noto Sans Regular'],
        'text-max-width': 8,
        'text-line-height': 1.1,
        'text-allow-overlap': false,
        'text-padding': 4,
        'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 0],
      },
      paint: {
        ...label,
        'text-halo-width': 1.35,
        'text-halo-blur': 0.3,
        // Expresión pura de cámara (sin `get`): evalúa exacto `17.3 → 17.6`.
        'text-opacity': [
          'interpolate',
          ['linear'],
          ['zoom'],
          MAP_LABELS.outdoorAreaMinZoom,
          0,
          MAP_LABELS.outdoorAreaFadeEnd,
          0.94,
        ],
      },
    })
  } else {
    map.setPaintProperty('mapping-areas-label', 'text-color', label['text-color'])
    map.setPaintProperty('mapping-areas-label', 'text-halo-color', label['text-halo-color'])
  }

  // Etiquetas de edificios en complejos multi-edificio (Tier 2): entran en
  // `17.0` (cuando la facultad cede su etiqueta), ordenadas por superficie
  // descendente y sin solaparse (`text-allow-overlap: false`). Las sedes de 1
  // edificio y edificios ocluidos se excluyen con `filter` (`hideLabel`) para
  // no dejar cajas de colisión fantasma.
  if (!map.getLayer('mapping-buildings-label')) {
    map.addLayer({
      id: 'mapping-buildings-label',
      type: 'symbol',
      source: BUILDINGS_SOURCE,
      minzoom: MAP_LABELS.buildingMinZoom,
      filter: ['!=', ['get', 'hideLabel'], true],
      layout: {
        'text-field': [
          'step',
          ['zoom'],
          ['get', 'shortName'],
          MAP_LABELS.buildingFullNameZoom,
          ['get', 'name'],
        ],
        'text-size': ['interpolate', ['linear'], ['zoom'], 17, 11.2, 17.8, 11.5, 18.6, 12.5],
        'text-font': ['Noto Sans Bold'],
        'text-max-width': 8.5,
        'text-line-height': 1.1,
        'text-padding': 3,
        'text-allow-overlap': false,
        'symbol-sort-key': ['coalesce', ['get', 'sortKey'], 0],
      },
      paint: {
        ...buildingLabel,
        'text-halo-width': 1.7,
        'text-halo-blur': 0.3,
        // Expresión pura de cámara (sin `get`): evalúa exacto `17.0 → 17.25`.
        'text-opacity': [
          'interpolate',
          ['linear'],
          ['zoom'],
          MAP_LABELS.buildingMinZoom,
          0,
          MAP_LABELS.buildingFadeEnd,
          1,
        ],
      },
    })
  } else {
    map.setFilter('mapping-buildings-label', ['!=', ['get', 'hideLabel'], true])
    map.setPaintProperty('mapping-buildings-label', 'text-color', buildingLabel['text-color'])
    map.setPaintProperty(
      'mapping-buildings-label',
      'text-halo-color',
      buildingLabel['text-halo-color'],
    )
  }
}

/**
 * Actualiza qué se ve, para la facultad y la planta activas.
 *
 * La planta manda sobre TODA la facultad a la vez, no sobre un edificio: elegir
 * "piso 2" enseña el segundo piso de los cuatro edificios. Un edificio que no
 * llegue a esa planta —el que no tiene subterráneo— se atenúa en vez de
 * desaparecer: sigue estando ahí, simplemente no tiene nada que enseñar.
 */
export function updateMappingData(
  map: MapLibreMap,
  buildings: Building[],
  floors: BuildingFloor[],
  areas: Area[],
  activeFacultyId: string | null,
  activeFloor: number | null,
  /** Edificios cuyo interior se pinta en 3D: su planta en 2D, a ras de suelo, sobra. */
  interior3d: ReadonlySet<string> = new Set(),
  /** Edificio enfocado en 3D: oculta las etiquetas de los vecinos para despejar la vista. */
  focusedBuildingId: string | null = null,
  /** Edificios y áreas cuyo nombre queda detrás de un volumen. */
  occluded: ReadonlySet<string> = new Set(),
): void {
  const buildingsSource = map.getSource(BUILDINGS_SOURCE) as GeoJSONSource | undefined
  const areasSource = map.getSource(AREAS_SOURCE) as GeoJSONSource | undefined
  if (!buildingsSource || !areasSource) return

  const hasLevel = (buildingId: string, level: number) =>
    floors.some((f) => f.building_id === buildingId && f.level === level)

  // Facultades con un solo edificio (incluido «Pisos rápidos») conservan su
  // etiqueta de facultad en el mapa y suprimen la etiqueta del único edificio.
  const buildingCountByFaculty = new Map<string, number>()
  for (const b of buildings) {
    buildingCountByFaculty.set(b.faculty_id, (buildingCountByFaculty.get(b.faculty_id) ?? 0) + 1)
  }

  buildingsSource.setData({
    type: 'FeatureCollection',
    features: buildings.map((b) => {
      const in3d = interior3d.has(b.id)
      const inActiveFaculty = activeFloor !== null && b.faculty_id === activeFacultyId
      const dimmed = inActiveFaculty && !hasLevel(b.id, activeFloor)
      const hiddenByFocus =
        in3d &&
        focusedBuildingId !== null &&
        b.faculty_id === activeFacultyId &&
        b.id !== focusedBuildingId
      const singleBuildingFaculty = (buildingCountByFaculty.get(b.faculty_id) ?? 0) <= 1
      const hideLabel = singleBuildingFaculty || hiddenByFocus || occluded.has(b.id)
      const labelOpacity = hideLabel ? 0 : dimmed ? 0.26 : 1
      // Si `IndoorScene` ya pinta las losas 3D de este edificio, apagamos su
      // caja maciza `mapping-buildings-3d` (height 0) y su huella 2D plana.
      const height = in3d ? 0 : building3dMassHeight(b, floors)
      return buildingFeature(b, height, dimmed, in3d, inActiveFaculty, labelOpacity, hideLabel)
    }),
  })

  const defaultFloorOf = new Map(buildings.map((b) => [b.id, b.default_floor]))
  const visible = areas.filter(
    (a) =>
      !(a.building_id !== null && interior3d.has(a.building_id)) &&
      areaVisibleOnFloor(a, activeFacultyId, activeFloor, (id) => defaultFloorOf.get(id)),
  )

  areasSource.setData({
    type: 'FeatureCollection',
    features: visible.map((a) => {
      // Áreas exteriores (p. ej. Patio) son planta baja (piso 1): al mirar
      // pisos superiores o subterráneos de esa facultad se difuminan igual que
      // los edificios que no llegan a esa planta.
      const outdoorDimmed =
        a.building_id === null &&
        activeFloor !== null &&
        activeFloor !== GROUND_LEVEL &&
        a.faculty_id === activeFacultyId
      const onActiveFloor =
        a.building_id !== null && activeFloor !== null && a.faculty_id === activeFacultyId
      // En «Todo» 3D se ve la fachada: «Escalera» flotaría encima de un muro.
      const onFacade = interior3d.size > 0 && activeFloor === null && isCoreKind(a.kind)
      const suppressLabel = onFacade || occluded.has(a.id)
      return areaFeature(a, outdoorDimmed, onActiveFloor, suppressLabel)
    }),
  })
}
