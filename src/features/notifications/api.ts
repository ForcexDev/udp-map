import { supabase } from '@/shared/lib/supabase'
import { isMissingFunction } from '@/shared/utils/rpcErrors'
import { isEphemeralReportCategory } from '@/shared/data/campusData'
import type { AppNotification, NotificationCategory, Pin, Role } from '@/shared/types/database'

const demoRead = new Set<string>()
const deletedDemoIds = new Set<string>()
const demoEdits = new Map<string, AppNotification>()
const demoPersonal = new Map<string, AppNotification>()

export function recordDemoPlaceEdit(before: Pin, pin: Pin) {
  const fields = [
    before.title !== pin.title && 'nombre',
    before.description !== pin.description && 'descripción',
    (before.floor !== pin.floor || (before.floor_to ?? null) !== (pin.floor_to ?? null)) && 'piso',
    before.room_code !== pin.room_code && 'código',
  ].filter(Boolean)
  if (!fields.length) return
  const id = 'verified_place_edit:' + pin.id
  demoRead.delete(id)
  demoEdits.set(id, {
    id,
    user_id: 'demo-admin',
    actor_id: pin.creator_id,
    type: 'moderation_update',
    category: 'moderation',
    audience: 'admin',
    title: 'Lugar editado · ' + pin.title,
    body: 'El autor actualizó ' + fields.join(', ') + '.',
    url: '/mapa?pin=' + pin.id,
    payload: { kind: 'verified_place_edit', pinId: pin.id, fields },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoPlaceSuggestion(pin: Pin) {
  const id = 'place_suggestion:' + pin.id
  demoRead.delete(id)
  demoEdits.set(id, {
    id,
    user_id: 'demo-admin',
    actor_id: pin.creator_id,
    type: 'moderation_update',
    category: 'moderation',
    audience: 'admin',
    title: 'Nueva sugerencia · ' + pin.title,
    body: `${pin.creator_name || 'Estudiante UDP'} sugirió este lugar. Revísalo en el mapa.`,
    url: '/mapa?pin=' + pin.id,
    payload: {
      kind: 'place_suggestion',
      pinId: pin.id,
      categoryId: pin.category_id,
      pinTitle: pin.title,
    },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoUnofficialEvent(pin: Pin) {
  const id = 'unofficial_event:' + pin.id
  demoRead.delete(id)
  demoEdits.set(id, {
    id,
    user_id: 'demo-admin',
    actor_id: pin.creator_id,
    type: 'moderation_update',
    category: 'moderation',
    audience: 'admin',
    title: 'Nuevo evento · ' + pin.title,
    body: `${pin.creator_name || 'Estudiante UDP'} publicó un evento. Revísalo en el mapa.`,
    url: '/mapa?pin=' + pin.id,
    payload: {
      kind: 'unofficial_event',
      pinId: pin.id,
      categoryId: pin.category_id,
      pinTitle: pin.title,
    },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoPinVerified(pin: Pin, note?: string | null, selfVerify = false) {
  demoRead.add('place_suggestion:' + pin.id)
  if (!pin.creator_id) return
  const cleanNote = note?.trim() || null
  const id = 'pin_verified:' + pin.id
  demoRead.delete(id)
  const ephemeralPromoted =
    pin.verified_from === 'report' && isEphemeralReportCategory(pin.category_id)
  const title = ephemeralPromoted
    ? '¡Ascenso inesperado a permanente!'
    : '¡Tu lugar fue verificado!'
  const baseBody = ephemeralPromoted
    ? `“${pin.title}” era temporal, pero al equipo le gustó tanto que lo dejó permanente en el mapa (ojo: se puede revocar si desaparece)${
        selfVerify ? '.' : '. Ganaste +25 de karma.'
      }`
    : `“${pin.title}” ya es permanente en el mapa${
        selfVerify ? '.' : '. Ganaste +25 de karma. ¡Gracias por aportar!'
      }`
  demoPersonal.set(id, {
    id,
    user_id: pin.creator_id,
    actor_id: null,
    type: 'pin_verified',
    category: 'pins',
    audience: 'personal',
    title,
    body: cleanNote ? `${baseBody} · ${cleanNote}` : baseBody,
    url: '/mapa?pin=' + pin.id,
    payload: {
      kind: 'pin_verified',
      pinId: pin.id,
      pinTitle: pin.title,
      verifier: pin.verifier_entity_name ?? 'Administración UDP',
      karma: selfVerify ? 0 : 25,
      note: cleanNote,
      ephemeralPromoted,
    },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoPinUnverified(pin: Pin, reason?: string | null) {
  if (!pin.creator_id) return
  const cleanReason = reason?.trim() || null
  const id = `pin_unverified:${pin.id}:${Date.now()}`
  demoPersonal.set(id, {
    id,
    user_id: pin.creator_id,
    actor_id: null,
    type: 'moderation_update',
    category: 'pins',
    audience: 'personal',
    title: 'Se retiró la verificación de tu lugar',
    body: cleanReason
      ? `“${pin.title}” volvió a tener plazo: ${cleanReason}`
      : `“${pin.title}” dejó de ser permanente y volvió a tener plazo temporal.`,
    url: '/mapa?pin=' + pin.id,
    payload: { kind: 'pin_unverified', pinId: pin.id, pinTitle: pin.title, reason: cleanReason },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoPinDeleted(pin: Pin, reason?: string | null) {
  demoRead.add('place_suggestion:' + pin.id)
  demoRead.add('unofficial_event:' + pin.id)
  if (!pin.creator_id) return
  const cleanReason = reason?.trim() || null
  const id = 'pin_deleted:' + pin.id
  demoPersonal.set(id, {
    id,
    user_id: pin.creator_id,
    actor_id: null,
    type: 'moderation_update',
    category: 'pins',
    audience: 'personal',
    title: 'Tu pin fue retirado',
    body: cleanReason
      ? `El equipo retiró “${pin.title}” del mapa: ${cleanReason}`
      : `El equipo retiró “${pin.title}” del mapa.`,
    url: '/mapa',
    payload: { kind: 'pin_deleted', pinTitle: pin.title, reason: cleanReason },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoEventVerified(pin: Pin, note?: string | null, selfVerify = false) {
  demoRead.add('unofficial_event:' + pin.id)
  if (!pin.creator_id) return
  const cleanNote = note?.trim() || null
  const id = 'event_verified:' + pin.id
  demoRead.delete(id)
  const baseBody = `“${pin.title}” ahora aparece verificado en UDP Map${
    selfVerify ? '.' : '. Ganaste +25 de karma. ¡Gracias por organizarlo!'
  }`
  demoPersonal.set(id, {
    id,
    user_id: pin.creator_id,
    actor_id: null,
    type: 'pin_verified',
    category: 'events',
    audience: 'personal',
    title: '¡Tu evento fue verificado!',
    body: cleanNote ? `${baseBody} · ${cleanNote}` : baseBody,
    url: '/mapa?pin=' + pin.id,
    payload: {
      kind: 'event_verified',
      isEvent: true,
      pinId: pin.id,
      pinTitle: pin.title,
      verifier: pin.verifier_entity_name ?? 'Administración UDP',
      karma: selfVerify ? 0 : 25,
      note: cleanNote,
    },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoEventUnverified(pin: Pin, reason?: string | null) {
  if (!pin.creator_id) return
  const cleanReason = reason?.trim() || null
  const id = `event_unverified:${pin.id}:${Date.now()}`
  demoPersonal.set(id, {
    id,
    user_id: pin.creator_id,
    actor_id: null,
    type: 'moderation_update',
    category: 'events',
    audience: 'personal',
    title: 'Se retiró la verificación de tu evento',
    body: cleanReason
      ? `“${pin.title}” dejó de aparecer verificado: ${cleanReason}`
      : `“${pin.title}” dejó de aparecer verificado, pero sigue publicado en la agenda.`,
    url: '/mapa?pin=' + pin.id,
    payload: {
      kind: 'pin_unverified',
      isEvent: true,
      pinId: pin.id,
      pinTitle: pin.title,
      reason: cleanReason,
    },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

export function recordDemoPlaceRejected(pin: Pin, reason?: string | null) {
  demoRead.add('place_suggestion:' + pin.id)
  if (!pin.creator_id) return
  const cleanReason = reason?.trim() || null
  const id = 'place_rejected:' + pin.id
  demoPersonal.set(id, {
    id,
    user_id: pin.creator_id,
    actor_id: null,
    type: 'moderation_update',
    category: 'pins',
    audience: 'personal',
    title: 'Sobre tu sugerencia de lugar',
    body: cleanReason
      ? `“${pin.title}” no pudo sumarse al mapa: ${cleanReason}`
      : `“${pin.title}” no pudo sumarse al mapa por ahora. ¡Gracias por avisar!`,
    url: '/mapa',
    payload: { kind: 'place_rejected', pinTitle: pin.title, reason: cleanReason },
    dedupe_key: id,
    read_at: null,
    created_at: new Date().toISOString(),
  })
}

/** El catálogo completo del modo demo, sin filtrar por lo borrado. */
function demoSeed(userId: string, role: Role): AppNotification[] {
  const now = Date.now()
  const personal: AppNotification[] = [
    {
      id: 'demo-achievement',
      user_id: userId,
      actor_id: null,
      type: 'achievement',
      category: 'profile',
      audience: 'personal',
      title: 'Nuevo logro desbloqueado',
      body: 'Explorador',
      url: '/perfil?tab=badges',
      payload: { badgeId: 'explorer' },
      dedupe_key: 'achievement:explorer',
      read_at: demoRead.has('demo-achievement') ? new Date().toISOString() : null,
      created_at: new Date(now - 10 * 60_000).toISOString(),
    },
    {
      id: 'demo-forum',
      user_id: userId,
      actor_id: null,
      type: 'forum_reply',
      category: 'forum',
      audience: 'personal',
      title: 'Nueva respuesta en el foro',
      body: 'Cata respondió en “Datos y algoritmos”',
      url: '/foro?thread=demo-1',
      payload: { threadId: 'demo-1', actorName: 'Cata' },
      dedupe_key: 'forum_reply:demo',
      read_at: demoRead.has('demo-forum') ? new Date().toISOString() : null,
      created_at: new Date(now - 35 * 60_000).toISOString(),
    },
    {
      id: 'demo-event',
      user_id: userId,
      actor_id: null,
      type: 'event_reminder',
      category: 'events',
      audience: 'personal',
      title: 'Evento próximo',
      body: '“Feria UDP” comienza dentro de 12 días',
      url: '/eventos',
      payload: {},
      dedupe_key: 'event_reminder:demo',
      read_at: demoRead.has('demo-event') ? new Date().toISOString() : null,
      created_at: new Date(now - 2 * 60 * 60_000).toISOString(),
    },
    {
      id: 'demo-announcement',
      user_id: userId,
      actor_id: null,
      type: 'announcement',
      category: 'system',
      audience: 'personal',
      title: 'Corte de agua en Ejército 441',
      body: 'Los baños del segundo piso estarán cerrados hasta las 16:00.',
      url: '/',
      payload: {},
      dedupe_key: 'announcement:demo',
      read_at: demoRead.has('demo-announcement') ? new Date().toISOString() : null,
      created_at: new Date(now - 26 * 60 * 60_000).toISOString(),
    },
  ]

  if (role === 'admin') {
    personal.unshift({
      id: 'demo-admin-report',
      user_id: userId,
      actor_id: null,
      type: 'moderation_report',
      category: 'moderation',
      audience: 'admin',
      title: 'Nuevo contenido reportado',
      body: 'Hay un reporte esperando revisión.',
      url: '/admin/moderacion',
      payload: { reportId: 'demo-report' },
      dedupe_key: 'moderation_report:demo',
      read_at: demoRead.has('demo-admin-report') ? new Date().toISOString() : null,
      created_at: new Date(now - 5 * 60_000).toISOString(),
    })
  }
  if (role === 'admin')
    for (const edit of demoEdits.values()) {
      personal.unshift({
        ...edit,
        user_id: userId,
        read_at: demoRead.has(edit.id) ? edit.created_at : null,
      })
    }
  for (const note of demoPersonal.values()) {
    if (note.user_id !== userId) continue
    personal.unshift({
      ...note,
      read_at: demoRead.has(note.id) ? note.created_at : null,
    })
  }
  return personal
}

function demoNotifications(userId: string, role: Role): AppNotification[] {
  return demoSeed(userId, role).filter((n) => !deletedDemoIds.has(n.id))
}

export async function fetchNotifications(userId: string, role: Role): Promise<AppNotification[]> {
  if (!supabase) return demoNotifications(userId, role)

  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return (data ?? []) as AppNotification[]
}

export async function setNotificationRead(notificationId: string, read: boolean): Promise<void> {
  if (!supabase) {
    if (read) demoRead.add(notificationId)
    else demoRead.delete(notificationId)
    return
  }
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: read ? new Date().toISOString() : null })
    .eq('id', notificationId)
  if (error) throw error
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  if (!supabase) {
    for (const notification of demoSeed(userId, 'admin')) {
      if (notification.audience === 'personal') demoRead.add(notification.id)
    }
    return
  }
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('audience', 'personal')
    .is('read_at', null)
  if (error) throw error
}

export async function deleteNotification(notificationId: string): Promise<void> {
  if (!supabase) {
    deletedDemoIds.add(notificationId)
    return
  }
  const { error } = await supabase.from('notifications').delete().eq('id', notificationId)
  if (error) throw error
}

/**
 * Vaciar la bandeja de golpe.
 *
 * El filtro por `user_id` es redundante con la política `notifications_delete_own`
 * —RLS ya impide tocar las de otro—, pero va explícito a propósito: un DELETE
 * sin `where` contra una tabla compartida no debería depender de que la política
 * esté bien puesta para no ser una catástrofe.
 */
export async function deleteAllNotifications(userId: string, role: Role): Promise<void> {
  if (!supabase) {
    for (const notification of demoSeed(userId, role)) {
      if (notification.audience === 'personal') deletedDemoIds.add(notification.id)
    }
    return
  }
  // `audience = 'personal'` NO es cosmético. El botón vive bajo "Tus avisos",
  // enseña un recuento de avisos personales y promete borrar ESE número. Sin
  // este filtro el DELETE se llevaba también los de `audience: 'admin'` —la
  // cola de denuncias del equipo, que ni se cuenta ni se enseña ahí—, así que
  // un administrador que vaciaba su bandeja destruía de paso avisos de trabajo
  // que nunca vio mencionados en la confirmación.
  const { error } = await supabase
    .from('notifications')
    .delete()
    .eq('user_id', userId)
    .eq('audience', 'personal')
  if (error) throw error
}

export async function markCategoryRead(
  userId: string,
  category: NotificationCategory,
): Promise<void> {
  if (!supabase) {
    for (const notification of demoNotifications(userId, 'admin')) {
      if (notification.category === category) demoRead.add(notification.id)
    }
    return
  }
  // El `user_id` es redundante con la política RLS, igual que en el borrado
  // masivo. Va explícito por el mismo motivo: un UPDATE cuyo alcance depende
  // solo de que la política esté bien puesta es una bomba esperando un descuido.
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('category', category)
    .is('read_at', null)
  if (error) throw error
}

/**
 * El usuario con sesión, o `null` si no la hay (o si no hay Supabase: el modo
 * demo no tiene servidor al que registrarse).
 *
 * `getSession()` espera a que supabase-js termine de leer la sesión guardada,
 * así que al arrancar no devuelve «sin sesión» solo porque todavía no cargó.
 */
export async function getPushSessionUserId(): Promise<string | null> {
  if (!supabase) return null
  const {
    data: { session },
  } = await supabase.auth.getSession()
  return session?.user.id ?? null
}

/**
 * Le cuenta al servidor la suscripción de este navegador.
 *
 * `oldEndpoint` es el último endpoint que el servidor confirmó para este
 * navegador, si es distinto del actual: así la base le pasa las entregas
 * pendientes a la suscripción nueva y borra la vieja en vez de dejarla huérfana
 * (en iOS el endpoint rota solo). Solo viaja cuando hay algo que mover.
 *
 * Si la base aún no tiene la versión de cinco argumentos, se reintenta sin él:
 * el frontend puede salir antes que la migración, y no puede dejar de registrar
 * dispositivos por eso.
 */
export async function registerPushSubscription(
  subscription: PushSubscription,
  oldEndpoint: string | null = null,
): Promise<void> {
  if (!supabase) throw new Error('Web Push requiere una conexión a Supabase.')
  const serialized = subscription.toJSON()
  if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys.auth) {
    throw new Error('El navegador entregó una suscripción incompleta.')
  }

  const params = {
    p_endpoint: serialized.endpoint,
    p_p256dh: serialized.keys.p256dh,
    p_auth: serialized.keys.auth,
    p_user_agent: navigator.userAgent,
  }
  const moved = oldEndpoint && oldEndpoint !== serialized.endpoint ? oldEndpoint : null

  let { error } = await supabase.rpc(
    'register_push_subscription',
    moved ? { ...params, p_old_endpoint: moved } : params,
  )
  if (error && moved && isMissingFunction(error)) {
    ;({ error } = await supabase.rpc('register_push_subscription', params))
  }
  if (error) throw error
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from('push_subscriptions').delete().eq('endpoint', endpoint)
  if (error) throw error
}

export async function markNotificationFromUrl(): Promise<void> {
  const initialUrl = new URL(window.location.href)
  const notificationId = initialUrl.searchParams.get('notification')
  if (!notificationId) return

  await setNotificationRead(notificationId, true)
  // Releer la URL actual tras el await: `MapPage` puede haber consumido `?pin=`
  // mientras tanto y escribir `initialUrl` lo restauraría en el historial.
  const currentUrl = new URL(window.location.href)
  if (!currentUrl.searchParams.has('notification')) return
  currentUrl.searchParams.delete('notification')
  window.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`)
}
