import { useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import * as Tabs from '@radix-ui/react-tabs'
import {
  X,
  LogOut,
  Search,
  ChevronRight,
  HelpCircle,
  GraduationCap,
  MapPin,
  Bell,
  Settings,
  Info,
  ShieldAlert,
} from 'lucide-react'
import { useSidebarStore, type SidebarTab } from '@/shared/stores/sidebarStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { setLanguage } from '@/shared/lib/i18n'
import type { Faculty } from '@/shared/types/database'
import { CAMPUSES } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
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

  const setCampusId = useUIStore((s) => s.setCampusId)
  const openLoginModal = useUIStore((s) => s.openLoginModal)
  const openTutorial = useUIStore((s) => s.openTutorial)
  const openAbout = useUIStore((s) => s.openAbout)
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const signOut = useAuthStore((s) => s.signOut)

  const [searchQuery, setSearchQuery] = useState('')
  const unreadNotifications = useUnreadCount()
  const langActiveIndex = i18n.language.startsWith('en') ? 1 : 0

  // Group faculties by campus, filtered by search
  const faculties = useFaculties()
  const groupedFaculties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return CAMPUSES.map((campus) => {
      const inCampus = faculties.filter((f) => {
        if (f.campus_id !== campus.id) return false
        if (!q) return true
        const name = i18n.language === 'en' ? f.name_en : f.name
        return name.toLowerCase().includes(q) || campus.name.toLowerCase().includes(q)
      })
      return { campus, faculties: inCampus }
    }).filter((g) => g.faculties.length > 0)
  }, [faculties, searchQuery, i18n.language])

  const handleSelectFaculty = (faculty: Faculty) => {
    // Switch to the faculty's campus and trigger flyTo via campusId change
    setCampusId(faculty.campus_id)
    // Abre la ficha con los posts, igual que tocar el perímetro en el mapa.
    useUIStore.getState().selectFaculty(faculty.id)
    // Dispatch a custom event so MapView can flyTo the faculty's exact coords
    window.dispatchEvent(
      new CustomEvent('faculty-flyto', { detail: { lat: faculty.lat, lng: faculty.lng } }),
    )
    setSearchQuery('')
    close()
  }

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
          <div className="sidebar-header p-6 sm:p-8">
            <div className="flex items-center justify-between mb-8">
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
          <div className="sidebar-content min-h-0 flex-1 overflow-y-auto px-6 sm:px-8 py-6 no-scrollbar">
            <Tabs.Content value="places" className="outline-none">
              <div className="space-y-6 pb-12">
                <SectionLabel as="h4" variant="menu" className="mb-1">
                  {t('sidebar.faculties', 'Facultades')}
                </SectionLabel>
                <div className="relative">
                  <Search
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('sidebar.searchFaculty', 'Buscar facultad...')}
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-card border border-warm text-sm font-medium text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:ring-2 focus:ring-[#C22B38]/20 focus:border-[#C22B38] transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t('common.clearSearch', 'Limpiar búsqueda')}
                      className="ui-press absolute right-1.5 top-1/2 -translate-y-1/2 flex size-8 items-center justify-center rounded-full text-stone-500 transition-colors hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200 cursor-pointer"
                    >
                      <X size={14} aria-hidden />
                    </button>
                  )}
                </div>
                <div className="space-y-4">
                  {groupedFaculties.map(({ campus, faculties }) => (
                    <div key={campus.id}>
                      <p className="text-[10px] font-bold text-stone-500 dark:text-stone-500 uppercase tracking-wider mb-2 px-1">
                        {campus.name}
                      </p>
                      <div className="space-y-1.5">
                        {faculties.map((f) => (
                          <button
                            key={f.id}
                            onClick={() => handleSelectFaculty(f)}
                            className="w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all border border-transparent hover:bg-card hover:border-warm active:scale-[0.98] cursor-pointer"
                          >
                            <div className="w-8 h-8 flex items-center justify-center flex-shrink-0">
                              <img
                                src="/udp-shield.png"
                                alt="Escudo UDP"
                                className="w-full h-full object-contain dark:invert opacity-90"
                              />
                            </div>
                            <span className="text-sm font-semibold text-stone-800 dark:text-stone-200 leading-tight">
                              {i18n.language === 'en' ? f.name_en : f.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {groupedFaculties.length === 0 && (
                    <p className="text-sm text-stone-500 dark:text-stone-500 text-center py-6">
                      {t('sidebar.noResults', 'Sin resultados')}
                    </p>
                  )}
                </div>
              </div>
            </Tabs.Content>

            <Tabs.Content value="notifications" className="outline-none">
              <NotificationCenter onNavigate={close} />
            </Tabs.Content>

            <Tabs.Content value="settings" className="outline-none">
              <div className="space-y-8 pb-12">
                {/* Language toggle */}
                <section className="space-y-4">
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
                <section className="space-y-4">
                  <SectionLabel as="h4" variant="menu">
                    {t('common.theme')}
                  </SectionLabel>
                  <ThemeSwitcher />
                </section>

                {/* Tutorial: la práctica guiada del mapa, repetible cuando se quiera. */}
                <section className="space-y-4">
                  <SectionLabel as="h4" variant="menu">
                    {t('sidebar.tutorial', 'Tutorial')}
                  </SectionLabel>
                  <div className="ui-card w-full p-4 flex items-center gap-3">
                    <GraduationCap
                      size={18}
                      className="shrink-0 text-stone-700 dark:text-stone-300"
                    />
                    <span className="flex-1 text-sm font-semibold text-stone-700 dark:text-stone-300 leading-snug">
                      {t('sidebar.tutorialRow', 'Practica cómo usar el mapa')}
                    </span>
                    <button
                      type="button"
                      data-sidebar-tutorial
                      onClick={() => {
                        close()
                        navigate('/mapa/tutorial')
                      }}
                      className="shrink-0 h-9 px-3.5 rounded-xl bg-brand text-white text-xs font-semibold active:scale-95 transition-transform cursor-pointer"
                    >
                      {t('sidebar.showTutorial', 'Ver tutorial')}
                    </button>
                  </div>
                </section>

                {/* Help */}
                <section className="space-y-4">
                  <SectionLabel as="h4" variant="menu">
                    {t('sidebar.help', 'Ayuda')}
                  </SectionLabel>
                  <button
                    onClick={() => {
                      openTutorial()
                      close()
                    }}
                    className="ui-card w-full p-4 flex items-center gap-3 font-semibold text-stone-700 dark:text-stone-300 hover:bg-[#FAF8F5] dark:hover:bg-[#252A37] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <HelpCircle size={18} />
                    <span className="text-sm">
                      {t('sidebar.showWelcome', 'Bienvenida e instalación')}
                    </span>
                  </button>
                  <button
                    onClick={() => {
                      openAbout()
                      close()
                    }}
                    className="ui-card w-full p-4 flex items-center gap-3 font-semibold text-stone-700 dark:text-stone-300 hover:bg-[#FAF8F5] dark:hover:bg-[#252A37] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Info size={18} />
                    <span className="text-sm">{t('sidebar.aboutUs', 'Sobre nosotros')}</span>
                  </button>
                </section>

                {/* Administración */}
                {role === 'admin' && (
                  <section className="space-y-4">
                    <SectionLabel as="h4" variant="menu">
                      Administrador
                    </SectionLabel>
                    <button
                      onClick={() => {
                        navigate('/admin')
                        close()
                      }}
                      className="w-full p-4 rounded-2xl bg-[#FBECEB]/60 dark:bg-[#D93846]/10 border border-[#F2D0CE] dark:border-[#D93846]/20 flex items-center gap-3 text-left transition-all hover:bg-[#FBECEB] dark:hover:bg-[#D93846]/20 active:scale-[0.98] cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-[#FBECEB] dark:bg-[#D93846]/20 text-[#C22B38] dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                        <ShieldAlert size={18} strokeWidth={2.2} />
                      </div>
                      <div className="flex flex-col flex-1 min-w-0">
                        <span className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          {t('sidebar.adminPanel', 'Panel de administración')}
                        </span>
                        <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                          {t(
                            'sidebar.adminPanelHint',
                            'Denuncias, usuarios y herramientas del mapa',
                          )}
                        </span>
                      </div>
                      <ChevronRight
                        size={16}
                        className="flex-shrink-0 text-stone-400 dark:text-stone-500"
                      />
                    </button>
                  </section>
                )}

                {/* Auth */}
                <section className="pt-2">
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
