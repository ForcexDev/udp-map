import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './Layout'
import { MapPage } from '@/features/map/MapPage'
import { UpdatePrompt } from '@/shared/ui/UpdatePrompt'
import { ReleaseNotesModal } from '@/shared/ui/ReleaseNotesModal'
import { useFacultiesSync } from '@/shared/data/useFaculties'
import { usePushForegroundSync } from '@/features/notifications/usePushSubscription'
import { useAuthStore } from '@/features/auth/authStore'

// Rutas secundarias, tutorial y panel `/admin` (incluido el editor de mapeo) se
// cargan bajo demanda para mantener el bundle inicial de `/mapa` liviano.
const EventsPage = lazy(() =>
  import('@/features/events/EventsPage').then((m) => ({ default: m.EventsPage })),
)
const ForumPage = lazy(() =>
  import('@/features/forum/ForumPage').then((m) => ({ default: m.ForumPage })),
)
const ProfilePage = lazy(() =>
  import('@/features/profile/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
)
const MapTutorialPage = lazy(() =>
  import('@/features/map/tutorial/MapTutorialPage').then((m) => ({ default: m.MapTutorialPage })),
)
const LegacyModerationRedirect = lazy(() =>
  import('@/features/admin/LegacyModerationRedirect').then((m) => ({
    default: m.LegacyModerationRedirect,
  })),
)
const AdminLayout = lazy(() =>
  import('@/features/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })),
)
const DashboardPanel = lazy(() =>
  import('@/features/admin/DashboardPanel').then((m) => ({ default: m.DashboardPanel })),
)
const ReportsPanel = lazy(() =>
  import('@/features/admin/ReportsPanel').then((m) => ({ default: m.ReportsPanel })),
)
const UsersPanel = lazy(() =>
  import('@/features/admin/UsersPanel').then((m) => ({ default: m.UsersPanel })),
)
const ContentPanel = lazy(() =>
  import('@/features/admin/ContentPanel').then((m) => ({ default: m.ContentPanel })),
)
const BroadcastPanel = lazy(() =>
  import('@/features/admin/BroadcastPanel').then((m) => ({ default: m.BroadcastPanel })),
)
const SettingsPanel = lazy(() =>
  import('@/features/admin/SettingsPanel').then((m) => ({ default: m.SettingsPanel })),
)
const MappingPage = lazy(() =>
  import('@/features/mapping/MappingPage').then((m) => ({ default: m.MappingPage })),
)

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
      <Suspense fallback={null}>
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
      </Suspense>
    </>
  )
}
