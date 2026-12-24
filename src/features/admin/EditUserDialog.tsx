import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, GraduationCap, MapPin, UserRound } from 'lucide-react'
import type { Profile } from '@/shared/types/database'
import { CAREERS, academicFaculties } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { useAuthStore } from '@/features/auth/authStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { Dialog } from '@/shared/ui/Dialog'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { adminUpdateUserProfile } from './api'

const MIN_YEAR = 1982

interface EditUserDialogProps {
  user: Profile | null
  roleLabel: string
  roleTone: string
  onOpenChange: (open: boolean) => void
}

export function EditUserDialog({ user, roleLabel, roleTone, onOpenChange }: EditUserDialogProps) {
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const queryClient = useQueryClient()
  const showToast = useUIStore((s) => s.showToast)
  const currentUser = useAuthStore((s) => s.user)

  const maxYear = new Date().getFullYear() + 1

  const [name, setName] = useState('')
  const [facultyId, setFacultyId] = useState('')
  const [career, setCareer] = useState('')
  const [year, setYear] = useState('')

  useEffect(() => {
    if (!user) return
    setName(user.name ?? '')
    setFacultyId(user.faculty_id ?? '')
    setCareer(user.career ?? '')
    setYear(user.year ? String(user.year) : '')
  }, [user])

  // Si la cuenta ya trae una facultad no académica (por ejemplo una sede o
  // edificio guardado antes), se mantiene en la lista para no borrarla al abrir.
  const facultyOptions = useMemo(() => {
    const academic = academicFaculties(faculties)
    const list =
      user?.faculty_id && !academic.some((f) => f.id === user.faculty_id)
        ? [...academic, ...faculties.filter((f) => f.id === user.faculty_id)]
        : academic

    return [
      { value: '', label: t('admin.noFaculty', 'Sin facultad') },
      ...list.map((f) => ({
        value: f.id,
        label: i18n.language === 'en' ? f.name_en : f.name,
      })),
    ]
  }, [faculties, i18n.language, t, user?.faculty_id])

  const availableCareers = useMemo(() => {
    if (!facultyId) return []
    return CAREERS.filter((c) => c.faculty_id === facultyId)
  }, [facultyId])

  const careerOptions = useMemo(() => {
    const items = availableCareers.map((c) => ({
      value: c.name,
      label: i18n.language === 'en' ? c.name_en : c.name,
    }))
    // Conserva valores históricos o escritos a mano si siguen bajo la misma facultad.
    if (
      career &&
      user?.faculty_id === facultyId &&
      !availableCareers.some((c) => c.name === career)
    ) {
      items.push({ value: career, label: career })
    }
    return [{ value: '', label: t('admin.noCareer', 'Sin carrera') }, ...items]
  }, [availableCareers, career, facultyId, i18n.language, t, user?.faculty_id])

  const trimmedName = name.trim()
  const nameInvalid = trimmedName.length > 0 && trimmedName.length < 2

  const trimmedYear = year.trim()
  const parsedYear = trimmedYear === '' ? null : Number(trimmedYear)
  const yearInvalid =
    trimmedYear !== '' &&
    (!Number.isInteger(parsedYear) ||
      parsedYear === null ||
      parsedYear < MIN_YEAR ||
      parsedYear > maxYear)

  const canSave = Boolean(user) && !nameInvalid && !yearInvalid

  const mutation = useMutation({
    mutationFn: () => {
      if (!user) throw new Error('No user selected')
      return adminUpdateUserProfile(user.id, {
        name: trimmedName || null,
        facultyId: facultyId || null,
        career: career.trim() || null,
        year: parsedYear,
      })
    },
    onSuccess: () => {
      if (user && currentUser?.id === user.id) {
        useAuthStore.setState((state) => ({
          user: state.user
            ? {
                ...state.user,
                name: trimmedName || state.user.name,
                faculty_id: facultyId || null,
                career: career.trim() || null,
              }
            : null,
        }))
      }
      void queryClient.invalidateQueries({ queryKey: ['admin'] })
      showToast(t('admin.profileUpdated', 'Perfil actualizado.'))
      onOpenChange(false)
    },
    onError: (err) => {
      showToast(
        err instanceof Error
          ? err.message
          : t('admin.profileUpdateFailed', 'No se pudo actualizar el perfil.'),
      )
    },
  })

  if (!user) return null

  return (
    <Dialog
      open={Boolean(user)}
      onOpenChange={onOpenChange}
      title={t('admin.editUser', 'Editar usuario')}
      description={t(
        'admin.editUserDesc',
        'Actualiza nombre, facultad, carrera o año de ingreso.',
      )}
      contentClassName="admin-shell !bg-[var(--admin-paper)] !border-[var(--admin-line)] sm:max-w-md"
    >
      <div className="admin-surface admin-line mb-5 flex items-center gap-3 rounded-2xl border p-3">
        <UserAvatar name={user.name} src={user.avatar_url} className="h-10 w-10 text-[40px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--admin-ink)]">
            {user.name || t('admin.noName', 'Sin nombre')}
          </p>
          <p className="admin-muted truncate text-xs">{user.email}</p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${roleTone}`}
        >
          {roleLabel}
        </span>
      </div>

      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!canSave || mutation.isPending) return
          mutation.mutate()
        }}
      >
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="admin-user-name"
            className="admin-label flex items-center gap-2"
          >
            <UserRound size={13} className="text-[var(--admin-red)]" aria-hidden />
            {t('profile.name', 'Nombre')}
          </label>
          <input
            id="admin-user-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder={t('profile.namePlaceholder', 'Tu nombre')}
            aria-invalid={nameInvalid || undefined}
            className="admin-input h-11 px-3.5 text-sm font-medium"
          />
          {nameInvalid && (
            <p role="alert" className="text-xs font-medium text-[var(--admin-red)]">
              {t('admin.nameTooShort', 'El nombre debe tener al menos 2 caracteres.')}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="admin-label flex items-center gap-2">
            <MapPin size={13} className="text-[var(--admin-red)]" aria-hidden />
            {t('auth.faculty', 'Facultad')}
          </span>
          <CustomSelect
            searchable
            searchPlaceholder={t('sidebar.searchFaculty', 'Buscar facultad...')}
            options={facultyOptions}
            value={facultyId}
            onChange={(val) => {
              setFacultyId(val)
              if (val !== facultyId) setCareer('')
            }}
            placeholder={t('admin.noFaculty', 'Sin facultad')}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="admin-label flex items-center gap-2">
            <GraduationCap size={13} className="text-[var(--admin-red)]" aria-hidden />
            {t('auth.career', 'Carrera')}
          </span>
          {availableCareers.length > 0 ? (
            <CustomSelect
              searchable
              options={careerOptions}
              value={career}
              onChange={setCareer}
              placeholder={t('admin.noCareer', 'Sin carrera')}
            />
          ) : (
            <input
              id="admin-user-career"
              type="text"
              value={career}
              onChange={(e) => setCareer(e.target.value)}
              maxLength={120}
              placeholder={t('admin.noCareer', 'Sin carrera')}
              className="admin-input h-11 px-3.5 text-sm font-medium"
            />
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="admin-user-year"
            className="admin-label flex items-center gap-2"
          >
            <CalendarDays size={13} className="text-[var(--admin-red)]" aria-hidden />
            {t('admin.admissionYear', 'Año de ingreso')}
          </label>
          <input
            id="admin-user-year"
            type="number"
            inputMode="numeric"
            min={MIN_YEAR}
            max={maxYear}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            placeholder={t('admin.admissionYearHint', {
              max: maxYear,
              defaultValue: 'Opcional (1982–{{max}})',
            })}
            aria-invalid={yearInvalid || undefined}
            className="admin-input h-11 px-3.5 text-sm font-medium tabular-nums"
          />
          {yearInvalid && (
            <p role="alert" className="text-xs font-medium text-[var(--admin-red)]">
              {t('admin.admissionYearInvalid', {
                max: maxYear,
                defaultValue: 'Ingresa un año entre 1982 y {{max}}.',
              })}
            </p>
          )}
        </div>

        <p className="admin-muted text-xs">
          {t('admin.roleEditHint', 'El rol se cambia desde la lista con confirmación.')}
        </p>

        <div className="admin-line mt-2 flex justify-end gap-2 border-t pt-4">
          <button
            type="button"
            className="admin-btn-ghost h-10 flex-1 cursor-pointer px-4 text-xs ui-press"
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel', 'Cancelar')}
          </button>
          <button
            type="submit"
            disabled={!canSave || mutation.isPending}
            className="admin-btn-primary h-10 flex-1 cursor-pointer px-4 text-xs ui-press disabled:opacity-50"
          >
            {mutation.isPending ? t('common.saving', 'Guardando…') : t('common.save', 'Guardar')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
