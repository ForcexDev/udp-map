import { useTranslation } from 'react-i18next'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Search, UserRound } from 'lucide-react'
import type { Role, Profile } from '@/shared/types/database'
import { useFaculties } from '@/shared/data/facultyStore'
import { fetchAdminUsers, adminSetUserRole } from './api'
import { useUIStore } from '@/shared/stores/uiStore'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { Fragment } from 'react'
import { CustomSelect } from '@/shared/ui/CustomSelect'
import { Button, IconButton } from '@/shared/ui/Button'
import { CapabilitiesEditor } from './CapabilitiesEditor'
import { EditUserDialog } from './EditUserDialog'
import { UserAvatar } from '@/shared/ui/UserAvatar'
import { FilterPills } from '@/shared/ui/FilterPills'
import { AdminEmpty, AdminLoading, AdminScreen } from './AdminScreen'

// Las etiquetas se resuelven en el componente y no aquí: una constante de
// modulo se evalúa UNA vez, al importar, así que se quedaria en el idioma que
// hubiera al arrancar y no cambiaria al cambiar de idioma.
const ROLE_OPTION_VALUES: readonly (Role | 'all')[] = ['all', 'student', 'moderator', 'admin']
const ROLE_OPTION_KEYS: Record<string, string> = {
  all: 'admin.allRoles',
  student: 'admin.students',
  moderator: 'admin.moderators',
  admin: 'admin.admins',
}

/** Las tres a las que se puede mover a alguien. `guest` no es un rol que se
 *  asigne: es no tener sesión. */
const ASSIGNABLE_VALUES: Role[] = ['student', 'moderator', 'admin']

const ROLE_KEY: Record<Role, string> = {
  guest: 'admin.roleGuest',
  student: 'admin.roleStudent',
  moderator: 'admin.roleModerator',
  admin: 'admin.roleAdmin',
}

/** Mismos colores que el perfil público (`features/profile/utils.ts`), para que
 *  un moderador se vea igual aquí que en su ficha. */
