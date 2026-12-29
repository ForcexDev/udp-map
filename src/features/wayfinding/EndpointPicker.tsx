import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Accessibility,
  ArrowLeft,
  Building2,
  Clock,
  Crosshair,
  DoorOpen,
  GraduationCap,
  Landmark,
  MapPin,
  Search,
  Star,
  X,
} from 'lucide-react'
import { useMapping } from '@/features/mapping/useMapping'
import { useFaculties } from '@/shared/data/facultyStore'
import type { Pin } from '@/shared/types/database'
import { IconButton } from '@/shared/ui/Button'
import { isLivePin } from '@/shared/utils/expiry'
import type { LatLng } from '@/shared/utils/geo'
import type { NavEndpoint } from '@/shared/utils/routing'
import {
  loadRecentNavEndpoints,
  pinToNavEndpoint,
  saveRecentNavEndpoint,
  useEndpointSearch,
  type EndpointSearchItem,
  type EndpointSearchKind,
} from './useEndpointSearch'

// ─────────────────────────────────────────────────────────────────────────────
// Selector rápido de Origen / Destino (`EndpointPicker`).
//
// - Móvil: hoja a pantalla completa para que el teclado virtual nunca choque
//   con el mapa.
// - Escritorio: ocupa in-place el mismo Panel Lateral Izquierdo (`w-[388px]`)
//   sin abrir un modal separado.
// ─────────────────────────────────────────────────────────────────────────────

export interface EndpointPickerProps {
  field: 'origin' | 'destination'
  isDesktop: boolean
  pins: Pin[]
  favoriteIds?: ReadonlySet<string> | string[]
  userLocation: LatLng | null
  referenceLocation: LatLng | null
  onSelect: (endpoint: NavEndpoint) => void
  onPickOnMap: () => void
  onRequestLocation?: () => Promise<LatLng | null>
  onClose: () => void
}

