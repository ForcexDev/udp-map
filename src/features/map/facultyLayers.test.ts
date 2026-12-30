import { describe, expect, it, vi } from 'vitest'
import type { Polygon } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { expression, validateStyleMin, type StyleSpecification } from '@maplibre/maplibre-gl-style-spec'
import {
  osmExclusionFilter,
  poiPerimeterExclusionFilter,
  setBaseBuildingsHidden,
  setMappedFacultiesStyle,
} from './facultyLayers'

// ─────────────────────────────────────────────────────────────────────────────
// Exclusión de cajas 3D de OpenStreetMap (`building-3d`) sobre edificios ya
// modelados en 3D.
//
// Regresión real: en MapLibre GL JS, `['within', …]` solo evalúa `Point` y
// `LineString` y devuelve siempre `false` sobre `Polygon` (`building-3d`).
// Esta prueba evalúa la expresión compilada por el propio `style-spec` sobre
// polígonos en coordenadas de tesela (extent 8192) para asegurar que un bloque
// OSM que solapa un edificio trazado queda oculto y un vecino cercano sigue
// visible.
// ─────────────────────────────────────────────────────────────────────────────

const MAPPED_BUILDING: Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-70.6615, -33.453],
      [-70.6605, -33.453],
      [-70.6605, -33.452],
      [-70.6615, -33.452],
      [-70.6615, -33.453],
    ],
  ],
}

function tileFor(lng: number, lat: number, z: number) {
  const n = 2 ** z
  const x = Math.floor(((lng + 180) / 360) * n)
  const rad = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)
  return { z, x, y }
}

function tilePolygon(
  points: [number, number][],
  tile: { z: number; x: number; y: number },
) {
  const n = 2 ** tile.z
  return {
    type: 3 as const,
    properties: {},
    geometry: [
      points.map(([lng, lat]) => {
        const fx = ((lng + 180) / 360) * n - tile.x
        const rad = (lat * Math.PI) / 180
        const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n - tile.y
        return { x: Math.round(fx * 8192), y: Math.round(fy * 8192) }
      }),
    ],
  }
}

describe('osmExclusionFilter', () => {
  it('devuelve null cuando no hay polígonos válidos', () => {
    expect(osmExclusionFilter([])).toBeNull()
    expect(osmExclusionFilter([{ type: 'Polygon', coordinates: [[]] }])).toBeNull()
  })

  it('produce un filtro válido para MapLibre combinado con el filtro base de building-3d', () => {
    const exclusion = osmExclusionFilter([MAPPED_BUILDING])!
    const filter = ['all', ['!', ['has', 'hide_3d']], exclusion]
    const style = {
      version: 8,
      sources: {
        openmaptiles: { type: 'vector', tiles: ['https://example.com/{z}/{x}/{y}.pbf'] },
      },
      layers: [
        {
          id: 'building-3d',
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          filter,
        },
      ],
    } as unknown as StyleSpecification

    expect(validateStyleMin(style)).toEqual([])
  })

  it('oculta bloques OSM que solapan o quedan dentro de un edificio mapeado y conserva vecinos', () => {
    const exclusion = osmExclusionFilter([MAPPED_BUILDING])!
    const filter = ['all', ['!', ['has', 'hide_3d']], exclusion]
    const compiled = expression.createExpression(filter, {
      type: 'boolean',
      'property-type': 'data-driven',
      transition: false,
    })
    expect(compiled.result).toBe('success')
    if (compiled.result !== 'success') return

    const tile = tileFor(-70.661, -33.4525, 16)
    const evaluate = (poly: ReturnType<typeof tilePolygon>) =>
      compiled.value.evaluate(
        { zoom: 16 },
        poly as unknown as Parameters<typeof compiled.value.evaluate>[1],
        undefined,
        tile as unknown as Parameters<typeof compiled.value.evaluate>[3],
      )

    // Bloque OSM que sobresale del edificio trazado (caso V432 / E441)
    const overlapping = tilePolygon(
      [
        [-70.662, -33.4528],
        [-70.661, -33.4528],
        [-70.661, -33.4518],
        [-70.662, -33.4518],
        [-70.662, -33.4528],
      ],
      tile,
    )
    // Bloque OSM completamente contenido dentro del edificio trazado
    const inside = tilePolygon(
      [
        [-70.6613, -33.4528],
        [-70.6607, -33.4528],
        [-70.6607, -33.4522],
        [-70.6613, -33.4522],
        [-70.6613, -33.4528],
      ],
      tile,
    )
    // Edificio vecino fuera de las huellas mapeadas (p. ej. iglesia o comercio)
    const neighbor = tilePolygon(
      [
        [-70.663, -33.4528],
        [-70.6622, -33.4528],
        [-70.6622, -33.452],
        [-70.663, -33.452],
        [-70.663, -33.4528],
      ],
      tile,
    )

    expect(evaluate(overlapping)).toBe(false)
    expect(evaluate(inside)).toBe(false)
    expect(evaluate(neighbor)).toBe(true)
  })
})

