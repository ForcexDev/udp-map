import { useEffect, useRef, useState } from 'react'
import { Box, Building2, Check, Square, X } from 'lucide-react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Feature, FeatureCollection, Polygon, Position } from 'geojson'
import type { Area, Building, NavNodeRow, Pin } from '@/shared/types/database'
import { facultyPerimeter, useFaculties } from '@/shared/data/facultyStore'
import {
  MAP_STYLE_LIGHT,
  applyMapThemePalette,
  installMissingSpriteFallback,
  sanitizeBaseMapStyle,
} from '@/features/map/mapConfig'
import { useUIStore } from '@/shared/stores/uiStore'
import { pinCoversFloor } from '@/shared/utils/floorVisibility'
import {
  clampToPolygon,
  grainAngle,
  localProjection,
  openRing,
  polygonCentroid,
  polygonFromRing,
  rectangleDims,
  rectangleFrom,
  rotationFromBearing,
  metersBetween,
  rotationFromHandle,
  snapToPolygons,
  orthogonalSnap,
  closestPointOnPolygon,
} from '@/shared/utils/geometry'
import {
  BUILDING_COLOR,
  DEFAULT_CORE_HEIGHT_M,
  buildingHeightM,
  getAreaStyle,
  isCoreKind,
} from './areaStyles'
import { doorFeatures } from './doorShapes'
import {
  elevatorPieces,
  elevatorValue,
  parseElevator,
  parseStair,
  safeCutHoles,
  stairPieces,
} from '@/shared/utils/indoor/coreShapes'
import { areaWallPolygons } from '@/shared/utils/indoor/wallSegments'
import {
  activeFloorOf,
  draftPolygon,
  draftVertices,
  floorKey,
  useMappingEditor,
  type Draft,
} from './editorStore'
import type { FacultyMapping } from './api'
import { useNavEditor } from './navEditorStore'
import { floorSlabs } from './floorPlan'

// ─────────────────────────────────────────────────────────────────────────────
// El lienzo del editor.
//
// Usa el MISMO MapLibre, el mismo estilo y los mismos perímetros que el mapa
// real. Esa es la garantía de alineación: se dibuja exactamente donde después
// se ve, sin pasar por ninguna herramienta externa ni por otra proyección.
//
// Todo el pintado del borrador es IMPERATIVO (setData sobre las fuentes) y no
// por estado de React. Mover el ratón repinta el borrador decenas de veces por
// segundo; hacerlo con setState re-renderizaría el árbol completo en cada
// píxel.
// ─────────────────────────────────────────────────────────────────────────────

const SNAP_TOLERANCE_M = 1.6

interface MappingCanvasProps {
  mapping: FacultyMapping
  pins: Pin[]
  /** Se llama al terminar de trazar una forma nueva. */
  onDraftReady: () => void
  /** Se llama al clicar con la herramienta de sala activa, con el punto elegido. */
  onRoomPlaced: (lngLat: { lng: number; lat: number }) => void
  doors: NavNodeRow[]
  onDoorClick: (point: [number, number]) => void
  onDoorMove?: (door: NavNodeRow, position: [number, number]) => void
  onConnectClick: (buildingId: string | null) => void
}

const OSM_BUILDINGS_KEY = 'udpmap.mapping.osmBuildings'
const OSM_BUILDING_COLOR = '#4B5563'
type OsmMode = 'on' | 'auto' | 'off'
const OPEN_WALL_KINDS = new Set<string>(['corridor', 'hall', 'courtyard', 'sports', 'parking', 'green'])
const WALL_HEIGHT_M = 1.3
// Verde: no se confunde con el color de ningún edificio ni con la selección azul.
const ACTIVE_FLOOR_COLOR = '#22C55E'
// Grosor de un área elevada sobre su losa: lo justo para que se lea como suelo.
const AREA_SLAB_M = 0.15
const CORE_SIDE_M = 2.5

function readInitialOsmMode(): OsmMode {
  const stored = localStorage.getItem(OSM_BUILDINGS_KEY)
  if (stored === 'off' || stored === 'on' || stored === 'auto') return stored
  return 'auto'
}

function expandPoly(polygon: Polygon, meters: number): Polygon {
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

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }
const NAV_NODES_LAYER = 'nav-nodes'

function areaFeature(area: Area): Feature<Polygon> {
  const style = getAreaStyle(area.kind)
  return {
    type: 'Feature',
    id: area.id,
    properties: {
      id: area.id,
      name: area.name,
      color: area.color ?? style.color,
      opacity: style.opacity,
    },
    geometry: area.polygon,
  }
}

function buildingFeature(building: Building, height: number): Feature<Polygon> {
  return {
    type: 'Feature',
    id: building.id,
    properties: {
      id: building.id,
      name: building.name,
      color: building.color ?? BUILDING_COLOR,
      height,
    },
    geometry: building.footprint,
  }
}

