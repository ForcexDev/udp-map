import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  MapPin,
  Megaphone,
  PenTool,
  ShieldAlert,
  Users,
} from 'lucide-react'
import { fetchDashboardStats } from './api'
import { AdminError, AdminLoading, AdminScreen, AdminTabs } from './AdminScreen'
import { ActivityLogPanel } from './ActivityLogPanel'

type DashboardTab = 'overview' | 'activity'

export function DashboardPanel() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: DashboardTab = searchParams.get('tab') === 'actividad' ? 'activity' : 'overview'

  const setTab = (next: DashboardTab) => {
    setSearchParams(next === 'activity' ? { tab: 'actividad' } : {}, { replace: true })
  }

  const {
    data: stats,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: fetchDashboardStats,
  })

  return (
    <AdminScreen
      title={t('admin.sections.dashboard')}
      description={t('admin.sections.dashboardHint')}
      width={tab === 'activity' ? 'narrow' : 'wide'}
      tabs={
        <AdminTabs<DashboardTab>
          ariaLabel={t('admin.sections.dashboard')}
          active={tab}
          onChange={setTab}
          items={[
            { id: 'overview', label: t('admin.tabOverview', 'Estado') },
            { id: 'activity', label: t('admin.tabActivity', 'Actividad') },
          ]}
        />
      }
    >
      {tab === 'activity' ? (
        <ActivityLogPanel embedded />
      ) : isLoading ? (
        <AdminLoading />
      ) : error || !stats ? (
        <AdminError message={t('admin.statsFailed')} />
      ) : (
        <div className="flex flex-col gap-9">
          {/* Estado de moderación: suma denuncias, lugares sugeridos y eventos por verificar */}
          <ModerationStatusCard
            pendingReports={stats.pendingReports}
            pendingEvents={stats.pendingEvents}
            pendingPlaces={stats.pendingPlaces}
          />

          {/* Accesos rápidos útiles en teléfono y escritorio */}
          <section>
            <h2 className="admin-label mb-2.5">{t('admin.quickActions', 'Acciones rápidas')}</h2>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/admin/difusion"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--admin-red-solid)] px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 ui-press"
              >
                <Megaphone size={14} aria-hidden />
                {t('admin.sections.broadcast')}
              </Link>
              <Link
                to="/admin/usuarios"
                className="admin-btn-ghost inline-flex h-10 items-center gap-2 px-4 text-xs ui-press"
              >
                <Users size={14} aria-hidden />
                {t('admin.sections.users')}
              </Link>
              <Link
                to="/admin/contenido"
                className="admin-btn-ghost inline-flex h-10 items-center gap-2 px-4 text-xs ui-press"
              >
                <MapPin size={14} aria-hidden />
                {t('admin.sections.content')}
              </Link>
            </div>
          </section>

          {/* Resumen equilibrado: gap-px elimina costuras sueltas en rejillas 2D */}
          <section>
            <h2 className="admin-label mb-3">{t('admin.community')}</h2>
            <dl
              className="admin-line m-0 grid grid-cols-2 gap-px border-y sm:grid-cols-3"
              style={{ background: 'var(--admin-line)' }}
            >
              <MetricCell
                label={t('admin.totalUsers')}
                value={stats.totalUsers}
                to="/admin/usuarios"
              />
              <MetricCell
                label={t('admin.pushSubscribers')}
                value={stats.pushSubscribers}
                hint={t('admin.pushSubscribersHint')}
                to="/admin/difusion"
              />
              <MetricCell
                label={t('admin.activePins')}
                value={stats.activePins}
                hint={t('admin.activePinsHint', { count: stats.totalPins })}
                to="/admin/contenido"
              />
              <MetricCell
                label={t('admin.pinsToday')}
                value={stats.pinsToday}
                accent={stats.pinsToday > 0}
              />
              <MetricCell label={t('admin.upcomingEvents')} value={stats.upcomingEvents} />
              <MetricCell label={t('admin.totalKarma')} value={stats.totalKarma} />
            </dl>
          </section>

          {/* Distribución de roles */}
          <section>
            <h2 className="admin-label mb-3">{t('admin.roles')}</h2>
            <dl
              className="admin-line m-0 grid grid-cols-2 gap-px border-y sm:grid-cols-4"
              style={{ background: 'var(--admin-line)' }}
            >
              <RoleCell label={t('admin.students')} value={stats.roleCounts.student} />
              <RoleCell label={t('admin.moderators')} value={stats.roleCounts.moderator} />
              <RoleCell label={t('admin.admins')} value={stats.roleCounts.admin} highlight />
              <RoleCell label={t('admin.guests')} value={stats.roleCounts.guest} />
            </dl>
          </section>

          {/* Herramientas */}
          <section>
            <h2 className="admin-label mb-3">{t('admin.tools')}</h2>
            <div className="admin-line divide-y divide-[var(--admin-line)] border-y">
              <ToolRow
                to="/admin/contenido?tab=facultades"
                icon={Building2}
                label={t('admin.facultiesTool')}
                hint={t('admin.facultiesToolHint')}
              />
              <ToolRow
                to="/admin/mapeo"
                icon={PenTool}
                label={t('admin.mappingTool')}
                hint={t('admin.mappingToolHint')}
                desktopOnly
              />
            </div>
          </section>
        </div>
      )}
    </AdminScreen>
  )
}

