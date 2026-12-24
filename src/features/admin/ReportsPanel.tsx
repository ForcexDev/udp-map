import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  BellRing,
  CheckCheck,
  CheckCircle2,
  MapPin,
  MessageSquare,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useAuthStore } from '@/features/auth/authStore'
import { useMarkCategoryRead, useNotifications } from '@/features/notifications/useNotifications'
import { relativeTime } from '@/shared/utils/datetime'
import type { ContentReport, ModerationStatus } from '@/shared/types/database'
import {
  useClaimModerationReport,
  useModerationQueue,
  useResolveModerationReport,
} from '@/features/moderation/useModeration'
import { REASON_LABELS, TARGET_LABELS } from '@/features/moderation/labels'
import { Dialog } from '@/shared/ui/Dialog'
import { useUIStore } from '@/shared/stores/uiStore'
import { AdminEmpty, AdminError, AdminLoading, AdminScreen } from './AdminScreen'

const FILTERS: Array<{ status: ModerationStatus; labelKey: string }> = [
  { status: 'pending', labelKey: 'admin.filterPending' },
  { status: 'reviewing', labelKey: 'admin.filterReviewing' },
  { status: 'resolved', labelKey: 'admin.filterResolved' },
  { status: 'dismissed', labelKey: 'admin.filterDismissed' },
]

