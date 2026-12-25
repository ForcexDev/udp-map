import { describe, expect, it, vi } from 'vitest'
import type { Map as MapLibreMap } from 'maplibre-gl'
import {
  HIDDEN_BASE_POI_CLASSES,
  excludeHiddenBasePois,
  guardNumericFilter,
  installMissingSpriteFallback,
  sanitizeBaseMapStyle,
  scaleTextSize,
  shrinkBaseMapLabels,
} from './mapConfig'

describe('scaleTextSize', () => {
  it('escala un número', () => {
    expect(scaleTextSize(12, 0.9)).toBe(10.8)
  })

  it('escala solo las salidas de un interpolate por zoom', () => {
    const size = ['interpolate', ['linear'], ['zoom'], 13, 12, 14, 13]
    expect(scaleTextSize(size, 0.5)).toEqual(['interpolate', ['linear'], ['zoom'], 13, 6, 14, 6.5])
  })

  it('escala solo las salidas de un step por zoom', () => {
    expect(scaleTextSize(['step', ['zoom'], 11, 18, 12], 0.5)).toEqual([
      'step',
      ['zoom'],
      5.5,
      18,
      6,
    ])
  })

  it('deja intactas las expresiones no previstas', () => {
    const size = ['get', 'size']
    expect(scaleTextSize(size, 0.5)).toBe(size)
  })
})

describe('shrinkBaseMapLabels', () => {
  it('parte siempre del tamaño original aunque style.load se repita', () => {
    const sizes: Record<string, unknown> = { poi: 12, own: 11 }
    const map = {
      getStyle: () => ({
        layers: [
          { id: 'poi', type: 'symbol', source: 'openmaptiles' },
          { id: 'own', type: 'symbol', source: 'campus' },
        ],
      }),
      getLayoutProperty: (id: string) => sizes[id],
      setLayoutProperty: vi.fn((id: string, _prop: string, value: unknown) => {
        sizes[id] = value
      }),
    } as unknown as MapLibreMap

    shrinkBaseMapLabels(map, 0.5)
    shrinkBaseMapLabels(map, 0.5)

    expect(sizes.poi).toBe(6)
    expect(sizes.own).toBe(11)
  })
})

describe('guardNumericFilter y sanitizeBaseMapStyle', () => {
  it('antepone guarda typeof number en los filtros de escudos viales de Liberty y es idempotente', () => {
    const shieldFilter = [
      'all',
      ['<=', ['get', 'ref_length'], 6],
      ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
    ]

    const guarded = guardNumericFilter(shieldFilter)
    expect(guarded).toEqual([
      'all',
      ['==', ['typeof', ['get', 'ref_length']], 'number'],
      ['<=', ['get', 'ref_length'], 6],
      ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
    ])
    // Idempotente: una segunda pasada no envuelve ni duplica la guarda.
    expect(guardNumericFilter(guarded)).toBe(guarded)
  })

  it('reutiliza una sola guarda cuando un all compara el mismo campo dos veces', () => {
    const poiFilter = [
      'all',
      ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
      ['>=', ['get', 'rank'], 7],
      ['<', ['get', 'rank'], 20],
    ]

    expect(guardNumericFilter(poiFilter)).toEqual([
      'all',
      ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
      ['==', ['typeof', ['get', 'rank']], 'number'],
      ['>=', ['get', 'rank'], 7],
      ['<', ['get', 'rank'], 20],
    ])
  })

  it('no modifica filtros que ya tienen guarda typeof number como boundary_3', () => {
    const boundaryFilter = [
      'all',
      ['==', ['typeof', ['get', 'admin_level']], 'number'],
      ['>=', ['get', 'admin_level'], 3],
      ['<=', ['get', 'admin_level'], 6],
    ]
    expect(guardNumericFilter(boundaryFilter)).toBe(boundaryFilter)
  })

  it('envuelve comparaciones numéricas sueltas o dentro de any', () => {
    expect(guardNumericFilter(['>', ['get', 'height'], 0])).toEqual([
      'all',
      ['==', ['typeof', ['get', 'height']], 'number'],
      ['>', ['get', 'height'], 0],
    ])
    expect(guardNumericFilter(['any', ['<', ['get', 'a'], 5], ['>', ['get', 'b'], 10]])).toEqual([
      'any',
      ['all', ['==', ['typeof', ['get', 'a']], 'number'], ['<', ['get', 'a'], 5]],
      ['all', ['==', ['typeof', ['get', 'b']], 'number'], ['>', ['get', 'b'], 10]],
    ])
  })

  it('parchea filtros y extrusiones de openmaptiles sin tocar capas propias', () => {
    const layers = [
      {
        id: 'highway-shield-non-us',
        type: 'symbol',
        source: 'openmaptiles',
        filter: ['all', ['<=', ['get', 'ref_length'], 6]],
      },
      {
        id: 'building-3d',
        type: 'fill-extrusion',
        source: 'openmaptiles',
        paint: {
          'fill-extrusion-height': ['get', 'render_height'],
          'fill-extrusion-base': ['get', 'render_min_height'],
        },
      },
      {
        id: 'mapping-buildings-3d',
        type: 'fill-extrusion',
        source: 'mapping-buildings',
        filter: ['>', ['get', 'height'], 0],
        paint: {
          'fill-extrusion-height': ['get', 'height'],
        },
      },
    ]

    const setFilter = vi.fn((id: string, filter: unknown) => {
      const target = layers.find((l) => l.id === id)
      if (target) target.filter = filter as typeof target.filter
    })
    const setPaintProperty = vi.fn((id: string, prop: string, value: unknown) => {
      const target = layers.find((l) => l.id === id)
      if (target?.paint) (target.paint as Record<string, unknown>)[prop] = value
    })
    const map = {
      getStyle: () => ({ layers }),
      getLayer: (id: string) => layers.find((l) => l.id === id),
      setFilter,
      setPaintProperty,
    } as unknown as MapLibreMap

    sanitizeBaseMapStyle(map)
    // Una segunda llamada es no-op.
    sanitizeBaseMapStyle(map)

    expect(setFilter).toHaveBeenCalledTimes(1)
    expect(setFilter).toHaveBeenCalledWith('highway-shield-non-us', [
      'all',
      ['==', ['typeof', ['get', 'ref_length']], 'number'],
      ['<=', ['get', 'ref_length'], 6],
    ])
    expect(setPaintProperty).toHaveBeenCalledTimes(2)
    expect(setPaintProperty).toHaveBeenCalledWith('building-3d', 'fill-extrusion-height', [
      'coalesce',
      ['get', 'render_height'],
      0,
    ])
    expect(setPaintProperty).toHaveBeenCalledWith('building-3d', 'fill-extrusion-base', [
      'coalesce',
      ['get', 'render_min_height'],
      0,
    ])
  })
})

