import { supabase, PHOTOS_BUCKET } from '@/shared/lib/supabase'
import { isMissingFunction } from '@/shared/utils/rpcErrors'
import { fetchPublicProfiles, type PublicProfile } from '@/shared/lib/publicProfiles'
import type {
  Pin,
  PinComment,
  PinScheduleDraft,
  PinScheduleItem,
  PinType,
} from '@/shared/types/database'
import type { Bounds } from '@/shared/utils/geo'
import { isInBounds } from '@/shared/utils/geo'
import { expiresAtFromTtl, isLivePin } from '@/shared/utils/expiry'
import {
  categoryById,
  isStudentPlaceCategory,
  MAX_OFFICIAL_EVENT_DAYS,
  MAX_UNOFFICIAL_EVENT_DAYS,
} from '@/shared/data/campusData'
import { facultyIdAt } from '@/shared/data/facultyStore'
import { indoorLocationAt, mappingSnapshot } from '@/features/mapping/mappingCache'
import { validatePinFloor } from '@/shared/utils/floorValidation'
import { normalizeFloorRange } from '@/shared/utils/floorVisibility'
import type { PinFilters } from '@/shared/stores/filterStore'
import { compressImage, photoStoragePath } from './photos'
import {
  demoDb,
  demoAddPhotos,
  demoRemovePhotos,
  demoVerifyPin,
  demoUnverifyPin,
  demoVerifyEvent,
  demoUnverifyEvent,
  demoExtendPinTTL,
  demoPinCreationEvents,
  demoSchedules,
  demoReplaceSchedule,
} from './demoStore'
import { useAuthStore } from '@/features/auth/authStore'
import { can } from '@/features/auth/permissions'
import { hasReachedDailyPinLimit } from '@/shared/utils/rateLimit'
import { isPinLocationOccupied } from '@/shared/utils/pinLocation'
import { applyVoteTransition } from '@/shared/utils/vote'

interface CreatePinInput {
  type: PinType
  title: string
  description: string | null
  categoryId: string | null
  /** Omitir para que la asigne el perímetro; `null` para dejarla sin facultad
   *  a propósito. El tipo decía `string | null` y el código ya distinguía
   *  `undefined`, o sea que mentía. */
  facultyId?: string | null
  lat: number
  lng: number
  userId: string
  userName: string
  isOfficial?: boolean
  officialEntityName?: string | null
  startsAt?: string | null
  endsAt?: string | null
  /** La planta la elige quien publica; edificio y área se deducen del punto. */
  floor?: number | null
  /** Extremo superior opcional para pines multipiso (p. ej. casino -2 y -1). */
  floorTo?: number | null
  roomCode?: string | null
}

const nowIso = () => new Date().toISOString()
const DAY_MS = 24 * 60 * 60 * 1000

function assertEventDuration(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
  isOfficial: boolean,
) {
  if (!startsAt || !endsAt) return
  const diff = Date.parse(endsAt) - Date.parse(startsAt)
  if (Number.isNaN(diff)) return
  if (diff <= 0) throw new Error('La hora de término debe ser posterior al inicio.')
  if (!isOfficial && diff > MAX_UNOFFICIAL_EVENT_DAYS * DAY_MS) {
    throw new Error('EVENT_TOO_LONG_UNOFFICIAL')
  }
  if (isOfficial && diff > MAX_OFFICIAL_EVENT_DAYS * DAY_MS) {
    throw new Error('EVENT_TOO_LONG_OFFICIAL')
  }
}

// ── Lectura limitada a 300 pines, con bounds opcionales (docs/referencia/repositorio.md, pines) ──

export async function fetchPins(bounds: Bounds | null, filters: PinFilters): Promise<Pin[]> {
  if (!supabase) {
    return demoDb.pins.filter(
      (p) =>
        isLivePin(p) &&
        filters.types.includes(p.type) &&
        (!filters.categoryId || p.category_id === filters.categoryId) &&
        (!filters.facultyId || p.faculty_id === filters.facultyId) &&
        (!bounds || isInBounds(p, bounds)),
    )
  }

  let query = supabase
    .from('pins')
    .select('*, pin_photos(*)')
    .in('type', filters.types)
    .or(`is_permanent.eq.true,expires_at.gt.${nowIso()}`)
    .order('created_at', { ascending: false })
    .limit(300)

  if (bounds) {
    query = query
      .gte('lat', bounds.south)
      .lte('lat', bounds.north)
      .gte('lng', bounds.west)
      .lte('lng', bounds.east)
  }
  if (filters.categoryId) query = query.eq('category_id', filters.categoryId)
  if (filters.facultyId) query = query.eq('faculty_id', filters.facultyId)

  try {
    const { data, error } = await query
    if (error) {
      console.error('Error fetching pins from Supabase:', error)
      return []
    }

    const rows = (data ?? []) as Pin[]

    // Un fallo resolviendo nombres no debe dejar el mapa sin pines: se degrada a
    // creator_name null, igual que antes de existir la vista profiles_public.
    const creators = await fetchPublicProfiles(rows.map((p) => p.creator_id)).catch((err) => {
      console.error('Error fetching pin creator names:', err)
      return new Map<string, PublicProfile>()
    })

    return rows.map((p) => ({
      ...p,
      creator_name: (p.creator_id ? creators.get(p.creator_id)?.name : undefined) ?? null,
    }))
  } catch (err) {
    console.error('Unexpected error fetching pins:', err)
    return []
  }
}

