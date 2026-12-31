#!/usr/bin/env node
// Vuelca lo que YA hay mapeado de una o más facultades, y las huellas de OSM.
//
//   node leer_zona.mjs ingenieria[,otra] salida/zona.json
//
// Solo lee, con la clave pública del frontend (.env en la raíz del repo).
// El origen del plano local es el centroide del perímetro: guárdalo, porque
// todas las demás herramientas trabajan en metros (x este, y NORTE) desde ahí.
import fs from 'node:fs'

const [ids, out] = process.argv.slice(2)
if (!ids || !out) throw new Error('uso: leer_zona.mjs <facultad[,facultad]> <salida.json>')

const env = Object.fromEntries(
  fs
    .readFileSync('.env', 'utf8')
    .split(/\r?\n/)
    .filter((l) => /^\w+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
)
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_ANON_KEY
async function get(query) {
  const r = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/${query}`, { headers: { apikey: key } })
  const body = await r.json()
  if (r.ok) return body
  console.warn(`! ${query.split('?')[0]}: ${body.message}`)
  return []
}

const of = `in.(${ids})`
const zona = {
  faculties: await get(`faculties?id=${of}&select=id,name,short_name,lat,lng,polygon`),
  buildings: await get(`buildings?faculty_id=${of}&select=*`),
  areas: await get(`areas?faculty_id=${of}&select=*`),
  outdoor_elements: await get(`outdoor_elements?faculty_id=${of}&select=*`),
  nav_nodes: await get(`nav_nodes?faculty_id=${of}&select=*`),
  nav_edges: await get(`nav_edges?faculty_id=${of}&select=*`),
  pins: await get(`pins?faculty_id=${of}&select=*`),
}
zona.building_floors = zona.buildings.length
  ? await get(`building_floors?building_id=in.(${zona.buildings.map((b) => b.id)})&select=*`)
  : []

const ring = zona.faculties.flatMap((f) => f.polygon?.coordinates[0].slice(1) ?? [[f.lng, f.lat]])
if (!ring.length) throw new Error(`No existe la facultad ${ids}`)
const mean = (i) => ring.reduce((s, p) => s + p[i], 0) / ring.length
zona.origen = [+mean(0).toFixed(6), +mean(1).toFixed(6)]

const [lng, lat] = zona.origen
const box = [lat - 0.0012, lng - 0.0015, lat + 0.0012, lng + 0.0015].join()
zona.osm = []
try {
  const r = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'User-Agent': 'generic-client/1.0' },
    body: new URLSearchParams({ data: `[out:json][timeout:40];way["building"](${box});out geom tags;` }),
    signal: AbortSignal.timeout(50_000),
  })
  zona.osm = (await r.json()).elements.map((e) => ({
    id: e.id,
    tags: e.tags,
    ring: e.geometry.map((g) => [g.lon, g.lat]),
  }))
} catch (e) {
  console.warn(`! OSM no respondió (${e.message}). Se puede seguir solo con la base.`)
}
fs.writeFileSync(out, JSON.stringify(zona))

const kx = 111320 * Math.cos((lat * Math.PI) / 180)
const m = ([a, b]) => [+((a - lng) * kx).toFixed(1), +((b - lat) * 111320).toFixed(1)]
console.log('origen', zona.origen.join(', '), '· metros: x este, y norte')
for (const f of zona.faculties) console.log(`\nPERÍMETRO ${f.id}`, JSON.stringify(f.polygon?.coordinates[0].map(m) ?? null))
for (const b of zona.buildings) {
  const pisos = zona.building_floors.filter((f) => f.building_id === b.id).map((f) => f.level)
  console.log(`\nEDIFICIO ${b.id} «${b.name}» alto=${b.height_m} techo=${b.roof_style ?? '-'} pisos=${pisos.sort((x, y) => x - y)}`)
  console.log('  ', JSON.stringify(b.footprint.coordinates[0].map(m)))
}
for (const a of zona.areas) console.log(`\nÁREA ${a.kind} «${a.name}» ${a.building_id ?? 'exterior'} piso=${a.floor} id=${a.id}\n  `, JSON.stringify(a.polygon.coordinates[0].map(m)))
console.log(`\n${zona.outdoor_elements.length} elementos · ${zona.nav_nodes.length} nodos · ${zona.pins.length} pines · ${zona.osm.length} huellas OSM`)
for (const p of zona.pins) console.log('  pin', p.category_id, `«${p.title}»`, 'piso', p.floor, m([p.lng, p.lat]).join())
for (const o of zona.osm) console.log('  osm', o.id, o.tags.name ?? '', 'pisos', o.tags['building:levels'] ?? '?', JSON.stringify(o.ring.map(m)))
