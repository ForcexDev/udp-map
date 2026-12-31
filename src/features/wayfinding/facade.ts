import { BUILDING_COLOR } from '@/features/mapping/areaStyles'
import type { RoofStyle } from '@/shared/types/database'
import { computeLevelElevations } from '@/shared/utils/indoor/floorLayout'
import {
  add,
  dist,
  FLOOR_HEIGHT_M,
  lerp,
  ringArea,
  scale,
  sub,
  unit,
} from '@/shared/utils/indoor/projection'
import type { Vec2 } from '@/shared/utils/indoor/types'
import type { SceneBuilding } from './explodedView'
import { band, mix, type Prism } from './shapes'
import { buildingVolumes, edgeNormal, faceOf, STREET_FACADES, streetEdge } from './streetFacades'

// ─────────────────────────────────────────────────────────────────────────────
// El edificio por FUERA: fachada con ventanas y techo.
//
// Es lo que se ve en «Todo», sin planta elegida. Al elegir un piso o navegar
// manda `buildFloorPrisms`, que enseña el interior: una fachada opaca taparía
// justo lo que se busca.
//
// No hay texturas: `fill-extrusion` no las admite por huella. Las ventanas son
// un cuerpo de vidrio algo retranqueado que asoma entre antepechos y pilastras.
// ─────────────────────────────────────────────────────────────────────────────

const GLASS_INSET = 0.22
const PARAPET = 0.4
/** Cada cuánto cae una pilastra. Es también el ancho de una ventana. */
const BAY_M = 3.4

/**
 * Encoge un anillo `d` metros hacia dentro moviendo cada lado y recortando con
 * el siguiente. `null` si el edificio es demasiado angosto para ese retranqueo.
 */
export function insetRing(ring: Vec2[], d: number): Vec2[] | null {
  const area = ringArea(ring)
  const side = Math.sign(area)
  const n = ring.length
  const out = ring.map((p, i) => {
    const u1 = unit(sub(p, ring[(i + n - 1) % n]))
    const u2 = unit(sub(ring[(i + 1) % n], p))
    // Normal interior de cada lado; el signo depende del sentido del anillo.
    const n1 = { x: -u1.y * side, y: u1.x * side }
    const n2 = { x: -u2.y * side, y: u2.x * side }
    const cos = n1.x * n2.x + n1.y * n2.y
    // En un vértice casi plegado el recorte se iría al infinito.
    return add(p, scale(add(n1, n2), d / Math.max(0.25, 1 + cos)))
  })
  const keepsDirection = ring.every((p, i) => {
    const j = (i + 1) % n
    const before = sub(ring[j], p)
    const after = sub(out[j], out[i])
    return before.x * after.x + before.y * after.y > 0
  })
  return keepsDirection && ringArea(out) * side > 0 ? out : null
}

function colorsOf(
  own: string,
  dark: boolean,
  focused: boolean,
  muted: boolean,
  realWall: string | null,
) {
  // El color de `/admin/mapeo` queda como un tinte: se distingue un edificio
  // de otro sin que el campus parezca hecho de bloques rojos.
  const base = dark ? '#3C4555' : '#F6F0E7'
  // Con frontis modelado se conoce el color del muro: no hace falta teñirlo.
  const wall =
    realWall && !dark
      ? mix(realWall, own, focused ? 0.3 : 0)
      : mix(own, base, focused ? 0.62 : muted ? 0.97 : 0.94)
  return {
    wall,
    trim: mix(wall, dark ? '#566176' : '#FFFFFF', 0.45),
    // De noche las ventanas están encendidas.
    glass: dark ? (muted ? '#4A5263' : '#D9B777') : '#8FA3B8',
    roof: dark ? '#2F3745' : '#DDD8D0',
    slate: dark ? '#262D3A' : '#667080',
  }
}

/** Puntos repartidos por cada lado, a `BAY_M` aproximados. */
function bays(ring: Vec2[], offset: number, skip: Set<number>): { p: Vec2; u: Vec2 }[] {
  return ring.flatMap((a, i) => {
    if (skip.has(i)) return []
    const b = ring[(i + 1) % ring.length]
    const n = Math.max(1, Math.round(dist(a, b) / BAY_M))
    const u = unit(sub(b, a))
    return Array.from({ length: n }, (_, k) => ({ p: lerp(a, b, (k + offset) / n), u }))
  })
}

const across = (p: Vec2, u: Vec2, width: number, depth: number) =>
  band(sub(p, scale(u, width / 2)), add(p, scale(u, width / 2)), depth)

