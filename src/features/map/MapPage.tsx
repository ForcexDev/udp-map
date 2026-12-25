import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/shared/lib/i18n'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Menu, Loader2, ChevronDown, Bell, Sparkles, X } from 'lucide-react'
import { MapSearch } from './MapSearch'
import { useUIStore } from '@/shared/stores/uiStore'
import { useSidebarStore } from '@/shared/stores/sidebarStore'
import { useUnreadCount } from '@/features/notifications/useNotifications'
import { usePins } from '@/features/pins/usePins'
import { PinDetail } from '@/features/pins/PinDetail'
import { CreatePinModal } from '@/features/pins/CreatePinModal'
import { TutorialModal } from './TutorialModal'
import { updatePinLocation } from '@/features/pins/api'
import { useAuthStore } from '@/features/auth/authStore'
import { CAMPUSES } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { type LatLng } from '@/shared/utils/geo'
import { MapView, getMapCenter } from './MapView'
import { FacultyDetail } from './FacultyDetail'
import { FiltersPanel } from './FiltersPanel'
import { FloorSelector } from './FloorSelector'
import { IndoorTopBar } from './IndoorTopBar'
import { WayfinderSheet } from './WayfinderSheet'
import { getWalkingRoute, type WalkingRoute } from './routing'
import { isLocationOutOfBounds } from './campusBoundary'
import { isPinLocationOccupied } from '@/shared/utils/pinLocation'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'
import { floorRejectionKey } from '@/shared/utils/floorValidation'
import { IndoorRouteSheet, type StreetRoute } from '@/features/wayfinding/IndoorRouteSheet'
import { IndoorScene } from '@/features/wayfinding/IndoorScene'
import { resolveTarget } from '@/features/wayfinding/resolveTarget'
import { useNavGraph } from '@/features/wayfinding/useNavGraph'
import { useLingeringValue } from '@/shared/lib/useLingeringValue'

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
  const { t } = useTranslation()
  const { pins, favoriteIds, isLoading: pinsLoading } = usePins()
  const handledPinLinkRef = useRef<string | null>(null)
  const role = useAuthStore((s) => s.role)
  const pickingLocation = useUIStore((s) => s.pickingLocation)
  const cancelPickingLocation = useUIStore((s) => s.cancelPickingLocation)
  const movingPinId = useUIStore((s) => s.movingPinId)
  const cancelMovingPin = useUIStore((s) => s.cancelMovingPin)
  const selectedPinId = useUIStore((s) => s.selectedPinId)
  const selectPin = useUIStore((s) => s.selectPin)
  const routeTargetPinId = useUIStore((s) => s.routeTargetPinId)
  const accessibleRoute = useUIStore((s) => s.accessibleRoute)

  const campusId = useUIStore((s) => s.campusId)
  const setCampusId = useUIStore((s) => s.setCampusId)
  const showToast = useUIStore((s) => s.showToast)
  const selectedFacultyId = useUIStore((s) => s.selectedFacultyId)
  const viewMode = useUIStore((s) => s.viewMode)
  const setViewMode = useUIStore((s) => s.setViewMode)
  const activeFacultyId = useUIStore((s) => s.activeFacultyId)
  const setActiveMappingFaculty = useUIStore((s) => s.setActiveMappingFaculty)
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

  const [campusDropdownOpen, setCampusDropdownOpen] = useState(false)
  const [show3dBetaNotice, setShow3dBetaNotice] = useState(false)

  useEffect(() => {
    if (viewMode !== '3d') {
      setShow3dBetaNotice(false)
      return
    }
    try {
      if (localStorage.getItem('udpmap.beta3dNotice.v1') !== '1') {
        setShow3dBetaNotice(true)
      }
    } catch {
      // Sin almacenamiento disponible (p. ej. navegación privada estricta).
    }
  }, [viewMode])

  const dismiss3dBetaNotice = () => {
    setShow3dBetaNotice(false)
    try {
      localStorage.setItem('udpmap.beta3dNotice.v1', '1')
    } catch {
      // Ignorar si el navegador bloquea localStorage.
    }
  }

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

  const faculties = useFaculties()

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

    if (pinParam) {
      if (pinsLoading || handledPinLinkRef.current === pinParam) return
      handledPinLinkRef.current = pinParam
      const exists = pins.find((p) => p.id === pinParam)
      if (exists && selectedPinId !== pinParam) {
        selectPin(pinParam)
      } else if (!exists) {
        showToast(t('map.pinUnavailable', 'Este pin ya expiró o fue eliminado.'))
      }
      params.delete('pin')
      const qs = params.toString()
      window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
      return
    }

    if (facultyParam) {
      const exists = faculties.find((f) => f.id === facultyParam)
      if (exists) {
        useUIStore.getState().selectFaculty(facultyParam)
        params.delete('faculty')
        const qs = params.toString()
        window.history.replaceState({}, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname)
      }
    }
  }, [faculties, pins, pinsLoading, selectedPinId, selectPin, showToast, t])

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

  const compact3dHud =
    viewMode === '3d' &&
    activeFacultyId !== null &&
    !pickingLocation &&
    !movingPinId &&
    !indoorTargetId &&
    !selectedPin &&
    (!selectedFacultyId || selectedFacultyId === activeFacultyId) &&
    !routeTarget

  const handleExitIndoor3d = () => {
    setActiveMappingFaculty(null)
    const center = getMapCenter()
    if (center) {
      window.dispatchEvent(
        new CustomEvent('faculty-flyto', { detail: { lat: center.lat, lng: center.lng, zoom: 15.6 } }),
      )
    }
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapView
        pins={pins}
        route={route}
        userLocation={userLocation}
        userHeading={userHeading}
        isTrackingLocation={isTracking}
        placementMode={Boolean(pickingLocation || movingPinId)}
        compact3dHud={compact3dHud}
        onRequestLocation={requestLocation}
      />

      {/* ── TOP HUD ─────────────────────────────────────── */}
      {!pickingLocation && !movingPinId && !indoorTargetId && (
        <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none px-3 pb-3 pt-safe-hud sm:px-5 sm:pb-5 flex flex-col gap-2.5">
          {compact3dHud ? (
            <IndoorTopBar onExit={handleExitIndoor3d} />
          ) : (
            /* Top Bar: Search (Left) + Bell & Sidebar (Right) */
            <div className="flex items-start justify-between gap-2.5 w-full pointer-events-auto animate-fade-in">
              <MapSearch pins={pins} />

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
          )}

          <div className="pointer-events-auto self-start">
            <FiltersPanel />
          </div>
        </div>
      )}

      {/* En modo 2D las plantas viven en el selector vertical de la derecha; en 3D suben a `IndoorTopBar`. */}
      {viewMode === '2d' &&
        !pickingLocation &&
        !movingPinId &&
        !indoorTargetId &&
        !selectedPin &&
        !selectedFacultyId && <FloorSelector />}

      {/* ── PLACEMENT MODE ──────────────────────────────── */}
      {(pickingLocation || movingPinId) && (
        <>
          {/* Retícula central estilizada (el usuario mueve el mapa debajo) */}
          <div className="absolute inset-0 z-[500] pointer-events-none flex items-center justify-center">
            <div className="relative flex flex-col items-center -mt-[38px]">
              <svg
                aria-hidden="true"
                viewBox="0 0 28 38"
                width="28"
                height="38"
                className="reticle-float drop-shadow-[0_6px_12px_rgba(28,25,23,0.28)]"
              >
                <path
                  d="M14 1.5C7.1 1.5 1.5 7.1 1.5 14c0 9 11.4 21.1 12 21.7a.7.7 0 0 0 1 0c.6-.6 12-12.7 12-21.7C26.5 7.1 20.9 1.5 14 1.5Z"
                  fill={movingPinId ? '#2563eb' : '#d1232a'}
                  stroke="#fff"
                  strokeWidth="2"
                />
                <circle cx="14" cy="14" r="4.2" fill="#fff" />
              </svg>
              <div className="relative -mt-0.5 h-1.5 w-4">
                <div
                  className={`absolute inset-0 rounded-full opacity-30 ${movingPinId ? 'bg-blue-600' : 'bg-[#d1232a]'}`}
                />
                <div
                  className={`absolute inset-[-3px] rounded-full reticle-pulse-ring ${movingPinId ? 'bg-blue-600' : 'bg-[#d1232a]'}`}
                />
              </div>
            </div>
          </div>

          {/* Hoja inferior de confirmación (sin icono duplicado y texto acorde al gesto) */}
          <div className="absolute bottom-4 left-3 right-3 z-30 animate-fade-up sm:left-auto sm:right-4 sm:w-96">
            <div className="glass-hud p-5 rounded-[28px] premium-shadow border border-warm flex flex-col gap-4">
              <div className="flex flex-col">
                <span className="text-[15px] font-bold text-stone-900 dark:text-stone-100 tracking-tight">
                  {movingPinId
                    ? t('pin.relocateTitle', 'Reubicar pin')
                    : t('pin.pickLocationTitle', 'Ubica el pin')}
                </span>
                <span className="text-xs text-stone-500 dark:text-stone-400 font-medium mt-0.5">
                  {movingPinId
                    ? t('pin.relocateHint', 'Mueve el mapa para reubicar este pin')
                    : t('pin.pickLocationHint', 'Mueve el mapa para ajustar la ubicación')}
                </span>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (movingPinId) cancelMovingPin()
                    else cancelPickingLocation()
                  }}
                  className="flex-1 h-11 bg-subtle text-stone-700 dark:text-stone-300 rounded-2xl font-semibold text-xs ui-press cursor-pointer"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={confirmPlacement}
                  aria-busy={movePin.isPending}
                  disabled={movePin.isPending}
                  className={`flex-[2] h-11 ${movingPinId ? 'bg-blue-600 text-white shadow-xs' : 'bg-brand text-white shadow-xs'} rounded-2xl font-semibold text-xs ui-press flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer`}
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
      <IndoorScene pins={pins} />

      {/* ── HUD Controls (Campus + 2D/3D Selectors) ───────────────────────────── */}
      {!pickingLocation && !movingPinId && !selectedPin && !selectedFacultyId && !routeTarget && (
        <>
          {/* Campus Selector Dropdown (Left) — se oculta suavemente al explorar una facultad en 3D */}
          {!compact3dHud && (
            <div className="absolute bottom-5 left-3 sm:left-4 z-30 transition-all duration-300 animate-fade-in">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setCampusDropdownOpen(!campusDropdownOpen)}
                  aria-expanded={campusDropdownOpen}
                  className="ui-press flex h-10 items-center gap-2 glass-hud px-3.5 rounded-2xl premium-shadow border border-warm text-xs font-semibold text-stone-800 dark:text-stone-200 cursor-pointer hover:bg-[#FAF8F5] dark:hover:bg-white/[0.06]"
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
                    <div className="absolute bottom-full mb-2 left-0 z-50 w-44 glass-hud p-1.5 rounded-2xl premium-shadow border border-warm flex flex-col gap-1 animate-in fade-in slide-in-from-bottom-2 duration-200">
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
          )}

          {/* Aviso amable la primera vez que se activa el modo 3D en pruebas */}
          {viewMode === '3d' && show3dBetaNotice && (
            <div
              role="status"
              className="glass-hud premium-shadow animate-fade-up absolute bottom-[68px] right-3 z-30 w-[min(20.5rem,calc(100vw-1.5rem))] rounded-2xl border border-warm p-3.5 sm:right-4"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#D41F2D]/10 text-[#D41F2D] dark:bg-[#D41F2D]/20 dark:text-rose-300">
                  <Sparkles size={14} aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      {t('indoor.beta3dTitle', 'Vista 3D en pruebas')}
                    </p>
                    <button
                      type="button"
                      onClick={dismiss3dBetaNotice}
                      aria-label={t('common.close', 'Cerrar')}
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-stone-200/70 hover:text-stone-700 dark:hover:bg-white/10 dark:hover:text-stone-200"
                    >
                      <X size={13} aria-hidden />
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-stone-600 dark:text-stone-300">
                    {t(
                      'indoor.beta3dBody',
                      'Estamos modelando los edificios y plantas poco a poco. El modo 2D sigue siendo el principal y muy pronto el 3D tendrá más detalles y facultades completas. ¡Gracias por probarlo!',
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={dismiss3dBetaNotice}
                    className="ui-press mt-2.5 cursor-pointer rounded-xl bg-stone-900 px-3 py-1.5 text-[11px] font-semibold text-[#FAF8F5] shadow-xs dark:bg-stone-100 dark:text-stone-950"
                  >
                    {t('indoor.beta3dDismiss', '¡Genial, explorar!')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 2D / 3D Selector (Right) */}
          <div className="absolute bottom-5 right-3 sm:right-4 z-30 transition-all duration-300">
            <div className="flex items-center gap-1 glass-hud p-1 rounded-2xl premium-shadow border border-warm">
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
                className={`ui-press flex h-8 items-center gap-1 px-3 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer ${
                  viewMode === '3d'
                    ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950 shadow-xs'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                }`}
              >
                <span>3D</span>
                <span
                  className={`rounded-md px-1 py-0.5 text-[8.5px] font-bold uppercase leading-none tracking-wide ${
                    viewMode === '3d'
                      ? 'bg-white/18 text-[#FAF8F5] dark:bg-stone-900/15 dark:text-stone-900'
                      : 'bg-[#D41F2D]/12 text-[#D41F2D] dark:bg-rose-400/15 dark:text-rose-300'
                  }`}
                >
                  {t('indoor.beta3dBadge', 'Beta')}
                </span>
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
    </div>
  )
}
