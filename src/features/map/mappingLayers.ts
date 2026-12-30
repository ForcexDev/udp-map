import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { Area, Building, BuildingFloor } from '@/shared/types/database'
import { BUILDING_COLOR, buildingHeightM, getAreaStyle, isCoreKind } from '@/features/mapping/areaStyles'
import { areaVisibleOnFloor, GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { FLOOR_HEIGHT_M } from '@/shared/utils/indoor/projection'

// ─────────────────────────────────────────────────────────────────────────────
// El mapeo interior pintado en el mapa público.
//
// Lo dibujado aparece de golpe al mismo zoom, edificios y áreas juntos:
//
//   zoom ≥ 16    huellas de edificio y áreas. Dan estructura al perímetro.
//   zoom ≥ 16.5  el nombre corto del edificio; el completo a partir de 18.
//   zoom ≥ 17    el nombre del área.
//
// Las áreas entraban antes a 17.5 y los edificios a 16. En la banda intermedia
// se veían las huellas pero el patio no, y al alejarte desaparecía él solo: un
// hueco de vista y media que se leía como que el patio iba y venía. Un mapeo es
// una sola cosa; entra entera o no entra.
//
// Los edificios que no tienen la planta activa se atenúan, que es la forma de
// decir "este no tiene subterráneo" sin borrarlo del mapa. El atenuado va con
// transición: sin ella la opacidad saltaba de golpe y se leía como parpadeo.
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
export const MAPPING_MIN_ZOOM = 16

/**
 * Por debajo de este zoom no se entra en ninguna facultad y no hay selector de
 * plantas. Más lejos que esto la facultad entera cabe en el dedo y elegir un
 * piso no significa nada porque no se distingue nada.
 */
export const INDOOR_MIN_ZOOM = 16.6

/**
 * Y no se sale hasta bajar de aquí. El margen evita parpadeos cuando el gesto
 * de zoom se queda rondando el umbral.
 */
export const INDOOR_EXIT_ZOOM = 16.3

/** Cuánto se agranda el perímetro antes de dar a alguien por fuera. */
export const INDOOR_EXIT_MARGIN_M = 5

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

function buildingFeature(
  building: Building,
  height: number,
  dimmed: boolean,
  in3d: boolean,
  activeFloorSelected: boolean,
  labelOpacity: number,
): Feature<Polygon> {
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
      // Cuando `IndoorScene` dibuja este edificio en 3D, su huella 2D plana se
      // oculta (opacidad 0). En 2D sin planta activa usa un tinte suave (0.09)
      // para armonizar con facultades sin dividir; con planta activa resalta
      // claramente (0.24) los edificios que la tienen y atenúa (0.03) el resto.
      opacity: in3d ? 0 : dimmed ? 0.03 : activeFloorSelected ? 0.24 : 0.09,
      lineOpacity: in3d ? 0 : dimmed ? 0.14 : activeFloorSelected ? 0.95 : 0.72,
      lineWidth: activeFloorSelected && !dimmed ? 2 : 1.3,
      textOpacity: labelOpacity,
    },
    geometry: building.footprint,
  }
}

function areaFeature(area: Area, outdoorDimmed = false): Feature<Polygon> {
  const style = getAreaStyle(area.kind)
  return {
    type: 'Feature',
    id: area.id,
    properties: {
      id: area.id,
      facultyId: area.faculty_id,
      name: area.name,
      // El tipo libre solo aplica a `other`; en núcleos (escaleras/ascensores)
      // `custom_kind` guarda la configuración interna (`u:1`, `e:5:0:0`).
      kindLabel: area.kind === 'other' && area.custom_kind ? area.custom_kind : style.label,
      color: area.color ?? style.color,
      isCore: isCoreKind(area.kind),
      opacity: outdoorDimmed ? 0.04 : style.opacity,
      lineOpacity: outdoorDimmed ? 0.15 : 0.75,
      textOpacity: outdoorDimmed ? 0.25 : 1,
    },
    geometry: area.polygon,
  }
}

/**
 * Colores del texto de las etiquetas, por tema.
 *
 * El halo es del color del fondo del mapa, no siempre blanco: en modo oscuro un
 * halo blanco alrededor de letras oscuras dibuja un contorno luminoso que se
 * lee peor que el texto. Se invierten los dos.
 */
function labelPaint(dark: boolean) {
  return {
    'text-color': dark ? '#e4e4e7' : '#3f3f46',
    'text-halo-color': dark ? '#18181b' : '#ffffff',
  }
}

/**
 * Agrega las capas del mapeo. Idempotente: se puede repetir tras un setStyle,
 * y entonces solo refresca los colores que dependen del tema.
 */
function buildingLabelPaint(dark: boolean) {
  return {
    'text-color': dark ? '#f5f5f4' : '#7f1d1d',
    'text-halo-color': dark ? '#18181b' : '#ffffff',
  }
}

