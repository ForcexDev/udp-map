import { useTranslation } from 'react-i18next'
import { Images, MapPin, MessageSquare, ThumbsDown, ThumbsUp } from 'lucide-react'

export interface ReportCardProps {
  title: string
  description: string | null
  /** Categoría del pin, o el tipo si no tiene categoría. */
  categoryLabel: string
  /** Color de la categoría en el mapa; null para el gris neutro. */
  categoryColor: string | null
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

  return (
    <article className="flex flex-col gap-2.5 py-4 sm:py-5">
      {/* Meta: categoría + antigüedad */}
      <div className="flex items-center gap-2 text-[12px] text-[var(--profile-quiet)]">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--profile-ink)]">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: categoryColor ?? '#8b8b90' }}
          />
          <span className="truncate">{categoryLabel}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0 tabular-nums">{timeAgo}</span>
      </div>

      {/* Cuerpo */}
      <div className="space-y-1">
        <h3 className="m-0 text-[16px] font-semibold leading-snug tracking-[-0.015em] text-[var(--profile-ink)]">
          {title}
        </h3>
        {description && (
          <p className="m-0 line-clamp-3 text-[14px] leading-relaxed text-[var(--profile-quiet)]">
            {description}
          </p>
        )}
      </div>

      {/* Foto */}
      {photoCount > 0 && photoUrl && (
        <div className="relative mt-1 h-[168px] overflow-hidden rounded-xl bg-[var(--profile-wash)]">
          <img src={photoUrl} alt={title} className="h-full w-full object-cover" loading="lazy" />
          {photoCount > 1 && (
            <span className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              <Images size={11} aria-hidden="true" />
              <span className="tabular-nums">{photoCount}</span>
            </span>
          )}
        </div>
      )}

      {/* Ubicación */}
      {location && (
        <div className="flex items-center gap-1.5 text-[12px] text-[var(--profile-quiet)]">
          <MapPin size={12} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{location}</span>
        </div>
      )}

      {/* Pie: votos + comentarios interactivos + acción mapa */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 items-center gap-1" role="group" aria-label={t('profile.voteGroup', 'Votar')}>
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
