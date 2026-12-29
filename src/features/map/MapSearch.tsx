import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Copy, Building2, DoorOpen, MapPin, Search, X, type LucideIcon } from 'lucide-react'
import { CAMPUSES } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { useMapping } from '@/features/mapping/useMapping'
import { floorName, getAreaStyle, isCoreKind } from '@/features/mapping/areaStyles'
import type { Pin } from '@/shared/types/database'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { formatFloorRange, preferredPinFloor } from '@/shared/utils/floorVisibility'
import { polygonCentroid } from '@/shared/utils/geometry'
import { searchRooms } from '@/shared/utils/roomSearch'
import { roomSubtitle } from './roomSubtitle'
import { normalizePlace, searchPlaces } from './placeSearch'

type Row = {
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
  const visible = open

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

  async function copy(address: string) {
    try {
      await navigator.clipboard.writeText(address)
      useUIStore.getState().showToast(t('map.addressCopied', 'Dirección copiada'))
    } catch {
      useUIStore.getState().showToast(t('map.copyFailed', 'No se pudo copiar la dirección'))
    }
  }

  function selectFaculty(faculty: (typeof faculties)[number]) {
    fly(faculty.lat, faculty.lng, faculty.id, 17)
    useUIStore.getState().selectFaculty(faculty.id)
    onSelect?.()
  }

  if (inline) {
    const label = t('map.searchPlaces', 'Facultad o dirección')
    const matches = searchPlaces(faculties, [], query, i18n.language, 'faculties')
    return (
      <div className="pb-4">
        <h4 className="mb-2 text-xs font-bold uppercase tracking-wide">
          {t('sidebar.faculties', 'Facultades')}
        </h4>
        <div className="relative">
          <Search
            size={16}
            aria-hidden
            className="absolute top-1/2 left-4 -translate-y-1/2 text-stone-400"
          />
          <input
            aria-label={label}
            placeholder={label}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
              if (e.key === 'Enter' && matches[0]?.faculty) selectFaculty(matches[0].faculty)
            }}
            className="w-full rounded-2xl border border-warm bg-card px-11 py-3 text-sm font-medium"
          />
          {query && (
            <button
              type="button"
              aria-label={t('map.clearSearch', 'Borrar búsqueda')}
              className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center"
              onClick={() => setQuery('')}
            >
              <X size={16} />
            </button>
          )}
        </div>
        {CAMPUSES.map((campus) => {
          const group = matches.filter((p) => p.faculty?.campus_id === campus.id)
          if (!group.length) return null
          return (
            <section key={campus.id} className="mt-6">
              <h5 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                {campus.name}
              </h5>
              {group.map(
                ({ faculty, title, address }) =>
                  faculty && (
                    <div key={faculty.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => selectFaculty(faculty)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-card"
                      >
                        <img
                          src="/udp-shield.png"
                          alt=""
                          className="size-8 shrink-0 object-contain opacity-90 dark:invert"
                        />
                        <span className="text-sm font-semibold leading-tight">
                          {title}
                          {address && (
                            <span className="mt-1 block text-xs font-medium text-stone-600 dark:text-stone-400">
                              {address}
                            </span>
                          )}
                        </span>
                      </button>
                      {address && (
                        <button
                          type="button"
                          onClick={() => void copy(address)}
                          aria-label={t('map.copyAddress', 'Copiar dirección') + ' ' + address}
                          title={t('map.copyAddress', 'Copiar dirección')}
                          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-stone-500 hover:bg-card dark:text-stone-400"
                        >
                          <Copy size={15} />
                        </button>
                      )}
                    </div>
                  ),
              )}
            </section>
          )
        })}
        {!matches.length && (
          <p role="status" className="py-6 text-center text-sm">
            {t('map.noResults', 'Sin resultados')}
          </p>
        )}
      </div>
    )
  }

  function getRows(): Row[] {
    const places = searchPlaces(faculties, mapping.buildings, query, i18n.language)
    const rows: Row[] = places.map(({ faculty, building, address, campus, title, byAddress }) => ({
      title: byAddress ? address : title,
      subtitle: [
        building?.short_name,
        byAddress ? title : address,
        !byAddress && !building?.short_name && campus,
      ]
        .filter(Boolean)
        .join(' · '),
      Icon: building ? Building2 : MapPin,
      copyAddress: !faculty && !building ? address : undefined,
      open: () => {
        if (faculty) {
          selectFaculty(faculty)
        } else if (building) {
          const [lng, lat] = polygonCentroid(building.footprint)
          fly(lat, lng, building.faculty_id, 19)
        }
      },
    }))
    const q = normalizePlace(query)
    if (q.length < 2) return rows
    if (pins) {
      const namedPlaces = pins
        .filter(
          (pin) => pin.type === 'place' && !pin.room_code && normalizePlace(pin.title).includes(q),
        )
        .slice(0, 8)
      const rooms = [...searchRooms(pins, query), ...namedPlaces].map((pin) => {
        const rangeLabel =
          pin.floor_to != null
            ? formatFloorRange(pin.floor, pin.floor_to, (lvl) => floorName(lvl, null))
            : null
        const placeSubtitle = [
          faculties.find((f) => f.id === pin.faculty_id)?.name ?? t('sidebar.places', 'Lugares'),
          rangeLabel,
        ]
          .filter(Boolean)
          .join(' · ')
        return {
          title: pin.title,
          subtitle: pin.room_code ? roomSubtitle(pin, faculties, i18n.language) : placeSubtitle,
          Icon: pin.room_code ? DoorOpen : MapPin,
          open: () => {
            fly(pin.lat, pin.lng, pin.faculty_id, 20, preferredPinFloor(pin))
            useUIStore.getState().selectPin(pin.id)
          },
        }
      })
      rows.splice(places.filter((p) => p.score === 0 || p.byAddress).length, 0, ...rooms)
    }
    for (const a of mapping.areas
      .filter(
        (a) =>
          !isCoreKind(a.kind) &&
          (normalizePlace(a.name).includes(q) || normalizePlace(a.custom_kind ?? '').includes(q)),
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
    return rows.sort((a, b) => Number(!!a.copyAddress) - Number(!!b.copyAddress))
  }

  const rows = visible ? getRows() : []
  const placeholder = t('map.searchAll', 'Sala, facultad o dirección')
  return (
    <div
      className="relative z-50 min-w-0 flex-1 sm:max-w-md"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false)
          setActive(-1)
        }
      }}
    >
      <div
        className={`flex h-11 w-full items-center gap-2.5 rounded-2xl px-3.5 focus-within:ring-2 focus-within:ring-[#C22B38]/30 glass-hud premium-shadow`}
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
            useUIStore.getState().selectPin(null)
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
        {query || open ? (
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
        ) : (
          <button
            type="button"
            aria-label={t('wayfinder.howToGetThere', 'Cómo llegar')}
            title={t('wayfinder.howToGetThere', 'Cómo llegar')}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              close()
              useUIStore.getState().selectPin(null)
              useUIStore.getState().selectFaculty(null)
              useNavigationStore.getState().openEmptyDirections()
            }}
            className="-mr-1.5 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-brand transition-colors hover:bg-brand/10 ui-press"
          >
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" aria-hidden="true">
              <path
                d="M11.29 2.71a1 1 0 0 1 1.42 0l8.58 8.58a1 1 0 0 1 0 1.42l-8.58 8.58a1 1 0 0 1-1.42 0l-8.58-8.58a1 1 0 0 1 0-1.42l8.58-8.58Z"
                fill="currentColor"
                fillOpacity="0.14"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path
                d="M9.5 14.5v-2.25a1.25 1.25 0 0 1 1.25-1.25h4.25m0 0-2-2m2 2-2 2"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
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
            'absolute left-0 top-[52px] w-[calc(100vw-1.5rem)] sm:w-full max-h-[min(46dvh,355px)] overflow-y-auto overscroll-contain rounded-2xl border border-warm bg-white dark:bg-[#191d25] premium-shadow p-1.5 no-scrollbar'
          }
        >
          {rows.map(({ title, subtitle, Icon, copyAddress, open: select }, index) => {
            return (
              <button
                key={index}
                id={listId + '-' + index}
                role="option"
                aria-selected={index === active}
                tabIndex={-1}
                type="button"
                onClick={async () => {
                  if (copyAddress) {
                    await copy(copyAddress)
                    return
                  }
                  select?.()
                  close()
                  setQuery('')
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
