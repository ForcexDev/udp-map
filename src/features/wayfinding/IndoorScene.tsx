import { useEffect, useMemo, useRef } from 'react'
import type { Feature, FeatureCollection } from 'geojson'
import { isCoreKind, UNDEFINED_ROOM } from '@/features/mapping/areaStyles'
import {
  allInteriorFacultyIds,
  interiorBuildingIds,
  multiFloorFacultyIds,
  resolveElevatedPinBuildingId,
  useMapping,
} from '@/features/mapping/useMapping'
import type { Pin } from '@/shared/types/database'
import { FACULTIES, isFixedInfraCategory } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { canPaint, currentMap, useMapLodState, useMapStyleEpoch } from '@/shared/lib/mapInstance'
import { useNowTick } from '@/shared/lib/useNowTick'
import { useFilterActive } from '@/shared/stores/filterStore'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { indoor3dFacultyId, useUIStore } from '@/shared/stores/uiStore'
import { eventPhase } from '@/shared/utils/eventState'
import { expiryState, FADE_WINDOW_MS } from '@/shared/utils/expiry'
import {
  GROUND_LEVEL,
  pinCoversFloor,
  pinVisibleOnFloor,
  preferredPinFloor,
} from '@/shared/utils/floorVisibility'
import { pinShownAtDetail } from '@/shared/utils/pinDetail'
import { endpointFromPin } from '@/shared/utils/routing/endpoints'
import { openRing } from '@/shared/utils/geometry'
import {
  computeLevelElevations,
  floorStepM,
  targetBasementLiftM,
} from '@/shared/utils/indoor/floorLayout'
import { areasToLocal } from '@/shared/utils/indoor/load'
import { FLOOR_HEIGHT_M, levelIndex, projectionAround } from '@/shared/utils/indoor/projection'
import { markerColor, markerSvgContent, shortRoomCode } from '@/shared/utils/pinMarker'
import {
  buildCoreFeatures,
  buildFloorPrisms,
  EXPLODED_GAP_M,
  GAP_ANIMATION_MS,
  removeFloorLayers,
  setFloorFeatureData,
  setFloorOpacities,
  useIndoorGap,
  useIndoorLift,
  type SceneBuilding,
} from './explodedView'
import { buildFacadePrisms } from './facade'
import { hasLabelOverlay, labelOverlay } from './LabelOverlay'
import { useNavSceneStore } from './navSceneStore'
import { collection, escapeHtml } from './shapes'
import { useNavGraph } from './useNavGraph'

// ─────────────────────────────────────────────────────────────────────────────
// Escena 3D de edificios mapeados en `/mapa`.
//
// En modo `3d` pinta los edificios con interior mapeado (losas en sus colores
// de `/admin/mapeo`, huecos reales de escaleras/ascensores y núcleos 3D).
// Durante la navegación unificada (`planning` / `active`), renderiza todas las
// facultades en `touchedFacultyIds` SIN forzar jamás `viewMode = '3d'`: si el
// usuario prefiere 2D, las losas 3D permanecen apagadas.
// ─────────────────────────────────────────────────────────────────────────────

