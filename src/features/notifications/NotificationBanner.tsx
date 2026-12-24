import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import type { AppNotification } from '@/shared/types/database'
import { useSetNotificationRead, useNotificationRealtime } from './useNotifications'
import { useSidebarStore } from '@/shared/stores/sidebarStore'
import { notificationLook } from './notificationMeta'
import { useAuthStore } from '@/features/auth/authStore'

export function NotificationBanner() {
  const { t } = useTranslation()
  const [activeBanner, setActiveBanner] = useState<AppNotification | null>(null)
  const setRead = useSetNotificationRead()
  const navigate = useNavigate()
  const openNotificationsSidebar = useSidebarStore((s) => s.openNotifications)

  // El setter de useState es estable: el canal de Realtime no se rehace.
  useNotificationRealtime(setActiveBanner)

  const userId = useAuthStore((s) => s.user?.id)
  if (!activeBanner || activeBanner.user_id !== userId) return null

  const handleView = () => {
    if (!activeBanner.read_at) {
      setRead.mutate({ id: activeBanner.id, read: true })
    }
    // '/' no es un destino: es lo que llevan los avisos de difusión, que no
    // apuntan a ninguna pantalla concreta. Navegar ahí deja al usuario en el
    // mapa preguntándose qué pasó, así que se abre la lista de avisos, que es
    // donde está lo que acaba de tocar.
    if (activeBanner.url && activeBanner.url !== '/') {
      navigate(activeBanner.url)
    } else {
      openNotificationsSidebar()
    }
    setActiveBanner(null)
  }

  // El icono sale del mismo sitio que en la lista de avisos. Este componente
  // tenía su propio `switch` —la tercera copia del mapa categoría→icono— y ya
  // se había quedado atrás: los avisos de difusión ('system') caían en el
  // `default` y salían con una campana genérica en vez del megáfono.
  const look = notificationLook(activeBanner.category)
  const CategoryIcon = look.icon

  return (
    <div
      data-guia-real
      className="fixed left-3 right-3 z-[3500] pointer-events-auto sm:left-auto sm:right-4 sm:w-96 animate-fade-up"
      style={{ top: 'calc(0.75rem + env(safe-area-inset-top, 0px))' }}
    >
      <div className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-warm bg-sheet px-2 shadow-xl">
        <button
          type="button"
          onClick={handleView}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-2 text-left"
        >
          <CategoryIcon
            size={20}
            strokeWidth={1.7}
            className="shrink-0 text-stone-700 dark:text-stone-200"
            aria-hidden
          />
          <span className="min-w-0" role="status">
            <span className="block truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
              {activeBanner.title}
            </span>
            <span className="line-clamp-2 text-[13px] text-stone-600 dark:text-stone-300">
              {activeBanner.body}
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveBanner(null)}
          className="grid size-11 shrink-0 place-items-center rounded-full text-stone-600 dark:text-stone-300 hover:bg-subtle cursor-pointer"
          aria-label={t('common.close', 'Cerrar')}
        >
          <X size={17} aria-hidden />
        </button>
      </div>
    </div>
  )
}
