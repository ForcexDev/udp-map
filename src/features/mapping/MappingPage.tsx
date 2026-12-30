import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Copy,
  DoorOpen,
  Download,
  Grid3x3,
  Layers,
  Magnet,
  Monitor,
  MousePointer2,
  PenLine,
  Plus,
  Redo2,
  Route,
  Square,
  Undo2,
} from 'lucide-react'
import type { Polygon } from 'geojson'
import {
  facultyPerimeter,
  shortFacultyLabel,
  useFaculties,
} from '@/shared/data/facultyStore'
import { deleteFaculty, upsertFaculty } from '@/shared/data/facultiesApi'
import { FACULTIES_QUERY_KEY } from '@/shared/data/useFaculties'
import { useUIStore } from '@/shared/stores/uiStore'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { Spinner } from '@/shared/ui/Spinner'
import { createPin, deletePin, fetchPins, linkPinToArea, verifyPin } from '@/features/pins/api'
import { useMapping } from './useMapping'
import { indoorLocationAt, mappingSnapshot } from './mappingCache'
import { useAuthStore } from '@/features/auth/authStore'
import { RoomImportPanel } from './RoomImportPanel'
import { NavEditorPanel } from './NavEditorPanel'
import {
  clampToPolygon,
  closestPointOnPolygon,
  formatArea,
  grainAngle,
  localProjection,
  metersBetween,
  openRing,
  polygonAreaM2,
  polygonCentroid,
  smallestContaining,
  splitQuadIntoN,
} from '@/shared/utils/geometry'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'
import {
  addFloor,
  createArea,
  createAreas,
  createBuilding,
  deleteArea,
  deleteBuilding,
  deleteFloor,
  fetchFacultyMapping,
  updateArea,
  upsertBuilding,
  type AreaInput,
  type BuildingInput,
  createNavEdges,
  createNavNodes,
  deleteNavNodes,
  fetchNavGraph,
  updateNavNode,
} from './api'
import { MappingCanvas } from './MappingCanvas'
import {
  MappingProperties,
  type AreaFormValues,
  type BuildingFormValues,
  type FacultyFormValues,
} from './MappingProperties'
import { MappingTree } from './MappingTree'
import { PinFloorPanel } from './PinFloorPanel'
import { buildExport, downloadExport } from './export'
import { draftPolygon, floorKey, useMappingEditor, type Tool } from './editorStore'
import { DEFAULT_CORE_HEIGHT_M, UNDEFINED_ROOM, floorName, isCoreKind } from './areaStyles'
import {
  elevatorDoorPoint,
  elevatorValue,
  parseElevator,
  parseStair,
  stairPieces,
  stairValue,
} from './stairShapes'
import { floorSlabs, floorStepM, planFloors } from './floorPlan'
import { ROOM_SIZE_PRESETS, suggestRoomBox } from '@/shared/utils/indoor/suggestRoomBox'
import { useUndoStack } from './undoStack'
import { uniqueBuildingId } from './buildingId'
import type { Area, Building, NavNodeRow, Pin } from '@/shared/types/database'
import { foldText } from '@/shared/utils/text'

// ─────────────────────────────────────────────────────────────────────────────
// Editor de mapeo. Tres paneles: árbol, lienzo y propiedades.
//
// Es de escritorio y solo para administradores, así que no hay concesiones al
// móvil: manda el teclado. Los atajos son los que hacen que trazar un edificio
// entero no sea una tarde perdida.
// ─────────────────────────────────────────────────────────────────────────────

type Mode = 'draw' | 'pins'

/** Más lejos que esto, un puente a un ascensor o escalera no es creíble. */
const MAX_CONNECT_M = 15

const TOOLS: { tool: Tool; icon: typeof Square; label: string; key: string }[] = [
  { tool: 'select', icon: MousePointer2, label: 'Seleccionar', key: 'V' },
  { tool: 'rect', icon: Square, label: 'Rectángulo', key: 'R' },
  { tool: 'polygon', icon: PenLine, label: 'Polígono', key: 'P' },
  { tool: 'trace', icon: Copy, label: 'Calcar de OSM', key: 'T' },
  { tool: 'door', icon: DoorOpen, label: 'Puerta: clic en el borde de una sala o ascensor', key: 'O' },
  { tool: 'nav', icon: Route, label: 'Navegación: puertas, pasillos y núcleos', key: 'N' },
]

