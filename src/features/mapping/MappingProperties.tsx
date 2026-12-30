import { cloneElement, isValidElement, useEffect, useId, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Info,
  Move,
  Ruler,
  Scissors,
  Trash2,
  X,
} from 'lucide-react'
import type { Polygon } from 'geojson'
import type { Area, AreaKind, Building } from '@/shared/types/database'
import { CAMPUSES } from '@/shared/data/campusData'
import { facultyPerimeter, useFaculties } from '@/shared/data/facultyStore'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { formatArea, polygonAreaM2, polygonCentroid } from '@/shared/utils/geometry'
import { draftVertices, useMappingEditor } from './editorStore'
import { elevatorValue, parseElevator, parseStair, stairValue } from './stairShapes'
import { useUIStore } from '@/shared/stores/uiStore'
import {
  DEFAULT_FLOOR_HEIGHT_M,
  MAX_FLOORS_ABOVE,
  MAX_FLOORS_BELOW,
  countFloors,
} from './floorPlan'
import {
  BUILDING_COLOR,
  CORE_KINDS,
  DEFAULT_CORE_HEIGHT_M,
  INDOOR_KINDS,
  OUTDOOR_KINDS,
  UNDEFINED_ROOM,
  floorName,
  getAreaStyle,
  isCoreKind,
} from './areaStyles'
import {
  hasErrors,
  issuesFor,
  validateArea,
  validateBuilding,
  validateFaculty,
  type ValidationIssue,
} from './validation'

// ─────────────────────────────────────────────────────────────────────────────
// Panel derecho: el formulario de lo que esté seleccionado o dibujándose.
//
// Los mensajes de validación van SIEMPRE junto al campo, nunca como toast: son
// correcciones en curso, y un aviso que se desvanece a los tres segundos no
// sirve para corregir nada.
// ─────────────────────────────────────────────────────────────────────────────

/** Superficie del polígono en curso; un guion mientras no haya forma. */
function formatAreaSafe(polygon: Polygon | null): string {
  return polygon ? formatArea(polygonAreaM2(polygon)) : '—'
}

const LABEL = 'text-[10px] font-black uppercase tracking-wider text-neutral-400'
const INPUT =
  'w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-neutral-900 outline-none transition-colors focus:border-[#D41F2D] dark:border-neutral-700 dark:bg-neutral-800 dark:text-white'

export interface AreaFormValues {
  name: string
  kind: AreaKind
  /** Nombre del tipo cuando `kind` es 'other'. La lista cerrada se queda corta. */
  customKind: string
  color: string | null
  /** Altura del cubo; solo la usan ascensores y escaleras. */
  heightM: string
  /** Si el borrador nació de un pin pendiente, permite aprobarlo en el mismo paso. */
  approveSourcePin?: boolean
}

export interface BuildingFormValues {
  name: string
  short_name: string
  aliases: string
  height_m: string
  color: string
  /** Pisos sobre el suelo y subterráneos; se aplican al guardar. */
  floors_above: string
  floors_below: string
}

export interface FacultyFormValues {
  name: string
  name_en: string
  short_name: string
  campus_id: string
  image: string
}

interface MappingPropertiesProps {
  areas: Area[]
  selectedArea: Area | null
  selectedBuilding: Building | null
  /** Niveles que ya tiene el edificio seleccionado, para rellenar los contadores. */
  selectedBuildingLevels: number[]
  /** Polígono en curso, o el del elemento seleccionado si no se está dibujando. */
  activePolygon: Polygon | null
  /** true cuando lo que se dibuja es la huella de un edificio, no un área. */
  drawingBuilding: boolean
  /** El área en curso debería ir en un piso y todavía no lo tiene. */
  floorChoice: {
    buildingId: string
    name: string
    levels: number[]
    /** true si se dibujó con «Exterior» elegido; false si faltaba la planta. */
    outdoor: boolean
  } | null
  onMoveDraftToFloor: (buildingId: string, level: number) => void
  onSaveArea: (values: AreaFormValues) => void
  onSaveBuilding: (values: BuildingFormValues) => void
  onSaveFaculty: (values: FacultyFormValues) => void
  /** Cantidad de edificios ya trazados en la facultad activa. */
  buildingsCount?: number
  /** Crea un edificio base con el perímetro actual y sus plantas por defecto. */
  onQuickFacultyFloors?: (above: number, below: number) => void
  onDeleteArea: (areaId: string) => void
  onDeleteBuilding: (buildingId: string) => void
  /** undefined ⇔ la facultad no está vacía y no se puede borrar. */
  onDeleteFaculty?: () => void
  onSplit: (parts: number) => void
  /** Convierte la forma ya guardada en borrador editable. */
  onEditShape: () => void
  /** Pasa el trazo en curso a ser la huella de un edificio nuevo. */
  onConvertToBuilding: () => void
  /** Al revés: el trazo de un edificio nuevo pasa a ser un área. */
  onConvertToArea: () => void
  onCancel: () => void
  saving: boolean
}

