import { useQuery } from '@tanstack/react-query'
import type { Area, Building, BuildingFloor, OutdoorElement, Pin } from '@/shared/types/database'
import { closestPointOnPolygon, smallestContaining } from '@/shared/utils/geometry'
import {
  formatFloorRange,
  GROUND_LEVEL,
  normalizeFloorRange,
  pinCoversFloor,
} from '@/shared/utils/floorVisibility'
import { fetchAllMapping, fetchOutdoorElements, type FacultyMapping } from './api'
import { publishMapping } from './mappingCache'

// ─────────────────────────────────────────────────────────────────────────────
// El mapeo interior, para el mapa público.
//
// Se trae ENTERO y una sola vez: son unas decenas de polígonos para todo el
// campus, mucho menos que un tile del mapa. Pedirlo por facultad obligaría a
// refetchear cada vez que alguien cruza la calle.
//
// `staleTime` alto porque esto cambia cuando alguien mapea, no cuando alguien
// publica: revalidarlo cada minuto sería preguntar por algo que casi nunca se
// mueve.
// ─────────────────────────────────────────────────────────────────────────────

const EMPTY: FacultyMapping = { buildings: [], floors: [], areas: [] }

export function useMapping() {
  const query = useQuery({
    queryKey: ['mapping', 'all'],
    queryFn: async () => {
      const data = await fetchAllMapping()
      // La capa de servicios de pines lo necesita sin pasar por React, para
      // deducir edificio y área al crear o mover un pin.
      publishMapping(data)
      return data
    },
    staleTime: 5 * 60_000,
    // Si falla, el mapa tiene que seguir funcionando sin el interior. Un error
    // aquí no puede tumbar la pantalla principal.
    retry: 1,
  })

  return {
    mapping: query.data ?? EMPTY,
    isLoading: query.isLoading,
    error: query.error,
  }
}

const NO_ELEMENTS: OutdoorElement[] = []

/** Árboles, rejas y cubiertas del exterior. Sin ellos el mapa sigue entero. */
export function useOutdoorElements(): OutdoorElement[] {
  const query = useQuery({
    queryKey: ['mapping', 'outdoor-elements'],
    queryFn: fetchOutdoorElements,
    staleTime: 5 * 60_000,
    retry: 1,
  })
  return query.data ?? NO_ELEMENTS
}

/** El edificio cuya huella contiene el punto, o null si está al aire libre. */
export function buildingAt(buildings: Building[], lng: number, lat: number): Building | null {
  return smallestContaining(
    buildings.map((b) => ({ ...b, polygon: b.footprint })),
    lng,
    lat,
  )
}

/**
 * El área que contiene el punto EN esa planta.
 *
 * Se filtra por planta antes de comparar: sin eso, un punto del piso 3 caería
 * en el área que está debajo en el piso 1, porque desde arriba ocupan el mismo
 * sitio. `floor` null busca entre las áreas exteriores.
 */
export function areaAt(areas: Area[], lng: number, lat: number, floor: number | null): Area | null {
  return smallestContaining(
    areas.filter((a) => a.floor === floor),
    lng,
    lat,
  )
}

/** Las plantas de un edificio, de arriba abajo, como se leen en un ascensor. */
export function floorsOf(floors: BuildingFloor[], buildingId: string): BuildingFloor[] {
  return floors.filter((f) => f.building_id === buildingId).sort((a, b) => b.level - a.level)
}

export interface FacultyLevel {
  level: number
  /** La etiqueta del primer edificio que le puso una ("Zócalo", "Entrepiso"). */
  label: string | null
  /** Cuántos edificios de la facultad llegan a esta planta. */
  buildings: number
}

/**
 * Las plantas de una FACULTAD: la unión de las de sus edificios, de arriba
 * abajo y sin repetir.
 *
 * Es lo que alimenta el selector, porque la planta es un contexto de facultad y
 * no de edificio. Si el Vergara 432 tiene dos subterráneos y los demás ninguno,
 * el selector ofrece S1 y S2 igualmente: elegirlos enseña el subterráneo del
 * único edificio que lo tiene, que es exactamente la respuesta correcta a
 * "¿qué hay en el subterráneo de esta facultad?".
 */
export function facultyLevels(mapping: FacultyMapping, facultyId: string): FacultyLevel[] {
  const ofFaculty = new Set(
    mapping.buildings.filter((b) => b.faculty_id === facultyId).map((b) => b.id),
  )

  const byLevel = new Map<number, FacultyLevel>()
  for (const floor of mapping.floors) {
    if (!ofFaculty.has(floor.building_id)) continue
    const existing = byLevel.get(floor.level)
    if (existing) {
      existing.buildings += 1
      existing.label = existing.label ?? floor.label
    } else {
      byLevel.set(floor.level, { level: floor.level, label: floor.label, buildings: 1 })
    }
  }

  return [...byLevel.values()].sort((a, b) => b.level - a.level)
}

/**
 * Los edificios de una facultad que se pueden ver por dentro en 3D: los que
 * ya tienen plantas declaradas o áreas interiores dibujadas. Así los edificios
 * trazados con sus pisos y núcleos ya se ven en 3D aunque todavía no tengan
 * salas dibujadas dentro.
 */
export function interiorBuildingIds(mapping: FacultyMapping, facultyId: string): string[] {
  const withInterior = new Set<string>()
  for (const floor of mapping.floors) withInterior.add(floor.building_id)
  for (const area of mapping.areas) {
    if (area.building_id !== null) withInterior.add(area.building_id)
  }
  return mapping.buildings
    .filter((b) => b.faculty_id === facultyId && withInterior.has(b.id))
    .map((b) => b.id)
}

