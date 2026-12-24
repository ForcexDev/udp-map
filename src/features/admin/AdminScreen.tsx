import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

// ─────────────────────────────────────────────────────────────────────────────
// Anatomía común de cada pantalla de /admin: papel limpio, título editorial,
// una línea de contexto y una regla fina antes del contenido.
// ─────────────────────────────────────────────────────────────────────────────

interface AdminScreenProps {
  title: string
  description: string
  /** A la derecha del título. En móvil baja debajo. */
  action?: ReactNode
  /** Pestañas editoriales bajo la cabecera (p. ej. Estado / Actividad). */
  tabs?: ReactNode
  /** `narrow` para listas/formularios; `wide` para rejillas y tablas. */
  width?: 'narrow' | 'wide'
  children: ReactNode
}

export function AdminScreen({
  title,
  description,
  action,
  tabs,
  width = 'wide',
  children,
}: AdminScreenProps) {
  return (
    <div className="admin-paper h-full overflow-y-auto pb-12 lg:pb-16">
      <div
        className={`mx-auto w-full px-5 pt-6 sm:px-8 sm:pt-9 ${
          width === 'narrow' ? 'max-w-2xl' : 'max-w-5xl'
        }`}
      >
        <header
          className={`admin-line border-b ${
            tabs ? 'mb-7 pb-0' : 'mb-7 pb-6'
          } flex flex-col gap-4`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h1 className="admin-heading text-[clamp(1.75rem,3.4vw,2.35rem)]">{title}</h1>
              {!tabs && (
                <div className="mt-3 h-[2.5px] w-7 rounded-full bg-[var(--admin-red)]" aria-hidden />
              )}
              <p
                className={`admin-muted max-w-[54ch] text-[14.5px] leading-relaxed ${
                  tabs ? 'mt-2' : 'mt-3'
                }`}
              >
                {description}
              </p>
            </div>
            {action}
          </div>
          {tabs}
        </header>

        {children}
      </div>
    </div>
  )
}

export interface AdminTabItem<T extends string> {
  id: T
  label: string
}

export function AdminTabs<T extends string>({
  items,
  active,
  onChange,
  ariaLabel,
}: {
  items: readonly AdminTabItem<T>[]
  active: T
  onChange: (id: T) => void
  ariaLabel: string
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="-mb-px flex items-center gap-6">
      {items.map((item) => {
        const isActive = item.id === active
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={`relative cursor-pointer pb-3 pt-1 text-[13.5px] font-semibold transition-colors ${
              isActive
                ? 'text-[var(--admin-ink)]'
                : 'text-[var(--admin-muted)] hover:text-[var(--admin-ink)]'
            }`}
          >
            {item.label}
            {isActive && (
              <span
                aria-hidden
                className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[var(--admin-red)]"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}

export function AdminEmpty({
  icon,
  title,
  hint,
}: {
  icon: ReactNode
  title: string
  hint?: string
}) {
  return (
    <div className="mx-auto mt-10 flex max-w-sm flex-col items-center gap-2 py-12 text-center">
      {icon}
      <h3 className="mt-2 text-base font-semibold tracking-[-0.015em]">{title}</h3>
      {hint && <p className="admin-muted text-sm leading-relaxed">{hint}</p>}
    </div>
  )
}

export function AdminLoading() {
  const { t } = useTranslation()
  return (
    <div className="admin-muted flex h-60 items-center justify-center text-sm font-medium">
      {t('admin.loading', 'Cargando…')}
    </div>
  )
}

export function AdminError({ message }: { message?: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex h-60 items-center justify-center px-6 text-center text-sm font-medium text-[var(--admin-red)]">
      {message ?? t('admin.loadFailed', 'No se pudo cargar. Vuelve a intentarlo.')}
    </div>
  )
}
