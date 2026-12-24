import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import {
  AlertTriangle,
  Check,
  EyeOff,
  HelpCircle,
  Loader2,
  Megaphone,
  UserX,
} from 'lucide-react'
import { Dialog } from '@/shared/ui/Dialog'
import { useAuthStore } from '@/features/auth/authStore'
import { useUIStore } from '@/shared/stores/uiStore'
import type { ModerationReason, ModerationTargetType } from '@/shared/types/database'
import { useCreateContentReport } from './useModeration'

const REASONS: Array<{ value: ModerationReason; label: string; icon: typeof Megaphone }> = [
  { value: 'spam', label: 'Spam o publicidad', icon: Megaphone },
  { value: 'harassment', label: 'Acoso o ataques personales', icon: UserX },
  { value: 'misinformation', label: 'Información falsa', icon: AlertTriangle },
  { value: 'inappropriate', label: 'Contenido inapropiado', icon: EyeOff },
  { value: 'other', label: 'Otro motivo', icon: HelpCircle },
]

export interface ReportTarget {
  type: ModerationTargetType
  id: string
  removal?: boolean
}

export function ReportContentDialog({
  target,
  onClose,
}: {
  target: ReportTarget | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.user)
  const showToast = useUIStore((state) => state.showToast)
  const mutation = useCreateContentReport()
  const [reason, setReason] = useState<ModerationReason>('spam')
  const [details, setDetails] = useState('')

  const removal = target?.removal === true
  const submit = () => {
    if (!target || !user || mutation.isPending) return
    mutation.mutate(
      {
        reporterId: user.id,
        targetType: target.type,
        targetId: target.id,
        reason: removal ? 'owner_removal' : reason,
        details: details.trim() || undefined,
      },
      {
        onSuccess: () => {
          showToast(
            removal
              ? t('report.sentRemoval', 'Solicitud enviada a Revisión.')
              : 'Reporte enviado a administración.',
          )
          setReason('spam')
          setDetails('')
          onClose()
        },
        onError: (error) =>
          showToast(
            removal
              ? t(
                  'report.removalFailed',
                  'No se pudo enviar la solicitud. Actualiza el mapa e inténtalo de nuevo.',
                )
              : error instanceof Error
                ? error.message
                : 'No se pudo enviar el reporte.',
          ),
      },
    )
  }

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(open) => !open && onClose()}
      title={removal ? t('report.removal', 'Solicitar eliminación') : 'Reportar contenido'}
      description={
        removal
          ? t(
              'report.removalHelp',
              'El lugar seguirá visible hasta que administración revise tu solicitud. Te avisaremos de la decisión.',
            )
          : 'El equipo revisará tu reporte.'
      }
      contentClassName="!bg-[#fafaf9] dark:!bg-[#151820] !border-[#191a20]/10 dark:!border-white/10 sm:max-w-md rounded-3xl"
    >
      <div className="space-y-5">
        {!removal && (
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#59595d] dark:text-[#a8acb6]">
              Motivo del reporte
            </span>
            <ul
              role="radiogroup"
              aria-label="Motivo del reporte"
              className="m-0 list-none divide-y divide-[#191a20]/10 border-y border-[#191a20]/10 p-0 dark:divide-white/10 dark:border-white/10"
            >
              {REASONS.map((item) => {
                const Icon = item.icon
                const isSelected = reason === item.value
                return (
                  <li key={item.value}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setReason(item.value)}
                      className="flex w-full cursor-pointer items-center justify-between gap-3 px-1.5 py-3 text-left transition-colors hover:bg-[#191a20]/[0.04] dark:hover:bg-white/[0.05]"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon
                          size={16}
                          strokeWidth={isSelected ? 2.1 : 1.75}
                          className={
                            isSelected
                              ? 'shrink-0 text-[#c62030] dark:text-[#ff666e]'
                              : 'shrink-0 text-[#59595d] dark:text-[#a8acb6]'
                          }
                          aria-hidden
                        />
                        <span
                          className={`text-[14px] leading-snug ${
                            isSelected
                              ? 'font-semibold text-[#171719] dark:text-[#f5f5f4]'
                              : 'font-medium text-[#171719]/85 dark:text-[#f5f5f4]/80'
                          }`}
                        >
                          {item.label}
                        </span>
                      </span>
                      <span
                        aria-hidden
                        className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors ${
                          isSelected
                            ? 'border-[#c62030] bg-[#c62030] text-white dark:border-[#c81e2d] dark:bg-[#c81e2d]'
                            : 'border-[#191a20]/20 dark:border-white/25'
                        }`}
                      >
                        {isSelected && <Check size={12} strokeWidth={3} />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="report-details"
              className="text-xs font-semibold text-[#59595d] dark:text-[#a8acb6]"
            >
              {t('report.detailsLabel', 'Detalle opcional')}
            </label>
            <span className="text-[11px] font-medium tabular-nums text-[#59595d] dark:text-[#a8acb6]">
              {details.length}/1000
            </span>
          </div>
          <textarea
            id="report-details"
            value={details}
            onChange={(event) => setDetails(event.target.value)}
            maxLength={1000}
            rows={3}
            className="w-full resize-none rounded-2xl border border-[#191a20]/12 bg-white px-3.5 py-3 text-[13.5px] leading-relaxed text-[#171719] placeholder:text-[#59595d]/70 transition-colors focus:border-[#c62030] focus:outline-none dark:border-white/12 dark:bg-[#1b1f29] dark:text-[#f5f5f4] dark:placeholder:text-[#a8acb6]/70 dark:focus:border-[#ff666e]"
            placeholder={
              removal
                ? t('report.removalWhy', '¿Por qué debería retirarse este lugar?')
                : t('moderation.detailsPlaceholder', 'Entrega contexto para facilitar la revisión…')
            }
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#191a20]/10 pt-4 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="ui-press h-10 cursor-pointer rounded-full border border-[#191a20]/12 bg-white px-5 text-xs font-semibold text-[#171719] transition-colors hover:bg-[#191a20]/[0.05] dark:border-white/12 dark:bg-[#1b1f29] dark:text-[#f5f5f4] dark:hover:bg-white/[0.06]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={mutation.isPending}
            className="ui-press inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#c62030] px-5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 dark:bg-[#c81e2d]"
          >
            {mutation.isPending && <Loader2 size={13} className="animate-spin" aria-hidden />}
            {mutation.isPending
              ? 'Enviando…'
              : removal
                ? t('report.sendRemoval', 'Enviar solicitud')
                : 'Enviar reporte'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
