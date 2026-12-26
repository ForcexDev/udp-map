import { useState } from 'react'
import * as RadixDialog from '@radix-ui/react-dialog'
import { AlertTriangle, BadgeCheck, BadgeX, Clock, MapPin, MapPinOff, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import '@/features/map/walkthrough.css'
import { AboutDogArt, SadDogArt } from '@/features/map/WelcomeArt'

// ─────────────────────────────────────────────────────────────────────────────
// Avisos editoriales del flujo de sugerencias de Lugar.
//
// Siguen el mismo lenguaje visual que el inicio de sesión y la bienvenida
// (`.about-sheet`, papel cálido, DM Sans, encuadre limpio y el perrito
// `AboutDogArt`), sin logo institucional UDP.
// ─────────────────────────────────────────────────────────────────────────────

interface PlaceSubmittedNoticeProps {
  title: string | null
  onClose: () => void
  onViewPin: () => void
}

export function PlaceSubmittedNotice({ title, onClose, onViewPin }: PlaceSubmittedNoticeProps) {
  const { t } = useTranslation()

  return (
    <RadixDialog.Root open={Boolean(title)} onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-7 pb-7 pt-5 premium-shadow animate-scale-in focus:outline-none">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/90 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <Clock size={12} strokeWidth={2.2} aria-hidden />
              {t('pin.suggestionBadge30d', 'Sugerencia · 30 días')}
            </span>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-10 w-10 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={20} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          <div className="mx-auto mt-2 max-w-[190px]">
            <AboutDogArt />
          </div>

          <div className="mt-2 text-center">
            <RadixDialog.Title className="about-title text-balance">
              {t('pin.suggestionCreatedTitle', 'Sugerencia publicada')}
            </RadixDialog.Title>
            <RadixDialog.Description className="about-muted mx-auto mt-2.5 max-w-[33ch] text-[14.5px] leading-relaxed text-balance">
              {t('pin.suggestionCreatedBody', {
                title: title ?? '',
                defaultValue:
                  '“{{title}}” ya está visible en el mapa por 30 días mientras la revisamos. Al verificarse pasará a ser permanente con tu nombre como autor.',
              })}
            </RadixDialog.Description>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <button type="button" onClick={onViewPin} className="login-btn-primary ui-press">
              <MapPin size={17} strokeWidth={2.1} aria-hidden />
              {t('pin.viewOnMap', 'Ver en el mapa')}
            </button>
            <button type="button" onClick={onClose} className="login-btn-secondary ui-press">
              {t('common.understood', 'Entendido')}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

export interface VerifiedNoticeData {
  title: string
  verifier: string
  karma: number
  note: string | null
  url: string
  ephemeralPromoted?: boolean
  isEvent?: boolean
}

interface PlaceVerifiedNoticeProps {
  data: VerifiedNoticeData | null
  onClose: () => void
  onViewOnMap: (url: string) => void
}

export function PlaceVerifiedNotice({ data, onClose, onViewOnMap }: PlaceVerifiedNoticeProps) {
  const { t } = useTranslation()
  const ephemeralPromoted = Boolean(data?.ephemeralPromoted)
  const isEvent = Boolean(data?.isEvent)

  return (
    <RadixDialog.Root open={Boolean(data)} onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-7 pb-7 pt-5 premium-shadow animate-scale-in focus:outline-none">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {ephemeralPromoted && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                  <Sparkles size={12} strokeWidth={2.2} aria-hidden />
                  {t('pin.ephemeralPromotedBadge', 'Ascenso especial')}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-100/90 px-2.5 py-1 text-[11px] font-bold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                <BadgeCheck size={13} strokeWidth={2.2} aria-hidden />
                {data?.verifier || 'Administración UDP'}
              </span>
              {data && data.karma > 0 && (
                <span className="inline-flex items-center rounded-full bg-emerald-100/90 px-2.5 py-1 text-[11px] font-bold tabular-nums text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                  +{data.karma} karma
                </span>
              )}
            </div>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={20} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          <div className="mx-auto mt-2 max-w-[190px]">
            <AboutDogArt />
          </div>

          <div className="mt-2 text-center">
            <RadixDialog.Title className="about-title text-balance">
              {ephemeralPromoted
                ? t('pin.ephemeralPromotedTitle', '¡Ascenso inesperado a permanente!')
                : isEvent
                  ? t('pin.eventVerifiedNoticeTitle', '¡Tu evento fue verificado!')
                  : t('pin.verifiedNoticeTitle', '¡Tu lugar fue verificado!')}
            </RadixDialog.Title>
            <RadixDialog.Description className="about-muted mx-auto mt-2.5 max-w-[33ch] text-[14.5px] leading-relaxed text-balance">
              {ephemeralPromoted
                ? t('pin.ephemeralPromotedBody', {
                    title: data?.title ?? '',
                    defaultValue:
                      '“{{title}}” era temporal, pero al equipo le gustó tanto que lo dejó permanente en el mapa (ojo: se puede revocar si desaparece).',
                  })
                : isEvent
                  ? t('pin.eventVerifiedNoticeBody', {
                      title: data?.title ?? '',
                      defaultValue:
                        '“{{title}}” ahora aparece verificado en la agenda y el mapa con tu nombre como organizador. ¡Gracias por compartirlo!',
                    })
                  : t('pin.verifiedNoticeBody', {
                      title: data?.title ?? '',
                      defaultValue:
                        '“{{title}}” ya es permanente en el mapa con tu nombre como autor. ¡Gracias por ayudar a construir UDP Map!',
                    })}
            </RadixDialog.Description>
          </div>

          {data?.note && (
            <div className="mt-4 rounded-2xl border border-warm bg-card px-4 py-3 text-left">
              <p className="text-[11px] font-bold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                {t('pin.verifierNoteLabel', 'Nota del equipo')}
              </p>
              <p className="mt-1 text-[13.5px] leading-snug text-stone-700 dark:text-stone-200">
                {data.note}
              </p>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-2.5">
            {data && (
              <button
                type="button"
                onClick={() => onViewOnMap(data.url)}
                className="login-btn-primary ui-press"
              >
                <MapPin size={17} strokeWidth={2.1} aria-hidden />
                {t('pin.viewOnMap', 'Ver en el mapa')}
              </button>
            )}
            <button type="button" onClick={onClose} className="login-btn-secondary ui-press">
              {t('common.close', 'Cerrar')}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

interface VerifyPlaceDialogProps {
  open: boolean
  pinTitle: string
  authorName: string
  verifierEntity: string
  isEphemeralCategory?: boolean
  isEvent?: boolean
  pending?: boolean
  onCancel: () => void
  onConfirm: (note: string) => void
}

export function VerifyPlaceDialog({
  open,
  pinTitle,
  authorName,
  verifierEntity,
  isEphemeralCategory = false,
  isEvent = false,
  pending = false,
  onCancel,
  onConfirm,
}: VerifyPlaceDialogProps) {
  const { t } = useTranslation()
  const [note, setNote] = useState('')

  const handleClose = () => {
    setNote('')
    onCancel()
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && handleClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[410px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-6 pb-6 pt-5 premium-shadow animate-scale-in focus:outline-none">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
              <BadgeCheck size={15} strokeWidth={2.2} aria-hidden />
              {verifierEntity}
            </span>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-9 w-9 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={18} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          <RadixDialog.Title className="mt-3 text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100">
            {isEvent
              ? t('pin.verifyEventDialogTitle', 'Verificar evento')
              : t('pin.verifyDialogTitle', 'Verificar y hacer permanente')}
          </RadixDialog.Title>
          <RadixDialog.Description className="about-muted mt-1.5 text-[13.5px] leading-relaxed">
            {isEvent
              ? t('pin.verifyEventDialogBody', {
                  title: pinTitle,
                  author: authorName,
                  verifier: verifierEntity,
                  defaultValue:
                    '“{{title}}” aparecerá verificado por {{verifier}} con el crédito de {{author}}, mantendrá su fecha de término y avisará a su facultad.',
                })
              : t('pin.verifyDialogBody', {
                  title: pinTitle,
                  author: authorName,
                  verifier: verifierEntity,
                  defaultValue:
                    '“{{title}}” pasará a ser permanente. Se conservará el crédito de {{author}} y aparecerá verificado por {{verifier}}.',
                })}
          </RadixDialog.Description>

          {isEphemeralCategory && (
            <div className="mt-3.5 flex items-start gap-2.5 rounded-2xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-left text-xs leading-relaxed text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle
                size={15}
                className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden
              />
              <span>
                {t(
                  'pin.ephemeralVerifyWarning',
                  'Esta categoría suele ser temporal. No recomendamos fijarla salvo que sea algo habitual; puedes revocarlo después si deja de existir.',
                )}
              </span>
            </div>
          )}

          <div className="mt-4 space-y-1.5">
            <label
              htmlFor="verify-place-note"
              className="text-xs font-semibold text-stone-500 dark:text-stone-400"
            >
              {t('pin.verifyNoteInputLabel', 'Mensaje opcional para el autor')}
            </label>
            <textarea
              id="verify-place-note"
              rows={2}
              maxLength={220}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t(
                'pin.verifyNotePlaceholder',
                'Ej. ¡Gracias por el aporte! Ajustamos el formato del código de sala.',
              )}
              className="ui-input w-full resize-none rounded-2xl px-3.5 py-2.5 text-xs text-stone-800 dark:text-stone-100"
            />
          </div>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                onConfirm(note.trim())
                setNote('')
              }}
              className="login-btn-primary ui-press disabled:opacity-50"
            >
              <BadgeCheck size={17} strokeWidth={2.1} aria-hidden />
              {pending
                ? t('common.saving', 'Guardando…')
                : isEvent
                  ? t('pin.verifyEvent', 'Verificar evento')
                  : t('pin.verifyAndFix', 'Verificar y Fijar')}
            </button>
            <button type="button" onClick={handleClose} className="login-btn-secondary ui-press">
              {t('common.cancel', 'Cancelar')}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

interface ReasonReviewDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  placeholder: string
  pending?: boolean
  onCancel: () => void
  onConfirm: (reason: string) => void
}

export function ReasonReviewDialog({
  open,
  title,
  description,
  confirmLabel,
  placeholder,
  pending = false,
  onCancel,
  onConfirm,
}: ReasonReviewDialogProps) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')

  const handleClose = () => {
    setReason('')
    onCancel()
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && handleClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[410px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-6 pb-6 pt-5 premium-shadow animate-scale-in focus:outline-none">
          <div className="flex items-center justify-between gap-3">
            <RadixDialog.Title className="text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100">
              {title}
            </RadixDialog.Title>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-9 w-9 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={18} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          <RadixDialog.Description className="about-muted mt-1.5 text-[13.5px] leading-relaxed">
            {description}
          </RadixDialog.Description>

          <div className="mt-4 space-y-1.5">
            <label
              htmlFor="review-reason-input"
              className="text-xs font-semibold text-stone-500 dark:text-stone-400"
            >
              {t('pin.reasonOptionalLabel', 'Motivo opcional para avisar al autor')}
            </label>
            <textarea
              id="review-reason-input"
              rows={2}
              maxLength={220}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={placeholder}
              className="ui-input w-full resize-none rounded-2xl px-3.5 py-2.5 text-xs text-stone-800 dark:text-stone-100"
            />
          </div>

          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                onConfirm(reason.trim())
                setReason('')
              }}
              className="login-btn-primary ui-press disabled:opacity-50"
            >
              {pending ? t('common.saving', 'Guardando…') : confirmLabel}
            </button>
            <button type="button" onClick={handleClose} className="login-btn-secondary ui-press">
              {t('common.cancel', 'Cancelar')}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

export type ModerationNoticeKind = 'place_rejected' | 'pin_unverified' | 'pin_deleted'

export interface ModerationNoticeData {
  kind: ModerationNoticeKind
  title: string
  reason: string | null
  url: string | null
  isEvent?: boolean
}

interface PlaceModerationNoticeProps {
  data: ModerationNoticeData | null
  onClose: () => void
  onViewOnMap: (url: string) => void
}

/**
 * Tarjeta editorial con el perrito apenado para los tres avisos negativos
 * sobre un pin del usuario: sugerencia rechazada, verificación retirada o pin
 * eliminado por el equipo.
 */
export function PlaceModerationNotice({
  data,
  onClose,
  onViewOnMap,
}: PlaceModerationNoticeProps) {
  const { t } = useTranslation()

  const badge =
    data?.kind === 'pin_unverified'
      ? t('pin.unverifiedBadge', 'Verificación retirada')
      : data?.kind === 'pin_deleted'
        ? t('pin.deletedBadge', 'Pin retirado')
        : t('pin.rejectedBadge', 'Sugerencia revisada')

  const title =
    data?.kind === 'pin_unverified'
      ? t('pin.unverifiedNoticeTitle', 'Se retiró la verificación')
      : data?.kind === 'pin_deleted'
        ? t('pin.deletedNoticeTitle', 'Tu pin fue retirado')
        : t('pin.rejectedNoticeTitle', 'Sobre tu sugerencia')

  const body =
    data?.kind === 'pin_unverified'
      ? data.isEvent
        ? t('pin.eventUnverifiedNoticeBody', {
            title: data.title,
            defaultValue:
              '“{{title}}” dejó de aparecer verificado, pero sigue publicado en la agenda.',
          })
        : t('pin.unverifiedNoticeBody', {
            title: data.title,
            defaultValue:
              '“{{title}}” dejó de ser permanente y volvió a tener plazo temporal en el mapa.',
          })
      : data?.kind === 'pin_deleted'
        ? t('pin.deletedNoticeBody', {
            title: data.title,
            defaultValue: 'El equipo retiró “{{title}}” del mapa.',
          })
        : t('pin.rejectedNoticeBody', {
            title: data?.title ?? '',
            defaultValue:
              '“{{title}}” no pudo quedar en el mapa por ahora. ¡Igual gracias por avisar y ayudar a mejorar UDP Map!',
          })

  const BadgeIcon = data?.kind === 'pin_deleted' ? MapPinOff : BadgeX

  return (
    <RadixDialog.Root open={Boolean(data)} onOpenChange={(open) => !open && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-7 pb-7 pt-5 premium-shadow animate-scale-in focus:outline-none">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/90 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <BadgeIcon size={13} strokeWidth={2.2} aria-hidden />
              {badge}
            </span>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={20} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          <div className="mx-auto mt-2 max-w-[190px]">
            <SadDogArt />
          </div>

          <div className="mt-2 text-center">
            <RadixDialog.Title className="about-title text-balance">{title}</RadixDialog.Title>
            <RadixDialog.Description className="about-muted mx-auto mt-2.5 max-w-[33ch] text-[14.5px] leading-relaxed text-balance">
              {body}
            </RadixDialog.Description>
          </div>

          {data?.reason && (
            <div className="mt-4 rounded-2xl border border-warm bg-card px-4 py-3 text-left">
              <p className="text-[11px] font-bold uppercase tracking-wide text-stone-400 dark:text-stone-500">
                {t('pin.moderationReasonLabel', 'Motivo del equipo')}
              </p>
              <p className="mt-1 text-[13.5px] leading-snug text-stone-700 dark:text-stone-200">
                {data.reason}
              </p>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-2.5">
            {data?.url ? (
              <>
                <button
                  type="button"
                  onClick={() => onViewOnMap(data.url!)}
                  className="login-btn-primary ui-press"
                >
                  <MapPin size={17} strokeWidth={2.1} aria-hidden />
                  {t('pin.viewOnMap', 'Ver en el mapa')}
                </button>
                <button type="button" onClick={onClose} className="login-btn-secondary ui-press">
                  {t('common.close', 'Cerrar')}
                </button>
              </>
            ) : (
              <button type="button" onClick={onClose} className="login-btn-primary ui-press">
                {t('common.understood', 'Entendido')}
              </button>
            )}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

interface PinUnavailableNoticeProps {
  open: boolean
  onClose: () => void
  badge?: string
  title?: string
  body?: string
}

/**
 * Aviso amable con el perrito apenado cuando «Ver en el mapa» o un enlace
 * compartido apunta a un pin o evento que ya venció o fue eliminado.
 */
export function PinUnavailableNotice({
  open,
  onClose,
  badge,
  title,
  body,
}: PinUnavailableNoticeProps) {
  const { t } = useTranslation()

  return (
    <RadixDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-[4500] bg-black/50 backdrop-blur-xs" />
        <RadixDialog.Content className="about-sheet fixed left-1/2 top-1/2 z-[4510] max-h-[90dvh] w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto hide-scrollbar rounded-[28px] border px-7 pb-7 pt-5 premium-shadow animate-scale-in focus:outline-none">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-200/80 px-2.5 py-1 text-[11px] font-bold text-stone-700 dark:bg-white/10 dark:text-stone-300">
              <MapPinOff size={13} strokeWidth={2.2} aria-hidden />
              {badge ?? t('map.pinUnavailableBadge', 'Pin no disponible')}
            </span>
            <RadixDialog.Close asChild>
              <button
                type="button"
                aria-label={t('common.close', 'Cerrar')}
                className="about-action -mr-2 grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full ui-press"
              >
                <X size={20} strokeWidth={1.8} aria-hidden />
              </button>
            </RadixDialog.Close>
          </div>

          <div className="mx-auto mt-2 max-w-[190px]">
            <SadDogArt />
          </div>

          <div className="mt-2 text-center">
            <RadixDialog.Title className="about-title text-balance">
              {title ?? t('map.pinUnavailableTitle', 'Este pin ya no está en el mapa')}
            </RadixDialog.Title>
            <RadixDialog.Description className="about-muted mx-auto mt-2.5 max-w-[33ch] text-[14.5px] leading-relaxed text-balance">
              {body ??
                t(
                  'map.pinUnavailableBody',
                  'Puede haber vencido o haber sido retirado por su autor o el equipo.',
                )}
            </RadixDialog.Description>
          </div>

          <div className="mt-6 flex flex-col gap-2.5">
            <button type="button" onClick={onClose} className="login-btn-primary ui-press">
              {t('common.understood', 'Entendido')}
            </button>
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
