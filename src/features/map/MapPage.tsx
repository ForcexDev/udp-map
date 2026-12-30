import { lazy, Suspense, useEffect, useState, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Menu, Loader2, ChevronDown, Bell } from 'lucide-react'
import { MapSearch } from './MapSearch'
import { useUserLocation } from './useUserLocation'
import { useUIStore } from '@/shared/stores/uiStore'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { useFilterStore } from '@/shared/stores/filterStore'
import { useSidebarStore } from '@/shared/stores/sidebarStore'
import { useUnreadCount } from '@/features/notifications/useNotifications'
import { usePins } from '@/features/pins/usePins'
import { PinUnavailableNotice } from '@/features/pins/PlaceReviewDialogs'
import { TutorialModal } from './TutorialModal'
import { updatePinLocation } from '@/features/pins/api'
import { CAMPUSES } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { MapView, getMapCenter } from './MapView'
import { FiltersPanel } from './FiltersPanel'
import { FloorSelector } from './FloorSelector'
import { IndoorTopBar } from './IndoorTopBar'
import { Beta3dNotice } from './Beta3dNotice'
import { isPinLocationOccupied } from '@/shared/utils/pinLocation'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'
import { floorRejectionKey } from '@/shared/utils/floorValidation'
import { IndoorScene } from '@/features/wayfinding/IndoorScene'
import { useLingeringValue } from '@/shared/lib/useLingeringValue'
import { endpointFromPin } from '@/shared/utils/routing/endpoints'

// Carga diferida del orquestador de «Cómo llegar» y de los paneles de detalle /
// creación para mantener liviana la apertura inicial de `/mapa`.
const NavigationShell = lazy(() => import('@/features/wayfinding/NavigationShell'))
const PinDetail = lazy(() =>
  import('@/features/pins/PinDetail').then((m) => ({ default: m.PinDetail })),
)
const FacultyDetail = lazy(() =>
  import('./FacultyDetail').then((m) => ({ default: m.FacultyDetail })),
)
const CreatePinModal = lazy(() =>
  import('@/features/pins/CreatePinModal').then((m) => ({ default: m.CreatePinModal })),
)

