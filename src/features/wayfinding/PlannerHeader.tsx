import { useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Accessibility, AlertTriangle, ArrowLeft, ArrowUpDown, Footprints } from 'lucide-react'
import { useReducedMotion } from '@/shared/lib/useReducedMotion'
import { IconButton } from '@/shared/ui/Button'
import { pinFloorBadge } from '@/shared/utils/floorVisibility'
import type { ComputedRoute, NavEndpoint, NavProfile } from '@/shared/utils/routing'

// ─────────────────────────────────────────────────────────────────────────────
// Cabecera compacta de planificación de ruta (`PlannerHeader`).
//
// En móvil flota arriba del mapa (`variant="floating"`); en escritorio se
// integra fija en la parte superior del panel lateral izquierdo (`w-[388px]`).
// Muestra ambos perfiles (`A pie` y `Sin escaleras`) con sus tiempos reales en
// paralelo para decidir sin alternar a ciegas.
// ─────────────────────────────────────────────────────────────────────────────

export interface PlannerHeaderProps {
  origin: NavEndpoint | null
  destination: NavEndpoint | null
  profile: NavProfile
  fastestRoute: ComputedRoute | null
  accessibleRoute: ComputedRoute | null
  accessibleFallback: ComputedRoute | null
  hasGpsFix?: boolean
  isComputing?: boolean
  variant: 'floating' | 'embedded'
  headerRef?: Ref<HTMLDivElement>
  onBack: () => void
  onPickOrigin: () => void
  onPickDestination: () => void
  onSwap: () => void
  onSelectProfile: (profile: NavProfile) => void
}

function formatShortEta(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60))
  return `${min} min`
}

function endpointChip(ep: NavEndpoint | null): string | null {
  if (!ep || ep.kind === 'gps') return null
  if (ep.kind === 'pin') {
    const fl = pinFloorBadge(ep.floor, ep.floorTo)
    if (fl) return fl.startsWith('S') ? fl : `P${fl}`
    return null
  }
  if (ep.kind === 'area' || ep.kind === 'coord') {
    if (ep.floor === null) return null
    return ep.floor < 0 ? `S${Math.abs(ep.floor)}` : `P${ep.floor}`
  }
  return null
}