describe('installMissingSpriteFallback', () => {
  it('añade un píxel transparente a sprites faltantes de OpenFreeMap sin tapar prefijos propios', () => {
    const handlers = new Map<string, ((event: { id?: string }) => void)[]>()
    const images = new Set<string>(['existing_icon'])
    const addImage = vi.fn((id: string) => {
      images.add(id)
    })
    const map = {
      on: vi.fn((event: string, cb: (event: { id?: string }) => void) => {
        handlers.set(event, [...(handlers.get(event) ?? []), cb])
      }),
      off: vi.fn((event: string, cb: (event: { id?: string }) => void) => {
        handlers.set(
          event,
          (handlers.get(event) ?? []).filter((fn) => fn !== cb),
        )
      }),
      hasImage: vi.fn((id: string) => images.has(id)),
      addImage,
    } as unknown as MapLibreMap

    const detach = installMissingSpriteFallback(map)
    const emit = (id: string) => {
      for (const cb of handlers.get('styleimagemissing') ?? []) cb({ id })
    }

    emit('hackerspace')
    emit('office')
    emit('existing_icon')
    emit('udp-custom-pin')
    emit('indoor-stairs')

    expect(addImage).toHaveBeenCalledTimes(2)
    expect(addImage).toHaveBeenNthCalledWith(1, 'hackerspace', {
      width: 1,
      height: 1,
      data: new Uint8Array(4),
    })
    expect(addImage).toHaveBeenNthCalledWith(2, 'office', {
      width: 1,
      height: 1,
      data: new Uint8Array(4),
    })

    detach()
    emit('gate')
    expect(addImage).toHaveBeenCalledTimes(2)
  })
})

describe('excludeHiddenBasePois', () => {
  it('excluye todas las clases de POI UDP poco fiables solo en poi_r1/poi_r7/poi_r20 y es idempotente', () => {
    const base = ['all', ['==', ['typeof', ['get', 'rank']], 'number'], ['>=', ['get', 'rank'], 7]]
    const filtered = excludeHiddenBasePois(base, 'poi_r7')
    const classes = [...HIDDEN_BASE_POI_CLASSES]

    expect(filtered).toEqual([
      ...base,
      ['!', ['match', ['coalesce', ['get', 'class'], ''], classes, true, false]],
      ['!', ['match', ['coalesce', ['get', 'subclass'], ''], classes, true, false]],
    ])
    expect(excludeHiddenBasePois(filtered, 'poi_r7')).toBe(filtered)
    expect(excludeHiddenBasePois(base, 'poi_transit')).toBe(base)
  })
})
