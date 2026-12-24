import { beforeEach, describe, expect, it, vi } from 'vitest'

// Sin Supabase, `createPin` toma la rama demo, que replica la regla SQL de
// `20261224020000_student_place_suggestions.sql`.
vi.mock('@/shared/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: false,
  PHOTOS_BUCKET: 'pin-photos',
}))

const { createPin, verifyPin } = await import('./api')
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
    demoDb.pins = demoDb.pins.filter((p) => p.creator_id !== 'test-student' && p.creator_id !== 'test-mod')
    demoPinCreationEvents.splice(
      0,
      demoPinCreationEvents.length,
      ...demoPinCreationEvents.filter((e) => e.creator_id !== 'test-student' && e.creator_id !== 'test-mod'),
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

  it('estudiante no puede publicar entrada ni categorías fuera de la lista permitida', async () => {
    await expect(
      createPin({ ...BASE_INPUT, categoryId: 'entrada', lat: -33.4412, lng: -70.6612 }, []),
    ).rejects.toThrow()
    await expect(
      createPin({ ...BASE_INPUT, categoryId: 'comida', lat: -33.4413, lng: -70.6613 }, []),
    ).rejects.toThrow()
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
    expect(direct.expires_at).toBeNull()

    await verifyPin(pending.id, 'Equipo UDP')
    const verified = demoDb.pins.find((p) => p.id === pending.id)
    expect(verified?.is_permanent).toBe(true)
    expect(verified?.expires_at).toBeNull()
    expect(verified?.verifier_entity_name).toBe('Equipo UDP')
  })
})
