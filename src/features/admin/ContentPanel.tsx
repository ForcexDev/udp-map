import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { MapPinOff, ShieldCheck, Trash2 } from 'lucide-react'
import type { Pin, PinType } from '@/shared/types/database'
import { fetchAdminPins, adminDeletePin } from './api'
import { useUIStore } from '@/shared/stores/uiStore'
import { ReasonReviewDialog } from '@/features/pins/PlaceReviewDialogs'
import { categoryById } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { AdminEmpty, AdminLoading, AdminScreen, AdminTabs } from './AdminScreen'
import { FacultiesPanel } from './FacultiesPanel'

type ContentTab = 'pins' | 'faculties'

const TYPE_OPTIONS: readonly { value: PinType | 'all'; label: string }[] = [
  { value: 'all', label: 'Todo' },
  { value: 'place', label: 'Lugares' },
  { value: 'event', label: 'Eventos' },
  { value: 'report', label: 'Reportes' },
]

const TYPE_LABEL: Record<PinType, string> = {
  report: 'Reporte',
  event: 'Evento',
  place: 'Lugar',
}

export function ContentPanel() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const tab: ContentTab = searchParams.get('tab') === 'facultades' ? 'faculties' : 'pins'
  const setTab = (next: ContentTab) => {
    setSearchParams(next === 'faculties' ? { tab: 'facultades' } : {}, { replace: true })
  }

  const queryClient = useQueryClient()
  const showToast = useUIStore((s) => s.showToast)
  const faculties = useFaculties()
  const [typeFilter, setTypeFilter] = useState<PinType | 'all'>('all')
  const [pendingDelete, setPendingDelete] = useState<Pin | null>(null)

  const { data: pins = [], isLoading } = useQuery({
    queryKey: ['admin', 'pins', typeFilter],
    queryFn: () => fetchAdminPins({ type: typeFilter }),
    enabled: tab === 'pins',
  })

  const deleteMutation = useMutation({
    mutationFn: ({ pinId, reason }: { pinId: string; reason?: string }) =>
      adminDeletePin(pinId, reason),
    onSuccess: () => {
      showToast('Pin eliminado.')
      void queryClient.invalidateQueries({ queryKey: ['admin'] })
      void queryClient.invalidateQueries({ queryKey: ['pins'] })
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      setPendingDelete(null)
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'No se pudo eliminar el pin.'),
  })

  const facultyName = (id: string | null) =>
    id ? (faculties.find((f) => f.id === id)?.name ?? id) : null

  return (
    <AdminScreen
      title={t('admin.sections.content')}
      description={t('admin.sections.contentHint')}
      width="narrow"
      tabs={
        <AdminTabs<ContentTab>
          ariaLabel={t('admin.sections.content')}
          active={tab}
          onChange={setTab}
          items={[
            { id: 'pins', label: t('admin.tabPins', 'Pines') },
            { id: 'faculties', label: t('admin.tabFaculties', 'Facultades') },
          ]}
        />
      }
    >
      {tab === 'faculties' ? (
        <FacultiesPanel embedded />
      ) : (
        <>
          <div
        role="group"
        aria-label={t('admin.filterByType')}
        className="mb-6 flex flex-wrap gap-1.5"
      >
        {TYPE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={typeFilter === option.value}
            onClick={() => setTypeFilter(option.value)}
            className="admin-pill h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-semibold ui-press"
          >
            {option.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <AdminLoading />
      ) : pins.length === 0 ? (
        <AdminEmpty
          icon={
            <MapPinOff
              size={34}
              strokeWidth={1.4}
              className="admin-muted opacity-50"
              aria-hidden
            />
          }
          title={t('admin.nothingHere')}
          hint={typeFilter === 'all' ? 'Todavía no se ha publicado nada.' : 'Prueba con otro tipo.'}
        />
      ) : (
        <ul className="admin-line m-0 list-none divide-y divide-[var(--admin-line)] border-y p-0">
          {pins.map((p) => {
            const category = categoryById(p.category_id)
            const faculty = facultyName(p.faculty_id)
            return (
              <li
                key={p.id}
                className="admin-row-hover flex items-start gap-3 px-1 py-4"
              >
                <span
                  aria-hidden
                  className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ background: category?.color ?? 'var(--admin-muted)' }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold">{TYPE_LABEL[p.type]}</span>
                    {category && (
                      <span className="admin-muted">{category.name}</span>
                    )}
                    {p.is_permanent && (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                        <ShieldCheck size={12} aria-hidden /> Permanente
                      </span>
                    )}
                  </div>
                  <h3 className="m-0 mt-0.5 text-[15px] font-semibold leading-snug tracking-[-0.015em]">
                    {p.title}
                  </h3>
                  {p.description && (
                    <p className="admin-muted mt-0.5 line-clamp-2 text-xs leading-relaxed">
                      {p.description}
                    </p>
                  )}
                  <p className="admin-muted mt-1 text-xs tabular-nums">
                    {[
                      faculty,
                      new Date(p.created_at).toLocaleDateString('es-CL', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDelete(p)}
                  aria-label={`Eliminar ${p.title}`}
                  className="admin-muted grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors hover:bg-[var(--admin-red-soft)] hover:text-[var(--admin-red)] ui-press"
                >
                  <Trash2 size={16} strokeWidth={1.8} aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <ReasonReviewDialog
        open={Boolean(pendingDelete)}
        title={t('admin.deletePin')}
        description={t('pin.modDeleteDialogDesc', {
          title: pendingDelete?.title ?? '',
          defaultValue:
            'Se retirará “{{title}}” del mapa con sus fotos y comentarios, y se avisará al autor.',
        })}
        confirmLabel={t('common.delete', 'Eliminar')}
        placeholder={t(
          'pin.modDeletePlaceholder',
          'Ej. Duplicado, fuera del campus o información desactualizada.',
        )}
        pending={deleteMutation.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={(reason) => {
          if (!pendingDelete) return
          deleteMutation.mutate({ pinId: pendingDelete.id, reason })
        }}
      />
        </>
      )}
    </AdminScreen>
  )
}
