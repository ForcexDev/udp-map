import { Fragment, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Building2, DoorOpen, MapPin, Search, X, type LucideIcon } from 'lucide-react'
import { useFaculties } from '@/shared/data/facultyStore'
import { useMapping } from '@/features/mapping/useMapping'
import { getAreaStyle } from '@/features/mapping/areaStyles'
import type { Pin } from '@/shared/types/database'
import { useUIStore } from '@/shared/stores/uiStore'
import { polygonCentroid } from '@/shared/utils/geometry'
import { searchRooms } from '@/shared/utils/roomSearch'
import { roomSubtitle } from './roomSubtitle'
import { normalizePlace, searchPlaces } from './placeSearch'

type Row = {
  heading?: string
  title: string
  subtitle: string
  Icon: LucideIcon
  open?: () => void
  copyAddress?: string
}

export function MapSearch({ pins, onSelect }: { pins?: Pin[]; onSelect?: () => void }) {
  const inline = !!onSelect
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const { mapping } = useMapping()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const listId = useId()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const visible = inline || open

  function close() {
    setOpen(false)
    setActive(-1)
    input.current?.blur()
  }

  function fly(
    lat: number,
    lng: number,
    facultyId: string | null,
    zoom: number,
    floor?: number | null,
  ) {
    const ui = useUIStore.getState()
    ui.selectPin(null)
    const faculty = faculties.find((f) => f.id === facultyId)
    if (faculty) {
      ui.setCampusId(faculty.campus_id)
      if (floor != null) ui.setActiveMappingFaculty(faculty.id, floor)
    }
    // El cambio de sede dispara su propio vuelo. Centrar el destino después
    // evita que el mapa termine en el centro de la sede.
    requestAnimationFrame(() =>
      window.dispatchEvent(new CustomEvent('faculty-flyto', { detail: { lat, lng, zoom } })),
    )
  }

  function getRows(): Row[] {
    const places = searchPlaces(faculties, mapping.buildings, query, i18n.language)
    const grouped = inline && !query.trim()
    if (grouped) places.sort((a, b) => a.campus.localeCompare(b.campus, 'es'))
    const rows: Row[] = places.map(
      ({ faculty, building, address, campus, title, byAddress }, index) => ({
        heading: grouped && places[index - 1]?.campus !== campus ? campus : undefined,
        title: byAddress ? address : title,
        subtitle: byAddress ? title : [address, !grouped && campus].filter(Boolean).join(' · '),
        Icon: building ? Building2 : MapPin,
        copyAddress: !faculty && !building ? address : undefined,
        open: () => {
          if (faculty) {
            fly(faculty.lat, faculty.lng, faculty.id, 17)
            useUIStore.getState().selectFaculty(faculty.id)
          } else if (building) {
            const [lng, lat] = polygonCentroid(building.footprint)
            fly(lat, lng, building.faculty_id, 19)
          }
        },
      }),
    )
    const q = normalizePlace(query)
    if (q.length < 2) return rows
    if (pins) {
      const rooms = searchRooms(pins, query).map((pin) => ({
        title: pin.title,
        subtitle: roomSubtitle(pin, faculties, i18n.language),
        Icon: DoorOpen,
        open: () => {
          fly(pin.lat, pin.lng, pin.faculty_id, 20, pin.floor)
          useUIStore.getState().selectPin(pin.id)
        },
      }))
      rows.splice(places.filter((p) => p.score === 0 || p.byAddress).length, 0, ...rooms)
    }
    for (const a of mapping.areas
      .filter(
        (a) =>
          normalizePlace(a.name).includes(q) || normalizePlace(a.custom_kind ?? '').includes(q),
      )
      .slice(0, 8)) {
      rows.push({
        title: a.name,
        subtitle: (a.kind === 'other' && a.custom_kind) || getAreaStyle(a.kind).label,
        Icon: MapPin,
        open: () => {
          const [lng, lat] = polygonCentroid(a.polygon)
          fly(lat, lng, a.faculty_id, 19, a.floor)
        },
      })
    }
    return rows
  }

  const rows = visible ? getRows() : []
  const placeholder = inline
    ? t('map.searchPlaces', 'Facultad o dirección')
    : t('map.searchAll', 'Sala, facultad o dirección')
  return (
    <div
      className={inline ? 'relative pb-8' : 'relative z-50 min-w-0 flex-1 sm:max-w-md'}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false)
          setActive(-1)
        }
      }}
    >
      <div
        className={`flex h-11 w-full items-center gap-2.5 rounded-2xl px-3.5 focus-within:ring-2 focus-within:ring-[#C22B38]/30 ${inline ? 'bg-card border border-warm' : 'glass-hud premium-shadow'}`}
      >
        <Search size={17} aria-hidden className="shrink-0 text-stone-500 dark:text-stone-400" />
        <input
          ref={input}
          type="text"
          role="combobox"
          autoComplete="off"
          enterKeyHint="search"
          spellCheck={false}
          aria-autocomplete="list"
          aria-expanded={visible}
          aria-controls={visible ? listId : undefined}
          aria-activedescendant={visible && rows[active] ? listId + '-' + active : undefined}
          placeholder={placeholder}
          aria-label={placeholder}
          value={query}
          onFocus={() => {
            setOpen(true)
            if (!inline) useUIStore.getState().selectPin(null)
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setActive(-1)
            list.current?.scrollTo(0, 0)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              e.preventDefault()
              close()
              if (inline) setQuery('')
            }
            if (!rows.length) return
            if (e.key === 'Enter') {
              e.preventDefault()
              document.getElementById(listId + '-' + Math.max(0, active))?.click()
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const index =
                e.key === 'ArrowDown'
                  ? (active + 1) % rows.length
                  : active <= 0
                    ? rows.length - 1
                    : active - 1
              setActive(index)
              document.getElementById(listId + '-' + index)?.scrollIntoView({ block: 'nearest' })
            }
          }}
          className="min-w-0 flex-1 truncate bg-transparent text-[13px] sm:text-sm font-medium text-stone-900 dark:text-stone-100 placeholder:text-stone-500 dark:placeholder:text-stone-400 outline-none"
        />
        {(query || (open && !inline)) && (
          <button
            type="button"
            aria-label={
              query ? t('map.clearSearch', 'Borrar búsqueda') : t('common.close', 'Cerrar')
            }
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!query) return close()
              setQuery('')
              setActive(-1)
              input.current?.focus()
              list.current?.scrollTo(0, 0)
            }}
            className="-mr-2 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-stone-500 dark:text-stone-400"
          >
            <X size={16} />
          </button>
        )}
      </div>
      {visible && (
        <div
          ref={list}
          id={listId}
          role="listbox"
          aria-label={placeholder}
          onMouseDown={(e) => e.preventDefault()}
          className={
            inline
              ? 'mt-3'
              : 'absolute left-0 top-[52px] w-[calc(100vw-1.5rem)] sm:w-full max-h-[min(46dvh,355px)] overflow-y-auto overscroll-contain rounded-2xl border border-warm bg-white dark:bg-[#191d25] premium-shadow p-1.5 no-scrollbar'
          }
        >
          {rows.map(({ heading, title, subtitle, Icon, copyAddress, open: select }, index) => {
            return (
              <Fragment key={index}>
                {heading && (
                  <div
                    role="presentation"
                    className="px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400"
                  >
                    {heading}
                  </div>
                )}
                <button
                  id={listId + '-' + index}
                  role="option"
                  aria-selected={index === active}
                  tabIndex={-1}
                  type="button"
                  onClick={async () => {
                    if (copyAddress) {
                      try {
                        await navigator.clipboard.writeText(copyAddress)
                        useUIStore.getState().showToast(t('map.addressCopied', 'Dirección copiada'))
                      } catch {
                        useUIStore
                          .getState()
                          .showToast(t('map.copyFailed', 'No se pudo copiar la dirección'))
                      }
                      return
                    }
                    select?.()
                    close()
                    setQuery('')
                    onSelect?.()
                  }}
                  className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer hover:bg-stone-100 aria-selected:bg-stone-100 dark:hover:bg-white/5 dark:aria-selected:bg-white/5"
                >
                  <Icon
                    size={17}
                    strokeWidth={1.7}
                    aria-hidden
                    className="shrink-0 text-stone-500 dark:text-stone-400 group-aria-selected:text-[#d1232a]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold leading-snug text-stone-900 dark:text-stone-100">
                      {title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-snug text-stone-600 dark:text-stone-400">
                      {subtitle}
                    </span>
                  </span>
                  {copyAddress && (
                    <span
                      className="flex items-center gap-1 text-[11px] font-medium text-stone-600 dark:text-stone-400"
                      title={t('map.copyAddress', 'Copiar dirección')}
                    >
                      <Copy size={13} aria-hidden />
                      {t('map.copy', 'Copiar')}
                    </span>
                  )}
                </button>
              </Fragment>
            )
          })}
          {!rows.length && (
            <p
              role="status"
              className="px-3 py-5 text-center text-sm text-stone-600 dark:text-stone-400"
            >
              {t('map.noResults', 'Sin resultados')}
              <span className="mt-1 block text-xs">
                {t('map.searchHint', 'Prueba con Vergara 324 o FIC.')}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
