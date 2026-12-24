import { useTranslation } from 'react-i18next'
import { UserRound } from 'lucide-react'
import { useUIStore } from '@/shared/stores/uiStore'
import '../profile.css'

export function GuestGate() {
  const { t } = useTranslation()
  const openLoginModal = useUIStore((s) => s.openLoginModal)

  return (
    <div className="profile-shell flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--profile-wash)]">
        <UserRound size={30} strokeWidth={1.6} className="text-[var(--profile-quiet)]" />
      </div>
      <div>
        <h1 className="profile-heading m-0 text-[24px]">
          {t('profile.title', 'Perfil')}
        </h1>
        <p className="mt-1.5 mb-0 max-w-xs text-[14px] leading-relaxed text-[var(--profile-quiet)]">
          {t('auth.guestGateBody', 'Inicia sesión para ver tu perfil.')}
        </p>
      </div>
      <button
        type="button"
        onClick={openLoginModal}
        className="profile-btn-primary ui-press mt-2 h-10 cursor-pointer px-7 text-[13px]"
      >
        {t('auth.signIn', 'Iniciar sesión')}
      </button>
    </div>
  )
}
