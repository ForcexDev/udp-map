import { localizedName } from '@/shared/utils/localized'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BadgeCheck, Send } from 'lucide-react'
import { Dialog } from '@/shared/ui/Dialog'
import { Switch } from '@/shared/ui/Switch'
import { FACULTIES } from '@/shared/data/campusData'
import { useAuthStore } from '@/features/auth/authStore'
import { can } from '@/features/auth/permissions'
import { useCreateThread } from './useForum'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import type { ForumThread } from '@/shared/types/database'
import './forum.css'

interface CreateThreadModalProps {
  open: boolean
  onClose: () => void
  defaultFacultyId: string | null
  onCreated?: (newThread: ForumThread) => void
}

export function CreateThreadModal({
  open,
  onClose,
  defaultFacultyId,
  onCreated,
}: CreateThreadModalProps) {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const canPostOfficial = can(role, 'forum.postOfficial')
  const [error, setError] = useState('')
  const createThreadMutation = useCreateThread()

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [facultyId, setFacultyId] = useState<string | null>(defaultFacultyId)
  const [tagsInput, setTagsInput] = useState('')
  const [isOfficial, setIsOfficial] = useState(false)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')

    if (!user) {
      setError(t('forum.errorLogin', 'Debes iniciar sesión para publicar'))
      return
    }

    if (!title.trim() || !content.trim()) {
      setError(t('forum.errorEmptyFields', 'El título y contenido son obligatorios'))
      return
    }

    const tags = tagsInput
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0)

    createThreadMutation.mutate(
      {
        title: title.trim(),
        content: content.trim(),
        tags,
        facultyId: facultyId === 'general' ? null : facultyId,
        authorId: user.id,
        isOfficial: canPostOfficial && isOfficial,
        officialEntityName:
          canPostOfficial && isOfficial
            ? role === 'moderator'
              ? 'Centro de Alumnos FIC'
              : 'Administración UDP'
            : null,
      },
      {
        onSuccess: (newThread) => {
          setTitle('')
          setContent('')
          setTagsInput('')
          setIsOfficial(false)
          setError('')
          if (newThread && onCreated) {
            onCreated(newThread)
          }
          onClose()
        },
        onError: (err: unknown) => {
          const errorMsg = err instanceof Error ? err.message : 'Ocurrió un error'
          setError(errorMsg || t('common.error', 'Ocurrió un error'))
        },
      },
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t('forum.createThreadTitle', 'Nuevo hilo')}
      description={t(
        'forum.createThreadDesc',
        'Inicia una conversación en tu facultad o en el tablón general.',
      )}
      contentClassName="forum-shell !bg-[var(--forum-paper)] !border-[var(--forum-line)] sm:max-w-lg rounded-3xl"
    >
      <form onSubmit={handleSubmit} className="mt-1 flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[var(--forum-red)]/30 bg-[var(--forum-red-soft)] px-4 py-3 text-xs font-semibold text-[var(--forum-red)]"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <span className="forum-label">{t('forum.threadFaculty', 'Canal')}</span>
          <CustomSelect
            options={[
              { value: 'general', label: t('forum.generalTab', 'Tablón General') },
              ...FACULTIES.map((f) => ({ value: f.id, label: localizedName(f, i18n.language) })),
            ]}
            value={facultyId || 'general'}
            onChange={(val) => setFacultyId(val === 'general' ? null : val)}
            className="w-full"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="forum-title" className="forum-label">
            {t('forum.threadTitle', 'Título')}
          </label>
          <input
            type="text"
            id="forum-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('forum.titlePlaceholder', 'Ej: Dudas con el certamen de Cálculo...')}
            className="forum-input h-11 px-3.5 text-sm font-medium"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="forum-content" className="forum-label">
            {t('forum.threadContent', 'Contenido')}
          </label>
          <textarea
            id="forum-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={t('forum.contentPlaceholder', 'Escribe tu publicación aquí...')}
            rows={4}
            className="forum-input resize-none px-3.5 py-3 text-sm leading-relaxed"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="forum-tags" className="forum-label">
            {t('forum.threadTags', 'Etiquetas (separadas por comas)')}
          </label>
          <input
            type="text"
            id="forum-tags"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder={t('forum.tagsPlaceholder', 'Ej: calculo, certamen, ayuda')}
            className="forum-input h-11 px-3.5 text-sm"
          />
        </div>

        {canPostOfficial && (
          <div className="forum-line flex items-center justify-between gap-4 border-y py-3.5">
            <div className="flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <BadgeCheck size={16} className="shrink-0 text-blue-500" aria-hidden />
                <label
                  htmlFor="forum-official"
                  className="cursor-pointer text-[13.5px] font-semibold text-[var(--forum-ink)]"
                >
                  {t('forum.officialToggle', 'Publicar como Oficial')}
                </label>
              </div>
              <p className="forum-quiet pl-[22px] text-xs leading-snug">
                {t('forum.officialDescription', 'El autor se mostrará como {{entity}}.', {
                  entity: role === 'moderator' ? 'Centro de Alumnos FIC' : 'Administración UDP',
                })}
              </p>
            </div>
            <Switch id="forum-official" checked={isOfficial} onChange={setIsOfficial} tone="blue" />
          </div>
        )}

        <div className="forum-line mt-1 flex items-center justify-end gap-2 border-t pt-4">
          <button
            type="button"
            onClick={onClose}
            className="forum-btn-ghost ui-press h-10 cursor-pointer px-5 text-xs"
          >
            {t('common.cancel', 'Cancelar')}
          </button>
          <button
            type="submit"
            disabled={createThreadMutation.isPending}
            className="forum-btn-primary ui-press inline-flex h-10 cursor-pointer items-center gap-1.5 px-5 text-xs disabled:opacity-50"
          >
            <Send size={13} aria-hidden="true" />
            {createThreadMutation.isPending
              ? t('forum.publishing', 'Publicando...')
              : t('forum.publish', 'Publicar hilo')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
