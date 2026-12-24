import { beforeEach, describe, expect, it, vi } from 'vitest'

const signInWithIdToken = vi.fn()
const eq = vi.fn()
const update = vi.fn(() => ({ eq }))

vi.mock('@/shared/lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      signInWithIdToken: (args: unknown) => signInWithIdToken(args),
      onAuthStateChange: vi.fn(),
      signOut: vi.fn(),
    },
    from: () => ({ update }),
  },
}))

const { useAuthStore } = await import('./authStore')

beforeEach(() => {
  signInWithIdToken.mockReset()
  eq.mockReset()
  update.mockClear()
  useAuthStore.setState({
    user: {
      id: 'u-1',
      email: 'a@mail.udp.cl',
      name: 'Ana Soto',
      avatarUrl: null,
      faculty_id: null,
      career: null,
    },
    role: 'student',
    loading: false,
  })
})

describe('authStore — errores visibles en inicio y perfil', () => {
  it('signInWithIdToken propaga el error cuando Supabase rechaza el correo', async () => {
    signInWithIdToken.mockResolvedValue({
      error: new Error('Solo cuentas @mail.udp.cl pueden registrarse en UDP Map'),
    })
    await expect(useAuthStore.getState().signInWithIdToken('tok')).rejects.toThrow(
      /mail\.udp\.cl/i,
    )
  })

  it('updateProfile propaga el error y no muta el usuario local si falla Supabase', async () => {
    eq.mockResolvedValue({ error: new Error('network down') })
    await expect(useAuthStore.getState().updateProfile('derecho', 'Derecho')).rejects.toThrow(
      'network down',
    )
    expect(useAuthStore.getState().user?.faculty_id).toBeNull()
  })

  it('updateProfile normaliza carrera vacía a null al guardar', async () => {
    eq.mockResolvedValue({ error: null })
    await useAuthStore.getState().updateProfile('fac-nueva', '   ')
    expect(update).toHaveBeenCalledWith({ faculty_id: 'fac-nueva', career: null })
    expect(useAuthStore.getState().user?.faculty_id).toBe('fac-nueva')
    expect(useAuthStore.getState().user?.career).toBeNull()
  })
})
