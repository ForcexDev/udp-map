import { useEffect, useState, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { GraduationCap, MapPin } from 'lucide-react'
import { useAuthStore } from './authStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { Dialog } from '@/shared/ui/Dialog'
import { Button } from '@/shared/ui/Button'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { CAREERS, academicFaculties } from '@/shared/data/campusData'
import { useFaculties } from '@/shared/data/facultyStore'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'

export function ProfileSetupModal() {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const updateProfile = useAuthStore((s) => s.updateProfile)
  const setCampusId = useUIStore((s) => s.setCampusId)
  const preview = useUIStore((s) => s.profileSetupPreview)
  const closePreview = useUIStore((s) => s.closeProfileSetupPreview)
  const openTutorial = useUIStore((s) => s.openTutorial)
  const showToast = useUIStore((s) => s.showToast)

  // Se abre si falta facultad (obligatorio) o si admin lanzó la simulación (cerrable).
  const needsSetup = !!user && user.faculty_id === null
  const isPreview = preview && !needsSetup
  const open = needsSetup || isPreview

  const [facultyId, setFacultyId] = useState<string>('')
  const [career, setCareer] = useState<string>('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) {
      setFacultyId('')
      setCareer('')
    }
  }, [open])

  // Filter careers by selected faculty
  const availableCareers = useMemo(() => {
    if (!facultyId) return []
    return CAREERS.filter((c) => c.faculty_id === facultyId)
  }, [facultyId])

  const faculties = useFaculties()
  const selectableFaculties = useMemo(() => academicFaculties(faculties), [faculties])

  const handleSave = async () => {
    if (!facultyId || (!career && availableCareers.length > 0)) return
    const faculty = faculties.find((f) => f.id === facultyId)

    // En simulación no toca Supabase ni el perfil real; solo replica el vuelo
    // automático a la facultad y ofrece continuar con la bienvenida.
    if (isPreview) {
      closePreview()
      if (faculty) {
        setCampusId(faculty.campus_id)
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('faculty-flyto', { detail: { lat: faculty.lat, lng: faculty.lng } }),
          )
        }, 300)
        const name = i18n.language === 'en' ? faculty.name_en : faculty.name
        showToast(
          t('auth.previewSaved', {
            faculty: name,
            defaultValue: 'Simulación: volando a {{faculty}}.',
          }),
          {
            label: t('about.viewWelcome', 'Ver bienvenida'),
            onClick: openTutorial,
          },
        )
      }
      return
    }

    setLoading(true)
    try {
      await updateProfile(facultyId, career)

      // Update map campus
      if (faculty) {
        setCampusId(faculty.campus_id)
        // Fly map to faculty
        setTimeout(() => {
          window.dispatchEvent(
            new CustomEvent('faculty-flyto', { detail: { lat: faculty.lat, lng: faculty.lng } }),
          )
        }, 300)
      }
    } catch (err) {
      showToast(isUserFacingDbError(err) ? dbErrorMessage(err) : t('common.error'))
    } finally {
      setLoading(false)
    }
  }

  if (!open) return null

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isPreview) closePreview()
      }}
      hideClose={!isPreview} // Obligatorio para cuentas reales sin facultad
      title={t('auth.setupProfile', 'Configura tu Perfil')}
      description={t(
        'auth.setupProfileDesc',
        'Cuéntanos de qué facultad eres para personalizar tu experiencia.',
      )}
      contentClassName="sm:max-w-md"
    >
      <div className="flex flex-col gap-5 py-2">
        {isPreview && (
          <p
            role="status"
            className="rounded-2xl bg-subtle px-3.5 py-2.5 text-xs font-medium leading-snug text-stone-600 dark:text-stone-300"
          >
            {t('auth.previewNotice', 'Modo simulación: no modifica tu perfil ni la base de datos.')}
          </p>
        )}
        {/* Facultad */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <MapPin size={16} className="text-brand" />
            {t('auth.faculty', 'Facultad')}
          </label>
          <CustomSelect
            searchable
            searchPlaceholder={t('sidebar.searchFaculty', 'Buscar facultad...')}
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
          />
        </div>

        {/* Carrera */}
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <GraduationCap size={16} className="text-brand" />
            {t('auth.career', 'Carrera')}
          </label>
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
          />
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-2 pt-3 border-t border-warm">
        <Button
          onClick={handleSave}
          disabled={!facultyId || (!career && availableCareers.length > 0) || loading}
          className="w-full bg-brand hover:bg-[#A82430] dark:hover:bg-[#C22B38] text-white rounded-2xl py-3 text-sm font-semibold shadow-xs transition-opacity"
        >
          {loading
            ? t('common.saving', 'Guardando...')
            : t('auth.saveAndContinue', 'Guardar y continuar')}
        </Button>
      </div>
    </Dialog>
  )
}
