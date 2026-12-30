import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Accessibility,
  ArrowLeft,
  Clock,
  Crosshair,
  MapPin,
  Search,
  Star,
  X,
} from 'lucide-react'
import { useMapping } from '@/features/mapping/useMapping'
import { udpAddresses } from '@/shared/data/udpAddresses'
import { useFaculties } from '@/shared/data/facultyStore'
import type { Pin } from '@/shared/types/database'
import { IconButton } from '@/shared/ui/Button'
import { PlaceBadge } from '@/shared/ui/PlaceBadge'
import { isLivePin } from '@/shared/utils/expiry'
import { haversineMeters, type LatLng } from '@/shared/utils/geo'
import { localizedName } from '@/shared/utils/localized'
import type { NavEndpoint } from '@/shared/utils/routing'
import {
  loadRecentNavEndpoints,
  pinToNavEndpoint,
  saveRecentNavEndpoint,
  useEndpointSearch,
  type EndpointSearchItem,
} from './useEndpointSearch'

// ─────────────────────────────────────────────────────────────────────────────
// Selector rápido de Origen / Destino (`EndpointPicker`).
//
// - Móvil: hoja a pantalla completa sin abrir el teclado automáticamente para
//   mostrar GPS, Elegir en el mapa, Entradas cercanas (2 + Ver más),
//   Favoritos, Recientes y Facultades.
// - Escritorio: ocupa in-place el Panel Lateral Izquierdo (`w-[380px]`).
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

const DEFAULT_ENTRANCES_SHOWN = 2
const DEFAULT_FACULTIES_SHOWN = 4
const MAX_RECENTS_SHOWN = 3

