import { lazy, Suspense, useEffect } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { BottomNav } from '@/shared/ui/BottomNav'
import { Toast } from '@/shared/ui/Toast'
import { NotificationUrlHandler } from '@/features/notifications/NotificationUrlHandler'
import { NotificationBanner } from '@/features/notifications/NotificationBanner'
import { useGuard } from '@/features/auth/useGuard'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { useSidebarStore } from '@/shared/stores/sidebarStore'
import { useUIStore } from '@/shared/stores/uiStore'

// Modales y cajón lateral cargados bajo demanda: ahorran `@react-oauth/google`,
// bandeja de avisos, preferencias y arte SVG en la carga inicial de `/mapa`.
const Sidebar = lazy(() => import('@/shared/ui/Sidebar').then((m) => ({ default: m.Sidebar })))
const LoginModal = lazy(() =>
  import('@/features/auth/LoginModal').then((m) => ({ default: m.LoginModal })),
)
const ProfileSetupModal = lazy(() =>
  import('@/features/auth/ProfileSetupModal').then((m) => ({ default: m.ProfileSetupModal })),
)
const AboutModal = lazy(() =>
  import('@/features/about/AboutModal').then((m) => ({ default: m.AboutModal })),
)

export function Layout() {
  const navigate = useNavigate()
  const location = useLocation()
  const guard = useGuard()
  const startPickingLocation = useUIStore((s) => s.startPickingLocation)
  const loginModalOpen = useUIStore((s) => s.loginModalOpen)
  const aboutOpen = useUIStore((s) => s.aboutOpen)
  const sidebarOpen = useSidebarStore((s) => s.isOpen)
  const navMode = useNavigationStore((s) => s.mode)
  const hideBottomNav = location.pathname === '/mapa' && navMode !== 'idle'

  const handleGlobalCreateClick = () => {
    if (!guard('pin.create.report')) return
    if (location.pathname !== '/mapa') {
      navigate('/mapa')
    }
    startPickingLocation()
  }

  // Lock window scroll to (0,0) globally to prevent Android WebView/PWA displacement
  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0)
      }
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <div className="app-shell w-full flex flex-col overflow-hidden">
      <NotificationBanner />

      {/* Main content — full height */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <Outlet />
      </main>

      {/* Bottom Navigation — oculta durante «Cómo llegar» en `/mapa` para liberar altura en móvil */}
      {!hideBottomNav && <BottomNav onCreate={handleGlobalCreateClick} />}

      <Suspense fallback={null}>
        {sidebarOpen && <Sidebar />}
        {loginModalOpen && <LoginModal />}
        <ProfileSetupModal />
        {aboutOpen && <AboutModal />}
      </Suspense>
      <NotificationUrlHandler />
      <Toast />
    </div>
  )
}