export function MappingProperties({
  areas,
  selectedArea,
  selectedBuilding,
  selectedBuildingLevels,
  activePolygon,
  drawingBuilding,
  floorChoice,
  onMoveDraftToFloor,
  onSaveArea,
  onSaveBuilding,
  onSaveFaculty,
  buildingsCount = 0,
  onQuickFacultyFloors,
  onDeleteArea,
  onDeleteBuilding,
  onDeleteFaculty,
  onSplit,
  onEditShape,
  onConvertToBuilding,
  onConvertToArea,
  onCancel,
  saving,
}: MappingPropertiesProps) {
  const faculties = useFaculties()
  const facultyId = useMappingEditor((s) => s.facultyId)
  const facultyEdit = useMappingEditor((s) => s.facultyEdit)
  const selectedBuildingId = useMappingEditor((s) => s.selectedBuildingId)
  const selectedFloor = useMappingEditor((s) => s.selectedFloor)
  const draft = useMappingEditor((s) => s.draft)
  const setPreviewHeightM = useMappingEditor((s) => s.setPreviewHeightM)
  const newCoreKind = useMappingEditor((s) => s.newCoreKind)
  const draftFromPin = useMappingEditor((s) => s.draftFromPin)
  const [approveSourcePin, setApproveSourcePin] = useState(true)

  const outdoor = selectedBuildingId === null

  const [areaForm, setAreaForm] = useState<AreaFormValues>({
    name: '',
    kind: outdoor ? 'courtyard' : 'other',
    customKind: '',
    color: null,
    heightM: String(DEFAULT_CORE_HEIGHT_M),
  })
  const core = newCoreKind !== null || (selectedArea !== null && isCoreKind(selectedArea.kind))
  const kinds = core ? CORE_KINDS : outdoor ? OUTDOOR_KINDS : INDOOR_KINDS
  const [buildingForm, setBuildingForm] = useState<BuildingFormValues>({
    name: '',
    short_name: '',
    aliases: '',
    height_m: '',
    color: '',
    floors_above: '1',
    floors_below: '0',
  })
  const [splitCount, setSplitCount] = useState(2)
  const [facultyForm, setFacultyForm] = useState<FacultyFormValues>({
    name: '',
    name_en: '',
    short_name: '',
    campus_id: CAMPUSES[0].id,
    image: '',
  })
  const [quickAbove, setQuickAbove] = useState('3')
  const [quickBelow, setQuickBelow] = useState('0')

  // El formulario sigue a la selección: al elegir otra área hay que ver SUS
  // datos, no los de la anterior a medio editar.
  const hasDraft = draft !== null
  useEffect(() => {
    if (selectedArea) {
      setAreaForm({
        name: selectedArea.name,
        kind: selectedArea.kind,
        customKind: selectedArea.custom_kind ?? '',
        color: selectedArea.color,
        heightM: String(selectedArea.height_m ?? DEFAULT_CORE_HEIGHT_M),
      })
    } else if (hasDraft) {
      setApproveSourcePin(Boolean(draftFromPin?.isPending))
      setAreaForm((prev) => ({
        ...prev,
        name: draftFromPin?.name ?? (newCoreKind ? getAreaStyle(newCoreKind).label : ''),
        // Sin cubo en curso, no se arrastra el tipo del último que se dibujó.
        kind:
          draftFromPin?.kind ??
          newCoreKind ??
          (isCoreKind(prev.kind) ? 'other' : prev.kind),
        customKind:
          newCoreKind === 'elevator'
            ? elevatorValue(2, 0, null)
            : newCoreKind === 'stairs'
              ? 'u'
              : '',
        ...(draftFromPin?.suggestedHeightM
          ? { heightM: String(draftFromPin.suggestedHeightM) }
          : {}),
      }))
    }
  }, [selectedArea, hasDraft, newCoreKind, draftFromPin])

  // Los contadores se leen de las plantas reales, no se guardan aparte: el
  // número que se ve es siempre el que el edificio tiene.
  const levelsKey = selectedBuildingLevels.join(',')
  useEffect(() => {
    if (!selectedBuilding) {
      setBuildingForm((prev) => ({ ...prev, floors_above: '1', floors_below: '0' }))
      return
    }
    const counts = countFloors(levelsKey === '' ? [] : levelsKey.split(',').map(Number))
    setBuildingForm({
      name: selectedBuilding.name,
      short_name: selectedBuilding.short_name ?? '',
      aliases: selectedBuilding.aliases.join(', '),
      // Sin altura asignada se enseña un 0, no un vacío: 0 es la respuesta
      // ("no generes volumen"), y un campo en blanco parece un dato que falta.
      height_m: selectedBuilding.height_m === null ? '0' : String(selectedBuilding.height_m),
      color: selectedBuilding.color ?? '',
      floors_above: String(Math.max(1, counts.above)),
      floors_below: String(counts.below),
    })
    setPreviewHeightM(selectedBuilding.height_m)
  }, [selectedBuilding, levelsKey, setPreviewHeightM])

  const faculty = faculties.find((x) => x.id === facultyId)

  // La altura y el diseño de un núcleo se ven en el mapa antes de guardar.
  const setPreviewStairDesign = useMappingEditor((s) => s.setPreviewStairDesign)
  useEffect(() => {
    if (!core) return
    const metres = Number(areaForm.heightM)
    setPreviewHeightM(metres > 0 ? Math.min(metres, 500) : null)
    const fallback = areaForm.kind === 'elevator' ? elevatorValue(2, 0, null) : 'u'
    setPreviewStairDesign(areaForm.customKind || fallback)
  }, [
    core,
    areaForm.kind,
    areaForm.heightM,
    areaForm.customKind,
    draft,
    selectedArea,
    setPreviewHeightM,
    setPreviewStairDesign,
  ])

  // Si se elige el lado de la puerta desde el mapa, sincroniza el formulario sin bucle.
  useEffect(
    () =>
      useMappingEditor.subscribe((state, prev) => {
        if (state.previewStairDesign === prev.previewStairDesign) return
        const next = state.previewStairDesign
        if (!next?.startsWith('e:')) return
        setAreaForm((form) =>
          form.kind === 'elevator' && form.customKind !== next
            ? { ...form, customKind: next }
            : form,
        )
      }),
    [],
  )

  // El formulario de la facultad se rellena al entrar a editarla, y se vacía al
  // crear una nueva. Depende de `facultyEdit` y no solo de `faculty`: volver a
  // "editar" después de haber empezado una nueva tiene que traer los datos de
  // vuelta, y `faculty` no cambió en el camino.
  useEffect(() => {
    if (facultyEdit === 'edit' && faculty) {
      setFacultyForm({
        name: faculty.name,
        name_en: faculty.name_en,
        short_name: faculty.short_name ?? '',
        campus_id: faculty.campus_id,
        image: faculty.image ?? '',
      })
    } else if (facultyEdit === 'new') {
      setFacultyForm({ name: '', name_en: '', short_name: '', campus_id: CAMPUSES[0].id, image: '' })
    }
  }, [facultyEdit, faculty])

  const facultyIssues = useMemo<ValidationIssue[]>(() => {
    if (!facultyEdit) return []
    const others = faculties.flatMap((x) => {
      if (facultyEdit === 'edit' && x.id === facultyId) return []
      const polygon = facultyPerimeter(x.id)
      return polygon ? [{ id: x.id, name: x.name, polygon }] : []
    })
    return validateFaculty(facultyForm.name, activePolygon, {
      isNew: facultyEdit === 'new',
      others,
    })
  }, [facultyEdit, facultyForm.name, activePolygon, faculties, facultyId])

  const areaIssues = useMemo<ValidationIssue[]>(() => {
    if (drawingBuilding || (!draft && !selectedArea)) return []
    // Una pieza interior se puede guardar sin nombre: queda «Sin definir».
    const name = areaForm.name.trim() || (outdoor || core ? '' : UNDEFINED_ROOM)
    return validateArea(name, activePolygon, {
      // Un ascensor o escalera puede quedar fuera del edificio.
      container:
        outdoor || core ? facultyPerimeter(facultyId) : (selectedBuilding?.footprint ?? null),
      containerLabel: outdoor ? 'el perímetro de la facultad' : 'la huella del edificio',
      siblings: areas
        .filter((a) => a.building_id === selectedBuildingId && a.floor === selectedFloor)
        .map((a) => ({ id: a.id, name: a.name, polygon: a.polygon })),
      editingAreaId: selectedArea?.id ?? null,
    })
    // `faculties` no se lee aquí: es la señal de que `facultyPerimeter` —una
    // lectura de la caché de módulo— puede haber cambiado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    core,
    areaForm.name,
    activePolygon,
    areas,
    drawingBuilding,
    draft,
    faculties,
    facultyId,
    outdoor,
    selectedArea,
    selectedBuilding,
    selectedBuildingId,
    selectedFloor,
  ])

  const buildingIssues = useMemo<ValidationIssue[]>(() => {
    if (!drawingBuilding && !selectedBuilding) return []
    return validateBuilding(buildingForm.name, activePolygon, {
      perimeter: facultyPerimeter(facultyId),
    })
    // Ídem: `faculties` es la señal de cambio del perímetro cacheado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildingForm, activePolygon, drawingBuilding, faculties, facultyId, selectedBuilding])

  const vertices = draft
    ? draftVertices(draft).length
    : activePolygon
      ? activePolygon.coordinates[0].length - 1
      : 0
  const canSplit = Boolean(draft && vertices === 4 && !core)

  // ── Facultad ──
  if (facultyEdit) {
    // La chincheta sale del centro del perímetro, no de un par de campos: es un
    // dato que se puede deducir y que nadie acierta a mano mejor que el trazo.
    // Si no se retraza, la que ya tiene se queda como está.
    const centre = activePolygon ? polygonCentroid(activePolygon) : null

    return (
      <Panel
        title={facultyEdit === 'new' ? 'Facultad nueva' : 'Facultad'}
        polygon={activePolygon}
        vertices={vertices}
        subtitle="Perímetro y ficha"
        onEditShape={onEditShape}
      >
        <Field label="Nombre" issues={issuesFor(facultyIssues, 'name')}>
          <input
            className={INPUT}
            value={facultyForm.name}
            onChange={(e) => setFacultyForm({ ...facultyForm, name: e.target.value })}
            placeholder="Facultad de Ingeniería y Ciencias"
            autoFocus={facultyEdit === 'new'}
          />
        </Field>

        <Field label="Nombre en inglés" hint="Se enseña con la app en inglés">
          <input
            className={INPUT}
            value={facultyForm.name_en}
            onChange={(e) => setFacultyForm({ ...facultyForm, name_en: e.target.value })}
            placeholder="Faculty of Engineering and Sciences"
          />
        </Field>

        <Field
          label="Sigla / Abreviación"
          hint="Selector de pisos y lotes compactos en el mapa (ej. FIC, AUD, CDC). Vacío = automática"
        >
          <input
            className={`${INPUT} uppercase`}
            maxLength={12}
            value={facultyForm.short_name}
            onChange={(e) =>
              setFacultyForm({
                ...facultyForm,
                short_name: e.target.value.toLocaleUpperCase('es').slice(0, 12),
              })
            }
            placeholder="FIC"
          />
        </Field>

        <Field label="Campus">
          <CustomSelect
            options={CAMPUSES.map((c) => ({ value: c.id, label: c.name }))}
            value={facultyForm.campus_id}
            onChange={(value) => setFacultyForm({ ...facultyForm, campus_id: value })}
            placeholder="Campus"
          />
        </Field>

        {/* La galería de verdad es `place_photos` y se gestiona desde la ficha.
            Esto es solo el respaldo que se enseña mientras no haya ninguna. */}
        <Field label="Imagen de respaldo" hint="URL. Opcional: la galería manda si existe">
          <input
            className={INPUT}
            value={facultyForm.image}
            onChange={(e) => setFacultyForm({ ...facultyForm, image: e.target.value })}
            placeholder="/places/fic-fachada.jpg"
          />
        </Field>

        <div className="rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-neutral-800/60">
          <p className={LABEL}>Chincheta</p>
          <p className="mt-1 font-mono text-[11px] font-bold text-neutral-700 dark:text-neutral-200">
            {centre
              ? `${centre[1].toFixed(6)}, ${centre[0].toFixed(6)}`
              : faculty
                ? `${faculty.lat.toFixed(6)}, ${faculty.lng.toFixed(6)}`
                : '—'}
          </p>
          <p className="mt-1 text-[10px] leading-tight text-neutral-400">
            {centre
              ? 'Sale del centro del perímetro trazado.'
              : 'Se mantiene la actual. Retraza el perímetro para moverla.'}
          </p>
        </div>

        <Issues issues={issuesFor(facultyIssues, 'shape')} />

        {facultyEdit === 'edit' && !draft && (
          <p className="text-[10px] leading-snug text-neutral-400">
            Para redibujar el perímetro, elige la herramienta de polígono (P) y traza el contorno
            nuevo. Reemplaza al actual al guardar.
          </p>
        )}

        {/* Pisos por defecto para facultades ya delimitadas pero aún sin dividir en edificios */}
        {facultyEdit === 'edit' &&
          !draft &&
          activePolygon &&
          buildingsCount === 0 &&
          onQuickFacultyFloors && (
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/80 p-2.5 dark:border-neutral-700 dark:bg-neutral-800/60">
              <p className="text-[10px] font-black uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                Pisos rápidos (sin dividir en edificios)
              </p>
              <p className="mt-1 text-[10px] leading-snug text-neutral-500 dark:text-neutral-400">
                Usa el perímetro actual como edificio base para activar el selector de plantas y
                salas en 2D mientras la mapeas en detalle más adelante.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Field label="Pisos">
                  <input
                    className={INPUT}
                    type="number"
                    min="1"
                    max={MAX_FLOORS_ABOVE}
                    value={quickAbove}
                    onChange={(e) => setQuickAbove(e.target.value)}
                  />
                </Field>
                <Field label="Subterráneos">
                  <input
                    className={INPUT}
                    type="number"
                    min="0"
                    max={MAX_FLOORS_BELOW}
                    value={quickBelow}
                    onChange={(e) => setQuickBelow(e.target.value)}
                  />
                </Field>
              </div>
              <button
                type="button"
                disabled={
                  saving ||
                  !(Number(quickAbove) >= 1 && Number(quickAbove) <= MAX_FLOORS_ABOVE) ||
                  !(Number(quickBelow) >= 0 && Number(quickBelow) <= MAX_FLOORS_BELOW)
                }
                onClick={() =>
                  onQuickFacultyFloors(
                    Math.trunc(Number(quickAbove)),
                    Math.trunc(Number(quickBelow)),
                  )
                }
                className="ui-press mt-2 w-full rounded-lg bg-neutral-900 px-3 py-1.5 text-[11px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40 dark:bg-white dark:text-neutral-900"
              >
                Crear plantas rápidas
              </button>
            </div>
          )}

        <Actions
          onSave={() => onSaveFaculty(facultyForm)}
          onCancel={onCancel}
          disabled={hasErrors(facultyIssues) || saving}
          saving={saving}
          onDelete={onDeleteFaculty}
          deleteLabel="Eliminar facultad"
        />
      </Panel>
    )
  }

  // ── Edificio ──
  if (drawingBuilding || (selectedBuilding && selectedFloor === null && !draft)) {
    return (
      <Panel
        title={drawingBuilding && !selectedBuilding ? 'Edificio nuevo' : 'Edificio'}
        polygon={activePolygon}
        vertices={vertices}
        onEditShape={onEditShape}
      >
        {drawingBuilding && !selectedBuilding && draft && (
          <ConvertButton onClick={onConvertToArea}>Era un área, no un edificio</ConvertButton>
        )}

        <Field label="Nombre" issues={issuesFor(buildingIssues, 'name')}>
          <input
            className={INPUT}
            value={buildingForm.name}
            onChange={(e) => setBuildingForm({ ...buildingForm, name: e.target.value })}
            placeholder="Edificio Ejército 441"
          />
        </Field>

        {/* Sin campo de código: el código es de la SALA, no del edificio. Un
            mismo edificio hospeda salas con esquemas distintos (E441.1.S101 y
            SMV-03), hay edificios con una sola sala con código, y hay salas de
            estudio sin ninguno. Cada sala guarda el suyo, opcional, en su pin. */}
        <Field
          label="Nombre corto"
          hint={
            selectedBuilding && buildingsCount === 1
              ? 'Esta facultad tiene 1 edificio: el mapa usa el nombre y sigla de la facultad; al sumar un segundo edificio aparecen los bloques.'
              : 'Opcional, para el árbol y las etiquetas de bloques en el mapa'
          }
        >
          <input
            className={INPUT}
            value={buildingForm.short_name}
            onChange={(e) => setBuildingForm({ ...buildingForm, short_name: e.target.value })}
            placeholder="E441"
          />
        </Field>

        <Field label="Alias" hint="Cómo lo llama la gente, separado por comas">
          <input
            className={INPUT}
            value={buildingForm.aliases}
            onChange={(e) => setBuildingForm({ ...buildingForm, aliases: e.target.value })}
            placeholder="edificio del KAEA, astronomía"
          />
        </Field>

        <div className="grid grid-cols-2 gap-2">
          {/* En 0 el edificio NO se genera, y es lo que se quiere casi siempre:
              el campus ya está en OpenStreetMap con sus alturas y el mapa lo
              levanta solo. Poner metros aquí dibuja un volumen propio encima,
              así que solo se rellena para los edificios que le falten a OSM. */}
          <Field label="Altura 3D (m)" hint="0 = usa el edificio de OpenStreetMap">
            <input
              className={INPUT}
              type="number"
              min="0"
              value={buildingForm.height_m}
              onChange={(e) => {
                setBuildingForm({ ...buildingForm, height_m: e.target.value })
                // El volumen del lienzo sigue al campo mientras se escribe: es
                // la única forma de acertarle a la altura de un edificio sin
                // guardar, mirar el mapa, volver y corregir.
                const metres = Number(e.target.value)
                setPreviewHeightM(Number.isFinite(metres) && metres > 0 ? metres : null)
              }}
              placeholder="0"
            />
          </Field>
          <Field label="Color" hint="Vacío = rojo UDP">
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Color"
                className="h-7 w-10 cursor-pointer rounded border border-neutral-200 bg-transparent dark:border-neutral-700"
                value={buildingForm.color || BUILDING_COLOR}
                onChange={(e) => setBuildingForm({ ...buildingForm, color: e.target.value })}
              />
              {buildingForm.color && (
                <button
                  onClick={() => setBuildingForm({ ...buildingForm, color: '' })}
                  className="text-[10px] font-bold text-neutral-400 hover:text-[#D41F2D]"
                >
                  Quitar
                </button>
              )}
            </div>
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Field label="Pisos" hint="Sobre el suelo, desde el 1">
            <input
              className={INPUT}
              type="number"
              min="1"
              max={MAX_FLOORS_ABOVE}
              value={buildingForm.floors_above}
              onChange={(e) => setBuildingForm({ ...buildingForm, floors_above: e.target.value })}
            />
          </Field>
          <Field label="Subterráneos" hint="0 si no tiene">
            <input
              className={INPUT}
              type="number"
              min="0"
              max={MAX_FLOORS_BELOW}
              value={buildingForm.floors_below}
              onChange={(e) => setBuildingForm({ ...buildingForm, floors_below: e.target.value })}
            />
          </Field>
        </div>
        <p className="-mt-1 text-[10px] leading-snug text-neutral-400">
          Al guardar se crean o quitan las plantas. Una planta con salas no se quita desde aquí:
          bórrala en el árbol, que avisa de lo que se pierde.
        </p>

        <Issues issues={issuesFor(buildingIssues, 'shape')} />

        <Actions
          onSave={() => onSaveBuilding(buildingForm)}
          onCancel={onCancel}
          disabled={hasErrors(buildingIssues) || saving}
          saving={saving}
          onDelete={selectedBuilding ? () => onDeleteBuilding(selectedBuilding.id) : undefined}
          deleteLabel="Eliminar edificio y todas sus plantas"
        />
      </Panel>
    )
  }

  // ── Nada seleccionado y nada dibujándose ──
  if (!draft && !selectedArea) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <Info size={20} className="text-neutral-300" />
        <p className="text-xs font-bold text-neutral-500">
          {selectedFloor === null && selectedBuildingId === null
            ? 'Trazando el exterior de la facultad'
            : selectedFloor === null
              ? 'Elige una planta en el árbol'
              : 'Nada seleccionado'}
        </p>
        <p className="max-w-[200px] text-[11px] leading-snug text-neutral-400">
          Elige una herramienta y dibuja en el mapa, o haz clic en un área para editarla.
        </p>
      </div>
    )
  }

  // ── Área ──
  return (
    <Panel
      title={selectedArea ? 'Área' : 'Área nueva'}
      polygon={activePolygon}
      vertices={vertices}
      onEditShape={onEditShape}
    >
      {/* Equivocarse de modo no cuesta el trazo: se cambia aquí y la forma
          dibujada se queda como está. */}
      {!selectedArea && draft && (
        <ConvertButton onClick={onConvertToBuilding}>Es un edificio, no un área</ConvertButton>
      )}

      {floorChoice && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 dark:border-amber-700/60 dark:bg-amber-950/40"
        >
          <p className="text-[11px] font-bold leading-snug text-amber-800 dark:text-amber-200">
            {floorChoice.outdoor
              ? `Está dentro de ${floorChoice.name}. ¿Es una sala? Elige su piso:`
              : `Elige en qué piso de ${floorChoice.name} va:`}
          </p>
          {floorChoice.levels.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {floorChoice.levels.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => {
                    // Un tipo de exterior no vale dentro: pasa a «Otro».
                    if (getAreaStyle(areaForm.kind).outdoor) {
                      setAreaForm((prev) => ({ ...prev, kind: 'other' }))
                    }
                    onMoveDraftToFloor(floorChoice.buildingId, level)
                  }}
                  className="ui-press rounded-full bg-white px-2 py-1 text-[10px] font-bold text-amber-800 shadow-sm hover:bg-amber-100 dark:bg-neutral-800 dark:text-amber-200"
                >
                  {floorName(level, null)}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-[10px] leading-snug text-amber-700 dark:text-amber-300">
              Ese edificio no tiene pisos. Ponle pisos en su ficha y vuelve a dibujar.
            </p>
          )}
          {floorChoice.outdoor && (
            <p className="mt-1.5 text-[10px] leading-snug text-amber-700/80 dark:text-amber-300/80">
              Si de verdad es exterior, guárdala tal cual.
            </p>
          )}
        </div>
      )}

      <Field label="Nombre" issues={issuesFor(areaIssues, 'name')}>
        <input
          className={INPUT}
          value={areaForm.name}
          onChange={(e) => setAreaForm({ ...areaForm, name: e.target.value })}
          placeholder={outdoor ? 'Patio central' : 'Vacío = sin definir'}
          autoFocus
        />
      </Field>

      <Field label="Tipo">
        <div className="flex flex-wrap gap-1">
          {kinds.map((kind) => (
            <button
              key={kind}
              onClick={() => setAreaForm({ ...areaForm, kind })}
              className={`rounded-full px-2 py-1 text-[10px] font-bold transition-colors ${
                areaForm.kind === kind
                  ? 'text-white'
                  : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
              }`}
              style={areaForm.kind === kind ? { background: getAreaStyle(kind).color } : undefined}
            >
              {getAreaStyle(kind).label}
            </button>
          ))}
        </div>
      </Field>

      {/* La lista de tipos siempre se queda corta en un edificio real: aparece
          una bodega, un auditorio, una sala de máquinas. "Otro" deja escribirlo
          en vez de dejar el área etiquetada como "algo". */}
      {areaForm.kind === 'other' && (
        <Field label="Nombre del tipo" hint="Bodega, auditorio, sala de máquinas…">
          <input
            className={INPUT}
            value={areaForm.customKind}
            onChange={(e) => setAreaForm({ ...areaForm, customKind: e.target.value })}
            placeholder="Escribe el tipo"
            maxLength={40}
          />
        </Field>
      )}

      {areaForm.kind === 'stairs' && (
        <Field label="Diseño">
          <div className="flex gap-1">
            {(
              [
                ['u', 'En U con descanso'],
                ['recta', 'Recta con descanso'],
              ] as const
            ).map(([design, label]) => {
              const stair = parseStair(areaForm.customKind)
              const active = stair.design === design
              return (
                <button
                  key={design}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setAreaForm({ ...areaForm, customKind: stairValue(design, stair.turn) })
                  }
                  className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                    active
                      ? 'bg-[#D41F2D] text-white'
                      : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              const { design, turn } = parseStair(areaForm.customKind)
              setAreaForm({ ...areaForm, customKind: stairValue(design, (turn + 1) % 4) })
            }}
            className="ui-press mt-1.5 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-[11px] font-bold text-neutral-600 hover:border-[#D41F2D] hover:text-[#D41F2D] dark:border-neutral-700 dark:text-neutral-300"
          >
            Dar vuelta
          </button>
        </Field>
      )}

      {areaForm.kind === 'elevator' &&
        (() => {
          const elev = parseElevator(areaForm.customKind)
          return (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Pisos" hint="Sobre el suelo, desde el 1">
                  <input
                    className={INPUT}
                    type="number"
                    min={1}
                    max={MAX_FLOORS_ABOVE}
                    value={elev.floorsAbove}
                    onChange={(e) => {
                      const above = Math.max(
                        1,
                        Math.min(MAX_FLOORS_ABOVE, Number(e.target.value) || 1),
                      )
                      setAreaForm({
                        ...areaForm,
                        customKind: elevatorValue(above, elev.floorsBelow, elev.doorSide),
                        heightM: String(Math.round(above * DEFAULT_FLOOR_HEIGHT_M * 10) / 10),
                      })
                    }}
                  />
                </Field>
                <Field label="Subterráneos" hint="0 si no tiene">
                  <input
                    className={INPUT}
                    type="number"
                    min={0}
                    max={MAX_FLOORS_BELOW}
                    value={elev.floorsBelow}
                    onChange={(e) => {
                      const below = Math.max(
                        0,
                        Math.min(MAX_FLOORS_BELOW, Number(e.target.value) || 0),
                      )
                      setAreaForm({
                        ...areaForm,
                        customKind: elevatorValue(elev.floorsAbove, below, elev.doorSide),
                      })
                    }}
                  />
                </Field>
              </div>

              <Field
                label="Puerta del ascensor"
                hint="También puedes hacer clic en un borde del cuadrado en el mapa"
              >
                {elev.doorSide === null && (
                  <p className="mb-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10px] font-bold leading-snug text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                    ¿Dónde está la puerta? Elige el lado hacia el edificio o pasillo.
                  </p>
                )}
                <div className="grid grid-cols-4 gap-1">
                  {([0, 1, 2, 3] as const).map((side) => {
                    const active = elev.doorSide === side
                    return (
                      <button
                        key={side}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setAreaForm({
                            ...areaForm,
                            customKind: elevatorValue(elev.floorsAbove, elev.floorsBelow, side),
                          })
                        }
                        className={`rounded-lg px-2 py-1.5 text-[10px] font-bold transition-colors ${
                          active
                            ? 'bg-amber-400 text-neutral-900'
                            : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300'
                        }`}
                      >
                        Lado {side + 1}
                      </button>
                    )
                  })}
                </div>
              </Field>
            </>
          )
        })()}

      {core && (
        <Field label="Altura (m)" hint="Hasta dónde sube el cubo">
          <input
            className={INPUT}
            type="number"
            min={1}
            max={500}
            value={areaForm.heightM}
            onChange={(e) => setAreaForm({ ...areaForm, heightM: e.target.value })}
          />
        </Field>
      )}

      <Field label="Color" hint="Vacío = el color del tipo">
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label="Color"
            className="h-7 w-10 cursor-pointer rounded border border-neutral-200 bg-transparent dark:border-neutral-700"
            value={areaForm.color ?? getAreaStyle(areaForm.kind).color}
            onChange={(e) => setAreaForm({ ...areaForm, color: e.target.value })}
          />
          {areaForm.color && (
            <button
              onClick={() => setAreaForm({ ...areaForm, color: null })}
              className="text-[10px] font-bold text-neutral-400 hover:text-[#D41F2D]"
            >
              Usar el del tipo
            </button>
          )}
        </div>
      </Field>

      {canSplit && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-2 dark:border-blue-900/50 dark:bg-blue-950/30">
          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-blue-700 dark:text-blue-300">
            <Scissors size={11} /> Dividir en franjas
          </div>
          <p className="mb-2 text-[10px] leading-snug text-blue-800/70 dark:text-blue-200/70">
            Parte este rectángulo por su eje mayor. Un pasillo de salas iguales se dibuja una vez.
          </p>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="2"
              max="30"
              aria-label="Número de franjas"
              value={splitCount}
              onChange={(e) =>
                setSplitCount(Math.max(2, Math.min(30, Number(e.target.value) || 2)))
              }
              // Aquí Enter divide, no guarda: es el botón que acompaña al campo.
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                e.stopPropagation()
                onSplit(splitCount)
              }}
              className={`${INPUT} w-16`}
            />
            <button
              onClick={() => onSplit(splitCount)}
              className="flex-1 rounded-lg bg-blue-600 px-2 py-1.5 text-[10px] font-black uppercase tracking-wider text-white transition-colors hover:bg-blue-700"
            >
              Dividir
            </button>
          </div>
        </div>
      )}

      <Issues issues={issuesFor(areaIssues, 'shape')} />

      {selectedArea && isCoreKind(selectedArea.kind) && (
        <button
          type="button"
          onClick={() => {
            useMappingEditor.getState().setConnectingCore(selectedArea.id)
            useUIStore.getState().showToast('Toca el edificio al que se conecta.')
          }}
          className="ui-press rounded-lg border border-[#D41F2D] px-3 py-2 text-[11px] font-black uppercase tracking-wider text-[#D41F2D] hover:bg-[#D41F2D]/10"
        >
          Conectar a edificio
        </button>
      )}

      {!selectedArea && draftFromPin && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-2 text-[10px] leading-snug text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/35 dark:text-blue-200">
          <p className="font-bold">Borrador sugerido desde el pin «{draftFromPin.name}».</p>
          <p className="mt-0.5 opacity-80">
            Ajusta esquinas o giro antes de guardar. El pin quedará visible encima del área.
          </p>
          {draftFromPin.isPending && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 font-bold">
              <input
                type="checkbox"
                checked={approveSourcePin}
                onChange={(e) => setApproveSourcePin(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#D41F2D]"
              />
              <span>Aprobar también el pin pendiente (hacerlo permanente)</span>
            </label>
          )}
        </div>
      )}

      <Actions
        onSave={() =>
          onSaveArea({
            ...areaForm,
            approveSourcePin: Boolean(draftFromPin?.isPending && approveSourcePin),
          })
        }
        onCancel={onCancel}
        disabled={hasErrors(areaIssues) || saving}
        saving={saving}
        onDelete={selectedArea ? () => onDeleteArea(selectedArea.id) : undefined}
        deleteLabel="Eliminar área"
      />
    </Panel>
  )
}

