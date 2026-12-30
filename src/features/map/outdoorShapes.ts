import type { Feature, Polygon } from 'geojson'
import type { OutdoorElement, OutdoorElementKind } from '@/shared/types/database'
import {
  add,
  dist,
  lerp,
  makeProjection,
  pointInRing,
  scale,
  sub,
  unit,
} from '@/shared/utils/indoor/projection'
import type { Vec2 } from '@/shared/utils/indoor/types'
import { band, circle, prismFeature, type Prism } from '@/features/wayfinding/shapes'

// ─────────────────────────────────────────────────────────────────────────────
// De un elemento exterior guardado a lo que MapLibre sabe levantar.
//
// La base guarda la intención —"una palmera de 9 m aquí"— y no sus piezas: así
// mejorar el dibujo de una palmera no obliga a tocar datos. Todo se calcula en
// metros en un plano local y se pasa a lng/lat al final.
// ─────────────────────────────────────────────────────────────────────────────

const COLORS: Record<OutdoorElementKind, string> = {
  tree: '#5E8C4A',
  palm: '#6E9A45',
  lamp: '#3F4652',
  bin: '#3E6B4F',
  bollard: '#3F4652',
  bench: '#4E6B5C',
  fence: '#3F4652',
  wall: '#C9C4BA',
  stairs: '#4B5563',
  ramp: '#D8B23C',
  lawn: '#9CC46A',
  planter: '#B9B4AA',
  slab: '#CFC6B8',
  canopy: '#6B7686',
}

const TRUNK = '#8A6B4F'
const GRASS = '#9CC46A'

/** Cuánto tapa cada cosa vista en plano: lo que está en alto deja ver el suelo. */
const FLAT_OPACITY: Partial<Record<OutdoorElementKind, number>> = {
  tree: 0.35,
  palm: 0.35,
  canopy: 0.16,
}

/** Un peldaño cómodo mide unos 17 cm; con más de 24 no se distinguen en el mapa. */
const STEP_M = 0.17
const MAX_STEPS = 24

function edges(ring: Vec2[]): [Vec2, Vec2][] {
  return ring.map((p, i) => [p, ring[(i + 1) % ring.length]])
}

/** Barras de sección `width` × (`height` − `base`) a lo largo de unos segmentos. */
function bars(
  segments: [Vec2, Vec2][],
  width: number,
  base: number,
  height: number,
  color: string,
): Prism[] {
  return segments.flatMap(([a, b]) => {
    const ring = band(a, b, width, width / 2)
    return ring ? [{ rings: [ring], base, height, color }] : []
  })
}

/** Copa de palmera: una estrella, que desde arriba es como se reconoce. */
function fronds(center: Vec2, radius: number): Vec2[] {
  const tips = 9
  return Array.from({ length: tips * 2 }, (_, i) => {
    const a = (i / (tips * 2)) * Math.PI * 2
    const r = i % 2 === 0 ? radius : radius * 0.42
    return { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r }
  })
}

function pointPrisms(el: OutdoorElement, p: Vec2, color: string): Prism[] {
  const { base_m: base, height_m: top } = el
  const h = top - base
  const r = el.size_m ?? 1
  switch (el.kind) {
    case 'tree':
      return [
        { rings: [circle(p, 0.18, 8)], base, height: base + h * 0.4, color: TRUNK },
        { rings: [circle(p, r * 0.8, 12)], base: base + h * 0.35, height: base + h * 0.55, color },
        { rings: [circle(p, r, 12)], base: base + h * 0.55, height: base + h * 0.8, color },
        { rings: [circle(p, r * 0.6, 12)], base: base + h * 0.8, height: top, color },
      ]
    case 'palm':
      return [
        { rings: [circle(p, 0.25, 8)], base, height: base + h * 0.88, color: TRUNK },
        { rings: [fronds(p, r)], base: base + h * 0.84, height: base + h * 0.92, color },
        { rings: [fronds(p, r * 0.6)], base: base + h * 0.92, height: top, color },
      ]
    case 'lamp':
      return [
        { rings: [circle(p, 0.08, 8)], base, height: top - 0.4, color },
        { rings: [circle(p, 0.24, 10)], base: top - 0.4, height: top, color: '#F3E3B0' },
      ]
    default:
      return [{ rings: [circle(p, el.size_m ?? 0.25, 10)], base, height: top, color }]
  }
}

function linePrisms(el: OutdoorElement, path: Vec2[], color: string): Prism[] {
  const { base_m: base, height_m: top } = el
  const segments = path.slice(1).map((b, i): [Vec2, Vec2] => [path[i], b])
  const [a, b] = [path[0], path[path.length - 1]]

  if (el.kind === 'stairs' || el.kind === 'ramp') {
    const steps =
      el.kind === 'ramp' ? 6 : Math.min(MAX_STEPS, Math.max(2, Math.round((top - base) / STEP_M)))
    return Array.from({ length: steps }, (_, i) => {
      const height = base + ((top - base) * (i + 1)) / steps
      const ring = band(lerp(a, b, i / steps), lerp(a, b, (i + 1) / steps), el.size_m ?? 1.5)
      if (!ring) return null
      // La escalera es metálica y abierta: solo huellas. La rampa es maciza.
      return { rings: [ring], base: el.kind === 'ramp' ? base : height - 0.08, height, color }
    }).filter((p): p is Prism => p !== null)
  }

  if (el.kind === 'bench') {
    const u = unit(sub(b, a))
    const back = scale({ x: -u.y, y: u.x }, (el.size_m ?? 0.55) / 2)
    return [
      ...bars(segments, el.size_m ?? 0.55, base + 0.38, base + 0.46, color),
      ...bars([[add(a, back), add(b, back)]], 0.08, base + 0.46, top, color),
    ]
  }

  if (el.kind === 'fence') {
    const posts = segments.flatMap(([p, q]) => {
      const n = Math.max(1, Math.round(dist(p, q) / 1.5))
      return Array.from({ length: n + 1 }, (_, i) => lerp(p, q, i / n))
    })
    return [
      ...posts.map((p) => ({ rings: [circle(p, 0.05, 6)], base, height: top, color })),
      ...bars(segments, 0.07, top - 0.08, top, color),
      ...bars(segments, 0.07, base + 0.15, base + 0.23, color),
    ]
  }

  return bars(segments, el.size_m ?? 0.25, base, top, color)
}

