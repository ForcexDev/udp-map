import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  PHOTOS_BUCKET: 'pin-photos',
}))

vi.mock('maplibre-gl', () => ({
  MercatorCoordinate: {
    fromLngLat: ([lng, lat]: [number, number], altitude = 0) => ({ x: lng, y: lat, z: altitude }),
  },
}))

import '@/shared/lib/i18n'
import { markMapStyleLoaded, publishMap } from '@/shared/lib/mapInstance'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { DraggableBottomSheet } from '@/shared/ui/DraggableBottomSheet'
import type {
  ComputedRoute,
  NavEndpoint,
  RouteComparison,
  UnifiedPose,
} from '@/shared/utils/routing'
import { ActiveManeuverBanner } from './ActiveManeuverBanner'
import { NavigationShell } from './NavigationShell'
import {
  ensureNavRouteLayers,
  fitRouteBounds,
  removeRouteLayers,
  ROUTE_LAYER_IDS,
  ROUTE_SOURCE_IDS,
  routeColors,
  setNavRouteData,
} from './routeLayers'

// Mock del hook `useUnifiedRouter` para controlar comparaciones exactas en pruebas UI
const mockComputeComparison = vi.fn<(...args: unknown[]) => RouteComparison>()

vi.mock('./useUnifiedRouter', async () => {
  const actual = await vi.importActual<typeof import('./useUnifiedRouter')>('./useUnifiedRouter')
  return {
    ...actual,
    useUnifiedRouter: () => ({
      router: { computeComparison: mockComputeComparison },
      isLoading: false,
      streetGraphLoaded: true,
    }),
  }
})

// ── Fábricas de datos de prueba ─────────────────────────────────────────────

