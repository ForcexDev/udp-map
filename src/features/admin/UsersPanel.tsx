import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Search, UserRound } from 'lucide-react'
import type { Role, Profile } from '@/shared/types/database'
import { useFaculties } from '@/shared/data/facultyStore'
import { fetchAdminUsers, adminSetUserRole } from './api'
import { useUIStore } from '@/shared/stores/uiStore'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { CapabilitiesEditor } from './CapabilitiesEditor'
import { EditUserDialog } from './EditUserDialog'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { AdminEmpty, AdminLoading, AdminScreen } from './AdminScreen'

const ROLE_OPTION_VALUES: readonly (Role | 'all')[] = ['all', 'student', 'moderator', 'admin']
const ROLE_OPTION_KEYS: Record<string, string> = {
  all: 'admin.allRoles',
  student: 'admin.students',
  moderator: 'admin.moderators',
  admin: 'admin.admins',
}

const ASSIGNABLE_VALUES: Role[] = ['student', 'moderator', 'admin']

const ROLE_KEY: Record<Role, string> = {
  guest: 'admin.roleGuest',
  student: 'admin.roleStudent',
  moderator: 'admin.roleModerator',
  admin: 'admin.roleAdmin',
}

const ROLE_TONE: Record<Role, string> = {
  guest: 'bg-[var(--admin-subtle)] text-[var(--admin-muted)]',
  student: 'bg-[var(--admin-subtle)] text-[var(--admin-ink)]',
  moderator: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
  admin: 'bg-[var(--admin-red-soft)] text-[var(--admin-red)]',
}