describe('poiPerimeterExclusionFilter', () => {
  it('devuelve null sin perímetros válidos', () => {
    expect(poiPerimeterExclusionFilter([])).toBeNull()
  })

  it('oculta POIs puntuales dentro de un perímetro UDP y conserva los del barrio exterior', () => {
    const exclusion = poiPerimeterExclusionFilter([MAPPED_BUILDING])!
    const filter = [
      'all',
      ['match', ['geometry-type'], ['MultiPoint', 'Point'], true, false],
      ['==', ['typeof', ['get', 'rank']], 'number'],
      ['>=', ['get', 'rank'], 1],
      exclusion,
    ]
    const style = {
      version: 8,
      sources: {
        openmaptiles: { type: 'vector', tiles: ['https://example.com/{z}/{x}/{y}.pbf'] },
      },
      layers: [
        {
          id: 'poi_r1',
          type: 'symbol',
          source: 'openmaptiles',
          'source-layer': 'poi',
          filter,
        },
      ],
    } as unknown as StyleSpecification
    expect(validateStyleMin(style)).toEqual([])

    const compiled = expression.createExpression(filter, {
      type: 'boolean',
      'property-type': 'data-driven',
      transition: false,
    })
    expect(compiled.result).toBe('success')
    if (compiled.result !== 'success') return

    const tile = tileFor(-70.661, -33.4525, 16)
    const n = 2 ** tile.z
    const tilePoint = (lng: number, lat: number) => {
      const fx = ((lng + 180) / 360) * n - tile.x
      const rad = (lat * Math.PI) / 180
      const fy = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n - tile.y
      return {
        type: 1 as const,
        properties: { rank: 5 },
        geometry: [[{ x: Math.round(fx * 8192), y: Math.round(fy * 8192) }]],
      }
    }

    const evaluate = (pt: ReturnType<typeof tilePoint>) =>
      compiled.value.evaluate(
        { zoom: 16 },
        pt as unknown as Parameters<typeof compiled.value.evaluate>[1],
        undefined,
        tile as unknown as Parameters<typeof compiled.value.evaluate>[3],
      )

    // POI dentro del perímetro (p. ej. Starbucks en Biblioteca o Sociedad Chilena en FIC)
    expect(evaluate(tilePoint(-70.661, -33.4525))).toBe(false)
    // POI en la vereda o manzana vecina (p. ej. comercio o iglesia fuera del campus)
    expect(evaluate(tilePoint(-70.663, -33.4525))).toBe(true)
  })
})

describe('exclusión de líneas duplicadas (OSM 2D y perímetro mapeado)', () => {
  it('filtra también la capa 2D `building` de OSM sobre huellas mapeadas sin borrar el resto', () => {
    const setFilter = vi.fn()
    const fakeMap = {
      getStyle: () => ({
        layers: [
          { id: 'building', type: 'fill', 'source-layer': 'building' },
          { id: 'building-3d', type: 'fill-extrusion', 'source-layer': 'building' },
          { id: 'mapping-buildings-3d', type: 'fill-extrusion' },
        ],
      }),
      getFilter: () => undefined,
      setFilter,
    } as unknown as MapLibreMap

    setBaseBuildingsHidden(fakeMap, {
      mode: 'faculty',
      facultyPolygon: MAPPED_BUILDING,
      excludedFootprints: [MAPPED_BUILDING],
    })

    const calls = new Map(setFilter.mock.calls.map(([id, f]) => [id, f]))
    expect(calls.has('building')).toBe(true)
    expect(calls.get('building')).toEqual(osmExclusionFilter([MAPPED_BUILDING]))
    expect(calls.get('building-3d')).toEqual(['==', ['literal', 1], 0])
    expect(calls.has('mapping-buildings-3d')).toBe(false)
  })

  it('apaga el contorno del perímetro desde zoom 16 para facultades ya mapeadas', () => {
    const setPaintProperty = vi.fn()
    const fakeMap = {
      getLayer: (id: string) =>
        id === 'faculty-perimeter-tint' ||
        id === 'faculty-perimeter-line' ||
        id === 'faculty-perimeter-labels',
      setPaintProperty,
    } as unknown as MapLibreMap

    setMappedFacultiesStyle(fakeMap, ['aulario', 'comercio'], false)

    const lineCall = setPaintProperty.mock.calls.find(
      ([id, prop]) => id === 'faculty-perimeter-line' && prop === 'line-opacity',
    )
    expect(lineCall).toBeDefined()
    expect(JSON.stringify(lineCall?.[2])).toContain('"aulario"')
  })
})
