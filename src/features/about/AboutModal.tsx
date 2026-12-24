import * as RadixDialog from '@radix-ui/react-dialog'
import { Github, Linkedin, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import '@fontsource-variable/dm-sans'
import '@/features/map/walkthrough.css'
import { useUIStore } from '@/shared/stores/uiStore'
import { AboutDogArt } from '@/features/map/WelcomeArt'

const TEAM = [
  {
    name: 'Ezequiel Morales',
    handle: 'ForcexDev',
    github: 'https://github.com/ForcexDev',
    linkedin: 'https://www.linkedin.com/in/ezequielleandromorales/',
  },
  {
    name: 'Gabriel Gonzalez',
    handle: 'nuggetnuclear',
    github: 'https://github.com/nuggetnuclear',
    linkedin: 'https://www.linkedin.com/in/gabrielgonzalezl/',
  },
  {
    name: 'Maximiliano Solorza',
    handle: 'maxxee1',
    github: 'https://github.com/maxxee1',
    linkedin: 'https://www.linkedin.com/in/maximilianosolorza/',
  },
] as const

export function AboutModal() {
  const { t } = useTranslation()
  const open = useUIStore((s) => s.aboutOpen)
  const close = useUIStore((s) => s.closeAbout)
  const openTutorial = useUIStore((s) => s.openTutorial)

  const handleOpenWelcome = () => {
    close()
    openTutorial()
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && close()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/45 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-7 pb-6 pt-5 premium-shadow animate-scale-in focus:outline-none">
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

          <div className="mt-2 text-center">
            <AboutDogArt />
            <RadixDialog.Title className="about-title mt-3 text-balance">
              {t('about.title', 'Sobre nosotros')}
            </RadixDialog.Title>
            <RadixDialog.Description className="about-muted mx-auto mt-2.5 max-w-[34ch] text-[15px] leading-relaxed text-balance">
              {t(
                'about.body',
                'UDP Map es una iniciativa creada para ayudar a la comunidad UDP a explorar sus campus, compartir información y mantenerse conectada.',
              )}
            </RadixDialog.Description>
          </div>

          <div className="about-divider mt-7 border-t">
            <ul className="m-0 list-none p-0">
              {TEAM.map((member) => (
                <li
                  key={member.handle}
                  className="about-divider flex items-center justify-between gap-3 border-b py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold leading-tight">
                      {member.name}
                    </p>
                    <p className="about-muted mt-0.5 truncate text-[13px]">@{member.handle}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <a
                      href={member.github}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${member.name} en GitHub`}
                      className="about-icon-link grid h-9 w-9 place-items-center rounded-full ui-press"
                    >
                      <Github size={17} strokeWidth={1.8} aria-hidden />
                    </a>
                    <a
                      href={member.linkedin}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${member.name} en LinkedIn`}
                      className="about-icon-link grid h-9 w-9 place-items-center rounded-full ui-press"
                    >
                      <Linkedin size={17} strokeWidth={1.8} aria-hidden />
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <footer className="mt-5 flex items-center justify-between gap-3 text-[13px]">
            <span className="about-muted tabular-nums">v{__APP_VERSION__}</span>
            <button
              type="button"
              onClick={handleOpenWelcome}
              className="about-action cursor-pointer font-semibold ui-press"
            >
              {t('about.viewWelcome', 'Ver bienvenida')}
            </button>
          </footer>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