export function UsersPanel() {
  const { t, i18n } = useTranslation()
  const faculties = useFaculties()
  const roleOptions = ROLE_OPTION_VALUES.map((value) => ({
    value,
    label: t(ROLE_OPTION_KEYS[value]),
  }))
  const assignable = ASSIGNABLE_VALUES.map((value) => ({ value, label: t(ROLE_KEY[value]) }))
  const queryClient = useQueryClient()
  const showToast = useUIStore((s) => s.showToast)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<Role | 'all'>('all')
  const [pendingChange, setPendingChange] = useState<{ user: Profile; nextRole: Role } | null>(null)
  const [editingUser, setEditingUser] = useState<Profile | null>(null)

  const facultyLabel = (facultyId: string | null) => {
    if (!facultyId) return t('admin.noFaculty', 'Sin facultad')
    const found = faculties.find((f) => f.id === facultyId)
    if (!found) return facultyId
    return i18n.language === 'en' ? found.name_en : found.name
  }

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['admin', 'users', search, roleFilter],
    queryFn: () => fetchAdminUsers({ search, role: roleFilter }),
  })

  const roleMutation = useMutation({
    mutationFn: ({ userId, newRole }: { userId: string; newRole: Role }) =>
      adminSetUserRole(userId, newRole),
    onSuccess: () => {
      showToast('Rol actualizado.')
      void queryClient.invalidateQueries({ queryKey: ['admin'] })
      setPendingChange(null)
    },
    onError: (err) => showToast(err instanceof Error ? err.message : 'No se pudo cambiar el rol.'),
  })

  return (
    <AdminScreen title={t('admin.sections.users')} description={t('admin.sections.usersHint')}>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search
            size={15}
            className="admin-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t('admin.searchUsers')}
            placeholder={t('admin.searchUsers')}
            className="admin-input h-10 rounded-full pl-10 pr-4 text-[13px]"
          />
        </div>

        <div
          role="group"
          aria-label={t('admin.filterByRole')}
          className="flex flex-wrap gap-1.5"
        >
          {roleOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={roleFilter === option.value}
              onClick={() => setRoleFilter(option.value)}
              className="admin-pill h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-semibold ui-press"
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <AdminLoading />
      ) : users.length === 0 ? (
        <AdminEmpty
          icon={
            <UserRound
              size={34}
              strokeWidth={1.4}
              className="admin-muted opacity-50"
              aria-hidden
            />
          }
          title={t('admin.noMatch')}
          hint={t('admin.noMatchHint')}
        />
      ) : (
        <>
          {/* Lista abierta en móvil y tablet (sin tarjetas pesadas ni scroll horizontal) */}
          <div className="admin-line divide-y divide-[var(--admin-line)] border-y lg:hidden">
            {users.map((u) => (
              <article key={u.id} className="py-4">
                <div className="flex items-start gap-3">
                  <UserAvatar name={u.name} src={u.avatar_url} className="h-10 w-10 text-[40px]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="m-0 truncate text-[15px] font-semibold leading-snug tracking-[-0.015em]">
                        {u.name || t('admin.noName')}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ROLE_TONE[u.role]}`}
                      >
                        {t(ROLE_KEY[u.role])}
                      </span>
                    </div>
                    <p className="admin-muted m-0 truncate text-xs">{u.email}</p>
                    <p className="admin-muted mt-1.5 text-xs leading-snug">
                      {facultyLabel(u.faculty_id)}
                      {u.career ? ` · ${u.career}` : ''}
                      {u.year ? ` · ${u.year}` : ''}
                      {' · '}
                      <span className="font-semibold tabular-nums text-[var(--admin-ink)]">
                        {u.karma}
                      </span>{' '}
                      {t('admin.karmaOf')}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <CustomSelect
                      options={assignable}
                      value={u.role}
                      onChange={(next) => setPendingChange({ user: u, nextRole: next as Role })}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingUser(u)}
                    aria-label={t('admin.editUserLabel', {
                      name: u.name || u.email,
                      defaultValue: 'Editar a {{name}}',
                    })}
                    className="admin-btn-ghost flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-4 text-xs ui-press"
                  >
                    <Pencil size={13} aria-hidden />
                    {t('common.edit', 'Editar')}
                  </button>
                </div>

                {u.role === 'moderator' && <CapabilitiesEditor userId={u.id} name={u.name} />}
              </article>
            ))}
          </div>

          {/* Tabla editorial abierta en escritorio */}
          <div className="admin-line hidden overflow-x-auto border-y lg:block">
            <table className="w-full min-w-[52rem] border-collapse text-left text-[13px]">
              <thead>
                <tr className="admin-line admin-muted border-b text-xs font-semibold">
                  <th className="py-3 pr-4 font-semibold">{t('admin.colUser')}</th>
                  <th className="px-4 py-3 font-semibold">{t('admin.colFaculty')}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t('admin.colKarma')}</th>
                  <th className="px-4 py-3 font-semibold">{t('admin.colRole')}</th>
                  <th className="py-3 pl-4 text-right font-semibold">{t('admin.colActions', 'Acciones')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--admin-line)]">
                {users.map((u) => (
                  <Fragment key={u.id}>
                    <tr className="admin-row-hover">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-3">
                          <UserAvatar
                            name={u.name}
                            src={u.avatar_url}
                            className="h-8 w-8 text-[32px]"
                          />
                          <div className="min-w-0">
                            <span className="block truncate font-semibold">
                              {u.name || t('admin.noName')}
                            </span>
                            <span className="admin-muted block truncate text-xs">{u.email}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="block font-medium">
                          {u.faculty_id ? facultyLabel(u.faculty_id) : '—'}
                        </span>
                        {(u.career || u.year) && (
                          <span className="admin-muted block text-xs">
                            {[u.career, u.year].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold tabular-nums">
                        {u.karma}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${ROLE_TONE[u.role]}`}
                        >
                          {t(ROLE_KEY[u.role])}
                        </span>
                      </td>
                      <td className="py-3.5 pl-4">
                        <div className="ml-auto flex w-fit items-center gap-2">
                          <div className="w-44">
                            <CustomSelect
                              options={assignable}
                              value={u.role}
                              onChange={(next) =>
                                setPendingChange({ user: u, nextRole: next as Role })
                              }
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingUser(u)}
                            aria-label={t('admin.editUserLabel', {
                              name: u.name || u.email,
                              defaultValue: 'Editar a {{name}}',
                            })}
                            title={t('admin.editUser', 'Editar usuario')}
                            className="admin-btn-ghost grid h-10 w-10 shrink-0 cursor-pointer place-items-center ui-press"
                          >
                            <Pencil size={14} aria-hidden />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {u.role === 'moderator' && (
                      <tr>
                        <td colSpan={5} className="pb-4 pl-11">
                          <CapabilitiesEditor userId={u.id} name={u.name} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {editingUser && (
        <EditUserDialog
          user={editingUser}
          roleLabel={t(ROLE_KEY[editingUser.role])}
          roleTone={ROLE_TONE[editingUser.role]}
          onOpenChange={(open) => !open && setEditingUser(null)}
        />
      )}

      {pendingChange && (
        <ConfirmDialog
          open={Boolean(pendingChange)}
          onOpenChange={(open) => !open && setPendingChange(null)}
          title={t('admin.changeRole')}
          description={t('admin.roleChangeConfirm', {
            name: pendingChange.user.name || pendingChange.user.email,
            role: t(ROLE_KEY[pendingChange.nextRole]).toLowerCase(),
          })}
          confirmText="Cambiar"
          onConfirm={() =>
            roleMutation.mutate({
              userId: pendingChange.user.id,
              newRole: pendingChange.nextRole,
            })
          }
        />
      )}
    </AdminScreen>
  )
}
