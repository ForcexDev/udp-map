import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchAllNavGraphs, type NavGraphRows } from '@/features/mapping/api'
import { useMapping } from '@/features/mapping/useMapping'
import { fetchRoutingInfraPins } from '@/features/pins/api'
import { useFaculties } from '@/shared/data/facultyStore'
import type { Pin } from '@/shared/types/database'
import {
  UnifiedCampusRouter,
  hydrateStreetGraph,
  type HydratedStreetGraph,
  type StreetGraphAsset,
} from '@/shared/utils/routing'

// ─────────────────────────────────────────────────────────────────────────────
// Hook React Query del Motor Unificado (`useUnifiedRouter`).
//
// Carga de forma diferida (lazy) `public/data/campus-walk-graph.json` en caché
// de módulo, combina `useMapping()`, `useAllNavGraphs()` y
// `useRoutingInfraPins()`, y memoiza `UnifiedCampusRouter` sobre el snapshot
// actual. Si el fetch del grafo OSM falla (p. ej. offline antes de cachear o en
// pruebas sin mock de fetch), degrada limpiamente a `streetGraph: null`.
// ─────────────────────────────────────────────────────────────────────────────

const STREET_GRAPH_URL = '/data/campus-walk-graph.json'
export const STREET_GRAPH_TIMEOUT_MS = 8_000
const EMPTY_NAV: NavGraphRows = { nodes: [], edges: [] }
const EMPTY_PINS: Pin[] = []

let streetGraphPromise: Promise<HydratedStreetGraph> | null = null

export function loadStreetGraph(signal?: AbortSignal): Promise<HydratedStreetGraph> {
  if (streetGraphPromise) return streetGraphPromise

  if (typeof fetch !== 'function') {
    return Promise.reject(new Error('fetch no disponible para cargar el grafo peatonal'))
  }
  if (signal?.aborted) {
    const reason =
      signal.reason instanceof Error
        ? signal.reason
        : new DOMException('Carga del grafo peatonal cancelada', 'AbortError')
    return Promise.reject(reason)
  }

  let currentPromise: Promise<HydratedStreetGraph> | null = null
  const clearIfCurrent = () => {
    if (streetGraphPromise === currentPromise) {
      streetGraphPromise = null
    }
  }

  currentPromise = (async (): Promise<HydratedStreetGraph> => {
    const controller = new AbortController()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, STREET_GRAPH_TIMEOUT_MS)

    const onExternalAbort = () => {
      controller.abort(signal?.reason)
    }
    signal?.addEventListener('abort', onExternalAbort, { once: true })

    try {
      const res = await fetch(STREET_GRAPH_URL, { signal: controller.signal })
      if (!res.ok) {
        throw new Error(`Error HTTP ${res.status} al cargar ${STREET_GRAPH_URL}`)
      }
      const json = (await res.json()) as StreetGraphAsset
      return hydrateStreetGraph(json)
    } catch (err) {
      // Limpiar la caché de módulo ante cualquier fallo o aborto para evitar
      // envenenar toda la sesión si el primer intento ocurrió sin señal.
      clearIfCurrent()
      if (timedOut) {
        throw new Error(`Timeout (${STREET_GRAPH_TIMEOUT_MS} ms) cargando ${STREET_GRAPH_URL}`)
      }
      throw err
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onExternalAbort)
    }
  })()

  streetGraphPromise = currentPromise
  return currentPromise
}

/** Limpia la caché de módulo del grafo peatonal (solo para pruebas). */
export function resetStreetGraphCache(): void {
  streetGraphPromise = null
}

export function useAllNavGraphs(enabled = true) {
  return useQuery({
    queryKey: ['navGraph', 'all'],
    queryFn: fetchAllNavGraphs,
    enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  })
}

export function useRoutingInfraPins(enabled = true) {
  return useQuery({
    queryKey: ['pins', 'routingInfra'],
    queryFn: fetchRoutingInfraPins,
    enabled,
    staleTime: 5 * 60_000,
    retry: 1,
  })
}

export interface UseUnifiedRouterOptions {
  /** Permite activar la carga lazy solo cuando la persona entra a «Cómo llegar». */
  enabled?: boolean
}

export function useUnifiedRouter(options: UseUnifiedRouterOptions = {}) {
  const enabled = options.enabled ?? true
  const faculties = useFaculties()
  const { mapping, isLoading: mappingLoading } = useMapping()
  const navQuery = useAllNavGraphs(enabled)
  const infraQuery = useRoutingInfraPins(enabled)

  const streetQuery = useQuery({
    queryKey: ['streetWalkGraph'],
    queryFn: ({ signal }) => loadStreetGraph(signal),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
    refetchOnReconnect: true,
  })

  const navGraphs = navQuery.data ?? EMPTY_NAV
  const infraPins = infraQuery.data ?? EMPTY_PINS
  const streetGraph = streetQuery.data ?? null

  const isLoading =
    enabled &&
    (mappingLoading || navQuery.isLoading || infraQuery.isLoading || streetQuery.isLoading)

  const router = useMemo<UnifiedCampusRouter | null>(() => {
    if (!enabled) return null
    return new UnifiedCampusRouter({
      streetGraph,
      faculties,
      buildings: mapping.buildings,
      floors: mapping.floors,
      areas: mapping.areas,
      navNodes: navGraphs.nodes,
      navEdges: navGraphs.edges,
      infraPins,
    })
  }, [
    enabled,
    streetGraph,
    faculties,
    mapping.buildings,
    mapping.floors,
    mapping.areas,
    navGraphs.nodes,
    navGraphs.edges,
    infraPins,
  ])

  return {
    router,
    isLoading,
    streetGraphLoaded: streetGraph !== null,
  }
}