export const ROUTING_INFRA_CATEGORIES = ['entrada', 'ascensor', 'escalera', 'rampa'] as const
const ROUTING_INFRA_SET: ReadonlySet<string> = new Set(ROUTING_INFRA_CATEGORIES)

/**
 * Carga TODOS los pines vivos de infraestructura de ruteo (`entrada`, `ascensor`,
 * `escalera`, `rampa`) sin recorte de bounds, sin filtros de usuario y sin tope
 * de 300 filas. Así filtrar el mapa por «Comida» o mirar otra facultad nunca
 * oculta las puertas ni los ascensores al motor de rutas.
 */
export async function fetchRoutingInfraPins(): Promise<Pin[]> {
  if (!supabase) {
    return demoDb.pins.filter(
      (p) => isLivePin(p) && p.category_id !== null && ROUTING_INFRA_SET.has(p.category_id),
    )
  }

  try {
    const { data, error } = await supabase
      .from('pins')
      .select('*')
      .in('category_id', [...ROUTING_INFRA_CATEGORIES])
      .or(`is_permanent.eq.true,expires_at.gt.${nowIso()}`)

    if (error) {
      console.error('Error fetching routing infra pins:', error)
      return []
    }
    return (data ?? []) as Pin[]
  } catch (err) {
    console.error('Unexpected error fetching routing infra pins:', err)
    return []
  }
}

// ── Subida de fotos: todo o nada ──
//
// Antes esto era un bucle que subía y registraba foto por foto y cortaba al
// primer error, sin deshacer lo ya hecho. Como el modal conserva los archivos
// elegidos cuando falla, volver a guardar los subía todos otra vez: los que sí
// se habían registrado quedaban duplicados en el pin, y los de la primera
// tanda, huérfanos en Storage.
//
// Ahora se suben todos, se registran en un único insert, y si algo falla se
// retiran los archivos recién subidos. Un reintento arranca siempre limpio.
async function uploadPinPhotos(pinId: string, userId: string, files: File[]): Promise<void> {
  if (!supabase || files.length === 0) return

  const uploaded: { path: string; url: string; width: number; height: number }[] = []

  try {
    for (const file of files) {
      const { blob, width, height } = await compressImage(file)
      const path = photoStoragePath(userId)
      const { error: upErr } = await supabase.storage
        .from(PHOTOS_BUCKET)
        .upload(path, blob, { contentType: 'image/jpeg' })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from(PHOTOS_BUCKET).getPublicUrl(path)
      uploaded.push({ path, url: pub.publicUrl, width, height })
    }

    const { error: photoErr } = await supabase
      .from('pin_photos')
      .insert(uploaded.map(({ url, width, height }) => ({ pin_id: pinId, url, width, height })))
    if (photoErr) throw photoErr
  } catch (err) {
    // Nada quedó registrado en la tabla, así que estos archivos no los va a
    // recoger nadie: se retiran aquí mismo.
    if (uploaded.length > 0) {
      await supabase.storage.from(PHOTOS_BUCKET).remove(uploaded.map((p) => p.path))
    }
    throw err
  }
}

// ── Creación con N fotos (compresión + manejo de error + UUID) ──

/**
 * El pin creado. `photosFailed` / `scheduleFailed` marcan que el pin existe
 * pero esa parte accesoria no llegó a guardarse.
 */
export type CreatedPin = Pin & { photosFailed?: boolean; scheduleFailed?: boolean }

