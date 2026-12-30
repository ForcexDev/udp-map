import type { Feature, FeatureCollection, Polygon } from 'geojson'
import type { FilterSpecification, GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { create } from 'zustand'
import { BUILDING_COLOR, getAreaStyle, UNDEFINED_ROOM } from '@/features/mapping/areaStyles'
import type { Area, Building, NavNodeRow } from '@/shared/types/database'
import { closestPointOnPolygon, openRing, polygonCentroid } from '@/shared/utils/geometry'
import type { NavGraph } from '@/shared/utils/indoor/graph'
import {
  computeLevelElevations,
  DEFAULT_FLOOR_HEIGHT_M,
  floorStepM,
} from '@/shared/utils/indoor/floorLayout'
import {
  doorFeatures,
  elevatorPieces,
  parseElevator,
  parseStair,
  safeCutHoles,
  stairPieces,
} from '@/shared/utils/indoor/coreShapes'
import {
  FLOOR_HEIGHT_M,
  levelIndex,
  pointInRing,
  ringArea,
  type LocalPlane,
} from '@/shared/utils/indoor/projection'
import { rectFromRing, stairsU, type ShaftRect } from '@/shared/utils/indoor/track'
import { wallSegments } from '@/shared/utils/indoor/wallSegments'
import type { IndoorArea, NavNode, Vec2 } from '@/shared/utils/indoor/types'
import { band, collection, EMPTY_COLLECTION, mix, PRISM_PAINT, type Prism } from './shapes'

// ─────────────────────────────────────────────────────────────────────────────
// El edificio por dentro, planta a planta, en 3D (mapa público `/mapa`).
//
// - Edificios mapeados en tono neutro uniforme; el seleccionado (`focusedBuildingId`)
//   en azul (#2563EB) y los demás más suaves.
// - Superiores ocultos (`visibility: none`); inferiores difuminados suaves (~0.20).
// - Muros bajos (~1.3 m) con vano de puerta (`wallSegments`) para no tapar el interior.
// - Escaleras y ascensores 3D reales (`coreShapes`) escalados al área 2D y
//   recortados al piso activo, incluyendo puentes para núcleos externos.
// - Subterráneos elevados suavemente a z = 0 mediante `liftM`.
// ─────────────────────────────────────────────────────────────────────────────

export const EXPLODED_GAP_M = 7
export const GAP_ANIMATION_MS = 650

const SOURCE = 'indoor-floors'
const CORES_SOURCE = 'indoor-cores'
const LAYER_PREFIX = 'indoor-floor-'
export const CORES_LAYER_ID = 'indoor-cores-3d'
/** Con el prefijo de las plantas: hereda sus clics, su orden y su limpieza. */
const FACADE_LAYER = `${LAYER_PREFIX}facade`
const layerId = (level: number) => `${LAYER_PREFIX}${level}`

const SLAB_DEPTH = 0.35
const WALL_HEIGHT = 1.3
const WALL_THICKNESS = 0.18
const STEPS_PER_FLIGHT = 10
/** Un hueco de escalera o ascensor es un recinto chico; un hall no lo es. */
const SHAFT_MAX_M2 = 80

/** Áreas abiertas: sin muros, para que el pasillo se lea como pasillo. */
const OPEN_KINDS = new Set<string>(['corridor', 'hall', 'courtyard', 'sports', 'parking', 'green'])

export const FOCUSED_BLUE = '#2563EB'

/**
 * Separación animada entre plantas (la leen la escena y la cinta de la ruta).
 */
export const useIndoorGap = create<{ gap: number; setGap: (gap: number) => void }>((set) => ({
  gap: 0,
  setGap: (gap) => set({ gap }),
}))

/**
 * Elevación vertical animada para subir subterráneos (-1, -2…) hasta z = 0.
 */
export const useIndoorLift = create<{ lift: number; setLift: (lift: number) => void }>((set) => ({
  lift: 0,
  setLift: (lift) => set({ lift }),
}))

export interface SceneBuilding {
  id: string
  footprint: Vec2[]
  levels: number[]
  /** Altura real del edificio en metros (null/0 → respaldo estándar). */
  heightM?: number | null
  /** Color personalizado asignado en `/admin/mapeo` (null → rojo UDP). */
  color?: string | null
  /** Huella GeoJSON original para recortar huecos reales de escaleras/ascensores. */
  rawFootprint?: Polygon
}

export interface SceneInput {
  buildings: SceneBuilding[]
  areas: IndoorArea[]
  graph: NavGraph | null
  gap: number
  dark: boolean
  /** Elevación aplicada para mostrar subterráneos sobre z = 0. */
  liftM?: number
  /** Edificio destacado (conserva su color vivo mientras los demás se atenúan). */
  focusedBuildingId?: string | null
  /** Polígonos GeoJSON de núcleos (`stairs`/`elevator`) para perforar losas superiores. */
  corePolygons?: Polygon[]
  /** Proyección local de esta facultad (convierte los huecos de `safeCutHoles`). */
  plane?: LocalPlane
}

/** El hueco de un núcleo en su planta: el área chica que contiene su nodo. */
export function shaftRectResolver(graph: NavGraph | null, areas: IndoorArea[]) {
  const cache = new Map<string, ShaftRect | null>()
  return (nodeId: string): ShaftRect | null => {
    if (cache.has(nodeId)) return cache.get(nodeId)!
    const node = graph?.nodes.get(nodeId)
    let rect: ShaftRect | null = null
    if (node && node.floor !== null) {
      const shaft = areas
        .filter(
          (a) =>
            a.buildingId === node.buildingId &&
            a.floor === node.floor &&
            pointInRing(node.p, a.ring) &&
            Math.abs(ringArea(a.ring)) <= SHAFT_MAX_M2,
        )
        .sort((a, b) => Math.abs(ringArea(a.ring)) - Math.abs(ringArea(b.ring)))[0]
      rect = shaft ? rectFromRing(shaft.ring) : null
    }
    cache.set(nodeId, rect)
    return rect
  }
}

function palette(dark: boolean) {
  return dark
    ? {
        base: '#1E222B',
        slab: '#3A4354',
        slabMuted: '#2B3240',
        roomBase: '#252B37',
        wall: '#64748B',
        step: '#5B6478',
      }
    : {
        base: '#F7ECE2',
        slab: '#FFFFFF',
        slabMuted: '#E5E8EE',
        roomBase: '#FAF8F5',
        wall: '#64748B',
        step: '#94A3B8',
      }
}

export { wallSegments }

export function buildFloorPrisms({
  buildings,
  areas,
  graph,
  gap,
  dark,
  liftM = 0,
  focusedBuildingId = null,
  corePolygons = [],
  plane,
}: SceneInput): Prism[] {
  const colors = palette(dark)
  const prisms: Prism[] = []
  const shaftRect = shaftRectResolver(graph, areas)
  const nodes = graph ? [...graph.nodes.values()] : []

  for (const building of buildings) {
    if (building.levels.length === 0) continue
    const isFocused = focusedBuildingId !== null && building.id === focusedBuildingId
    const hasOtherFocus = focusedBuildingId !== null && !isFocused
    const elevations = computeLevelElevations(building.levels, {
      buildingHeightM: building.heightM ?? null,
      gap,
      fallbackStep: FLOOR_HEIGHT_M,
      liftM,
      slabThickness: SLAB_DEPTH,
      // Piso 1 siempre se levanta de 0 a SLAB_DEPTH: así edificios de 1 piso
      // (como Núcleo de Astronomía o Cofradía) tienen volumen 3D real.
      slabAboveSurface: true,
    })
    const lowest = Math.min(...elevations.filter((e) => e.visible).map((e) => levelIndex(e.level)))
    // Respeta los colores configurados por edificio en `/admin/mapeo` sin
    // oscurecerlos ni saturarlos de más (el acabado suave viene de la opacidad
    // 0.78 sobre el fondo del mapa, idéntico al editor `/admin/mapeo`).
    const ownColor = building.color ?? BUILDING_COLOR
    const slabColor = hasOtherFocus
      ? mix(ownColor, colors.slabMuted, dark ? 0.78 : 0.82)
      : ownColor
    const wallColor = isFocused
      ? mix(ownColor, dark ? '#F8FAFC' : '#1E293B', dark ? 0.25 : 0.35)
      : mix(ownColor, colors.wall, 0.5)

    // Huecos reales de escaleras/ascensores trazados como áreas (`safeCutHoles`),
    // igual que `/admin/mapeo`: evita que la escalera atraviese una losa maciza.
    const coreHoles: Vec2[][] =
      building.rawFootprint && plane && corePolygons.length > 0
        ? safeCutHoles(building.rawFootprint, corePolygons)
            .coordinates.slice(1)
            .map((ring) => openRing(ring).map(([lng, lat]) => plane.toLocal(lng, lat)))
            .filter((ring) => ring.length >= 3)
        : []

    for (const elev of elevations) {
      if (!elev.visible) continue
      const level = elev.level
      const z = elev.top
      const props: Record<string, string | number> = {
        level,
        buildingId: building.id,
        focused: isFocused ? 1 : 0,
      }
      const floorAreas = areas.filter((a) => a.buildingId === building.id && a.floor === level)
      const floorNodes = nodes.filter((n) => n.buildingId === building.id && n.floor === level)

      // Losa. Desde la segunda planta visible, con agujeros en los núcleos que caen dentro.
      const graphHoles =
        levelIndex(level) === lowest
          ? []
          : floorNodes
              .filter((n) => n.kind === 'stairs' || n.kind === 'elevator')
              .filter((n) => !coreHoles.some((hole) => pointInRing(n.p, hole)))
              .map((n) => shaftRect(n.id))
              .filter((r): r is ShaftRect => r !== null)
              .map(rectRing)
      const holes = levelIndex(level) === lowest ? [] : [...coreHoles, ...graphHoles]
      prisms.push({
        rings: [building.footprint, ...holes],
        base: elev.base,
        height: elev.top,
        color: slabColor,
        props,
      })

      for (const area of floorAreas) {
        const style = getAreaStyle(area.kind)
        const isUndefined = area.name.trim() === '' || area.name === UNDEFINED_ROOM
        const areaProps: Record<string, string | number> = { ...props, areaId: area.id }
        const areaFill = isUndefined
          ? mix(slabColor, colors.roomBase, dark ? 0.35 : 0.45)
          : mix(style.color, colors.roomBase, dark ? 0.55 : 0.65)
        prisms.push({
          rings: [area.ring],
          base: z,
          height: z + 0.06,
          color: areaFill,
          props: areaProps,
        })
        if (OPEN_KINDS.has(area.kind)) continue
        const doors = floorNodes.filter((n) => n.kind === 'door' || n.kind === 'entrance')
        for (const wall of wallSegments(area.ring, doors)) {
          const ring = band(wall[0], wall[1], WALL_THICKNESS)
          if (ring) {
            prisms.push({
              rings: [ring],
              base: z + 0.06,
              height: z + Math.min(WALL_HEIGHT, elev.step * 0.7),
              color: wallColor,
              props: areaProps,
            })
          }
        }
      }

      // Peldaños del grafo (solo si no existe ya un área `stairs` dedicada).
      const stepHeight = elev.step + gap
      for (const stairs of floorNodes.filter((n) => n.kind === 'stairs')) {
        if (!graph || !leadsUp(graph, stairs)) continue
        const rect = shaftRect(stairs.id)
        if (rect) {
          prisms.push(...stepPrisms(stairs.p, rect, z, stepHeight, colors.step, props))
        }
      }
    }
  }
  return prisms
}

/**
 * Construye escaleras (`stairPieces`), ascensores (`elevatorPieces`) y
 * puentes/puertas (`doorFeatures`) para el mapa público, recortados a la
 * planta activa y elevados junto con `gap` y `liftM`.
 */
export function buildCoreFeatures(params: {
  cores: Area[]
  buildings: Building[]
  floors: { building_id: string; level: number }[]
  doors: NavNodeRow[]
  /** null ⇔ vista «Todo»: los núcleos recorren todas las plantas visibles. */
  activeLevel: number | null
  gap: number
  liftM: number
  focusedBuildingId: string | null
  dark: boolean
}): FeatureCollection {
  const { cores, buildings, floors, doors, activeLevel, gap, liftM, focusedBuildingId } = params
  const features: Feature<Polygon>[] = []
  if (cores.length === 0) return { type: 'FeatureCollection', features }

  const activeIdx = activeLevel !== null ? levelIndex(activeLevel) : null

  const buildingForCore = (core: Area): Building | null => {
    const door = doors.find((d) => d.area_id === core.id && d.building_id !== null)
    if (door?.building_id) {
      return buildings.find((b) => b.id === door.building_id) ?? null
    }
    // Respaldo 1: edificio cuya huella intersecta el núcleo.
    for (const b of buildings) {
      const cut = safeCutHoles(b.footprint, [core.polygon])
      if (cut.coordinates.length > 1) return b
    }
    // Respaldo 2: edificio más cercano a ≤ 15 m (núcleos externos como E441
    // cuando todavía no hay puertas en `nav_nodes`).
    const centroid = polygonCentroid(core.polygon)
    let closest: Building | null = null
    let bestDist = 15
    for (const b of buildings) {
      const hit = closestPointOnPolygon(b.footprint, centroid)
      if (hit && hit.distanceM <= bestDist) {
        bestDist = hit.distanceM
        closest = b
      }
    }
    return closest
  }

  for (const core of cores) {
    const host = buildingForCore(core)
    const dimmed = focusedBuildingId !== null && host !== null && host.id !== focusedBuildingId
    // Al enfocar un edificio concreto, se ocultan escaleras/ascensores de los
    // vecinos para dejar el edificio elegido protagonista y limpio.
    if (dimmed) continue
    const hostLevels = host
      ? floors.filter((f) => f.building_id === host.id).map((f) => f.level)
      : []
    const elevations = host
      ? computeLevelElevations(hostLevels, {
          buildingHeightM: host.height_m,
          gap,
          fallbackStep: FLOOR_HEIGHT_M,
          liftM,
          slabThickness: SLAB_DEPTH,
          slabAboveSurface: true,
        }).filter((e) => e.visible)
      : []

    const capped =
      activeIdx !== null
        ? elevations.filter((e) => levelIndex(e.level) <= activeIdx)
        : elevations

    const activeTop =
      activeLevel !== null
        ? (elevations.find((e) => e.level === activeLevel)?.top ??
          capped.map((e) => e.top).sort((a, b) => b - a)[0])
        : capped.map((e) => e.top).sort((a, b) => b - a)[0]

    const stopTops = capped.map((e) => e.top).sort((a, b) => a - b)

    const fallbackHeight =
      core.height_m ??
      DEFAULT_FLOOR_HEIGHT_M * Math.max(2, activeIdx !== null ? activeIdx + 1 : 3)
    const maxTop = activeTop !== undefined ? activeTop : fallbackHeight
    const baseZ = stopTops.length > 0 ? Math.max(0, stopTops[0]) : 0
    const style = getAreaStyle(core.kind)
    const coreColor = dimmed
      ? mix(core.color ?? style.color, '#71717A', 0.55)
      : (core.color ?? style.color)

    const pieces =
      core.kind === 'stairs'
        ? stopTops.length === 1
          ? // En piso único (ej. Piso 1 aislado), solo descanso a ras de losa
            // sin peldaños ficticios sobresaliendo por encima del suelo.
            [
              {
                polygon: core.polygon,
                base: Math.max(0, stopTops[0] - SLAB_DEPTH),
                top: stopTops[0] + 0.03,
              },
            ]
          : stairPieces(
              core.polygon,
              Math.max(0.5, maxTop - baseZ),
              parseStair(core.custom_kind).design,
              parseStair(core.custom_kind).turn,
              stopTops.length >= 2 ? stopTops : [],
            )
        : core.kind === 'elevator'
          ? (() => {
              const cfg = parseElevator(core.custom_kind)
              return elevatorPieces(
                core.polygon,
                Math.max(0.5, maxTop - baseZ),
                cfg.floorsAbove,
                stopTops,
                cfg.doorSide,
                { baseZ, maxTop: Math.max(baseZ + 0.35, maxTop) },
              )
            })()
          : null

    if (pieces) {
      for (const piece of pieces) {
        if (piece.top <= piece.base) continue
        features.push({
          type: 'Feature',
          properties: {
            areaId: core.id,
            buildingId: host?.id ?? '',
            base: Math.max(0, piece.base),
            top: Math.max(0.2, piece.top),
            color: piece.keepColor
              ? (piece.color ?? coreColor)
              : piece.color
                ? dimmed
                  ? mix(piece.color, '#71717A', 0.55)
                  : piece.color
                : coreColor,
          },
          geometry: piece.polygon,
        })
      }
    } else {
      features.push({
        type: 'Feature',
        properties: {
          areaId: core.id,
          buildingId: host?.id ?? '',
          base: baseZ,
          top: Math.max(baseZ + 0.35, maxTop),
          color: coreColor,
        },
        geometry: core.polygon,
      })
    }
  }

  // Puentes y puertas amarillas para núcleos externos conectados vía `nav_nodes`.
  const links = doorFeatures(
    doors,
    cores,
    buildings,
    (buildingId, floor) => {
      const host = buildings.find((b) => b.id === buildingId)
      if (!host) return undefined
      const hostLevels = floors.filter((f) => f.building_id === buildingId).map((f) => f.level)
      const step = floorStepM(hostLevels, host.height_m, FLOOR_HEIGHT_M)
      const elev = computeLevelElevations(hostLevels, {
        buildingHeightM: host.height_m,
        gap,
        fallbackStep: step,
        liftM,
        slabThickness: SLAB_DEPTH,
        slabAboveSurface: true,
      }).find((e) => e.level === floor && e.visible)
      return elev?.top
    },
    (d) => activeLevel === null || d.floor === activeLevel,
    (d) =>
      d.floor === null ||
      (activeIdx !== null ? levelIndex(d.floor) > activeIdx : d.floor < 0 && liftM < 0.05),
  )
  for (const f of links.features) {
    if (f.geometry.type !== 'Polygon') continue
    features.push({
      type: 'Feature',
      properties: {
        base: Math.max(0, Number(f.properties?.base ?? 0)),
        top: Math.max(0.2, Number(f.properties?.top ?? 0.35)),
        color: String(f.properties?.color ?? '#78716C'),
      },
      geometry: f.geometry,
    })
  }

  return { type: 'FeatureCollection', features }
}

function rectRing(rect: ShaftRect): Vec2[] {
  const { center: c, u, v, halfLength: l, halfWidth: w } = rect
  const at = (a: number, b: number) => ({ x: c.x + u.x * a + v.x * b, y: c.y + u.y * a + v.y * b })
  return [at(-l, -w), at(l, -w), at(l, w), at(-l, w)]
}

function leadsUp(graph: NavGraph, stairs: NavNode): boolean {
  return graph
    .neighbors(stairs.id)
    .some(
      ({ to, edge }) =>
        edge.kind === 'stairs' &&
        levelIndex(graph.node(to).floor ?? 1) > levelIndex(stairs.floor ?? 1),
    )
}

function stepPrisms(
  landing: Vec2,
  rect: ShaftRect,
  z: number,
  storey: number,
  color: string,
  props: Record<string, string | number>,
): Prism[] {
  const u = stairsU(landing, landing, rect)
  const flights: [Vec2, Vec2, number][] = [
    [u[1].p, u[2].p, 0],
    [u[4].p, u[5].p, 0.5],
  ]
  const width = rect.halfWidth - 0.1
  const prisms: Prism[] = []
  for (const [from, to, rise] of flights) {
    const run = { x: to.x - from.x, y: to.y - from.y }
    for (let k = 0; k < STEPS_PER_FLIGHT; k++) {
      const f0 = k / STEPS_PER_FLIGHT
      const f1 = (k + 1) / STEPS_PER_FLIGHT
      const a = { x: from.x + run.x * f0, y: from.y + run.y * f0 }
      const b = { x: from.x + run.x * f1, y: from.y + run.y * f1 }
      const ring = band(a, b, width)
      const top = z + storey * (rise + 0.5 * f1)
      if (ring) prisms.push({ rings: [ring], base: top - 0.22, height: top, color, props })
    }
  }
  const mid = u[3].p
  const ring = band(
    { x: mid.x - rect.v.x * rect.halfWidth, y: mid.y - rect.v.y * rect.halfWidth },
    { x: mid.x + rect.v.x * rect.halfWidth, y: mid.y + rect.v.y * rect.halfWidth },
    Math.min(1.5, rect.halfLength * 0.5),
  )
  if (ring) {
    prisms.push({
      rings: [ring],
      base: z + storey * 0.5 - 0.22,
      height: z + storey * 0.5,
      color,
      props,
    })
  }
  return prisms
}

// ── Capas ───────────────────────────────────────────────────────────────────

export function setFloorFeatureData(
  map: MapLibreMap,
  floorData: FeatureCollection,
  levels: number[],
  coreData?: FeatureCollection,
): void {
  if (!map.getSource(SOURCE)) {
    // Sin simplificar: a zoom 17 una pilastra de medio metro desaparecería.
    map.addSource(SOURCE, { type: 'geojson', data: EMPTY_COLLECTION, tolerance: 0 })
  }
  const wanted = new Set([...levels.map(layerId), FACADE_LAYER])
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.id.startsWith(LAYER_PREFIX) && !wanted.has(layer.id)) map.removeLayer(layer.id)
  }
  // Insertamos las losas y núcleos 3D DEBAJO de `mapping-areas-label` y
  // `mapping-buildings-label` para que los nombres cartográficos limpios de
  // MapLibre (sin cajas blancas) queden siempre legibles encima, igual que en
  // `/admin/mapeo`.
  const beforeId = map.getLayer('mapping-areas-label')
    ? 'mapping-areas-label'
    : map.getLayer('mapping-buildings-label')
      ? 'mapping-buildings-label'
      : undefined

  for (const level of [...levels].sort((a, b) => levelIndex(a) - levelIndex(b))) {
    if (map.getLayer(layerId(level))) continue
    map.addLayer(
      {
        id: layerId(level),
        type: 'fill-extrusion',
        source: SOURCE,
        filter: ['==', ['get', 'level'], level] as unknown as FilterSpecification,
        paint: { ...PRISM_PAINT, 'fill-extrusion-opacity': 0.78 },
      },
      beforeId,
    )
  }
  if (!map.getLayer(FACADE_LAYER)) {
    map.addLayer(
      {
        id: FACADE_LAYER,
        type: 'fill-extrusion',
        source: SOURCE,
        filter: ['==', ['get', 'part'], 'facade'] as unknown as FilterSpecification,
        // El degradado oscurece el encuentro con el suelo, como una oclusión.
        paint: { ...PRISM_PAINT, 'fill-extrusion-vertical-gradient': true },
      },
      beforeId,
    )
  }
  ;(map.getSource(SOURCE) as GeoJSONSource).setData(floorData)

  if (!map.getSource(CORES_SOURCE)) {
    map.addSource(CORES_SOURCE, { type: 'geojson', data: EMPTY_COLLECTION })
  }
  if (!map.getLayer(CORES_LAYER_ID)) {
    map.addLayer(
      {
        id: CORES_LAYER_ID,
        type: 'fill-extrusion',
        source: CORES_SOURCE,
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-opacity': 0.9,
          'fill-extrusion-vertical-gradient': false,
        },
      },
      beforeId,
    )
  }
  ;(map.getSource(CORES_SOURCE) as GeoJSONSource).setData(coreData ?? EMPTY_COLLECTION)
}

