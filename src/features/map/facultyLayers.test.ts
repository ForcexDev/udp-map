import { describe, expect, it, vi } from 'vitest'
import type { Polygon } from 'geojson'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { expression, validateStyleMin, type StyleSpecification } from '@maplibre/maplibre-gl-style-spec'
import {
  addFacultyLayers,
  osmExclusionFilter,
  poiPerimeterExclusionFilter,
  raiseFacultyLabels,
  setBaseBuildingsHidden,
  setMappedFacultiesStyle,
} from './facultyLayers'
import { MAP_LABELS } from './mapConfig'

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
    const compiled = expression.createExpression(filter, 'filter', {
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

    const compiled = expression.createExpression(filter, 'filter', {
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

  it('usa subcapas disjuntas con expresiones puras de cámara, cede multi-edificio en maxzoom=17 y valida el style-spec', () => {
    const layers = new Map<string, Record<string, unknown>>()
    const sources = new Map<string, unknown>()
    const moveLayer = vi.fn()
    const fakeMap = {
      getStyle: () => ({ layers: [...layers.values()] }),
      getSource: (id: string) => sources.get(id),
      addSource: vi.fn((id: string, spec: unknown) => {
        sources.set(id, spec)
      }),
      getLayer: (id: string) => layers.get(id),
      addLayer: vi.fn((spec: Record<string, unknown>) => {
        layers.set(String(spec.id), {
          ...spec,
          layout: spec.layout ? { ...(spec.layout as Record<string, unknown>) } : {},
          paint: spec.paint ? { ...(spec.paint as Record<string, unknown>) } : {},
        })
      }),
      setPaintProperty: vi.fn((id: string, prop: string, val: unknown) => {
        const layer = layers.get(id)
        if (layer) (layer.paint as Record<string, unknown>)[prop] = val
      }),
      setLayoutProperty: vi.fn((id: string, prop: string, val: unknown) => {
        const layer = layers.get(id)
        if (layer) (layer.layout as Record<string, unknown>)[prop] = val
      }),
      setFilter: vi.fn((id: string, filter: unknown) => {
        const layer = layers.get(id)
        if (layer) {
          if (filter === null) delete layer.filter
          else layer.filter = filter
        }
      }),
      getFilter: vi.fn(() => undefined),
      moveLayer,
    } as unknown as MapLibreMap

    addFacultyLayers(fakeMap, true, 'es')
    setMappedFacultiesStyle(
      fakeMap,
      {
        mappedFacultyIds: ['ingenieria', 'comercio', 'cdc'],
        multiBuildingFacultyIds: ['ingenieria'],
        occludedFacultyIds: ['cdc'],
      },
      true,
    )

    // Valida el estilo resultante completo contra MapLibre style-spec (cero errores).
    const style = {
      version: 8,
      glyphs: 'https://example.com/{fontstack}/{range}.pbf',
      sources: Object.fromEntries(sources.entries()),
      layers: [...layers.values()],
    } as unknown as StyleSpecification
    expect(validateStyleMin(style)).toEqual([])

    const tintMapped = layers.get('faculty-perimeter-tint-mapped')!
    const lineMapped = layers.get('faculty-perimeter-line-mapped')!
    const labelSingle = layers.get('faculty-perimeter-labels')!
    const labelMulti = layers.get('faculty-perimeter-labels-multi')!

    // Todas las expresiones `interpolate` en paint deben ser PURAS de cámara
    // (sin `get`), para que MapLibre evalúe exactamente los stops fraccionarios.
    const pureCameraExprs = [
      (tintMapped.paint as Record<string, unknown>)['fill-opacity'],
      (lineMapped.paint as Record<string, unknown>)['line-opacity'],
      (lineMapped.paint as Record<string, unknown>)['line-color'],
      (labelSingle.paint as Record<string, unknown>)['text-opacity'],
      (labelMulti.paint as Record<string, unknown>)['text-opacity'],
    ]
    for (const expr of pureCameraExprs) {
      expect(Array.isArray(expr) && expr[0] === 'interpolate').toBe(true)
      expect(JSON.stringify(expr)).not.toContain('"get"')
    }
    const lineOpacityExpr = (lineMapped.paint as Record<string, unknown>)['line-opacity'] as unknown[]
    expect(lineOpacityExpr).toEqual(
      expect.arrayContaining([MAP_LABELS.mappedLineFadeStart, MAP_LABELS.mappedLineFadeEnd]),
    )
    // El contorno predial se mantiene nítido a zoom cercano (>= 0.8) para delimitar facultades sobre edificios y patios.
    expect(Number(lineOpacityExpr[lineOpacityExpr.length - 1])).toBeGreaterThanOrEqual(0.8)

    // Las etiquetas de sedes 0–1 ed. mantienen opacidad sólida (1) al acercarse, igual que edificios multi-edificio.
    const singleOpacityExpr = (labelSingle.paint as Record<string, unknown>)[
      'text-opacity'
    ] as unknown[]
    expect(Number(singleOpacityExpr[singleOpacityExpr.length - 1])).toBe(1)

    // Las etiquetas de facultad mantienen color constante en tinta sin saltos al acercar (`#F4F4F5` en oscuro).
    expect((labelSingle.paint as Record<string, unknown>)['text-color']).toBe('#F4F4F5')
    expect((labelMulti.paint as Record<string, unknown>)['text-color']).toBe('#F4F4F5')

    // Ambas capas de etiquetas usan `text-anchor: 'center'` fijo (sin variable-anchor)
    // para no saltar de lado a lado ni empujar nombres fuera de su cuadra al panear.
    expect((labelSingle.layout as Record<string, unknown>)['text-anchor']).toBe('center')
    expect((labelSingle.layout as Record<string, unknown>)['text-variable-anchor']).toBeUndefined()
    expect((labelMulti.layout as Record<string, unknown>)['text-anchor']).toBe('center')
    expect((labelMulti.layout as Record<string, unknown>)['text-variable-anchor']).toBeUndefined()

    // Complejos multi-edificio viven en su propia subcapa con `maxzoom: 17` (sin caja fantasma).
    expect(labelMulti.maxzoom).toBe(MAP_LABELS.multiBuildingFacultyClearZoom)
    expect(labelMulti.filter).toEqual(['in', ['get', 'faculty_id'], ['literal', ['ingenieria']]])
    // Sedes 0–1 ed. excluyen multi-edificio y ocluidos en 3D mediante `filter`.
    expect(labelSingle.filter).toEqual([
      '!',
      ['in', ['get', 'faculty_id'], ['literal', ['ingenieria', 'cdc']]],
    ])

    // En `faculty-perimeter-labels`: expande `compactLabel → label` en el entero exacto `18`.
    const textFieldExpr = (labelSingle.layout as Record<string, unknown>)['text-field']
    const compiledText = expression.createExpression(textFieldExpr, 'text-field', {
      type: 'string',
      'property-type': 'data-driven',
      transition: false,
    })
    expect(compiledText.result).toBe('success')
    if (compiledText.result === 'success') {
      const evalText = (zoom: number, props: Record<string, unknown>) =>
        String(
          compiledText.value.evaluate(
            { zoom },
            { type: 1, properties: props, geometry: [] } as unknown as Parameters<
              typeof compiledText.value.evaluate
            >[1],
          ),
        )
      expect(
        evalText(17, {
          faculty_id: 'cdc',
          compactLabel: 'CDC',
          label: 'Centro de Desarrollo Cognitivo',
        }),
      ).toBe('CDC')
      expect(
        evalText(18, {
          faculty_id: 'cdc',
          compactLabel: 'CDC',
          label: 'Centro de Desarrollo Cognitivo',
        }),
      ).toBe('Centro de Desarrollo Cognitivo')
    }

    // `raiseFacultyLabels` coloca contornos bajo 3D y ambas capas de etiquetas arriba
    // (con `multi` encima de `single` y ambas bajo la máscara).
    layers.set('mapping-buildings-3d', { id: 'mapping-buildings-3d' })
    layers.set('campus-boundary-mask-fill', { id: 'campus-boundary-mask-fill' })
    raiseFacultyLabels(fakeMap)
    expect(moveLayer.mock.calls).toEqual([
      ['faculty-perimeter-line', 'mapping-buildings-3d'],
      ['faculty-perimeter-line-mapped', 'mapping-buildings-3d'],
      ['faculty-perimeter-labels', 'campus-boundary-mask-fill'],
      ['faculty-perimeter-labels-multi', 'campus-boundary-mask-fill'],
    ])
  })
})