export async function createPin(
  input: CreatePinInput,
  photos: File[],
  schedule: PinScheduleDraft[] = [],
): Promise<CreatedPin> {
  const category = input.categoryId ? categoryById(input.categoryId) : undefined
  const isPlace = input.type === 'place'
  // Este cálculo solo manda en MODO DEMO, donde arma el pin en memoria más
  // abajo. Contra la base real se envía como p_expires_at y el servidor lo
  // ignora: desde la migración 20260803120300 el plazo lo deduce él mismo de
  // categories.ttl_hours, para que no lo decida el navegador.
  let expires_at = isPlace ? null : expiresAtFromTtl(category?.ttl_hours ?? 24)
  if (input.type === 'event' && input.endsAt) {
    expires_at = input.endsAt
  }
  // Cluster automático por perímetro: si el usuario no eligió facultad y el
  // pin cae dentro de un perímetro trazado (hoy solo Ingeniería), se asigna solo.
  const facultyId =
    input.facultyId !== undefined ? input.facultyId : facultyIdAt(input.lat, input.lng)
  // Edificio y área salen del punto; la planta (y opcionalmente su rango) viene
  // del formulario. Sin la planta no se puede resolver el área.
  const { floor, floorTo } = normalizeFloorRange(input.floor ?? null, input.floorTo ?? null)
  const indoor = indoorLocationAt(input.lat, input.lng, floor)

  if (!supabase) {
    const role = useAuthStore.getState().role
    const isModerator = role === 'moderator' || role === 'admin'
    if (input.categoryId === 'entrada' && (!isModerator || !isPlace))
      throw new Error('ENTRANCE_REQUIRES_STAFF_PLACE')
    if (isPlace && !isModerator && !isStudentPlaceCategory(input.categoryId)) {
      throw new Error('Esta categoría de lugar solo puede publicarla un moderador o administrador')
    }
    const isOfficial = isModerator && (Boolean(input.isOfficial) || input.categoryId === 'entrada')
    if (input.type === 'event') {
      assertEventDuration(input.startsAt, input.endsAt, isOfficial)
    }
    const officialEntity = isOfficial
      ? input.officialEntityName?.trim() ||
        (role === 'admin' ? 'Administración UDP' : 'Equipo UDP')
      : null
    const isPermanent = isPlace && isOfficial
    const demoExpiresAt = isPermanent ? null : isPlace ? expiresAtFromTtl(720) : expires_at
    const hasDailyLimit = !isModerator
    if (hasDailyLimit && hasReachedDailyPinLimit(demoPinCreationEvents, input.userId)) {
      throw new Error('DAILY_PIN_LIMIT_REACHED')
    }
    if (isPinLocationOccupied(demoDb.pins, input.lat, input.lng, floor, null, Date.now(), floorTo)) {
      throw new Error('PIN_LOCATION_OCCUPIED')
    }
    // Lo que en la base hace trg_validate_pin_floor. Aquí no hay servidor que
    // lo imponga, y sin esto el modo demo aceptaría plantas que la app con base
    // rechaza.
    const rejection = validatePinFloor(mappingSnapshot(), {
      floor,
      floorTo,
      buildingId: indoor.buildingId,
      facultyId,
    })
    if (rejection) throw new Error(rejection)

    const pin: Pin = {
      id: crypto.randomUUID(),
      type: input.type,
      title: input.title,
      description: input.description,
      category_id: input.categoryId,
      faculty_id: facultyId,
      lat: input.lat,
      lng: input.lng,
      floor,
      floor_to: floorTo,
      building_id: indoor.buildingId,
      area_id: indoor.areaId,
      room_code: input.roomCode ?? null,
      building: null,
      creator_id: input.userId,
      creator_name: input.userName,
      votes_up: 0,
      votes_down: 0,
      reports: 0,
      is_permanent: isPermanent,
      expires_at: demoExpiresAt,
      starts_at: input.startsAt ?? null,
      ends_at: input.endsAt ?? null,
      is_official: isOfficial,
      official_entity_name: officialEntity,
      created_at: nowIso(),
      pin_photos: [],
    }
    demoDb.pins.unshift(pin)
    demoPinCreationEvents.push({ creator_id: input.userId, created_at: pin.created_at })
    if (isPlace && !isPermanent) {
      const { recordDemoPlaceSuggestion } = await import('@/features/notifications/api')
      recordDemoPlaceSuggestion(pin)
    }
    if (input.type === 'event' && !isOfficial) {
      const { recordDemoUnofficialEvent } = await import('@/features/notifications/api')
      recordDemoUnofficialEvent(pin)
    }
    demoAddPhotos(pin.id, photos)
    if (schedule.length > 0) demoReplaceSchedule(pin.id, schedule)
    return pin
  }

  const { data, error } = await supabase
    .rpc('create_pin_with_daily_limit', {
      p_type: input.type,
      p_title: input.title,
      p_description: input.description,
      p_category_id: input.categoryId,
      p_faculty_id: facultyId,
      p_lat: input.lat,
      p_lng: input.lng,
      p_is_official: input.isOfficial ?? false,
      p_official_entity_name: input.officialEntityName ?? null,
      p_expires_at: expires_at,
      p_starts_at: input.startsAt ?? null,
      p_ends_at: input.endsAt ?? null,
      p_floor: floor,
      p_building_id: indoor.buildingId,
      p_area_id: indoor.areaId,
      p_room_code: input.roomCode ?? null,
      // Solo se envía `p_floor_to` cuando hay rango: así pines de una sola
      // planta siguen funcionando incluso antes de aplicar la migración SQL.
      ...(floorTo !== null ? { p_floor_to: floorTo } : {}),
    })
    .select()
    .single()
  // Se propaga el error tal cual y no envuelto en un Error: envolverlo perdía el
  // SQLSTATE, que es lo que distingue un mensaje escrito para el usuario de un
  // fallo técnico (ver shared/utils/dbError.ts).
  if (error) throw error
  const pin = data as Pin

  // El pin ya existe. Si las fotos fallan no se puede propagar el error como si
  // la creación entera hubiera fallado: el usuario reintentaría y crearía un
  // segundo pin, que además chocaría contra prevent_occupied_pin_location por
  // estar en la misma coordenada. Se informa del fallo parcial y quien llama
  // decide qué contar. El programa sigue el mismo criterio.
  let scheduleFailed = false
  if (schedule.length > 0) {
    try {
      await replacePinSchedule(pin.id, schedule)
    } catch (err) {
      console.error('El pin se creó pero su programa no pudo guardarse', err)
      scheduleFailed = true
    }
  }

  try {
    await uploadPinPhotos(pin.id, input.userId, photos)
  } catch (err) {
    console.error('El pin se creó pero sus fotos no pudieron subirse', err)
    return { ...pin, photosFailed: true, ...(scheduleFailed ? { scheduleFailed } : {}) }
  }
  return scheduleFailed ? { ...pin, scheduleFailed } : pin
}

