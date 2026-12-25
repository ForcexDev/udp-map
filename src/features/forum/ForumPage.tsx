import { localizedName } from '@/shared/utils/localized'
import { useEffect, useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  BadgeCheck,
  Check,
  ChevronDown,
  MessageSquare,
  MessagesSquare,
  Pin,
  Plus,
  Search,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react'
import { useFaculties } from '@/shared/data/facultyStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { useGuard } from '@/features/auth/useGuard'
import { useThreads, useVoteThread, useUserVoteOnThread } from './useForum'
import { CreateThreadModal } from './CreateThreadModal'
import { ThreadDetailModal } from './ThreadDetailModal'
import { Dialog } from '@/shared/ui/Dialog'
import type { Faculty, ForumThread } from '@/shared/types/database'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { relativeTime } from '@/shared/utils/datetime'
import './forum.css'

/** Acorta «Facultad de ...» solo en navegación para evitar nombres truncados. */
function shortFacultyName(faculty: Faculty, language: string): string {
  return localizedName(faculty, language).replace(/^Facultad de |^Faculty of /, '')
}

function formatRelTime(iso: string): string {
  const rel = relativeTime(iso)
  if (rel.value === 0) return 'Ahora'
  const unit = rel.unit === 'day' ? 'd' : rel.unit === 'hour' ? 'h' : 'min'
  return `hace ${rel.value} ${unit}`
}

function ThreadRow({
  thread,
  showFaculty,
  onSelect,
}: {
  thread: ForumThread
  showFaculty: boolean
  onSelect: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const user = useAuthStore((s) => s.user)
  const role = useAuthStore((s) => s.role)
  const showToast = useUIStore((s) => s.showToast)
  const openLoginModal = useUIStore((s) => s.openLoginModal)

  const voteMutation = useVoteThread()
  const { data: userVote = null } = useUserVoteOnThread(thread.id)

  const handleVote = (e: React.MouseEvent, val: 1 | -1) => {
    e.stopPropagation()
    if (voteMutation.isPending) return
    if (!user || role === 'guest') {
      showToast(t('auth.loginRequired', 'Debes iniciar sesión con tu correo UDP'))
      openLoginModal()
      return
    }
    voteMutation.mutate({ threadId: thread.id, value: val })
  }

  const faculty = faculties.find((f) => f.id === thread.faculty_id)
  const authorLabel = thread.is_official
    ? thread.official_entity_name || t('pin.officialEntityDefault', 'Administración UDP')
    : thread.author_name || 'Estudiante UDP'

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onSelect(thread.id)}
      onKeyDown={(e) => {
        // Solo la fila: Enter/Espacio en los botones de voto no debe abrir el hilo.
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onSelect(thread.id)
        }
      }}
      className="forum-row -mx-3 flex cursor-pointer flex-col gap-2 rounded-2xl px-3 py-5 text-left sm:-mx-4 sm:px-4"
    >
      {/* Autor + fecha + indicador discreto de fijado */}
      <div className="flex min-w-0 items-center gap-2">
        <UserAvatar
          name={thread.author_name}
          src={
            thread.author_avatar_url ||
            (user && user.id === thread.author_id ? user.avatarUrl : null)
          }
          className="h-6 w-6 shrink-0 text-[24px]"
        />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12.5px] leading-tight">
          <span className="inline-flex min-w-0 items-center gap-1 font-semibold text-[var(--forum-ink)]">
            <span className="truncate">{authorLabel}</span>
            {thread.is_official && (
              <BadgeCheck
                size={13}
                className="shrink-0 text-blue-500"
                aria-label={t('forum.official', 'Oficial')}
              />
            )}
          </span>
          <span className="forum-quiet" aria-hidden>
            ·
          </span>
          <span className="forum-quiet tabular-nums">{formatRelTime(thread.created_at)}</span>
          {showFaculty && faculty && (
            <>
              <span className="forum-quiet" aria-hidden>
                ·
              </span>
              <span className="forum-quiet truncate">{shortFacultyName(faculty, i18n.language)}</span>
            </>
          )}
        </div>
        {thread.is_pinned && (
          <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-semibold text-[var(--forum-red)]">
            <Pin size={12} strokeWidth={2.2} aria-hidden />
            {t('forum.pinned', 'Fijado')}
          </span>
        )}
      </div>

      {/* Título y extracto */}
      <div className="space-y-1 pl-8">
        <h3 className="m-0 line-clamp-2 text-[16px] font-semibold leading-snug tracking-[-0.02em] text-[var(--forum-ink)]">
          {thread.title}
        </h3>
        {thread.content && (
          <p className="forum-quiet m-0 line-clamp-2 text-[14px] leading-relaxed">
            {thread.content}
          </p>
        )}

        {/* Etiquetas ligeras en línea (sin sopa de chips con borde) */}
        {thread.tags.length > 0 && (
          <p className="forum-quiet m-0 pt-0.5 text-[12px] font-medium opacity-85">
            {thread.tags.map((tag) => `#${tag}`).join('  ')}
          </p>
        )}

        {/* Acciones minimalistas */}
        <div
          role="group"
          aria-label={t('forum.voteGroup', 'Votar hilo')}
          onClick={(e) => e.stopPropagation()}
          className="flex items-center gap-1 pt-1.5"
        >
          <button
            type="button"
            onClick={(e) => handleVote(e, 1)}
            aria-pressed={userVote === 1}
            aria-label={t('forum.voteUp', 'Votar a favor')}
            disabled={voteMutation.isPending}
            className={`ui-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold transition-colors ${
              userVote === 1
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                : 'forum-quiet hover:bg-[var(--forum-wash)] hover:text-[var(--forum-ink)]'
            }`}
          >
            <ThumbsUp size={13} strokeWidth={2} aria-hidden="true" />
            <span className="tabular-nums">{thread.votes_up}</span>
          </button>

          <button
            type="button"
            onClick={(e) => handleVote(e, -1)}
            aria-pressed={userVote === -1}
            aria-label={t('forum.voteDown', 'Votar en contra')}
            disabled={voteMutation.isPending}
            className={`ui-press inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-semibold transition-colors ${
              userVote === -1
                ? 'bg-[var(--forum-red-soft)] text-[var(--forum-red)]'
                : 'forum-quiet hover:bg-[var(--forum-wash)] hover:text-[var(--forum-ink)]'
            }`}
          >
            <ThumbsDown size={13} strokeWidth={2} aria-hidden="true" />
            <span className="tabular-nums">{thread.votes_down}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSelect(thread.id)
            }}
            className="forum-quiet ui-press ml-1 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium transition-colors hover:bg-[var(--forum-wash)] hover:text-[var(--forum-ink)]"
          >
            <MessageSquare size={13} strokeWidth={2} aria-hidden="true" />
            <span className="tabular-nums">{thread.comment_count ?? 0}</span>
            <span className="hidden sm:inline">
              {t('forum.repliesWord', 'respuestas')}
            </span>
          </button>
        </div>
      </div>
    </article>
  )
}