export function PlannerHeader({
  origin,
  destination,
  profile,
  fastestRoute,
  accessibleRoute,
  accessibleFallback,
  hasGpsFix = false,
  isComputing = false,
  variant,
  headerRef,
  onBack,
  onPickOrigin,
  onPickDestination,
  onSwap,
  onSelectProfile,
}: PlannerHeaderProps) {
  const { t } = useTranslation()
  const reduceMotion = useReducedMotion()
  const [swapTurns, setSwapTurns] = useState(0)

  const originIsGps = origin?.kind === 'gps'
  const originLabel = !origin
    ? t('wayfinder.pickOrigin', 'Elegir punto de partida…')
    : origin.kind === 'gps'
      ? t('wayfinder.indoor.fromHere', 'Tu ubicación')
      : origin.label
  const destLabel = !destination
    ? t('wayfinder.pickDestination', 'Elegir destino…')
    : destination.kind === 'gps'
      ? t('wayfinder.indoor.fromHere', 'Tu ubicación')
      : destination.label

  const originBadge = endpointChip(origin)
  const destBadge = endpointChip(destination)
  const canSwap = origin !== null && destination !== null

  const accessibleHasBarrier =
    (!accessibleRoute && accessibleFallback !== null) ||
    (accessibleRoute !== null && !accessibleRoute.accessibility.fullyStepFree)

  const handleSwap = () => {
    if (!canSwap) return
    setSwapTurns((n) => n + 1)
    onSwap()
  }

  const wrapperClass =
    variant === 'floating'
      ? 'pointer-events-auto absolute inset-x-3 top-[calc(8px+env(safe-area-inset-top))] z-30 glass-hud premium-shadow rounded-[22px] border border-warm px-2.5 py-2.5'
      : 'shrink-0 border-b border-warm bg-sheet/95 px-3.5 pb-3 pt-3'

  return (
    <header ref={headerRef} className={wrapperClass}>
      {/* Fila 1: Volver | Origen + Destino | Intercambiar */}
      <div className="grid grid-cols-[34px_1fr_34px] items-center gap-1.5">
        <IconButton
          onClick={onBack}
          variant="ghost"
          size="sm"
          shape="square"
          aria-label={t('wayfinder.close', 'Cerrar indicaciones')}
        >
          <ArrowLeft size={17} strokeWidth={2.2} aria-hidden="true" />
        </IconButton>

        <div className="min-w-0 overflow-hidden rounded-2xl border border-warm bg-card">
          {/* Campo Origen */}
          <button
            type="button"
            onClick={onPickOrigin}
            aria-label={t('wayfinder.originLabel', 'Origen')}
            className="flex h-9 w-full cursor-pointer items-center gap-2 border-b border-warm/70 px-2.5 text-left transition-colors hover:bg-subtle/60"
          >
            <span className="flex w-4 shrink-0 flex-col items-center justify-center" aria-hidden="true">
              <span
                className={`h-2.5 w-2.5 rounded-full border-2 ${
                  originIsGps
                    ? 'border-sky-600 bg-sky-500/20 dark:border-sky-400'
                    : 'border-stone-500 bg-card dark:border-stone-400'
                }`}
              />
            </span>
            <span
              className={`min-w-0 flex-1 truncate text-[13px] ${
                !origin
                  ? 'font-medium text-stone-400 dark:text-stone-500'
                  : originIsGps && hasGpsFix
                    ? 'font-semibold text-sky-700 dark:text-sky-400'
                    : 'font-semibold text-stone-900 dark:text-stone-100'
              }`}
            >
              {originLabel}
            </span>
            {originBadge && (
              <span className="shrink-0 rounded-md bg-subtle px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-stone-600 dark:text-stone-300">
                {originBadge}
              </span>
            )}
          </button>

          {/* Campo Destino */}
          <button
            type="button"
            onClick={onPickDestination}
            aria-label={t('wayfinder.destinationLabel', 'Destino')}
            className="relative flex h-9 w-full cursor-pointer items-center gap-2 px-2.5 text-left transition-colors hover:bg-subtle/60"
          >
            {/* Línea conectora punteada entre origen y destino */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-2.5 left-[17px] flex flex-col items-center gap-[2px]"
            >
              <span className="h-[2px] w-[2px] rounded-full bg-stone-400 dark:bg-stone-500" />
              <span className="h-[2px] w-[2px] rounded-full bg-stone-400 dark:bg-stone-500" />
              <span className="h-[2px] w-[2px] rounded-full bg-stone-400 dark:bg-stone-500" />
            </span>
            <span className="flex w-4 shrink-0 items-center justify-center" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-brand/20" />
            </span>
            <span
              className={`min-w-0 flex-1 truncate text-[13px] ${
                !destination
                  ? 'font-medium text-stone-400 dark:text-stone-500'
                  : 'font-semibold text-stone-900 dark:text-stone-100'
              }`}
            >
              {destLabel}
            </span>
            {destBadge && (
              <span className="shrink-0 rounded-md bg-subtle px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-stone-600 dark:text-stone-300">
                {destBadge}
              </span>
            )}
          </button>
        </div>

        <IconButton
          onClick={handleSwap}
          disabled={!canSwap}
          variant="ghost"
          size="sm"
          shape="square"
          aria-label={t('wayfinder.swap', 'Intercambiar origen y destino')}
        >
          <ArrowUpDown
            size={16}
            strokeWidth={2.2}
            aria-hidden="true"
            style={{
              transform: `rotate(${swapTurns * 180}deg)`,
              transition: reduceMotion ? 'none' : 'transform 180ms ease-out',
            }}
          />
        </IconButton>
      </div>

      {/* Fila 2: Comparativa instantánea A pie vs Sin escaleras */}
      <div
        role="group"
        aria-label={t('wayfinder.howToGetThere', 'Cómo llegar')}
        className="mt-2 grid h-9 grid-cols-2 gap-1 rounded-xl bg-subtle p-0.5"
      >
        <button
          type="button"
          onClick={() => onSelectProfile('fastest')}
          aria-pressed={profile === 'fastest'}
          className={`ui-press flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-2 text-xs font-semibold transition-colors ${
            profile === 'fastest'
              ? 'bg-card text-stone-900 shadow-xs dark:text-stone-100'
              : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
          }`}
        >
          <Footprints
            size={14}
            strokeWidth={2.2}
            aria-hidden="true"
            className={profile === 'fastest' ? 'text-brand' : 'text-stone-500 dark:text-stone-400'}
          />
          <span className="truncate">{t('wayfinder.onFoot', 'A pie')}</span>
          {fastestRoute && !isComputing && (
            <span className="shrink-0 text-[11px] font-bold tabular-nums text-stone-500 dark:text-stone-400">
              {formatShortEta(fastestRoute.durationSeconds)}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectProfile('accessible')}
          aria-pressed={profile === 'accessible'}
          className={`ui-press flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-2 text-xs font-semibold transition-colors ${
            profile === 'accessible'
              ? 'bg-sky-600/14 text-sky-900 ring-1 ring-sky-600/30 dark:bg-sky-400/20 dark:text-sky-100 dark:ring-sky-400/35'
              : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
          }`}
        >
          <Accessibility
            size={14}
            strokeWidth={2.2}
            aria-hidden="true"
            className={
              profile === 'accessible'
                ? 'text-sky-700 dark:text-sky-300'
                : 'text-stone-500 dark:text-stone-400'
            }
          />
          <span className="truncate">{t('wayfinder.stepFree', 'Sin escaleras')}</span>
          {!isComputing && accessibleHasBarrier ? (
            <AlertTriangle
              size={13}
              strokeWidth={2.3}
              aria-hidden="true"
              className="shrink-0 text-amber-600 dark:text-amber-400"
            />
          ) : (
            accessibleRoute &&
            !isComputing && (
              <span
                className={`shrink-0 text-[11px] font-bold tabular-nums ${
                  profile === 'accessible'
                    ? 'text-sky-800 dark:text-sky-200'
                    : 'text-stone-500 dark:text-stone-400'
                }`}
              >
                {formatShortEta(accessibleRoute.durationSeconds)}
              </span>
            )
          )}
        </button>
      </div>
    </header>
  )
}