const FLOOR_LABELS = 'floor:'
const SLAB_DEPTH = 0.35
const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function IndoorScene({
  pins = [],
  touchedFacultyIds: touchedProp,
}: {
  pins?: Pin[]
  touchedFacultyIds?: string[]
}) {
  const interactiveFacultyId = useUIStore(indoor3dFacultyId)
  const viewMode = useUIStore((s) => s.viewMode)
  const navFacultyId = useUIStore((s) => s.indoorNavFacultyId)
  const navMode = useNavigationStore((s) => s.mode)
  const storeTouchedFacultyIds = useNavSceneStore((s) => s.touchedFacultyIds)
  const touchedFacultyIds = touchedProp ?? storeTouchedFacultyIds
  const unifiedNavigating = navMode === 'planning' || navMode === 'active'
  const navigating = navFacultyId !== null || unifiedNavigating
  // En `planning` mantenemos los pines elevados en 3D para poder tocar un
  // destino (p. ej. Casino P2) igual que en 2D; solo se ocultan en `active`.
  const hideOverlayForNav = navFacultyId !== null || navMode === 'active'
  const exploded = useUIStore((s) => s.explodedFloors)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const focusedBuildingId = useUIStore((s) => s.focusedBuildingId)
  const selectedPinId = useUIStore((s) => s.selectedPinId)
  const theme = useUIStore((s) => s.theme)
  const filterActive = useFilterActive()
  const choosingPoint = useUIStore((s) => s.pickingLocation || s.movingPinId !== null)
  const showAllPins = filterActive || choosingPoint || navMode === 'picking-endpoint'
  const epoch = useMapStyleEpoch()
  const lodState = useMapLodState()
  const faculties = useFaculties()
  const { mapping } = useMapping()
  const now = useNowTick()
  const { model } = useNavGraph(interactiveFacultyId)
  const gap = useIndoorGap((s) => s.gap)
  const lift = useIndoorLift((s) => s.lift)

  const dark =
    theme === 'dark' || (theme === 'system' && document.documentElement.classList.contains('dark'))

  const renderedFacultyIds = useMemo(() => {
    if (unifiedNavigating) {
      // Nunca forzamos 3D al navegar: si la persona eligió 2D, no levantamos losas 3D.
      if (viewMode !== '3d') return []
      const merged = new Set<string>(touchedFacultyIds)
      if (navFacultyId) merged.add(navFacultyId)
      if (merged.size > 0) return [...merged]
      return allInteriorFacultyIds(mapping)
    }
    if (navFacultyId) return [navFacultyId]
    if (viewMode === '3d') return allInteriorFacultyIds(mapping)
    if (interactiveFacultyId) return [interactiveFacultyId]
    return []
  }, [unifiedNavigating, viewMode, touchedFacultyIds, navFacultyId, mapping, interactiveFacultyId])

  const scenes = useMemo(() => {
    return renderedFacultyIds
      .map((facId) => {
        const ids = new Set(interiorBuildingIds(mapping, facId))
        if (ids.size === 0) return null
        const sourceAreas = mapping.areas.filter(
          (a) => a.building_id !== null && ids.has(a.building_id),
        )
        const cores = mapping.areas.filter((a) => a.faculty_id === facId && isCoreKind(a.kind))
        const footprints = mapping.buildings.filter((b) => ids.has(b.id))
        const facModel = facId === interactiveFacultyId ? model : null
        const plane =
          facModel?.plane ??
          projectionAround(
            footprints.flatMap((b) =>
              openRing(b.footprint.coordinates[0] ?? []).map(([lng, lat]) => ({ lng, lat })),
            ),
          )
        const buildings: SceneBuilding[] = footprints.map((b) => ({
          id: b.id,
          footprint: openRing(b.footprint.coordinates[0] ?? []).map(([lng, lat]) =>
            plane.toLocal(lng, lat),
          ),
          levels: mapping.floors.filter((f) => f.building_id === b.id).map((f) => f.level),
          heightM: b.height_m,
          color: b.color,
          rawFootprint: b.footprint,
        }))
        const levels = [...new Set(buildings.flatMap((b) => b.levels))].sort(
          (a, b) => levelIndex(a) - levelIndex(b),
        )
        const doors = (facModel?.rows.nodes ?? []).filter((n) => n.kind === 'door')
        return {
          facultyId: facId,
          plane,
          buildings,
          rawBuildings: footprints,
          buildingIds: ids,
          levels,
          areas: areasToLocal(sourceAreas, plane),
          sourceAreas,
          cores,
          doors,
          graph: facModel?.graph ?? null,
        }
      })
      .filter((s): s is NonNullable<typeof s> => s !== null)
  }, [renderedFacultyIds, mapping, interactiveFacultyId, model])

  const activeScene = useMemo(
    () => scenes.find((s) => s.facultyId === interactiveFacultyId) ?? scenes[0] ?? null,
    [scenes, interactiveFacultyId],
  )

  const allLevels = useMemo(
    () =>
      [...new Set(scenes.flatMap((s) => s.levels))].sort((a, b) => levelIndex(a) - levelIndex(b)),
    [scenes],
  )

  // Separar o juntar pisos (solo navegación/estado explícito).
  useEffect(() => {
    const target = exploded && interactiveFacultyId ? EXPLODED_GAP_M : 0
    const from = useIndoorGap.getState().gap
    if (from === target) return
    if (prefersReducedMotion()) {
      useIndoorGap.getState().setGap(target)
      return
    }
    const start = performance.now()
    let raf = 0
    const step = (nowTs: number) => {
      const f = Math.min(1, (nowTs - start) / GAP_ANIMATION_MS)
      const eased = f * f * (3 - 2 * f)
      useIndoorGap.getState().setGap(from + (target - from) * eased)
      if (f < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [exploded, interactiveFacultyId])

  // En modo «Todo» (`activeFloor === null`) sin navegación se muestran todas las
  // plantas apiladas; al navegar siempre hay una planta activa concreta.
  const active: number | null =
    interactiveFacultyId === null && !unifiedNavigating
      ? null
      : (activeFloor ??
        (navigating
          ? (activeScene?.levels.find((l) => l === GROUND_LEVEL) ??
            activeScene?.levels[0] ??
            GROUND_LEVEL)
          : null))

  // Subterráneos: eleva suavemente el edificio hasta que el piso negativo quede en z = 0.
  const targetLift = useMemo(() => {
    if (!activeScene) return 0
    const refBuilding =
      activeScene.rawBuildings.find((b) => b.id === focusedBuildingId) ??
      activeScene.rawBuildings[0]
    const refLevels = refBuilding
      ? mapping.floors.filter((f) => f.building_id === refBuilding.id).map((f) => f.level)
      : activeScene.levels
    const step = floorStepM(refLevels, refBuilding?.height_m ?? null, FLOOR_HEIGHT_M)
    return targetBasementLiftM(active, step, gap)
  }, [activeScene, focusedBuildingId, mapping.floors, active, gap])

  useEffect(() => {
    const from = useIndoorLift.getState().lift
    if (Math.abs(from - targetLift) < 0.01) return
    if (prefersReducedMotion()) {
      useIndoorLift.getState().setLift(targetLift)
      return
    }
    const start = performance.now()
    let raf = 0
    const step = (nowTs: number) => {
      const f = Math.min(1, (nowTs - start) / 480)
      const eased = f * f * (3 - 2 * f)
      useIndoorLift.getState().setLift(from + (targetLift - from) * eased)
      if (f < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [targetLift])

  // Caché de fachadas exteriores sin foco por facultad: evita recalcular los 41+
  // edificios del campus al enfocar un solo edificio o panear entre facultades en «Todo».
  const facadeCacheRef = useRef<{
    key: { scenes: typeof scenes; dark: boolean }
    byFaculty: Map<string, Feature[]>
  } | null>(null)
  const lastOutsideRenderRef = useRef<{
    scenes: typeof scenes
    dark: boolean
    epoch: number
    focusFacultyId: string | null
    focusedBuildingId: string | null
    mappingFloors: typeof mapping.floors
  } | null>(null)

  // Geometría 3D: losas coloreadas con huecos reales de escaleras/ascensores,
  // muros bajos y núcleos 3D completos en todas las facultades renderizadas.
  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || !canPaint(map)) return
    if (scenes.length === 0) {
      lastOutsideRenderRef.current = null
      removeFloorLayers(map)
      return
    }
    // Sin planta elegida se ve el edificio por fuera; al elegirla, por dentro.
    const outside = active === null && !navigating && gap < 0.5
    const focusFacultyId = focusedBuildingId !== null ? interactiveFacultyId : null
    if (outside) {
      const prev = lastOutsideRenderRef.current
      if (
        prev &&
        prev.scenes === scenes &&
        prev.dark === dark &&
        prev.epoch === epoch &&
        prev.focusFacultyId === focusFacultyId &&
        prev.focusedBuildingId === focusedBuildingId &&
        prev.mappingFloors === mapping.floors
      ) {
        // Panear entre facultades en «Todo» sin edificio enfocado no cambia ninguna fachada.
        return
      }
      lastOutsideRenderRef.current = {
        scenes,
        dark,
        epoch,
        focusFacultyId,
        focusedBuildingId,
        mappingFloors: mapping.floors,
      }
    } else {
      lastOutsideRenderRef.current = null
    }

    if (
      !facadeCacheRef.current ||
      facadeCacheRef.current.key.scenes !== scenes ||
      facadeCacheRef.current.key.dark !== dark
    ) {
      facadeCacheRef.current = { key: { scenes, dark }, byFaculty: new Map() }
    }
    const facadeCache = facadeCacheRef.current.byFaculty

    const floorFeatures: Feature[] = []
    const coreFeatures: Feature[] = []
    for (const sc of scenes) {
      const isInteractive =
        sc.facultyId === interactiveFacultyId ||
        (unifiedNavigating && touchedFacultyIds.includes(sc.facultyId))
      const focus = sc.facultyId === interactiveFacultyId ? focusedBuildingId : null
      if (outside && focus === null) {
        let cached = facadeCache.get(sc.facultyId)
        if (!cached) {
          const prisms = sc.buildings.flatMap((b, i) =>
            buildFacadePrisms(b, {
              dark,
              focusedBuildingId: null,
              roof: sc.rawBuildings[i].roof_style,
            }),
          )
          cached = collection(prisms, sc.plane).features
          facadeCache.set(sc.facultyId, cached)
        }
        floorFeatures.push(...cached)
      } else {
        const prisms = outside
          ? sc.buildings.flatMap((b, i) =>
              buildFacadePrisms(b, {
                dark,
                focusedBuildingId: focus,
                roof: sc.rawBuildings[i].roof_style,
              }),
            )
          : buildFloorPrisms({
              buildings: sc.buildings,
              areas: sc.areas,
              graph: sc.graph,
              gap: isInteractive ? gap : 0,
              dark,
              liftM: isInteractive ? lift : 0,
              focusedBuildingId: focus,
              corePolygons: sc.cores.map((c) => c.polygon),
              plane: sc.plane,
            })
        floorFeatures.push(...collection(prisms, sc.plane).features)
      }

      const coreData = buildCoreFeatures({
        cores: sc.cores,
        buildings: sc.rawBuildings,
        floors: mapping.floors,
        doors: sc.doors,
        activeLevel: isInteractive ? active : null,
        gap: isInteractive ? gap : 0,
        liftM: isInteractive ? lift : 0,
        focusedBuildingId: focus,
        dark,
      })
      // Por fuera, escaleras y ascensores son acero: el color vivo de su tipo
      // sirve para encontrarlos en una planta, no pegado a una fachada.
      if (outside) {
        for (const f of coreData.features) {
          f.properties = { ...f.properties, color: dark ? '#4A5568' : '#7B8696' }
        }
      }
      coreFeatures.push(...coreData.features)
    }
    setFloorFeatureData(
      map,
      { type: 'FeatureCollection', features: floorFeatures } as FeatureCollection,
      allLevels,
      { type: 'FeatureCollection', features: coreFeatures } as FeatureCollection,
    )
  }, [
    scenes,
    allLevels,
    interactiveFacultyId,
    unifiedNavigating,
    touchedFacultyIds,
    gap,
    lift,
    dark,
    epoch,
    focusedBuildingId,
    active,
    navigating,
    mapping.floors,
  ])

  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || scenes.length === 0) return
    setFloorOpacities(map, allLevels, active, navigating, gap > 0.5)
  }, [scenes.length, allLevels, active, navigating, gap, epoch])

  useEffect(() => {
    // `activeScene` no basta: en 3D hay escena aunque no se esté en ninguna
    // facultad, y sus pines se quedaban en el mapa al alejarse.
    if (activeScene && interactiveFacultyId && !hideOverlayForNav) return
    const map = currentMap()
    if (map && hasLabelOverlay(map)) labelOverlay(map).clear(FLOOR_LABELS)
  }, [activeScene, interactiveFacultyId, hideOverlayForNav])

  // Etiquetas en altura solo dentro de la facultad activa (`activeScene`):
  // nombres de salas y pines elevados en `LabelOverlay` (ocultos en navegación activa).
  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || !activeScene || !interactiveFacultyId || hideOverlayForNav) return
    const overlay = labelOverlay(map)
    const wanted = new Set<string>()

    const elevationsOf = (buildingId: string | null) => {
      const building = activeScene.buildings.find((b) => b.id === buildingId)
      return computeLevelElevations(building?.levels ?? activeScene.levels, {
        buildingHeightM: building?.heightM ?? null,
        gap,
        fallbackStep: FLOOR_HEIGHT_M,
        liftM: lift,
        slabThickness: SLAB_DEPTH,
        slabAboveSurface: true,
      })
    }

    const altitudeOf = (buildingId: string | null, level: number): number => {
      const elev = elevationsOf(buildingId).find((e) => e.level === level)
      return elev ? Math.max(SLAB_DEPTH, elev.top) : SLAB_DEPTH
    }

    const labelFloor = active ?? GROUND_LEVEL
    const haloShadow = dark
      ? '0 0 3px #18181b, 0 0 3px #18181b, 0 1px 2px #18181b'
      : '0 0 3px #ffffff, 0 0 3px #ffffff, 0 1px 2px #ffffff'
    for (const area of activeScene.sourceAreas) {
      if (
        active === null ||
        area.floor !== labelFloor ||
        area.kind === 'corridor' ||
        area.kind === 'service' ||
        area.name.trim() === '' ||
        area.name === UNDEFINED_ROOM
      ) {
        continue
      }
      const local = activeScene.areas.find((a) => a.id === area.id)
      if (!local) continue
      const c = local.ring.reduce(
        (acc, p) => ({ x: acc.x + p.x / local.ring.length, y: acc.y + p.y / local.ring.length }),
        { x: 0, y: 0 },
      )
      const id = `${FLOOR_LABELS}area:${area.id}`
      wanted.add(id)
      overlay.set(id, {
        lngLat: activeScene.plane.toLngLat(c),
        altitude: altitudeOf(area.building_id, labelFloor) + 0.35,
        html: `<span class="text-[11px] font-semibold tracking-tight ${
          dark ? 'text-stone-100' : 'text-stone-800'
        }" style="text-shadow:${haloShadow}">${escapeHtml(area.name)}</span>`,
      })
    }

    const detail = {
      lodState,
      activeFacultyId: interactiveFacultyId,
      activeFloor,
      selectedPinId,
      multiFloorFaculties: new Set(multiFloorFacultyIds(mapping)),
      tracedFaculties: new Set(faculties.filter((f) => f.polygon !== null).map((f) => f.id)),
      showAll: showAllPins || navMode === 'planning',
    }
    for (const pin of pins) {
      if (!pinShownAtDetail(pin, detail)) continue
      const buildingId = resolveElevatedPinBuildingId(
        pin,
        mapping,
        interactiveFacultyId,
        activeScene.buildingIds,
      )
      if (!buildingId) continue
      const expiry = expiryState(pin.expires_at, pin.is_permanent, now)
      if (expiry.status === 'expired') continue
      if (!pinVisibleOnFloor(pin, interactiveFacultyId, activeFloor)) continue

      const bldgElevs = elevationsOf(buildingId)
      const targetElev =
        activeFloor !== null && pinCoversFloor(pin, activeFloor)
          ? bldgElevs.find((e) => e.level === activeFloor)
          : [...bldgElevs]
              .reverse()
              .find((e) => e.visible && pinCoversFloor(pin, e.level)) ??
            bldgElevs.find((e) => e.level === (preferredPinFloor(pin) ?? GROUND_LEVEL))
      if (targetElev && !targetElev.visible) continue
      const altitude = (targetElev ? Math.max(SLAB_DEPTH, targetElev.top) : SLAB_DEPTH) + 0.35

      const isRoom = pin.category_id === 'sala' && Boolean(pin.room_code)
      const isEvent = pin.type === 'event'
      const isLive = isEvent && eventPhase(pin.starts_at, pin.ends_at, now) === 'live'
      const isExpiring = !isEvent && expiry.status === 'fading'
      const isSelected = pin.id === selectedPinId
      const isFixed = !isRoom && isFixedInfraCategory(pin.category_id)
      const remaining =
        isExpiring && expiry.remainingMs !== null
          ? Math.max(0, Math.min(1, expiry.remainingMs / FADE_WINDOW_MS))
          : 1

      const classes = [
        'pin-marker',
        'pin-marker--elevated',
        isRoom ? 'pin-marker--room' : '',
        isFixed ? 'pin-marker--fixed' : '',
        isSelected ? 'pin-marker--selected' : '',
        isExpiring ? 'pin-marker--expiring' : '',
        isLive ? 'pin-marker--live' : '',
      ]
        .filter(Boolean)
        .join(' ')

      const styleAttr = `--pin-color:${markerColor(pin)};--pin-fade:${isExpiring ? expiry.opacity : 1};--pin-remaining:${remaining}`
      const inner =
        isRoom && pin.room_code
          ? `<span class="w-2 h-2 rounded-full bg-sky-500 shrink-0"></span><span class="text-xs font-bold tabular-nums text-stone-900 dark:text-stone-100 whitespace-nowrap">${escapeHtml(shortRoomCode(pin.room_code))}</span>`
          : markerSvgContent(pin)

      const id = `${FLOOR_LABELS}pin:${pin.id}`
      wanted.add(id)
      overlay.set(id, {
        lngLat: [pin.lng, pin.lat],
        altitude,
        anchor: 'bottom',
        html: `<button type="button" class="${classes}" style="${styleAttr}" aria-label="${escapeHtml(pin.title)}" title="${escapeHtml(pin.title)}">${inner}</button>`,
        onClick: () => {
          const nav = useNavigationStore.getState()
          const pinFac = pin.faculty_id
            ? FACULTIES.find((f) => f.id === pin.faculty_id)
            : undefined
          if (nav.mode === 'picking-endpoint' && nav.pickingSubMode === 'map' && nav.pickingField) {
            nav.setEndpoint(nav.pickingField, endpointFromPin(pin, pinFac?.name))
            return
          }
          if (nav.mode === 'planning') {
            const targetField = useNavSceneStore.getState().hasActiveRoute ? 'destination' : 'origin'
            nav.setEndpoint(targetField, endpointFromPin(pin, pinFac?.name))
            return
          }
          if (nav.mode !== 'idle') return
          useUIStore.getState().selectPin(pin.id)
        },
      })
    }

    for (const id of overlay.ids(FLOOR_LABELS)) if (!wanted.has(id)) overlay.remove(id)
  }, [
    activeScene,
    interactiveFacultyId,
    active,
    activeFloor,
    gap,
    lift,
    epoch,
    lodState,
    faculties,
    hideOverlayForNav,
    navMode,
    dark,
    mapping,
    pins,
    selectedPinId,
    showAllPins,
    now,
  ])

  useEffect(() => {
    return () => {
      const map = currentMap()
      if (!map) return
      try {
        if (hasLabelOverlay(map)) labelOverlay(map).clear(FLOOR_LABELS)
        removeFloorLayers(map)
      } catch {
        // El mapa puede estar desmontándose a la vez.
      }
    }
  }, [])

  return null
}