// ── Programa (schedule) de un evento ──────────────────────────────────────
//
// pin_schedule_items no tiene policy de update: el autor reemplaza el set
// entero. Reconciliar filas una a una no aporta nada aquí (son cuatro campos
// sin identidad propia para el usuario) y sí abre la puerta a ediciones
// parciales a medio aplicar.

export async function fetchPinSchedule(pinId: string): Promise<PinScheduleItem[]> {
  if (!supabase) {
    return [...(demoSchedules.get(pinId) ?? [])].sort((a, b) =>
      a.starts_at.localeCompare(b.starts_at),
    )
  }

  const { data, error } = await supabase
    .from('pin_schedule_items')
    .select('*')
    .eq('pin_id', pinId)
    .order('starts_at', { ascending: true })
    .order('sort_order', { ascending: true })

  if (error) {
    console.error('Error fetching pin schedule:', error)
    return []
  }
  return (data ?? []) as PinScheduleItem[]
}

/** Cuántos bloques tiene cada pin, en una sola consulta (para la agenda). */
export async function fetchScheduleCounts(pinIds: string[]): Promise<Record<string, number>> {
  if (pinIds.length === 0) return {}

  if (!supabase) {
    return Object.fromEntries(pinIds.map((id) => [id, demoSchedules.get(id)?.length ?? 0]))
  }

  const { data, error } = await supabase
    .from('pin_schedule_items')
    .select('pin_id')
    .in('pin_id', pinIds)

  if (error || !data) {
    console.error('Error fetching schedule counts:', error)
    return {}
  }
  return (data as { pin_id: string }[]).reduce<Record<string, number>>((acc, row) => {
    acc[row.pin_id] = (acc[row.pin_id] ?? 0) + 1
    return acc
  }, {})
}

export async function replacePinSchedule(pinId: string, items: PinScheduleDraft[]): Promise<void> {
  if (!supabase) {
    demoReplaceSchedule(pinId, items)
    return
  }

  const { error: delErr } = await supabase.from('pin_schedule_items').delete().eq('pin_id', pinId)
  if (delErr) throw delErr

  if (items.length === 0) return

  const { error: insErr } = await supabase.from('pin_schedule_items').insert(
    items.map((item, i) => ({
      pin_id: pinId,
      starts_at: item.starts_at,
      ends_at: item.ends_at,
      title: item.title,
      subtitle: item.subtitle,
      sort_order: item.sort_order ?? i,
    })),
  )
  if (insErr) throw insErr
}

