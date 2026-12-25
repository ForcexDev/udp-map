import { useEffect, useMemo } from 'react'
import type { Feature, FeatureCollection } from 'geojson'
import { BUILDING_COLOR, isCoreKind, UNDEFINED_ROOM } from '@/features/mapping/areaStyles'
import {
  allInteriorFacultyIds,
  interiorBuildingIds,
  resolveElevatedPinBuildingId,
  useMapping,
} from '@/features/mapping/useMapping'
import type { Pin } from '@/shared/types/database'
import { isFixedInfraCategory } from '@/shared/data/campusData'
import { currentMap, useMapStyleEpoch } from '@/shared/lib/mapInstance'
import { useNowTick } from '@/shared/lib/useNowTick'
import { indoor3dFacultyId, useUIStore } from '@/shared/stores/uiStore'
import { eventPhase } from '@/shared/utils/eventState'
import { expiryState, FADE_WINDOW_MS } from '@/shared/utils/expiry'
import { GROUND_LEVEL, pinVisibleOnFloor } from '@/shared/utils/floorVisibility'
import { openRing, polygonCentroid } from '@/shared/utils/geometry'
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
import { hasLabelOverlay, labelOverlay } from './LabelOverlay'
import { collection, escapeHtml } from './shapes'
import { useNavGraph } from './useNavGraph'

// ─────────────────────────────────────────────────────────────────────────────
// Escena 3D de edificios mapeados en `/mapa`.
//
// En modo `3d` pinta TODOS los edificios con interior mapeado (losas en sus
// colores de `/admin/mapeo`, huecos reales de escaleras/ascensores y núcleos
// 3D) incluso al alejar el zoom, para que el mapa público se vea coherente con
// el editor. Al entrar en una facultad (`interactiveFacultyId`), activa además
// el corte por planta, la elevación de subterráneos, el foco de edificio y las
// etiquetas/pines elevados en `LabelOverlay`.
// ─────────────────────────────────────────────────────────────────────────────

