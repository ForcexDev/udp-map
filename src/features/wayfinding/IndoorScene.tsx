import { useEffect, useMemo } from 'react'
import { isCoreKind } from '@/features/mapping/areaStyles'
import { interiorBuildingIds, useMapping } from '@/features/mapping/useMapping'
import { currentMap, useMapStyleEpoch } from '@/shared/lib/mapInstance'
import { indoor3dFacultyId, useUIStore } from '@/shared/stores/uiStore'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import { openRing } from '@/shared/utils/geometry'
import { computeLevelElevations, floorStepM, targetBasementLiftM } from '@/shared/utils/indoor/floorLayout'
import { areasToLocal } from '@/shared/utils/indoor/load'
import { FLOOR_HEIGHT_M, levelIndex, projectionAround } from '@/shared/utils/indoor/projection'
import {
  buildCoreFeatures,
  buildFloorPrisms,
  EXPLODED_GAP_M,
  GAP_ANIMATION_MS,
  removeFloorLayers,
  setFloorData,
  setFloorOpacities,
  useIndoorGap,
  useIndoorLift,
  type SceneBuilding,
} from './explodedView'
import { hasLabelOverlay, labelOverlay } from './LabelOverlay'
import { escapeHtml } from './shapes'
import { useNavGraph } from './useNavGraph'

// ─────────────────────────────────────────────────────────────────────────────
// El interior de una facultad en 3D (modo 3D público, pisos separados o
// navegación giro a giro). No pinta DOM en React: dirige capas de MapLibre.
// ─────────────────────────────────────────────────────────────────────────────