export function setFloorData(
  map: MapLibreMap,
  prisms: Prism[],
  plane: LocalPlane,
  levels: number[],
  coreData?: FeatureCollection,
): void {
  setFloorFeatureData(map, collection(prisms, plane), levels, coreData)
}

/**
 * Con `active === null` («Todo» sin navegar): todas las plantas apiladas con la
 * misma translucidez suave (0.78) que `/admin/mapeo`.
 * Con una planta activa: la planta protagonista (0.85 en exploración, 1 en
 * navegación), las de abajo difuminadas (0.22) y las de arriba ocultas.
 */
export function floorOpacity(
  level: number,
  active: number | null,
  navigating: boolean,
  separated: boolean,
): number {
  if (active === null && !navigating) return 0.78
  const ref = active ?? 1
  if (level === ref) return navigating ? 1 : 0.85
  if (levelIndex(level) < levelIndex(ref)) return 0.22
  if (navigating) return 0
  return separated ? 0.28 : 0
}

export function setFloorOpacities(
  map: MapLibreMap,
  levels: number[],
  active: number | null,
  navigating: boolean,
  separated: boolean,
) {
  for (const level of levels) {
    if (!map.getLayer(layerId(level))) continue
    const hideUpper =
      active !== null && !separated && levelIndex(level) > levelIndex(active)
    const hideUpperNav =
      navigating && active !== null && levelIndex(level) > levelIndex(active)
    map.setLayoutProperty(
      layerId(level),
      'visibility',
      hideUpper || hideUpperNav ? 'none' : 'visible',
    )
    map.setPaintProperty(
      layerId(level),
      'fill-extrusion-opacity',
      floorOpacity(level, active, navigating, separated),
    )
  }
}

export function removeFloorLayers(map: MapLibreMap): void {
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.id.startsWith(LAYER_PREFIX) || layer.id === CORES_LAYER_ID) {
      map.removeLayer(layer.id)
    }
  }
  if (map.getSource(SOURCE)) map.removeSource(SOURCE)
  if (map.getSource(CORES_SOURCE)) map.removeSource(CORES_SOURCE)
}

export { LAYER_PREFIX as INDOOR_FLOOR_LAYER_PREFIX }
