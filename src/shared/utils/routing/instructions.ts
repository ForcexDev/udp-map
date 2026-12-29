import {
  cardinalWord,
  classifyTurn,
  contractArticles,
  fallbackTranslate,
  floorRef,
  planSteps,
  renderSteps,
  sideWord,
} from '@/shared/utils/indoor/instructions'
import { microaddress, type Microaddress } from '@/shared/utils/indoor/microaddress'
import {
  cardinalOf,
  floorSpan,
  levelIndex,
  makeProjection,
  turnAngle,
} from '@/shared/utils/indoor/projection'
import type { NavEdgeKind, Route as IndoorRoute, StepIcon, Translate } from '@/shared/utils/indoor/types'
import { GROUND_LEVEL } from '@/shared/utils/floorVisibility'
import type { AStarResult, PathStepEdge } from './astar'
import {
  resolveUnifiedNode,
  type ExplicitFacultyModel,
  type MergedCampusGraph,
  type QueryOverlay,
} from './graphBuilder'
import {
  STREET_FLAG,
  type RouteMilestone,
  type RouteSegment,
  type RouteStage,
  type RouteStep,
  type RouteStepIcon,
} from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Generación de segmentos, pasos humanos, hitos, etapas y microdirección.
//
// Combina tres fuentes sin mezclar responsabilidades:
// - Capa 1 (OSM): colapsa tramos de la misma calle y giros < 30°.
// - Capa 2 (Explícita): delega en `shared/utils/indoor/instructions.ts` para
//   conservar conteo de puertas, landmarks y microdirección exacta.
// - Capa 3 (Sintética): redacción honesta con nombres de edificio, patio,
//   rampa, ascensor o escalera (incluyendo rangos P1 → P3 / S3 → P5), sin
//   inventar puertas ni ascensores inexistentes.
// ─────────────────────────────────────────────────────────────────────────────

function shortFloor(level: number): string {
  return level < 0 ? `S${Math.abs(level)}` : `P${level}`
}

function buildingLabelOf(merged: MergedCampusGraph, buildingId: string | null): string | null {
  if (!buildingId) return null
  const b = merged.buildingById.get(buildingId)
  if (b) return b.short_name || b.name
  return null
}

function mapIndoorIcon(icon: StepIcon): RouteStepIcon {
  return icon as RouteStepIcon
}

/** Agrupa las aristas crudas de A* en `RouteSegment[]` limpios para GeoJSON y animación. */
export function buildRouteSegments(
  result: AStarResult,
  overlay: QueryOverlay,
): { segments: RouteSegment[]; edgeToSegment: number[] } {
  const segments: RouteSegment[] = []
  const edgeToSegment: number[] = []

  for (let i = 0; i < result.edges.length; i++) {
    const step = result.edges[i]
    const e = step.edge
    const fromN = resolveUnifiedNode(overlay, step.from)
    const toN = resolveUnifiedNode(overlay, step.to)

    const rawCoords: [number, number][] =
      e.coords && e.coords.length >= 2
        ? e.coords.map(([lo, la]) => [lo, la])
        : [
            [fromN.lng, fromN.lat],
            [toN.lng, toN.lat],
          ]

    const confidence =
      e.approximate || e.mode === 'approximate'
        ? 'approximate'
        : e.layerSource === 'synthetic'
          ? 'synthetic'
          : 'mapped'

    const isVertical =
      e.mode === 'elevator' ||
      (e.mode === 'stairs' && e.layerSource !== 'osm') ||
      (e.mode === 'ramp' && e.floor !== null && e.toFloor !== null && e.floor !== e.toFloor)

    const prev = segments[segments.length - 1]
    const canMergeVertical =
      isVertical &&
      prev &&
      prev.mode === e.mode &&
      prev.buildingId === e.buildingId &&
      prev.layerSource === e.layerSource &&
      prev.approximate === e.approximate

    const canMergeHorizontal =
      !isVertical &&
      !e.isEntranceTransition &&
      prev &&
      prev.environment === e.environment &&
      prev.mode === e.mode &&
      prev.layerSource === e.layerSource &&
      prev.facultyId === e.facultyId &&
      prev.buildingId === e.buildingId &&
      prev.floor === e.floor &&
      prev.toFloor === null &&
      e.toFloor === null &&
      prev.streetName === e.streetName &&
      prev.areaName === e.areaName &&
      prev.approximate === e.approximate &&
      prev.stepFree === e.stepFree

    if (canMergeVertical && prev) {
      prev.toFloor = e.toFloor ?? toN.floor ?? prev.toFloor
      prev.durationSeconds += step.durationSeconds
      prev.distanceMeters += e.distanceM
      if (toN.explicitNodeId && prev.explicitNodeIds) {
        prev.explicitNodeIds.push(toN.explicitNodeId)
      }
      edgeToSegment.push(prev.index)
      continue
    }

    if (canMergeHorizontal && prev) {
      appendCoords(prev.coordinates, rawCoords)
      prev.distanceMeters += e.distanceM
      prev.durationSeconds += step.durationSeconds
      if (toN.explicitNodeId && prev.explicitNodeIds) {
        prev.explicitNodeIds.push(toN.explicitNodeId)
      }
      edgeToSegment.push(prev.index)
      continue
    }

    const segIdx = segments.length
    const explicitNodeIds =
      e.layerSource === 'explicit' && fromN.explicitNodeId && toN.explicitNodeId
        ? [fromN.explicitNodeId, toN.explicitNodeId]
        : undefined

    segments.push({
      id: `seg-${segIdx}`,
      index: segIdx,
      environment: e.environment,
      mode: e.mode,
      layerSource: e.layerSource,
      confidence,
      facultyId: e.facultyId ?? fromN.facultyId ?? toN.facultyId,
      buildingId: e.buildingId,
      floor: isVertical ? (e.floor ?? fromN.floor ?? GROUND_LEVEL) : e.floor,
      toFloor: isVertical ? (e.toFloor ?? toN.floor ?? null) : null,
      streetName: e.streetName,
      areaName: e.areaName,
      coordinates: rawCoords,
      distanceMeters: e.distanceM,
      durationSeconds: step.durationSeconds,
      stepFree: e.stepFree,
      approximate: e.approximate || e.mode === 'approximate',
      explicitNodeIds,
    })
    edgeToSegment.push(segIdx)
  }

  return { segments, edgeToSegment }
}

