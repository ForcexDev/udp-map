import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { facultyLevels, useMapping } from '@/features/mapping/useMapping'
import { currentMap, useMapStyleEpoch } from '@/shared/lib/mapInstance'
import { useReducedMotion } from '@/shared/lib/useReducedMotion'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { useUIStore } from '@/shared/stores/uiStore'
import type { Pin } from '@/shared/types/database'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { haversineMeters, type LatLng } from '@/shared/utils/geo'
import type {
  ComputedRoute,
  ExternalHandoff,
  NavEndpoint,
  RouteMilestone,
} from '@/shared/utils/routing'
import { ActiveBottomBar } from './ActiveBottomBar'
import { ActiveManeuverBanner } from './ActiveManeuverBanner'
import { ActiveMapControls } from './ActiveMapControls'
import './wayfinding.css'
import {
  focusStepCamera,
  followUnifiedPose,
  measureNavPadding,
  newFollowState,
} from './camera'
import { EndpointPicker } from './EndpointPicker'
import { useIndoorGap, useIndoorLift } from './explodedView'
import {
  clearUnifiedFigure,
  ensureRouteLayers as ensureIndoorRouteLayers,
  removeRouteLayers as removeIndoorRouteLayers,
  setRouteActiveLevel as setIndoorRouteActiveLevel,
  setUnifiedFigure,
  setUnifiedIndoorRouteData,
} from './indoorLayers'
import { hasLabelOverlay, labelOverlay } from './LabelOverlay'
import { MapEndpointReticle } from './MapEndpointReticle'
import { PlannerHeader } from './PlannerHeader'
import { PlannerSheet } from './PlannerSheet'
import { useNavSceneStore } from './navSceneStore'
import {
  fitRouteBounds,
  NAV_LABEL_PREFIX,
  removeRouteLayers,
  setNav2dFigure,
  setNavRouteData,
  syncRouteMilestoneOverlay,
} from './routeLayers'
import { usePlayback } from './usePlayback'
import { useUnifiedRouter } from './useUnifiedRouter'

// ─────────────────────────────────────────────────────────────────────────────
// Orquestador unificado de «Cómo llegar» (`NavigationShell`).
//
// Unifica en un solo ciclo de vida todos los estados de navegación:
//   - `idle` → retorna `null` y limpia capas, etiquetas `nav:`, voz y cámara.
//   - `planning` → `PlannerHeader` + `PlannerSheet` + ruta en mapa 2D/3D.
//   - `picking-endpoint` → `EndpointPicker` (búsqueda) o `MapEndpointReticle`.
//   - `active` → `ActiveManeuverBanner` + `ActiveBottomBar` + `ActiveMapControls`
//     + simulación animada 2D/3D + síntesis de voz opcional.
// ─────────────────────────────────────────────────────────────────────────────

export interface NavigationShellProps {
  pins?: Pin[]
  favoriteIds?: ReadonlySet<string> | string[]
  userLocation?: LatLng | null
  requestLocation?: () => Promise<LatLng | null>
}

const DESKTOP_QUERY = '(min-width: 640px)'
const EMPTY_PINS: Pin[] = []

function subscribeDesktop(onChange: () => void) {
  const m = window.matchMedia?.(DESKTOP_QUERY)
  m?.addEventListener('change', onChange)
  return () => m?.removeEventListener('change', onChange)
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia?.(DESKTOP_QUERY).matches ?? false,
    () => false,
  )
}

function endpointLatLng(ep: NavEndpoint | null, gps: LatLng | null): LatLng | null {
  if (!ep) return null
  if (ep.kind === 'gps') {
    if (ep.lat !== undefined && ep.lng !== undefined) return { lat: ep.lat, lng: ep.lng }
    return gps
  }
  return { lat: ep.lat, lng: ep.lng }
}

