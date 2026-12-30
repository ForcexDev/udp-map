import {
  ELEVATOR_PER_FLOOR_S,
  ELEVATOR_WAIT_S,
  STAIRS_DOWN_S,
  STAIRS_UP_S,
  WALK_SPEED,
} from '@/shared/utils/indoor/graph'
import { floorSpan, levelIndex } from '@/shared/utils/indoor/projection'
import { fastDistM } from './streetGraph'
import {
  resolveUnifiedNode,
  type QueryOverlay,
  type UnifiedEdge,
  type UnifiedNode,
} from './graphBuilder'
import {
  STREET_FLAG,
  type AccessibilityIssue,
  type AccessibilityReport,
  type NavProfile,
  type SegmentMode,
} from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Búsqueda A* Multi-Criterio con Binary Min-Heap sobre estado `(nodeId, inElevator)`.
//
// - Cero asignaciones por arista OSM explorada (lee directamente los TypedArrays CSR).
// - Heurística estrictamente admisible usando la velocidad máxima posible (`v / 0.95`)
//   y el mínimo físico por piso (`ELEVATOR_PER_FLOOR_S = 4 s`).
// - Soporta 3 modos: `'fastest'`, `'accessible'` y `'accessible-relaxed'` (pase
//   diagnóstico con penalización +10.000 s por barrera para informar exactamente
//   qué impide un recorrido sin escaleras).
// ─────────────────────────────────────────────────────────────────────────────

export type SearchProfile = NavProfile | 'accessible-relaxed'

export const WALK_SPEED_FASTEST = WALK_SPEED // 1.30 m/s
export const WALK_SPEED_ACCESSIBLE = 1.05
export const ELEVATOR_WAIT_ACCESSIBLE_S = 35
const BARRIER_RELAXED_PENALTY_S = 10_000

export interface PathStepEdge {
  from: number
  to: number
  edge: UnifiedEdge
  durationSeconds: number
  impedanceSeconds: number
  isHardBarrier: boolean
}

export interface AStarResult {
  profile: SearchProfile
  nodeIds: number[]
  edges: PathStepEdge[]
  totalDistanceMeters: number
  totalDurationSeconds: number
  totalImpedanceSeconds: number
  hasHardBarriers: boolean
  accessibility: AccessibilityReport
}

/**
 * Montículo binario mínimo de pares `(state, fScore)` en TypedArrays planos:
 * cero GC durante las expansiones de A*.
 */
class StateMinHeap {
  private states = new Int32Array(256)
  private scores = new Float64Array(256)
  size = 0

  push(state: number, score: number): void {
    if (this.size === this.states.length) {
      const nextStates = new Int32Array(this.states.length * 2)
      const nextScores = new Float64Array(this.scores.length * 2)
      nextStates.set(this.states)
      nextScores.set(this.scores)
      this.states = nextStates
      this.scores = nextScores
    }
    let i = this.size++
    this.states[i] = state
    this.scores[i] = score
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.scores[p] <= this.scores[i]) break
      const ts = this.states[p]
      const tf = this.scores[p]
      this.states[p] = this.states[i]
      this.scores[p] = this.scores[i]
      this.states[i] = ts
      this.scores[i] = tf
      i = p
    }
  }

  popState(): number {
    const top = this.states[0]
    const lastIdx = --this.size
    if (lastIdx > 0) {
      this.states[0] = this.states[lastIdx]
      this.scores[0] = this.scores[lastIdx]
      let i = 0
      for (;;) {
        const l = (i << 1) + 1
        const r = l + 1
        let smallest = i
        if (l < lastIdx && this.scores[l] < this.scores[smallest]) smallest = l
        if (r < lastIdx && this.scores[r] < this.scores[smallest]) smallest = r
        if (smallest === i) break
        const ts = this.states[smallest]
        const tf = this.scores[smallest]
        this.states[smallest] = this.states[i]
        this.scores[smallest] = this.scores[i]
        this.states[i] = ts
        this.scores[i] = tf
        i = smallest
      }
    }
    return top
  }

  peekScore(): number {
    return this.scores[0]
  }
}