const FLOOR_LABELS = 'floor:'
const SLAB_DEPTH = 0.45
const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function IndoorScene({ pins = [] }: { pins?: Pin[] }) {
  const interactiveFacultyId = useUIStore(indoor3dFacultyId)
  const viewMode = useUIStore((s) => s.viewMode)
  const navFacultyId = useUIStore((s) => s.indoorNavFacultyId)
  const navigating = navFacultyId !== null
  const exploded = useUIStore((s) => s.explodedFloors)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const focusedBuildingId = useUIStore((s) => s.focusedBuildingId)
  const selectedPinId = useUIStore((s) => s.selectedPinId)
  const theme = useUIStore((s) => s.theme)
  const epoch = useMapStyleEpoch()
  const { mapping } = useMapping()
  const now = useNowTick()
  const { model } = useNavGraph(interactiveFacultyId)
  const gap = useIndoorGap((s) => s.gap)
  const lift = useIndoorLift((s) => s.lift)

  const dark =
    theme === 'dark' || (theme === 'system' && document.documentElement.classList.contains('dark'))

  const renderedFacultyIds = useMemo(() => {
    if (navFacultyId) return [navFacultyId]
    if (viewMode === '3d') return allInteriorFacultyIds(mapping)
    if (interactiveFacultyId) return [interactiveFacultyId]
    return []
  }, [navFacultyId, viewMode, mapping, interactiveFacultyId])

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
    () => scenes.find((s) => s.facultyId === interactiveFacultyId) ?? null,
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
    interactiveFacultyId === null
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

  // Geometría 3D: losas coloreadas con huecos reales de escaleras/ascensores,
  // muros bajos y núcleos 3D completos en todas las facultades mapeadas.
  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0) return
    if (scenes.length === 0) {
      removeFloorLayers(map)
      return
    }
    const floorFeatures: Feature[] = []
    const coreFeatures: Feature[] = []
    for (const sc of scenes) {
      const isInteractive = sc.facultyId === interactiveFacultyId
      const prisms = buildFloorPrisms({
        buildings: sc.buildings,
        areas: sc.areas,
        graph: sc.graph,
        gap: isInteractive ? gap : 0,
        dark,
        liftM: isInteractive ? lift : 0,
        focusedBuildingId: isInteractive ? focusedBuildingId : null,
        corePolygons: sc.cores.map((c) => c.polygon),
        plane: sc.plane,
      })
      floorFeatures.push(...collection(prisms, sc.plane).features)

      const coreData = buildCoreFeatures({
        cores: sc.cores,
        buildings: sc.rawBuildings,
        floors: mapping.floors,
        doors: sc.doors,
        activeLevel: isInteractive ? active : null,
        gap: isInteractive ? gap : 0,
        liftM: isInteractive ? lift : 0,
        focusedBuildingId: isInteractive ? focusedBuildingId : null,
        dark,
      })
      coreFeatures.push(...coreData.features)
    }
    setFloorFeatureData(
      map,
      { type: 'FeatureCollection', features: floorFeatures } as FeatureCollection,
      allLevels,
      { type: 'FeatureCollection', features: coreFeatures } as FeatureCollection,
    )
  }, [scenes, allLevels, interactiveFacultyId, gap, lift, dark, epoch, focusedBuildingId, active, mapping.floors])

  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || scenes.length === 0) return
    setFloorOpacities(map, allLevels, active, navigating, gap > 0.5)
  }, [scenes.length, allLevels, active, navigating, gap, epoch])

  useEffect(() => {
    if (activeScene) return
    const map = currentMap()
    if (map && hasLabelOverlay(map)) labelOverlay(map).clear(FLOOR_LABELS)
  }, [activeScene])

  // Etiquetas en altura solo dentro de la facultad activa (`activeScene`):
  // nombres de edificio sobre su losa superior, salas nombradas y pines en altura.
  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || !activeScene || !interactiveFacultyId) return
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

    // 1) Nombres de cada edificio elevados sobre su losa visible más alta.
    // Si hay un edificio enfocado, se ocultan las etiquetas de los vecinos para
    // despejar la escena (siguen siendo clicables en sus losas atenuadas).
    if (!navigating) {
      for (const raw of activeScene.rawBuildings) {
        const isFocused = focusedBuildingId === raw.id
        if (focusedBuildingId !== null && !isFocused) continue
        const elevs = elevationsOf(raw.id).filter(
          (e) => e.visible && (active === null || levelIndex(e.level) <= levelIndex(active)),
        )
        const topElev = elevs[elevs.length - 1]
        if (!topElev) continue
        const [lng, lat] = polygonCentroid(raw.footprint)
        const label = raw.short_name || raw.name
        const accent = raw.color ?? BUILDING_COLOR
        const id = `${FLOOR_LABELS}bldg:${raw.id}`
        wanted.add(id)
        overlay.set(id, {
          lngLat: [lng, lat],
          altitude: topElev.top + 0.35,
          html: isFocused
            ? `<span class="inline-block max-w-[140px] truncate rounded-lg px-2 py-0.5 text-[11px] font-bold tracking-tight text-white shadow-xs transition-colors" style="background:${escapeHtml(accent)}">${escapeHtml(label)}</span>`
            : `<span class="inline-block max-w-[140px] truncate rounded-lg bg-white/92 px-2 py-0.5 text-[11px] font-bold tracking-tight text-stone-800 shadow-xs ring-1 ring-black/10 transition-colors dark:bg-stone-900/88 dark:text-stone-100 dark:ring-white/15">${escapeHtml(label)}</span>`,
          onClick: () => {
            const ui = useUIStore.getState()
            if (isFocused) {
              ui.setFocusedBuilding(null)
              if (ui.selectedFacultyId === raw.faculty_id) ui.setPlaceFocus(null)
              return
            }
            ui.setFocusedBuilding(raw.id)
            ui.setPlaceFocus({ kind: 'building', id: raw.id })
            ui.selectFaculty(raw.faculty_id)
          },
        })
      }
    }

    // 2) Nombres de salas de la planta activa (excluye "Sin definir").
    const labelFloor = active ?? GROUND_LEVEL
    for (const area of activeScene.sourceAreas) {
      if (navigating) continue
      if (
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
        html: `<span class="rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 shadow-xs dark:bg-stone-900/85 dark:text-stone-200">${escapeHtml(area.name)}</span>`,
      })
    }

    // 3) Pines interiores elevados a la altura real de su planta (ej. Casino en piso 2).
    if (!navigating) {
      for (const pin of pins) {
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

        const pinLevel = pin.floor ?? GROUND_LEVEL
        const elev = elevationsOf(buildingId).find((e) => e.level === pinLevel)
        if (elev && !elev.visible) continue
        const altitude = (elev ? Math.max(SLAB_DEPTH, elev.top) : SLAB_DEPTH) + 0.35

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
        const badge =
          !isRoom && pin.floor !== null
            ? `<span class="pin-marker__floor">${pin.floor < 0 ? `S${Math.abs(pin.floor)}` : pin.floor}</span>`
            : ''
        const inner =
          isRoom && pin.room_code
            ? `<span class="w-2 h-2 rounded-full bg-sky-500 shrink-0"></span><span class="text-xs font-bold tabular-nums text-stone-900 dark:text-stone-100 whitespace-nowrap">${escapeHtml(shortRoomCode(pin.room_code))}</span>`
            : `${markerSvgContent(pin)}${badge}`

        const id = `${FLOOR_LABELS}pin:${pin.id}`
        wanted.add(id)
        overlay.set(id, {
          lngLat: [pin.lng, pin.lat],
          altitude,
          anchor: 'bottom',
          html: `<button type="button" class="${classes}" style="${styleAttr}" aria-label="${escapeHtml(pin.title)}" title="${escapeHtml(pin.title)}">${inner}</button>`,
          onClick: () => useUIStore.getState().selectPin(pin.id),
        })
      }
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
    navigating,
    focusedBuildingId,
    mapping,
    pins,
    selectedPinId,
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
