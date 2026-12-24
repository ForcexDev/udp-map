import { useTranslation } from 'react-i18next'
import {
  BadgeCheck,
  CalendarDays,
  Flag,
  Images,
  MapPin,
  MessageSquare,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react'
import type { PinType } from '@/shared/types/database'

export interface ReportCardProps {
  title: string
  description: string | null
  /** Categoría del pin, o el tipo si no tiene categoría. */
  categoryLabel: string
  /** Color de la categoría en el mapa; null para el gris neutro. */
  categoryColor: string | null
  /** Silueta vectorial (viewBox 24x24) de la categoría del mapa. */
  categorySvgPath?: string | null
  pinType?: PinType
  /** Oficial o verificado con entidad verificadora. */
  isVerified?: boolean
  timeAgo: string
  location: string | null
  photoUrl?: string | null
  photoCount?: number
  commentCount?: number
  votesUp: number
  votesDown: number
  userVote?: 1 | -1 | 0
  onVote?: (value: 1 | -1) => void
  onViewOnMap?: () => void
  onViewComments?: () => void
}

const VOTE_PILL =
  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold transition-colors'
const VOTE_INACTIVE =
  'text-[var(--profile-quiet)] hover:bg-[var(--profile-wash)] hover:text-[var(--profile-ink)]'
const LIKE_ACTIVE =
  'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
const DISLIKE_ACTIVE = 'bg-[var(--profile-red-soft)] text-[var(--profile-red)]'

export function ReportCard({
  title,
  description,
  categoryLabel,
  categoryColor,
  categorySvgPath,
  pinType,
  isVerified = false,
  timeAgo,
  location,
  photoUrl,
  photoCount = 0,
  commentCount = 0,
  votesUp,
  votesDown,
  userVote = 0,
  onVote,
  onViewOnMap,
  onViewComments,
}: ReportCardProps) {
  const { t } = useTranslation()
  const handleCommentsClick = onViewComments ?? onViewOnMap
  const accent = categoryColor ?? '#71717a'
  const FallbackIcon = pinType === 'event' ? CalendarDays : pinType === 'place' ? MapPin : Flag

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-[var(--profile-line)] bg-[var(--profile-surface)] p-4">
      {/* Cabecera: icono de categoría + título + metadata compacta */}
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
          style={{
            backgroundColor: `${accent}1A`,
            color: accent,
          }}
        >
          {categorySvgPath ? (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d={categorySvgPath} />
            </svg>
          ) : (
            <FallbackIcon size={17} strokeWidth={1.9} />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="m-0 min-w-0 truncate text-[15.5px] font-semibold leading-snug tracking-[-0.015em] text-[var(--profile-ink)]">
              {title}
            </h3>
            {isVerified && (
              <BadgeCheck
                size={15}
                className="shrink-0 text-[var(--profile-red)]"
                aria-hidden="true"
              />
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-[var(--profile-quiet)]">
            <span className="font-medium">{categoryLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{timeAgo}</span>
          </div>
          {location && (
            <div className="mt-1 flex items-center gap-1 text-[12px] text-[var(--profile-quiet)]">
              <MapPin size={12} className="shrink-0 opacity-80" aria-hidden="true" />
              <span className="truncate">{location}</span>
            </div>
          )}
        </div>
      </div>

      {/* Descripción */}
      {description && (
        <p className="m-0 line-clamp-3 text-[13.5px] leading-relaxed text-[var(--profile-quiet)]">
          {description}
        </p>
      )}

      {/* Foto */}
      {photoCount > 0 && photoUrl && (
        <div className="relative h-[168px] overflow-hidden rounded-xl bg-[var(--profile-wash)]">
          <img src={photoUrl} alt={title} className="h-full w-full object-cover" loading="lazy" />
          {photoCount > 1 && (
            <span className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              <Images size={11} aria-hidden="true" />
              <span className="tabular-nums">{photoCount}</span>
            </span>
          )}
        </div>
      )}

      {/* Pie: votos + comentarios interactivos + acción mapa */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--profile-line)] pt-2.5">
        <div
          className="flex min-w-0 items-center gap-0.5"
          role="group"
          aria-label={t('profile.voteGroup', 'Votar')}
        >
          <button
            type="button"
            onClick={() => onVote?.(1)}
            aria-pressed={userVote === 1}
            className={`${VOTE_PILL} ${userVote === 1 ? LIKE_ACTIVE : VOTE_INACTIVE}`}
          >
            <ThumbsUp size={13} strokeWidth={2} aria-hidden="true" />
            <span className="tabular-nums">{votesUp}</span>
          </button>
          <button
            type="button"
            onClick={() => onVote?.(-1)}
            aria-pressed={userVote === -1}
            className={`${VOTE_PILL} ${userVote === -1 ? DISLIKE_ACTIVE : VOTE_INACTIVE}`}
          >
            <ThumbsDown size={13} strokeWidth={2} aria-hidden="true" />
            <span className="tabular-nums">{votesDown}</span>
          </button>

          {handleCommentsClick ? (
            <button
              type="button"
              onClick={handleCommentsClick}
              aria-label={t('profile.openComments', {
                n: commentCount,
                defaultValue: `Ver comentarios (${commentCount})`,
              })}
              title={t('comments.title', 'Comentarios')}
              className={`${VOTE_PILL} ${VOTE_INACTIVE}`}
            >
              <MessageSquare size={13} strokeWidth={2} aria-hidden="true" />
              <span className="tabular-nums">{commentCount}</span>
            </button>
          ) : (
            <span
              className="inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] font-semibold text-[var(--profile-quiet)]"
              title={t('comments.title', 'Comentarios')}
            >
              <MessageSquare size={13} strokeWidth={2} aria-hidden="true" />
              <span className="tabular-nums">{commentCount}</span>
            </span>
          )}
        </div>

        {onViewOnMap && (
          <button
            type="button"
            onClick={onViewOnMap}
            aria-label={t('profile.viewOnMap', 'Ver en mapa')}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-[var(--profile-quiet)] transition-colors hover:bg-[var(--profile-wash)] hover:text-[var(--profile-red)]"
          >
            <MapPin size={13} strokeWidth={2} aria-hidden="true" />
            {t('profile.viewOnMap', 'Ver en mapa')}
          </button>
        )}
      </div>
    </article>
  )
}
