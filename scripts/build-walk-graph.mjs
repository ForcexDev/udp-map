// Genera el grafo peatonal OSM local (`public/data/campus-walk-graph.json`)
// para ruteo 100% on-device ($0 API) en los campus de la UDP.
//
// Cubre dos zonas independientes:
//   - `centro`: Barrio Universitario (Ejército + República) y 9 estaciones de Metro.
//   - `huechuraba`: Ciudad Empresarial (Facultad de Economía y Empresa, Av. Santa Clara 797).
//
// Uso:
//   npm run gen:walk-graph
//   node scripts/build-walk-graph.mjs --from-dir <carpeta-con-json-overpass>
//
// El esquema resultante (`v: 1`) está alineado 1:1 con el motor de ruteo en
// `src/shared/utils/routing/`: orden GeoJSON `[lng, lat]`, cuantización `1e-5°`,
// bitmask `STREET_FLAG`, aristas planas de 6 enteros, polilíneas comprimidas con
// colapso topológico grado-2 + Douglas-Peucker (1,5 m) y pendientes dispersas.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants as zlibConst, gzipSync } from 'node:zlib'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_OUT_PATH = join(ROOT, 'public', 'data', 'campus-walk-graph.json')

const QUANTIZATION = 1e5
const DOUGLAS_PEUCKER_TOL_M = 1.5
const MAX_WHEELCHAIR_INCLINE_PCT = 8.3
const OVERPASS_TIMEOUT_MS = 65_000
const OVERPASS_PAUSE_MS = 1_500

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

// Cabeceras obligatorias: sin `User-Agent` descriptivo ni `Accept: application/json`,
// overpass-api.de responde HTTP 406 y kumi.systems responde HTTP 429.
const OVERPASS_HEADERS = {
  'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
  Accept: 'application/json',
  'User-Agent': 'UDPMapWalkGraph/1.0 (Universidad Diego Portales Campus Map)',
}

/**
 * Zonas del campus UDP con su bbox [S, W, N, E] y un punto ancla sobre un
 * edificio real para fijar la componente conexa principal.
 */
export const ZONES = [
  {
    id: 'centro',
    label: 'Santiago Centro / Barrio Universitario',
    fallbackFile: 'osm-zone1.json',
    bbox: { south: -33.463, west: -70.6755, north: -33.44, east: -70.6435 },
    // Facultad de Ingeniería y Ciencias (Av. Ejército Libertador 441)
    anchor: { lat: -33.45276, lng: -70.66105 },
  },
  {
    id: 'huechuraba',
    label: 'Huechuraba / Ciudad Empresarial',
    fallbackFile: 'osm-zone2.json',
    bbox: { south: -33.4005, west: -70.6225, north: -33.3865, east: -70.6035 },
    // Facultad de Economía y Empresa (Av. Santa Clara 797)
    anchor: { lat: -33.39337, lng: -70.61283 },
  },
]

/**
 * Bitmask de atributos de arista alineado 1:1 con `STREET_FLAG` del motor
 * unificado de ruteo (`src/shared/utils/routing/types.ts`).
 */
export const STREET_FLAG = {
  STEPS: 1 << 0,
  // `wheelchair=no`, escaleras sin rampa de silla, pendiente > 8.3% o isla inaccesible
  WHEELCHAIR_NO: 1 << 1,
  WHEELCHAIR_YES: 1 << 2,
  RAMP: 1 << 3,
  CROSSING: 1 << 4,
  // Superficies irregulares: adoquines, ripio, tierra, pasto
  SURFACE_ROUGH: 1 << 5,
  // Ejes vehiculares mayores (`primary`/`secondary`, sin vereda dedicada)
  MAJOR_ROAD: 1 << 6,
  // Infraestructura peatonal (`footway`/`pedestrian`/`path`/`living_street`)
  FOOTWAY: 1 << 7,
  // Pasaje bajo edificio (`tunnel=building_passage`)
  INDOOR_PASSAGE: 1 << 8,
  BRIDGE: 1 << 9,
  TUNNEL: 1 << 10,
  SERVICE: 1 << 11,
}

const WALKABLE_HIGHWAYS = [
  'footway',
  'pedestrian',
  'path',
  'steps',
  'living_street',
  'residential',
  'unclassified',
  'tertiary',
  'secondary',
  'primary',
  'service',
]