const ROLE_TONE: Record<Role, string> = {
  guest: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
  student: 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400',
  moderator: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-500',
  admin: 'bg-red-50 text-[#D41F2D] dark:bg-red-950/40 dark:text-red-400',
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
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:w-80">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t('admin.searchUsers')}
            placeholder={t('admin.searchUsers')}
            className="h-11 w-full rounded-full border border-neutral-200 bg-white pl-10 pr-4 text-xs font-semibold text-neutral-900 transition-colors placeholder:text-neutral-400 focus:border-[#D41F2D] dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
          />
        </div>
        <FilterPills
          label={t('admin.filterByRole')}
          options={roleOptions}
          value={roleFilter}
          onChange={setRoleFilter}
        />
      </div>

      {isLoading ? (
        <AdminLoading />
      ) : users.length === 0 ? (
        <AdminEmpty
          icon={
            <UserRound
              size={40}
              strokeWidth={1.5}
              className="text-neutral-300 dark:text-neutral-700"
            />
          }
          title={t('admin.noMatch')}
          hint={t('admin.noMatchHint')}
        />
      ) : (
        <>
          {/* Tarjetas hasta `lg:`. Antes solo había una tabla de seis columnas
              dentro de un `overflow-x-auto`: en el teléfono era scroll lateral
              a ciegas, con el nombre y el selector de rol en extremos opuestos.
              Es el mismo esqueleto de tarjeta que `EventCard`.

              El corte es `lg` y no `md` porque se probó: a 768 px la tabla no
              cabe y la última columna —el selector de rol— quedaba recortada
              por el `overflow` de la tarjeta, o sea inalcanzable. */}
          <div className="flex flex-col gap-3 lg:hidden">
            {users.map((u) => (
              <article
                key={u.id}
                className="flex flex-col gap-3 rounded-3xl border border-neutral-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-neutral-900"
              >
                <div className="flex items-start gap-3">
                  <UserAvatar name={u.name} src={u.avatar_url} className="h-10 w-10 text-[40px]" />
                  <div className="min-w-0 flex-1">
                    <h3 className="m-0 truncate text-[15px] font-extrabold leading-snug text-neutral-900 dark:text-white">
                      {u.name || t('admin.noName')}
                    </h3>
                    <p className="m-0 truncate text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      {u.email}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${ROLE_TONE[u.role]}`}
                  >
                    {t(ROLE_KEY[u.role])}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  <span className="truncate">{facultyLabel(u.faculty_id)}</span>
                  {u.career && (
                    <>
                      <span className="text-neutral-300 dark:text-neutral-700">·</span>
                      <span className="truncate">{u.career}</span>
                    </>
                  )}
                  <span className="text-neutral-300 dark:text-neutral-700">·</span>
                  <span>
                    <strong className="font-bold text-amber-500 tabular-nums">{u.karma}</strong>{' '}
                    {t('admin.karmaOf')}
                  </span>
                </div>

                <div className="flex flex-col gap-2.5 border-t border-neutral-100 pt-3 dark:border-neutral-800">
                  <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <CustomSelect
                        options={assignable}
                        value={u.role}
                        onChange={(next) => setPendingChange({ user: u, nextRole: next as Role })}
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="pill"
                      onClick={() => setEditingUser(u)}
                      aria-label={t('admin.editUserLabel', {
                        name: u.name || u.email,
                        defaultValue: 'Editar a {{name}}',
                      })}
                    >
                      <Pencil size={14} aria-hidden />
                      {t('common.edit', 'Editar')}
                    </Button>
                  </div>
                  {/* Solo a un moderador: al admin no hay nada que concederle y
                      a un estudiante la base lo rechaza. */}
                  {u.role === 'moderator' && <CapabilitiesEditor userId={u.id} name={u.name} />}
                </div>
              </article>
            ))}
          </div>

          {/* `overflow-x-auto` y no `hidden`: si en algún ancho la tabla no
              cupiera, se desplaza en vez de recortar la columna de acciones. */}
          <div className="hidden overflow-x-auto rounded-3xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900 lg:block">
            <table className="w-full min-w-[52rem] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50/50 text-[10px] font-black uppercase tracking-wider text-neutral-400 dark:border-neutral-800 dark:bg-neutral-800/40">
                  <th className="px-4 py-3">{t('admin.colUser')}</th>
                  <th className="px-4 py-3">{t('admin.colEmail')}</th>
                  <th className="px-4 py-3">{t('admin.colFaculty')}</th>
                  <th className="px-4 py-3">{t('admin.colKarma')}</th>
                  <th className="px-4 py-3">{t('admin.colRole')}</th>
                  <th className="px-4 py-3 text-right">{t('admin.colChangeTo')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {users.map((u) => (
                  <Fragment key={u.id}>
                    <tr className="transition-colors hover:bg-neutral-50/60 dark:hover:bg-neutral-800/30">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            name={u.name}
                            src={u.avatar_url}
                            className="h-7 w-7 text-[28px]"
                          />
                          <span className="font-bold text-neutral-900 dark:text-white">
                            {u.name || t('admin.noName')}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-neutral-500 dark:text-neutral-400">
                        {u.email}
                      </td>
                      <td className="px-4 py-3 text-neutral-600 dark:text-neutral-300">
                        <span className="block font-medium">
                          {u.faculty_id ? facultyLabel(u.faculty_id) : '—'}
                        </span>
                        {(u.career || u.year) && (
                          <span className="block text-[11px] text-neutral-400 dark:text-neutral-500">
                            {[u.career, u.year].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums text-amber-500">{u.karma}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${ROLE_TONE[u.role]}`}
                        >
                          {t(ROLE_KEY[u.role])}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="ml-auto flex w-fit items-center gap-2">
                          <div className="w-36">
                            <CustomSelect
                              options={assignable}
                              value={u.role}
                              onChange={(next) =>
                                setPendingChange({ user: u, nextRole: next as Role })
                              }
                            />
                          </div>
                          <IconButton
                            variant="ghost"
                            shape="square"
                            size="md"
                            onClick={() => setEditingUser(u)}
                            aria-label={t('admin.editUserLabel', {
                              name: u.name || u.email,
                              defaultValue: 'Editar a {{name}}',
                            })}
                            title={t('admin.editUser', 'Editar usuario')}
                            className="border border-warm bg-card hover:bg-subtle"
                          >
                            <Pencil size={15} aria-hidden />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                    {u.role === 'moderator' && (
                      /* Fila propia y no una celda más: las piezas son cinco y no
                       caben en la columna del rol sin partirse. */
                      <tr>
                        <td colSpan={4} className="px-4 pb-3">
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
