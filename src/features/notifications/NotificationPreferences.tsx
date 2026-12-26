import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck } from 'lucide-react'

import type { NotificationPreference } from '@/shared/types/database'
import { useAuthStore } from '@/features/auth/authStore'
import { Switch } from '@/shared/ui/Switch'
import { notificationLook } from './notificationMeta'
import {
  TUNABLE_CATEGORIES,
  fetchNotificationPreferences,
  preferenceFor,
  setNotificationPreference,
} from './preferencesApi'

// ─────────────────────────────────────────────────────────────────────────────
// "Qué avisos quiero".
//
// Dos columnas y no una: la categoría dice de qué es el aviso y el canal por
// dónde llega. Se puede querer verlo en la app sin que suene el teléfono a las
// once de la noche, y con un solo interruptor eso no se puede decir.
// ─────────────────────────────────────────────────────────────────────────────

export function NotificationPreferences() {
  const { t } = useTranslation()
  const userId = useAuthStore((s) => s.user?.id)
  const admin = useAuthStore((s) => s.role === 'admin')
  const queryClient = useQueryClient()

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
    mutationFn: (preference: NotificationPreference) =>
      userId ? setNotificationPreference(userId, preference) : Promise.resolve(),
    // Optimista: son interruptores, y esperar a la red para que se muevan hace
    // que parezca que no responden.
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
    onSettled: () =>
      void queryClient.invalidateQueries({ queryKey: ['notification-preferences', userId] }),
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
    events_verified: t(
      'notifications.prefEventsVerifiedHint',
      'Nuevos verificados u oficiales de tu facultad',
    ),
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
      <h4 className="text-sm font-semibold">
        {t('notifications.preferences', 'Qué avisos quiero')}
      </h4>
      {save.isError && (
        <p className="text-sm" role="alert">
          {t('notifications.changeFailed')}
        </p>
      )}
      <div id="notif-prefs-panel" className="mt-3 border-t border-warm">
        <div className="flex items-center gap-2 pt-2.5 pb-1">
          <span className="min-w-0 flex-1" />
          <span className="w-11 shrink-0 text-center text-xs font-medium text-stone-500 dark:text-stone-400">
            {t('notifications.channelApp', 'App')}
          </span>
          <span className="w-11 shrink-0 text-center text-xs font-medium text-stone-500 dark:text-stone-400">
            {t('notifications.pushColumn', 'Push')}
          </span>
        </div>

        <ul className="m-0 list-none p-0">
          {TUNABLE_CATEGORIES.map((category) => {
            const preference = preferenceFor(preferences, category)
            const look = notificationLook(category)
            const Icon = category === 'events_verified' ? BadgeCheck : look.icon
            const hint = HINTS[category]
            return (
              <li key={category} className="flex items-center gap-2 py-2">
                <span className="shrink-0 text-stone-500 dark:text-stone-400">
                  <Icon size={15} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-stone-800 dark:text-stone-200">
                    {LABELS[category] ?? category}
                  </span>
                  {hint && (
                    <span className="block truncate text-[11.5px] font-normal text-stone-500 dark:text-stone-400">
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
              </li>
            )
          })}
        </ul>

        {admin && (
          <p className="pb-3 pt-1 text-xs font-normal leading-relaxed text-stone-500 dark:text-stone-400">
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
