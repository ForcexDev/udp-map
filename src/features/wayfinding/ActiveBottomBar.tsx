import { useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { useReducedMotion } from '@/shared/lib/useReducedMotion'
import type { NavProfile, RouteStep } from '@/shared/utils/routing'
import { ManeuverIcon } from './ManeuverIcon'

// ─────────────────────────────────────────────────────────────────────────────
// Barra inferior minimalista durante navegación activa (`ActiveBottomBar`).
//
// Mantiene ≥ 72–78% del mapa completamente libre. Incluye barra fina de
// progreso, telemetría restante (ETA + metros + hora de llegada), stepper
// `< k / N >` (con desplegable rápido al tocar), simulación Play/Pausa con
// selector `1× / 3×`, y salida clara «Salir».
// ─────────────────────────────────────────────────────────────────────────────

export interface ActiveBottomBarProps {
  profile: NavProfile
  steps: RouteStep[]
  stepIndex: number
  progressRatio: number
  remainingSeconds: number
  remainingMeters: number
  playing: boolean
  speed: 1 | 3
  barRef?: Ref<HTMLDivElement>
  onPrevStep: () => void
  onNextStep: () => void
  onSelectStep: (stepIndex: number) => void
  onTogglePlay: () => void
  onToggleSpeed: () => void
  onExit: () => void
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1).replace('.', ',')} km`
  return `${Math.max(0, Math.round(meters))} m`
}

function formatEta(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60))
  return `${min} min`
}

function formatArrivalClock(seconds: number): string {
  const d = new Date(Date.now() + Math.max(0, seconds) * 1000)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function ActiveBottomBar({
  profile,
  steps,
  stepIndex,
  progressRatio,
  remainingSeconds,
  remainingMeters,
  playing,
  speed,
  barRef,
  onPrevStep,
  onNextStep,
  onSelectStep,
  onTogglePlay,
  onToggleSpeed,
  onExit,
}: ActiveBottomBarProps) {
  const { t } = useTranslation()
  const reduceMotion = useReducedMotion()
  const [drawerOpen, setDrawerOpen] = useState(false)

  const total = Math.max(1, steps.length)
  const clampedPct = Math.max(0, Math.min(100, Math.round(progressRatio * 100)))
  const progressTone = profile === 'accessible' ? 'bg-sky-600 dark:bg-sky-400' : 'bg-brand'

  return (
    <div
      ref={barRef}
      className="pointer-events-none absolute inset-x-3 bottom-[calc(10px+env(safe-area-inset-bottom))] z-30 flex flex-col gap-2 sm:inset-x-auto sm:bottom-4 sm:left-4 sm:w-[400px]"
    >
      {/* Desplegable rápido de pasos al tocar `k / N` */}
      {drawerOpen && steps.length > 0 && (
        <div
          role="dialog"
          aria-label={t('wayfinder.stepList', 'Lista de pasos')}
          className="pointer-events-auto max-h-60 overflow-y-auto overscroll-contain rounded-2xl border border-warm glass-hud p-2 premium-shadow animate-fade-in"
        >
          <div className="flex flex-col gap-0.5">
            {steps.map((s) => {
              const current = s.index === stepIndex
              return (
                <button
                  key={s.index}
                  type="button"
                  onClick={() => {
                    onSelectStep(s.index)
                    setDrawerOpen(false)
                  }}
                  className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                    current
                      ? 'bg-stone-900 font-bold text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950'
                      : 'font-medium text-stone-700 hover:bg-subtle dark:text-stone-200'
                  }`}
                >
                  <ManeuverIcon icon={s.icon} size={15} strokeWidth={2.2} />
                  <span className="min-w-0 flex-1 truncate">{s.text}</span>
                  <span className="shrink-0 tabular-nums opacity-70">
                    {s.index + 1}/{total}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Barra compacta principal */}
      <div className="pointer-events-auto overflow-hidden rounded-[24px] border border-warm glass-hud premium-shadow">
        {/* Progreso fino superior */}
        <div
          role="progressbar"
          aria-label={t('wayfinder.indoor.progress', 'Avance de la ruta')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={clampedPct}
          className="h-1 w-full bg-subtle"
        >
          <div
            className={`h-full w-full origin-left ${progressTone}`}
            style={{
              transform: `scaleX(${clampedPct / 100})`,
              transition: reduceMotion ? 'none' : 'transform 180ms ease-out',
            }}
          />
        </div>

        <div className="flex items-center justify-between gap-1.5 px-2.5 py-2.5 sm:gap-2 sm:px-3">
          {/* Telemetría restante */}
          <div className="shrink-0">
            <div className="text-[17px] font-bold leading-none tracking-tight tabular-nums text-stone-900 dark:text-stone-100 sm:text-[18px]">
              {formatEta(remainingSeconds)}
            </div>
            <div className="mt-1 whitespace-nowrap text-[11px] font-medium tabular-nums text-stone-500 dark:text-stone-400">
              {formatDistance(remainingMeters)} · {formatArrivalClock(remainingSeconds)}
            </div>
          </div>

          {/* Stepper + simulación */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <button
              type="button"
              onClick={onPrevStep}
              disabled={stepIndex <= 0}
              aria-label={t('wayfinder.indoor.prev', 'Paso anterior')}
              className="ui-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-subtle text-stone-700 hover:brightness-95 disabled:cursor-default disabled:opacity-35 dark:text-stone-200 dark:hover:brightness-125"
            >
              <ChevronLeft size={16} strokeWidth={2.4} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-expanded={drawerOpen}
              aria-label={t('wayfinder.stepCounter', 'Paso {{n}} de {{total}}', {
                n: stepIndex + 1,
                total,
              })}
              className="ui-press flex h-9 min-w-[44px] cursor-pointer items-center justify-center rounded-xl px-1.5 text-xs font-bold tabular-nums text-stone-800 hover:bg-subtle dark:text-stone-100"
            >
              {stepIndex + 1} / {total}
            </button>

            <button
              type="button"
              onClick={onNextStep}
              disabled={stepIndex >= total - 1}
              aria-label={t('wayfinder.indoor.next', 'Paso siguiente')}
              className="ui-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-subtle text-stone-700 hover:brightness-95 disabled:cursor-default disabled:opacity-35 dark:text-stone-200 dark:hover:brightness-125"
            >
              <ChevronRight size={16} strokeWidth={2.4} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-pressed={playing}
              aria-label={
                playing
                  ? t('wayfinder.pauseSimulation', 'Pausar simulación')
                  : t('wayfinder.simulate', 'Simular recorrido')
              }
              className={`ui-press flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition-colors ${
                playing
                  ? 'bg-stone-900 text-[#FAF8F5] dark:bg-stone-100 dark:text-stone-950'
                  : 'bg-subtle text-stone-700 hover:brightness-95 dark:text-stone-200 dark:hover:brightness-125'
              }`}
            >
              {playing ? (
                <Pause size={15} strokeWidth={2.3} aria-hidden="true" />
              ) : (
                <Play size={15} strokeWidth={2.3} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onToggleSpeed}
              aria-label={t('wayfinder.simulationSpeed', 'Velocidad {{speed}}×', { speed })}
              className="ui-press flex h-9 min-w-[34px] cursor-pointer items-center justify-center rounded-xl bg-subtle px-1.5 text-[11px] font-bold tabular-nums text-stone-700 hover:brightness-95 dark:text-stone-200 dark:hover:brightness-125"
            >
              {speed}×
            </button>
          </div>

          {/* Botón claro Salir */}
          <button
            type="button"
            onClick={onExit}
            className="ui-press flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl bg-brand px-4 text-xs font-bold text-white hover:bg-brand-dark"
          >
            {t('wayfinder.exit', 'Salir')}
          </button>
        </div>
      </div>
    </div>
  )
}
