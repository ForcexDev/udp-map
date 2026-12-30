import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './Layout'
import { MapPage } from '@/features/map/MapPage'
import { MapTutorialPage } from '@/features/map/tutorial/MapTutorialPage'
import { EventsPage } from '@/features/events/EventsPage'
import { ForumPage } from '@/features/forum/ForumPage'
import { ProfilePage } from '@/features/profile/pages/ProfilePage'
import { AdminLayout } from '@/features/admin/AdminLayout'
import { DashboardPanel } from '@/features/admin/DashboardPanel'
import { ReportsPanel } from '@/features/admin/ReportsPanel'
import { UsersPanel } from '@/features/admin/UsersPanel'
import { ContentPanel } from '@/features/admin/ContentPanel'
import { BroadcastPanel } from '@/features/admin/BroadcastPanel'
import { SettingsPanel } from '@/features/admin/SettingsPanel'
import { MappingPage } from '@/features/mapping/MappingPage'
import { LegacyModerationRedirect } from '@/features/admin/LegacyModerationRedirect'

import { UpdatePrompt } from '@/shared/ui/UpdatePrompt'
import { ReleaseNotesModal } from '@/shared/ui/ReleaseNotesModal'
import { useFacultiesSync } from '@/shared/data/useFaculties'
import { usePushForegroundSync } from '@/features/notifications/usePushSubscription'
import { useAuthStore } from '@/features/auth/authStore'

export function App() {
  // El catálogo de facultades se rehidrata desde la base una sola vez, aquí
  // arriba: lo necesitan tanto las rutas públicas como el editor de /admin.
  useFacultiesSync()

  // Resincroniza la suscripción push al volver a primer plano, y resuelve una
  // sola vez el estado del dispositivo para todo el que lo pinte. Vive aquí y
  // no en el Sidebar porque el Sidebar se desmonta al cerrarse (if (!isOpen)
  // return null), y en iOS el endpoint rota en silencio: si nadie avisa del
  // nuevo, el servidor sigue mandando a una suscripción muerta. No pide
  // permisos ni crea suscripciones; solo reporta la que ya exista. Recibe el id
  // desde aquí y no lee el store de auth por su cuenta: notifications no puede
  // depender de auth. Con él, además, da de baja el dispositivo si la sesión
  // termina sin pasar por «Cerrar sesión».
  const userId = useAuthStore((s) => s.user?.id ?? null)
  usePushForegroundSync(userId)

  return (
    <>
      <UpdatePrompt />
      <ReleaseNotesModal />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/mapa" replace />} />
          <Route path="/mapa" element={<MapPage />} />
          <Route path="/eventos" element={<EventsPage />} />
          <Route path="/foro" element={<ForumPage />} />
          <Route path="/perfil" element={<ProfilePage />} />
        </Route>

        {/* Práctica del tutorial del mapa: fuera de Layout para no montar el
            Sidebar, los avisos ni el + real (ver MapTutorialPage). */}
        <Route path="/mapa/tutorial" element={<MapTutorialPage />} />

        {/* La cola de denuncias vivía aquí, fuera de /admin y con la barra de
            navegación pública. Se mudó al panel, pero la ruta vieja tiene que
            seguir respondiendo: hay notificaciones ya emitidas cuyo enlace
            apunta a /moderacion, y la función SQL que las crea sigue
            generándolo. Conserva el ?report= para no romper el enlace directo
            a un caso concreto. */}
        <Route path="/moderacion" element={<LegacyModerationRedirect />} />

        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<DashboardPanel />} />
          <Route path="moderacion" element={<ReportsPanel />} />
          <Route path="usuarios" element={<UsersPanel />} />
          <Route path="contenido" element={<ContentPanel />} />
          <Route
            path="facultades"
            element={<Navigate to="/admin/contenido?tab=facultades" replace />}
          />
          <Route path="difusion" element={<BroadcastPanel />} />
          <Route path="actividad" element={<Navigate to="/admin?tab=actividad" replace />} />
          <Route path="mapeo" element={<MappingPage />} />
          <Route path="ajustes" element={<SettingsPanel />} />
        </Route>

        <Route path="*" element={<Navigate to="/mapa" replace />} />
      </Routes>
    </>
  )
}
