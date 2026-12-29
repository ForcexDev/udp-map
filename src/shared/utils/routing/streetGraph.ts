import { haversineMeters } from '@/shared/utils/geo'
import { makeProjection, type LocalPlane } from '@/shared/utils/indoor/projection'
import { STREET_FLAG, type StreetGraphAsset, type StreetGraphZoneAsset } from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Capa 1 — Hidratación del grafo peatonal OSM on-device (`campus-walk-graph.json`).
//
// Se hidrata una sola vez en TypedArrays CSR + grilla espacial (~50 m) para que
// proyectar puntos y rutear sobre ~3.300 nodos y ~4.900 aristas cueste menos de
// 1 ms y NUNCA mute el grafo base: los cortes virtuales de portales y consultas
// viven en capas superpuestas.
// ─────────────────────────────────────────────────────────────────────────────

/** Tamaño de celda espacial en grados (~50 m en latitud, ~42 m en longitud en Santiago). */
const CELL_DEG = 0.00045
const CELL_OFFSET = 500_000
const CELL_STRIDE = 1_000_000

const VEHICULAR_HIGHWAYS = new Set([
  'primary',
  'secondary',
  'tertiary',
  'residential',
  'unclassified',
])

export interface HydratedZone {
  index: number
  id: string
  bbox: [number, number, number, number]
  plane: LocalPlane
  nodeOffset: number
  nodeCount: number
  edgeOffset: number
  edgeCount: number
}

export interface StreetSnapResult {
  edgeId: number
  zoneIndex: number
  zoneId: string
  lng: number
  lat: number
  distM: number
  /** Distancia acumulada en metros desde `edgeU[edgeId]` hasta el punto proyectado. */
  distFromU: number
  /** Índice del sub-segmento `[k -> k+1]` donde cayó la proyección. */
  subSegIndex: number
  /** Si cae a < 1.5 m de un extremo, id del nodo base reutilizable. */
  snappedNodeId: number | null
}

export interface SnapToStreetOptions {
  maxDistM?: number
  accessibleOnly?: boolean
  zoneIndex?: number
  /** Filtro adicional por sub-segmento/punto candidato (p. ej. veto de cruce de edificio). */
  acceptCandidate?: (candidate: StreetSnapResult) => boolean
}

interface GridSubSegment {
  edgeId: number
  subSegIndex: number
  aLng: number
  aLat: number
  bLng: number
  bLat: number
  cumDistM: number
  segLenM: number
}

export class HydratedStreetGraph {
  readonly version: number
  readonly generatedAt: string
  readonly highways: readonly string[]
  readonly names: readonly string[]
  readonly zones: readonly HydratedZone[]
  readonly nodeCount: number
  readonly edgeCount: number

  readonly nodeLng: Float64Array
  readonly nodeLat: Float64Array
  readonly nodeZone: Uint8Array
  readonly nodeX: Float64Array
  readonly nodeY: Float64Array

  readonly edgeU: Int32Array
  readonly edgeV: Int32Array
  readonly edgeLengthM: Float32Array
  readonly edgeFlags: Uint16Array
  readonly edgeNameIdx: Uint16Array
  readonly edgeHwIdx: Uint8Array
  readonly edgeIncline: Int8Array
  readonly edgeZone: Uint8Array

  /** Adyacencia CSR inmutable: vecinos del nodo `u` están en `[adjHead[u], adjHead[u+1])`. */
  readonly adjHead: Int32Array
  readonly adjTo: Int32Array
  readonly adjEdge: Int32Array
  /** +1 si la arista va u→v (incline positivo), -1 si va v→u (incline invertido). */
  readonly adjDir: Int8Array

  /** Puntos intermedios de forma `[lng, lat][]` (sin extremos u y v), solo para aristas curvas. */
  private readonly edgeShapes: Map<number, [number, number][]>
  /** Grilla espacial uniforme → sub-segmentos que tocan esa celda. */
  private readonly grid: Map<number, GridSubSegment[]>
  /** Grilla espacial separada solo para aristas vehiculares (veto de cruce de calle). */
  private readonly vehicularGrid: Map<number, GridSubSegment[]>

