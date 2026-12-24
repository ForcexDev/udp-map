import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Reply, Trash2, Flag, ChevronDown } from 'lucide-react'
import { useAuthStore } from '@/features/auth/authStore'
import { can } from '@/features/auth/permissions'
import { relativeTime } from '@/shared/utils/datetime'
import { countNestedReplies, replyMention, type CommentNode } from '@/shared/utils/comments'
import { UserAvatar } from './UserAvatar'
import { LinkedText } from './LinkedText'

interface CommentItemProps {
  node: CommentNode
  depth?: number
  replyingToId: string | null
  setReplyingToId: (id: string | null) => void
  replyText: string
  setReplyText: (text: string) => void
  isSubmitting: boolean
  onAddReply?: (parentId: string, authorName?: string | null) => void
  onDeleteComment: (commentId: string) => void
  onUserClick: (userId: string) => void
  onReport: (id: string) => void
  pin?: boolean
}

export function CommentItem({
  pin = false,
  node,
  depth = 0,
  replyingToId,
  setReplyingToId,
  replyText,
  setReplyText,
  isSubmitting,
  onAddReply,
  onDeleteComment,
  onUserClick,
  onReport,
}: CommentItemProps) {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const isModerator = pin ? can(role, 'pin.moderate') : role === 'admin' || role === 'moderator'
  const isCommentOwner = user && node.author_id === user.id
  const isReplying = replyingToId === node.id
  const [showAllReplies, setShowAllReplies] = useState(false)
  const replyCount = countNestedReplies(node)
  const visibleReplies = depth === 0 && !showAllReplies ? [] : node.replies
  const relTime = relativeTime(node.created_at)

  const avatarSize = depth > 0 ? 'h-7 w-7' : 'h-9 w-9'

  return (
    <div
      className={`relative flex gap-3 ${depth > 0 ? 'mt-2.5' : 'border-b border-warm pb-3.5 last:border-0'}`}
    >
      <UserAvatar
        name={node.author_name}
        src={node.author_avatar_url || (isCommentOwner ? user?.avatarUrl : null)}
        className={`mt-0.5 ${avatarSize} text-2xl shrink-0`}
      />

      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Author + Timestamp */}
        <div className="flex items-center justify-between gap-2 pr-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2">
            <button
              onClick={() => node.author_id && onUserClick(node.author_id)}
              className="min-w-0 [overflow-wrap:anywhere] text-left text-[13.5px] font-bold leading-tight text-stone-900 hover:underline dark:text-stone-100 cursor-pointer"
            >
              {node.author_name || t('comments.student')}
            </button>
            <span className="shrink-0 text-[11px] font-medium text-stone-500 dark:text-stone-400">
              {relTime.value === 0
                ? t('time.now')
                : t(
                    relTime.unit === 'day'
                      ? 'time.agoDays'
                      : relTime.unit === 'hour'
                        ? 'time.agoHours'
                        : 'time.agoMinutes',
                    { n: relTime.value },
                  )}
            </span>
          </div>

          {/* Quick Actions (Reply, Report, Delete) */}
          <div className="flex shrink-0 items-center gap-1">
            {onAddReply && (
              <button
                disabled={isSubmitting || node.id.startsWith('optimistic-')}
                onClick={() => {
                  if (isReplying) {
                    setReplyingToId(null)
                    setReplyText('')
                  } else {
                    setReplyingToId(node.id)
                    setReplyText('')
                  }
                }}
                className="ui-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-subtle hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
                title={t('forum.reply', 'Responder')}
                aria-label={t('forum.reply', 'Responder')}
                aria-expanded={isReplying}
              >
                <Reply size={13} aria-hidden="true" />
              </button>
            )}
            {user && !isCommentOwner && role !== 'guest' && (
              <button
                onClick={() => onReport(node.id)}
                className="ui-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-subtle hover:text-brand dark:text-stone-400"
                title={t('forum.reportReply', 'Reportar respuesta')}
                aria-label={t('forum.reportReply', 'Reportar respuesta')}
              >
                <Flag size={13} aria-hidden="true" />
              </button>
            )}
            {(isCommentOwner || isModerator) && (
              <button
                disabled={isSubmitting || node.id.startsWith('optimistic-')}
                onClick={() => onDeleteComment(node.id)}
                className="ui-press flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-stone-500 transition-colors hover:bg-red-50 hover:text-red-500 dark:text-stone-400 dark:hover:bg-red-950/30"
                title={t('common.delete', 'Eliminar')}
                aria-label={t('common.delete', 'Eliminar')}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        {pin ? (
          <LinkedText
            text={node.content}
            className="mt-1 text-[13.5px] leading-snug text-stone-800 dark:text-stone-200"
          />
        ) : (
          <p className="mt-1 break-words text-[13.5px] leading-snug whitespace-pre-line text-stone-800 dark:text-stone-200">
            {node.content}
          </p>
        )}

        {/* Inline Reply Form */}
        {isReplying && onAddReply && (
          <div className="animate-fade-up mt-2.5 flex flex-col gap-2 rounded-2xl border border-[#E6E0D5] bg-sheet p-3 dark:border-white/[0.07]">
            <textarea
              maxLength={pin ? Math.max(0, 400 - replyMention(node.author_name).length) : undefined}
              disabled={isSubmitting}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={t('forum.replyPlaceholder', 'Escribe tu respuesta...')}
              rows={2}
              autoFocus
              aria-label={t('forum.replyPlaceholder', 'Escribe tu respuesta...')}
              className="w-full resize-none rounded-xl border border-[#E6E0D5] bg-card px-3 py-2 text-xs font-medium text-stone-900 transition-all focus:border-brand dark:border-white/[0.07] dark:text-stone-100"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setReplyingToId(null)}
                className="ui-press h-8 cursor-pointer rounded-xl px-3 text-xs font-semibold text-stone-500 transition-colors hover:bg-subtle"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAllReplies(true)
                  onAddReply(node.id, node.author_name)
                }}
                disabled={!replyText.trim() || isSubmitting}
                className="ui-press h-8 cursor-pointer rounded-xl bg-brand px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#a8242f] disabled:opacity-50 dark:hover:bg-[#c22b38]"
              >
                {t('forum.reply', 'Responder')}
              </button>
            </div>
          </div>
        )}

        {/* Nested Replies Tree (Left Aligned starting near root avatar - Red Line Alignment) */}
        {node.replies.length > 0 && (
          <div
            className={`mt-2 flex flex-col ${depth === 0 ? '-ml-7 space-y-2 pl-2 sm:-ml-8' : ''}`}
          >
            {depth === 0 && (
              <button
                type="button"
                onClick={() => setShowAllReplies((current) => !current)}
                className="my-1 flex cursor-pointer items-center gap-1.5 self-start rounded-xl bg-subtle px-3 py-1 text-xs font-semibold text-stone-700 transition-colors hover:bg-[#e4dfd4] dark:text-stone-300 dark:hover:bg-white/[0.12]"
                aria-expanded={showAllReplies}
              >
                {showAllReplies
                  ? t('forum.hideReplies', 'Ocultar respuestas')
                  : t('forum.replyCount', {
                      count: replyCount,
                      defaultValue: '{{count}} respuestas',
                    })}
                <ChevronDown
                  size={13}
                  strokeWidth={2.5}
                  className={`transition-transform ${showAllReplies ? 'rotate-180' : ''}`}
                />
              </button>
            )}
            {visibleReplies.map((reply) => (
              <CommentItem
                key={reply.id}
                node={reply}
                pin={pin}
                depth={1}
                replyingToId={replyingToId}
                setReplyingToId={setReplyingToId}
                replyText={replyText}
                setReplyText={setReplyText}
                isSubmitting={isSubmitting}
                onAddReply={onAddReply}
                onDeleteComment={onDeleteComment}
                onUserClick={onUserClick}
                onReport={onReport}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
