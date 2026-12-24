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
import { Button } from '@/shared/ui/Button'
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
      contentClassName="sm:max-w-md"
    >
      <div className="mb-5 flex items-center gap-3 rounded-2xl bg-subtle p-3">
        <UserAvatar name={user.name} src={user.avatar_url} className="h-10 w-10 text-[40px]" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-stone-900 dark:text-stone-100">
            {user.name || t('admin.noName', 'Sin nombre')}
          </p>
          <p className="truncate text-xs text-stone-500 dark:text-stone-400">{user.email}</p>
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
            className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200"
          >
            <UserRound size={14} className="text-brand" aria-hidden />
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
            className="ui-input"
          />
          {nameInvalid && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {t('admin.nameTooShort', 'El nombre debe tener al menos 2 caracteres.')}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
            <MapPin size={14} className="text-brand" aria-hidden />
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
          <span className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200">
            <GraduationCap size={14} className="text-brand" aria-hidden />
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
              className="ui-input"
            />
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="admin-user-year"
            className="flex items-center gap-2 text-xs font-semibold text-stone-800 dark:text-stone-200"
          >
            <CalendarDays size={14} className="text-brand" aria-hidden />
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
            className="ui-input tabular-nums"
          />
          {yearInvalid && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {t('admin.admissionYearInvalid', {
                max: maxYear,
                defaultValue: 'Ingresa un año entre 1982 y {{max}}.',
              })}
            </p>
          )}
        </div>

        <p className="text-xs text-stone-500 dark:text-stone-400">
          {t('admin.roleEditHint', 'El rol se cambia desde la lista con confirmación.')}
        </p>

        <div className="mt-2 flex gap-2 border-t border-warm pt-4">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel', 'Cancelar')}
          </Button>
          <Button
            type="submit"
            loading={mutation.isPending}
            disabled={!canSave}
            className="flex-1"
          >
            {t('common.save', 'Guardar')}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