  constructor(asset: StreetGraphAsset) {
    this.version = asset.v
    this.generatedAt = asset.generatedAt
    this.highways = asset.highways
    this.names = asset.names
    this.edgeShapes = new Map()
    this.grid = new Map()
    this.vehicularGrid = new Map()

    let totalNodes = 0
    let totalEdges = 0
    const zones: HydratedZone[] = []

    for (let zi = 0; zi < asset.zones.length; zi++) {
      const z = asset.zones[zi]
      const nodeCount = Math.floor(z.n.length / 2)
      const edgeCount = Math.floor(z.e.length / 6)
      const [west, south, east, north] = z.bbox
      zones.push({
        index: zi,
        id: z.id,
        bbox: z.bbox,
        plane: makeProjection({ lng: (west + east) / 2, lat: (south + north) / 2 }),
        nodeOffset: totalNodes,
        nodeCount,
        edgeOffset: totalEdges,
        edgeCount,
      })
      totalNodes += nodeCount
      totalEdges += edgeCount
    }

    this.zones = zones
    this.nodeCount = totalNodes
    this.edgeCount = totalEdges

    this.nodeLng = new Float64Array(totalNodes)
    this.nodeLat = new Float64Array(totalNodes)
    this.nodeZone = new Uint8Array(totalNodes)
    this.nodeX = new Float64Array(totalNodes)
    this.nodeY = new Float64Array(totalNodes)

    this.edgeU = new Int32Array(totalEdges)
    this.edgeV = new Int32Array(totalEdges)
    this.edgeLengthM = new Float32Array(totalEdges)
    this.edgeFlags = new Uint16Array(totalEdges)
    this.edgeNameIdx = new Uint16Array(totalEdges)
    this.edgeHwIdx = new Uint8Array(totalEdges)
    this.edgeIncline = new Int8Array(totalEdges)
    this.edgeZone = new Uint8Array(totalEdges)

    const degree = new Int32Array(totalNodes)
    const invQ = 1 / (asset.q || 1e5)

    for (let zi = 0; zi < asset.zones.length; zi++) {
      const z: StreetGraphZoneAsset = asset.zones[zi]
      const hz = zones[zi]
      const [oLng, oLat] = z.origin

      for (let i = 0; i < hz.nodeCount; i++) {
        const gid = hz.nodeOffset + i
        const lng = (oLng + z.n[i * 2]) * invQ
        const lat = (oLat + z.n[i * 2 + 1]) * invQ
        this.nodeLng[gid] = lng
        this.nodeLat[gid] = lat
        this.nodeZone[gid] = zi
        const p = hz.plane.toLocal(lng, lat)
        this.nodeX[gid] = p.x
        this.nodeY[gid] = p.y
      }

      for (let i = 0; i < hz.edgeCount; i++) {
        const gid = hz.edgeOffset + i
        const base = i * 6
        const u = hz.nodeOffset + z.e[base]
        const v = hz.nodeOffset + z.e[base + 1]
        this.edgeU[gid] = u
        this.edgeV[gid] = v
        this.edgeLengthM[gid] = z.e[base + 2] * 0.1
        this.edgeFlags[gid] = z.e[base + 3]
        this.edgeNameIdx[gid] = z.e[base + 4]
        this.edgeHwIdx[gid] = z.e[base + 5]
        this.edgeZone[gid] = zi
        degree[u] += 1
        degree[v] += 1
      }

      // Pendientes dispersas: pares [edgeIdx, inclinePct]
      for (let p = 0; p + 1 < z.inc.length; p += 2) {
        const localEdgeIdx = z.inc[p]
        if (localEdgeIdx >= 0 && localEdgeIdx < hz.edgeCount) {
          this.edgeIncline[hz.edgeOffset + localEdgeIdx] = z.inc[p + 1]
        }
      }

      // Polilíneas de forma dispersas: [edgeIdx, count, dLng0, dLat0, ...]
      let sp = 0
      while (sp + 1 < z.s.length) {
        const localEdgeIdx = z.s[sp++]
        const count = z.s[sp++]
        if (localEdgeIdx < 0 || localEdgeIdx >= hz.edgeCount || count <= 0) {
          sp += Math.max(0, count) * 2
          continue
        }
        const localU = z.e[localEdgeIdx * 6]
        let curLng = z.n[localU * 2]
        let curLat = z.n[localU * 2 + 1]
        const pts: [number, number][] = []
        for (let k = 0; k < count && sp + 1 < z.s.length; k++) {
          curLng += z.s[sp++]
          curLat += z.s[sp++]
          pts.push([(oLng + curLng) * invQ, (oLat + curLat) * invQ])
        }
        if (pts.length > 0) {
          this.edgeShapes.set(hz.edgeOffset + localEdgeIdx, pts)
        }
      }
    }

    // Construir CSR en dos pasadas (cero arrays dinámicos por nodo).
    this.adjHead = new Int32Array(totalNodes + 1)
    for (let i = 0; i < totalNodes; i++) {
      this.adjHead[i + 1] = this.adjHead[i] + degree[i]
    }
    this.adjTo = new Int32Array(totalEdges * 2)
    this.adjEdge = new Int32Array(totalEdges * 2)
    this.adjDir = new Int8Array(totalEdges * 2)
    const cursor = this.adjHead.slice(0, totalNodes)

    for (let eid = 0; eid < totalEdges; eid++) {
      const u = this.edgeU[eid]
      const v = this.edgeV[eid]
      const pu = cursor[u]++
      this.adjTo[pu] = v
      this.adjEdge[pu] = eid
      this.adjDir[pu] = 1

      const pv = cursor[v]++
      this.adjTo[pv] = u
      this.adjEdge[pv] = eid
      this.adjDir[pv] = -1
    }

    this.buildSpatialIndex()
  }