export async function updatePin(
  pinId: string,
  input: Partial<CreatePinInput>,
  options?: {
    newPhotos?: File[]
    deletedPhotoIds?: string[]
    /** undefined = no tocar el programa; [] = borrarlo. */
    schedule?: PinScheduleDraft[]
  },
): Promise<void> {
  const { newPhotos = [], deletedPhotoIds = [], schedule } = options ?? {}

  if (!supabase) {
    const pin = demoDb.pins.find((p) => p.id === pinId)
    if (pin) {
      const isModerator = can(useAuthStore.getState().role, 'pin.moderate')
      const isVerified = pin.is_permanent
      const canEditStruct = !isVerified || isModerator

      const nextType = isModerator ? (input.type ?? pin.type) : pin.type
      const nextCategory = input.categoryId === undefined ? pin.category_id : input.categoryId
      const nextIsOfficial =
        isModerator && input.isOfficial !== undefined ? input.isOfficial : pin.is_official
      const nextStartsAt = input.startsAt !== undefined ? input.startsAt : pin.starts_at
      const nextEndsAt = input.endsAt !== undefined ? input.endsAt : pin.ends_at
      if (nextCategory === 'entrada' && (!isModerator || nextType !== 'place' || !isVerified))
        throw new Error('ENTRANCE_REQUIRES_STAFF_PLACE')
      if (
        !isModerator &&
        nextType === 'place' &&
        !isVerified &&
        !isStudentPlaceCategory(nextCategory)
      )
        throw new Error('INVALID_PLACE_CATEGORY')
      if (
        nextType === 'event' &&
        (nextStartsAt !== pin.starts_at ||
          nextEndsAt !== pin.ends_at ||
          nextIsOfficial !== pin.is_official ||
          nextType !== pin.type)
      ) {
        assertEventDuration(nextStartsAt, nextEndsAt, nextIsOfficial)
      }
      const before = { ...pin }
      if (canEditStruct) {
        if (input.categoryId !== undefined) pin.category_id = input.categoryId
        if (input.facultyId !== undefined) pin.faculty_id = input.facultyId
      }

      pin.type = nextType
      // La planta (y su rango multipiso) y el código los elige el autor,
      // verificado el pin o no: corregir en qué piso(s) está un lugar es justo
      // la edición que hace falta.
      if (input.floor !== undefined || input.floorTo !== undefined) {
        const rawFloor = input.floor !== undefined ? input.floor : pin.floor
        const rawFloorTo = input.floorTo !== undefined ? input.floorTo : (pin.floor_to ?? null)
        const nextRange = normalizeFloorRange(rawFloor, rawFloorTo)
        const floorChanged =
          nextRange.floor !== pin.floor || nextRange.floorTo !== (pin.floor_to ?? null)
        if (floorChanged) {
          // Mismo criterio que el trigger de la base: la cerradura de ubicación
          // única incluye el rango de plantas, así que cambiarlo puede chocar.
          if (
            isPinLocationOccupied(
              demoDb.pins,
              pin.lat,
              pin.lng,
              nextRange.floor,
              pin.id,
              Date.now(),
              nextRange.floorTo,
            )
          ) {
            throw new Error('PIN_LOCATION_OCCUPIED')
          }
          const rejection = validatePinFloor(mappingSnapshot(), {
            floor: nextRange.floor,
            floorTo: nextRange.floorTo,
            buildingId: pin.building_id,
            facultyId: input.facultyId !== undefined ? input.facultyId : pin.faculty_id,
          })
          if (rejection) throw new Error(rejection)
          // El área colgaba de la planta vieja; en la nueva ya no vale.
          pin.area_id = null
          pin.floor = nextRange.floor
          pin.floor_to = nextRange.floorTo
        }
      }
      if (input.title !== undefined) pin.title = input.title
      if (input.description !== undefined) pin.description = input.description
      if (input.roomCode !== undefined) pin.room_code = input.roomCode
      if (isVerified && !isModerator && pin.creator_id === useAuthStore.getState().user?.id) {
        const { recordDemoPlaceEdit } = await import('@/features/notifications/api')
        recordDemoPlaceEdit(before, pin)
      }
      if (isModerator && input.isOfficial !== undefined) pin.is_official = input.isOfficial
      if (isModerator && input.officialEntityName !== undefined)
        pin.official_entity_name = input.officialEntityName
      if (input.startsAt !== undefined) pin.starts_at = input.startsAt
      if (input.endsAt !== undefined) {
        pin.ends_at = input.endsAt
        if (pin.type === 'event') pin.expires_at = input.endsAt
      }
      if (deletedPhotoIds.length > 0) demoRemovePhotos(pinId, deletedPhotoIds)
      if (newPhotos.length > 0) demoAddPhotos(pinId, newPhotos)
      if (schedule !== undefined) demoReplaceSchedule(pinId, schedule)
    }
    return
  }

  // 1. Actualizar datos base.
  //
  // `floor` y `room_code` van aquí y no por una RPC porque el autor los puede
  // escribir directamente: protect_pin_sensitive_fields protege building_id y
  // area_id —que se deducen del punto— pero deja estos dos, que son decisiones
  // de quien publica. Del area_id al cambiar de planta se encarga el trigger.
  const normalizedUpdateRange =
    input.floor !== undefined || input.floorTo !== undefined
      ? normalizeFloorRange(input.floor ?? null, input.floorTo ?? null)
      : null

  const { error } = await supabase
    .from('pins')
    .update({
      title: input.title,
      description: input.description,
      category_id: input.categoryId,
      faculty_id: input.facultyId,
      type: input.type,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      ...(input.floor !== undefined
        ? { floor: normalizedUpdateRange ? normalizedUpdateRange.floor : input.floor }
        : {}),
      ...(input.floorTo !== undefined
        ? { floor_to: normalizedUpdateRange ? normalizedUpdateRange.floorTo : input.floorTo }
        : {}),
      ...(input.roomCode !== undefined ? { room_code: input.roomCode } : {}),
      ...(input.type === 'event' && input.endsAt !== undefined ? { expires_at: input.endsAt } : {}),
      ...(input.isOfficial !== undefined ? { is_official: input.isOfficial } : {}),
      ...(input.officialEntityName !== undefined
        ? { official_entity_name: input.officialEntityName }
        : {}),
    })
    .eq('id', pinId)
  if (error) throw error

  // 2. Eliminar fotos. Solo la fila: al borrarse, un trigger encola la ruta del
  //    archivo y el recolector (Edge Function storage-gc) lo retira de Storage.
  if (deletedPhotoIds.length > 0) {
    const { error: delErr } = await supabase.from('pin_photos').delete().in('id', deletedPhotoIds)
    if (delErr) throw delErr
  }

  // 3. Reemplazar el programa si se envió uno
  if (schedule !== undefined) {
    await replacePinSchedule(pinId, schedule)
  }

  // 4. Subir nuevas fotos
  if (input.userId) {
    await uploadPinPhotos(pinId, input.userId, newPhotos)
  }
}

// ── Borrado (dueño o mod/admin vía RLS) + limpieza de Storage ──

export async function deletePin(pin: Pin): Promise<void> {
  if (!supabase) {
    const current = demoDb.pins.find((p) => p.id === pin.id)
    if (current?.is_permanent && !can(useAuthStore.getState().role, 'pin.moderate'))
      throw new Error('REVIEW_REQUIRED')
    demoDb.pins = demoDb.pins.filter((p) => p.id !== pin.id)
    demoDb.comments.delete(pin.id)
    demoDb.votes.delete(pin.id)
    demoSchedules.delete(pin.id)
    return
  }
  // Los archivos de Storage ya no se borran desde aquí. Al caer el pin, sus
  // filas de pin_photos caen en cascada y el trigger encola cada ruta para el
  // recolector. Así queda un único dueño de esa limpieza, que además cubre los
  // otros tres caminos de borrado —panel de admin, moderación y el cron de
  // expiración— que antes dejaban los archivos colgando.
  const { error } = await supabase.from('pins').delete().eq('id', pin.id).select('id').single()
  if (error) throw error
}

