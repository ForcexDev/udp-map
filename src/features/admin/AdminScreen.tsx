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
  /** `narrow` para listas/formularios; `wide` para rejillas y tablas. */
  width?: 'narrow' | 'wide'
  children: ReactNode
}

export function AdminScreen({
  title,
  description,
  action,
  width = 'wide',
  children,
}: AdminScreenProps) {
  return (
    <div className="admin-paper h-full overflow-y-auto pb-16">
      <div
        className={`mx-auto w-full px-5 pt-6 sm:px-8 sm:pt-9 ${
          width === 'narrow' ? 'max-w-2xl' : 'max-w-5xl'
        }`}
      >
        <header className="admin-line mb-7 flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="admin-heading text-[clamp(1.75rem,3.4vw,2.35rem)]">{title}</h1>
            <p className="admin-muted mt-2 max-w-[54ch] text-[14.5px] leading-relaxed">
              {description}
            </p>
          </div>
          {action}
        </header>

        {children}
      </div>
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