  /** Polilínea completa `[lng, lat][]` desde `u` hasta `v`. */
  getEdgeCoords(edgeId: number): [number, number][] {
    const u = this.edgeU[edgeId]
    const v = this.edgeV[edgeId]
    const start: [number, number] = [this.nodeLng[u], this.nodeLat[u]]
    const end: [number, number] = [this.nodeLng[v], this.nodeLat[v]]
    const mid = this.edgeShapes.get(edgeId)
    if (!mid || mid.length === 0) return [start, end]
    return [start, ...mid, end]
  }

  getEdgeName(edgeId: number): string | null {
    const raw = this.names[this.edgeNameIdx[edgeId]]
    return raw && raw.length > 0 ? raw : null
  }

  getEdgeHighway(edgeId: number): string {
    return this.highways[this.edgeHwIdx[edgeId]] ?? 'footway'
  }

  isEdgeAccessible(edgeId: number): boolean {
    return (this.edgeFlags[edgeId] & (STREET_FLAG.STEPS | STREET_FLAG.WHEELCHAIR_NO)) === 0
  }

  private buildSpatialIndex(): void {
    for (let eid = 0; eid < this.edgeCount; eid++) {
      const coords = this.getEdgeCoords(eid)
      const hw = this.getEdgeHighway(eid)
      const isVehicular = VEHICULAR_HIGHWAYS.has(hw)
      let cumDistM = 0

      // Escalar longitudes de sub-segmentos para que la suma calce con edgeLengthM.
      const rawLens = new Float64Array(coords.length - 1)
      let rawTotal = 0
      for (let k = 0; k < coords.length - 1; k++) {
        const d = fastDistM(coords[k][1], coords[k][0], coords[k + 1][1], coords[k + 1][0])
        rawLens[k] = d
        rawTotal += d
      }
      const scale = rawTotal > 1e-6 ? this.edgeLengthM[eid] / rawTotal : 1

      for (let k = 0; k < coords.length - 1; k++) {
        const [aLng, aLat] = coords[k]
        const [bLng, bLat] = coords[k + 1]
        const segLenM = rawLens[k] * scale
        const entry: GridSubSegment = {
          edgeId: eid,
          subSegIndex: k,
          aLng,
          aLat,
          bLng,
          bLat,
          cumDistM,
          segLenM,
        }
        cumDistM += segLenM

        const minCx = cellCoord(Math.min(aLng, bLng))
        const maxCx = cellCoord(Math.max(aLng, bLng))
        const minCy = cellCoord(Math.min(aLat, bLat))
        const maxCy = cellCoord(Math.max(aLat, bLat))
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cy = minCy; cy <= maxCy; cy++) {
            const key = cellKey(cx, cy)
            pushCell(this.grid, key, entry)
            if (isVehicular) pushCell(this.vehicularGrid, key, entry)
          }
        }
      }
    }
  }

  /**
   * Comprueba si el segmento `a → b` cruza alguna vía vehicular OSM.
   * Evita agrupar dos edificios de veredas opuestas en el mismo bloque sintético.
   */
  segmentCrossesVehicularStreet(a: [number, number], b: [number, number]): boolean {
    const minCx = cellCoord(Math.min(a[0], b[0]))
    const maxCx = cellCoord(Math.max(a[0], b[0]))
    const minCy = cellCoord(Math.min(a[1], b[1]))
    const maxCy = cellCoord(Math.max(a[1], b[1]))
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.vehicularGrid.get(cellKey(cx, cy))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const seg = bucket[i]
          if (segmentsProperlyIntersect(a[0], a[1], b[0], b[1], seg.aLng, seg.aLat, seg.bLng, seg.bLat)) {
            return true
          }
        }
      }
    }
    return false
  }

  /**
   * Proyecta `(lng, lat)` sobre la(s) arista(s) OSM más cercanas dentro de `maxDistM`.
   * Expande anillos en la grilla espacial de a poco para terminar en ~0,02 ms en el caso normal.
   */
  snapPointToStreets(
    lng: number,
    lat: number,
    opts: SnapToStreetOptions & { maxCandidates?: number; candidateDeltaM?: number } = {},
  ): StreetSnapResult[] {
    const maxDistM = opts.maxDistM ?? 60
    const maxCandidates = opts.maxCandidates ?? 1
    const candidateDeltaM = opts.candidateDeltaM ?? 10
    const accessibleOnly = opts.accessibleOnly ?? false
    const filterZone = opts.zoneIndex

    const cx0 = cellCoord(lng)
    const cy0 = cellCoord(lat)
    const maxRadius = Math.max(1, Math.ceil(maxDistM / 38))
    const cosLat = Math.cos((lat * Math.PI) / 180)
    const mPerDegLng = 111_320 * cosLat
    const mPerDegLat = 111_320

    const bestByEdge = new Map<number, StreetSnapResult>()
    let bestOverall = Infinity

    for (let radius = 1; radius <= maxRadius; radius++) {
      const minR = radius === 1 ? 0 : radius
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          if (radius > 1 && Math.abs(dx) < minR && Math.abs(dy) < minR) continue
          const bucket = this.grid.get(cellKey(cx0 + dx, cy0 + dy))
          if (!bucket) continue
          for (let i = 0; i < bucket.length; i++) {
            const seg = bucket[i]
            const eid = seg.edgeId
            const zi = this.edgeZone[eid]
            if (filterZone !== undefined && zi !== filterZone) continue
            if (accessibleOnly && !this.isEdgeAccessible(eid)) continue

            const ax = (seg.aLng - lng) * mPerDegLng
            const ay = (seg.aLat - lat) * mPerDegLat
            const bx = (seg.bLng - lng) * mPerDegLng
            const by = (seg.bLat - lat) * mPerDegLat
            const sdx = bx - ax
            const sdy = by - ay
            const lenSq = sdx * sdx + sdy * sdy
            const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, -(ax * sdx + ay * sdy) / lenSq)) : 0
            const px = ax + t * sdx
            const py = ay + t * sdy
            const distM = Math.hypot(px, py)
            if (distM > maxDistM) continue

            const prev = bestByEdge.get(eid)
            if (prev && prev.distM <= distM) continue

            const snapLng = seg.aLng + t * (seg.bLng - seg.aLng)
            const snapLat = seg.aLat + t * (seg.bLat - seg.aLat)
            const distFromU = seg.cumDistM + t * seg.segLenM
            const edgeLen = this.edgeLengthM[eid]
            let snappedNodeId: number | null = null
            if (distFromU < 1.5) snappedNodeId = this.edgeU[eid]
            else if (edgeLen - distFromU < 1.5) snappedNodeId = this.edgeV[eid]

            const candidate: StreetSnapResult = {
              edgeId: eid,
              zoneIndex: zi,
              zoneId: this.zones[zi].id,
              lng: snapLng,
              lat: snapLat,
              distM,
              distFromU,
              subSegIndex: seg.subSegIndex,
              snappedNodeId,
            }
            if (opts.acceptCandidate && !opts.acceptCandidate(candidate)) continue

            bestByEdge.set(eid, candidate)
            if (distM < bestOverall) bestOverall = distM
          }
        }
      }

      // Si ya encontramos un candidato claramente más cerca que el borde del anillo
      // siguiente, podemos detener la expansión sin perder el óptimo.
      const ringLowerBoundM = radius * 38
      if (bestOverall + (maxCandidates > 1 ? candidateDeltaM : 0) < ringLowerBoundM) {
        break
      }
    }

    if (bestByEdge.size === 0) return []
    const sorted = [...bestByEdge.values()].sort((a, b) => a.distM - b.distM)
    if (maxCandidates === 1) return [sorted[0]]

    const limitDist = sorted[0].distM + candidateDeltaM
    const out: StreetSnapResult[] = []
    for (const c of sorted) {
      if (c.distM > limitDist) break
      out.push(c)
      if (out.length >= maxCandidates) break
    }
    return out
  }
}

