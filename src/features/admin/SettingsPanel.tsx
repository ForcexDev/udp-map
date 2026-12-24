import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Loader2, LogIn, MapPinOff, Send, UserPlus } from 'lucide-react'
import { PushCard } from '@/features/notifications/PushCard'
import { usePushStore } from '@/features/notifications/pushStore'
import { useUIStore } from '@/shared/stores/uiStore'
import {
  describeSelfPushTest,
  fetchPushDeliveryStats,
  PUSH_STATS_DAYS,
  sendSelfPushTest,
} from './api'
import type { PushServiceStat } from './api'
import { AdminScreen } from './AdminScreen'

const DELIVERY_STATS_KEY = ['admin', 'push-delivery-stats'] as const

export function SettingsPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const devUnlockMap = useUIStore((s) => s.devUnlockMap)
  const setDevUnlockMap = useUIStore((s) => s.setDevUnlockMap)
  const openProfileSetupPreview = useUIStore((s) => s.openProfileSetupPreview)
  const openLoginModal = useUIStore((s) => s.openLoginModal)
  const openTutorial = useUIStore((s) => s.openTutorial)
  const showToast = useUIStore((s) => s.showToast)
  const pushState = usePushStore((s) => s.state)
  const endpoint = usePushStore((s) => s.endpoint)
  const [testing, setTesting] = useState(false)

  const runSelfTest = async () => {
    setTesting(true)
    try {
      const result = await sendSelfPushTest()
      showToast(
        describeSelfPushTest(result)
          .map((part) =>
            t(
              part.key,
              part.count === undefined
                ? { defaultValue: part.fallback }
                : { count: part.count, defaultValue: part.fallback },
            ),
          )
          .join(' '),
      )
      void queryClient.invalidateQueries({ queryKey: DELIVERY_STATS_KEY })
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : t('admin.push.test.failedToSend', 'No se pudo enviar la prueba.'),
      )
    } finally {
      setTesting(false)
    }
  }

  return (
    <AdminScreen
      title={t('admin.sections.settings')}
      description={t('admin.sections.settingsHint')}
      width="narrow"
    >
      <div className="flex flex-col gap-10">
        {/* Este dispositivo */}
        <section>
          <h2 className="admin-label mb-3">{t('admin.thisDevice')}</h2>
          <div className="flex flex-col gap-3">
            <PushCard />

            <div className="admin-line flex flex-col gap-3 border-y py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{t('admin.testPushHere')}</p>
                <p className="admin-muted mt-0.5 text-xs leading-snug">{t('admin.testPushHint')}</p>
              </div>
              <button
                type="button"
                onClick={() => void runSelfTest()}
                disabled={testing || pushState !== 'subscribed'}
                className="admin-btn-ghost flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 px-4 text-xs ui-press disabled:cursor-not-allowed disabled:opacity-40"
              >
                {testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} aria-hidden />}
                {testing ? t('admin.sending') : t('admin.sendTest')}
              </button>
            </div>

            {endpoint && (
              <p className="admin-muted text-xs leading-relaxed">
                {t('admin.registeredEndpoint')}{' '}
                <code className="break-all font-mono text-[11px]">
                  {endpoint.length > 72 ? `${endpoint.slice(0, 72)}…` : endpoint}
                </code>
              </p>
            )}
          </div>
        </section>

        {/* Entregas por servicio */}
        <section>
          <h2 className="admin-label mb-3">
            {t('admin.push.stats.title', {
              days: PUSH_STATS_DAYS,
              defaultValue: `Entregas de los últimos ${PUSH_STATS_DAYS} días por servicio`,
            })}
          </h2>
          <DeliveryStatsCard />
        </section>

        {/* Mapa */}
        <section>
          <h2 className="admin-label mb-3">{t('admin.theMap')}</h2>
          <button
            type="button"
            onClick={() => setDevUnlockMap(!devUnlockMap)}
            aria-pressed={devUnlockMap}
            className="admin-line admin-row-hover flex w-full cursor-pointer items-center gap-4 border-y px-1 py-4 text-left ui-press"
          >
            <MapPinOff
              size={19}
              strokeWidth={1.8}
              className={devUnlockMap ? 'shrink-0 text-[var(--admin-red)]' : 'admin-muted shrink-0'}
              aria-hidden
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">
                {devUnlockMap ? t('admin.mapUnlocked') : t('admin.unlockMap')}
              </span>
              <span className="admin-muted mt-0.5 block text-xs leading-snug">
                {t('admin.unlockMapHint')}
              </span>
            </span>
            <span
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                devUnlockMap ? 'bg-[var(--admin-red)]' : 'bg-[var(--admin-line)]'
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  devUnlockMap ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
        </section>

        {/* Vista previa de inicio */}
        <section>
          <h2 className="admin-label mb-1">
            {t('admin.previewOnboarding', 'Vista previa de inicio')}
          </h2>
          <p className="admin-muted mb-3 text-xs leading-relaxed">
            {t(
              'admin.previewOnboardingHint',
              'Abre estos flujos en el mapa sin tocar tu perfil, tu sesión ni la base de datos.',
            )}
          </p>
          <div className="admin-line divide-y divide-[var(--admin-line)] border-y">
            <PreviewRow
              icon={UserPlus}
              label={t('admin.previewProfileSetup', 'Elegir facultad')}
              onClick={() => {
                openProfileSetupPreview()
                navigate('/mapa')
              }}
            />
            <PreviewRow
              icon={LogIn}
              label={t('admin.previewLogin', 'Inicio de sesión')}
              onClick={() => {
                openLoginModal()
                navigate('/mapa')
              }}
            />
            <PreviewRow
              icon={BookOpen}
              label={t('admin.previewWelcome', 'Bienvenida')}
              onClick={() => {
                openTutorial()
                navigate('/mapa')
              }}
            />
          </div>
        </section>
      </div>
    </AdminScreen>
  )
}