export function MappingPage() {
  const queryClient = useQueryClient()
  const showToast = useUIStore((s) => s.showToast)

  const faculties = useFaculties()
  const facultyId = useMappingEditor((s) => s.facultyId)
  const setFacultyId = useMappingEditor((s) => s.setFacultyId)
  const facultyEdit = useMappingEditor((s) => s.facultyEdit)
  const setFacultyEdit = useMappingEditor((s) => s.setFacultyEdit)
  const selectedBuildingId = useMappingEditor((s) => s.selectedBuildingId)
  const selectedFloor = useMappingEditor((s) => s.selectedFloor)
  const selectedAreaId = useMappingEditor((s) => s.selectedAreaId)
  const tool = useMappingEditor((s) => s.tool)
  const setTool = useMappingEditor((s) => s.setTool)
  const draft = useMappingEditor((s) => s.draft)
  const ortho = useMappingEditor((s) => s.ortho)
  const snapEnabled = useMappingEditor((s) => s.snapEnabled)
  const showGhostFloor = useMappingEditor((s) => s.showGhostFloor)
  const toggleGhostFloor = useMappingEditor((s) => s.toggleGhostFloor)
  const canUndo = useMappingEditor((s) => s.canUndo)
  const canRedo = useMappingEditor((s) => s.canRedo)

  const [mode, setMode] = useState<Mode>('draw')
  // Crear un edificio y retrazar uno existente eran el mismo booleano, y el
  // guardado decidía cuál era mirando la SELECCIÓN. Elegir otro edificio en el
  // árbol a mitad de un alta convertía «crear Cofradía» en «sobrescribir E441»:
  // mismo id, otra huella, otro nombre. Ahora el modo dice qué edificio se toca.
  const [buildingMode, setBuildingMode] = useState<
    { kind: 'new' } | { kind: 'reshape'; id: string } | null
  >(null)
  const drawingBuilding = buildingMode !== null
  const setDrawingBuilding = (on: false) => {
    if (!on) setBuildingMode(null)
  }
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'building'; id: string; name: string }
    | { kind: 'floor'; buildingId: string; level: number; areas: number }
    | { kind: 'area'; id: string; name: string }
    | { kind: 'faculty'; id: string; name: string }
    | null
  >(null)

  const mappingQuery = useQuery({
    queryKey: ['mapping', facultyId],
    queryFn: () => fetchFacultyMapping(facultyId),
  })

  // El editor trae SU mapeo (una facultad) por su cuenta, y eso dejaba vacía la
  // caché que `features/pins/api.ts` lee para deducir edificio y área de un pin
  // nuevo: las salas del importador nacían con `building_id` null. Esta llamada
  // es por su efecto secundario —`useMapping` publica el mapeo en esa caché— y
  // no por lo que devuelve.
  //
  // Se usa el hook del mapa público y no `publishMapping(mapping)` a secas a
  // propósito: aquel publica el campus ENTERO y el del editor está acotado a
  // una facultad. Pisar la caché con una sola dejaría al mapa deduciendo mal
  // en las demás hasta el siguiente refetch, que con `staleTime` de cinco
  // minutos puede tardar. Comparten clave de consulta, así que no es una
  // descarga más.
  useMapping()

  // Los pines se traen sin filtros y se recortan por facultad: el editor los
  // muestra para comprobar que las áreas cayeron donde debían.
  // ── Importador de salas: el clic en el mapa crea el pin ──
  //
  // El código y la planta salen del catálogo del horario (no se escriben); el
  // punto lo pone quien mapea. La categoría es `sala`, o sea que nace con su
  // TTL de 30 días y espera verificación como cualquier otra — un alta desde el
  // editor no es una excepción al ciclo de vida, solo se salta el formulario.
  const placeRoom = useMutation({
    mutationFn: async ({ lng, lat }: { lng: number; lat: number }) => {
      const room = useMappingEditor.getState().pendingRoom
      const user = useAuthStore.getState().user
      if (!room) throw new Error('SIN_SALA')
      if (!user) throw new Error('SIN_SESION')

      // Una sala tiene que caer DENTRO de su edificio: su código lo dice
      // (`E441.1.S101` es del E441 por definición). Sin esto se puede soltar en
      // el patio y el pin nace con `building_id` null, que es justo lo que pasó
      // al probarlo: E441 es un edificio hueco y el centro de su rectángulo
      // cae en el patio interior, no en el edificio.
      //
      // Solo se comprueba si el mapeo conoce ese edificio: con la caché vacía
      // no hay contra qué comparar, y bloquear entonces sería impedir el alta
      // por no tener el dato.
      const snapshot = mappingSnapshot()
      const target = useMappingEditor.getState().selectedBuildingId
      const known = snapshot.buildings.some((b) => b.id === target)
      if (known && indoorLocationAt(lat, lng, room.floor).buildingId !== target) {
        throw new Error('FUERA_DEL_EDIFICIO')
      }
      const pin = await createPin(
        {
          type: 'report',
          title: `Sala ${room.room}`,
          description: null,
          categoryId: 'sala',
          // Sin facultad explícita: la asigna el perímetro donde cayó el clic.
          lat,
          lng,
          userId: user.id,
          userName: user.name ?? '',
          floor: room.floor,
          roomCode: room.code,
        },
        [],
      )
      // Si el clic cayó en una pieza sin definir, esa pieza pasa a ser la sala.
      const match = smallestContaining(
        mapping.areas.filter(
          (a) => a.building_id === target && a.floor === room.floor && a.name === UNDEFINED_ROOM,
        ),
        lng,
        lat,
      )
      if (match) await updateArea(match.id, { name: `Sala ${room.room}` })
      return { pin, areaId: match?.id ?? null }
    },
    onSuccess: ({ pin, areaId }) => {
      const room = useMappingEditor.getState().pendingRoom
      pushUndo({
        label: `colocar ${room?.code ?? 'la sala'}`,
        undo: async () => {
          await deletePin(pin)
          if (areaId) await updateArea(areaId, { name: UNDEFINED_ROOM })
          void pinsQuery.refetch()
        },
      })
      showUndoable(`${room?.code ?? 'Sala'} colocada.`)
      useMappingEditor.getState().setPendingRoom(null)
      if (areaId) invalidate()
      void pinsQuery.refetch()
    },
    onError: (error) => {
      const message = dbErrorMessage(error) || (error as Error).message
      if (message.includes('FUERA_DEL_EDIFICIO')) {
        return showToast(
          'Ese punto queda fuera de la huella del edificio. Ojo con los patios interiores.',
        )
      }
      if (message.includes('PIN_LOCATION_OCCUPIED')) {
        return showToast('Ya hay un pin vivo en ese punto y esa planta. Elige otro sitio.')
      }
      if (message.includes('INVALID_FLOOR_FOR_BUILDING')) {
        return showToast(
          'Ese edificio no tiene declarada esa planta. Créala antes de colocar la sala.',
        )
      }
      if (message.includes('FLOOR_NOT_IN_FACULTY')) {
        return showToast('Ninguna planta de esta facultad tiene ese nivel. Decláralo primero.')
      }
      reportError(error, 'No se pudo colocar la sala.')
    },
  })

  const pinsQuery = useQuery({
    queryKey: ['mapping-pins', facultyId],
    queryFn: () =>
      fetchPins(null, {
        types: ['place', 'event', 'report'],
        categoryId: null,
        facultyId,
        onlyFavorites: false,
      }),
  })

  const mapping = mappingQuery.data ?? { buildings: [], floors: [], areas: [] }
  const pins = useMemo(() => pinsQuery.data ?? [], [pinsQuery.data])

  const selectedBuilding = mapping.buildings.find((b) => b.id === selectedBuildingId) ?? null
  const selectedArea = mapping.areas.find((a) => a.id === selectedAreaId) ?? null

  const faculty = faculties.find((f) => f.id === facultyId) ?? null
  // El perímetro TRAZADO, no `faculty.polygon`: este último cae al cuadrado
  // aproximado, y enseñarlo en el editor haría creer que ya está dibujado.
  const perimeter = facultyPerimeter(facultyId)

  const activePolygon: Polygon | null = draft
    ? draftPolygon(draft)
    : facultyEdit
      ? facultyEdit === 'edit'
        ? perimeter
        : null
      : (selectedArea?.polygon ??
        (selectedFloor === null ? (selectedBuilding?.footprint ?? null) : null))

  const viewMode = useMappingEditor((s) => s.viewMode)

  // Elegir otro edificio (o una planta, o el exterior) abandona el alta o el
  // retrazado en curso. Seguir en el modo con otra selección es lo que hacía
  // que el guardado cayera sobre el edificio equivocado.
  useEffect(() => {
    if (!buildingMode) return
    const stillOnIt =
      buildingMode.kind === 'new'
        ? selectedBuildingId === null
        : selectedBuildingId === buildingMode.id && selectedFloor === null
    if (!stillOnIt) setBuildingMode(null)
  }, [buildingMode, selectedBuildingId, selectedFloor])
  const activeLevel = useMappingEditor((s) => s.activeLevel)
  const newCoreKind = useMappingEditor((s) => s.newCoreKind)

  // Dónde cae lo que se dibuje, siempre a la vista mientras hay una herramienta
  // de trazo. Sin esto, una sala dibujada con «Exterior» elegido se guardaba
  // como patio y nadie lo notaba hasta buscarla en el piso.
  const drawTarget = (() => {
    const drawing = tool === 'rect' || tool === 'polygon' || tool === 'trace' || draft !== null
    if (!drawing || facultyEdit || selectedArea) return null
    if (drawingBuilding) return 'Dibujando la huella de un edificio'
    if (newCoreKind) {
      const what = newCoreKind === 'elevator' ? 'el ascensor' : 'la escalera'
      return draft
        ? `Ajusta ${what} si hace falta, pon la altura a la derecha y pulsa Enter`
        : `Haz un clic en el mapa donde va ${what}`
    }
    if (viewMode === 'level') {
      return activeLevel === null
        ? 'Dibujando en: exterior'
        : `Dibujando en: ${floorName(activeLevel, null)} · el edificio sale del trazado`
    }
    if (!selectedBuilding) return 'Dibujando en: exterior (patios, canchas…)'
    const name = selectedBuilding.short_name || selectedBuilding.name
    if (selectedFloor === null) return `Elige un piso de ${name} en el árbol para dibujar salas`
    const label = mapping.floors.find(
      (f) => f.building_id === selectedBuilding.id && f.level === selectedFloor,
    )?.label
    return `Dibujando en: ${name} · ${floorName(selectedFloor, label ?? null)}`
  })()

  /**
   * El área nueva no tiene piso, pero debería: o se dibujó con «Exterior»
   * elegido encima de un edificio, o con el edificio elegido y ninguna planta.
   *
   * Lo primero guardaba como patio lo que era una sala, sin decir nada. Lo
   * segundo ni siquiera se podía guardar: un área interior lleva edificio y
   * planta juntos. En la vista por planta no aplica, porque allí el edificio
   * ya se deduce del trazado.
   */
  const floorChoice = useMemo(() => {
    if (!draft || selectedArea || drawingBuilding || facultyEdit || viewMode !== 'building') {
      return null
    }
    // Un ascensor o una escalera no van en un piso: los cruzan.
    if (useMappingEditor.getState().newCoreKind) return null
    let building = selectedBuilding
    if (!building) {
      const polygon = draftPolygon(draft)
      if (!polygon) return null
      const [lng, lat] = polygonCentroid(polygon)
      const match = smallestContaining(
        mapping.buildings.map((b) => ({ id: b.id, polygon: b.footprint })),
        lng,
        lat,
      )
      building = mapping.buildings.find((b) => b.id === match?.id) ?? null
    } else if (selectedFloor !== null) {
      return null
    }
    if (!building) return null
    const levels = mapping.floors
      .filter((f) => f.building_id === building.id)
      .map((f) => f.level)
      .sort((a, b) => b - a)
    return {
      buildingId: building.id,
      name: building.short_name || building.name,
      levels,
      outdoor: selectedBuilding === null,
    }
  }, [
    draft,
    selectedArea,
    drawingBuilding,
    facultyEdit,
    viewMode,
    selectedBuilding,
    selectedFloor,
    mapping.buildings,
    mapping.floors,
  ])

  /**
   * Cuánto de la facultad está mapeado, para saber qué falta.
   *
   * Se suman las huellas de los edificios y las áreas exteriores contra la
   * superficie del perímetro. Es una SUMA, no una unión: si dos polígonos se
   * solapan, ese trozo cuenta dos veces y el porcentaje sale alto. Calcular la
   * unión real de polígonos arbitrarios es otro problema entero, y para "¿me
   * falta mucho?" la suma responde igual de bien. Por eso se recorta a 100 y se
   * presenta como aproximación.
   */
  const coverage = useMemo(() => {
    const outline = facultyPerimeter(facultyId)
    if (!outline) return null
    const total = polygonAreaM2(outline)
    if (total <= 0) return null

    const mapped =
      mapping.buildings.reduce((acc, b) => acc + polygonAreaM2(b.footprint), 0) +
      mapping.areas
        .filter((a) => a.building_id === null)
        .reduce((acc, a) => acc + polygonAreaM2(a.polygon), 0)

    return { total, mapped, percent: Math.min(100, Math.round((mapped / total) * 100)) }
    // `faculties` está aquí aunque no se lea: `facultyPerimeter` es una lectura
    // de la caché de módulo, y sin esta dependencia la cobertura se quedaría
    // calculada contra la semilla estática después de rehidratar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facultyId, faculties, mapping.buildings, mapping.areas])

  const areaCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const area of mapping.areas) {
      // Escaleras y ascensores se guardan sin edificio/planta, pero son núcleos
      // verticales y no áreas exteriores: excluirlos evita inflar «Exterior».
      if (isCoreKind(area.kind)) continue
      const key = floorKey(area.building_id, area.floor)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }, [mapping.areas])

  const coreCount = useMemo(
    () => mapping.areas.filter((a) => isCoreKind(a.kind)).length,
    [mapping.areas],
  )

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['mapping', facultyId] })
  }, [queryClient, facultyId])

  /** Un solo sitio para traducir el fallo: el mensaje del servidor solo se
   *  muestra cuando fue escrito para una persona (SQLSTATE P0001). */
  const reportError = useCallback(
    (error: unknown, fallback: string) => {
      showToast(isUserFacingDbError(error) ? dbErrorMessage(error) : fallback)
      if (!isUserFacingDbError(error)) console.error(error)
    },
    [showToast],
  )

  // ── Deshacer lo guardado ──
  const pushUndo = useUndoStack((s) => s.push)
  const undoEntries = useUndoStack((s) => s.entries)
  const [undoing, setUndoing] = useState(false)

  // La pila es de esta facultad: deshacer en otra tocaría filas que no se ven.
  useEffect(() => {
    useUndoStack.getState().clear()
  }, [facultyId])

  /**
   * Ctrl+Z y el botón: primero el borrador en curso (lo que se está dibujando),
   * y solo sin borrador, lo último que se guardó.
   */
  const undoLast = async () => {
    const editor = useMappingEditor.getState()
    if (editor.canUndo) return editor.undo()
    if (undoing) return
    const entry = useUndoStack.getState().pop()
    if (!entry) return
    setUndoing(true)
    try {
      await entry.undo()
      showToast(`Deshecho: ${entry.label}.`)
    } catch (error) {
      reportError(error, `No se pudo deshacer: ${entry.label}.`)
    } finally {
      setUndoing(false)
      useMappingEditor.getState().selectArea(null)
      invalidate()
    }
  }
  // Los atajos se registran una vez; leen la versión viva por aquí.
  const undoLastRef = useRef(undoLast)
  undoLastRef.current = undoLast
  /** Aviso con su botón «Deshacer». */
  function showUndoable(message: string) {
    showToast(message, { label: 'Deshacer', onClick: () => void undoLastRef.current() })
  }

  /**
   * A qué edificio y planta pertenece un área recién trazada.
   *
   * En la vista por edificio ya está decidido. En la vista por planta no hay
   * edificio fijado, así que se deduce del propio trazado: el edificio cuya
   * huella contiene el centro del área, o exterior si no cae en ninguno. Es la
   * misma regla que asigna facultad a un pin, un nivel más abajo.
   */
  const resolveTargetFloor = useCallback(
    (polygon: Polygon): { buildingId: string | null; floor: number | null } => {
      const state = useMappingEditor.getState()
      if (state.viewMode === 'building') {
        return { buildingId: state.selectedBuildingId, floor: state.selectedFloor }
      }

      const centre = polygonCentroid(polygon)
      const match = smallestContaining(
        mapping.buildings.map((b) => ({ id: b.id, polygon: b.footprint })),
        centre[0],
        centre[1],
      )
      if (!match) return { buildingId: null, floor: null }

      // El edificio puede no tener esa planta (un edificio de 2 pisos cuando se
      // está viendo el 3). Sin la planta, la clave foránea compuesta lo
      // rechazaría, así que se trata como exterior y se avisa.
      const hasLevel = mapping.floors.some(
        (f) => f.building_id === match.id && f.level === state.activeLevel,
      )
      if (!hasLevel) {
        showToast(
          `Ese edificio no tiene ${floorName(state.activeLevel ?? 1, null)}. Se guarda como exterior.`,
        )
        return { buildingId: null, floor: null }
      }
      return { buildingId: match.id, floor: state.activeLevel }
    },
    [mapping.buildings, mapping.floors, showToast],
  )

  /**
   * Convierte la forma YA GUARDADA de lo seleccionado en borrador editable.
   *
   * Hasta ahora los tiradores de vértice solo existían mientras dibujabas: una
   * vez guardado, corregir una esquina obligaba a retrazar la forma entera.
   * Sembrar el borrador con el anillo que ya hay reutiliza tal cual toda la
   * maquinaria —tiradores, imanes, deshacer— y el guardado ni se entera, porque
   * `activePolygon` ya prefiere el borrador cuando existe. Sirve igual para un
   * área, la huella de un edificio y el perímetro de una facultad.
   *
   * Entra siempre como 'ring' y nunca como 'rect', aunque la forma tenga cuatro
   * esquinas: deducir ancla, dimensiones y giro desde el resultado tiene más de
   * una respuesta, y elegir mal haría que la forma cambiara de tamaño sola al
   * girarla.
   */
  const editShape = useCallback(() => {
    const polygon = activePolygon
    if (!polygon) return
    // Retrazar una huella ES dibujar un edificio. Sin esto, el panel se
    // cambiaría al formulario de área en cuanto apareciera el borrador, porque
    // la rama del edificio exige que no haya ninguno.
    if (!facultyEdit && !selectedArea && selectedBuilding && selectedFloor === null) {
      setBuildingMode({ kind: 'reshape', id: selectedBuilding.id })
    }
    const ring = openRing(polygon.coordinates[0])
    if (selectedArea?.kind === 'elevator' && ring.length === 4) {
      const side = Math.max(1, metersBetween(ring[0], ring[1]))
      useMappingEditor.getState().commitDraft({
        kind: 'rect',
        anchor: ring[0],
        widthM: side,
        heightM: side,
        rotationRad: grainAngle(ring),
        square: true,
        phase: 'ready',
      })
      return
    }
    useMappingEditor.getState().commitDraft({
      kind: 'ring',
      ring,
      phase: 'ready',
    })
  }, [activePolygon, facultyEdit, selectedArea, selectedBuilding, selectedFloor])

  /**
   * Empieza un edificio nuevo SIN tirar lo que ya está trazado.
   *
   * Antes «Nuevo edificio» vaciaba la selección y con ella el borrador: quien
   * había dibujado doce vértices creyendo que hacía un edificio, y estaba en
   * modo área, los perdía todos al corregir el modo. Ahora el trazo pasa tal
   * cual a ser la huella; solo sin trazo se arma la herramienta de rectángulo.
   */
  const startNewBuilding = () => {
    const editor = useMappingEditor.getState()
    if (editor.draft) {
      // `setState` y no `selectBuilding`: aquel descarta el borrador.
      useMappingEditor.setState({
        selectedBuildingId: null,
        selectedFloor: null,
        selectedAreaId: null,
        facultyEdit: null,
      })
    } else {
      editor.selectBuilding(null)
      editor.setTool('rect')
    }
    setBuildingMode({ kind: 'new' })
  }

  // ── Mutaciones ──

  /**
   * Crea o actualiza una facultad, y refresca el catálogo que ve toda la app.
   *
   * La chincheta sale del centroide del perímetro: es un dato deducible, y
   * mantener dos campos de coordenadas al lado de un polígono es garantizar que
   * un día digan cosas distintas. Sin perímetro nuevo, la que tenía se queda.
   */
  const saveFaculty = useMutation({
    mutationFn: async (values: FacultyFormValues) => {
      const existing = facultyEdit === 'edit' ? faculty : null
      const polygon = draft ? draftPolygon(draft) : existing ? perimeter : null
      if (!existing && !polygon) throw new Error('SIN_FORMA')

      const id = existing?.id ?? facultySlug(values.name)
      if (!existing && faculties.some((f) => f.id === id)) throw new Error('ID_DUPLICADO')

      const centre = polygon ? polygonCentroid(polygon) : null
      return upsertFaculty({
        id,
        name: values.name.trim(),
        // Sin traducción, el inglés cae al nombre en español: la columna es NOT
        // NULL y una facultad sin nombre en inglés desaparecería de la interfaz
        // traducida.
        name_en: values.name_en.trim() || values.name.trim(),
        short_name: values.short_name.trim() || null,
        campus_id: values.campus_id,
        lat: centre ? centre[1] : (existing?.lat ?? 0),
        lng: centre ? centre[0] : (existing?.lng ?? 0),
        polygon,
        image: values.image.trim() || null,
      })
    },
    onSuccess: async (saved) => {
      // Se espera al refetch antes de seleccionarla: `setFacultyId` con un id
      // que todavía no está en el catálogo dejaría el editor en una facultad
      // que no existe.
      await queryClient.refetchQueries({ queryKey: FACULTIES_QUERY_KEY })
      showToast('Facultad guardada.')
      setFacultyId(saved.id)
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : ''
      if (message === 'SIN_FORMA') return showToast('Traza el perímetro antes de guardar.')
      if (message === 'ID_DUPLICADO') return showToast('Ya hay una facultad con ese nombre.')
      reportError(error, 'No se pudo guardar la facultad.')
    },
  })

  const removeFaculty = useMutation({
    mutationFn: (id: string) => deleteFaculty(id),
    onSuccess: async () => {
      await queryClient.refetchQueries({ queryKey: FACULTIES_QUERY_KEY })
      showToast('Facultad eliminada.')
      setConfirmDelete(null)
      const next = faculties.find((f) => f.id !== facultyId)
      if (next) setFacultyId(next.id)
    },
    onError: (error) => reportError(error, 'No se pudo eliminar la facultad.'),
  })

  // ── Puertas ──
  // Son nodos `door` del grafo de navegación, así que sirven también para las
  // rutas. Un clic en el borde de una sala o de un cubo la pone; encima de una
  // que ya existe, la quita.
  const navQuery = useQuery({
    queryKey: ['navGraph', facultyId],
    queryFn: () => fetchNavGraph(facultyId),
    retry: 1,
  })
  const doors = useMemo(
    () => (navQuery.data?.nodes ?? []).filter((n) => n.kind === 'door'),
    [navQuery.data],
  )
  const refreshDoors = () => queryClient.invalidateQueries({ queryKey: ['navGraph', facultyId] })

  const toggleDoor = useMutation({
    mutationFn: async (point: [number, number]) => {
      const { selectedBuildingId: buildingId, selectedFloor: floor } = useMappingEditor.getState()
      if (!buildingId || floor === null) throw new Error('SIN_PISO')

      const existing = doors.find(
        (d) =>
          d.building_id === buildingId &&
          d.floor === floor &&
          metersBetween([d.lng, d.lat], point) < 0.8,
      )
      if (existing) {
        await deleteNavNodes([existing.id])
        return { removed: existing, added: null }
      }

      // El borde más cercano entre las salas de este piso y los cubos.
      let best: { areaId: string; position: number[]; distanceM: number } | null = null
      for (const area of mapping.areas) {
        const here = area.building_id === buildingId && area.floor === floor
        if (!here && !isCoreKind(area.kind)) continue
        const hit = closestPointOnPolygon(area.polygon, point)
        if (hit && hit.distanceM < (best?.distanceM ?? 3)) {
          best = { areaId: area.id, position: hit.position, distanceM: hit.distanceM }
        }
      }
      if (!best) throw new Error('SIN_BORDE')

      const [added] = await createNavNodes([
        {
          faculty_id: facultyId,
          building_id: buildingId,
          floor,
          kind: 'door',
          lng: best.position[0],
          lat: best.position[1],
          landmark: null,
          via: null,
          area_id: best.areaId,
          room_code: null,
          shaft: null,
          width_m: 0.9,
        },
      ])
      // En un ascensor o escalera la puerta además se conecta a las rutas.
      const core = mapping.areas.find((a) => a.id === best.areaId)
      if (core && isCoreKind(core.kind)) await linkDoorToCore(added, core)
      return { removed: null, added }
    },
    onSuccess: ({ removed, added }) => {
      if (added) {
        pushUndo({ label: 'poner una puerta', undo: () => deleteNavNodes([added.id]) })
        showUndoable('Puerta puesta. Otro clic encima la quita.')
      } else if (removed) {
        pushUndo({
          label: 'quitar una puerta',
          undo: async () => {
            await createNavNodes([removed])
          },
        })
        showUndoable('Puerta quitada.')
      }
      void refreshDoors()
    },
    onError: (error) => {
      const message = (error as Error).message
      if (message === 'SIN_PISO') showToast('Elige primero un edificio y un piso.')
      else if (message === 'SIN_BORDE') showToast('Haz clic en el borde de una sala o ascensor.')
      else reportError(error, 'No se pudo guardar la puerta.')
    },
  })

  /**
   * Deja la escalera o ascensor navegable: un nodo del núcleo en este piso,
   * unido a la puerta y a los pisos vecinos que ya lo tengan. `shaft` es lo
   * que dice que todos son el mismo núcleo.
   */
  const linkDoorToCore = async (
    door: NavNodeRow,
    core: Area,
    nodes: NavNodeRow[] = navQuery.data?.nodes ?? [],
  ) => {
    const kind = core.kind === 'elevator' ? ('elevator' as const) : ('stairs' as const)
    const shaft = core.id.slice(0, 20)
    const same = nodes.filter(
      (n) => n.shaft === shaft && n.building_id === door.building_id,
    )
    let stop = same.find((n) => n.floor === door.floor)
    const edges: Parameters<typeof createNavEdges>[0] = []
    let created: NavNodeRow | null = null
    if (!stop) {
      const [lng, lat] = polygonCentroid(core.polygon)
      // El id de la puerta se quita del todo: con `id: undefined`, Supabase
      // manda la columna como null y la base la rechaza.
      ;[stop] = await createNavNodes([
        {
          faculty_id: door.faculty_id,
          building_id: door.building_id,
          floor: door.floor,
          kind,
          lng,
          lat,
          landmark: door.landmark,
          via: door.via,
          area_id: door.area_id,
          room_code: door.room_code,
          shaft,
          width_m: null,
        },
      ])
      created = stop
      nodes.push(stop)
      const floor = door.floor as number
      const below = same
        .filter((n) => (n.floor as number) < floor)
        .sort((a, b) => (b.floor as number) - (a.floor as number))[0]
      const above = same
        .filter((n) => (n.floor as number) > floor)
        .sort((a, b) => (a.floor as number) - (b.floor as number))[0]
      for (const other of [below, above]) {
        if (!other) continue
        edges.push({
          faculty_id: facultyId,
          a: stop.id,
          b: other.id,
          kind,
          step_free: kind === 'elevator',
        })
      }
    }
    edges.push({ faculty_id: facultyId, a: door.id, b: stop.id, kind: 'walk', step_free: true })
    await createNavEdges(edges)
    return created
  }

  // ── Conectar un núcleo a un edificio ──
  // Calcula la altura para llegar al último piso y pone una puerta en cada
  // planta que no la tenga.
  const connectCore = useMutation({
    mutationFn: async (buildingId: string | null) => {
      const coreId = useMappingEditor.getState().connectingCoreId
      const core = mapping.areas.find((a) => a.id === coreId)
      if (!core) throw new Error('Elige primero el ascensor o la escalera.')
      const building = mapping.buildings.find((b) => b.id === buildingId)
      if (!building) throw new Error('Ahí no hay un edificio. Toca uno.')

      const distance = Math.min(
        ...openRing(core.polygon.coordinates[0]).map((v) =>
          metersBetween(v, clampToPolygon(building.footprint, v)),
        ),
      )
      const name = building.short_name || building.name
      if (distance > MAX_CONNECT_M) {
        throw new Error(`${name} está a ${Math.round(distance)} m: demasiado lejos para conectar.`)
      }
      const slabs = floorSlabs(
        mapping.floors.filter((f) => f.building_id === building.id).map((f) => f.level),
        building.height_m,
      )
      if (slabs.length === 0) throw new Error(`${name} no tiene pisos.`)

      const height = Math.ceil((slabs[slabs.length - 1].top + 0.2) * 10) / 10
      // La escalera se orienta sola: el descanso de cada piso, hacia el edificio.
      // El ascensor exige haber elegido en qué lado está su puerta y adopta las plantas del edificio.
      let turned: { custom_kind?: string } = {}
      let at: [number, number] | undefined
      if (core.kind === 'stairs') {
        const { design } = parseStair(core.custom_kind)
        const tops = slabs.map((slab) => slab.top)
        const gap = (turn: number) => {
          const landing = stairPieces(core.polygon, height, design, turn, tops)?.[0]
          if (!landing) return 0
          const centre = polygonCentroid(landing.polygon)
          return metersBetween(centre, clampToPolygon(building.footprint, centre))
        }
        const best = [0, 1, 2, 3].reduce((a, b) => (gap(b) < gap(a) - 0.01 ? b : a))
        turned = { custom_kind: stairValue(design, best) }
      } else if (core.kind === 'elevator') {
        const cfg = parseElevator(core.custom_kind)
        if (cfg.doorSide === null) {
          throw new Error('Elige primero en qué lado del ascensor está la puerta.')
        }
        const doorPt = elevatorDoorPoint(core.polygon, cfg.doorSide)
        if (doorPt) at = [doorPt[0], doorPt[1]]
        const levels = mapping.floors.filter((f) => f.building_id === building.id).map((f) => f.level)
        const above = levels.filter((l) => l > 0).length || cfg.floorsAbove
        const below = levels.filter((l) => l < 0).length
        turned = { custom_kind: elevatorValue(above, below, cfg.doorSide) }
      }
      await updateArea(core.id, { height_m: height, ...turned })

      if (!at) {
        const edge = clampToPolygon(building.footprint, polygonCentroid(core.polygon))
        const pos = closestPointOnPolygon(core.polygon, edge)?.position ?? edge
        at = [pos[0], pos[1]]
      }
      const nodes = [...(navQuery.data?.nodes ?? [])]
      const added: string[] = []
      for (const { level } of slabs) {
        const here = (n: NavNodeRow) => n.building_id === building.id && n.floor === level
        const existing = nodes.find((n) => n.kind === 'door' && n.area_id === core.id && here(n))
        if (existing) {
          if (core.kind === 'elevator' && metersBetween([existing.lng, existing.lat], at) > 0.2) {
            await deleteNavNodes([existing.id])
          } else {
            // Una puerta sin su parada quedó a medias: se completa.
            if (!nodes.some((n) => n.shaft === core.id.slice(0, 20) && here(n))) {
              const stop = await linkDoorToCore(existing, core, nodes)
              if (stop) added.push(stop.id)
            }
            continue
          }
        }
        const [door] = await createNavNodes([
          {
            faculty_id: facultyId,
            building_id: building.id,
            floor: level,
            kind: 'door',
            lng: at[0],
            lat: at[1],
            landmark: null,
            via: null,
            area_id: core.id,
            room_code: null,
            shaft: null,
            width_m: 0.9,
          },
        ])
        added.push(door.id)
        const stop = await linkDoorToCore(door, core, nodes)
        if (stop) added.push(stop.id)
      }
      return { core, added, name }
    },
    onSuccess: ({ core, added, name }) => {
      pushUndo({
        label: `conectar «${core.name}»`,
        undo: async () => {
          await deleteNavNodes(added)
          if (core.height_m) {
            await updateArea(core.id, { height_m: core.height_m, custom_kind: core.custom_kind })
          }
        },
      })
      // Sigue seleccionada, para poder darle vuelta enseguida.
      useMappingEditor.getState().selectArea(core.id)
      showUndoable(`«${core.name}» conectado a ${name}.`)
      invalidate()
      void refreshDoors()
    },
    onError: (error) => reportError(error, (error as Error).message || 'No se pudo conectar.'),
  })

  const moveDoor = useMutation({
    mutationFn: async ({
      door,
      position,
    }: {
      door: NavNodeRow
      position: [number, number]
    }) => {
      await updateNavNode(door.id, { lng: position[0], lat: position[1] })
      return { door, position }
    },
    onSuccess: ({ door }) => {
      pushUndo({
        label: 'mover una puerta',
        undo: async () => {
          await updateNavNode(door.id, { lng: door.lng, lat: door.lat })
        },
      })
      showUndoable('Puerta movida.')
      void refreshDoors()
    },
    onError: (error) => {
      reportError(error, 'No se pudo mover la puerta.')
      void refreshDoors()
    },
  })

  const handleDraftFromPin = (pin: Pin, building: Building) => {
    const editor = useMappingEditor.getState()
    const isPending = !pin.is_permanent
    const name = pin.room_code?.trim() || pin.title

    if (pin.category_id === 'elevator' || pin.category_id === 'ascensor' || pin.category_id === 'escalera') {
      const coreKind = pin.category_id === 'escalera' ? 'stairs' : 'elevator'
      const widthM = coreKind === 'elevator' ? 2.5 : 4
      const heightM = 2.5
      const levels = mapping.floors.filter((f) => f.building_id === building.id).map((f) => f.level)
      const aboveCount = Math.max(1, levels.filter((l) => l > 0).length)
      const suggestedHeight =
        building.height_m && building.height_m > 0
          ? building.height_m
          : Math.round(floorStepM(levels, building.height_m) * aboveCount * 10) / 10
      const ring = openRing(building.footprint.coordinates[0] ?? [])
      const rot = ring.length >= 2 ? grainAngle(ring) : 0
      const anchor = clampToPolygon(building.footprint, [pin.lng, pin.lat])
      const proj = localProjection(anchor[1], anchor[0])
      const halfAnchor = proj.toPosition({
        x: -(widthM / 2) * Math.cos(rot) + (heightM / 2) * Math.sin(rot),
        y: -(widthM / 2) * Math.sin(rot) - (heightM / 2) * Math.cos(rot),
      })
      setMode('draw')
      setBuildingMode(null)
      editor.startCore(coreKind)
      editor.commitDraft({
        kind: 'rect',
        anchor: halfAnchor,
        widthM,
        heightM,
        rotationRad: rot,
        square: coreKind === 'elevator',
        phase: 'ready',
      })
      editor.setDraftFromPin({
        pinId: pin.id,
        name,
        kind: coreKind,
        isPending,
        suggestedDoor: null,
        suggestedHeightM: suggestedHeight,
      })
      showToast('Núcleo 3D sugerido. Ajusta tamaño, giro y altura, y luego guarda.')
      return
    }

    const level = pin.floor ?? building.default_floor
    const suggestion = suggestRoomBox({
      pin: [pin.lng, pin.lat],
      categoryId: pin.category_id,
      buildingFootprint: building.footprint,
      buildingId: building.id,
      floor: level,
      areas: mapping.areas,
    })
    const preset = ROOM_SIZE_PRESETS[pin.category_id ?? ''] ?? ROOM_SIZE_PRESETS.sala

    setMode('draw')
    setBuildingMode(null)
    editor.selectFloor(building.id, level)
    editor.commitDraft({
      kind: 'rect',
      anchor: suggestion.anchor,
      widthM: suggestion.widthM,
      heightM: suggestion.heightM,
      rotationRad: suggestion.rotationRad,
      phase: 'ready',
    })
    editor.setDraftFromPin({
      pinId: pin.id,
      name,
      kind: preset.areaKind,
      isPending,
      suggestedDoor: suggestion.doorAt,
      suggestedHeightM: null,
    })
    const fitLabel =
      suggestion.fit === 'between'
        ? 'encajado entre áreas vecinas'
        : suggestion.fit === 'anchored'
          ? 'pegado al borde cercano con tamaño base'
          : 'tamaño base centrado en el pin'
    showToast(`Borrador sugerido (${fitLabel}). Ajusta antes de guardar.`)
  }

  const saveArea = useMutation({
    mutationFn: async (values: AreaFormValues) => {
      const polygon = activePolygon
      if (!polygon) throw new Error('SIN_FORMA')
      // El tipo libre solo tiene sentido con kind 'other'; en el resto se
      // limpia, para que no quede un texto huérfano si se cambia de tipo.
      // En una escalera el mismo campo guarda su diseño.
      const customKind =
        values.kind === 'stairs'
          ? stairValue(parseStair(values.customKind).design, parseStair(values.customKind).turn)
          : values.kind === 'elevator'
            ? (() => {
                const cfg = parseElevator(values.customKind)
                return elevatorValue(cfg.floorsAbove, cfg.floorsBelow, cfg.doorSide)
              })()
            : values.kind === 'other' && values.customKind.trim()
              ? values.customKind.trim()
              : null

      if (selectedArea) {
        const previous = selectedArea
        const area = await updateArea(selectedArea.id, {
          ...coreHeight(values),
          name: values.name.trim() || UNDEFINED_ROOM,
          kind: values.kind,
          custom_kind: customKind,
          color: values.color,
          polygon,
        })
        return { area, previous, sourcePin: null }
      }

      // En la vista por planta no hay edificio fijado, así que se deduce del
      // punto: el edificio cuya huella contiene el área. Si no cae en ninguno,
      // es exterior.
      const target = isCoreKind(values.kind)
        ? { buildingId: null, floor: null }
        : resolveTargetFloor(polygon)

      const sourcePin = useMappingEditor.getState().draftFromPin
      const area = await createArea({
        ...coreHeight(values),
        faculty_id: facultyId,
        building_id: target.buildingId,
        floor: target.floor,
        kind: values.kind,
        custom_kind: customKind,
        name: values.name.trim() || UNDEFINED_ROOM,
        polygon,
        color: values.color,
      })
      if (sourcePin) {
        await linkPinToArea(sourcePin.pinId, area.id, {
          buildingId: target.buildingId,
          floor: target.floor,
        })
        if (sourcePin.suggestedDoor && !isCoreKind(area.kind) && target.buildingId && target.floor !== null) {
          // Proyectar sobre el polígono FINAL guardado: si el moderador movió o
          // redimensionó el borrador sugerido, la puerta sigue cayendo en su muro.
          const doorOnWall =
            closestPointOnPolygon(polygon, sourcePin.suggestedDoor)?.position ??
            sourcePin.suggestedDoor
          try {
            await createNavNodes([
              {
                faculty_id: facultyId,
                building_id: target.buildingId,
                floor: target.floor,
                kind: 'door',
                lng: doorOnWall[0],
                lat: doorOnWall[1],
                landmark: null,
                via: null,
                area_id: area.id,
                room_code: null,
                shaft: null,
                width_m: 0.9,
              },
            ])
          } catch {
            // Si la migración de navegación no está aplicada en el entorno, el área igual se guarda.
          }
        }
        if (values.approveSourcePin && sourcePin.isPending) {
          await verifyPin(sourcePin.pinId)
        }
      }
      return { area, previous: null, sourcePin }
    },
    onSuccess: ({ area, previous, sourcePin }) => {
      pushUndo(
        previous
          ? {
              label: `editar «${previous.name}»`,
              undo: async () => {
                const { name, kind, custom_kind, color, polygon, height_m } = previous
                await updateArea(previous.id, {
                  name,
                  kind,
                  custom_kind,
                  color,
                  polygon,
                  ...(height_m ? { height_m } : {}),
                })
              },
            }
          : { label: `crear «${area.name}»`, undo: () => deleteArea(area.id) },
      )
      showUndoable(
        sourcePin
          ? isCoreKind(area.kind)
            ? 'Núcleo guardado y enlazado al pin. Si queda fuera del edificio, pulsa «Conectar a edificio».'
            : 'Área guardada y enlazada al pin (el pin sigue visible encima).'
          : 'Área guardada.',
      )
      useMappingEditor.getState().resetHistory()
      // Un ascensor o escalera se queda seleccionado: al soltarlo, el panel
      // pasaba al edificio y parecía que se hubiera guardado como edificio.
      useMappingEditor.getState().selectArea(isCoreKind(area.kind) ? area.id : null)
      invalidate()
      if (sourcePin) {
        void queryClient.invalidateQueries({ queryKey: ['pins'] })
        void refreshDoors()
      }
    },
    onError: (error) => reportError(error, 'No se pudo guardar el área.'),
  })

  // ── Pisos rápidos para una facultad sin edificios trazados todavía ──
  // Reutiliza su perímetro como edificio base para activar el selector de
  // plantas y la carga de salas en 2D sin esperar a dividir alas o recintos.
  const quickFacultyFloors = useMutation({
    mutationFn: async ({ above, below }: { above: number; below: number }) => {
      if (!faculty || !perimeter) throw new Error('SIN_PERIMETRO')
      const baseName = shortFacultyLabel(faculty.name)
      const building = await createBuilding({
        id: uniqueBuildingId(facultyId, baseName, mapping.buildings),
        faculty_id: facultyId,
        name: baseName,
        short_name: null,
        aliases: [],
        footprint: perimeter,
        default_floor: 1,
        height_m: null,
        color: null,
      })
      const levels: number[] = []
      for (let l = 1; l <= above; l++) levels.push(l)
      for (let b = 1; b <= below; b++) levels.push(-b)
      for (const level of levels) {
        await addFloor(building.id, level, null)
      }
      return { building, count: levels.length }
    },
    onSuccess: ({ building, count }) => {
      pushUndo({
        label: `crear pisos rápidos en ${building.name}`,
        undo: async () => {
          useMappingEditor.getState().selectOutdoor()
          await deleteBuilding(building.id)
        },
      })
      const editor = useMappingEditor.getState()
      editor.setFacultyEdit(null)
      editor.selectBuilding(building.id)
      invalidate()
      void queryClient.invalidateQueries({ queryKey: ['mapping', 'all'] })
      showUndoable(
        `Listo: ${count} ${count === 1 ? 'planta creada' : 'plantas creadas'} usando el perímetro de la facultad.`,
      )
    },
    onError: (error) => reportError(error, 'No se pudieron crear las plantas rápidas.'),
  })

  const saveBuilding = useMutation({
    mutationFn: async (values: BuildingFormValues) => {
      const polygon = activePolygon
      if (!polygon) throw new Error('SIN_FORMA')
      // 0 y vacío significan lo mismo —"no generes volumen, deja el de OSM"— y
      // la base solo admite null o un positivo (`buildings_height_m_check`).
      // Sin esta traducción, guardar el 0 que enseña el formulario reventaba
      // con un 23514 y el edificio no se guardaba.
      const typed = Number(values.height_m)
      const height = values.height_m.trim() === '' || !(typed > 0) ? null : typed
      // El edificio que se toca sale del MODO, nunca de la selección a secas.
      const previous =
        buildingMode?.kind === 'new'
          ? null
          : (mapping.buildings.find(
              (b) =>
                b.id === (buildingMode?.kind === 'reshape' ? buildingMode.id : selectedBuildingId),
            ) ?? null)
      const input = {
        id:
          previous?.id ??
          uniqueBuildingId(facultyId, values.short_name || values.name, mapping.buildings),
        faculty_id: facultyId,
        name: values.name.trim(),
        short_name: values.short_name.trim() || null,
        aliases: values.aliases
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean),
        footprint: polygon,
        default_floor: previous?.default_floor ?? 1,
        height_m: height,
        color: values.color.trim() || null,
      }
      const building = previous ? await upsertBuilding(input) : await createBuilding(input)
      return { building, previous }
    },
    onSuccess: async ({ building, previous }, values) => {
      setDrawingBuilding(false)
      useMappingEditor.getState().resetHistory()
      // Las plantas salen de los contadores del formulario. Un edificio nuevo
      // nace al menos con el piso 1: sin plantas no se puede dibujar dentro.
      const plan = planFloors(
        mapping.floors.filter((f) => f.building_id === building.id),
        { above: Number(values.floors_above), below: Number(values.floors_below) },
        (level) => areaCounts.get(floorKey(building.id, level)) ?? 0,
      )
      try {
        // En serie y no en paralelo: si una falla, las anteriores quedan hechas
        // y el aviso dice la verdad sobre lo que no se aplicó.
        const removedLabels = new Map(
          mapping.floors
            .filter((f) => f.building_id === building.id && plan.remove.includes(f.level))
            .map((f) => [f.level, f.label]),
        )
        for (const level of plan.add) await addFloor(building.id, level, null)
        for (const level of plan.remove) await deleteFloor(building.id, level)
        const name = building.short_name || building.name
        pushUndo(
          previous
            ? {
                label: `editar el edificio ${previous.short_name || previous.name}`,
                undo: async () => {
                  await upsertBuilding(buildingInput(previous))
                  for (const level of plan.add) await deleteFloor(building.id, level)
                  for (const level of plan.remove) {
                    await addFloor(building.id, level, removedLabels.get(level) ?? null)
                  }
                },
              }
            : {
                label: `crear el edificio ${name}`,
                undo: async () => {
                  useMappingEditor.getState().selectOutdoor()
                  await deleteBuilding(building.id)
                },
              },
        )
        showUndoable(
          plan.blocked.length > 0
            ? `Edificio guardado. ${plan.blocked.map((l) => floorName(l, null)).join(', ')} tiene salas y no se quitó: bórralo desde el árbol.`
            : 'Edificio guardado.',
        )
      } catch (error) {
        reportError(error, 'El edificio se guardó, pero no se pudieron ajustar sus plantas.')
      }
      invalidate()
    },
    onError: (error) => {
      if (isDuplicateKey(error)) {
        return showToast(
          'Ya hay un edificio con ese id. Cambia el nombre corto y vuelve a guardar.',
        )
      }
      reportError(error, 'No se pudo guardar el edificio.')
    },
  })

  const splitArea = useMutation({
    mutationFn: async (parts: number) => {
      const polygon = activePolygon
      if (!polygon) throw new Error('SIN_FORMA')
      const slices = splitQuadIntoN(polygon, parts)
      if (slices.length < 2) throw new Error('NO_DIVISIBLE')
      const target = resolveTargetFloor(polygon)
      return createAreas(
        slices.map((slice, index) => ({
          faculty_id: facultyId,
          building_id: target.buildingId,
          floor: target.floor,
          kind: 'other' as const,
          custom_kind: null,
          name: `Área ${index + 1}`,
          polygon: slice,
          color: null,
          sort_order: index,
        })),
      )
    },
    onSuccess: (created) => {
      pushUndo({
        label: `dividir en ${created.length} áreas`,
        undo: async () => {
          for (const area of created) await deleteArea(area.id)
        },
      })
      showUndoable(`${created.length} áreas creadas. Renómbralas una a una.`)
      useMappingEditor.getState().resetHistory()
      invalidate()
    },
    onError: (error) => reportError(error, 'No se pudo dividir la forma.'),
  })

  /** Copia todas las áreas de la planta activa a otra. */
  const copyFloor = useMutation({
    mutationFn: async (target: number) => {
      if (!selectedBuildingId || selectedFloor === null) throw new Error('SIN_PLANTA')
      const source = mapping.areas.filter(
        (a) => a.building_id === selectedBuildingId && a.floor === selectedFloor,
      )
      if (source.length === 0) throw new Error('PLANTA_VACIA')
      return createAreas(
        source.map((area) => ({
          faculty_id: area.faculty_id,
          building_id: area.building_id,
          floor: target,
          kind: area.kind,
          custom_kind: area.custom_kind,
          name: area.name,
          polygon: area.polygon,
          color: area.color,
          sort_order: area.sort_order,
        })),
      )
    },
    onSuccess: (created) => {
      pushUndo({
        label: `copiar ${created.length} áreas de planta`,
        undo: async () => {
          for (const area of created) await deleteArea(area.id)
        },
      })
      showUndoable(`${created.length} áreas copiadas. Ajusta las que cambien.`)
      invalidate()
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : ''
      if (message === 'PLANTA_VACIA') return showToast('Esta planta no tiene áreas que copiar.')
      reportError(error, 'No se pudo copiar la planta.')
    },
  })

  const floorMutation = useMutation({
    mutationFn: ({ buildingId, level }: { buildingId: string; level: number }) =>
      addFloor(buildingId, level, null),
    onSuccess: (_floor, { buildingId, level }) => {
      pushUndo({
        label: `agregar ${floorName(level, null)}`,
        undo: () => deleteFloor(buildingId, level),
      })
      invalidate()
    },
    onError: (error) => reportError(error, 'No se pudo agregar la planta.'),
  })

  const removeMutation = useMutation({
    mutationFn: async (target: NonNullable<typeof confirmDelete>) => {
      // La foto se toma ANTES de borrar: es lo único con lo que se puede
      // reconstruir después, porque la cascada se lleva plantas y áreas.
      if (target.kind === 'building') {
        const building = mapping.buildings.find((b) => b.id === target.id)
        const floors = mapping.floors.filter((f) => f.building_id === target.id)
        const areas = mapping.areas.filter((a) => a.building_id === target.id)
        await deleteBuilding(target.id)
        if (building) {
          pushUndo({
            label: `borrar el edificio ${building.short_name || building.name}`,
            undo: async () => {
              await createBuilding(buildingInput(building))
              for (const f of floors) await addFloor(f.building_id, f.level, f.label)
              await createAreas(areas.map(areaInput))
            },
          })
        }
        return
      }
      if (target.kind === 'floor') {
        const label =
          mapping.floors.find(
            (f) => f.building_id === target.buildingId && f.level === target.level,
          )?.label ?? null
        const areas = mapping.areas.filter(
          (a) => a.building_id === target.buildingId && a.floor === target.level,
        )
        await deleteFloor(target.buildingId, target.level)
        pushUndo({
          label: `borrar ${floorName(target.level, label)}`,
          undo: async () => {
            await addFloor(target.buildingId, target.level, label)
            await createAreas(areas.map(areaInput))
          },
        })
        return
      }
      if (target.kind === 'faculty') return removeFaculty.mutateAsync(target.id)
      const area = mapping.areas.find((a) => a.id === target.id)
      await deleteArea(target.id)
      if (area) {
        pushUndo({
          label: `borrar «${area.name}»`,
          undo: async () => {
            await createArea(areaInput(area))
          },
        })
      }
    },
    onSuccess: (_data, target) => {
      // La facultad ya avisó y ya reseleccionó en su propia mutación.
      if (target.kind === 'faculty') return
      showUndoable(
        target.kind === 'building'
          ? 'Edificio eliminado.'
          : target.kind === 'floor'
            ? 'Planta eliminada.'
            : 'Área eliminada.',
      )
      setConfirmDelete(null)
      useMappingEditor.getState().resetHistory()
      if (target.kind === 'building') useMappingEditor.getState().selectOutdoor()
      else useMappingEditor.getState().selectArea(null)
      invalidate()
    },
    onError: (error) => reportError(error, 'No se pudo eliminar.'),
  })

  // ── Atajos de teclado ──
  useEffect(() => {
    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)

    const onKeyDown = (e: KeyboardEvent) => {
      const state = useMappingEditor.getState()
      if (e.key === 'Shift') state.setOrtho(true)
      if (e.key === 'Alt') {
        // El navegador usa Alt para enfocar la barra de menús; sin esto, la
        // primera pulsación saca el foco del lienzo.
        e.preventDefault()
        state.setSnapEnabled(false)
      }
      if (isTyping(e.target)) return

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) state.redo()
        else void undoLastRef.current()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        state.redo()
        return
      }
      if (e.ctrlKey || e.metaKey) return

      const shortcut: Record<string, Tool> = {
        v: 'select',
        r: 'rect',
        p: 'polygon',
        t: 'trace',
        n: 'nav',
        o: 'door',
      }
      const next = shortcut[e.key.toLowerCase()]
      if (next) {
        state.setTool(next)
        return
      }
      // Enter cierra el polígono en curso. Es el atajo del botón "Cerrar forma"
      // de la barra flotante; acertarle al primer vértice sigue funcionando,
      // pero ya no es la única salida.
      if (e.key === 'Enter') {
        const current = state.draft
        if (current?.kind === 'ring' && current.phase === 'drawing' && current.ring.length >= 3) {
          e.preventDefault()
          state.commitDraft({ kind: 'ring', ring: current.ring, phase: 'ready' })
          return
        }
        // Con el foco en el mapa o en nada, Enter es el botón Guardar del panel.
        // Sobre un botón o un diálogo, Enter ya tiene su propio efecto.
        const target = e.target as HTMLElement
        if (!target.closest('button, a, [role="dialog"]')) {
          e.preventDefault()
          document.querySelector<HTMLButtonElement>('button[data-save]:not(:disabled)')?.click()
        }
        return
      }
      if (e.key === 'Escape') {
        state.resetHistory()
        if (state.facultyEdit) state.setFacultyEdit(null)
        else state.selectArea(null)
        setDrawingBuilding(false)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const state = useMappingEditor.getState()
      if (e.key === 'Shift') state.setOrtho(false)
      if (e.key === 'Alt') state.setSnapEnabled(true)
    }

    // Soltar la ventana con Shift pulsado dejaba el modo ortogonal encendido
    // para siempre, sin forma de apagarlo salvo volver a pulsarlo y soltarlo.
    const onBlur = () => {
      const state = useMappingEditor.getState()
      state.setOrtho(false)
      state.setSnapEnabled(true)
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const handleExport = () => {
    downloadExport(buildExport(mapping))
    showToast('Exportado. Reemplaza los archivos en src/shared/data/ para versionarlos.')
  }

  /**
   * Borrar una facultad solo vale para deshacer una recién creada por error.
   *
   * `pins`, `forum_threads` y `profiles` apuntan a `faculties` sin cascada, así
   * que borrar una con vida encima falla en la base. Antes que enseñar un botón
   * que revienta, el botón no está: se exige vacía de edificios, áreas y pines,
   * y que quede al menos otra a la que volver.
   */
  const canDeleteFaculty =
    facultyEdit === 'edit' &&
    mapping.buildings.length === 0 &&
    mapping.areas.length === 0 &&
    pins.length === 0 &&
    faculties.length > 1

  const floorsOfBuilding = mapping.floors
    .filter((f) => f.building_id === selectedBuildingId)
    .map((f) => f.level)
    .sort((a, b) => a - b)

  return (
    <>
      {/* El editor es de ratón y teclado: imanes de un metro, arrastre de
          vértices y atajos. En una pantalla de teléfono no es que se vea
          apretado, es que no se puede trabajar. Mejor decirlo que dejar que se
          descubra a base de intentarlo. */}
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center lg:hidden">
        <Monitor size={32} className="text-neutral-300 dark:text-neutral-600" />
        <p className="text-sm font-black text-neutral-700 dark:text-neutral-200">
          El editor de mapeo necesita un computador
        </p>
        <p className="max-w-xs text-xs leading-snug text-neutral-400">
          Trazar áreas se hace con ratón y teclado. Abre esta página desde un computador para
          dibujar edificios, plantas y áreas.
        </p>
        <Link
          to="/admin"
          className="mt-2 rounded-xl bg-neutral-100 px-4 py-2 text-[11px] font-black uppercase tracking-wider text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
        >
          Volver al panel
        </Link>
      </div>

      <div className="hidden h-full w-full flex-col overflow-hidden lg:flex">
        {/* ── Barra de herramientas unificada ── */}
        <div className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-white px-4 py-2 dark:border-neutral-800 dark:bg-neutral-900">
          {/* Sección izquierda: Selección de Facultad y Modo */}
          <div className="flex items-center gap-3">
            <div className="w-64 shrink-0">
              <CustomSelect
                options={faculties.map((f) => ({ value: f.id, label: f.name }))}
                value={facultyId}
                onChange={setFacultyId}
                placeholder="Facultad"
                // Diecisiete facultades y creciendo: la lista ya no se recorre de
                // un vistazo, y casi todas empiezan por "Facultad de".
                searchable
                searchPlaceholder="Buscar facultad…"
              />
            </div>

            {/* Crear una facultad es trazar su perímetro, así que entra ya con la
              herramienta de polígono: es el único primer paso posible. */}
            <button
              type="button"
              aria-pressed={facultyEdit === 'new'}
              onClick={() => {
                setFacultyEdit('new')
                setTool('polygon')
              }}
              title="Crear una facultad nueva trazando su perímetro"
              className={`ui-press flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[11px] font-black uppercase tracking-wider transition-colors ${
                facultyEdit === 'new'
                  ? 'bg-[#D41F2D] text-white'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700'
              }`}
            >
              <Plus size={13} aria-hidden /> Facultad
            </button>

            <div className="flex shrink-0 items-center gap-0.5 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-800">
              <ModeButton active={mode === 'draw'} onClick={() => setMode('draw')}>
                Trazar
              </ModeButton>
              <ModeButton active={mode === 'pins'} onClick={() => setMode('pins')}>
                Pines
              </ModeButton>
            </div>
          </div>

          {/* Sección central: Herramientas de dibujo */}
          {mode === 'draw' && (
            <div className="flex items-center gap-1 rounded-xl border border-neutral-200/60 bg-neutral-100/90 p-1 shadow-xs dark:border-neutral-700/60 dark:bg-neutral-800/90">
              {TOOLS.map(({ tool: id, icon: Icon, label, key }) => (
                <ToolButton
                  key={id}
                  active={tool === id}
                  onClick={() => setTool(id)}
                  title={`${label} (${key})`}
                >
                  <Icon size={15} />
                </ToolButton>
              ))}

              <div
                aria-hidden
                className="mx-1 h-4 w-px shrink-0 bg-neutral-300 dark:bg-neutral-700"
              />

              <ToolButton
                active={ortho}
                onClick={() => useMappingEditor.getState().setOrtho(!ortho)}
                title="Modo ortogonal: aristas a 90°/45° de la veta del edificio (Shift)"
              >
                <Grid3x3 size={15} />
              </ToolButton>
              <ToolButton
                active={snapEnabled}
                onClick={() => useMappingEditor.getState().setSnapEnabled(!snapEnabled)}
                title="Imanes a vértices y aristas cercanas (Alt para desactivar)"
              >
                <Magnet size={15} />
              </ToolButton>
              <ToolButton
                active={showGhostFloor}
                onClick={toggleGhostFloor}
                title="Calco: dibuja en línea de puntos las áreas de la planta de abajo, para copiar su forma sin volver a medirla"
              >
                <Layers size={15} />
              </ToolButton>

              <div
                aria-hidden
                className="mx-1 h-4 w-px shrink-0 bg-neutral-300 dark:bg-neutral-700"
              />

              <ToolButton
                disabled={undoing || (!canUndo && undoEntries.length === 0)}
                onClick={() => void undoLast()}
                title={
                  canUndo
                    ? 'Deshacer el último trazo'
                    : undoEntries.length > 0
                      ? `Deshacer: ${undoEntries[undoEntries.length - 1].label}`
                      : 'Nada que deshacer'
                }
              >
                <Undo2 size={15} />
              </ToolButton>
              <ToolButton
                disabled={!canRedo}
                onClick={() => useMappingEditor.getState().redo()}
                title="Rehacer (Ctrl+Y)"
              >
                <Redo2 size={15} />
              </ToolButton>

              {selectedFloor !== null && floorsOfBuilding.length > 1 && (
                <>
                  <div
                    aria-hidden
                    className="mx-1 h-4 w-px shrink-0 bg-neutral-300 dark:bg-neutral-700"
                  />
                  <CopyFloorMenu
                    levels={floorsOfBuilding.filter((l) => l !== selectedFloor)}
                    onCopy={(target) => copyFloor.mutate(target)}
                  />
                </>
              )}
            </div>
          )}

          {/* Sección derecha: cobertura + Exportar */}
          <div className="flex items-center gap-2">
            {coverage && (
              <div
                className="hidden shrink-0 items-center gap-2 rounded-xl bg-neutral-50 px-3 py-1.5 lg:flex dark:bg-neutral-800/60"
                title={`${formatArea(coverage.mapped)} mapeados de ${formatArea(coverage.total)} del perímetro. Es una suma, así que los solapes cuentan doble.`}
              >
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-700">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${coverage.percent}%` }}
                  />
                </div>
                <span className="text-[10px] font-black tabular-nums text-neutral-500 dark:text-neutral-400">
                  {coverage.percent}% mapeado
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleExport}
              className="ui-press flex shrink-0 items-center gap-1.5 rounded-xl bg-neutral-100 px-3.5 py-2 text-[11px] font-black uppercase tracking-wider text-neutral-600 transition-colors hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
              title="Descarga buildings.ts y areas.ts para versionarlos en git"
            >
              <Download size={13} aria-hidden /> Exportar
            </button>
          </div>
        </div>

        {/* ── Tres paneles ── */}
        <div className="flex min-h-0 flex-1">
          {mode === 'pins' ? (
            <PinFloorPanel
              mapping={mapping}
              pins={pins}
              onSaved={() => void pinsQuery.refetch()}
              onDraftFromPin={handleDraftFromPin}
            />
          ) : (
            <>
              <aside className="w-56 shrink-0 border-r border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                {mappingQuery.isLoading ? (
                  <div className="flex h-full items-center justify-center">
                    <Spinner />
                  </div>
                ) : (
                  <MappingTree
                    buildings={mapping.buildings}
                    floors={mapping.floors}
                    areaCounts={areaCounts}
                    outdoorCount={areaCounts.get(floorKey(null, null)) ?? 0}
                    coreCount={coreCount}
                    facultyName={faculty?.name ?? 'Facultad'}
                    hasPerimeter={perimeter !== null}
                    onAddBuilding={startNewBuilding}
                    onAddCore={(kind) => {
                      setBuildingMode(null)
                      useMappingEditor.getState().startCore(kind)
                    }}
                    onAddFloor={(buildingId, level) => floorMutation.mutate({ buildingId, level })}
                    onRemoveFloor={(buildingId, level) =>
                      setConfirmDelete({
                        kind: 'floor',
                        buildingId,
                        level,
                        areas: areaCounts.get(floorKey(buildingId, level)) ?? 0,
                      })
                    }
                  />
                )}
              </aside>

              <main className="relative min-w-0 flex-1">
                {mappingQuery.isError ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                    <p className="text-sm font-bold text-[#D41F2D]">No se pudo cargar el mapeo.</p>
                    <button
                      onClick={() => void mappingQuery.refetch()}
                      className="rounded-lg bg-neutral-100 px-3 py-1.5 text-xs font-bold dark:bg-neutral-800"
                    >
                      Reintentar
                    </button>
                  </div>
                ) : (
                  <MappingCanvas
                    mapping={mapping}
                    doors={doors}
                    onDoorClick={(point) => toggleDoor.mutate(point)}
                    onDoorMove={(door, position) => moveDoor.mutate({ door, position })}
                    onConnectClick={(buildingId) => connectCore.mutate(buildingId)}
                    pins={pins}
                    onDraftReady={() => {}}
                    onRoomPlaced={({ lng, lat }) => placeRoom.mutate({ lng, lat })}
                  />
                )}
                {drawTarget && (
                  <div
                    role="status"
                    className="pointer-events-none absolute left-4 top-3 z-10 max-w-[60%] truncate rounded-xl border border-neutral-200 bg-white/95 px-3 py-1.5 text-[11px] font-bold text-neutral-600 shadow-lg backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95 dark:text-neutral-300"
                  >
                    {drawTarget}
                  </div>
                )}
              </main>

              {tool === 'nav' ? (
                <aside className="flex w-72 shrink-0 flex-col border-l border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                  <NavEditorPanel mapping={mapping} pins={pins} />
                </aside>
              ) : (
                <aside className="flex w-72 shrink-0 flex-col border-l border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                  <div className="min-h-0 flex-1">
                  <MappingProperties
                    areas={mapping.areas}
                    selectedArea={selectedArea}
                    selectedBuilding={selectedBuilding}
                    selectedBuildingLevels={mapping.floors
                      .filter((f) => f.building_id === selectedBuildingId)
                      .map((f) => f.level)
                      .sort((a, b) => a - b)}
                    activePolygon={activePolygon}
                    drawingBuilding={drawingBuilding}
                    floorChoice={floorChoice}
                    onMoveDraftToFloor={(buildingId, level) =>
                      // `setState` directo y no `selectFloor`: aquel descarta el
                      // borrador, que es justo lo que se quiere conservar.
                      useMappingEditor.setState({
                        selectedBuildingId: buildingId,
                        selectedFloor: level,
                      })
                    }
                    onSaveArea={(values) => saveArea.mutate(values)}
                    onSaveBuilding={(values) => saveBuilding.mutate(values)}
                    onSaveFaculty={(values) => saveFaculty.mutate(values)}
                    buildingsCount={mapping.buildings.length}
                    onQuickFacultyFloors={(above, below) =>
                      quickFacultyFloors.mutate({ above, below })
                    }
                    onDeleteFaculty={
                      canDeleteFaculty && faculty
                        ? () =>
                            setConfirmDelete({
                              kind: 'faculty',
                              id: faculty.id,
                              name: faculty.name,
                            })
                        : undefined
                    }
                    onDeleteArea={(id) =>
                      setConfirmDelete({
                        kind: 'area',
                        id,
                        name: mapping.areas.find((a) => a.id === id)?.name ?? 'esta área',
                      })
                    }
                    onDeleteBuilding={(id) =>
                      setConfirmDelete({
                        kind: 'building',
                        id,
                        name: mapping.buildings.find((b) => b.id === id)?.name ?? 'este edificio',
                      })
                    }
                    onSplit={(parts) => splitArea.mutate(parts)}
                    onEditShape={editShape}
                    onConvertToBuilding={startNewBuilding}
                    onConvertToArea={() => setBuildingMode(null)}
                    onCancel={() => {
                      const editor = useMappingEditor.getState()
                      editor.resetHistory()
                      if (editor.facultyEdit) editor.setFacultyEdit(null)
                      editor.selectArea(null)
                      setDrawingBuilding(false)
                    }}
                    saving={
                      saveArea.isPending ||
                      saveBuilding.isPending ||
                      splitArea.isPending ||
                      saveFaculty.isPending ||
                      quickFacultyFloors.isPending
                    }
                  />
                  </div>

                  {/* El importador va aquí y no en el modo "pines" porque necesita
                  el mapa delante: la coordenada es lo único que la fuente no
                  trae, y se pone clicando. */}
                  <div className="max-h-[45%] shrink-0 overflow-y-auto border-t border-neutral-200 p-4 dark:border-neutral-800">
                    <RoomImportPanel mapping={mapping} pins={pins} building={selectedBuilding} />
                  </div>
                </aside>
              )}
            </>
          )}
        </div>

        <ConfirmDialog
          open={confirmDelete !== null}
          onOpenChange={(open) => !open && setConfirmDelete(null)}
          title={
            confirmDelete?.kind === 'building'
              ? 'Eliminar edificio'
              : confirmDelete?.kind === 'floor'
                ? 'Eliminar planta'
                : confirmDelete?.kind === 'faculty'
                  ? 'Eliminar facultad'
                  : 'Eliminar área'
          }
          // El borrado en cascada se dice ANTES, con el número exacto: enterarse
          // después de que se fueron doce áreas no tiene arreglo.
          description={
            confirmDelete?.kind === 'faculty'
              ? `Se eliminará "${confirmDelete.name}". Está vacía: no tiene edificios, áreas ni pines.`
              : confirmDelete?.kind === 'building'
                ? `Se eliminarán "${confirmDelete.name}", todas sus plantas y todas las áreas que haya dentro.`
                : confirmDelete?.kind === 'floor'
                  ? `Se eliminará ${floorName(confirmDelete.level, null)}${
                      confirmDelete.areas > 0
                        ? ` y las ${confirmDelete.areas} áreas que tiene dentro`
                        : ''
                    }.`
                  : `Se eliminará "${confirmDelete?.name}".`
          }
          confirmText="Eliminar"
          onConfirm={() => confirmDelete && removeMutation.mutate(confirmDelete)}
        />
      </div>
    </>
  )
}