// Se excluyen deliberadamente todos los `*_link` (enlaces vehiculares de un sentido,
// muchos en viaductos/túneles sin vereda) y autopistas (`motorway`, `trunk`).
const ALLOWED_HIGHWAYS = new Set(WALKABLE_HIGHWAYS)
const FOOTWAY_TYPES = new Set(['footway', 'pedestrian', 'living_street', 'path'])
const ROUGH_SURFACES = new Set([
  'cobblestone',
  'sett',
  'unpaved',
  'ground',
  'dirt',
  'gravel',
  'fine_gravel',
  'grass',
  'sand',
  'mud',
  'pebblestone',
  'earth',
])

const EARTH_RADIUS_M = 6_371_000
// Escala métrica local en Santiago (-33.45°): suficiente para distancias cortas y DP.
const M_PER_DEG_LAT = 111_132
const M_PER_DEG_LNG = 92_860

function haversineM(lat1, lng1, lat2, lng2) {
  const toRad = Math.PI / 180
  const dLat = (lat2 - lat1) * toRad
  const dLng = (lng2 - lng1) * toRad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a))
}

function fastDistM(lat1, lng1, lat2, lng2) {
  return Math.hypot((lat2 - lat1) * M_PER_DEG_LAT, (lng2 - lng1) * M_PER_DEG_LNG)
}

function perpDistM(p, a, b) {
  // Los puntos llegan en orden GeoJSON [lng, lat].
  const ax = a[0] * M_PER_DEG_LNG
  const ay = a[1] * M_PER_DEG_LAT
  const bx = b[0] * M_PER_DEG_LNG
  const by = b[1] * M_PER_DEG_LAT
  const px = p[0] * M_PER_DEG_LNG
  const py = p[1] * M_PER_DEG_LAT
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function douglasPeucker(pts, tolM) {
  if (pts.length <= 2 || tolM <= 0) return pts
  let maxD = -1
  let idx = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDistM(pts[i], pts[0], pts[pts.length - 1])
    if (d > maxD) {
      maxD = d
      idx = i
    }
  }
  if (maxD > tolM) {
    const left = douglasPeucker(pts.slice(0, idx + 1), tolM)
    const right = douglasPeucker(pts.slice(idx), tolM)
    return left.slice(0, -1).concat(right)
  }
  return [pts[0], pts[pts.length - 1]]
}

/**
 * Parsea la etiqueta OSM `incline` devolviendo el valor numérico exacto y el
 * entero redondeado que se serializa en `inc[]`.
 */
function parseIncline(val) {
  if (!val) return { raw: 0, rounded: 0 }
  const s = String(val).trim().toLowerCase()
  if (s === 'up') return { raw: 6, rounded: 6 }
  if (s === 'down') return { raw: -6, rounded: -6 }
  const match = s.match(/([+-]?\d+(?:\.\d+)?)\s*%/)
  if (!match) return { raw: 0, rounded: 0 }
  const raw = Number.parseFloat(match[1])
  return { raw, rounded: Math.round(raw) }
}

/**
 * Construye la consulta Overpass QL para una zona. Excluye `*_link`, `indoor=yes`
 * y vías explícitamente cerradas a peatones para descargar solo la red útil.
 */
export function buildOverpassQuery(bbox) {
  const b = `${bbox.south},${bbox.west},${bbox.north},${bbox.east}`
  const hwPattern = `^(${WALKABLE_HIGHWAYS.join('|')})$`
  return `
[out:json][timeout:60];
(
  way["highway"~"${hwPattern}"]["indoor"!="yes"]["foot"!~"^(no|private|use_sidepath)$"]["access"!~"^(private|no)$"](${b});
  way["highway"~"${hwPattern}"]["indoor"!="yes"]["foot"~"^(yes|permissive|designated)$"](${b});
);
(._;>;);
out body;
`.trim()
}

/**
 * Descarga una zona desde Overpass con fallback entre servidores públicos.
 */
