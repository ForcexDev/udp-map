import type { ElementType } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BadgeCheck,
  Calendar as CalendarIcon,
  CalendarClock,
  Check,
  Clock,
  Film,
  Frame,
  GraduationCap,
  Images,
  Mic,
  MapPin,
  Music,
  Sparkles,
  Store,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react'
import type { Pin } from '@/shared/types/database'
import { categoryById, FACULTIES } from '@/shared/data/campusData'
import { eventPhase } from '@/shared/utils/eventState'
import { RSVP_PUBLIC_THRESHOLD, type EventRsvpCount } from './api'

const EVENT_ICONS: Record<string, ElementType> = {
  charla: Mic,
  feria: Store,
  taller: Wrench,
  'deporte-evento': Trophy,
  exposicion: Frame,
  cine: Film,
  cultura: Music,
  fiesta: Sparkles,
  // Conservado para eventos históricos creados antes de pasar ayudantía a reporte.
  ayudantia: GraduationCap,
}

interface EventCardProps {
  event: Pin
  userStatus: 'going' | 'interested' | null
  scheduleCount: number
  now: number
  /** Conteo agregado del evento. Ausente mientras la consulta va en camino. */
  rsvpCount?: EventRsvpCount
  /** Quien lo creó ve el número siempre y puede abrir la lista de nombres. */
  isOrganizer: boolean
  onSelect: (pin: Pin) => void
  onRSVPChange: (pinId: string, status: 'going' | 'interested' | null) => void
  onShowAttendees: (pin: Pin) => void
}