export function buildFacadePrisms(
  building: SceneBuilding,
  opts: { dark: boolean; focusedBuildingId?: string | null; roof?: RoofStyle | null },
): Prism[] {
  const { dark, focusedBuildingId = null, roof = 'flat' } = opts
  const ring = building.footprint
  const floors = computeLevelElevations(building.levels, {
    buildingHeightM: building.heightM ?? null,
    fallbackStep: FLOOR_HEIGHT_M,
  }).filter((e) => e.level > 0)
  if (floors.length === 0 || ring.length < 3) return []

  const step = floors[0].step
  const focused = building.id === focusedBuildingId
  const own = building.color ?? BUILDING_COLOR
  const muted = focusedBuildingId !== null && !focused
  const street = STREET_FACADES[building.id]
  const c = colorsOf(own, dark, focused, muted, street?.wall ?? null)
  // `band` y los anillos no fijan sentido: el signo dice qué lado es la calle.
  const outward = ringArea(ring) > 0 ? 1 : -1
  const fronts = (street?.faces ?? [])
    .map((face) => ({ face, i: streetEdge(ring, face.bearing, outward, face.minEdge) }))
    .filter(({ i }) => i >= 0)
  const skip = new Set(fronts.map(({ i }) => i))
  const props = { buildingId: building.id, part: 'facade', focused: focused ? 1 : 0 }
  const prisms: Prism[] = []
  const put = (rings: (Vec2[] | null)[], base: number, height: number, color: string) => {
    const valid = rings.filter((r): r is Vec2[] => r !== null)
    if (valid.length === rings.length && height > base)
      prisms.push({ rings: valid, base, height, color, props })
  }

  // La mansarda no se suma a la altura: es la última planta, salvo que el
  // frontis diga que va encima.
  const mansard = roof === 'mansard' && floors.length > 1
  const above = mansard && street?.atticAbove === true
  const storeys = floors.length - (mansard && !above ? 1 : 0)
  const eave = storeys * step
  const attic = above ? 2.6 : step

  const tone = (color: string) => {
    const base = dark ? mix(color, '#2B3341', 0.72) : color
    return focused ? mix(base, own, 0.25) : muted ? mix(base, c.wall, 0.4) : base
  }
  const flatRoof = street?.roof ? tone(street.roof) : c.roof
  const hasSlopedRoof = mansard || roof === 'hip'

  if (street?.blind) {
    // Medianera de hormigón: la junta de cada losa es lo único que se lee.
    for (const volume of buildingVolumes(building.id, ring, eave)) {
      const levels = Math.max(1, Math.round(volume.height / step))
      const rise = volume.height / levels
      for (let k = 0; k < levels; k++) {
        put([volume.ring], k * rise, (k + 1) * rise - 0.07, c.wall)
        put([volume.ring], (k + 1) * rise - 0.07, (k + 1) * rise, mix(c.wall, '#6F6A61', 0.45))
      }
      // Si el edificio lleva mansarda o cubierta a cuatro aguas, el techo se
      // arma abajo y no como azotea plana a nivel del alero.
      if (!hasSlopedRoof) {
        const deck = insetRing(volume.ring, 0.3)
        if (deck) {
          put([volume.ring, deck], volume.height, volume.height + PARAPET * 0.6, c.trim)
          put([deck], volume.height, volume.height + 0.04, flatRoof)
        }
      }
    }
  } else {
    put([insetRing(ring, GLASS_INSET) ?? ring], 0, eave - 0.1, c.glass)
    for (let i = 0; i <= storeys; i++) {
      const base = i === 0 ? 0 : i * step - step * 0.16
      const top = i === storeys ? eave : i * step + step * 0.24
      put([ring], base, top, c.wall)
    }
    const inner = insetRing(ring, 0.16) ?? ring
    for (const { p, u } of bays(inner, 0, skip))
      put([across(p, u, 0.55, 0.36)], 0, eave - 0.05, c.trim)
  }

  for (const { face: spec, i } of fronts) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const size = { step, eave }
    const face = faceOf(a, b, edgeNormal(a, b, outward), size, { dark, tone }, props, spec.part)
    spec.draw(face)
    if (mansard) {
      for (const s of spec.dormers ?? []) face.dormer(s, eave + attic * 0.12, attic * 0.72)
    }
    prisms.push(...face.prisms)
  }

  if (mansard) {
    const slope = street?.roof ? tone(street.roof) : c.slate
    const cap = street?.roofCap ? tone(street.roofCap) : c.roof
    const slices = 6
    let lastLayer: Vec2[] = ring
    for (let k = 0; k < slices; k++) {
      const layer = insetRing(ring, 0.1 + (1.5 * k) / slices) ?? lastLayer
      lastLayer = layer
      put([layer], eave + (attic * k) / slices, eave + (attic * (k + 1)) / slices, slope)
    }
    put([insetRing(ring, 1.7) ?? lastLayer], eave + attic, eave + attic + 0.12, cap)
    // En medianeras ciegas solo van las buhardillas modeladas en cada frontis.
    if (!street?.blind) {
      // Buhardillas al centro de cada paño, lejos de las esquinas.
      for (const { p, u } of bays(insetRing(ring, 0.75) ?? ring, 0.5, skip)) {
        put([across(p, u, 1.3, 1.2)], eave + attic * 0.12, eave + attic * 0.68, c.trim)
        put([across(p, u, 0.8, 1.32)], eave + attic * 0.2, eave + attic * 0.56, c.glass)
      }
    }
    return prisms
  }

  if (roof === 'hip') {
    // 10 escalones alcanzan la misma cumbrera (~2,3 m) con ~44 % menos prismas.
    const slices = 10
    const hipBase = street?.roof ? tone(street.roof) : null
    for (let k = 0; k < slices; k++) {
      const layer = insetRing(ring, 0.05 + k * 0.75)
      if (!layer) break
      const color = hipBase
        ? mix(hipBase, dark ? '#1E2430' : '#FFFFFF', (k / slices) * 0.14)
        : mix(c.trim, c.roof, k / slices / 2)
      put([layer], eave + k * 0.23, eave + (k + 1) * 0.23, color)
    }
    return prisms
  }

  if (street?.blind) return prisms

  // Azotea hundida tras el pretil: esa línea de borde es lo que la hace techo.
  const deck = insetRing(ring, 0.35)
  if (deck) {
    put([ring, deck], eave, eave + PARAPET, c.trim)
    put([deck], eave, eave + 0.06, flatRoof)
  }
  return prisms
}
