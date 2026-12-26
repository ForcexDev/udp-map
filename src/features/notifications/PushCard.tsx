import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, BellRing, Loader2, TriangleAlert } from 'lucide-react'
import { isSupabaseConfigured } from '@/shared/lib/supabase'
import { useUIStore } from '@/shared/stores/uiStore'
import { Switch } from '@/shared/ui/Switch'
import { usePushSubscription } from './usePushSubscription'

// ─────────────────────────────────────────────────────────────────────────────
// El interruptor de las notificaciones push, en un solo sitio.
//
// Estaba escrito a mano dentro de `NotificationCenter` y otra vez, distinto,
// dentro de `BroadcastPanel`: dos interfaces para el mismo interruptor, con
// textos que ya se habían separado. Ahora es este componente.
//
// La regla que ordena el resto: mientras el estado sea `unknown` esto pinta un
// ESQUELETO, nunca "Activar". El parpadeo que se veía al volver a la pestaña de
// avisos era justo eso —un botón "Activar" mostrado durante el medio segundo
// que tardaba en saberse que ya estaba activado—. El porqué está en
// `pushStore.ts`.
//
// «Activadas» sale del NAVEGADOR, no del servidor (si no, volvería el
// parpadeo). Lo que sabe el servidor se pinta aparte, como un aviso debajo: con
// las notificaciones activadas pero el servidor sin enterarse, la tarjeta
// cuenta lo que pasa en vez de afirmar algo que no llega.
// ─────────────────────────────────────────────────────────────────────────────

