import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Download } from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import '@fontsource-variable/dm-sans'
import './walkthrough.css'
import { useUIStore } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { isIOSDevice, isStandaloneDisplay } from '@/shared/utils/pwa'
import { WelcomeArt, type SceneName } from './WelcomeArt'

export function TutorialModal() {
  const open = useUIStore((s) => s.tutorialOpen)
  const close = useUIStore((s) => s.closeTutorial)
  // Esperar al perfil evita apilar la bienvenida y el formulario de configuración.
  const busy = useAuthStore((s) => s.loading || s.user?.faculty_id === null)
  return open && !busy ? <Walkthrough close={close} /> : null
}

function Walkthrough({ close }: { close: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [backwards, setBackwards] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [standalone] = useState(isStandaloneDisplay)
  const [installed, setInstalled] = useState(false)
  const slides: { scene: SceneName; title: string; body: string }[] = [
    {
      scene: 'library',
      title: t('tutorial.title', 'Bienvenido a UDP Map'),
      body: t('tutorial.intro', 'Tu universidad en un solo mapa.'),
    },
    {
      scene: 'levels',
      title: t('tutorial.placesTitle', '¿Dónde queda mi sala?'),
      body: t(
        'tutorial.placesText',
        'Busca tu sala por código o elige un piso en la ficha de tu facultad.',
      ),
    },
    {
      scene: 'route',
      title: t('tutorial.routeTitle', 'Muévete por la UDP'),
      body: t('tutorial.routeText', 'Toca un pin y elige «Cómo llegar» para ver la ruta a pie.'),
    },
    {
      scene: 'events',
      title: t('tutorial.eventsTitle', '¿Qué está pasando?'),
      body: t(
        'tutorial.eventsText',
        'Explora los pines de comida y avisos. En Eventos puedes ver qué hay hoy.',
      ),
    },
    {
      scene: 'community',
      title: t('tutorial.communityTitle', 'Tú también construyes el mapa'),
      body: t(
        'tutorial.communityText',
        'Con tu cuenta UDP puedes publicar con el botón +, comentar y votar.',
      ),
    },
    {
      scene: 'pocket',
      title: t('tutorial.pocket', 'Siempre a mano'),
      body: standalone
        ? t(
            'tutorial.installedBody',
            'La app ya está en tu pantalla de inicio, lista para abrirla con un toque.',
          )
        : t(
            'tutorial.installBenefit',
            'Agrega UDP Map a tu pantalla de inicio para abrirlo con un toque.',
          ),
    },
  ]

  const last = step === slides.length - 1
  const { scene, title, body } = slides[step]
  function go(index: number) {
    if (index < 0 || index >= slides.length || index === step) return
    // Si el control enfocado desaparece, las flechas deben seguir en el diálogo.
    if (
      (index === 0 && document.activeElement?.matches('.welcome-back')) ||
      (index === slides.length - 1 && document.activeElement?.matches('.welcome-skip')) ||
      document.activeElement?.closest('.welcome-actions')
    ) {
      panel.current?.focus()
    }
    if (panel.current) panel.current.scrollTop = 0
    setBackwards(index < step)
    setStep(index)
  }

  function practice() {
    close()
    navigate('/mapa/tutorial')
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[4500] bg-sheet" />
        <Dialog.Content
          ref={panel}
          className="walkthrough"
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            panel.current?.focus()
          }}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return
            if (event.key === 'ArrowLeft') go(step - 1)
            if (event.key === 'ArrowRight') go(step + 1)
          }}
        >
          <div
            className="welcome-page"
            onTouchStart={(event) => {
              const finger = event.touches[0]
              touch.current =
                event.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null
            }}
            onTouchCancel={() => {
              touch.current = null
            }}
            onTouchEnd={(event) => {
              if (!touch.current) return
              const finger = event.changedTouches[0]
              const dx = finger.clientX - touch.current.x
              const dy = finger.clientY - touch.current.y
              touch.current = null
              if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4)
                go(step + (dx < 0 ? 1 : -1))
            }}
          >
            <header className="welcome-header">
              <button
                type="button"
                className="welcome-back"
                aria-label={t('common.back', 'Volver')}
                disabled={step === 0}
                onClick={() => go(step - 1)}
              >
                <ArrowLeft aria-hidden size={23} strokeWidth={1.8} />
              </button>
              {!last && (
                <Dialog.Close className="welcome-skip">{t('tutorial.skip', 'Omitir')}</Dialog.Close>
              )}
            </header>

            <div className="welcome-stage" data-backwards={backwards}>
              <div className="welcome-copy" aria-live="polite" aria-atomic="true">
                <span className="sr-only">
                  {t('tutorial.progress', {
                    current: step + 1,
                    total: slides.length,
                    defaultValue: 'Paso {{current}} de {{total}}',
                  })}
                </span>
                <Dialog.Title key={scene}>{title}</Dialog.Title>
                <Dialog.Description key={body}>{body}</Dialog.Description>
              </div>
              <WelcomeArt key={scene} scene={scene} />
            </div>

            <footer className="welcome-footer">
              {last && (
                <div className="welcome-actions">
                  {standalone || installed ? (
                    <p role="status" className="welcome-installed">
                      <CheckCircle2 size={17} aria-hidden />
                      {standalone
                        ? t('tutorial.alreadyInstalled', 'Ya tienes instalada UDP Map')
                        : t('tutorial.installed', '¡UDP Map instalada en tu dispositivo!')}
                    </p>
                  ) : (
                    <Install onAccepted={() => setInstalled(true)} />
                  )}
                  <button type="button" className="welcome-learn" onClick={practice}>
                    {t('tutorial.learn', 'Aprender a usarlo')}
                  </button>
                </div>
              )}
              <div className="welcome-nav">
                <div className="welcome-steps">
                  {slides.map((slide, i) => (
                    <button
                      key={slide.scene}
                      type="button"
                      aria-label={slide.title}
                      aria-current={i === step ? 'step' : undefined}
                      onClick={() => go(i)}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="welcome-next ui-press"
                  onClick={() => (last ? close() : go(step + 1))}
                >
                  {last ? t('tutorial.enter', 'Explorar mapa') : t('tutorial.next', 'Siguiente')}
                </button>
              </div>
            </footer>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Install({ onAccepted }: { onAccepted: () => void }) {
  const { t } = useTranslation()
  const [pending, setPending] = useState(false)
  const [guide, setGuide] = useState(false)
  const [hasPrompt, setHasPrompt] = useState(() => Boolean(window.__deferredPwaPrompt))

  useEffect(() => {
    const onPrompt = () => setHasPrompt(true)
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  // En iOS real no existe beforeinstallprompt; si el navegador sí lo entregó
  // (p. ej. DevTools en PC emulando iPhone), priorizamos la instalación nativa.
  const ios = isIOSDevice() && !hasPrompt
  async function install() {
    const prompt = window.__deferredPwaPrompt
    if (!prompt) {
      setGuide((value) => !value)
      return
    }
    // El navegador solo permite usar cada evento de instalación una vez.
    window.__deferredPwaPrompt = undefined
    setPending(true)
    try {
      await prompt.prompt()
      const choice = await prompt.userChoice
      if (choice.outcome === 'accepted') onAccepted()
    } catch {
      setGuide(true)
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      <button
        type="button"
        className="welcome-install"
        disabled={pending}
        onClick={install}
        aria-expanded={guide}
      >
        <Download size={18} aria-hidden />
        {ios
          ? t('tutorial.installIOS', 'Cómo instalar en iPhone')
          : t('tutorial.installAction', 'Instalar UDP Map')}
      </button>
      {guide && (
        <p role="status">
          {ios
            ? t(
                'tutorial.safariSteps',
                'En Safari, toca Compartir, elige «Agregar a inicio» y confirma con «Agregar».',
              )
            : t(
                'tutorial.installDesktopHint',
                'Busca la opción de instalar o agregar a la pantalla de inicio en el menú de tu navegador.',
              )}
        </p>
      )}
    </>
  )
}
