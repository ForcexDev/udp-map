import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { floorName, isCoreKind } from '@/features/mapping/areaStyles'
import type { FacultyMapping } from '@/features/mapping/api'
import { useMapping } from '@/features/mapping/useMapping'
import { normalizePlace, searchPlaces } from '@/features/map/placeSearch'
import { roomSubtitle } from '@/features/map/roomSubtitle'
import { categoryById } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import type { Area, Faculty, Pin } from '@/shared/types/database'
import { isLivePin } from '@/shared/utils/expiry'
import { formatFloorRange, preferredPinFloor } from '@/shared/utils/floorVisibility'
import { haversineMeters, type LatLng } from '@/shared/utils/geo'
import { polygonCentroid } from '@/shared/utils/geometry'
import { localizedName } from '@/shared/utils/localized'
import { searchRooms } from '@/shared/utils/roomSearch'
import { isFacultyAnchorPin, type NavEndpoint } from '@/shared/utils/routing'
import { foldText } from '@/shared/utils/text'
import { useRoutingInfraPins } from './useUnifiedRouter'

// ─────────────────────────────────────────────────────────────────────────────
// Buscador unificado Pin-a-Pin (`useEndpointSearch`).
//
// Reutiliza los motores existentes sin duplicar reglas:
// - `placeSearch` (facultades, edificios, direcciones UDP y anexos V432-SE)
// - `roomSearch` (códigos posicionales E441.1.S106, 302, etc.)
// - TODOS los pines vivos (salas, baños, casinos, entradas, ascensores, rampas,
//   eventos y reportes vigentes)
// - Áreas mapeadas nombradas (excluyendo núcleos salvo coincidencia explícita)
// - Entradas cercanas (`entrada`/`rampa`) con indicador de rampa accesible.
// ─────────────────────────────────────────────────────────────────────────────

export const RECENT_NAV_ENDPOINTS_KEY = 'udpmap.recentNavEndpoints.v1'
const MAX_RECENT = 5
const EMPTY_PINS: Pin[] = []

export type EndpointSearchKind = 'room' | 'pin' | 'building' | 'area' | 'faculty' | 'entrance'

export interface EndpointSearchItem {
  id: string
  kind: EndpointSearchKind
  title: string
  subtitle: string
  badge?: string | null
  categoryId?: string | null
  hasRamp?: boolean
  distanceMeters: number | null
  score: number
  endpoint: NavEndpoint
}

export interface SearchNavEndpointsInput {
  query: string
  faculties: Faculty[]
  mapping: FacultyMapping
  pins: Pin[]
  infraPins?: Pin[]
  language?: string
  referenceLocation?: LatLng | null
  limit?: number
  nowMs?: number
}

function pinSubtitle(
  pin: Pin,
  faculties: Faculty[],
  mapping: FacultyMapping,
  language: string,
): string {
  if (pin.room_code) return roomSubtitle(pin, faculties, language)
  const parts: string[] = []
  const bldg = pin.building_id ? mapping.buildings.find((b) => b.id === pin.building_id) : undefined
  const fac = pin.faculty_id ? faculties.find((f) => f.id === pin.faculty_id) : undefined
  const bldgLabel = bldg ? bldg.short_name || bldg.name : null
  const facLabel = fac ? localizedName(fac, language) : null

  if (bldgLabel) parts.push(bldgLabel)
  if (facLabel) {
    // Mostrar siempre la facultad salvo cuando el edificio ya lleva exactamente ese mismo nombre
    // (ej. «Biblioteca Nicanor Parra» creada con Pisos rápidos).
    const dup =
      bldgLabel !== null &&
      (foldText(bldgLabel) === foldText(facLabel) ||
        foldText(facLabel).includes(foldText(bldgLabel)))
    if (!dup) parts.push(facLabel)
  }
  if (pin.floor !== null) {
    const fl = formatFloorRange(pin.floor, pin.floor_to, (lv) => {
      const bf = mapping.floors.find((f) => f.building_id === pin.building_id && f.level === lv)
      return floorName(lv, bf?.label ?? null)
    })
    if (fl) parts.push(fl)
  }
  const cat = pin.category_id ? categoryById(pin.category_id) : undefined
  if (parts.length === 0 && cat) parts.push(localizedName(cat, language))
  return parts.join(' · ')
}

/** Determina si una rampa corresponde a una entrada física (mismo edificio <= 40 m o misma facultad <= 30 m). */
function rampBelongsToEntrance(ramp: Pin, entrance: Pin): boolean {
  const dist = haversineMeters({ lat: ramp.lat, lng: ramp.lng }, { lat: entrance.lat, lng: entrance.lng })
  if (ramp.building_id && entrance.building_id && ramp.building_id === entrance.building_id) {
    return dist <= 40
  }
  const sameFac = !ramp.faculty_id || !entrance.faculty_id || ramp.faculty_id === entrance.faculty_id
  return sameFac && dist <= 30
}

