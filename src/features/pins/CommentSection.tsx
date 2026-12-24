import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Send } from 'lucide-react'
import { useSheetState } from '@/shared/ui/sheetState'
import { useUIStore } from '@/shared/stores/uiStore'
import { useComments } from './useComments'
import { useGuard } from '@/features/auth/useGuard'
import { buildCommentTree, buildReplyContent } from '@/shared/utils/comments'
import { CommentItem } from '@/shared/ui/CommentItem'
import { Spinner } from '@/shared/ui/Spinner'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { PublicProfileModal } from '@/features/profile/PublicProfileModal'
import { ReportContentDialog, type ReportTarget } from '@/features/moderation/ReportContentDialog'

export function CommentSection({ pinId }: { pinId: string }) {
  const { t } = useTranslation()
  const { comments, isLoading, send, remove } = useComments(pinId)
  const guard = useGuard()
  const { expand } = useSheetState()
  const focusCommentsPinId = useUIStore((s) => s.focusCommentsPinId)
  const clearFocusComments = useUIStore((s) => s.clearFocusComments)
  const sectionRef = useRef<HTMLElement>(null)
  const [replyingToId, setReplyingToId] = useState<string | null>(null)

  useEffect(() => {
    if (focusCommentsPinId !== pinId) return
    expand?.()
    // Espera un frame y el despliegue de la hoja para que scrollIntoView apunte a su posición final.
    const timer = window.setTimeout(() => {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      clearFocusComments()
    }, 220)
    return () => window.clearTimeout(timer)
  }, [focusCommentsPinId, pinId, expand, clearFocusComments])
  const [replyText, setReplyText] = useState('')
  // select('*') solo incluye la columna después de aplicar la migración manual.
  const supportsReplies = comments.some(
    (c) => !c.id.startsWith('optimistic-') && 'parent_comment_id' in c,
  )
  const tree = buildCommentTree(
    comments.map((c) => ({
      ...c,
      content: c.body,
      parent_comment_id: c.parent_comment_id ?? null,
    })),
  )
  const [body, setBody] = useState('')
  const [commentToDelete, setCommentToDelete] = useState<string | null>(null)
  const [profileId, setProfileId] = useState<string | null>(null)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null)

  const submit = (parentId?: string, name?: string | null) => {
    const text = parentId ? buildReplyContent(replyText, name) : body.trim()
    if (!text) return
    if (!guard('pin.comment')) return
    send.mutate(
      { body: text, parentId },
      {
        onSuccess: () => {
          if (parentId) {
            setReplyText('')
            setReplyingToId(null)
          } else setBody('')
        },
      },
    )
  }

  return (
    <section
      ref={sectionRef}
      aria-label={t('comments.title')}
      className="scroll-mt-4"
      onClickCapture={expand}
      onFocusCapture={(e) => {
        if (e.target.matches('input,textarea')) expand?.()
      }}
    >
      <h3 className="mb-3 text-[17px] font-bold text-neutral-900 dark:text-neutral-100">
        {t('comments.title')} ({comments.length})
      </h3>

      {isLoading ? (
        <Spinner className="mx-auto my-4 text-udp-600" />
      ) : comments.length === 0 ? (
        <p className="my-3 text-sm text-neutral-500">{t('comments.empty')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {tree.map((node) => (
            <CommentItem
              key={node.id}
              node={node}
              pin
              replyingToId={replyingToId}
              setReplyingToId={setReplyingToId}
              replyText={replyText}
              setReplyText={setReplyText}
              isSubmitting={send.isPending}
              onAddReply={supportsReplies ? submit : undefined}
              onDeleteComment={setCommentToDelete}
              onUserClick={setProfileId}
              onReport={(id) => setReportTarget({ type: 'pin_comment', id })}
            />
          ))}
        </div>
      )}
      {send.isError && (
        <p role="alert" className="text-sm text-brand">
          {t('comments.failed')}
        </p>
      )}

      <form
        className="mt-3 flex items-center gap-2 border-t border-warm pt-3.5"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <input
          value={body}
          disabled={send.isPending}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t('comments.placeholder')}
          aria-label={t('comments.placeholder')}
          maxLength={400}
          className="h-10 min-w-0 flex-1 rounded-2xl border border-warm bg-card px-3.5 text-sm font-medium text-stone-900 focus:border-brand dark:text-stone-100"
        />
        <button
          type="submit"
          disabled={!body.trim() || send.isPending}
          aria-label={t('comments.send')}
          className="ui-press flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-white transition-colors hover:bg-brand-dark disabled:opacity-50"
        >
          <Send size={16} aria-hidden="true" />
        </button>
      </form>

      <ConfirmDialog
        open={!!commentToDelete}
        onOpenChange={(open) => !open && setCommentToDelete(null)}
        title={t('pin.confirmDeleteComment', '¿Eliminar comentario?')}
        description={t('pin.confirmDeleteCommentDesc', 'Esta acción no se puede deshacer.')}
        confirmText={t('common.delete', 'Eliminar')}
        onConfirm={() => commentToDelete && remove.mutate(commentToDelete)}
      />

      <PublicProfileModal userId={profileId} onClose={() => setProfileId(null)} />
      <ReportContentDialog target={reportTarget} onClose={() => setReportTarget(null)} />
    </section>
  )
}