export function EventCard({
  event,
  userStatus,
  scheduleCount,
  now,
  rsvpCount,
  isOrganizer,
  onSelect,
  onRSVPChange,
  onShowAttendees,
}: EventCardProps) {
  const { t, i18n } = useTranslation()

  const cat = categoryById(event.category_id)
  const Icon = cat ? (EVENT_ICONS[cat.id] ?? CalendarIcon) : CalendarIcon
  const phase = eventPhase(event.starts_at, event.ends_at, now)

  const faculty = event.faculty_id ? FACULTIES.find((f) => f.id === event.faculty_id) : null
  const facultyName = faculty ? (i18n.language === 'en' ? faculty.name_en : faculty.name) : null

  // Quien organiza ve el número exacto siempre, porque para preparar algo el 2
  // también sirve. En público hay un umbral: a la escala de la UDP van a
  // abundar los eventos con números bajos, y "2 personas van" dice "esto no le
  // importa a nadie" mucho más fuerte que no decir nada. Ver RSVP_PUBLIC_THRESHOLD.
  const totalRsvp = (rsvpCount?.going ?? 0) + (rsvpCount?.interested ?? 0)
  const showRsvp = isOrganizer ? totalRsvp > 0 : totalRsvp >= RSVP_PUBLIC_THRESHOLD

  // 24 h siempre, respetando idioma para la convención regional.
  const locale = i18n.language === 'en' ? 'en-US' : 'es-CL'
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false })
  const accent = cat?.color ?? '#c62030'
  const photos = event.pin_photos ?? []
  const coverPhoto = photos[0]?.url

  return (
    // role="button" y no <button>: la tarjeta contiene otros controles y no se
    // pueden anidar botones. El aria-label evita que su nombre accesible
    // absorba el texto de esos controles.
    <div
      role="button"
      tabIndex={0}
      aria-label={event.title}
      onClick={() => onSelect(event)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(event)
        }
      }}
      className={`group flex cursor-pointer flex-col gap-3 rounded-2xl border bg-[var(--events-surface)] p-4 transition-colors animate-fade-up hover:border-[var(--events-ink)]/20 ${
        phase === 'live' ? 'border-[var(--events-red)]/40' : 'border-[var(--events-line)]'
      }`}
    >
      {coverPhoto && (
        <div className="relative aspect-[16/9] max-h-[210px] w-full overflow-hidden rounded-xl bg-[var(--events-wash)]">
          <img
            src={coverPhoto}
            alt={event.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
          {photos.length > 1 && (
            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              <Images size={11} aria-hidden="true" />
              <span className="tabular-nums">{photos.length}</span>
            </span>
          )}
        </div>
      )}

      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
          style={{ backgroundColor: `${accent}1A`, color: accent }}
        >
          <Icon size={17} strokeWidth={1.9} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="m-0 min-w-0 flex-1 text-left text-[15.5px] font-semibold leading-snug tracking-[-0.015em] text-[var(--events-ink)] transition-colors group-hover:text-[var(--events-red)]">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onSelect(event)
                }}
                className="cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-inherit"
              >
                {event.title}
              </button>
            </h3>

            {(phase === 'live' || event.is_official || event.verifier_entity_name) && (
              <div className="flex shrink-0 items-center gap-2 pt-0.5">
                {phase === 'live' && (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--events-red)]">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--events-red)]"
                    />
                    {t('events.live', 'En vivo')}
                  </span>
                )}
                {event.is_official ? (
                  <span className="rounded-full bg-[var(--events-wash)] px-2 py-0.5 text-[11px] font-semibold text-[var(--events-ink)]">
                    {t('events.official', 'Oficial')}
                  </span>
                ) : event.verifier_entity_name ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-100/80 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-950/50 dark:text-sky-200">
                    <BadgeCheck size={12} aria-hidden="true" />
                    {t('pin.verifiedBadge', 'Verificado')}
                  </span>
                ) : null}
              </div>
            )}
          </div>

          <div className="mt-1.5 flex flex-col gap-1 text-[12.5px] text-[var(--events-quiet)]">
            {event.starts_at && (
              <div className="flex items-center gap-1.5">
                <Clock size={13} aria-hidden="true" className="shrink-0 opacity-80" />
                <span className="tabular-nums">
                  {time(event.starts_at)}
                  {event.ends_at && ` – ${time(event.ends_at)}`}
                </span>
              </div>
            )}
            {facultyName && (
              <div className="flex items-center gap-1.5">
                <MapPin size={13} aria-hidden="true" className="shrink-0 opacity-80" />
                <span className="truncate">{facultyName}</span>
              </div>
            )}
            {showRsvp && (
              <div className="flex items-center gap-1.5">
                <Users size={13} aria-hidden="true" className="shrink-0 opacity-80" />
                {isOrganizer ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onShowAttendees(event)
                    }}
                    className="cursor-pointer border-0 bg-transparent p-0 font-semibold text-[var(--events-red)] hover:underline"
                  >
                    {t('events.attendeesGoing', {
                      count: rsvpCount?.going ?? 0,
                      defaultValue: `${rsvpCount?.going ?? 0} van`,
                    })}
                    {(rsvpCount?.interested ?? 0) > 0 &&
                      ` · ${t('events.attendeesInterested', {
                        count: rsvpCount?.interested ?? 0,
                        defaultValue: `${rsvpCount?.interested ?? 0} interesados`,
                      })}`}
                  </button>
                ) : (
                  <span className="tabular-nums">
                    {t('events.attendeesPublic', {
                      count: totalRsvp,
                      defaultValue: `${totalRsvp} personas apuntadas`,
                    })}
                  </span>
                )}
              </div>
            )}
            {scheduleCount > 0 && (
              <div className="flex items-center gap-1.5">
                <CalendarClock size={13} aria-hidden="true" className="shrink-0 opacity-80" />
                <span className="tabular-nums">
                  {t('pin.schedule', 'Programa')} ·{' '}
                  {t('pin.scheduleBlocks', {
                    count: scheduleCount,
                    defaultValue: `${scheduleCount} bloques`,
                  })}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex gap-2 border-t border-[var(--events-line)] pt-3">
        <button
          type="button"
          aria-pressed={userStatus === 'going'}
          data-variant="going"
          data-active={userStatus === 'going'}
          onClick={(e) => {
            e.stopPropagation()
            onRSVPChange(event.id, userStatus === 'going' ? null : 'going')
          }}
          className="events-rsvp-btn ui-press border-0"
        >
          {userStatus === 'going' && (
            <Check size={14} aria-hidden="true" className="animate-scale-in" />
          )}
          {t('events.rsvpGoing', 'Asistiré')}
        </button>
        <button
          type="button"
          aria-pressed={userStatus === 'interested'}
          data-variant="interested"
          data-active={userStatus === 'interested'}
          onClick={(e) => {
            e.stopPropagation()
            onRSVPChange(event.id, userStatus === 'interested' ? null : 'interested')
          }}
          className="events-rsvp-btn ui-press border-0"
        >
          {userStatus === 'interested' && (
            <Check size={14} aria-hidden="true" className="animate-scale-in" />
          )}
          {t('events.rsvpInterested', 'Me interesa')}
        </button>
      </div>
    </div>
  )
}