export function pinToNavEndpoint(
  pin: Pin,
  faculties: Faculty[],
  mapping: FacultyMapping,
  language = 'es',
): NavEndpoint {
  return {
    kind: 'pin',
    pinId: pin.id,
    label: pin.title,
    subtitle: pinSubtitle(pin, faculties, mapping, language),
    lat: pin.lat,
    lng: pin.lng,
    facultyId: pin.faculty_id,
    buildingId: pin.building_id,
    floor: pin.floor,
    floorTo: pin.floor_to ?? null,
    roomCode: pin.room_code,
    categoryId: pin.category_id,
    areaId: pin.area_id,
  }
}

/**
 * Entradas reales cercanas (`entrada` y `rampa`), excluyendo pines ancla de facultad,
 * ordenadas por proximidad al punto de referencia y etiquetando `hasRamp`.
 */
export function findNearbyEntrances(
  infraPins: readonly Pin[],
  faculties: readonly Faculty[],
  mapping: FacultyMapping,
  referenceLocation?: LatLng | null,
  language = 'es',
  limit = 4,
  nowMs = Date.now(),
): EndpointSearchItem[] {
  const live = infraPins.filter(
    (p) =>
      p.type === 'place' &&
      isLivePin(p, nowMs) &&
      (p.category_id === 'entrada' || p.category_id === 'rampa') &&
      !isFacultyAnchorPin(p, faculties),
  )

  const ramps = live.filter((p) => p.category_id === 'rampa')
  const entrances = live.filter((p) => p.category_id === 'entrada')
  // Incluir rampas independientes solo cuando no pertenecen ya a una entrada cercana.
  const standaloneRamps = ramps.filter((r) => !entrances.some((e) => rampBelongsToEntrance(r, e)))

  const pool = [...entrances, ...standaloneRamps]
  const items: EndpointSearchItem[] = pool.map((pin) => {
    const hasRamp =
      pin.category_id === 'rampa' || ramps.some((r) => rampBelongsToEntrance(r, pin))
    const dist = referenceLocation
      ? Math.round(haversineMeters(referenceLocation, { lat: pin.lat, lng: pin.lng }))
      : null
    const sub = pinSubtitle(pin, [...faculties], mapping, language)
    return {
      id: `entrance:${pin.id}`,
      kind: 'entrance',
      title: pin.title,
      subtitle: sub || 'Entrada',
      badge: hasRamp ? 'Rampa' : null,
      categoryId: pin.category_id,
      hasRamp,
      distanceMeters: dist,
      score: dist ?? 0,
      endpoint: pinToNavEndpoint(pin, [...faculties], mapping, language),
    }
  })

  items.sort((a, b) => {
    if (a.distanceMeters !== null && b.distanceMeters !== null) {
      return a.distanceMeters - b.distanceMeters
    }
    return a.title.localeCompare(b.title, 'es')
  })

  return items.slice(0, limit)
}

/**
 * Búsqueda unificada pura para `EndpointPicker`. Combina lugares, salas, pines
 * vivos (incluidos eventos y reportes) y áreas nombradas sin duplicados.
 */