async function fetchOverpassZone(zone) {
  const ql = buildOverpassQuery(zone.bbox)
  const errors = []

  for (const url of OVERPASS_ENDPOINTS) {
    try {
      const t0 = performance.now()
      const res = await fetch(url, {
        method: 'POST',
        headers: OVERPASS_HEADERS,
        body: 'data=' + encodeURIComponent(ql),
        signal: AbortSignal.timeout(OVERPASS_TIMEOUT_MS),
      })
      if (!res.ok) {
        const snippet = (await res.text()).slice(0, 200)
        throw new Error(`HTTP ${res.status}: ${snippet}`)
      }
      const data = await res.json()
      if (!Array.isArray(data?.elements)) {
        throw new Error('Respuesta JSON sin arreglo `elements`')
      }
      const elapsedMs = Math.round(performance.now() - t0)
      console.log(
        `[overpass] ${zone.id} desde ${new URL(url).host}: ${data.elements.length} elementos (${elapsedMs} ms)`,
      )
      return data
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      errors.push(`${url} -> ${msg}`)
      console.warn(`[overpass] falló ${zone.id} en ${url}: ${msg}`)
    }
  }

  throw new Error(
    `No se pudo descargar la zona "${zone.id}" desde Overpass:\n  ${errors.join('\n  ')}`,
  )
}

/**
 * Reglas de higiene OSM para decidir si un `way` entra en la red caminable.
 */
export function isWayAllowed(way) {
  const t = way.tags || {}
  const hw = t.highway
  // Excluye `*_link` (`primary_link`, `secondary_link`, `tertiary_link`), autopistas, etc.
  if (!ALLOWED_HIGHWAYS.has(hw)) return false
  if (t.foot === 'no' || t.foot === 'private' || t.foot === 'use_sidepath') return false
  if (
    (t.access === 'private' || t.access === 'no') &&
    t.foot !== 'yes' &&
    t.foot !== 'permissive' &&
    t.foot !== 'designated'
  ) {
    return false
  }
  // Los pasillos interiores viven en el mapeo propio de UDP Map, no en la capa calle.
  if (t.indoor === 'yes') return false
  if (t.sidewalk === 'no' && (hw === 'primary' || hw === 'secondary')) return false
  // Excluye vías de servicio vehiculares (estacionamientos, entradas de auto y rampas subterráneas).
  if (hw === 'service') {
    if (t.service === 'parking_aisle' || t.service === 'driveway') return false
    if (t.tunnel === 'yes' && t.foot !== 'yes') return false
    if (t.access === 'customers' && t.foot !== 'yes' && t.foot !== 'permissive') return false
  }
  return true
}

/**
 * Corta aristas en nodos con barreras cerradas al público (en Santiago Centro hay
 * más de 160 `barrier=gate` con `access=private|no` que atraviesan pasajes).
 */
function isBarrierBlocked(node) {
  const t = node.tags
  if (!t) return false
  if (t.foot === 'yes' || t.foot === 'permissive' || t.foot === 'designated') return false
  if (t.foot === 'no' || t.foot === 'private') return true
  if (t.access === 'private' || t.access === 'no') return true
  return false
}

/**
 * Propaga `wheelchair=no` desde nodos de barrera (p. ej. soleras o ascensores no
 * aptos), pero ignora nodos POI de Metro (`subway_entrance`/`station`): estos
 * suelen compartir vértice con la vereda superficial y envenenarían la calle,
 * mientras que las escaleras de bajada ya vienen marcadas como `highway=steps`.
 */
function isNodeWheelchairBarrier(node) {
  const t = node.tags
  if (!t || t.wheelchair !== 'no') return false
  if (t.railway === 'subway_entrance' || t.railway === 'station') return false
  return true
}

