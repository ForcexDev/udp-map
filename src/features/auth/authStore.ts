import { create } from 'zustand'
import { supabase, isSupabaseConfigured } from '@/shared/lib/supabase'
import type { Role } from '@/shared/types/database'
import { isUdpEmail } from './permissions'
import { disablePushOnThisDevice } from '@/features/notifications/pushStore'

interface AuthUser {
  id: string
  email: string
  name: string
  avatarUrl: string | null
  faculty_id?: string | null
  career?: string | null
  createdAt?: string | null
}

interface AuthState {
  user: AuthUser | null
  role: Role
  loading: boolean
  init: () => void
  signInWithGoogle: () => Promise<void>
  signInWithIdToken: (idToken: string) => Promise<void>
  signInDemo: (role: 'student' | 'admin') => void
  signOut: () => Promise<void>
  updateProfile: (facultyId: string, career: string, name?: string) => Promise<void>
}

const DEMO_KEY = 'udpmap.demoRole'

async function fetchProfile(userId: string): Promise<{
  role: Role
  name: string | null
  faculty_id: string | null
  career: string | null
  created_at: string | null
}> {
  if (!supabase)
    return { role: 'guest', name: null, faculty_id: null, career: null, created_at: null }
  const { data, error } = await supabase
    .from('profiles')
    .select('role, name, faculty_id, career, created_at')
    .eq('id', userId)
    .single()

  // Propagar el fallo evita devolver `faculty_id: null` por un corte de red y
  // encerrar a una cuenta ya configurada en el modal obligatorio de facultad.
  if (error) throw error

  const role = (data?.role as Role | undefined) ?? 'student'
  let name = data?.name as string | undefined

  // Auto-format full uppercase names (like Google Auth defaults)
  if (name && name === name.toUpperCase()) {
    const words = name
      .trim()
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    // If it has 3+ words (e.g. EZEQUIEL LEANDRO MORALES HERRERA), pick 1st and 3rd.
    const shortName = words.length >= 3 ? `${words[0]} ${words[2]}` : words.join(' ')
    if (shortName !== name) {
      name = shortName
      supabase.from('profiles').update({ name: shortName }).eq('id', userId).then()
    }
  }

  const faculty_id = (data?.faculty_id as string | undefined) ?? null
  const career = (data?.career as string | undefined) ?? null
  const created_at = (data?.created_at as string | undefined) ?? null

  return { role, name: name ?? null, faculty_id, career, created_at }
}

