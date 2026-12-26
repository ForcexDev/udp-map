import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronDown,
  Circle,
  Ellipsis,
  MailOpen,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import type { AppNotification, NotificationCategory } from '@/shared/types/database'
import { useAuthStore } from '@/features/auth/authStore'
import { useUIStore } from '@/shared/stores/uiStore'
import { fetchPublicProfiles, type PublicProfile } from '@/shared/lib/publicProfiles'
import { useNowTick } from '@/shared/lib/useNowTick'
import { relativeTime, relativeTimeKey } from '@/shared/utils/datetime'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { AboutDogArt } from '@/features/map/WelcomeArt'
import {
  useSetNotificationRead,
  useMarkAllNotificationsRead,
  useDeleteNotification,
  useDeleteAllNotifications,
  useNotifications,
} from './useNotifications'
import { groupNotifications, notificationLook } from './notificationMeta'
import { PushCard } from './PushCard'
import { NotificationPreferences } from './NotificationPreferences'
import { Button } from '@/shared/ui/Button'
import {
  PlaceModerationNotice,
  PlaceVerifiedNotice,
  type ModerationNoticeData,
  type ModerationNoticeKind,
  type VerifiedNoticeData,
} from '@/features/pins/PlaceReviewDialogs'
import './inbox.css'

type PersonalCategory = Exclude<NotificationCategory, 'moderation'>
type Filter = PersonalCategory | 'all' | 'unread'

