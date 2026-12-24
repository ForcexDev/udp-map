import { localizedName } from '@/shared/utils/localized'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, CalendarCheck, Check, MapPin, Star } from 'lucide-react'
import type { Pin } from '@/shared/types/database'
import { FACULTIES } from '@/shared/data/campusData'
import { eventPhase } from '@/shared/utils/eventState'

// ─────────────────────────────────────────────────────────────────────────────
// "Mis eventos".
//
// docs/referencia/repositorio.md, eventos y perfil: hasta ahora pulsar "Asistiré" guardaba una fila y no
// cambiaba NADA en pantalla salvo el propio botón. Un botón que no deja rastro
// en ningún sitio tuyo se siente como que no hizo nada, y esa era la queja.
//
// Se parte en "por venir" y "ya pasaron" y no en una lista sola porque lo que
// se viene a mirar aquí es lo primero: qué tengo esta semana. Lo pasado se
// queda porque responde la otra pregunta que uno se hace —"¿fui a eso?"— y
// borrarlo no ahorraría nada.
// ─────────────────────────────────────────────────────────────────────────────

export interface MyEvent {
  pin: Pin
  status: 'going' | 'interested' | null
}

interface MyEventsListProps {
  events: MyEvent[]
  loading: boolean
  onViewOnMap: (pin: Pin) => void
}

/** Cuándo ocurre, en una línea. Sin año si es de este. */
function whenLabel(pin: Pin, lang: string): string {
  const iso = pin.starts_at ?? pin.created_at
  const date = new Date(iso)
  const esteAno = date.getFullYear() === new Date().getFullYear()
  return date.toLocaleDateString(lang === 'en' ? 'en-US' : 'es-CL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(esteAno ? {} : { year: 'numeric' }),
  })
}

export function MyEventsList({ events, loading, onViewOnMap }: MyEventsListProps) {
  const { t } = useTranslation()
  const now = Date.now()

  const { proximos, pasados } = useMemo(() => {
    const proximos: MyEvent[] = []
    const pasados: MyEvent[] = []
    for (const item of events) {
      // `eventPhase` es la misma regla que usa la agenda de Eventos. No se
      // reimplementa aquí: si cambia qué cuenta como "terminado", cambia en un
      // sitio y las dos pantallas siguen de acuerdo.
      const fase = eventPhase(item.pin.starts_at, item.pin.ends_at, now)
      if (fase === 'ended') pasados.push(item)
      else proximos.push(item)
    }
    const porFecha = (a: MyEvent, b: MyEvent) =>
      new Date(a.pin.starts_at ?? 0).getTime() - new Date(b.pin.starts_at ?? 0).getTime()
    return {
      proximos: proximos.sort(porFecha),
      // Los pasados al revés: lo más reciente primero, que es lo que se busca.
      pasados: pasados.sort((a, b) => porFecha(b, a)),
    }
  }, [events, now])

  if (loading) {
    return (
      <div className="flex items-center justify-center py-14">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--profile-red)] border-t-transparent" />
      </div>
    )
  }

  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
        <CalendarDays size={30} strokeWidth={1.4} className="text-[var(--profile-quiet)] opacity-55" />
        <p className="m-0 mt-1 text-[15px] font-semibold text-[var(--profile-ink)]">
          {t('profile.noEvents', 'Todavía no marcaste ningún evento')}
        </p>
        <p className="m-0 max-w-[19rem] text-[13px] leading-relaxed text-[var(--profile-quiet)]">
          {t(
            'profile.noEventsHint',
            'Cuando marques “Asistiré” o “Me interesa” en Eventos, aparecerán aquí.',
          )}
        </p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 px-5 pt-4 pb-8">
      {proximos.length > 0 && (
        <Section
          title={t('profile.eventsUpcoming', 'Por venir')}
          events={proximos}
          onViewOnMap={onViewOnMap}
          now={now}
        />
      )}
      {pasados.length > 0 && (
        <Section
          title={t('profile.eventsPast', 'Ya pasaron')}
          events={pasados}
          onViewOnMap={onViewOnMap}
          now={now}
          faded
        />
      )}
    </div>
  )
}

function Section({
  title,
  events,
  onViewOnMap,
  now,
  faded,
}: {
  title: string
  events: MyEvent[]
  onViewOnMap: (pin: Pin) => void
  now: number
  faded?: boolean
}) {
  const { t, i18n } = useTranslation()

  return (
    <section>
      <h3 className="profile-label m-0 mb-2">{title}</h3>
      <ul
        className={`m-0 list-none divide-y divide-[var(--profile-line)] border-t border-[var(--profile-line)] p-0 ${faded ? 'opacity-65' : ''}`}
      >
        {events.map(({ pin, status }) => {
          const faculty = pin.faculty_id ? FACULTIES.find((f) => f.id === pin.faculty_id) : null
          const live = eventPhase(pin.starts_at, pin.ends_at, now) === 'live'
          return (
            <li key={pin.id}>
              <button
                type="button"
                onClick={() => onViewOnMap(pin)}
                className="profile-row flex w-full cursor-pointer items-center gap-3.5 border-0 bg-transparent px-1 py-3.5 text-left"
              >
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                    status === 'going'
                      ? 'bg-[var(--profile-red-soft)] text-[var(--profile-red)]'
                      : 'bg-[var(--profile-wash)] text-[var(--profile-quiet)]'
                  }`}
                >
                  {status === 'going' ? (
                    <CalendarCheck size={17} aria-hidden="true" />
                  ) : (
                    <Star size={17} aria-hidden="true" />
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="min-w-0 truncate text-[15px] font-semibold text-[var(--profile-ink)]">
                      {pin.title}
                    </span>
                    {live && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[var(--profile-red)]">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full bg-[var(--profile-red)]"
                        />
                        {t('events.live', 'En vivo')}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-[var(--profile-quiet)]">
                    {whenLabel(pin, i18n.language)}
                    {faculty && ` · ${localizedName(faculty, i18n.language)}`}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-[12px] font-medium text-[var(--profile-quiet)]">
                    {status === 'going' ? (
                      <Check size={12} aria-hidden="true" />
                    ) : (
                      <Star size={12} aria-hidden="true" />
                    )}
                    {status === 'going'
                      ? t('events.rsvpGoing', 'Asistiré')
                      : t('events.rsvpInterested', 'Me interesa')}
                  </span>
                </span>

                <MapPin
                  size={15}
                  aria-hidden="true"
                  className="shrink-0 text-[var(--profile-quiet)] opacity-60"
                />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