export function hydrateStreetGraph(asset: StreetGraphAsset): HydratedStreetGraph {
  if (!asset || asset.v !== 1 || !Array.isArray(asset.zones)) {
    throw new Error(`INVALID_STREET_GRAPH_ASSET:v=${String(asset?.v)}`)
  }
  return new HydratedStreetGraph(asset)
}

/**
 * Encuentra la zona que cubre `(lng, lat)` en O(zonas).
 * `padDeg` permite tolerar puntos justo en el borde del bbox (p. ej. 250 m ≈ 0.0023°).
 */
export function findZoneForPoint(
  graph: HydratedStreetGraph,
  lng: number,
  lat: number,
  padDeg = 0,
): HydratedZone | null {
  for (const zone of graph.zones) {
    const [west, south, east, north] = zone.bbox
    if (
      lng >= west - padDeg &&
      lng <= east + padDeg &&
      lat >= south - padDeg &&
      lat <= north + padDeg
    ) {
      return zone
    }
  }
  return null
}

/** Proyección a la arista OSM más cercana. */
export function snapPointToStreet(
  graph: HydratedStreetGraph,
  lng: number,
  lat: number,
  opts: SnapToStreetOptions = {},
): StreetSnapResult | null {
  return graph.snapPointToStreets(lng, lat, { ...opts, maxCandidates: 1 })[0] ?? null
}

