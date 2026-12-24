import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Building2, ImageOff, PenTool } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Faculty } from '@/shared/types/database'
import { fetchFaculties, upsertFaculty } from '@/shared/data/facultiesApi'
import { publishFaculties } from '@/shared/data/facultyStore'
import { FACULTIES_QUERY_KEY } from '@/shared/data/useFaculties'
import { CAMPUSES } from '@/shared/data/campusData'
import { useUIStore } from '@/shared/stores/uiStore'
import { Dialog } from '@/shared/ui/Dialog'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { AdminEmpty, AdminError, AdminLoading, AdminScreen } from './AdminScreen'

const CAMPUS_OPTIONS = CAMPUSES.map((c) => ({ value: c.id, label: c.name }))

export function FacultiesPanel({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const showToast = useUIStore((s) => s.showToast)
  const [editing, setEditing] = useState<Faculty | null>(null)

  const {
    data: faculties = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: FACULTIES_QUERY_KEY,
    queryFn: fetchFaculties,
  })

  const save = useMutation({
    mutationFn: (values: Faculty) =>
      upsertFaculty({
        id: values.id,
        name: values.name,
        name_en: values.name_en,
        campus_id: values.campus_id,
        image: values.image,
        // Preservar perímetro y centroide intactos: viven solo en la base.
        lat: values.lat,
        lng: values.lng,
        polygon: values.polygon,
      }),
    onSuccess: async () => {
      showToast('Facultad actualizada.')
      setEditing(null)
      const rows = await queryClient.fetchQuery({
        queryKey: FACULTIES_QUERY_KEY,
        queryFn: fetchFaculties,
      })
      publishFaculties(rows)
    },
    onError: (err) =>
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la facultad.'),
  })

  const campusName = (id: string) => CAMPUSES.find((c) => c.id === id)?.name ?? id

  const body = (
    <>
      {isLoading ? (
        <AdminLoading />
      ) : error ? (
        <AdminError message={t('admin.facultiesFailed')} />
      ) : faculties.length === 0 ? (
        <AdminEmpty
          icon={
            <Building2
              size={34}
              strokeWidth={1.4}
              className="admin-muted opacity-50"
              aria-hidden
            />
          }
          title={t('admin.noFaculties')}
          hint={t('admin.noFacultiesHint')}
        />
      ) : (
        <ul className="admin-line m-0 list-none divide-y divide-[var(--admin-line)] border-y p-0">
          {faculties.map((faculty) => (
            <li key={faculty.id}>
              <button
                type="button"
                onClick={() => setEditing(faculty)}
                className="admin-row-hover group flex w-full cursor-pointer items-center gap-3.5 px-1 py-3.5 text-left"
              >
                {faculty.image ? (
                  <img
                    src={faculty.image}
                    alt=""
                    className="h-11 w-11 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <span className="admin-muted grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--admin-subtle)]">
                    <ImageOff size={17} aria-hidden />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold leading-snug tracking-[-0.015em]">
                    {faculty.name}
                  </span>
                  <span className="admin-muted mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                    <span>{campusName(faculty.campus_id)}</span>
                    <span>·</span>
                    <span
                      className={
                        faculty.polygon
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[var(--admin-red)]'
                      }
                    >
                      {faculty.polygon ? 'Con perímetro' : 'Sin trazar'}
                    </span>
                  </span>
                </div>
                <ArrowRight
                  size={15}
                  className="admin-muted shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--admin-ink)]"
                  aria-hidden
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      <FacultyDialog
        faculty={editing}
        saving={save.isPending}
        onClose={() => setEditing(null)}
        onSave={(values) => save.mutate(values)}
      />
    </>
  )

  if (embedded) return body

  return (
    <AdminScreen
      title={t('admin.sections.faculties')}
      description={t('admin.sections.facultiesHint')}
      width="narrow"
    >
      {body}
    </AdminScreen>
  )
}

function FacultyDialog({
  faculty,
  saving,
  onClose,
  onSave,
}: {
  faculty: Faculty | null
  saving: boolean
  onClose: () => void
  onSave: (values: Faculty) => void
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<Faculty | null>(null)
  const values = draft ?? faculty

  if (!faculty || !values) return null

  return (
    <Dialog
      key={faculty.id}
      open
      onOpenChange={(open) => {
        if (!open) {
          setDraft(null)
          onClose()
        }
      }}
      title={faculty.name}
      description={t('admin.facultyEditHint')}
      contentClassName="admin-shell !bg-[var(--admin-paper)] !border-[var(--admin-line)]"
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(values)
        }}
      >
        <label className="block">
          <span className="admin-label mb-1.5 block">{t('admin.fieldName')}</span>
          <input
            value={values.name}
            onChange={(e) => setDraft({ ...values, name: e.target.value })}
            required
            className="admin-input h-11 px-3.5 text-sm font-medium"
          />
        </label>

        <label className="block">
          <span className="admin-label mb-1.5 block">{t('admin.fieldNameEn')}</span>
          <input
            value={values.name_en}
            onChange={(e) => setDraft({ ...values, name_en: e.target.value })}
            required
            className="admin-input h-11 px-3.5 text-sm font-medium"
          />
        </label>

        <div>
          <span className="admin-label mb-1.5 block">{t('admin.fieldCampus')}</span>
          <CustomSelect
            options={CAMPUS_OPTIONS}
            value={values.campus_id}
            onChange={(next) => setDraft({ ...values, campus_id: next })}
          />
        </div>

        <label className="block">
          <span className="admin-label mb-1.5 block">{t('admin.fieldImage')}</span>
          <input
            value={values.image ?? ''}
            onChange={(e) => setDraft({ ...values, image: e.target.value.trim() || null })}
            placeholder="https://…"
            className="admin-input h-11 px-3.5 text-sm font-medium"
          />
        </label>

        <p className="admin-muted flex items-center gap-2 text-xs">
          <PenTool size={13} className="shrink-0" aria-hidden />
          <span>
            ¿Hay que corregir el contorno?{' '}
            <Link to="/admin/mapeo" className="font-semibold text-[var(--admin-red)] underline underline-offset-2">
              Editor de mapeo
            </Link>
          </span>
        </p>

        <div className="admin-line flex justify-end gap-2 border-t pt-4">
          <button
            type="button"
            onClick={() => {
              setDraft(null)
              onClose()
            }}
            className="admin-btn-ghost h-10 cursor-pointer px-5 text-xs ui-press"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="admin-btn-primary h-10 cursor-pointer px-5 text-xs ui-press disabled:opacity-50"
          >
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
