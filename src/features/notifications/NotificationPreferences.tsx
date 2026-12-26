import { useMemo, useState } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, Check, ChevronDown } from 'lucide-react'

import type { Faculty, NotificationPreference } from '@/shared/types/database'
import { useAuthStore } from '@/features/auth/authStore'
import { shortFacultyLabel, useFaculties } from '@/shared/data/facultyStore'
import { localizedName } from '@/shared/utils/localized'
import { Switch } from '@/shared/ui/Switch'
import { notificationLook } from './notificationMeta'
import {
  ALL_EVENT_FACULTIES,
  TUNABLE_CATEGORIES,
  checkedEventFaculties,
  eventFacultyScopeMode,
  fetchNotificationPreferences,
  preferenceFor,
  setNotificationPreference,
  toggleEventFacultySelection,
} from './preferencesApi'

// ─────────────────────────────────────────────────────────────────────────────
// "Qué avisos quiero".
//
// Dos columnas y no una: la categoría dice de qué es el aviso y el canal por
// dónde llega. Se puede querer verlo en la app sin que suene el teléfono a las
// once de la noche, y con un solo interruptor eso no se puede decir.
//
// Para `events_verified`, además se puede elegir qué facultades y espacios
// (Biblioteca Nicanor Parra, Sociales, FIC, etc.) disparan esos avisos: por
// defecto sigue la facultad del perfil, pero se puede abrir a todo el campus o
// armar una selección a medida.
// ─────────────────────────────────────────────────────────────────────────────

function formatScopeSummary(
  facultyIds: readonly string[] | null | undefined,
  ownFacultyId: string | null,
  faculties: Faculty[],
  language: string,
  t: TFunction,
): string {
  const mode = eventFacultyScopeMode(facultyIds)
  const labelFor = (id: string) => {
    const match = faculties.find((f) => f.id === id)
    return match ? shortFacultyLabel(localizedName(match, language)) : id
  }

  if (mode === 'all') {
    return t('notifications.eventScopeAll', 'Todo el campus')
  }

  if (mode === 'own') {
    const ownLabel = ownFacultyId ? labelFor(ownFacultyId) : null
    const base = t('notifications.eventScopeOwn', 'Solo mi facultad')
    return ownLabel ? `${base} · ${ownLabel}` : base
  }

  const labels = (facultyIds ?? [])
    .filter((id) => id && id !== ALL_EVENT_FACULTIES)
    .map(labelFor)
  if (labels.length === 0) return t('notifications.eventScopeOwn', 'Solo mi facultad')
  if (labels.length <= 2) return labels.join(', ')
  return t('notifications.eventScopeMore', {
    names: labels.slice(0, 2).join(', '),
    count: labels.length - 2,
    defaultValue: `${labels.slice(0, 2).join(', ')} y ${labels.length - 2} más`,
  })
}

