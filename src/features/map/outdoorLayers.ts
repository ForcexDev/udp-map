import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { Building, BuildingFloor, OutdoorElement } from '@/shared/types/database'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { EMPTY_COLLECTION, PRISM_PAINT } from '@/features/wayfinding/shapes'
import { MAP_INDOOR } from './mapConfig'
import { building3dMassHeight } from './mappingLayers'
import { outdoorShapes } from './outdoorShapes'
import { buildingShadow, elementShadow } from './shadows'

// ─────────────────────────────────────────────────────────────────────────────
// Árboles, rejas, cubiertas y demás elementos del exterior en el mapa público.
//
// La planta en 2D, los volúmenes en 3D y las sombras de todo lo que se levanta,
// edificios incluidos. Las dos de 3D las enciende y apaga `setBuildingsVisible`
// junto a los edificios, y `setBaseBuildingsHidden` se las salta por su prefijo
// `outdoor-`: no son OSM.
// ─────────────────────────────────────────────────────────────────────────────

const FLAT_SOURCE = 'outdoor-flat'
const SOLID_SOURCE = 'outdoor-solid'
const SHADOW_SOURCE = 'outdoor-shadow'
const SHADOW_LAYER = 'outdoor-shadow'
const FLAT_LAYER = 'outdoor-flat'
const SOLID_LAYER = 'outdoor-solid'

/** Un árbol mide 5 m: más lejos que esto son motas que ensucian el campus. */
const OUTDOOR_MIN_ZOOM = MAP_INDOOR.outdoorElementsMinZoom

export function addOutdoorLayers(map: MapLibreMap, solidVisible: boolean, dark: boolean): void {
  // Las piezas finas (postes/barrotes) requieren `tolerance: 0`; las sombras son
  // siluetas suaves de suelo y aprovechan la simplificación nativa de MapLibre.
  for (const id of [FLAT_SOURCE, SOLID_SOURCE]) {
    if (!map.getSource(id))
      map.addSource(id, { type: 'geojson', data: EMPTY_COLLECTION, tolerance: 0 })
  }
  if (!map.getSource(SHADOW_SOURCE)) {
    map.addSource(SHADOW_SOURCE, { type: 'geojson', data: EMPTY_COLLECTION })
  }
  // Planta 2D de patios, pavimentos, jardineras y copas (`outdoor-flat`) va
  // debajo de los contornos prediales (`faculty-perimeter-line`) para que nunca
  // tape ni deslave el límite entre facultades vecinas; sombras y volúmenes 3D
  // van encima del contorno predial y debajo de las etiquetas de áreas.
  const below = map.getLayer('mapping-areas-label') ? 'mapping-areas-label' : undefined
  const belowFlat = map.getLayer('faculty-perimeter-line')
    ? 'faculty-perimeter-line'
    : map.getLayer('mapping-buildings-3d')
      ? 'mapping-buildings-3d'
      : below
  if (!map.getLayer(FLAT_LAYER)) {
    map.addLayer(
      {
        id: FLAT_LAYER,
        type: 'fill',
        source: FLAT_SOURCE,
        minzoom: OUTDOOR_MIN_ZOOM,
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] },
      },
      belowFlat,
    )
  }
  const [color, opacity] = dark ? ['#05070C', 0.42] : ['#3B3F5C', 0.24]
  const visibility = solidVisible ? 'visible' : 'none'
  if (!map.getLayer(SHADOW_LAYER)) {
    map.addLayer(
      {
        id: SHADOW_LAYER,
        type: 'fill-extrusion',
        source: SHADOW_SOURCE,
        minzoom: 15.5,
        layout: { visibility },
        paint: {
          'fill-extrusion-color': color,
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-opacity': opacity,
        },
      },
      below,
    )
  } else {
    map.setPaintProperty(SHADOW_LAYER, 'fill-extrusion-color', color)
    map.setPaintProperty(SHADOW_LAYER, 'fill-extrusion-opacity', opacity)
  }
  if (!map.getLayer(SOLID_LAYER)) {
    map.addLayer(
      {
        id: SOLID_LAYER,
        type: 'fill-extrusion',
        source: SOLID_SOURCE,
        minzoom: OUTDOOR_MIN_ZOOM,
        layout: { visibility },
        paint: { ...PRISM_PAINT, 'fill-extrusion-vertical-gradient': true },
      },
      below,
    )
  }
}

/**
 * El patio es planta baja: al mirar otro piso de su facultad se retira, porque
 * las copas y la cubierta taparían justo la planta elegida.
 */
export function visibleOutdoorElements(
  elements: OutdoorElement[],
  activeFacultyId: string | null,
  activeFloor: number | null,
): OutdoorElement[] {
  if (activeFloor === null || activeFloor === GROUND_LEVEL) return elements
  return elements.filter((el) => el.faculty_id !== activeFacultyId)
}

export function updateOutdoorData(
  map: MapLibreMap,
  elements: OutdoorElement[],
  activeFacultyId: string | null,
  activeFloor: number | null,
  opts: { dark: boolean; buildings: Building[]; floors: BuildingFloor[]; include3d?: boolean },
): void {
  const flat = map.getSource(FLAT_SOURCE) as GeoJSONSource | undefined
  const solid = map.getSource(SOLID_SOURCE) as GeoJSONSource | undefined
  const shadow = map.getSource(SHADOW_SOURCE) as GeoJSONSource | undefined
  if (!flat || !solid || !shadow) return
  const include3d = opts.include3d ?? true
  const visible = visibleOutdoorElements(elements, activeFacultyId, activeFloor)
  const shapes = visible.map((el) => outdoorShapes(el, opts.dark, { includeSolid: include3d }))
  flat.setData({ type: 'FeatureCollection', features: shapes.flatMap((s) => s.flat) })
  if (!include3d) {
    solid.setData(EMPTY_COLLECTION)
    shadow.setData(EMPTY_COLLECTION)
    return
  }
  // Con una planta elegida el edificio está cortado: su sombra entera mentiría.
  const casters = opts.buildings.filter(
    (b) => activeFloor === null || b.faculty_id !== activeFacultyId,
  )
  shadow.setData({
    type: 'FeatureCollection',
    features: [
      ...casters.flatMap((b) =>
        buildingShadow(b.id, b.footprint, building3dMassHeight(b, opts.floors)),
      ),
      ...visible.flatMap(elementShadow),
    ],
  })
  solid.setData({ type: 'FeatureCollection', features: shapes.flatMap((s) => s.solid) })
}