function PreviewRow({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof UserPlus
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="admin-row-hover flex w-full cursor-pointer items-center gap-3.5 px-1 py-3.5 text-left text-sm font-semibold ui-press"
    >
      <Icon size={16} strokeWidth={1.85} className="shrink-0 text-[var(--admin-red)]" aria-hidden />
      <span className="flex-1">{label}</span>
    </button>
  )
}

function StatCell({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse">
      <dt className="admin-muted mt-1 truncate text-[11px] font-medium">{label}</dt>
      <dd className={`admin-metric m-0 text-xl ${value > 0 ? tone : 'opacity-30'}`}>{value}</dd>
    </div>
  )
}

function DeliveryStatsCard() {
  const { t, i18n } = useTranslation()
  const { data, isPending, isError } = useQuery({
    queryKey: [...DELIVERY_STATS_KEY, PUSH_STATS_DAYS],
    queryFn: () => fetchPushDeliveryStats(PUSH_STATS_DAYS),
  })

  if (isPending) {
    return (
      <div className="admin-line admin-muted flex items-center gap-2 border-y py-4 text-xs font-medium">
        <Loader2 size={14} className="animate-spin" />
        {t('admin.loading', 'Cargando…')}
      </div>
    )
  }

  if (isError) {
    return (
      <p className="admin-line admin-muted m-0 border-y py-4 text-xs">
        {t('admin.push.stats.loadFailed', 'No se pudieron cargar las entregas.')}
      </p>
    )
  }

  if (data === null) {
    const migration = '20261021000100'
    return (
      <p className="admin-line admin-muted m-0 border-y py-4 text-xs leading-relaxed">
        {t('admin.push.stats.missingMigration', {
          migration,
          defaultValue: `Para ver las entregas por servicio, aplica la migración ${migration} en Supabase (SQL Editor).`,
        })}
      </p>
    )
  }

  if (data.length === 0) {
    return (
      <p className="admin-line admin-muted m-0 border-y py-4 text-xs">
        {t('admin.push.stats.empty', {
          days: PUSH_STATS_DAYS,
          defaultValue: `No ha salido ninguna entrega en los últimos ${PUSH_STATS_DAYS} días.`,
        })}
      </p>
    )
  }

  const when = (stat: PushServiceStat) =>
    stat.lastAt
      ? new Date(stat.lastAt).toLocaleString(i18n.language, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null

  return (
    <div>
      <ul className="admin-line m-0 list-none divide-y divide-[var(--admin-line)] border-y p-0">
        {data.map((stat) => (
          <li key={stat.host} className="flex flex-col gap-3 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <code className="min-w-0 truncate font-mono text-xs font-semibold" title={stat.host}>
                {stat.host}
              </code>
              {when(stat) && (
                <span className="admin-muted shrink-0 text-[11px] tabular-nums">
                  {t('admin.push.stats.lastAt', {
                    when: when(stat),
                    defaultValue: `Última: ${when(stat)}`,
                  })}
                </span>
              )}
            </div>

            <dl className="m-0 grid grid-cols-4 gap-3">
              <StatCell
                label={t('admin.push.stats.colSent', 'Enviadas')}
                value={stat.sent}
                tone="text-emerald-700 dark:text-emerald-400"
              />
              <StatCell
                label={t('admin.push.stats.colFailed', 'Fallidas')}
                value={stat.failed}
                tone="text-[var(--admin-red)]"
              />
              <StatCell
                label={t('admin.push.stats.colExpired', 'Caducadas')}
                value={stat.expired}
                tone="text-amber-700 dark:text-amber-400"
              />
              <StatCell
                label={t('admin.push.stats.colPending', 'Pendientes')}
                value={stat.pending}
                tone=""
              />
            </dl>

            {stat.lastError && (
              <p
                className="m-0 line-clamp-2 break-words rounded-xl bg-[var(--admin-red-soft)] px-3 py-2 text-xs text-[var(--admin-red)]"
                title={stat.lastError}
              >
                <span className="font-semibold">
                  {t('admin.push.stats.lastError', 'Último error:')}
                </span>{' '}
                {stat.lastError}
              </p>
            )}
          </li>
        ))}
      </ul>
      <p className="admin-muted m-0 pt-2.5 text-xs leading-snug">
        {t(
          'admin.push.stats.hint',
          'Cuenta entregas, no dispositivos. «Caducadas» son suscripciones que el servicio dio por muertas.',
        )}
      </p>
    </div>
  )
}