function wayMeta(tags) {
  let flags = 0
  const hw = tags.highway
  if (hw === 'steps') flags |= STREET_FLAG.STEPS
  if (FOOTWAY_TYPES.has(hw)) flags |= STREET_FLAG.FOOTWAY
  if (hw === 'service') flags |= STREET_FLAG.SERVICE
  if ((hw === 'primary' || hw === 'secondary') && tags.footway !== 'sidewalk') {
    flags |= STREET_FLAG.MAJOR_ROAD
  }
  if (tags.crossing || tags.footway === 'crossing') flags |= STREET_FLAG.CROSSING
  if (tags.bridge && tags.bridge !== 'no') flags |= STREET_FLAG.BRIDGE
  if (tags.tunnel === 'building_passage') flags |= STREET_FLAG.INDOOR_PASSAGE
  if (tags.tunnel && tags.tunnel !== 'no') flags |= STREET_FLAG.TUNNEL
  if (tags.ramp === 'yes' || tags['ramp:wheelchair'] === 'yes') flags |= STREET_FLAG.RAMP
  if (tags.wheelchair === 'yes') flags |= STREET_FLAG.WHEELCHAIR_YES
  if (tags.surface && ROUGH_SURFACES.has(tags.surface)) flags |= STREET_FLAG.SURFACE_ROUGH

  const incline = parseIncline(tags.incline)
  let wheelchairNo = false
  if (tags.wheelchair === 'no') wheelchairNo = true
  if (hw === 'steps' && tags.wheelchair !== 'yes' && tags['ramp:wheelchair'] !== 'yes') {
    wheelchairNo = true
  }
  if (Math.abs(incline.raw) > MAX_WHEELCHAIR_INCLINE_PCT) wheelchairNo = true
  if (wheelchairNo) flags |= STREET_FLAG.WHEELCHAIR_NO

  return { flags, hw, inclinePct: incline.rounded }
}

function largestComponents(nodeIds, adjMap, edgeAllowed = () => true) {
  const compId = new Map()
  const comps = []
  for (const id of nodeIds) {
    if (compId.has(id)) continue
    const cid = comps.length
    const queue = [id]
    compId.set(id, cid)
    for (let h = 0; h < queue.length; h++) {
      for (const edge of adjMap.get(queue[h]) || []) {
        if (!edgeAllowed(edge) || compId.has(edge.to)) continue
        compId.set(edge.to, cid)
        queue.push(edge.to)
      }
    }
    comps.push(queue)
  }
  comps.sort((a, b) => b.length - a.length)
  return comps
}

/**
 * Selecciona la componente conexa principal que contiene al campus ancla (entre
 * componentes significativas >= 50 nodos), evitando conservar fragmentos aislados
 * como senderos del cerro en Huechuraba.
 */
function pickAnchoredComponent(comps, rawNodes, anchor) {
  if (comps.length === 0) return new Set()
  let bestComp = comps[0]
  let bestDist = Infinity
  for (const comp of comps) {
    if (comp.length < 50) continue
    for (const id of comp) {
      const n = rawNodes.get(id)
      const d = fastDistM(n.lat, n.lon, anchor.lat, anchor.lng)
      if (d < bestDist) {
        bestDist = d
        bestComp = comp
      }
    }
  }
  return new Set(bestComp)
}

/**
 * Limpia, conecta y simplifica topológicamente los elementos OSM de una zona.
 */
