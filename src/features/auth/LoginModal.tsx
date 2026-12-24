import { useTranslation } from 'react-i18next'
import { GraduationCap, ShieldCheck } from 'lucide-react'
import { Dialog } from '@/shared/ui/Dialog'
import { Button } from '@/shared/ui/Button'
import { useUIStore } from '@/shared/stores/uiStore'
import { GoogleLogin } from '@react-oauth/google'
import { useAuthStore } from './authStore'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { dbErrorMessage } from '@/shared/utils/dbError'

export function LoginModal() {
  const { t } = useTranslation()
  const open = useUIStore((s) => s.loginModalOpen)
  const close = useUIStore((s) => s.closeLoginModal)
  const signInWithIdToken = useAuthStore((s) => s.signInWithIdToken)
  const signInDemo = useAuthStore((s) => s.signInDemo)
  const user = useAuthStore((s) => s.user)
  const showToast = useUIStore((s) => s.showToast)

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && close()}
      title={t('auth.guestGateTitle')}
      description={t('auth.guestGateBody')}
    >
      <div className="flex flex-col gap-2.5">
        {isSupabaseConfigured ? (
          <div className="flex flex-col items-center justify-center py-2 gap-3">
            <GoogleLogin
              onSuccess={async (res) => {
                if (!res.credential) return
                try {
                  await signInWithIdToken(res.credential)
                  close()
                } catch (err) {
                  const message = dbErrorMessage(err)
                  showToast(
                    /mail\.udp\.cl/i.test(message) ? t('auth.onlyUdp') : t('common.error'),
                  )
                }
              }}
              onError={() => {
                console.error('Google Login Error')
                showToast(t('common.error'))
              }}
              useOneTap={!user}
              hosted_domain="mail.udp.cl"
              shape="rectangular"
              theme="outline"
              text="continue_with"
            />
          </div>
        ) : (
          <>
            <p className="text-xs font-medium text-stone-500 dark:text-stone-400">
              {t('auth.demoMode')}
            </p>
            <Button
              className="rounded-2xl bg-brand hover:bg-[#A82430] dark:hover:bg-[#C22B38] text-white font-semibold shadow-xs"
              onClick={() => {
                signInDemo('student')
                close()
              }}
            >
              <GraduationCap size={18} />
              {t('auth.demoStudent')}
            </Button>
            <Button
              variant="secondary"
              className="rounded-2xl font-semibold bg-subtle text-stone-700 hover:bg-stone-200 dark:text-stone-200 dark:hover:bg-white/[0.12]"
              onClick={() => {
                signInDemo('admin')
                close()
              }}
            >
              <ShieldCheck size={18} />
              {t('auth.demoAdmin')}
            </Button>
          </>
        )}
        <p className="mt-1 text-center text-xs text-stone-500 dark:text-stone-400">
          {t('auth.onlyUdp')}
        </p>
      </div>
    </Dialog>
  )
}
