import { localizedName } from '@/shared/utils/localized'
import { useState, useRef, useEffect, useMemo, useId } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import * as RadixDialog from '@radix-ui/react-dialog'
import { Camera, MapPin, Sparkles, X, Trash2, ArrowRight, Loader2, BadgeCheck } from 'lucide-react'
import { useUIStore } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { can } from '@/features/auth/permissions'
import {
  CATEGORIES,
  FACULTIES,
  isPlaceCategory,
  isReportCategory,
  isStudentPlaceCategory,
  MAX_OFFICIAL_EVENT_DAYS,
  MAX_UNOFFICIAL_EVENT_DAYS,
} from '@/shared/data/campusData'
import { facultyIdAt } from '@/shared/data/facultyStore'
import type { Pin, PinType } from '@/shared/types/database'
import { createPin, updatePin, fetchPinSchedule } from './api'
import { EventScheduleEditor } from './EventScheduleEditor'
import { IndoorFields } from './IndoorFields'
import { draftsFromRows, rowsFromItems, validateRows, type ScheduleRow } from './eventScheduleRows'
import { CustomDateTimePicker } from '@/shared/ui/CustomDateTimePicker'
import { Switch } from '@/shared/ui/Switch'
import { validatePhoto, MAX_PHOTOS_PER_PIN } from './photos'
import { nextDailyPinReset } from '@/shared/utils/rateLimit'
import { dbErrorMessage, isUserFacingDbError } from '@/shared/utils/dbError'
import { floorRejectionKey } from '@/shared/utils/floorValidation'
import { normalizeFloorRange } from '@/shared/utils/floorVisibility'
import { Button, IconButton } from '@/shared/ui/Button'
import { PlaceSubmittedNotice } from './PlaceReviewDialogs'

const MAX_DESCRIPTION = 1500

type PinFormType = 'report' | 'place' | 'event'

interface PinFormValues {
  type: PinFormType
  title: string
  // 1500 y no 500: la descripción admite enlaces y una URL de correo o de Drive
  // mide 300 caracteres sola. Tiene que coincidir con el check de la base
  // (pins_description_check), o el formulario deja pasar algo que la base rechaza.
  description: string
  categoryId: string | null
  facultyId: string | null
  // La planta la elige la persona: no se puede deducir del punto, porque desde
  // arriba el piso 1 y el 3 son el mismo sitio.
  floor: number | null
  floorTo: number | null
  roomCode: string
  isOfficial: boolean
  startsAt: string
  endsAt: string
}

interface PinFormErrors {
  title?: 'too_small' | 'too_big'
  description?: true
  startsAt?: 'STARTS_AT_REQUIRED'
  endsAt?:
    | 'ENDS_AT_REQUIRED'
    | 'ENDS_BEFORE_STARTS'
    | 'EVENT_TOO_LONG_UNOFFICIAL'
    | 'EVENT_TOO_LONG_OFFICIAL'
}

const MAX_TITLE = 80
const MAX_ROOM_CODE = 40
const DAY_MS = 24 * 60 * 60 * 1000

const emptyValues = (categoryId: string | null): PinFormValues => ({
  type: 'report',
  title: '',
  description: '',
  categoryId,
  facultyId: null,
  floor: null,
  floorTo: null,
  roomCode: '',
  isOfficial: false,
  startsAt: '',
  endsAt: '',
})

function validatePinForm(values: PinFormValues, effectiveIsOfficial: boolean): PinFormErrors {
  const errors: PinFormErrors = {}
  const title = values.title.trim()
  if (title.length < 3) errors.title = 'too_small'
  else if (title.length > MAX_TITLE) errors.title = 'too_big'
  if (values.description.trim().length > MAX_DESCRIPTION) errors.description = true
  if (values.type === 'event') {
    if (!values.startsAt) errors.startsAt = 'STARTS_AT_REQUIRED'
    if (!values.endsAt) errors.endsAt = 'ENDS_AT_REQUIRED'
    else if (values.startsAt) {
      const diff = new Date(values.endsAt).getTime() - new Date(values.startsAt).getTime()
      if (diff <= 0) {
        errors.endsAt = 'ENDS_BEFORE_STARTS'
      } else if (!effectiveIsOfficial && diff > MAX_UNOFFICIAL_EVENT_DAYS * DAY_MS) {
        errors.endsAt = 'EVENT_TOO_LONG_UNOFFICIAL'
      } else if (effectiveIsOfficial && diff > MAX_OFFICIAL_EVENT_DAYS * DAY_MS) {
        errors.endsAt = 'EVENT_TOO_LONG_OFFICIAL'
      }
    }
  }
  return errors
}

