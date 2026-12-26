import { localizedName } from '@/shared/utils/localized'
import { useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { SlidersHorizontal, Star, X } from 'lucide-react'
import { useFilterStore } from '@/shared/stores/filterStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { CATEGORIES, DEPRECATED_CATEGORY_IDS } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { useGuard } from '@/features/auth/useGuard'
import type { PinType } from '@/shared/types/database'
import { IconButton } from '@/shared/ui/Button'
import { SectionLabel } from '@/shared/ui/SectionLabel'

const TYPE_KEYS: { type: PinType; key: string }[] = [
  { type: 'place', key: 'filters.places' },
  { type: 'event', key: 'filters.events' },
  { type: 'report', key: 'filters.reports' },
]

export function FiltersPanel() {
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const [open, setOpen] = useState(false)
  const [facultyDropdownOpen, setFacultyDropdownOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const guard = useGuard()

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (open && panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [open])
  const {
    types,
    categoryId,
    facultyId,
    onlyFavorites,
    toggleType,
    setCategoryId,
    setFacultyId,
    setOnlyFavorites,
    clear,
  } = useFilterStore()

  const reportCategories = CATEGORIES.filter(
    (c) => c.kind === 'report' && (!DEPRECATED_CATEGORY_IDS.has(c.id) || c.id === categoryId),
  ).sort((a, b) =>
    localizedName(a, i18n.language).localeCompare(localizedName(b, i18n.language), i18n.language, {
      sensitivity: 'base',
    }),
  )

  return (
    <div ref={panelRef} className="pointer-events-auto relative z-20">
      {!open ? (
        <button
          type="button"
          aria-expanded={false}
          onClick={() => {
            setOpen(true)
            useUIStore.getState().selectPin(null)
          }}
          aria-label={t('filters.title')}
          className="glass-hud flex h-10 items-center gap-2 rounded-2xl px-4 text-xs font-semibold premium-shadow ui-press text-stone-700 dark:text-stone-300 cursor-pointer"
        >
          <SlidersHorizontal size={15} aria-hidden />
          {t('filters.title')}
        </button>
      ) : (
        <div className="glass-hud w-72 max-h-[calc(100dvh-230px)] sm:max-h-[calc(100dvh-235px)] overflow-y-auto rounded-[24px] p-4.5 premium-shadow animate-scale-in border border-warm [&::-webkit-scrollbar]:hidden sm:[&::-webkit-scrollbar]:block sm:[&::-webkit-scrollbar]:w-1.5 sm:[&::-webkit-scrollbar-track]:bg-transparent sm:[&::-webkit-scrollbar-thumb]:bg-stone-300 dark:sm:[&::-webkit-scrollbar-thumb]:bg-stone-600 sm:[&::-webkit-scrollbar-thumb]:rounded-full">
          <div className="mb-4 flex shrink-0 items-center justify-between gap-3">
            <h2 className="text-sm font-bold tracking-tight text-stone-900 dark:text-stone-100">
              {t('filters.title')}
            </h2>
            <IconButton
              onClick={() => setOpen(false)}
              aria-label={t('common.close')}
              variant="subtle"
              size="sm"
            >
              <X size={16} aria-hidden />
            </IconButton>
          </div>

          <SectionLabel as="p" variant="filter">
            {t('filters.types')}
          </SectionLabel>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {TYPE_KEYS.map(({ type, key }) => (
              <button
                key={type}
                type="button"
                onClick={() => toggleType(type)}
                aria-pressed={types.includes(type)}
                className={`ui-press cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                  types.includes(type)
                    ? 'bg-[#D41F2D] text-white shadow-sm'
                    : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                }`}
              >
                {t(key)}
              </button>
            ))}
          </div>

          <SectionLabel as="p" variant="filter">
            {t('filters.category')}
          </SectionLabel>
          <div className="mb-4 flex flex-wrap gap-1.5">
            <button
              type="button"
              aria-pressed={categoryId === null}
              onClick={() => setCategoryId(null)}
              className={`ui-press cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                categoryId === null
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                  : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
              }`}
            >
              {t('filters.allCategories')}
            </button>
            {reportCategories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={categoryId === c.id}
                onClick={() => setCategoryId(c.id)}
                className={`ui-press cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold transition-all flex items-center gap-1.5 ${
                  categoryId === c.id
                    ? 'text-white shadow-sm'
                    : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
                }`}
                style={categoryId === c.id ? { background: c.color } : {}}
              >
                {c.svgPath && (
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden>
                    <path d={c.svgPath} />
                  </svg>
                )}
                {localizedName(c, i18n.language)}
              </button>
            ))}
          </div>

          <SectionLabel as="p" variant="filter">
            {t('filters.faculty')}
          </SectionLabel>
          <div className="relative mb-4">
            <button
              type="button"
              onClick={() => setFacultyDropdownOpen(!facultyDropdownOpen)}
              aria-expanded={facultyDropdownOpen}
              aria-haspopup="listbox"
              className="w-full rounded-xl border border-warm bg-card px-3.5 py-2 text-xs font-medium text-stone-800 dark:text-stone-200 flex justify-between items-center transition-colors cursor-pointer"
            >
              <span className="truncate">
                {facultyId
                  ? localizedName(
                      faculties.find((f) => f.id === facultyId),
                      i18n.language,
                    ) || t('filters.allFaculties')
                  : t('filters.allFaculties')}
              </span>
              <svg
                aria-hidden
                className={`w-4 h-4 ml-2 shrink-0 transition-transform ${facultyDropdownOpen ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>

            {facultyDropdownOpen && (
              <div className="absolute top-full left-0 right-0 mt-1.5 z-50 rounded-2xl glass-hud border border-warm premium-shadow overflow-hidden animate-scale-in">
                <div className="max-h-48 overflow-y-auto p-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-stone-300 dark:[&::-webkit-scrollbar-thumb]:bg-stone-600 [&::-webkit-scrollbar-thumb]:rounded-full">
                  <button
                    type="button"
                    onClick={() => {
                      setFacultyId(null)
                      setFacultyDropdownOpen(false)
                    }}
                    className={`w-full cursor-pointer text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                      facultyId === null
                        ? 'bg-[#D41F2D]/10 text-[#D41F2D] font-bold'
                        : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                    }`}
                  >
                    {t('filters.allFaculties')}
                  </button>
                  {faculties.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setFacultyId(f.id)
                        setFacultyDropdownOpen(false)
                      }}
                      className={`w-full cursor-pointer text-left px-3 py-2 rounded-lg text-sm transition-colors ${
                        facultyId === f.id
                          ? 'bg-[#D41F2D]/10 text-[#D41F2D] font-bold'
                          : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700'
                      }`}
                    >
                      {localizedName(f, i18n.language)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (!onlyFavorites && !guard('pin.favorite')) return
              setOnlyFavorites(!onlyFavorites)
            }}
            aria-pressed={onlyFavorites}
            className={`ui-press mb-3 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold transition-all ${
              onlyFavorites
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
                : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
            }`}
          >
            <Star size={14} fill={onlyFavorites ? 'currentColor' : 'none'} aria-hidden />
            {t('filters.onlyFavorites')}
          </button>

          <button
            type="button"
            onClick={clear}
            className="w-full cursor-pointer rounded-lg py-1.5 text-center text-xs font-semibold text-brand hover:underline"
          >
            {t('filters.clear')}
          </button>
        </div>
      )}
    </div>
  )
}