interface CostEval {
  impedance: number
  realDuration: number
  isHardBarrier: boolean
}

/** Evalúa impedancia de ruteo y ETA real para una arista OSM base (cero allocations). */
function evalBaseStreetCost(
  distM: number,
  flags: number,
  inclinePct: number,
  profile: SearchProfile,
): CostEval {
  const isSteps = (flags & STREET_FLAG.STEPS) !== 0
  const isWheelchairNo = (flags & STREET_FLAG.WHEELCHAIR_NO) !== 0
  const isAccessibleMode = profile !== 'fastest'
  const isHardBarrier = isSteps || isWheelchairNo

  if (isAccessibleMode && isHardBarrier && profile === 'accessible') {
    return { impedance: Infinity, realDuration: Infinity, isHardBarrier: true }
  }

  const speed = isAccessibleMode ? WALK_SPEED_ACCESSIBLE : WALK_SPEED_FASTEST
  let realDuration = isSteps ? distM / 0.75 : distM / speed
  let impedance = isSteps ? distM / 0.75 + 4 : distM / speed

  if ((flags & STREET_FLAG.RAMP) !== 0) {
    realDuration *= 1.05
    impedance *= isAccessibleMode ? 1.05 : 1.08
  } else if ((flags & STREET_FLAG.FOOTWAY) !== 0) {
    if (isAccessibleMode && (flags & STREET_FLAG.SURFACE_ROUGH) !== 0) {
      impedance *= 1.35
    }
  } else if ((flags & STREET_FLAG.MAJOR_ROAD) !== 0) {
    impedance *= isAccessibleMode ? 1.45 : 1.2
  } else {
    impedance *= isAccessibleMode ? 1.15 : 1.05
  }

  if ((flags & STREET_FLAG.CROSSING) !== 0) {
    impedance += isAccessibleMode ? 10 : 6
    realDuration += 4
  }

  if (inclinePct > 10) {
    impedance *= isAccessibleMode ? 2.5 : 1.15
  } else if (inclinePct > 6 && isAccessibleMode) {
    impedance *= 1.5
  }

  if (isAccessibleMode && isHardBarrier) {
    impedance += BARRIER_RELAXED_PENALTY_S
  }

  return { impedance, realDuration, isHardBarrier }
}