function makeRoute(overrides: Partial<ComputedRoute> = {}): ComputedRoute {
  const steps = overrides.steps ?? [
    {
      index: 0,
      icon: 'depart',
      environment: 'outdoor',
      text: 'Camina hacia el sur por Av. Ejército',
      detail: 'Avanza 85 m',
      meters: 85,
      durationSeconds: 65,
      level: null,
      buildingId: null,
      buildingName: null,
      facultyId: null,
      lngLat: [-70.6612, -33.4522],
      segmentIndices: [0],
      fromTime: 0,
      toTime: 65,
      approximate: false,
    },
    {
      index: 1,
      icon: 'entrance',
      environment: 'transition',
      text: 'Entra a E441 por Entrada Principal FIC',
      detail: 'Avanza 10 m',
      meters: 10,
      durationSeconds: 12,
      level: 1,
      buildingId: 'b-e441',
      buildingName: 'E441',
      facultyId: 'ingenieria',
      lngLat: [-70.661, -33.4527],
      segmentIndices: [1],
      fromTime: 65,
      toTime: 77,
      approximate: false,
    },
    {
      index: 2,
      icon: 'arrive',
      environment: 'indoor',
      text: 'Llegaste a Sala 204',
      detail: 'E441 · P2',
      meters: 0,
      durationSeconds: 0,
      level: 2,
      buildingId: 'b-e441',
      buildingName: 'E441',
      facultyId: 'ingenieria',
      lngLat: [-70.6609, -33.4528],
      segmentIndices: [1],
      fromTime: 77,
      toTime: 77,
      approximate: false,
    },
  ]

  const sample = (t: number): UnifiedPose => {
    const idx = t >= 77 ? 2 : t >= 65 ? 1 : 0
    return {
      lngLat: steps[idx]?.lngLat ?? [-70.661, -33.4527],
      z: 0,
      level: steps[idx]?.level ?? 1,
      facultyId: steps[idx]?.facultyId ?? 'ingenieria',
      buildingId: steps[idx]?.buildingId ?? 'b-e441',
      headingDeg: 180,
      segmentIndex: idx === 0 ? 0 : 1,
      stepIndex: idx,
      mode: 'walk',
      still: false,
    }
  }

  return {
    id: 'route-test-1',
    profile: 'fastest',
    status: 'ok',
    originLabel: 'Tu ubicación',
    destinationLabel: 'Sala 204',
    distanceMeters: 140,
    outdoorMeters: 90,
    indoorMeters: 50,
    durationSeconds: 180,
    floorsTraversed: 1,
    segments: [
      {
        id: 'seg-0',
        index: 0,
        environment: 'outdoor',
        mode: 'walk',
        layerSource: 'osm',
        confidence: 'mapped',
        facultyId: null,
        buildingId: null,
        floor: null,
        toFloor: null,
        streetName: 'Av. Ejército',
        areaName: null,
        coordinates: [
          [-70.6612, -33.4522],
          [-70.661, -33.4527],
        ],
        distanceMeters: 90,
        durationSeconds: 70,
        stepFree: true,
        approximate: false,
      },
      {
        id: 'seg-1',
        index: 1,
        environment: 'indoor',
        mode: 'walk',
        layerSource: 'synthetic',
        confidence: 'synthetic',
        facultyId: 'ingenieria',
        buildingId: 'b-e441',
        floor: 2,
        toFloor: null,
        streetName: null,
        areaName: 'Pasillo P2',
        coordinates: [
          [-70.661, -33.4527],
          [-70.6609, -33.4528],
        ],
        distanceMeters: 50,
        durationSeconds: 40,
        stepFree: true,
        approximate: false,
      },
    ],
    milestones: [
      {
        id: 'ms-origin',
        kind: 'origin',
        lngLat: [-70.6612, -33.4522],
        facultyId: null,
        buildingId: null,
        floor: null,
        label: 'Tu ubicación',
        verified: true,
        stepIndex: 0,
      },
      {
        id: 'ms-ent',
        kind: 'entrance',
        lngLat: [-70.661, -33.4527],
        facultyId: 'ingenieria',
        buildingId: 'b-e441',
        floor: 1,
        label: 'Entrada E441',
        verified: true,
        stepIndex: 1,
      },
      {
        id: 'ms-dest',
        kind: 'destination',
        lngLat: [-70.6609, -33.4528],
        facultyId: 'ingenieria',
        buildingId: 'b-e441',
        floor: 2,
        label: 'Sala 204',
        verified: true,
        stepIndex: 2,
      },
    ],
    steps,
    stages: [
      {
        kind: 'outdoor',
        label: 'Av. Ejército',
        floor: null,
        lngLat: [-70.6612, -33.4522],
        stepIndex: 0,
      },
      {
        kind: 'entrance',
        label: 'Entrada E441',
        hasRamp: true,
        floor: 1,
        buildingId: 'b-e441',
        facultyId: 'ingenieria',
        lngLat: [-70.661, -33.4527],
        stepIndex: 1,
      },
      {
        kind: 'arrive',
        label: 'Sala 204',
        floor: 2,
        buildingId: 'b-e441',
        facultyId: 'ingenieria',
        lngLat: [-70.6609, -33.4528],
        stepIndex: 2,
      },
    ],
    accessibility: {
      fullyStepFree: true,
      usesElevator: false,
      usesRamp: true,
      usesStairs: false,
      usesUnverifiedInfra: false,
      issues: [],
    },
    shortcutLabel: 'Atajo por Patio FIC',
    bestEntrance: {
      lat: -33.4527,
      lng: -70.661,
      label: 'Entrada E441',
      hasRamp: true,
    },
    touchedFacultyIds: ['ingenieria'],
    touchedBuildingIds: ['b-e441'],
    microaddress: null,
    geojson: {
      lines: { type: 'FeatureCollection', features: [] },
      milestones: { type: 'FeatureCollection', features: [] },
      bounds: [
        [-70.6612, -33.4528],
        [-70.6609, -33.4522],
      ],
    },
    track: {
      duration: 77,
      stepStartTimes: [0, 65, 77],
      sample,
    },
    ...overrides,
  }
}