function appendCoords(target: [number, number][], next: [number, number][]): void {
  for (let i = 0; i < next.length; i++) {
    const pt = next[i]
    const last = target[target.length - 1]
    if (
      !last ||
      Math.abs(last[0] - pt[0]) > 1e-7 ||
      Math.abs(last[1] - pt[1]) > 1e-7
    ) {
      target.push(pt)
    }
  }
}

export interface BuiltNarrative {
  steps: RouteStep[]
  stages: RouteStage[]
  milestones: RouteMilestone[]
  shortcutLabel: string | null
  bestEntrance: { lat: number; lng: number; label: string; hasRamp: boolean } | null
  microaddress: Microaddress | null
}

/**
 * Redacta instrucciones, hitos, etapas, etiqueta de atajo y microdirección a
 * partir de la ruta calculada por A*.
 */
export function buildRouteNarrative(params: {
  result: AStarResult
  edgeToSegment: number[]
  overlay: QueryOverlay
  originLabel: string
  destinationLabel: string
  t?: Translate
}): BuiltNarrative {
  const { result, edgeToSegment, overlay, originLabel, destinationLabel } = params
  const { merged } = overlay
  const t = params.t ?? fallbackTranslate

  const steps: RouteStep[] = []
  const milestones: RouteMilestone[] = []
  const stages: RouteStage[] = []

  const firstNode = resolveUnifiedNode(overlay, result.nodeIds[0])
  const lastNode = resolveUnifiedNode(overlay, result.nodeIds[result.nodeIds.length - 1])

  milestones.push({
    id: 'ms-origin',
    kind: 'origin',
    lngLat: [firstNode.lng, firstNode.lat],
    facultyId: firstNode.facultyId,
    buildingId: firstNode.buildingId,
    floor: firstNode.floor,
    label: originLabel,
    verified: true,
    stepIndex: 0,
  })

  if (result.edges.length === 0) {
    steps.push({
      index: 0,
      icon: 'arrive',
      environment: firstNode.buildingId ? 'indoor' : 'outdoor',
      text: contractArticles(
        t('wayfinder.v2.alreadyThere', 'Ya estás en {{name}}', { name: destinationLabel }),
      ),
      meters: 0,
      durationSeconds: 0,
      level: firstNode.floor,
      buildingId: firstNode.buildingId,
      buildingName: buildingLabelOf(merged, firstNode.buildingId),
      facultyId: firstNode.facultyId,
      lngLat: [firstNode.lng, firstNode.lat],
      segmentIndices: [],
      fromTime: 0,
      toTime: 0,
      approximate: false,
    })
    milestones.push({
      id: 'ms-dest',
      kind: 'destination',
      lngLat: [lastNode.lng, lastNode.lat],
      facultyId: lastNode.facultyId,
      buildingId: lastNode.buildingId,
      floor: lastNode.floor,
      label: destinationLabel,
      verified: true,
      stepIndex: 0,
    })
    stages.push({
      kind: 'arrive',
      label: destinationLabel,
      floor: lastNode.floor,
      buildingId: lastNode.buildingId,
      facultyId: lastNode.facultyId,
      lngLat: [lastNode.lng, lastNode.lat],
      stepIndex: 0,
    })
    return {
      steps,
      stages,
      milestones,
      shortcutLabel: null,
      bestEntrance: null,
      microaddress: resolveDestinationMicroaddress(lastNode, merged, t),
    }
  }

  let bestEntrance: BuiltNarrative['bestEntrance'] = null
  let milestoneSeq = 1

  const pushStep = (partial: Omit<RouteStep, 'index' | 'fromTime' | 'toTime'>) => {
    const idx = steps.length
    steps.push({
      ...partial,
      index: idx,
      text: contractArticles(partial.text),
      ...(partial.detail ? { detail: contractArticles(partial.detail) } : {}),
      fromTime: 0,
      toTime: 0,
    })
    return idx
  }

  const pushStage = (stage: RouteStage) => {
    const prev = stages[stages.length - 1]
    if (
      prev &&
      prev.kind === stage.kind &&
      prev.label === stage.label &&
      prev.floor === stage.floor &&
      prev.toFloor === stage.toFloor
    ) {
      return
    }
    stages.push(stage)
  }

  // Recorrer aristas de A* por bloques lógicos:
  // (a) tramo OSM continuo, (b) tramo explícito Capa 2 continuo, (c) portal / patio / vertical / sintético.
  let i = 0
  let prevHeading: { x: number; y: number } | null = null
  let explicitArrived = false

  while (i < result.edges.length) {
    const edgeStep = result.edges[i]
    const e = edgeStep.edge
    const fromN = resolveUnifiedNode(overlay, edgeStep.from)
    const toN = resolveUnifiedNode(overlay, edgeStep.to)

    // ── Bloque A: tramo explícito de Capa 2 (delegar en `shared/utils/indoor/instructions.ts`) ──
    if (
      e.layerSource === 'explicit' &&
      fromN.explicitNodeId &&
      toN.explicitNodeId &&
      e.facultyId &&
      merged.explicitModels.has(e.facultyId)
    ) {
      const model = merged.explicitModels.get(e.facultyId)!
      let j = i
      const expNodes: string[] = [fromN.explicitNodeId]
      const expKinds: NavEdgeKind[] = []
      const expSegIndices = new Set<number>()
      let expSeconds = 0
      let expMeters = 0

      while (j < result.edges.length) {
        const cur = result.edges[j]
        const fn = resolveUnifiedNode(overlay, cur.from)
        const tn = resolveUnifiedNode(overlay, cur.to)
        if (
          cur.edge.layerSource !== 'explicit' ||
          cur.edge.facultyId !== e.facultyId ||
          !fn.explicitNodeId ||
          !tn.explicitNodeId
        ) {
          break
        }
        expNodes.push(tn.explicitNodeId)
        expKinds.push(
          cur.edge.mode === 'elevator'
            ? 'elevator'
            : cur.edge.mode === 'stairs'
              ? 'stairs'
              : 'walk',
        )
        expSeconds += cur.durationSeconds
        if (cur.edge.mode === 'walk') expMeters += cur.edge.distanceM
        expSegIndices.add(edgeToSegment[j])
        j++
      }

      const subRoute: IndoorRoute = {
        nodes: expNodes,
        kinds: expKinds,
        seconds: expSeconds,
        meters: expMeters,
      }
      const isTailOfWholeRoute = j === result.edges.length
      const planned = planSteps(subRoute, model.graph, {
        targetName: isTailOfWholeRoute ? destinationLabel : undefined,
      })
      const rendered = renderSteps(planned, t)

      // Registrar hitos de entrada/escalera/ascensor dentro del tramo Capa 2.
      const subEdges = result.edges.slice(i, j)
      for (let rsIdx = 0; rsIdx < rendered.length; rsIdx++) {
        const rs = rendered[rsIdx]
        // Si no es el final de la ruta total, omitir el paso sintético "Llegaste a..."
        if (!isTailOfWholeRoute && rs.kind === 'end') continue
        // Si ya venimos caminando de la calle, evitar "Sal desde..." redundante si el primer
        // nodo es una entrada y ya vamos a nombrar el giro o el ingreso.
        const startEdgeOffset = Math.min(rs.from, subEdges.length - 1)
        const endEdgeOffset = Math.min(Math.max(rs.from, rs.to - 1), subEdges.length - 1)
        const stepSegSet = new Set<number>()
        let stepDur = 0
        for (let k = startEdgeOffset; k <= endEdgeOffset; k++) {
          stepSegSet.add(edgeToSegment[i + k])
          stepDur += subEdges[k]?.durationSeconds ?? 0
        }

        const anchorExplicitId = expNodes[Math.min(rs.from, expNodes.length - 1)]
        const anchorUid = model.nodeIdMap.get(anchorExplicitId)
        const anchorNode = anchorUid !== undefined ? resolveUnifiedNode(overlay, anchorUid) : fromN
        const bName = buildingLabelOf(merged, anchorNode.buildingId)

        let icon: RouteStepIcon = mapIndoorIcon(rs.icon)
        let toLevel: number | null = null
        if (rs.kind === 'vertical') {
          const endExpId = expNodes[Math.min(rs.to, expNodes.length - 1)]
          const endUid = model.nodeIdMap.get(endExpId)
          const endNode = endUid !== undefined ? resolveUnifiedNode(overlay, endUid) : toN
          toLevel = endNode.floor
        } else if (i > 0 && rsIdx === 0 && anchorNode.explicitKind === 'entrance') {
          icon = anchorNode.rampPinId ? 'ramp' : 'entrance'
          if (!bestEntrance) {
            bestEntrance = {
              lat: anchorNode.lat,
              lng: anchorNode.lng,
              label: anchorNode.label || bName || 'Entrada',
              hasRamp: Boolean(anchorNode.wheelchair || anchorNode.rampPinId),
            }
          }
        }

        const stepIndex = pushStep({
          icon,
          environment: anchorNode.buildingId ? 'indoor' : 'outdoor',
          text: rs.text,
          detail: rs.detail,
          meters: Math.round(rs.meters),
          durationSeconds: stepDur,
          level: rs.level,
          toLevel,
          buildingId: anchorNode.buildingId,
          buildingName: bName,
          facultyId: e.facultyId,
          lngLat: [anchorNode.lng, anchorNode.lat],
          segmentIndices: [...stepSegSet],
          approximate: false,
        })

        if (rs.kind === 'arrive' || rs.kind === 'end') explicitArrived = true

        if (rs.kind === 'vertical') {
          const fromF = rs.level ?? GROUND_LEVEL
          const toF = toLevel ?? fromF
          const vKind = rs.icon === 'elevator' ? 'elevator' : 'stairs'
          const coreLabel =
            vKind === 'elevator'
              ? `Ascensor ${shortFloor(fromF)}→${shortFloor(toF)}`
              : `Escalera ${shortFloor(fromF)}→${shortFloor(toF)}`
          milestones.push({
            id: `ms-${milestoneSeq++}`,
            kind: vKind,
            lngLat: [anchorNode.lng, anchorNode.lat],
            facultyId: e.facultyId,
            buildingId: anchorNode.buildingId,
            floor: fromF,
            floorFrom: fromF,
            floorTo: toF,
            label: coreLabel,
            pinId: anchorNode.pinId ?? null,
            verified: true,
            stepIndex,
          })
          pushStage({
            kind: 'vertical',
            label: coreLabel,
            mode: vKind,
            floor: fromF,
            toFloor: toF,
            buildingId: anchorNode.buildingId,
            facultyId: e.facultyId,
            lngLat: [anchorNode.lng, anchorNode.lat],
            stepIndex,
          })
        } else if (icon === 'entrance' || icon === 'ramp') {
          const entLabel = anchorNode.label || (bName ? `Entrada ${bName}` : 'Entrada')
          milestones.push({
            id: `ms-${milestoneSeq++}`,
            kind: icon === 'ramp' ? 'ramp' : 'entrance',
            lngLat: [anchorNode.lng, anchorNode.lat],
            facultyId: e.facultyId,
            buildingId: anchorNode.buildingId,
            floor: anchorNode.floor,
            label: entLabel,
            pinId: anchorNode.rampPinId ?? anchorNode.pinId ?? null,
            verified: true,
            stepIndex,
          })
          pushStage({
            kind: 'entrance',
            label: bName ? `Acceso ${bName}` : entLabel,
            hasRamp: Boolean(anchorNode.wheelchair || anchorNode.rampPinId),
            floor: anchorNode.floor,
            buildingId: anchorNode.buildingId,
            facultyId: e.facultyId,
            lngLat: [anchorNode.lng, anchorNode.lat],
            stepIndex,
          })
        } else if (anchorNode.buildingId && bName && rsIdx === 0) {
          pushStage({
            kind: 'indoor',
            label: bName,
            floor: anchorNode.floor,
            buildingId: anchorNode.buildingId,
            facultyId: e.facultyId,
            lngLat: [anchorNode.lng, anchorNode.lat],
            stepIndex,
          })
        }
      }

      // Capturar si hubo paso por entrada explícita dentro del tramo (ej. out:vergara432 -> 1:ent:vergara)
      for (let k = i; k < j; k++) {
        const tn = resolveUnifiedNode(overlay, result.edges[k].to)
        if (tn.explicitKind === 'entrance' && !bestEntrance) {
          bestEntrance = {
            lat: tn.lat,
            lng: tn.lng,
            label: tn.label || buildingLabelOf(merged, tn.buildingId) || 'Entrada',
            hasRamp: Boolean(tn.wheelchair || tn.rampPinId),
          }
          milestones.push({
            id: `ms-${milestoneSeq++}`,
            kind: tn.rampPinId ? 'ramp' : 'entrance',
            lngLat: [tn.lng, tn.lat],
            facultyId: tn.facultyId,
            buildingId: tn.buildingId,
            floor: tn.floor,
            label: tn.rampTitle ? `${tn.label || 'Entrada'} (${tn.rampTitle})` : (tn.label || 'Entrada'),
            pinId: tn.rampPinId ?? tn.pinId ?? null,
            verified: tn.verified,
            stepIndex: Math.max(0, steps.length - 1),
          })
        }
      }

      const lastExpEdge = result.edges[j - 1]
      prevHeading = headingVector(
        resolveUnifiedNode(overlay, lastExpEdge.from),
        resolveUnifiedNode(overlay, lastExpEdge.to),
      )
      i = j
      continue
    }

    // ── Bloque B: transición vertical sintética (escalera / ascensor / rampa multipiso) ──
    if (
      e.mode === 'elevator' ||
      (e.mode === 'stairs' && e.layerSource !== 'osm') ||
      (e.mode === 'ramp' && e.floor !== null && e.toFloor !== null && e.floor !== e.toFloor)
    ) {
      let j = i
      const segSet = new Set<number>()
      let dur = 0
      const startFloor = e.floor ?? fromN.floor ?? GROUND_LEVEL
      let endFloor = e.toFloor ?? toN.floor ?? startFloor
      while (j < result.edges.length) {
        const cur = result.edges[j]
        if (cur.edge.mode !== e.mode || cur.edge.buildingId !== e.buildingId) break
        endFloor = cur.edge.toFloor ?? resolveUnifiedNode(overlay, cur.to).floor ?? endFloor
        dur += cur.durationSeconds
        segSet.add(edgeToSegment[j])
        j++
      }

      const up = levelIndex(endFloor) > levelIndex(startFloor)
      const span = Math.max(1, floorSpan(startFloor, endFloor))
      const bName = buildingLabelOf(merged, e.buildingId)
      const rangeBadge = `${shortFloor(startFloor)} → ${shortFloor(endFloor)}`
      const targetFloorText = floorRef(endFloor, t)

      let icon: RouteStepIcon
      let text: string
      let detail: string
      let msKind: RouteMilestone['kind']

      if (e.mode === 'elevator') {
        icon = 'elevator'
        msKind = 'elevator'
        const coreName = e.coreTitle || t('wayfinder.indoor.theElevator', 'el ascensor')
        text = t('wayfinder.v2.takeElevator', 'Toma {{core}} hasta {{floor}}', {
          core: coreName,
          floor: targetFloorText,
        })
        detail = `${rangeBadge} · ${
          up
            ? span === 1
              ? t('wayfinder.indoor.elevatorUpOne', 'Subes 1 piso')
              : t('wayfinder.indoor.elevatorUp', 'Subes {{n}} pisos', { n: span })
            : span === 1
              ? t('wayfinder.indoor.elevatorDownOne', 'Bajas 1 piso')
              : t('wayfinder.indoor.elevatorDown', 'Bajas {{n}} pisos', { n: span })
        }`
      } else if (e.mode === 'ramp') {
        icon = 'ramp'
        msKind = 'ramp'
        const coreName = e.coreTitle || t('wayfinder.v2.theRamp', 'la rampa')
        text = up
          ? t('wayfinder.v2.rampUp', 'Sube por {{core}} hasta {{floor}}', {
              core: coreName,
              floor: targetFloorText,
            })
          : t('wayfinder.v2.rampDown', 'Baja por {{core}} hasta {{floor}}', {
              core: coreName,
              floor: targetFloorText,
            })
        detail = rangeBadge
      } else {
        icon = up ? 'stairs-up' : 'stairs-down'
        msKind = 'stairs'
        if (e.approximate) {
          const buildingText = bName ?? t('wayfinder.v2.theBuilding', 'el edificio')
          text = up
            ? t(
                'wayfinder.v2.stairsInferredUp',
                'Sube al {{floor}} de {{building}} (escalera interior aún no mapeada)',
                { floor: targetFloorText.replace(/^el /, ''), building: buildingText },
              )
            : t(
                'wayfinder.v2.stairsInferredDown',
                'Baja al {{floor}} de {{building}} (escalera interior aún no mapeada)',
                { floor: targetFloorText.replace(/^el /, ''), building: buildingText },
              )
          detail = rangeBadge
        } else {
          const coreName = e.coreTitle || t('wayfinder.indoor.theStairs', 'la escalera')
          text = up
            ? t('wayfinder.v2.stairsUp', 'Sube por {{core}} hasta {{floor}}', {
                core: coreName,
                floor: targetFloorText,
              })
            : t('wayfinder.v2.stairsDown', 'Baja por {{core}} hasta {{floor}}', {
                core: coreName,
                floor: targetFloorText,
              })
          detail = `${rangeBadge} · ${
            span === 1
              ? t('wayfinder.v2.oneFloor', '1 piso')
              : t('wayfinder.v2.nFloors', '{{n}} pisos', { n: span })
          }`
        }
      }

      const stepIndex = pushStep({
        icon,
        environment: 'indoor',
        text,
        detail,
        meters: 0,
        durationSeconds: dur,
        level: startFloor,
        toLevel: endFloor,
        buildingId: e.buildingId,
        buildingName: bName,
        facultyId: e.facultyId,
        lngLat: [fromN.lng, fromN.lat],
        segmentIndices: [...segSet],
        approximate: e.approximate,
      })

      const msLabel =
        e.mode === 'elevator'
          ? `${e.coreTitle || 'Ascensor'} ${shortFloor(startFloor)}→${shortFloor(endFloor)}`
          : e.mode === 'ramp'
            ? `${e.coreTitle || 'Rampa'} ${shortFloor(startFloor)}→${shortFloor(endFloor)}`
            : `${e.coreTitle || 'Escalera'} ${shortFloor(startFloor)}→${shortFloor(endFloor)}`

      milestones.push({
        id: `ms-${milestoneSeq++}`,
        kind: msKind,
        lngLat: [fromN.lng, fromN.lat],
        facultyId: e.facultyId,
        buildingId: e.buildingId,
        floor: startFloor,
        floorFrom: startFloor,
        floorTo: endFloor,
        label: msLabel,
        pinId: e.corePinId ?? null,
        verified: e.verified,
        stepIndex,
      })

      pushStage({
        kind: 'vertical',
        label: msLabel,
        mode: e.mode === 'elevator' ? 'elevator' : e.mode === 'ramp' ? 'ramp' : 'stairs',
        floor: startFloor,
        toFloor: endFloor,
        buildingId: e.buildingId,
        facultyId: e.facultyId,
        lngLat: [fromN.lng, fromN.lat],
        stepIndex,
      })

      i = j
      continue
    }

    // ── Bloque C: transición de portal (entrar o salir de un edificio) ──
    if (e.isEntranceTransition || (fromN.buildingId !== toN.buildingId && (fromN.buildingId === null || toN.buildingId === null))) {
      const entering = fromN.buildingId === null && toN.buildingId !== null
      const portalNode = entering ? toN : fromN
      const targetBId = entering ? toN.buildingId : fromN.buildingId
      const bName = buildingLabelOf(merged, targetBId) ?? portalNode.label ?? 'el edificio'
      const hasRamp = Boolean(e.rampPinId || portalNode.rampPinId || portalNode.wheelchair)
      const rampLabel = e.rampTitle ?? portalNode.rampTitle ?? null
      const entranceName = portalNode.label || bName

      if (entering) {
        if (!bestEntrance) {
          bestEntrance = {
            lat: portalNode.lat,
            lng: portalNode.lng,
            label: entranceName,
            hasRamp,
          }
        }
        const text = rampLabel
          ? t('wayfinder.v2.enterBuildingRamp', 'Entra a {{building}} por {{entrance}} usando {{ramp}}', {
              building: bName,
              entrance: entranceName,
              ramp: rampLabel,
            })
          : e.portalKind === 'courtyard-access'
            ? t('wayfinder.v2.enterFromCourtyard', 'Ingresa a {{building}} desde {{courtyard}}', {
                building: bName,
                courtyard: e.areaName || 'el patio',
              })
            : t('wayfinder.v2.enterBuilding', 'Entra a {{building}} por {{entrance}}', {
                building: bName,
                entrance: entranceName,
              })

        const stepIndex = pushStep({
          icon: rampLabel ? 'ramp' : 'entrance',
          environment: 'transition',
          text,
          detail:
            e.distanceM >= 2
              ? t('wayfinder.indoor.walk', 'Avanza {{meters}} m', { meters: Math.round(e.distanceM) })
              : undefined,
          meters: Math.round(e.distanceM),
          durationSeconds: edgeStep.durationSeconds,
          level: portalNode.floor,
          buildingId: targetBId,
          buildingName: bName,
          facultyId: portalNode.facultyId,
          lngLat: [portalNode.lng, portalNode.lat],
          segmentIndices: [edgeToSegment[i]],
          approximate: e.approximate,
        })

        milestones.push({
          id: `ms-${milestoneSeq++}`,
          kind: rampLabel ? 'ramp' : 'entrance',
          lngLat: [portalNode.lng, portalNode.lat],
          facultyId: portalNode.facultyId,
          buildingId: targetBId,
          floor: portalNode.floor,
          label: rampLabel ? `${entranceName} · ${rampLabel}` : entranceName,
          pinId: portalNode.rampPinId ?? portalNode.pinId ?? null,
          verified: portalNode.verified,
          stepIndex,
        })
        pushStage({
          kind: 'entrance',
          label: entranceName,
          hasRamp,
          floor: portalNode.floor,
          buildingId: targetBId,
          facultyId: portalNode.facultyId,
          lngLat: [portalNode.lng, portalNode.lat],
          stepIndex,
        })
      } else {
        const outTarget = e.areaName || e.streetName || t('wayfinder.v2.theStreet', 'la calle')
        const text = t('wayfinder.v2.exitBuilding', 'Sal de {{building}} hacia {{target}}', {
          building: bName,
          target: outTarget,
        })
        const stepIndex = pushStep({
          icon: 'exit',
          environment: 'transition',
          text,
          detail:
            rampLabel
              ? t('wayfinder.v2.usingRamp', 'Usando {{ramp}}', { ramp: rampLabel })
              : undefined,
          meters: Math.round(e.distanceM),
          durationSeconds: edgeStep.durationSeconds,
          level: portalNode.floor,
          buildingId: targetBId,
          buildingName: bName,
          facultyId: portalNode.facultyId,
          lngLat: [portalNode.lng, portalNode.lat],
          segmentIndices: [edgeToSegment[i]],
          approximate: e.approximate,
        })
        milestones.push({
          id: `ms-${milestoneSeq++}`,
          kind: rampLabel ? 'ramp' : 'exit',
          lngLat: [portalNode.lng, portalNode.lat],
          facultyId: portalNode.facultyId,
          buildingId: targetBId,
          floor: portalNode.floor,
          label: rampLabel ? `${entranceName} · ${rampLabel}` : `Salida ${bName}`,
          pinId: portalNode.rampPinId ?? portalNode.pinId ?? null,
          verified: portalNode.verified,
          stepIndex,
        })
      }

      prevHeading = headingVector(fromN, toN)
      i++
      continue
    }

    // ── Bloque D: cruce de patio (`courtyard` / `green`) ──
    if (e.isCourtyard) {
      let j = i
      let dist = 0
      let dur = 0
      const segSet = new Set<number>()
      const courtyardName = e.areaName || t('wayfinder.v2.theCourtyard', 'el patio')
      while (
        j < result.edges.length &&
        result.edges[j].edge.isCourtyard &&
        !result.edges[j].edge.isEntranceTransition
      ) {
        dist += result.edges[j].edge.distanceM
        dur += result.edges[j].durationSeconds
        segSet.add(edgeToSegment[j])
        j++
      }
      const stepIndex = pushStep({
        icon: 'courtyard',
        environment: 'outdoor',
        text: t('wayfinder.v2.crossCourtyard', 'Cruza {{courtyard}}', { courtyard: courtyardName }),
        detail:
          dist >= 2
            ? t('wayfinder.indoor.walk', 'Avanza {{meters}} m', { meters: Math.round(dist) })
            : undefined,
        meters: Math.round(dist),
        durationSeconds: dur,
        level: null,
        buildingId: null,
        buildingName: null,
        facultyId: e.facultyId,
        lngLat: [fromN.lng, fromN.lat],
        segmentIndices: [...segSet],
        approximate: false,
      })
      milestones.push({
        id: `ms-${milestoneSeq++}`,
        kind: 'courtyard',
        lngLat: [fromN.lng, fromN.lat],
        facultyId: e.facultyId,
        buildingId: null,
        floor: null,
        label: courtyardName,
        verified: true,
        stepIndex,
      })
      pushStage({
        kind: 'courtyard',
        label: courtyardName,
        floor: null,
        facultyId: e.facultyId,
        lngLat: [fromN.lng, fromN.lat],
        stepIndex,
      })
      prevHeading = headingVector(
        resolveUnifiedNode(overlay, result.edges[j - 1].from),
        resolveUnifiedNode(overlay, result.edges[j - 1].to),
      )
      i = j
      continue
    }

    // ── Bloque E: caminata interior sintética en la misma planta ──
    if (e.environment === 'indoor' && e.mode === 'walk') {
      let j = i
      let dist = 0
      let dur = 0
      const segSet = new Set<number>()
      while (
        j < result.edges.length &&
        result.edges[j].edge.environment === 'indoor' &&
        result.edges[j].edge.mode === 'walk' &&
        result.edges[j].edge.layerSource !== 'explicit' &&
        !result.edges[j].edge.isEntranceTransition &&
        result.edges[j].edge.buildingId === e.buildingId &&
        result.edges[j].edge.floor === e.floor
      ) {
        dist += result.edges[j].edge.distanceM
        dur += result.edges[j].durationSeconds
        segSet.add(edgeToSegment[j])
        j++
      }
      const bName = buildingLabelOf(merged, e.buildingId)
      const place = e.areaName || bName || t('wayfinder.v2.theBuilding', 'el edificio')
      if (dist >= 2 || steps.length === 0) {
        const stepIndex = pushStep({
          icon: steps.length === 0 ? 'depart' : 'straight',
          environment: 'indoor',
          text: t('wayfinder.v2.walkInside', 'Avanza por {{place}}', { place }),
          detail:
            dist >= 2
              ? t('wayfinder.indoor.walk', 'Avanza {{meters}} m', { meters: Math.round(dist) })
              : undefined,
          meters: Math.round(dist),
          durationSeconds: dur,
          level: e.floor,
          buildingId: e.buildingId,
          buildingName: bName,
          facultyId: e.facultyId,
          lngLat: [fromN.lng, fromN.lat],
          segmentIndices: [...segSet],
          approximate: e.approximate,
        })
        pushStage({
          kind: 'indoor',
          label: bName ?? place,
          floor: e.floor,
          buildingId: e.buildingId,
          facultyId: e.facultyId,
          lngLat: [fromN.lng, fromN.lat],
          stepIndex,
        })
      }
      prevHeading = headingVector(
        resolveUnifiedNode(overlay, result.edges[j - 1].from),
        resolveUnifiedNode(overlay, result.edges[j - 1].to),
      )
      i = j
      continue
    }

    // ── Bloque F: caminata exterior por calles OSM (colapsa misma calle y giros < 30°) ──
    if (e.environment === 'outdoor') {
      const startStreet = e.streetName
      let j = i
      let dist = 0
      let dur = 0
      let hasCrossing = false
      let isApprox = e.approximate
      const segSet = new Set<number>()
      let blockHeading = headingVector(fromN, toN)

      while (j < result.edges.length) {
        const cur = result.edges[j]
        const ce = cur.edge
        if (
          ce.environment !== 'outdoor' ||
          ce.isCourtyard ||
          ce.isEntranceTransition ||
          ce.layerSource === 'explicit'
        ) {
          break
        }
        const cf = resolveUnifiedNode(overlay, cur.from)
        const ct = resolveUnifiedNode(overlay, cur.to)
        const curH = headingVector(cf, ct)

        if (j > i) {
          const nameChanged =
            startStreet !== null && ce.streetName !== null && ce.streetName !== startStreet
          const angle =
            blockHeading && curH ? Math.abs(turnAngle(blockHeading, curH)) : 0
          if (nameChanged || angle >= 35) break
        }
        dist += ce.distanceM
        dur += cur.durationSeconds
        if ((ce.streetFlags & STREET_FLAG.CROSSING) !== 0) hasCrossing = true
        if (ce.approximate) isApprox = true
        segSet.add(edgeToSegment[j])
        if (curH) blockHeading = curH
        j++
      }

      // Omitir micro-tramos de aproximación < 2 m si no son el único paso
      if (dist < 2 && j < result.edges.length && steps.length > 0) {
        i = j
        continue
      }

      const firstHeading = headingVector(fromN, toN)
      let icon: RouteStepIcon = 'straight'
      let text: string

      if (steps.length === 0) {
        icon = 'depart'
        const dir = firstHeading ? cardinalWord(cardinalOf(firstHeading), t) : 'norte'
        text = startStreet
          ? t('wayfinder.v2.departStreet', 'Camina hacia el {{dir}} por {{street}}', {
              dir,
              street: startStreet,
            })
          : t('wayfinder.indoor.departWalk', 'Camina hacia el {{dir}}', { dir })
      } else if (prevHeading && firstHeading) {
        const angle = turnAngle(prevHeading, firstHeading)
        const turn = classifyTurn(angle)
        if (turn.kind === 'straight') {
          icon = hasCrossing ? 'crossing' : 'straight'
          text = startStreet
            ? t('wayfinder.v2.continueStreet', 'Continúa por {{street}}', { street: startStreet })
            : t('wayfinder.indoor.straight', 'Sigue derecho')
        } else {
          icon =
            turn.kind === 'slight'
              ? turn.side === 'left'
                ? 'slight-left'
                : 'slight-right'
              : turn.kind === 'uturn'
                ? 'uturn'
                : turn.side
          const side = sideWord(turn.side, t)
          if (turn.kind === 'slight') {
            text = startStreet
              ? t('wayfinder.v2.slightOnStreet', 'Gira levemente a la {{side}} en {{street}}', {
                  side,
                  street: startStreet,
                })
              : t('wayfinder.indoor.slight', 'Gira levemente a la {{side}}', { side })
          } else if (turn.kind === 'uturn') {
            text = t('wayfinder.indoor.uturn', 'Da media vuelta')
          } else {
            text = startStreet
              ? t('wayfinder.v2.turnOnStreet', 'Gira a la {{side}} en {{street}}', {
                  side,
                  street: startStreet,
                })
              : t('wayfinder.indoor.turn', 'Gira a la {{side}}', { side })
          }
        }
      } else {
        icon = hasCrossing ? 'crossing' : 'straight'
        text = startStreet
          ? t('wayfinder.v2.continueStreet', 'Continúa por {{street}}', { street: startStreet })
          : t('wayfinder.indoor.straight', 'Sigue derecho')
      }

      const detailParts: string[] = []
      if (dist >= 1) {
        detailParts.push(
          t('wayfinder.indoor.walk', 'Avanza {{meters}} m', { meters: Math.round(dist) }),
        )
      }
      if (hasCrossing) {
        detailParts.push(t('wayfinder.v2.pedestrianCrossing', 'cruce peatonal'))
      }

      const stepIndex = pushStep({
        icon,
        environment: 'outdoor',
        text,
        detail: detailParts.length > 0 ? detailParts.join(' · ') : undefined,
        meters: Math.round(dist),
        durationSeconds: dur,
        level: null,
        buildingId: null,
        buildingName: null,
        facultyId: null,
        lngLat: [fromN.lng, fromN.lat],
        segmentIndices: [...segSet],
        approximate: isApprox,
      })

      if (startStreet || dist >= 30 || steps.length === 1) {
        pushStage({
          kind: 'outdoor',
          label: startStreet || t('wayfinder.v2.street', 'Calle'),
          floor: null,
          lngLat: [fromN.lng, fromN.lat],
          stepIndex,
        })
      }

      prevHeading = blockHeading ?? prevHeading
      i = j
      continue
    }

    // Fallback para cualquier arista restante (ej. aproximación interior sin mapear)
    pushStep({
      icon: 'straight',
      environment: e.environment,
      text: t('wayfinder.v2.approachDest', 'Dirígete hacia {{name}}', { name: destinationLabel }),
      detail:
        e.distanceM >= 2
          ? t('wayfinder.indoor.walk', 'Avanza {{meters}} m', { meters: Math.round(e.distanceM) })
          : undefined,
      meters: Math.round(e.distanceM),
      durationSeconds: edgeStep.durationSeconds,
      level: e.floor,
      buildingId: e.buildingId,
      buildingName: buildingLabelOf(merged, e.buildingId),
      facultyId: e.facultyId,
      lngLat: [fromN.lng, fromN.lat],
      segmentIndices: [edgeToSegment[i]],
      approximate: e.approximate,
    })
    i++
  }

  // Paso final de llegada honesta (si Capa 2 no generó ya uno)
  const lastEdge = result.edges[result.edges.length - 1]?.edge
  const lastSegIdx = edgeToSegment[edgeToSegment.length - 1]
  if (!explicitArrived) {
    const destBName = buildingLabelOf(merged, lastNode.buildingId)
    const destFac = lastNode.facultyId ? merged.facultyById.get(lastNode.facultyId) : undefined
    const isUnmappedApproach =
      Boolean(lastEdge?.approximate) &&
      (lastEdge?.layerSource === 'connector' || Boolean(lastEdge?.unmappedUpperFloor))

    let arriveText: string
    let arriveDetail: string | undefined
    if (isUnmappedApproach) {
      const place = destBName || destFac?.name || destinationLabel
      arriveText = t(
        'wayfinder.v2.arriveUnmapped',
        'Ingresa a {{place}} y busca {{name}} — interior aún sin mapear',
        { place, name: destinationLabel },
      )
      if (lastNode.floor !== null) {
        arriveDetail = floorRef(lastNode.floor, t)
      }
    } else {
      arriveText = t('wayfinder.indoor.end', 'Llegaste a {{name}}', { name: destinationLabel })
      const meta: string[] = []
      if (destBName) meta.push(destBName)
      if (lastNode.floor !== null) meta.push(shortFloor(lastNode.floor))
      if (meta.length > 0) arriveDetail = meta.join(' · ')
    }

    pushStep({
      icon: 'arrive',
      environment: lastNode.buildingId ? 'indoor' : 'outdoor',
      text: arriveText,
      detail: arriveDetail,
      meters: 0,
      durationSeconds: 0,
      level: lastNode.floor,
      buildingId: lastNode.buildingId,
      buildingName: destBName,
      facultyId: lastNode.facultyId,
      lngLat: [lastNode.lng, lastNode.lat],
      segmentIndices: lastSegIdx !== undefined ? [lastSegIdx] : [],
      approximate: isUnmappedApproach,
    })
  }

  const finalStepIdx = Math.max(0, steps.length - 1)
  milestones.push({
    id: 'ms-dest',
    kind: 'destination',
    lngLat: [lastNode.lng, lastNode.lat],
    facultyId: lastNode.facultyId,
    buildingId: lastNode.buildingId,
    floor: lastNode.floor,
    label: destinationLabel,
    verified: true,
    stepIndex: finalStepIdx,
  })
  pushStage({
    kind: 'arrive',
    label: destinationLabel,
    floor: lastNode.floor,
    buildingId: lastNode.buildingId,
    facultyId: lastNode.facultyId,
    lngLat: [lastNode.lng, lastNode.lat],
    stepIndex: finalStepIdx,
  })

  // Etiqueta de atajo cuando la ruta acorta cruzando un patio o edificio intermedio
  const shortcutLabel = detectShortcutLabel(result.edges, firstNode, lastNode, merged, t)

  // Si todavía no fijamos bestEntrance, tomar la primera entrada del destino si existe.
  if (!bestEntrance) {
    const destEnt =
      (lastNode.buildingId ? merged.portalsByBuilding.get(lastNode.buildingId) : null)?.find(
        (p) => p.portalKind === 'entrance' || p.portalKind === 'ramp',
      ) ??
      (lastNode.facultyId ? merged.portalsByFaculty.get(lastNode.facultyId) : null)?.find(
        (p) => p.portalKind === 'entrance' || p.portalKind === 'ramp',
      )
    if (destEnt) {
      bestEntrance = {
        lat: destEnt.lat,
        lng: destEnt.lng,
        label: destEnt.label,
        hasRamp: destEnt.wheelchair,
      }
    }
  }

  return {
    steps,
    stages,
    milestones,
    shortcutLabel,
    bestEntrance,
    microaddress: resolveDestinationMicroaddress(lastNode, merged, t),
  }
}

