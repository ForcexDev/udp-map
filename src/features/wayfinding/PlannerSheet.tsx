import { useMemo, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Accessibility,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  LocateFixed,
  MapPin,
  Navigation,
  TrainFront,
} from 'lucide-react'
import { Button } from '@/shared/ui/Button'
import { DraggableBottomSheet } from '@/shared/ui/DraggableBottomSheet'
import type { ComputedRoute, NavProfile, RouteComparison } from '@/shared/utils/routing'
import { PlannerHeader, type PlannerHeaderProps } from './PlannerHeader'

// ─────────────────────────────────────────────────────────────────────────────
// Hoja de planificación / vista previa (`PlannerSheet`).
//
// - Móvil: `DraggableBottomSheet` compacta y limpia con ETA, distancia,
//   accesibilidad y CTA «Iniciar recorrido» (sin lista extensa de pasos).
// - Escritorio: panel lateral izquierdo (`w-[380px]`) que unifica
//   `PlannerHeader` + resumen + botón primario al pie.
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
  sheetRef?: Ref<HTMLDivElement>
  leftPanelRef?: Ref<HTMLDivElement>
  onStartNavigation: () => void
  onSelectProfile: (profile: NavProfile) => void
  onRequestLocation: () => void
  onPickOrigin: () => void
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

