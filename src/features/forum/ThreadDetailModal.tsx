import { localizedName } from '@/shared/utils/localized'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BadgeCheck,
  Flag,
  Pin as PinIcon,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react'
import { Dialog } from '@/shared/ui/Dialog'
import '@/features/map/walkthrough.css'
import { SadDogArt } from '@/features/map/WelcomeArt'
import { PublicProfileModal } from '@/features/profile/PublicProfileModal'
import { useAuthStore } from '@/features/auth/authStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { relativeTime } from '@/shared/utils/datetime'
import { FACULTIES } from '@/shared/data/campusData'
import {
  useComments,
  useCreateComment,
  useDeleteComment,
  useDeleteThread,
  useThread,
  useTogglePinThread,
  useUserVoteOnThread,
  useVoteThread,
} from './useForum'
import { buildCommentTree, buildReplyContent } from '@/shared/utils/comments'
import { CommentItem } from '@/shared/ui/CommentItem'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { ReportContentDialog, type ReportTarget } from '@/features/moderation/ReportContentDialog'
import './forum.css'

interface ThreadDetailModalProps {
  threadId: string | null
  onClose: () => void
}

export function ThreadDetailModal({ threadId, onClose }: ThreadDetailModalProps) {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const showToast = useUIStore((s) => s.showToast)
  const openLoginModal = useUIStore((s) => s.openLoginModal)

  const { data: thread, isLoading: isLoadingThread } = useThread(threadId || '')
  const { data: comments = [], isLoading: isLoadingComments } = useComments(threadId || '')

  const createCommentMutation = useCreateComment()
  const deleteCommentMutation = useDeleteComment()
  const deleteThreadMutation = useDeleteThread()
  const togglePinMutation = useTogglePinThread()
  const voteMutation = useVoteThread()
  const { data: userVote = null } = useUserVoteOnThread(threadId || '')

  const [newCommentText, setNewCommentText] = useState('')
  const [replyingToId, setReplyingToId] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')
  const [profileId, setProfileId] = useState<string | null>(null)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)

  if (!threadId) return null

  const isModerator = role === 'admin' || role === 'moderator'
  const isOwner = thread && user && thread.author_id === user.id
  const faculty = thread ? FACULTIES.find((f) => f.id === thread.faculty_id) : null
  const relTime = thread ? relativeTime(thread.created_at) : null

  const handleVote = (val: 1 | -1) => {
    if (!user || role === 'guest') {
      showToast(t('auth.loginRequired', 'Debes iniciar sesión con tu correo UDP'))
      openLoginModal()
      return
    }
    if (voteMutation.isPending) return
    voteMutation.mutate({ threadId, value: val })
  }

  const handlePinToggle = () => {
    if (!thread) return
    togglePinMutation.mutate(
      { threadId: thread.id, isPinned: !thread.is_pinned },
      {
        onSuccess: () => {
          showToast(
            thread.is_pinned
              ? t('forum.threadUnpinned', 'Hilo desfijado')
              : t('forum.threadPinned', 'Hilo fijado al inicio'),
          )
        },
      },
    )
  }

  const handleDeleteThread = () => {
    if (!thread) return
    if (
      window.confirm(
        t('forum.confirmDeleteThread', '¿Estás seguro de que quieres eliminar este hilo?'),
      )
    ) {
      deleteThreadMutation.mutate(thread.id, {
        onSuccess: () => {
          showToast(t('forum.threadDeleted', 'Hilo eliminado correctamente'))
          onClose()
        },
      })
    }
  }

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || role === 'guest') {
      showToast(t('auth.loginToComment', 'Debes iniciar sesión para comentar'))
      openLoginModal()
      return
    }
    if (!newCommentText.trim() || createCommentMutation.isPending) return

    createCommentMutation.mutate(
      {
        threadId,
        parentCommentId: null,
        content: newCommentText.trim(),
        authorId: user.id,
        authorName: user.name,
        authorAvatarUrl: user.avatarUrl,
      },
      {
        onSuccess: () => {
          setNewCommentText('')
        },
      },
    )
  }

  const handleAddReply = (parentId: string, authorName?: string | null) => {
    if (!user || role === 'guest') {
      showToast(t('auth.loginToReply', 'Debes iniciar sesión para responder'))
      openLoginModal()
      return
    }
    if (!replyText.trim() || createCommentMutation.isPending) return

    createCommentMutation.mutate(
      {
        threadId,
        parentCommentId: parentId,
        content: buildReplyContent(replyText, authorName),
        authorId: user.id,
        authorName: user.name,
        authorAvatarUrl: user.avatarUrl,
      },
      {
        onSuccess: () => {
          setReplyText('')
          setReplyingToId(null)
        },
      },
    )
  }

  const handleDeleteComment = (commentId: string) => {
    if (window.confirm(t('forum.confirmDeleteComment', '¿Quieres eliminar este comentario?'))) {
      deleteCommentMutation.mutate({ commentId, threadId })
    }
  }

  const commentTree = buildCommentTree(comments)

  return (
    <Dialog
      open={true}
      onOpenChange={(o) => !o && onClose()}
      title={t('forum.threadDetail', 'Hilo')}
      contentClassName="forum-shell !bg-[var(--forum-paper)] !border-[var(--forum-line)] sm:max-w-xl flex flex-col !overflow-hidden max-sm:!inset-0 max-sm:!left-0 max-sm:!top-0 max-sm:!h-[100dvh] max-sm:!max-h-[100dvh] max-sm:!w-full max-sm:!max-w-none max-sm:!translate-x-0 max-sm:!translate-y-0 max-sm:!rounded-none max-sm:!border-0 max-sm:!pt-[max(1.25rem,env(safe-area-inset-top))] sm:h-[660px] sm:max-h-[85dvh] sm:!rounded-3xl"
    >
      {isLoadingThread && !thread ? (
        <div className="forum-quiet flex h-48 items-center justify-center text-sm font-medium">
          {t('common.loading')}
        </div>
      ) : !thread ? (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <div className="about-sheet mx-auto w-full max-w-[190px] !bg-transparent">
            <SadDogArt />
          </div>
          <div className="space-y-1">
            <p className="m-0 text-[16px] font-semibold text-[var(--forum-ink)]">
              {t('forum.threadUnavailableTitle', 'Hilo no disponible')}
            </p>
            <p className="forum-quiet m-0 max-w-xs text-[13.5px] leading-relaxed">
              {t('forum.threadUnavailableDesc', 'Este hilo fue eliminado o ya no existe.')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="forum-btn-ghost ui-press mt-2 h-9 cursor-pointer px-5 text-[13px]"
          >
            {t('common.close', 'Cerrar')}
          </button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="-mx-6 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 pb-8">
              {/* Autor + acciones circulares discretas (igual que Avisos) */}
              <div className="forum-line flex items-center justify-between gap-2 border-b pb-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <UserAvatar
                    name={thread.author_name}
                    src={
                      thread.author_avatar_url ||
                      (user && user.id === thread.author_id ? user.avatarUrl : null)
                    }
                    className="h-9 w-9 shrink-0 cursor-pointer text-[36px]"
                    onClick={() => thread.author_id && setProfileId(thread.author_id)}
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => thread.author_id && setProfileId(thread.author_id)}
                      className="flex max-w-full cursor-pointer items-center gap-1 text-left text-[14px] font-semibold leading-tight text-[var(--forum-ink)] hover:underline"
                    >
                      <span className="truncate">
                        {thread.is_official
                          ? thread.official_entity_name ||
                            t('pin.officialEntityDefault', 'Administración UDP')
                          : thread.author_name || 'Estudiante UDP'}
                      </span>
                      {thread.is_official && (
                        <BadgeCheck
                          size={14}
                          className="shrink-0 text-blue-500"
                          aria-label={t('forum.official', 'Oficial')}
                        />
                      )}
                    </button>
                    <p className="forum-quiet m-0 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-tight">
                      <span className="tabular-nums">
                        {relTime
                          ? relTime.value === 0
                            ? 'Ahora'
                            : `hace ${relTime.value} ${relTime.unit === 'day' ? 'd' : relTime.unit === 'hour' ? 'h' : 'min'}`
                          : ''}
                      </span>
                      <span aria-hidden>·</span>
                      <span className="font-medium text-[var(--forum-red)]">
                        {faculty
                          ? localizedName(faculty, i18n.language).replace(
                              /^Facultad de |^Faculty of /,
                              '',
                            )
                          : t('forum.general', 'General')}
                      </span>
                      {thread.is_pinned && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--forum-red)]">
                            <PinIcon size={11} aria-hidden />
                            {t('forum.pinned', 'Fijado')}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center">
                  {user && !isOwner && role !== 'guest' && (
                    <button
                      type="button"
                      onClick={() => setReportTarget({ type: 'forum_thread', id: thread.id })}
                      className="forum-icon-btn !h-9 !w-9 ui-press hover:!text-[var(--forum-red)]"
                      title={t('forum.reportThread', 'Reportar hilo')}
                      aria-label={t('forum.reportThread', 'Reportar hilo')}
                    >
                      <Flag size={16} strokeWidth={1.85} aria-hidden="true" />
                    </button>
                  )}
                  {isModerator && (
                    <button
                      type="button"
                      onClick={handlePinToggle}
                      className={`forum-icon-btn !h-9 !w-9 ui-press ${
                        thread.is_pinned ? '!text-[var(--forum-red)]' : ''
                      }`}
                      title={
                        thread.is_pinned ? t('forum.unpin', 'Desfijar') : t('forum.pin', 'Fijar')
                      }
                      aria-label={
                        thread.is_pinned ? t('forum.unpin', 'Desfijar') : t('forum.pin', 'Fijar')
                      }
                      aria-pressed={thread.is_pinned}
                    >
                      <PinIcon size={16} strokeWidth={thread.is_pinned ? 2.2 : 1.85} aria-hidden="true" />
                    </button>
                  )}
                  {(isOwner || isModerator) && (
                    <button
                      type="button"
                      onClick={handleDeleteThread}
                      className="forum-icon-btn !h-9 !w-9 ui-press hover:!text-[var(--forum-red)]"
                      title={t('common.delete', 'Eliminar')}
                      aria-label={t('common.delete', 'Eliminar')}
                    >
                      <Trash2 size={16} strokeWidth={1.85} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {/* Contenido directo sobre el papel (sin caja anidada) */}
              <div className="space-y-3">
                <h2 className="forum-heading m-0 text-[1.25rem] sm:text-[1.35rem]">
                  {thread.title}
                </h2>
                {thread.content && (
                  <p className="m-0 max-w-[65ch] whitespace-pre-line text-[14.5px] leading-relaxed text-[var(--forum-ink)] opacity-90">
                    {thread.content}
                  </p>
                )}
                {thread.tags.length > 0 && (
                  <p className="forum-quiet m-0 text-[12.5px] font-medium">
                    {thread.tags.map((tag) => `#${tag}`).join('  ')}
                  </p>
                )}
              </div>

              {/* Votos ligeros */}
              <div
                role="group"
                aria-label={t('forum.voteGroup', 'Votar hilo')}
                className="flex items-center gap-1.5"
              >
                <button
                  type="button"
                  onClick={() => handleVote(1)}
                  aria-pressed={userVote === 1}
                  disabled={voteMutation.isPending}
                  className={`ui-press inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
                    userVote === 1
                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                      : 'bg-[var(--forum-wash)] text-[var(--forum-quiet)] hover:text-[var(--forum-ink)]'
                  }`}
                >
                  <ThumbsUp size={14} strokeWidth={2} aria-hidden />
                  <span className="tabular-nums">{thread.votes_up}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleVote(-1)}
                  aria-pressed={userVote === -1}
                  disabled={voteMutation.isPending}
                  className={`ui-press inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
                    userVote === -1
                      ? 'bg-[var(--forum-red-soft)] text-[var(--forum-red)]'
                      : 'bg-[var(--forum-wash)] text-[var(--forum-quiet)] hover:text-[var(--forum-ink)]'
                  }`}
                >
                  <ThumbsDown size={14} strokeWidth={2} aria-hidden />
                  <span className="tabular-nums">{thread.votes_down}</span>
                </button>
              </div>

              {/* Comentarios */}
              <div className="forum-line flex flex-col gap-3 border-t pt-4">
                <h3 className="m-0 text-[15px] font-semibold tracking-[-0.015em] text-[var(--forum-ink)]">
                  {t('forum.repliesCount', {
                    defaultValue: 'Comentarios ({{count}})',
                    count: comments.length,
                  })}
                </h3>

                {isLoadingComments ? (
                  <div className="forum-quiet py-6 text-center text-xs font-medium">
                    {t('common.loading')}
                  </div>
                ) : commentTree.length === 0 ? (
                  <p className="forum-quiet py-6 text-center text-sm">
                    {t('forum.noComments', 'Sé el primero en comentar...')}
                  </p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {commentTree.map((node) => (
                      <CommentItem
                        key={node.id}
                        node={node}
                        depth={0}
                        replyingToId={replyingToId}
                        setReplyingToId={setReplyingToId}
                        replyText={replyText}
                        setReplyText={setReplyText}
                        isSubmitting={createCommentMutation.isPending}
                        onAddReply={handleAddReply}
                        onDeleteComment={handleDeleteComment}
                        onUserClick={setProfileId}
                        onReport={(id) => setReportTarget({ type: 'forum_comment', id })}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Barra de respuesta fija (sin esquinas recortadas en móvil) */}
            <form
              onSubmit={handleAddComment}
              className="forum-line -mx-6 -mb-6 mt-auto flex shrink-0 items-center gap-2 border-t bg-[var(--forum-paper)] px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-b-3xl sm:px-6 sm:pb-4"
            >
              <input
                type="text"
                value={newCommentText}
                onChange={(e) => setNewCommentText(e.target.value)}
                placeholder={t('forum.addCommentPlaceholder', 'Escribe un comentario...')}
                aria-label={t('forum.addCommentPlaceholder', 'Escribe un comentario...')}
                className="forum-input h-10 min-w-0 flex-1 rounded-full px-4 text-[13.5px]"
              />
              <button
                type="submit"
                disabled={createCommentMutation.isPending || !newCommentText.trim()}
                aria-label={t('forum.sendComment', 'Enviar comentario')}
                className="forum-btn-primary ui-press grid h-10 w-10 shrink-0 cursor-pointer place-items-center disabled:opacity-40"
              >
                <Send size={15} aria-hidden="true" />
              </button>
            </form>
          </div>
      )}

      <PublicProfileModal userId={profileId} onClose={() => setProfileId(null)} />
      <ReportContentDialog target={reportTarget} onClose={() => setReportTarget(null)} />
    </Dialog>
  )
}