export function NavigationShell({
  pins = EMPTY_PINS,
  favoriteIds,
  userLocation = null,
  requestLocation,
}: NavigationShellProps) {
  const { t, i18n } = useTranslation()
  const isDesktop = useIsDesktop()
  const reduceMotion = useReducedMotion()
  const epoch = useMapStyleEpoch()
  const { mapping } = useMapping()

  // Estado global de navegación
  const mode = useNavigationStore((s) => s.mode)
  const origin = useNavigationStore((s) => s.origin)
  const destination = useNavigationStore((s) => s.destination)
  const profile = useNavigationStore((s) => s.profile)
  const pickingField = useNavigationStore((s) => s.pickingField)
  const pickingSubMode = useNavigationStore((s) => s.pickingSubMode)
  const activeStepIndex = useNavigationStore((s) => s.activeStepIndex)
  const selectedPreviewStepIndex = useNavigationStore((s) => s.selectedPreviewStepIndex)
  const followCamera = useNavigationStore((s) => s.followCamera)
  const voiceEnabled = useNavigationStore((s) => s.voiceEnabled)

  // Estado de vista de mapa
  const viewMode = useUIStore((s) => s.viewMode)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const activeFacultyId = useUIStore((s) => s.activeFacultyId)
  const theme = useUIStore((s) => s.theme)
  const gap = useIndoorGap((s) => s.gap)
  const lift = useIndoorLift((s) => s.lift)

  const dark =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof document !== 'undefined' &&
      document.documentElement.classList.contains('dark'))
  const is3d = viewMode === '3d'

  // Referencias DOM para padding dinámico exacto
  const mobileHeaderRef = useRef<HTMLDivElement>(null)
  const mobileSheetRef = useRef<HTMLDivElement>(null)
  const leftPanelRef = useRef<HTMLDivElement>(null)
  const activeBannerRef = useRef<HTMLDivElement>(null)
  const activeBottomRef = useRef<HTMLDivElement>(null)

  const [headerHeight, setHeaderHeight] = useState(132)
  const [activeBannerBottom, setActiveBannerBottom] = useState<number | undefined>(undefined)
  const [bearing, setBearing] = useState(0)
  const [simSpeed, setSimSpeed] = useState<1 | 3>(1)

  // Estabilizar GPS para evitar recálculos por micro-deriva (< 20 m) mientras se mira la ruta.
  const [stableGps, setStableGps] = useState<LatLng | null>(userLocation)
  useEffect(() => {
    if (!userLocation) {
      setStableGps(null)
      return
    }
    setStableGps((prev) => {
      if (!prev) return userLocation
      if (mode === 'active') return prev
      return haversineMeters(prev, userLocation) >= 20 ? userLocation : prev
    })
  }, [userLocation, mode])

  // Si entramos en planificación con origen GPS sin lectura aún, pedirla una sola vez.
  const requestedGpsRef = useRef(false)
  useEffect(() => {
    if (mode === 'idle') {
      requestedGpsRef.current = false
      return
    }
    if (
      (mode === 'planning' || mode === 'active') &&
      origin?.kind === 'gps' &&
      origin.lat === undefined &&
      !userLocation &&
      requestLocation &&
      !requestedGpsRef.current
    ) {
      requestedGpsRef.current = true
      void requestLocation().catch(() => {})
    }
  }, [mode, origin, userLocation, requestLocation])

  // Medir cabecera flotante móvil para `topOffset` de `DraggableBottomSheet`
  // (incluye el fallback cuando `active` pierde ruta temporalmente).
  useEffect(() => {
    if (isDesktop || (mode !== 'planning' && mode !== 'active')) return
    const el = mobileHeaderRef.current
    if (!el) return
    const sync = () => {
      const h = el.getBoundingClientRect().height
      if (h > 0) setHeaderHeight(Math.round(h + 16))
    }
    sync()
    const obs = new ResizeObserver(sync)
    obs.observe(el)
    return () => obs.disconnect()
  }, [isDesktop, mode])

  // Medir altura real de `ActiveManeuverBanner` en móvil para que `ActiveMapControls`
  // jamás choque con banners de 2 líneas + píldora «Luego».
  useEffect(() => {
    if (isDesktop || mode !== 'active') {
      setActiveBannerBottom(undefined)
      return
    }
    const el = activeBannerRef.current
    if (!el) return
    const sync = () => {
      const rect = el.getBoundingClientRect()
      if (rect.bottom > 0) setActiveBannerBottom(Math.round(rect.bottom + 12))
    }
    sync()
    const obs = new ResizeObserver(sync)
    obs.observe(el)
    return () => obs.disconnect()
  }, [isDesktop, mode, activeStepIndex])

  // Carga lazy del motor unificado solo cuando la navegación está activa
  const { router, isLoading: routerLoading } = useUnifiedRouter({ enabled: mode !== 'idle' })

  const comparison = useMemo(() => {
    if (!router || !origin || !destination) return null
    return router.computeComparison(origin, destination, {
      gpsLocation: stableGps,
      t,
    })
  }, [router, origin, destination, stableGps, t])

  const activeRoute: ComputedRoute | null = useMemo(() => {
    if (!comparison) return null
    return profile === 'accessible'
      ? (comparison.accessible ?? comparison.accessibleFallback)
      : comparison.fastest
  }, [comparison, profile])

  // Publicar facultades tocadas por la ruta para `IndoorScene` multi-facultad
  const touchedKey = activeRoute?.touchedFacultyIds.join(',') ?? ''
  useEffect(() => {
    const nextIds =
      mode === 'planning' || mode === 'active' ? (activeRoute?.touchedFacultyIds ?? []) : []
    useNavSceneStore.getState().setTouchedFacultyIds(nextIds)
  }, [mode, touchedKey, activeRoute])

  // Helper de padding medido por DOM rects
  const currentPadding = useCallback(
    (forMode: 'planning' | 'active') =>
      measureNavPadding({
        mode: forMode,
        headerEl: forMode === 'planning' ? mobileHeaderRef.current : activeBannerRef.current,
        sheetEl: mobileSheetRef.current,
        leftPanelEl: leftPanelRef.current,
        bottomBarEl: activeBottomRef.current,
      }),
    [],
  )

  // ── Limpieza total al salir a `idle` o desmontar ──
  const cleanupMapArtifacts = useCallback(() => {
    useNavSceneStore.getState().setTouchedFacultyIds([])
    useUIStore.getState().setIndoorNavFaculty(null)
    if (typeof window !== 'undefined' && typeof window.speechSynthesis !== 'undefined') {
      window.speechSynthesis.cancel()
    }
    const map = currentMap()
    if (!map) return
    try {
      removeRouteLayers(map)
      removeIndoorRouteLayers(map)
      if (hasLabelOverlay(map)) labelOverlay(map).clear(NAV_LABEL_PREFIX)
      if (typeof map.setCenterElevation === 'function') map.setCenterElevation(0)
      if (typeof map.setCenterClampedToGround === 'function') map.setCenterClampedToGround(true)
    } catch {
      // El mapa puede estar desmontándose a la vez.
    }
  }, [])

  useEffect(() => {
    if (mode === 'idle') cleanupMapArtifacts()
  }, [mode, cleanupMapArtifacts])

  useEffect(() => () => cleanupMapArtifacts(), [cleanupMapArtifacts])

  // ── Sincronizar `indoorNavFacultyId` y clamping de elevación SIN forzar 3D ──
  useEffect(() => {
    const ui = useUIStore.getState()
    const map = currentMap()
    const isRouteShown = (mode === 'planning' || mode === 'active') && activeRoute !== null

    if (!isRouteShown) {
      if (ui.indoorNavFacultyId !== null) ui.setIndoorNavFaculty(null)
      if (map && typeof map.setCenterClampedToGround === 'function') {
        map.setCenterClampedToGround(true)
      }
      return
    }

    if (is3d) {
      const focusStep =
        mode === 'active'
          ? activeRoute.steps[activeStepIndex]
          : selectedPreviewStepIndex !== null
            ? activeRoute.steps[selectedPreviewStepIndex]
            : activeRoute.steps[0]
      const indoorFac = focusStep?.facultyId ?? activeRoute.touchedFacultyIds[0] ?? null
      if (ui.indoorNavFacultyId !== indoorFac) ui.setIndoorNavFaculty(indoorFac)
      if (map && typeof map.setCenterClampedToGround === 'function') {
        map.setCenterClampedToGround(false)
      }
    } else {
      if (ui.indoorNavFacultyId !== null) ui.setIndoorNavFaculty(null)
      if (map) {
        try {
          if (typeof map.setCenterElevation === 'function') map.setCenterElevation(0)
          if (typeof map.setCenterClampedToGround === 'function') {
            map.setCenterClampedToGround(true)
          }
        } catch {
          // Ignorar si el mapa está en transición.
        }
      }
    }
  }, [mode, is3d, activeRoute, activeStepIndex, selectedPreviewStepIndex])

  // ── Sincronizar facultad y piso visibles al seleccionar o avanzar de paso ──
  const syncFloorContextForStep = useCallback(
    (stepIndex: number, route: ComputedRoute | null) => {
      if (!route) return
      const step = route.steps[stepIndex]
      if (!step) return
      const ui = useUIStore.getState()
      if (step.facultyId) {
        const nextFloor = step.level ?? GROUND_LEVEL
        if (ui.activeFacultyId !== step.facultyId || ui.activeFloor !== nextFloor) {
          ui.setActiveMappingFaculty(step.facultyId, nextFloor)
        }
      }
    },
    [],
  )

  // ── Simulación animada (`usePlayback`) ──
  const followRef = useRef(followCamera)
  followRef.current = followCamera
  const is3dRef = useRef(is3d)
  is3dRef.current = is3d
  const darkRef = useRef(dark)
  darkRef.current = dark
  const followStateRef = useRef(newFollowState())
  const lastPoseFloorRef = useRef<number | null>(null)
  const lastPoseStepRef = useRef<number>(0)

  const onPlaybackFrame = useCallback(
    (time: number, dt: number) => {
      const map = currentMap()
      if (!map || !activeRoute) return
      const pose = activeRoute.track.sample(time)
      const currentGap = useIndoorGap.getState().gap
      const currentLift = useIndoorLift.getState().lift

      if (is3dRef.current) {
        setNav2dFigure(map, null)
        setUnifiedFigure(map, pose, {
          gap: currentGap,
          liftM: currentLift,
          profile: activeRoute.profile,
          dark: darkRef.current,
        })
      } else {
        clearUnifiedFigure(map)
        setNav2dFigure(map, pose)
      }

      if (dt > 0 && pose.stepIndex !== lastPoseStepRef.current) {
        lastPoseStepRef.current = pose.stepIndex
        useNavigationStore.getState().setActiveStepIndex(pose.stepIndex)
      }

      if (pose.facultyId && pose.level !== lastPoseFloorRef.current) {
        lastPoseFloorRef.current = pose.level
        useUIStore.getState().setActiveMappingFaculty(pose.facultyId, pose.level)
      }

      if (followRef.current) {
        followUnifiedPose(
          map,
          pose,
          currentGap,
          followStateRef.current,
          dt,
          currentPadding('active'),
          { instant: reduceMotion, is3d: is3dRef.current },
        )
      }
    },
    [activeRoute, currentPadding, reduceMotion],
  )

  const playback = usePlayback(activeRoute?.track.duration ?? 0, onPlaybackFrame, simSpeed)
  const { pause: pausePlayback, seek: seekPlayback, setSpeed: setPlaybackSpeed } = playback

  useEffect(() => {
    setPlaybackSpeed(simSpeed)
  }, [simSpeed, setPlaybackSpeed])

  // Pausar simulación al salir de `active` o al cambiar de ruta
  useEffect(() => {
    if (mode !== 'active') {
      pausePlayback()
      const map = currentMap()
      if (map) {
        setNav2dFigure(map, null)
        clearUnifiedFigure(map)
      }
    }
  }, [mode, activeRoute?.id, pausePlayback])

  // ── Pintar capas de ruta 2D/3D y marcadores `LabelOverlay` (respetando `styleEpoch`) ──
  const handleSelectMilestone = useCallback(
    (ms: RouteMilestone) => {
      if (!activeRoute) return
      const idx = Math.max(0, Math.min(activeRoute.steps.length - 1, ms.stepIndex))
      if (mode === 'active') {
        pausePlayback()
        useNavigationStore.getState().setActiveStepIndex(idx)
        seekPlayback(activeRoute.track.stepStartTimes[idx] ?? 0)
      } else {
        useNavigationStore.getState().setSelectedPreviewStepIndex(idx)
      }
      syncFloorContextForStep(idx, activeRoute)
      const map = currentMap()
      if (map) {
        focusStepCamera(map, ms.lngLat, {
          floor: ms.floor,
          is3d,
          gap: useIndoorGap.getState().gap,
          padding: currentPadding(mode === 'active' ? 'active' : 'planning'),
          reduceMotion,
        })
      }
    },
    [activeRoute, mode, pausePlayback, seekPlayback, syncFloorContextForStep, is3d, currentPadding, reduceMotion],
  )

  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0) return

    const showRoute = (mode === 'planning' || mode === 'active') && activeRoute !== null
    if (!showRoute) {
      removeRouteLayers(map)
      removeIndoorRouteLayers(map)
      return
    }

    setNavRouteData(map, activeRoute, { activeFloor, is3d, dark })
    syncRouteMilestoneOverlay(map, activeRoute, {
      is3d,
      gap,
      liftM: lift,
      dark,
      originIsGps: origin?.kind === 'gps',
      onSelectMilestone: handleSelectMilestone,
    })

    const hasIndoorSegments = activeRoute.segments.some(
      (s) => s.environment !== 'outdoor' || s.floor !== null,
    )
    if (is3d && hasIndoorSegments) {
      ensureIndoorRouteLayers(map)
      setUnifiedIndoorRouteData(map, activeRoute, { gap, liftM: lift, dark, activeFloor })
    } else {
      removeIndoorRouteLayers(map)
    }
  }, [
    mode,
    activeRoute,
    activeFloor,
    is3d,
    dark,
    gap,
    lift,
    epoch,
    origin?.kind,
    handleSelectMilestone,
  ])

  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || !is3d || !activeRoute) return
    setIndoorRouteActiveLevel(map, activeFloor)
  }, [activeFloor, is3d, activeRoute, epoch])

  // Auto-encuadre al entrar en `planning` o cambiar la ruta activa.
  // Marcamos `lastFittedRouteKeyRef` solo dentro del rAF para que un re-render
  // temprano que cancele el frame no deje la ruta nueva sin encuadrar.
  const lastFittedRouteKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (mode !== 'planning' || !activeRoute) {
      if (mode === 'idle') lastFittedRouteKeyRef.current = null
      return
    }
    const key = `${activeRoute.id}|${isDesktop ? 'd' : 'm'}`
    if (lastFittedRouteKeyRef.current === key) return

    const map = currentMap()
    if (!map) return
    const raf = requestAnimationFrame(() => {
      lastFittedRouteKeyRef.current = key
      fitRouteBounds(map, activeRoute, currentPadding('planning'), {
        reduceMotion,
        is3d,
        gap: useIndoorGap.getState().gap,
      })
    })
    return () => cancelAnimationFrame(raf)
  }, [mode, activeRoute, isDesktop, currentPadding, reduceMotion, is3d])

  // Al iniciar `active`, enfocar el primer paso y sincronizar su planta
  useEffect(() => {
    if (mode !== 'active' || !activeRoute) return
    followStateRef.current = newFollowState()
    lastPoseStepRef.current = 0
    lastPoseFloorRef.current = null
    syncFloorContextForStep(0, activeRoute)
    const first = activeRoute.steps[0]
    const map = currentMap()
    if (map && first) {
      focusStepCamera(map, first.lngLat, {
        floor: first.level,
        is3d,
        gap: useIndoorGap.getState().gap,
        padding: currentPadding('active'),
        reduceMotion,
      })
    }
    // Solo al entrar en `active` con la ruta actual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, activeRoute?.id])

  // Escuchar gestos del mapa para soltar `followCamera` y rastrear brújula
  useEffect(() => {
    if (mode !== 'active') return
    const map = currentMap()
    if (!map) return
    const release = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) useNavigationStore.getState().setFollowCamera(false)
    }
    const syncBearing = () => setBearing(map.getBearing())
    syncBearing()
    map.on('dragstart', release)
    map.on('rotatestart', release)
    map.on('zoomstart', release)
    map.on('rotate', syncBearing)
    return () => {
      map.off('dragstart', release)
      map.off('rotatestart', release)
      map.off('zoomstart', release)
      map.off('rotate', syncBearing)
    }
  }, [mode, epoch])

  // ── Síntesis de voz opcional en `active` ──
  const safeActiveStepIndex =
    activeRoute && activeRoute.steps.length > 0
      ? Math.max(0, Math.min(activeRoute.steps.length - 1, activeStepIndex))
      : 0
  const currentActiveStep = activeRoute?.steps[safeActiveStepIndex] ?? null
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') return
    if (mode !== 'active' || !voiceEnabled || !currentActiveStep) {
      window.speechSynthesis.cancel()
      return
    }
    const spoken = currentActiveStep.detail
      ? `${currentActiveStep.text}. ${currentActiveStep.detail}`
      : currentActiveStep.text
    const utterance = new SpeechSynthesisUtterance(spoken)
    utterance.lang = i18n.language.startsWith('en') ? 'en-US' : 'es-CL'
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utterance)
  }, [mode, voiceEnabled, currentActiveStep, i18n.language])

  // ── Acciones de usuario ──
  const handleExit = useCallback(
    (restorePin = false) => {
      pausePlayback()
      const restoredPinId = useNavigationStore.getState().exitNavigation(restorePin)
      cleanupMapArtifacts()
      if (restoredPinId) {
        useUIStore.getState().selectPin(restoredPinId)
      }
    },
    [pausePlayback, cleanupMapArtifacts],
  )

  const handleSelectPreviewStep = useCallback(
    (stepIndex: number) => {
      if (!activeRoute) return
      const step = activeRoute.steps[stepIndex]
      if (!step) return
      useNavigationStore.getState().setSelectedPreviewStepIndex(stepIndex)
      syncFloorContextForStep(stepIndex, activeRoute)
      const map = currentMap()
      if (map) {
        focusStepCamera(map, step.lngLat, {
          floor: step.level,
          is3d,
          gap: useIndoorGap.getState().gap,
          padding: currentPadding('planning'),
          reduceMotion,
        })
      }
    },
    [activeRoute, syncFloorContextForStep, is3d, currentPadding, reduceMotion],
  )

  const goToActiveStep = useCallback(
    (nextIndex: number) => {
      if (!activeRoute) return
      const clamped = Math.max(0, Math.min(activeRoute.steps.length - 1, nextIndex))
      pausePlayback()
      useNavigationStore.getState().setActiveStepIndex(clamped)
      useNavigationStore.getState().setFollowCamera(true)
      followStateRef.current = newFollowState()
      lastPoseStepRef.current = clamped
      syncFloorContextForStep(clamped, activeRoute)

      const step = activeRoute.steps[clamped]
      const map = currentMap()
      if (map && step) {
        focusStepCamera(map, step.lngLat, {
          floor: step.level,
          is3d,
          gap: useIndoorGap.getState().gap,
          padding: currentPadding('active'),
          reduceMotion,
        })
      }
      seekPlayback(activeRoute.track.stepStartTimes[clamped] ?? 0)
    },
    [activeRoute, pausePlayback, syncFloorContextForStep, is3d, currentPadding, reduceMotion, seekPlayback],
  )

  const handleUseIndoorTail = useCallback(
    (handoff: ExternalHandoff) => {
      const destFacId =
        destination && destination.kind !== 'gps' ? destination.facultyId : null

      // La entrada de handoff vive en el umbral exterior de la facultad: dejamos
      // `buildingId: null` y `floor: null` para que el motor entre por el portal
      // real sin teletransportarse dentro de un edificio interior (ej. CK).
      useNavigationStore.getState().setEndpoint('origin', {
        kind: 'coord',
        label: handoff.entranceTitle,
        subtitle: handoff.entranceAddress ?? undefined,
        lat: handoff.entranceLngLat[1],
        lng: handoff.entranceLngLat[0],
        facultyId: destFacId,
        buildingId: null,
        floor: null,
      })
    },
    [destination],
  )

  const handleRequestLocation = useCallback(() => {
    if (!requestLocation) return
    void requestLocation().catch(() => {
      useUIStore.getState().showToast(t('map.locationFailed', 'No se pudo obtener tu ubicación.'))
    })
  }, [requestLocation, t])

  // Pisos disponibles para el menú rápido en modo `active`
  const availableFloors = useMemo(() => {
    const facId =
      currentActiveStep?.facultyId ?? activeFacultyId ?? activeRoute?.touchedFacultyIds[0] ?? null
    if (!facId) return []
    return facultyLevels(mapping, facId).map((l) => ({ level: l.level, label: l.label }))
  }, [currentActiveStep?.facultyId, activeFacultyId, activeRoute?.touchedFacultyIds, mapping])

  // Telemetría restante en `active`
  const { remainingSeconds, remainingMeters, progressRatio } = useMemo(() => {
    if (!activeRoute) {
      return { remainingSeconds: 0, remainingMeters: 0, progressRatio: 0 }
    }
    const dur = activeRoute.track.duration
    if (playback.playing && dur > 0) {
      const ratio = Math.max(0, Math.min(1, playback.t / dur))
      return {
        progressRatio: ratio,
        remainingSeconds: Math.round(activeRoute.durationSeconds * (1 - ratio)),
        remainingMeters: Math.round(activeRoute.distanceMeters * (1 - ratio)),
      }
    }
    const steps = activeRoute.steps
    const total = Math.max(1, steps.length)
    const ratio = total <= 1 ? 1 : safeActiveStepIndex / (total - 1)
    let remSec = 0
    let remM = 0
    for (let i = safeActiveStepIndex; i < steps.length; i++) {
      remSec += steps[i].durationSeconds
      remM += steps[i].meters
    }
    return {
      progressRatio: ratio,
      remainingSeconds: Math.round(remSec),
      remainingMeters: Math.round(remM),
    }
  }, [activeRoute, playback.playing, playback.t, safeActiveStepIndex])

  if (mode === 'idle') return null

  const headerProps = {
    origin,
    destination,
    profile,
    fastestRoute: comparison?.fastest ?? null,
    accessibleRoute: comparison?.accessible ?? null,
    accessibleFallback: comparison?.accessibleFallback ?? null,
    hasGpsFix: stableGps !== null || (origin?.kind === 'gps' && origin.lat !== undefined),
    isComputing: routerLoading,
    onBack: () => handleExit(true),
    onPickOrigin: () => useNavigationStore.getState().openEndpointPicker('origin', 'search'),
    onPickDestination: () =>
      useNavigationStore.getState().openEndpointPicker('destination', 'search'),
    onSwap: () => useNavigationStore.getState().swapEndpoints(),
    onSelectProfile: (p: 'fastest' | 'accessible') =>
      useNavigationStore.getState().setProfile(p),
  }

  // ── Estado: Selector de punto (`picking-endpoint`) ──
  if (mode === 'picking-endpoint') {
    const field = pickingField ?? 'destination'
    if (pickingSubMode === 'map') {
      return (
        <div className="nav-shell pointer-events-none absolute inset-0 z-30">
          <MapEndpointReticle
            field={field}
            onConfirm={(ep) => useNavigationStore.getState().setEndpoint(field, ep)}
            onCancel={() => useNavigationStore.getState().openEndpointPicker(field, 'search')}
          />
        </div>
      )
    }

    const otherEnd = field === 'origin' ? destination : origin
    return (
      <div className="nav-shell pointer-events-none absolute inset-0 z-30">
        <EndpointPicker
          field={field}
          isDesktop={isDesktop}
          pins={pins}
          favoriteIds={favoriteIds}
          userLocation={userLocation}
          referenceLocation={endpointLatLng(otherEnd, userLocation)}
          onSelect={(ep) => useNavigationStore.getState().setEndpoint(field, ep)}
          onPickOnMap={() => useNavigationStore.getState().openEndpointPicker(field, 'map')}
          onRequestLocation={requestLocation}
          onClose={() => useNavigationStore.getState().closeEndpointPicker()}
        />
      </div>
    )
  }

  // ── Estado: Planificador / Vista previa (`planning`) ──
  if (mode === 'planning') {
    return (
      <div className="nav-shell pointer-events-none absolute inset-0 z-30">
        {!isDesktop && (
          <PlannerHeader {...headerProps} variant="floating" headerRef={mobileHeaderRef} />
        )}
        <PlannerSheet
          isDesktop={isDesktop}
          headerProps={headerProps}
          headerTopOffset={headerHeight}
          profile={profile}
          comparison={comparison}
          activeRoute={activeRoute}
          isLoading={routerLoading}
          hasGpsFix={stableGps !== null || (origin?.kind === 'gps' && origin.lat !== undefined)}
          originIsGps={origin?.kind === 'gps'}
          selectedStepIndex={selectedPreviewStepIndex}
          sheetRef={mobileSheetRef}
          leftPanelRef={leftPanelRef}
          onStartNavigation={() => useNavigationStore.getState().startNavigation()}
          onSelectStep={handleSelectPreviewStep}
          onSelectProfile={(p) => useNavigationStore.getState().setProfile(p)}
          onRequestLocation={handleRequestLocation}
          onPickOrigin={() => useNavigationStore.getState().openEndpointPicker('origin', 'search')}
          onUseIndoorTail={handleUseIndoorTail}
        />
      </div>
    )
  }

  // ── Estado: Navegación Activa (`active`) ──
  if (!activeRoute || !currentActiveStep) {
    return (
      <div className="nav-shell pointer-events-none absolute inset-0 z-30">
        {!isDesktop && (
          <PlannerHeader {...headerProps} variant="floating" headerRef={mobileHeaderRef} />
        )}
        <PlannerSheet
          isDesktop={isDesktop}
          headerProps={headerProps}
          headerTopOffset={headerHeight}
          profile={profile}
          comparison={comparison}
          activeRoute={activeRoute}
          isLoading={routerLoading}
          hasGpsFix={stableGps !== null}
          originIsGps={origin?.kind === 'gps'}
          selectedStepIndex={selectedPreviewStepIndex}
          sheetRef={mobileSheetRef}
          leftPanelRef={leftPanelRef}
          onStartNavigation={() => useNavigationStore.getState().startNavigation()}
          onSelectStep={handleSelectPreviewStep}
          onSelectProfile={(p) => useNavigationStore.getState().setProfile(p)}
          onRequestLocation={handleRequestLocation}
          onPickOrigin={() => useNavigationStore.getState().openEndpointPicker('origin', 'search')}
          onUseIndoorTail={handleUseIndoorTail}
        />
      </div>
    )
  }

  const nextStep = activeRoute.steps[safeActiveStepIndex + 1] ?? null

  return (
    <div className="nav-shell pointer-events-none absolute inset-0 z-30">
      <ActiveManeuverBanner
        step={currentActiveStep}
        nextStep={nextStep}
        profile={profile}
        stepIndex={safeActiveStepIndex}
        totalSteps={activeRoute.steps.length}
        bannerRef={activeBannerRef}
        onPrevStep={() => goToActiveStep(safeActiveStepIndex - 1)}
        onNextStep={() => goToActiveStep(safeActiveStepIndex + 1)}
      />

      <ActiveMapControls
        viewMode={viewMode}
        voiceEnabled={voiceEnabled}
        followCamera={followCamera}
        activeFloor={activeFloor}
        availableFloors={availableFloors}
        bearing={bearing}
        mobileTopOffset={activeBannerBottom}
        onToggleViewMode={() => useUIStore.getState().setViewMode(viewMode === '3d' ? '2d' : '3d')}
        onToggleVoice={() => useNavigationStore.getState().setVoiceEnabled(!voiceEnabled)}
        onRecenter={() => {
          useNavigationStore.getState().setFollowCamera(true)
          followStateRef.current = newFollowState()
          const map = currentMap()
          if (map && currentActiveStep) {
            focusStepCamera(map, currentActiveStep.lngLat, {
              floor: currentActiveStep.level,
              is3d,
              gap: useIndoorGap.getState().gap,
              padding: currentPadding('active'),
              reduceMotion,
            })
          }
        }}
        onOverview={() => {
          const map = currentMap()
          if (map) {
            useNavigationStore.getState().setFollowCamera(false)
            fitRouteBounds(map, activeRoute, currentPadding('active'), {
              reduceMotion,
              is3d,
              gap: useIndoorGap.getState().gap,
            })
          }
        }}
        onSelectFloor={(lvl) => useUIStore.getState().setActiveFloor(lvl)}
        onResetNorth={() => {
          currentMap()?.easeTo({ bearing: 0, duration: reduceMotion ? 0 : 350 })
        }}
      />

      <ActiveBottomBar
        profile={profile}
        steps={activeRoute.steps}
        stepIndex={safeActiveStepIndex}
        progressRatio={progressRatio}
        remainingSeconds={remainingSeconds}
        remainingMeters={remainingMeters}
        playing={playback.playing}
        speed={simSpeed}
        barRef={activeBottomRef}
        onPrevStep={() => goToActiveStep(safeActiveStepIndex - 1)}
        onNextStep={() => goToActiveStep(safeActiveStepIndex + 1)}
        onSelectStep={goToActiveStep}
        onTogglePlay={() => {
          if (playback.playing) {
            playback.pause()
          } else {
            useNavigationStore.getState().setFollowCamera(true)
            followStateRef.current = newFollowState()
            playback.play()
          }
        }}
        onToggleSpeed={() => setSimSpeed((s) => (s === 1 ? 3 : 1))}
        onExit={() => handleExit(false)}
      />
    </div>
  )
}

export default NavigationShell
