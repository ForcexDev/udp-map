import { Resvg } from '@resvg/resvg-js'
import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '@/shared/data/campusData'
import type { Pin } from '@/shared/types/database'
import { markerSvgContent } from './pinMarker'

describe('Pictogramas de los pines', () => {
  it('usa una silueta distinta por categoría', () => {
    expect(new Set(CATEGORIES.map((c) => c.svgPath)).size).toBe(CATEGORIES.length)
  })

  it.each(CATEGORIES)('$id conserva el dibujo centrado en el marcador', (category) => {
    const svg = markerSvgContent({ category_id: category.id } as Pin)
    expect(category.svgPath).toBeTruthy()
    expect(svg).toContain(`d="${category.svgPath}"`)

    // Medimos el alfa visible en una cuadrícula de 24 px, sin depender de
    // que el DOM simulado implemente getBBox ni del antialias de Chrome.
    const image = new Resvg(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), {
      fitTo: { mode: 'width', value: 24 },
      font: { loadSystemFonts: false },
    }).render()
    const pixels = image.pixels
    const x: number[] = []
    const y: number[] = []
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 64) continue
      x.push((i / 4) % image.width)
      y.push(Math.floor(i / 4 / image.width))
    }
    expect(x.length).toBeGreaterThan(0)
    for (const axis of [x, y]) {
      const center = (Math.min(...axis) + Math.max(...axis) + 1) / 2
      expect(Math.abs(center - 12)).toBeLessThanOrEqual(1)
    }
  })
})
