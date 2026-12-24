import { useTranslation } from 'react-i18next'
import { memberSince } from '../utils'

interface ProfileStatsLineProps {
  postCount: number
  karma: number
  createdAt: string | null | undefined
}

export function ProfileStatsLine({ postCount, karma, createdAt }: ProfileStatsLineProps) {
  const { t, i18n } = useTranslation()
  const sinceStr = memberSince(createdAt, i18n.language)

  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1.5 px-5 text-[13px] text-[var(--profile-quiet)]">
      <span>
        <b className="font-semibold text-[var(--profile-ink)] tabular-nums">{postCount}</b>{' '}
        {t('profile.posts', { count: postCount, defaultValue: 'publicaciones' })}
      </span>
      <span>
        <b className="font-semibold text-[var(--profile-red)] tabular-nums">{karma}</b>{' '}
        {t('profile.karma', 'Karma').toLowerCase()}
      </span>
      <span className="tabular-nums">
        {t('profile.memberSince', 'Miembro desde')} {sinceStr.toLowerCase()}
      </span>
    </div>
  )
}