export function MappingCanvas({
  mapping,
  pins,
  doors,
  onDraftReady,
  onRoomPlaced,
  onDoorClick,
  onDoorMove,
  onConnectClick,
}: MappingCanvasProps) {
  const onConnectClickRef = useRef(onConnectClick)
  onConnectClickRef.current = onConnectClick
  const onDoorClickRef = useRef(onDoorClick)
  onDoorClickRef.current = onDoorClick
  const onDoorMoveRef = useRef(onDoorMove)
  onDoorMoveRef.current = onDoorMove
  const doorsRef = useRef(doors)
  doorsRef.current = doors
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const vertexMarkersRef = useRef<maplibregl.Marker[]>([])
  const rotationMarkerRef = useRef<maplibregl.Marker | null>(null)
  const moveMarkerRef = useRef<maplibregl.Marker | null>(null)
  const doorSideMarkersRef = useRef<maplibregl.Marker[]>([])
  const doorMarkersRef = useRef<maplibregl.Marker[]>([])
  const osmOriginalFiltersRef = useRef<Map<string, maplibregl.FilterSpecification | null>>(new Map())
  const readyRef = useRef(false)
  // Modo 3D. Inclinar con la brújula también lo enciende, pero ponerse
  // vertical NO lo apaga: solo el botón 2D sale de él.
  const [pitched, setPitched] = useState(false)
  // Mirando desde arriba dentro del modo 3D: los volúmenes se aplastan contra
  // el suelo. Se ven igual, pero sin que la perspectiva los agrande y los clics
  // dejen de calzar.
  const [overhead, setOverhead] = useState(true)
  // Edificios 3D de OpenStreetMap: 'auto' oculta solo los que ya trazaste
  // (evita z-fighting en E441 dejando vecinos como referencia).
  const [osmMode, setOsmMode] = useState<OsmMode>(readInitialOsmMode)
  const osmExtrusionIdsRef = useRef<string[]>([])

  const faculties = useFaculties()
  const facultyId = useMappingEditor((s) => s.facultyId)
  const facultyEdit = useMappingEditor((s) => s.facultyEdit)
  const selectedBuildingId = useMappingEditor((s) => s.selectedBuildingId)
  const selectedFloor = useMappingEditor((s) => s.selectedFloor)
  const selectedAreaId = useMappingEditor((s) => s.selectedAreaId)
  const draft = useMappingEditor((s) => s.draft)
  const previewHeightM = useMappingEditor((s) => s.previewHeightM)
  const previewStairDesign = useMappingEditor((s) => s.previewStairDesign)
  const tool = useMappingEditor((s) => s.tool)
  const showGhostFloor = useMappingEditor((s) => s.showGhostFloor)
  const viewMode = useMappingEditor((s) => s.viewMode)
  const activeLevel = useMappingEditor((s) => s.activeLevel)

  // Los datos vivos se leen desde los manejadores, que se registran una sola
  // vez. Sin este ref verían el `mapping` del primer render para siempre.
  const dataRef = useRef({ mapping, pins })
  dataRef.current = { mapping, pins }
  const onDraftReadyRef = useRef(onDraftReady)
  onDraftReadyRef.current = onDraftReady
  const onRoomPlacedRef = useRef(onRoomPlaced)
  onRoomPlacedRef.current = onRoomPlaced

  // ── Polígonos de referencia para los imanes ──
  // Perímetro de la facultad, huellas de edificios y áreas de la planta activa
  // (menos la que se está editando, que si no se pegaría a sí misma).
  const snapReferences = (): Polygon[] => {
    const { mapping: data } = dataRef.current
    const state = useMappingEditor.getState()
    // El perímetro no entra como referencia cuando es lo que se está
    // retrazando: cada vértice nuevo se pegaría al trazo viejo, que es
    // exactamente el que se quiere corregir.
    const outline = state.facultyEdit ? null : facultyPerimeter(state.facultyId)
    const refs: Polygon[] = outline ? [outline] : []

    const active = activeFloorOf(state)
    for (const building of data.buildings) refs.push(building.footprint)
    for (const area of data.areas) {
      // Un área no se pega a sí misma: si no, arrastrar un vértice lo clavaría
      // en el sitio del que se está intentando mover.
      if (area.id === state.selectedAreaId) continue
      if (!active.crossBuilding && area.building_id !== active.buildingId) continue
      if (area.floor !== active.level && area.building_id !== null) continue
      refs.push(area.polygon)
    }
    return refs
  }

  /** Al mapear un piso, un punto de fuera se queda en el borde del edificio. */
  const keepInFloor = (point: Position): Position => {
    const state = useMappingEditor.getState()
    const active = activeFloorOf(state)
    if (state.facultyEdit || active.level === null || !active.buildingId) return point
    const building = dataRef.current.mapping.buildings.find((b) => b.id === active.buildingId)
    return building ? clampToPolygon(building.footprint, point) : point
  }

  /** Aplica imán y modo ortogonal a un punto del cursor, en ese orden. */
  const resolvePoint = (lngLat: maplibregl.LngLat, previous?: Position): Position => {
    const state = useMappingEditor.getState()
    let point: Position = [lngLat.lng, lngLat.lat]

    if (state.snapEnabled) {
      const snap = snapToPolygons(point, snapReferences(), SNAP_TOLERANCE_M)
      // El imán manda sobre el modo ortogonal: si hay una esquina real ahí, es
      // lo que la persona quiere, aunque rompa el ángulo recto.
      if (snap) return keepInFloor(snap.position)
    }

    // La primera arista es libre: es la que fija la veta. El ángulo se ajusta
    // recién desde el tercer punto, medido respecto de ella.
    const ring = state.draft?.kind === 'ring' ? state.draft.ring : []
    if (state.ortho && previous && ring.length >= 2) {
      point = orthogonalSnap(previous, point, grainAngle(ring))
    }
    return keepInFloor(point)
  }

  // ── Instancia del mapa ──
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const faculty = faculties.find((f) => f.id === useMappingEditor.getState().facultyId)
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE_LIGHT,
      center: [faculty?.lng ?? -70.661, faculty?.lat ?? -33.4527],
      zoom: 18,
      // Arranca cenital y mirando al norte, que es como se traza. Pero girar e
      // inclinar SÍ se permiten: de frente no se distingue si un área quedó
      // pegada a la fachada correcta ni qué edificio tapa a cuál, y revisar eso
      // es la mitad del trabajo. El trazado no sufre porque unproject() ya
      // tiene en cuenta el ángulo de la cámara: el clic cae donde se ve, esté
      // el mapa girado o no. Girar además orienta el rectángulo nuevo.
      pitch: 0,
      bearing: 0,
      maxPitch: 70,
      attributionControl: false,
      // Al dibujar, un doble clic cierra el polígono. Si además hiciera zoom,
      // el trazo terminaría en otro sitio del que se ve.
      doubleClickZoom: false,
    })
    // La brújula de MapLibre gira arrastrándola y vuelve al norte al pulsarla,
    // que es el gesto descubrible. `visualizePitch` le añade la inclinación.
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }),
      'top-right',
    )

    map.on('pitchend', () => {
      const tilted = map.getPitch() > 5
      setOverhead(!tilted)
      if (tilted) setPitched(true)
    })

    const detachSpriteFallback = installMissingSpriteFallback(map)

    // Parchear filtros/extrusiones del estilo base antes de que el worker
    // evalúe las teselas (antes de `load`).
    map.on('style.load', () => {
      sanitizeBaseMapStyle(map)
    })

    map.on('load', () => {
      for (const id of ['faculty', 'buildings', 'ghost', 'areas', 'draft'] as const) {
        map.addSource(id, { type: 'geojson', data: EMPTY })
      }
      applyMapThemePalette(map, false)
      // Las extrusiones del estilo base son los edificios de OpenStreetMap. Se
      // anotan ANTES de añadir las propias, que también son extrusiones.
      osmExtrusionIdsRef.current = (map.getStyle().layers ?? [])
        .filter((l) => l.type === 'fill-extrusion')
        .map((l) => l.id)
      // En el editor van en gris oscuro: con el color claro del estilo se
      // confundían con el suelo crema y no se distinguía dónde había edificio.
      // Solo aquí; el mapa público conserva su paleta.
      for (const id of osmExtrusionIdsRef.current) {
        map.setPaintProperty(id, 'fill-extrusion-color', OSM_BUILDING_COLOR)
        osmOriginalFiltersRef.current.set(id, map.getFilter(id) ?? null)
      }
      applyOsmVisibility(map, readInitialOsmMode(), dataRef.current.mapping.buildings)
      map.addSource('pins', { type: 'geojson', data: EMPTY })
      map.addSource('draft-vertices', { type: 'geojson', data: EMPTY })

      // El editor tiene que enseñar EXACTAMENTE lo mismo que el mapa público:
      // si aquí el perímetro va relleno y allí no, se dibuja contra una
      // referencia que después no existe. Perímetro sin relleno y huellas con
      // la misma opacidad que `mappingLayers.ts`; lo único que el editor añade
      // es el resalte de lo seleccionado, que sí es suyo.
      map.addLayer({
        id: 'faculty-fill',
        type: 'fill',
        source: 'faculty',
        paint: { 'fill-color': BUILDING_COLOR, 'fill-opacity': 0 },
      })
      map.addLayer({
        id: 'faculty-line',
        type: 'line',
        source: 'faculty',
        paint: { 'line-color': BUILDING_COLOR, 'line-width': 2, 'line-opacity': 0.85 },
      })

      map.addLayer({
        id: 'buildings-fill',
        type: 'fill',
        source: 'buildings',
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': ['case', ['get', 'selected'], 0.35, 0.2],
        },
      })
      map.addLayer({
        id: 'buildings-line',
        type: 'line',
        source: 'buildings',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['get', 'selected'], 2.5, 1.2],
          'line-opacity': ['case', ['get', 'selected'], 1, 0.8],
        },
      })
      // Los pisos de cada edificio como losas apiladas, no como un bloque
      // macizo: lo que se mapea en el editor son PLANTAS, y un volumen cerrado
      // no deja ver cuántas hay ni cuál se está editando. La separación sale de
      // la altura del edificio repartida entre sus pisos (`floorSlabs`); el
      // mapa público sigue con su propio volumen.
      map.addSource('floor-stack', { type: 'geojson', data: EMPTY })
      map.addLayer({
        id: 'buildings-3d',
        type: 'fill-extrusion',
        source: 'floor-stack',
        // Arranca cenital; el efecto de `pitched` la enciende al inclinar.
        layout: { visibility: map.getPitch() > 5 ? 'visible' : 'none' },
        paint: {
          'fill-extrusion-color': ['case', ['get', 'active'], ACTIVE_FLOOR_COLOR, ['get', 'color']],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-opacity': 0.75,
          'fill-extrusion-vertical-gradient': false,
          // Suaviza el tirón al escribir la altura dígito a dígito.
          'fill-extrusion-height-transition': { duration: 180, delay: 0 },
          'fill-extrusion-base-transition': { duration: 180, delay: 0 },
        },
      })

      map.addLayer({
        id: 'buildings-label',
        type: 'symbol',
        source: 'buildings',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 12,
          'text-font': ['Noto Sans Bold'],
        },
        paint: { 'text-color': '#7f1d1d', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      })

      // Planta inferior, para calcar.
      map.addLayer({
        id: 'ghost-line',
        type: 'line',
        source: 'ghost',
        paint: {
          'line-color': '#71717a',
          'line-width': 1,
          'line-dasharray': [2, 2],
          'line-opacity': 0.7,
        },
      })

      map.addLayer({
        id: 'areas-fill',
        type: 'fill',
        source: 'areas',
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': ['case', ['get', 'selected'], 0.55, ['get', 'opacity']],
        },
      })
      map.addLayer({
        id: 'areas-line',
        type: 'line',
        source: 'areas',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['case', ['get', 'selected'], 2.5, 1],
        },
      })
      map.addLayer({
        id: 'areas-label',
        type: 'symbol',
        source: 'areas',
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 11,
          'text-font': ['Noto Sans Regular'],
        },
        paint: { 'text-color': '#27272a', 'text-halo-color': '#fff', 'text-halo-width': 1.5 },
      })

      // Las áreas de la planta activa, levantadas sobre su losa. Con el mapa
      // inclinado, la copia plana del suelo se oculta (ver efecto de `pitched`):
      // si no, el piso 3 se veía en la calle y no en el piso 3.
      map.addSource('areas-3d', { type: 'geojson', data: EMPTY })
      map.addLayer({
        id: 'areas-3d',
        type: 'fill-extrusion',
        source: 'areas-3d',
        layout: { visibility: 'none' },
        paint: {
          'fill-extrusion-color': [
            'case',
            ['all', ['get', 'selected'], ['!', ['boolean', ['get', 'keepColor'], false]]],
            '#2563eb',
            ['get', 'color'],
          ],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-opacity': 0.9,
          'fill-extrusion-vertical-gradient': false,
        },
      })

      // Puertas y puentes (ver `doorShapes.ts`).
      map.addSource('links', { type: 'geojson', data: EMPTY })
      map.addLayer({
        id: 'links-flat',
        type: 'fill',
        source: 'links',
        filter: ['==', ['get', 'active'], true],
        paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 1 },
      })
      map.addLayer({
        id: 'links-3d',
        type: 'fill-extrusion',
        source: 'links',
        layout: { visibility: 'none' },
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-vertical-gradient': false,
        },
      })

      // Los pines de la planta activa: sirven para comprobar que las áreas
      // quedaron donde debían y para detectar pines mal ubicados.
      map.addLayer({
        id: 'pins-circle',
        type: 'circle',
        source: 'pins',
        paint: {
          'circle-radius': 5,
          'circle-color': '#18181b',
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 2,
          'circle-opacity': 0.85,
        },
      })

      map.addLayer({
        id: 'draft-fill',
        type: 'fill',
        source: 'draft',
        paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.25 },
      })
      map.addLayer({
        id: 'draft-line',
        type: 'line',
        source: 'draft',
        paint: { 'line-color': '#2563eb', 'line-width': 2 },
      })
      // Y el mismo volumen para el edificio que todavía no se ha guardado. Sin
      // esto la vista previa solo servía para corregir alturas ya puestas, no
      // para elegir la primera, que es justo cuando hace falta.
      // La altura va por PAINT y no como propiedad del feature: la fuente del
      // borrador se reescribe en cada movimiento del ratón y en cada vértice
      // arrastrado, y meter ahí un dato del formulario obligaría a pasarlo por
      // los cuatro sitios que la escriben.
      map.addLayer({
        id: 'draft-3d',
        type: 'fill-extrusion',
        source: 'draft',
        paint: {
          'fill-extrusion-color': '#2563eb',
          'fill-extrusion-height': 0,
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.55,
          'fill-extrusion-vertical-gradient': false,
          'fill-extrusion-height-transition': { duration: 180, delay: 0 },
        },
      })

      map.addLayer({
        id: 'draft-vertex',
        type: 'circle',
        source: 'draft-vertices',
        paint: {
          'circle-radius': 4,
          'circle-color': '#fff',
          'circle-stroke-color': '#2563eb',
          'circle-stroke-width': 2,
        },
      })

      // Grafo de navegación de la planta: lo calcula NavEditorPanel y aquí solo
      // se pinta. Va encima de todo para poder elegir nodos con el ratón.
      map.addSource('nav-overlay', { type: 'geojson', data: useNavEditor.getState().overlay })
      map.addLayer({
        id: 'nav-edges',
        type: 'line',
        source: 'nav-overlay',
        filter: ['==', ['get', 'part'], 'edge'],
        paint: { 'line-color': ['get', 'color'], 'line-width': 2.5 },
      })
      map.addLayer({
        id: 'nav-axis',
        type: 'line',
        source: 'nav-overlay',
        filter: ['==', ['get', 'part'], 'axis'],
        paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [2, 1] },
      })
      map.addLayer({
        id: NAV_NODES_LAYER,
        type: 'circle',
        source: 'nav-overlay',
        filter: ['==', ['get', 'part'], 'node'],
        paint: {
          'circle-radius': ['case', ['==', ['get', 'selected'], 1], 8, 5],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 2,
        },
      })

      readyRef.current = true
      redrawAll()
    })

    // ── Clic: selecciona o construye el borrador según la herramienta ──
    map.on('click', (e) => {
      const state = useMappingEditor.getState()

      // La herramienta de navegación no dibuja polígonos: entrega el clic, con
      // el nodo que haya debajo, al panel que sabe qué hacer en cada modo.
      if (state.tool === 'nav') {
        const hits = map.getLayer(NAV_NODES_LAYER)
          ? map.queryRenderedFeatures(e.point, { layers: [NAV_NODES_LAYER] })
          : []
        useNavEditor.getState().onClick?.({
          lng: e.lngLat.lng,
          lat: e.lngLat.lat,
          nodeId: hits.length > 0 ? String(hits[0].properties?.id) : null,
        })
        return
      }

      if (state.connectingCoreId) {
        const [hit] = map.queryRenderedFeatures(e.point, { layers: ['buildings-fill'] })
        onConnectClickRef.current(hit ? String(hit.properties?.id) : null)
        return
      }

      if (state.tool === 'select') {
        // Las elevadas primero: con el mapa inclinado son las que se ven, y la
        // copia plana está filtrada.
        const hits = map.queryRenderedFeatures(e.point, {
          layers:
            map.getLayoutProperty('areas-3d', 'visibility') === 'visible'
              ? ['areas-3d', 'areas-fill']
              : ['areas-fill'],
        })
        if (hits.length > 0) {
          state.selectArea(String(hits[0].properties?.id))
          return
        }
        const buildingHits = map.queryRenderedFeatures(e.point, { layers: ['buildings-fill'] })
        if (buildingHits.length > 0) state.selectBuilding(String(buildingHits[0].properties?.id))
        return
      }

      if (state.tool === 'door') {
        onDoorClickRef.current([e.lngLat.lng, e.lngLat.lat])
        return
      }

      if (state.tool === 'trace') {
        traceBuildingAt(e.point)
        return
      }

      // Colocar la sala del importador. No pasa por `resolvePoint`: los imanes
      // son para que dos polígonos casen borde con borde, y una sala se pone en
      // el centro de su recinto, no pegada a una pared.
      if (state.tool === 'room') {
        if (state.pendingRoom) onRoomPlacedRef.current(e.lngLat)
        return
      }

      if (state.tool === 'rect') {
        const current = state.draft
        // Ascensor o escalera: un solo clic deja el cubo hecho, centrado ahí.
        // Otro clic lo mueve; el tamaño y el giro se ajustan con los tiradores.
        if (state.newCoreKind) {
          const keep = current?.kind === 'rect' && current.phase === 'ready'
          const widthM = keep ? current.widthM : CORE_SIDE_M
          const heightM = keep ? current.heightM : CORE_SIDE_M
          const rotationRad = keep ? current.rotationRad : rotationFromBearing(map.getBearing())
          const [lng, lat] = rectangleFrom(
            [e.lngLat.lng, e.lngLat.lat],
            -widthM / 2,
            -heightM / 2,
            rotationRad,
          ).coordinates[0][2]
          state.commitDraft({
            kind: 'rect',
            anchor: [lng, lat],
            widthM,
            heightM,
            rotationRad,
            square: state.newCoreKind === 'elevator',
            phase: 'ready',
          })
          onDraftReadyRef.current()
          return
        }
        if (!current || current.kind !== 'rect' || current.phase === 'ready') {
          const anchor = resolvePoint(e.lngLat)
          state.commitDraft({
            kind: 'rect',
            anchor,
            widthM: 0,
            heightM: 0,
            rotationRad: 0,
            phase: 'edge',
          })
        } else if (current.phase === 'edge') {
          const end = resolvePoint(e.lngLat)
          const widthM = metersBetween(current.anchor, end)
          if (widthM < 0.01) return
          state.commitDraft({
            ...current,
            widthM,
            rotationRad: grainAngle([current.anchor, end]),
            phase: 'sizing',
          })
        } else {
          if (Math.abs(current.widthM) < 0.05 || Math.abs(current.heightM) < 0.05) return
          state.commitDraft({ ...current, phase: 'ready' })
          onDraftReadyRef.current()
        }
        return
      }

      if (state.tool === 'polygon') {
        const current = state.draft
        const ring = current?.kind === 'ring' ? current.ring : []

        // Clic sobre el primer vértice = cerrar el polígono.
        if (ring.length >= 3) {
          const firstPixel = map.project(ring[0] as [number, number])
          if (Math.hypot(firstPixel.x - e.point.x, firstPixel.y - e.point.y) < 12) {
            state.commitDraft({ kind: 'ring', ring, phase: 'ready' })
            onDraftReadyRef.current()
            return
          }
        }

        const point = resolvePoint(e.lngLat, ring[ring.length - 1])
        state.commitDraft({ kind: 'ring', ring: [...ring, point], phase: 'drawing' })
      }
    })

    // ── Clic derecho: deshace el último punto ──
    // Ctrl+Z ya deshacía, pero obliga a soltar el ratón; trazando un polígono
    // largo, el error se corrige sin dejar de apuntar. Arrastrar con el botón
    // derecho sigue girando el mapa: solo cuenta como clic si apenas se movió.
    let rightDownAt: maplibregl.Point | null = null
    map.on('mousedown', (e) => {
      rightDownAt = e.originalEvent.button === 2 ? e.point : null
    })
    map.on('contextmenu', (e) => {
      e.preventDefault()
      const start = rightDownAt
      rightDownAt = null
      if (start && Math.hypot(start.x - e.point.x, start.y - e.point.y) > 4) return

      const state = useMappingEditor.getState()
      const current = state.draft
      if (current?.kind === 'ring' && current.phase === 'drawing') {
        const ring = current.ring.slice(0, -1)
        if (ring.length === 0) {
          state.resetHistory()
          return
        }
        state.commitDraft({ kind: 'ring', ring, phase: 'drawing' })
        drawDraftPreview([...ring, resolvePoint(e.lngLat, ring[ring.length - 1])])
        return
      }
      // Un rectángulo a medio abrir solo tiene su primera esquina: quitarla es
      // empezar de nuevo.
      if (current?.kind === 'rect' && current.phase !== 'ready') state.resetHistory()
    })

    // Doble clic cierra el polígono sin tener que apuntar al primer vértice.
    map.on('dblclick', (e) => {
      const state = useMappingEditor.getState()
      if (state.tool === 'nav') {
        e.preventDefault()
        if (useNavEditor.getState().mode === 'corridor') useNavEditor.getState().onFinish?.()
        return
      }
      if (state.tool !== 'polygon') return
      const current = state.draft
      if (current?.kind !== 'ring' || current.ring.length < 3) return
      state.commitDraft({ kind: 'ring', ring: current.ring, phase: 'ready' })
      onDraftReadyRef.current()
    })

    // ── Movimiento: previsualización, sin pasar por React ──
    map.on('mousemove', (e) => {
      const state = useMappingEditor.getState()
      const current = state.draft
      if (!current) {
        map.getCanvas().style.cursor = state.tool === 'select' ? '' : 'crosshair'
        return
      }

      if (current.kind === 'rect' && current.phase === 'edge') {
        drawDraftPreview([current.anchor, resolvePoint(e.lngLat)])
        return
      }

      if (current.kind === 'rect' && current.phase === 'sizing') {
        const cursor = resolvePoint(e.lngLat)
        // Los dos primeros puntos fijan la dirección; el cursor decide el largo
        // y el fondo.
        const dims = rectangleDims(current.anchor, cursor, current.rotationRad)
        // setDraft y no commitDraft: cada píxel del arrastre no es un paso del
        // historial, o "deshacer" retrocedería un milímetro cada vez.
        state.setDraft({ ...current, ...dims })
        return
      }

      if (current.kind === 'ring' && current.phase === 'drawing' && current.ring.length > 0) {
        const preview = resolvePoint(e.lngLat, current.ring[current.ring.length - 1])
        drawDraftPreview([...current.ring, preview])
      }
    })

    /** Calca la huella de un edificio de OpenStreetMap bajo el cursor. */
    function traceBuildingAt(point: maplibregl.Point) {
      const extrusion = map.getStyle().layers?.find((l) => l.type === 'fill-extrusion')
      if (!extrusion) {
        useUIStore.getState().showToast('El estilo del mapa no trae edificios que calcar.')
        return
      }
      // Una capa oculta no devuelve nada: sin este aviso el calco fallaría con
      // «no hay edificio», que sería mentira.
      if (map.getLayoutProperty(extrusion.id, 'visibility') === 'none') {
        useUIStore.getState().showToast('Enciende «Edificios OSM» para calcar su huella.')
        return
      }
      const hits = map.queryRenderedFeatures(point, { layers: [extrusion.id] })
      const geometry = hits[0]?.geometry
      if (!geometry || geometry.type !== 'Polygon') {
        useUIStore.getState().showToast('No hay ningún edificio de OpenStreetMap en ese punto.')
        return
      }

      useMappingEditor.getState().commitDraft({
        kind: 'ring',
        ring: openRing(geometry.coordinates[0] as Position[]),
        phase: 'ready',
      })
      // Las teselas vectoriales llegan recortadas al borde del tile, así que un
      // edificio que cruza ese borde se calca partido. Es limitación del
      // formato, no un fallo: por eso se avisa en vez de fingir precisión.
      useUIStore
        .getState()
        .showToast(
          'Huella calcada de OpenStreetMap. Revisa el contorno: si el edificio cruza el borde de una tesela, puede llegar recortado.',
        )
      onDraftReadyRef.current()
    }

    mapRef.current = map
    return () => {
      readyRef.current = false
      for (const m of doorMarkersRef.current) m.remove()
      doorMarkersRef.current = []
      detachSpriteFallback()
      map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Pinta un anillo en curso sin tocar el estado de React. */
  function drawDraftPreview(ring: Position[]) {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    const source = map.getSource('draft') as maplibregl.GeoJSONSource | undefined
    const vertices = map.getSource('draft-vertices') as maplibregl.GeoJSONSource | undefined
    if (!source || !vertices) return

    source.setData(
      ring.length >= 3
        ? { type: 'Feature', properties: {}, geometry: polygonFromRing(ring) }
        : {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: ring },
          },
    )
    vertices.setData({
      type: 'FeatureCollection',
      features: ring.map((p) => ({
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Point' as const, coordinates: p },
      })),
    })
  }

  function redrawAll() {
    const map = mapRef.current
    if (!map || !readyRef.current) return

    const state = useMappingEditor.getState()
    const { mapping: data, pins: allPins } = dataRef.current
    // Solo el perímetro TRAZADO. Pintar el cuadrado aproximado de una facultad
    // sin trazo daría por dibujado algo que no lo está, y encima serviría de
    // imán para pegarle los edificios.
    const outline = state.facultyEdit === 'new' ? null : facultyPerimeter(state.facultyId)

    const setData = (id: string, value: FeatureCollection | Feature) => {
      const source = map.getSource(id) as maplibregl.GeoJSONSource | undefined
      source?.setData(value)
    }

    setData('faculty', {
      type: 'FeatureCollection',
      features: outline ? [{ type: 'Feature', properties: {}, geometry: outline }] : [],
    })

    setData('buildings', {
      type: 'FeatureCollection',
      features: data.buildings.map((b) => {
        // El edificio en edición se levanta con lo que hay en el CAMPO, no con
        // lo guardado: es lo que convierte el número en algo que se puede
        // juzgar de un vistazo. Y mientras se retraza su huella baja a 0, que
        // el volumen lo lleva el borrador — si no, se verían los dos, el viejo
        // y el nuevo, uno dentro del otro.
        const selected = b.id === state.selectedBuildingId
        const height = selected
          ? state.draft !== null
            ? 0
            : (state.previewHeightM ?? buildingHeightM(b))
          : buildingHeightM(b)
        const feature = buildingFeature(b, height)
        feature.properties = { ...feature.properties, selected }
        return feature
      }),
    })

    // Las losas del edificio en edición se espacian con la altura del CAMPO,
    // no con la guardada, para juzgar el número mientras se escribe. Mientras
    // se retraza su huella no se pintan: el borrador ya lleva el volumen.
    const slabTops = new Map<string, number>()
    // Mientras se dibuja en un piso, ese piso baja a ras de suelo: los clics y
    // el borrador viven en el suelo, y con la losa en alto el trazo salía
    // debajo del piso. El resto del mapa sigue en 3D.
    const drawingOnFloor =
      state.selectedFloor !== null &&
      (state.draft !== null || ['rect', 'polygon', 'door', 'room'].includes(state.tool))
    setData('floor-stack', {
      type: 'FeatureCollection',
      features: data.buildings.flatMap((b) => {
        const selected = b.id === state.selectedBuildingId
        const height = selected ? (state.previewHeightM ?? b.height_m) : b.height_m
        const levels = data.floors.filter((f) => f.building_id === b.id).map((f) => f.level)
        const stacked = floorSlabs(levels, height, {
          viewFloor: selected ? state.selectedFloor : null,
        })
        const slabs =
          selected && drawingOnFloor
            ? stacked
                .filter((slab) => slab.level === state.selectedFloor)
                .map((slab) => ({ ...slab, base: 0, top: 0.1 }))
            : stacked
        for (const slab of slabs) slabTops.set(floorKey(b.id, slab.level), slab.top)
        // Solo al retrazar la huella (sin piso elegido): al dibujar una sala el
        // edificio tiene que seguir ahí debajo.
        if (selected && state.draft !== null && state.selectedFloor === null) return []
        // Corte: con un piso elegido, los de encima no se pintan. Tapaban sus
        // salas, y lo que se está mapeando tiene que quedar a la vista.
        const visible =
          selected && state.selectedFloor !== null
            ? slabs.filter((slab) => slab.level <= (state.selectedFloor as number))
            : slabs
        const corePolys = data.areas.filter((a) => isCoreKind(a.kind)).map((a) => a.polygon)
        return visible.map((slab) => ({
          type: 'Feature' as const,
          properties: {
            base: slab.base,
            top: slab.top,
            // Las losas en el color del edificio y la planta elegida en verde: así se
            // ve de un vistazo en qué piso se está dibujando.
            color: b.color ?? '#EBA5AA',
            active: selected && state.selectedFloor === slab.level,
          },
          // Hueco para escaleras y ascensores solo si caen dentro de la huella.
          geometry:
            slab.level === stacked[0]?.level
              ? b.footprint
              : safeCutHoles(b.footprint, corePolys),
        }))
      }),
    })

    const active = activeFloorOf(state)

    // En la vista por planta el filtro es SOLO el nivel, así que el piso 1 de
    // todos los edificios se ve junto, y el exterior con él: es la planta baja
    // completa de la facultad, que es como se recorre en la vida real.
    const onActiveFloor = (area: Area) =>
      active.crossBuilding
        ? area.floor === active.level || area.building_id === null
        : area.building_id === active.buildingId && area.floor === active.level

    const areaTop = (a: Area) =>
      a.building_id === null ? undefined : slabTops.get(floorKey(a.building_id, a.floor))
    // Ascensores y escaleras cruzan las plantas: se ven en todas.
    const shownAreas = data.areas.filter((a) => isCoreKind(a.kind) || onActiveFloor(a))
    // El núcleo seleccionado usa lo que hay en el formulario, aún sin guardar.
    const coreHeightOf = (a: Area) =>
      (a.id === state.selectedAreaId ? state.previewHeightM : null) ??
      a.height_m ??
      DEFAULT_CORE_HEIGHT_M
    const connectedFloors = (a: Area) => {
      const id = doorsRef.current.find((door) => door.area_id === a.id)?.building_id
      const building = data.buildings.find((b) => b.id === id)
      if (!building) return []
      const levels = data.floors.filter((f) => f.building_id === id).map((f) => f.level)
      return floorSlabs(levels, building.height_m).map((slab) => slab.top)
    }
    const stairDesignOf = (a: Area) =>
      (a.id === state.selectedAreaId ? state.previewStairDesign : null) ?? a.custom_kind

    setData('areas', {
      type: 'FeatureCollection',
      features: shownAreas.map((a) => {
        const feature = areaFeature(a)
        feature.properties = {
          ...feature.properties,
          selected: a.id === state.selectedAreaId,
          elevated: isCoreKind(a.kind) || areaTop(a) !== undefined,
        }
        return feature
      }),
    })

    setData('areas-3d', {
      type: 'FeatureCollection',
      features: shownAreas.flatMap((a) => {
        const core = isCoreKind(a.kind)
        const base = core ? 0 : areaTop(a)
        if (base === undefined) return []
        const feature = areaFeature(a)
        feature.properties = {
          ...feature.properties,
          selected: a.id === state.selectedAreaId,
          base,
          top: core ? coreHeightOf(a) : base + AREA_SLAB_M,
        }
        // Una escalera se ve con sus peldaños y descansos, y un ascensor con sus losas y cabina.
        const pieces =
          a.kind === 'stairs'
            ? stairPieces(
                a.polygon,
                coreHeightOf(a),
                parseStair(stairDesignOf(a)).design,
                parseStair(stairDesignOf(a)).turn,
                connectedFloors(a),
              )
            : a.kind === 'elevator'
              ? (() => {
                  const cfg = parseElevator(stairDesignOf(a))
                  return elevatorPieces(
                    a.polygon,
                    coreHeightOf(a),
                    cfg.floorsAbove,
                    connectedFloors(a),
                    cfg.doorSide,
                  )
                })()
              : null
        if (pieces) {
          return pieces.map((piece) => ({
            ...feature,
            properties: {
              ...feature.properties,
              base: piece.base,
              top: piece.top,
              ...(piece.color ? { color: piece.color } : {}),
              ...(piece.keepColor ? { keepColor: true } : {}),
            },
            geometry: piece.polygon,
          }))
        }
        // En recintos interiores cerrados, muros bajos con corte en cada puerta
        // para que al arrastrarla se abra y cierre la pared en vivo.
        if (!core && a.building_id !== null && !OPEN_WALL_KINDS.has(a.kind)) {
          const areaDoors = doorsRef.current.filter((d) => d.area_id === a.id)
          const walls = areaWallPolygons(a.polygon, areaDoors).map((wallPoly) => ({
            ...feature,
            properties: {
              ...feature.properties,
              base: base + AREA_SLAB_M,
              top: base + AREA_SLAB_M + WALL_HEIGHT_M,
              color: a.id === state.selectedAreaId ? '#2563eb' : (a.color ?? getAreaStyle(a.kind).color),
            },
            geometry: wallPoly,
          }))
          return [feature, ...walls]
        }
        return [feature]
      }),
    })

    setData(
      'links',
      doorFeatures(
        doorsRef.current,
        data.areas,
        data.buildings,
        (buildingId, floor) => {
          const top = slabTops.get(floorKey(buildingId, floor))
          return top === undefined ? undefined : top + AREA_SLAB_M
        },
        (d) =>
          active.crossBuilding
            ? d.floor === active.level
            : d.building_id === active.buildingId && d.floor === active.level,
        // El mismo corte que las losas: nada por encima del piso elegido.
        (d) =>
          d.building_id === state.selectedBuildingId &&
          state.selectedFloor !== null &&
          (drawingOnFloor
            ? d.floor !== state.selectedFloor
            : (d.floor ?? 0) > state.selectedFloor),
      ),
    )

    // Fantasma: la planta inmediatamente inferior a la activa, en línea de
    // puntos. Sirve para calcar — las plantas de un edificio se parecen entre
    // sí, y tener debajo el contorno del piso de abajo ahorra volver a medir.
    // El 0 no existe, así que bajar desde el 1 lleva al -1.
    const below = active.level === null ? null : active.level === 1 ? -1 : active.level - 1
    setData('ghost', {
      type: 'FeatureCollection',
      features:
        state.showGhostFloor && below !== null
          ? data.areas
              .filter(
                (a) =>
                  a.floor === below &&
                  (active.crossBuilding || a.building_id === active.buildingId),
              )
              .map(areaFeature)
          : [],
    })

    setData('pins', {
      type: 'FeatureCollection',
      features: allPins
        .filter((p) => (active.level === null ? p.floor === null : pinCoversFloor(p, active.level)))
        .map((p) => ({
          type: 'Feature' as const,
          properties: { id: p.id, title: p.title },
          geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] },
        })),
    })
  }

  // ── Redibujar cuando cambian los datos o la selección ──
  //
  // `hasDraft` y no `draft`: durante el arrastre de un rectángulo el borrador
  // cambia decenas de veces por segundo, y rehacer todas las fuentes en cada
  // píxel sobra. Lo único que le importa al repintado es si hay borrador o no.
  const hasDraft = draft !== null

  // El grafo de navegación se repinta por su cuenta: cambia con cada clic de la
  // herramienta, sin tocar áreas ni edificios.
  useEffect(
    () =>
      useNavEditor.subscribe((state, previous) => {
        if (state.overlay === previous.overlay) return
        const source = mapRef.current?.getSource('nav-overlay') as
          maplibregl.GeoJSONSource | undefined
        source?.setData(state.overlay)
      }),
    [],
  )

  useEffect(() => {
    redrawAll()
  }, [
    mapping,
    doors,
    hasDraft,
    tool,
    previewHeightM,
    previewStairDesign,
    pins,
    selectedBuildingId,
    selectedFloor,
    selectedAreaId,
    facultyId,
    facultyEdit,
    faculties,
    showGhostFloor,
    viewMode,
    activeLevel,
  ])

  // ── Volar a la facultad al cambiarla ──
  useEffect(() => {
    const map = mapRef.current
    const faculty = faculties.find((f) => f.id === facultyId)
    if (map && faculty) map.flyTo({ center: [faculty.lng, faculty.lat], zoom: 18, duration: 800 })
    // Deliberadamente sin `faculties`: rehidratar el catálogo no es motivo para
    // mover la cámara de donde la dejó quien está trazando.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facultyId])

  // ── Borrador: polígono, vértices arrastrables y tirador de rotación ──
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current) return

    for (const marker of vertexMarkersRef.current) marker.remove()
    vertexMarkersRef.current = []
    rotationMarkerRef.current?.remove()
    rotationMarkerRef.current = null
    moveMarkerRef.current?.remove()
    moveMarkerRef.current = null
    for (const marker of doorSideMarkersRef.current) marker.remove()
    doorSideMarkersRef.current = []

    const draftSource = map.getSource('draft') as maplibregl.GeoJSONSource | undefined
    const vertexSource = map.getSource('draft-vertices') as maplibregl.GeoJSONSource | undefined
    if (!draftSource || !vertexSource) return

    if (!draft) {
      draftSource.setData(EMPTY)
      vertexSource.setData(EMPTY)
      return
    }

    const polygon = draftPolygon(draft)
    draftSource.setData(
      polygon
        ? { type: 'Feature', properties: {}, geometry: polygon }
        : {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: draft.kind === 'ring' ? draft.ring : [draft.anchor],
            },
          },
    )

    const vertices = draftVertices(draft)

    // Mientras se traza, los vértices son puntos pintados por la capa: crear un
    // marcador arrastrable por cada clic estorbaría al siguiente clic.
    if (draft.phase !== 'ready') {
      vertexSource.setData({
        type: 'FeatureCollection',
        features: vertices.map((p) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Point' as const, coordinates: p },
        })),
      })
      return
    }

    // Mantiene sincronizados el polígono y todos los tiradores durante un arrastre
    // sin tocar el estado de React: así la rotación, el giro y el movimiento son fluidos.
    type RectDraft = Extract<Draft, { kind: 'rect' }>
    let workingRect: RectDraft | null = draft.kind === 'rect' ? draft : null

    const rotateHandlePos = (next: RectDraft, poly: Polygon, ring: Position[]): Position => {
      const mid: Position = [(ring[1][0] + ring[2][0]) / 2, (ring[1][1] + ring[2][1]) / 2]
      if (next.square) {
        const center = polygonCentroid(poly)
        const cPx = map.project(center as [number, number])
        const mPx = map.project(mid as [number, number])
        const dx = mPx.x - cPx.x
        const dy = mPx.y - cPx.y
        const len = Math.hypot(dx, dy) || 1
        const ll = map.unproject([mPx.x + (dx / len) * 22, mPx.y + (dy / len) * 22])
        return [ll.lng, ll.lat]
      }
      return mid
    }

    const syncRectVisual = (next: RectDraft) => {
      workingRect = next
      const nextPoly = draftPolygon(next)
      if (!nextPoly) return
      draftSource.setData({ type: 'Feature', properties: {}, geometry: nextPoly })
      const ring = openRing(nextPoly.coordinates[0])
      ring.forEach((pos, idx) => {
        vertexMarkersRef.current[idx]?.setLngLat(pos as [number, number])
      })
      if (ring.length >= 4) {
        rotationMarkerRef.current?.setLngLat(
          rotateHandlePos(next, nextPoly, ring) as [number, number],
        )
        moveMarkerRef.current?.setLngLat(polygonCentroid(nextPoly) as [number, number])
        doorSideMarkersRef.current.forEach((m, s) => {
          const a = ring[s]
          const b = ring[(s + 1) % 4]
          m.setLngLat([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
        })
      }
    }

    // Ya cerrado: cada vértice pasa a ser un tirador que se puede arrastrar.
    vertexSource.setData(EMPTY)
    const CORNER_SIGNS: ReadonlyArray<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]
    vertices.forEach((position, index) => {
      const el = document.createElement('div')
      el.className = 'mapping-vertex'
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat(position as [number, number])
        .addTo(map)

      let pinnedOpposite: Position | null = null
      marker.on('dragstart', () => {
        if (!workingRect?.square) return
        const basePoly = draftPolygon(workingRect)
        const baseRing = basePoly ? openRing(basePoly.coordinates[0]) : []
        pinnedOpposite = baseRing.length >= 4 ? baseRing[(index + 2) % 4] : null
      })

      const resizeSquare = (lng: number, lat: number, snap: boolean): RectDraft | null => {
        const base = workingRect
        if (!base?.square || !pinnedOpposite) return null
        const target: Position = snap
          ? keepInFloor(
              (useMappingEditor.getState().snapEnabled
                ? snapToPolygons([lng, lat], snapReferences(), SNAP_TOLERANCE_M)?.position
                : null) ?? [lng, lat],
            )
          : [lng, lat]
        const proj = localProjection(pinnedOpposite[1], pinnedOpposite[0])
        const p = proj.toXY(target)
        const cos = Math.cos(-base.rotationRad)
        const sin = Math.sin(-base.rotationRad)
        const lx = p.x * cos - p.y * sin
        const ly = p.x * sin + p.y * cos
        const [sx, sy] = CORNER_SIGNS[index % 4]
        const side = Math.max(1, Math.max(lx * sx, ly * sy))
        const ox = sx < 0 ? -side : 0
        const oy = sy < 0 ? -side : 0
        const rCos = Math.cos(base.rotationRad)
        const rSin = Math.sin(base.rotationRad)
        const anchor = proj.toPosition({
          x: ox * rCos - oy * rSin,
          y: ox * rSin + oy * rCos,
        })
        return { ...base, anchor, widthM: side, heightM: side }
      }

      marker.on('drag', () => {
        const state = useMappingEditor.getState()
        const { lng, lat } = marker.getLngLat()
        if (workingRect?.square) {
          const next = resizeSquare(lng, lat, true)
          if (next) syncRectVisual(next)
          return
        }
        // Imán en vivo durante el arrastre: permite acoplar vértices de patios,
        // áreas exteriores o edificios directo contra esquinas y muros cercanos.
        const snap = state.snapEnabled
          ? snapToPolygons([lng, lat], snapReferences(), SNAP_TOLERANCE_M)
          : null
        const pos = keepInFloor(snap ? snap.position : [lng, lat])
        if (snap) marker.setLngLat(pos as [number, number])
        const next = [...draftVertices(state.draft ?? draft)]
        next[index] = pos
        drawDraftPreview(next)
      })
      marker.on('dragend', () => {
        const state = useMappingEditor.getState()
        const { lng, lat } = marker.getLngLat()
        if (workingRect?.square) {
          const next = resizeSquare(lng, lat, true)
          if (next) state.commitDraft(next)
          return
        }
        const current = state.draft ?? draft
        const next = [...draftVertices(current)]
        const snap = state.snapEnabled
          ? snapToPolygons([lng, lat], snapReferences(), SNAP_TOLERANCE_M)
          : null
        next[index] = keepInFloor(snap ? snap.position : [lng, lat])
        // Mover un vértice suelto convierte el rectángulo en un anillo libre:
        // deja de ser un rectángulo, y el tirador de rotación desaparece.
        state.degradeToRing(next)
      })

      vertexMarkersRef.current.push(marker)
    })

    if (draft.kind === 'rect' && polygon) {
      const ring = openRing(polygon.coordinates[0])
      // En ascensores sale un poco del borde para no pisar el selector de puerta.
      const handleAt = rotateHandlePos(draft, polygon, ring)
      const el = document.createElement('div')
      el.className = 'mapping-rotate-handle'
      el.title = 'Arrastra para girar'
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat(handleAt as [number, number])
        .addTo(map)

      const computeRotated = (lng: number, lat: number): RectDraft | null => {
        const current = workingRect
        if (!current) return null
        if (current.square) {
          const poly = draftPolygon(current)
          if (!poly) return null
          const center = polygonCentroid(poly)
          const proj = localProjection(center[1], center[0])
          const v = proj.toXY([lng, lat])
          const rotationRad = Math.atan2(v.y, v.x)
          const half = current.widthM / 2
          const cos = Math.cos(rotationRad)
          const sin = Math.sin(rotationRad)
          const anchor = proj.toPosition({
            x: -half * cos - -half * sin,
            y: -half * sin + -half * cos,
          })
          return { ...current, anchor, rotationRad }
        }
        const rotationRad = rotationFromHandle(
          current.anchor,
          [lng, lat],
          current.widthM,
          current.heightM,
        )
        return { ...current, rotationRad }
      }
      marker.on('drag', () => {
        const { lng, lat } = marker.getLngLat()
        const next = computeRotated(lng, lat)
        if (next) syncRectVisual(next)
      })
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat()
        const next = computeRotated(lng, lat)
        if (next) useMappingEditor.getState().commitDraft(next)
      })
      rotationMarkerRef.current = marker

      // Tirador central para mover todo el rectángulo/cuadrado prehecho.
      const center = polygonCentroid(polygon)
      const moveEl = document.createElement('div')
      moveEl.className = 'mapping-move-handle'
      moveEl.title = 'Arrastra para mover'
      const moveMarker = new maplibregl.Marker({ element: moveEl, draggable: true })
        .setLngLat(center as [number, number])
        .addTo(map)
      const applyMove = (commit: boolean) => {
        const current = workingRect
        if (!current) return
        const poly = draftPolygon(current)
        if (!poly) return
        const prevCenter = polygonCentroid(poly)
        const { lng, lat } = moveMarker.getLngLat()
        let anchor: Position = [
          current.anchor[0] + (lng - prevCenter[0]),
          current.anchor[1] + (lat - prevCenter[1]),
        ]
        // Al mover un rectángulo entero con el imán activo, se imanta por su
        // esquina más cercana contra edificios vecinos o el perímetro.
        const state = useMappingEditor.getState()
        if (state.snapEnabled) {
          const movedPoly = draftPolygon({ ...current, anchor })
          const refs = snapReferences()
          if (movedPoly && refs.length > 0) {
            let bestDelta: Position | null = null
            let bestKind: 'vertex' | 'edge' | null = null
            let bestDist = Infinity
            for (const corner of openRing(movedPoly.coordinates[0] ?? [])) {
              const hit = snapToPolygons(corner, refs, SNAP_TOLERANCE_M)
              if (!hit) continue
              const betterKind = hit.kind === 'vertex' && bestKind !== 'vertex'
              const sameKindCloser =
                (bestKind === null || hit.kind === bestKind) && hit.distanceM < bestDist
              if (betterKind || sameKindCloser) {
                bestKind = hit.kind
                bestDist = hit.distanceM
                bestDelta = [hit.position[0] - corner[0], hit.position[1] - corner[1]]
              }
            }
            if (bestDelta) {
              anchor = [anchor[0] + bestDelta[0], anchor[1] + bestDelta[1]]
            }
          }
        }
        const next: RectDraft = { ...current, anchor }
        if (commit) useMappingEditor.getState().commitDraft(next)
        else syncRectVisual(next)
      }
      moveMarker.on('drag', () => applyMove(false))
      moveMarker.on('dragend', () => applyMove(true))
      moveMarkerRef.current = moveMarker

      // En ascensores, cada lado tiene un selector para indicar dónde va la puerta.
      if (draft.square && ring.length >= 4) {
        const activeSide = parseElevator(useMappingEditor.getState().previewStairDesign).doorSide
        for (let s = 0; s < 4; s++) {
          const a = ring[s]
          const b = ring[(s + 1) % 4]
          const sideEl = document.createElement('div')
          sideEl.className = `mapping-door-side${activeSide === s ? ' is-active' : ''}`
          sideEl.title = `Puerta en lado ${s + 1}`
          sideEl.addEventListener('mousedown', (ev) => ev.stopPropagation())
          sideEl.addEventListener('click', (ev) => {
            ev.stopPropagation()
            const st = useMappingEditor.getState()
            const cfg = parseElevator(st.previewStairDesign)
            st.setPreviewStairDesign(elevatorValue(cfg.floorsAbove, cfg.floorsBelow, s))
          })
          const sideMarker = new maplibregl.Marker({ element: sideEl })
            .setLngLat([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
            .addTo(map)
          doorSideMarkersRef.current.push(sideMarker)
        }
      }
    }
  }, [draft])

  useEffect(() => {
    const activeSide = parseElevator(previewStairDesign).doorSide
    doorSideMarkersRef.current.forEach((m, s) => {
      m.getElement().classList.toggle('is-active', activeSide === s)
    })
  }, [previewStairDesign])

  // La altura del borrador sigue al campo del formulario. Va por su cuenta y no
  // dentro del efecto del borrador, que recrea todos los tiradores de vértice:
  // hacerlo ahí tiraría el marcador que se está arrastrando en cada tecla.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current || !map.getLayer('draft-3d')) return
    map.setPaintProperty('draft-3d', 'fill-extrusion-height', previewHeightM ?? 0)
  }, [previewHeightM])

  // Las losas solo con el mapa inclinado. Vistas desde arriba, las de los pisos
  // altos salen agrandadas por la perspectiva y parecen otra huella desplazada
  // encima de la real, justo donde se está trazando.
  //
  // Inclinado, lo plano del suelo cede el sitio a lo elevado: la huella roja
  // del edificio se vuelve invisible (sigue respondiendo al clic, por eso
  // opacidad 0 y no `visibility`) y las áreas interiores se ven sobre su losa.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current || !map.getLayer('buildings-3d')) return
    const shown = pitched ? 'visible' : 'none'
    for (const id of ['buildings-3d', 'areas-3d', 'links-3d']) {
      map.setLayoutProperty(id, 'visibility', shown)
    }
    map.setLayoutProperty('links-flat', 'visibility', pitched ? 'none' : 'visible')
    // Desde arriba, cada capa queda a ras de suelo y apilada en su orden:
    // losas, la planta elegida, las áreas y las puertas.
    const flatten = (id: string, height: maplibregl.ExpressionSpecification | number) => {
      map.setPaintProperty(id, 'fill-extrusion-height', overhead ? height : ['get', 'top'])
      map.setPaintProperty(id, 'fill-extrusion-base', overhead ? 0 : ['get', 'base'])
    }
    flatten('buildings-3d', ['case', ['get', 'active'], 0.2, 0.1])
    flatten('areas-3d', 0.3)
    flatten('links-3d', 0.4)
    map.setPaintProperty(
      'buildings-fill',
      'fill-opacity',
      pitched ? 0 : ['case', ['get', 'selected'], 0.35, 0.2],
    )
    map.setLayoutProperty('buildings-line', 'visibility', pitched ? 'none' : 'visible')
    const flat = pitched ? ['!', ['get', 'elevated']] : null
    for (const id of ['areas-fill', 'areas-line', 'areas-label']) {
      // Desde arriba los nombres sí calzan con su área, así que se quedan.
      const filter = id === 'areas-label' && overhead ? null : flat
      map.setFilter(id, filter as maplibregl.FilterSpecification | null)
    }
  }, [pitched, overhead])

  // ── Puertas arrastrables: al moverlas, la pared 3D se abre en vivo ──
  useEffect(() => {
    const map = mapRef.current
    if (!map || !readyRef.current) return
    for (const m of doorMarkersRef.current) m.remove()
    doorMarkersRef.current = []

    const groundAligned =
      tool === 'door' ||
      !pitched ||
      overhead ||
      selectedFloor === 1 ||
      (selectedFloor !== null && selectedFloor < 0)
    const showHandles = groundAligned && (tool === 'door' || (selectedAreaId !== null && !draft))
    if (!showHandles) return

    const active = activeFloorOf(useMappingEditor.getState())
    const editableDoors = doors.filter((door) => {
      const area = mapping.areas.find((a) => a.id === door.area_id)
      if (!area || isCoreKind(area.kind)) return false
      if (selectedAreaId && door.area_id === selectedAreaId) return true
      if (tool !== 'door') return false
      return active.crossBuilding
        ? door.floor === active.level
        : door.building_id === active.buildingId && door.floor === active.level
    })

    for (const door of editableDoors) {
      const area = mapping.areas.find((a) => a.id === door.area_id)
      if (!area) continue
      const el = document.createElement('div')
      el.className = 'mapping-door-handle'
      el.title = 'Arrastra para mover la puerta por la pared'
      el.addEventListener('click', (ev) => ev.stopPropagation())
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat([door.lng, door.lat])
        .addTo(map)

      let lastPos: [number, number] = [door.lng, door.lat]
      const projectToWall = (lng: number, lat: number): [number, number] => {
        const hit = closestPointOnPolygon(area.polygon, [lng, lat])
        return hit ? [hit.position[0], hit.position[1]] : [lng, lat]
      }

      marker.on('drag', () => {
        const { lng, lat } = marker.getLngLat()
        const snapped = projectToWall(lng, lat)
        lastPos = snapped
        marker.setLngLat(snapped)
        doorsRef.current = doorsRef.current.map((d) =>
          d.id === door.id ? { ...d, lng: snapped[0], lat: snapped[1] } : d,
        )
        redrawAll()
      })
      marker.on('dragend', () => {
        onDoorMoveRef.current?.(door, lastPos)
      })
      doorMarkersRef.current.push(marker)
    }

    return () => {
      for (const m of doorMarkersRef.current) m.remove()
      doorMarkersRef.current = []
    }
  }, [
    doors,
    mapping.areas,
    tool,
    selectedAreaId,
    selectedBuildingId,
    selectedFloor,
    activeLevel,
    draft,
    pitched,
    overhead,
  ])

  useEffect(() => {
    localStorage.setItem(OSM_BUILDINGS_KEY, osmMode)
    const map = mapRef.current
    if (!map || !readyRef.current) return
    applyOsmVisibility(map, osmMode, mapping.buildings)
  }, [osmMode, mapping.buildings])

  function applyOsmVisibility(map: maplibregl.Map, mode: OsmMode, buildings: Building[]) {
    for (const id of osmExtrusionIdsRef.current) {
      if (!map.getLayer(id)) continue
      const baseFilter = osmOriginalFiltersRef.current.get(id) ?? null
      if (mode === 'off') {
        map.setLayoutProperty(id, 'visibility', 'none')
        continue
      }
      map.setLayoutProperty(id, 'visibility', 'visible')
      if (mode === 'on' || buildings.length === 0) {
        try {
          map.setFilter(id, baseFilter)
        } catch {
          // Filtro heredado no restaurable.
        }
        continue
      }
      const exclusion = [
        '!',
        ['any', ...buildings.map((b) => ['within', expandPoly(b.footprint, 4)])],
      ]
      const combined = (
        baseFilter ? ['all', baseFilter, exclusion] : exclusion
      ) as unknown as maplibregl.FilterSpecification
      try {
        map.setFilter(id, combined)
      } catch {
        // Un filtro heredado incompatible conserva la visibilidad estándar.
      }
    }
  }

  // ── WASD: mover el mapa sin soltar el ratón ──
  // Trazando con zoom alto, el siguiente punto suele quedar fuera de pantalla.
  // Arrastrar para desplazarse corta el trazo; con el teclado la mano del ratón
  // sigue apuntando. Se mueve mientras la tecla está pulsada, a velocidad
  // constante en píxeles, así que respeta el giro del mapa: W es «arriba en la
  // pantalla», no el norte.
  useEffect(() => {
    const PAN_PX_PER_S = 700
    const held = new Set<string>()
    let frame = 0
    let last = 0

    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

    const step = (now: number) => {
      const map = mapRef.current
      if (!map || held.size === 0) {
        frame = 0
        return
      }
      const dt = last ? Math.min(now - last, 50) / 1000 : 0
      last = now
      const dx = (held.has('d') ? 1 : 0) - (held.has('a') ? 1 : 0)
      const dy = (held.has('s') ? 1 : 0) - (held.has('w') ? 1 : 0)
      if (dx || dy) map.panBy([dx * PAN_PX_PER_S * dt, dy * PAN_PX_PER_S * dt], { duration: 0 })
      frame = requestAnimationFrame(step)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      if (!['w', 'a', 's', 'd'].includes(key)) return
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return
      e.preventDefault()
      // Un toque corto también mueve: sin este empujón inicial, pulsar y soltar
      // en el mismo fotograma no desplazaba nada.
      if (!e.repeat && !held.has(key)) {
        const nudge = 60
        mapRef.current?.panBy(
          [
            key === 'd' ? nudge : key === 'a' ? -nudge : 0,
            key === 's' ? nudge : key === 'w' ? -nudge : 0,
          ],
          { duration: 120 },
        )
      }
      held.add(key)
      if (!frame) {
        last = 0
        frame = requestAnimationFrame(step)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => held.delete(e.key.toLowerCase())
    // Soltar la ventana con una tecla pulsada dejaría el mapa deslizándose solo.
    const onBlur = () => held.clear()

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      cancelAnimationFrame(frame)
    }
  }, [])

  // El cursor dice qué va a pasar al hacer clic.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    map.getCanvas().style.cursor = tool === 'select' ? '' : 'crosshair'
  }, [tool])

  // ── Confirmar la forma ──
  // Cerrar un polígono acertándole al primer vértice, o con doble clic, era la
  // única salida y no se adivina. Esta barra es la vía visible: aparece en
  // cuanto hay algo trazado y dice exactamente qué falta.
  const ring = draft?.kind === 'ring' ? draft.ring : []
  const drawingPolygon = draft?.kind === 'ring' && draft.phase === 'drawing'
  const sizingRect = draft?.kind === 'rect' && draft.phase !== 'ready'
  const canClose = drawingPolygon && ring.length >= 3

  const closeShape = () => {
    const state = useMappingEditor.getState()
    if (state.draft?.kind !== 'ring' || state.draft.ring.length < 3) return
    state.commitDraft({ kind: 'ring', ring: state.draft.ring, phase: 'ready' })
    onDraftReadyRef.current()
  }

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" aria-label="Lienzo de mapeo" />

      {/* Sin inclinar, un volumen visto desde arriba es su propia huella: la
          vista previa 3D no se vería y parecería que no funciona. La brújula de
          MapLibre ya inclina arrastrándola, pero eso no lo adivina nadie. */}
      <button
        type="button"
        aria-pressed={pitched}
        onClick={() => {
          const map = mapRef.current
          if (!map) return
          const next = pitched ? 0 : 55
          map.easeTo({ pitch: next, duration: 500 })
          setPitched(next > 0)
          setOverhead(next === 0)
        }}
        title={pitched ? 'Volver a la vista cenital' : 'Inclinar para ver los volúmenes 3D'}
        className="ui-press absolute bottom-5 left-4 z-10 flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white/95 px-3 py-2 text-[11px] font-black uppercase tracking-wider text-neutral-600 shadow-lg backdrop-blur transition-colors hover:text-[#D41F2D] dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-300"
      >
        {pitched ? <Square size={13} aria-hidden /> : <Box size={13} aria-hidden />}
        {pitched ? '2D' : '3D'}
      </button>

      {/* Tres estados OSM: 'auto' oculta solo los edificios ya trazados (sin z-fighting). */}
      <button
        type="button"
        onClick={() =>
          setOsmMode((cur) => (cur === 'auto' ? 'on' : cur === 'on' ? 'off' : 'auto'))
        }
        title={
          osmMode === 'auto'
            ? 'OSM Auto: oculta edificios ya mapeados y deja los vecinos de referencia'
            : osmMode === 'on'
              ? 'Mostrando todos los edificios 3D de OpenStreetMap'
              : 'Edificios 3D de OpenStreetMap ocultos'
        }
        className={`ui-press absolute bottom-[4.25rem] left-4 z-10 flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-black uppercase tracking-wider shadow-lg backdrop-blur transition-colors ${
          osmMode === 'off'
            ? 'border-[#D41F2D] bg-[#D41F2D] text-white'
            : osmMode === 'auto'
              ? 'border-blue-300 bg-blue-50/95 text-blue-700 dark:border-blue-700/60 dark:bg-blue-950/80 dark:text-blue-300'
              : 'border-neutral-200 bg-white/95 text-neutral-600 hover:text-[#D41F2D] dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-300'
        }`}
      >
        <Building2 size={13} aria-hidden />
        {osmMode === 'auto' ? 'OSM: Auto' : osmMode === 'on' ? 'OSM: Todo' : 'OSM oculto'}
      </button>

      {(drawingPolygon || sizingRect) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center px-4">
          <div className="animate-fade-up pointer-events-auto flex items-center gap-3 rounded-2xl border border-neutral-200 bg-white/95 px-3 py-2 shadow-xl backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95">
            <span
              role="status"
              className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400"
            >
              {sizingRect
                ? draft?.kind === 'rect' && draft.phase === 'edge'
                  ? 'Haz clic para fijar la dirección'
                  : 'Haz clic para fijar el tamaño'
                : ring.length < 3
                  ? `${ring.length} de 3 puntos mínimos · clic derecho deshace · WASD mueve`
                  : `${ring.length} puntos trazados · clic derecho deshace · WASD mueve`}
            </span>

            {drawingPolygon && (
              <button
                type="button"
                onClick={closeShape}
                disabled={!canClose}
                className="ui-press flex items-center gap-1.5 rounded-lg bg-[#D41F2D] px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-white transition-colors hover:bg-[#b01a25] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Check size={13} aria-hidden /> Cerrar forma
                <kbd className="ml-0.5 rounded bg-white/20 px-1 font-sans text-[9px]">Enter</kbd>
              </button>
            )}

            <button
              type="button"
              onClick={() => useMappingEditor.getState().resetHistory()}
              className="ui-press flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold text-neutral-500 dark:text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-[#D41F2D] dark:hover:bg-neutral-800"
            >
              <X size={13} aria-hidden /> Descartar
              <kbd className="ml-0.5 rounded bg-neutral-100 px-1 font-sans text-[9px] text-neutral-500 dark:bg-neutral-800">
                Esc
              </kbd>
            </button>
          </div>
        </div>
      )}

      {draft?.phase === 'ready' && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center px-4">
          <div
            role="status"
            className="animate-fade-up pointer-events-auto flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/95 px-3 py-2 shadow-xl backdrop-blur dark:border-emerald-900/60 dark:bg-emerald-950/90"
          >
            <Check size={14} aria-hidden className="text-emerald-600 dark:text-emerald-400" />
            <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
              Forma lista. Ponle nombre en el panel de la derecha y guarda.
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
