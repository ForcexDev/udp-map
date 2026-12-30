import * as RadixDialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import '@/features/map/walkthrough.css'
import { useUIStore } from '@/shared/stores/uiStore'
import { shortAppVersion } from '@/shared/utils/appVersion'

// ─────────────────────────────────────────────────────────────────────────────
// Modal editorial «Notas de versión» (`ReleaseNotesModal`).
//
// Accesible desde Ajustes → Ayuda y desde el enlace «Ver notas de versión» del
// aviso de actualización (`UpdatePrompt`). Comparte el lenguaje de papel, tinta
// y rojo UDP de `AboutModal` (`.about-sheet`) y lee el historial empaquetado
// desde `docs/CHANGELOG.md` (`__CHANGELOG__`), sumando las novedades entrantes
// cuando hay una actualización pendiente.
// ─────────────────────────────────────────────────────────────────────────────

function formatReleaseDate(raw: string | null, lang: string): string | null {
  if (!raw) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (!match) return raw
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return d.toLocaleDateString(lang.startsWith('en') ? 'en-US' : 'es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function ReleaseNotesModal() {
  const { t, i18n } = useTranslation()
  const open = useUIStore((s) => s.releaseNotesOpen)
  const pending = useUIStore((s) => s.releaseNotesPending)
  const close = useUIStore((s) => s.closeReleaseNotes)

  const installedShort = shortAppVersion(__APP_VERSION__)
  const pendingShort = pending?.version ? shortAppVersion(pending.version) : null

  // Si hay novedades entrantes desde `/update-info.json`, las mostramos arriba
  // evitando duplicar la misma versión SemVer del changelog local.
  const entries = __CHANGELOG__.filter((entry) => {
    if (!pending || pending.improvements.length === 0) return true
    if (!pendingShort || !entry.version) return true
    return entry.version !== pendingShort
  })

  return (
    <RadixDialog.Root open={open} onOpenChange={(nextOpen) => !nextOpen && close()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4520] bg-black/45 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4530] flex max-h-[85dvh] w-[calc(100vw-2rem)] max-w-[420px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border premium-shadow animate-scale-in focus:outline-none">
          {/* Cabecera fija */}
          <div className="about-divider flex shrink-0 items-center justify-between gap-3 border-b px-6 py-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src="/favicon.svg"
                alt=""
                width={20}
                height={20}
                aria-hidden
                className="h-5 w-5 shrink-0 rounded-[5px]"
              />
              <div className="min-w-0">
                <RadixDialog.Title className="truncate text-[16px] font-semibold leading-tight tracking-tight">
                  {t('update.notesTitle', 'Notas de versión')}
                </RadixDialog.Title>
                <RadixDialog.Description className="about-muted mt-0.5 truncate text-xs tabular-nums">
                  {t('update.currentVersion', 'Instalada: v{{version}}', {
                    version: installedShort,
                  })}
                </RadixDialog.Description>
              </div>
            </div>

            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={20} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          {/* Lista editorial con scroll suave */}
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 hide-scrollbar">
            <div className="about-divider divide-y">
              {pending && pending.improvements.length > 0 && (
                <section className="pb-5 first:pt-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[15px] font-semibold tracking-tight tabular-nums">
                      {pendingShort ? `v${pendingShort}` : t('update.title', 'Actualización disponible')}
                    </h3>
                    <span className="rounded-full bg-[#c62030]/12 px-2 py-0.5 text-[11px] font-semibold text-[#c62030] dark:bg-[#ff666e]/15 dark:text-[#ff666e]">
                      {t('update.newVersionBadge', 'Nueva')}
                    </span>
                  </div>
                  <ul className="mt-3 space-y-2.5">
                    {pending.improvements.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span
                          aria-hidden
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                        />
                        <span className="text-[13px] leading-relaxed text-stone-700 dark:text-stone-300">
                          {item}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {entries.length > 0 ? (
                entries.map((entry, idx) => {
                  const dateText = formatReleaseDate(entry.date, i18n.language)
                  const isInstalled = entry.version === installedShort && !pending
                  return (
                    <section
                      key={entry.title}
                      className={idx === 0 && !pending ? 'pb-5' : 'py-5 first:pt-0 last:pb-1'}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h3 className="text-[15px] font-semibold tracking-tight tabular-nums">
                            {entry.version ? `v${entry.version}` : entry.title}
                          </h3>
                          {isInstalled && (
                            <span className="about-muted text-[11px] font-medium">
                              {t('update.installedTag', 'Actual')}
                            </span>
                          )}
                        </div>
                        {dateText && (
                          <span className="about-muted shrink-0 text-xs tabular-nums">
                            {dateText}
                          </span>
                        )}
                      </div>

                      <ul className="mt-3 space-y-2.5">
                        {entry.items.map((item, itemIdx) => (
                          <li key={itemIdx} className="flex items-start gap-2.5">
                            <span
                              aria-hidden
                              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand/80"
                            />
                            <span className="text-[13px] leading-relaxed text-stone-700 dark:text-stone-300">
                              {item}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                })
              ) : (
                <p className="about-muted py-4 text-center text-xs">
                  {t('update.emptyNotes', 'No hay notas de versión registradas aún.')}
                </p>
              )}
            </div>

            <footer className="about-divider mt-4 border-t pt-3.5 text-center">
              <span className="about-muted text-[11px] tabular-nums">
                Build {__APP_VERSION__}
              </span>
            </footer>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