function createMockMap() {
  const sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>()
  const layers = new Map<string, Record<string, unknown>>()
  const images = new Set<string>()
  const canvasContainer = document.createElement('div')

  const map = {
    getSource: vi.fn((id: string) => sources.get(id)),
    addSource: vi.fn((id: string) => {
      sources.set(id, { setData: vi.fn() })
    }),
    removeSource: vi.fn((id: string) => {
      sources.delete(id)
    }),
    getLayer: vi.fn((id: string) => layers.get(id)),
    addLayer: vi.fn((spec: { id: string }) => {
      layers.set(spec.id, spec)
    }),
    removeLayer: vi.fn((id: string) => {
      layers.delete(id)
    }),
    setPaintProperty: vi.fn(),
    setFilter: vi.fn(),
    hasImage: vi.fn((id: string) => images.has(id)),
    addImage: vi.fn((id: string) => {
      images.add(id)
    }),
    getStyle: vi.fn(() => ({ layers: [...layers.values()] })),
    getCanvasContainer: vi.fn(() => canvasContainer),
    getCanvas: vi.fn(() => ({ clientWidth: 400, clientHeight: 800 })),
    triggerRepaint: vi.fn(),
    fitBounds: vi.fn(),
    cameraForBounds: vi.fn(() => ({ center: [-70.661, -33.4525], zoom: 18, bearing: 0 })),
    jumpTo: vi.fn(),
    easeTo: vi.fn(),
    getBearing: vi.fn(() => 0),
    getPitch: vi.fn(() => 0),
    getZoom: vi.fn(() => 18),
    getCenter: vi.fn(() => ({ lng: -70.661, lat: -33.4527 })),
    setCenterElevation: vi.fn(),
    setCenterClampedToGround: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  }

  return { map: map as unknown as MapLibreMap, raw: map, sources, layers }
}

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const ORIGIN_EP: NavEndpoint = {
  kind: 'pin',
  pinId: 'fic-entrada-1',
  label: 'Entrada Principal FIC',
  lat: -33.4522,
  lng: -70.6612,
  facultyId: 'ingenieria',
  buildingId: null,
  floor: 1,
}

const DEST_EP: NavEndpoint = {
  kind: 'pin',
  pinId: 'e441-s204',
  label: 'Sala 204',
  lat: -33.4528,
  lng: -70.6609,
  facultyId: 'ingenieria',
  buildingId: 'b-e441',
  floor: 2,
}

// ── Pruebas ─────────────────────────────────────────────────────────────────

describe('routeLayers', () => {
  it('devuelve colores distintos por perfil y tema claro/oscuro', () => {
    expect(routeColors('fastest', false).fill).toBe('#C22B38')
    expect(routeColors('fastest', true).fill).toBe('#E54553')
    expect(routeColors('accessible', false).fill).toBe('#2563EB')
    expect(routeColors('accessible', true).fill).toBe('#3B82F6')
  })

  it('crea, actualiza y limpia completamente todas las capas y fuentes en MapLibre', () => {
    const { map, sources, layers } = createMockMap()
    const route = makeRoute()

    ensureNavRouteLayers(map, 'fastest', false)
    for (const id of Object.values(ROUTE_SOURCE_IDS)) {
      expect(sources.has(id)).toBe(true)
    }
    for (const id of Object.values(ROUTE_LAYER_IDS)) {
      expect(layers.has(id)).toBe(true)
    }

    setNavRouteData(map, route, { activeFloor: 2, is3d: false, dark: false })
    expect(sources.get(ROUTE_SOURCE_IDS.active)?.setData).toHaveBeenCalled()

    removeRouteLayers(map)
    for (const id of Object.values(ROUTE_LAYER_IDS)) {
      expect(layers.has(id)).toBe(false)
    }
    for (const id of Object.values(ROUTE_SOURCE_IDS)) {
      expect(sources.has(id)).toBe(false)
    }
  })

  it('fitRouteBounds respeta reduceMotion en 2D y elevación en 3D', () => {
    const { map, raw } = createMockMap()
    const route = makeRoute()

    fitRouteBounds(map, route, { top: 140, bottom: 240, left: 28, right: 28 }, {
      reduceMotion: true,
      is3d: false,
    })
    expect(raw.fitBounds).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ duration: 0, maxZoom: 19.5 }),
    )

    fitRouteBounds(map, route, { top: 44, bottom: 44, left: 424, right: 76 }, {
      reduceMotion: false,
      is3d: true,
      gap: 0,
    })
    expect(raw.jumpTo).toHaveBeenCalledWith(expect.objectContaining({ elevation: 0 }))
  })
})