/** Todos los edificios con interior mapeado en el campus (para 3D continuo). */
export function allInteriorBuildingIds(mapping: FacultyMapping): string[] {
  const withInterior = new Set<string>()
  for (const floor of mapping.floors) withInterior.add(floor.building_id)
  for (const area of mapping.areas) {
    if (area.building_id !== null) withInterior.add(area.building_id)
  }
  return mapping.buildings.filter((b) => withInterior.has(b.id)).map((b) => b.id)
}

/** Facultades que ya tienen al menos un edificio con plantas o áreas interiores. */
export function allInteriorFacultyIds(mapping: FacultyMapping): string[] {
  const ids = new Set(allInteriorBuildingIds(mapping))
  const faculties = new Set<string>()
  for (const b of mapping.buildings) {
    if (ids.has(b.id)) faculties.add(b.faculty_id)
  }
  return [...faculties]
}

/**
 * Facultades con al menos dos plantas distintas en el mapeo interior.
 *
 * Coincide exactamente con cuándo existe `FloorSelector` (`levels.length >= 2`):
 * solo en estas facultades tiene sentido retener pines de alta densidad (`sala`,
 * `bano`) en vista «Todo» hasta elegir planta. En facultades de 1 sola planta o
 * sin plantas, el selector no aparece y esos pines se liberan por zoom.
 */
export function multiFloorFacultyIds(mapping: FacultyMapping): string[] {
  const facultyOfBuilding = new Map(mapping.buildings.map((b) => [b.id, b.faculty_id]))
  const levelsByFaculty = new Map<string, Set<number>>()
  for (const floor of mapping.floors) {
    const facultyId = facultyOfBuilding.get(floor.building_id)
    if (!facultyId) continue
    let levels = levelsByFaculty.get(facultyId)
    if (!levels) {
      levels = new Set()
      levelsByFaculty.set(facultyId, levels)
    }
    levels.add(floor.level)
  }
  const result: string[] = []
  for (const [facultyId, levels] of levelsByFaculty) {
    if (levels.size >= 2) result.push(facultyId)
  }
  return result
}

/**
 * Edificio al que se ancla en altura un pin cuando la facultad está en 3D.
 *
 * Respeta primero `pin.building_id`. Si un pin antiguo no lo tiene guardado,
 * busca la huella que contiene sus coordenadas (`buildingAt`), y si declara una
 * planta elevada o subterránea (`floor !== 1`) dentro de la facultad aunque haya
 * quedado a pocos metros de la fachada (p. ej. Casino en piso 2), lo adscribe
 * al edificio más cercano con esa planta (≤ 15 m). Compartida entre `MapView` e
 * `IndoorScene` para no duplicar ni omitir marcadores.
 */
export function resolveElevatedPinBuildingId(
  pin: Pick<Pin, 'building_id' | 'faculty_id' | 'floor' | 'floor_to' | 'lat' | 'lng'>,
  mapping: FacultyMapping,
  facultyId: string,
  elevatedIds: ReadonlySet<string>,
): string | null {
  if (elevatedIds.size === 0) return null
  if (pin.building_id && elevatedIds.has(pin.building_id)) return pin.building_id

  const candidates = mapping.buildings.filter((b) => elevatedIds.has(b.id))
  if (candidates.length === 0) return null

  const inside = buildingAt(candidates, pin.lng, pin.lat)
  if (inside) return inside.id

  const normalized = normalizeFloorRange(pin.floor, pin.floor_to)
  const hasNonGroundFloor =
    normalized.floor !== null &&
    (normalized.floor !== GROUND_LEVEL || normalized.floorTo !== null)
  if (pin.faculty_id === facultyId && hasNonGroundFloor) {
    const withFloor = new Set(
      mapping.floors
        .filter((f) => elevatedIds.has(f.building_id) && pinCoversFloor(pin, f.level))
        .map((f) => f.building_id),
    )
    const pool = withFloor.size > 0 ? candidates.filter((b) => withFloor.has(b.id)) : candidates
    let bestId: string | null = null
    let bestDist = 15
    for (const b of pool) {
      const hit = closestPointOnPolygon(b.footprint, [pin.lng, pin.lat])
      if (hit && hit.distanceM < bestDist) {
        bestDist = hit.distanceM
        bestId = b.id
      }
    }
    return bestId
  }

  return null
}

/**
 * Dónde está un pin, en palabras: `Edificio de Salas · Piso 3 · Sala 301` o
 * `Biblioteca Nicanor Parra · Subt. 1 y 2`. Va degradando conforme falten
 * datos, hasta desaparecer del todo si el pin está al aire libre y no hay nada
 * mapeado.
 */
export function locationBreadcrumb(
  mapping: FacultyMapping,
  pin: {
    building_id?: string | null
    area_id?: string | null
    floor: number | null
    floor_to?: number | null
  },
  floorLabel: (level: number, label: string | null) => string,
): string[] {
  const parts: string[] = []

  const building = pin.building_id
    ? mapping.buildings.find((b) => b.id === pin.building_id)
    : undefined
  if (building) parts.push(building.short_name || building.name)

  if (pin.floor !== null && pin.floor !== undefined) {
    const formatted = formatFloorRange(pin.floor, pin.floor_to, (lvl) => {
      const floor = mapping.floors.find(
        (f) => f.building_id === pin.building_id && f.level === lvl,
      )
      return floorLabel(lvl, floor?.label ?? null)
    })
    if (formatted) parts.push(formatted)
  }

  const area = pin.area_id ? mapping.areas.find((a) => a.id === pin.area_id) : undefined
  if (area) parts.push(area.name)

  return parts
}