function formatMeters(m: number | null): string | null {
  if (m === null) return null
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace('.', ',')} km`
  return `${Math.max(1, Math.round(m))} m`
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
  const [showAllEntrances, setShowAllEntrances] = useState(false)
  const [showAllFaculties, setShowAllFaculties] = useState(false)

  const refLoc = referenceLocation ?? userLocation

  const { results, nearbyEntrances } = useEndpointSearch(query, {
    pins,
    referenceLocation: refLoc,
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
        categoryId: pin.category_id,
        distanceMeters: null,
        score: 0,
        endpoint: ep,
      })
      if (out.length >= 3) break
    }
    return out
  }, [favoriteIds, pins, faculties, mapping, i18n.language])

  // Facultades ordenadas por cercanía (sin mezclar edificios sueltos)
  const facultyItems = useMemo<EndpointSearchItem[]>(() => {
    const items: EndpointSearchItem[] = faculties.map((fac) => {
      const addr = udpAddresses.find((a) => a.faculty === fac.id && !a.parent)?.street ?? ''
      const dist = refLoc
        ? Math.round(haversineMeters(refLoc, { lat: fac.lat, lng: fac.lng }))
        : null
      const title = localizedName(fac, i18n.language)
      return {
        id: `fac-list:${fac.id}`,
        kind: 'faculty',
        title,
        subtitle: addr,
        distanceMeters: dist,
        score: dist ?? 0,
        endpoint: {
          kind: 'faculty',
          facultyId: fac.id,
          label: title,
          subtitle: addr || undefined,
          lat: fac.lat,
          lng: fac.lng,
        },
      }
    })
    items.sort((a, b) => {
      if (a.distanceMeters !== null && b.distanceMeters !== null) {
        return a.distanceMeters - b.distanceMeters
      }
      return a.title.localeCompare(b.title, 'es')
    })
    return items
  }, [faculties, refLoc, i18n.language])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  useEffect(() => {
    // En escritorio enfocar al abrir; en móvil no abrir el teclado de golpe para
    // dejar visibles los accesos rápidos, entradas, favoritos y facultades.
    if (!isDesktop) return
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [field, isDesktop])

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
    ? 'nav-card pointer-events-auto absolute bottom-4 left-4 top-[calc(16px+env(safe-area-inset-top))] z-40 flex w-[380px] flex-col overflow-hidden rounded-[24px] shadow-[0_18px_48px_rgba(25,26,32,0.14)] animate-fade-in'
    : 'pointer-events-auto fixed inset-0 z-40 flex flex-col bg-[var(--nav-paper)] pt-safe animate-fade-in'

  const visibleEntrances = showAllEntrances
    ? nearbyEntrances
    : nearbyEntrances.slice(0, DEFAULT_ENTRANCES_SHOWN)
  const visibleFaculties = showAllFaculties
    ? facultyItems
    : facultyItems.slice(0, DEFAULT_FACULTIES_SHOWN)
  const visibleRecents = recents.slice(0, MAX_RECENTS_SHOWN)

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
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--nav-line)] px-3 py-2.5">
        <IconButton
          onClick={onClose}
          variant="ghost"
          size="sm"
          shape="round"
          aria-label={t('common.back', 'Volver')}
        >
          <ArrowLeft size={17} strokeWidth={2.1} aria-hidden="true" />
        </IconButton>

        <div className="relative flex flex-1 items-center">
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3 text-[var(--nav-quiet)]"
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
            className="nav-surface h-10 w-full rounded-xl pl-9 pr-9 text-sm font-medium placeholder:text-[var(--nav-quiet)] focus:border-[var(--nav-red)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('common.clearSearch', 'Limpiar búsqueda')}
              className="absolute right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[var(--nav-quiet)] hover:bg-[var(--nav-wash)] hover:text-[var(--nav-ink)]"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Cuerpo: accesos rápidos o resultados */}
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-3">
        {trimmed.length === 0 ? (
          <div className="flex flex-col gap-4 pb-4">
            {/* Accesos inmediatos: GPS y Elegir en el mapa */}
            <div className="nav-surface overflow-hidden rounded-2xl">
              <button
                type="button"
                onClick={() => commitEndpoint({ kind: 'gps' })}
                className="nav-row flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--nav-wash)] text-[var(--nav-blue)]">
                  <Crosshair size={16} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-[var(--nav-ink)]">
                    {t('wayfinder.useMyLocation', 'Tu ubicación (GPS)')}
                  </span>
                  <span className="block text-xs text-[var(--nav-quiet)]">
                    {userLocation
                      ? t('wayfinder.gpsActiveHint', 'Ubicación actual detectada')
                      : t('wayfinder.activateGps', 'Activar GPS')}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={onPickOnMap}
                className="nav-row flex w-full cursor-pointer items-center gap-3 px-3.5 py-3 text-left"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--nav-wash)] text-[var(--nav-red)]">
                  <MapPin size={16} strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-[var(--nav-ink)]">
                    {t('wayfinder.pickOnMap', 'Elegir en el mapa')}
                  </span>
                  <span className="block text-xs text-[var(--nav-quiet)]">
                    {t('wayfinder.pickOnMapHint', 'Mueve el mapa o toca un pin directamente')}
                  </span>
                </span>
              </button>
            </div>

            {/* Entradas cercanas (2 por defecto + Ver más) */}
            {nearbyEntrances.length > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between px-1">
                  <h3 className="text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)]">
                    {t('wayfinder.nearbyEntrances', 'Entradas cercanas')}
                  </h3>
                  {nearbyEntrances.length > DEFAULT_ENTRANCES_SHOWN && (
                    <button
                      type="button"
                      onClick={() => setShowAllEntrances((v) => !v)}
                      className="cursor-pointer text-[11px] font-semibold text-[var(--nav-red)] hover:underline underline-offset-2"
                    >
                      {showAllEntrances
                        ? t('common.seeLess', 'Ver menos')
                        : t('common.seeMore', 'Ver más')}
                    </button>
                  )}
                </div>
                <div className="flex flex-col">
                  {visibleEntrances.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => commitEndpoint(item.endpoint)}
                      className="nav-row flex w-full cursor-pointer items-center gap-3 px-2 py-2.5 text-left"
                    >
                      <PlaceBadge kind={item.kind} categoryId={item.categoryId} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-[var(--nav-ink)]">
                          {item.title}
                        </span>
                        <span className="block truncate text-xs text-[var(--nav-quiet)]">
                          {item.subtitle}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {item.hasRamp && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <Accessibility size={12} aria-hidden="true" />
                            <span>{t('wayfinder.rampBadge', 'Rampa')}</span>
                          </span>
                        )}
                        {formatMeters(item.distanceMeters) && (
                          <span className="text-xs font-medium tabular-nums text-[var(--nav-quiet)]">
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
                <h3 className="mb-1 px-1 text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)]">
                  {t('wayfinder.favorites', 'Favoritos')}
                </h3>
                <div className="flex flex-col">
                  {favoriteItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => commitEndpoint(item.endpoint)}
                      className="nav-row flex w-full cursor-pointer items-center gap-3 px-2 py-2.5 text-left"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--nav-wash)] text-amber-600 dark:text-amber-400">
                        <Star size={15} strokeWidth={2} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-[var(--nav-ink)]">
                          {item.title}
                        </span>
                        {item.subtitle && (
                          <span className="block truncate text-xs text-[var(--nav-quiet)]">
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Recientes (máx 3) */}
            {visibleRecents.length > 0 && (
              <div>
                <h3 className="mb-1 px-1 text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)]">
                  {t('wayfinder.recents', 'Recientes')}
                </h3>
                <div className="flex flex-col">
                  {visibleRecents.map((ep, i) => {
                    const label = ep.kind === 'gps' ? t('wayfinder.indoor.fromHere', 'Tu ubicación') : ep.label
                    const subtitle = ep.kind === 'gps' ? '' : (ep.subtitle ?? '')
                    return (
                      <button
                        key={`${ep.kind}-${i}-${label}`}
                        type="button"
                        onClick={() => commitEndpoint(ep)}
                        className="nav-row flex w-full cursor-pointer items-center gap-3 px-2 py-2.5 text-left"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--nav-wash)] text-[var(--nav-quiet)]">
                          <Clock size={15} strokeWidth={2} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-semibold text-[var(--nav-ink)]">
                            {label}
                          </span>
                          {subtitle && (
                            <span className="block truncate text-xs text-[var(--nav-quiet)]">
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

            {/* Facultades (solo facultades, 4 por defecto + Ver más) */}
            {facultyItems.length > 0 && (
              <div>
                <div className="mb-1 flex items-center justify-between px-1">
                  <h3 className="text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)]">
                    {t('wayfinder.facultiesSection', 'Facultades')}
                  </h3>
                  {facultyItems.length > DEFAULT_FACULTIES_SHOWN && (
                    <button
                      type="button"
                      onClick={() => setShowAllFaculties((v) => !v)}
                      className="cursor-pointer text-[11px] font-semibold text-[var(--nav-red)] hover:underline underline-offset-2"
                    >
                      {showAllFaculties
                        ? t('common.seeLess', 'Ver menos')
                        : t('common.seeMore', 'Ver más')}
                    </button>
                  )}
                </div>
                <div className="flex flex-col">
                  {visibleFaculties.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => commitEndpoint(item.endpoint)}
                      className="nav-row flex w-full cursor-pointer items-center gap-3 px-2 py-2.5 text-left"
                    >
                      <PlaceBadge kind="faculty" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-[var(--nav-ink)]">
                          {item.title}
                        </span>
                        {item.subtitle && (
                          <span className="block truncate text-xs text-[var(--nav-quiet)]">
                            {item.subtitle}
                          </span>
                        )}
                      </span>
                      {formatMeters(item.distanceMeters) && (
                        <span className="shrink-0 text-xs font-medium tabular-nums text-[var(--nav-quiet)]">
                          {formatMeters(item.distanceMeters)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : results.length > 0 ? (
          <div id={listboxId} role="listbox" className="flex flex-col">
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
                  className={`nav-row flex w-full cursor-pointer items-center gap-3 px-2 py-2.5 text-left ${
                    isActive ? 'bg-[var(--nav-wash)]' : ''
                  }`}
                >
                  <PlaceBadge kind={item.kind} categoryId={item.categoryId} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-[var(--nav-ink)]">
                      {item.title}
                    </span>
                    {item.subtitle && (
                      <span className="block truncate text-xs text-[var(--nav-quiet)]">
                        {item.subtitle}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {item.hasRamp ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        <Accessibility size={12} aria-hidden="true" />
                        <span>{t('wayfinder.rampBadge', 'Rampa')}</span>
                      </span>
                    ) : (
                      item.badge && (
                        <span className="text-[11px] font-semibold tabular-nums text-[var(--nav-quiet)]">
                          {item.badge}
                        </span>
                      )
                    )}
                    {formatMeters(item.distanceMeters) && (
                      <span className="text-xs font-medium tabular-nums text-[var(--nav-quiet)]">
                        {formatMeters(item.distanceMeters)}
                      </span>
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="py-8 text-center">
            <p className="text-sm font-semibold text-[var(--nav-ink)]">
              {t('wayfinder.searchEmptyTitle', 'Sin coincidencias')}
            </p>
            <p className="mt-1 text-xs text-[var(--nav-quiet)]">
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