/** Evalúa impedancia de ruteo y ETA real para una arista unificada (Capa 2, 3 o Split OSM). */
function evalOverlayEdgeCost(
  edge: UnifiedEdge,
  inElevator: boolean,
  profile: SearchProfile,
): CostEval {
  const isAccessibleMode = profile !== 'fastest'

  // Aristas verticales (escalera, ascensor, rampa multipiso)
  if (edge.mode === 'stairs' && edge.layerSource !== 'osm') {
    const fa = edge.floor ?? 1
    const fb = edge.toFloor ?? fa
    const span = Math.max(1, floorSpan(fa, fb))
    const up = levelIndex(fb) > levelIndex(fa)
    const sec = span * (up ? STAIRS_UP_S : STAIRS_DOWN_S)
    if (profile === 'accessible') {
      return { impedance: Infinity, realDuration: Infinity, isHardBarrier: true }
    }
    const pen = profile === 'accessible-relaxed' ? BARRIER_RELAXED_PENALTY_S : 0
    // Una escalera inferida (no mapeada aún) sirve solo como último recurso: si existe una
    // escalera o ascensor real mapeado en el mismo edificio o en un cuerpo contiguo conectado
    // en la planta (ej. Escaleras E441 para llegar a CK P2), preferir siempre el núcleo real.
    const approxPen = edge.approximate ? 180 : 0
    return {
      impedance: sec * (edge.verified ? 1 : 1.05) + pen + approxPen,
      realDuration: sec,
      isHardBarrier: true,
    }
  }

  if (edge.mode === 'elevator') {
    const fa = edge.floor ?? 1
    const fb = edge.toFloor ?? fa
    const span = Math.max(1, floorSpan(fa, fb))
    const waitReal = inElevator ? 0 : ELEVATOR_WAIT_S
    const waitImp = inElevator
      ? 0
      : isAccessibleMode
        ? ELEVATOR_WAIT_ACCESSIBLE_S
        : ELEVATOR_WAIT_S
    const travel = span * ELEVATOR_PER_FLOOR_S
    const verifyFactor = edge.verified ? 1 : isAccessibleMode ? 1.15 : 1.05
    return {
      impedance: (waitImp + travel) * verifyFactor,
      realDuration: waitReal + travel,
      isHardBarrier: false,
    }
  }

  // Arista OSM partida virtualmente: reusar la misma fórmula exacta que base street.
  if (edge.layerSource === 'osm') {
    return evalBaseStreetCost(edge.distanceM, edge.streetFlags, edge.inclinePct, profile)
  }

  // Arista horizontal / portal / patio / rampa / conector
  const isHardBarrier = !edge.stepFree || Boolean(edge.unmappedUpperFloor)
  if (profile === 'accessible' && isHardBarrier) {
    return { impedance: Infinity, realDuration: Infinity, isHardBarrier: true }
  }

  const speed = isAccessibleMode ? WALK_SPEED_ACCESSIBLE : WALK_SPEED_FASTEST
  let realDuration = edge.distanceM / speed
  let impedance = edge.distanceM / speed

  if (edge.mode === 'ramp') {
    const fa = edge.floor ?? 1
    const fb = edge.toFloor ?? fa
    const verticalExtra = fa !== fb ? Math.max(1, floorSpan(fa, fb)) * 12 : 0
    realDuration = realDuration * 1.05 + verticalExtra
    impedance = impedance * (isAccessibleMode ? 1.05 : 1.08) + verticalExtra
  } else if (edge.isCourtyard) {
    impedance *= isAccessibleMode ? 0.98 : 0.95
  }

  if (edge.isEntranceTransition) {
    const doorImp =
      edge.portalKind === 'courtyard-access'
        ? isAccessibleMode
          ? 8
          : 6
        : isAccessibleMode
          ? 10
          : 6
    impedance += doorImp
    realDuration += 4
  }

  if (!edge.verified) {
    impedance *= isAccessibleMode ? 1.15 : 1.05
  }

  if (profile === 'accessible-relaxed' && isHardBarrier) {
    impedance += BARRIER_RELAXED_PENALTY_S
  }

  return { impedance, realDuration, isHardBarrier }
}