export function NotificationPreferences() {
  const { t, i18n } = useTranslation()
  const userId = useAuthStore((s) => s.user?.id)
  const ownFacultyId = useAuthStore((s) => s.user?.faculty_id ?? null)
  const admin = useAuthStore((s) => s.role === 'admin')
  const queryClient = useQueryClient()
  const faculties = useFaculties()
  const [scopeOpen, setScopeOpen] = useState(false)

  const sortedFaculties = useMemo(() => {
    const list = [...faculties].sort((a, b) =>
      shortFacultyLabel(localizedName(a, i18n.language)).localeCompare(
        shortFacultyLabel(localizedName(b, i18n.language)),
        i18n.language,
      ),
    )
    if (!ownFacultyId) return list
    const ownIdx = list.findIndex((f) => f.id === ownFacultyId)
    if (ownIdx <= 0) return list
    const [own] = list.splice(ownIdx, 1)
    list.unshift(own)
    return list
  }, [faculties, i18n.language, ownFacultyId])

  const {
    data: preferences = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['notification-preferences', userId],
    queryFn: () => (userId ? fetchNotificationPreferences(userId) : Promise.resolve([])),
    enabled: Boolean(userId),
  })

  const save = useMutation({
    mutationKey: ['notification-preferences', userId],
    scope: { id: `notification-preferences:${userId ?? 'anon'}` },
    mutationFn: (preference: NotificationPreference) =>
      userId ? setNotificationPreference(userId, preference) : Promise.resolve(),
    // Optimista y serializado: tocar varios chips seguidos responde al instante
    // y llega a la base en orden sin pisarse entre sí.
    onMutate: async (preference) => {
      await queryClient.cancelQueries({ queryKey: ['notification-preferences', userId] })
      const previous = queryClient.getQueryData<NotificationPreference[]>([
        'notification-preferences',
        userId,
      ])
      queryClient.setQueryData<NotificationPreference[]>(
        ['notification-preferences', userId],
        (list = []) => [
          ...list.filter((p) => p.category !== preference.category),
          preference.in_app ? preference : { ...preference, push: false },
        ],
      )
      return previous
    },
    onError: (_e, _v, previous) =>
      queryClient.setQueryData(['notification-preferences', userId], previous),
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ['notification-preferences', userId] }) <= 1) {
        void queryClient.invalidateQueries({ queryKey: ['notification-preferences', userId] })
      }
    },
  })

  const LABELS: Record<string, string> = {
    pins: t('notifications.filterPins', 'Mis pines'),
    forum: t('notifications.filterForum', 'Foro'),
    events: t('notifications.filterEvents', 'Eventos'),
    events_verified: t('notifications.prefEventsVerified', 'Eventos verificados'),
    profile: t('notifications.filterProfile', 'Perfil'),
    system: t('notifications.filterSystem', 'Avisos'),
  }

  const HINTS: Partial<Record<string, string>> = {
    events: t('notifications.prefEventsHint', 'Recordatorios si te apuntaste'),
    events_verified: t('notifications.prefEventsVerifiedHint', 'Nuevos verificados u oficiales'),
  }

  if (!userId) return null
  if (isLoading) return <p role="status">{t('notifications.loading')}</p>
  if (isError)
    return (
      <div role="alert">
        <p>{t('notifications.preferencesFailed')}</p>
        <button type="button" className="h-11 underline" onClick={() => void refetch()}>
          {t('notifications.retry')}
        </button>
      </div>
    )

  return (
    <div>
      <h4 className="text-sm font-semibold tracking-[-0.015em] text-stone-900 dark:text-stone-100">
        {t('notifications.preferences', 'Qué avisos quiero')}
      </h4>
      {save.isError && (
        <p className="mt-1.5 text-xs font-medium text-[#b91c2b] dark:text-[#ff7880]" role="alert">
          {save.error instanceof Error ? save.error.message : t('notifications.changeFailed')}
        </p>
      )}
      <div
        id="notif-prefs-panel"
        className="mt-3 border-t border-stone-900/10 dark:border-white/10"
      >
        <div className="flex items-center gap-2 pt-2.5 pb-1">
          <span className="min-w-0 flex-1" />
          <span className="w-11 shrink-0 text-center text-xs font-medium text-stone-500 dark:text-stone-400">
            {t('notifications.channelApp', 'App')}
          </span>
          <span className="w-11 shrink-0 text-center text-xs font-medium text-stone-500 dark:text-stone-400">
            {t('notifications.pushColumn', 'Push')}
          </span>
        </div>

        <ul className="m-0 list-none divide-y divide-stone-900/[0.06] p-0 dark:divide-white/[0.06]">
          {TUNABLE_CATEGORIES.map((category) => {
            const preference = preferenceFor(preferences, category)
            const look = notificationLook(category)
            const Icon = category === 'events_verified' ? BadgeCheck : look.icon
            const hint = HINTS[category]
            const isVerifiedEvents = category === 'events_verified'
            const scopeMode = isVerifiedEvents ? eventFacultyScopeMode(preference.faculty_ids) : null
            const checkedFaculties = isVerifiedEvents
              ? checkedEventFaculties(preference.faculty_ids, ownFacultyId)
              : null

            return (
              <li key={category} className="py-2.5">
                <div className="flex items-center gap-2">
                  <span className="shrink-0 text-stone-500 dark:text-stone-400" aria-hidden>
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-stone-800 dark:text-stone-200">
                      {LABELS[category] ?? category}
                    </span>
                    {hint && (
                      <span className="block truncate text-[11.5px] font-normal text-stone-600 dark:text-stone-400">
                        {hint}
                      </span>
                    )}
                  </span>

                  <Switch
                    disabled={save.isPending}
                    checked={preference.in_app}
                    label={t('notifications.channelAppFor', {
                      category: LABELS[category],
                      defaultValue: `${LABELS[category]} en la app`,
                    })}
                    onChange={(on) => save.mutate({ ...preference, in_app: on })}
                  />
                  <Switch
                    checked={preference.push}
                    // Sin el aviso en la app no hay nada que mandar al teléfono.
                    // Se deshabilita en vez de dejar pulsar algo que la base va
                    // a rechazar.
                    disabled={save.isPending || !preference.in_app}
                    label={t('notifications.channelPushFor', {
                      category: LABELS[category],
                      defaultValue: `${LABELS[category]} al teléfono`,
                    })}
                    onChange={(on) => save.mutate({ ...preference, push: on })}
                  />
                </div>

                {isVerifiedEvents && preference.in_app && scopeMode && checkedFaculties && (
                  <div className="mt-2 pl-[23px]">
                    <button
                      type="button"
                      aria-expanded={scopeOpen}
                      aria-label={t(
                        'notifications.eventScopeToggle',
                        'Elegir facultades para eventos verificados',
                      )}
                      onClick={() => setScopeOpen((open) => !open)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-stone-900/10 bg-card px-3 py-2 text-left transition-colors hover:bg-stone-900/[0.03] dark:border-white/10 dark:bg-[#1b1f29] dark:hover:bg-white/[0.05]"
                    >
                      <span className="min-w-0 flex-1 truncate text-xs text-stone-600 dark:text-stone-400">
                        <span className="font-semibold text-stone-900 dark:text-stone-100">
                          {formatScopeSummary(
                            preference.faculty_ids,
                            ownFacultyId,
                            sortedFaculties,
                            i18n.language,
                            t,
                          )}
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-[#c62030] dark:text-[#ff666e]">
                        {scopeOpen
                          ? t('notifications.eventScopeDone', 'Listo')
                          : t('notifications.eventScopeEdit', 'Cambiar')}
                        <ChevronDown
                          size={13}
                          className={`transition-transform duration-150 ${scopeOpen ? 'rotate-180' : ''}`}
                          aria-hidden
                        />
                      </span>
                    </button>

                    {scopeOpen && (
                      <div className="mt-2 rounded-2xl border border-stone-900/10 bg-card p-3 dark:border-white/10 dark:bg-[#1b1f29]">
                        <div
                          className="grid grid-cols-2 gap-1.5"
                          role="group"
                          aria-label={t('notifications.eventScopeLabel', 'Facultades')}
                        >
                          <button
                            type="button"
                            aria-pressed={scopeMode === 'own'}
                            onClick={() => save.mutate({ ...preference, faculty_ids: null })}
                            className={`h-8 cursor-pointer rounded-full px-2.5 text-xs font-semibold transition-colors ${
                              scopeMode === 'own'
                                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                                : 'border border-stone-900/12 bg-transparent text-stone-700 hover:bg-stone-900/[0.04] dark:border-white/12 dark:text-stone-300 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            {t('notifications.eventScopeOwn', 'Solo mi facultad')}
                          </button>
                          <button
                            type="button"
                            aria-pressed={scopeMode === 'all'}
                            onClick={() =>
                              save.mutate({ ...preference, faculty_ids: [ALL_EVENT_FACULTIES] })
                            }
                            className={`h-8 cursor-pointer rounded-full px-2.5 text-xs font-semibold transition-colors ${
                              scopeMode === 'all'
                                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                                : 'border border-stone-900/12 bg-transparent text-stone-700 hover:bg-stone-900/[0.04] dark:border-white/12 dark:text-stone-300 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            {t('notifications.eventScopeAll', 'Todo el campus')}
                          </button>
                        </div>

                        {scopeMode === 'own' && !ownFacultyId && (
                          <p className="mt-2.5 text-[11.5px] leading-snug text-stone-600 dark:text-stone-400">
                            {t(
                              'notifications.eventScopeNoOwnHint',
                              'Sin facultad en tu perfil. Elige espacios abajo o activa Todo el campus.',
                            )}
                          </p>
                        )}

                        <div className="mt-2.5 border-t border-stone-900/[0.07] pt-2.5 dark:border-white/[0.07]">
                          <p className="text-[11.5px] font-medium text-stone-600 dark:text-stone-400">
                            {t('notifications.eventScopeCustomHint', 'O elige facultades y espacios')}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {sortedFaculties.map((faculty) => {
                              const checked = checkedFaculties.has(faculty.id)
                              const label = shortFacultyLabel(localizedName(faculty, i18n.language))
                              return (
                                <button
                                  key={faculty.id}
                                  type="button"
                                  aria-pressed={checked}
                                  onClick={() =>
                                    save.mutate({
                                      ...preference,
                                      faculty_ids: toggleEventFacultySelection(
                                        preference.faculty_ids,
                                        faculty.id,
                                        ownFacultyId,
                                      ),
                                    })
                                  }
                                  className={`inline-flex min-h-[30px] cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                                    checked
                                      ? 'border-[#c62030]/40 bg-[#c62030]/[0.09] text-[#a31826] dark:border-[#ff666e]/40 dark:bg-[#ff666e]/15 dark:text-[#ff8a90]'
                                      : scopeMode === 'all'
                                        ? 'border-stone-900/10 bg-transparent text-stone-500 hover:border-stone-900/20 hover:text-stone-800 dark:border-white/10 dark:text-stone-400 dark:hover:border-white/20 dark:hover:text-stone-200'
                                        : 'border-stone-900/12 bg-transparent text-stone-700 hover:bg-stone-900/[0.04] dark:border-white/12 dark:text-stone-300 dark:hover:bg-white/[0.06]'
                                  }`}
                                >
                                  {checked && <Check size={12} strokeWidth={2.5} aria-hidden />}
                                  <span>{label}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        {admin && (
          <p className="pb-3 pt-2 text-xs font-normal leading-relaxed text-stone-600 dark:text-stone-400">
            {t(
              'notifications.preferencesHint',
              'Los avisos de moderación no se pueden apagar: son trabajo del equipo.',
            )}
          </p>
        )}
      </div>
    </div>
  )
}
