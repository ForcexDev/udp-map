import { ELEVATOR_PER_FLOOR_S, STAIRS_DOWN_S, STAIRS_UP_S } from '@/shared/utils/indoor/graph'
import {
  bearingOf,
  floorSpan,
  indexFromZ,
  levelIndex,
  levelOfZ,
  makeProjection,
  zFromIndex,
} from '@/shared/utils/indoor/projection'
import { ELEVATOR_DOORS_S, stairsU } from '@/shared/utils/indoor/track'
import { WALK_SPEED_ACCESSIBLE, WALK_SPEED_FASTEST } from './astar'
import type { MergedCampusGraph } from './graphBuilder'
import { fastDistM } from './streetGraph'
import type { NavProfile, RouteSegment, RouteStep, SegmentMode, UnifiedPose, UnifiedTrack } from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Línea de tiempo unificada (`UnifiedTrack`) para simular la ruta en 2D y 3D.
//
// Interpola suavemente posición, rumbo y altura continua `z` (compatible con
// `zMeters(z, gap)`). Cuando un tramo de escalera viene de Capa 2 explícita y
// cuenta con geometría de hueco, reutiliza `stairsU` para recorrer los dos
// tramos con descanso; en Capa 3 sintética interpola suave sin falsas vueltas.
// ─────────────────────────────────────────────────────────────────────────────

interface UnifiedKeyframe {
  t: number
  lngLat: [number, number]
  z: number
  isOutdoor: boolean
  facultyId: string | null
  buildingId: string | null
  segmentIndex: number
  mode: SegmentMode
  still: boolean
}

const smoothstep = (f: number) => f * f * (3 - 2 * f)

