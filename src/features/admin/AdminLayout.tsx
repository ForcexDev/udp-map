import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Outlet, Navigate, NavLink, useLocation } from 'react-router-dom'
import { ArrowLeft, Check, ChevronDown, Monitor } from 'lucide-react'
import '@fontsource-variable/dm-sans'
import './admin.css'
import { Dialog } from '@/shared/ui/Dialog'
import { Toast } from '@/shared/ui/Toast'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { useAuthStore } from '@/features/auth/authStore'
import { ADMIN_SECTIONS, sectionForPath } from './sections'

export function AdminLayout() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const loading = useAuthStore((s) => s.loading)
  const { pathname } = useLocation()
  const [picking, setPicking] = useState(false)

  // Único guard de administración: espera a que termine `loading` para no
  // rebotar al mapa con el rol inicial 'guest' antes de leer el perfil.
  if (loading) {
    return (
      <div className="admin-shell app-shell relative flex h-full w-full flex-col items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--admin-ink)] border-t-transparent" />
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

  return (
    <div className="admin-shell app-shell relative flex h-full w-full flex-col overflow-hidden lg:flex-row">
      {/* Rail lateral editorial (escritorio, salvo en /admin/mapeo para no restar lienzo) */}
      {!isMapping && (
        <aside className="admin-line hidden w-[236px] shrink-0 flex-col justify-between border-r px-4 pb-5 pt-6 lg:flex">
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
                <span className="admin-muted mt-0.5 block text-[11px] font-medium leading-none">
                  {t('admin.title', 'Administración')}
                </span>
              </div>
            </div>

            <nav
              aria-label={t('admin.sectionsTitle', 'Secciones')}
              className="mt-7 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto no-scrollbar"
            >
              {ADMIN_SECTIONS.map((section) => {
                const active = current?.to === section.to
                return (
                  <NavLink
                    key={section.to}
                    to={section.to}
                    end={section.end}
                    data-active={active || undefined}
                    className="admin-nav-item flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[13.5px] font-medium"
                  >
                    <section.icon size={16} strokeWidth={active ? 2.1 : 1.75} aria-hidden />
                    <span className="truncate">{t(section.labelKey)}</span>
                  </NavLink>
                )
              })}
            </nav>
          </div>

          <div className="admin-line mt-4 flex flex-col gap-2.5 border-t pt-4">
            <div className="flex items-center gap-2.5 px-2">
              <UserAvatar name={user?.name} src={user?.avatarUrl} className="h-8 w-8 text-[32px]" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold leading-tight">{user?.name}</p>
                <p className="admin-muted text-[11px] leading-tight">Admin</p>
              </div>
            </div>
            <Link
              to="/mapa"
              className="admin-nav-item flex h-10 items-center gap-2 rounded-xl px-3 text-[13px] font-medium ui-press"
            >
              <ArrowLeft size={15} strokeWidth={1.8} aria-hidden />
              <span>{t('admin.backToMap', 'Volver al mapa')}</span>
            </Link>
          </div>
        </aside>
      )}

      {/* Columna principal */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {/* Cabecera superior: siempre en móvil/tablet y también compacta en /admin/mapeo */}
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
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden truncate text-[13px] font-medium sm:inline max-w-[10rem]">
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
      </div>

      {/* Selector de sección (móvil / tablet y /admin/mapeo) */}
      <Dialog
        open={picking}
        onOpenChange={setPicking}
        title={t('admin.sectionsTitle', 'Secciones')}
        contentClassName="admin-shell !bg-[var(--admin-paper)] !border-[var(--admin-line)]"
      >
        <ul className="m-0 flex list-none flex-col divide-y divide-[var(--admin-line)] p-0">
          {ADMIN_SECTIONS.map((section) => {
            const active = current?.to === section.to
            return (
              <li key={section.to}>
                <NavLink
                  to={section.to}
                  end={section.end}
                  onClick={() => setPicking(false)}
                  className="admin-row-hover flex items-center gap-3.5 px-2 py-3.5"
                >
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                      active
                        ? 'bg-[var(--admin-ink)] text-[var(--admin-paper)]'
                        : 'bg-[var(--admin-subtle)] text-[var(--admin-ink)]'
                    }`}
                  >
                    <section.icon size={16} strokeWidth={1.85} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="text-[15px] font-semibold tracking-[-0.015em]">
                        {t(section.labelKey)}
                      </span>
                      {section.desktopOnly && (
                        <Monitor size={12} className="admin-muted shrink-0" aria-hidden />
                      )}
                    </span>
                    <span className="admin-muted block text-xs leading-snug">
                      {section.desktopOnly
                        ? t('admin.needsComputer', 'Necesita un computador')
                        : t(section.descriptionKey)}
                    </span>
                  </span>
                  {active && <Check size={16} className="shrink-0" aria-hidden />}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </Dialog>

      <Toast />
    </div>
  )
}