export function searchNavEndpoints(input: SearchNavEndpointsInput): EndpointSearchItem[] {
  const {
    query,
    faculties,
    mapping,
    pins,
    infraPins = [],
    language = 'es',
    referenceLocation = null,
    limit = 16,
    nowMs = Date.now(),
  } = input

  const trimmed = query.trim()
  if (!trimmed) return []

  const normQuery = foldText(trimmed)
  const normPlace = normalizePlace(trimmed)
  const words = normQuery.split(/\s+/).filter(Boolean)

  // Combinar pines del mapa + pines infra sin duplicar por id, filtrando expirados.
  const pinById = new Map<string, Pin>()
  for (const p of [...pins, ...infraPins]) {
    if (!isLivePin(p, nowMs)) continue
    if (!pinById.has(p.id)) pinById.set(p.id, p)
  }
  const livePins = [...pinById.values()]
  const liveRamps = livePins.filter((p) => p.type === 'place' && p.category_id === 'rampa')

  const distOf = (lat: number, lng: number) =>
    referenceLocation ? Math.round(haversineMeters(referenceLocation, { lat, lng })) : null

  const results: EndpointSearchItem[] = []
  const seenPinIds = new Set<string>()

  // 1. Salas por código posicional (`roomSearch`)
  const matchedRooms = searchRooms(livePins, trimmed, 8)
  for (let idx = 0; idx < matchedRooms.length; idx++) {
    const pin = matchedRooms[idx]
    seenPinIds.add(pin.id)
    const floor = preferredPinFloor(pin)
    results.push({
      id: `room:${pin.id}`,
      kind: 'room',
      title: pin.title,
      subtitle: roomSubtitle(pin, faculties, language),
      badge: floor !== null ? (floor < 0 ? `S${Math.abs(floor)}` : `P${floor}`) : null,
      categoryId: pin.category_id,
      distanceMeters: distOf(pin.lat, pin.lng),
      score: idx < 3 ? 0 : 1,
      endpoint: pinToNavEndpoint(pin, faculties, mapping, language),
    })
  }

  // 2. Facultades, edificios y direcciones UDP (`placeSearch`)
  const matchedPlaces = searchPlaces(faculties, mapping.buildings, trimmed, language, 'map')
  const matchedFacultyNames = new Set(
    matchedPlaces
      .filter((p) => p.faculty && !p.building)
      .map((p) => `${p.faculty!.id}::${foldText(p.title)}`),
  )
  for (const place of matchedPlaces) {
    if (place.building) {
      // Evitar duplicar edificios base cuyo nombre es idéntico al de su facultad (ej. «Biblioteca Nicanor Parra»).
      if (matchedFacultyNames.has(`${place.building.faculty_id}::${foldText(place.title)}`)) {
        continue
      }
      const [lng, lat] = polygonCentroid(place.building.footprint)
      results.push({
        id: `building:${place.building.id}`,
        kind: 'building',
        title: place.title,
        subtitle: place.address || place.campus,
        badge: place.building.short_name,
        distanceMeters: distOf(lat, lng),
        score: place.score,
        endpoint: {
          kind: 'building',
          buildingId: place.building.id,
          facultyId: place.building.faculty_id,
          label: place.title,
          subtitle: place.address,
          lat,
          lng,
        },
      })
    } else if (place.faculty) {
      results.push({
        id: `faculty:${place.faculty.id}`,
        kind: 'faculty',
        title: place.title,
        subtitle: place.address || place.campus,
        distanceMeters: distOf(place.faculty.lat, place.faculty.lng),
        score: place.score + 0.2,
        endpoint: {
          kind: 'faculty',
          facultyId: place.faculty.id,
          label: place.title,
          subtitle: place.address,
          lat: place.faculty.lat,
          lng: place.faculty.lng,
        },
      })
    }
  }

  // 3. Todos los pines vivos (salas sin código, casinos, baños, entradas, rampas, eventos, reportes)
  if (normQuery.length >= 2) {
    for (const pin of livePins) {
      if (seenPinIds.has(pin.id)) continue
      if (isFacultyAnchorPin(pin, faculties)) continue
      const titleFold = foldText(pin.title)
      const descFold = pin.description ? foldText(pin.description) : ''
      const cat = pin.category_id ? categoryById(pin.category_id) : undefined
      const catFold = cat ? `${foldText(cat.name)} ${foldText(cat.name_en)}` : ''
      const fac = pin.faculty_id ? faculties.find((f) => f.id === pin.faculty_id) : undefined
      const facFold = fac ? foldText(fac.name) : ''
      const hay = `${titleFold} ${descFold} ${catFold} ${facFold}`
      if (!words.every((w) => hay.includes(w))) continue

      let score = 3
      if (titleFold === normQuery) score = 0.5
      else if (titleFold.startsWith(normQuery)) score = 1.2
      else if (titleFold.includes(normQuery)) score = 2
      else if (catFold.includes(normQuery)) score = 2.5

      const isEnt = pin.category_id === 'entrada' || pin.category_id === 'rampa'
      const hasRamp =
        pin.category_id === 'rampa' ||
        (pin.category_id === 'entrada' && liveRamps.some((r) => rampBelongsToEntrance(r, pin)))

      const floor = preferredPinFloor(pin)
      results.push({
        id: `pin:${pin.id}`,
        kind: isEnt ? 'entrance' : 'pin',
        title: pin.title,
        subtitle: pinSubtitle(pin, faculties, mapping, language),
        badge:
          hasRamp
            ? 'Rampa'
            : floor !== null
              ? floor < 0
                ? `S${Math.abs(floor)}`
                : `P${floor}`
              : pin.type === 'event'
                ? 'Evento'
                : null,
        categoryId: pin.category_id,
        hasRamp,
        distanceMeters: distOf(pin.lat, pin.lng),
        score,
        endpoint: pinToNavEndpoint(pin, faculties, mapping, language),
      })
    }
  }

  // 4. Áreas nombradas del mapeo (excluyendo núcleos salvo coincidencia explícita)
  if (normPlace.length >= 2) {
    for (const area of mapping.areas) {
      const nameFold = foldText(area.name)
      if (!nameFold || nameFold === 'sin definir') continue
      if (isCoreKind(area.kind) && !nameFold.includes(normQuery)) continue
      if (!words.every((w) => nameFold.includes(w))) continue

      const [lng, lat] = polygonCentroid(area.polygon)
      const subtitle = areaSubtitle(area, faculties, mapping, language)
      results.push({
        id: `area:${area.id}`,
        kind: 'area',
        title: area.name,
        subtitle,
        badge:
          area.floor !== null ? (area.floor < 0 ? `S${Math.abs(area.floor)}` : `P${area.floor}`) : null,
        distanceMeters: distOf(lat, lng),
        score: nameFold.startsWith(normQuery) ? 1.5 : 2.6,
        endpoint: {
          kind: 'area',
          areaId: area.id,
          facultyId: area.faculty_id,
          buildingId: area.building_id,
          floor: area.floor,
          label: area.name,
          subtitle,
          lat,
          lng,
        },
      })
    }
  }

  results.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score
    if (a.distanceMeters !== null && b.distanceMeters !== null) {
      return a.distanceMeters - b.distanceMeters
    }
    return a.title.localeCompare(b.title, 'es', { numeric: true })
  })

  return results.slice(0, limit)
}

