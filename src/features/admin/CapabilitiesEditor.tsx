import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ModeratorCapability } from '@/shared/types/database'
import { useUIStore } from '@/shared/stores/uiStore'
import { CAPABILITIES, fetchUserCapabilities, setUserCapability } from './api'

// Solo visible para moderadores: conceder capacidades a un estudiante crearía
// permisos encubiertos y al admin no le hace falta.
export function CapabilitiesEditor({ userId, name }: { userId: string; name: string | null }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const showToast = useUIStore((s) => s.showToast)

  const { data: granted, isLoading } = useQuery({
    queryKey: ['admin', 'capabilities', userId],
    queryFn: () => fetchUserCapabilities(userId),
  })

  const toggle = useMutation({
    mutationFn: ({ capability, on }: { capability: ModeratorCapability; on: boolean }) =>
      setUserCapability(userId, capability, on),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['admin', 'capabilities', userId] }),
    onError: (err) =>
      showToast(err instanceof Error ? err.message : 'No se pudo cambiar el permiso.'),
  })

  if (isLoading) return null

  if (granted === null) {
    return (
      <p className="admin-muted mt-2 text-xs">
        {t('admin.capabilitiesMigration', { migration: '20260831000200' })}
      </p>
    )
  }

  return (
    <div className="mt-3 pt-2">
      <p className="admin-label mb-2">{t('admin.capabilitiesOf', { name: name ?? '' })}</p>
      <div className="flex flex-wrap gap-1.5">
        {CAPABILITIES.map((capability) => {
          const on = (granted ?? []).includes(capability.id)
          return (
            <button
              key={capability.id}
              type="button"
              title={capability.hint}
              aria-pressed={on}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate({ capability: capability.id, on: !on })}
              className="admin-pill h-8 cursor-pointer rounded-full px-3 text-xs font-medium ui-press disabled:opacity-50"
            >
              {capability.label}
            </button>
          )
        })}
      </div>
      {(granted ?? []).length === 0 && (
        <p className="mt-2 text-xs font-medium text-[var(--admin-red)]">
          {t('admin.noCapabilities')}
        </p>
      )}
    </div>
  )
}
