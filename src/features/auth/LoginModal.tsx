import * as RadixDialog from '@radix-ui/react-dialog'
import { GraduationCap, ShieldCheck, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { GoogleLogin } from '@react-oauth/google'
import '@/features/map/walkthrough.css'
import { useUIStore } from '@/shared/stores/uiStore'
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
    <RadixDialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && close()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-7 pb-7 pt-5 premium-shadow animate-scale-in focus:outline-none">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <img
                src="/favicon.svg"
                alt=""
                width={20}
                height={20}
                aria-hidden
                className="h-5 w-5 shrink-0 rounded-[5px]"
              />
              <span>UDP Map</span>
            </span>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-10 w-10 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={20} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          <div className="mt-4 text-center">
            <img
              src="/favicon.svg"
              alt=""
              width={48}
              height={48}
              aria-hidden
              className="mx-auto h-12 w-12 rounded-2xl shadow-xs"
            />
            <RadixDialog.Title className="about-title mt-4 text-balance">
              {t('auth.guestGateTitle')}
            </RadixDialog.Title>
            <RadixDialog.Description className="about-muted mx-auto mt-2.5 max-w-[32ch] text-[14.5px] leading-relaxed text-balance">
              {t('auth.guestGateBody')}
            </RadixDialog.Description>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            {isSupabaseConfigured ? (
              <div className="google-signin-slot py-1">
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
                  shape="pill"
                  size="large"
                  width="280"
                  theme="outline"
                  text="continue_with"
                />
              </div>
            ) : (
              <>
                <p className="about-muted mb-1 text-center text-xs font-medium">
                  {t('auth.demoMode')}
                </p>
                <button
                  type="button"
                  className="login-btn-primary ui-press"
                  onClick={() => {
                    signInDemo('student')
                    close()
                  }}
                >
                  <GraduationCap size={18} strokeWidth={1.9} aria-hidden />
                  {t('auth.demoStudent')}
                </button>
                <button
                  type="button"
                  className="login-btn-secondary ui-press"
                  onClick={() => {
                    signInDemo('admin')
                    close()
                  }}
                >
                  <ShieldCheck size={18} strokeWidth={1.9} aria-hidden />
                  {t('auth.demoAdmin')}
                </button>
              </>
            )}
          </div>

          <div className="about-divider mt-6 border-t pt-4">
            <p className="about-muted m-0 text-center text-xs leading-relaxed">
              {t('auth.onlyUdp')}
            </p>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