function ConvertButton({
  onClick,
  children,
}: {
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="ui-press flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 px-2 py-1.5 text-[11px] font-bold text-neutral-600 transition-colors hover:border-[#D41F2D] hover:text-[#D41F2D] dark:border-neutral-700 dark:text-neutral-300"
    >
      <ArrowLeftRight size={12} aria-hidden /> {children}
    </button>
  )
}

function Panel({
  title,
  polygon,
  vertices,
  subtitle,
  onEditShape,
  children,
}: {
  title: string
  polygon: Polygon | null
  vertices: number
  /** Reemplaza al contexto de planta, que no significa nada en la facultad. */
  subtitle?: string
  onEditShape: () => void
  children: React.ReactNode
}) {
  const selectedFloor = useMappingEditor((s) => s.selectedFloor)
  const selectedBuildingId = useMappingEditor((s) => s.selectedBuildingId)
  const draft = useMappingEditor((s) => s.draft)

  return (
    // Enter en un campo de texto guarda, como en cualquier formulario. No es un
    // <form> porque los campos viven en componentes sueltos; se delega en el
    // botón Guardar para respetar exactamente sus mismas condiciones (si está
    // deshabilitado por un error de validación, Enter tampoco guarda).
    <div
      className="flex h-full flex-col gap-3 overflow-y-auto p-3"
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
        const target = e.target as HTMLElement
        if (!(target instanceof HTMLInputElement) || target.type === 'color') return
        const save = e.currentTarget.querySelector<HTMLButtonElement>('button[data-save]')
        if (!save || save.disabled) return
        e.preventDefault()
        save.click()
      }}
    >
      <div>
        <h2 className="text-sm font-black tracking-tight text-neutral-900 dark:text-white">
          {title}
        </h2>
        <p className="text-[10px] font-medium text-neutral-400">
          {subtitle ??
            (selectedBuildingId === null
              ? 'Exterior'
              : selectedFloor === null
                ? 'Huella del edificio'
                : floorName(selectedFloor, null))}
        </p>
      </div>

      {/* Lectura en vivo: si una sala da 600 m² en vez de 60, se ve mientras se
          dibuja y no tres semanas después. */}
      <div className="flex items-center gap-3 rounded-lg bg-neutral-50 px-2.5 py-1.5 dark:bg-neutral-800/60">
        <Ruler size={12} className="text-neutral-400" />
        <span className="font-mono text-xs font-bold text-neutral-700 dark:text-neutral-200">
          {formatAreaSafe(polygon)}
        </span>
        <span className="ml-auto text-[10px] text-neutral-400">{vertices} vértices</span>
      </div>

      {/* Solo con la forma guardada y sin borrador: mientras dibujas los
          tiradores ya están, y ofrecerlo ahí sería ofrecer deshacer tu trazo. */}
      {polygon && !draft && (
        <button
          onClick={onEditShape}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-300 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-neutral-500 transition-colors hover:border-[#D41F2D] hover:text-[#D41F2D] dark:border-neutral-700"
        >
          <Move size={11} /> Editar forma
        </button>
      )}

      {children}
    </div>
  )
}

