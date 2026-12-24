import { useTranslation } from 'react-i18next'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { FACULTIES } from '@/shared/data/campusData'
import type { Profile } from '@/shared/types/database'

interface LeaderboardTableProps {
  data: Profile[] | undefined
  currentUserId: string
  loading: boolean
  faculty: string
  onFacultyChange: (val: string) => void
  onViewProfile: (id: string) => void
}

export function LeaderboardTable({
  data,
  currentUserId,
  loading,
  faculty,
  onFacultyChange,
  onViewProfile,
}: LeaderboardTableProps) {
  const { t, i18n } = useTranslation()

  return (
    <div className="px-5 pt-4 pb-8">
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="profile-label m-0">{t('profile.leaderboard', 'Clasificación')}</h2>
          <p className="mt-1 mb-0 text-[13px] text-[var(--profile-quiet)]">
            {t('profile.leaderboardDesc', 'Estudiantes más activos por Karma')}
          </p>
        </div>

        <CustomSelect
          options={[
            { value: 'all', label: t('profile.globalLeaderboard', 'Global') },
            ...FACULTIES.filter(
              (f) => f.id !== 'deportes' && f.id !== 'dti' && f.id !== 'biblioteca',
            ).map((f) => ({
              value: f.id,
              label: i18n.language === 'en' ? f.name_en : f.name,
            })),
          ]}
          value={faculty}
          onChange={(val) => onFacultyChange(val)}
          className="w-full sm:w-auto sm:min-w-[210px]"
          buttonClassName="!h-10 !rounded-[14px] !border-[var(--profile-line)] !bg-[var(--profile-surface)] !text-[13px] !font-medium !text-[var(--profile-ink)] !shadow-none"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--profile-red)] border-t-transparent" />
        </div>
      ) : (
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--profile-line)] text-[12px] font-semibold text-[var(--profile-quiet)]">
              <th className="w-10 py-2.5 pl-3 pr-2 text-center">#</th>
              <th className="px-2 py-2.5">{t('profile.user', 'Usuario')}</th>
              <th className="whitespace-nowrap py-2.5 pl-2 pr-3 text-right">
                {t('profile.karma', 'Karma')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--profile-line)]">
            {data?.map((profile, idx) => {
              const isMe = profile.id === currentUserId
              const rank = idx + 1
              const rankClass =
                rank === 1
                  ? 'text-[var(--profile-red)] font-bold'
                  : rank <= 3
                    ? 'text-[var(--profile-ink)] font-semibold'
                    : 'text-[var(--profile-quiet)] font-medium'

              return (
                <tr key={profile.id} className={isMe ? '' : 'profile-row'}>
                  <td
                    className={`py-3 pl-3 pr-2 text-center text-[13px] tabular-nums ${rankClass} ${
                      isMe ? 'rounded-l-xl bg-[var(--profile-red-soft)]' : ''
                    }`}
                  >
                    {rank}
                  </td>
                  <td className={`px-2 py-3 ${isMe ? 'bg-[var(--profile-red-soft)]' : ''}`}>
                    <button
                      type="button"
                      onClick={() => onViewProfile(profile.id)}
                      className="flex min-w-0 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left text-[14px] font-semibold text-[var(--profile-ink)] hover:underline"
                    >
                      <UserAvatar
                        name={profile.name}
                        src={profile.avatar_url}
                        className="h-7 w-7 shrink-0 text-[24px] ring-1 ring-[var(--profile-line)]"
                      />
                      <span className="max-w-[145px] truncate sm:max-w-none">
                        {profile.name || t('comments.student', 'Estudiante UDP')}
                      </span>
                      {isMe && (
                        <span className="shrink-0 rounded-full bg-[var(--profile-red-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--profile-red)]">
                          {t('profile.you', 'Tú')}
                        </span>
                      )}
                    </button>
                  </td>
                  <td
                    className={`whitespace-nowrap py-3 pl-2 pr-3 text-right text-[14px] font-semibold text-[var(--profile-ink)] tabular-nums ${
                      isMe ? 'rounded-r-xl bg-[var(--profile-red-soft)]' : ''
                    }`}
                  >
                    {profile.karma}
                  </td>
                </tr>
              )
            })}
            {(!data || data.length === 0) && (
              <tr>
                <td
                  colSpan={3}
                  className="py-10 text-center text-[13px] text-[var(--profile-quiet)]"
                >
                  {t(
                    'profile.leaderboardEmpty',
                    'No hay usuarios registrados en esta clasificación.',
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  )
}
