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

  const isFloating = variant === 'floating'
  const wrapperClass = isFloating
    ? 'nav-card pointer-events-auto absolute inset-x-3 top-[calc(8px+env(safe-area-inset-top))] z-30 rounded-[20px] px-2.5 pt-2 shadow-[0_12px_32px_rgba(25,26,32,0.12)]'
    : 'shrink-0 bg-[var(--nav-paper)] px-4 pt-3.5'

  return (
    <header ref={headerRef} className={wrapperClass}>
      {/* Fila 1: Volver | Desde / Hasta | Intercambiar */}
      <div className="grid grid-cols-[32px_1fr_32px] items-center gap-1.5">
        <IconButton
          onClick={onBack}
          variant="ghost"
          size="sm"
          shape="round"
          aria-label={t('wayfinder.close', 'Cerrar indicaciones')}
        >
          <ArrowLeft size={17} strokeWidth={2.1} aria-hidden="true" />
        </IconButton>

        <div
          className={`nav-surface min-w-0 overflow-hidden ${isFloating ? 'rounded-[14px]' : 'rounded-2xl'}`}
        >
          {/* Campo Origen */}
          <button
            type="button"
            onClick={onPickOrigin}
            aria-label={t('wayfinder.originLabel', 'Origen')}
            className={`flex ${isFloating ? 'h-9' : 'h-10'} w-full cursor-pointer items-center gap-2.5 border-b border-[var(--nav-line)] px-3 text-left transition-colors hover:bg-[var(--nav-wash)]`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full border-[1.75px] ${
                originIsGps
                  ? 'border-sky-600 bg-sky-500/25 dark:border-sky-400'
                  : 'border-[var(--nav-quiet)] bg-transparent'
              }`}
            />
            <span
              className={`min-w-0 flex-1 truncate text-[13px] ${
                !origin
                  ? 'font-normal text-[var(--nav-quiet)]'
                  : originIsGps && hasGpsFix
                    ? 'font-semibold text-sky-700 dark:text-sky-400'
                    : 'font-semibold text-[var(--nav-ink)]'
              }`}
            >
              {originLabel}
            </span>
            {originBadge && (
              <span className="shrink-0 text-[11px] font-medium tabular-nums text-[var(--nav-quiet)]">
                {originBadge}
              </span>
            )}
          </button>

          {/* Campo Destino */}
          <button
            type="button"
            onClick={onPickDestination}
            aria-label={t('wayfinder.destinationLabel', 'Destino')}
            className={`flex ${isFloating ? 'h-9' : 'h-10'} w-full cursor-pointer items-center gap-2.5 px-3 text-left transition-colors hover:bg-[var(--nav-wash)]`}
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full bg-[var(--nav-red)]"
            />
            <span
              className={`min-w-0 flex-1 truncate text-[13px] ${
                !destination
                  ? 'font-normal text-[var(--nav-quiet)]'
                  : 'font-semibold text-[var(--nav-ink)]'
              }`}
            >
              {destLabel}
            </span>
            {destBadge && (
              <span className="shrink-0 text-[11px] font-medium tabular-nums text-[var(--nav-quiet)]">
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
          shape="round"
          aria-label={t('wayfinder.swap', 'Intercambiar origen y destino')}
        >
          <ArrowUpDown
            size={15}
            strokeWidth={2.1}
            aria-hidden="true"
            style={{
              transform: `rotate(${swapTurns * 180}deg)`,
              transition: reduceMotion ? 'none' : 'transform 180ms ease-out',
            }}
          />
        </IconButton>
      </div>

      {/* Fila 2: Pestañas editoriales con subrayado (igual que Perfil, Avisos y Foro) */}
      <div
        role="group"
        aria-label={t('wayfinder.howToGetThere', 'Cómo llegar')}
        className={`nav-tabs ${isFloating ? 'nav-tabs-compact mt-1' : 'mt-2'} px-1`}
      >
        <button
          type="button"
          onClick={() => onSelectProfile('fastest')}
          aria-pressed={profile === 'fastest'}
          className="nav-tab"
        >
          <Footprints
            size={14}
            strokeWidth={2}
            aria-hidden="true"
            className={profile === 'fastest' ? 'text-[var(--nav-red)]' : ''}
          />
          <span>{t('wayfinder.onFoot', 'A pie')}</span>
          {fastestRoute && !isComputing && (
            <span className="text-[12px] font-semibold tabular-nums text-[var(--nav-quiet)]">
              {formatShortEta(fastestRoute.durationSeconds)}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectProfile('accessible')}
          aria-pressed={profile === 'accessible'}
          data-tone="accessible"
          className="nav-tab"
        >
          <Accessibility
            size={14}
            strokeWidth={2}
            aria-hidden="true"
            className={profile === 'accessible' ? 'text-[var(--nav-blue)]' : ''}
          />
          <span>{t('wayfinder.stepFree', 'Sin escaleras')}</span>
          {!isComputing && accessibleHasBarrier ? (
            <AlertTriangle
              size={13}
              strokeWidth={2.2}
              aria-hidden="true"
              className="shrink-0 text-amber-600 dark:text-amber-400"
            />
          ) : (
            accessibleRoute &&
            !isComputing && (
              <span className="text-[12px] font-semibold tabular-nums text-[var(--nav-quiet)]">
                {formatShortEta(accessibleRoute.durationSeconds)}
              </span>
            )
          )}
        </button>
      </div>
    </header>
  )
}