/**
 * Retiro de un pin por moderador o admin con motivo opcional para el autor.
 * Si la RPC nueva aún no se aplicó en Supabase, cae al borrado estándar sin romper.
 */
export async function deletePinWithReason(pin: Pin, reason?: string | null): Promise<void> {
  const cleanReason = reason?.trim() || null
  if (!supabase) {
    const { role, user } = useAuthStore.getState()
    if (!can(role, 'pin.moderate')) throw new Error('FORBIDDEN')
    const current = demoDb.pins.find((p) => p.id === pin.id) ?? pin
    demoDb.pins = demoDb.pins.filter((p) => p.id !== pin.id)
    demoDb.comments.delete(pin.id)
    demoDb.votes.delete(pin.id)
    demoSchedules.delete(pin.id)
    if (current.creator_id && (current.creator_id !== user?.id || Boolean(cleanReason))) {
      const { recordDemoPinDeleted } = await import('@/features/notifications/api')
      recordDemoPinDeleted(current, cleanReason)
    }
    return
  }

  const { error } = await supabase.rpc('moderator_delete_pin', {
    p_pin: pin.id,
    p_reason: cleanReason,
  })
  if (error && isMissingFunction(error)) {
    await deletePin(pin)
    return
  }
  if (error) throw error
}

// ── Votos: RPC atómico (1 voto por usuario, reemplaza localStorage v1) ──

interface PinVoteResult {
  votesUp: number
  votesDown: number
  userVote: 1 | -1 | null
}

export async function votePin(
  pinId: string,
  value: 1 | -1,
  userId: string,
): Promise<PinVoteResult | null> {
  if (!supabase) {
    const pin = demoDb.pins.find((p) => p.id === pinId)
    if (!pin) return null
    const votes = demoDb.votes.get(pinId) ?? new Map<string, 1 | -1>()
    const previousVote = votes.get(userId)
    const transition = applyVoteTransition(previousVote, value, pin.votes_up, pin.votes_down)
    if (transition.userVote === null) {
      votes.delete(userId)
    } else {
      votes.set(userId, transition.userVote)
    }
    pin.votes_up = transition.votesUp
    pin.votes_down = transition.votesDown
    demoDb.votes.set(pinId, votes)
    return transition
  }
  const { data, error } = await supabase.rpc('vote_pin', { p_pin: pinId, p_value: value })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return null
  return {
    votesUp: Number(row.votes_up),
    votesDown: Number(row.votes_down),
    userVote: row.user_vote === 1 || row.user_vote === -1 ? row.user_vote : null,
  }
}

// ── Permanente & Verificación (moderador/admin, RPC security definer) ──

export async function makePermanent(
  pinId: string,
  verifierName: string = 'Equipo UDP',
): Promise<void> {
  return verifyPin(pinId, verifierName)
}

export async function verifyPin(
  pinId: string,
  verifierName: string = 'Equipo UDP',
  note?: string | null,
): Promise<void> {
  if (!supabase) {
    const { role, user } = useAuthStore.getState()
    if (!can(role, 'pin.makePermanent')) throw new Error('FORBIDDEN')
    const entity = role === 'admin' ? 'Administración UDP' : 'Equipo UDP'
    const pin = demoDb.pins.find((p) => p.id === pinId)
    const selfVerify = Boolean(pin && user && pin.creator_id === user.id)
    demoVerifyPin(pinId, entity)
    if (pin) {
      const { recordDemoPinVerified } = await import('@/features/notifications/api')
      recordDemoPinVerified(pin, note, selfVerify)
    }
    return
  }
  const cleanNote = note?.trim()
  const args: Record<string, unknown> = {
    p_pin: pinId,
    p_verifier_name: verifierName,
  }
  // Solo envía `p_note` si trae texto para seguir compatible antes de aplicar la migración.
  if (cleanNote) args.p_note = cleanNote
  const { error } = await supabase.rpc('verify_and_make_permanent', args)
  if (error) throw error
}

/**
 * Deshace una verificación: recupera el tipo original con plazo y el autor
 * devuelve los 25 de karma que le dio la verificación. La insignia de
 * Cartógrafo no se retira: los badges de este proyecto son permanentes.
 *
 * Existe porque verificar es un juicio humano sobre cada pin —la misma
 * categoría puede describir un sitio fijo o algo que está pasando ahora— y sin
 * vuelta atrás un moderador equivocado solo podía borrar el aporte.
 */
export async function unverifyPin(
  pinId: string,
  hours: number = 24,
  reason?: string | null,
): Promise<void> {
  if (!supabase) {
    if (!can(useAuthStore.getState().role, 'pin.makePermanent')) throw new Error('FORBIDDEN')
    const pin = demoDb.pins.find((p) => p.id === pinId)
    demoUnverifyPin(pinId, hours)
    if (pin) {
      const { recordDemoPinUnverified } = await import('@/features/notifications/api')
      recordDemoPinUnverified(pin, reason)
    }
    return
  }
  const cleanReason = reason?.trim()
  const args: Record<string, unknown> = {
    p_pin: pinId,
    p_hours: hours,
  }
  if (cleanReason) args.p_reason = cleanReason
  const { error } = await supabase.rpc('unverify_pin', args)
  if (error) throw error
}

