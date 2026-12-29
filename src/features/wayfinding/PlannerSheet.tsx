import { useMemo, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  ChevronUp,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  TrainFront,
} from 'lucide-react'
import { Button } from '@/shared/ui/Button'
import { DraggableBottomSheet } from '@/shared/ui/DraggableBottomSheet'
import { useSheetState } from '@/shared/ui/sheetState'
import type {
  ComputedRoute,
  ExternalHandoff,
  NavProfile,
  RouteComparison,
  RouteStep,
} from '@/shared/utils/routing'
import { ManeuverIcon } from './ManeuverIcon'
import { PlannerHeader, type PlannerHeaderProps } from './PlannerHeader'

// ─────────────────────────────────────────────────────────────────────────────
// Hoja de planificación / vista previa (`PlannerSheet`).
//
// - Móvil: `DraggableBottomSheet` (`dismissible={false}`, `peek` generoso que
//   deja >= 55% del mapa visible; deslizar arriba despliega todos los pasos).
// - Escritorio: panel lateral izquierdo (`w-[388px]`) que unifica
//   `PlannerHeader` + resumen + pasos + botón primario fijo al pie, dejando
//   completamente despejado el riel derecho del mapa (`FloorSelector`, `2D/3D`).
// ─────────────────────────────────────────────────────────────────────────────

export interface PlannerSheetProps {
  isDesktop: boolean
  headerProps: Omit<PlannerHeaderProps, 'variant' | 'headerRef'>
  headerTopOffset: number
  profile: NavProfile
  comparison: RouteComparison | null
  activeRoute: ComputedRoute | null
  isLoading: boolean
  hasGpsFix: boolean
  originIsGps: boolean
  selectedStepIndex: number | null
  sheetRef?: Ref<HTMLDivElement>
  leftPanelRef?: Ref<HTMLDivElement>
  onStartNavigation: () => void
  onSelectStep: (stepIndex: number) => void
  onSelectProfile: (profile: NavProfile) => void
  onRequestLocation: () => void
  onPickOrigin: () => void
  onUseIndoorTail: (handoff: ExternalHandoff) => void
}

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1).replace('.', ',')} km`
  return `${Math.max(1, Math.round(meters))} m`
}

function formatEtaMinutes(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60))
  return `${min} min`
}

function formatArrivalClock(durationSeconds: number): string {
  const d = new Date(Date.now() + durationSeconds * 1000)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function shortFloorToken(level: number): string {
  return level < 0 ? `S${Math.abs(level)}` : `P${level}`
}

function metroLineBadgeClass(line: string): string {
  if (line === 'L1') return 'bg-[#D61F2C] text-white'
  if (line === 'L2') return 'bg-[#D97706] text-white'
  if (line === 'L3') return 'bg-[#78350F] text-white'
  return 'bg-stone-700 text-white'
}

function floorRangePill(route: ComputedRoute): string | null {
  const floors: number[] = []
  for (const s of route.steps) {
    if (s.level !== null && (floors.length === 0 || floors[floors.length - 1] !== s.level)) {
      floors.push(s.level)
    }
    if (s.toLevel !== undefined && s.toLevel !== null && floors[floors.length - 1] !== s.toLevel) {
      floors.push(s.toLevel)
    }
  }
  if (floors.length < 2) return null
  const first = floors[0]
  const last = floors[floors.length - 1]
  if (first === last) return null
  return `${shortFloorToken(first)} → ${shortFloorToken(last)}`
}

function stepGroupLabel(
  step: RouteStep,
  t: ReturnType<typeof useTranslation>['t'],
): string {
  if (step.environment === 'outdoor' && !step.buildingName) {
    return t('wayfinder.exteriorLabel', 'Exterior')
  }
  const parts: string[] = []
  if (step.buildingName) parts.push(step.buildingName)
  if (step.level !== null) {
    parts.push(
      step.level < 0
        ? t('wayfinder.indoor.groupBasement', 'Subterráneo {{n}}', { n: Math.abs(step.level) })
        : t('wayfinder.indoor.groupFloor', 'Piso {{n}}', { n: step.level }),
    )
  }
  return parts.length > 0 ? parts.join(' · ') : t('wayfinder.indoorBadge', 'Interior')
}

function StepList({
  steps,
  selectedStepIndex,
  onSelectStep,
  profile,
}: {
  steps: RouteStep[]
  selectedStepIndex: number | null
  onSelectStep: (stepIndex: number) => void
  profile: NavProfile
}) {
  const { t } = useTranslation()
  if (steps.length === 0) return null

  return (
    <div className="flex flex-col">
      {steps.map((step, i) => {
        const group = stepGroupLabel(step, t)
        const prevGroup = i > 0 ? stepGroupLabel(steps[i - 1], t) : null
        const isSelected = selectedStepIndex === step.index
        const accentIcon =
          step.icon === 'arrive'
            ? 'text-emerald-700 dark:text-emerald-400'
            : profile === 'accessible'
              ? 'text-[var(--nav-blue)]'
              : 'text-[var(--nav-ink)]'

        return (
          <div key={step.index} className={i > 0 && group === prevGroup ? 'border-t border-[var(--nav-line)]' : ''}>
            {group !== prevGroup && (
              <div className="pb-1 pt-3 text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)] first:pt-1">
                {group}
              </div>
            )}
            <button
              type="button"
              onClick={() => onSelectStep(step.index)}
              aria-current={isSelected ? 'step' : undefined}
              className={`flex w-full cursor-pointer items-start gap-3 rounded-xl px-2 py-2.5 text-left transition-colors ${
                isSelected ? 'bg-[var(--nav-wash)]' : 'hover:bg-[var(--nav-wash)]'
              }`}
            >
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--nav-wash)] ${accentIcon}`}
              >
                <ManeuverIcon icon={step.icon} size={16} strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold leading-snug text-[var(--nav-ink)]">
                  {step.text}
                </span>
                {step.detail && (
                  <span className="mt-0.5 block text-xs leading-snug text-[var(--nav-quiet)]">
                    {step.detail}
                  </span>
                )}
              </span>
              {step.meters > 0 && (
                <span className="mt-0.5 shrink-0 text-xs font-medium tabular-nums text-[var(--nav-quiet)]">
                  {formatDistance(step.meters)}
                </span>
              )}
            </button>
          </div>
        )
      })}
    </div>
  )
}

