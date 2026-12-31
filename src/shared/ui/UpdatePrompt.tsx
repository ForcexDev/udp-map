import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import '@/features/map/walkthrough.css'
import { useUIStore } from '@/shared/stores/uiStore'
import { shortAppVersion } from '@/shared/utils/appVersion'
import { shouldShowUpdate } from '@/shared/utils/pwa'
import { applyUpdate } from '@/shared/utils/swUpdate'

const DISMISSED_KEY = 'udp-update-dismissed-build'

type UpdateInfo = {
  buildId: string
  version: string | null
  improvements: string[]
}

// /update-info.json lo emite el plugin udp-map-update-info en cada build. No entra
// al precache del service worker (globPatterns no incluye .json) y se pide con
// cache: 'no-store', así que siempre refleja el despliegue vivo, no el instalado.
async function fetchUpdateInfo(signal: AbortSignal): Promise<UpdateInfo | null> {
  try {
    const response = await fetch('/update-info.json', { cache: 'no-store', signal })
    if (!response.ok) return null

    const data = (await response.json()) as Partial<UpdateInfo>
    if (typeof data.buildId !== 'string') return null

    return {
      buildId: data.buildId,
      version: typeof data.version === 'string' ? data.version : null,
      improvements: Array.isArray(data.improvements)
        ? data.improvements.filter(
            (item): item is string => typeof item === 'string' && item.trim().length > 0,
          )
        : [],
    }
  } catch {
    return null
  }
}

export function UpdatePrompt() {
  const { t } = useTranslation()
  const openReleaseNotes = useUIStore((s) => s.openReleaseNotes)
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [dismissedBuildId, setDismissedBuildId] = useState(() =>
    localStorage.getItem(DISMISSED_KEY),
  )
  const [isUpdating, setIsUpdating] = useState(false)
  const [updateError, setUpdateError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    const check = () => {
      if (document.visibilityState !== 'visible') return
      void fetchUpdateInfo(controller.signal).then((data) => {
        if (data) setInfo(data)
      })
    }

    check()
    document.addEventListener('visibilitychange', check)
    return () => {
      controller.abort()
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  const handleDismiss = () => {
    if (!info) return
    localStorage.setItem(DISMISSED_KEY, info.buildId)
    setDismissedBuildId(info.buildId)
  }

  if (!info) return null
  if (
    !shouldShowUpdate({
      currentBuildId: __BUILD_ID__,
      serverBuildId: info.buildId,
      dismissedBuildId,
    })
  ) {
    return null
  }

  const cleanVersion = info.version ? shortAppVersion(info.version) : null

  return (
    // Centrado real en el viewport (móvil y escritorio) con velo suave,
    // idéntico a `AboutModal` y al lenguaje editorial actual de UDP Map.
    <div
      data-guia-real
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-prompt-title"
      className="fixed inset-0 z-[4500] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-fade-in"
    >
      <div className="about-sheet flex w-full max-w-[360px] flex-col rounded-[28px] border px-6 pb-5 pt-5 premium-shadow animate-scale-in">
        {/* Cabecera minimalista: marca UDP Map + versión limpia sin corte raro */}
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
          {cleanVersion && (
            <span className="about-muted rounded-full border border-[var(--shade)] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap">
              v{cleanVersion}
            </span>
          )}
        </div>

        {/* Mensaje breve y claro */}
        <div className="mt-5">
          <h3 id="update-prompt-title" className="about-title text-[22px]">
            {t('update.title', 'Actualización disponible')}
          </h3>
          <p className="about-muted mt-2 text-sm leading-relaxed">
            {t('update.subtitle', 'Hay una nueva versión con mejoras listas para instalar.')}
          </p>
        </div>

        {/* Enlace discreto a Notas de versión (sin saturar esta tarjeta con texto) */}
        <button
          type="button"
          onClick={() =>
            openReleaseNotes({
              version: info.version,
              improvements: info.improvements,
            })
          }
          className="about-divider mt-4 flex w-full cursor-pointer items-center justify-between border-y py-3 text-left text-[13px] font-semibold transition-colors hover:text-brand"
        >
          <span>{t('update.viewNotes', 'Ver notas de versión')}</span>
          <ChevronRight size={16} aria-hidden className="about-muted shrink-0" />
        </button>

        {/* Acciones: CTA primario redondeado + Más tarde */}
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              setUpdateError(false)
              setIsUpdating(true)
              void applyUpdate().then((reloading) => {
                if (!reloading) {
                  setIsUpdating(false)
                  setUpdateError(true)
                }
              })
            }}
            disabled={isUpdating}
            aria-busy={isUpdating}
            className="flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-brand px-5 text-sm font-semibold text-white transition-all hover:bg-brand-dark active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
          >
            {isUpdating
              ? t('update.updating', 'Actualizando…')
              : t('update.action', 'Actualizar ahora')}
          </button>

          {isUpdating ? (
            <p className="about-muted px-2 pt-1 text-center text-xs leading-snug">
              {t('update.downloading', 'Descargando la versión nueva. Puede tardar unos segundos.')}
            </p>
          ) : (
            <>
              {updateError && (
                <p role="alert" className="px-2 pt-1 text-center text-xs leading-snug text-brand">
                  {t(
                    'update.error',
                    'No se pudo descargar la actualización. Revisa tu conexión e intenta de nuevo.',
                  )}
                </p>
              )}
              <button
                type="button"
                onClick={handleDismiss}
                className="about-muted h-10 w-full cursor-pointer rounded-full text-xs font-semibold transition-colors hover:text-stone-900 dark:hover:text-stone-100"
              >
                {t('update.later', 'Más tarde')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
