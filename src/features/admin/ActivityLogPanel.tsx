import { useTranslation } from 'react-i18next'
import i18n from '@/shared/lib/i18n'
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  History,
  MapPin,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Trash2,
  TriangleAlert,
  UserCog,
  UserPen,
  type LucideIcon,
} from 'lucide-react'
import type { ActivityAction, ActivityEntry } from './types'
import { fetchRecentActivity } from './api'
import { AdminEmpty, AdminError, AdminLoading, AdminScreen } from './AdminScreen'

const LOOKS: Record<ActivityAction, { label: string; icon: LucideIcon; urgent?: boolean }> = {
  pin_created: { label: 'Pin publicado', icon: MapPin },
  pin_deleted: { label: 'Pin eliminado', icon: Trash2 },
  pin_verified: { label: 'Pin verificado', icon: ShieldCheck },
  pin_unverified: { label: 'Verificación retirada', icon: ShieldX },
  report_filed: { label: 'Denuncia', icon: ShieldAlert, urgent: true },
  report_claimed: { label: 'Caso tomado', icon: ShieldAlert },
  report_resolved: { label: 'Denuncia resuelta', icon: ShieldCheck },
  report_dismissed: { label: 'Denuncia descartada', icon: ShieldX },
  role_changed: { label: 'Cambio de rol', icon: UserCog },
  profile_updated: { label: 'Perfil editado', icon: UserPen },
  broadcast_sent: { label: 'Difusión enviada', icon: Megaphone, urgent: true },
}

const FALLBACK = { label: 'Actividad', icon: History, urgent: false }
const lookFor = (action: string) => LOOKS[action as ActivityAction] ?? FALLBACK

function dayLabel(date: Date): string {
  const today = new Date()
  const yesterday = new Date(today.getTime() - 86_400_000)
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()

  if (sameDay(date, today)) return i18n.t('admin.today')
  if (sameDay(date, yesterday)) return i18n.t('admin.yesterday')
  return date.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' })
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

export function ActivityLogPanel({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation()
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'activity'],
    queryFn: fetchRecentActivity,
  })

  const groups = useMemo(() => {
    const byDay = new Map<string, { date: Date; items: ActivityEntry[] }>()
    for (const item of data?.entries ?? []) {
      const date = new Date(item.timestamp)
      const key = dayKey(date)
      const group = byDay.get(key)
      if (group) group.items.push(item)
      else byDay.set(key, { date, items: [item] })
    }
    return [...byDay.values()].sort((a, b) => b.date.getTime() - a.date.getTime())
  }, [data])

  const body = isLoading ? (
        <AdminLoading />
      ) : error ? (
        <AdminError message={t('admin.activityFailed')} />
      ) : (
        <div className="flex flex-col gap-8">
          {data && !data.fromLog && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4">
              <TriangleAlert
                size={17}
                className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{t('admin.logInactive')}</p>
                <p className="admin-muted mt-0.5 text-xs leading-relaxed">
                  {t('admin.logInactiveHint', { migration: '20260828000000' })}
                </p>
              </div>
            </div>
          )}

          {groups.length === 0 ? (
            <AdminEmpty
              icon={
                <History
                  size={34}
                  strokeWidth={1.4}
                  className="admin-muted opacity-50"
                  aria-hidden
                />
              }
              title={t('admin.nothingYet')}
              hint={t('admin.activityEmptyHint')}
            />
          ) : (
            groups.map((group) => (
              <section key={dayKey(group.date)}>
                <h2
                  className="admin-label sticky top-0 z-10 -mx-2 px-2 py-2 capitalize backdrop-blur-xs"
                  style={{ background: 'color-mix(in srgb, var(--admin-paper) 92%, transparent)' }}
                >
                  {dayLabel(group.date)}
                </h2>
                <ul className="admin-line m-0 list-none divide-y divide-[var(--admin-line)] border-y p-0">
                  {group.items.map((item) => {
                    const look = lookFor(item.action)
                    const Icon = look.icon
                    return (
                      <li key={item.id} className="flex items-center gap-3.5 py-3.5">
                        <Icon
                          size={16}
                          strokeWidth={1.85}
                          className={`shrink-0 ${look.urgent ? 'text-[var(--admin-red)]' : 'admin-muted'}`}
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <span className="admin-muted block text-xs">
                            <span className="font-semibold text-[var(--admin-ink)]">
                              {look.label}
                            </span>
                            {item.actorName ? ` · ${item.actorName}` : ''}
                          </span>
                          <span className="block truncate text-[14px] font-medium">
                            {item.summary}
                          </span>
                        </div>
                        <span className="admin-muted shrink-0 text-xs tabular-nums">
                          {new Date(item.timestamp).toLocaleTimeString('es-CL', {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      )

  if (embedded) return body

  return (
    <AdminScreen
      title={t('admin.sections.activity')}
      description={t('admin.sections.activityHint')}
      width="narrow"
    >
      {body}
    </AdminScreen>
  )
}
