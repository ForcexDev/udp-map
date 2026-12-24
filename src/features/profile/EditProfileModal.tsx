import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { GraduationCap, MapPin, UserRound } from 'lucide-react'
import { useAuthStore } from '@/features/auth/authStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { Dialog } from '@/shared/ui/Dialog'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { CAREERS, academicFaculties } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'
import './profile.css'

interface EditProfileModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function EditProfileModal({ open, onOpenChange }: EditProfileModalProps) {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const updateProfile = useAuthStore((s) => s.updateProfile)
  const showToast = useUIStore((s) => s.showToast)

  const [name, setName] = useState('')
  const [facultyId, setFacultyId] = useState('')
  const [career, setCareer] = useState('')
  const [loading, setLoading] = useState(false)

  // Precargar el formulario con los datos actuales cada vez que se abre.
  useEffect(() => {
    if (open && user) {
      const fid = user.faculty_id ?? ''
      const validCareer = CAREERS.some((c) => c.faculty_id === fid && c.name === user.career)
      setName(user.name)
      setFacultyId(fid)
      setCareer(validCareer && user.career ? user.career : '')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const availableCareers = useMemo(() => {
    if (!facultyId) return []
    return CAREERS.filter((c) => c.faculty_id === facultyId)
  }, [facultyId])

  const faculties = useFaculties()
  const selectableFaculties = useMemo(() => academicFaculties(faculties), [faculties])

  const canSave =
    name.trim().length >= 2 && !!facultyId && (!!career || availableCareers.length === 0)

  const handleSave = async () => {
    if (!canSave) return
    setLoading(true)
    try {
      await updateProfile(facultyId, career, name)
      showToast(t('profile.updated'))
      onOpenChange(false)
    } catch (err) {
      showToast(isUserFacingDbError(err) ? dbErrorMessage(err) : t('common.error'))
    } finally {
      setLoading(false)
    }
  }

  const selectTriggerClass =
    '!h-11 !rounded-[14px] !border-[var(--profile-line)] !bg-[var(--profile-surface)] !text-[14px] !font-medium !text-[var(--profile-ink)] !shadow-none'

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('profile.editProfile')}
      description={t('profile.editProfileDesc')}
      contentClassName="profile-shell !bg-[var(--profile-paper)] sm:max-w-md rounded-3xl border border-[var(--profile-line)] shadow-2xl overflow-x-hidden max-w-full overscroll-x-none touch-pan-y"
    >
      <div className="flex flex-col gap-4 py-1 overflow-x-hidden max-w-full overscroll-x-none touch-pan-y">
        {/* Nombre */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="profile-name" className="profile-label inline-flex items-center gap-1.5">
            <UserRound size={15} className="shrink-0 text-[var(--profile-red)]" aria-hidden="true" />
            {t('profile.name')}
          </label>
          <input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('profile.namePlaceholder')}
            maxLength={60}
            className="profile-input h-11 px-3.5 text-[14px] font-medium"
          />
        </div>

        {/* Facultad */}
        <div className="flex flex-col gap-1.5">
          <span className="profile-label inline-flex items-center gap-1.5">
            <MapPin size={15} className="shrink-0 text-[var(--profile-red)]" aria-hidden="true" />
            {t('auth.faculty', 'Facultad')}
          </span>
          <CustomSelect
            options={selectableFaculties.map((f) => ({
              value: f.id,
              label: i18n.language === 'en' ? f.name_en : f.name,
            }))}
            value={facultyId}
            onChange={(val) => {
              setFacultyId(val)
              setCareer('')
            }}
            placeholder={t('auth.selectFaculty', 'Selecciona tu facultad')}
            className="w-full"
            buttonClassName={selectTriggerClass}
          />
        </div>

        {/* Carrera */}
        <div className="flex flex-col gap-1.5">
          <span className="profile-label inline-flex items-center gap-1.5">
            <GraduationCap
              size={15}
              className="shrink-0 text-[var(--profile-red)]"
              aria-hidden="true"
            />
            {t('auth.career', 'Carrera')}
          </span>
          <CustomSelect
            options={availableCareers.map((c) => ({
              value: c.name,
              label: i18n.language === 'en' ? c.name_en : c.name,
            }))}
            value={career}
            onChange={(val) => setCareer(val)}
            placeholder={
              !facultyId
                ? t('auth.careerRequiresFaculty', 'Primero selecciona una facultad')
                : availableCareers.length === 0
                  ? t('auth.noCareers', 'No hay carreras registradas')
                  : t('auth.selectCareer', 'Selecciona tu carrera')
            }
            className="w-full"
            buttonClassName={selectTriggerClass}
          />
        </div>
      </div>

      <div className="mt-5 flex gap-2 border-t border-[var(--profile-line)] pt-4">
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="profile-btn-ghost ui-press h-10 flex-1 cursor-pointer px-4 text-[13px]"
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave || loading}
          className="profile-btn-primary ui-press h-10 flex-1 cursor-pointer px-4 text-[13px]"
        >
          {loading ? t('common.saving', 'Guardando...') : t('common.save', 'Guardar')}
        </button>
      </div>
    </Dialog>
  )
}
