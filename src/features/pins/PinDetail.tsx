import { localizedName } from '@/shared/utils/localized'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Navigation,
  CornerUpRight,
  MapPin,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
  Pencil,
  Move,
  Share2,
  Calendar,
  BadgeCheck,
  BadgeX,
  Clock,
  Flag,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import type { Pin } from '@/shared/types/database'
import { supabase } from '@/shared/lib/supabase'
import { useUIStore } from '@/shared/stores/uiStore'
import { useNavigationStore } from '@/shared/stores/navigationStore'
import { endpointFromPin } from '@/shared/utils/routing/endpoints'
import { useAuthStore } from '@/features/auth/authStore'
import { useGuard } from '@/features/auth/useGuard'
import { can } from '@/features/auth/permissions'
import { categoryById, FACULTIES, isEphemeralReportCategory } from '@/shared/data/campusData'
import { buildPinShareText, dedupeIndoorParts } from '@/shared/utils/pinShare'
import { floorName } from '@/features/mapping/areaStyles'
import { locationBreadcrumb, useMapping } from '@/features/mapping/useMapping'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { LinkedText } from '@/shared/ui/LinkedText'
import { PinBadges } from './PinBadges'
import { EventSchedule } from './EventSchedule'
import { CommentSection } from './CommentSection'
import { isEventLive } from '@/shared/utils/eventState'
import { useNowTick } from '@/shared/lib/useNowTick'
import { usePinActions } from './usePinActions'
import { DraggableBottomSheet } from '@/shared/ui/DraggableBottomSheet'
import { PhotoCarousel } from '@/shared/ui/PhotoCarousel'
import { ReportContentDialog, type ReportTarget } from '@/features/moderation/ReportContentDialog'
import { RoomMicroaddress } from '@/features/wayfinding/RoomMicroaddress'
import { IconButton } from '@/shared/ui/Button'
import { ReasonReviewDialog, VerifyPlaceDialog } from './PlaceReviewDialogs'

interface PinDetailProps {
  pin: Pin
  isFavorite: boolean
  /** `false` mientras la ficha anima su salida tras deseleccionar el pin. */
  isOpen?: boolean
}

// Grupo unido para útil / no útil (un solo control dividido, no dos píldoras
// sueltas) y un botón circular solo-ícono para favorito.
const VOTE_SEGMENT =
  'flex flex-1 items-center justify-center gap-1.5 py-2 text-xs font-bold transition-colors cursor-pointer'
const VOTE_INACTIVE =
  'text-stone-600 hover:bg-[#F4F0E8] dark:text-stone-300 dark:hover:bg-white/[0.05]'
const LIKE_ACTIVE = 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
const DISLIKE_ACTIVE = 'bg-[#FBECEB] text-[#B02330] dark:bg-[#D93846]/20 dark:text-rose-300'
const FAVORITE_CIRCLE_ACTIVE =
  'border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-400'
const FAVORITE_CIRCLE_INACTIVE =
  'border-[#E6E0D5] bg-card text-stone-600 hover:bg-[#F4F0E8] dark:border-white/[0.07] dark:text-stone-300 dark:hover:bg-white/[0.05]'

const ACTION_CHIP =
  'flex whitespace-nowrap shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#E6E0D5] dark:border-white/[0.07] bg-card px-3 py-1.5 text-xs font-semibold text-stone-700 dark:text-stone-200 transition-colors hover:bg-[#F4F0E8] dark:hover:bg-[#252A37]'

function formatEventDate(startsAt: string, endsAt: string) {
  const d1 = new Date(startsAt)
  const d2 = new Date(endsAt)
  const isSameDay = d1.toDateString() === d2.toDateString()

  const dateOpts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
  const timeOpts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false }

  if (isSameDay) {
    return `${d1.toLocaleDateString('es-CL', dateOpts)}, ${d1.toLocaleTimeString('es-CL', timeOpts)} - ${d2.toLocaleTimeString('es-CL', timeOpts)}`
  } else {
    return `${d1.toLocaleDateString('es-CL', dateOpts)} ${d1.toLocaleTimeString('es-CL', timeOpts)} - ${d2.toLocaleDateString('es-CL', dateOpts)} ${d2.toLocaleTimeString('es-CL', timeOpts)}`
  }
}