/**
 * id de una facultad a partir de su nombre.
 *
 * Se le quita el "facultad de" delantero porque el id se lee en la URL y en las
 * claves de mapeo: `ingenieria` y no `facultad-de-ingenieria-y-ciencias`. Es
 * exactamente la forma de los 17 ids que ya existen.
 */
function facultySlug(name: string): string {
  const base = foldText(name)
    .replace(/^(facultad|instituto|escuela)\s+(de|del)?\s*/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
  return base || `facultad-${Date.now().toString(36)}`
}

/** id estable y legible a partir del código o el nombre. */
/** Lo necesario para volver a crear un edificio idéntico (mismo id). */
function buildingInput(b: Building): BuildingInput {
  return {
    id: b.id,
    faculty_id: b.faculty_id,
    name: b.name,
    short_name: b.short_name,
    aliases: b.aliases,
    footprint: b.footprint,
    default_floor: b.default_floor,
    height_m: b.height_m,
    color: b.color,
    sort_order: b.sort_order,
  }
}

/** Lo necesario para volver a crear un área (con id nuevo). */
function areaInput(a: Area): AreaInput {
  return {
    faculty_id: a.faculty_id,
    building_id: a.building_id,
    floor: a.floor,
    kind: a.kind,
    custom_kind: a.custom_kind,
    name: a.name,
    polygon: a.polygon,
    color: a.color,
    sort_order: a.sort_order,
    ...(a.height_m ? { height_m: a.height_m } : {}),
  }
}

/**
 * La altura solo viaja con ascensores y escaleras: así las demás áreas se
 * siguen guardando en una base sin la migración 20261211000000.
 */
function coreHeight(values: AreaFormValues): { height_m?: number } {
  if (!isCoreKind(values.kind)) return {}
  const typed = Number(values.heightM)
  return { height_m: typed > 0 ? Math.min(typed, 500) : DEFAULT_CORE_HEIGHT_M }
}

/** 23505 en Postgres; el almacén demo lanza su propio código. */
function isDuplicateKey(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null
  return e?.code === '23505' || e?.message === 'BUILDING_ID_TAKEN'
}

function ToolButton({
  active,
  disabled,
  onClick,
  title,
  children,
}: {
  // Sin `active` es una acción (deshacer, rehacer), no un interruptor:
  // así no anuncia un aria-pressed que no le corresponde.
  active?: boolean
  disabled?: boolean
  onClick: () => void
  title: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      className={`group relative ui-press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
        active
          ? 'bg-[#D41F2D] text-white'
          : 'text-neutral-500 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800'
      }`}
    >
      {children}
      {/* Propia y no `title`: la del navegador tarda y casi nadie la ve. */}
      <span
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 hidden w-max max-w-56 -translate-x-1/2 rounded-lg bg-neutral-900 px-2 py-1 text-[11px] font-bold leading-snug text-white shadow-lg group-hover:block dark:bg-white dark:text-neutral-900"
      >
        {title}
      </span>
    </button>
  )
}

function ModeButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`ui-press shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-[11px] font-black uppercase tracking-wider transition-colors ${
        active
          ? 'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white'
          : 'text-neutral-500 hover:text-neutral-700 dark:text-neutral-400'
      }`}
    >
      {children}
    </button>
  )
}

function CopyFloorMenu({ levels, onCopy }: { levels: number[]; onCopy: (level: number) => void }) {
  const [open, setOpen] = useState(false)
  if (levels.length === 0) return null

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        title="Copiar todas las áreas de esta planta a otra"
        aria-haspopup="menu"
        aria-expanded={open}
        className="ui-press flex h-8 items-center gap-1.5 rounded-lg px-2 text-[11px] font-bold text-neutral-500 transition-colors hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800"
      >
        <Copy size={14} aria-hidden /> Copiar planta
      </button>
      {open && (
        <>
          <div aria-hidden className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="animate-scale-in absolute left-0 top-full z-50 mt-1 flex w-40 flex-col gap-0.5 rounded-xl border border-neutral-200 bg-white p-1 shadow-xl dark:border-neutral-700 dark:bg-neutral-800"
          >
            <p className="px-2 py-1 text-[9px] font-black uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Copiar a
            </p>
            {levels.map((level) => (
              <button
                key={level}
                type="button"
                role="menuitem"
                onClick={() => {
                  onCopy(level)
                  setOpen(false)
                }}
                className="rounded-lg px-2 py-1.5 text-left text-xs font-medium text-neutral-600 transition-colors hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-700"
              >
                {floorName(level, null)}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