export function ForumPage() {
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const guard = useGuard()
  const showToast = useUIStore((s) => s.showToast)
  const [searchParams, setSearchParams] = useSearchParams()

  const [activeFacultyId, setActiveFacultyId] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<'recent' | 'top'>('recent')
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [channelDrawerOpen, setChannelDrawerOpen] = useState(false)
  const [channelSearch, setChannelSearch] = useState('')
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(() =>
    searchParams.get('thread'),
  )

  const [lastVisitedMap, setLastVisitedMap] = useState<Record<string, string>>(() => {
    try {
      const saved = localStorage.getItem('udp_map_forum_last_visited')
      return saved ? (JSON.parse(saved) as Record<string, string>) : {}
    } catch {
      return {}
    }
  })

  useEffect(() => {
    const linkedThread = searchParams.get('thread')
    if (linkedThread) setSelectedThreadId(linkedThread)
  }, [searchParams])

  const markChannelVisited = (channelId: string | null) => {
    const key = channelId || 'general'
    const nowIso = new Date().toISOString()
    setLastVisitedMap((prev) => {
      const next = { ...prev, [key]: nowIso }
      try {
        localStorage.setItem('udp_map_forum_last_visited', JSON.stringify(next))
      } catch (err) {
        void err
      }
      return next
    })
  }

  useEffect(() => {
    markChannelVisited(activeFacultyId)
  }, [activeFacultyId])

  const closeThread = () => {
    setSelectedThreadId(null)
    if (searchParams.has('thread')) {
      const next = new URLSearchParams(searchParams)
      next.delete('thread')
      setSearchParams(next, { replace: true })
    }
  }

  const { data: allRecentThreads = [] } = useThreads(null, 'recent')
  const { data: threads = [], isLoading, error } = useThreads(activeFacultyId, sortBy)

  const recentActivityMap = useMemo(() => {
    const map: Record<string, boolean> = {}
    const latestThreadByChannel: Record<string, string> = {}

    allRecentThreads.forEach((th) => {
      const key = th.faculty_id || 'general'
      if (
        !latestThreadByChannel[key] ||
        new Date(th.created_at) > new Date(latestThreadByChannel[key])
      ) {
        latestThreadByChannel[key] = th.created_at
      }
    })

    const currentActiveKey = activeFacultyId || 'general'
    Object.keys(latestThreadByChannel).forEach((key) => {
      const threadTime = new Date(latestThreadByChannel[key]).getTime()
      const visitedTime = lastVisitedMap[key] ? new Date(lastVisitedMap[key]).getTime() : 0
      if (threadTime > visitedTime && currentActiveKey !== key) {
        map[key] = true
      }
    })

    return map
  }, [allRecentThreads, lastVisitedMap, activeFacultyId])

  const handleCreateClick = () => {
    if (!guard('forum.post')) return
    setCreateModalOpen(true)
  }

  const filteredFaculties = useMemo(() => {
    if (!channelSearch.trim()) return faculties
    const query = channelSearch.toLowerCase()
    return faculties.filter((f) => localizedName(f, i18n.language).toLowerCase().includes(query))
  }, [faculties, channelSearch, i18n.language])

  const activeFaculty = activeFacultyId
    ? faculties.find((f) => f.id === activeFacultyId) ?? null
    : null
  const activeChannelName = activeFaculty
    ? shortFacultyName(activeFaculty, i18n.language)
    : t('forum.generalTab', 'Tablón General')
  const activeFullName = activeFaculty
    ? localizedName(activeFaculty, i18n.language)
    : t('forum.generalTab', 'Tablón General')

  return (
    <div className="forum-shell flex h-full w-full flex-col overflow-hidden pt-safe lg:flex-row">
      {/* Rail lateral editorial en escritorio (nombres cortos, sin iconos repetidos ni flechas) */}
      <aside className="forum-line hidden w-[256px] shrink-0 flex-col border-r px-3.5 pb-4 pt-7 lg:flex">
        <span className="forum-label mb-3 px-3">{t('forum.channels', 'Canales')}</span>
        <nav
          aria-label={t('forum.channels', 'Canales')}
          className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto no-scrollbar"
        >
          <button
            type="button"
            data-active={activeFacultyId === null || undefined}
            onClick={() => setActiveFacultyId(null)}
            className="forum-nav-item flex h-9 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-left text-[13.5px] font-medium"
          >
            <span className="truncate">{t('forum.generalTab', 'Tablón General')}</span>
            {recentActivityMap['general'] && activeFacultyId !== null && (
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--forum-red)]"
                title="Publicaciones recientes"
              />
            )}
          </button>

          <div className="forum-line my-2 border-t" aria-hidden />

          {faculties.map((f) => {
            const isActive = activeFacultyId === f.id
            return (
              <button
                key={f.id}
                type="button"
                data-active={isActive || undefined}
                onClick={() => setActiveFacultyId(f.id)}
                className="forum-nav-item flex h-9 shrink-0 cursor-pointer items-center justify-between gap-2 rounded-xl px-3 text-left text-[13.5px] font-medium"
              >
                <span className="truncate">{shortFacultyName(f, i18n.language)}</span>
                {recentActivityMap[f.id] && !isActive && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--forum-red)]"
                    title="Publicaciones recientes"
                  />
                )}
              </button>
            )
          })}
        </nav>
      </aside>

      {/* Columna principal */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto pb-12">
          <div className="mx-auto w-full max-w-3xl px-5 pt-6 sm:px-8 sm:pt-8">
            {/* Cabecera limpia compartida con Avisos y /admin */}
            <header className="forum-line mb-1 border-b">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {/* En móvil el título usa todo el ancho para no recortar nombres */}
                  <button
                    type="button"
                    onClick={() => setChannelDrawerOpen(true)}
                    aria-haspopup="dialog"
                    className="group -ml-1.5 flex max-w-full cursor-pointer items-center gap-1.5 rounded-xl px-1.5 py-0.5 text-left transition-colors hover:bg-[var(--forum-wash)] lg:hidden"
                  >
                    <h1 className="forum-heading m-0 text-[1.6rem] leading-tight">
                      {activeChannelName}
                    </h1>
                    {recentActivityMap[activeFacultyId || 'general'] && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-[var(--forum-red)]"
                        title="Hilo nuevo reciente"
                      />
                    )}
                    <ChevronDown size={18} className="forum-quiet shrink-0" aria-hidden />
                  </button>

                  <h1 className="forum-heading m-0 hidden text-[clamp(1.75rem,3vw,2.15rem)] lg:block">
                    {activeFullName}
                  </h1>

                  <p className="forum-quiet mt-1.5 max-w-[54ch] text-[14px] leading-relaxed">
                    {t('forum.desc', 'Foro comunitario para debatir, informar y consultar.')}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCreateClick}
                  className="forum-btn-primary ui-press hidden h-10 shrink-0 cursor-pointer items-center gap-1.5 px-4 text-[13px] lg:inline-flex"
                >
                  <Plus size={15} strokeWidth={2.2} aria-hidden />
                  <span>{t('forum.createThread', 'Crear hilo')}</span>
                </button>
              </div>

              {/* Pestañas de orden + botón móvil en la misma fila */}
              <div className="-mb-px mt-3.5 flex items-end justify-between gap-3">
                <div
                  role="group"
                  aria-label={t('forum.sortLabel', 'Ordenar hilos')}
                  className="flex items-center gap-5 sm:gap-6"
                >
                  <button
                    type="button"
                    aria-pressed={sortBy === 'recent'}
                    onClick={() => setSortBy('recent')}
                    className="forum-tab"
                  >
                    {t('forum.sortByRecent', 'Más recientes')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={sortBy === 'top'}
                    onClick={() => setSortBy('top')}
                    className="forum-tab"
                  >
                    {t('forum.sortByTop', 'Más votados')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCreateClick}
                  className="forum-btn-primary ui-press mb-2 inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 px-3.5 text-[12.5px] lg:hidden"
                >
                  <Plus size={14} strokeWidth={2.2} aria-hidden />
                  <span>{t('forum.createThread', 'Crear hilo')}</span>
                </button>
              </div>
            </header>

            {/* Listado abierto separado por líneas finas */}
            {isLoading ? (
              <div className="forum-quiet flex h-56 items-center justify-center text-sm font-medium">
                {t('common.loading')}
              </div>
            ) : error ? (
              <div className="flex h-56 items-center justify-center text-sm font-medium text-[var(--forum-red)]">
                {t('common.error')}
              </div>
            ) : threads.length === 0 ? (
              <div className="mx-auto mt-10 flex max-w-sm flex-col items-center gap-2 py-12 text-center">
                <MessagesSquare
                  size={34}
                  strokeWidth={1.4}
                  className="forum-quiet opacity-50"
                  aria-hidden
                />
                <h3 className="m-0 mt-2 text-base font-semibold tracking-[-0.015em]">
                  {t('forum.noThreadsTitle', 'No hay hilos aún')}
                </h3>
                <p className="forum-quiet m-0 text-sm leading-relaxed">
                  {t(
                    'forum.noThreadsDesc',
                    '¡Sé el primero en iniciar la conversación publicando una pregunta o anuncio!',
                  )}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--forum-line)]">
                {threads.map((thread) => (
                  <ThreadRow
                    key={thread.id}
                    thread={thread}
                    showFaculty={activeFacultyId === null}
                    onSelect={setSelectedThreadId}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── MODALES ── */}
      <CreateThreadModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        defaultFacultyId={activeFacultyId}
        onCreated={(newThread) => {
          const targetFaculty = newThread.faculty_id
          markChannelVisited(targetFaculty)
          setActiveFacultyId(targetFaculty)
          setSelectedThreadId(newThread.id)
          const targetName = targetFaculty
            ? (faculties.find((f) => f.id === targetFaculty)?.name ?? 'Facultad')
            : t('forum.generalTab', 'Tablón General')
          showToast(`Hilo publicado exitosamente en ${targetName}`)
        }}
      />
      {selectedThreadId && <ThreadDetailModal threadId={selectedThreadId} onClose={closeThread} />}

      {/* Selector de canales en móvil */}
      <Dialog
        open={channelDrawerOpen}
        onOpenChange={setChannelDrawerOpen}
        title={t('forum.selectChannel', 'Canales')}
        contentClassName="forum-shell !bg-[var(--forum-paper)] !border-[var(--forum-line)] flex flex-col max-h-[85dvh] sm:max-w-md rounded-3xl"
      >
        <div className="flex flex-col gap-3">
          <div className="relative flex items-center">
            <Search
              size={15}
              className="forum-quiet pointer-events-none absolute left-3.5"
              aria-hidden="true"
            />
            <input
              type="text"
              value={channelSearch}
              onChange={(e) => setChannelSearch(e.target.value)}
              placeholder={t('map.searchFaculty', 'Buscar facultad…')}
              aria-label={t('map.searchFaculty', 'Buscar facultad…')}
              className="forum-input h-10 rounded-full pl-10 pr-4 text-[13px]"
            />
          </div>

          <ul className="m-0 flex max-h-[55dvh] list-none flex-col divide-y divide-[var(--forum-line)] overflow-y-auto p-0">
            <li>
              <button
                type="button"
                onClick={() => {
                  setActiveFacultyId(null)
                  setChannelDrawerOpen(false)
                }}
                className="forum-row flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-3 text-left text-[14.5px]"
              >
                <span className={activeFacultyId === null ? 'font-semibold' : 'font-medium'}>
                  {t('forum.generalTab', 'Tablón General')}
                </span>
                <span className="flex items-center gap-2">
                  {recentActivityMap['general'] && activeFacultyId !== null && (
                    <span className="h-2 w-2 rounded-full bg-[var(--forum-red)]" />
                  )}
                  {activeFacultyId === null && (
                    <Check size={16} className="text-[var(--forum-red)]" aria-hidden />
                  )}
                </span>
              </button>
            </li>

            {filteredFaculties.map((f: Faculty) => {
              const isActive = activeFacultyId === f.id
              const hasNew = recentActivityMap[f.id]
              return (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFacultyId(f.id)
                      setChannelDrawerOpen(false)
                    }}
                    className="forum-row flex w-full cursor-pointer items-center justify-between gap-2 px-2 py-3 text-left text-[14.5px]"
                  >
                    <span className={`truncate ${isActive ? 'font-semibold' : 'font-medium'}`}>
                      {shortFacultyName(f, i18n.language)}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {hasNew && !isActive && (
                        <span className="h-2 w-2 rounded-full bg-[var(--forum-red)]" />
                      )}
                      {isActive && (
                        <Check size={16} className="text-[var(--forum-red)]" aria-hidden />
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </Dialog>
    </div>
  )
}