export function buildZone(osmData, zone) {
  const { bbox, id: zoneId, anchor } = zone
  const rawNodes = new Map()
  for (const el of osmData.elements) {
    if (el.type === 'node') rawNodes.set(el.id, el)
  }

  const inBbox = (n) =>
    Boolean(n) &&
    n.lat >= bbox.south &&
    n.lat <= bbox.north &&
    n.lon >= bbox.west &&
    n.lon <= bbox.east

  const rawSegs = []
  for (const el of osmData.elements) {
    if (el.type !== 'way' || !el.nodes || el.nodes.length < 2) continue
    if (!isWayAllowed(el)) continue
    if (!el.nodes.some((id) => inBbox(rawNodes.get(id)))) continue

    const name = el.tags?.name || ''
    const { flags, hw, inclinePct } = wayMeta(el.tags || {})
    for (let i = 0; i < el.nodes.length - 1; i++) {
      const aId = el.nodes[i]
      const bId = el.nodes[i + 1]
      if (aId === bId) continue
      const na = rawNodes.get(aId)
      const nb = rawNodes.get(bId)
      if (!na || !nb || (!inBbox(na) && !inBbox(nb))) continue
      if (isBarrierBlocked(na) || isBarrierBlocked(nb)) continue

      let segFlags = flags
      if (isNodeWheelchairBarrier(na) || isNodeWheelchairBarrier(nb)) {
        segFlags |= STREET_FLAG.WHEELCHAIR_NO
      }
      rawSegs.push({ a: aId, b: bId, name, hw, flags: segFlags, inclinePct })
    }
  }

  // 1. Conservar solo la componente conexa principal anclada al campus.
  const adj = new Map()
  rawSegs.forEach((s, idx) => {
    if (!adj.has(s.a)) adj.set(s.a, [])
    if (!adj.has(s.b)) adj.set(s.b, [])
    adj.get(s.a).push({ to: s.b, idx, s })
    adj.get(s.b).push({ to: s.a, idx, s })
  })
  const comps = largestComponents(adj.keys(), adj)
  const mainSet = pickAnchoredComponent(comps, rawNodes, anchor)
  const keptSegs = rawSegs.filter((s) => mainSet.has(s.a) && mainSet.has(s.b))

  // 2. Garantizar 100% de conectividad en modo accesible: al retirar `STEPS` y
  //    `WHEELCHAIR_NO`, andenes y mesaninas subterráneas (`layer=-1`) quedan como
  //    islas desconectadas donde un snap atraparía rutas accesibles. Marcar esas
  //    islas como `WHEELCHAIR_NO` deja una única componente accesible superficial.
  const adjAcc = new Map()
  keptSegs.forEach((s, idx) => {
    if (!adjAcc.has(s.a)) adjAcc.set(s.a, [])
    if (!adjAcc.has(s.b)) adjAcc.set(s.b, [])
    adjAcc.get(s.a).push({ to: s.b, idx, flags: s.flags })
    adjAcc.get(s.b).push({ to: s.a, idx, flags: s.flags })
  })
  const accComps = largestComponents(
    adjAcc.keys(),
    adjAcc,
    (edge) => (edge.flags & (STREET_FLAG.STEPS | STREET_FLAG.WHEELCHAIR_NO)) === 0,
  )
  const mainAcc = pickAnchoredComponent(accComps, rawNodes, anchor)
  let prunedIslands = 0
  for (const s of keptSegs) {
    if (
      (s.flags & (STREET_FLAG.STEPS | STREET_FLAG.WHEELCHAIR_NO)) === 0 &&
      (!mainAcc.has(s.a) || !mainAcc.has(s.b))
    ) {
      s.flags |= STREET_FLAG.WHEELCHAIR_NO
      prunedIslands++
    }
  }

  // 3. Colapso topológico de nodos grado-2 que preservan (name, hw, flags, inclinePct)
  //    + simplificación geométrica Douglas-Peucker de 1,5 m.
  const adjSimp = new Map()
  keptSegs.forEach((s, idx) => {
    if (!adjSimp.has(s.a)) adjSimp.set(s.a, [])
    if (!adjSimp.has(s.b)) adjSimp.set(s.b, [])
    adjSimp.get(s.a).push({ to: s.b, idx, s })
    adjSimp.get(s.b).push({ to: s.a, idx, s })
  })

  const sameAttr = (x, y) =>
    x.name === y.name && x.hw === y.hw && x.flags === y.flags && x.inclinePct === y.inclinePct

  const isAnchor = (id) => {
    const inc = adjSimp.get(id)
    if (!inc || inc.length !== 2) return true
    if (!sameAttr(inc[0].s, inc[1].s) || inc[0].to === inc[1].to) return true
    return false
  }

  const visited = new Uint8Array(keptSegs.length)
  const simpEdges = []

  function trace(startId, first) {
    visited[first.idx] = 1
    const n0 = rawNodes.get(startId)
    // Orden GeoJSON [lng, lat]
    const pts = [[n0.lon, n0.lat]]
    let cur = first.to
    const n1 = rawNodes.get(cur)
    let distM = haversineM(n0.lat, n0.lon, n1.lat, n1.lon)
    pts.push([n1.lon, n1.lat])

    while (!isAnchor(cur)) {
      const inc = adjSimp.get(cur)
      const next = visited[inc[0].idx] ? inc[1] : inc[0]
      if (!next || visited[next.idx]) break
      visited[next.idx] = 1
      const prevNode = rawNodes.get(cur)
      cur = next.to
      const curNode = rawNodes.get(cur)
      distM += haversineM(prevNode.lat, prevNode.lon, curNode.lat, curNode.lon)
      pts.push([curNode.lon, curNode.lat])
    }

    return {
      uOsm: startId,
      vOsm: cur,
      ...first.s,
      pts: douglasPeucker(pts, DOUGLAS_PEUCKER_TOL_M),
      distM,
    }
  }

  for (const id of adjSimp.keys()) {
    if (!isAnchor(id)) continue
    for (const edge of adjSimp.get(id)) {
      if (!visited[edge.idx]) simpEdges.push(trace(id, edge))
    }
  }
  // Ciclos cerrados donde todos los vértices tienen grado 2 e iguales atributos.
  for (let i = 0; i < keptSegs.length; i++) {
    if (visited[i]) continue
    const startId = keptSegs[i].a
    const first = adjSimp.get(startId).find((edge) => edge.idx === i)
    if (first) simpEdges.push(trace(startId, first))
  }

  const nodeIndex = new Map()
  const nodes = []
  const getNodeIdx = (osmId) => {
    let idx = nodeIndex.get(osmId)
    if (idx === undefined) {
      idx = nodes.length
      nodeIndex.set(osmId, idx)
      const n = rawNodes.get(osmId)
      nodes.push([n.lon, n.lat])
    }
    return idx
  }

  const edges = simpEdges.map((edge) => ({
    u: getNodeIdx(edge.uOsm),
    v: getNodeIdx(edge.vOsm),
    // Distancia en decímetros (mínimo 1 dm = 0,1 m) para mantener enteros compactos.
    d: Math.max(1, Math.round(edge.distM * 10)),
    f: edge.flags,
    hw: edge.hw,
    name: edge.name,
    inclinePct: edge.inclinePct,
    shape: edge.pts.slice(1, -1),
  }))

  return {
    zoneId,
    bbox,
    nodes,
    edges,
    stats: {
      rawSegs: rawSegs.length,
      keptSegs: keptSegs.length,
      prunedIslands,
    },
  }
}

