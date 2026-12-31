import { useEffect, useMemo, useRef, useState } from 'react'
import { Locate, LocateFixed } from 'lucide-react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Pin } from '@/shared/types/database'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { indoor3dFacultyId, useUIStore, type PlaceFocus } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { CAMPUSES, FACULTIES, isFixedInfraCategory } from '@/shared/data/campusData'
import { expiryState, FADE_WINDOW_MS } from '@/shared/utils/expiry'
import { eventPhase } from '@/shared/utils/eventState'
import { useNowTick } from '@/shared/lib/useNowTick'
import i18n from '@/shared/lib/i18n'
import { pinShownAtDetail } from '@/shared/utils/pinDetail'
import { useFilterActive } from '@/shared/stores/filterStore'
import { pinScaleForZoom } from '@/shared/utils/pinScale'
import { endpointFromPin } from '@/shared/utils/routing/endpoints'
import { useNavSceneStore } from '@/features/wayfinding/navSceneStore'
import { publishBounds } from '@/features/pins/usePins'
import {
  MAP_STYLE_LIGHT,
  MAP_STYLE_DARK,
  MAP_CAMERA,
  applyMapThemePalette,
  installMissingSpriteFallback,
  sanitizeBaseMapStyle,
  shrinkBaseMapLabels,
} from './mapConfig'
import {
  addFacultyLayers,
  PERIMETER_FILL_LAYER,
  raiseFacultyLabels,
  refreshFacultyPerimeters,
  setBaseBuildingsHidden,
  setMappedFacultiesStyle,
} from './facultyLayers'
import {
  addMappingLayers,
  updateMappingData,
  building3dMassHeight,
  AREA_FILL_LAYER,
  BUILDING_FILL_LAYER,
  INDOOR_MIN_ZOOM,
  INDOOR_EXIT_ZOOM,
  INDOOR_EXIT_MARGIN_M,
} from './mappingLayers'
import { occludedLabels } from './labelOcclusion'
import { skyFor, sunLight } from './shadows'
import { addOutdoorLayers, updateOutdoorData } from './outdoorLayers'
import {
  allInteriorBuildingIds,
  buildingAt,
  facultyLevels,
  interiorBuildingIds,
  multiFloorFacultyIds,
  resolveElevatedPinBuildingId,
  useMapping,
  useOutdoorElements,
} from '@/features/mapping/useMapping'
import { isCoreKind } from '@/features/mapping/areaStyles'
import {
  canPaint,
  markMapStyleLoaded,
  publishMap,
  updateMapLodZoom,
  useMapLodState,
} from '@/shared/lib/mapInstance'
import { closestPointOnPolygon } from '@/shared/utils/geometry'
import {
  GROUND_LEVEL,
  pinCoversFloor,
  pinVisibleOnFloor,
  preferredPinFloor,
} from '@/shared/utils/floorVisibility'
import {
  facultyIdAt,
  facultyPerimeter,
  subscribeFaculties,
  useFaculties,
} from '@/shared/data/facultyStore'
import {
  addBoundaryMask,
  BOUNDARY_MAX_BOUNDS,
  BOUNDARY_MIN_ZOOM,
  isLocationOutOfBounds,
} from './campusBoundary'
import { markerColor, markerSvgContent, shortRoomCode } from './pinMarker'

interface MapViewProps {
  pins: Pin[]
  userLocation?: { lat: number; lng: number } | null
  userHeading?: number | null
  isTrackingLocation?: boolean
  /** Al fijar o mover un pin, el botón de ubicación sube a la esquina superior. */
  placementMode?: boolean
  /** En vista despejada 3D, ubicación y brújula suben bajo la barra interior compacta. */
  compact3dHud?: boolean
  onRequestLocation?: () => Promise<{ lat: number; lng: number } | null>
}

// Module-level map reference for external access
let _mapInstance: maplibregl.Map | null = null

// maplibre never lands an animated pitch on an exact 0 — treat "close enough" as flat
const PITCH_EPSILON = 0.01

function setBuildingsVisible(map: maplibregl.Map, visible: boolean) {
  const style = map.getStyle()
  if (!style?.layers) return
  const target = visible && !useUIStore.getState().indoorNavFacultyId ? 'visible' : 'none'
  for (const l of style.layers) {
    if (l.type !== 'fill-extrusion') continue
    // El interior en 3D (navegación, pisos separados) tiene su propio ciclo:
    // el modo 2D no lo apaga.
    if (l.id.startsWith('indoor-')) continue
    try {
      if (map.getLayoutProperty(l.id, 'visibility') !== target) {
        map.setLayoutProperty(l.id, 'visibility', target)
      }
    } catch {
      // Ignorar si el estilo está en transición/carga
    }
  }
}

/** Returns the current map center coordinates, or null if map isn't ready */
// eslint-disable-next-line react-refresh/only-export-components
export function getMapCenter(): { lat: number; lng: number } | null {
  if (!_mapInstance) return null
  const c = _mapInstance.getCenter()
  return { lat: c.lat, lng: c.lng }
}

