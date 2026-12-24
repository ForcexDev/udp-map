import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, PenTool, ShieldAlert } from 'lucide-react'
import { fetchDashboardStats } from './api'
import { AdminError, AdminLoading, AdminScreen } from './AdminScreen'

export function DashboardPanel() {
  const { t } = useTranslation()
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
    >
      {isLoading ? (
        <AdminLoading />
      ) : error || !stats ? (
        <AdminError message={t('admin.statsFailed')} />
      ) : (
        <div className="flex flex-col gap-10">
          {/* Alerta accionable: solo aparece cuando hay denuncias por revisar. */}
          {stats.pendingReports > 0 && (
            <Link
              to="/admin/moderacion"
              className="group flex items-center gap-4 rounded-2xl border border-[var(--admin-red)]/35 bg-[var(--admin-red-soft)] px-5 py-4 transition-opacity hover:opacity-90 ui-press"
            >
              <ShieldAlert
                size={20}
                strokeWidth={2}
                className="shrink-0 text-[var(--admin-red)]"
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold tracking-[-0.015em]">
                  {t('admin.pendingReports', { count: stats.pendingReports })}
                </p>
                <p className="admin-muted mt-0.5 text-xs">{t('admin.pendingReportsHint')}</p>
              </div>
              <ArrowRight
                size={17}
                className="shrink-0 text-[var(--admin-red)] transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </Link>
          )}

          {/* Comunidad */}
          <section>
            <h2 className="admin-label mb-3">{t('admin.community')}</h2>
            <dl className="admin-line m-0 grid grid-cols-2 divide-x divide-y divide-[var(--admin-line)] border-y sm:grid-cols-3 sm:divide-y-0">
              <MetricCell
                label={t('admin.totalUsers')}
                value={stats.totalUsers}
                to="/admin/usuarios"
              />
              <MetricCell label={t('admin.totalKarma')} value={stats.totalKarma} />
              <MetricCell
                label={t('admin.pushSubscribers')}
                value={stats.pushSubscribers}
                hint={t('admin.pushSubscribersHint')}
                to="/admin/difusion"
                className="col-span-2 sm:col-span-1"
              />
            </dl>
          </section>

          {/* Mapa */}
          <section>
            <h2 className="admin-label mb-3">{t('admin.theMap')}</h2>
            <dl className="admin-line m-0 grid grid-cols-2 divide-x divide-y divide-[var(--admin-line)] border-y sm:grid-cols-3 sm:divide-y-0">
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
              <MetricCell
                label={t('admin.upcomingEvents')}
                value={stats.upcomingEvents}
                className="col-span-2 sm:col-span-1"
              />
            </dl>
          </section>

          {/* Distribución de roles */}
          <section>
            <h2 className="admin-label mb-3">{t('admin.roles')}</h2>
            <dl className="admin-line m-0 grid grid-cols-2 divide-x divide-y divide-[var(--admin-line)] border-y sm:grid-cols-4 sm:divide-y-0">
              <RoleCell label={t('admin.students')} value={stats.roleCounts.student} />
              <RoleCell label={t('admin.moderators')} value={stats.roleCounts.moderator} />
              <RoleCell label={t('admin.admins')} value={stats.roleCounts.admin} highlight />
              <RoleCell label={t('admin.guests')} value={stats.roleCounts.guest} />
            </dl>
          </section>

          {/* Accesos rápidos */}
          <section>
            <h2 className="admin-label mb-3">{t('admin.tools')}</h2>
            <div className="admin-line divide-y divide-[var(--admin-line)] border-y">
              <ToolRow
                to="/admin/mapeo"
                icon={PenTool}
                label={t('admin.mappingTool')}
                hint={t('admin.mappingToolHint')}
              />
              <ToolRow
                to="/admin/facultades"
                icon={Building2}
                label={t('admin.facultiesTool')}
                hint={t('admin.facultiesToolHint')}
              />
            </div>
          </section>
        </div>
      )}
    </AdminScreen>
  )
}

function MetricCell({
  label,
  value,
  hint,
  to,
  accent = false,
  className = '',
}: {
  label: string
  value: number
  hint?: string
  to?: string
  accent?: boolean
  className?: string
}) {
  const inner = (
    <div className="flex flex-col-reverse gap-1.5">
      <dt className="admin-muted flex items-end justify-between gap-2 text-[13px] font-medium leading-snug">
        <span>{label}</span>
        {to && (
          <ArrowRight
            size={14}
            className="mb-0.5 shrink-0 opacity-45 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
            aria-hidden
          />
        )}
      </dt>
      <dd
        className={`admin-metric m-0 text-[clamp(2rem,4vw,2.65rem)] ${
          accent ? 'text-[var(--admin-red)]' : ''
        }`}
      >
        {value}
      </dd>
      {hint && <span className="admin-muted order-first text-[11.5px] leading-snug">{hint}</span>}
    </div>
  )

  if (!to) {
    return <div className={`px-4 py-5 first:pl-0 sm:px-6 ${className}`}>{inner}</div>
  }
  return (
    <Link
      to={to}
      className={`admin-row-hover group block px-4 py-5 sm:px-6 ${className}`}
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
    <div className="flex flex-col-reverse gap-1 px-4 py-4 sm:px-5">
      <dt className="admin-muted text-xs font-medium">{label}</dt>
      <dd
        className={`admin-metric m-0 text-2xl ${highlight ? 'text-[var(--admin-red)]' : ''}`}
      >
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
}: {
  to: string
  icon: typeof PenTool
  label: string
  hint: string
}) {
  return (
    <Link to={to} className="admin-row-hover group flex items-center gap-4 px-2 py-4">
      <Icon size={18} strokeWidth={1.8} className="admin-muted shrink-0" aria-hidden />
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