/**
 * Corta una polilínea `[lng, lat][]` entre dos distancias acumuladas `[fromM, toM]`
 * sin mutar el arreglo original. Mantiene los vértices intermedios de curvatura.
 */
export function sliceEdgePolyline(
  coords: readonly [number, number][],
  fromM: number,
  toM: number,
  totalLengthM?: number,
): [number, number][] {
  if (coords.length < 2) return coords.map(([lo, la]) => [lo, la])

  const reverse = fromM > toM
  const loM = Math.max(0, Math.min(fromM, toM))
  const hiM = Math.max(0, Math.max(fromM, toM))

  const cum = new Float64Array(coords.length)
  for (let i = 1; i < coords.length; i++) {
    cum[i] =
      cum[i - 1] +
      fastDistM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0])
  }
  const rawTotal = cum[coords.length - 1]
  if (rawTotal < 1e-6) {
    return [
      [coords[0][0], coords[0][1]],
      [coords[coords.length - 1][0], coords[coords.length - 1][1]],
    ]
  }

  const targetTotal = totalLengthM && totalLengthM > 1e-6 ? totalLengthM : rawTotal
  const scale = rawTotal / targetTotal
  const startRaw = Math.max(0, Math.min(rawTotal, loM * scale))
  const endRaw = Math.max(startRaw, Math.min(rawTotal, hiM * scale))

  const out: [number, number][] = []
  out.push(pointAtRawDist(coords, cum, startRaw))

  for (let i = 1; i < coords.length - 1; i++) {
    if (cum[i] > startRaw + 0.05 && cum[i] < endRaw - 0.05) {
      out.push([coords[i][0], coords[i][1]])
    }
  }

  const endPt = pointAtRawDist(coords, cum, endRaw)
  const last = out[out.length - 1]
  if (Math.abs(endPt[0] - last[0]) > 1e-7 || Math.abs(endPt[1] - last[1]) > 1e-7) {
    out.push(endPt)
  } else if (out.length === 1) {
    out.push([endPt[0], endPt[1]])
  }

  return reverse ? out.reverse() : out
}

