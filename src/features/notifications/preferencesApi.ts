import { supabase } from '@/shared/lib/supabase'
import type {
  NotificationPreference,
  NotificationPreferenceCategory,
} from '@/shared/types/database'

// ─────────────────────────────────────────────────────────────────────────────
// Qué avisos quiere cada quien.
//
// Antes era todo o nada: o tenías el push activado y te llegaba absolutamente
// todo, o lo apagabas y no te enterabas de nada — ni de que respondieron tu
// hilo. Con ocho tipos de aviso, eso termina en gente apagándolo entero por una
// categoría que no le interesa, que es la peor forma de perder a alguien.
//
// LA AUSENCIA DE FILA USA EL DEFECTO: todo en `true`, salvo `events_verified`
// que nace con `in_app: true` y `push: false` (aparece en la campana de Avisos,
// y solo suena en el teléfono si la persona activa el switch de push).
//
// Además, `events_verified` admite `faculty_ids`: `null` = solo la facultad
// del perfil, `['*']` = todo el campus (incluye eventos verificados sin
// facultad fija), o una lista concreta (p. ej. Biblioteca, Sociales, FIC).
// ─────────────────────────────────────────────────────────────────────────────

/** Token persistido en `notification_preferences.faculty_ids` para todo el campus. */
export const ALL_EVENT_FACULTIES = '*'

export type EventFacultyScopeMode = 'own' | 'all' | 'custom'

/** Las categorías que se pueden ajustar. `moderation` NO está: los avisos del
 *  equipo no son silenciables, y ofrecer un interruptor que la base ignora
 *  sería mentir en la interfaz. */
export const TUNABLE_CATEGORIES: NotificationPreferenceCategory[] = [
  'pins',
  'forum',
  'events',
  'events_verified',
  'profile',
  'system',
]

const demoPreferences = new Map<string, NotificationPreference>()

export function resetDemoNotificationPreferences(): void {
  demoPreferences.clear()
}

export function eventFacultyScopeMode(
  facultyIds?: readonly string[] | null,
): EventFacultyScopeMode {
  if (!facultyIds || facultyIds.length === 0) return 'own'
  if (facultyIds.includes(ALL_EVENT_FACULTIES)) return 'all'
  return 'custom'
}

/**
 * Alterna una facultad o edificio dentro del alcance de `events_verified`.
 *
 * - Desde «Solo mi facultad» (`null`), tocar otra facultad conserva la tuya
 *   y suma la nueva, para que agregar Biblioteca o Sociales cueste un solo toque.
 * - Desde «Todo el campus» (`['*']`), tocar una facultad pasa a selección
 *   personalizada partiendo por esa (o vuelve a `null` si era la tuya).
 * - Nunca devuelve `[]`: al quitar la última o volver a dejar solo la propia,
 *   regresa a `null` («Solo mi facultad»).
 */
export function toggleEventFacultySelection(
  current: readonly string[] | null | undefined,
  targetId: string,
  ownFacultyId: string | null,
): string[] | null {
  const mode = eventFacultyScopeMode(current)

  if (mode === 'all') {
    return ownFacultyId && targetId === ownFacultyId ? null : [targetId]
  }

  if (mode === 'own') {
    if (!ownFacultyId) return [targetId]
    if (targetId === ownFacultyId) return null
    return [ownFacultyId, targetId]
  }

  const clean = [
    ...new Set((current ?? []).filter((id) => Boolean(id) && id !== ALL_EVENT_FACULTIES)),
  ]
  const next = clean.includes(targetId)
    ? clean.filter((id) => id !== targetId)
    : [...clean, targetId]

  if (next.length === 0) return null
  if (next.length === 1 && ownFacultyId && next[0] === ownFacultyId) return null
  return next
}