function PlannerBody({
  isDesktop,
  profile,
  comparison,
  activeRoute,
  isLoading,
  hasGpsFix,
  originIsGps,
  selectedStepIndex,
  onStartNavigation,
  onSelectStep,
  onSelectProfile,
  onRequestLocation,
  onPickOrigin,
  onUseIndoorTail,
}: Omit<PlannerSheetProps, 'headerProps' | 'headerTopOffset' | 'sheetRef' | 'leftPanelRef'>) {
  const { t } = useTranslation()
  const sheet = useSheetState()

  const externalHandoff = comparison?.externalHandoff ?? null
  const indoorTailRoute = comparison?.indoorTailRoute ?? null

  const diffChip = useMemo(() => {
    if (!comparison || profile !== 'accessible' || !comparison.accessible) return null
    const { diff } = comparison
    if (diff.samePath || diff.summaryKey === 'same' || diff.summaryKey === 'blocked') return null
    const parts: string[] = []
    if (diff.extraSeconds >= 30) {
      parts.push(
        t('wayfinder.extraMinutes', '+{{min}} min', {
          min: Math.max(1, Math.round(diff.extraSeconds / 60)),
        }),
      )
    }
    if (diff.summaryKey === 'usesElevatorAndRamp') {
      parts.push(t('wayfinder.diffElevatorRamp', 'usa ascensor y rampa'))
    } else if (diff.summaryKey === 'usesElevator') {
      parts.push(t('wayfinder.diffElevator', 'usa ascensor'))
    } else if (diff.summaryKey === 'usesRamp') {
      parts.push(t('wayfinder.diffRamp', 'usa rampa'))
    } else if (diff.summaryKey === 'detourOnly') {
      parts.push(t('wayfinder.diffDetour', 'evita escalones'))
    }
    return parts.length > 0 ? parts.join(' · ') : null
  }, [comparison, profile, t])

  // 1. Estado de carga (esqueleto sobrio sin spinner central)
  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 px-4 pb-5 pt-2" aria-busy="true">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="h-6 w-24 animate-pulse rounded-lg bg-subtle" />
            <div className="h-3.5 w-36 animate-pulse rounded-md bg-subtle" />
          </div>
          <div className="h-11 w-32 animate-pulse rounded-2xl bg-subtle" />
        </div>
        <div className="flex gap-2">
          <div className="h-7 w-20 animate-pulse rounded-full bg-subtle" />
          <div className="h-7 w-28 animate-pulse rounded-full bg-subtle" />
          <div className="h-7 w-24 animate-pulse rounded-full bg-subtle" />
        </div>
      </div>
    )
  }

  // 2. Sin GPS cuando el origen es "Tu ubicación"
  if (originIsGps && !hasGpsFix && !externalHandoff && !activeRoute) {
    return (
      <div className="flex flex-col gap-3 px-4 pb-5 pt-2">
        <div className="rounded-2xl border border-warm bg-card p-3.5">
          <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
            {t('wayfinder.needLocationTitle', 'Falta el punto de partida')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-stone-600 dark:text-stone-400">
            {t(
              'wayfinder.needLocationBody',
              'Activa tu ubicación o elige desde qué lugar del campus quieres salir.',
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" size="pill" onClick={onRequestLocation}>
              <LocateFixed size={15} aria-hidden="true" />
              <span>{t('wayfinder.activateLocation', 'Activar ubicación')}</span>
            </Button>
            <Button variant="secondary" size="pill" onClick={onPickOrigin}>
              <MapPin size={15} aria-hidden="true" />
              <span>{t('wayfinder.chooseOrigin', 'Elegir punto de partida')}</span>
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // 3. Handoff externo (fuera del campus o viaje inter-campus Centro ↔ Huechuraba)
  if (externalHandoff) {
    return (
      <div className="flex flex-col gap-3.5 px-4 pb-5 pt-1">
        {/* Cabecera sobria + acción directa para planear desde dentro del campus */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-semibold tracking-tight text-[var(--nav-ink)]">
                {externalHandoff.reason === 'cross-campus'
                  ? t('wayfinder.crossCampusTitle', 'Viaje entre campus UDP')
                  : t('wayfinder.outOfCampusTitle', 'Estás fuera del campus UDP')}
              </span>
            </div>
            <p className="mt-1 text-xs font-medium tabular-nums text-[var(--nav-quiet)]">
              {formatDistance(externalHandoff.straightLineMeters)} ·{' '}
              {externalHandoff.travelMode === 'transit'
                ? t('wayfinder.transitSuggested', 'En transporte público')
                : t('wayfinder.walkingSuggested', 'A pie')}
            </p>
          </div>
          <button
            type="button"
            onClick={onPickOrigin}
            className="nav-btn-primary inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 px-3.5 text-xs"
          >
            <MapPin size={14} aria-hidden="true" />
            <span>{t('wayfinder.chooseCampusOrigin', 'Elegir partida en el campus')}</span>
          </button>
        </div>

        {/* Sección aparte: apps externas (Google Maps / Apple Maps) y acceso al campus */}
        <div className="flex flex-col gap-2.5 border-t border-[var(--nav-line)] pt-3">
          <p className="text-[11px] font-semibold tracking-tight text-[var(--nav-quiet)]">
            {t('wayfinder.externalAppsSection', 'Cómo llegar hasta el campus')}
          </p>
          <p className="text-xs leading-relaxed text-[var(--nav-quiet)]">
            {t(
              'wayfinder.externalHandoffBody',
              'Abre Google Maps o Apple Maps hasta la entrada y sigue aquí con la guía interior.',
            )}
          </p>

          {/* Entrada óptima del destino */}
          <div className="nav-surface flex items-center justify-between gap-2 rounded-xl px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--nav-ink)]">
                {externalHandoff.entranceTitle}
              </div>
              <div className="truncate text-[11px] text-[var(--nav-quiet)]">
                {externalHandoff.entranceAddress ??
                  t('wayfinder.suggestedEntrance', 'Entrada sugerida')}
              </div>
            </div>
            {externalHandoff.entranceHasRamp && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                <Accessibility size={12} aria-hidden="true" />
                <span>{t('wayfinder.rampBadge', 'Rampa')}</span>
              </span>
            )}
          </div>

          {/* Metro cercano sugerido */}
          {externalHandoff.nearestMetro && (
            <div className="nav-surface flex items-center justify-between gap-2 rounded-xl px-3 py-2">
              <div className="flex min-w-0 items-center gap-2">
                <TrainFront
                  size={15}
                  aria-hidden="true"
                  className="shrink-0 text-[var(--nav-quiet)]"
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-[var(--nav-ink)]">
                    {externalHandoff.nearestMetro.station.name}
                  </div>
                  <div className="text-[11px] tabular-nums text-[var(--nav-quiet)]">
                    {t('wayfinder.metroWalkMeters', 'a {{m}} m de la entrada', {
                      m: externalHandoff.nearestMetro.distanceMeters,
                    })}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {externalHandoff.nearestMetro.station.lines.map((line) => (
                  <span
                    key={line}
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${metroLineBadgeClass(line)}`}
                  >
                    {line}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Enlaces externos + explorar guía interior */}
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <a
              href={externalHandoff.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-surface flex h-10 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold hover:bg-[var(--nav-wash)]"
            >
              <ExternalLink size={14} aria-hidden="true" />
              <span>{t('wayfinder.openGoogleMaps', 'Abrir en Google Maps')}</span>
            </a>

            <a
              href={externalHandoff.appleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-surface flex h-10 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold hover:bg-[var(--nav-wash)]"
            >
              <ExternalLink size={14} aria-hidden="true" />
              <span>{t('wayfinder.openAppleMaps', 'Apple Maps')}</span>
            </a>
          </div>

          <button
            type="button"
            onClick={() => onUseIndoorTail(externalHandoff)}
            className="nav-surface flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold hover:bg-[var(--nav-wash)]"
          >
            <Navigation size={14} aria-hidden="true" />
            <span>{t('wayfinder.viewIndoorGuide', 'Ver guía interior')}</span>
          </button>
        </div>

        {/* Vista previa de la guía interior al llegar */}
        {indoorTailRoute && indoorTailRoute.steps.length > 0 && (
          <div className="border-t border-[var(--nav-line)] pt-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[var(--nav-ink)]">
                {t('wayfinder.indoorGuideAfterArrival', 'Guía interior al llegar')}
              </span>
              <span className="text-[11px] font-medium tabular-nums text-[var(--nav-quiet)]">
                {formatEtaMinutes(indoorTailRoute.durationSeconds)} ·{' '}
                {formatDistance(indoorTailRoute.distanceMeters)}
              </span>
            </div>
            <StepList
              steps={indoorTailRoute.steps}
              selectedStepIndex={null}
              onSelectStep={() => onUseIndoorTail(externalHandoff)}
              profile="fastest"
            />
          </div>
        )}
      </div>
    )
  }

  // 3B. Mismo origen y destino
  if (comparison?.sameLocation) {
    return (
      <div className="px-4 pb-5 pt-1">
        <div role="status" className="nav-surface rounded-2xl p-3.5 text-xs">
          <p className="text-sm font-semibold text-[var(--nav-ink)]">
            {t('wayfinder.sameLocationTitle', 'Ya estás en este lugar')}
          </p>
          <p className="mt-1 leading-relaxed text-[var(--nav-quiet)]">
            {t(
              'wayfinder.sameLocationBody',
              'El origen y el destino son el mismo punto. Elige otro punto de partida o destino.',
            )}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onPickOrigin}
              className="nav-btn-primary inline-flex h-9 cursor-pointer items-center gap-1.5 px-4 text-xs"
            >
              <MapPin size={14} aria-hidden="true" />
              <span>{t('wayfinder.chooseOrigin', 'Elegir punto de partida')}</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // 4. Sin ruta alcanzable
  if (!activeRoute) {
    return (
      <div className="px-4 pb-5 pt-2">
        <div
          role="status"
          className="rounded-2xl border border-warm bg-card p-3.5 text-xs text-stone-700 dark:text-stone-300"
        >
          <p className="font-semibold text-stone-900 dark:text-stone-100">
            {t(
              'wayfinder.routeUnavailable',
              'No encontramos una ruta continua entre estos dos puntos.',
            )}
          </p>
          <div className="mt-2.5 flex gap-2">
            <Button variant="secondary" size="sm" onClick={onPickOrigin}>
              {t('wayfinder.chooseOrigin', 'Elegir punto de partida')}
            </Button>
          </div>
        </div>
      </div>
    )
  }

  // 5. Ruta lista (óptima o degradada con diagnóstico honesto)
  const floorRange = floorRangePill(activeRoute)
  const blockingIssues = activeRoute.accessibility.issues.filter((i) => i.severity === 'blocking')
  const warningIssues = activeRoute.accessibility.issues.filter((i) => i.severity === 'warning')
  const isDegradedAccessible =
    profile === 'accessible' &&
    (activeRoute.status === 'degraded-barriers' || blockingIssues.length > 0)
  const isVerifiedStepFree =
    profile === 'accessible' &&
    activeRoute.status === 'ok' &&
    activeRoute.accessibility.fullyStepFree &&
    !activeRoute.accessibility.usesUnverifiedInfra &&
    warningIssues.length === 0
  const showDemoNote = activeRoute.segments.some((s) =>
    s.explicitNodeIds?.some((id) => id.startsWith('demo-')),
  )

  const summaryMeta = [
    activeRoute.shortcutLabel,
    floorRange,
    diffChip,
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-3 px-4 pb-5 pt-1">
      {/* Fila hero editorial: ETA + distancia + llegada (+ CTA Iniciar en móvil) */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span
              className={`text-[26px] font-semibold leading-none tracking-[-0.03em] tabular-nums ${
                profile === 'accessible' && !isDegradedAccessible
                  ? 'text-[var(--nav-blue)]'
                  : 'text-[var(--nav-ink)]'
              }`}
            >
              {formatEtaMinutes(activeRoute.durationSeconds)}
            </span>
            <span className="text-sm font-medium tabular-nums text-[var(--nav-quiet)]">
              {formatDistance(activeRoute.distanceMeters)}
            </span>
          </div>
          <p className="mt-1 truncate text-xs font-medium tabular-nums text-[var(--nav-quiet)]">
            <span>
              {t('wayfinder.arrivalAt', 'Llegada {{time}}', {
                time: formatArrivalClock(activeRoute.durationSeconds),
              })}
            </span>
            {summaryMeta.map((part) => (
              <span key={part}>
                <span aria-hidden="true"> · </span>
                <span>{part}</span>
              </span>
            ))}
          </p>
        </div>

        {!isDesktop && (
          <button
            type="button"
            onClick={onStartNavigation}
            className="nav-btn-primary inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-4 text-[13px]"
          >
            <Navigation size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>{t('wayfinder.startRoute', 'Iniciar recorrido')}</span>
          </button>
        )}
      </div>

      {/* Aviso editorial de accesibilidad honesta */}
      {isDegradedAccessible && (
        <div
          role="alert"
          className="nav-surface rounded-2xl border-amber-500/40 p-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              size={15}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
            />
            <div className="min-w-0 flex-1 space-y-1">
              {blockingIssues.map((issue) => (
                <p
                  key={`${issue.code}-${issue.buildingId ?? ''}-${issue.floor ?? ''}`}
                  className="font-semibold leading-snug text-[var(--nav-ink)]"
                >
                  {t(issue.messageKey, issue.fallbackText, issue.messageVars)}
                </p>
              ))}
              <button
                type="button"
                onClick={() => onSelectProfile('fastest')}
                className="mt-1 inline-flex cursor-pointer items-center font-semibold text-[var(--nav-red)] underline underline-offset-2"
              >
                {t('wayfinder.viewWalkingRoute', 'Ver ruta a pie')}
              </button>
            </div>
          </div>
        </div>
      )}

      {isVerifiedStepFree && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 size={14} aria-hidden="true" className="shrink-0" />
          <span>{t('wayfinder.verifiedStepFree', 'Ruta libre de escaleras verificada')}</span>
        </p>
      )}

      {!isDegradedAccessible &&
        warningIssues.length > 0 &&
        (profile === 'accessible' ||
          warningIssues.some(
            (w) => w.code === 'gps-assumed-ground' || w.code === 'unmapped-interior',
          )) && (
          <div className="space-y-1 text-xs leading-snug text-[var(--nav-quiet)]">
            {(profile === 'accessible'
              ? warningIssues
              : warningIssues.filter(
                  (w) => w.code === 'gps-assumed-ground' || w.code === 'unmapped-interior',
                )
            )
              .slice(0, 2)
              .map((issue) => (
                <div
                  key={`${issue.code}-${issue.buildingId ?? ''}`}
                  className="flex items-start gap-1.5"
                >
                  <AlertTriangle
                    size={13}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
                  />
                  <span>{t(issue.messageKey, issue.fallbackText, issue.messageVars)}</span>
                </div>
              ))}
          </div>
        )}

      {/* Disparador para desplegar pasos desde peek en móvil */}
      {!isDesktop && sheet.isPeek && activeRoute.steps.length > 0 && (
        <button
          type="button"
          onClick={() => sheet.expand?.()}
          className="nav-surface flex h-10 w-full cursor-pointer items-center justify-between rounded-xl px-3.5 text-xs font-semibold text-[var(--nav-ink)] hover:bg-[var(--nav-wash)]"
        >
          <span>
            {t('wayfinder.indoor.seeSteps', 'Ver los {{n}} pasos', {
              n: activeRoute.steps.length,
            })}
          </span>
          <ChevronUp size={15} aria-hidden="true" className="text-[var(--nav-quiet)]" />
        </button>
      )}

      {/* Contenido completo siempre montado para revelar los pasos al arrastrar */}
      <div className="flex flex-col gap-3 border-t border-[var(--nav-line)] pt-2">
        {activeRoute.microaddress && (
          <div className="nav-surface rounded-2xl px-3.5 py-2.5 text-xs">
            <div className="font-semibold text-[var(--nav-ink)]">
              {activeRoute.microaddress.line1}
            </div>
            {activeRoute.microaddress.line2 && (
              <div className="mt-0.5 text-[var(--nav-quiet)]">
                {activeRoute.microaddress.line2}
              </div>
            )}
          </div>
        )}

        <StepList
          steps={activeRoute.steps}
          selectedStepIndex={selectedStepIndex}
          onSelectStep={onSelectStep}
          profile={profile}
        />

        {showDemoNote && (
          <p className="px-1 text-[11px] text-[var(--nav-quiet)]">
            {t(
              'wayfinder.indoor.supposed',
              'Plano de prueba: la posición de las salas es supuesta.',
            )}
          </p>
        )}
      </div>
    </div>
  )
}

export function PlannerSheet(props: PlannerSheetProps) {
  const { t } = useTranslation()
  const {
    isDesktop,
    headerProps,
    headerTopOffset,
    activeRoute,
    comparison,
    sheetRef,
    leftPanelRef,
    onStartNavigation,
  } = props

  const hasExternalHandoff = Boolean(comparison?.externalHandoff)

  // Escritorio: panel lateral izquierdo editorial unificado `w-[380px]`
  if (isDesktop) {
    return (
      <aside
        ref={leftPanelRef}
        aria-label={t('wayfinder.howToGetThere', 'Cómo llegar')}
        className="nav-card pointer-events-auto absolute bottom-4 left-4 top-[calc(16px+env(safe-area-inset-top))] z-30 flex w-[380px] flex-col overflow-hidden rounded-[24px] shadow-[0_18px_48px_rgba(25,26,32,0.14)]"
      >
        <PlannerHeader {...headerProps} variant="embedded" />

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pt-1">
          <PlannerBody {...props} />
        </div>

        {activeRoute && !hasExternalHandoff && (
          <div className="shrink-0 border-t border-[var(--nav-line)] bg-[var(--nav-paper)] px-4 py-3">
            <button
              type="button"
              onClick={onStartNavigation}
              className="nav-btn-primary flex h-11 w-full cursor-pointer items-center justify-center gap-2 text-sm"
            >
              <Navigation size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>{t('wayfinder.startRoute', 'Iniciar recorrido')}</span>
            </button>
          </div>
        )}
      </aside>
    )
  }

  // Móvil: hoja arrastrable no descartable (`peek` muestra ETA + Iniciar + aviso;
  // arrastrar hacia arriba revela el detalle de pasos o apps externas sin cortar el mapa).
  const mobileInitialStop = hasExternalHandoff
    ? 'compact'
    : !activeRoute
      ? 'expanded'
      : 'peek'

  return (
    <DraggableBottomSheet
      isOpen
      dismissible={false}
      onClose={() => {}}
      peekRatio={0.28}
      initialStop={mobileInitialStop}
      topOffset={headerTopOffset}
      sheetRef={sheetRef}
      ariaLabel={t('wayfinder.howToGetThere', 'Cómo llegar')}
    >
      <PlannerBody {...props} />
    </DraggableBottomSheet>
  )
}