function pointAtRawDist(
  coords: readonly [number, number][],
  cum: Float64Array,
  target: number,
): [number, number] {
  if (target <= 0) return [coords[0][0], coords[0][1]]
  const lastIdx = coords.length - 1
  if (target >= cum[lastIdx]) return [coords[lastIdx][0], coords[lastIdx][1]]

  let i = 1
  while (i < lastIdx && cum[i] < target) i++
  const segLen = cum[i] - cum[i - 1]
  const f = segLen > 1e-9 ? (target - cum[i - 1]) / segLen : 0
  return [
    coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * f,
    coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * f,
  ]
}

function cellCoord(deg: number): number {
  return Math.floor(deg / CELL_DEG)
}

function cellKey(cx: number, cy: number): number {
  return (cx + CELL_OFFSET) * CELL_STRIDE + (cy + CELL_OFFSET)
}

function pushCell(map: Map<number, GridSubSegment[]>, key: number, item: GridSubSegment): void {
  const list = map.get(key)
  if (list) list.push(item)
  else map.set(key, [item])
}

/** Distancia rápida en plano local para Santiago (error < 0.2% en tramos < 5 km). */
export function fastDistM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const midLat = ((lat1 + lat2) * 0.5 * Math.PI) / 180
  const dLat = (lat2 - lat1) * 111_320
  const dLng = (lng2 - lng1) * 111_320 * Math.cos(midLat)
  return Math.hypot(dLat, dLng)
}

/** Intersección de dos segmentos 2D (incluye cruce por vértice intermedio de polilínea). */
function segmentsProperlyIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  if (
    Math.max(ax, bx) < Math.min(cx, dx) ||
    Math.max(cx, dx) < Math.min(ax, bx) ||
    Math.max(ay, by) < Math.min(cy, dy) ||
    Math.max(cy, dy) < Math.min(ay, by)
  ) {
    return false
  }
  const o1 = cross2(ax, ay, bx, by, cx, cy)
  const o2 = cross2(ax, ay, bx, by, dx, dy)
  const o3 = cross2(cx, cy, dx, dy, ax, ay)
  const o4 = cross2(cx, cy, dx, dy, bx, by)
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true
  }
  // Si un vértice intermedio de la vía (c o d) cae estrictamente dentro del segmento a–b, también lo cruza.
  const eps = 1e-12
  if (Math.abs(o1) <= eps && pointStrictlyBetween(cx, cy, ax, ay, bx, by)) return true
  if (Math.abs(o2) <= eps && pointStrictlyBetween(dx, dy, ax, ay, bx, by)) return true
  return false
}

function pointStrictlyBetween(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  const minX = Math.min(ax, bx)
  const maxX = Math.max(ax, bx)
  const minY = Math.min(ay, by)
  const maxY = Math.max(ay, by)
  const within = px >= minX - 1e-9 && px <= maxX + 1e-9 && py >= minY - 1e-9 && py <= maxY + 1e-9
  if (!within) return false
  const notA = Math.hypot(px - ax, py - ay) > 1e-7
  const notB = Math.hypot(px - bx, py - by) > 1e-7
  return notA && notB
}

function cross2(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (bx - ax) * (py - ay) - (by - ay) * (px - ax)
}

/** Mide la longitud total en metros de una polilínea `[lng, lat][]`. */
export function polylineLengthMeters(coords: readonly [number, number][]): number {
  let total = 0
  for (let i = 1; i < coords.length; i++) {
    total += haversineMeters(
      { lat: coords[i - 1][1], lng: coords[i - 1][0] },
      { lat: coords[i][1], lng: coords[i][0] },
    )
  }
  return total
}
