import { useEffect, useMemo } from 'react'
import { isCoreKind, UNDEFINED_ROOM } from '@/features/mapping/areaStyles'
import {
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
// El interior de una facultad en 3D (modo 3D público o navegación giro a giro).
// Dirige capas WebGL (`indoor-floor-*`, `indoor-cores-3d`) y proyecta nombres
// de edificios, salas y pines a la altura real de su planta mediante
// `LabelOverlay`.
// ─────────────────────────────────────────────────────────────────────────────

const FLOOR_LABELS = 'floor:'
const SLAB_DEPTH = 0.45
const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function IndoorScene({ pins = [] }: { pins?: Pin[] }) {
  const facultyId = useUIStore(indoor3dFacultyId)
  const navigating = useUIStore((s) => s.indoorNavFacultyId !== null)
  const exploded = useUIStore((s) => s.explodedFloors)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const focusedBuildingId = useUIStore((s) => s.focusedBuildingId)
  const selectedPinId = useUIStore((s) => s.selectedPinId)
  const theme = useUIStore((s) => s.theme)
  const epoch = useMapStyleEpoch()
  const { mapping } = useMapping()
  const now = useNowTick()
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
    const cores = mapping.areas.filter((a) => a.faculty_id === facultyId && isCoreKind(a.kind))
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
      buildingIds: ids,
      levels,
      areas: areasToLocal(sourceAreas, plane),
      sourceAreas,
      cores,
      doors,
    }
  }, [facultyId, mapping, model])

  // Separar o juntar pisos (solo navegación/estado explícito).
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
    const step = (nowTs: number) => {
      const f = Math.min(1, (nowTs - start) / GAP_ANIMATION_MS)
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
    const step = (nowTs: number) => {
      const f = Math.min(1, (nowTs - start) / 480)
      const eased = f * f * (3 - 2 * f)
      useIndoorLift.getState().setLift(from + (targetLift - from) * eased)
      if (f < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [targetLift])

  // Geometría: losas con grosor real, muros bajos, escaleras/ascensores 3D y puentes.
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

  // Etiquetas en altura: nombres de edificios sobre su losa superior, nombres
  // de sala nombradas (nunca "Sin definir") y pines elevados a la cota z de su planta.
  useEffect(() => {
    const map = currentMap()
    if (!map || epoch === 0 || !scene || !facultyId) return
    const overlay = labelOverlay(map)
    const wanted = new Set<string>()

    const elevationsOf = (buildingId: string | null) => {
      const building = scene.buildings.find((b) => b.id === buildingId)
      return computeLevelElevations(building?.levels ?? scene.levels, {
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
    if (!navigating) {
      for (const raw of scene.rawBuildings) {
        const elevs = elevationsOf(raw.id).filter(
          (e) => e.visible && (active === null || levelIndex(e.level) <= levelIndex(active)),
        )
        const topElev = elevs[elevs.length - 1]
        if (!topElev) continue
        const [lng, lat] = polygonCentroid(raw.footprint)
        const isFocused = focusedBuildingId === raw.id
        const label = raw.short_name || raw.name
        const id = `${FLOOR_LABELS}bldg:${raw.id}`
        wanted.add(id)
        overlay.set(id, {
          lngLat: [lng, lat],
          altitude: topElev.top + 0.35,
          html: `<span class="inline-block max-w-[140px] truncate rounded-lg px-2 py-0.5 text-[11px] font-bold tracking-tight shadow-xs transition-colors ${
            isFocused
              ? 'bg-blue-600 text-white'
              : 'bg-white/90 text-stone-800 ring-1 ring-black/10 dark:bg-stone-900/85 dark:text-stone-100 dark:ring-white/15'
          }">${escapeHtml(label)}</span>`,
          onClick: () =>
            useUIStore
              .getState()
              .setFocusedBuilding(isFocused ? null : raw.id),
        })
      }
    }

    // 2) Nombres de salas de la planta activa (excluye "Sin definir").
    const labelFloor = active ?? GROUND_LEVEL
    for (const area of scene.sourceAreas) {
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
        altitude: altitudeOf(area.building_id, labelFloor) + 0.35,
        html: `<span class="rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700 shadow-xs dark:bg-stone-900/85 dark:text-stone-200">${escapeHtml(area.name)}</span>`,
      })
    }

    // 3) Pines interiores elevados a la altura real de su planta (ej. Casino en piso 2).
    if (!navigating) {
      for (const pin of pins) {
        const buildingId = resolveElevatedPinBuildingId(pin, mapping, facultyId, scene.buildingIds)
        if (!buildingId) continue
        const expiry = expiryState(pin.expires_at, pin.is_permanent, now)
        if (expiry.status === 'expired') continue
        if (!pinVisibleOnFloor(pin, facultyId, activeFloor)) continue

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
    scene,
    facultyId,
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