export function buildUnifiedTrack(
  segments: readonly RouteSegment[],
  steps: RouteStep[],
  merged: MergedCampusGraph,
  profile: NavProfile,
): UnifiedTrack {
  const walkSpeed = profile === 'accessible' ? WALK_SPEED_ACCESSIBLE : WALK_SPEED_FASTEST
  const segStartTimes = Array.from<number>({ length: segments.length }).fill(0)
  const segEndTimes = Array.from<number>({ length: segments.length }).fill(0)

  const keyframes: UnifiedKeyframe[] = []
  let t = 0

  const firstCoord: [number, number] =
    segments[0]?.coordinates[0] ?? steps[0]?.lngLat ?? [-70.66105, -33.45276]
  const firstOutdoor = segments[0] ? segments[0].environment === 'outdoor' : true
  const firstZ = zFromIndex(levelIndex(segments[0]?.floor ?? 1))

  keyframes.push({
    t: 0,
    lngLat: firstCoord,
    z: firstZ,
    isOutdoor: firstOutdoor,
    facultyId: segments[0]?.facultyId ?? null,
    buildingId: segments[0]?.buildingId ?? null,
    segmentIndex: 0,
    mode: segments[0]?.mode ?? 'walk',
    still: false,
  })

  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si]
    segStartTimes[si] = t
    const isOutdoor = seg.environment === 'outdoor' || seg.floor === null
    const startZIdx = levelIndex(seg.floor ?? 1)
    const endZIdx = levelIndex(seg.toFloor ?? seg.floor ?? 1)

    // 1. Ascensor: puertas + viaje suavizado con smoothstep + puertas
    if (seg.mode === 'elevator' && seg.toFloor !== null) {
      const span = Math.max(1, floorSpan(seg.floor ?? 1, seg.toFloor))
      const travel = span * ELEVATOR_PER_FLOOR_S
      const anchor = seg.coordinates[0] ?? firstCoord
      const endAnchor = seg.coordinates[seg.coordinates.length - 1] ?? anchor

      t += ELEVATOR_DOORS_S
      keyframes.push({
        t,
        lngLat: anchor,
        z: zFromIndex(startZIdx),
        isOutdoor: false,
        facultyId: seg.facultyId,
        buildingId: seg.buildingId,
        segmentIndex: si,
        mode: 'elevator',
        still: true,
      })

      const t0 = t
      const samples = Math.max(6, span * 6)
      for (let k = 1; k <= samples; k++) {
        const f = k / samples
        const e = smoothstep(f)
        t = t0 + f * travel
        keyframes.push({
          t,
          lngLat: [
            anchor[0] + (endAnchor[0] - anchor[0]) * e,
            anchor[1] + (endAnchor[1] - anchor[1]) * e,
          ],
          z: zFromIndex(startZIdx + (endZIdx - startZIdx) * e),
          isOutdoor: false,
          facultyId: seg.facultyId,
          buildingId: seg.buildingId,
          segmentIndex: si,
          mode: 'elevator',
          still: true,
        })
      }

      t = t0 + travel + ELEVATOR_DOORS_S
      keyframes.push({
        t,
        lngLat: endAnchor,
        z: zFromIndex(endZIdx),
        isOutdoor: false,
        facultyId: seg.facultyId,
        buildingId: seg.buildingId,
        segmentIndex: si,
        mode: 'elevator',
        still: true,
      })
      segEndTimes[si] = t
      continue
    }

    // 2. Escalera interior (en U si proviene de Capa 2 con hueco conocido; suave en Capa 3)
    if (seg.mode === 'stairs' && seg.layerSource !== 'osm' && seg.toFloor !== null) {
      const up = endZIdx > startZIdx
      const span = Math.max(1, Math.abs(endZIdx - startZIdx))
      const totalSec = span * (up ? STAIRS_UP_S : STAIRS_DOWN_S)
      const startPt = seg.coordinates[0] ?? firstCoord
      const endPt = seg.coordinates[seg.coordinates.length - 1] ?? startPt

      let emittedExplicitU = false
      if (
        seg.layerSource === 'explicit' &&
        seg.facultyId &&
        seg.explicitNodeIds &&
        seg.explicitNodeIds.length >= 2
      ) {
        const model = merged.explicitModels.get(seg.facultyId)
        if (model) {
          const perStepSec = totalSec / (seg.explicitNodeIds.length - 1)
          for (let k = 0; k < seg.explicitNodeIds.length - 1; k++) {
            const idA = seg.explicitNodeIds[k]
            const idB = seg.explicitNodeIds[k + 1]
            const nA = model.graph.nodes.get(idA)
            const nB = model.graph.nodes.get(idB)
            if (!nA || !nB) continue
            const za = levelIndex(nA.floor ?? 1)
            const zb = levelIndex(nB.floor ?? 1)
            const goingUp = zb > za
            const rect = model.shaftRectFor(goingUp ? idA : idB)
            const uPath = goingUp
              ? stairsU(nA.p, nB.p, rect)
              : stairsU(nB.p, nA.p, rect).reverse()
            const rises = uPath.map((s) => ({ p: s.p, rise: goingUp ? s.rise : 1 - s.rise }))
            let pathLen = 0
            for (let m = 1; m < rises.length; m++) {
              pathLen += Math.hypot(
                rises[m].p.x - rises[m - 1].p.x,
                rises[m].p.y - rises[m - 1].p.y,
              )
            }
            for (let m = 1; m < rises.length; m++) {
              const d = Math.hypot(
                rises[m].p.x - rises[m - 1].p.x,
                rises[m].p.y - rises[m - 1].p.y,
              )
              const share = pathLen > 1e-6 ? d / pathLen : m === rises.length - 1 ? 1 : 0
              t += perStepSec * share
              keyframes.push({
                t,
                lngLat: model.plane.toLngLat(rises[m].p),
                z: zFromIndex(za + (zb - za) * rises[m].rise),
                isOutdoor: false,
                facultyId: seg.facultyId,
                buildingId: seg.buildingId,
                segmentIndex: si,
                mode: 'stairs',
                still: false,
              })
            }
            emittedExplicitU = true
          }
        }
      }

      if (!emittedExplicitU) {
        const samples = Math.max(4, span * 4)
        for (let k = 1; k <= samples; k++) {
          const f = k / samples
          t += totalSec / samples
          keyframes.push({
            t,
            lngLat: [
              startPt[0] + (endPt[0] - startPt[0]) * f,
              startPt[1] + (endPt[1] - startPt[1]) * f,
            ],
            z: zFromIndex(startZIdx + (endZIdx - startZIdx) * f),
            isOutdoor: false,
            facultyId: seg.facultyId,
            buildingId: seg.buildingId,
            segmentIndex: si,
            mode: 'stairs',
            still: false,
          })
        }
      }
      segEndTimes[si] = t
      continue
    }

    // 3. Tramo horizontal / rampa / aproximado a lo largo de la polilínea
    const coords = seg.coordinates
    if (coords.length < 2) {
      segEndTimes[si] = t
      continue
    }
    const segDur =
      seg.durationSeconds > 0
        ? seg.durationSeconds
        : Math.max(0.2, seg.distanceMeters / walkSpeed)
    const lengths = new Float64Array(coords.length - 1)
    let totalLen = 0
    for (let k = 0; k < coords.length - 1; k++) {
      const d = fastDistM(coords[k][1], coords[k][0], coords[k + 1][1], coords[k + 1][0])
      lengths[k] = d
      totalLen += d
    }

    let cum = 0
    for (let k = 1; k < coords.length; k++) {
      cum += lengths[k - 1]
      const f = totalLen > 1e-6 ? cum / totalLen : k / (coords.length - 1)
      const dt = totalLen > 1e-6 ? (lengths[k - 1] / totalLen) * segDur : segDur / (coords.length - 1)
      t += dt
      keyframes.push({
        t,
        lngLat: coords[k],
        z: zFromIndex(startZIdx + (endZIdx - startZIdx) * f),
        isOutdoor,
        facultyId: seg.facultyId,
        buildingId: seg.buildingId,
        segmentIndex: si,
        mode: seg.mode,
        still: false,
      })
    }
    segEndTimes[si] = t
  }

  // Sincronizar tiempos de inicio/fin de cada paso con la línea de tiempo real.
  const stepStartTimes: number[] = []
  let prevStepStart = 0
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]
    const firstSeg = s.segmentIndices[0]
    const lastSeg = s.segmentIndices[s.segmentIndices.length - 1]
    const fromTime =
      firstSeg !== undefined ? Math.max(prevStepStart, segStartTimes[firstSeg] ?? prevStepStart) : t
    const toTime =
      lastSeg !== undefined ? Math.max(fromTime, segEndTimes[lastSeg] ?? fromTime) : t
    s.fromTime = fromTime
    s.toTime = toTime
    stepStartTimes.push(fromTime)
    prevStepStart = fromTime
  }

  // Precomputar rumbos por intervalo arrastrando el último rumbo no nulo.
  const headings = new Float64Array(Math.max(1, keyframes.length))
  let lastBearing = 0
  let foundAny = false
  for (let k = 1; k < keyframes.length; k++) {
    const a = keyframes[k - 1].lngLat
    const b = keyframes[k].lngLat
    const proj = makeProjection({ lng: a[0], lat: a[1] })
    const v = proj.toLocal(b[0], b[1])
    if (Math.hypot(v.x, v.y) > 0.1) {
      lastBearing = bearingOf(v)
      if (!foundAny) {
        for (let m = 0; m < k; m++) headings[m] = lastBearing
        foundAny = true
      }
    }
    headings[k] = lastBearing
  }

  const duration = t

  const activeStepAt = (time: number): number => {
    let active = 0
    for (let i = 0; i < stepStartTimes.length; i++) {
      if (stepStartTimes[i] <= time + 1e-6) active = i
    }
    return active
  }

  const sample = (time: number): UnifiedPose => {
    const clamped = Math.max(0, Math.min(duration, time))
    let lo = 0
    let hi = keyframes.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (keyframes[mid].t <= clamped) lo = mid
      else hi = mid - 1
    }
    const k0 = keyframes[lo]
    const k1 = keyframes[Math.min(lo + 1, keyframes.length - 1)]
    const span = k1.t - k0.t
    const f = span > 1e-9 ? (clamped - k0.t) / span : 1
    const lng = k0.lngLat[0] + (k1.lngLat[0] - k0.lngLat[0]) * f
    const lat = k0.lngLat[1] + (k1.lngLat[1] - k0.lngLat[1]) * f
    const z = zFromIndex(indexFromZ(k0.z) + (indexFromZ(k1.z) - indexFromZ(k0.z)) * f)
    const isOutdoor = k1.isOutdoor && k0.isOutdoor

    return {
      lngLat: [lng, lat],
      z,
      level: isOutdoor ? null : levelOfZ(z),
      facultyId: k1.facultyId ?? k0.facultyId,
      buildingId: k1.buildingId ?? k0.buildingId,
      headingDeg: headings[Math.min(lo + 1, headings.length - 1)] ?? 0,
      segmentIndex: k1.segmentIndex,
      stepIndex: activeStepAt(clamped),
      mode: k1.mode,
      still: k1.still && lo < keyframes.length - 1,
    }
  }

  return { duration, stepStartTimes, sample }
}