function toLocalDatetimeString(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function CreatePinModal() {
  // Ids estables para asociar etiquetas y campos (lectores de pantalla y clic en la etiqueta).
  const titleId = useId()
  const descId = useId()
  const { t, i18n } = useTranslation()
  const open = useUIStore((s) => s.createModalOpen)
  const draftLocation = useUIStore((s) => s.draftLocation)
  const draftPinType = useUIStore((s) => s.draftPinType)
  const close = useUIStore((s) => s.closeCreateModal)
  const selectPin = useUIStore((s) => s.selectPin)
  const showToast = useUIStore((s) => s.showToast)
  const [submittedPlace, setSubmittedPlace] = useState<{ id: string; title: string } | null>(null)
  const role = useAuthStore((s) => s.role)
  const user = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()

  const [photos, setPhotos] = useState<File[]>([])
  const [deletedPhotoIds, setDeletedPhotoIds] = useState<string[]>([])
  const [facultyDropdownOpen, setFacultyDropdownOpen] = useState(false)
  const [scheduleRows, setScheduleRows] = useState<ScheduleRow[]>([])
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const pinToEdit = useUIStore((s) => s.pinToEdit)
  const pinsData = queryClient.getQueriesData<Pin[]>({ queryKey: ['pins'] })
  const editingPin = pinToEdit
    ? pinsData.flatMap((d) => d[1] ?? []).find((p) => p.id === pinToEdit)
    : null

  // Al editar un evento hay que traer su programa para poder modificarlo.
  const editingSchedule = useQuery({
    queryKey: ['pin-schedule', editingPin?.id],
    queryFn: () => fetchPinSchedule(editingPin!.id),
    enabled: open && Boolean(editingPin) && editingPin?.type === 'event',
  })

  const isModerator = can(role, 'pin.moderate')
  const mapCategories = useMemo(
    () =>
      CATEGORIES.filter((c) => c.kind === 'report').sort((a, b) =>
        localizedName(a, i18n.language).localeCompare(
          localizedName(b, i18n.language),
          i18n.language,
          { sensitivity: 'base' },
        ),
      ),
    [i18n.language],
  )
  // 8 categorías efímeras exactas para Reporte (sin infraestructura fija ni
  // `silencio`). Al editar un reporte antiguo, conserva su categoría original.
  const reportCategories = useMemo(
    () =>
      mapCategories.filter(
        (c) =>
          isReportCategory(c.id) ||
          (editingPin?.type === 'report' && editingPin.category_id === c.id),
      ),
    [mapCategories, editingPin?.type, editingPin?.category_id],
  )
  // 8 categorías exactas para Evento. Conserva `ayudantia` solo si se edita un
  // evento histórico creado antes de moverla a Reporte.
  const eventCategories = useMemo(
    () =>
      CATEGORIES.filter(
        (c) =>
          c.kind === 'event' || (editingPin?.type === 'event' && editingPin.category_id === c.id),
      ).sort((a, b) =>
        localizedName(a, i18n.language).localeCompare(
          localizedName(b, i18n.language),
          i18n.language,
          { sensitivity: 'base' },
        ),
      ),
    [i18n.language, editingPin?.type, editingPin?.category_id],
  )
  // Infraestructura fija para Lugar: estudiantes pueden sugerir 17 categorías
  // (30 días pendientes); staff suma `entrada` y `easter-egg`.
  const placeCategories = useMemo(
    () =>
      mapCategories.filter(
        (c) =>
          (isModerator ? isPlaceCategory(c.id) : isStudentPlaceCategory(c.id)) ||
          (editingPin?.type === 'place' && editingPin.category_id === c.id),
      ),
    [isModerator, mapCategories, editingPin?.type, editingPin?.category_id],
  )
  const canCreatePlace = can(role, 'pin.create.place')
  const isVerifiedLocked = !!editingPin?.is_permanent && !isModerator

  const [values, setValues] = useState<PinFormValues>(() =>
    emptyValues((canCreatePlace ? placeCategories : reportCategories)[0]?.id ?? null),
  )
  // Los errores aparecen tras el primer intento de envío y desde ahí se
  // recalculan con cada cambio, para que se vayan al corregir el campo.
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const effectiveIsOfficial = isModerator && (values.isOfficial || values.categoryId === 'entrada')
  const errors = submitAttempted ? validatePinForm(values, effectiveIsOfficial) : {}
  const setField = <K extends keyof PinFormValues>(key: K, value: PinFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }))

  const { type, title, description } = values

  // Ajusta la categoría por defecto cuando cambia la pestaña (o el rol).
  useEffect(() => {
    if (isVerifiedLocked) return
    const allowed =
      type === 'event' ? eventCategories : type === 'place' ? placeCategories : reportCategories
    setValues((prev) => {
      if (allowed.some((c) => c.id === prev.categoryId)) return prev
      return { ...prev, categoryId: allowed[0]?.id ?? null }
    })
  }, [type, isVerifiedLocked, eventCategories, placeCategories, reportCategories])

  useEffect(() => {
    if (open) {
      setPhotos([])
      setDeletedPhotoIds([])
      setScheduleRows([])
      setScheduleError(null)
      setSubmitAttempted(false)
      if (editingPin) {
        setValues({
          type: editingPin.type as PinFormType,
          title: editingPin.title,
          description: editingPin.description ?? '',
          categoryId: editingPin.category_id,
          facultyId: editingPin.faculty_id,
          isOfficial: editingPin.is_official,
          startsAt: editingPin.starts_at ? toLocalDatetimeString(editingPin.starts_at) : '',
          endsAt: editingPin.ends_at ? toLocalDatetimeString(editingPin.ends_at) : '',
          floor: editingPin.floor,
          floorTo: editingPin.floor_to ?? null,
          roomCode: editingPin.room_code ?? '',
        })
      } else {
        const initialType: PinFormType =
          draftPinType === 'event'
            ? 'event'
            : draftPinType === 'report'
              ? 'report'
              : canCreatePlace
                ? 'place'
                : 'report'
        const initialList =
          initialType === 'event'
            ? eventCategories
            : initialType === 'place'
              ? placeCategories
              : reportCategories
        // Se reinicia todo, también planta y código: antes quedaban pegados los
        // del pin anterior porque el reset solo corría tras un guardado.
        // Para mod/admin, un Lugar nuevo parte como oficial por defecto (firma
        // institucional y permanente al tiro); apagar el switch lo envía como
        // sugerencia pendiente de 30 días, igual que el flujo de estudiante.
        setValues({
          ...emptyValues(initialList[0]?.id ?? null),
          type: initialType,
          isOfficial: isModerator && initialType === 'place',
          facultyId: draftLocation ? facultyIdAt(draftLocation.lat, draftLocation.lng) : null,
        })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, draftLocation, draftPinType, editingPin])

  // El programa llega después que el resto del formulario (va por su propia
  // consulta), así que se vuelca cuando aterriza y no en el reset de arriba.
  useEffect(() => {
    if (open && editingSchedule.data) {
      setScheduleRows(rowsFromItems(editingSchedule.data))
    }
  }, [open, editingSchedule.data])

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    if (!files.length) return

    const existingCount = editingPin
      ? (editingPin.pin_photos ?? []).filter((ph) => !deletedPhotoIds.includes(ph.id)).length
      : 0
    const currentTotal = existingCount + photos.length
    const availableSlots = (MAX_PHOTOS_PER_PIN ?? 5) - currentTotal

    if (availableSlots <= 0) {
      showToast('Límite de fotos alcanzado')
      return
    }

    const validFiles: File[] = []
    for (const file of files.slice(0, availableSlots)) {
      const err = validatePhoto(file)
      if (err) {
        showToast(err)
      } else {
        validFiles.push(file)
      }
    }

    if (validFiles.length > 0) {
      setPhotos((prev) => [...prev, ...validFiles])
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const create = useMutation({
    mutationFn: async (values: PinFormValues) => {
      const startsAtIso =
        values.type === 'event' && values.startsAt ? new Date(values.startsAt).toISOString() : null
      const endsAtIso =
        values.type === 'event' && values.endsAt ? new Date(values.endsAt).toISOString() : null

      const isEntrance = values.categoryId === 'entrada'
      const effectiveIsOfficial = isModerator && (values.isOfficial || isEntrance)
      const officialEntityName = effectiveIsOfficial
        ? role === 'admin'
          ? 'Administración UDP'
          : 'Equipo UDP'
        : null

      // El programa solo existe para eventos. Si el pin deja de serlo, se envía
      // vacío para que no queden bloques huérfanos de un evento que ya no lo es.
      const isEvent = values.type === 'event'
      const scheduleDrafts = isEvent ? draftsFromRows(scheduleRows) : []

      const supportsRange = values.type === 'place' || values.type === 'event'
      const normalizedRange = normalizeFloorRange(
        values.floor ?? null,
        supportsRange ? (values.floorTo ?? null) : null,
      )

      if (editingPin) {
        const prevFloorTo = editingPin.floor_to ?? null
        await updatePin(
          editingPin.id,
          {
            title: values.title,
            description: values.description ? values.description : null,
            categoryId: values.categoryId,
            facultyId: values.facultyId,
            type: values.type as PinType,
            isOfficial: values.isOfficial,
            officialEntityName,
            startsAt: startsAtIso,
            endsAt: endsAtIso,
            floor: normalizedRange.floor,
            ...(normalizedRange.floorTo !== prevFloorTo
              ? { floorTo: normalizedRange.floorTo }
              : {}),
            roomCode: values.roomCode?.trim() || null,
            userId: user?.id,
          },
          {
            newPhotos: photos,
            deletedPhotoIds,
            // Solo se toca el programa si el pin es (o era) un evento: para un
            // reporte no hay nada que reemplazar y sobra la consulta.
            ...(isEvent || editingPin.type === 'event' ? { schedule: scheduleDrafts } : {}),
          },
        )
        return
      }

      if (!user || !draftLocation) throw new Error('missing user or location')
      return createPin(
        {
          type: values.type as PinType,
          title: values.title,
          description: values.description ? values.description : null,
          categoryId: values.categoryId,
          facultyId: values.facultyId,
          lat: draftLocation.lat,
          lng: draftLocation.lng,
          userId: user.id,
          userName: user.name,
          isOfficial: effectiveIsOfficial,
          officialEntityName,
          startsAt: startsAtIso,
          endsAt: endsAtIso,
          floor: normalizedRange.floor,
          floorTo: normalizedRange.floorTo,
          roomCode: values.roomCode?.trim() || null,
        },
        photos,
        scheduleDrafts,
      )
    },
    onSuccess: (result) => {
      // El pin se creó pero sus fotos no subieron. Se cierra igual: reabrir el
      // formulario invitaría a reintentar y eso crearía un pin duplicado. Las
      // fotos se añaden después editando el pin.
      const createdPendingPlace =
        !editingPin && result && result.type === 'place' && !result.is_permanent
      if (result?.photosFailed) {
        showToast(t('pin.createdWithoutPhotos', 'Pin creado, pero las fotos no se pudieron subir'))
      } else if (result?.scheduleFailed) {
        showToast(
          t('pin.createdWithoutSchedule', 'Evento creado, pero su programa no se pudo guardar'),
        )
      } else if (!createdPendingPlace) {
        showToast(editingPin ? t('pin.updated', 'Pin actualizado') : t('pin.created'))
      }
      void queryClient.invalidateQueries({ queryKey: ['pin-schedule'] })
      void queryClient.invalidateQueries({ queryKey: ['schedule-counts'] })
      if (createdPendingPlace) {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })
        setSubmittedPlace({ id: result.id, title: result.title })
      } else if (!editingPin && result && result.type === 'event' && !result.is_official) {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      }
      setValues(emptyValues((canCreatePlace ? placeCategories : reportCategories)[0]?.id ?? null))
      setSubmitAttempted(false)
      setPhotos([])
      setScheduleRows([])
      setScheduleError(null)
      close()
    },
    onError: (error) => {
      const message = dbErrorMessage(error)
      if (message.includes('DAILY_PIN_LIMIT_REACHED')) {
        const locale = i18n.language === 'en' ? 'en-US' : 'es-CL'
        const resetAt = new Intl.DateTimeFormat(locale, {
          hour: '2-digit',
          minute: '2-digit',
          timeZoneName: 'short',
        }).format(nextDailyPinReset())
        showToast(
          t('pin.dailyLimitReached', {
            name: user?.name || t('profile.user', 'usuario'),
            resetAt,
          }),
        )
        return
      }
      if (message.includes('PIN_LOCATION_OCCUPIED')) {
        showToast(t('pin.locationOccupied'))
        return
      }
      if (message.includes('EVENT_TOO_LONG_UNOFFICIAL')) {
        showToast(
          t('pin.eventTooLongUnofficial', {
            days: MAX_UNOFFICIAL_EVENT_DAYS,
            defaultValue: 'Los eventos de la comunidad pueden durar como máximo {{days}} días.',
          }),
        )
        return
      }
      if (message.includes('EVENT_TOO_LONG_OFFICIAL')) {
        showToast(
          t('pin.eventTooLongOfficial', {
            days: MAX_OFFICIAL_EVENT_DAYS,
            defaultValue: 'Los eventos oficiales pueden durar como máximo {{days}} días.',
          }),
        )
        return
      }
      const floorKey = floorRejectionKey(message)
      if (floorKey) {
        showToast(t(floorKey))
        return
      }
      // Las funciones de la base explican por qué rechazan algo.
      showToast(isUserFacingDbError(error) ? message : t('common.error'))
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['pins'] }),
  })

  /**
   * El programa se valida aparte de los campos porque depende de las fechas
   * del evento y de un estado propio. Corta el envío antes de tocar la base.
   */
  const submit = (e?: React.SyntheticEvent) => {
    e?.preventDefault()
    setSubmitAttempted(true)
    if (Object.keys(validatePinForm(values, effectiveIsOfficial)).length > 0) return
    if (values.type === 'event') {
      const startIso = values.startsAt ? new Date(values.startsAt).toISOString() : null
      const endIso = values.endsAt ? new Date(values.endsAt).toISOString() : null
      const problem = validateRows(scheduleRows, startIso, endIso)
      if (problem) {
        setScheduleError(problem)
        return
      }
    }
    setScheduleError(null)
    create.mutate({
      ...values,
      title: values.title.trim(),
      description: values.description.trim(),
      roomCode: values.roomCode.slice(0, MAX_ROOM_CODE),
    })
  }

  // El punto sobre el que se resuelven edificio, área y planta: el que se está
  // eligiendo al crear, o el que el pin ya tiene al editar.
  const indoorPoint = editingPin ? { lat: editingPin.lat, lng: editingPin.lng } : draftLocation

  const availableTypes: PinFormType[] = []
  if (canCreatePlace) availableTypes.push('place')
  availableTypes.push('event', 'report')
  const detectedFac = FACULTIES.find((f) => f.id === values.facultyId)
  const facultyName = detectedFac
    ? i18n.language === 'en'
      ? detectedFac.name_en
      : detectedFac.name
    : t('pin.facultyNone')

  return (
    <>
    <RadixDialog.Root open={open} onOpenChange={(o) => !o && close()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[3000] bg-black/40 backdrop-blur-md animate-fade-in" />
        <RadixDialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 z-[3001] w-full sm:w-[520px] h-[100dvh] sm:h-[85dvh] sm:max-h-[85dvh] bg-sheet sm:rounded-[28px] border border-warm flex flex-col shadow-2xl animate-slide-in-bottom sm:animate-scale-in overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 sm:px-7 pt-4 sm:pt-6 pb-4 border-b border-warm flex items-center justify-between shrink-0">
            <div className="flex flex-col min-w-0 pr-2">
              <RadixDialog.Title className="text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100 tracking-tight leading-tight">
                {editingPin ? t('pin.editTitle', 'Editar Pin') : t('pin.createTitle')}
              </RadixDialog.Title>
              <p className="text-xs font-semibold text-brand truncate mt-0.5 flex items-center gap-1">
                <MapPin size={13} className="shrink-0" />
                <span>{facultyName}</span>
              </p>
            </div>

            <RadixDialog.Close asChild>
              <IconButton variant="subtle" size="md" aria-label={t('common.close', 'Cerrar')}>
                <X size={18} />
              </IconButton>
            </RadixDialog.Close>
          </div>

          {/* Body */}
          <form
            onSubmit={submit}
            className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-5 sm:space-y-6 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-stone-300 dark:[&::-webkit-scrollbar-thumb]:bg-stone-700 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-stone-400"
          >
            {/* Type selector (Lugar → Evento → Reporte) */}
            {availableTypes.length > 1 && (!editingPin || can(role, 'pin.moderate')) && (
              <div className="space-y-2">
                <div className="p-1 bg-subtle rounded-2xl flex gap-1" role="radiogroup">
                  {availableTypes.map((v) => (
                    <label
                      key={v}
                      className={`flex-1 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer text-center ${
                        type === v
                          ? 'bg-stone-900 text-[#FAF8F5] shadow-xs dark:bg-stone-100 dark:text-stone-950'
                          : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
                      }`}
                    >
                      <input
                        type="radio"
                        name="type"
                        value={v}
                        checked={type === v}
                        onChange={() => setField('type', v)}
                        className="sr-only"
                      />
                      {v === 'report'
                        ? t('pin.typeReport')
                        : v === 'place'
                          ? t('pin.typePlace')
                          : t('pin.typeEvent')}
                    </label>
                  ))}
                </div>
                {type === 'place' && !editingPin && (
                  <p className="ml-0.5 text-xs leading-snug text-stone-500 dark:text-stone-400">
                    {isModerator && (values.isOfficial || values.categoryId === 'entrada')
                      ? t(
                          'pin.placePermanentHint',
                          'Se publicará como lugar oficial permanente en el mapa.',
                        )
                      : t(
                          'pin.placePendingHint',
                          'Se publicará como sugerencia visible por 30 días. Al verificarse pasará a ser permanente con tu nombre.',
                        )}
                  </p>
                )}
              </div>
            )}

            {/* Title */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Sparkles size={15} className="text-brand" strokeWidth={2.2} />
                <label
                  htmlFor={titleId}
                  className="text-xs font-semibold text-stone-500 dark:text-stone-400"
                >
                  {t('pin.title')}
                </label>
              </div>
              <div className="space-y-1.5">
                <input
                  id={titleId}
                  value={title}
                  onChange={(e) => setField('title', e.target.value)}
                  placeholder={
                    type === 'event'
                      ? t('pin.titlePlaceholderEvent', 'Ej: Feria de Ciencias, Charla FIC...')
                      : type === 'place'
                        ? t('pin.titlePlaceholderPlace', 'Ej: Sala de Estudio A-102, Microondas...')
                        : t('pin.titlePlaceholderReport', 'Ej: Baño averiado, fuga de agua...')
                  }
                  className="w-full text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 bg-transparent border-none outline-none focus:ring-0 p-0 tracking-tight truncate"
                  autoComplete="off"
                />
                <div className="h-1 w-full bg-warm rounded-full overflow-hidden">
                  <div
                    className={`h-full bg-brand transition-all duration-700 ease-out ${title.length > 0 ? 'w-full' : 'w-0'}`}
                  />
                </div>
                {errors.title && (
                  <p className="text-xs font-semibold text-brand">
                    {errors.title === 'too_small'
                      ? t('common.minChars', { n: 3 })
                      : t('common.maxChars', { n: MAX_TITLE })}
                  </p>
                )}
              </div>
            </div>

            {/* Description */}
            <div className="space-y-2">
              <label
                htmlFor={descId}
                className="text-xs font-semibold text-stone-500 dark:text-stone-400"
              >
                {t('pin.description')}
              </label>
              <textarea
                id={descId}
                rows={3}
                value={description}
                onChange={(e) => setField('description', e.target.value)}
                placeholder={t('pin.descriptionPlaceholder', '¿Qué está pasando? (opcional)')}
                className="w-full min-h-[84px] bg-card border border-[#E6E0D5] dark:border-white/[0.07] rounded-2xl px-4 py-3 text-sm font-medium leading-relaxed text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:border-brand transition-all resize-y shadow-xs"
              />
              {errors.description ? (
                <p className="text-xs font-semibold text-brand">
                  {t('common.maxChars', { n: MAX_DESCRIPTION })}
                </p>
              ) : description.length > MAX_DESCRIPTION * 0.8 ? (
                <p className="text-xs font-medium text-stone-500 dark:text-stone-500">
                  {description.length} / {MAX_DESCRIPTION}
                </p>
              ) : null}
            </div>

            {/* Photos */}
            {(() => {
              const existingPhotos = (editingPin?.pin_photos ?? []).filter(
                (p) => !deletedPhotoIds.includes(p.id),
              )
              const totalCount = existingPhotos.length + photos.length

              return (
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    {t('pin.photos')}
                  </label>
                  <div className="flex flex-col gap-3">
                    {totalCount > 0 && (
                      <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-3 -mx-5 px-5 sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden sm:[&::-webkit-scrollbar]:block sm:[&::-webkit-scrollbar]:h-1.5 sm:[&::-webkit-scrollbar-thumb]:bg-stone-300 dark:sm:[&::-webkit-scrollbar-thumb]:bg-stone-700 sm:[&::-webkit-scrollbar-thumb]:rounded-full">
                        {/* Fotos guardadas en base de datos */}
                        {existingPhotos.map((ph) => (
                          <div
                            key={ph.id}
                            className={`relative shrink-0 snap-center rounded-2xl overflow-hidden shadow-xs border border-[#E6E0D5] dark:border-white/[0.07] transition-all ${
                              totalCount === 1
                                ? 'w-full aspect-[4/3] sm:aspect-video'
                                : 'w-[75%] sm:w-[60%] aspect-square sm:aspect-[4/3]'
                            }`}
                          >
                            <img
                              src={ph.url}
                              alt="Preview"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setDeletedPhotoIds((prev) => [...prev, ph.id])}
                              className="absolute top-2.5 right-2.5 w-8 h-8 bg-black/50 backdrop-blur-md rounded-xl flex items-center justify-center hover:bg-red-500 hover:scale-105 transition-all shadow-md cursor-pointer"
                              title={t('pin.removePhoto', 'Eliminar foto')}
                              aria-label={t('pin.removePhoto', 'Eliminar foto')}
                            >
                              <Trash2 size={14} className="text-white" />
                            </button>
                          </div>
                        ))}

                        {/* Fotos nuevas elegidas */}
                        {photos.map((file, i) => (
                          <div
                            key={`new-${i}`}
                            className={`relative shrink-0 snap-center rounded-2xl overflow-hidden shadow-xs border border-[#E6E0D5] dark:border-white/[0.07] transition-all ${
                              totalCount === 1
                                ? 'w-full aspect-[4/3] sm:aspect-video'
                                : 'w-[75%] sm:w-[60%] aspect-square sm:aspect-[4/3]'
                            }`}
                          >
                            <img
                              src={URL.createObjectURL(file)}
                              alt="Preview"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setPhotos((prev) => prev.filter((_, idx) => idx !== i))
                              }
                              className="absolute top-2.5 right-2.5 w-8 h-8 bg-black/50 backdrop-blur-md rounded-xl flex items-center justify-center hover:bg-red-500 hover:scale-105 transition-all shadow-md cursor-pointer"
                              title={t('pin.removePhoto', 'Eliminar foto')}
                              aria-label={t('pin.removePhoto', 'Eliminar foto')}
                            >
                              <Trash2 size={14} className="text-white" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {totalCount < (MAX_PHOTOS_PER_PIN ?? 5) && (
                      <>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="w-full h-14 bg-card border border-dashed border-[#E6E0D5] dark:border-white/[0.12] hover:border-[#C22B38] rounded-2xl flex items-center justify-center gap-2 text-stone-600 dark:text-stone-400 hover:text-[#C22B38] transition-all cursor-pointer shadow-xs active:scale-[0.99]"
                        >
                          <Camera size={18} strokeWidth={2} />
                          <span className="text-xs font-semibold">{t('pin.addPhotos')}</span>
                        </button>
                        <input
                          type="file"
                          ref={fileInputRef}
                          onChange={handleFileSelect}
                          accept="image/*"
                          multiple
                          className="hidden"
                        />
                      </>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* Faculty */}
            <div className="space-y-2 relative">
              <label className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                {t('pin.faculty')}
              </label>
              <button
                type="button"
                disabled={isVerifiedLocked}
                onClick={() => setFacultyDropdownOpen(!facultyDropdownOpen)}
                aria-expanded={facultyDropdownOpen}
                className={`w-full border border-[#E6E0D5] dark:border-white/[0.07] rounded-2xl px-5 py-3.5 text-sm font-semibold text-stone-800 dark:text-stone-200 transition-all shadow-xs flex items-center justify-between cursor-pointer ${
                  isVerifiedLocked
                    ? 'bg-stone-100 dark:bg-stone-800/80 cursor-not-allowed opacity-70'
                    : 'bg-card'
                }`}
              >
                <span className="truncate">
                  {values.facultyId
                    ? localizedName(
                        FACULTIES.find((f) => f.id === values.facultyId),
                        i18n.language,
                      ) || t('pin.facultyNone')
                    : t('pin.facultyNone')}
                </span>
                <svg
                  aria-hidden="true"
                  className={`w-5 h-5 ml-2 transition-transform text-stone-400 ${facultyDropdownOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {facultyDropdownOpen && (
                <div className="absolute top-[72px] left-0 right-0 z-[4000] rounded-2xl bg-card border border-[#E6E0D5] dark:border-white/[0.10] shadow-xl overflow-hidden animate-scale-in">
                  <div className="max-h-56 overflow-y-auto p-1.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-stone-300 dark:[&::-webkit-scrollbar-thumb]:bg-stone-600 [&::-webkit-scrollbar-thumb]:rounded-full">
                    <button
                      type="button"
                      onClick={() => {
                        setField('facultyId', null)
                        setFacultyDropdownOpen(false)
                      }}
                      className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        !values.facultyId
                          ? 'border border-[#F2D0CE] bg-[#FBECEB] text-[#B02330] dark:border-[#D93846]/30 dark:bg-[#D93846]/15 dark:text-rose-300'
                          : 'text-stone-700 dark:text-stone-300 hover:bg-[#F4F0E8] dark:hover:bg-white/[0.08]'
                      }`}
                    >
                      {t('pin.facultyNone')}
                    </button>
                    {FACULTIES.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setField('facultyId', f.id)
                          setFacultyDropdownOpen(false)
                        }}
                        className={`w-full text-left px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          values.facultyId === f.id
                            ? 'border border-[#F2D0CE] bg-[#FBECEB] text-[#B02330] dark:border-[#D93846]/30 dark:bg-[#D93846]/15 dark:text-rose-300'
                            : 'text-stone-700 dark:text-stone-300 hover:bg-[#F4F0E8] dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        {localizedName(f, i18n.language)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {isVerifiedLocked && (
              <p className="text-xs text-stone-600 dark:text-stone-300">
                {t(
                  'report.editNotice',
                  'Los cambios se publican al guardar. El equipo recibirá un aviso si cambias el nombre, la descripción, el código o el piso.',
                )}
              </p>
            )}

            {/* Categories */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                {t('pin.category')}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {(() => {
                  const activeCategories =
                    type === 'event'
                      ? eventCategories
                      : type === 'place'
                        ? placeCategories
                        : reportCategories
                  return (
                    <>
                      {activeCategories.map((c) => {
                        const isSelected = values.categoryId === c.id
                        return (
                          <button
                            key={c.id}
                            type="button"
                            disabled={isVerifiedLocked && !isSelected}
                            onClick={() => setField('categoryId', c.id)}
                            className={`flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all cursor-pointer ${
                              isSelected
                                ? 'shadow-xs border-current bg-card'
                                : 'bg-card border-[#E6E0D5] dark:border-white/[0.07] hover:border-stone-400'
                            } ${isVerifiedLocked && !isSelected ? 'opacity-30 cursor-not-allowed grayscale' : ''}`}
                            style={
                              isSelected
                                ? {
                                    borderColor: c.color,
                                    backgroundColor: `color-mix(in srgb, ${c.color} 8%, transparent)`,
                                  }
                                : {}
                            }
                          >
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                                isSelected
                                  ? 'text-white shadow-xs'
                                  : 'bg-subtle text-stone-500 dark:text-stone-400'
                              }`}
                              style={isSelected ? { backgroundColor: c.color } : {}}
                            >
                              {c.svgPath ? (
                                <svg
                                  viewBox="0 0 24 24"
                                  width="18"
                                  height="18"
                                  fill="currentColor"
                                  aria-hidden
                                >
                                  <path d={c.svgPath} />
                                </svg>
                              ) : (
                                <div
                                  className="w-2.5 h-2.5 rounded-full"
                                  style={{ backgroundColor: c.color }}
                                />
                              )}
                            </div>
                            <span
                              className={`text-xs font-semibold text-center leading-tight ${
                                !isSelected && 'text-stone-700 dark:text-stone-300'
                              }`}
                              style={isSelected ? { color: c.color } : {}}
                            >
                              {localizedName(c, i18n.language)}
                            </span>
                          </button>
                        )
                      })}
                    </>
                  )
                })()}
              </div>
            </div>

            {/* Event Dates */}
            {type === 'event' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    Fecha de Inicio
                  </label>
                  <CustomDateTimePicker
                    value={values.startsAt}
                    onChange={(v) => setField('startsAt', v)}
                    placeholder="Seleccionar inicio..."
                    error={!!errors.startsAt}
                    align="left"
                  />
                  {errors.startsAt && (
                    <p className="text-xs font-semibold text-brand mt-1">
                      {t('pin.startsAtRequired', 'Elige la fecha y hora de inicio.')}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                    Fecha de Término
                  </label>
                  <CustomDateTimePicker
                    value={values.endsAt}
                    onChange={(v) => setField('endsAt', v)}
                    placeholder="Seleccionar término..."
                    error={!!errors.endsAt}
                    align="right"
                  />
                  {errors.endsAt && (
                    <p className="text-xs font-semibold text-brand mt-1">
                      {errors.endsAt === 'ENDS_AT_REQUIRED'
                        ? t('pin.endsAtRequired', 'Elige la fecha y hora de término.')
                        : errors.endsAt === 'ENDS_BEFORE_STARTS'
                          ? t(
                              'pin.endsBeforeStarts',
                              'La fecha de término debe ser posterior al inicio.',
                            )
                          : errors.endsAt === 'EVENT_TOO_LONG_UNOFFICIAL'
                            ? t('pin.eventTooLongUnofficial', {
                                days: MAX_UNOFFICIAL_EVENT_DAYS,
                                defaultValue:
                                  'Los eventos de la comunidad pueden durar como máximo {{days}} días.',
                              })
                            : t('pin.eventTooLongOfficial', {
                                days: MAX_OFFICIAL_EVENT_DAYS,
                                defaultValue:
                                  'Los eventos oficiales pueden durar como máximo {{days}} días.',
                              })}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Programa del evento */}
            {type === 'event' && (
              <EventScheduleEditor
                rows={scheduleRows}
                onChange={(rows) => {
                  setScheduleRows(rows)
                  if (scheduleError) setScheduleError(null)
                }}
                eventStartsAt={values.startsAt}
                eventEndsAt={values.endsAt}
                error={scheduleError}
              />
            )}

            {/* Planta (y rango multipiso) + código de sala */}
            {indoorPoint && (
              <IndoorFields
                lat={indoorPoint.lat}
                lng={indoorPoint.lng}
                floor={values.floor}
                floorTo={values.floorTo}
                roomCode={values.roomCode}
                isRoom={values.categoryId === 'sala'}
                allowMultiFloor={values.type === 'place' || values.type === 'event'}
                autoSelectFloor={!editingPin}
                onFloorChange={(value) => {
                  setField('floor', value)
                  if (value === null || value === values.floorTo) setField('floorTo', null)
                }}
                onFloorToChange={(value) => setField('floorTo', value)}
                onRoomCodeChange={(value) => setField('roomCode', value)}
              />
            )}

            {/* Coordinates */}
            {!editingPin && draftLocation && (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                  {t('pin.coordinates', 'Coordenadas')}
                </label>
                <div className="w-full bg-card border border-[#E6E0D5] dark:border-white/[0.07] rounded-2xl px-5 py-3 flex items-center gap-2.5 shadow-xs">
                  <MapPin size={16} aria-hidden="true" className="text-stone-400 shrink-0" />
                  <span className="text-xs font-semibold tabular-nums text-stone-600 dark:text-stone-400">
                    {draftLocation.lat.toFixed(6)}, {draftLocation.lng.toFixed(6)}
                  </span>
                </div>
              </div>
            )}

            {/* Admin Toggle: isOfficial */}
            {can(role, 'pin.moderate') && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-4 bg-sky-500/10 dark:bg-sky-500/15 border border-sky-500/20 dark:border-sky-500/30 rounded-2xl p-4 shadow-xs transition-all">
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <BadgeCheck
                        size={18}
                        className="text-sky-600 dark:text-sky-400 shrink-0"
                        strokeWidth={2.2}
                      />
                      <label
                        htmlFor="pin-official"
                        className="text-xs font-semibold text-sky-700 dark:text-sky-300 cursor-pointer"
                      >
                        {t('pin.officialToggle', 'Publicar como Oficial')}
                      </label>
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-400 font-normal leading-snug pl-6">
                      {values.categoryId === 'entrada' ? (
                        t(
                          'pin.entranceAlwaysOfficial',
                          'Las entradas siempre se publican como lugar oficial permanente.',
                        )
                      ) : values.isOfficial ? (
                        <>
                          {t('pin.officialShownAs', 'El autor se mostrará como')}{' '}
                          <span className="font-semibold text-brand">
                            {role === 'admin' ? 'Administración UDP' : 'Equipo UDP'}
                          </span>
                          .
                        </>
                      ) : type === 'place' && !editingPin ? (
                        t(
                          'pin.officialOffPendingHint',
                          'Desactivado: saldrá con tu nombre como sugerencia por 30 días hasta que se verifique.',
                        )
                      ) : (
                        t('pin.officialOffPersonalHint', 'Desactivado: se publicará con tu nombre.')
                      )}
                    </p>
                  </div>
                  <Switch
                    id="pin-official"
                    checked={values.categoryId === 'entrada' ? true : values.isOfficial}
                    disabled={values.categoryId === 'entrada'}
                    onChange={(v) => setField('isOfficial', v)}
                    tone="sky"
                  />
                </div>
              </div>
            )}

            {/* Submit Button (Desktop inside scroll area) */}
            <div className="hidden sm:block pt-2 pb-2">
              <Button
                type="submit"
                size="lg"
                disabled={!title.trim() || create.isPending || (!editingPin && !draftLocation)}
                className="w-full shadow-xs disabled:grayscale"
              >
                {create.isPending ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : editingPin ? (
                  t('pin.update', 'Guardar')
                ) : (
                  t('pin.submit')
                )}
                {!create.isPending && <ArrowRight size={16} strokeWidth={2.5} />}
              </Button>
            </div>
          </form>

          {/* Submit Button Sticky Bottom (Mobile only) */}
          <div className="sm:hidden px-5 pt-3 pb-[max(1.2rem,env(safe-area-inset-bottom))] bg-sheet border-t border-warm shrink-0">
            <Button
              size="lg"
              onClick={submit}
              disabled={!title.trim() || create.isPending || (!editingPin && !draftLocation)}
              className="w-full shadow-xs disabled:grayscale"
            >
              {create.isPending ? (
                <Loader2 size={16} className="animate-spin" />
              ) : editingPin ? (
                t('pin.update', 'Guardar')
              ) : (
                t('pin.submit')
              )}
              {!create.isPending && <ArrowRight size={16} strokeWidth={2.5} />}
            </Button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
    <PlaceSubmittedNotice
      title={submittedPlace?.title ?? null}
      onClose={() => setSubmittedPlace(null)}
      onViewPin={() => {
        if (submittedPlace) selectPin(submittedPlace.id)
        setSubmittedPlace(null)
      }}
    />
    </>
  )
}
