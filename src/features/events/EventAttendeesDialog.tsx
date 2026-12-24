import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PublicProfileModal } from '@/features/profile/PublicProfileModal'
import { Check, Star } from 'lucide-react'
import { Dialog } from '@/shared/ui/Dialog'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'
import { useEventAttendees } from './useEvents'
import './events.css'

interface EventAttendeesDialogProps {
  /** El evento del que se pide la lista, o null para no pedir nada. */
  pinId: string | null
  eventTitle: string
  onClose: () => void
}

/**
 * Quién va a un evento, para quien lo organiza.
 *
 * Hasta el 2026-08-26 esta lista no la veía nadie: `event_rsvps` era legible por
 * cualquiera —el agujero SEC-007— y aun así la aplicación no la enseñaba en
 * ninguna parte. Ahora la tabla está cerrada y la lista sale de `event_attendees`,
 * que comprueba en la base que quien pregunta sea el autor del evento. Si no lo
 * es, esto no enseña una lista vacía: enseña el porqué.
 */
export function EventAttendeesDialog({ pinId, eventTitle, onClose }: EventAttendeesDialogProps) {
  const { t } = useTranslation()
  const [profileId, setProfileId] = useState<string | null>(null)
  const { data: attendees = [], isPending, error } = useEventAttendees(pinId)

  const going = attendees.filter((a) => a.status === 'going')
  const interested = attendees.filter((a) => a.status === 'interested')

  return (
    <>
      <Dialog
        open={pinId !== null}
        onOpenChange={(open) => !open && onClose()}
        title={t('events.attendeesTitle', 'Quién va')}
        description={eventTitle}
        contentClassName="events-shell !bg-[var(--events-paper)] border border-[var(--events-line)] sm:max-w-sm rounded-3xl shadow-2xl"
      >
        {error ? (
          <p role="alert" className="text-[13.5px] font-medium text-[var(--events-red)]">
            {isUserFacingDbError(error) ? dbErrorMessage(error) : t('common.error')}
          </p>
        ) : isPending ? (
          <p
            role="status"
            aria-live="polite"
            className="text-[13.5px] text-[var(--events-quiet)]"
          >
            {t('common.loading', 'Cargando…')}
          </p>
        ) : attendees.length === 0 ? (
          <p className="text-[13.5px] text-[var(--events-quiet)]">
            {t('events.attendeesEmpty', 'Todavía no se ha apuntado nadie.')}
          </p>
        ) : (
          <div className="flex flex-col gap-5">
            <Group
              icon={<Check size={13} aria-hidden="true" />}
              label={t('events.attendeesGoing', {
                count: going.length,
                defaultValue: `${going.length} van`,
              })}
              people={going}
              accent="text-[var(--events-red)]"
              onSelectPerson={setProfileId}
            />
            <Group
              icon={<Star size={13} aria-hidden="true" />}
              label={t('events.attendeesInterested', {
                count: interested.length,
                defaultValue: `${interested.length} interesados`,
              })}
              people={interested}
              accent="text-[var(--events-quiet)]"
              onSelectPerson={setProfileId}
            />
          </div>
        )}
      </Dialog>

      <PublicProfileModal userId={profileId} onClose={() => setProfileId(null)} />
    </>
  )
}

interface GroupProps {
  icon: React.ReactNode
  label: string
  people: { user_id: string; name: string | null; avatar_url: string | null }[]
  accent: string
  onSelectPerson: (userId: string) => void
}

function Group({ icon, label, people, accent, onSelectPerson }: GroupProps) {
  const { t } = useTranslation()
  if (people.length === 0) return null

  return (
    <section className="flex flex-col gap-1.5">
      <h3 className={`m-0 flex items-center gap-1.5 text-[12px] font-semibold ${accent}`}>
        {icon}
        {label}
      </h3>
      <ul className="m-0 list-none divide-y divide-[var(--events-line)] border-t border-[var(--events-line)] p-0">
        {people.map((person) => (
          <li key={person.user_id}>
            <button
              type="button"
              onClick={() => onSelectPerson(person.user_id)}
              className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 border-0 bg-transparent px-1 py-2 text-left transition-colors hover:bg-[var(--events-wash)]"
            >
              <UserAvatar
                name={person.name}
                src={person.avatar_url}
                className="h-7 w-7 shrink-0 text-[24px] ring-1 ring-[var(--events-line)]"
              />
              <span className="truncate text-[13.5px] font-medium text-[var(--events-ink)]">
                {person.name ?? t('common.noName', 'Sin nombre')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