function Actions({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="inbox-tool" aria-label={label}>
        <Ellipsis size={20} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="end" sideOffset={3} collisionPadding={10} className="inbox-menu">
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

// Solo hay actor público en interacciones sociales. No mostramos la identidad
// de quien modera un caso, concede una insignia o envía un comunicado.
function isSocial(n: AppNotification) {
  return n.type === 'forum_reply' || n.type === 'pin_comment'
}

function NotificationRow({
  item,
  profile,
  now,
  open,
  toggle,
  remove,
}: {
  item: AppNotification
  profile?: PublicProfile
  now: number
  open: () => void
  toggle: () => void
  remove: () => void
}) {
  const { t } = useTranslation()
  const { icon: Icon } = notificationLook(item.category)
  const social = isSocial(item) && !!item.body
  const name =
    profile?.name ||
    (social && typeof item.payload?.actorName === 'string' ? item.payload.actorName : null)
  const age = relativeTime(item.created_at, now)
  const time =
    age.unit === 'minute' && age.value <= 1
      ? t('time.now', 'ahora')
      : t(relativeTimeKey(age), { n: age.value })
  return (
    <li className="inbox-row" data-unread={!item.read_at}>
      <button type="button" onClick={open} className="inbox-open">
        <span className="inbox-symbol" aria-hidden>
          {profile?.avatar_url || name ? (
            <UserAvatar className="size-10 text-[32px]" name={name} src={profile?.avatar_url} />
          ) : (
            <Icon size={20} strokeWidth={1.7} />
          )}
        </span>
        <span className="min-w-0">
          {!item.read_at && (
            <span className="sr-only">{t('notifications.onlyUnread', 'Sin leer')} · </span>
          )}
          {social ? (
            <span className="inbox-social">
              {name && item.body.startsWith(name + ' ') ? (
                <>
                  <strong>{name}</strong>
                  {item.body.slice(name.length)}
                </>
              ) : (
                item.body
              )}
            </span>
          ) : (
            <>
              <span className="inbox-title">{item.title}</span>
              {item.body && <span className="inbox-body">{item.body}</span>}
            </>
          )}
          <time dateTime={item.created_at}>{time}</time>
        </span>
      </button>
      <Actions label={t('notifications.itemActions', { title: item.title })}>
        <Menu.Item onSelect={toggle}>
          {item.read_at ? <Circle size={15} /> : <MailOpen size={16} />}
          {item.read_at ? t('notifications.markUnread') : t('notifications.markRead')}
        </Menu.Item>
        <Menu.Item onSelect={remove} className="inbox-danger">
          <Trash2 size={16} />
          {t('notifications.delete')}
        </Menu.Item>
      </Actions>
    </li>
  )
}

export function NotificationCenter({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const login = useUIStore((s) => s.openLoginModal)
  const toast = useUIStore((s) => s.showToast)
  const { data: notifications = [], isLoading, isError, refetch } = useNotifications()
  const setRead = useSetNotificationRead()
  const markAll = useMarkAllNotificationsRead()
  const deleteSingle = useDeleteNotification()
  const deleteAll = useDeleteAllNotifications()
  const [filter, setFilter] = useState<Filter>('all')
  const [settings, setSettings] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [verifiedNotice, setVerifiedNotice] = useState<VerifiedNoticeData | null>(null)
  const [moderationNotice, setModerationNotice] = useState<ModerationNoticeData | null>(null)
  const now = useNowTick()
  const personal = useMemo(
    () => notifications.filter((n) => n.audience === 'personal'),
    [notifications],
  )
  const unread = personal.filter((n) => !n.read_at).length
  const visible = personal.filter(
    (n) => filter === 'all' || (filter === 'unread' ? !n.read_at : n.category === filter),
  )
  const groups = groupNotifications(visible, now)
  const actors = [
    ...new Set(personal.flatMap((n) => (isSocial(n) && n.actor_id ? [n.actor_id] : []))),
  ].sort()
  const { data: profiles } = useQuery({
    queryKey: ['inbox-avatars', actors],
    queryFn: () => fetchPublicProfiles(actors),
    enabled: !!user && actors.length > 0,
    staleTime: 300000,
    retry: false,
  })
  const failed = () => toast(t('notifications.changeFailed'))
  const labels = {
    today: t('notifications.groupToday'),
    yesterday: t('notifications.groupYesterday'),
    week: t('notifications.groupWeek'),
    earlier: t('notifications.groupEarlier'),
  }
  const categories = {
    forum: t('notifications.filterForum'),
    events: t('notifications.filterEvents'),
    pins: t('notifications.filterPins'),
    profile: t('notifications.filterProfile'),
    system: t('notifications.filterSystem'),
  }
  const category = filter === 'all' || filter === 'unread' ? null : filter

  function open(item: AppNotification) {
    if (!item.read_at) setRead.mutate({ id: item.id, read: true }, { onError: failed })
    const payload = item.payload ?? {}
    const titleFromPayload = typeof payload.pinTitle === 'string' ? payload.pinTitle : null
    const titleMatch = item.body.match(/“([^”]+)”/)
    const extractedTitle = titleFromPayload || titleMatch?.[1] || item.title

    if (item.type === 'pin_verified') {
      setVerifiedNotice({
        title: extractedTitle,
        verifier:
          typeof payload.verifier === 'string' && payload.verifier
            ? payload.verifier
            : 'Administración UDP',
        karma: typeof payload.karma === 'number' ? payload.karma : 25,
        note: typeof payload.note === 'string' && payload.note ? payload.note : null,
        url: item.url && item.url !== '/' ? item.url : '/mapa',
        ephemeralPromoted: Boolean(payload.ephemeralPromoted),
        isEvent: Boolean(payload.isEvent) || payload.kind === 'event_verified',
      })
      return
    }

    const rawKind = typeof payload.kind === 'string' ? payload.kind : null
    const dedupe = item.dedupe_key ?? ''
    const moderationKind: ModerationNoticeKind | null =
      rawKind === 'place_rejected' || dedupe.startsWith('place_rejected:')
        ? 'place_rejected'
        : rawKind === 'pin_unverified' ||
            dedupe.startsWith('pin_unverified:') ||
            dedupe.startsWith('event_unverified:')
          ? 'pin_unverified'
          : rawKind === 'pin_deleted' || dedupe.startsWith('pin_deleted:')
            ? 'pin_deleted'
            : null

    if (moderationKind) {
      const reason =
        typeof payload.reason === 'string' && payload.reason.trim() ? payload.reason.trim() : null
      setModerationNotice({
        kind: moderationKind,
        title: extractedTitle,
        reason,
        url:
          moderationKind === 'pin_unverified' && item.url && item.url !== '/' && item.url !== '/mapa'
            ? item.url
            : null,
        isEvent: Boolean(payload.isEvent) || dedupe.startsWith('event_unverified:'),
      })
      return
    }

    if (item.url && item.url !== '/') {
      navigate(item.url)
      onNavigate()
    }
  }

  if (!user)
    return (
      <div className="inbox-empty">
        <AboutDogArt />
        <h3>{t('notifications.signedOut')}</h3>
        <p>{t('notifications.signedOutHint')}</p>
        <Button
          size="pill"
          className="mt-5"
          onClick={() => {
            onNavigate()
            login()
          }}
        >
          {t('auth.signIn')}
        </Button>
      </div>
    )

  return (
    <div className="inbox">
      <header className="flex items-center">
        {settings && (
          <button
            type="button"
            className="inbox-tool -ml-3"
            onClick={() => setSettings(false)}
            aria-label={t('notifications.backToInbox')}
          >
            <ArrowLeft size={20} />
          </button>
        )}
        <h3 className="min-w-0 flex-1">
          {settings ? t('notifications.config') : t('notifications.activity')}
        </h3>
        {!settings && (
          <>
            <button
              className="inbox-tool"
              type="button"
              aria-label={t('notifications.config')}
              onClick={() => setSettings(true)}
            >
              <SlidersHorizontal size={18} />
            </button>
            {!!personal.length && (
              <Actions label={t('notifications.actions')}>
                <Menu.Item
                  disabled={!unread || markAll.isPending}
                  onSelect={() => markAll.mutate(undefined, { onError: failed })}
                >
                  <CheckCheck size={17} />
                  {t('notifications.markAllRead')}
                </Menu.Item>
                <Menu.Item
                  disabled={deleteAll.isPending}
                  className="inbox-danger"
                  onSelect={() => setClearing(true)}
                >
                  <Trash2 size={16} />
                  {t('notifications.clearAll')}
                </Menu.Item>
              </Actions>
            )}
          </>
        )}
      </header>
      {settings ? (
        <div className="space-y-6 pt-4">
          <PushCard />
          <NotificationPreferences />
        </div>
      ) : isLoading ? (
        <p className="inbox-empty" role="status">
          {t('notifications.loading')}
        </p>
      ) : isError ? (
        <div className="inbox-empty" role="alert">
          <TriangleAlert size={26} className="mx-auto" />
          <h4>{t('notifications.loadFailed')}</h4>
          <p>{t('notifications.loadFailedHint')}</p>
          <Button onClick={() => void refetch()} size="pill" className="mt-4">
            {t('notifications.retry')}
          </Button>
        </div>
      ) : (
        <>
          {(personal.length > 0 || filter !== 'all') && (
            <div className="inbox-filters" role="group" aria-label={t('notifications.filters')}>
              <button
                type="button"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                {t('notifications.allItems')}
              </button>
              <button
                type="button"
                aria-pressed={filter === 'unread'}
                onClick={() => setFilter('unread')}
              >
                {t('notifications.onlyUnread')}
                {unread > 0 && <b>{unread}</b>}
              </button>
              <Menu.Root modal={false}>
                <Menu.Trigger aria-pressed={!!category} className="ml-auto min-w-0">
                  <span className="truncate">
                    {category ? categories[category] : t('notifications.category')}
                  </span>
                  <ChevronDown size={14} className="shrink-0" />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Content align="end" collisionPadding={10} className="inbox-menu">
                    {Object.entries(categories).map(([key, label]) => {
                      const { icon: Icon } = notificationLook(key)
                      return (
                        <Menu.Item key={key} onSelect={() => setFilter(key as PersonalCategory)}>
                          <Icon size={16} />
                          {label}
                          {filter === key && <Check size={15} className="ml-auto" />}
                        </Menu.Item>
                      )
                    })}
                  </Menu.Content>
                </Menu.Portal>
              </Menu.Root>
            </div>
          )}
          {groups.length ? (
            groups.map((group) => (
              <section key={group.id}>
                <h4>{labels[group.id]}</h4>
                <ul>
                  {group.items.map((item) => (
                    <NotificationRow
                      key={item.id}
                      item={item}
                      now={now}
                      profile={
                        isSocial(item) && item.actor_id ? profiles?.get(item.actor_id) : undefined
                      }
                      open={() => open(item)}
                      toggle={() =>
                        setRead.mutate({ id: item.id, read: !item.read_at }, { onError: failed })
                      }
                      remove={() => deleteSingle.mutate(item.id, { onError: failed })}
                    />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <div role="status" className="inbox-empty">
              <AboutDogArt />
              <h4>
                {filter === 'unread'
                  ? t('notifications.caughtUp')
                  : filter !== 'all'
                    ? t('notifications.emptyFiltered')
                    : t('notifications.empty')}
              </h4>
              {filter === 'all' ? (
                <p>{t('notifications.emptyHint')}</p>
              ) : (
                <button
                  className="mt-3 h-11 font-semibold underline underline-offset-4"
                  onClick={() => setFilter('all')}
                >
                  {t('notifications.seeAll')}
                </button>
              )}
            </div>
          )}
        </>
      )}
      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title={t('notifications.clearAllTitle')}
        description={t('notifications.clearPersonal')}
        confirmText={t('notifications.clearAllConfirm')}
        cancelText={t('common.cancel', 'Cancelar')}
        onConfirm={() => deleteAll.mutate(undefined, { onError: failed })}
      />
      <PlaceVerifiedNotice
        data={verifiedNotice}
        onClose={() => setVerifiedNotice(null)}
        onViewOnMap={(url) => {
          setVerifiedNotice(null)
          navigate(url)
          onNavigate()
        }}
      />
      <PlaceModerationNotice
        data={moderationNotice}
        onClose={() => setModerationNotice(null)}
        onViewOnMap={(url) => {
          setModerationNotice(null)
          navigate(url)
          onNavigate()
        }}
      />
    </div>
  )
}
