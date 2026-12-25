import { useTranslation } from 'react-i18next'
import { Layers } from 'lucide-react'

// ─────────────────────────────────────────────────────────────────────────────
// Aviso de vista 3D en pruebas.
//
// Misma geometría y línea editorial que `UpdatePrompt`: hoja inferior sobre la
// barra de navegación en móvil (`.update-prompt-anchor`) y tarjeta centrada en
// escritorio, con superficies `bg-sheet` / `bg-card` y tono sobrio y cercano.
// ─────────────────────────────────────────────────────────────────────────────

interface Beta3dNoticeProps {
  onContinue: () => void
  onBackTo2d: () => void
}

export function Beta3dNotice({ onContinue, onBackTo2d }: Beta3dNoticeProps) {
  const { t } = useTranslation()

  const points = [
    t(
      'indoor.beta3dPoint1',
      'Estamos modelando las facultades, edificios y plantas de a poco.',
    ),
    t(
      'indoor.beta3dPoint2',
      'Algunas facultades o detalles pueden estar todavía incompletos.',
    ),
    t(
      'indoor.beta3dPoint3',
      'Muy pronto iremos sumando más edificios y mejoras a esta vista.',
    ),
  ]

  return (
    <div
      data-guia-real
      role="dialog"
      aria-labelledby="beta-3d-notice-title"
      className="update-prompt-anchor pointer-events-none fixed inset-0 z-[999] flex items-end justify-center p-4 sm:items-center"
    >
      <div className="pointer-events-auto flex max-h-[70dvh] w-full max-w-[340px] flex-col gap-4 overflow-hidden rounded-3xl border border-warm bg-sheet p-5 premium-shadow animate-fade-in sm:max-w-[400px]">
        <div className="mt-1 flex flex-shrink-0 flex-col items-center gap-2.5 text-center">
          <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-2xl bg-subtle text-stone-900 dark:text-stone-100">
            <Layers size={24} strokeWidth={2} aria-hidden />
          </div>
          <div>
            <h3
              id="beta-3d-notice-title"
              className="text-base font-bold leading-tight tracking-tight text-stone-900 dark:text-stone-100"
            >
              {t('indoor.beta3dTitle', 'Vista 3D en pruebas')}
            </h3>
            <p className="mt-0.5 px-2 text-xs font-normal leading-snug text-stone-500 dark:text-stone-400">
              {t('indoor.beta3dSubtitle', 'El modo 2D sigue siendo la vista principal del mapa.')}
            </p>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-[#E6E0D5] bg-card p-3.5 dark:border-white/[0.07]">
          <ul className="flex flex-col gap-2.5">
            {points.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span
                  aria-hidden
                  className="mt-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-brand"
                />
                <span className="text-xs font-medium leading-snug text-stone-700 dark:text-stone-300">
                  {item}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-shrink-0 flex-col gap-2">
          <button
            type="button"
            onClick={onContinue}
            className="w-full cursor-pointer rounded-2xl bg-brand px-4 py-3 text-sm font-semibold text-white shadow-xs transition-all hover:bg-[#A82430] active:scale-95 dark:hover:bg-[#C22B38]"
          >
            {t('indoor.beta3dContinue', 'Probar vista 3D')}
          </button>
          <button
            type="button"
            onClick={onBackTo2d}
            className="w-full cursor-pointer rounded-2xl px-4 py-2.5 text-xs font-semibold text-stone-500 transition-colors hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
          >
            {t('indoor.beta3dBackTo2d', 'Volver a 2D')}
          </button>
        </div>
      </div>
    </div>
  )
}
