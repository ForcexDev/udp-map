import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  PHOTOS_BUCKET: 'pin-photos',
}))

import { fetchAllNavGraphs } from '@/features/mapping/api'
import { mappingDemoDb } from '@/features/mapping/demoStore'
import { fetchRoutingInfraPins } from '@/features/pins/api'
import { demoDb } from '@/features/pins/demoStore'
import { FACULTIES } from '@/shared/data/campusData'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import type { Pin } from '@/shared/types/database'
import {
  findNearbyEntrances,
  saveRecentNavEndpoint,
  loadRecentNavEndpoints,
  searchNavEndpoints,
} from './useEndpointSearch'

describe('useEndpointSearch, navigationStore y extensiones de datos demo', () => {
  const mapping = mappingDemoDb.snapshot()

  beforeEach(() => {
    useNavigationStore.getState().exitNavigation(false)
    localStorage.clear()
  })

  it('fetchAllNavGraphs y fetchRoutingInfraPins operan completos en modo demo (supabase === null)', async () => {
    const nav = await fetchAllNavGraphs()
    expect(nav.nodes.length).toBeGreaterThan(50)
    expect(nav.edges.length).toBeGreaterThan(50)

    const infra = await fetchRoutingInfraPins()
    const ids = new Set(infra.map((p) => p.id))
    expect(ids.has('fic-entrada-1')).toBe(true)
    expect(ids.has('fic-rampa-1')).toBe(true)
    expect(ids.has('fic-ascensor-s1')).toBe(true)
    expect(ids.has('fic-escalera-1')).toBe(true)
    expect(ids.has('v432-rampa-vergara')).toBe(true)
    expect(ids.has('bib-entrada-1')).toBe(true)

    const elev = infra.find((p) => p.id === 'fic-ascensor-s1')!
    expect(elev.floor).toBe(-3)
    expect(elev.floor_to).toBe(5)
    expect(elev.is_permanent).toBe(true)
  })

  it('searchNavEndpoints unifica salas, facultades, edificios, pines vivos (eventos/reportes) y excluye expirados', () => {
    const expiredPin: Pin = {
      ...demoDb.pins[0],
      id: 'expired-coffee',
      type: 'report',
      title: 'Café Expirado Fantasma',
      is_permanent: false,
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    }
    const allPins = [...demoDb.pins, expiredPin]

    // 1. Código de sala
    const byRoom = searchNavEndpoints({
      query: '413',
      faculties: FACULTIES,
      mapping,
      pins: allPins,
    })
    expect(byRoom[0]?.kind).toBe('room')
    expect(byRoom[0]?.endpoint.kind).toBe('pin')
    if (byRoom[0]?.endpoint.kind === 'pin') {
      expect(byRoom[0].endpoint.roomCode).toBe('V432.4.S413')
    }

    // 2. Facultad y edificio
    const byFac = searchNavEndpoints({
      query: 'Derecho',
      faculties: FACULTIES,
      mapping,
      pins: allPins,
    })
    expect(byFac.some((r) => r.kind === 'faculty' && r.endpoint.kind === 'faculty')).toBe(true)

    // 3. Reporte vivo (food truck) encontrado; pin expirado excluido
    const byReport = searchNavEndpoints({
      query: 'Monster',
      faculties: FACULTIES,
      mapping,
      pins: allPins,
    })
    expect(byReport.some((r) => r.endpoint.kind === 'pin' && r.endpoint.pinId === 'r-monster')).toBe(
      true,
    )

    const byExpired = searchNavEndpoints({
      query: 'Fantasma',
      faculties: FACULTIES,
      mapping,
      pins: allPins,
    })
    expect(byExpired).toHaveLength(0)
  })

  it('findNearbyEntrances ordena por proximidad, marca hasRamp y excluye anclas de facultad', () => {
    const nearby = findNearbyEntrances(
      demoDb.pins,
      FACULTIES,
      mapping,
      { lat: -33.4530, lng: -70.6608 },
      'es',
      4,
    )
    expect(nearby.length).toBeGreaterThanOrEqual(2)
    expect(nearby[0].endpoint.kind).toBe('pin')
    if (nearby[0].endpoint.kind === 'pin') {
      expect(nearby[0].endpoint.pinId).toBe('fic-entrada-1')
    }
    expect(nearby[0].hasRamp).toBe(true)
    expect(nearby.every((item) => item.id !== 'entrance:place-ingenieria')).toBe(true)
    // No duplica rampas pertenecientes a una entrada cercana (ej. Rampa V432 a 19 m)
    const entV432: Pin = {
      ...demoDb.pins[0],
      id: 'ent-v432-test',
      type: 'place',
      category_id: 'entrada',
      title: 'Entrada Vergara 432',
      faculty_id: 'ingenieria',
      building_id: 'V432',
      floor: 1,
      lat: -33.45268,
      lng: -70.66154,
      is_permanent: true,
      expires_at: null,
    }
    const rampV432: Pin = {
      ...entV432,
      id: 'ramp-v432-test',
      category_id: 'rampa',
      title: 'Rampa V432',
      lat: -33.45263,
      lng: -70.66135,
    }
    const mergedNearby = findNearbyEntrances([entV432, rampV432], FACULTIES, mapping, { lat: -33.45268, lng: -70.66154 }, 'es', 4)
    expect(mergedNearby).toHaveLength(1)
    expect(mergedNearby[0].title).toBe('Entrada Vergara 432')
    expect(mergedNearby[0].hasRamp).toBe(true)
    expect(mergedNearby[0].subtitle).toContain('Ingeniería')
  })

  it('deduplica facultad y edificio base con el mismo nombre (ej. Biblioteca Nicanor Parra)', () => {
    const bibBldg = {
      id: 'biblioteca-base',
      faculty_id: 'biblioteca',
      name: 'Biblioteca Nicanor Parra',
      short_name: null,
      aliases: [],
      footprint: mapping.buildings[0].footprint,
      default_floor: 1,
      height_m: null,
      color: null,
      sort_order: 0,
    }
    const res = searchNavEndpoints({
      query: 'Biblioteca Nicanor Parra',
      faculties: FACULTIES,
      mapping: { ...mapping, buildings: [...mapping.buildings, bibBldg] },
      pins: [],
    })
    const exactMatches = res.filter((r) => r.title === 'Biblioteca Nicanor Parra')
    expect(exactMatches).toHaveLength(1)
    expect(exactMatches[0].kind).toBe('faculty')
  })

  it('guarda y deduplica endpoints recientes en localStorage', () => {
    const ep1 = {
      kind: 'faculty' as const,
      facultyId: 'derecho',
      label: 'Facultad de Derecho',
      lat: -33.4502,
      lng: -70.6681,
    }
    const ep2 = {
      kind: 'faculty' as const,
      facultyId: 'medicina',
      label: 'Facultad de Medicina',
      lat: -33.4486,
      lng: -70.6613,
    }
    saveRecentNavEndpoint(ep1)
    saveRecentNavEndpoint(ep2)
    saveRecentNavEndpoint(ep1)
    const loaded = loadRecentNavEndpoints()
    expect(loaded).toHaveLength(2)
    expect(loaded[0].kind === 'faculty' && loaded[0].facultyId).toBe('derecho')
  })

  it('navigationStore maneja el ciclo completo idle -> planning -> active -> idle y swap', () => {
    const store = useNavigationStore.getState()
    const dest = {
      kind: 'pin' as const,
      pinId: 'v432-s413',
      label: 'Sala 413',
      lat: -33.4526,
      lng: -70.6615,
      facultyId: 'ingenieria',
      buildingId: 'V432',
      floor: 4,
    }
    const orig = {
      kind: 'pin' as const,
      pinId: 'fic-entrada-1',
      label: 'Entrada Principal FIC',
      lat: -33.453,
      lng: -70.6608,
      facultyId: 'ingenieria',
      buildingId: null,
      floor: 1,
    }

    store.openDirectionsTo(dest, { returnToPinId: 'v432-s413' })
    expect(useNavigationStore.getState().mode).toBe('planning')
    expect(useNavigationStore.getState().origin?.kind).toBe('gps')

    store.setEndpoint('origin', orig)
    store.swapEndpoints()
    expect(useNavigationStore.getState().origin).toEqual(dest)
    expect(useNavigationStore.getState().destination).toEqual(orig)

    store.setProfile('accessible')
    store.startNavigation()
    expect(useNavigationStore.getState().mode).toBe('active')

    store.backToPlanning()
    expect(useNavigationStore.getState().mode).toBe('planning')

    const restored = store.exitNavigation(true)
    expect(restored).toBe('v432-s413')
    expect(useNavigationStore.getState().mode).toBe('idle')
    expect(useNavigationStore.getState().origin).toBeNull()
    expect(useNavigationStore.getState().destination).toBeNull()
  })
})