function detectShortcutLabel(
  edges: readonly PathStepEdge[],
  firstNode: { buildingId: string | null; areaId: string | null },
  lastNode: { buildingId: string | null; areaId: string | null },
  merged: MergedCampusGraph,
  t: Translate,
): string | null {
  const sameBuilding =
    firstNode.buildingId !== null && firstNode.buildingId === lastNode.buildingId
  if (sameBuilding) return null

  const courtyardEdge = edges.find((e) => e.edge.isCourtyard && e.edge.areaName)
  if (courtyardEdge?.edge.areaName) {
    return contractArticles(
      t('wayfinder.v2.shortcutThrough', 'Atajo por {{place}}', {
        place: courtyardEdge.edge.areaName,
      }),
    )
  }

  // Si empieza y termina en calle pero cruza un edificio intermedio
  if (firstNode.buildingId === null && lastNode.buildingId === null) {
    const midBldg = edges.find((e) => e.edge.buildingId !== null)?.edge.buildingId
    const bName = buildingLabelOf(merged, midBldg ?? null)
    if (bName) {
      return contractArticles(
        t('wayfinder.v2.shortcutThrough', 'Atajo por {{place}}', { place: bName }),
      )
    }
  }
  return null
}

function resolveDestinationMicroaddress(
  lastNode: { explicitNodeId?: string; facultyId: string | null },
  merged: MergedCampusGraph,
  t: Translate,
): Microaddress | null {
  if (!lastNode.explicitNodeId || !lastNode.facultyId) return null
  const model: ExplicitFacultyModel | undefined = merged.explicitModels.get(lastNode.facultyId)
  if (!model) return null
  return microaddress(lastNode.explicitNodeId, {
    graph: model.graph,
    areas: model.areas,
    buildingName: (id) => {
      const b = merged.buildingById.get(id)
      return b ? b.name : null
    },
    t,
  })
}

/** Vector en plano local (`x = este, y = sur`) para reutilizar `turnAngle`/`cardinalOf`. */
function headingVector(
  from: { lng: number; lat: number },
  to: { lng: number; lat: number },
): { x: number; y: number } | null {
  const proj = makeProjection({ lng: from.lng, lat: from.lat })
  const v = proj.toLocal(to.lng, to.lat)
  return Math.hypot(v.x, v.y) > 0.25 ? v : null
}
