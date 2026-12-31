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
import { band, circle, mix, prismFeature, type Prism } from '@/features/wayfinding/shapes'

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
const LAMP_LIGHT = '#F3E3B0'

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

/** Copa de palmera en plano: una estrella, que desde arriba es como se reconoce. */
function star(center: Vec2, radius: number): Vec2[] {
  const tips = 9
  return Array.from({ length: tips * 2 }, (_, i) => {
    const a = (i / (tips * 2)) * Math.PI * 2
    const r = i % 2 === 0 ? radius : radius * 0.42
    return { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r }
  })
}

/** Follaje redondeado: discos apilados, más oscuros abajo y claros arriba. */
function blob(center: Vec2, radius: number, bottom: number, top: number, color: string): Prism[] {
  const tiers = 5
  return Array.from({ length: tiers }, (_, i) => {
    const t = ((i + 0.5) / tiers) * 2 - 1
    return {
      rings: [circle(center, radius * Math.sqrt(1 - t * t * 0.92), 8)],
      base: bottom + ((top - bottom) * i) / tiers,
      height: bottom + ((top - bottom) * (i + 1)) / tiers,
      color: t < 0 ? mix(color, '#26442F', -t * 0.3) : mix(color, '#E4F2B4', t * 0.3),
    }
  })
}

/**
 * Un número fijo por lugar, entre 0 y 1. Gira cada copa distinto sin que cambie
 * entre renders: doce árboles idénticos se leen como un sello repetido.
 */
function seedOf(lng: number, lat: number): number {
  const s = Math.sin(lng * 91273.13 + lat * 47911.7) * 43758.5453
  return s - Math.floor(s)
}

function treePrisms(p: Vec2, r: number, base: number, top: number, color: string, seed: number) {
  const h = top - base
  // Dos lóbulos laterales + copa central dan volumen orgánico con ~16 prismas (vs 49).
  const lobes = [0, 1].flatMap((i) => {
    const a = (seed + i * 0.5) * Math.PI * 2
    const c = { x: p.x + Math.cos(a) * r * 0.42, y: p.y + Math.sin(a) * r * 0.42 }
    const low = base + h * (0.3 + 0.08 * i)
    return blob(c, r * 0.62, low, low + h * 0.44, color)
  })
  return [
    { rings: [circle(p, 0.2, 6)], base, height: base + h * 0.45, color: TRUNK },
    ...lobes,
    ...blob(p, r * 0.8, base + h * 0.36, top, color),
  ]
}

function palmPrisms(p: Vec2, r: number, base: number, top: number, color: string, seed: number) {
  const h = top - base
  const crown = base + h * 0.92
  // Cada hoja sube un poco y cae: tres tramos solapados bastan para leer el arco.
  const arc: [number, number, number][] = [
    [0, 0.45, 0.02],
    [0.4, 0.78, -0.01],
    [0.72, 1, -0.06],
  ]
  const leaves = Array.from({ length: 10 }, (_, i) => {
    const a = (seed + i / 10) * Math.PI * 2
    const at = (f: number) => ({ x: p.x + Math.cos(a) * r * f, y: p.y + Math.sin(a) * r * f })
    return arc.flatMap(([from, to, drop], k) => {
      const ring = band(at(from), at(to), r * (0.19 - k * 0.035))
      const z = crown + h * drop
      const tone = mix(color, i % 2 ? '#DCE9A0' : '#2F5230', 0.16)
      return ring ? [{ rings: [ring], base: z - 0.32, height: z, color: tone }] : []
    })
  }).flat()
  return [
    { rings: [circle(p, 0.3, 6)], base, height: base + h * 0.3, color: mix(TRUNK, '#3B2A1E', 0.2) },
    { rings: [circle(p, 0.23, 6)], base: base + h * 0.3, height: crown, color: TRUNK },
    ...leaves,
    { rings: [circle(p, r * 0.16, 6)], base: crown, height: top, color },
  ]
}

function pointPrisms(el: OutdoorElement, p: Vec2, color: string, seed: number): Prism[] {
  const { base_m: base, height_m: top } = el
  const r = el.size_m ?? 1
  switch (el.kind) {
    case 'tree':
      return treePrisms(p, r, base, top, color, seed)
    case 'palm':
      return palmPrisms(p, r, base, top, color, seed)
    case 'lamp':
      return [
        { rings: [circle(p, 0.08, 6)], base, height: top - 0.4, color },
        { rings: [circle(p, 0.24, 6)], base: top - 0.4, height: top, color: LAMP_LIGHT },
      ]
    default:
      return [{ rings: [circle(p, el.size_m ?? 0.25, 6)], base, height: top, color }]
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
      const n = Math.max(1, Math.round(dist(p, q) / 0.55))
      return Array.from({ length: n + 1 }, (_, i) => lerp(p, q, i / n))
    })
    return [
      ...posts.map((p) => ({ rings: [circle(p, 0.035, 4)], base, height: top, color })),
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
    ...outer.map((p) => ({ rings: [circle(p, 0.22, 6)], base, height: top, color })),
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

export function outdoorShapes(
  el: OutdoorElement,
  dark = false,
  opts: { includeSolid?: boolean } = {},
): OutdoorShapes {
  const { includeSolid = true } = opts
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
  let solid: Prism[] = []
  let outline: Vec2[][]

  if (geometry.type === 'Point') {
    const p = local(geometry.coordinates)
    if (includeSolid) solid = pointPrisms(el, p, color, seedOf(first[0], first[1]))
    outline = [el.kind === 'palm' ? star(p, el.size_m ?? 1) : circle(p, el.size_m ?? 0.25, 12)]
  } else if (geometry.type === 'LineString') {
    const path = geometry.coordinates.map(local)
    if (path.length < 2) return { flat: [], solid: [] }
    if (includeSolid) solid = linePrisms(el, path, color)
    outline = path.slice(1).flatMap((b, i) => {
      const ring = band(path[i], b, el.size_m ?? 0.25)
      return ring ? [ring] : []
    })
  } else {
    // GeoJSON repite el primer vértice al cerrar; aquí los anillos van abiertos.
    if (includeSolid) {
      const rings = geometry.coordinates.map((r) => r.slice(0, -1).map(local))
      solid = polygonPrisms(el, rings, color)
    }
    outline = []
  }

  const props = { opacity: FLAT_OPACITY[el.kind] ?? 0.7 }
  // De noche todo baja de tono menos la luz del farol.
  const night = (c: string) => (dark && c !== LAMP_LIGHT ? mix(c, '#1E222B', 0.5) : c)
  const flatColor = night(el.kind === 'planter' ? GRASS : color)
  const flat =
    geometry.type === 'Polygon'
      ? [{ type: 'Feature' as const, properties: { color: flatColor, ...props }, geometry }]
      : outline.map((ring) =>
          prismFeature({ rings: [ring], base: 0, height: 0, color: flatColor, props }, plane),
        )

  return { flat, solid: solid.map((p) => prismFeature({ ...p, color: night(p.color) }, plane)) }
}