function ModerationStatusCard({
  pendingReports,
  pendingEvents,
  pendingPlaces,
}: {
  pendingReports: number
  pendingEvents: number
  pendingPlaces: number
}) {
  const { t } = useTranslation()
  const total = pendingReports + pendingEvents + pendingPlaces

  if (total === 0) {
    return (
      <Link
        to="/admin/moderacion"
        className="admin-surface admin-line admin-row-hover group flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 ui-press"
      >
        <CheckCircle2
          size={18}
          strokeWidth={2}
          className="shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden
        />
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold tracking-[-0.01em]">
            {t('admin.allClearTitle', 'Todo al día')}
          </p>
          <p className="admin-muted text-xs">
            {t('admin.allClearHintFull', 'Sin denuncias, lugares ni eventos pendientes de revisión.')}
          </p>
        </div>
        <ArrowRight
          size={15}
          className="admin-muted shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--admin-red)]"
          aria-hidden
        />
      </Link>
    )
  }

  const parts: string[] = []
  if (pendingReports > 0) {
    parts.push(
      pendingReports === 1
        ? t('admin.pendingReportOne', '1 denuncia')
        : t('admin.pendingReportMany', {
            count: pendingReports,
            defaultValue: `${pendingReports} denuncias`,
          }),
    )
  }
  if (pendingEvents > 0) {
    parts.push(
      pendingEvents === 1
        ? t('admin.pendingEventOne', '1 evento por verificar')
        : t('admin.pendingEventMany', {
            count: pendingEvents,
            defaultValue: `${pendingEvents} eventos por verificar`,
          }),
    )
  }
  if (pendingPlaces > 0) {
    parts.push(
      pendingPlaces === 1
        ? t('admin.pendingPlaceOne', '1 lugar sugerido')
        : t('admin.pendingPlaceMany', {
            count: pendingPlaces,
            defaultValue: `${pendingPlaces} lugares sugeridos`,
          }),
    )
  }

  const heading =
    pendingEvents === total
      ? total === 1
        ? t('admin.pendingEventsOnlyOne', '1 evento por verificar')
        : t('admin.pendingEventsOnlyMany', {
            count: total,
            defaultValue: `${total} eventos por verificar`,
          })
      : pendingPlaces === total
        ? total === 1
          ? t('admin.pendingPlacesOnlyOne', '1 lugar por verificar')
          : t('admin.pendingPlacesOnlyMany', {
              count: total,
              defaultValue: `${total} lugares por verificar`,
            })
        : pendingReports === total
          ? t('admin.pendingReports', { count: pendingReports })
          : t('admin.pendingItemsTotal', {
              count: total,
              defaultValue: `${total} pendientes de revisión`,
            })

  const hint =
    parts.length > 1
      ? parts.join(' · ')
      : pendingReports === total
        ? t('admin.pendingReportsHint')
        : t('admin.pendingReviewHint', 'Abre Revisión para verificar y responder.')

  const hasReports = pendingReports > 0
  const StatusIcon = hasReports ? ShieldAlert : pendingEvents === total ? Calendar : MapPin

  return (
    <Link
      to="/admin/moderacion"
      className={
        hasReports
          ? 'group flex items-center gap-4 rounded-2xl border border-[var(--admin-red)]/35 bg-[var(--admin-red-soft)] px-4 py-3.5 transition-opacity hover:opacity-90 ui-press'
          : 'admin-surface admin-line admin-row-hover group flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 ui-press'
      }
    >
      <StatusIcon
        size={18}
        strokeWidth={2}
        className="shrink-0 text-[var(--admin-red)]"
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--admin-ink)]">
          {heading}
        </p>
        <p className="admin-muted text-xs">{hint}</p>
      </div>
      <ArrowRight
        size={15}
        className={
          hasReports
            ? 'shrink-0 text-[var(--admin-red)] transition-transform group-hover:translate-x-0.5'
            : 'admin-muted shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--admin-red)]'
        }
        aria-hidden
      />
    </Link>
  )
}