/** Verifica un evento comunitario en 1 toque sin volverlo permanente ni quitar su autoría. */
export async function verifyEvent(pinId: string, note?: string | null): Promise<void> {
  if (!supabase) {
    const { role, user } = useAuthStore.getState()
    if (!can(role, 'pin.makePermanent')) throw new Error('FORBIDDEN')
    const entity = role === 'admin' ? 'Administración UDP' : 'Equipo UDP'
    const pin = demoDb.pins.find((p) => p.id === pinId)
    const selfVerify = Boolean(pin && user && pin.creator_id === user.id)
    demoVerifyEvent(pinId, entity)
    if (pin) {
      const { recordDemoEventVerified } = await import('@/features/notifications/api')
      recordDemoEventVerified(pin, note, selfVerify)
    }
    return
  }
  const cleanNote = note?.trim()
  const args: Record<string, unknown> = { p_pin: pinId }
  if (cleanNote) args.p_note = cleanNote
  const { error } = await supabase.rpc('verify_event', args)
  if (error) throw error
}

/** Retira el sello de verificación de un evento comunitario (el evento sigue publicado). */
export async function unverifyEvent(pinId: string, reason?: string | null): Promise<void> {
  if (!supabase) {
    if (!can(useAuthStore.getState().role, 'pin.makePermanent')) throw new Error('FORBIDDEN')
    const pin = demoDb.pins.find((p) => p.id === pinId)
    demoUnverifyEvent(pinId)
    if (pin) {
      const { recordDemoEventUnverified } = await import('@/features/notifications/api')
      recordDemoEventUnverified(pin, reason)
    }
    return
  }
  const cleanReason = reason?.trim()
  const args: Record<string, unknown> = { p_pin: pinId }
  if (cleanReason) args.p_reason = cleanReason
  const { error } = await supabase.rpc('unverify_event', args)
  if (error) throw error
}

/** Rechaza una sugerencia de lugar pendiente con motivo amable y retira el pin. */
export async function rejectPlaceSuggestion(pinId: string, reason?: string | null): Promise<void> {
  if (!supabase) {
    if (!can(useAuthStore.getState().role, 'pin.makePermanent')) throw new Error('FORBIDDEN')
    const idx = demoDb.pins.findIndex((p) => p.id === pinId)
    if (idx === -1) throw new Error('Pin no encontrado.')
    const pin = demoDb.pins[idx]
    if (pin.type !== 'place' || pin.is_permanent) {
      throw new Error('Solo se pueden rechazar sugerencias de lugar pendientes.')
    }
    demoDb.pins.splice(idx, 1)
    const { recordDemoPlaceRejected } = await import('@/features/notifications/api')
    recordDemoPlaceRejected(pin, reason)
    return
  }
  const { error } = await supabase.rpc('reject_place_suggestion', {
    p_pin: pinId,
    p_reason: reason?.trim() || null,
  })
  if (error) throw error
}

export async function extendPinTTL(pinId: string, hours: number = 24): Promise<void> {
  if (!supabase) {
    demoExtendPinTTL(pinId, hours)
    return
  }
  const { error } = await supabase.rpc('extend_pin_ttl', {
    p_pin: pinId,
    p_hours: hours,
  })
  if (error) throw error
}

// ── Reubicación (moderador/admin) ──

export async function updatePinLocation(pinId: string, lat: number, lng: number): Promise<void> {
  const facultyId = facultyIdAt(lat, lng)

  if (!supabase) {
    const pin = demoDb.pins.find((p) => p.id === pinId)
    if (pin) {
      // Mismo rechazo que trg_authorize_pin_move en la base: sin este, el modo
      // demo dejaría pasar lo único que la interfaz ya no deja intentar, y el
      // editor de mapeo probado sin Supabase mentiría sobre lo que permite.
      if (!can(useAuthStore.getState().role, 'pin.update.location')) {
        throw new Error('Mover un pin de sitio es permiso de moderador.')
      }
      const isModerator = can(useAuthStore.getState().role, 'pin.moderate')
      if (pin.is_permanent && !isModerator) return // Protected fields
      if (
        isPinLocationOccupied(
          demoDb.pins,
          lat,
          lng,
          pin.floor,
          pinId,
          Date.now(),
          pin.floor_to ?? null,
        )
      ) {
        throw new Error('PIN_LOCATION_OCCUPIED')
      }
      const indoor = indoorLocationAt(lat, lng, pin.floor)
      pin.lat = lat
      pin.lng = lng
      pin.faculty_id = facultyId
      pin.building_id = indoor.buildingId
      pin.area_id = indoor.areaId
    }
    return
  }

  // El edificio y el área se recalculan con la planta que el pin ya tiene: al
  // moverlo no cambia de piso, cambia de sitio dentro del mismo. Si se pasara
  // null, un pin del tercero perdería su área al arrastrarlo un metro.
  const { data: current } = await supabase.from('pins').select('floor').eq('id', pinId).single()
  const indoor = indoorLocationAt(lat, lng, (current?.floor as number | null) ?? null)

  const { error } = await supabase
    .from('pins')
    .update({
      lat,
      lng,
      faculty_id: facultyId,
      building_id: indoor.buildingId,
      area_id: indoor.areaId,
    })
    .eq('id', pinId)
  if (error) throw new Error(error.message)
}