export function runAStar(overlay: QueryOverlay, profile: SearchProfile): AStarResult | null {
  const { merged, originEntries, targetEntries, totalNodeCount } = overlay
  if (originEntries.length === 0 || targetEntries.length === 0) return null

  const { streetGraph, streetNodeCount, totalNodeCount: baseNodeCount } = merged
  const targetSet = new Set<number>(targetEntries.map((t) => t.nodeId))

  // Caso trivial: algún origen ya coincide con algún destino.
  for (const o of originEntries) {
    if (targetSet.has(o.nodeId)) {
      return {
        profile,
        nodeIds: [o.nodeId],
        edges: [],
        totalDistanceMeters: 0,
        totalDurationSeconds: 0,
        totalImpedanceSeconds: 0,
        hasHardBarriers: false,
        accessibility: buildAccessibilityReport([], overlay, profile),
      }
    }
  }

  // Precomputar coordenadas y pisos de los destinos para la heurística admisible.
  const targetCoords = targetEntries.map((t) => {
    const n = resolveUnifiedNode(overlay, t.nodeId)
    return { lng: n.lng, lat: n.lat, floor: n.floor ?? 1 }
  })
  const isAccessibleMode = profile !== 'fastest'
  const vMax = isAccessibleMode ? WALK_SPEED_ACCESSIBLE / 0.98 : WALK_SPEED_FASTEST / 0.95

  const nodeCoordAndFloor = (nodeId: number): { lng: number; lat: number; floor: number } => {
    if (nodeId < streetNodeCount && streetGraph) {
      return { lng: streetGraph.nodeLng[nodeId], lat: streetGraph.nodeLat[nodeId], floor: 1 }
    }
    if (nodeId < baseNodeCount) {
      const n = merged.overlayNodes[nodeId - streetNodeCount]
      return { lng: n.lng, lat: n.lat, floor: n.floor ?? 1 }
    }
    const q = overlay.queryNodes[nodeId - baseNodeCount]
    return { lng: q.lng, lat: q.lat, floor: q.floor ?? 1 }
  }

  // Si un extremo está en un piso alto sin interior mapeado, su arista aproximada
  // no paga costo vertical por piso: omitir `floorSpan * 4` conserva admisibilidad estricta.
  const useFloorHeuristic = overlay.unmappedUpperFloorTarget === null

  const heuristic = (nodeId: number): number => {
    const p = nodeCoordAndFloor(nodeId)
    let bestH = Infinity
    for (let i = 0; i < targetCoords.length; i++) {
      const tc = targetCoords[i]
      const d = fastDistM(p.lat, p.lng, tc.lat, tc.lng)
      const fCost = useFloorHeuristic ? floorSpan(p.floor, tc.floor) * ELEVATOR_PER_FLOOR_S : 0
      const h = d / vMax + fCost
      if (h < bestH) bestH = h
    }
    return bestH
  }

  const stateCount = totalNodeCount * 2
  const gScore = new Float64Array(stateCount)
  gScore.fill(Infinity)
  const closed = new Uint8Array(stateCount)
  const parentState = new Int32Array(stateCount)
  parentState.fill(-1)
  /**
   * Codificación de arista padre sin allocations:
   * - `parentEdgeKind[s] === 1` → arista base OSM `edgeId = parentEdgeRef[s]`, `dir = parentEdgeDir[s]`
   * - `parentEdgeKind[s] === 2` → arista overlay en `overlayEdgeMap.get(parentEdgeRef[s])`
   */
  const parentEdgeKind = new Uint8Array(stateCount)
  const parentEdgeRef = new Int32Array(stateCount)
  const parentEdgeDir = new Int8Array(stateCount)
  const overlayEdgeLookup = new Map<number, UnifiedEdge>()

  const heap = new StateMinHeap()
  for (const o of originEntries) {
    const s0 = o.nodeId << 1
    if (o.initialCostSec < gScore[s0]) {
      gScore[s0] = o.initialCostSec
      heap.push(s0, o.initialCostSec + heuristic(o.nodeId))
    }
  }

  let goalState = -1
  let goalCost = Infinity

  const relaxOverlayEdge = (curState: number, curG: number, inElev: boolean, edge: UnifiedEdge) => {
    const cost = evalOverlayEdgeCost(edge, inElev, profile)
    if (!Number.isFinite(cost.impedance)) return
    const nextInElev = edge.mode === 'elevator' ? 1 : 0
    const nextState = (edge.to << 1) | nextInElev
    const nextG = curG + cost.impedance
    if (nextG < gScore[nextState]) {
      gScore[nextState] = nextG
      parentState[nextState] = curState
      parentEdgeKind[nextState] = 2
      parentEdgeRef[nextState] = edge.id
      overlayEdgeLookup.set(edge.id, edge)
      heap.push(nextState, nextG + heuristic(edge.to))
    }
  }

  while (heap.size > 0) {
    const fCur = heap.peekScore()
    const curState = heap.popState()
    if (closed[curState] === 1) continue
    closed[curState] = 1
    const curG = gScore[curState]
    const nodeId = curState >> 1
    const inElev = (curState & 1) === 1

    if (fCur > goalCost) break
    if (targetSet.has(nodeId)) {
      if (curG < goalCost) {
        goalCost = curG
        goalState = curState
      }
      break
    }

    // 1. Vecinos de Capa 1 (OSM base, leyendo CSR directamente)
    if (nodeId < streetNodeCount && streetGraph) {
      const start = streetGraph.adjHead[nodeId]
      const end = streetGraph.adjHead[nodeId + 1]
      for (let k = start; k < end; k++) {
        const eid = streetGraph.adjEdge[k]
        if (
          merged.supersededStreetEdges[eid] === 1 ||
          overlay.supersededStreetEdges.has(eid)
        ) {
          continue
        }
        const to = streetGraph.adjTo[k]
        const dir = streetGraph.adjDir[k]
        const cost = evalBaseStreetCost(
          streetGraph.edgeLengthM[eid],
          streetGraph.edgeFlags[eid],
          streetGraph.edgeIncline[eid] * dir,
          profile,
        )
        if (!Number.isFinite(cost.impedance)) continue
        const nextState = to << 1
        const nextG = curG + cost.impedance
        if (nextG < gScore[nextState]) {
          gScore[nextState] = nextG
          parentState[nextState] = curState
          parentEdgeKind[nextState] = 1
          parentEdgeRef[nextState] = eid
          parentEdgeDir[nextState] = dir
          heap.push(nextState, nextG + heuristic(to))
        }
      }
    }

    // 2. Vecinos de Capa B (extraAdj)
    if (nodeId < baseNodeCount) {
      const adj = merged.extraAdj[nodeId]
      if (adj) {
        for (let i = 0; i < adj.length; i++) {
          const edge = adj[i]
          if (overlay.supersededOverlayEdges.has(edge.id)) continue
          relaxOverlayEdge(curState, curG, inElev, edge)
        }
      }
    }

    // 3. Vecinos de Capa C (queryAdj)
    const qAdj = overlay.queryAdj.get(nodeId)
    if (qAdj) {
      for (let i = 0; i < qAdj.length; i++) {
        relaxOverlayEdge(curState, curG, inElev, qAdj[i])
      }
    }
  }

  if (goalState < 0) return null

  // Reconstruir camino ganador (solo aquí se materializan objetos de aristas OSM usadas).
  const reversedStates: number[] = []
  let cursor = goalState
  while (cursor >= 0) {
    reversedStates.push(cursor)
    cursor = parentState[cursor]
  }
  reversedStates.reverse()

  const nodeIds = reversedStates.map((s) => s >> 1)
  const edges: PathStepEdge[] = []
  let totalDistanceMeters = 0
  let totalDurationSeconds = 0
  let hasHardBarriers = false

  for (let i = 1; i < reversedStates.length; i++) {
    const prevS = reversedStates[i - 1]
    const curS = reversedStates[i]
    const prevInElev = (prevS & 1) === 1
    const from = prevS >> 1
    const to = curS >> 1
    const kind = parentEdgeKind[curS]
    const ref = parentEdgeRef[curS]

    let uEdge: UnifiedEdge
    let cost: CostEval
    if (kind === 1 && streetGraph) {
      const dir = parentEdgeDir[curS]
      const flags = streetGraph.edgeFlags[ref]
      const incline = streetGraph.edgeIncline[ref] * dir
      const rawCoords = streetGraph.getEdgeCoords(ref)
      const coords = dir > 0 ? rawCoords : ([...rawCoords].reverse() as [number, number][])
      const mode: SegmentMode =
        (flags & STREET_FLAG.STEPS) !== 0
          ? 'stairs'
          : (flags & STREET_FLAG.RAMP) !== 0
            ? 'ramp'
            : 'walk'
      uEdge = {
        id: -(ref + 1),
        from,
        to,
        distanceM: streetGraph.edgeLengthM[ref],
        environment: 'outdoor',
        mode,
        layerSource: 'osm',
        stepFree: (flags & (STREET_FLAG.STEPS | STREET_FLAG.WHEELCHAIR_NO)) === 0,
        approximate: false,
        verified: true,
        facultyId: null,
        buildingId: null,
        floor: null,
        toFloor: null,
        streetName: streetGraph.getEdgeName(ref),
        highway: streetGraph.getEdgeHighway(ref),
        streetFlags: flags,
        inclinePct: incline,
        areaName: null,
        coords,
      }
      cost = evalBaseStreetCost(uEdge.distanceM, flags, incline, profile)
    } else {
      uEdge = overlayEdgeLookup.get(ref)!
      cost = evalOverlayEdgeCost(uEdge, prevInElev, profile)
    }

    totalDistanceMeters += uEdge.distanceM
    totalDurationSeconds += cost.realDuration
    if (cost.isHardBarrier) hasHardBarriers = true
    edges.push({
      from,
      to,
      edge: uEdge,
      durationSeconds: cost.realDuration,
      impedanceSeconds: cost.impedance,
      isHardBarrier: cost.isHardBarrier,
    })
  }

  return {
    profile,
    nodeIds,
    edges,
    totalDistanceMeters,
    totalDurationSeconds,
    totalImpedanceSeconds: goalCost,
    hasHardBarriers,
    accessibility: buildAccessibilityReport(edges, overlay, profile),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Diagnóstico honesto de accesibilidad y barreras
// ─────────────────────────────────────────────────────────────────────────────

function buildAccessibilityReport(
  edges: readonly PathStepEdge[],
  overlay: QueryOverlay,
  profile: SearchProfile,
): AccessibilityReport {
  const { merged } = overlay
  const issues: AccessibilityIssue[] = []
  const seenKeys = new Set<string>()

  const pushIssue = (issue: AccessibilityIssue) => {
    const key = `${issue.code}:${issue.buildingId ?? ''}:${issue.floor ?? ''}`
    if (seenKeys.has(key)) return
    seenKeys.add(key)
    issues.push(issue)
  }

  let usesElevator = false
  let usesRamp = false
  let usesStairs = false
  let usesUnverifiedInfra = false

  for (const step of edges) {
    const e = step.edge
    const fromNode: UnifiedNode = resolveUnifiedNode(overlay, step.from)
    const toNode: UnifiedNode = resolveUnifiedNode(overlay, step.to)

    if (e.mode === 'elevator') usesElevator = true
    if (e.mode === 'stairs') usesStairs = true
    if (e.mode === 'ramp' || e.rampPinId || (e.streetFlags & STREET_FLAG.RAMP) !== 0) {
      usesRamp = true
    }

    if (!e.verified) {
      usesUnverifiedInfra = true
      pushIssue({
        severity: 'warning',
        code: 'unverified-infra',
        buildingId: e.buildingId,
        facultyId: e.facultyId,
        floor: e.floor,
        messageKey: 'wayfinder.v2.warnUnverifiedInfra',
        fallbackText: 'Usa ascensor o rampa sugerida por la comunidad, pendiente de verificación',
      })
    }

    // Barreras duras (bloqueantes en modo accesible)
    if (step.isHardBarrier) {
      if (e.mode === 'stairs' && e.layerSource !== 'osm') {
        const bldg = e.buildingId ? merged.buildingById.get(e.buildingId) : undefined
        const bName = bldg?.short_name || bldg?.name || 'este edificio'
        const targetFloor = e.toFloor ?? e.floor ?? 2
        pushIssue({
          severity: 'blocking',
          code: 'no-elevator-for-floor',
          buildingId: e.buildingId,
          buildingName: bName,
          facultyId: e.facultyId,
          floor: targetFloor,
          messageKey: 'wayfinder.v2.barrierNoElevator',
          messageVars: { building: bName, floor: targetFloor },
          fallbackText: `${bName} no tiene ascensor ni rampa registrada hasta el piso ${targetFloor}`,
        })
      } else if (e.unmappedUpperFloor) {
        const targetFloor = overlay.unmappedUpperFloorTarget?.floor ?? e.floor ?? 2
        pushIssue({
          severity: 'blocking',
          code: 'no-elevator-for-floor',
          buildingId: e.buildingId,
          facultyId: e.facultyId,
          floor: targetFloor,
          messageKey: 'wayfinder.v2.barrierNoElevatorUnmapped',
          messageVars: { floor: targetFloor },
          fallbackText: `No hay ascensor registrado para llegar al piso ${targetFloor} en este lugar`,
        })
      } else if (e.isEntranceTransition) {
        const bId = e.buildingId ?? fromNode.buildingId ?? toNode.buildingId
        const bldg = bId ? merged.buildingById.get(bId) : undefined
        const bName = bldg?.short_name || bldg?.name || 'el edificio'
        pushIssue({
          severity: 'blocking',
          code: 'no-ramp-at-entrance',
          buildingId: bId,
          buildingName: bName,
          facultyId: e.facultyId,
          floor: e.floor,
          messageKey: 'wayfinder.v2.barrierNoRamp',
          messageVars: { building: bName },
          fallbackText: `El acceso a ${bName} no cuenta con rampa libre de escalones`,
        })
      } else {
        pushIssue({
          severity: 'blocking',
          code: 'steps-on-path',
          buildingId: e.buildingId,
          facultyId: e.facultyId,
          floor: e.floor,
          messageKey: 'wayfinder.v2.barrierStepsOnPath',
          fallbackText: 'El único paso disponible tiene escalones o barrera física',
        })
      }
    }

    // Advertencias no bloqueantes (honestidad en modo accesible)
    if (e.unconfirmedRamp) {
      const bId = e.buildingId ?? fromNode.buildingId ?? toNode.buildingId
      const bldg = bId ? merged.buildingById.get(bId) : undefined
      pushIssue({
        severity: 'warning',
        code: 'unconfirmed-entrance-ramp',
        buildingId: bId,
        buildingName: bldg?.short_name || bldg?.name || null,
        facultyId: e.facultyId,
        floor: e.floor,
        messageKey: 'wayfinder.v2.warnUnconfirmedRamp',
        fallbackText: 'Acceso sin rampa confirmada; verifica peldaños en la entrada',
      })
    }

    if (e.unconfirmedElevatorRange) {
      pushIssue({
        severity: 'warning',
        code: 'unconfirmed-elevator-range',
        buildingId: e.buildingId,
        facultyId: e.facultyId,
        floor: e.floor,
        messageKey: 'wayfinder.v2.warnUnconfirmedElevatorRange',
        fallbackText: 'Rango de pisos del ascensor inferido; confirma en terreno',
      })
    }

    if (e.unconfirmedCourtyardAccess && profile !== 'fastest') {
      pushIssue({
        severity: 'warning',
        code: 'unconfirmed-courtyard-access',
        buildingId: e.buildingId,
        facultyId: e.facultyId,
        floor: e.floor,
        messageKey: 'wayfinder.v2.warnCourtyardAccess',
        fallbackText: 'Paso entre edificio y patio sin verificación explícita de peldaños',
      })
    }

    if (e.approximate && !e.unmappedUpperFloor) {
      pushIssue({
        severity: 'warning',
        code: 'unmapped-interior',
        buildingId: e.buildingId,
        facultyId: e.facultyId,
        floor: e.floor,
        messageKey: 'wayfinder.v2.warnUnmappedInterior',
        fallbackText: 'Tramo aproximado: interior aún no mapeado en detalle',
      })
    }

    if (profile !== 'fastest' && e.inclinePct > 6) {
      pushIssue({
        severity: 'warning',
        code: 'steep-incline',
        facultyId: e.facultyId,
        messageKey: 'wayfinder.v2.warnSteepIncline',
        messageVars: { pct: e.inclinePct },
        fallbackText: `Tramo con pendiente pronunciada (${e.inclinePct}%)`,
      })
    }

    if (profile !== 'fastest' && (e.streetFlags & STREET_FLAG.SURFACE_ROUGH) !== 0) {
      pushIssue({
        severity: 'warning',
        code: 'rough-surface',
        facultyId: e.facultyId,
        messageKey: 'wayfinder.v2.warnRoughSurface',
        fallbackText: 'Superficie irregular o adoquines en parte del trayecto',
      })
    }
  }

  if (overlay.gpsAssumedGround) {
    pushIssue({
      severity: 'warning',
      code: 'gps-assumed-ground',
      buildingId: overlay.gpsAssumedGround.buildingId,
      buildingName: overlay.gpsAssumedGround.buildingName,
      floor: 1,
      messageKey: 'wayfinder.v2.warnGpsAssumedGround',
      messageVars: { building: overlay.gpsAssumedGround.buildingName },
      fallbackText: `Partiendo desde Piso 1 de ${overlay.gpsAssumedGround.buildingName}; cambia tu piso si estás arriba`,
    })
  }

  const hasBlocking = issues.some((i) => i.severity === 'blocking')
  const firstWarning =
    issues.find((i) => i.severity === 'blocking') ?? issues.find((i) => i.severity === 'warning')

  return {
    fullyStepFree: !hasBlocking && !usesStairs,
    usesElevator,
    usesRamp,
    usesStairs,
    usesUnverifiedInfra,
    warningKey: firstWarning?.messageKey,
    issues,
  }
}
