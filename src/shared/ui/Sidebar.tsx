import { MapSearch } from '@/features/map/MapSearch'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import * as Tabs from '@radix-ui/react-tabs'
import {
  X,
  LogOut,
  ChevronRight,
  HelpCircle,
  GraduationCap,
  MapPin,
  Bell,
  Settings,
  Info,
  FileText,
  LayoutDashboard,
} from 'lucide-react'
import { useSidebarStore, type SidebarTab } from '@/shared/stores/sidebarStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { setLanguage } from '@/shared/lib/i18n'
import { shortAppVersion } from '@/shared/utils/appVersion'
import { ThemeSwitcher } from '@/shared/ui/ThemeSwitcher'
import { NotificationCenter } from '@/features/notifications/NotificationCenter'
import { useUnreadCount } from '@/features/notifications/useNotifications'
import { SectionLabel } from '@/shared/ui/SectionLabel'

export function Sidebar() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const isOpen = useSidebarStore((s) => s.isOpen)
  const close = useSidebarStore((s) => s.close)
  const tab = useSidebarStore((s) => s.activeTab)
  const setTab = useSidebarStore((s) => s.setActiveTab)

  const openLoginModal = useUIStore((s) => s.openLoginModal)
  const openTutorial = useUIStore((s) => s.openTutorial)
  const openAbout = useUIStore((s) => s.openAbout)
  const openReleaseNotes = useUIStore((s) => s.openReleaseNotes)
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const signOut = useAuthStore((s) => s.signOut)

  const unreadNotifications = useUnreadCount()
  const langActiveIndex = i18n.language.startsWith('en') ? 1 : 0

  const TABS = [
    { key: 'places', label: t('sidebar.places', 'Lugares'), Icon: MapPin },
    { key: 'notifications', label: t('sidebar.notificationsShort', 'Avisos'), Icon: Bell },
    { key: 'settings', label: t('sidebar.settings', 'Ajustes'), Icon: Settings },
  ] as const
  const tabActiveIndex = TABS.findIndex((tItem) => tItem.key === tab)

  if (!isOpen) return null

  return (
    <div className="sidebar-root fixed inset-0 z-[2000] flex justify-end">
      {/* Overlay */}
      <div
        className="sidebar-overlay absolute inset-0 bg-black/20 backdrop-blur-md"
        onClick={close}
      />

      {/* Panel */}
      <div className="sidebar-panel relative w-full max-w-sm sm:max-w-md h-full bg-sheet flex flex-col shadow-[0_0_80px_rgba(0,0,0,0.1)] border-l border-warm">
        <Tabs.Root
          value={tab}
          onValueChange={(v) => setTab(v as SidebarTab)}
          className="flex min-h-0 flex-1 flex-col"
        >
          {/* Header */}
          <div className="sidebar-header px-5 sm:px-7 pb-3">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100 tracking-tight mt-1">
                  {t('nav.map', 'Mapa')}
                </h2>
                <div className="w-[2px] h-7 rounded-full bg-warm"></div>
                <span className="relative block h-8 aspect-[534/130]">
                  <img
                    src="/udp-logo-full.png"
                    alt="Universidad Diego Portales"
                    className="h-full w-full"
                  />
                  {/* Solo se aclara el nombre a la derecha de la marca roja. */}
                  <img
                    src="/udp-logo-full.png"
                    alt=""
                    className="absolute inset-0 hidden h-full w-full brightness-0 invert [clip-path:inset(0_0_0_39%)] dark:block"
                  />
                </span>
              </div>
              <button
                onClick={close}
                aria-label={t('common.close')}
                type="button"
                className="ui-press size-10 flex items-center justify-center bg-subtle text-stone-500 dark:text-stone-400 rounded-full hover:bg-[#E5DEC9] dark:hover:bg-white/[0.12] transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Tabs Menu on Top with Sliding Animation */}
            <div className="relative mt-2 p-1 bg-[#EFECE4] dark:bg-white/[0.06] rounded-2xl w-full select-none">
              <div
                className="absolute top-1 bottom-1 bg-card rounded-[14px] shadow-xs transition-all duration-300 ease-out pointer-events-none"
                style={{
                  width: 'calc((100% - 8px) / 3)',
                  left: `calc(4px + ${tabActiveIndex} * ((100% - 8px) / 3))`,
                }}
              />
              <Tabs.List className="relative z-10 grid grid-cols-3">
                {TABS.map(({ key, label, Icon }) => (
                  <Tabs.Trigger
                    key={key}
                    value={key}
                    className="py-2.5 rounded-[14px] text-xs font-bold tracking-wide transition-colors duration-200 flex items-center justify-center gap-1.5 cursor-pointer text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 data-[state=active]:text-stone-900 dark:data-[state=active]:text-stone-100 focus-visible:ring-2 focus-visible:ring-[#C22B38]"
                  >
                    <Icon size={14} className="flex-shrink-0" />
                    <span className="truncate">{label}</span>
                    {key === 'notifications' && unreadNotifications > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-brand flex-shrink-0 animate-pulse" />
                    )}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
            </div>
          </div>

          {/* Content */}
          <div
            key={tab}
            className="sidebar-content min-h-0 flex-1 overflow-y-auto px-5 sm:px-7 pt-3 no-scrollbar"
          >
            <Tabs.Content value="places" className="outline-none">
              <MapSearch onSelect={close} />
            </Tabs.Content>

            <Tabs.Content value="notifications" className="outline-none">
              <NotificationCenter onNavigate={close} />
            </Tabs.Content>

            <Tabs.Content value="settings" className="outline-none">
              <div className="space-y-8 [@media(max-height:740px)]:space-y-4">
                {/* Language toggle */}
                <section className="space-y-4 [@media(max-height:740px)]:space-y-2">
                  <SectionLabel as="h4" variant="menu">
                    {t('common.language')}
                  </SectionLabel>
                  <div className="relative flex p-1.5 bg-[#EFECE4] dark:bg-white/[0.06] rounded-2xl w-full select-none">
                    <div
                      className="absolute top-1.5 bottom-1.5 left-1.5 bg-card rounded-[14px] shadow-xs transition-transform duration-300 ease-out pointer-events-none"
                      style={{
                        width: 'calc((100% - 12px) / 2)',
                        transform: `translateX(${langActiveIndex * 100}%)`,
                      }}
                    />
                    <button
                      onClick={() => setLanguage('es')}
                      className={`relative z-10 flex-1 py-2.5 rounded-[14px] text-xs font-bold tracking-wide transition-colors duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                        langActiveIndex === 0
                          ? 'text-stone-900 dark:text-stone-100'
                          : 'text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                      }`}
                    >
                      <ChileFlag /> Español
                    </button>
                    <button
                      onClick={() => setLanguage('en')}
                      className={`relative z-10 flex-1 py-2.5 rounded-[14px] text-xs font-bold tracking-wide transition-colors duration-300 flex items-center justify-center gap-2 cursor-pointer ${
                        langActiveIndex === 1
                          ? 'text-stone-900 dark:text-stone-100'
                          : 'text-stone-500 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
                      }`}
                    >
                      <UkFlag /> English
                    </button>
                  </div>
                </section>

                {/* Theme toggle */}
                <section className="space-y-4 [@media(max-height:740px)]:space-y-2">
                  <SectionLabel as="h4" variant="menu">
                    {t('common.theme')}
                  </SectionLabel>
                  <ThemeSwitcher />
                </section>

                <section>
                  <SectionLabel as="h4" variant="menu">
                    {t('sidebar.help', 'Ayuda')}
                  </SectionLabel>
                  <div className="mt-2 divide-y divide-stone-200/70 dark:divide-white/10">
                    {[
                      {
                        label: t('sidebar.tutorialRow', 'Practica cómo usar el mapa'),
                        icon: GraduationCap,
                        run: () => navigate('/mapa/tutorial'),
                        tutorial: true,
                      },
                      {
                        label: t('sidebar.showWelcome', 'Bienvenida e instalación'),
                        icon: HelpCircle,
                        run: openTutorial,
                      },
                      { label: t('sidebar.aboutUs', 'Sobre nosotros'), icon: Info, run: openAbout },
                      {
                        label: t('sidebar.releaseNotes', 'Notas de versión'),
                        icon: FileText,
                        meta: `v${shortAppVersion(__APP_VERSION__)}`,
                        run: () => openReleaseNotes(),
                      },
                      ...(role === 'admin'
                        ? [
                            {
                              label: t('sidebar.adminPanel', 'Panel de administración'),
                              icon: LayoutDashboard,
                              run: () => navigate('/admin'),
                            },
                          ]
                        : []),
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        data-sidebar-tutorial={'tutorial' in item || undefined}
                        onClick={() => {
                          close()
                          item.run()
                        }}
                        className="flex w-full items-center gap-3 py-4 [@media(max-height:740px)]:py-3 text-sm font-medium text-left cursor-pointer text-stone-800 dark:text-stone-200 hover:underline underline-offset-4"
                      >
                        <item.icon size={18} strokeWidth={1.7} aria-hidden />
                        <span>{item.label}</span>
                        {'meta' in item && item.meta && (
                          <span className="ml-auto text-xs font-normal tabular-nums text-stone-500 dark:text-stone-400">
                            {item.meta}
                          </span>
                        )}
                        <ChevronRight
                          size={16}
                          aria-hidden
                          className={`${'meta' in item && item.meta ? '' : 'ml-auto'} text-stone-500 dark:text-stone-400`}
                        />
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  {user ? (
                    <button
                      onClick={() => void signOut()}
                      className="mx-auto flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-stone-600 hover:bg-subtle hover:text-brand dark:text-stone-300 cursor-pointer"
                    >
                      <LogOut size={16} strokeWidth={2} />
                      {t('auth.signOut')}
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        openLoginModal()
                        close()
                      }}
                      className="w-full p-4 rounded-2xl bg-brand text-white font-bold flex items-center justify-center gap-3 shadow-xs hover:bg-[#9E1F2A] active:scale-[0.97] transition-all cursor-pointer"
                    >
                      {t('auth.signIn')}
                    </button>
                  )}
                </section>
              </div>
            </Tabs.Content>
          </div>
        </Tabs.Root>
      </div>
    </div>
  )
}

/* Banderas en SVG: los emojis de bandera no se dibujan en Windows (muestra CL / GB). */
function ChileFlag() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 18 12"
      width="18"
      height="12"
      className="shrink-0 rounded-[2px] ring-1 ring-black/10 dark:ring-white/15"
    >
      <rect width="18" height="6" fill="#fff" />
      <rect y="6" width="18" height="6" fill="#d52b1e" />
      <rect width="6" height="6" fill="#0039a6" />
      <polygon
        fill="#fff"
        points="3,1.2 3.43,2.52 4.81,2.52 3.69,3.34 4.12,4.66 3,3.84 1.88,4.66 2.31,3.34 1.19,2.52 2.57,2.52"
      />
    </svg>
  )
}

function UkFlag() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 18 12"
      width="18"
      height="12"
      className="shrink-0 rounded-[2px] ring-1 ring-black/10 dark:ring-white/15"
    >
      <rect width="18" height="12" fill="#012169" />
      <path d="M0 0l18 12M18 0L0 12" stroke="#fff" strokeWidth="2.4" />
      <path d="M0 0l18 12M18 0L0 12" stroke="#c8102e" strokeWidth="1.2" />
      <path d="M9 0v12M0 6h18" stroke="#fff" strokeWidth="4" />
      <path d="M9 0v12M0 6h18" stroke="#c8102e" strokeWidth="2.2" />
    </svg>
  )
}
