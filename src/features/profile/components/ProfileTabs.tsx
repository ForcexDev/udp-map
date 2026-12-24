import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import * as Tabs from '@radix-ui/react-tabs'

interface ProfileTabsProps {
  value: string
  onValueChange: (value: string) => void
  children: ReactNode
  hideLeaderboard?: boolean
  /** Solo en el perfil propio: qué eventos marcó uno no es de nadie más. */
  showEvents?: boolean
}

export function ProfileTabs({
  value,
  onValueChange,
  children,
  hideLeaderboard,
  showEvents,
}: ProfileTabsProps) {
  const { t } = useTranslation()

  return (
    <Tabs.Root value={value} onValueChange={onValueChange} className="mt-5">
      <Tabs.List className="hide-scrollbar flex gap-6 overflow-x-auto border-b border-[var(--profile-line)] px-5">
        <Tabs.Trigger value="reports" className="profile-tab">
          {t('profile.tabs.reports', 'Reportes')}
        </Tabs.Trigger>
        <Tabs.Trigger value="badges" className="profile-tab">
          {t('profile.tabs.badges', 'Insignias')}
        </Tabs.Trigger>
        {showEvents && (
          <Tabs.Trigger value="events" className="profile-tab">
            {t('profile.tabs.events', 'Eventos')}
          </Tabs.Trigger>
        )}
        {!hideLeaderboard && (
          <Tabs.Trigger value="leaderboard" className="profile-tab">
            {t('profile.tabs.leaderboard', 'Clasificación')}
          </Tabs.Trigger>
        )}
      </Tabs.List>
      {children}
    </Tabs.Root>
  )
}
