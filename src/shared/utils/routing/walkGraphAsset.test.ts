import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

interface WalkGraphZoneAsset {
  id: string
  bbox: [number, number, number, number]
  origin: [number, number]
  n: number[]
  e: number[]
  s: number[]
  inc: number[]
}

interface WalkGraphAsset {
  v: number
  q: number
  generatedAt: string
  highways: string[]
  names: string[]
  zones: WalkGraphZoneAsset[]
}

const STREET_FLAG_STEPS = 1 << 0
const STREET_FLAG_WHEELCHAIR_NO = 1 << 1
const MAX_VALID_FLAGS = (1 << 12) - 1

const ASSET_PATH = resolve(process.cwd(), 'public/data/campus-walk-graph.json')

const rawJson = readFileSync(ASSET_PATH, 'utf8')
const asset: WalkGraphAsset = JSON.parse(rawJson)

function distMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return Math.hypot((lat2 - lat1) * 111_132, (lng2 - lng1) * 92_860)
}

function pointInBbox(lng: number, lat: number, bbox: [number, number, number, number]): boolean {
  const [west, south, east, north] = bbox
  return lng >= west && lng <= east && lat >= south && lat <= north
}

function nearestNodeDistanceM(
  zone: WalkGraphZoneAsset,
  lat: number,
  lng: number,
  q: number,
): number {
  const [oLng, oLat] = zone.origin
  let best = Infinity
  for (let i = 0; i < zone.n.length; i += 2) {
    const nLng = (oLng + zone.n[i]) / q
    const nLat = (oLat + zone.n[i + 1]) / q
    const d = distMeters(lat, lng, nLat, nLng)
    if (d < best) best = d
  }
  return best
}

function countConnectedComponents(
  numNodes: number,
  edges: number[],
  includeEdge: (flags: number) => boolean,
): { componentCount: number; coveredNodes: number } {
  const adj: number[][] = Array.from({ length: numNodes }, () => [])
  const active = new Uint8Array(numNodes)
  for (let i = 0; i < edges.length; i += 6) {
    const u = edges[i]
    const v = edges[i + 1]
    const flags = edges[i + 3]
    if (!includeEdge(flags)) continue
    adj[u].push(v)
    adj[v].push(u)
    active[u] = 1
    active[v] = 1
  }

  const visited = new Uint8Array(numNodes)
  let componentCount = 0
  let coveredNodes = 0

  for (let start = 0; start < numNodes; start++) {
    if (!active[start] || visited[start]) continue
    componentCount++
    const queue = [start]
    visited[start] = 1
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head]
      coveredNodes++
      for (const nxt of adj[cur]) {
        if (visited[nxt]) continue
        visited[nxt] = 1
        queue.push(nxt)
      }
    }
  }

  return { componentCount, coveredNodes }
}

