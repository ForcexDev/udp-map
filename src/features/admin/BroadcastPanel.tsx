import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  Bell,
  BellOff,
  ChevronDown,
  Loader2,
  MapPin,
  Search,
  Send,
  TriangleAlert,
  X,
} from 'lucide-react'
import { usePushSubscription } from '@/features/notifications/usePushSubscription'
import {
  triggerServerPushTest,
  fetchPushSubscriberCount,
  fetchAdminPins,
  fetchPushSubscribers,
  deletePushSubscriberDevice,
} from './api'
import { deviceName } from './deviceName'
import type { PushSubscriber } from './api'
import { pinContext } from './pinContext'
import { categoryById } from '@/shared/data/campusData'
import type { Pin } from '@/shared/types/database'
import { useUIStore } from '@/shared/stores/uiStore'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { AdminScreen } from './AdminScreen'

export function BroadcastPanel() {
  const { t } = useTranslation()
  const { state: pushState } = usePushSubscription()
  const showToast = useUIStore((s) => s.showToast)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [linkedPin, setLinkedPin] = useState<Pin | null>(null)
  const [pinSearch, setPinSearch] = useState('')
  const [showSubscribers, setShowSubscribers] = useState(false)
  const [unsubscribing, setUnsubscribing] = useState<PushSubscriber | null>(null)
  const queryClient = useQueryClient()

  const { data: recipients = 0 } = useQuery({
    queryKey: ['admin', 'push-subscriber-count'],
    queryFn: fetchPushSubscriberCount,
  })

  const { data: subscribers } = useQuery({
    queryKey: ['admin', 'push-subscribers'],
    queryFn: fetchPushSubscribers,
  })

  const { data: pinResults = [] } = useQuery({
    queryKey: ['admin', 'pins', 'broadcast-search', pinSearch],
    queryFn: () => fetchAdminPins({ search: pinSearch }),
    enabled: pinSearch.trim().length >= 2 && !linkedPin,
  })

  const subscribed = pushState === 'subscribed'
  const ready = title.trim().length > 0 && body.trim().length > 0

  const removeDevice = async (sub: PushSubscriber) => {
    try {
      await deletePushSubscriberDevice(sub.endpoint)
      showToast(`${sub.name ?? 'El dispositivo'} ya no recibirá avisos en ese aparato.`)
      await queryClient.invalidateQueries({ queryKey: ['admin', 'push-subscribers'] })
      await queryClient.invalidateQueries({ queryKey: ['admin', 'push-subscriber-count'] })
      await queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] })
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo dar de baja el dispositivo.')
    } finally {
      setUnsubscribing(null)
    }
  }

  const send = async () => {
    setSending(true)
    try {
      const res = await triggerServerPushTest(
        title.trim(),
        body.trim(),
        linkedPin ? `/mapa?pin=${linkedPin.id}` : '/',
      )
      showToast(
        res.failed > 0
          ? t('admin.push.broadcast.partial', {
              sent: res.sent,
              processed: res.processed,
              failed: res.failed,
              defaultValue: `Enviado a ${res.sent} de ${res.processed}. ${res.failed} no llegaron.`,
            })
          : t('admin.push.broadcast.sent', {
              count: res.sent,
              defaultValue:
                res.sent === 1 ? 'Enviado a 1 dispositivo.' : `Enviado a ${res.sent} dispositivos.`,
            }),
      )
      setTitle('')
      setBody('')
      setLinkedPin(null)
      setPinSearch('')
    } catch (err) {
      showToast(
        err instanceof Error
          ? err.message
          : t('admin.push.broadcast.failed', 'No se pudo enviar el aviso.'),
      )
    } finally {
      setSending(false)
      setConfirming(false)
    }
  }

  return (
    <AdminScreen
      title={t('admin.sections.broadcast')}
      description={t('admin.sections.broadcastHint')}
      width="narrow"
    >
      <div className="flex flex-col gap-8">
        {/* Audiencia (la cabecera de AdminScreen ya pinta la línea superior) */}
        <section className="admin-line -mt-4 border-b">
          <button
            type="button"
            onClick={() => setShowSubscribers((v) => !v)}
            aria-expanded={showSubscribers}
            disabled={!subscribers || subscribers.length === 0}
            className="admin-row-hover flex w-full cursor-pointer items-center justify-between gap-4 px-1 py-4 text-left disabled:cursor-default disabled:hover:bg-transparent"
          >
            <div>
              <span className="admin-label block">Llegará a</span>
              <span className="admin-metric mt-1 block text-3xl">
                {recipients}{' '}
                <span className="admin-muted text-base font-medium tracking-normal">
                  {recipients === 1 ? 'dispositivo' : 'dispositivos'}
                </span>
              </span>
            </div>
            {subscribers && subscribers.length > 0 && (
              <ChevronDown
                size={18}
                aria-hidden
                className={`admin-muted shrink-0 transition-transform duration-200 ${
                  showSubscribers ? 'rotate-180' : ''
                }`}
              />
            )}
          </button>

          {showSubscribers && subscribers && (
            <ul className="admin-line m-0 list-none divide-y divide-[var(--admin-line)] border-t p-0">
              {subscribers.map((sub) => (
                <li key={sub.endpoint} className="flex items-center gap-3 px-1 py-2.5">
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {sub.name ?? 'Sin nombre'}
                    </span>
                    <span className="admin-muted block truncate text-xs sm:hidden">
                      {deviceName(sub.userAgent)}
                    </span>
                  </div>
                  <span className="admin-muted hidden shrink-0 text-xs sm:block">
                    {deviceName(sub.userAgent)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUnsubscribing(sub)}
                    title={t('admin.unsubscribeDevice')}
                    aria-label={`Dar de baja el dispositivo de ${sub.name ?? 'esta persona'}`}
                    className="admin-muted grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors hover:bg-[var(--admin-red-soft)] hover:text-[var(--admin-red)] ui-press"
                  >
                    <BellOff size={15} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Redacción */}
        <section className="flex flex-col gap-5">
          <label className="block">
            <span className="admin-label mb-1.5 block">Título</span>
            <input
              id="broadcast-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={60}
              placeholder={t('admin.broadcastTitlePlaceholder')}
              className="admin-input h-11 px-3.5 text-sm font-medium"
            />
          </label>

          <label className="block">
            <span className="admin-label mb-1.5 block">Mensaje</span>
            <textarea
              id="broadcast-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              maxLength={180}
              placeholder={t('admin.broadcastBodyPlaceholder')}
              className="admin-input resize-none px-3.5 py-3 text-sm"
            />
            <span className="admin-muted mt-1 block text-right text-[11px] tabular-nums">
              {body.length}/180
            </span>
          </label>

          <div>
            <span className="admin-label mb-1.5 block">
              Lleva a un pin <span className="font-normal opacity-75">(opcional)</span>
            </span>

            {linkedPin ? (
              <div className="admin-surface flex items-center gap-3 rounded-2xl border p-3">
                <MapPin size={16} className="shrink-0 text-[var(--admin-red)]" aria-hidden />
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{linkedPin.title}</span>
                  <span className="admin-muted block text-xs">
                    Al tocar el aviso se abrirá este pin en el mapa.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setLinkedPin(null)
                    setPinSearch('')
                  }}
                  aria-label={t('admin.removeLinkedPin')}
                  className="admin-muted grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-[var(--admin-subtle)] hover:text-[var(--admin-ink)] ui-press"
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
            ) : (
              <div>
                <div className="relative">
                  <Search
                    size={15}
                    className="admin-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden
                  />
                  <input
                    type="text"
                    value={pinSearch}
                    onChange={(e) => setPinSearch(e.target.value)}
                    aria-label={t('admin.searchPin')}
                    placeholder={t('admin.searchPin')}
                    className="admin-input h-11 pl-10 pr-3.5 text-sm"
                  />
                </div>

                {pinSearch.trim().length >= 2 && (
                  <ul className="admin-line m-0 mt-2 max-h-52 list-none divide-y divide-[var(--admin-line)] overflow-y-auto border-y p-0">
                    {pinResults.length === 0 ? (
                      <li className="admin-muted px-1 py-3 text-xs">
                        Ningún pin con ese título.
                      </li>
                    ) : (
                      pinResults.slice(0, 8).map((pin) => (
                        <li key={pin.id}>
                          <button
                            type="button"
                            onClick={() => setLinkedPin(pin)}
                            className="admin-row-hover flex w-full cursor-pointer items-start gap-2.5 px-2 py-2.5 text-left"
                          >
                            <MapPin
                              size={15}
                              className="mt-0.5 shrink-0"
                              style={{ color: categoryById(pin.category_id)?.color ?? '#94a3b8' }}
                              aria-hidden
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium">
                                {pin.title}
                              </span>
                              <span className="admin-muted block truncate text-xs">
                                {pinContext(pin)}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))
                    )}
                  </ul>
                )}
              </div>
            )}
          </div>

          {ready && (
            <div>
              <span className="admin-label mb-1.5 block">Así se verá</span>
              <div className="admin-surface flex items-start gap-3 rounded-2xl border p-3.5">
                <img
                  src="/favicon.svg"
                  alt=""
                  width={32}
                  height={32}
                  aria-hidden
                  className="h-8 w-8 shrink-0 rounded-lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{title.trim()}</p>
                  <p className="admin-muted mt-0.5 text-xs leading-snug">{body.trim()}</p>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={!ready || sending || recipients === 0}
            className="admin-btn-danger flex h-12 w-full cursor-pointer items-center justify-center gap-2 text-sm ui-press disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} aria-hidden />}
            {sending ? 'Enviando…' : 'Enviar a todos'}
          </button>

          {recipients === 0 && (
            <p className="admin-muted flex items-start gap-2 text-xs">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
              Nadie tiene las notificaciones activadas todavía, así que no hay a quién enviar.
            </p>
          )}
        </section>

        {/* Enlace a prueba en este dispositivo */}
        <Link
          to="/admin/ajustes"
          className="admin-line admin-row-hover group flex items-center gap-3.5 border-t px-1 pt-5 pb-2"
        >
          <Bell
            size={18}
            strokeWidth={1.8}
            className={subscribed ? 'shrink-0 text-emerald-600 dark:text-emerald-400' : 'admin-muted shrink-0'}
            aria-hidden
          />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">
              {subscribed
                ? t('admin.push.state.subscribed', 'Este dispositivo recibe avisos')
                : t('admin.push.state.idle', 'Este dispositivo no recibe avisos')}
            </span>
            <span className="admin-muted block text-xs">
              {t('admin.broadcastDeviceSettingsHint', 'Ir a Ajustes para activarlo o probar un envío.')}
            </span>
          </span>
          <span className="admin-muted flex shrink-0 items-center gap-1 text-xs font-medium">
            {t('admin.sections.settings', 'Ajustes')}
            <ArrowRight
              size={15}
              className="transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </span>
        </Link>
      </div>

      <ConfirmDialog
        open={unsubscribing !== null}
        onOpenChange={(open) => !open && setUnsubscribing(null)}
        title={t('admin.unsubscribeDevice')}
        description={
          unsubscribing
            ? `${unsubscribing.name ?? 'Esta persona'} dejará de recibir avisos en ${deviceName(unsubscribing.userAgent)}. Puede volver a activarlos desde su aplicación.`
            : ''
        }
        confirmText="Dar de baja"
        onConfirm={() => {
          if (unsubscribing) void removeDevice(unsubscribing)
        }}
      />

      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => !open && setConfirming(false)}
        title={t('admin.confirmBroadcast')}
        description={`Llegará al instante a ${recipients} ${recipients === 1 ? 'dispositivo' : 'dispositivos'}. Una notificación entregada no se puede retirar.`}
        confirmText={sending ? 'Enviando…' : 'Enviar'}
        onConfirm={() => void send()}
      />
    </AdminScreen>
  )
}
