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
import { categoryById } from '@/shared/data/campusData'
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

function ResultBadge({
  kind,
  categoryId,
}: {
  kind: EndpointSearchKind
  categoryId?: string | null
}) {
  // Entradas conservan su puerta reconocible; el resto de pines/salas muestran
  // el ícono real de su categoría (Casino, Comida, Biblioteca, Feria, Ping Pong, etc.).
  const cat = kind !== 'entrance' && categoryId ? categoryById(categoryId) : undefined
  if (cat?.svgPath) {
    return (
      <span
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d={cat.svgPath} />
        </svg>
      </span>
    )
  }

  let icon: React.ReactNode
  switch (kind) {
    case 'room':
      icon = <GraduationCap size={16} strokeWidth={2} aria-hidden="true" />
      break
    case 'building':
      icon = <Building2 size={16} strokeWidth={2} aria-hidden="true" />
      break
    case 'faculty':
      icon = <Landmark size={16} strokeWidth={2} aria-hidden="true" />
      break
    case 'entrance':
      icon = <DoorOpen size={16} strokeWidth={2} aria-hidden="true" />
      break
    default:
      icon = <MapPin size={16} strokeWidth={2} aria-hidden="true" />
      break
  }

  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--nav-wash)] text-[var(--nav-ink)]">
      {icon}
    </span>
  )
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
    // En escritorio enfocar al abrir; en móvil no abrir el teclado de golpe para
    // dejar visibles «Elegir en el mapa», entradas cercanas, favoritos y recientes.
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
          <div className="flex flex-col gap-4">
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
                    {t('wayfinder.pickOnMapHint', 'Mueve el mapa y fija el punto exacto')}
                  </span>
                </span>
              </button>
            </div>

            {/* Entradas cercanas con indicador de rampa */}
            {nearbyEntrances.length > 0 && (
              <div>
                <h3 className="mb-1 px-1 text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)]">
                  {t('wayfinder.nearbyEntrances', 'Entradas cercanas')}
                </h3>
                <div className="flex flex-col">
                  {nearbyEntrances.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => commitEndpoint(item.endpoint)}
                      className="nav-row flex w-full cursor-pointer items-center gap-3 px-2 py-2.5 text-left"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--nav-wash)] text-[var(--nav-ink)]">
                        <DoorOpen size={15} strokeWidth={2} aria-hidden="true" />
                      </span>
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

            {/* Recientes */}
            {recents.length > 0 && (
              <div>
                <h3 className="mb-1 px-1 text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)]">
                  {t('wayfinder.recents', 'Recientes')}
                </h3>
                <div className="flex flex-col">
                  {recents.map((ep, i) => {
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
                  <ResultBadge kind={item.kind} categoryId={item.categoryId} />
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
          <div className="nav-surface rounded-2xl px-4 py-6 text-center">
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
