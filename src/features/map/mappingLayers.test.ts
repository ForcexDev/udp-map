import { describe, expect, it, vi } from 'vitest'
import type { FeatureCollection, Polygon } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { Area, AreaKind, Building } from '@/shared/types/database'
import { AREA_STYLES } from '@/features/mapping/areaStyles'
import { addMappingLayers, updateMappingData } from './mappingLayers'

const SQUARE: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-70.661, -33.452],
      [-70.6609, -33.452],
      [-70.6609, -33.4521],
      [-70.661, -33.4521],
      [-70.661, -33.452],
    ],
  ],
}

function fakeMap() {
  const sources = new Map<
    string,
    { data: FeatureCollection | null; setData: ReturnType<typeof vi.fn> }
  >()
  for (const id of ['mapping-buildings', 'mapping-areas']) {
    const entry = {
      data: null as FeatureCollection | null,
      setData: vi.fn((fc: FeatureCollection) => {
        entry.data = fc
      }),
    }
    sources.set(id, entry)
  }
  const map = {
    getSource: vi.fn((id: string) => sources.get(id)),
  } as unknown as MapLibreMap
  return { map, sources }
}

describe('updateMappingData', () => {
  it('no revienta con un area.kind desconocido, custom_kind relleno y color null', () => {
    // Regresión del crash en producción: la base tenía filas con un kind que el
    // bundle desplegado aún no conocía, `custom_kind` no nulo (saltaba `.label`)
    // y `color: null`, reventando en `areaFeature` con `reading 'color'`.
    const { map, sources } = fakeMap()
    const areas: Area[] = [
      {
        id: 'area-future',
        faculty_id: 'ingenieria',
        building_id: null,
        floor: null,
        kind: 'future_core_kind' as AreaKind,
        custom_kind: 'u:1',
        name: 'Escalera',
        polygon: SQUARE,
        color: null,
        height_m: 14.6,
        sort_order: 0,
      },
      {
        id: 'area-other',
        faculty_id: 'ingenieria',
        building_id: null,
        floor: null,
        kind: 'other',
        custom_kind: 'Bodega',
        name: 'Bodega Norte',
        polygon: SQUARE,
        color: '#123456',
        height_m: null,
        sort_order: 1,
      },
    ]

    expect(() => updateMappingData(map, [], [], areas, null, null)).not.toThrow()

    const fc = sources.get('mapping-areas')?.data
    expect(fc?.features).toHaveLength(2)
    expect(fc?.features[0].properties).toMatchObject({
      id: 'area-future',
      kindLabel: AREA_STYLES.other.label,
      color: AREA_STYLES.other.color,
      opacity: AREA_STYLES.other.opacity,
    })
    expect(fc?.features[1].properties).toMatchObject({
      id: 'area-other',
      kindLabel: 'Bodega',
      color: '#123456',
      opacity: AREA_STYLES.other.opacity,
    })
  })

  it('siempre emite height numérico (0 si height_m es null) para edificios', () => {
    const { map, sources } = fakeMap()
    const buildings: Building[] = [
      {
        id: 'ingenieria-e441',
        faculty_id: 'ingenieria',
        name: 'Edificio Ejército 441',
        short_name: 'E441',
        aliases: [],
        footprint: SQUARE,
        default_floor: 1,
        height_m: null,
        color: null,
        sort_order: 0,
      },
    ]

    updateMappingData(map, buildings, [], [], null, null)

    const fc = sources.get('mapping-buildings')?.data
    expect(fc?.features[0].properties?.height).toBe(0)
    expect(typeof fc?.features[0].properties?.height).toBe('number')
  })

  it('apaga la caja maciza y la huella 2D de los edificios pintados por IndoorScene', () => {
    const { map, sources } = fakeMap()
    const buildings: Building[] = [
      {
        id: 'ingenieria-e441',
        faculty_id: 'ingenieria',
        name: 'Edificio Ejército 441',
        short_name: 'E441',
        aliases: [],
        footprint: SQUARE,
        default_floor: 1,
        height_m: 18,
        color: '#D41F2D',
        sort_order: 0,
      },
    ]

    updateMappingData(map, buildings, [], [], 'ingenieria', 1, new Set(['ingenieria-e441']))
    expect(sources.get('mapping-buildings')?.data?.features[0].properties).toMatchObject({
      height: 0,
      in3d: true,
      opacity: 0,
      lineOpacity: 0,
    })

    updateMappingData(map, buildings, [], [], 'ingenieria', 1, new Set())
    expect(sources.get('mapping-buildings')?.data?.features[0].properties).toMatchObject({
      height: 18,
      in3d: false,
    })
  })

  it('estima altura 3D por plantas declaradas cuando height_m es null/0', () => {
    const { map, sources } = fakeMap()
    const buildings: Building[] = [
      {
        id: 'ingenieria-e441',
        faculty_id: 'ingenieria',
        name: 'Edificio Ejército 441',
        short_name: 'E441',
        aliases: [],
        footprint: SQUARE,
        default_floor: 1,
        height_m: 0,
        color: null,
        sort_order: 0,
      },
    ]
    const floors = [1, 2, 3, 4, 5].map((level) => ({
      building_id: 'ingenieria-e441',
      level,
      label: null,
    }))

    updateMappingData(map, buildings, floors, [], null, null, new Set())
    expect(sources.get('mapping-buildings')?.data?.features[0].properties?.height).toBeCloseTo(
      5 * 3.6,
    )
  })

  it('contrasta edificios con planta activa y atenúa el Patio exterior fuera del piso 1', () => {
    const { map, sources } = fakeMap()
    const buildings: Building[] = [
      {
        id: 'e441',
        faculty_id: 'ingenieria',
        name: 'E441',
        short_name: 'E441',
        aliases: [],
        footprint: SQUARE,
        default_floor: 1,
        height_m: null,
        color: '#D41F2D',
        sort_order: 0,
      },
      {
        id: 'cofradia',
        faculty_id: 'ingenieria',
        name: 'Cofradía',
        short_name: 'C-IEEE',
        aliases: [],
        footprint: SQUARE,
        default_floor: 1,
        height_m: null,
        color: '#F59E0B',
        sort_order: 1,
      },
    ]
    const floors = [
      { building_id: 'e441', level: 1, label: null },
      { building_id: 'e441', level: 3, label: null },
      { building_id: 'cofradia', level: 1, label: null },
    ]
    const patio: Area[] = [
      {
        id: 'patio-1',
        faculty_id: 'ingenieria',
        building_id: null,
        floor: null,
        kind: 'courtyard',
        custom_kind: null,
        name: 'Patio',
        polygon: SQUARE,
        color: null,
        height_m: null,
        sort_order: 0,
      },
    ]

    updateMappingData(map, buildings, floors, patio, 'ingenieria', 3, new Set())
    const bFeats = sources.get('mapping-buildings')?.data?.features ?? []
    expect(bFeats[0].properties).toMatchObject({ opacity: 0.26, lineOpacity: 0.95, textOpacity: 1 })
    expect(bFeats[1].properties).toMatchObject({
      opacity: 0.03,
      lineOpacity: 0.14,
      textOpacity: 0.26,
    })
    expect(sources.get('mapping-areas')?.data?.features[0].properties).toMatchObject({
      opacity: 0.04,
      lineOpacity: 0.15,
      textOpacity: 0.25,
    })

    // En Piso 1, el Patio vuelve a verse a contraste completo.
    updateMappingData(map, buildings, floors, patio, 'ingenieria', 1, new Set())
    expect(sources.get('mapping-areas')?.data?.features[0].properties).toMatchObject({
      opacity: AREA_STYLES.courtyard.opacity,
      textOpacity: 1,
    })
  })

  it('marca núcleos como isCore y coloca mapping-buildings-label con prioridad sobre mapping-areas-label', () => {
    const addedLayers: string[] = []
    const layers = new Set<string>()
    const sources = new Map<string, { data: FeatureCollection | null; setData: ReturnType<typeof vi.fn> }>()
    const map = {
      getSource: vi.fn((id: string) => sources.get(id)),
      addSource: vi.fn((id: string) => {
        const entry = {
          data: null as FeatureCollection | null,
          setData: vi.fn((fc: FeatureCollection) => {
            entry.data = fc
          }),
        }
        sources.set(id, entry)
      }),
      getLayer: vi.fn((id: string) => (layers.has(id) ? { id } : undefined)),
      addLayer: vi.fn((spec: { id: string }) => {
        layers.add(spec.id)
        addedLayers.push(spec.id)
      }),
      setFilter: vi.fn(),
      setPaintProperty: vi.fn(),
    } as unknown as MapLibreMap

    addMappingLayers(map, false)
    expect(addedLayers.indexOf('mapping-buildings-label')).toBeGreaterThan(
      addedLayers.indexOf('mapping-areas-label'),
    )

    const areas: Area[] = [
      {
        id: 'stair-1',
        faculty_id: 'ingenieria',
        building_id: null,
        floor: null,
        kind: 'stairs',
        custom_kind: 'u:0',
        name: 'Escalera',
        polygon: SQUARE,
        color: null,
        height_m: 14,
        sort_order: 0,
      },
    ]
    updateMappingData(map, [], [], areas, null, null)
    expect(sources.get('mapping-areas')?.data?.features[0].properties?.isCore).toBe(true)
  })
})