export function MapView({
  pins,
  userLocation,
  userHeading,
  isTrackingLocation,
  placementMode = false,
  compact3dHud = false,
  onRequestLocation,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map())
  const userMarkerRef = useRef<maplibregl.Marker | null>(null)
  const campusId = useUIStore((s) => s.campusId)
  const selectedPinId = useUIStore((s) => s.selectedPinId)
  const theme = useUIStore((s) => s.theme)
  const viewMode = useUIStore((s) => s.viewMode)
  const devUnlockSetting = useUIStore((s) => s.devUnlockMap)
  const role = useAuthStore((s) => s.role)
  const devUnlockMap = role === 'admin' && devUnlockSetting
  const isDarkMode =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark'))
  const mapStyleUrl = isDarkMode ? MAP_STYLE_DARK : MAP_STYLE_LIGHT

  // Solo se guarda el cruce del umbral de orientación para evitar 60–120 re-renders
  // de React por segundo durante gestos de rotación/inclinación; la aguja de la
  // brújula rota directamente vía DOM (`compassNeedleRef`).
  const [isDefaultOrientation, setIsDefaultOrientation] = useState(true)
  const compassNeedleRef = useRef<SVGSVGElement>(null)

  // Cuántas veces terminó de cargarse un estilo. 0 = todavía ninguno.
  //
  // Sustituye al patrón `if (map.isStyleLoaded()) apply(); else map.once(
  // 'style.load', apply)`, que perdía datos de forma intermitente y era la
  // razón de que el mapeo interior "a veces ni apareciera":
  // `isStyleLoaded()` devuelve false mientras QUEDE alguna tesela por cargar,
  // no solo antes del primer 'style.load'. Si los edificios llegaban de la base
  // en ese hueco —lo normal— se registraba un `once('style.load')` para un
  // evento que ya había ocurrido y que no volvería a ocurrir: el `setData` no
  // se llamaba nunca y el interior se quedaba vacío hasta que otra cosa
  // (entrar en un edificio, cambiar de planta) volvía a disparar el efecto.
  //
  // Como contador y no como booleano, porque `setStyle` —el cambio a modo
  // oscuro— vuelve a emitir 'style.load' y hay que repintarlo todo otra vez.
  const [styleEpoch, setStyleEpoch] = useState(0)
  const styleEpochRef = useRef(0)
  const appliedThemeRef = useRef<{ dark: boolean; epoch: number } | null>(null)

  const { mapping } = useMapping()
  const outdoorElements = useOutdoorElements()
  // Suscripción reactiva al catálogo de facultades: el efecto de exclusión OSM
  // necesita re-ejecutarse en cuanto llegan los polígonos reales desde Supabase
  // (en el primer render `facultyStore` aún tiene la semilla con `polygon: null`).
  const faculties = useFaculties()
  const activeFacultyId = useUIStore((s) => s.activeFacultyId)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const focusedBuildingId = useUIStore((s) => s.focusedBuildingId)
  const osmContextMode = useUIStore((s) => s.osmContextMode)
  const interior3dFaculty = useUIStore(indoor3dFacultyId)
  const indoorNavigating = useUIStore((s) => s.indoorNavFacultyId !== null)
  const navMode = useNavigationStore((s) => s.mode)
  const pinsRef = useRef(pins)
  const mappingRef = useRef(mapping)
  useEffect(() => {
    pinsRef.current = pins
    mappingRef.current = mapping
  }, [pins, mapping])

  // Un evento que empieza a las 14:00 debe ponerse en vivo a las 14:00, no la
  // próxima vez que el usuario mueva el mapa.
  const now = useNowTick()

  // ── Instancia del mapa (una sola vez) ──
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const campus = CAMPUSES.find((c) => c.id === useUIStore.getState().campusId) ?? CAMPUSES[0]
    const initialViewMode = useUIStore.getState().viewMode
    const show3D = initialViewMode === '3d'

    const currentPinId = useUIStore.getState().selectedPinId
    let initialCenter: [number, number] = [campus.lng, campus.lat]
    let initialZoom: number = MAP_CAMERA.defaultZoom

    if (currentPinId) {
      const pin = pins.find((p) => p.id === currentPinId)
      if (pin) {
        initialCenter = [pin.lng, pin.lat]
        initialZoom = 18
      }
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: mapStyleUrl,
      center: initialCenter,
      zoom: initialZoom,
      // Límite circular: no panear ni alejar fuera del área de la U
      // (impide además que se pidan tiles fuera de la zona).
      maxBounds: BOUNDARY_MAX_BOUNDS,
      minZoom: BOUNDARY_MIN_ZOOM,
      maxZoom: MAP_CAMERA.maxZoom,
      attributionControl: false,
      // Sin esto los cantos de los edificios salen dentados al inclinar.
      canvasContextAttributes: { antialias: true },
      maxPitch: show3D ? MAP_CAMERA.maxPitch3d : 0,
      minPitch: 0,
      pitch: show3D ? MAP_CAMERA.defaultPitch3d : 0,
      dragPan: {
        deceleration: 2800, // Detiene el deslizamiento más rápido (default: 2500)
        maxSpeed: 650, // Reduce la velocidad máxima al deslizar (default: 1400)
        linearity: 0.15, // Reduce la sensibilidad y momentum inicial (default: 0.3)
      },
      // Hace la rotación con mouse/arrastre más lenta y controlada (default: 0.8)
      rotateDegreesPerPixelMoved: 0.25,
      // Desactiva el modo "Orbital" que gira respecto al centro y se vuelve inestable
      // cerca del medio del mapa, usando en su lugar rotación puramente lineal.
      aroundCenter: false,
    } as unknown as maplibregl.MapOptions)

    // Mostramos la atribución como texto estático (watermark) en lugar de un botón/menú desplegable
    map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-left')

    // No native controls — our custom FABs handle navigation/geolocation

    if (!show3D && map.touchPitch) {
      map.touchPitch.disable()
    }

    const emitBounds = () => {
      const b = map.getBounds()
      publishBounds({
        west: b.getWest(),
        south: b.getSouth(),
        east: b.getEast(),
        north: b.getNorth(),
      })
    }
    let lastDefaultOrientation = true
    let lastCompassDeg = ''
    const updateOrientation = () => {
      const currentBearing = map.getBearing()
      const currentPitch = map.getPitch()
      const nextDefault = Math.abs(currentBearing) < 0.1 && Math.abs(currentPitch) < 0.1
      if (nextDefault !== lastDefaultOrientation) {
        lastDefaultOrientation = nextDefault
        setIsDefaultOrientation(nextDefault)
      }
      const nextDeg = `${Math.round(-currentBearing * 10) / 10}deg`
      if (nextDeg !== lastCompassDeg && compassNeedleRef.current) {
        lastCompassDeg = nextDeg
        compassNeedleRef.current.style.transform = `rotate(${nextDeg})`
      }

      // Si estamos en modo 2D y la inclinación llegó a 0, bloqueamos los límites y ocultamos los edificios
      if (useUIStore.getState().viewMode === '2d' && currentPitch < PITCH_EPSILON) {
        map.setMaxPitch(0)
        map.setMinPitch(0)
        setBuildingsVisible(map, false)
      }
    }

    map.on('load', () => {
      emitBounds()
      updateOrientation()
    })
    map.on('moveend', emitBounds)
    map.on('rotate', updateOrientation)
    map.on('pitch', updateOrientation)

    const detachSpriteFallback = installMissingSpriteFallback(map)

    map.on('style.load', () => {
      const t = useUIStore.getState().theme
      const isDark =
        t === 'dark' ||
        (t === 'system' &&
          typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark'))
      sanitizeBaseMapStyle(map)
      applyMapThemePalette(map, isDark)
      map.setLight(sunLight(isDark))
      map.setSky(skyFor(isDark))
      shrinkBaseMapLabels(map)
      addFacultyLayers(map, isDark, i18n.language)
      addMappingLayers(map, isDark)
      raiseFacultyLabels(map)
      addBoundaryMask(map, isDark)
      appliedThemeRef.current = { dark: isDark, epoch: styleEpochRef.current + 1 }

      // Apply initial 2D/3D visibility
      setBuildingsVisible(map, useUIStore.getState().viewMode === '3d')

      // Re-attach any custom markers that were detached by the style change
      const markers = markersRef.current
      for (const marker of markers.values()) {
        if (!marker.getElement().parentNode) {
          marker.addTo(map)
        }
      }
      if (userMarkerRef.current && !userMarkerRef.current.getElement().parentNode) {
        userMarkerRef.current.addTo(map)
      }

      // Despierta a los efectos que pintan sobre el estilo (mapeo interior y
      // ruta). Va al final: para entonces sus capas ya existen.
      styleEpochRef.current += 1
      setStyleEpoch(styleEpochRef.current)
      markMapStyleLoaded()
    })

    // El tamaño del marcador según el zoom (docs/decisiones/arquitectura.md, mapa y marcadores) va como variable CSS
    // en el contenedor y no marcador a marcador: los marcadores cuelgan de él,
    // así que una sola escritura por frame les sirve a todos. Y va en `width`
    // y no en `transform`, que es de MapLibre.
    let lastPinScale = ''
    const applyPinScale = () => {
      const next = String(pinScaleForZoom(map.getZoom()))
      if (next === lastPinScale) return
      lastPinScale = next
      map.getContainer().style.setProperty('--pin-scale', next)
    }
    applyPinScale()
    map.on('zoom', applyPinScale)

    map.on('mouseenter', 'faculty-perimeter-fill', () => {
      if (useNavigationStore.getState().mode !== 'idle') return
      map.getCanvas().style.cursor = 'pointer'
    })

    map.on('mouseleave', 'faculty-perimeter-fill', () => {
      map.getCanvas().style.cursor = ''
    })

    // El clic en el mapa lo resuelve un único manejador más abajo, con la
    // prioridad área > edificio > facultad. Antes había aquí un `click` sobre
    // la capa del perímetro y otro genérico, los dos corrían con el mismo
    // toque, y por eso al abrir el feed de la facultad aparecía además la
    // ficha del edificio por detrás.

    // Faculty search flyTo handler
    const onFacultyFlyTo = (e: Event) => {
      const { lat, lng, zoom } = (e as CustomEvent).detail as {
        lat: number
        lng: number
        zoom?: number
      }
      // Un área o un edificio piden más zoom que una facultad: aterrizar a 17
      // sobre una sala deja al usuario mirando el bloque entero.
      map.flyTo({ center: [lng, lat], zoom: zoom ?? 17, duration: 1200 })
    }
    window.addEventListener('faculty-flyto', onFacultyFlyTo)

    // MapLibre mide el contenedor UNA VEZ, en el constructor. En móvil ese
    // momento suele llegar antes de que el layout se asiente: el safe-area de
    // abajo, la barra de navegación y la barra de direcciones del navegador
    // cambian la altura después del primer paint. Si no se le avisa, el mapa
    // se queda con la altura vieja para siempre.
    //
    // El mapa base disimula el desfase porque el canvas se estira por CSS,
    // pero los marcadores son DOM posicionado con project(), que usa la
    // transform con la altura obsoleta: por eso salían corridos hacia arriba
    // hasta que se cambiaba de pestaña y el mapa se reconstruía.
    //
    // El observer cubre de paso el resto de casos: rotar el teléfono, el
    // teclado abriéndose y el sheet de posts cambiando de anclaje.
    const resizeObserver = new ResizeObserver(() => map.resize())
    resizeObserver.observe(containerRef.current)

    mapRef.current = map
    _mapInstance = map
    publishMap(map)
    const markers = markersRef.current
    return () => {
      publishMap(null)
      detachSpriteFallback()
      resizeObserver.disconnect()
      window.removeEventListener('faculty-flyto', onFacultyFlyTo)
      map.off('rotate', updateOrientation)
      map.off('pitch', updateOrientation)
      userMarkerRef.current?.remove()
      userMarkerRef.current = null
      map.remove()
      mapRef.current = null
      _mapInstance = null
      markers.clear()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Perímetros: repintar cuando llegue el catálogo de la base ──
  //
  // Las capas se crean al cargar el estilo y la consulta de facultades termina
  // por su cuenta, así que el orden de los dos no está garantizado.
  //
  // La primera versión de esto descartaba el aviso si `isStyleLoaded()` daba
  // false, y ahí estaba el bug: MapLibre sigue devolviendo false un rato
  // DESPUÉS del evento `style.load`, así que en una carga en frío el repintado
  // se perdía en silencio y el mapa se quedaba con la semilla. Al volver desde
  // otra pestaña, en cambio, `MapView` se remontaba y las capas se creaban ya
  // con el catálogo de la base. Resultado: el mismo mapa se veía distinto según
  // cómo hubieras llegado a él. Un aviso que llega pronto se encola, no se
  // tira.
  useEffect(() => {
    const sync = () => {
      const map = mapRef.current
      if (!map) return
      if (map.isStyleLoaded()) refreshFacultyPerimeters(map, i18n.language)
      // El guardia del encolado no es paranoia: si el mapa se destruye entre el
      // aviso y el `idle`, `getStyle()` revienta sobre una instancia muerta.
      else
        map.once(
          'idle',
          () => mapRef.current === map && refreshFacultyPerimeters(map, i18n.language),
        )
    }
    const unsubFaculties = subscribeFaculties(sync)
    i18n.on('languageChanged', sync)
    return () => {
      unsubFaculties()
      i18n.off('languageChanged', sync)
    }
  }, [])

  // ── Cambio de estilo (Modo Oscuro) ──
  const lastStyleRef = useRef(mapStyleUrl)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (mapStyleUrl !== lastStyleRef.current) {
      lastStyleRef.current = mapStyleUrl
      map.setStyle(mapStyleUrl)
    }
  }, [mapStyleUrl])

  useEffect(() => {
    const map = mapRef.current
    if (!map || styleEpoch === 0) return
    // `style.load` ya aplicó paleta, luz, cielo y máscara para esta época y tema.
    if (
      appliedThemeRef.current?.epoch === styleEpoch &&
      appliedThemeRef.current.dark === isDarkMode
    ) {
      return
    }
    appliedThemeRef.current = { dark: isDarkMode, epoch: styleEpoch }
    applyMapThemePalette(map, isDarkMode)
    map.setLight(sunLight(isDarkMode))
    map.setSky(skyFor(isDarkMode))
    addBoundaryMask(map, isDarkMode)
  }, [isDarkMode, styleEpoch])

  // ── Cambio de campus → flyTo ──
  useEffect(() => {
    const map = mapRef.current
    const campus = CAMPUSES.find((c) => c.id === campusId)
    if (map && campus) map.flyTo({ center: [campus.lng, campus.lat], zoom: MAP_CAMERA.defaultZoom })
  }, [campusId])

  // ── Cambio de modo 2D/3D ──
  const isFirstViewModeRunRef = useRef(true)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    // El estado inicial ya lo aplica el efecto de creación del mapa (constructor + 'style.load');
    // evitamos repetir el mismo trabajo apenas se monta el componente.
    if (isFirstViewModeRunRef.current) {
      isFirstViewModeRunRef.current = false
      return
    }
    const show3D = viewMode === '3d'

    if (show3D) {
      map.setMaxPitch(MAP_CAMERA.maxPitch3d)
      map.setMinPitch(0)
      if (map.touchPitch) map.touchPitch.enable()

      const apply3D = () => setBuildingsVisible(map, true)
      if (map.isStyleLoaded()) apply3D()
      else map.once('style.load', apply3D)

      if (map.getPitch() < PITCH_EPSILON) {
        map.easeTo({ pitch: MAP_CAMERA.defaultPitch3d, duration: 800 })
      }
    } else {
      if (map.touchPitch) map.touchPitch.disable()

      if (map.getPitch() < PITCH_EPSILON) {
        map.setMaxPitch(0)
        map.setMinPitch(0)
        setBuildingsVisible(map, false)
      } else {
        // Liberar límites de pitch para permitir la animación de regreso a 2D
        map.setMaxPitch(MAP_CAMERA.maxPitch3d)
        map.setMinPitch(0)
        map.easeTo({ pitch: 0, duration: 800 })
      }
    }
  }, [viewMode])

  // La cámara inclinada de navegación no necesita las cajas del mapa base.
  // Al salir se recupera la visibilidad correspondiente al modo elegido.
  useEffect(() => {
    const map = mapRef.current
    if (!map || styleEpoch === 0) return
    setBuildingsVisible(map, viewMode === '3d')
  }, [indoorNavigating, styleEpoch, viewMode])

  // ── Admin: toggle de desbloqueo de mapa ──
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (devUnlockMap) {
      // Remove boundary restrictions
      map.setMaxBounds(undefined as unknown as maplibregl.LngLatBoundsLike)
      map.setMinZoom(1)
      map.setMaxZoom(22)
      // Hide mask and border layers
      if (map.getLayer('campus-boundary-mask-fill')) {
        map.setLayoutProperty('campus-boundary-mask-fill', 'visibility', 'none')
      }
      if (map.getLayer('campus-boundary-line-layer')) {
        map.setLayoutProperty('campus-boundary-line-layer', 'visibility', 'none')
      }
    } else {
      // Restore boundary restrictions
      map.setMaxBounds(BOUNDARY_MAX_BOUNDS)
      map.setMinZoom(BOUNDARY_MIN_ZOOM)
      map.setMaxZoom(MAP_CAMERA.maxZoom)
      // Show mask and border layers
      if (map.getLayer('campus-boundary-mask-fill')) {
        map.setLayoutProperty('campus-boundary-mask-fill', 'visibility', 'visible')
      }
      if (map.getLayer('campus-boundary-line-layer')) {
        map.setLayoutProperty('campus-boundary-line-layer', 'visibility', 'visible')
      }
    }
  }, [devUnlockMap])

  // ── Nivel de detalle de pines (LOD por zoom, compartido entre 2D y 3D) ──
  // Escucha `zoom` y `moveend` para responder durante el gesto; `updateMapLodZoom`
  // aplica histéresis y solo notifica cuando cambia el estado discreto.
  const lodState = useMapLodState()
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    updateMapLodZoom(map.getZoom(), true)
    const sync = () => updateMapLodZoom(map.getZoom())
    map.on('zoom', sync)
    map.on('moveend', sync)
    return () => {
      map.off('zoom', sync)
      map.off('moveend', sync)
    }
  }, [])

  const filterActive = useFilterActive()
  const choosingPoint = useUIStore((s) => s.pickingLocation || s.movingPinId !== null)
  const showAllPins = filterActive || choosingPoint || navMode === 'picking-endpoint'

  const multiFloorFaculties = useMemo(() => new Set(multiFloorFacultyIds(mapping)), [mapping])
  const tracedFaculties = useMemo(
    () => new Set(faculties.filter((f) => f.polygon !== null).map((f) => f.id)),
    [faculties],
  )

  // ── Marcadores: diff contra el estado actual ──
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const markers = markersRef.current
    const elevatedBuildings = new Set(
      interior3dFaculty ? interiorBuildingIds(mapping, interior3dFaculty) : [],
    )
    // En `planning` mantenemos los pines visibles para elegir partida/destino directo
    // en el mapa (incluso estando fuera del campus); solo se ocultan en navegación `active`.
    const hidePinsForNav = indoorNavigating || navMode === 'active'
    const detail = {
      lodState,
      activeFacultyId,
      activeFloor,
      selectedPinId,
      multiFloorFaculties,
      tracedFaculties,
      showAll: showAllPins || navMode === 'planning',
    }
    const shownPins = pins.filter((p) => pinShownAtDetail(p, detail))
    const visiblePins = hidePinsForNav
      ? []
      : interior3dFaculty
        ? shownPins.filter(
            (p) =>
              resolveElevatedPinBuildingId(p, mapping, interior3dFaculty, elevatedBuildings) ===
              null,
          )
        : shownPins
    const nextIds = new Set(visiblePins.map((p) => p.id))

    for (const [id, marker] of markers) {
      if (!nextIds.has(id)) {
        marker.remove()
        markers.delete(id)
      }
    }

    for (const pin of visiblePins) {
      if (expiryState(pin.expires_at, pin.is_permanent).status === 'expired') continue
      // Con una planta activa solo se ven los de esa planta, en TODA la
      // facultad: el piso 2 del Vergara y el del Ejército a la vez. Sin este
      // recorte, una facultad con cuarenta salas mapeadas enseña cuarenta
      // marcadores encimados. La regla completa está en `floorVisibility.ts`.
      if (!pinVisibleOnFloor(pin, activeFacultyId, activeFloor)) {
        const stale = markers.get(pin.id)
        if (stale) {
          stale.remove()
          markers.delete(pin.id)
        }
        continue
      }

      let marker = markers.get(pin.id)
      if (!marker) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'pin-marker'
        el.dataset.pinId = pin.id
        el.addEventListener('click', (ev) => {
          ev.stopPropagation()
          const nav = useNavigationStore.getState()
          const currentPin = pinsRef.current.find((p) => p.id === el.dataset.pinId) ?? pin
          const pinFac = currentPin.faculty_id
            ? FACULTIES.find((f) => f.id === currentPin.faculty_id)
            : undefined
          if (nav.mode === 'picking-endpoint' && nav.pickingSubMode === 'map' && nav.pickingField) {
            nav.setEndpoint(nav.pickingField, endpointFromPin(currentPin, pinFac?.name))
            return
          }
          if (nav.mode === 'planning') {
            // Sin ruta trazada (ej. fuera del campus o mismo punto), tocar un pin fija el
            // origen; con ruta ya trazada, cambia el destino en un toque.
            const targetField = useNavSceneStore.getState().hasActiveRoute ? 'destination' : 'origin'
            nav.setEndpoint(targetField, endpointFromPin(currentPin, pinFac?.name))
            return
          }
          if (nav.mode !== 'idle') return
          useUIStore.getState().selectPin(currentPin.id)
        })
        marker = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([
          pin.lng,
          pin.lat,
        ])
        markers.set(pin.id, marker)
      }

      const el = marker.getElement()
      // Re-add marker if it was detached from the DOM by a map.setStyle() operation
      if (!el.parentNode) {
        marker.addTo(map)
      }

      // El contenido solo se rehace cuando cambia algo que se ve.
      //
      // Este efecto corre con cada `pins` nuevo, y `pins` cambia de identidad en
      // cuanto React Query revalida. Rehacer el innerHTML de 30 marcadores en
      // cada vuelta destruye y recrea el SVG: el icono desaparece un frame y
      // vuelve, que es exactamente el parpadeo que se veía al panear. Mismo
      // criterio que el efecto del reloj de más abajo, que por eso solo toca
      // clases y variables CSS.
      const isRoom = pin.category_id === 'sala' && Boolean(pin.room_code)
      const renderKey = `${pin.category_id ?? ''}|${pin.type}|${pin.floor ?? ''}|${pin.floor_to ?? ''}|${pin.room_code ?? ''}`
      if (el.dataset.render !== renderKey) {
        el.dataset.render = renderKey
        // NUNCA reasignar `el.className`: MapLibre añade `maplibregl-marker` y
        // `maplibregl-marker-anchor-bottom` al construir el Marker, que son las
        // clases que le dan `position: absolute; top: 0; left: 0`. Pisarlas saca
        // los pines al flujo del documento y los deja flotando desanclados.
        el.classList.toggle('pin-marker--room', isRoom)
        if (isRoom && pin.room_code) {
          el.innerHTML = `<span class="w-2 h-2 rounded-full bg-sky-500 shrink-0"></span><span class="text-xs font-bold tabular-nums text-stone-900 dark:text-stone-100 whitespace-nowrap">${shortRoomCode(pin.room_code)}</span>`
        } else {
          // El piso o rango se muestra dentro de la ficha y las listas, no como
          // pastilla encima del icono circular, para mantener el mapa limpio.
          el.innerHTML = markerSvgContent(pin)
        }
      }
      el.style.setProperty('--pin-color', markerColor(pin))
      el.setAttribute('aria-label', pin.title)
      el.title = pin.title
      el.classList.toggle('pin-marker--selected', pin.id === selectedPinId)
      // Infraestructura fija más pequeña que los avisos (docs/decisiones/arquitectura.md, mapa y marcadores): un pin
      // de sala es una cosa que está ahí siempre y uno de comida es una
      // novedad, y que compitan visualmente igual es un error. SOLO el tamaño:
      // atenuarlos está descartado, porque el desvanecido ya significa "por
      // vencer" y un permanente es justo lo que nunca vence. Qué cuenta como
      // fija lo decide el catálogo, no una regla derivada — el porqué está en
      // `isFixedInfraCategory`.
      el.classList.toggle('pin-marker--fixed', !isRoom && isFixedInfraCategory(pin.category_id))
      const lngLatKey = `${pin.lng},${pin.lat}`
      if (el.dataset.lngLat !== lngLatKey) {
        el.dataset.lngLat = lngLatKey
        marker.setLngLat([pin.lng, pin.lat])
      }
    }
  }, [
    pins,
    selectedPinId,
    activeFacultyId,
    activeFloor,
    indoorNavigating,
    navMode,
    interior3dFaculty,
    mapping,
    multiFloorFaculties,
    tracedFaculties,
    lodState,
    showAllPins,
  ])

  // ── Estado temporal del marcador (en vivo / por vencer) ──
  //
  // Aparte del efecto de arriba porque corre con cada tick del reloj: rehacer
  // ahí el innerHTML de 300 marcadores cada 30 s sería tirar el icono a la
  // basura para volver a pintarlo idéntico. Aquí solo se tocan clases y
  // variables CSS, que es lo único que cambia al pasar el tiempo.
  useEffect(() => {
    const markers = markersRef.current

    for (const pin of pins) {
      const el = markers.get(pin.id)?.getElement()
      if (!el) continue

      // Un evento no "se está agotando": pasa, ocurre y termina. Aplicarle el
      // estado de expiración lo hacía parpadear en su última hora, que es
      // justo la señal que ahora se reserva para "está ocurriendo".
      const isEvent = pin.type === 'event'
      const expiry = expiryState(pin.expires_at, pin.is_permanent, now)
      const isLive = isEvent && eventPhase(pin.starts_at, pin.ends_at, now) === 'live'
      const isExpiring = !isEvent && expiry.status === 'fading'

      // El desvanecido va por variables CSS, NO por el.style.opacity.
      //
      // MapLibre es dueño del `opacity` en línea del elemento del marcador:
      // Marker._updateOpacity() lo reescribe a su propio valor (1 por defecto)
      // en cada move/moveend. Escribirlo aquí daba un efecto fantasma —
      // aparecía con el mapa quieto y se borraba al primer paneo—. El CSS lo
      // aplica con filter: opacity(), que MapLibre no toca.
      //
      // Los eventos no se atenúan: uno de mañana debe verse tan sólido como
      // uno de hoy (siguen apareciendo en el mapa desde que se crean).
      el.style.setProperty('--pin-fade', isExpiring ? String(expiry.opacity) : '1')
      // Fracción de vida restante (1 → 0), que gradúa el desaturado.
      el.style.setProperty(
        '--pin-remaining',
        isExpiring && expiry.remainingMs !== null
          ? String(Math.max(0, Math.min(1, expiry.remainingMs / FADE_WINDOW_MS)))
          : '1',
      )
      el.classList.toggle('pin-marker--expiring', isExpiring)
      el.classList.toggle('pin-marker--live', isLive)
    }
  }, [pins, now])

  // ── Centrado automático de Pin (fija la planta del pin antes de volar) ──
  const lastCenteredPinIdRef = useRef<string | null>(null)
  useEffect(() => {
    const centerOnPin = (pinId: string) => {
      const map = mapRef.current
      if (!map) return false
      const pin = pinsRef.current.find((p) => p.id === pinId)
      if (!pin) return false

      const ui = useUIStore.getState()
      // Sin esto, volar desde vista general hacía que `moveend` forzara el piso 1
      // y ocultara un pin ubicado en el piso 2 (p. ej. Casino FIC).
      if (pin.faculty_id && pin.floor !== null) {
        const levels = facultyLevels(mappingRef.current, pin.faculty_id)
        const keepActive =
          ui.activeFacultyId === pin.faculty_id &&
          ui.activeFloor !== null &&
          pinCoversFloor(pin, ui.activeFloor)
        const targetFloor = keepActive
          ? ui.activeFloor
          : (preferredPinFloor(pin) ?? pin.floor)
        if (targetFloor !== null && levels.some((l) => l.level === targetFloor)) {
          ui.setActiveMappingFaculty(pin.faculty_id, targetFloor)
          if (ui.viewMode === '3d') {
            const bId =
              pin.building_id ?? buildingAt(mappingRef.current.buildings, pin.lng, pin.lat)?.id
            if (bId) ui.setFocusedBuilding(bId)
          }
        }
      }
      map.flyTo({
        center: [pin.lng, pin.lat],
        zoom: 18,
        duration: 800,
      })
      return true
    }

    if (!selectedPinId) {
      lastCenteredPinIdRef.current = null
    } else if (lastCenteredPinIdRef.current !== selectedPinId) {
      if (centerOnPin(selectedPinId)) {
        lastCenteredPinIdRef.current = selectedPinId
      }
    }

    const onPinFocus = (e: Event) => {
      const { pinId } = (e as CustomEvent<{ pinId?: string }>).detail ?? {}
      if (!pinId) return
      if (centerOnPin(pinId)) lastCenteredPinIdRef.current = pinId
    }
    window.addEventListener('pin-focus', onPinFocus)
    return () => {
      window.removeEventListener('pin-focus', onPinFocus)
    }
  }, [selectedPinId, pins, styleEpoch])

  // ── Marcador del usuario (punto rojo con cono de dirección estilo Google Maps) ─
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (!userLocation) {
      if (userMarkerRef.current) {
        userMarkerRef.current.remove()
        userMarkerRef.current = null
      }
      return
    }

    if (!userMarkerRef.current) {
      const el = document.createElement('div')
      el.className = 'user-location-dot'
      el.style.cssText = 'position:relative;width:20px;height:20px;'

      // Heading cone — SVG fan (~60°) with radial gradient, Google Maps style
      const coneSvgNS = 'http://www.w3.org/2000/svg'
      const svg = document.createElementNS(coneSvgNS, 'svg')
      svg.setAttribute('width', '60')
      svg.setAttribute('height', '60')
      svg.setAttribute('viewBox', '0 0 60 60')
      svg.classList.add('user-heading-cone')
      Object.assign(svg.style, {
        position: 'absolute',
        left: '50%',
        top: '50%',
        transformOrigin: '50% 100%',
        transform: 'translateX(-50%) translateY(-100%) rotate(0deg)',
        pointerEvents: 'none',
        display: 'none', // hidden until heading is known
        overflow: 'visible',
      })

      // Radial gradient: solid red center → transparent edge
      const defs = document.createElementNS(coneSvgNS, 'defs')
      const grad = document.createElementNS(coneSvgNS, 'radialGradient')
      grad.setAttribute('id', 'user-cone-grad')
      grad.setAttribute('cx', '50%')
      grad.setAttribute('cy', '100%')
      grad.setAttribute('r', '100%')
      const stop1 = document.createElementNS(coneSvgNS, 'stop')
      stop1.setAttribute('offset', '0%')
      stop1.setAttribute('stop-color', 'rgba(212,31,45,0.45)')
      const stop2 = document.createElementNS(coneSvgNS, 'stop')
      stop2.setAttribute('offset', '100%')
      stop2.setAttribute('stop-color', 'rgba(212,31,45,0)')
      grad.appendChild(stop1)
      grad.appendChild(stop2)
      defs.appendChild(grad)
      svg.appendChild(defs)

      // Fan sector path (~60° arc)
      const path = document.createElementNS(coneSvgNS, 'path')
      path.setAttribute('d', 'M30,60 L13,5 A30,30 0 0,1 47,5 Z')
      path.setAttribute('fill', 'url(#user-cone-grad)')
      svg.appendChild(path)
      el.appendChild(svg)

      // Red dot
      const dot = document.createElement('div')
      dot.style.cssText = [
        'position:absolute',
        'inset:0',
        'margin:auto',
        'width:14px',
        'height:14px',
        'background:#D41F2D',
        'border:2.5px solid white',
        'border-radius:50%',
        'box-shadow:0 0 0 3px rgba(212,31,45,0.25),0 2px 8px rgba(0,0,0,0.3)',
        'z-index:2',
      ].join(';')
      el.appendChild(dot)

      // Pulse ring
      const pulse = document.createElement('div')
      pulse.style.cssText = [
        'position:absolute',
        'inset:-4px',
        'border-radius:50%',
        'background:rgba(212,31,45,0.15)',
        'animation:user-pulse 2s ease-out infinite',
        'z-index:1',
      ].join(';')
      el.appendChild(pulse)

      userMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([userLocation.lng, userLocation.lat])
        .addTo(map)
    } else {
      userMarkerRef.current.setLngLat([userLocation.lng, userLocation.lat])
      if (!userMarkerRef.current.getElement().parentNode) {
        userMarkerRef.current.addTo(map)
      }
    }

    // Helper: update cone rotation compensating for map bearing
    const updateConeRotation = () => {
      if (!userMarkerRef.current) return
      const markerEl = userMarkerRef.current.getElement()
      const coneSvg = markerEl.querySelector('.user-heading-cone') as SVGElement | null
      if (!coneSvg) return

      if (userHeading !== null && userHeading !== undefined) {
        coneSvg.style.display = 'block'
        // Subtract map bearing so the cone always points to the real-world direction
        const mapBearing = map.getBearing()
        const visualHeading = (((userHeading - mapBearing) % 360) + 360) % 360
        coneSvg.style.transform = `translateX(-50%) translateY(-100%) rotate(${visualHeading}deg)`
      } else {
        coneSvg.style.display = 'none'
      }
    }

    updateConeRotation()

    // Keep cone orientation correct when the user rotates the map
    map.on('rotate', updateConeRotation)

    return () => {
      map.off('rotate', updateConeRotation)
    }
  }, [userLocation, userHeading, styleEpoch])

  // ── Nombres que quedan detrás de un edificio en 3D ──
  // Se guarda como texto: comparar por valor evita repintar en cada movimiento.
  const [occludedKey, setOccludedKey] = useState('')
  useEffect(() => {
    const map = mapRef.current
    if (!map || styleEpoch === 0) return
    // Con una planta elegida o en 2D los edificios están cortados y no tapan nada.
    if (viewMode !== '3d' || activeFloor !== null) {
      setOccludedKey('')
      return
    }
    // Precalculados fuera de `moveend`: solo cambian con `mapping`, no con cada paneo.
    const casters = mapping.buildings.map((b) => ({
      id: b.id,
      polygon: b.footprint,
      heightM: building3dMassHeight(b, mapping.floors),
    }))
    const outdoor = mapping.areas.filter((a) => a.building_id === null && !isCoreKind(a.kind))
    const labelTargets = [...casters, ...outdoor]

    const update = () => {
      const center = map.getCenter()
      const cosLat = Math.cos((center.lat * Math.PI) / 180)
      const fovRad =
        ((typeof map.getVerticalFieldOfView === 'function'
          ? map.getVerticalFieldOfView()
          : 36.86989764584402) *
          Math.PI) /
        180
      const heightPx = map.getContainer().clientHeight || 800
      const pitchRad = (map.getPitch() * Math.PI) / 180
      const bearingRad = (map.getBearing() * Math.PI) / 180
      const metersPerPx = (40_075_016.68557849 * cosLat) / (512 * 2 ** map.getZoom())
      const distM = ((0.5 * heightPx) / Math.tan(fovRad / 2)) * metersPerPx
      const horizM = distM * Math.sin(pitchRad)
      const camera = {
        lng: center.lng - (horizM * Math.sin(bearingRad)) / (111_320 * cosLat),
        lat: center.lat - (horizM * Math.cos(bearingRad)) / 111_320,
        altitudeM: distM * Math.cos(pitchRad),
      }
      setOccludedKey(occludedLabels(labelTargets, casters, camera).join(' '))
    }
    update()
    map.on('moveend', update)
    return () => {
      map.off('moveend', update)
    }
  }, [mapping, viewMode, activeFloor, styleEpoch])

  // ── Mapeo interior: edificios y áreas de la planta activa ──
  useEffect(() => {
    const map = mapRef.current
    if (!map || styleEpoch === 0 || !canPaint(map)) return
    addMappingLayers(map, isDarkMode)
    raiseFacultyLabels(map)
    const rendered3dIds = new Set(
      viewMode === '3d'
        ? allInteriorBuildingIds(mapping)
        : interior3dFaculty
          ? interiorBuildingIds(mapping, interior3dFaculty)
          : [],
    )
    const occludedSet = new Set(occludedKey ? occludedKey.split(' ') : [])
    updateMappingData(
      map,
      mapping.buildings,
      mapping.floors,
      mapping.areas,
      activeFacultyId,
      activeFloor,
      rendered3dIds,
      focusedBuildingId,
      occludedSet,
    )
    // Regla estructural por cantidad de edificios por facultad (sin IDs fijos):
    // - ≥1 edificio: atenúa tinte y contorno del perímetro al entrar a huellas.
    // - ≥2 edificios: cede la etiqueta de facultad a los edificios desde z=17.
    // - 1 edificio: la facultad conserva su etiqueta (y hereda oclusión 3D de su edificio).
    const buildingsByFaculty = new Map<string, string[]>()
    for (const b of mapping.buildings) {
      const list = buildingsByFaculty.get(b.faculty_id)
      if (list) list.push(b.id)
      else buildingsByFaculty.set(b.faculty_id, [b.id])
    }
    const mappedFacultyIds: string[] = []
    const multiBuildingFacultyIds: string[] = []
    const occludedFacultyIds: string[] = []
    for (const [facId, ids] of buildingsByFaculty) {
      mappedFacultyIds.push(facId)
      if (ids.length >= 2) {
        multiBuildingFacultyIds.push(facId)
      } else if (ids.length === 1 && occludedSet.has(ids[0])) {
        occludedFacultyIds.push(facId)
      }
    }
    setMappedFacultiesStyle(
      map,
      { mappedFacultyIds, multiBuildingFacultyIds, occludedFacultyIds },
      isDarkMode,
    )
  }, [
    mapping,
    activeFacultyId,
    activeFloor,
    focusedBuildingId,
    styleEpoch,
    isDarkMode,
    interior3dFaculty,
    viewMode,
    occludedKey,
  ])

  // ── Árboles, rejas, cubiertas y demás elementos del exterior ──
  // Solo depende de `activeFacultyId` cuando hay una planta distinta a P1 activa
  // (panear entre facultades en «Todo» o P1 no reconstruye geometría exterior),
  // y en 2D omite calcular volúmenes 3D y sombras hasta que el usuario pase a 3D.
  const outdoorFilterFacultyId =
    activeFloor !== null && activeFloor !== GROUND_LEVEL ? activeFacultyId : null
  const showOutdoor3d = viewMode === '3d' && !indoorNavigating
  useEffect(() => {
    const map = mapRef.current
    if (!map || styleEpoch === 0 || !canPaint(map)) return
    addOutdoorLayers(map, showOutdoor3d, isDarkMode)
    updateOutdoorData(map, outdoorElements, outdoorFilterFacultyId, activeFloor, {
      dark: isDarkMode,
      buildings: mapping.buildings,
      floors: mapping.floors,
      include3d: showOutdoor3d,
    })
  }, [
    outdoorElements,
    mapping,
    outdoorFilterFacultyId,
    activeFloor,
    showOutdoor3d,
    styleEpoch,
    isDarkMode,
  ])

  // ── Interior en 3D: exclusión continua de OSM para facultades y edificios mapeados ──
  //
  // A TODOS los zooms en 3D se excluyen tanto las huellas mapeadas como el
  // perímetro de las facultades que ya tienen interior 3D propio: los polígonos
  // conectados de OSM suelen ser más grandes que un edificio suelto y sin esto
  // se solapaban encima de Vergara 432, Núcleo de Astronomía y E441.
  const mapped3dFootprints = useMemo(() => {
    const interiorIds = new Set(allInteriorBuildingIds(mapping))
    return mapping.buildings
      .filter((b) => interiorIds.has(b.id) || building3dMassHeight(b, mapping.floors) > 0)
      .map((b) => b.footprint)
  }, [mapping])

  useEffect(() => {
    const map = mapRef.current
    if (!map || styleEpoch === 0) return
    if (osmContextMode === 'hide') {
      setBaseBuildingsHidden(map, { mode: 'none' })
      return
    }

    if (!interior3dFaculty || osmContextMode === 'show') {
      setBaseBuildingsHidden(map, {
        mode: 'faculty',
        facultyPolygon: null,
        excludedFootprints: mapped3dFootprints,
      })
      return
    }
    setBaseBuildingsHidden(map, {
      mode: 'faculty',
      facultyPolygon: facultyPerimeter(interior3dFaculty),
      excludedFootprints: mapped3dFootprints,
    })
  }, [mapped3dFootprints, faculties, styleEpoch, interior3dFaculty, osmContextMode])

  // ── Entrar y salir de una FACULTAD según el zoom y el centro ──
  //
  // El selector de plantas no se pide: aparece al acercarte a una facultad con
  // interior mapeado y se va al alejarte. Es el comportamiento de Apple y
  // Google Maps, y evita un control que estorbe el 95% del tiempo.
  //
  // El contexto es la facultad, no el edificio. Atado al edificio, cruzar la
  // calle de uno a otro cambiaba de piso solo —del 3 del Vergara al 1 del
  // Ejército sin que nadie lo pidiera— y el resto de la facultad seguía
  // enseñando todos sus pisos a la vez. Con el perímetro, el piso 2 es el piso 2
  // de los cuatro edificios y no cambia hasta que te vas de la facultad.
  //
  // Con histéresis, y no por gusto. Con un único umbral —zoom ≥ 17.5 y centro
  // dentro— un gesto de zoom que se queda rondando ese valor, o un paneo pegado
  // al borde, entraba y salía varias veces por segundo. Cada vuelta cambiaba
  // `activeFloor`, y con ello se borraban y recreaban los marcadores de las
  // otras plantas: el mapa parpadeaba en una zona concreta. Ahora se entra a
  // 17.5 y solo se sale por debajo de 17.2, y hay que estar a más de 5 m del
  // perímetro. Dentro de esa banda el estado no cambia.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const sync = () => {
      const ui = useUIStore.getState()
      // Durante la colocación de un pin no se cambia de contexto solo: el mapa
      // se está moviendo a propósito y cambiar de planta debajo desconcierta.
      // Durante «Cómo llegar» tampoco: la cámara sigue los pasos de la ruta y
      // es `NavigationShell` quien fija facultad y planta.
      const nav = useNavigationStore.getState()
      const pickingOnMap = nav.mode === 'picking-endpoint' && nav.pickingSubMode === 'map'
      const planningNoRoute =
        nav.mode === 'planning' && !useNavSceneStore.getState().hasActiveRoute
      if (
        ui.pickingLocation ||
        ui.movingPinId ||
        ui.indoorNavFacultyId ||
        (nav.mode !== 'idle' && !pickingOnMap && !planningNoRoute)
      ) {
        return
      }

      const inside = ui.activeFacultyId !== null
      const zoom = map.getZoom()
      if (zoom < (inside ? INDOOR_EXIT_ZOOM : INDOOR_MIN_ZOOM)) {
        if (inside) ui.setActiveMappingFaculty(null)
        return
      }

      const centre = map.getCenter()
      const facultyId = facultyIdAt(centre.lat, centre.lng)

      if (!facultyId) {
        if (!inside) return
        // Salir pide margen: el perímetro corre pegado a las fachadas, y ahí un
        // temblor de un metro bastaba para expulsarte.
        const current = facultyPerimeter(ui.activeFacultyId as string)
        const edge = current ? closestPointOnPolygon(current, [centre.lng, centre.lat]) : null
        if (edge && edge.distanceM <= INDOOR_EXIT_MARGIN_M) return
        ui.setActiveMappingFaculty(null)
        return
      }
      if (facultyId === ui.activeFacultyId) return

      // Una facultad sin interior mapeado no tiene plantas que ofrecer.
      const levels = facultyLevels(mapping, facultyId)
      if (levels.length === 0) {
        if (inside) ui.setActiveMappingFaculty(null)
        return
      }
      // Si hay un pin seleccionado en esta facultad con planta propia, entramos
      // directo en esa planta; si no, arrancamos en `null` («Todo») para ver
      // los edificios completos en 3D antes de cortar por piso.
      const selectedPin = ui.selectedPinId
        ? pinsRef.current.find((p) => p.id === ui.selectedPinId)
        : null
      const selectedTargetFloor = selectedPin ? preferredPinFloor(selectedPin) : null
      const preferred =
        selectedPin &&
        selectedPin.faculty_id === facultyId &&
        selectedTargetFloor !== null &&
        levels.some((l) => l.level === selectedTargetFloor)
          ? selectedTargetFloor
          : null
      ui.setActiveMappingFaculty(facultyId, preferred)
    }

    // Solo `moveend`: un gesto de zoom dispara también `zoomend`, y con los dos
    // registrados el mismo cálculo corría por duplicado en cada acercamiento.
    map.on('moveend', sync)
    sync()
    return () => {
      map.off('moveend', sync)
    }
  }, [mapping])

  // ── Clic en el mapa: un solo panel, con prioridad ──
  //
  // área > edificio > perímetro de facultad > deseleccionar. Los pines ganan a
  // todo porque son marcadores del DOM y paran la propagación.
  //
  // La prioridad tiene que resolverse en UN manejador. Con dos —uno atado a la
  // capa del perímetro y otro a las del mapeo— los dos corrían con el mismo
  // toque y se abrían el feed de la facultad y la ficha del edificio a la vez,
  // una encima de la otra.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const onClick = (e: maplibregl.MapMouseEvent) => {
      const ui = useUIStore.getState()
      if (ui.pickingLocation || ui.movingPinId) return
      if (useNavigationStore.getState().mode !== 'idle') return

      let hits: maplibregl.MapGeoJSONFeature[] = []
      let indoorHits: maplibregl.MapGeoJSONFeature[] = []
      try {
        const indoorLayers = (map.getStyle()?.layers ?? [])
          .map((l) => l.id)
          .filter((id) => id.startsWith('indoor-floor-') || id === 'indoor-cores-3d')
        if (indoorLayers.length > 0) {
          indoorHits = map.queryRenderedFeatures(e.point, { layers: indoorLayers })
        }
        const layers = [AREA_FILL_LAYER, BUILDING_FILL_LAYER, PERIMETER_FILL_LAYER].filter((id) =>
          map.getLayer(id),
        )
        if (layers.length > 0) hits = map.queryRenderedFeatures(e.point, { layers })
      } catch {
        // La capa podría no existir mientras carga el estilo.
        return
      }

      // En escena 3D: tocar un área abre su pin social (`pins.area_id`) si existe;
      // tocar un edificio lo enfoca y abre la ficha arrastrable en vista baja (`peek`)
      // mostrando sus publicaciones en la planta activa.
      if (indoorHits.length > 0) {
        const hitWithArea = indoorHits.find((f) => Boolean(f.properties?.areaId))
        const hitAreaId = hitWithArea ? String(hitWithArea.properties?.areaId) : null
        const hitBuilding = indoorHits.find((f) => Boolean(f.properties?.buildingId))
        const hitBuildingId = hitBuilding ? String(hitBuilding.properties?.buildingId) : null

        if (hitBuildingId) {
          const buildingRow = mappingRef.current.buildings.find((b) => b.id === hitBuildingId)
          if (buildingRow && ui.activeFacultyId !== buildingRow.faculty_id) {
            ui.setActiveMappingFaculty(buildingRow.faculty_id, null)
          }
          ui.setFocusedBuilding(hitBuildingId)
        }
        if (hitAreaId) {
          const linkedPin = pinsRef.current.find(
            (p) =>
              p.area_id === hitAreaId &&
              expiryState(p.expires_at, p.is_permanent).status !== 'expired',
          )
          if (linkedPin) {
            ui.selectPin(linkedPin.id)
            return
          }
          const areaRow = mappingRef.current.areas.find((a) => a.id === hitAreaId)
          // Escaleras y ascensores son núcleos de circulación, no áreas para
          // abrir ficha propia: sin pin enlazado dejan pasar el clic al edificio.
          if (areaRow && !isCoreKind(areaRow.kind)) {
            ui.setPlaceFocus({ kind: 'area', id: areaRow.id })
            ui.selectFaculty(areaRow.faculty_id)
            return
          }
        }
        if (hitBuildingId) {
          const buildingRow = mappingRef.current.buildings.find((b) => b.id === hitBuildingId)
          if (buildingRow) {
            ui.setPlaceFocus({ kind: 'building', id: buildingRow.id })
            ui.selectFaculty(buildingRow.faculty_id)
          }
          return
        }
      }

      // Área y edificio: si el área tiene un pin enlazado (`pins.area_id`), abrir
      // directamente ese pin social; si no, la ficha de la facultad con filtro.
      // Los núcleos verticales (`stairs`, `elevator`) sin pin enlazado no abren
      // ficha de área propia: dejan pasar el toque al edificio o a la facultad.
      const rawArea = hits.find((f) => f.layer.id === AREA_FILL_LAYER)
      const building = hits.find((f) => f.layer.id === BUILDING_FILL_LAYER)

      if (rawArea) {
        const areaId = String(rawArea.properties?.id)
        const linkedPin = pinsRef.current.find(
          (p) =>
            p.area_id === areaId &&
            expiryState(p.expires_at, p.is_permanent).status !== 'expired',
        )
        if (linkedPin) {
          ui.selectPin(linkedPin.id)
          return
        }
      }

      const rawAreaRow = rawArea
        ? mappingRef.current.areas.find((a) => a.id === String(rawArea.properties?.id))
        : undefined
      const area = rawArea && (!rawAreaRow || !isCoreKind(rawAreaRow.kind)) ? rawArea : undefined

      let facultyId: string | null = null
      let focus: PlaceFocus | null = null

      if (area) {
        focus = { kind: 'area', id: String(area.properties?.id) }
        facultyId = String(area.properties?.facultyId ?? '') || null
      } else if (building) {
        focus = { kind: 'building', id: String(building.properties?.id) }
        facultyId = String(building.properties?.facultyId ?? '') || null
        if (ui.viewMode === '3d') ui.setFocusedBuilding(focus.id)
      }

      if (!facultyId) {
        const facultyIds = hits
          .filter((f) => f.layer.id === PERIMETER_FILL_LAYER)
          .map((f) => f.properties?.faculty_id as string | undefined)
          .filter((id): id is string => Boolean(id))

        // Desempate por distancia al marcador oficial si hay perímetros solapados.
        let minDistance = Infinity
        for (const id of facultyIds) {
          const faculty = FACULTIES.find((f) => f.id === id)
          if (!faculty) continue
          const d = Math.hypot(faculty.lat - e.lngLat.lat, faculty.lng - e.lngLat.lng)
          if (d < minDistance) {
            minDistance = d
            facultyId = id
          }
        }
        if (facultyId === null && facultyIds.length > 0) facultyId = facultyIds[0]
      }

      if (facultyId) {
        ui.setPlaceFocus(focus)
        ui.selectFaculty(facultyId)
        return
      }

      ui.setFocusedBuilding(null)
      ui.selectPin(null)
    }

    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
    }
  }, [])

  const handleResetOrientation = () => {
    const map = mapRef.current
    if (map) {
      map.easeTo({
        bearing: 0,
        pitch: 0,
        duration: 800,
      })
    }
  }

  const hideNavControls = navMode === 'active'
  const locateTopClass =
    placementMode || navMode === 'picking-endpoint'
      ? 'top-[calc(12px+env(safe-area-inset-top,0px))] sm:top-[calc(20px+env(safe-area-inset-top,0px))]'
      : navMode === 'planning'
        ? 'top-[calc(138px+env(safe-area-inset-top,0px))] sm:top-[calc(20px+env(safe-area-inset-top,0px))]'
        : compact3dHud
          ? 'top-[calc(68px+env(safe-area-inset-top,0px))] sm:top-[calc(76px+env(safe-area-inset-top,0px))]'
          : 'top-[calc(80px+env(safe-area-inset-top,0px))] sm:top-[calc(88px+env(safe-area-inset-top,0px))]'

  const compassTopClass =
    placementMode || navMode === 'picking-endpoint'
      ? 'top-[calc(64px+env(safe-area-inset-top,0px))] sm:top-[calc(72px+env(safe-area-inset-top,0px))]'
      : navMode === 'planning'
        ? 'top-[calc(190px+env(safe-area-inset-top,0px))] sm:top-[calc(72px+env(safe-area-inset-top,0px))]'
        : compact3dHud
          ? 'top-[calc(120px+env(safe-area-inset-top,0px))] sm:top-[calc(128px+env(safe-area-inset-top,0px))]'
          : 'top-[calc(132px+env(safe-area-inset-top,0px))] sm:top-[calc(140px+env(safe-area-inset-top,0px))]'

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full isolate"
        aria-label={i18n.t('map.aria', 'Mapa del campus')}
      />

      {/* Location & Compass buttons (ocultos en `active`, donde `ActiveMapControls` toma el riel derecho) */}
      {!hideNavControls && (
        <>
          <button
            type="button"
            onClick={async () => {
              if (onRequestLocation) {
                try {
                  const loc = await onRequestLocation()
                  if (loc) {
                    if (!devUnlockMap && isLocationOutOfBounds(loc.lat, loc.lng)) {
                      useUIStore
                        .getState()
                        .showToast(
                          i18n.t('map.locationOutOfBounds', 'Estás fuera del área del mapa'),
                        )
                    } else {
                      mapRef.current?.flyTo({ center: [loc.lng, loc.lat], zoom: 18, duration: 1000 })
                    }
                  }
                } catch (err) {
                  const error = err as Error
                  if (error.message === 'PERMISSION_DENIED') {
                    useUIStore
                      .getState()
                      .showToast(
                        i18n.t(
                          'map.locationDeniedCenter',
                          'Debes activar la ubicación en tu navegador para centrar el mapa.',
                        ),
                      )
                  } else {
                    useUIStore
                      .getState()
                      .showToast(i18n.t('map.locationFailed', 'No se pudo obtener tu ubicación.'))
                  }
                }
              }
            }}
            aria-label={i18n.t('map.centerOnMe', 'Centrar en mi ubicación')}
            aria-pressed={Boolean(isTrackingLocation)}
            title={i18n.t('map.centerOnMe', 'Centrar en mi ubicación')}
            // Igual que la cabecera (.pt-safe-hud), baja con el área segura superior.
            // En modo colocación sube a la esquina porque la barra superior se oculta.
            className={`absolute right-3 sm:right-5 z-30 w-11 h-11 rounded-2xl glass-hud premium-shadow flex items-center justify-center ui-press pointer-events-auto cursor-pointer transition-[top,box-shadow,color] duration-200 ${locateTopClass} ${isTrackingLocation ? 'ring-1 ring-brand/30 text-brand' : 'text-stone-700 dark:text-stone-200'}`}
          >
            {isTrackingLocation ? (
              <LocateFixed size={19} strokeWidth={2.2} aria-hidden />
            ) : (
              <Locate size={19} strokeWidth={2} aria-hidden />
            )}
          </button>

          {/* Compass button (centrado bajo el botón de ubicación de 44 px) */}
          <button
            type="button"
            onClick={handleResetOrientation}
            aria-label={i18n.t('map.resetNorth', 'Restaurar orientación al Norte')}
            aria-hidden={isDefaultOrientation || undefined}
            tabIndex={isDefaultOrientation ? -1 : undefined}
            className={`absolute right-[14px] sm:right-[22px] z-30 w-10 h-10 rounded-full glass-hud premium-shadow flex items-center justify-center transition-[top,opacity,transform] duration-200 pointer-events-auto cursor-pointer hover:scale-105 active:scale-95 ${compassTopClass} ${isDefaultOrientation ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
          >
            <svg
              ref={compassNeedleRef}
              viewBox="0 0 24 24"
              width="24"
              height="24"
              style={{
                transform: 'rotate(0deg)',
                transition: 'transform 100ms ease-out',
              }}
              className="w-6.5 h-6.5 select-none pointer-events-none"
            >
              {/* North needle (Red) */}
              <path d="M12 3L16 12H8L12 3Z" fill="#C22B38" />
              {/* South needle (Grey/Light Grey) */}
              <path d="M12 21L8 12H16L12 21Z" fill="#A3A3A3" className="dark:fill-neutral-400" />
            </svg>
          </button>
        </>
      )}
    </div>
  )
}
