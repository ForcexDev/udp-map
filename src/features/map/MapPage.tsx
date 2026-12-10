import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/shared/lib/i18n'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  X,
  Menu,
  MapPin,
  Search,
  Loader2,
  ChevronDown,
  Bell,
  Building2,
  DoorOpen,
} from 'lucide-react'
import { useUIStore } from '@/shared/stores/uiStore'
import { useSidebarStore } from '@/shared/stores/sidebarStore'
import { useUnreadCount } from '@/features/notifications/useNotifications'
import { usePins } from '@/features/pins/usePins'
import { searchRooms } from '@/shared/utils/roomSearch'
import { roomSubtitle } from '@/features/map/roomSubtitle'
import { PinDetail } from '@/features/pins/PinDetail'
import { CreatePinModal } from '@/features/pins/CreatePinModal'
import { TutorialModal } from './TutorialModal'
import { TutorialOfferSheet } from './tutorial/TutorialOfferSheet'
import { updatePinLocation } from '@/features/pins/api'
import { useAuthStore } from '@/features/auth/authStore'
import type { Faculty, Pin } from '@/shared/types/database'
import { CAMPUSES } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { type LatLng } from '@/shared/utils/geo'
import { MapView, getMapCenter } from './MapView'
import { FacultyDetail } from './FacultyDetail'
import { FiltersPanel } from './FiltersPanel'
import { ContextLens } from './ContextLens'
import { WayfinderSheet } from './WayfinderSheet'
import { getWalkingRoute, type WalkingRoute } from './routing'
import { isLocationOutOfBounds } from './campusBoundary'
import { isPinLocationOccupied } from '@/shared/utils/pinLocation'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'
import { floorRejectionKey } from '@/shared/utils/floorValidation'
import type { Polygon } from 'geojson'
import { polygonCentroid } from '@/shared/utils/geometry'
import { AREA_STYLES } from '@/features/mapping/areaStyles'
import { useMapping } from '@/features/mapping/useMapping'
import { IndoorRouteSheet, type StreetRoute } from '@/features/wayfinding/IndoorRouteSheet'
import { IndoorScene } from '@/features/wayfinding/IndoorScene'
import { resolveTarget } from '@/features/wayfinding/resolveTarget'
import { useNavGraph } from '@/features/wayfinding/useNavGraph'
import { useLingeringValue } from '@/shared/lib/useLingeringValue'

