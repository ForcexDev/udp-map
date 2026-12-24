import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { Link, Outlet, Navigate, NavLink, useLocation } from 'react-router-dom'
import { ArrowLeft, Check, ChevronDown, Monitor, MoreHorizontal } from 'lucide-react'
import '@fontsource-variable/dm-sans'
import './admin.css'
import { Dialog } from '@/shared/ui/Dialog'
import { Toast } from '@/shared/ui/Toast'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { useAuthStore } from '@/features/auth/authStore'
import { fetchDashboardStats } from './api'
import {
  ADMIN_SECTIONS,
  ADMIN_SECTION_GROUPS,
  MOBILE_PRIMARY_PATHS,
  sectionForPath,
} from './sections'

export function AdminLayout() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const loading = useAuthStore((s) => s.loading)
  const { pathname } = useLocation()
  const [picking, setPicking] = useState(false)

  // Reutiliza la caché de Resumen para mostrar la insignia roja de denuncias
  // pendientes en el menú lateral y la barra inferior sin duplicar peticiones.
  const { data: stats } = useQuery({
    queryKey: ['admin', 'stats'],
    queryFn: fetchDashboardStats,
    enabled: role === 'admin',
    staleTime: 60_000,
  })
  const pendingReports = stats?.pendingReports ?? 0

  // Único guard de administración: espera a que termine `loading` para no
  // rebotar al mapa con el rol inicial 'guest' antes de leer el perfil.
  if (loading) {
    return (
      <div className="admin-shell app-shell relative flex h-full w-full flex-col items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--admin-red)] border-t-transparent" />
          <span className="admin-muted text-xs font-medium">
            {t('admin.checkingCredentials', 'Verificando credenciales…')}
          </span>
        </div>
      </div>
    )
  }

  if (role !== 'admin') return <Navigate to="/mapa" replace />

  const current = sectionForPath(pathname)
  const isMapping = pathname.startsWith('/admin/mapeo')

  const primarySections = MOBILE_PRIMARY_PATHS.map((path) =>
    ADMIN_SECTIONS.find((s) => s.to === path),
  ).filter((s): s is NonNullable<typeof s> => Boolean(s))
  const moreSections = ADMIN_SECTIONS.filter((s) => !MOBILE_PRIMARY_PATHS.includes(s.to))
  const inMore = Boolean(current && !MOBILE_PRIMARY_PATHS.includes(current.to))

  // En móvil fuera de Mapeo, la hoja «Más» muestra solo lo que no cabe en la
  // barra inferior para que entre entera sin scroll. En Mapeo (sin barra
  // inferior) lista todas las secciones agrupadas.
  const sheetSections = isMapping ? ADMIN_SECTIONS : moreSections

  return (
    <div className="admin-shell app-shell relative flex h-full w-full flex-col overflow-hidden lg:flex-row">
      {/* Rail lateral editorial agrupado (escritorio, oculto en /admin/mapeo) */}
      {!isMapping && (
        <aside className="admin-line hidden w-[244px] shrink-0 flex-col justify-between border-r px-4 pb-5 pt-6 lg:flex">
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2.5 px-2.5">
              <img
                src="/favicon.svg"
                alt=""
                width={26}
                height={26}
                aria-hidden
                className="h-[26px] w-[26px] shrink-0 rounded-[7px]"
              />
              <div className="min-w-0">
                <span className="block text-[15px] font-semibold leading-none tracking-[-0.02em]">
                  UDP Map
                </span>
                <span className="mt-0.5 block text-[11px] font-semibold leading-none text-[var(--admin-red)]">
                  {t('admin.title', 'Administración')}
                </span>
              </div>
            </div>

            <nav
              aria-label={t('admin.sectionsTitle', 'Secciones')}
              className="mt-6 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto no-scrollbar"
            >
              {ADMIN_SECTION_GROUPS.map((group) => {
                const items = ADMIN_SECTIONS.filter((s) => s.group === group.id)
                return (
                  <div key={group.id} className="flex flex-col gap-0.5">
                    <span className="admin-muted mb-1 px-3 text-[11px] font-semibold tracking-[-0.005em] opacity-80">
                      {t(group.labelKey, group.fallback)}
                    </span>
                    {items.map((section) => {
                      const active = current?.to === section.to
                      const showBadge =
                        section.to === '/admin/moderacion' && pendingReports > 0
                      return (
                        <NavLink
                          key={section.to}
                          to={section.to}
                          end={section.end}
                          data-active={active || undefined}
                          className="admin-nav-item flex h-9 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[13.5px] font-medium"
                        >
                          <section.icon
                            size={16}
                            strokeWidth={active ? 2.1 : 1.75}
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1 truncate">{t(section.labelKey)}</span>
                          {showBadge && (
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold leading-none tabular-nums ${
                                active
                                  ? 'bg-white text-[var(--admin-red)]'
                                  : 'bg-[var(--admin-red-solid)] text-white'
                              }`}
                            >
                              {pendingReports}
                            </span>
                          )}
                        </NavLink>
                      )
                    })}
                  </div>
                )
              })}
            </nav>
          </div>

          <div className="admin-line mt-4 flex flex-col gap-2.5 border-t pt-4">
            <div className="flex items-center gap-2.5 px-2">
              <UserAvatar name={user?.name} src={user?.avatarUrl} className="h-8 w-8 text-[32px]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-tight">{user?.name}</p>
                <p className="text-[11px] font-semibold leading-tight text-[var(--admin-red)]">
                  Admin
                </p>
              </div>
            </div>
            <Link
              to="/mapa"
              className="admin-nav-item flex h-9 items-center gap-2 rounded-xl px-3 text-[13px] font-medium ui-press"
            >
              <ArrowLeft size={15} strokeWidth={1.8} aria-hidden />
              <span>{t('admin.backToMap', 'Volver al mapa')}</span>
            </Link>
          </div>
        </aside>
      )}

      {/* Columna principal */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Cabecera superior: limpia en móvil/tablet; en /admin/mapeo conserva el selector */}
        <header
          className={`admin-line z-30 shrink-0 border-b pt-safe ${
            isMapping ? '' : 'lg:hidden'
          }`}
          style={{ background: 'var(--admin-paper)' }}
        >
          <div className="flex min-h-14 items-center justify-between gap-2 px-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                to="/mapa"
                aria-label={t('admin.backToMap', 'Volver al mapa')}
                className="admin-nav-item flex h-10 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium ui-press"
              >
                <ArrowLeft size={17} strokeWidth={1.8} aria-hidden />
                {isMapping && (
                  <span className="hidden sm:inline">{t('admin.backToMap', 'Volver al mapa')}</span>
                )}
              </Link>

              {isMapping ? (
                <button
                  type="button"
                  onClick={() => setPicking(true)}
                  aria-haspopup="dialog"
                  className="flex min-h-10 min-w-0 cursor-pointer items-center gap-2 rounded-full px-2.5 text-left transition-colors hover:bg-[var(--admin-subtle)] ui-press"
                >
                  <img
                    src="/favicon.svg"
                    alt=""
                    width={20}
                    height={20}
                    aria-hidden
                    className="h-5 w-5 shrink-0 rounded-[5px]"
                  />
                  <span className="truncate text-[15px] font-semibold tracking-[-0.02em]">
                    {current ? t(current.labelKey) : t('admin.title', 'Administración')}
                  </span>
                  <ChevronDown size={15} className="admin-muted shrink-0" aria-hidden />
                </button>
              ) : (
                <div className="flex min-w-0 items-center gap-2 px-1">
                  <img
                    src="/favicon.svg"
                    alt=""
                    width={20}
                    height={20}
                    aria-hidden
                    className="h-5 w-5 shrink-0 rounded-[5px]"
                  />
                  <span className="truncate text-[15px] font-semibold tracking-[-0.02em]">
                    {t('admin.title', 'Administración')}
                  </span>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden max-w-[10rem] truncate text-[13px] font-medium sm:inline">
                {user?.name}
              </span>
              <UserAvatar name={user?.name} src={user?.avatarUrl} className="h-8 w-8 text-[32px]" />
            </div>
          </div>
        </header>

        {/* Sin scroll aquí: lo pone cada pantalla; Mapeo ocupa todo el alto. */}
        <main className="relative min-h-0 flex-1 overflow-hidden">
          <Outlet />
        </main>

        {/* Barra inferior en móvil/tablet (oculta en /admin/mapeo para no quitar lienzo) */}
        {!isMapping && (
          <nav
            aria-label={t('admin.sectionsTitle', 'Secciones')}
            className="admin-line z-30 grid shrink-0 grid-cols-5 border-t pb-safe lg:hidden"
            style={{ background: 'var(--admin-paper)' }}
          >
            {primarySections.map((section) => {
              const active = current?.to === section.to
              const showBadge = section.to === '/admin/moderacion' && pendingReports > 0
              return (
                <NavLink
                  key={section.to}
                  to={section.to}
                  end={section.end}
                  className={`flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 py-1.5 transition-colors ui-press ${
                    active ? 'text-[var(--admin-red)]' : 'text-[var(--admin-muted)]'
                  }`}
                >
                  <span
                    className={`relative flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      active ? 'bg-[var(--admin-red-soft)]' : ''
                    }`}
                  >
                    <section.icon size={18} strokeWidth={active ? 2.2 : 1.75} aria-hidden />
                    {showBadge && (
                      <span
                        aria-label={t('admin.pendingReports', { count: pendingReports })}
                        className="absolute right-1.5 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--admin-red-solid)] px-1 text-[10px] font-bold leading-none text-white tabular-nums"
                      >
                        {pendingReports > 9 ? '9+' : pendingReports}
                      </span>
                    )}
                  </span>
                  <span
                    className={`truncate text-[10.5px] leading-none ${
                      active ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    {t(section.labelKey)}
                  </span>
                </NavLink>
              )
            })}

            <button
              type="button"
              onClick={() => setPicking(true)}
              aria-haspopup="dialog"
              className={`flex min-h-[60px] cursor-pointer flex-col items-center justify-center gap-1 px-1 py-1.5 transition-colors ui-press ${
                inMore ? 'text-[var(--admin-red)]' : 'text-[var(--admin-muted)]'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                  inMore ? 'bg-[var(--admin-red-soft)]' : ''
                }`}
              >
                <MoreHorizontal size={19} strokeWidth={inMore ? 2.3 : 1.85} aria-hidden />
              </span>
              <span
                className={`truncate text-[10.5px] leading-none ${
                  inMore ? 'font-bold' : 'font-medium'
                }`}
              >
                {t('admin.more', 'Más')}
              </span>
            </button>
          </nav>
        )}
      </div>

      {/* Hoja «Más» (en móvil solo el resto, compacto sin scroll; en Mapeo todo) */}
      <Dialog
        open={picking}
        onOpenChange={setPicking}
        title={isMapping ? t('admin.sectionsTitle', 'Secciones') : t('admin.more', 'Más secciones')}
        contentClassName="admin-shell !bg-[var(--admin-paper)] !border-[var(--admin-line)]"
      >
        <div className="flex flex-col gap-4">
          {ADMIN_SECTION_GROUPS.map((group) => {
            const items = sheetSections.filter((s) => s.group === group.id)
            if (items.length === 0) return null
            return (
              <div key={group.id}>
                <p className="admin-muted mb-1 px-2 text-[11px] font-semibold">
                  {t(group.labelKey, group.fallback)}
                </p>
                <ul className="m-0 flex list-none flex-col divide-y divide-[var(--admin-line)] p-0">
                  {items.map((section) => {
                    const active = current?.to === section.to
                    const showBadge =
                      section.to === '/admin/moderacion' && pendingReports > 0
                    return (
                      <li key={section.to}>
                        <NavLink
                          to={section.to}
                          end={section.end}
                          onClick={() => setPicking(false)}
                          className="admin-row-hover flex items-center gap-3 px-2 py-2.5"
                        >
                          <span
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                              active
                                ? 'bg-[var(--admin-red-solid)] text-white'
                                : 'bg-[var(--admin-subtle)] text-[var(--admin-ink)]'
                            }`}
                          >
                            <section.icon size={16} strokeWidth={1.85} aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5">
                              <span className="text-[14.5px] font-semibold tracking-[-0.015em]">
                                {t(section.labelKey)}
                              </span>
                              {showBadge && (
                                <span className="rounded-full bg-[var(--admin-red-solid)] px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                                  {pendingReports}
                                </span>
                              )}
                              {section.desktopOnly && (
                                <span className="admin-muted inline-flex items-center gap-1 rounded-full bg-[var(--admin-subtle)] px-2 py-0.5 text-[10.5px] font-medium">
                                  <Monitor size={10} aria-hidden />
                                  {t('admin.desktopTag', 'Computador')}
                                </span>
                              )}
                            </span>
                            <span className="admin-muted block text-xs leading-snug">
                              {section.desktopOnly
                                ? t('admin.needsComputer', 'Necesita un computador')
                                : t(section.descriptionKey)}
                            </span>
                          </span>
                          {active && (
                            <Check
                              size={16}
                              className="shrink-0 text-[var(--admin-red)]"
                              aria-hidden
                            />
                          )}
                        </NavLink>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </div>
      </Dialog>

      <Toast />
    </div>
  )
}
