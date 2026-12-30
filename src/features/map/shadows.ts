import type { Feature, Polygon } from 'geojson'
import type { LightSpecification, SkySpecification } from 'maplibre-gl'
import type { OutdoorElement } from '@/shared/types/database'
import { add, makeProjection, scale } from '@/shared/utils/indoor/projection'
import type { Vec2 } from '@/shared/utils/indoor/types'
import { buildingVolumes } from '@/features/wayfinding/streetFacades'
import { circle, prismFeature } from '@/features/wayfinding/shapes'

// ─────────────────────────────────────────────────────────────────────────────
// Sol, cielo y sombras.
//
// MapLibre ilumina caras pero no proyecta sombras. Aquí se calculan como
// polígonos en el suelo: la huella, la huella desplazada y un paño por lado.
// Se solapan entre sí a propósito; al ir en UNA capa `fill-extrusion`, su
// opacidad se aplica a la capa entera y no se oscurecen donde se cruzan.
// ─────────────────────────────────────────────────────────────────────────────

/** Hacia dónde cae la sombra de un metro de altura (x este, y sur). */
const SHADOW_PER_M: Vec2 = { x: -0.3, y: 0.48 }

/** Justo por encima del pavimento y del césped, que levantan hasta 8 cm. */
const SHADOW_TOP_M = 0.1

/** El sol está donde lo piden las sombras: al norte-noreste, como en Santiago. */
const SUN_AZIMUTH = ((Math.atan2(-SHADOW_PER_M.x, SHADOW_PER_M.y) * 180) / Math.PI + 360) % 360

export function sunLight(dark: boolean): LightSpecification {
  return {
    // `map` y no `viewport`: el sol no gira cuando se rota el mapa.
    anchor: 'map',
    position: [1.4, SUN_AZIMUTH, 38],
    color: dark ? '#DCE3F0' : '#FFFBF5',
    intensity: dark ? 0.24 : 0.17,
  }
}

export function skyFor(dark: boolean): SkySpecification {
  return dark
    ? {
        'sky-color': '#10141D',
        'horizon-color': '#2B3446',
        'fog-color': '#1E222B',
        'sky-horizon-blend': 0.7,
        'horizon-fog-blend': 0.6,
        'fog-ground-blend': 0.85,
      }
    : {
        'sky-color': '#9CC9F2',
        'horizon-color': '#EAF2F8',
        'fog-color': '#F7ECE2',
        'sky-horizon-blend': 0.7,
        'horizon-fog-blend': 0.6,
        'fog-ground-blend': 0.85,
      }
}

function sweep(ring: Vec2[], from: number, to: number): Vec2[][] {
  const near = ring.map((p) => add(p, scale(SHADOW_PER_M, from)))
  const far = ring.map((p) => add(p, scale(SHADOW_PER_M, to)))
  const sides = ring.map((_, i) => {
    const j = (i + 1) % ring.length
    return [near[i], near[j], far[j], far[i]]
  })
  return [near, far, ...sides]
}

function shadow(origin: number[], rings: (local: (c: number[]) => Vec2) => Vec2[][]) {
  const plane = makeProjection({ lng: origin[0], lat: origin[1] })
  return rings((c) => plane.toLocal(c[0], c[1])).map((ring) =>
    prismFeature({ rings: [ring], base: 0, height: SHADOW_TOP_M, color: '#000000' }, plane),
  )
}

export function buildingShadow(
  id: string,
  footprint: Polygon,
  heightM: number,
): Feature<Polygon>[] {
  const ring = footprint.coordinates[0] ?? []
  if (heightM <= 0 || ring.length < 4) return []
  return shadow(ring[0], (local) =>
    buildingVolumes(id, ring.slice(0, -1).map(local), heightM).flatMap((v) =>
      sweep(v.ring, 0, v.height),
    ),
  )
}

/** Solo lo que da sombra reconocible; la de una banca no se ve a este tamaño. */
export function elementShadow(el: OutdoorElement): Feature<Polygon>[] {
  const { geometry: g, base_m: base, height_m: top } = el
  if (g.type === 'Point' && (el.kind === 'tree' || el.kind === 'palm')) {
    const r = el.size_m ?? 1
    const crown = el.kind === 'palm' ? 0.88 : 0.35
    return shadow(g.coordinates, (local) => {
      const p = local(g.coordinates)
      return [
        ...sweep(circle(p, 0.2, 6), 0, top * crown),
        ...sweep(circle(p, r * 0.85, 14), top * crown, top * 0.92),
      ]
    })
  }
  if (g.type === 'LineString' && el.kind === 'wall') {
    return shadow(g.coordinates[0], (local) => {
      const path = g.coordinates.map(local)
      const cast = scale(SHADOW_PER_M, top)
      return path.slice(1).map((b, i) => [path[i], b, add(b, cast), add(path[i], cast)])
    })
  }
  if (g.type === 'Polygon' && el.kind === 'slab' && base > 1) {
    const ring = g.coordinates[0]
    return shadow(ring[0], (local) => [
      ring.slice(0, -1).map((c) => add(local(c), scale(SHADOW_PER_M, base))),
    ])
  }
  return []
}