export function PushCard() {
  const { t } = useTranslation()
  const { state, error, serverSync, operation, subscribe, unsubscribe, retry, retrySync } =
    usePushSubscription()
  const openTutorial = useUIStore((s) => s.openTutorial)
  const [retryingSync, setRetryingSync] = useState(false)

  const onRetrySync = async () => {
    setRetryingSync(true)
    try {
      await retrySync()
    } finally {
      setRetryingSync(false)
    }
  }

  // Sin Supabase (modo demo) no hay servidor al que registrar nada: el botón
  // dejaría una suscripción en el navegador que nadie va a usar jamás.
  if (!isSupabaseConfigured) return null

  if (state === 'unknown') {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-stone-900/10 bg-card px-4 py-3.5 dark:border-white/10 dark:bg-[#1b1f29]">
        <div className="size-9 shrink-0 animate-pulse rounded-full bg-stone-900/[0.06] dark:bg-white/[0.07]" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="h-3.5 w-32 animate-pulse rounded-full bg-stone-900/[0.06] dark:bg-white/[0.07]" />
          <div className="h-2.5 w-44 animate-pulse rounded-full bg-stone-900/[0.06] dark:bg-white/[0.07]" />
        </div>
        <div className="h-6 w-11 shrink-0 animate-pulse rounded-full bg-stone-900/[0.06] dark:bg-white/[0.07]" />
      </div>
    )
  }

  // El navegador no las soporta y no hay nada que ofrecer: una tarjeta que solo
  // dice "no puedes" es ruido permanente en lo alto de la lista.
  if (state === 'unsupported') return null

  const on = state === 'subscribed'
  const blocked = state === 'denied'
  const iosPending = state === 'ios-not-installed'
  const busy = state === 'loading'
  // Activadas en el navegador, pero el servidor no las conoce: no llegará nada.
  const serverUnaware = on && (serverSync === 'failed' || serverSync === 'no-session')
  // Al pulsar el interruptor, refleja al instante el estado al que va mientras
  // corre el pedido al navegador/servidor.
  const switchChecked = busy ? operation === 'subscribe' : on

  const subtitle = busy
    ? operation === 'unsubscribe'
      ? t('notifications.push.disabling', 'Desactivando…')
      : operation === 'subscribe'
        ? t('notifications.push.enabling', 'Activando…')
        : t('notifications.push.checking', 'Comprobando este dispositivo…')
    : on
      ? t('notifications.push.on', 'Activadas en este dispositivo')
      : blocked
        ? t(
            'notifications.push.deniedHint',
            'Permítelas desde el candado de la barra de direcciones.',
          )
        : iosPending
          ? t(
              'notifications.push.iosHint',
              'Desde Safari: Compartir → Añadir a pantalla de inicio.',
            )
          : t('notifications.push.off', 'Recíbelas aunque la app esté cerrada')

  const title = blocked
    ? t('notifications.push.denied', 'Bloqueadas en este navegador')
    : iosPending
      ? t(
          'notifications.push.iosNotInstalled',
          'En iPhone hay que añadir la app a la pantalla de inicio',
        )
      : t('notifications.push.title', 'Notificaciones push')

  return (
    <div className="rounded-2xl border border-stone-900/10 bg-card px-4 py-3.5 transition-colors dark:border-white/10 dark:bg-[#1b1f29]">
      <div className="flex items-center gap-3">
        <span
          className="relative grid size-9 shrink-0 place-items-center rounded-full bg-stone-900/[0.05] text-stone-700 dark:bg-white/[0.06] dark:text-stone-200"
          aria-hidden
        >
          {busy ? (
            <Loader2 size={17} className="animate-spin text-stone-500 dark:text-stone-400" />
          ) : on ? (
            <BellRing size={17} strokeWidth={1.85} />
          ) : blocked ? (
            <TriangleAlert size={17} strokeWidth={1.85} className="text-amber-600 dark:text-amber-400" />
          ) : (
            <Bell size={17} strokeWidth={1.85} className="text-stone-500 dark:text-stone-400" />
          )}
          {on && !busy && (
            <span
              className={`absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-card dark:ring-[#1b1f29] ${
                serverUnaware ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug tracking-[-0.015em] text-stone-900 dark:text-stone-100">
            {title}
          </p>
          <p
            className={`mt-0.5 text-xs leading-snug ${
              on && !busy && !serverUnaware
                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                : 'font-normal text-stone-600 dark:text-stone-400'
            }`}
          >
            {subtitle}
          </p>
        </div>

        {/* Bloqueadas: no hay control. Un interruptor o botón que el navegador va
            a rechazar en silencio enseña a desconfiar del botón, no a arreglar el
            permiso — lo que hace falta es la instrucción, y está en el subtítulo. */}
        {!blocked &&
          (iosPending ? (
            <button
              type="button"
              onClick={openTutorial}
              className="ui-press h-8 shrink-0 cursor-pointer rounded-full bg-brand px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              {t('notifications.push.install', 'Cómo instalar')}
            </button>
          ) : state === 'error' ? (
            <button
              type="button"
              onClick={() => void retry()}
              className="ui-press h-8 shrink-0 cursor-pointer rounded-full border border-stone-900/15 bg-transparent px-3.5 text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-900/[0.05] dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/[0.06]"
            >
              {t('notifications.push.retry', 'Reintentar')}
            </button>
          ) : (
            <Switch
              checked={switchChecked}
              disabled={busy}
              label={
                on
                  ? t('notifications.push.disable', 'Desactivar')
                  : t('notifications.push.enable', 'Activar')
              }
              onChange={(next) => void (next ? subscribe() : unsubscribe())}
            />
          ))}
      </div>

      {serverUnaware && (
        <div className="mt-3 flex items-center gap-3 border-t border-stone-900/[0.08] pt-3 dark:border-white/[0.08]">
          <p className="min-w-0 flex-1 text-xs font-medium leading-snug text-amber-800 dark:text-amber-300">
            {serverSync === 'no-session'
              ? t(
                  'notifications.push.syncNoSession',
                  'Inicia sesión para que el servidor conozca este dispositivo.',
                )
              : t(
                  'notifications.push.syncFailed',
                  'Activadas aquí, pero no pudimos avisar al servidor. Puede que no te lleguen.',
                )}
          </p>
          {serverSync === 'failed' && (
            <button
              type="button"
              onClick={() => void onRetrySync()}
              disabled={retryingSync}
              className="ui-press h-8 shrink-0 cursor-pointer rounded-full border border-stone-900/15 bg-transparent px-3 text-xs font-semibold text-stone-800 transition-colors hover:bg-stone-900/[0.05] disabled:opacity-40 dark:border-white/15 dark:text-stone-200 dark:hover:bg-white/[0.06]"
            >
              {t('notifications.push.syncRetry', 'Reintentar')}
            </button>
          )}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 border-t border-stone-900/[0.08] pt-3 text-xs font-medium leading-snug text-[#b91c2b] dark:border-white/[0.08] dark:text-[#ff7880]"
        >
          {error}
        </p>
      )}
    </div>
  )
}