/**
 * Enlaza un pin existente a un área trazada en `/admin/mapeo`.
 * Mantiene el pin visible encima del área para que ambos abran la misma ficha
 * y sincroniza `building_id`/`floor` si la planta se asignó justo antes de trazar.
 */
export async function linkPinToArea(
  pinId: string,
  areaId: string,
  location?: { buildingId?: string | null; floor?: number | null },
): Promise<void> {
  const patch: { area_id: string; building_id?: string | null; floor?: number | null } = {
    area_id: areaId,
  }
  if (location?.buildingId !== undefined && location.buildingId !== null) {
    patch.building_id = location.buildingId
  }
  if (location?.floor !== undefined && location.floor !== null) {
    patch.floor = location.floor
  }

  if (!supabase) {
    const pin = demoDb.pins.find((p) => p.id === pinId)
    if (pin) {
      pin.area_id = patch.area_id
      if (patch.building_id !== undefined) pin.building_id = patch.building_id
      if (patch.floor !== undefined) pin.floor = patch.floor
    }
    return
  }
  const { error } = await supabase.from('pins').update(patch).eq('id', pinId)
  if (error) throw new Error(error.message)
}

// ── Favoritos ──

export async function fetchFavoriteIds(userId: string): Promise<string[]> {
  if (!supabase) {
    return [...demoDb.favorites]
      .filter((k) => k.startsWith(`${userId}:`))
      .map((k) => k.split(':')[1])
  }
  const { data, error } = await supabase.from('favorites').select('pin_id').eq('user_id', userId)
  if (error) throw error
  return (data ?? []).map((r) => r.pin_id as string)
}

export async function toggleFavorite(pinId: string, userId: string, next: boolean): Promise<void> {
  if (!supabase) {
    const key = `${userId}:${pinId}`
    if (next) demoDb.favorites.add(key)
    else demoDb.favorites.delete(key)
    return
  }
  if (next) {
    const { error } = await supabase.from('favorites').insert({ pin_id: pinId, user_id: userId })
    if (error) throw error
  } else {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('pin_id', pinId)
      .eq('user_id', userId)
    if (error) throw error
  }
}

// ── Comentarios paginados ──

const COMMENTS_PAGE_SIZE = 20

export async function fetchComments(pinId: string, before?: string): Promise<PinComment[]> {
  if (!supabase) {
    const all = demoDb.comments.get(pinId) ?? []
    return [...all].sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  let query = supabase
    .from('pin_comments')
    .select('*')
    .eq('pin_id', pinId)
    .order('created_at', { ascending: false })
    .limit(COMMENTS_PAGE_SIZE)
  if (before) query = query.lt('created_at', before)
  const { data, error } = await query
  if (error) throw error
  const rows = (data ?? []) as PinComment[]
  const profiles = await fetchPublicProfiles(rows.map((c) => c.author_id))

  return rows
    .map((c) => ({
      ...c,
      author_name: (c.author_id ? profiles.get(c.author_id) : undefined)?.name ?? null,
      author_avatar_url: (c.author_id ? profiles.get(c.author_id) : undefined)?.avatar_url ?? null,
    }))
    .reverse()
}

export async function addComment(
  pinId: string,
  body: string,
  userId: string,
  userName: string,
  userAvatarUrl: string | null,
  parentId: string | null = null,
): Promise<PinComment> {
  if (!supabase) {
    if (parentId && !demoDb.comments.get(pinId)?.some((c) => c.id === parentId))
      throw new Error('Invalid comment parent')
    const comment: PinComment = {
      parent_comment_id: parentId,
      id: crypto.randomUUID(),
      pin_id: pinId,
      author_id: userId,
      author_name: userName,
      author_avatar_url: userAvatarUrl,
      body,
      created_at: nowIso(),
    }
    const list = demoDb.comments.get(pinId) ?? []
    demoDb.comments.set(pinId, [...list, comment])
    return comment
  }
  const { data, error } = await supabase
    .from('pin_comments')
    .insert({
      pin_id: pinId,
      author_id: userId,
      body,
      ...(parentId ? { parent_comment_id: parentId } : {}),
    })
    .select()
    .single()
  if (error) throw error
  return {
    ...(data as PinComment),
    author_name: userName,
    author_avatar_url: userAvatarUrl,
  }
}

export async function deleteComment(commentId: string, pinId: string): Promise<void> {
  if (!supabase) {
    const list = demoDb.comments.get(pinId) ?? []
    demoDb.comments.set(
      pinId,
      list
        .filter((c) => c.id !== commentId)
        .map((c) => (c.parent_comment_id === commentId ? { ...c, parent_comment_id: null } : c)),
    )
    return
  }
  const { error } = await supabase.from('pin_comments').delete().eq('id', commentId)
  if (error) throw error
}