export function addMappingLayers(map: MapLibreMap, dark = false): void {
  const label = labelPaint(dark)
  const buildingLabel = buildingLabelPaint(dark)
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
        'fill-color': ['get', 'color'],
        'fill-opacity': ['get', 'opacity'],
        'fill-opacity-transition': { duration: 220, delay: 0 },
      },
    })
  }

  if (!map.getLayer('mapping-buildings-line')) {
    map.addLayer({
      id: 'mapping-buildings-line',
      type: 'line',
      source: BUILDINGS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['coalesce', ['get', 'lineWidth'], 1.3],
        'line-opacity': ['get', 'lineOpacity'],
        'line-opacity-transition': { duration: 220, delay: 0 },
      },
    })
  }

  if (!map.getLayer(AREA_FILL_LAYER)) {
    map.addLayer({
      id: AREA_FILL_LAYER,
      type: 'fill',
      source: AREAS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      paint: {
        'fill-color': ['get', 'color'],
        'fill-opacity': ['get', 'opacity'],
        'fill-opacity-transition': { duration: 220, delay: 0 },
      },
    })
  }

  if (!map.getLayer('mapping-areas-line')) {
    map.addLayer({
      id: 'mapping-areas-line',
      type: 'line',
      source: AREAS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 1.2,
        'line-opacity': ['coalesce', ['get', 'lineOpacity'], 0.75],
        'line-opacity-transition': { duration: 220, delay: 0 },
      },
    })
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

  // Etiquetas de áreas (Patio, salas) van ANTES que las de edificios para que
  // en MapLibre el nombre del edificio siempre tenga prioridad. `step` va en la
  // raíz de `text-field` (MapLibre exige `zoom` en la raíz) y deja vacío el
  // texto de núcleos ("Ascensor"/"Escalera") bajo zoom 18 para no tapar a E441.
  if (!map.getLayer('mapping-areas-label')) {
    map.addLayer({
      id: 'mapping-areas-label',
      type: 'symbol',
      source: AREAS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      layout: {
        'text-field': [
          'step',
          ['zoom'],
          ['case', ['boolean', ['get', 'isCore'], false], '', ['get', 'name']],
          18,
          ['get', 'name'],
        ],
        'text-size': 11,
        'text-font': ['Noto Sans Regular'],
        // Antes que solaparse, se esconde: dos nombres encimados no se leen.
        'text-allow-overlap': false,
        'text-padding': 2,
        'symbol-sort-key': 1,
      },
      paint: {
        ...label,
        'text-halo-width': 1.4,
        'text-opacity': ['coalesce', ['get', 'textOpacity'], 1],
      },
    })
  } else {
    map.setPaintProperty('mapping-areas-label', 'text-color', label['text-color'])
    map.setPaintProperty('mapping-areas-label', 'text-halo-color', label['text-halo-color'])
  }

  // El nombre del edificio en 2D y 3D: centrado dentro de su propia huella (sin
  // `text-variable-anchor`, que desplazaba «Edificio» sobre el borde vecino),
  // con `text-allow-overlap: true` para que nunca desaparezcan «Casino y
  // Kiosco» ni «E441» por chocar con POIs o edificios adyacentes.
  if (!map.getLayer('mapping-buildings-label')) {
    map.addLayer({
      id: 'mapping-buildings-label',
      type: 'symbol',
      source: BUILDINGS_SOURCE,
      minzoom: MAPPING_MIN_ZOOM,
      layout: {
        'text-field': ['step', ['zoom'], ['get', 'shortName'], 18.2, ['get', 'name']],
        'text-size': ['step', ['zoom'], 10.5, 17.5, 11.5, 18.5, 12.5],
        'text-font': ['Noto Sans Bold'],
        'text-max-width': 8,
        'text-line-height': 1.1,
        'text-padding': 1,
        'text-allow-overlap': true,
        'symbol-sort-key': 0,
      },
      paint: {
        ...buildingLabel,
        'text-halo-width': 1.6,
        'text-opacity': ['coalesce', ['get', 'textOpacity'], 1],
      },
    })
  } else {
    map.setFilter('mapping-buildings-label', null)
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
      const labelOpacity = hiddenByFocus || occluded.has(b.id) ? 0 : dimmed ? 0.26 : 1
      // Si `IndoorScene` ya pinta las losas 3D de este edificio, apagamos su
      // caja maciza `mapping-buildings-3d` (height 0) y su huella 2D plana.
      const height = in3d ? 0 : building3dMassHeight(b, floors)
      return buildingFeature(b, height, dimmed, in3d, inActiveFaculty, labelOpacity)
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
      const feature = areaFeature(a, outdoorDimmed)
      // En «Todo» 3D se ve la fachada: «Escalera» flotaría encima de un muro.
      const onFacade = interior3d.size > 0 && activeFloor === null && isCoreKind(a.kind)
      if (onFacade || occluded.has(a.id)) {
        feature.properties = { ...feature.properties, textOpacity: 0 }
      }
      return feature
    }),
  })
}