describe('public/data/campus-walk-graph.json', () => {
  it('cumple el esquema v1 con zonas centro y huechuraba', () => {
    expect(asset.v).toBe(1)
    expect(asset.q).toBe(100_000)
    expect(asset.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(asset.names[0]).toBe('')
    expect(asset.names.length).toBeGreaterThan(150)
    expect(asset.highways.length).toBeGreaterThanOrEqual(8)
    // Ningún enlace vehicular *_link debe colarse en el grafo peatonal
    expect(asset.highways.some((hw) => hw.endsWith('_link'))).toBe(false)

    expect(asset.zones.map((z) => z.id)).toEqual(['centro', 'huechuraba'])
  })

  it('mantiene escala suficiente (>1000 nodos) y peso acotado para PWA offline', () => {
    const totalNodes = asset.zones.reduce((sum, z) => sum + z.n.length / 2, 0)
    const totalEdges = asset.zones.reduce((sum, z) => sum + z.e.length / 6, 0)

    expect(totalNodes).toBeGreaterThan(1000)
    expect(totalEdges).toBeGreaterThan(1500)

    const rawBytes = Buffer.byteLength(rawJson, 'utf8')
    const gzipBytes = gzipSync(rawJson, { level: 6 }).length

    expect(rawBytes).toBeGreaterThan(50 * 1024)
    expect(rawBytes).toBeLessThan(300 * 1024)
    // Presupuesto objetivo ~50-65 KB gzipped (con holgura acotada para futuras ediciones OSM)
    expect(gzipBytes).toBeGreaterThan(25 * 1024)
    expect(gzipBytes).toBeLessThan(80 * 1024)
  })

  it('cubre en bbox y red real las sedes clave de UDP (Centro y Huechuraba)', () => {
    const centro = asset.zones.find((z) => z.id === 'centro')!
    const huechuraba = asset.zones.find((z) => z.id === 'huechuraba')!

    const centroLandmarks: Array<{ name: string; lat: number; lng: number }> = [
      { name: 'FIC E441', lat: -33.45276, lng: -70.66105 },
      { name: 'FIC V432', lat: -33.45258, lng: -70.66157 },
      { name: 'Biblioteca Nicanor Parra', lat: -33.45129, lng: -70.66172 },
      { name: 'Derecho', lat: -33.45022, lng: -70.66818 },
      { name: 'Medicina', lat: -33.44864, lng: -70.66134 },
    ]

    for (const point of centroLandmarks) {
      expect(pointInBbox(point.lng, point.lat, centro.bbox), point.name).toBe(true)
      expect(nearestNodeDistanceM(centro, point.lat, point.lng, asset.q), point.name).toBeLessThan(
        100,
      )
    }

    const economia = { name: 'Economía Huechuraba', lat: -33.39337, lng: -70.61283 }
    expect(pointInBbox(economia.lng, economia.lat, huechuraba.bbox)).toBe(true)
    expect(nearestNodeDistanceM(huechuraba, economia.lat, economia.lng, asset.q)).toBeLessThan(100)

    const lowerNames = asset.names.map((name) => name.toLowerCase())
    expect(lowerNames.some((n) => n.includes('ejército libertador'))).toBe(true)
    expect(lowerNames.some((n) => n === 'vergara')).toBe(true)
    expect(lowerNames.some((n) => n.includes('república'))).toBe(true)
    expect(lowerNames.some((n) => n.includes('santa clara'))).toBe(true)
  })

  it('tiene todos los índices de nodos, aristas, nombres, highways, formas y pendientes válidos', () => {
    for (const zone of asset.zones) {
      const [west, south, east, north] = zone.bbox
      expect(west).toBeLessThan(east)
      expect(south).toBeLessThan(north)
      expect(zone.origin).toHaveLength(2)
      expect(Number.isInteger(zone.origin[0])).toBe(true)
      expect(Number.isInteger(zone.origin[1])).toBe(true)

      expect(zone.n.length % 2).toBe(0)
      expect(zone.e.length % 6).toBe(0)
      expect(zone.inc.length % 2).toBe(0)

      const numNodes = zone.n.length / 2
      const numEdges = zone.e.length / 6
      expect(numNodes).toBeGreaterThan(200)
      expect(numEdges).toBeGreaterThan(300)

      const [oLng, oLat] = zone.origin
      // Margen de ~500 m para segmentos OSM que cruzan justo el borde del bbox
      const marginDeg = 0.006
      for (let i = 0; i < numNodes; i++) {
        const dLng = zone.n[i * 2]
        const dLat = zone.n[i * 2 + 1]
        expect(Number.isInteger(dLng)).toBe(true)
        expect(Number.isInteger(dLat)).toBe(true)
        const lng = (oLng + dLng) / asset.q
        const lat = (oLat + dLat) / asset.q
        expect(lng).toBeGreaterThanOrEqual(west - marginDeg)
        expect(lng).toBeLessThanOrEqual(east + marginDeg)
        expect(lat).toBeGreaterThanOrEqual(south - marginDeg)
        expect(lat).toBeLessThanOrEqual(north + marginDeg)
      }

      for (let i = 0; i < numEdges; i++) {
        const base = i * 6
        const u = zone.e[base]
        const v = zone.e[base + 1]
        const distDm = zone.e[base + 2]
        const flags = zone.e[base + 3]
        const nameIdx = zone.e[base + 4]
        const hwIdx = zone.e[base + 5]

        expect(Number.isInteger(u) && u >= 0 && u < numNodes).toBe(true)
        expect(Number.isInteger(v) && v >= 0 && v < numNodes).toBe(true)
        expect(Number.isInteger(distDm) && distDm > 0).toBe(true)
        expect(Number.isInteger(flags) && flags >= 0 && flags <= MAX_VALID_FLAGS).toBe(true)
        expect(Number.isInteger(nameIdx) && nameIdx >= 0 && nameIdx < asset.names.length).toBe(true)
        expect(Number.isInteger(hwIdx) && hwIdx >= 0 && hwIdx < asset.highways.length).toBe(true)
      }

      // Validar cursor de polilíneas comprimidas `s[]`
      let cursor = 0
      while (cursor < zone.s.length) {
        const edgeIdx = zone.s[cursor++]
        const count = zone.s[cursor++]
        expect(Number.isInteger(edgeIdx) && edgeIdx >= 0 && edgeIdx < numEdges).toBe(true)
        expect(Number.isInteger(count) && count > 0).toBe(true)
        expect(cursor + count * 2).toBeLessThanOrEqual(zone.s.length)
        for (let k = 0; k < count * 2; k++) {
          expect(Number.isInteger(zone.s[cursor++])).toBe(true)
        }
      }
      expect(cursor).toBe(zone.s.length)

      // Validar tabla dispersa de pendientes `inc[]`
      for (let i = 0; i < zone.inc.length; i += 2) {
        const edgeIdx = zone.inc[i]
        const pct = zone.inc[i + 1]
        expect(Number.isInteger(edgeIdx) && edgeIdx >= 0 && edgeIdx < numEdges).toBe(true)
        expect(Number.isInteger(pct) && pct !== 0).toBe(true)
      }
    }
  })

  it('mantiene una sola componente conexa general y una sola componente accesible por zona', () => {
    for (const zone of asset.zones) {
      const numNodes = zone.n.length / 2

      const full = countConnectedComponents(numNodes, zone.e, () => true)
      expect(full.componentCount, `${zone.id} general`).toBe(1)
      expect(full.coveredNodes, `${zone.id} nodos cubiertos`).toBe(numNodes)

      // Sin islas accesibles aisladas (p. ej. andenes subterráneos de Metro)
      const accessible = countConnectedComponents(
        numNodes,
        zone.e,
        (flags) => (flags & (STREET_FLAG_STEPS | STREET_FLAG_WHEELCHAIR_NO)) === 0,
      )
      expect(accessible.componentCount, `${zone.id} accesible`).toBe(1)
      expect(accessible.coveredNodes, `${zone.id} nodos accesibles`).toBeGreaterThan(
        Math.floor(numNodes * 0.8),
      )
    }
  })
})