/**
 * Serializa las zonas al formato compacto `v: 1` consumido por `streetGraph.ts`.
 */
export function serializeAsset(zones, generatedAt = new Date().toISOString().slice(0, 10)) {
  const names = ['']
  const nameMap = new Map([['', 0]])
  const highways = []
  const hwMap = new Map()

  const getNameIdx = (value) => {
    let idx = nameMap.get(value)
    if (idx === undefined) {
      idx = names.length
      nameMap.set(value, idx)
      names.push(value)
    }
    return idx
  }

  const getHwIdx = (value) => {
    let idx = hwMap.get(value)
    if (idx === undefined) {
      idx = highways.length
      hwMap.set(value, idx)
      highways.push(value)
    }
    return idx
  }

  const outZones = zones.map((zone) => {
    const oLng = Math.round(zone.bbox.west * QUANTIZATION)
    const oLat = Math.round(zone.bbox.south * QUANTIZATION)

    // Coordenadas de nodos en offsets enteros [dLng, dLat, ...] desde `origin`.
    const n = new Array(zone.nodes.length * 2)
    for (let i = 0; i < zone.nodes.length; i++) {
      n[i * 2] = Math.round(zone.nodes[i][0] * QUANTIZATION) - oLng
      n[i * 2 + 1] = Math.round(zone.nodes[i][1] * QUANTIZATION) - oLat
    }

    // 6 enteros por arista: [u, v, distDm, flags, nameIdx, hwIdx]
    const e = new Array(zone.edges.length * 6)
    // Polilíneas dispersas: [edgeIdx, count, dLng0, dLat0, ...] en deltas acumulados desde `u`
    const s = []
    // Pendientes no nulas: [edgeIdx, inclinePct, ...]
    const inc = []

    for (let i = 0; i < zone.edges.length; i++) {
      const ed = zone.edges[i]
      const base = i * 6
      e[base] = ed.u
      e[base + 1] = ed.v
      e[base + 2] = ed.d
      e[base + 3] = ed.f
      e[base + 4] = getNameIdx(ed.name)
      e[base + 5] = getHwIdx(ed.hw)

      if (ed.inclinePct !== 0) inc.push(i, ed.inclinePct)

      if (ed.shape.length > 0) {
        s.push(i, ed.shape.length)
        let prevLng = n[ed.u * 2]
        let prevLat = n[ed.u * 2 + 1]
        for (const pt of ed.shape) {
          const curLng = Math.round(pt[0] * QUANTIZATION) - oLng
          const curLat = Math.round(pt[1] * QUANTIZATION) - oLat
          s.push(curLng - prevLng, curLat - prevLat)
          prevLng = curLng
          prevLat = curLat
        }
      }
    }

    return {
      id: zone.zoneId,
      // Orden GeoJSON estándar [west, south, east, north]
      bbox: [zone.bbox.west, zone.bbox.south, zone.bbox.east, zone.bbox.north],
      origin: [oLng, oLat],
      n,
      e,
      s,
      inc,
    }
  })

  return {
    v: 1,
    q: QUANTIZATION,
    generatedAt,
    highways,
    names,
    zones: outZones,
  }
}

