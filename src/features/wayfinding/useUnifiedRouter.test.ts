import { createElement, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { demoDb } from '@/features/pins/demoStore'
import { STREET_FLAG, type NavEndpoint, type StreetGraphAsset } from '@/shared/utils/routing'

vi.mock('@/shared/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  PHOTOS_BUCKET: 'pin-photos',
}))

import {
  STREET_GRAPH_TIMEOUT_MS,
  loadStreetGraph,
  resetStreetGraphCache,
  useUnifiedRouter,
} from './useUnifiedRouter'

function makeMiniStreetGraphAsset(): StreetGraphAsset {
  const q = 1e5
  const oLng = Math.round(-70.665 * q)
  const oLat = Math.round(-33.455 * q)
  const coords: [number, number][] = [
    [-70.6619, -33.4535],
    [-70.6619, -33.452],
    [-70.6606, -33.4535],
    [-70.6606, -33.452],
  ]
  const n: number[] = []
  for (const [lng, lat] of coords) {
    n.push(Math.round(lng * q) - oLng, Math.round(lat * q) - oLat)
  }
  const e = [
    0,
    1,
    1660,
    STREET_FLAG.FOOTWAY,
    1,
    0,
    2,
    3,
    1660,
    STREET_FLAG.FOOTWAY,
    2,
    0,
    0,
    2,
    1200,
    STREET_FLAG.FOOTWAY,
    3,
    0,
  ]
  return {
    v: 1,
    q,
    generatedAt: '2026-12-29',
    highways: ['footway'],
    names: ['', 'Vergara', 'Avenida Ejército Libertador', 'Grajales'],
    zones: [
      {
        id: 'centro',
        bbox: [-70.6755, -33.463, -70.6435, -33.44],
        origin: [oLng, oLat],
        n,
        e,
        s: [],
        inc: [],
      },
    ],
  }
}

function makeWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children)
  }
}

function makeQueryClient(retry: boolean | number = 1) {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry,
        retryDelay: 10,
      },
    },
  })
}

function demoPinEp(id: string): NavEndpoint {
  const p = demoDb.pins.find((x) => x.id === id)
  if (!p) throw new Error(`Demo pin faltante: ${id}`)
  return {
    kind: 'pin',
    pinId: p.id,
    label: p.title,
    lat: p.lat,
    lng: p.lng,
    facultyId: p.faculty_id,
    buildingId: p.building_id,
    floor: p.floor,
    floorTo: p.floor_to ?? null,
    roomCode: p.room_code,
    categoryId: p.category_id,
    areaId: p.area_id,
  }
}

describe('useUnifiedRouter y loadStreetGraph', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    resetStreetGraphCache()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    globalThis.fetch = originalFetch
    resetStreetGraphCache()
  })

  it('resetea streetGraphPromise tras !res.ok o error de red y se recupera en el siguiente intento', async () => {
    const asset = makeMiniStreetGraphAsset()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Sin señal en subterráneo'))
      .mockResolvedValueOnce(new Response('Service Unavailable', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(asset), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    globalThis.fetch = fetchMock

    await expect(loadStreetGraph()).rejects.toThrow('Sin señal')
    await expect(loadStreetGraph()).rejects.toThrow('HTTP 503')

    const hydrated = await loadStreetGraph()
    expect(hydrated.nodeCount).toBe(4)

    // Una vez hidratado, la caché de módulo evita volver a llamar a fetch.
    const cached = await loadStreetGraph()
    expect(cached).toBe(hydrated)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('aborta fetch colgado a los 8.000 ms, limpia la caché y permite recuperación posterior', async () => {
    vi.useFakeTimers()
    const asset = makeMiniStreetGraphAsset()
    let seenSignal: AbortSignal | undefined

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce((_url, init) => {
        seenSignal = init?.signal ?? undefined
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
        })
      })
      .mockResolvedValueOnce(
        new Response(JSON.stringify(asset), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    globalThis.fetch = fetchMock

    const pending = loadStreetGraph()
    const rejection = expect(pending).rejects.toThrow(`Timeout (${STREET_GRAPH_TIMEOUT_MS} ms)`)

    await vi.advanceTimersByTimeAsync(STREET_GRAPH_TIMEOUT_MS)
    await rejection
    expect(seenSignal?.aborted).toBe(true)

    const recovered = await loadStreetGraph()
    expect(recovered.nodeCount).toBe(4)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('respeta AbortSignal externo y limpia la caché para futuros intentos', async () => {
    const asset = makeMiniStreetGraphAsset()
    const external = new AbortController()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementationOnce((_url, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Cancelled', 'AbortError')),
            { once: true },
          )
        })
      })
      .mockResolvedValueOnce(
        new Response(JSON.stringify(asset), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    globalThis.fetch = fetchMock

    const pending = loadStreetGraph(external.signal)
    external.abort()
    await expect(pending).rejects.toThrow()

    const recovered = await loadStreetGraph()
    expect(recovered.nodeCount).toBe(4)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('con enabled: false no consulta el JSON ni construye el router', () => {
    const fetchMock = vi.fn<typeof fetch>()
    globalThis.fetch = fetchMock
    const qc = makeQueryClient()

    const { result } = renderHook(() => useUnifiedRouter({ enabled: false }), {
      wrapper: makeWrapper(qc),
    })

    expect(result.current.router).toBeNull()
    expect(result.current.isLoading).toBe(false)
    expect(result.current.streetGraphLoaded).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reintenta y se recupera tras fallo inicial de fetch en el hook', async () => {
    const asset = makeMiniStreetGraphAsset()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Offline temporal'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(asset), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    globalThis.fetch = fetchMock
    const qc = makeQueryClient(1)

    const { result } = renderHook(() => useUnifiedRouter({ enabled: true }), {
      wrapper: makeWrapper(qc),
    })

    await waitFor(() => {
      expect(result.current.streetGraphLoaded).toBe(true)
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.current.router).not.toBeNull()
    expect(result.current.router!.merged.streetGraph).not.toBeNull()
  })

  it('degrada limpiamente a streetGraph: null si falla sin crashear y permite ruteo interior + recuperación posterior', async () => {
    const asset = makeMiniStreetGraphAsset()
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Offline intento 1'))
      .mockRejectedValueOnce(new TypeError('Offline intento 2'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(asset), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
    globalThis.fetch = fetchMock
    const qc = makeQueryClient(1)

    const { result } = renderHook(() => useUnifiedRouter({ enabled: true }), {
      wrapper: makeWrapper(qc),
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    expect(result.current.streetGraphLoaded).toBe(false)
    expect(result.current.router).not.toBeNull()
    expect(result.current.router!.merged.streetGraph).toBeNull()

    // Sin grafo OSM, el ruteo interior explícito en V432 sigue funcionando.
    const indoorCmp = result.current.router!.computeComparison(
      demoPinEp('v432-au'),
      demoPinEp('v432-s515'),
    )
    expect(indoorCmp.fastest).not.toBeNull()
    expect(indoorCmp.accessible).not.toBeNull()
    expect(indoorCmp.accessible!.accessibility.usesElevator).toBe(true)

    // Al volver la señal y refetchear la query, el grafo OSM se hidrata sin recargar la página.
    await qc.refetchQueries({ queryKey: ['streetWalkGraph'] })

    await waitFor(() => {
      expect(result.current.streetGraphLoaded).toBe(true)
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(result.current.router!.merged.streetGraph).not.toBeNull()
  })
})