function formatMeters(m: number | null): string | null {
  if (m === null) return null
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace('.', ',')} km`
  return `${Math.max(1, Math.round(m))} m`
}

function ResultIcon({ kind }: { kind: EndpointSearchKind }) {
  switch (kind) {
    case 'room':
      return <GraduationCap size={16} strokeWidth={2} aria-hidden="true" />
    case 'building':
      return <Building2 size={16} strokeWidth={2} aria-hidden="true" />
    case 'faculty':
      return <Landmark size={16} strokeWidth={2} aria-hidden="true" />
    case 'entrance':
      return <DoorOpen size={16} strokeWidth={2} aria-hidden="true" />
    default:
      return <MapPin size={16} strokeWidth={2} aria-hidden="true" />
  }
}

export function EndpointPicker({
  field,
  isDesktop,
  pins,
  favoriteIds,
  userLocation,
  referenceLocation,
  onSelect,
  onPickOnMap,
  onRequestLocation,
  onClose,
}: EndpointPickerProps) {
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const { mapping } = useMapping()
  const listboxId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const [recents, setRecents] = useState<NavEndpoint[]>(() => loadRecentNavEndpoints())

  const { results, nearbyEntrances } = useEndpointSearch(query, {
    pins,
    referenceLocation: referenceLocation ?? userLocation,
    limit: 16,
  })

  // Favoritos del usuario que siguen vigentes en el mapa
  const favoriteItems = useMemo<EndpointSearchItem[]>(() => {
    if (!favoriteIds) return []
    const favSet = favoriteIds instanceof Set ? favoriteIds : new Set(favoriteIds)
    if (favSet.size === 0) return []
    const out: EndpointSearchItem[] = []
    for (const pin of pins) {
      if (!favSet.has(pin.id) || !isLivePin(pin)) continue
      const ep = pinToNavEndpoint(pin, faculties, mapping, i18n.language)
      out.push({
        id: `fav:${pin.id}`,
        kind: pin.room_code ? 'room' : 'pin',
        title: pin.title,
        subtitle: ep.kind === 'pin' ? (ep.subtitle ?? '') : '',
        distanceMeters: null,
        score: 0,
        endpoint: ep,
      })
      if (out.length >= 3) break
    }
    return out
  }, [favoriteIds, pins, faculties, mapping, i18n.language])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    // Enfoque suave tras el primer frame para evitar saltos de scroll en iOS.
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [field])

  const commitEndpoint = (ep: NavEndpoint) => {
    if (ep.kind !== 'gps') {
      setRecents(saveRecentNavEndpoint(ep))
    } else if (!userLocation && onRequestLocation) {
      void onRequestLocation().catch(() => {})
    }
    onSelect(ep)
  }

  const trimmed = query.trim()

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    if (!trimmed || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => (i + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => (i - 1 + results.length) % results.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const picked = results[activeIndex]
      if (picked) commitEndpoint(picked.endpoint)
    }
  }

  const containerClass = isDesktop
    ? 'pointer-events-auto absolute bottom-4 left-4 top-[calc(16px+env(safe-area-inset-top))] z-40 flex w-[388px] flex-col overflow-hidden rounded-[28px] border border-warm bg-sheet/[0.97] backdrop-blur-md premium-shadow animate-fade-in'
    : 'pointer-events-auto fixed inset-0 z-40 flex flex-col bg-sheet pt-safe animate-fade-in'

  return (
    <section
      aria-label={
        field === 'origin'
          ? t('wayfinder.originLabel', 'Origen')
          : t('wayfinder.destinationLabel', 'Destino')
      }
      className={containerClass}
    >
      {/* Cabecera de búsqueda */}
      <div className="flex shrink-0 items-center gap-2 border-b border-warm px-3 py-2.5">
        <IconButton
          onClick={onClose}
          variant="ghost"
          size="sm"
          shape="square"
          aria-label={t('common.back', 'Volver')}
        >
          <ArrowLeft size={17} strokeWidth={2.2} aria-hidden="true" />
        </IconButton>

        <div className="relative flex flex-1 items-center">
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 text-stone-400"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={trimmed.length > 0}
            aria-controls={listboxId}
            aria-activedescendant={
              trimmed && results[activeIndex] ? `${listboxId}-${results[activeIndex].id}` : undefined
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              field === 'origin'
                ? t('wayfinder.searchOriginPlaceholder', '¿Desde dónde sales?')
                : t('wayfinder.searchDestPlaceholder', '¿A dónde quieres ir?')
            }
            className="h-10 w-full rounded-xl border border-warm bg-card pl-9 pr-9 text-sm font-medium text-stone-900 placeholder:text-stone-400 focus:border-brand focus:outline-none dark:text-stone-100 dark:placeholder:text-stone-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('common.clearSearch', 'Limpiar búsqueda')}
              className="absolute right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-stone-400 hover:bg-subtle hover:text-stone-700 dark:hover:text-stone-200"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Cuerpo: accesos rápidos o resultados */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
        {trimmed.length === 0 ? (
          <div className="flex flex-col gap-4">
            {/* Accesos inmediatos: GPS y Elegir en el mapa */}
            <div className="overflow-hidden rounded-2xl border border-warm bg-card divide-y divide-warm/70">
              <button
                type="button"
                onClick={() => commitEndpoint({ kind: 'gps' })}
                className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-subtle/60"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-600/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                  <Crosshair size={17} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                    {t('wayfinder.useMyLocation', 'Tu ubicación (GPS)')}
                  </span>
                  <span className="block text-xs text-stone-500 dark:text-stone-400">
                    {userLocation
                      ? t('wayfinder.gpsActiveHint', 'Ubicación actual detectada')
                      : t('wayfinder.activateGps', 'Activar GPS')}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={onPickOnMap}
                className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-subtle/60"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <MapPin size={17} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                    {t('wayfinder.pickOnMap', 'Elegir en el mapa')}
                  </span>
                  <span className="block text-xs text-stone-500 dark:text-stone-400">
                    {t('wayfinder.pickOnMapHint', 'Mueve el mapa y fija el punto exacto')}
                  </span>
                </span>
              </button>
            </div>

            {/* Entradas cercanas con indicador de rampa */}
            {nearbyEntrances.length > 0 && (
              <div>
                <h3 className="mb-1.5 px-1 text-xs font-bold text-stone-500 dark:text-stone-400">
                  {t('wayfinder.nearbyEntrances', 'Entradas cercanas')}
                </h3>
                <div className="flex flex-col gap-1">
                  {nearbyEntrances.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => commitEndpoint(item.endpoint)}
                      className="ui-press flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-card dark:hover:bg-white/[0.05]"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-subtle text-stone-700 dark:text-stone-200">
                        <DoorOpen size={16} strokeWidth={2} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                          {item.title}
                        </span>
                        <span className="block truncate text-xs text-stone-500 dark:text-stone-400">
                          {item.subtitle}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {item.hasRamp && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-teal-600/12 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:bg-teal-400/15 dark:text-teal-300">
                            <Accessibility size={11} aria-hidden="true" />
                            <span>{t('wayfinder.rampBadge', 'Rampa')}</span>
                          </span>
                        )}
                        {formatMeters(item.distanceMeters) && (
                          <span className="text-[11px] font-semibold tabular-nums text-stone-500 dark:text-stone-400">
                            {formatMeters(item.distanceMeters)}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Favoritos */}
            {favoriteItems.length > 0 && (
              <div>
                <h3 className="mb-1.5 px-1 text-xs font-bold text-stone-500 dark:text-stone-400">
                  {t('wayfinder.favorites', 'Favoritos')}
                </h3>
                <div className="flex flex-col gap-1">
                  {favoriteItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => commitEndpoint(item.endpoint)}
                      className="ui-press flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-card dark:hover:bg-white/[0.05]"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
                        <Star size={15} strokeWidth={2.2} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                          {item.title}
                        </span>
                        {item.subtitle && (
                          <span className="block truncate text-xs text-stone-500 dark:text-stone-400">
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Recientes */}
            {recents.length > 0 && (
              <div>
                <h3 className="mb-1.5 px-1 text-xs font-bold text-stone-500 dark:text-stone-400">
                  {t('wayfinder.recents', 'Recientes')}
                </h3>
                <div className="flex flex-col gap-1">
                  {recents.map((ep, i) => {
                    const label = ep.kind === 'gps' ? t('wayfinder.indoor.fromHere', 'Tu ubicación') : ep.label
                    const subtitle = ep.kind === 'gps' ? '' : (ep.subtitle ?? '')
                    return (
                      <button
                        key={`${ep.kind}-${i}-${label}`}
                        type="button"
                        onClick={() => commitEndpoint(ep)}
                        className="ui-press flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-card dark:hover:bg-white/[0.05]"
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-subtle text-stone-500 dark:text-stone-400">
                          <Clock size={15} strokeWidth={2} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                            {label}
                          </span>
                          {subtitle && (
                            <span className="block truncate text-xs text-stone-500 dark:text-stone-400">
                              {subtitle}
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        ) : results.length > 0 ? (
          <div id={listboxId} role="listbox" className="flex flex-col gap-1">
            {results.map((item, idx) => {
              const isActive = idx === activeIndex
              return (
                <button
                  key={item.id}
                  id={`${listboxId}-${item.id}`}
                  role="option"
                  aria-selected={isActive}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => commitEndpoint(item.endpoint)}
                  className={`ui-press flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors ${
                    isActive
                      ? 'bg-card shadow-xs ring-1 ring-warm dark:bg-white/[0.08]'
                      : 'hover:bg-card/80 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-subtle text-stone-700 dark:text-stone-200">
                    <ResultIcon kind={item.kind} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-stone-900 dark:text-stone-100">
                      {item.title}
                    </span>
                    {item.subtitle && (
                      <span className="block truncate text-xs text-stone-500 dark:text-stone-400">
                        {item.subtitle}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {item.hasRamp ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-teal-600/12 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:bg-teal-400/15 dark:text-teal-300">
                        <Accessibility size={11} aria-hidden="true" />
                        <span>{t('wayfinder.rampBadge', 'Rampa')}</span>
                      </span>
                    ) : (
                      item.badge && (
                        <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-stone-600 dark:text-stone-300">
                          {item.badge}
                        </span>
                      )
                    )}
                    {formatMeters(item.distanceMeters) && (
                      <span className="text-[11px] font-semibold tabular-nums text-stone-500 dark:text-stone-400">
                        {formatMeters(item.distanceMeters)}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-warm bg-card px-4 py-6 text-center">
            <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
              {t('wayfinder.searchEmptyTitle', 'Sin coincidencias')}
            </p>
            <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
              {t(
                'wayfinder.searchEmptyHint',
                'Prueba con un código de sala (413), edificio (E441), calle o facultad.',
              )}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
