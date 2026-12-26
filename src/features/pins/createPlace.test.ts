import { beforeEach, describe, expect, it, vi } from 'vitest'

// Sin Supabase, `createPin` toma la rama demo, que replica la regla SQL de
// `20261224020000_student_place_suggestions.sql`.
vi.mock('@/shared/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  PHOTOS_BUCKET: 'pin-photos',
}))

const {
  createPin,
  verifyPin,
  updatePin,
  deletePin,
  deletePinWithReason,
  unverifyPin,
  verifyEvent,
  unverifyEvent,
  rejectPlaceSuggestion,
} = await import('./api')
const { fetchNotifications } = await import('@/features/notifications/api')
const { preferenceFor } = await import('@/features/notifications/preferencesApi')
const { demoDb, demoPinCreationEvents } = await import('./demoStore')
const { useAuthStore } = await import('@/features/auth/authStore')

const BASE_INPUT = {
  type: 'place' as const,
  title: 'Sala de prueba',
  description: null,
  facultyId: null,
  floor: null,
  userId: 'test-student',
  userName: 'Estudiante Test',
}

describe('createPin — lugares sugeridos por estudiantes (Bloque B.1)', () => {
  beforeEach(() => {
    demoDb.pins = demoDb.pins.filter(
      (p) => p.creator_id !== 'test-student' && p.creator_id !== 'test-mod',
    )
    demoPinCreationEvents.splice(
      0,
      demoPinCreationEvents.length,
      ...demoPinCreationEvents.filter(
        (e) => e.creator_id !== 'test-student' && e.creator_id !== 'test-mod',
      ),
    )
    useAuthStore.setState({ role: 'student' })
  })

  it('estudiante crea una sala como lugar visible con 30 días pendiente de verificación', async () => {
    const before = Date.now()
    const pin = await createPin(
      { ...BASE_INPUT, categoryId: 'sala', lat: -33.4411, lng: -70.6611 },
      [],
    )
    expect(pin.type).toBe('place')
    expect(pin.is_permanent).toBe(false)
    expect(pin.expires_at).not.toBeNull()
    const remainingHours = (new Date(pin.expires_at!).getTime() - before) / 3600_000
    expect(remainingHours).toBeGreaterThan(719)
    expect(remainingHours).toBeLessThan(721)
  })

  it('estudiante también puede sugerir un baño o una biblioteca como lugar con 30 días pendiente', async () => {
    const pin = await createPin(
      { ...BASE_INPUT, title: 'Baño Piso 2', categoryId: 'bano', lat: -33.4419, lng: -70.6619 },
      [],
    )
    expect(pin.type).toBe('place')
    expect(pin.category_id).toBe('bano')
    expect(pin.is_permanent).toBe(false)
    expect(pin.expires_at).not.toBeNull()

    const biblio = await createPin(
      {
        ...BASE_INPUT,
        title: 'Biblioteca FIC',
        categoryId: 'biblioteca',
        lat: -33.442,
        lng: -70.662,
      },
      [],
    )
    expect(biblio.type).toBe('place')
    expect(biblio.category_id).toBe('biblioteca')
    expect(biblio.is_permanent).toBe(false)
    expect(biblio.expires_at).not.toBeNull()
  })

  it('estudiante puede sugerir infraestructura fija ampliada (microondas, bicicletero, comida fija)', async () => {
    for (const [idx, categoryId] of (['microondas', 'bicicletero', 'comida'] as const).entries()) {
      const pin = await createPin(
        {
          ...BASE_INPUT,
          title: `Lugar ${categoryId}`,
          categoryId,
          lat: -33.4431 + idx * 0.0002,
          lng: -70.6631 + idx * 0.0002,
        },
        [],
      )
      expect(pin.type).toBe('place')
      expect(pin.category_id).toBe(categoryId)
      expect(pin.is_permanent).toBe(false)
      expect(pin.expires_at).not.toBeNull()
    }
  })

  it('estudiante no puede publicar entrada ni categorías efímeras o de staff como lugar', async () => {
    await expect(
      createPin({ ...BASE_INPUT, categoryId: 'entrada', lat: -33.4412, lng: -70.6612 }, []),
    ).rejects.toThrow()
    await expect(
      createPin({ ...BASE_INPUT, categoryId: 'food-truck', lat: -33.4413, lng: -70.6613 }, []),
    ).rejects.toThrow()
    await expect(
      createPin({ ...BASE_INPUT, categoryId: 'easter-egg', lat: -33.44135, lng: -70.66135 }, []),
    ).rejects.toThrow()
  })

  it('entrada nunca es reporte y no admite reclasificación estudiantil', async () => {
    const input = { ...BASE_INPUT, categoryId: 'sala', lat: -33.4416, lng: -70.6616 }
    const pin = await createPin(input, [])
    await expect(updatePin(pin.id, { categoryId: 'entrada' })).rejects.toThrow()
    useAuthStore.setState({ role: 'admin' })
    await expect(
      createPin({ ...input, type: 'report', categoryId: 'entrada' }, []),
    ).rejects.toThrow('ENTRANCE')
  })

  it('recupera el origen de una sugerencia y rechaza verificarla si ya venció', async () => {
    const pin = await createPin(
      { ...BASE_INPUT, categoryId: 'casino', lat: -33.4417, lng: -70.6617 },
      [],
    )
    useAuthStore.setState({ role: 'moderator' })
    await verifyPin(pin.id)
    await unverifyPin(pin.id)
    const original = demoDb.pins.find((p) => p.id === pin.id)!
    expect(original.type).toBe('place')
    original.expires_at = new Date(0).toISOString()
    await expect(verifyPin(pin.id)).rejects.toThrow('PIN_EXPIRED')
  })

  it('editar no quita reconocimiento y retirar requiere revisión', async () => {
    const { createContentReport, resolveModerationReport } = await import('../moderation/api')
    const pin = await createPin(
      { ...BASE_INPUT, categoryId: 'sala', lat: -33.4418, lng: -70.6618 },
      [],
    )
    useAuthStore.setState({ role: 'moderator' })
    await verifyPin(pin.id)
    useAuthStore.setState({ role: 'student' })
    await updatePin(pin.id, { title: 'Sala editada' })
    expect(demoDb.pins.find((p) => p.id === pin.id)).toMatchObject({
      is_permanent: true,
      creator_id: 'test-student',
      title: 'Sala editada',
    })
    await expect(deletePin(pin)).rejects.toThrow('REVIEW_REQUIRED')
    const input = {
      targetType: 'pin' as const,
      targetId: pin.id,
      reporterId: 'test-student',
      reason: 'owner_removal' as const,
    }
    await expect(createContentReport({ ...input, reporterId: 'otra persona' })).rejects.toThrow()
    const id = await createContentReport(input)
    expect(await createContentReport(input)).toBe(id)
    useAuthStore.setState({ role: 'admin' })
    await resolveModerationReport(id, 'dismiss')
    expect(demoDb.pins.some((p) => p.id === pin.id)).toBe(true)
    await resolveModerationReport(await createContentReport(input), 'delete')
    expect(demoDb.pins.some((p) => p.id === pin.id)).toBe(false)
  })

  it('moderador crea lugar permanente directo y también puede verificar un lugar sugerido', async () => {
    const pending = await createPin(
      { ...BASE_INPUT, categoryId: 'computacion', lat: -33.4414, lng: -70.6614 },
      [],
    )
    expect(pending.is_permanent).toBe(false)

    useAuthStore.setState({ role: 'moderator' })
    const direct = await createPin(
      {
        ...BASE_INPUT,
        userId: 'test-mod',
        userName: 'Mod Test',
        categoryId: 'entrada',
        lat: -33.4415,
        lng: -70.6615,
      },
      [],
    )
    expect(direct.is_permanent).toBe(true)
    expect(direct.is_official).toBe(true)
    expect(direct.official_entity_name).toBe('Equipo UDP')
    expect(direct.expires_at).toBeNull()

    await verifyPin(pending.id, 'Equipo UDP')
    const verified = demoDb.pins.find((p) => p.id === pending.id)
    expect(verified?.is_permanent).toBe(true)
    expect(verified?.expires_at).toBeNull()
    expect(verified?.verifier_entity_name).toBe('Equipo UDP')
  })

  it('admin sin «Publicar como Oficial» recorre el flujo pendiente, notifica y se auto-verifica sin karma', async () => {
    useAuthStore.setState({
      role: 'admin',
      user: { id: 'test-mod', name: 'Admin Test' } as never,
    })
    const draft = await createPin(
      {
        ...BASE_INPUT,
        title: 'Biblioteca de prueba',
        userId: 'test-mod',
        userName: 'Admin Test',
        categoryId: 'biblioteca',
        isOfficial: false,
        lat: -33.4425,
        lng: -70.6625,
      },
      [],
    )
    expect(draft.is_permanent).toBe(false)
    expect(draft.is_official).toBe(false)
    expect(draft.expires_at).not.toBeNull()

    const adminAlerts = await fetchNotifications('test-mod', 'admin')
    expect(
      adminAlerts.some(
        (n) => n.audience === 'admin' && n.payload?.kind === 'place_suggestion' && n.payload?.pinId === draft.id,
      ),
    ).toBe(true)

    await verifyPin(draft.id, 'Administración UDP', '¡Gracias por revisar!')
    const verified = demoDb.pins.find((p) => p.id === draft.id)
    expect(verified?.is_permanent).toBe(true)
    expect(verified?.verifier_entity_name).toBe('Administración UDP')

    const personalAlerts = await fetchNotifications('test-mod', 'admin')
    const verifiedNotice = personalAlerts.find(
      (n) => n.audience === 'personal' && n.type === 'pin_verified' && n.payload?.pinId === draft.id,
    )
    expect(verifiedNotice).toBeTruthy()
    expect(verifiedNotice?.payload?.karma).toBe(0)
    expect(verifiedNotice?.payload?.note).toBe('¡Gracias por revisar!')
  })

  it('rechazar una sugerencia pendiente la elimina y notifica al autor', async () => {
    const pending = await createPin(
      {
        ...BASE_INPUT,
        title: 'Sala duplicada',
        categoryId: 'sala',
        lat: -33.4426,
        lng: -70.6626,
      },
      [],
    )
    useAuthStore.setState({ role: 'admin', user: { id: 'test-mod', name: 'Admin' } as never })
    await rejectPlaceSuggestion(pending.id, 'Ya existía esta sala en el piso 2.')
    expect(demoDb.pins.some((p) => p.id === pending.id)).toBe(false)

    const authorAlerts = await fetchNotifications('test-student', 'student')
    expect(
      authorAlerts.some(
        (n) =>
          n.payload?.kind === 'place_rejected' &&
          n.body.includes('Ya existía esta sala en el piso 2.'),
      ),
    ).toBe(true)
  })

  it('eventos aplican tope de 7 días (comunidad) y 60 días (oficiales) y avisan al buzón admin si no son oficiales', async () => {
    const start = new Date(Date.now() + 3600_000)
    const plusDays = (days: number) => new Date(start.getTime() + days * 24 * 3600_000).toISOString()

    await expect(
      createPin(
        {
          ...BASE_INPUT,
          type: 'event',
          title: 'Evento eterno',
          categoryId: 'taller',
          startsAt: start.toISOString(),
          endsAt: plusDays(8),
          lat: -33.4441,
          lng: -70.6641,
        },
        [],
      ),
    ).rejects.toThrow('EVENT_TOO_LONG_UNOFFICIAL')

    const communityEvent = await createPin(
      {
        ...BASE_INPUT,
        type: 'event',
        title: 'Ciclo de cine',
        categoryId: 'cine',
        startsAt: start.toISOString(),
        endsAt: plusDays(3),
        lat: -33.4442,
        lng: -70.6642,
      },
      [],
    )
    expect(communityEvent.type).toBe('event')
    expect(communityEvent.is_official).toBe(false)

    const adminAlerts = await fetchNotifications('test-mod', 'admin')
    expect(
      adminAlerts.some(
        (n) =>
          n.audience === 'admin' &&
          n.payload?.kind === 'unofficial_event' &&
          n.payload?.pinId === communityEvent.id &&
          n.url === `/mapa?pin=${communityEvent.id}`,
      ),
    ).toBe(true)

    useAuthStore.setState({ role: 'admin', user: { id: 'test-mod', name: 'Admin' } as never })
    const officialExpo = await createPin(
      {
        ...BASE_INPUT,
        type: 'event',
        userId: 'test-mod',
        userName: 'Admin',
        title: 'Exposición del mes',
        categoryId: 'exposicion',
        isOfficial: true,
        startsAt: start.toISOString(),
        endsAt: plusDays(30),
        lat: -33.4443,
        lng: -70.6643,
      },
      [],
    )
    expect(officialExpo.is_official).toBe(true)

    await expect(
      createPin(
        {
          ...BASE_INPUT,
          type: 'event',
          userId: 'test-mod',
          userName: 'Admin',
          title: 'Exposición demasiado larga',
          categoryId: 'exposicion',
          isOfficial: true,
          startsAt: start.toISOString(),
          endsAt: plusDays(61),
          lat: -33.4444,
          lng: -70.6644,
        },
        [],
      ),
    ).rejects.toThrow('EVENT_TOO_LONG_OFFICIAL')
  })

  it('fijar un reporte efímero (p. ej. food-truck) sigue permitido y envía el aviso irónico al autor', async () => {
    const report = await createPin(
      {
        ...BASE_INPUT,
        type: 'report',
        title: 'Food truck de Monster',
        categoryId: 'food-truck',
        lat: -33.4448,
        lng: -70.6648,
      },
      [],
    )
    expect(report.type).toBe('report')
    expect(report.is_permanent).toBe(false)

    useAuthStore.setState({ role: 'admin', user: { id: 'test-mod', name: 'Admin' } as never })
    await verifyPin(report.id, 'Administración UDP')

    const promoted = demoDb.pins.find((p) => p.id === report.id)
    expect(promoted?.is_permanent).toBe(true)
    expect(promoted?.verified_from).toBe('report')

    const authorAlerts = await fetchNotifications('test-student', 'student')
    const notice = authorAlerts.find(
      (n) => n.audience === 'personal' && n.type === 'pin_verified' && n.payload?.pinId === report.id,
    )
    expect(notice?.title).toContain('Ascenso inesperado')
    expect(notice?.payload?.ephemeralPromoted).toBe(true)
    expect(notice?.body).toContain('se puede revocar')
  })

  it('eliminar el pin de otra persona con motivo notifica al autor y quitar verificación sin motivo igual avisa', async () => {
    const pin = await createPin(
      {
        ...BASE_INPUT,
        title: 'Pin temporal de prueba',
        type: 'report',
        categoryId: 'incidencia',
        lat: -33.4451,
        lng: -70.6651,
      },
      [],
    )
    useAuthStore.setState({ role: 'admin', user: { id: 'test-mod', name: 'Admin' } as never })
    await verifyPin(pin.id, 'Administración UDP')
    await unverifyPin(pin.id, 24)

    const afterUnverify = await fetchNotifications('test-student', 'student')
    expect(
      afterUnverify.some(
        (n) => n.payload?.kind === 'pin_unverified' && n.payload?.pinId === pin.id && n.payload?.reason === null,
      ),
    ).toBe(true)

    await deletePinWithReason(pin, 'Se resolvió la incidencia.')
    expect(demoDb.pins.some((p) => p.id === pin.id)).toBe(false)

    const afterDelete = await fetchNotifications('test-student', 'student')
    const deletedNotice = afterDelete.find(
      (n) => n.payload?.kind === 'pin_deleted' && n.payload?.pinTitle === 'Pin temporal de prueba',
    )
    expect(deletedNotice).toBeTruthy()
    expect(deletedNotice?.payload?.reason).toBe('Se resolvió la incidencia.')
  })

  it('verificar y desverificar un evento conserva su fecha sin hacerlo permanente, y events_verified nace con App ON / Push OFF', async () => {
    expect(preferenceFor([], 'events')).toEqual({ category: 'events', in_app: true, push: true })
    expect(preferenceFor([], 'events_verified')).toEqual({
      category: 'events_verified',
      in_app: true,
      push: false,
    })

    const start = new Date(Date.now() + 3600_000).toISOString()
    const end = new Date(Date.now() + 5 * 3600_000).toISOString()
    const ev = await createPin(
      {
        ...BASE_INPUT,
        type: 'event',
        title: 'Taller comunitario de prueba',
        categoryId: 'taller',
        startsAt: start,
        endsAt: end,
        lat: -33.4455,
        lng: -70.6655,
      },
      [],
    )

    useAuthStore.setState({ role: 'admin', user: { id: 'test-mod', name: 'Admin' } as never })
    await verifyEvent(ev.id, '¡Excelente iniciativa!')

    const verified = demoDb.pins.find((p) => p.id === ev.id)!
    expect(verified.type).toBe('event')
    expect(verified.is_permanent).toBe(false)
    expect(verified.expires_at).toBe(end)
    expect(verified.verifier_entity_name).toBe('Administración UDP')

    const authorAlerts = await fetchNotifications('test-student', 'student')
    const verifiedAlert = authorAlerts.find(
      (n) => n.type === 'pin_verified' && n.payload?.pinId === ev.id,
    )
    expect(verifiedAlert?.payload?.isEvent).toBe(true)
    expect(verifiedAlert?.payload?.note).toBe('¡Excelente iniciativa!')

    await unverifyEvent(ev.id, 'Cambió el horario.')
    expect(demoDb.pins.find((p) => p.id === ev.id)?.verifier_entity_name).toBeNull()

    const afterUnverify = await fetchNotifications('test-student', 'student')
    expect(
      afterUnverify.some(
        (n) =>
          n.payload?.kind === 'pin_unverified' &&
          n.payload?.isEvent === true &&
          n.payload?.reason === 'Cambió el horario.',
      ),
    ).toBe(true)
  })
})
