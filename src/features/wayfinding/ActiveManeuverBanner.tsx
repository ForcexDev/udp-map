import { useRef, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import type { NavProfile, RouteStep } from '@/shared/utils/routing'
import { ManeuverIcon } from './ManeuverIcon'

// ─────────────────────────────────────────────────────────────────────────────
// Banner superior de maniobra activa (`ActiveManeuverBanner`).
//
// Superficie invertida de alto contraste (carbón cálido `#171920` en claro /
// pizarra `#1E2430` en oscuro) para separar visualmente `active` de `planning`
// y permitir lectura a distancia de brazo mientras se camina. Soporta swipe
// horizontal con el pulgar para saltar pasos y muestra la píldora «Luego».
// ─────────────────────────────────────────────────────────────────────────────

export interface ActiveManeuverBannerProps {
  step: RouteStep
  nextStep: RouteStep | null
  profile: NavProfile
  stepIndex: number
  totalSteps: number
  bannerRef?: Ref<HTMLDivElement>
  onPrevStep: () => void
  onNextStep: () => void
}

function shortFloor(level: number): string {
  return level < 0 ? `S${Math.abs(level)}` : `P${level}`
}

export function ActiveManeuverBanner({
  step,
  nextStep,
  profile,
  stepIndex,
  totalSteps,
  bannerRef,
  onPrevStep,
  onNextStep,
}: ActiveManeuverBannerProps) {
  const { t } = useTranslation()
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)

  const isArrival = step.icon === 'arrive'

  const contextChip = (() => {
    if (step.environment === 'outdoor' && !step.buildingName) {
      return t('wayfinder.exteriorLabel', 'Exterior')
    }
    const parts: string[] = []
    if (step.buildingName) parts.push(step.buildingName)
    if (step.level !== null) {
      if (step.toLevel !== undefined && step.toLevel !== null && step.toLevel !== step.level) {
        parts.push(`${shortFloor(step.level)} → ${shortFloor(step.toLevel)}`)
      } else {
        parts.push(shortFloor(step.level))
      }
    }
    return parts.join(' · ') || t('wayfinder.indoorBadge', 'Interior')
  })()

  const distanceCue = (() => {
    if (isArrival) return t('wayfinder.arrivedTitle', 'Llegaste')
    if (step.meters >= 2) {
      return t('wayfinder.inMeters', 'En {{m}} m', { m: Math.round(step.meters) })
    }
    if (step.level !== null && step.toLevel !== undefined && step.toLevel !== null && step.toLevel !== step.level) {
      return `${shortFloor(step.level)} → ${shortFloor(step.toLevel)}`
    }
    return t('wayfinder.stepCounter', 'Paso {{n}} de {{total}}', {
      n: stepIndex + 1,
      total: totalSteps,
    })
  })()

  const iconBoxTone = isArrival
    ? 'bg-emerald-500/20 text-emerald-300'
    : profile === 'accessible'
      ? 'bg-sky-500/22 text-sky-300'
      : 'bg-[#E54553]/22 text-[#FF858F]'

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeStartRef.current = { x: e.clientX, y: e.clientY }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.2) return
    if (dx < 0 && stepIndex < totalSteps - 1) onNextStep()
    else if (dx > 0 && stepIndex > 0) onPrevStep()
  }

  return (
    <div
      ref={bannerRef}
      className="pointer-events-none absolute inset-x-3 top-[calc(8px+env(safe-area-inset-top))] z-30 flex flex-col items-start sm:inset-x-auto sm:left-4 sm:top-4 sm:w-[400px]"
    >
      {/* Tarjeta principal de maniobra */}
      <div
        role="region"
        aria-live="polite"
        aria-label={t('wayfinder.howToGetThere', 'Cómo llegar')}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          swipeStartRef.current = null
        }}
        className="pointer-events-auto flex w-full touch-pan-y items-center gap-3.5 rounded-[22px] border border-white/12 bg-[#171920]/96 px-3.5 py-3 text-[#FAF8F5] shadow-[0_14px_34px_-6px_rgba(0,0,0,0.45)] backdrop-blur-md dark:border-white/14 dark:bg-[#1E2430]/96"
      >
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${iconBoxTone}`}
        >
          <ManeuverIcon icon={step.icon} size={28} strokeWidth={2.4} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tabular-nums text-white/85">{distanceCue}</span>
            <span className="truncate rounded-md bg-white/12 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
              {contextChip}
            </span>
          </div>

          <p className="mt-0.5 line-clamp-2 text-[16px] font-bold leading-snug tracking-tight text-white sm:text-[17px]">
            {step.text}
          </p>

          {step.detail && (
            <p className="mt-0.5 truncate text-xs font-medium text-white/65">{step.detail}</p>
          )}
        </div>
      </div>

      {/* Píldora acoplada «Luego: …» */}
      {nextStep && (
        <button
          type="button"
          onClick={onNextStep}
          className="ui-press pointer-events-auto mt-1.5 inline-flex max-w-[92%] cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-[#242834]/95 px-3 py-1.5 text-left text-xs font-semibold text-stone-100 shadow-md backdrop-blur-sm hover:bg-[#2C3140]"
        >
          <span className="shrink-0 text-white/65">{t('wayfinder.thenLabel', 'Luego')}:</span>
          <ManeuverIcon
            icon={nextStep.icon}
            size={14}
            strokeWidth={2.2}
            className="text-white/90"
          />
          <span className="truncate">{nextStep.text}</span>
        </button>
      )}
    </div>
  )
}