function areaSubtitle(
  area: Area,
  faculties: Faculty[],
  mapping: FacultyMapping,
  language: string,
): string {
  const parts: string[] = []
  const bldg = area.building_id
    ? mapping.buildings.find((b) => b.id === area.building_id)
    : undefined
  if (bldg) parts.push(bldg.short_name || bldg.name)
  if (area.floor !== null) {
    const bf = mapping.floors.find(
      (f) => f.building_id === area.building_id && f.level === area.floor,
    )
    parts.push(floorName(area.floor, bf?.label ?? null))
  }
  if (!bldg) {
    const fac = faculties.find((f) => f.id === area.faculty_id)
    if (fac) parts.push(localizedName(fac, language))
  }
  return parts.join(' · ')
}

// ── Recientes en localStorage ───────────────────────────────────────────────

export function loadRecentNavEndpoints(): NavEndpoint[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(RECENT_NAV_ENDPOINTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as NavEndpoint[]).slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

export function saveRecentNavEndpoint(ep: NavEndpoint): NavEndpoint[] {
  if (ep.kind === 'gps') return loadRecentNavEndpoints()
  const keyOf = (x: NavEndpoint) => {
    if (x.kind === 'pin') return `pin:${x.pinId}`
    if (x.kind === 'building') return `building:${x.buildingId}`
    if (x.kind === 'area') return `area:${x.areaId}`
    if (x.kind === 'faculty') return `faculty:${x.facultyId}`
    if (x.kind === 'coord') return `coord:${x.lat.toFixed(5)},${x.lng.toFixed(5)}`
    return 'gps'
  }
  const targetKey = keyOf(ep)
  const next = [ep, ...loadRecentNavEndpoints().filter((x) => keyOf(x) !== targetKey)].slice(
    0,
    MAX_RECENT,
  )
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RECENT_NAV_ENDPOINTS_KEY, JSON.stringify(next))
    }
  } catch {
    // Modo privado o cuota llena: ignorar en silencio.
  }
  return next
}

// ── Hook React ──────────────────────────────────────────────────────────────

export interface UseEndpointSearchOptions {
  pins?: Pin[]
  referenceLocation?: LatLng | null
  limit?: number
}

export function useEndpointSearch(query: string, options: UseEndpointSearchOptions = {}) {
  const { i18n } = useTranslation()
  const faculties = useFaculties()
  const { mapping } = useMapping()
  const infraQuery = useRoutingInfraPins(true)
  const infraPins = infraQuery.data ?? EMPTY_PINS
  const pins = options.pins ?? EMPTY_PINS
  const referenceLocation = options.referenceLocation ?? null
  const limit = options.limit ?? 16

  const results = useMemo(
    () =>
      searchNavEndpoints({
        query,
        faculties,
        mapping,
        pins,
        infraPins,
        language: i18n.language,
        referenceLocation,
        limit,
      }),
    [query, faculties, mapping, pins, infraPins, i18n.language, referenceLocation, limit],
  )

  const nearbyEntrances = useMemo(
    () =>
      findNearbyEntrances(
        infraPins,
        faculties,
        mapping,
        referenceLocation,
        i18n.language,
        4,
      ),
    [infraPins, faculties, mapping, referenceLocation, i18n.language],
  )

  return {
    results,
    nearbyEntrances,
    isLoadingInfra: infraQuery.isLoading,
  }
}