/**
 * La cubierta se dibuja como entramado y no como techo macizo: tapada, el
 * patio de debajo —que es lo que la gente busca— desaparecería del mapa.
 */
function canopyPrisms(el: OutdoorElement, rings: Vec2[][], color: string): Prism[] {
  const { base_m: base, height_m: top } = el
  const [outer, ...holes] = rings
  const beam = Math.min(0.4, (top - base) / 4)
  const prisms = [
    ...outer.map((p) => ({ rings: [circle(p, 0.22, 10)], base, height: top, color })),
    ...rings.flatMap((r) => bars(edges(r), 0.28, top - beam, top, color)),
  ]
  // Con cuatro esquinas hay dos lados enfrentados que unir con vigas.
  if (outer.length === 4) {
    const [a, b, c, d] = outer
    const ribs = Math.max(2, Math.round(dist(a, b) / 2.5))
    const inHole = (p: Vec2) => holes.some((h) => pointInRing(p, h))
    for (let i = 1; i < ribs; i++) {
      const from = lerp(a, b, i / ribs)
      const to = lerp(d, c, i / ribs)
      const n = Math.max(1, Math.round(dist(from, to)))
      // A trozos de un metro para que la viga se corte en las aberturas.
      let start: number | null = null
      for (let k = 0; k <= n; k++) {
        const open = k === n || inHole(lerp(from, to, (k + 0.5) / n))
        if (!open && start === null) start = k
        if (open && start !== null) {
          const segment: [Vec2, Vec2] = [lerp(from, to, start / n), lerp(from, to, k / n)]
          prisms.push(...bars([segment], 0.12, top - beam / 2, top, color))
          start = null
        }
      }
    }
  }
  return prisms
}

function polygonPrisms(el: OutdoorElement, rings: Vec2[][], color: string): Prism[] {
  const { base_m: base, height_m: top } = el
  if (el.kind === 'canopy') return canopyPrisms(el, rings, color)
  if (el.kind === 'planter') {
    const soil = Math.max(base + 0.02, top - 0.08)
    return [
      { rings, base, height: soil, color: GRASS },
      ...bars(edges(rings[0]), 0.3, base, top, color),
    ]
  }
  return [{ rings, base, height: top, color }]
}

export interface OutdoorShapes {
  /** La planta del elemento, para el mapa en 2D. */
  flat: Feature<Polygon>[]
  /** Sus volúmenes, para el 3D. */
  solid: Feature<Polygon>[]
}

export function outdoorShapes(el: OutdoorElement): OutdoorShapes {
  const { geometry } = el
  const first =
    geometry.type === 'Point'
      ? geometry.coordinates
      : geometry.type === 'LineString'
        ? geometry.coordinates[0]
        : geometry.coordinates[0]?.[0]
  if (!first) return { flat: [], solid: [] }

  const plane = makeProjection({ lng: first[0], lat: first[1] })
  const local = (c: number[]) => plane.toLocal(c[0], c[1])
  const color = el.color ?? COLORS[el.kind]
  let solid: Prism[]
  let outline: Vec2[][]

  if (geometry.type === 'Point') {
    const p = local(geometry.coordinates)
    solid = pointPrisms(el, p, color)
    outline = [el.kind === 'palm' ? fronds(p, el.size_m ?? 1) : circle(p, el.size_m ?? 0.25, 16)]
  } else if (geometry.type === 'LineString') {
    const path = geometry.coordinates.map(local)
    if (path.length < 2) return { flat: [], solid: [] }
    solid = linePrisms(el, path, color)
    outline = path.slice(1).flatMap((b, i) => {
      const ring = band(path[i], b, el.size_m ?? 0.25)
      return ring ? [ring] : []
    })
  } else {
    // GeoJSON repite el primer vértice al cerrar; aquí los anillos van abiertos.
    const rings = geometry.coordinates.map((r) => r.slice(0, -1).map(local))
    solid = polygonPrisms(el, rings, color)
    outline = []
  }

  const props = { opacity: FLAT_OPACITY[el.kind] ?? 0.7 }
  const flatColor = el.kind === 'planter' ? GRASS : color
  const flat =
    geometry.type === 'Polygon'
      ? [{ type: 'Feature' as const, properties: { color: flatColor, ...props }, geometry }]
      : outline.map((ring) =>
          prismFeature({ rings: [ring], base: 0, height: 0, color: flatColor, props }, plane),
        )

  return { flat, solid: solid.map((p) => prismFeature(p, plane)) }
}