function SearchRow({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ui-press flex w-full cursor-pointer items-center gap-3 rounded-xl p-2.5 text-left transition-all hover:bg-[#FAF8F5]/80 dark:hover:bg-white/[0.05]"
    >
      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-600 dark:bg-white/[0.08] dark:text-stone-300">
        {icon}
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-xs font-bold leading-snug text-stone-900 dark:text-stone-100">
          {title}
        </span>
        <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
          {subtitle}
        </span>
      </div>
    </button>
  )
}

function useUserLocation() {
  const [loc, setLoc] = useState<LatLng | null>(null)
  const [heading, setHeading] = useState<number | null>(null)
  const [isTracking, setIsTracking] = useState(false)
  const watchIdRef = useRef<number | null>(null)
  // Store the first-resolve callback so requestLocation doesn't recreate on every GPS update
  const resolveRef = useRef<((v: LatLng | null) => void) | null>(null)
  const locRef = useRef<LatLng | null>(null)
  const compassHandlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null)

  const startCompass = useCallback(async () => {
    if (compassHandlerRef.current) return // Ya está corriendo

    // 1. Manejo de permisos obligatorio para iOS 13+
    interface DeviceOrientationiOS {
      requestPermission?: () => Promise<'granted' | 'denied'>
    }
    const DeviceOrientationAny = window.DeviceOrientationEvent as unknown as DeviceOrientationiOS
    if (
      typeof DeviceOrientationAny !== 'undefined' &&
      typeof DeviceOrientationAny.requestPermission === 'function'
    ) {
      try {
        const permission = await DeviceOrientationAny.requestPermission()
        if (permission !== 'granted') return
      } catch (err) {
        console.error('Error pidiendo permiso de giroscopio', err)
        return
      }
    }

    let lastUpdate = 0
    let hasAbsoluteData = false
    let hasReceivedData = false
    const THROTTLE_MS = 100

    interface ExtendedDeviceOrientationEvent extends DeviceOrientationEvent {
      webkitCompassHeading?: number
    }

    const handler = (e: DeviceOrientationEvent) => {
      const extEv = e as ExtendedDeviceOrientationEvent
      // Determinar si el evento trae info absoluta real (Norte)
      const isAbsolute =
        e.type === 'deviceorientationabsolute' ||
        e.absolute === true ||
        extEv.webkitCompassHeading !== undefined

      if (isAbsolute) {
        hasAbsoluteData = true
      } else if (hasAbsoluteData) {
        // ANTI-GLITCH: Ignoramos eventos relativos si ya tenemos fuente absoluta confiable
        return
      }

      hasReceivedData = true
      const now = Date.now()
      if (now - lastUpdate < THROTTLE_MS) return
      lastUpdate = now

      const h = extEv.webkitCompassHeading ?? (e.alpha !== null ? (360 - e.alpha) % 360 : null)
      setHeading(h)
    }

    compassHandlerRef.current = handler
    const hasAbsolute = 'ondeviceorientationabsolute' in window
    const primaryEvent = hasAbsolute ? 'deviceorientationabsolute' : 'deviceorientation'

    window.addEventListener(primaryEvent, handler as EventListener, true)
    if (hasAbsolute) {
      window.addEventListener('deviceorientation', handler, true)
    }

    // ANTI-BRAVE: Health check para detectar bloqueo de hardware
    setTimeout(() => {
      if (!hasReceivedData) {
        useUIStore
          .getState()
          .showToast(
            i18n.t(
              'map.compassBlocked',
              'Brújula bloqueada. Permite acceso a “Sensores de movimiento” en tu navegador (ej. Escudos Brave).',
            ),
          )
      }
    }, 1500)
  }, [])

  const requestLocation = useCallback((): Promise<LatLng | null> => {
    // Iniciar giroscopio (gatillado por la acción del usuario)
    void startCompass()

    // Already tracking and have a location — return immediately without a new watch
    if (watchIdRef.current !== null && locRef.current) {
      return Promise.resolve(locRef.current)
    }
    // Already watching but first fix not yet received
    if (watchIdRef.current !== null) {
      return new Promise((resolve) => {
        resolveRef.current = resolve
      })
    }

    return new Promise<LatLng | null>((resolve, reject) => {
      resolveRef.current = resolve
      const watchId = navigator.geolocation?.watchPosition(
        (pos) => {
          const newLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude }
          locRef.current = newLoc
          setLoc(newLoc)
          setIsTracking(true)
          // Resolve the first call only
          if (resolveRef.current) {
            resolveRef.current(newLoc)
            resolveRef.current = null
          }
        },
        (err) => {
          locRef.current = null
          setLoc(null)
          setIsTracking(false)
          resolveRef.current = null
          if (err.code === err.PERMISSION_DENIED) {
            reject(new Error('PERMISSION_DENIED'))
          } else {
            reject(new Error('LOCATION_ERROR'))
          }
        },
        { enableHighAccuracy: true, timeout: 8000 },
      )

      if (watchId !== undefined) {
        watchIdRef.current = watchId
      } else {
        reject(new Error('NO_GEOLOCATION'))
      }
    })
    // Stable reference — no deps that change on every GPS update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Clean up both GPS and Compass on unmount
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation?.clearWatch(watchIdRef.current)
      }
      if (compassHandlerRef.current) {
        const handler = compassHandlerRef.current
        const hasAbsolute = 'ondeviceorientationabsolute' in window
        const primaryEvent = hasAbsolute ? 'deviceorientationabsolute' : 'deviceorientation'
        window.removeEventListener(primaryEvent, handler as EventListener, true)
        if (hasAbsolute) {
          window.removeEventListener('deviceorientation', handler, true)
        }
      }
    }
  }, [])

  return { loc, heading, isTracking, requestLocation }
}

