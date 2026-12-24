import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Download,
  ArrowLeft,
  ArrowRight,
  Share,
  PlusSquare,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import './walkthrough.css'
import { useUIStore } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { isIOSDevice, isStandaloneDisplay } from '@/shared/utils/pwa'

export function TutorialModal() {
  const open = useUIStore((s) => s.tutorialOpen)
  const close = useUIStore((s) => s.closeTutorial)
  // Si el usuario necesita completar su perfil (ProfileSetupModal abierto),
  // el tutorial se esconde para no apilar dos modales encima. Se verá cuando
  // el setup termine y faculty_id deje de ser null.
  const user = useAuthStore((s) => s.user)
  const needsSetup = !!user && user.faculty_id === null
  const effectiveOpen = open && !needsSetup

  return effectiveOpen ? <Walkthrough close={close} /> : null
}

function Walkthrough({ close }: { close: () => void }) {
  const { t } = useTranslation()
  const showToast = useUIStore((s) => s.showToast)
  const [step, setStep] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [isStandalone, setIsStandalone] = useState(isStandaloneDisplay)
  const [showSafariGuide, setShowSafariGuide] = useState(false)
  const isIOS = isIOSDevice()
  const slides = [
    { photo: 'biblioteca', title: t('tutorial.title'), body: t('tutorial.intro') },
    { photo: 'patio', title: t('tutorial.placesTitle'), body: t('tutorial.placesText') },
    { photo: 'sociales', title: t('tutorial.routeTitle'), body: t('tutorial.routeText') },
    { photo: 'galeria', title: t('tutorial.communityTitle'), body: t('tutorial.communityText') },
    {
      photo: 'fachada',
      title: t('tutorial.pocket'),
      body: isStandalone ? t('tutorial.installedAlready') : t('tutorial.installBenefit'),
    },
  ]
  const last = step === slides.length - 1
  function go(index: number) {
    panel.current?.scrollTo(0, 0)
    setShowSafariGuide(false)
    setStep(Math.max(0, Math.min(slides.length - 1, index)))
  }

  const handleInstallClick = async () => {
    const promptEvent = window.__deferredPwaPrompt

    if (promptEvent) {
      try {
        await promptEvent.prompt()
        const choice = await promptEvent.userChoice
        if (choice.outcome === 'accepted') {
          window.__deferredPwaPrompt = undefined
          setIsStandalone(true)
          showToast(t('tutorial.installed', '¡UDP Map instalada en tu dispositivo!'))
        }
      } catch (err) {
        console.error('Error abriendo instalador PWA', err)
      }
    } else if (isIOS) {
      setShowSafariGuide((prev) => !prev)
    } else {
      showToast(
        t(
          'tutorial.installDesktopHint',
          'En Chrome/Edge: haz clic en el icono “Instalar” (⊕) en la barra de direcciones o en el menú de opciones.',
        ),
      )
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[4500] bg-[#0b1524]" />
        <Dialog.Content
          ref={panel}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            panel.current?.focus()
          }}
          className="walkthrough"
          aria-describedby={undefined}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') go(step - 1)
            if (e.key === 'ArrowRight') go(step + 1)
          }}
        >
          <div
            className="walkthrough-layout"
            onTouchStart={(e) => {
              const finger = e.touches[0]
              touch.current =
                e.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null
            }}
            onTouchEnd={(e) => {
              if (!touch.current) return
              const finger = e.changedTouches[0]
              const dx = finger.clientX - touch.current.x
              if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(finger.clientY - touch.current.y))
                go(step + (dx < 0 ? 1 : -1))
              touch.current = null
            }}
          >
            <div className="walkthrough-photo" aria-hidden="true">
              {slides.map(({ photo }, i) => (
                <img
                  key={photo}
                  alt=""
                  src={`/portada-${photo}.jpg`}
                  fetchPriority={i === 0 ? 'high' : 'auto'}
                  className={i === step ? 'active' : ''}
                />
              ))}
            </div>
            <Dialog.Close
              aria-label={t('common.close')}
              className="grid size-11 cursor-pointer place-items-center self-end -mr-1.5 rounded-full group"
            >
              <span className="grid size-7 place-items-center rounded-full bg-black/40 group-hover:bg-black/60">
                <X size={16} />
              </span>
            </Dialog.Close>
            <div className="walkthrough-copy">
              <div aria-live="polite" aria-atomic="true">
                <Dialog.Title key={step} className="animate-fade-up">
                  {slides[step].title}
                </Dialog.Title>
                <p className="mt-4 text-pretty max-w-[43ch] text-[clamp(1rem,2.1vh,1.2rem)] leading-relaxed text-white/90">
                  {slides[step].body}
                </p>
              </div>
              {last && !isStandalone && (
                <>
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    aria-expanded={isIOS ? showSafariGuide : undefined}
                    className="mt-5 min-h-14 w-full rounded-xl bg-white text-[#0b1524] text-base font-bold flex justify-center items-center gap-2 px-4 py-3 cursor-pointer hover:bg-stone-100 ui-press"
                  >
                    <Download size={20} strokeWidth={2.5} />
                    <span>
                      {isIOS
                        ? t('tutorial.installIOS', 'Ver cómo instalar en iPhone')
                        : t('tutorial.installAction', 'Instalar aplicación')}
                    </span>
                    {isIOS &&
                      (showSafariGuide ? <ChevronUp size={14} /> : <ChevronDown size={14} />)}
                  </button>

                  {/* Visual Step-by-Step Tutorial for iPhone/Safari */}
                  {isIOS && showSafariGuide && (
                    <div className="py-3 text-sm flex flex-col gap-2">
                      <div className="flex items-center gap-1.5 font-extrabold ">
                        <span>
                          {t('tutorial.safariSteps', 'Pasos para instalar en Safari (iPhone):')}
                        </span>
                      </div>
                      <ol className="flex flex-col gap-1.5 font-medium text-sm">
                        <li className="flex items-center gap-2">
                          <span className="w-4 h-4 rounded-full bg-white/15 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                            1
                          </span>
                          <span>
                            {t('tutorial.safariStep1Before', 'Toca el botón')}{' '}
                            <strong>
                              {t('tutorial.safariStep1Action', 'Compartir')}{' '}
                              <Share size={13} className="inline text-white" />
                            </strong>{' '}
                            {t('tutorial.safariStep1After', 'en Safari.')}
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-4 h-4 rounded-full bg-white/15 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                            2
                          </span>
                          <span>
                            {t('tutorial.safariStep2Before', 'Desliza y selecciona')}{' '}
                            <strong>
                              “{t('tutorial.safariStep2Action', 'Agregar a inicio')}”{' '}
                              <PlusSquare size={13} className="inline text-white" />
                            </strong>
                            .
                          </span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="w-4 h-4 rounded-full bg-white/15 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                            3
                          </span>
                          <span>
                            {t('tutorial.safariStep3Before', 'Toca')}{' '}
                            <strong>“{t('tutorial.safariStep3Action', 'Agregar')}”</strong>{' '}
                            {t('tutorial.safariStep3After', 'en la esquina superior derecha.')}
                          </span>
                        </li>
                      </ol>
                    </div>
                  )}
                </>
              )}
            </div>
            <footer className="walkthrough-controls">
              <div className="flex gap-1.5">
                {slides.map(({ title }, i) => (
                  <button
                    key={title}
                    type="button"
                    aria-label={title}
                    aria-current={i === step ? 'step' : undefined}
                    onClick={() => go(i)}
                    className="group flex h-12 flex-1 items-center cursor-pointer"
                  >
                    <span
                      className={`h-[3px] w-full rounded-full group-hover:bg-white ${i <= step ? 'bg-white' : 'bg-white/30'}`}
                    />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  className="flex h-14 min-w-20 items-center gap-1.5 text-base font-semibold cursor-pointer"
                  onClick={() => (step ? go(step - 1) : close())}
                >
                  {step > 0 && <ArrowLeft size={18} />}{' '}
                  {step ? t('common.back') : t('tutorial.skip')}
                </button>
                <button
                  type="button"
                  className="ui-press flex h-14 flex-1 items-center justify-center gap-3 rounded-xl bg-[#d1232a] text-base font-bold hover:bg-[#b51c25] cursor-pointer"
                  onClick={() => (last ? close() : go(step + 1))}
                >
                  {last ? t('tutorial.enter') : t('tutorial.next')} <ArrowRight size={19} />
                </button>
              </div>
            </footer>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
