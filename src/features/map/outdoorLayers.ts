import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import type { OutdoorElement } from '@/shared/types/database'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { EMPTY_COLLECTION, PRISM_PAINT } from '@/features/wayfinding/shapes'
import { outdoorShapes } from './outdoorShapes'

// ─────────────────────────────────────────────────────────────────────────────
// Árboles, rejas, cubiertas y demás elementos del exterior en el mapa público.
//
// Dos capas con los mismos datos: la planta en 2D y los volúmenes en 3D. La de
// volúmenes la enciende y apaga `setBuildingsVisible` junto a los edificios, y
// `setBaseBuildingsHidden` se la salta por su prefijo `outdoor-`: no es OSM.
// ─────────────────────────────────────────────────────────────────────────────

const FLAT_SOURCE = 'outdoor-flat'
const SOLID_SOURCE = 'outdoor-solid'
const FLAT_LAYER = 'outdoor-flat'
const SOLID_LAYER = 'outdoor-solid'

/** Un árbol mide 5 m: más lejos que esto son motas que ensucian el campus. */
const OUTDOOR_MIN_ZOOM = 17

export function addOutdoorLayers(map: MapLibreMap, solidVisible: boolean): void {
  for (const id of [FLAT_SOURCE, SOLID_SOURCE]) {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: EMPTY_COLLECTION })
  }
  // Debajo de los nombres: un árbol no puede tapar «Casino y Kiosco».
  const below = map.getLayer('mapping-areas-label') ? 'mapping-areas-label' : undefined
  if (!map.getLayer(FLAT_LAYER)) {
    map.addLayer(
      {
        id: FLAT_LAYER,
        type: 'fill',
        source: FLAT_SOURCE,
        minzoom: OUTDOOR_MIN_ZOOM,
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] },
      },
      below,
    )
  }
  if (!map.getLayer(SOLID_LAYER)) {
    map.addLayer(
      {
        id: SOLID_LAYER,
        type: 'fill-extrusion',
        source: SOLID_SOURCE,
        minzoom: OUTDOOR_MIN_ZOOM,
        layout: { visibility: solidVisible ? 'visible' : 'none' },
        paint: PRISM_PAINT,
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
): void {
  const flat = map.getSource(FLAT_SOURCE) as GeoJSONSource | undefined
  const solid = map.getSource(SOLID_SOURCE) as GeoJSONSource | undefined
  if (!flat || !solid) return
  const shapes = visibleOutdoorElements(elements, activeFacultyId, activeFloor).map(outdoorShapes)
  flat.setData({ type: 'FeatureCollection', features: shapes.flatMap((s) => s.flat) })
  solid.setData({ type: 'FeatureCollection', features: shapes.flatMap((s) => s.solid) })
}