export function MapPage() {
  const { t } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  const { pins, favoriteIds, isLoading: pinsLoading, isFetching: pinsFetching } = usePins()
  const clearedFilterForPinRef = useRef<string | null>(null)
  const refetchedForPinRef = useRef<string | null>(null)
  const [showPinUnavailable, setShowPinUnavailable] = useState(false)
  const pickingLocation = useUIStore((s) => s.pickingLocation)
  const cancelPickingLocation = useUIStore((s) => s.cancelPickingLocation)
  const movingPinId = useUIStore((s) => s.movingPinId)
  const cancelMovingPin = useUIStore((s) => s.cancelMovingPin)
  const selectedPinId = useUIStore((s) => s.selectedPinId)
  const selectPin = useUIStore((s) => s.selectPin)
  const createModalOpen = useUIStore((s) => s.createModalOpen)
  const navMode = useNavigationStore((s) => s.mode)
  const navPickingSubMode = useNavigationStore((s) => s.pickingSubMode)
  const isNavigating = navMode !== 'idle'
  const pickingOnMap = navMode === 'picking-endpoint' && navPickingSubMode === 'map'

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

  const [campusDropdownOpen, setCampusDropdownOpen] = useState(false)
  const [show3dBetaNotice, setShow3dBetaNotice] = useState(false)

  // Al salir de `/mapa` (unmount) cerramos cualquier sesión de indicaciones.
  useEffect(() => {
    return () => {
      if (useNavigationStore.getState().mode !== 'idle') {
        useNavigationStore.getState().exitNavigation(false)
      }
    }
  }, [])

  // Iniciar colocación o reubicación de pin cancela cualquier navegación activa.
  useEffect(() => {
    if ((pickingLocation || movingPinId) && useNavigationStore.getState().mode !== 'idle') {
      useNavigationStore.getState().exitNavigation(false)
    }
  }, [pickingLocation, movingPinId])

  // Al entrar en «Cómo llegar», cerramos fichas y menús flotantes abiertos.
  useEffect(() => {
    if (!isNavigating) return
    setCampusDropdownOpen(false)
    const ui = useUIStore.getState()
    if (ui.selectedPinId !== null) ui.selectPin(null)
    if (ui.selectedFacultyId !== null) ui.selectFaculty(null)
  }, [isNavigating])

  useEffect(() => {
    if (viewMode !== '3d') {
      setShow3dBetaNotice(false)
      return
    }
    try {
      if (localStorage.getItem('udpmap.beta3dNotice.v2') !== '1') {
        setShow3dBetaNotice(true)
      }
    } catch {
      // Sin almacenamiento disponible (p. ej. navegación privada estricta).
    }
  }, [viewMode])

  const dismiss3dBetaNotice = () => {
    setShow3dBetaNotice(false)
    try {
      localStorage.setItem('udpmap.beta3dNotice.v2', '1')
    } catch {
      // Ignorar si el navegador bloquea localStorage.
    }
  }

  const selectedPin = pins.find((p) => p.id === selectedPinId) ?? null
  // La ficha sigue montada lo que dura su animación de salida (0,4 s en la hoja).
  const shownPin = useLingeringValue(selectedPin, 400)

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

  // Deep link handler para ?pin= (con soporte opcional &ir=1) y ?faculty=.
  // Escucha `location.search` (no solo `window.location.search` al montar) para
  // que «Ver en el mapa» desde Avisos funcione también cuando ya estamos en `/mapa`.
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    const pinParam = params.get('pin')
    const irParam = params.get('ir')
    const wantsDirections = irParam === '1' || irParam === 'true'
    const facultyParam = params.get('faculty')

    if (!pinParam) {
      clearedFilterForPinRef.current = null
      refetchedForPinRef.current = null
    } else {
      if (pinsLoading) return
      const exists = pins.find((p) => p.id === pinParam)
      if (exists) {
        if (wantsDirections) {
          selectPin(null)
          useNavigationStore.getState().openDirectionsTo(endpointFromPin(exists), {
            returnToPinId: exists.id,
          })
        } else {
          // Si había una navegación abierta, salir primero para que `PinDetail`
          // no quede oculto tras `!isNavigating`.
          if (useNavigationStore.getState().mode !== 'idle') {
            useNavigationStore.getState().exitNavigation(false)
          }
          selectPin(pinParam)
          window.dispatchEvent(new CustomEvent('pin-focus', { detail: { pinId: exists.id } }))
        }
        clearedFilterForPinRef.current = null
        refetchedForPinRef.current = null
        params.delete('pin')
        params.delete('ir')
        const qs = params.toString()
        navigate(qs ? `${location.pathname}?${qs}` : location.pathname, { replace: true })
        return
      }
      // Si el pin no está en la lista actual pero hay filtros activos, limpiamos
      // filtros una vez y esperamos a que llegue la lista completa antes de darlo por borrado.
      const f = useFilterStore.getState()
      const hasRestrictiveFilters =
        f.types.length < 3 || f.categoryId !== null || f.facultyId !== null || f.onlyFavorites
      if (hasRestrictiveFilters && clearedFilterForPinRef.current !== pinParam) {
        clearedFilterForPinRef.current = pinParam
        f.clear()
        return
      }
      if (pinsFetching) return
      // La caché de React Query puede no tener aún un pin recién creado cuando la
      // notificación llega con la app abierta: forzamos un refetch antes de darlo
      // por borrado.
      if (refetchedForPinRef.current !== pinParam) {
        refetchedForPinRef.current = pinParam
        void queryClient.invalidateQueries({ queryKey: ['pins'] })
        return
      }
      clearedFilterForPinRef.current = null
      refetchedForPinRef.current = null
      setShowPinUnavailable(true)
      params.delete('pin')
      params.delete('ir')
      const qs = params.toString()
      navigate(qs ? `${location.pathname}?${qs}` : location.pathname, { replace: true })
      return
    }

    if (facultyParam) {
      const exists = faculties.find((f) => f.id === facultyParam)
      if (exists) {
        useUIStore.getState().selectFaculty(facultyParam)
        params.delete('faculty')
        const qs = params.toString()
        navigate(qs ? `${location.pathname}?${qs}` : location.pathname, { replace: true })
      }
    }
  }, [
    faculties,
    location.pathname,
    location.search,
    navigate,
    pins,
    pinsFetching,
    pinsLoading,
    queryClient,
    selectPin,
  ])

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

    // Al mover, se compara contra la planta (y rango) que el pin ya tiene; al
    // crear, contra la planta que se está mirando en el mapa.
    const movingPin = movingPinId ? pins.find((p) => p.id === movingPinId) : null
    const floor = movingPinId
      ? (movingPin?.floor ?? null)
      : useUIStore.getState().activeFloor
    const floorTo = movingPinId ? (movingPin?.floor_to ?? null) : null

    if (isPinLocationOccupied(pins, center.lat, center.lng, floor, movingPinId, Date.now(), floorTo)) {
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
    !isNavigating &&
    !selectedPin &&
    (!selectedFacultyId || selectedFacultyId === activeFacultyId)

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
        userLocation={userLocation}
        userHeading={userHeading}
        isTrackingLocation={isTracking}
        placementMode={Boolean(pickingLocation || movingPinId)}
        compact3dHud={compact3dHud}
        onRequestLocation={requestLocation}
      />

      {/* ── TOP HUD ─────────────────────────────────────── */}
      {!pickingLocation && !movingPinId && !isNavigating && (
        <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none px-3 pb-3 pt-safe-hud sm:px-5 sm:pb-5 flex flex-col gap-2.5">
          {compact3dHud ? (
            <IndoorTopBar onExit={handleExitIndoor3d} />
          ) : (
            /* Top Bar: Search (Left) + Bell & Sidebar (Right)
             * `relative z-30` garantiza que el desplegable de `MapSearch` quede
             * siempre por encima de la fila inferior de `FiltersPanel` (`z-20`). */
            <div className="relative z-30 flex items-start justify-between gap-2.5 w-full pointer-events-auto animate-fade-in">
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

          <div className="relative z-20 pointer-events-auto self-start">
            <FiltersPanel />
          </div>
        </div>
      )}

      {/* En modo 2D las plantas viven en el selector vertical de la derecha; en 3D suben a `IndoorTopBar`.
          Se mantiene visible también en `planning` y «Elegir en el mapa» para cambiar de piso y tocar
          pines (como Casino en P2) directamente. */}
      {viewMode === '2d' &&
        !pickingLocation &&
        !movingPinId &&
        (!isNavigating || navMode === 'planning' || pickingOnMap) &&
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

      {/* ── NAVEGACIÓN UNIFICADA («Cómo llegar» Pin-a-Pin) ─── */}
      {isNavigating && (
        <Suspense fallback={null}>
          <NavigationShell
            pins={pins}
            favoriteIds={favoriteIds}
            userLocation={userLocation}
            requestLocation={requestLocation}
          />
        </Suspense>
      )}
      <IndoorScene pins={pins} />

      {/* ── HUD Controls (Campus + 2D/3D Selectors) ───────────────────────────── */}
      {!pickingLocation &&
        !movingPinId &&
        !selectedPin &&
        !selectedFacultyId &&
        (!isNavigating || navMode === 'planning') && (
          <>
            {/* Campus Selector Dropdown (Left) — oculto en navegación y al explorar en 3D */}
            {!compact3dHud && !isNavigating && (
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

          {/* 2D / 3D Selector (Right) — en `planning` queda solo en escritorio para no chocar con la hoja móvil */}
          <div
            className={`absolute bottom-5 right-3 sm:right-4 z-30 transition-all duration-300 ${
              navMode === 'planning' ? 'hidden sm:block' : ''
            }`}
          >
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

      {viewMode === '3d' && show3dBetaNotice && (
        <Beta3dNotice
          onContinue={dismiss3dBetaNotice}
          onBackTo2d={() => {
            setShow3dBetaNotice(false)
            setViewMode('2d')
          }}
        />
      )}

      <Suspense fallback={null}>
        {!isNavigating && shownPin && (
          <PinDetail
            key="pin-detail"
            pin={shownPin}
            isFavorite={favoriteIds.has(shownPin.id)}
            isOpen={selectedPin !== null}
          />
        )}
        {!isNavigating && selectedFacultyId && <FacultyDetail key="faculty-detail" />}
        {createModalOpen && <CreatePinModal />}
      </Suspense>
      <TutorialModal />
      <PinUnavailableNotice
        open={showPinUnavailable}
        onClose={() => setShowPinUnavailable(false)}
      />
    </div>
  )
}