export function MapPage() {
  const { t, i18n } = useTranslation()
  const { pins, favoriteIds } = usePins()
  const { mapping } = useMapping()
  const role = useAuthStore((s) => s.role)
  const pickingLocation = useUIStore((s) => s.pickingLocation)
  const cancelPickingLocation = useUIStore((s) => s.cancelPickingLocation)
  const movingPinId = useUIStore((s) => s.movingPinId)
  const cancelMovingPin = useUIStore((s) => s.cancelMovingPin)
  const selectedPinId = useUIStore((s) => s.selectedPinId)
  const selectPin = useUIStore((s) => s.selectPin)
  const routeTargetPinId = useUIStore((s) => s.routeTargetPinId)
  const accessibleRoute = useUIStore((s) => s.accessibleRoute)
  const tutorialOpen = useUIStore((s) => s.tutorialOpen)
  const needsProfileSetup = useAuthStore((s) => !!s.user && s.user.faculty_id === null)

  const campusId = useUIStore((s) => s.campusId)
  const setCampusId = useUIStore((s) => s.setCampusId)
  const showToast = useUIStore((s) => s.showToast)
  const selectedFacultyId = useUIStore((s) => s.selectedFacultyId)
  const viewMode = useUIStore((s) => s.viewMode)
  const setViewMode = useUIStore((s) => s.setViewMode)
  const openSidebar = useSidebarStore((s) => s.open)
  const sidebarOpen = useSidebarStore((s) => s.isOpen)
  const openNotifications = useSidebarStore((s) => s.openNotifications)
  const unreadNotificationsCount = useUnreadCount()
  const queryClient = useQueryClient()

  const handleSelectCampus = (id: string) => {
    setCampusId(id)
    const campus = CAMPUSES.find((c) => c.id === id)
    if (campus) {
      window.dispatchEvent(
        new CustomEvent('faculty-flyto', { detail: { lat: campus.lat, lng: campus.lng } }),
      )
    }
  }

  const { loc: userLocation, heading: userHeading, isTracking, requestLocation } = useUserLocation()
  const [route, setRoute] = useState<WalkingRoute | null>(null)
  const [routeOrigin, setRouteOrigin] = useState('gps')
  const [locationAttempt, setLocationAttempt] = useState(0)
  // Ref to the initial origin used when the route was first calculated.
  // We do NOT recalculate on GPS updates (industry standard: route is shown
  // once and the user follows it; recalc only on explicit user action).
  const routeOriginRef = useRef<LatLng | null>(null)

  // Faculty search state
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [campusDropdownOpen, setCampusDropdownOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)

  const selectedPin = pins.find((p) => p.id === selectedPinId) ?? null
  // La ficha sigue montada lo que dura su animación de salida (0,4 s en la hoja).
  const shownPin = useLingeringValue(selectedPin, 400)
  const routeTarget = pins.find((p) => p.id === routeTargetPinId) ?? null

  // Con grafo interior, "cómo llegar" es giro a giro hasta la puerta; sin él,
  // la guía de tres pasos de siempre. Nunca las dos a la vez.
  const { model: navModel, isLoading: navLoading } = useNavGraph(routeTarget?.faculty_id ?? null)
  const indoorTargetId = useMemo(
    () => (routeTarget && navModel ? resolveTarget(routeTarget, navModel) : null),
    [routeTarget, navModel],
  )
  const handleStreetRoute = useCallback((street: StreetRoute | null) => {
    // Sale de `getWalkingRoute`, que es quien se le inyecta a la hoja.
    setRoute(street as WalkingRoute | null)
  }, [])

  // Filter faculties for search dropdown
  const faculties = useFaculties()
  const filteredFaculties = useMemo(() => {
    const normalize = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
    const q = normalize(searchQuery.trim())
    const all = faculties
    if (!q) return all

    return all.filter((f) => {
      const name = i18n.language === 'en' ? f.name_en : f.name
      const campus = CAMPUSES.find((c) => c.id === f.campus_id)
      const campusName = campus ? campus.name : ''

      return normalize(name).includes(q) || normalize(campusName).includes(q)
    })
  }, [faculties, searchQuery, i18n.language])

  /**
   * Edificios y \u00e1reas que coinciden con la b\u00fasqueda.
   *
   * Los alias importan tanto como el nombre oficial: nadie busca "Edificio de
   * Astronom\u00eda", buscan "KAEA". Se limita a ocho para que el desplegable no
   * tape el mapa entero.
   */
  const searchResults = useMemo(() => {
    const normalize = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
    const q = normalize(searchQuery.trim())
    if (q.length < 2) return { buildings: [], areas: [], rooms: [] }

    const buildings = mapping.buildings
      .filter((b) =>
        [b.name, b.short_name ?? '', ...b.aliases].some((label) => normalize(label).includes(q)),
      )
      .slice(0, 5)

    const areas = mapping.areas
      .filter((a) => normalize(a.name).includes(q) || normalize(a.custom_kind ?? '').includes(q))
      .slice(0, 8)

    // Las salas son pines con `room_code`, y hasta ahora no se buscaban:
    // escribir "E441.1.S106" —el código que la propia aplicación genera y
    // enseña— devolvía "Sin resultados". La regla de coincidencia y su orden
    // están en `roomSearch.ts`.
    const rooms = searchRooms(pins, searchQuery)

    return { buildings, areas, rooms }
  }, [searchQuery, mapping, pins])

  // Close search dropdown when clicking outside
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Reset scroll on visualViewport resize (e.g. Android soft keyboard show/hide)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const handleViewportResize = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0)
      }
    }
    vv.addEventListener('resize', handleViewportResize)
    vv.addEventListener('scroll', handleViewportResize)
    return () => {
      vv.removeEventListener('resize', handleViewportResize)
      vv.removeEventListener('scroll', handleViewportResize)
    }
  }, [])

  // Deep link handler para ?pin= y ?faculty=
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const pinParam = params.get('pin')
    const facultyParam = params.get('faculty')
    let matched = false

    if (pinParam && pins.length > 0) {
      const exists = pins.find((p) => p.id === pinParam)
      if (exists && selectedPinId !== pinParam) {
        selectPin(pinParam)
        matched = true
      }
    } else if (facultyParam) {
      const exists = faculties.find((f) => f.id === facultyParam)
      if (exists) {
        useUIStore.getState().selectFaculty(facultyParam)
        matched = true
      }
    }

    if (matched) {
      // Limpiamos la URL para evitar re-selecciones si el usuario lo cierra manualmente
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [faculties, pins, selectedPinId, selectPin])

  /**
   * Vuela al centro de un edificio o un área encontrada en la búsqueda.
   *
   * Se entra con zoom 19: por debajo del umbral indoor el mapa no reconocería
   * que está dentro del edificio y el resultado sería aterrizar encima sin ver
   * nada. Si el área tiene planta, se activa esa.
   */
  const handleSelectMapped = (polygon: Polygon, facultyId: string, floor?: number | null) => {
    const [lng, lat] = polygonCentroid(polygon)
    setCampusId(faculties.find((f) => f.id === facultyId)?.campus_id ?? campusId)
    if (floor !== undefined && floor !== null) {
      useUIStore.getState().setActiveMappingFaculty(facultyId, floor)
    }
    window.dispatchEvent(new CustomEvent('faculty-flyto', { detail: { lat, lng, zoom: 19 } }))
    setSearchQuery('')
    setSearchOpen(false)
  }

  /** Abrir una sala es abrir su pin: vuela hasta ella y despliega su ficha. */
  const handleSelectRoom = (pin: Pin) => {
    const faculty = pin.faculty_id ? faculties.find((f) => f.id === pin.faculty_id) : null
    if (faculty) setCampusId(faculty.campus_id)
    // La planta importa: sin fijarla, el marcador de una sala del piso 2 no se
    // dibuja mientras se está mirando el 1 (ver floorVisibility).
    if (faculty && pin.floor !== null) {
      useUIStore.getState().setActiveMappingFaculty(faculty.id, pin.floor)
    }
    window.dispatchEvent(
      new CustomEvent('faculty-flyto', { detail: { lat: pin.lat, lng: pin.lng, zoom: 20 } }),
    )
    selectPin(pin.id)
    setSearchQuery('')
    setSearchOpen(false)
  }

  // Las filas del mapeo se arman UNA vez y se usan en las dos ramas del
  // desplegable. Estaban duplicadas literal, y meter las salas habría dejado
  // tres copias que mantener a la par.
  const hasMappedResults =
    searchResults.buildings.length > 0 ||
    searchResults.areas.length > 0 ||
    searchResults.rooms.length > 0

  const mappedRows = (
    <>
      {searchResults.buildings.map((b) => (
        <SearchRow
          key={b.id}
          icon={
            <Building2 size={14} className="text-stone-500 dark:text-stone-400" strokeWidth={2.2} />
          }
          title={b.name}
          subtitle={b.aliases[0] ?? 'Edificio'}
          onClick={() => handleSelectMapped(b.footprint, b.faculty_id)}
        />
      ))}
      {searchResults.rooms.map((pin) => (
        <SearchRow
          key={pin.id}
          icon={
            <DoorOpen size={14} className="text-stone-500 dark:text-stone-400" strokeWidth={2.2} />
          }
          title={pin.title}
          subtitle={roomSubtitle(pin, faculties, i18n.language)}
          onClick={() => handleSelectRoom(pin)}
        />
      ))}
      {searchResults.areas.map((a) => (
        <SearchRow
          key={a.id}
          icon={
            <MapPin size={14} className="text-stone-500 dark:text-stone-400" strokeWidth={2.2} />
          }
          title={a.name}
          subtitle={a.custom_kind ?? AREA_STYLES[a.kind].label}
          onClick={() => handleSelectMapped(a.polygon, a.faculty_id, a.floor)}
        />
      ))}
    </>
  )

  const handleSelectFaculty = (faculty: Faculty) => {
    setCampusId(faculty.campus_id)
    // Abre la ficha de la facultad con sus posts, igual que al tocar el
    // perímetro en el mapa. Sin esto, el buscador solo hacía flyTo y la
    // persona tenía que volver a tocar el mapa para ver el contenido.
    useUIStore.getState().selectFaculty(faculty.id)
    window.dispatchEvent(
      new CustomEvent('faculty-flyto', { detail: { lat: faculty.lat, lng: faculty.lng } }),
    )
    setSearchQuery('')
    setSearchOpen(false)
  }

  // ── Calcular ruta (una sola vez al activar / cambiar modo accesible) ─────
  // Industry standard: calcular ruta al inicio, no recalcular en cada update
  // de GPS. El usuario sigue la ruta visualmente; recalculamos sólo si el
  // destino cambia o el usuario pulsa explícitamente el botón de recalcular.
  useEffect(() => {
    let cancelled = false

    if (!routeTarget) {
      setRoute(null)
      setRouteOrigin('gps')
      routeOriginRef.current = null
      return
    }

    // Mientras no se sepa si hay grafo, no se pide nada: pedir ubicación y
    // ruta de calle para luego descartarlas gastaría cupo de ORS. Con grafo,
    // la hoja interior elige origen y entrada y pide la calle ella misma.
    if (navLoading || indoorTargetId) return

    const calculate = async () => {
      setRoute(null)
      let currentLoc: LatLng | null = null
      if (routeOrigin === 'gps') {
        try {
          currentLoc = await requestLocation()
        } catch {
          if (!cancelled) showToast(t('map.locationFailed', 'No se pudo obtener tu ubicación.'))
          return
        }
        if (!currentLoc) return
      } else {
        const faculty = faculties.find((f) => f.id === routeOrigin)
        if (!faculty) return
        currentLoc = { lat: faculty.lat, lng: faculty.lng }
      }

      if (cancelled) return

      const campus = CAMPUSES.find((c) => c.id === campusId) ?? CAMPUSES[0]
      let origin = { lat: campus.lat, lng: campus.lng }

      if (currentLoc) {
        const adminMapUnlocked = role === 'admin' && useUIStore.getState().devUnlockMap
        if (!adminMapUnlocked && isLocationOutOfBounds(currentLoc.lat, currentLoc.lng)) {
          showToast(
            t('map.outOfBounds', 'Estás demasiado lejos del campus para trazar una ruta a pie.'),
          )
          return
        }
        origin = currentLoc
      }

      routeOriginRef.current = origin

      try {
        const r = await getWalkingRoute(
          origin,
          { lat: routeTarget.lat, lng: routeTarget.lng },
          accessibleRoute,
        )
        if (!cancelled) setRoute(r)
      } catch {
        if (!cancelled) {
          setRoute(null)
          showToast(t('pin.routeError'))
        }
      }
    }

    calculate()

    return () => {
      cancelled = true
    }
    // IMPORTANT: Only recalculate when the TARGET or accessible mode changes.
    // Do NOT include userLocation/requestLocation here — that would re-fire on
    // every GPS update and burn the ORS quota (the original bug).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeTarget?.id, accessibleRoute, navLoading, indoorTargetId, routeOrigin, locationAttempt])

  const movePin = useMutation({
    mutationFn: ({ lat, lng }: { lat: number; lng: number }) => {
      if (!movingPinId) throw new Error('No pin to move')
      return updatePinLocation(movingPinId, lat, lng)
    },
    onSuccess: () => {
      showToast(t('pin.moved', 'Pin reubicado correctamente'))
      cancelMovingPin()
    },
    onError: (error) => {
      // dbErrorMessage y no `error instanceof Error`: los errores de Supabase
      // son objetos planos, y el String() de uno da "[object Object]", con lo
      // que ninguna de estas comparaciones acertaba nunca contra la base real.
      const message = dbErrorMessage(error)
      if (message.includes('PIN_LOCATION_OCCUPIED')) {
        showToast(t('pin.locationOccupied'))
        return
      }
      // Mover un pin recalcula su edificio, y el nuevo puede no tener la planta
      // que el pin ya traía. Lo rechaza trg_validate_pin_floor.
      const floorKey = floorRejectionKey(message)
      if (floorKey) {
        showToast(t(floorKey))
        return
      }
      // El resto de los rechazos del servidor traen su propia explicación
      // cuando fueron escritos para una persona (P0001) — el de
      // trg_authorize_pin_move, por ejemplo. Enseñarla es mejor que un
      // "algo salió mal" que no dice qué falta.
      showToast(isUserFacingDbError(error) ? message : t('common.error'))
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['pins'] }),
  })

  const confirmPlacement = () => {
    const center = getMapCenter()
    if (!center) return

    // Al mover, se compara contra la planta que el pin ya tiene; al crear,
    // contra la planta que se está mirando en el mapa.
    const floor = movingPinId
      ? (pins.find((p) => p.id === movingPinId)?.floor ?? null)
      : useUIStore.getState().activeFloor

    if (isPinLocationOccupied(pins, center.lat, center.lng, floor, movingPinId)) {
      showToast(t('pin.locationOccupied'))
      return
    }

    if (movingPinId) {
      movePin.mutate(center)
      return
    }

    useUIStore.getState().setDraftLocation(center)
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapView
        pins={pins}
        route={route}
        userLocation={userLocation}
        userHeading={userHeading}
        isTrackingLocation={isTracking}
        onRequestLocation={requestLocation}
      />

      {/* ── TOP HUD ─────────────────────────────────────── */}
      {!pickingLocation && !movingPinId && !indoorTargetId && (
        <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none px-3 pb-3 pt-safe-hud sm:px-5 sm:pb-5 flex flex-col gap-2.5">
          {/* Top Bar: Search (Left) + Bell & Sidebar (Right) */}
          <div className="flex items-start justify-between gap-2.5 w-full pointer-events-auto">
            {/* Search Input on Left */}
            <div className="flex-1 max-w-xs sm:max-w-md relative z-40" ref={searchRef}>
              <div className="glass-hud h-11 rounded-2xl premium-shadow flex items-center gap-3 px-4 w-full focus-within:ring-2 focus-within:ring-[#C22B38]/40">
                <Search
                  size={18}
                  aria-hidden
                  className="text-stone-400 dark:text-stone-500 flex-shrink-0"
                  strokeWidth={2}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value)
                    setSearchOpen(true)
                  }}
                  onFocus={() => {
                    setSearchOpen(true)
                    selectPin(null)
                  }}
                  onBlur={() => {
                    window.scrollTo(0, 0)
                  }}
                  placeholder={t('map.searchFaculty', 'Buscar facultad...')}
                  aria-label={t('map.searchFaculty', 'Buscar facultad...')}
                  aria-expanded={searchOpen}
                  className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 outline-none truncate"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('')
                      setSearchOpen(false)
                    }}
                    aria-label={t('map.clearSearch', 'Borrar búsqueda')}
                    className="ui-press -mr-2 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-xl text-stone-500 hover:text-stone-700 dark:text-stone-500 dark:hover:text-stone-300 transition-colors cursor-pointer"
                  >
                    <X size={16} aria-hidden />
                  </button>
                )}
              </div>

              {/* Search Dropdown */}
              {searchOpen && (
                <div className="absolute top-14 left-0 right-0 glass-hud rounded-2xl premium-shadow animate-scale-in overflow-hidden border border-[#E5DEC9] dark:border-white/10">
                  {filteredFaculties.length > 0 ? (
                    <div className="max-h-72 overflow-y-auto p-2 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-stone-300 dark:[&::-webkit-scrollbar-thumb]:bg-stone-600 [&::-webkit-scrollbar-thumb]:rounded-full">
                      {filteredFaculties.map((f) => {
                        const campus = CAMPUSES.find((c) => c.id === f.campus_id)
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => handleSelectFaculty(f)}
                            className="ui-press w-full flex items-center gap-3 p-2.5 rounded-xl text-left transition-all hover:bg-[#FAF8F5]/80 dark:hover:bg-white/[0.05] cursor-pointer"
                          >
                            <div className="w-8 h-8 rounded-xl bg-[#C22B38]/10 flex items-center justify-center flex-shrink-0">
                              <MapPin
                                size={14}
                                aria-hidden
                                className="text-[#C22B38]"
                                strokeWidth={2.5}
                              />
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span className="text-xs font-bold text-stone-900 dark:text-stone-100 leading-snug">
                                {i18n.language === 'en' ? f.name_en : f.name}
                              </span>
                              <span className="text-[11px] text-stone-500 dark:text-stone-400 font-medium">
                                {campus?.name ?? ''}
                              </span>
                            </div>
                          </button>
                        )
                      })}

                      {/* Edificios, áreas y salas del mapeo interior. Van debajo
                          de las facultades porque son más específicos: quien
                          escribe "ingeniería" quiere la facultad, no una sala. */}
                      {hasMappedResults && (
                        <div className="mt-1 border-t border-[#E5DEC9] pt-1 dark:border-white/10">
                          {mappedRows}
                        </div>
                      )}
                    </div>
                  ) : hasMappedResults ? (
                    <div className="max-h-72 overflow-y-auto p-2">{mappedRows}</div>
                  ) : (
                    <p
                      role="status"
                      className="text-sm text-stone-500 dark:text-stone-500 text-center py-6"
                    >
                      {t('map.noResults', 'Sin resultados')}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Top Right Actions: Bell + Menu (aligned with Sidebar right edge!) */}
            <div className="flex items-center gap-2.5 flex-shrink-0 z-40">
              {/* Notification Bell Button */}
              <button
                type="button"
                onClick={openNotifications}
                className="relative w-11 h-11 rounded-2xl glass-hud premium-shadow flex items-center justify-center ui-press flex-shrink-0 cursor-pointer"
                aria-label={t('sidebar.notifications', 'Notificaciones')}
              >
                <Bell
                  size={18}
                  aria-hidden
                  className="text-stone-700 dark:text-stone-300"
                  strokeWidth={2.2}
                />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] rounded-full bg-[#C22B38] border-2 border-white dark:border-stone-900 text-white text-[9px] font-bold leading-none flex items-center justify-center px-1 shadow-xs">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>

              {/* Sidebar Button */}
              <button
                type="button"
                onClick={openSidebar}
                className="w-11 h-11 rounded-2xl glass-hud premium-shadow flex items-center justify-center ui-press flex-shrink-0 cursor-pointer"
                aria-label={t('sidebar.open', 'Abrir menú')}
                aria-expanded={sidebarOpen}
              >
                <Menu
                  size={18}
                  aria-hidden
                  className="text-stone-700 dark:text-stone-300"
                  strokeWidth={2.5}
                />
              </button>
            </div>
          </div>

          <div className="pointer-events-auto self-start">
            <FiltersPanel />
          </div>
          <div className="pointer-events-auto w-full max-w-lg">
            <ContextLens />
          </div>
        </div>
      )}

      {/* ── PLACEMENT MODE ──────────────────────────────── */}
      {(pickingLocation || movingPinId) && (
        <>
          {/* Center crosshair (user drags map under it) */}
          <div className="absolute inset-0 z-[500] pointer-events-none flex items-center justify-center">
            <div className="relative flex flex-col items-center -mt-10">
              <div className="reticle-float flex flex-col items-center">
                <div
                  className="bg-[#C22B38] border-[2.5px] border-white flex items-center justify-center shadow-[0_8px_32px_rgba(194,43,56,0.4)]"
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '50% 50% 50% 0',
                    transform: 'rotate(-45deg)', // Rotate so the point faces exactly DOWN
                  }}
                >
                  <div
                    className="w-3.5 h-3.5 bg-white rounded-full"
                    style={{ transform: 'rotate(45deg)' }}
                  />
                </div>
              </div>
              <div className="relative w-8 h-2 -mt-0.5">
                <div className="absolute inset-0 bg-[#C22B38] rounded-full opacity-20 blur-[3px]" />
                <div className="absolute inset-[-4px] bg-[#C22B38] rounded-full reticle-pulse-ring" />
              </div>
            </div>
          </div>

          {/* Placement bottom sheet */}
          <div className="absolute bottom-4 left-3 right-3 z-30 animate-fade-up sm:left-auto sm:right-4 sm:w-96">
            <div className="glass-hud p-5 rounded-[28px] premium-shadow border border-[#E5DEC9] dark:border-white/10 flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 ${movingPinId ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'bg-[#C22B38]/10 text-[#C22B38]'} rounded-xl flex items-center justify-center flex-shrink-0`}
                >
                  <MapPin size={20} strokeWidth={2.2} />
                </div>
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-stone-900 dark:text-stone-100 tracking-tight">
                    {movingPinId ? t('pin.relocateTitle', 'Reubicar pin') : t('pin.pickLocation')}
                  </span>
                  <span className="text-xs text-stone-500 dark:text-stone-400 font-medium mt-0.5">
                    {movingPinId
                      ? t('pin.relocateHint', 'Mueve el mapa para reubicar este pin')
                      : t('pin.pickLocationHint', 'Mueve el mapa para ajustar la ubicación')}
                  </span>
                </div>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (movingPinId) cancelMovingPin()
                    else cancelPickingLocation()
                  }}
                  className="flex-1 h-11 bg-[#EFECE4] dark:bg-white/[0.08] text-stone-700 dark:text-stone-300 rounded-2xl font-semibold text-xs ui-press cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={confirmPlacement}
                  aria-busy={movePin.isPending}
                  disabled={movePin.isPending}
                  className={`flex-[2] h-11 ${movingPinId ? 'bg-blue-600 text-white shadow-xs' : 'bg-[#C22B38] text-white shadow-xs'} rounded-2xl font-semibold text-xs ui-press flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer`}
                >
                  {movingPinId ? (
                    movePin.isPending ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      t('pin.confirmMove', 'Guardar ubicación')
                    )
                  ) : (
                    t('pin.confirmLocation', 'Confirmar ubicación')
                  )}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── ROUTE INFO BAR ──────────────────────────────── */}
      {routeTarget && navModel && indoorTargetId ? (
        <IndoorRouteSheet
          key={`${routeTarget.id}|${indoorTargetId}`}
          model={navModel}
          targetPin={routeTarget}
          targetNodeId={indoorTargetId}
          userLocation={userLocation}
          requestLocation={requestLocation}
          getStreetRoute={getWalkingRoute}
          onStreetRoute={handleStreetRoute}
        />
      ) : (
        routeTarget && (
          <WayfinderSheet
            targetPin={routeTarget}
            allPins={pins}
            durationSeconds={route?.durationSeconds}
            distanceMeters={route?.distanceMeters}
            origin={routeOrigin}
            onOriginChange={setRouteOrigin}
            originOptions={faculties.map((f) => ({ value: f.id, label: f.name }))}
            onRetryLocation={() => setLocationAttempt((n) => n + 1)}
            hasRoute={!!route}
          />
        )
      )}
      <IndoorScene />

      {/* ── HUD Controls (Campus + 2D/3D Selectors) ───────────────────────────── */}
      {!pickingLocation && !movingPinId && !selectedPin && !selectedFacultyId && !routeTarget && (
        <>
          {/* Campus Selector Dropdown (Left) */}
          <div className="absolute bottom-5 left-3 sm:left-4 z-30 transition-all duration-300">
            <div className="relative">
              <button
                type="button"
                onClick={() => setCampusDropdownOpen(!campusDropdownOpen)}
                aria-expanded={campusDropdownOpen}
                className="ui-press flex h-10 items-center gap-2 glass-hud px-4 rounded-2xl premium-shadow border border-[#E5DEC9] dark:border-white/10 text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer hover:bg-[#FAF8F5] dark:hover:bg-white/[0.06]"
              >
                <span>
                  Sede:{' '}
                  {campusId === 'ejercito'
                    ? 'Centro'
                    : campusId === 'republica'
                      ? 'República'
                      : 'Huechuraba'}
                </span>
                <ChevronDown
                  size={14}
                  aria-hidden
                  className={`transition-transform duration-200 ${campusDropdownOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {campusDropdownOpen && (
                <>
                  {/* Backdrop to close when clicking outside */}
                  <div
                    aria-hidden
                    className="fixed inset-0 z-40"
                    onClick={() => setCampusDropdownOpen(false)}
                  />

                  {/* Pop up menu (above the button) - Aligned to left */}
                  <div className="absolute bottom-full mb-2 left-0 z-50 w-44 glass-hud p-1.5 rounded-2xl premium-shadow border border-[#E5DEC9] dark:border-white/10 flex flex-col gap-1 animate-in fade-in slide-in-from-bottom-2 duration-200">
                    {CAMPUSES.map((c) => {
                      const displayName =
                        c.id === 'ejercito'
                          ? 'Centro'
                          : c.id === 'republica'
                            ? 'República'
                            : 'Huechuraba'
                      const isActive = campusId === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => {
                            handleSelectCampus(c.id)
                            setCampusDropdownOpen(false)
                          }}
                          className={`ui-press w-full text-left px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer ${
                            isActive
                              ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950 shadow-xs'
                              : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-[#FAF8F5] dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          {displayName}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 2D / 3D Selector (Right) */}
          <div className="absolute bottom-5 right-3 sm:right-4 z-30 transition-all duration-300">
            <div className="flex items-center gap-1 glass-hud p-1 rounded-2xl premium-shadow border border-[#E5DEC9] dark:border-white/10">
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                aria-pressed={viewMode === '2d'}
                className={`ui-press h-8 px-3.5 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer ${
                  viewMode === '2d'
                    ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950 shadow-xs'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                2D
              </button>
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                aria-pressed={viewMode === '3d'}
                className={`ui-press h-8 px-3.5 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer ${
                  viewMode === '3d'
                    ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950 shadow-xs'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                3D
              </button>
            </div>
          </div>
        </>
      )}

      {shownPin && (
        <PinDetail
          key="pin-detail"
          pin={shownPin}
          isFavorite={favoriteIds.has(shownPin.id)}
          userLocation={userLocation}
          isOpen={selectedPin !== null}
        />
      )}
      <FacultyDetail key="faculty-detail" />
      <CreatePinModal />
      <TutorialModal />
      {/* La bienvenida va primero; la oferta espera a que el mapa quede libre. */}
      <TutorialOfferSheet
        blocked={
          tutorialOpen ||
          needsProfileSetup ||
          pickingLocation ||
          !!movingPinId ||
          !!selectedPin ||
          !!selectedFacultyId ||
          !!routeTarget
        }
      />
    </div>
  )
}
