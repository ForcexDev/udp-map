import { useTranslation } from 'react-i18next'
import type { Badge, UserBadge } from '@/shared/types/database'

interface BadgesGridProps {
  badges: Badge[]
  userBadges: UserBadge[]
  loading: boolean
}

export function BadgesGrid({ badges, userBadges, loading }: BadgesGridProps) {
  const { t, i18n } = useTranslation()

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--profile-red)] border-t-transparent" />
      </div>
    )
  }

  const sortedBadges = [...badges].sort((a, b) => {
    const aUnlocked = userBadges.some((ub) => ub.badge_id === a.id) ? 1 : 0
    const bUnlocked = userBadges.some((ub) => ub.badge_id === b.id) ? 1 : 0
    return bUnlocked - aUnlocked
  })

  return (
    <div className="px-5 pt-4 pb-8">
      <div className="mb-3">
        <h2 className="profile-label m-0">{t('profile.badges', 'Insignias')}</h2>
        <p className="mt-1 mb-0 text-[13px] text-[var(--profile-quiet)]">
          {t('profile.badgesDesc', 'Logros y reconocimientos en la comunidad')}
        </p>
      </div>

      <div className="divide-y divide-[var(--profile-line)] border-t border-[var(--profile-line)] sm:grid sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0">
        {sortedBadges.map((badge) => {
          const unlockedBadge = userBadges.find((ub) => ub.badge_id === badge.id)
          const isUnlocked = !!unlockedBadge
          const badgeName = i18n.language === 'en' ? badge.name_en : badge.name
          const badgeDesc = i18n.language === 'en' ? badge.description_en : badge.description

          return (
            <div
              key={badge.id}
              className="flex items-start gap-3.5 py-4 sm:border-b sm:border-[var(--profile-line)]"
            >
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  isUnlocked
                    ? 'bg-[var(--profile-red-soft)] text-[var(--profile-red)]'
                    : 'bg-[var(--profile-wash)] text-[var(--profile-quiet)] opacity-50'
                }`}
              >
                <svg
                  viewBox="0 0 32 36"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-6 w-6"
                  aria-hidden="true"
                >
                  <path
                    d="M16 1L2 7v10c0 8.3 5.9 16 14 18 8.1-2 14-9.7 14-18V7L16 1z"
                    fill="currentColor"
                    fillOpacity={isUnlocked ? 0.16 : 0.08}
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M16 7L8 10.5v6c0 4.15 2.95 8 8 9 5.05-1 8-4.85 8-9v-6L16 7z"
                    fill="currentColor"
                    fillOpacity={isUnlocked ? 0.28 : 0.12}
                  />
                  {isUnlocked && (
                    <path
                      d="M11.5 18l3 3 6-6"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3
                    className={`m-0 text-[15px] font-semibold leading-snug ${
                      isUnlocked
                        ? 'text-[var(--profile-ink)]'
                        : 'text-[var(--profile-quiet)]'
                    }`}
                  >
                    {badgeName}
                  </h3>
                  {isUnlocked && (
                    <span className="text-[11px] font-semibold text-[var(--profile-red)]">
                      {t('profile.badgeUnlocked', 'Obtenida')}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 mb-0 text-[13px] leading-snug text-[var(--profile-quiet)]">
                  {badgeDesc}
                </p>
                {isUnlocked && unlockedBadge.awarded_at && (
                  <p className="mt-1.5 mb-0 text-[11px] text-[var(--profile-quiet)] opacity-80 tabular-nums">
                    {t('profile.unlockedAt', 'Desbloqueada el')}:{' '}
                    {new Date(unlockedBadge.awarded_at).toLocaleDateString(i18n.language)}
                  </p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