/** Facultades que se muestran marcadas en los chips del selector. */
export function checkedEventFaculties(
  facultyIds: readonly string[] | null | undefined,
  ownFacultyId: string | null,
): Set<string> {
  const mode = eventFacultyScopeMode(facultyIds)
  if (mode === 'all') return new Set()
  if (mode === 'own') return ownFacultyId ? new Set([ownFacultyId]) : new Set()
  return new Set((facultyIds ?? []).filter((id) => Boolean(id) && id !== ALL_EVENT_FACULTIES))
}

function normalizeFacultyIds(
  category: NotificationPreferenceCategory,
  facultyIds?: readonly string[] | null,
): string[] | null | undefined {
  if (category !== 'events_verified') return undefined
  if (!facultyIds || facultyIds.length === 0) return null
  if (facultyIds.includes(ALL_EVENT_FACULTIES)) return [ALL_EVENT_FACULTIES]
  const unique = [...new Set(facultyIds.filter(Boolean))]
  return unique.length > 0 ? unique : null
}

function isMissingFacultyIdsColumn(cause: unknown): boolean {
  if (!cause || typeof cause !== 'object') return false
  const record = cause as { code?: string; message?: string }
  return (
    record.code === '42703' ||
    record.code === 'PGRST204' ||
    /faculty_ids/i.test(record.message ?? '')
  )
}

export function preferenceFor(
  preferences: NotificationPreference[],
  category: NotificationPreferenceCategory,
): NotificationPreference {
  return (
    preferences.find((p) => p.category === category) ?? {
      category,
      in_app: true,
      push: category !== 'events_verified',
    }
  )
}

export async function fetchNotificationPreferences(
  userId: string,
): Promise<NotificationPreference[]> {
  if (!supabase) return [...demoPreferences.values()]

  const { data, error } = await supabase
    .from('notification_preferences')
    .select('category, in_app, push, faculty_ids')
    .eq('user_id', userId)
  if (!error) return (data ?? []) as NotificationPreference[]

  // Si todavía no se aplicó la migración 20261225000800, degrada con gracia
  // para que los interruptores sigan cargando sin error.
  if (isMissingFacultyIdsColumn(error)) {
    const fallback = await supabase
      .from('notification_preferences')
      .select('category, in_app, push')
      .eq('user_id', userId)
    if (fallback.error) throw fallback.error
    return (fallback.data ?? []) as NotificationPreference[]
  }

  throw error
}

export async function setNotificationPreference(
  userId: string,
  preference: NotificationPreference,
): Promise<void> {
  // "Mándamelo al teléfono pero no lo guardes" no existe: la base lo impide con
  // un CHECK y aquí se respeta antes de llegar, para que el interruptor no
  // ofrezca un estado que va a ser rechazado.
  const facultyIds = normalizeFacultyIds(preference.category, preference.faculty_ids)
  const normalized: NotificationPreference = {
    category: preference.category,
    in_app: preference.in_app,
    push: preference.in_app ? preference.push : false,
    ...(preference.category === 'events_verified' ? { faculty_ids: facultyIds ?? null } : {}),
  }

  if (!supabase) {
    demoPreferences.set(normalized.category, normalized)
    return
  }

  const row = {
    user_id: userId,
    category: normalized.category,
    in_app: normalized.in_app,
    push: normalized.push,
    ...(normalized.category === 'events_verified'
      ? { faculty_ids: normalized.faculty_ids ?? null }
      : {}),
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabase.from('notification_preferences').upsert(row)
  if (!error) return

  if (isMissingFacultyIdsColumn(error)) {
    // Si solo movieron interruptores antes de aplicar la migración, guarda sin
    // `faculty_ids`; si pidieron facultades a medida, avisa qué migración falta.
    if (normalized.faculty_ids == null) {
      const retry = await supabase.from('notification_preferences').upsert({
        user_id: userId,
        category: normalized.category,
        in_app: normalized.in_app,
        push: normalized.push,
        updated_at: row.updated_at,
      })
      if (!retry.error) return
      throw retry.error
    }
    throw new Error(
      'Falta aplicar la migración 20261225000800 en Supabase (SQL Editor) para guardar facultades personalizadas.',
    )
  }

  throw error
}
