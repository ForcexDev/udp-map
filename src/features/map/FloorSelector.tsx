import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp, FoldVertical, UnfoldVertical } from 'lucide-react'
import { useUIStore } from '@/shared/stores/uiStore'
import { useFaculties } from '@/shared/data/facultyStore'
import { localizedName } from '@/shared/utils/localized'
import { facultyShortName } from '@/shared/utils/facultyShortName'
import { floorName, floorShortName } from '@/features/mapping/areaStyles'
import {
  facultyLevels,
  floorsOf,
  interiorBuildingIds,
  useMapping,
  type FacultyLevel,
} from '@/features/mapping/useMapping'

// ─────────────────────────────────────────────────────────────────────────────
// Selector vertical de plantas a la derecha.
//
// Por defecto lista la unión de las plantas de toda la facultad (la planta es
// contexto de facultad). Si hay un edificio enfocado en 3D (`focusedBuildingId`),
// se acota a los niveles de ese edificio para no ofrecer pisos que no tiene.
//
// Es una ventanilla de una cara entre flechas —no una lista larga— para que en
// móvil conviva con el botón de ubicación/brújula (arriba) y el selector
// 2D/3D (abajo) sin comerse el mapa.
// ─────────────────────────────────────────────────────────────────────────────

export function FloorSelector() {
  const { t, i18n } = useTranslation()
  const { mapping } = useMapping()
  const faculties = useFaculties()
  const activeFacultyId = useUIStore((s) => s.activeFacultyId)
  const focusedBuildingId = useUIStore((s) => s.focusedBuildingId)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const setActiveFloor = useUIStore((s) => s.setActiveFloor)
  const explodedFloors = useUIStore((s) => s.explodedFloors)
  const setExplodedFloors = useUIStore((s) => s.setExplodedFloors)

  const [dir, setDir] = useState<'up' | 'down'>('up')
  const lastWheel = useRef(0)

  const focusedBuilding = useMemo(
    () =>
      focusedBuildingId
        ? (mapping.buildings.find(
            (b) => b.id === focusedBuildingId && b.faculty_id === activeFacultyId,
          ) ?? null)
        : null,
    [focusedBuildingId, mapping.buildings, activeFacultyId],
  )

  const levels = useMemo<FacultyLevel[]>(() => {
    if (!activeFacultyId) return []
    if (focusedBuilding) {
      return floorsOf(mapping.floors, focusedBuilding.id).map((f) => ({
        level: f.level,
        label: f.label,
        buildings: 1,
      }))
    }
    return facultyLevels(mapping, activeFacultyId)
  }, [activeFacultyId, focusedBuilding, mapping])

  const canExplode = useMemo(
    () =>
      activeFacultyId !== null &&
      levels.length >= 2 &&
      interiorBuildingIds(mapping, activeFacultyId).length > 0,
    [activeFacultyId, levels.length, mapping],
  )

  if (!activeFacultyId || levels.length < 2) return null

  const faculty = faculties.find((f) => f.id === activeFacultyId)
  // `levels` viene de mayor a menor, así que subir es restar índice.
  const index = activeFloor === null ? -1 : levels.findIndex((l) => l.level === activeFloor)
  const current = index === -1 ? null : levels[index]
  // Desde "Todo" las flechas aterrizan en la planta de acceso (piso 1 o la más alta).
  const entry = levels.find((l) => l.level === 1) ?? levels[0]

  const step = (delta: -1 | 1) => {
    setDir(delta === -1 ? 'up' : 'down')
    if (index === -1) {
      setActiveFloor(entry.level)
      return
    }
    const next = levels[index + delta]
    if (next) setActiveFloor(next.level)
  }

  const onWheel = (e: React.WheelEvent) => {
    const now = Date.now()
    if (now - lastWheel.current < 220) return
    lastWheel.current = now
    step(e.deltaY < 0 ? -1 : 1)
  }

  const heading = focusedBuilding
    ? focusedBuilding.short_name || focusedBuilding.name
    : faculty
      ? facultyShortName(localizedName(faculty, i18n.language))
      : t('indoor.floorsTitle', 'Piso')

  const ARROW =
    'flex h-8 cursor-pointer items-center justify-center text-stone-500 transition-colors hover:bg-stone-100/70 disabled:cursor-default disabled:opacity-25 disabled:hover:bg-transparent dark:text-stone-400 dark:hover:bg-white/[0.06]'

  return (
    <div className="pointer-events-auto absolute right-3 top-1/2 z-20 -translate-y-1/2 sm:right-5">
      <div
        onWheel={onWheel}
        className="glass-hud premium-shadow animate-fade-in flex w-11 flex-col items-stretch overflow-hidden rounded-2xl border border-warm"
      >
        <p
          title={focusedBuilding ? focusedBuilding.name : localizedName(faculty, i18n.language)}
          className={`truncate border-b border-warm px-1 py-1 text-center text-[9px] font-bold uppercase tracking-tight ${
            focusedBuilding
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-stone-500 dark:text-stone-400'
          }`}
        >
          {heading}
        </p>

        <button
          type="button"
          onClick={() => step(-1)}
          disabled={index === 0}
          aria-label={t('indoor.floorUp', 'Subir un piso')}
          title={t('indoor.floorUp', 'Subir un piso')}
          className={ARROW}
        >
          <ChevronUp size={15} strokeWidth={2.6} aria-hidden />
        </button>

        {/* `key` fuerza el remontado para disparar el deslizamiento vertical. */}
        <div
          aria-live="polite"
          title={
            current
              ? floorName(current.level, current.label)
              : t('indoor.allFloorsHint', 'Ver todas las plantas')
          }
          className={`flex h-9 items-center justify-center overflow-hidden transition-colors ${
            current
              ? focusedBuilding
                ? 'bg-blue-600 text-white'
                : 'bg-[#D41F2D] text-white'
              : 'text-stone-400 dark:text-stone-500'
          }`}
        >
          <span
            key={activeFloor ?? 'all'}
            className={`block truncate px-1 text-[15px] font-extrabold leading-none tabular-nums ${
              dir === 'up' ? 'floor-roll-up' : 'floor-roll-down'
            }`}
          >
            {current
              ? current.label
                ? current.label.slice(0, 3)
                : floorShortName(current.level)
              : '—'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => step(1)}
          disabled={index === levels.length - 1}
          aria-label={t('indoor.floorDown', 'Bajar un piso')}
          title={t('indoor.floorDown', 'Bajar un piso')}
          className={ARROW}
        >
          <ChevronDown size={15} strokeWidth={2.6} aria-hidden />
        </button>

        <button
          type="button"
          onClick={() => {
            setDir('down')
            setActiveFloor(null)
          }}
          aria-pressed={activeFloor === null}
          title={t('indoor.allFloorsHint', 'Ver todas las plantas')}
          className={`ui-press min-h-8 cursor-pointer border-t border-warm px-1 py-1 text-[8.5px] font-bold uppercase tracking-tight transition-colors ${
            activeFloor === null
              ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950'
              : 'text-stone-500 hover:bg-stone-100/70 dark:text-stone-400 dark:hover:bg-white/[0.06]'
          }`}
        >
          {t('indoor.allFloors', 'Todo')}
        </button>

        {canExplode && (
          <button
            type="button"
            onClick={() => {
              const next = !explodedFloors
              if (next) useUIStore.getState().setViewMode('3d')
              setExplodedFloors(next)
            }}
            aria-pressed={explodedFloors}
            aria-label={
              explodedFloors
                ? t('indoor.joinFloors', 'Juntar pisos')
                : t('indoor.separateFloors', 'Separar pisos')
            }
            title={
              explodedFloors
                ? t('indoor.joinFloors', 'Juntar pisos')
                : t('indoor.separateFloors', 'Separar pisos')
            }
            className={`ui-press flex h-8 cursor-pointer items-center justify-center border-t border-warm transition-colors ${
              explodedFloors
                ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950'
                : 'text-stone-500 hover:bg-stone-100/70 dark:text-stone-400 dark:hover:bg-white/[0.06]'
            }`}
          >
            {explodedFloors ? (
              <FoldVertical size={14} aria-hidden />
            ) : (
              <UnfoldVertical size={14} aria-hidden />
            )}
          </button>
        )}
      </div>
    </div>
  )
}