function TeamInbox() {
  const { t } = useTranslation()
  const { data: notifications = [] } = useNotifications()
  const markCategory = useMarkCategoryRead()

  const unread = notifications.filter((n) => n.audience === 'admin' && !n.read_at)
  if (unread.length === 0) return null

  return (
    <section className="mb-7 overflow-hidden rounded-2xl border border-[var(--admin-red)]/30 bg-[var(--admin-red-soft)]">
      <div className="flex items-center gap-3 border-b border-[var(--admin-red)]/15 px-4 py-3">
        <BellRing
          size={16}
          strokeWidth={2}
          className="shrink-0 text-[var(--admin-red)]"
          aria-hidden
        />
        <h2 className="min-w-0 flex-1 text-[13.5px] font-semibold">
          {t('admin.teamInbox', { count: unread.length })}
        </h2>
        <button
          type="button"
          onClick={() => markCategory.mutate('moderation')}
          disabled={markCategory.isPending}
          className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--admin-red)] transition-opacity hover:opacity-75 disabled:opacity-50"
        >
          <CheckCheck size={14} aria-hidden />
          {t('admin.markRead')}
        </button>
      </div>
      <ul className="m-0 list-none divide-y divide-[var(--admin-red)]/10 p-0">
        {unread.slice(0, 4).map((notification) => {
          const relative = relativeTime(notification.created_at)
          return (
            <li key={notification.id} className="flex items-baseline gap-3 px-4 py-2.5">
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                {notification.payload?.kind === 'verified_place_edit' ? (
                  <Link to={notification.url} className="hover:underline">
                    {notification.title} · {notification.body}
                  </Link>
                ) : (
                  notification.title
                )}
              </span>
              <span className="admin-muted shrink-0 text-[11px] tabular-nums">
                {relative.value}
                {relative.unit === 'day' ? ' d' : relative.unit === 'hour' ? ' h' : ' min'}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function snapshotText(report: ContentReport): string {
  const title = typeof report.snapshot.title === 'string' ? report.snapshot.title : ''
  const content = typeof report.snapshot.content === 'string' ? report.snapshot.content : ''
  return [title, content].filter(Boolean).join(' — ') || 'Contenido sin texto disponible.'
}

export function ReportsPanel() {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const showToast = useUIStore((state) => state.showToast)
  const [searchParams] = useSearchParams()
  const [status, setStatus] = useState<ModerationStatus>('pending')
  const [resolution, setResolution] = useState<{
    report: ContentReport
    action: 'dismiss' | 'delete'
  } | null>(null)
  const [note, setNote] = useState('')
  const queue = useModerationQueue(status)
  const claim = useClaimModerationReport()
  const resolve = useResolveModerationReport()

  const highlightedId = searchParams.get('report')
  const reports = queue.data ?? []

  const runResolution = () => {
    if (!resolution || resolve.isPending) return
    resolve.mutate(
      { reportId: resolution.report.id, action: resolution.action, note: note.trim() || undefined },
      {
        onSuccess: () => {
          showToast(
            resolution.report.reason === 'owner_removal'
              ? t('report.reviewed', 'Solicitud revisada.')
              : resolution.action === 'delete'
                ? 'Contenido eliminado y reporte resuelto.'
                : 'Reporte descartado.',
          )
          setResolution(null)
          setNote('')
        },
        onError: (error) =>
          showToast(error instanceof Error ? error.message : 'No se pudo resolver el reporte.'),
      },
    )
  }

  return (
    <AdminScreen
      title={t('admin.sections.reports')}
      description={t('admin.sections.reportsHint')}
      width="narrow"
    >
      <TeamInbox />

      <div
        role="group"
        aria-label={t('admin.sections.reports')}
        className="mb-6 flex flex-wrap items-center gap-1.5"
      >
        {FILTERS.map((filter) => {
          const isActive = status === filter.status
          return (
            <button
              key={filter.status}
              type="button"
              aria-pressed={isActive}
              onClick={() => setStatus(filter.status)}
              className="admin-pill flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold ui-press"
            >
              {t(filter.labelKey)}
              {isActive && reports.length > 0 && (
                <span className="tabular-nums opacity-75">{reports.length}</span>
              )}
            </button>
          )
        })}
      </div>

      {queue.isLoading ? (
        <AdminLoading />
      ) : queue.error ? (
        <AdminError message={t('admin.reportsFailed')} />
      ) : reports.length === 0 ? (
        <AdminEmpty
          icon={
            <CheckCircle2
              size={34}
              strokeWidth={1.4}
              className="admin-muted opacity-50"
              aria-hidden
            />
          }
          title={t('admin.allClear')}
          hint={t('admin.noReportsHere')}
        />
      ) : (
        <div className="admin-line divide-y divide-[var(--admin-line)] border-y">
          {reports.map((report) => {
            const assignedToMe =
              report.assigned_to === user?.id || report.assigned_to === 'demo-admin'
            const canResolve =
              report.status === 'pending' || (report.status === 'reviewing' && assignedToMe)
            const isHighlighted = highlightedId === report.id

            return (
              <article
                key={report.id}
                className={`py-5 ${
                  isHighlighted ? '-mx-3 rounded-2xl bg-[var(--admin-red-soft)] px-3' : ''
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--admin-red)]">
                    {report.target_type.includes('pin') ? (
                      <MapPin size={13} aria-hidden />
                    ) : (
                      <MessageSquare size={13} aria-hidden />
                    )}
                    {TARGET_LABELS[report.target_type]}
                  </span>
                  <span className="admin-muted text-xs tabular-nums">
                    {new Date(report.created_at).toLocaleString('es-CL', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </span>
                </div>

                <h2 className="mt-1.5 text-[17px] font-semibold tracking-[-0.02em]">
                  {REASON_LABELS[report.reason]}
                </h2>

                <blockquote className="admin-line admin-muted m-0 mt-2.5 border-l-2 pl-3.5 text-[13.5px] leading-relaxed">
                  {snapshotText(report)}
                </blockquote>

                {report.details && (
                  <p className="mt-2.5 text-xs leading-relaxed">
                    <span className="admin-muted font-semibold">Contexto:</span> {report.details}
                  </p>
                )}

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="admin-muted text-xs">
                    Reportado por{' '}
                    <span className="font-semibold text-[var(--admin-ink)]">
                      {report.reporter_name || report.reporter_id}
                    </span>
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    {report.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() =>
                          claim.mutate(report.id, {
                            onError: (error) =>
                              showToast(
                                error instanceof Error
                                  ? error.message
                                  : 'No se pudo tomar el caso.',
                              ),
                          })
                        }
                        disabled={claim.isPending}
                        className="admin-btn-primary h-9 cursor-pointer px-4 text-xs ui-press disabled:opacity-50"
                      >
                        Tomar caso
                      </button>
                    )}

                    {report.status === 'reviewing' && !assignedToMe && (
                      <span className="admin-muted text-xs font-medium">
                        Asignado a otro administrador
                      </span>
                    )}

                    {canResolve && assignedToMe && (
                      <>
                        <button
                          type="button"
                          onClick={() => setResolution({ report, action: 'dismiss' })}
                          className="admin-btn-ghost flex h-9 cursor-pointer items-center gap-1.5 px-4 text-xs ui-press"
                        >
                          <XCircle size={14} aria-hidden />
                          {report.reason === 'owner_removal'
                            ? t('report.keepPlace', 'Conservar lugar')
                            : 'Descartar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setResolution({ report, action: 'delete' })}
                          className="admin-btn-danger flex h-9 cursor-pointer items-center gap-1.5 px-4 text-xs ui-press"
                        >
                          <Trash2 size={14} aria-hidden />
                          Eliminar
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {report.resolution_action && (
                  <p className="admin-muted mt-3 flex items-start gap-2 text-xs">
                    {report.resolution_action === 'delete' ? (
                      <CheckCircle2
                        size={14}
                        className="mt-0.5 shrink-0 text-[var(--admin-red)]"
                        aria-hidden
                      />
                    ) : (
                      <XCircle size={14} className="mt-0.5 shrink-0" aria-hidden />
                    )}
                    <span>
                      <span className="font-semibold text-[var(--admin-ink)]">
                        {report.resolution_action === 'delete'
                          ? 'Contenido eliminado'
                          : report.reason === 'owner_removal'
                            ? t('report.kept', 'Lugar conservado')
                            : 'Reporte descartado'}
                      </span>
                      {report.resolution_note ? ` — ${report.resolution_note}` : ''}
                    </span>
                  </p>
                )}
              </article>
            )
          })}
        </div>
      )}

      <Dialog
        open={Boolean(resolution)}
        onOpenChange={(open) => !open && setResolution(null)}
        title={
          resolution?.report.reason === 'owner_removal'
            ? resolution.action === 'delete'
              ? t('report.removePlace', 'Eliminar lugar')
              : t('report.keepPlace', 'Conservar lugar')
            : resolution?.action === 'delete'
              ? 'Eliminar contenido reportado'
              : 'Descartar reporte'
        }
        description={
          resolution?.action === 'delete'
            ? 'Elimina el contenido original de la plataforma. No se puede deshacer.'
            : resolution?.report.reason === 'owner_removal'
              ? t('report.keepHelp', 'El lugar seguirá en el mapa y se cerrará la solicitud.')
              : 'El contenido se conserva y el reporte queda cerrado.'
        }
        contentClassName="admin-shell !bg-[var(--admin-paper)] !border-[var(--admin-line)]"
      >
        <div className="flex flex-col gap-4 pt-1">
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={1000}
            rows={3}
            aria-label={t('admin.resolutionNote')}
            placeholder={t('admin.resolutionNote')}
            className="admin-input resize-none px-3.5 py-2.5 text-sm"
          />
          {resolution?.action === 'delete' && (
            <p className="flex items-start gap-2 text-xs text-[var(--admin-red)]">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden />
              <span>
                Se elimina el contenido, pero el registro permanece en el historial de moderación.
              </span>
            </p>
          )}
          <div className="admin-line flex justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onClick={() => setResolution(null)}
              className="admin-btn-ghost h-10 cursor-pointer px-5 text-xs ui-press"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={runResolution}
              disabled={resolve.isPending}
              className={`${
                resolution?.action === 'delete' ? 'admin-btn-danger' : 'admin-btn-primary'
              } h-10 cursor-pointer px-5 text-xs ui-press disabled:opacity-50`}
            >
              {resolve.isPending ? 'Resolviendo…' : 'Confirmar'}
            </button>
          </div>
        </div>
      </Dialog>
    </AdminScreen>
  )
}