function Field({
  label,
  hint,
  issues = [],
  children,
}: {
  label: string
  hint?: string
  issues?: ValidationIssue[]
  children: React.ReactNode
}) {
  // La etiqueta solo se asocia por htmlFor a un control nativo: CustomSelect y
  // los grupos (color + Quitar) no reciben id, y los inputs de color llevan su
  // propio aria-label.
  const id = useId()
  const native =
    isValidElement<{ id?: string }>(children) &&
    (children.type === 'input' || children.type === 'textarea' || children.type === 'select')
      ? children
      : null
  return (
    <div className="flex flex-col gap-1">
      <label className={LABEL} htmlFor={native ? id : undefined}>
        {label}
      </label>
      {native ? cloneElement(native, { id }) : children}
      {hint && <p className="text-[10px] leading-tight text-neutral-400">{hint}</p>}
      <Issues issues={issues} />
    </div>
  )
}

function Issues({ issues }: { issues: ValidationIssue[] }) {
  if (issues.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      {issues.map((issue, i) => (
        <p
          key={i}
          className={`flex items-start gap-1 text-[10px] font-medium leading-tight ${
            issue.level === 'error' ? 'text-[#D41F2D]' : 'text-amber-600 dark:text-amber-400'
          }`}
        >
          <AlertTriangle size={11} className="mt-px shrink-0" />
          {issue.message}
        </p>
      ))}
    </div>
  )
}

function Actions({
  onSave,
  onCancel,
  onDelete,
  deleteLabel,
  disabled,
  saving,
}: {
  onSave: () => void
  onCancel: () => void
  onDelete?: () => void
  deleteLabel?: string
  disabled: boolean
  saving: boolean
}) {
  return (
    <div className="mt-auto flex flex-col gap-2 pt-2">
      <div className="flex gap-2">
        <button
          onClick={onCancel}
          className="flex items-center justify-center rounded-lg bg-neutral-100 px-3 py-2 text-neutral-500 transition-colors hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700"
          title="Cancelar"
        >
          <X size={14} />
        </button>
        <button
          data-save
          onClick={onSave}
          disabled={disabled}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#D41F2D] px-3 py-2 text-[11px] font-black uppercase tracking-wider text-white transition-all hover:bg-[#b01a25] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Check size={13} /> {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {onDelete && (
        <button
          onClick={onDelete}
          className="flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[10px] font-bold text-neutral-400 transition-colors hover:bg-red-50 hover:text-[#D41F2D] dark:hover:bg-red-950/40"
        >
          <Trash2 size={11} /> {deleteLabel}
        </button>
      )}
    </div>
  )
}