function PlannerBody({
  isDesktop,
  profile,
  comparison,
  activeRoute,
  isLoading,
  hasGpsFix,
  originIsGps,
  onStartNavigation,
  onSelectProfile,
  onRequestLocation,
  onPickOrigin,
}: Omit<PlannerSheetProps, 'headerProps' | 'headerTopOffset' | 'sheetRef' | 'leftPanelRef'>) {
  const { t } = useTranslation()

  const externalHandoff = comparison?.externalHandoff ?? null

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

  // 1. Estado de carga (esqueleto sobrio mientras carga el grafo o resuelve GPS)
  if (isLoading) {
    return (
      <div className="flex flex-col gap-3 px-4 pb-5 pt-1" aria-busy="true">
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="h-6 w-24 animate-pulse rounded-lg bg-[var(--nav-wash)]" />
            <div className="h-3.5 w-36 animate-pulse rounded-md bg-[var(--nav-wash)]" />
          </div>
          <div className="h-10 w-32 animate-pulse rounded-full bg-[var(--nav-wash)]" />
        </div>
      </div>
    )
  }

  // 2. Sin GPS cuando el origen es "Tu ubicación" (sin recuadro interior redundante)
  if (originIsGps && !hasGpsFix && !externalHandoff && !activeRoute) {
    return (
      <div className="flex flex-col gap-3 px-4 pb-5 pt-1">
        <div>
          <p className="text-[15px] font-semibold tracking-tight text-[var(--nav-ink)]">
            {t('wayfinder.needLocationTitle', 'Falta el punto de partida')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--nav-quiet)]">
            {t(
              'wayfinder.needLocationBody',
              'Activa tu ubicación o elige desde qué lugar del campus quieres salir.',
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
    )
  }

  // 3. Handoff externo (fuera del campus o viaje inter-campus Centro ↔ Huechuraba)
  if (externalHandoff) {
    return (
      <div className="flex flex-col px-4 pb-5 pt-0.5">
        {/* Bloque superior compacto visible en peek sin cortar los botones de abajo */}
        <div className="flex flex-col gap-2 pb-4">
          <div>
            <p className="text-[15px] font-semibold leading-snug tracking-tight text-[var(--nav-ink)]">
              {externalHandoff.reason === 'cross-campus'
                ? t('wayfinder.crossCampusTitle', 'Viaje entre campus UDP')
                : t('wayfinder.outOfCampusTitle', 'Estás fuera del campus UDP')}
            </p>
            <p className="mt-0.5 text-xs font-medium tabular-nums text-[var(--nav-quiet)]">
              {formatDistance(externalHandoff.straightLineMeters)} ·{' '}
              {externalHandoff.travelMode === 'transit'
                ? t('wayfinder.transitSuggested', 'En transporte público')
                : t('wayfinder.walkingSuggested', 'A pie')}
            </p>
          </div>

          <button
            type="button"
            onClick={onPickOrigin}
            className="nav-btn-primary flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 px-4 text-xs"
          >
            <MapPin size={14} aria-hidden="true" />
            <span>{t('wayfinder.chooseCampusOrigin', 'Elegir partida en el campus')}</span>
          </button>
        </div>

        {/* Al deslizar hacia arriba: primero Google/Apple Maps y debajo entrada sugerida y Metro */}
        <div className="flex flex-col gap-2.5 border-t border-[var(--nav-line)] pt-3.5">
          <div className="grid grid-cols-2 gap-2">
            <a
              href={externalHandoff.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-surface flex h-10 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold hover:bg-[var(--nav-wash)]"
            >
              <ExternalLink size={14} aria-hidden="true" />
              <span>{t('wayfinder.openGoogleMaps', 'Google Maps')}</span>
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
        </div>
      </div>
    )
  }

  // 3B. Mismo origen y destino (directo sobre la hoja, sin caja dentro de caja)
  if (comparison?.sameLocation) {
    return (
      <div role="status" className="flex flex-col gap-3 px-4 pb-5 pt-1">
        <div>
          <p className="text-[15px] font-semibold tracking-tight text-[var(--nav-ink)]">
            {t('wayfinder.sameLocationTitle', 'Ya estás en este lugar')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--nav-quiet)]">
            {t(
              'wayfinder.sameLocationBody',
              'El origen y el destino son el mismo punto. Elige otro punto de partida o destino.',
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onPickOrigin}
          className="nav-btn-primary flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 px-4 text-xs"
        >
          <MapPin size={14} aria-hidden="true" />
          <span>{t('wayfinder.chooseOrigin', 'Elegir punto de partida')}</span>
        </button>
      </div>
    )
  }

  // 4. Sin ruta alcanzable (sin caja interior redundante)
  if (!activeRoute) {
    return (
      <div role="status" className="flex flex-col gap-3 px-4 pb-5 pt-1 text-xs text-[var(--nav-quiet)]">
        <p className="text-[14px] font-semibold text-[var(--nav-ink)]">
          {t(
            'wayfinder.routeUnavailable',
            'No encontramos una ruta continua entre estos dos puntos.',
          )}
        </p>
        <Button variant="secondary" size="pill" onClick={onPickOrigin} className="w-full">
          {t('wayfinder.chooseOrigin', 'Elegir punto de partida')}
        </Button>
      </div>
    )
  }

  // 5. Ruta lista (resumen limpio y sobrio, sin lista verbosa de pasos)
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

  const summaryMeta = [activeRoute.shortcutLabel, floorRange, diffChip].filter(Boolean)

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
        <div role="alert" className="nav-surface rounded-2xl border-amber-500/40 p-3 text-xs">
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
                  {issue.messageVars
                    ? t(issue.messageKey, issue.fallbackText, issue.messageVars)
                    : t(issue.messageKey, issue.fallbackText)}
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
                  <span>
                    {issue.messageVars
                      ? t(issue.messageKey, issue.fallbackText, issue.messageVars)
                      : t(issue.messageKey, issue.fallbackText)}
                  </span>
                </div>
              ))}
          </div>
        )}

      {activeRoute.microaddress && (
        <div className="nav-surface rounded-2xl px-3.5 py-2.5 text-xs">
          <div className="font-semibold text-[var(--nav-ink)]">
            {activeRoute.microaddress.line1}
          </div>
          {activeRoute.microaddress.line2 && (
            <div className="mt-0.5 text-[var(--nav-quiet)]">{activeRoute.microaddress.line2}</div>
          )}
        </div>
      )}

      {showDemoNote && (
        <p className="px-1 text-[11px] text-[var(--nav-quiet)]">
          {t(
            'wayfinder.indoor.supposed',
            'Plano de prueba: la posición de las salas es supuesta.',
          )}
        </p>
      )}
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

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain pt-2">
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

  // Móvil: solo el handoff externo tiene contenido desplegable (Google/Apple Maps,
  // entrada y Metro), por lo que arranca en `peek` con barra de arrastre. El resto de
  // estados (resumen de ruta, mismo lugar, sin GPS) son tarjetas compactas fijas sin
  // barra deslizante engañosa.
  return (
    <DraggableBottomSheet
      isOpen
      dismissible={false}
      draggable={hasExternalHandoff}
      onClose={() => {}}
      peekHeightPx={hasExternalHandoff ? 142 : undefined}
      initialStop={hasExternalHandoff ? 'peek' : 'expanded'}
      topOffset={headerTopOffset}
      sheetRef={sheetRef}
      ariaLabel={t('wayfinder.howToGetThere', 'Cómo llegar')}
    >
      <PlannerBody {...props} />
    </DraggableBottomSheet>
  )
}
