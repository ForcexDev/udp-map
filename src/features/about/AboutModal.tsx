import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import '@/features/map/walkthrough.css'
import { useUIStore } from '@/shared/stores/uiStore'
import { AboutDogArt } from '@/features/map/WelcomeArt'

function GithubIcon({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  )
}

function LinkedinIcon({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  )
}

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
                      <GithubIcon size={17} />
                    </a>
                    <a
                      href={member.linkedin}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${member.name} en LinkedIn`}
                      className="about-icon-link grid h-9 w-9 place-items-center rounded-full ui-press"
                    >
                      <LinkedinIcon size={17} />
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