const FLOOR_LABELS = 'floor:'
const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function IndoorScene() {
  const facultyId = useUIStore(indoor3dFacultyId)
  const navigating = useUIStore((s) => s.indoorNavFacultyId !== null)
  const exploded = useUIStore((s) => s.explodedFloors)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const focusedBuildingId = useUIStore((s) => s.focusedBuildingId)
  const theme = useUIStore((s) => s.theme)
  const epoch = useMapStyleEpoch()
  const { mapping } = useMapping()
  const { model } = useNavGraph(facultyId)
  const gap = useIndoorGap((s) => s.gap)
  const lift = useIndoorLift((s) => s.lift)

  const dark =
    theme === 'dark' || (theme === 'system' && document.documentElement.classList.contains('dark'))

  const scene = useMemo(() => {
    if (!facultyId) return null
    const ids = new Set(interiorBuildingIds(mapping, facultyId))
    if (ids.size === 0) return null
    const sourceAreas = mapping.areas.filter(
      (a) => a.building_id !== null && ids.has(a.building_id),
    )
    const cores = mapping.areas.filter(
      (a) => a.faculty_id === facultyId && isCoreKind(a.kind),
    )
    const footprints = mapping.buildings.filter((b) => ids.has(b.id))
    const plane =
      model?.plane ??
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
    }))
    const levels = [...new Set(buildings.flatMap((b) => b.levels))].sort(
      (a, b) => levelIndex(a) - levelIndex(b),
    )
    const doors = (model?.rows.nodes ?? []).filter((n) => n.kind === 'door')
    return {
      plane,
      buildings,
      rawBuildings: footprints,
      levels,
      areas: areasToLocal(sourceAreas, plane),
      sourceAreas,
      cores,
      doors,
    }
  }, [facultyId, mapping, model])

  // Separar o juntar pisos: anima `gap`.
  useEffect(() => {
    const target = exploded && facultyId ? EXPLODED_GAP_M : 0
    const from = useIndoorGap.getState().gap
    if (from === target) return
    if (prefersReducedMotion()) {
      useIndoorGap.getState().setGap(target)
      return
    }
    const start = performance.now()
    let raf = 0
    const step = (now: number) => {
      const f = Math.min(1, (now - start) / GAP_ANIMATION_MS)
      const eased = f * f * (3 - 2 * f)
      useIndoorGap.getState().setGap(from + (target - from) * eased)
      if (f < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [exploded, facultyId])

  // En modo «Todo» (`activeFloor === null`) sin navegación se muestran todas las
  // plantas apiladas; al navegar siempre hay una planta activa concreta.
  const active: number | null =
    activeFloor ??
    (navigating
      ? (scene?.levels.find((l) => l === GROUND_LEVEL) ?? scene?.levels[0] ?? GROUND_LEVEL)
      : null)

  // Subterráneos: eleva suavemente el edificio hasta que el piso negativo quede en z = 0.
  const targetLift = useMemo(() => {
    if (!scene) return 0
    const refBuilding =
      scene.rawBuildings.find((b) => b.id === focusedBuildingId) ?? scene.rawBuildings[0]
    const refLevels = refBuilding
      ? mapping.floors.filter((f) => f.building_id === refBuilding.id).map((f) => f.level)
      : scene.levels
    const step = floorStepM(refLevels, refBuilding?.height_m ?? null, FLOOR_HEIGHT_M)
    return targetBasementLiftM(active, step, gap)
  }, [scene, focusedBuildingId, mapping.floors, active, gap])

  useEffect(() => {
    const from = useIndoorLift.getState().lift
    if (Math.abs(from - targetLift) < 0.01) return
    if (prefersReducedMotion()) {
      useIndoorLift.getState().setLift(targetLift)
      return
    }
    const start = performance.now()
    let raf = 0
    const step = (now: number) => {
      const f = Math.min(1, (now - start) / 480)
      const eased = f * f * (3 - 2 * f)
      useIndoorLift.getState().setLift(from + (targetLift - from) * eased)
      if (f < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [targetLift])

  // Geometría: losas, muros bajos, escaleras/ascensores 3D y puentes.
  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0) return
    if (!scene) {
      removeFloorLayers(map)
      return
    }
    const prisms = buildFloorPrisms({
      buildings: scene.buildings,
      areas: scene.areas,
      graph: model?.graph ?? null,
      gap,
      dark,
      liftM: lift,
      focusedBuildingId,
    })
    const coreData = buildCoreFeatures({
      cores: scene.cores,
      buildings: scene.rawBuildings,
      floors: mapping.floors,
      doors: scene.doors,
      activeLevel: active,
      gap,
      liftM: lift,
      focusedBuildingId,
      dark,
    })
    setFloorData(map, prisms, scene.plane, scene.levels, coreData)
  }, [scene, model, gap, lift, dark, epoch, focusedBuildingId, active, mapping.floors])

  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || !scene) return
    setFloorOpacities(map, scene.levels, active, navigating, gap > 0.5)
  }, [scene, active, navigating, gap, epoch])

  useEffect(() => {
    if (scene) return
    const map = currentMap()
    if (map && hasLabelOverlay(map)) labelOverlay(map).clear(FLOOR_LABELS)
  }, [scene])

  // Etiquetas en altura: nombres de sala de la planta activa y pastillas por piso.
  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || !scene) return
    const overlay = labelOverlay(map)
    const wanted = new Set<string>()

    const altitudeOf = (buildingId: string | null, level: number): number => {
      const building = scene.buildings.find((b) => b.id === buildingId)
      const elev = computeLevelElevations(building?.levels ?? scene.levels, {
        buildingHeightM: building?.heightM ?? null,
        gap,
        fallbackStep: FLOOR_HEIGHT_M,
        liftM: lift,
        slabAboveSurface: false,
      }).find((e) => e.level === level)
      return elev ? elev.top : 0
    }

    const labelFloor = active ?? GROUND_LEVEL
    for (const area of scene.sourceAreas) {
      if (navigating) continue
      if (area.floor !== labelFloor || area.kind === 'corridor' || area.kind === 'service') continue
      const local = scene.areas.find((a) => a.id === area.id)
      if (!local) continue
      const c = local.ring.reduce(
        (acc, p) => ({ x: acc.x + p.x / local.ring.length, y: acc.y + p.y / local.ring.length }),
        { x: 0, y: 0 },
      )
      const id = `${FLOOR_LABELS}area:${area.id}`
      wanted.add(id)
      overlay.set(id, {
        lngLat: scene.plane.toLngLat(c),
        altitude: Math.max(0.4, altitudeOf(area.building_id, labelFloor) + 0.4),
        html: `<span class="rounded-md bg-white/85 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 shadow-xs dark:bg-stone-900/80 dark:text-stone-200">${escapeHtml(area.name)}</span>`,
      })
    }

    if (gap > 0.5) {
      for (const building of scene.buildings) {
        const corner = building.footprint[0]
        if (!corner) continue
        for (const level of building.levels) {
          if (level < 0 && lift < 0.05) continue
          const id = `${FLOOR_LABELS}pill:${building.id}:${level}`
          wanted.add(id)
          const isActive = level === active
          const isFocused = focusedBuildingId === building.id
          overlay.set(id, {
            lngLat: scene.plane.toLngLat(corner),
            altitude: Math.max(0.6, altitudeOf(building.id, level) + 0.6),
            html: `<span class="rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums shadow-xs ${
              isActive
                ? isFocused
                  ? 'bg-blue-600 text-white'
                  : 'bg-[#C22B38] text-white'
                : 'bg-white text-stone-700 dark:bg-stone-800 dark:text-stone-200'
            }">${level < 0 ? `S${-level}` : `P${level}`}</span>`,
            onClick: () => useUIStore.getState().setActiveFloor(level),
          })
        }
      }
    }

    for (const id of overlay.ids(FLOOR_LABELS)) if (!wanted.has(id)) overlay.remove(id)
  }, [scene, active, gap, lift, epoch, navigating, focusedBuildingId])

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
