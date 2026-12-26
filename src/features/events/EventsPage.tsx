import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, CalendarX2, Plus, X } from 'lucide-react'
import { useUIStore } from '@/shared/stores/uiStore'
import { usePins } from '@/features/pins/usePins'
import { fetchScheduleCounts } from '@/features/pins/api'
import { useUserRSVPs, useSetRSVP, useEventRsvpCounts } from './useEvents'
import { useGuard } from '@/features/auth/useGuard'
import { useNowTick } from '@/shared/lib/useNowTick'
import { eventPhase, eventTouchesDay } from '@/shared/utils/eventState'
import { EventCard } from './EventCard'
import { EventCalendarDialog } from './EventCalendarDialog'
import { EventAttendeesDialog } from './EventAttendeesDialog'
import { PinUnavailableNotice } from '@/features/pins/PlaceReviewDialogs'
import { useAuthStore } from '@/features/auth/authStore'
import { useFaculties } from '@/shared/data/facultyStore'
import { localizedName } from '@/shared/utils/localized'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import type { Pin } from '@/shared/types/database'
import './events.css'

type Range = 'today' | 'week' | 'month' | 'all'

const DAY_MS = 24 * 60 * 60 * 1000

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate()

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

export function EventsPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const startPickingLocation = useUIStore((s) => s.startPickingLocation)
  const selectPin = useUIStore((s) => s.selectPin)
  const guard = useGuard()
  const now = useNowTick()
  const handledLinkRef = useRef<string | null>(null)
  const [showEventUnavailable, setShowEventUnavailable] = useState(false)

  const { pins, isLoading, error } = usePins()
  const { data: userRSVPs = [] } = useUserRSVPs()
  const rsvpMutation = useSetRSVP()

  const [range, setRange] = useState<Range>('all')
  const [facultyFilter, setFacultyFilter] = useState<string>('all')
  const [pickedDay, setPickedDay] = useState<Date | null>(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [attendeesOf, setAttendeesOf] = useState<Pin | null>(null)
  const userId = useAuthStore((s) => s.user?.id)
  const role = useAuthStore((s) => s.role)
  const faculties = useFaculties()

  // usePins ya descarta lo vencido y un evento vence al terminar, así que aquí
  // solo llegan eventos por venir o en curso: no hace falta filtrar el pasado.
  const events = useMemo(
    () =>
      pins
        .filter((p) => p.type === 'event')
        .sort((a, b) => (a.starts_at ?? '').localeCompare(b.starts_at ?? '')),
    [pins],
  )

  const eventIds = useMemo(() => events.map((e) => e.id).sort(), [events])
  const { data: scheduleCounts = {} } = useQuery({
    queryKey: ['schedule-counts', eventIds],
    queryFn: () => fetchScheduleCounts(eventIds),
    enabled: eventIds.length > 0,
  })
  const { data: rsvpCounts = {} } = useEventRsvpCounts(eventIds)

  useEffect(() => {
    const linkedEventId = searchParams.get('event')
    if (!linkedEventId) {
      handledLinkRef.current = null
      return
    }
    if (isLoading || handledLinkRef.current === linkedEventId) return
    handledLinkRef.current = linkedEventId
    const linkedEvent = events.find((event) => event.id === linkedEventId)
    if (linkedEvent) {
      selectPin(linkedEvent.id)
      navigate(`/mapa?pin=${linkedEvent.id}`, { replace: true })
      return
    }
    setShowEventUnavailable(true)
    const next = new URLSearchParams(searchParams)
    next.delete('event')
    setSearchParams(next, { replace: true })
  }, [events, isLoading, navigate, searchParams, selectPin, setSearchParams])

  const handleCreateEvent = () => {
    if (!guard('pin.create.event')) return
    startPickingLocation('event')
    navigate('/mapa')
  }

  const handleSelectEvent = (event: Pin) => {
    selectPin(event.id)
    navigate('/mapa')
  }

  const handleRSVPChange = (pinId: string, status: 'going' | 'interested' | null) => {
    if (!guard('event.rsvp')) return
    rsvpMutation.mutate({ pinId, status })
  }

  const canSeeAttendees = (event: Pin) =>
    Boolean(userId) && (event.creator_id === userId || role === 'admin')

  const facultyEvents = useMemo(
    () =>
      facultyFilter === 'all' ? events : events.filter((e) => e.faculty_id === facultyFilter),
    [events, facultyFilter],
  )

  const liveEvents = useMemo(
    () => facultyEvents.filter((e) => eventPhase(e.starts_at, e.ends_at, now) === 'live'),
    [facultyEvents, now],
  )

  // Lo que está en vivo ya tiene su franja arriba; repetirlo en la agenda solo
  // pondría la misma tarjeta dos veces en pantalla.
  const upcoming = useMemo(
    () => facultyEvents.filter((e) => eventPhase(e.starts_at, e.ends_at, now) !== 'live'),
    [facultyEvents, now],
  )

  const facultyOptions = useMemo(() => {
    const sorted = [...faculties].sort((a, b) =>
      localizedName(a, i18n.language).localeCompare(localizedName(b, i18n.language), i18n.language, {
        sensitivity: 'base',
      }),
    )
    return [
      { value: 'all', label: t('events.allFaculties', 'Todas las facultades') },
      ...sorted.map((f) => ({ value: f.id, label: localizedName(f, i18n.language) })),
    ]
  }, [faculties, i18n.language, t])

  const filtered = useMemo(() => {
    if (pickedDay) {
      return upcoming.filter((e) => eventTouchesDay(e.starts_at, e.ends_at, pickedDay))
    }
    if (range === 'all') return upcoming

    const today = new Date(now)
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
    const limit =
      range === 'today'
        ? start + DAY_MS
        : range === 'week'
          ? start + 7 * DAY_MS
          : start + 30 * DAY_MS

    return upcoming.filter((e) => {
      if (!e.starts_at) return false
      const s = new Date(e.starts_at).getTime()
      const end = e.ends_at ? new Date(e.ends_at).getTime() : s
      return s < limit && end >= start
    })
  }, [upcoming, range, pickedDay, now])

  // En "Todos" agrupamos por día de inicio; si el usuario eligió una fecha
  // concreta o un rango acotado, un evento de varios días que empezó antes
  // se muestra bajo ese día (o hoy) para no aparecer con una fecha pasada.
  const groups = useMemo(() => {
    const todayDate = new Date(now)
    const todayStart = new Date(
      todayDate.getFullYear(),
      todayDate.getMonth(),
      todayDate.getDate(),
    )
    const map = new Map<string, { date: Date; items: Pin[] }>()
    for (const event of filtered) {
      if (!event.starts_at) continue
      const d = new Date(event.starts_at)
      const startDay = new Date(d.getFullYear(), d.getMonth(), d.getDate())
      const groupDate = pickedDay
        ? new Date(pickedDay.getFullYear(), pickedDay.getMonth(), pickedDay.getDate())
        : range !== 'all' && startDay < todayStart
          ? todayStart
          : startDay
      const key = dayKey(groupDate)
      const group = map.get(key)
      if (group) {
        group.items.push(event)
      } else {
        map.set(key, { date: groupDate, items: [event] })
      }
    }
    return [...map.values()].sort((a, b) => a.date.getTime() - b.date.getTime())
  }, [filtered, pickedDay, range, now])

  const groupLabel = (date: Date) => {
    const today = new Date(now)
    if (sameDay(date, today)) return t('events.today', 'Hoy')
    if (sameDay(date, new Date(now + DAY_MS))) return t('events.tomorrow', 'Mañana')
    return date.toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'es-CL', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    })
  }

  const rsvpOf = (pinId: string) => userRSVPs.find((r) => r.pin_id === pinId)?.status ?? null

  const RANGES: { id: Range; label: string }[] = [
    { id: 'today', label: t('events.rangeToday', 'Hoy') },
    { id: 'week', label: t('events.rangeWeek', 'Esta semana') },
    { id: 'month', label: t('events.rangeMonth', 'Este mes') },
    { id: 'all', label: t('events.rangeAll', 'Todos') },
  ]

  return (
    <div className="events-shell h-full overflow-y-auto pb-20">
      <div className="mx-auto w-full max-w-3xl px-5 pt-safe-page">
        {/* Cabecera editorial */}
        <div className="mb-4 flex items-start justify-between gap-3 pt-1">
          <div className="min-w-0">
            <h1 className="events-heading m-0 text-[26px] sm:text-[28px]">
              {t('events.title', 'Eventos')}
            </h1>
            <p className="mt-1 mb-0 text-[13.5px] leading-snug text-[var(--events-quiet)]">
              {t('events.subtitle', 'Descubre y asiste a las actividades de los campus UDP')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateEvent}
            className="events-btn-primary ui-press inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 px-3.5 text-[13px]"
          >
            <Plus size={15} strokeWidth={2.3} aria-hidden="true" />
            <span>{t('events.createEventShort', 'Crear')}</span>
          </button>
        </div>

        {isLoading && (
          <div
            role="status"
            className="flex h-64 items-center justify-center text-[13.5px] font-medium text-[var(--events-quiet)]"
          >
            {t('common.loading')}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex h-64 items-center justify-center text-[13.5px] font-medium text-[var(--events-red)]"
          >
            {t('common.error')}
          </div>
        )}

        {!isLoading && !error && (
          <>
            {/* Marcar asistencia no es anónimo: se aclara una sola vez, con bajo
                ruido visual, porque también administración puede consultar la lista. */}
            {userId && (
              <p className="mb-5 m-0 text-[12.5px] leading-snug text-[var(--events-quiet)]">
                {t(
                  'events.rsvpVisibility',
                  'Al marcar “Asistiré” o “Me interesa”, quien organiza y administración pueden ver tu nombre.',
                )}
              </p>
            )}

            {/* Filtro por facultad arriba de las pestañas de fecha (igual que el
                canal en Foro: primero el lugar, luego el rango temporal). */}
            <div className="mb-3 flex items-center gap-2">
              <CustomSelect
                options={facultyOptions}
                value={facultyFilter}
                onChange={setFacultyFilter}
                searchable
                searchPlaceholder={t('events.searchFaculty', 'Buscar facultad…')}
                className="w-full sm:w-auto sm:min-w-[290px] sm:max-w-sm"
                buttonClassName="!h-9 !rounded-full !border-[var(--events-line)] !bg-[var(--events-surface)] !px-3.5 !text-[12.5px] !font-medium !text-[var(--events-ink)] !shadow-none"
              />
              {facultyFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFacultyFilter('all')}
                  aria-label={t('events.clearFaculty', 'Ver todas las facultades')}
                  title={t('events.clearFaculty', 'Ver todas las facultades')}
                  className="events-icon-btn ui-press shrink-0 border-0 bg-transparent"
                >
                  <X size={15} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Pestañas de rango + salto a fecha: botón de calendario fijo fuera
                del scroll horizontal. */}
            <div className="mb-5 flex items-end justify-between gap-3 border-b border-[var(--events-line)]">
              <div className="hide-scrollbar flex min-w-0 flex-1 items-center gap-5 overflow-x-auto">
                {pickedDay ? (
                  <button
                    type="button"
                    onClick={() => setPickedDay(null)}
                    title={t('events.clearDate', 'Quitar fecha')}
                    className="ui-press mb-2 inline-flex h-8 shrink-0 animate-scale-in cursor-pointer items-center gap-1.5 rounded-full bg-[var(--events-ink)] px-3 text-[12.5px] font-semibold text-[var(--events-paper)]"
                  >
                    {pickedDay.toLocaleDateString(i18n.language === 'en' ? 'en-US' : 'es-CL', {
                      day: 'numeric',
                      month: 'short',
                    })}
                    <X size={13} aria-hidden="true" />
                  </button>
                ) : (
                  RANGES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      aria-pressed={range === r.id}
                      onClick={() => setRange(r.id)}
                      className="events-tab"
                    >
                      {r.label}
                    </button>
                  ))
                )}
              </div>

              <button
                type="button"
                onClick={() => setCalendarOpen(true)}
                aria-label={t('events.goToDate', 'Ir a una fecha')}
                title={t('events.goToDate', 'Ir a una fecha')}
                className="events-icon-btn ui-press mb-1 shrink-0 border-0 bg-transparent sm:inline-flex sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-[12.5px] sm:font-medium"
              >
                <CalendarDays size={16} aria-hidden="true" />
                <span className="hidden sm:inline">{t('events.goToDate', 'Ir a una fecha')}</span>
              </button>
            </div>

            {/* En vivo: se muestra primero bajo los filtros; al elegir una fecha
                concreta en el calendario se oculta para responder solo a ese día. */}
            {liveEvents.length > 0 && !pickedDay && (
              <section className="mb-6">
                <h2 className="m-0 mb-2.5 flex items-center gap-2 text-[12.5px] font-semibold text-[var(--events-red)]">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 animate-pulse rounded-full bg-[var(--events-red)]"
                  />
                  <span>{t('events.liveNow', 'En vivo ahora')}</span>
                  <span className="font-medium opacity-75 tabular-nums">· {liveEvents.length}</span>
                </h2>
                <div className="flex flex-col gap-3">
                  {liveEvents.map((event) => (
                    <EventCard
                      key={event.id}
                      event={event}
                      userStatus={rsvpOf(event.id)}
                      scheduleCount={scheduleCounts[event.id] ?? 0}
                      now={now}
                      rsvpCount={rsvpCounts[event.id]}
                      isOrganizer={canSeeAttendees(event)}
                      onSelect={handleSelectEvent}
                      onRSVPChange={handleRSVPChange}
                      onShowAttendees={setAttendeesOf}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Agenda: sin segunda línea horizontal bajo las pestañas para no
                crear una franja vacía que parezca otra sección. */}
            {groups.length === 0 ? (
              <div className="mx-auto mt-6 flex max-w-md animate-fade-up flex-col items-center gap-2 px-6 py-14 text-center">
                <CalendarX2
                  size={34}
                  strokeWidth={1.4}
                  aria-hidden="true"
                  className="text-[var(--events-quiet)] opacity-55"
                />
                <h3 className="m-0 mt-1 text-[16px] font-semibold text-[var(--events-ink)]">
                  {t('events.noEventsTitle', 'No hay eventos por aquí')}
                </h3>
                <p className="m-0 text-[13.5px] text-[var(--events-quiet)]">
                  {pickedDay || range !== 'all' || facultyFilter !== 'all'
                    ? t('events.noEventsInRange', 'Prueba con otro rango de fechas o facultad.')
                    : t('events.noEventsDesc', '¡Crea el primero y aparecerá en el mapa!')}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                {groups.map((group) => (
                  <section key={dayKey(group.date)}>
                    <h2 className="events-label sticky top-0 z-10 -mx-5 m-0 mb-2 bg-[var(--events-paper)]/92 px-5 py-1.5 backdrop-blur-md">
                      <span>{groupLabel(group.date)}</span>
                      <span className="ml-1.5 font-medium opacity-70 tabular-nums">
                        · {group.items.length}
                      </span>
                    </h2>
                    <div className="flex flex-col gap-3">
                      {group.items.map((event) => (
                        <EventCard
                          key={event.id}
                          event={event}
                          userStatus={rsvpOf(event.id)}
                          scheduleCount={scheduleCounts[event.id] ?? 0}
                          now={now}
                          rsvpCount={rsvpCounts[event.id]}
                          isOrganizer={canSeeAttendees(event)}
                          onSelect={handleSelectEvent}
                          onRSVPChange={handleRSVPChange}
                          onShowAttendees={setAttendeesOf}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <EventCalendarDialog
        open={calendarOpen}
        onOpenChange={setCalendarOpen}
        events={facultyEvents}
        selectedDay={pickedDay}
        onSelectDay={setPickedDay}
      />

      <EventAttendeesDialog
        pinId={attendeesOf?.id ?? null}
        eventTitle={attendeesOf?.title ?? ''}
        onClose={() => setAttendeesOf(null)}
      />

      <PinUnavailableNotice
        open={showEventUnavailable}
        onClose={() => setShowEventUnavailable(false)}
        badge={t('events.unavailableBadge', 'Evento no disponible')}
        title={t('events.unavailableTitle', 'Este evento ya no está disponible')}
        body={t(
          'events.unavailableBody',
          'Puede haber terminado o haber sido retirado por su organizador o el equipo.',
        )}
      />
    </div>
  )
}
