import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import { useUIStore } from '@/shared/stores/uiStore'
import { useFaculties } from '@/shared/data/facultyStore'
import { localizedName } from '@/shared/utils/localized'
import { facultyShortName } from '@/shared/utils/facultyShortName'
import { BUILDING_COLOR, floorName } from '@/features/mapping/areaStyles'
import { compareHorizontalFloor } from '@/shared/utils/floorVisibility'
import { facultyLevels, floorsOf, useMapping, type FacultyLevel } from '@/features/mapping/useMapping'

// ─────────────────────────────────────────────────────────────────────────────
// Barra superior despejada para exploración 3D interior.
//
// Cuando la persona entra a una facultad en 3D, reemplaza la búsqueda, la
// campana y el menú por una sola franja limpia: contexto (`FIC` o edificio
// enfocado en azul) + selector rápido de plantas (`Todo`, `S1`, `1`, `2`…).
// ─────────────────────────────────────────────────────────────────────────────

interface IndoorTopBarProps {
  onExit: () => void
}

export function IndoorTopBar({ onExit }: IndoorTopBarProps) {
  const { t, i18n } = useTranslation()
  const { mapping } = useMapping()
  const faculties = useFaculties()
  const activeFacultyId = useUIStore((s) => s.activeFacultyId)
  const focusedBuildingId = useUIStore((s) => s.focusedBuildingId)
  const setFocusedBuilding = useUIStore((s) => s.setFocusedBuilding)
  const activeFloor = useUIStore((s) => s.activeFloor)
  const setActiveFloor = useUIStore((s) => s.setActiveFloor)

  const trackRef = useRef<HTMLDivElement | null>(null)
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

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
    const raw = focusedBuilding
      ? floorsOf(mapping.floors, focusedBuilding.id).map((f) => ({
          level: f.level,
          label: f.label,
          buildings: 1,
        }))
      : facultyLevels(mapping, activeFacultyId)
    // Pisos positivos primero (1, 2, 3…) y luego subterráneos bajando (S1, S2…).
    return [...raw].sort((a, b) => compareHorizontalFloor(a.level, b.level))
  }, [activeFacultyId, focusedBuilding, mapping])

  useEffect(() => {
    const key = activeFloor === null ? 'all' : String(activeFloor)
    const btn = btnRefs.current.get(key)
    const track = trackRef.current
    if (!btn || !track) return
    const targetLeft = btn.offsetLeft - track.clientWidth / 2 + btn.clientWidth / 2
    track.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' })
  }, [activeFloor, focusedBuildingId, activeFacultyId])

  if (!activeFacultyId) return null

  const faculty = faculties.find((f) => f.id === activeFacultyId)
  const title = focusedBuilding
    ? focusedBuilding.short_name || focusedBuilding.name
    : faculty
      ? facultyShortName(localizedName(faculty, i18n.language), faculty.short_name)
      : t('indoor.floorsTitle', 'Piso')

  const handleBack = () => {
    if (focusedBuilding) {
      setFocusedBuilding(null)
      const ui = useUIStore.getState()
      if (ui.selectedFacultyId === activeFacultyId) ui.setPlaceFocus(null)
      return
    }
    onExit()
  }

  const accentColor = focusedBuilding ? (focusedBuilding.color ?? BUILDING_COLOR) : '#D41F2D'

  return (
    <div className="glass-hud premium-shadow animate-fade-in pointer-events-auto flex h-11 w-full items-center gap-1.5 rounded-2xl border border-warm px-1.5 sm:max-w-lg">
      <button
        type="button"
        onClick={handleBack}
        aria-label={
          focusedBuilding
            ? t('indoor.clearFocusedBuilding', 'Volver a toda la facultad')
            : t('indoor.exitIndoor3d', 'Salir de vista interior')
        }
        title={
          focusedBuilding
            ? t('indoor.clearFocusedBuilding', 'Volver a toda la facultad')
            : t('indoor.exitIndoor3d', 'Salir de vista interior')
        }
        style={focusedBuilding ? { backgroundColor: accentColor } : undefined}
        className={`ui-press flex h-8 max-w-[42%] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors ${
          focusedBuilding
            ? 'text-white shadow-xs hover:opacity-90'
            : 'text-stone-800 hover:bg-stone-100/80 dark:text-stone-100 dark:hover:bg-white/[0.08]'
        }`}
      >
        <ArrowLeft size={14} strokeWidth={2.4} aria-hidden className="shrink-0" />
        <span className="truncate">{title}</span>
      </button>

      {levels.length >= 1 && (
        <>
          <div aria-hidden className="h-5 w-px shrink-0 bg-stone-300/70 dark:bg-white/10" />
          <div
            ref={trackRef}
            className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scroll-smooth pr-1"
          >
            <button
              type="button"
              ref={(node) => {
                if (node) btnRefs.current.set('all', node)
                else btnRefs.current.delete('all')
              }}
              onClick={() => setActiveFloor(null)}
              aria-pressed={activeFloor === null}
              title={t('indoor.allFloorsHint', 'Ver todas las plantas')}
              className={`ui-press flex h-8 shrink-0 cursor-pointer items-center rounded-xl px-2.5 text-xs font-bold transition-colors ${
                activeFloor === null
                  ? 'bg-stone-900 text-[#FAF8F5] shadow-xs dark:bg-stone-100 dark:text-stone-950'
                  : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
              }`}
            >
              {t('indoor.allFloors', 'Todo')}
            </button>

            {levels.map((lvl) => {
              const isActive = activeFloor === lvl.level
              const short = lvl.level < 0 ? `S${Math.abs(lvl.level)}` : String(lvl.level)
              return (
                <button
                  key={lvl.level}
                  type="button"
                  ref={(node) => {
                    if (node) btnRefs.current.set(String(lvl.level), node)
                    else btnRefs.current.delete(String(lvl.level))
                  }}
                  onClick={() => setActiveFloor(isActive ? null : lvl.level)}
                  aria-pressed={isActive}
                  title={floorName(lvl.level, lvl.label)}
                  style={isActive ? { backgroundColor: accentColor } : undefined}
                  className={`ui-press flex h-8 min-w-[32px] shrink-0 cursor-pointer items-center justify-center rounded-xl px-2 text-xs font-bold tabular-nums transition-colors ${
                    isActive
                      ? 'text-white shadow-xs'
                      : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
                  }`}
                >
                  {short}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