/** Fecha "miembro desde" persistente para el modo demo (sin Supabase) */
function demoSince(): string {
  let v = localStorage.getItem('udpmap.demoSince')
  if (!v) {
    v = new Date().toISOString()
    localStorage.setItem('udpmap.demoSince', v)
  }
  return v
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  role: 'guest',
  loading: isSupabaseConfigured,

  init: () => {
    if (!supabase) {
      // Modo demo: restaurar sesión demo persistida
      const demoRole = localStorage.getItem(DEMO_KEY)
      if (demoRole === 'student' || demoRole === 'admin') {
        set({
          user: {
            id: `demo-${demoRole}`,
            email: `${demoRole}@mail.udp.cl`,
            name: demoRole === 'admin' ? 'Admin Demo' : 'Estudiante Demo',
            avatarUrl: null,
            faculty_id: 'ingenieria',
            career: 'Ingeniería Civil en Informática y Telecomunicaciones',
            createdAt: demoSince(),
          },
          role: demoRole,
          loading: false,
        })
      }
      return
    }

    supabase.auth.onAuthStateChange((_event, session) => {
      const su = session?.user
      if (!su?.email) {
        set({ user: null, role: 'guest', loading: false })
        return
      }
      // Solo comunidad UDP: cerrar sesión a dominios ajenos (también validado en DB)
      if (!isUdpEmail(su.email)) {
        void supabase!.auth.signOut()
        useAuthStore.getState().signOut()
        return
      }
      const user: AuthUser = {
        id: su.id,
        email: su.email,
        name: (su.user_metadata?.full_name as string | undefined) ?? su.email.split('@')[0],
        avatarUrl: (su.user_metadata?.avatar_url as string | undefined) ?? null,
        faculty_id: undefined,
        career: undefined,
      }
      // `loading` NO se apaga aquí, y es la corrección de un bug concreto:
      // entrar a /admin/mapeo por URL o recargar la página rebotaba al mapa.
      //
      // La sesión llega en este callback, pero el ROL llega después, en el
      // fetchProfile de abajo. Apagando `loading` ya, `AdminLayout` se
      // reevaluaba con `loading: false` y `role: 'guest'` —su valor inicial— y
      // disparaba su `<Navigate to="/mapa" replace />` antes de que el rol
      // real apareciera. Era una carrera, así que a veces funcionaba: solo
      // fallaba cuando la consulta del perfil tardaba lo normal.
      //
      // Nadie más lee `loading` salvo ese guard, así que estirarlo hasta saber
      // el rol no le añade esperas a ninguna otra pantalla.
      set((state) =>
        // Conservar el perfil ya cargado evita vaciar `faculty_id` o `name`
        // mientras llega la consulta tras eventos como TOKEN_REFRESHED.
        state.user?.id === su.id
          ? state
          : { user },
      )
      void fetchProfile(su.id)
        .then(({ role, name, faculty_id, career, created_at }) => {
          set((state) => ({
            role,
            user: state.user
              ? {
                  ...state.user,
                  name: name || state.user.name,
                  faculty_id,
                  career,
                  createdAt: created_at,
                }
              : null,
          }))
        })
        .catch((cause: unknown) => {
          console.error('[auth] No se pudo leer el perfil:', cause)
        })
        // En `finally` y no en `then`: si la consulta del perfil falla, dejar
        // `loading` en true encerraría a quien entre a /admin en un spinner
        // eterno. Sin rol se le trata como invitado, que es lo correcto.
        .finally(() => set({ loading: false }))
    })
  },

  signInWithGoogle: async () => {
    if (!supabase) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: { hd: 'mail.udp.cl', prompt: 'select_account' },
      },
    })
  },

  signInWithIdToken: async (idToken: string) => {
    if (!supabase) return
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
    })
    if (error) {
      console.error('Error in Google ID Token sign in:', error.message)
      throw error
    }
  },

  signInDemo: (role) => {
    localStorage.setItem(DEMO_KEY, role)
    set({
      user: {
        id: `demo-${role}`,
        email: `${role}@mail.udp.cl`,
        name: role === 'admin' ? 'Admin Demo' : 'Estudiante Demo',
        avatarUrl: null,
        faculty_id: 'ingenieria',
        career: 'Ingeniería Civil en Informática y Telecomunicaciones',
        createdAt: demoSince(),
      },
      role,
      loading: false,
    })
  },

  signOut: async () => {
    localStorage.removeItem(DEMO_KEY)
    if (supabase) {
      // ANTES de cerrar la sesión: borrar la fila del servidor la necesita. La
      // baja desuscribe primero el navegador y reinicia el store de push; ver
      // `disablePushOnThisDevice`.
      try {
        await disablePushOnThisDevice()
      } catch (error) {
        console.error('No se pudo eliminar la suscripción Web Push al cerrar sesión.', error)
      }
      await supabase.auth.signOut()
    }
    set({ user: null, role: 'guest', loading: false })
  },

  updateProfile: async (facultyId, career, name) => {
    const { user } = useAuthStore.getState()
    if (!user) return

    const trimmedName = name?.trim()
    const normalizedCareer = career.trim() || null
    if (supabase) {
      const payload: Record<string, string | null> = {
        faculty_id: facultyId,
        career: normalizedCareer,
      }
      if (trimmedName) payload.name = trimmedName
      const { error } = await supabase.from('profiles').update(payload).eq('id', user.id)
      if (error) throw error
    }
    set((state) => ({
      user: state.user
        ? {
            ...state.user,
            faculty_id: facultyId,
            career: normalizedCareer,
            name: trimmedName || state.user.name,
          }
        : null,
    }))
  },
}))