function parseCliArgs(argv) {
  let fromDir = null
  let outPath = DEFAULT_OUT_PATH
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--from-dir' && argv[i + 1]) {
      fromDir = resolve(argv[++i])
    } else if (argv[i] === '--out' && argv[i + 1]) {
      outPath = resolve(argv[++i])
    }
  }
  return { fromDir, outPath }
}

function readLocalZone(dir, zone) {
  const candidates = [join(dir, `osm-${zone.id}.json`), join(dir, zone.fallbackFile)]
  for (const filePath of candidates) {
    if (existsSync(filePath)) {
      console.log(`[local] ${zone.id} desde ${filePath}`)
      return JSON.parse(readFileSync(filePath, 'utf8'))
    }
  }
  throw new Error(
    `No se encontró respaldo OSM para "${zone.id}" en ${dir} (probados: ${candidates.join(', ')})`,
  )
}

async function main() {
  const { fromDir, outPath } = parseCliArgs(process.argv.slice(2))
  const builtZones = []

  for (let i = 0; i < ZONES.length; i++) {
    const zone = ZONES[i]
    const raw = fromDir ? readLocalZone(fromDir, zone) : await fetchOverpassZone(zone)
    builtZones.push(buildZone(raw, zone))
    // Pausa breve entre consultas consecutivas a Overpass para evitar HTTP 429.
    if (!fromDir && i < ZONES.length - 1) {
      await new Promise((r) => setTimeout(r, OVERPASS_PAUSE_MS))
    }
  }

  const asset = serializeAsset(builtZones)
  const json = JSON.stringify(asset)

  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, json, 'utf8')

  const rawBytes = Buffer.byteLength(json, 'utf8')
  const gz6 = gzipSync(json, { level: 6 }).length
  const gz9 = gzipSync(json, { level: 9 }).length
  const br6 = brotliCompressSync(json, {
    params: { [zlibConst.BROTLI_PARAM_QUALITY]: 6 },
  }).length
  const br11 = brotliCompressSync(json, {
    params: { [zlibConst.BROTLI_PARAM_QUALITY]: 11 },
  }).length

  console.log(`\nGrafo peatonal escrito en ${outPath}`)
  for (let i = 0; i < builtZones.length; i++) {
    const bz = builtZones[i]
    const outZ = asset.zones[i]
    console.log(
      `  ${bz.zoneId.padEnd(10)} nodos=${bz.nodes.length}, aristas=${bz.edges.length}, ` +
        `islasAccesiblesPodadas=${bz.stats.prunedIslands}, pendientes=${outZ.inc.length / 2}`,
    )
  }
  const totalNodes = builtZones.reduce((acc, z) => acc + z.nodes.length, 0)
  const totalEdges = builtZones.reduce((acc, z) => acc + z.edges.length, 0)
  console.log(
    `  total      nodos=${totalNodes}, aristas=${totalEdges}, calles=${asset.names.length - 1}, highways=${asset.highways.length}`,
  )
  console.log(`  raw        ${(rawBytes / 1024).toFixed(1)} KB (${rawBytes} B)`)
  console.log(
    `  gzip       lvl6=${(gz6 / 1024).toFixed(1)} KB (${gz6} B) | lvl9=${(gz9 / 1024).toFixed(1)} KB (${gz9} B)`,
  )
  console.log(
    `  brotli     lvl6=${(br6 / 1024).toFixed(1)} KB | lvl11=${(br11 / 1024).toFixed(1)} KB`,
  )
}

const isDirectRun =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
if (isDirectRun) {
  main().catch((err) => {
    console.error('[build-walk-graph] Error:', err)
    process.exit(1)
  })
}