function MetricCell({
  label,
  value,
  hint,
  to,
  accent = false,
}: {
  label: string
  value: number
  hint?: string
  to?: string
  accent?: boolean
}) {
  const inner = (
    <div className="flex h-full flex-col gap-1">
      <dd
        className={`admin-metric m-0 text-[clamp(1.9rem,4vw,2.55rem)] leading-none ${
          accent ? 'text-[var(--admin-red)]' : ''
        }`}
      >
        {value}
      </dd>
      <dt className="admin-muted mt-1 flex items-center justify-between gap-2 text-[13px] font-medium leading-snug">
        <span>{label}</span>
        {to && (
          <ArrowRight
            size={14}
            className="shrink-0 text-[var(--admin-red)] opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
            aria-hidden
          />
        )}
      </dt>
      {hint && <span className="admin-muted text-[11.5px] leading-snug">{hint}</span>}
    </div>
  )

  if (!to) {
    return <div className="bg-[var(--admin-paper)] px-4 py-5 sm:px-6">{inner}</div>
  }
  return (
    <Link
      to={to}
      className="group block bg-[var(--admin-paper)] px-4 py-5 transition-colors hover:bg-[var(--admin-subtle)] sm:px-6"
    >
      {inner}
    </Link>
  )
}

function RoleCell({
  label,
  value,
  highlight = false,
}: {
  label: string
  value: number
  highlight?: boolean
}) {
  return (
    <div className="flex flex-col-reverse gap-1 bg-[var(--admin-paper)] px-4 py-4 sm:px-5">
      <dt className="admin-muted text-xs font-medium">{label}</dt>
      <dd className={`admin-metric m-0 text-2xl ${highlight ? 'text-[var(--admin-red)]' : ''}`}>
        {value}
      </dd>
    </div>
  )
}

function ToolRow({
  to,
  icon: Icon,
  label,
  hint,
  desktopOnly = false,
}: {
  to: string
  icon: typeof PenTool
  label: string
  hint: string
  desktopOnly?: boolean
}) {
  return (
    <Link
      to={to}
      className={`admin-row-hover group flex items-center gap-4 px-2 py-4 ${
        desktopOnly ? 'opacity-80 lg:opacity-100' : ''
      }`}
    >
      <Icon
        size={18}
        strokeWidth={1.8}
        className="admin-muted shrink-0 transition-colors group-hover:text-[var(--admin-red)]"
        aria-hidden
      />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold tracking-[-0.015em]">{label}</span>
        <span className="admin-muted block text-xs leading-snug">{hint}</span>
      </span>
      <ArrowRight
        size={16}
        className="admin-muted shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--admin-red)]"
        aria-hidden
      />
    </Link>
  )
}