export function PinDetail({ pin, isFavorite, isOpen = true }: PinDetailProps) {
  const { t, i18n } = useTranslation()
  const guard = useGuard()
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const selectPin = useUIStore((s) => s.selectPin)
  const startMovingPin = useUIStore((s) => s.startMovingPin)
  const openCreateModal = useUIStore((s) => s.openCreateModal)
  const {
    vote,
    remove,
    removeWithReason,
    promote,
    unverify,
    verifyEvent,
    unverifyEvent,
    rejectSuggestion,
    extendTTL,
    favorite,
  } = usePinActions()

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showModDeleteDialog, setShowModDeleteDialog] = useState(false)
  const [showVerifyDialog, setShowVerifyDialog] = useState(false)
  const [showUnverifyDialog, setShowUnverifyDialog] = useState(false)
  const [showRejectDialog, setShowRejectDialog] = useState(false)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)

  const faculty = FACULTIES.find((f) => f.id === pin.faculty_id)
  const { mapping } = useMapping()
  const rawIndoorParts = locationBreadcrumb(mapping, pin, floorName)
  // Evita repetir el nombre cuando el edificio base coincide o está contenido
  // en la facultad (p. ej. "Facultad de Comunicación y Letras · Comunicación y Letras").
  const facultyDisplayName = faculty ? localizedName(faculty, i18n.language) : ''
  const indoorParts = dedupeIndoorParts(facultyDisplayName, rawIndoorParts)
  const isOwner = user !== null && pin.creator_id === user.id
  const requestRemoval =
    isOwner && pin.is_permanent && pin.type === 'place' && !can(role, 'pin.moderate')
  const canDelete = (isOwner && !pin.is_permanent) || can(role, 'pin.moderate')
  const canEdit = isOwner || can(role, 'pin.moderate')
  // Verificar o extender no lo decide la categoría, sino el pin concreto: la
  // misma categoría puede describir algo fijo del campus ("el casino está acá")
  // o algo que está pasando ahora ("hay fila en el casino"). Eso solo lo sabe
  // quien lee el pin, así que al moderador se le ofrecen las dos opciones y
  // decide él.
  const now = useNowTick()
  const canPromote =
    can(role, 'pin.makePermanent') &&
    !pin.is_permanent &&
    pin.type !== 'event' &&
    pin.category_id !== 'entrada' &&
    !!pin.expires_at &&
    Date.parse(pin.expires_at) > now
  const canExtend = can(role, 'pin.extendTime') && !pin.is_permanent && pin.type !== 'event'
  // Solo se deshace lo que salió de una verificación: un lugar creado
  // directamente por un moderador nunca fue un reporte.
  const canUnverify =
    can(role, 'pin.makePermanent') &&
    pin.is_permanent &&
    pin.category_id !== 'entrada' &&
    !!pin.verifier_entity_name
  const canVerifyEvent =
    can(role, 'pin.makePermanent') &&
    pin.type === 'event' &&
    !pin.is_official &&
    !pin.verifier_entity_name &&
    (!pin.ends_at || Date.parse(pin.ends_at) > now)
  const canUnverifyEvent =
    can(role, 'pin.makePermanent') &&
    pin.type === 'event' &&
    !pin.is_official &&
    !!pin.verifier_entity_name
  const canMove = can(role, 'pin.update.location')
  const photos = pin.pin_photos ?? []

  const isLive = pin.type === 'event' && isEventLive(pin.starts_at, pin.ends_at, now)

  const { data: userVote = 0 } = useQuery({
    queryKey: ['pin_vote', pin.id, user?.id],
    queryFn: async () => {
      if (!supabase || !user) return 0
      const { data } = await supabase
        .from('pin_votes')
        .select('value')
        .eq('pin_id', pin.id)
        .eq('user_id', user.id)
        .maybeSingle()
      return data?.value ?? 0
    },
    enabled: !!user && !!supabase,
  })

  const onVote = (value: 1 | -1) => {
    if (!guard('pin.vote')) return
    if (vote.isPending) return
    vote.mutate({ pinId: pin.id, value })
  }

  const onFavorite = () => {
    if (!guard('pin.favorite')) return
    favorite.mutate({ pinId: pin.id, next: !isFavorite })
  }

  const onDelete = () => {
    // Al borrar el pin de otra persona como moderador/admin pedimos motivo
    // opcional para que el autor reciba un aviso amable con el perrito apenado.
    if (!isOwner && can(role, 'pin.moderate') && pin.creator_id) {
      setShowModDeleteDialog(true)
    } else {
      setShowDeleteConfirm(true)
    }
  }

  const endpointSubtitle = [facultyDisplayName, ...indoorParts].filter(Boolean).join(' · ')

  const onDirectionsClick = () => {
    const dest = endpointFromPin(pin, endpointSubtitle)
    selectPin(null)
    useNavigationStore.getState().openDirectionsTo(dest, { returnToPinId: pin.id })
  }

  const onStartFromHereClick = () => {
    const origin = endpointFromPin(pin, endpointSubtitle)
    selectPin(null)
    useNavigationStore.getState().openDirectionsFrom(origin)
  }

  const handleShare = async () => {
    const url = `${window.location.origin}/mapa?pin=${pin.id}`
    const category = categoryById(pin.category_id)
    const typeLabel =
      pin.type === 'event'
        ? t('pin.typeEvent', 'Evento')
        : pin.type === 'place'
          ? t('pin.typePlace', 'Lugar')
          : t('pin.typeReport', 'Reporte')
    const shareMessage = buildPinShareText({
      type: pin.type,
      title: pin.title,
      description: pin.description,
      typeLabel,
      categoryName: category ? localizedName(category, i18n.language) : null,
      eventDate:
        pin.type === 'event' && pin.starts_at && pin.ends_at
          ? formatEventDate(pin.starts_at, pin.ends_at)
          : null,
      facultyName: facultyDisplayName || null,
      floorLabel: indoorParts.length > 0 ? indoorParts[indoorParts.length - 1] : null,
      roomCode: pin.room_code,
      url,
    })

    if (navigator.share) {
      try {
        // Enviamos el enlace dentro de `text` (sin duplicar `url`) para conservar
        // el salto de línea limpio en WhatsApp Android/iOS sin que pegue el URL.
        await navigator.share({
          title: pin.title,
          text: shareMessage,
        })
      } catch (err) {
        if (err instanceof Error && err.name !== 'AbortError') {
          await navigator.clipboard.writeText(shareMessage)
          useUIStore.getState().showToast(t('common.copied', 'Enlace copiado al portapapeles'))
        }
      }
    } else {
      await navigator.clipboard.writeText(shareMessage)
      useUIStore.getState().showToast(t('common.copied', 'Enlace copiado al portapapeles'))
    }
  }

  return (
    <>
      <DraggableBottomSheet isOpen={isOpen} onClose={() => selectPin(null)} ariaLabel={pin.title}>
        <div className="flex flex-col px-5 pb-6 pt-4">
          <div className="mb-3 flex items-start justify-between gap-3">
            <h2 className="text-xl font-bold leading-snug tracking-tight text-stone-900 sm:text-2xl dark:text-stone-100">
              {pin.title}
            </h2>
            <IconButton
              onClick={() => selectPin(null)}
              aria-label={t('common.close', 'Cerrar')}
              variant="subtle"
              shape="square"
            >
              <X size={18} aria-hidden="true" />
            </IconButton>
          </div>

          <PinBadges pin={pin} />

          {/* Dónde está, de fuera hacia dentro: facultad · edificio · piso ·
              área. Si tiene room_code, se destaca con badge tabular cálido. */}
          {(faculty || indoorParts.length > 0 || pin.room_code) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-stone-600 dark:text-stone-300">
              <div className="flex items-center gap-1.5">
                <MapPin size={14} className="shrink-0 text-brand" />
                <span>{localizedName(faculty, i18n.language)}</span>
                {indoorParts.length > 0 && (
                  <span className="text-stone-500 dark:text-stone-400">
                    {faculty ? ' · ' : ''}
                    {indoorParts.join(' · ')}
                  </span>
                )}
              </div>
              {pin.room_code && (
                <span className="rounded-lg border border-[#F2D0CE] bg-[#FBECEB] px-2.5 py-1 text-xs font-bold tabular-nums text-[#B02330] dark:border-[#D93846]/30 dark:bg-[#D93846]/15 dark:text-rose-300">
                  {pin.room_code}
                </span>
              )}
            </div>
          )}

          {/* Microdirección: dónde está la sala dentro del edificio, derivada
              del grafo de navegación. Sin grafo no se muestra nada. */}
          <RoomMicroaddress pin={pin} />

          {pin.description && (
            <div className="mt-4 rounded-2xl border border-[#E6E0D5] bg-card p-3.5 dark:border-white/[0.07]">
              <h3 className="mb-1 text-xs font-semibold text-stone-500 dark:text-stone-400">
                {t('pin.description', 'Descripción')}
              </h3>
              <LinkedText
                text={pin.description}
                className="text-sm font-normal leading-relaxed text-stone-800 dark:text-stone-200"
              />
            </div>
          )}

          {/* Fotos, debajo de la descripción. El carrusel es el mismo que usa
              la galería de facultades y edificios (shared/ui/PhotoCarousel),
              con su visor a pantalla completa incluido. */}
          {photos.length > 0 && (
            <div className="mt-4">
              <PhotoCarousel photos={photos} />
            </div>
          )}

          {/* Programa: justo tras las fotos, porque hoy el programa se sube
              como foto y ahí es donde la gente lo busca. Antes de la fila de
              acciones para que "Cómo llegar" siga siendo lo último. */}
          {pin.type === 'event' && <EventSchedule pinId={pin.id} isLive={isLive} />}

          <div className="mt-4 flex items-center gap-2">
            {pin.type !== 'event' && (
              <div
                role="group"
                aria-label={t('pin.voteGroup', 'Votar si es útil')}
                className="flex h-10 flex-1 items-stretch overflow-hidden rounded-2xl border border-[#E6E0D5] bg-card shadow-xs dark:border-white/[0.07]"
              >
                <button
                  type="button"
                  onClick={() => onVote(1)}
                  disabled={vote.isPending}
                  aria-label={t('pin.useful', 'Útil')}
                  aria-pressed={userVote === 1}
                  className={`${VOTE_SEGMENT} ${userVote === 1 ? LIKE_ACTIVE : VOTE_INACTIVE}`}
                >
                  <ThumbsUp size={14} strokeWidth={2.2} />{' '}
                  <span className="tabular-nums">{pin.votes_up}</span>
                </button>
                <div aria-hidden="true" className="w-px bg-[#E6E0D5] dark:bg-white/[0.07]" />
                <button
                  type="button"
                  onClick={() => onVote(-1)}
                  disabled={vote.isPending}
                  aria-label={t('pin.notUseful', 'No útil')}
                  aria-pressed={userVote === -1}
                  className={`${VOTE_SEGMENT} ${userVote === -1 ? DISLIKE_ACTIVE : VOTE_INACTIVE}`}
                >
                  <ThumbsDown size={14} strokeWidth={2.2} />{' '}
                  <span className="tabular-nums">{pin.votes_down}</span>
                </button>
              </div>
            )}

            {pin.type === 'event' && pin.starts_at && pin.ends_at && (
              <div className="flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-2xl border border-[#E6E0D5] bg-card px-3 text-xs font-semibold text-stone-700 shadow-xs dark:border-white/[0.07] dark:text-stone-300">
                <Calendar size={14} className="shrink-0 text-stone-500" />
                <span className="truncate">{formatEventDate(pin.starts_at, pin.ends_at)}</span>
              </div>
            )}
            <button
              type="button"
              onClick={onFavorite}
              aria-label={t('pin.favorite', 'Favorito')}
              aria-pressed={isFavorite}
              className={`ui-press flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border shadow-xs transition-colors ${
                isFavorite ? FAVORITE_CIRCLE_ACTIVE : FAVORITE_CIRCLE_INACTIVE
              }`}
            >
              <Star
                size={16}
                fill={isFavorite ? '#F5B400' : 'none'}
                strokeWidth={isFavorite ? 1.5 : 2}
              />
            </button>
            <button
              type="button"
              onClick={handleShare}
              aria-label={t('pin.share', 'Compartir')}
              className={`ui-press flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border shadow-xs transition-colors ${FAVORITE_CIRCLE_INACTIVE}`}
            >
              <Share2 size={16} strokeWidth={2} />
            </button>
            {user && !isOwner && role !== 'guest' && (
              <button
                type="button"
                onClick={() => setReportTarget({ type: 'pin', id: pin.id })}
                aria-label={t('report.action', 'Reportar')}
                title={t('report.actionLabel', 'Reportar contenido')}
                className={`ui-press flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border shadow-xs transition-colors hover:border-red-300 hover:text-red-500 dark:hover:border-red-800 ${FAVORITE_CIRCLE_INACTIVE}`}
              >
                <Flag size={15} strokeWidth={2} />
              </button>
            )}
          </div>

          {/* CTAs Pin-a-Pin: «Cómo llegar» (primario) + «Partir desde aquí» (secundario compacto) */}
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={onDirectionsClick}
              className="ui-press flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-all hover:opacity-95"
            >
              <Navigation size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>{t('pin.directions', 'Cómo llegar')}</span>
            </button>
            <button
              type="button"
              onClick={onStartFromHereClick}
              className="ui-press flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-2xl border border-[#E6E0D5] bg-card px-3.5 py-2.5 text-xs font-semibold text-stone-700 shadow-xs transition-colors hover:bg-[#F4F0E8] dark:border-white/[0.07] dark:text-stone-200 dark:hover:bg-[#252A37]"
            >
              <CornerUpRight size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>{t('pin.startFromHere', 'Partir desde aquí')}</span>
            </button>
          </div>

          {(canDelete ||
            canPromote ||
            canVerifyEvent ||
            canExtend ||
            canUnverify ||
            canUnverifyEvent ||
            canEdit) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openCreateModal(pin.id)}
                  className={ACTION_CHIP}
                >
                  <Pencil size={14} /> {t('pin.edit', 'Editar')}
                </button>
              )}
              {canMove && (
                <button
                  type="button"
                  onClick={() => startMovingPin(pin.id)}
                  className={ACTION_CHIP}
                >
                  <Move size={14} /> {t('pin.move', 'Mover')}
                </button>
              )}
              {canPromote && (
                <button
                  type="button"
                  onClick={() => setShowVerifyDialog(true)}
                  className={ACTION_CHIP}
                >
                  <BadgeCheck size={14} className="text-sky-500" />{' '}
                  {t('pin.verifyAndFix', 'Verificar y Fijar')}
                </button>
              )}
              {canVerifyEvent && (
                <button
                  type="button"
                  onClick={() => setShowVerifyDialog(true)}
                  className={ACTION_CHIP}
                >
                  <BadgeCheck size={14} className="text-sky-500" />{' '}
                  {t('pin.verifyEvent', 'Verificar evento')}
                </button>
              )}
              {canPromote && pin.type === 'place' && !pin.is_permanent && (
                <button
                  type="button"
                  onClick={() => setShowRejectDialog(true)}
                  className={ACTION_CHIP}
                >
                  <BadgeX size={14} className="text-rose-500" />{' '}
                  {t('pin.rejectSuggestion', 'Rechazar sugerencia')}
                </button>
              )}
              {canExtend && (
                <button
                  type="button"
                  onClick={() => extendTTL.mutate({ pinId: pin.id, hours: 24 })}
                  className={ACTION_CHIP}
                >
                  <Clock size={14} className="text-amber-500" />{' '}
                  {t('pin.extendTime', 'Extender (+24h)')}
                </button>
              )}
              {(canUnverify || canUnverifyEvent) && (
                <button
                  type="button"
                  onClick={() => setShowUnverifyDialog(true)}
                  className={ACTION_CHIP}
                >
                  <BadgeX size={14} className="text-amber-500" />{' '}
                  {t('pin.unverify', 'Quitar verificación')}
                </button>
              )}
              {requestRemoval && (
                <button
                  type="button"
                  className={ACTION_CHIP}
                  onClick={() => setReportTarget({ type: 'pin', id: pin.id, removal: true })}
                >
                  <Trash2 size={14} /> {t('report.removal', 'Solicitar eliminación')}
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-rose-300 bg-rose-50/50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-800/40 dark:bg-rose-950/20 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 size={14} /> {t('pin.delete', 'Eliminar pin')}
                </button>
              )}
            </div>
          )}

          <hr className="my-4 border-warm" />
          <CommentSection key={pin.id} pinId={pin.id} />
        </div>
      </DraggableBottomSheet>

      <ConfirmDialog
        open={showDeleteConfirm}
        onOpenChange={setShowDeleteConfirm}
        title={t('pin.confirmDeleteTitle', '¿Eliminar este pin?')}
        description={t(
          'pin.confirmDeleteDesc',
          'Sus fotos y comentarios se borrarán también. Esta acción no se puede deshacer.',
        )}
        confirmText={t('common.delete', 'Eliminar')}
        onConfirm={() => remove.mutate(pin)}
      />

      <ReasonReviewDialog
        open={showModDeleteDialog}
        title={t('pin.confirmDeleteTitle', '¿Eliminar este pin?')}
        description={t('pin.modDeleteDialogDesc', {
          title: pin.title,
          defaultValue:
            'Se retirará “{{title}}” del mapa con sus fotos y comentarios, y se avisará al autor.',
        })}
        confirmLabel={t('pin.delete', 'Eliminar pin')}
        placeholder={t(
          'pin.modDeletePlaceholder',
          'Ej. Duplicado, fuera del campus o información desactualizada.',
        )}
        pending={removeWithReason.isPending}
        onCancel={() => setShowModDeleteDialog(false)}
        onConfirm={(reason) => {
          removeWithReason.mutate(
            { pin, reason },
            { onSuccess: () => setShowModDeleteDialog(false) },
          )
        }}
      />

      <ReportContentDialog target={reportTarget} onClose={() => setReportTarget(null)} />

      <VerifyPlaceDialog
        open={showVerifyDialog}
        pinTitle={pin.title}
        authorName={pin.creator_name || t('pin.defaultAuthor', 'Estudiante UDP')}
        verifierEntity={role === 'admin' ? 'Administración UDP' : 'Equipo UDP'}
        isEphemeralCategory={isEphemeralReportCategory(pin.category_id)}
        isEvent={pin.type === 'event'}
        pending={pin.type === 'event' ? verifyEvent.isPending : promote.isPending}
        onCancel={() => setShowVerifyDialog(false)}
        onConfirm={(note) => {
          if (pin.type === 'event') {
            verifyEvent.mutate(
              { pinId: pin.id, note },
              { onSuccess: () => setShowVerifyDialog(false) },
            )
            return
          }
          promote.mutate(
            {
              pinId: pin.id,
              verifierName: role === 'admin' ? 'Administración UDP' : 'Equipo UDP',
              note,
            },
            { onSuccess: () => setShowVerifyDialog(false) },
          )
        }}
      />

      <ReasonReviewDialog
        open={showUnverifyDialog}
        title={t('pin.unverifyDialogTitle', 'Quitar verificación')}
        description={
          pin.type === 'event'
            ? t(
                'pin.unverifyEventDialogDesc',
                'El evento dejará de aparecer verificado, pero seguirá publicado en la agenda.',
              )
            : t(
                'pin.unverifyDialogDesc',
                'El pin volverá a tener plazo de 24 horas y dejará de ser permanente.',
              )
        }
        confirmLabel={t('pin.unverify', 'Quitar verificación')}
        placeholder={t(
          'pin.unverifyPlaceholder',
          'Ej. Falta confirmar el piso o el lugar cerró temporalmente.',
        )}
        pending={pin.type === 'event' ? unverifyEvent.isPending : unverify.isPending}
        onCancel={() => setShowUnverifyDialog(false)}
        onConfirm={(reason) => {
          if (pin.type === 'event') {
            unverifyEvent.mutate(
              { pinId: pin.id, reason },
              { onSuccess: () => setShowUnverifyDialog(false) },
            )
            return
          }
          unverify.mutate(
            { pinId: pin.id, hours: 24, reason },
            { onSuccess: () => setShowUnverifyDialog(false) },
          )
        }}
      />

      <ReasonReviewDialog
        open={showRejectDialog}
        title={t('pin.rejectDialogTitle', 'Rechazar sugerencia de lugar')}
        description={t('pin.rejectDialogDesc', {
          title: pin.title,
          defaultValue: 'Se retirará “{{title}}” del mapa y se enviará un aviso amable al autor.',
        })}
        confirmLabel={t('pin.rejectSuggestion', 'Rechazar sugerencia')}
        placeholder={t(
          'pin.rejectPlaceholder',
          'Ej. Ya existe un pin para este lugar o falta confirmar el edificio.',
        )}
        pending={rejectSuggestion.isPending}
        onCancel={() => setShowRejectDialog(false)}
        onConfirm={(reason) => {
          rejectSuggestion.mutate(
            { pinId: pin.id, reason },
            { onSuccess: () => setShowRejectDialog(false) },
          )
        }}
      />
    </>
  )
}