describe('NavigationShell, PlannerSheet y ActiveManeuverBanner', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useNavigationStore.getState().exitNavigation(false)
    useUIStore.getState().setViewMode('2d')
    useUIStore.getState().setActiveMappingFaculty(null)
    useUIStore.getState().setIndoorNavFaculty(null)
  })

  afterEach(() => {
    publishMap(null)
  })

  it('no renderiza nada en estado idle', () => {
    const { container } = renderWithQuery(<NavigationShell />)
    expect(container.firstChild).toBeNull()
  })

  it('renderiza planning con etapas, atajo y cambia entre fastest y accessible', () => {
    const fastest = makeRoute({ id: 'r-fast', profile: 'fastest', durationSeconds: 180 })
    const accessible = makeRoute({
      id: 'r-acc',
      profile: 'accessible',
      durationSeconds: 240,
      distanceMeters: 175,
      accessibility: {
        fullyStepFree: true,
        usesElevator: true,
        usesRamp: true,
        usesStairs: false,
        usesUnverifiedInfra: false,
        issues: [],
      },
    })

    mockComputeComparison.mockReturnValue({
      fastest,
      accessible,
      accessibleFallback: null,
      externalHandoff: null,
      indoorTailRoute: null,
      outOfCoverage: false,
      crossCampus: false,
      diff: {
        samePath: false,
        extraSeconds: 60,
        extraMeters: 35,
        usesElevator: true,
        usesRamp: true,
        summaryKey: 'usesElevatorAndRamp',
      },
      computeTimeMs: 1.4,
    })

    act(() => {
      useNavigationStore.getState().openDirectionsTo(DEST_EP, { origin: ORIGIN_EP })
    })

    renderWithQuery(<NavigationShell />)

    expect(screen.getByText('Entrada Principal FIC')).toBeInTheDocument()
    expect(screen.getAllByText('Sala 204').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Atajo por Patio FIC')).toBeInTheDocument()
    expect(screen.getByText('140 m')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Iniciar recorrido/i })).toBeInTheDocument()

    // Cambiar al perfil Sin escaleras
    const accBtn = screen.getByRole('button', { name: /Sin escaleras/i })
    fireEvent.click(accBtn)

    expect(useNavigationStore.getState().profile).toBe('accessible')
    expect(screen.getByText('Ruta libre de escaleras verificada')).toBeInTheDocument()
    expect(screen.getByText('175 m')).toBeInTheDocument()
  })

  it('muestra advertencia honesta cuando no hay ascensor y permite volver a ruta a pie', () => {
    const fastest = makeRoute({ id: 'r-fast', profile: 'fastest', durationSeconds: 150 })
    const degraded = makeRoute({
      id: 'r-acc-fallback',
      profile: 'accessible',
      status: 'degraded-barriers',
      durationSeconds: 180,
      accessibility: {
        fullyStepFree: false,
        usesElevator: false,
        usesRamp: false,
        usesStairs: true,
        usesUnverifiedInfra: false,
        warningKey: 'wayfinder.v2.barrierNoElevator',
        issues: [
          {
            severity: 'blocking',
            code: 'no-elevator-for-floor',
            buildingId: 'b-ck',
            buildingName: 'CK',
            facultyId: 'ingenieria',
            floor: 2,
            messageKey: 'wayfinder.v2.barrierNoElevator',
            messageVars: { building: 'CK', floor: 2 },
            fallbackText: 'CK no tiene ascensor ni rampa registrada hasta el piso 2',
          },
        ],
      },
    })

    mockComputeComparison.mockReturnValue({
      fastest,
      accessible: null,
      accessibleFallback: degraded,
      externalHandoff: null,
      indoorTailRoute: null,
      outOfCoverage: false,
      crossCampus: false,
      diff: {
        samePath: false,
        extraSeconds: 0,
        extraMeters: 0,
        usesElevator: false,
        usesRamp: false,
        summaryKey: 'blocked',
      },
      computeTimeMs: 1.8,
    })

    act(() => {
      useNavigationStore.getState().openDirectionsTo(DEST_EP, { origin: ORIGIN_EP })
      useNavigationStore.getState().setProfile('accessible')
    })

    renderWithQuery(<NavigationShell />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'CK no tiene ascensor ni rampa registrada hasta el piso 2',
    )

    fireEvent.click(screen.getByRole('button', { name: /Ver ruta a pie/i }))
    expect(useNavigationStore.getState().profile).toBe('fastest')
  })

  it('renderiza externalHandoff con botón Google Maps, Apple Maps, Metro cercano y elegir partida', () => {
    const googleUrl =
      'https://www.google.com/maps/dir/?api=1&destination=-33.452700%2C-70.661000&travelmode=transit'
    mockComputeComparison.mockReturnValue({
      fastest: null,
      accessible: null,
      accessibleFallback: null,
      externalHandoff: {
        reason: 'cross-campus',
        entranceTitle: 'Entrada Principal FIC',
        entranceAddress: 'Av. Ejército Libertador 441',
        entranceLngLat: [-70.661, -33.4527],
        entranceHasRamp: true,
        straightLineMeters: 7800,
        travelMode: 'transit',
        googleMapsUrl: googleUrl,
        appleMapsUrl: 'https://maps.apple.com/?daddr=-33.452700%2C-70.661000&dirflg=r',
        nearestMetro: {
          station: {
            id: 'toesca',
            name: 'Metro Toesca',
            lines: ['L2'],
            lat: -33.45297,
            lng: -70.65859,
          },
          distanceMeters: 240,
        },
      },
      indoorTailRoute: makeRoute({ id: 'r-tail', distanceMeters: 45, durationSeconds: 60 }),
      outOfCoverage: false,
      crossCampus: true,
      diff: {
        samePath: false,
        extraSeconds: 0,
        extraMeters: 0,
        usesElevator: false,
        usesRamp: false,
        summaryKey: 'blocked',
      },
      computeTimeMs: 0.9,
    })

    act(() => {
      useNavigationStore.getState().openDirectionsTo(DEST_EP, { origin: { kind: 'gps' } })
    })

    renderWithQuery(<NavigationShell userLocation={{ lat: -33.39337, lng: -70.61283 }} />)

    expect(screen.getByText('Viaje entre campus UDP')).toBeInTheDocument()
    const gmapsLink = screen.getByRole('link', { name: /Google Maps/i })
    expect(gmapsLink).toHaveAttribute('href', googleUrl)
    expect(screen.getByRole('link', { name: /Apple Maps/i })).toBeInTheDocument()
    expect(screen.getByText('Metro Toesca')).toBeInTheDocument()

    // Tocar «Elegir partida en el campus» abre el selector de origen
    fireEvent.click(screen.getByRole('button', { name: /Elegir partida en el campus/i }))
    expect(useNavigationStore.getState().mode).toBe('picking-endpoint')
    expect(useNavigationStore.getState().pickingField).toBe('origin')
  })

  it('recorre el ciclo completo planning -> active -> idle y limpia el mapa al salir', async () => {
    const { map, raw } = createMockMap()
    publishMap(map)
    markMapStyleLoaded()

    const fastest = makeRoute({ id: 'r-cycle', profile: 'fastest' })
    mockComputeComparison.mockReturnValue({
      fastest,
      accessible: fastest,
      accessibleFallback: null,
      externalHandoff: null,
      indoorTailRoute: null,
      outOfCoverage: false,
      crossCampus: false,
      diff: {
        samePath: true,
        extraSeconds: 0,
        extraMeters: 0,
        usesElevator: false,
        usesRamp: true,
        summaryKey: 'same',
      },
      computeTimeMs: 1.1,
    })

    act(() => {
      useNavigationStore.getState().openDirectionsTo(DEST_EP, { origin: ORIGIN_EP })
    })

    renderWithQuery(<NavigationShell />)

    // 1. planning -> active
    fireEvent.click(screen.getByRole('button', { name: /Iniciar recorrido/i }))
    expect(useNavigationStore.getState().mode).toBe('active')

    // Verifica banner activo, píldora «Luego», stepper y controles 2D/3D
    expect(screen.getByText('Camina hacia el sur por Av. Ejército')).toBeInTheDocument()
    expect(screen.getByText(/Entra a E441 por Entrada Principal FIC/)).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()

    // Avanzar al paso 2
    fireEvent.click(screen.getByRole('button', { name: /Paso siguiente/i }))
    expect(useNavigationStore.getState().activeStepIndex).toBe(1)
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
    expect(useUIStore.getState().activeFacultyId).toBe('ingenieria')
    expect(useUIStore.getState().activeFloor).toBe(1)

    // Alternar velocidad 1× -> 3×
    const speedBtn = screen.getByRole('button', { name: /Velocidad 1×/i })
    fireEvent.click(speedBtn)
    expect(screen.getByText('3×')).toBeInTheDocument()

    // Alternar 2D -> 3D sin salir de la navegación
    fireEvent.click(screen.getByRole('button', { name: /Cambiar a vista 3D/i }))
    expect(useUIStore.getState().viewMode).toBe('3d')
    expect(useNavigationStore.getState().mode).toBe('active')

    // 2. active -> idle
    fireEvent.click(screen.getByRole('button', { name: /^Salir$/i }))
    await waitFor(() => {
      expect(useNavigationStore.getState().mode).toBe('idle')
    })
    expect(raw.setCenterElevation).toHaveBeenCalledWith(0)
    expect(raw.setCenterClampedToGround).toHaveBeenCalledWith(true)
    expect(useUIStore.getState().indoorNavFacultyId).toBeNull()
  })

  it('ActiveManeuverBanner avanza al tocar la píldora Luego', () => {
    const route = makeRoute()
    const onNext = vi.fn()
    const onPrev = vi.fn()

    render(
      <ActiveManeuverBanner
        step={route.steps[0]}
        nextStep={route.steps[1]}
        profile="fastest"
        stepIndex={0}
        totalSteps={route.steps.length}
        onPrevStep={onPrev}
        onNextStep={onNext}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /Luego/i }))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('DraggableBottomSheet con dismissible=false no cierra al bajar ni cae fuera de pantalla', () => {
    const onClose = vi.fn()
    render(
      <DraggableBottomSheet
        isOpen
        dismissible={false}
        peekRatio={0.4}
        initialStop="expanded"
        onClose={onClose}
        ariaLabel="Hoja prueba"
      >
        <div>Contenido de prueba</div>
      </DraggableBottomSheet>,
    )
    const aside = screen.getByLabelText('Hoja prueba')
    expect(screen.getByText('Contenido de prueba')).toBeInTheDocument()
    // En modo expandido nunca debe empujar con el antiguo fallback de 600 px
    expect(aside.style.transform).not.toContain('600px')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('muestra aviso de mismo lugar cuando comparison.sameLocation es true', () => {
    mockComputeComparison.mockReturnValue({
      fastest: null,
      accessible: null,
      accessibleFallback: null,
      externalHandoff: null,
      indoorTailRoute: null,
      outOfCoverage: false,
      crossCampus: false,
      sameLocation: true,
      diff: {
        samePath: false,
        extraSeconds: 0,
        extraMeters: 0,
        usesElevator: false,
        usesRamp: false,
        summaryKey: 'blocked',
      },
      computeTimeMs: 0.2,
    })

    act(() => {
      useNavigationStore.getState().openDirectionsTo(DEST_EP, { origin: DEST_EP })
    })

    renderWithQuery(<NavigationShell />)
    expect(screen.getByText('Ya estás en este lugar')).toBeInTheDocument()
  })

  it('oculta la barra deslizante en hojas no desplazables y la conserva en handoff externo con Google/Apple Maps primero', () => {
    // 1. Hoja de resumen de ruta en móvil (no desplazable): sin handle
    const { container, unmount } = render(
      <DraggableBottomSheet
        isOpen
        dismissible={false}
        draggable={false}
        onClose={() => {}}
        ariaLabel="Resumen fijo"
      >
        <div>Resumen compacto</div>
      </DraggableBottomSheet>,
    )
    expect(container.querySelector('[data-sheet-handle]')).toBeNull()
    unmount()

    // 2. Handoff externo: muestra barra deslizante, omite el texto introductorio y ubica Google/Apple Maps antes de la entrada
    mockComputeComparison.mockReturnValue({
      fastest: null,
      accessible: null,
      accessibleFallback: null,
      externalHandoff: {
        reason: 'out-of-coverage',
        straightLineMeters: 14_600,
        travelMode: 'transit',
        entranceTitle: 'Entrada Vergara 432',
        entranceAddress: 'Vergara 432',
        entranceLngLat: [-70.66154, -33.45268],
        entranceHasRamp: true,
        googleMapsUrl: 'https://www.google.com/maps/dir/?api=1',
        appleMapsUrl: 'https://maps.apple.com/?daddr=-33.45268,-70.66154',
        nearestMetro: {
          station: { id: 'toesca', name: 'Metro Toesca', lat: -33.454, lng: -70.661, lines: ['L2'] },
          distanceMeters: 276,
        },
      },
      indoorTailRoute: null,
      outOfCoverage: true,
      crossCampus: false,
      diff: {
        samePath: false,
        extraSeconds: 0,
        extraMeters: 0,
        usesElevator: false,
        usesRamp: false,
        summaryKey: 'blocked',
      },
      computeTimeMs: 0.3,
    })

    // Simular viewport móvil (`< 640px`): la hoja deslizable solo se monta en móvil
    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(() => false),
        }) as MediaQueryList,
    )

    try {
      act(() => {
        useNavigationStore.getState().openDirectionsTo(DEST_EP, { origin: { kind: 'gps', lat: -33.35, lng: -70.55 } })
      })

      const view = renderWithQuery(<NavigationShell />)
      expect(view.container.querySelector('[data-sheet-handle]')).not.toBeNull()
      expect(
        screen.queryByText(/Abre Google Maps o Apple Maps para llegar hasta la entrada/i),
      ).not.toBeInTheDocument()

      const googleLink = screen.getByRole('link', { name: /Google Maps/i })
      const entranceTitle = screen.getByText('Entrada Vergara 432')
      // Google Maps debe aparecer ANTES que Entrada Vergara 432 en el orden visual del DOM
      expect(
        googleLink.compareDocumentPosition(entranceTitle) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
      expect(screen.getByText('Vergara 432')).toBeInTheDocument()
    } finally {
      matchMediaSpy.mockRestore()
    }
  })
})
