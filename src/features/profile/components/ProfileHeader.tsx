import { useTranslation } from 'react-i18next'
import { ShieldAlert } from 'lucide-react'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { handleFromEmail, ROLE_COLORS } from '../utils'
import type { Role } from '@/shared/types/database'

interface ProfileHeaderProps {
  name: string | null
  email: string | null
  avatarUrl: string | null
  role: Role
  onEditProfile?: () => void
  onAdminPanel?: () => void
}

export function ProfileHeader({
  name,
  email,
  avatarUrl,
  role,
  onEditProfile,
  onAdminPanel,
}: ProfileHeaderProps) {
  const { t } = useTranslation()

  return (
    <div className="px-5 pt-4">
      <div className="flex items-center gap-4">
        <UserAvatar
          name={name}
          src={avatarUrl}
          className="h-[60px] w-[60px] shrink-0 text-[46px] ring-1 ring-[var(--profile-line)]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <p className="profile-heading m-0 truncate text-[20px] sm:text-[22px]">{name}</p>
            <span className={`shrink-0 text-[12px] font-semibold ${ROLE_COLORS[role]}`}>
              {t(`profile.roles.${role}`, role)}
            </span>
          </div>
          <p className="m-0 mt-0.5 truncate text-[13px] text-[var(--profile-quiet)]">
            {handleFromEmail(email, name)}
          </p>
        </div>
      </div>

      {(onEditProfile || onAdminPanel) && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {onEditProfile && (
            <button
              type="button"
              onClick={onEditProfile}
              className="profile-btn-ghost ui-press inline-flex h-9 cursor-pointer items-center justify-center px-4 text-[13px]"
            >
              {t('profile.editProfile', 'Editar perfil')}
            </button>
          )}
          {role === 'admin' && onAdminPanel && (
            <button
              type="button"
              onClick={onAdminPanel}
              className="profile-btn-primary ui-press inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 px-4 text-[13px]"
            >
              <ShieldAlert size={14} aria-hidden="true" />
              {t('profile.adminPanel', 'Panel admin')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
