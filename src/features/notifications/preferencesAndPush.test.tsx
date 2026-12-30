import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import '@/shared/lib/i18n'

import type { PushOperation, PushServerSync, PushState } from './pushStore'
import {
  ALL_EVENT_FACULTIES,
  checkedEventFaculties,
  eventFacultyScopeMode,
  resetDemoNotificationPreferences,
  toggleEventFacultySelection,
} from './preferencesApi'
import { NotificationPreferences } from './NotificationPreferences'
import { useAuthStore } from '@/features/auth/authStore'
import { useUIStore } from '@/shared/stores/uiStore'

// ── Mocks para probar `PushCard` en todos sus estados sin red ni navegador ───
const subscribeMock = vi.fn()
const unsubscribeMock = vi.fn()
const retryMock = vi.fn()
const retrySyncMock = vi.fn()

const pushHookState: {
  state: PushState
  error: string | null
  serverSync: PushServerSync
  operation: PushOperation | null
} = {
  state: 'idle',
  error: null,
  serverSync: 'unknown',
  operation: null,
}

vi.mock('@/shared/lib/supabase', () => ({
  supabase: null,
  isSupabaseConfigured: true,
}))

vi.mock('./usePushSubscription', () => ({
  usePushSubscription: () => ({
    ...pushHookState,
    subscribe: subscribeMock,
    unsubscribe: unsubscribeMock,
    retry: retryMock,
    retrySync: retrySyncMock,
  }),
}))

const { PushCard } = await import('./PushCard')

function renderPrefs() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <NotificationPreferences />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  resetDemoNotificationPreferences()
  subscribeMock.mockReset()
  unsubscribeMock.mockReset()
  retryMock.mockReset()
  retrySyncMock.mockReset()
  pushHookState.state = 'idle'
  pushHookState.error = null
  pushHookState.serverSync = 'unknown'
  pushHookState.operation = null
  useAuthStore.setState({
    role: 'student',
    user: {
      id: 'student-1',
      email: 'est@mail.udp.cl',
      name: 'Estudiante',
      avatarUrl: null,
      faculty_id: 'ingenieria',
    },
  })
})

describe('alcance por facultad de eventos verificados', () => {
  it('resuelve los tres modos correctamente (propia, todo el campus y a medida)', () => {
    expect(eventFacultyScopeMode(undefined)).toBe('own')
    expect(eventFacultyScopeMode(null)).toBe('own')
    expect(eventFacultyScopeMode([])).toBe('own')
    expect(eventFacultyScopeMode([ALL_EVENT_FACULTIES])).toBe('all')
    expect(eventFacultyScopeMode(['biblioteca', 'ciencias-sociales'])).toBe('custom')
  })

  it('alternar chips desde Solo mi facultad conserva la propia y vuelve a null al quedar sola o vacía', () => {
    // Partiendo de Solo mi facultad (FIC), tocar Biblioteca suma Biblioteca a FIC.
    const withLib = toggleEventFacultySelection(null, 'biblioteca', 'ingenieria')
    expect(withLib).toEqual(['ingenieria', 'biblioteca'])

    // Sumar Sociales.
    const withSocial = toggleEventFacultySelection(withLib, 'ciencias-sociales', 'ingenieria')
    expect(withSocial).toEqual(['ingenieria', 'biblioteca', 'ciencias-sociales'])

    // Quitar FIC deja Biblioteca + Sociales.
    const withoutOwn = toggleEventFacultySelection(withSocial, 'ingenieria', 'ingenieria')
    expect(withoutOwn).toEqual(['biblioteca', 'ciencias-sociales'])

    // Quitar Biblioteca y Sociales vuelve a null (nunca deja array vacío).
    const onlySocial = toggleEventFacultySelection(withoutOwn, 'biblioteca', 'ingenieria')
    expect(onlySocial).toEqual(['ciencias-sociales'])
    expect(toggleEventFacultySelection(onlySocial, 'ciencias-sociales', 'ingenieria')).toBeNull()

    // Si solo queda la propia facultad, normaliza de vuelta a null (Solo mi facultad).
    expect(toggleEventFacultySelection(['ingenieria', 'biblioteca'], 'biblioteca', 'ingenieria')).toBeNull()

    // Desde Todo el campus, tocar una facultad abre selección a medida con esa facultad.
    expect(toggleEventFacultySelection(['*'], 'biblioteca', 'ingenieria')).toEqual(['biblioteca'])
    expect(toggleEventFacultySelection(['*'], 'ingenieria', 'ingenieria')).toBeNull()

    // Sin facultad en el perfil, tocar Biblioteca inicia lista personalizada con Biblioteca.
    expect(toggleEventFacultySelection(null, 'biblioteca', null)).toEqual(['biblioteca'])
  })

  it('checkedEventFaculties refleja visualmente la facultad propia en modo own y limpia en modo all', () => {
    expect([...checkedEventFaculties(null, 'ingenieria')]).toEqual(['ingenieria'])
    expect([...checkedEventFaculties(null, null)]).toEqual([])
    expect([...checkedEventFaculties(['*'], 'ingenieria')]).toEqual([])
    expect([...checkedEventFaculties(['biblioteca', 'derecho'], 'ingenieria')]).toEqual([
      'biblioteca',
      'derecho',
    ])
  })
})

describe('NotificationPreferences con selector de facultades', () => {
  it('permite elegir Biblioteca y Sociales, cambiar a Todo el campus y ocultar el alcance al apagar App', async () => {
    renderPrefs()

    const scopeBtn = await screen.findByRole('button', {
      name: /Elegir facultades para eventos verificados/i,
    })
    expect(scopeBtn).toHaveTextContent(/Solo mi facultad · Ingeniería y Ciencias/i)

    fireEvent.click(scopeBtn)
    fireEvent.click(screen.getByRole('button', { name: 'Biblioteca Nicanor Parra' }))
    await waitFor(() =>
      expect(scopeBtn).toHaveTextContent('Ingeniería y Ciencias, Biblioteca Nicanor Parra'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ciencias Sociales y Humanidades' }))
    await waitFor(() =>
      expect(scopeBtn).toHaveTextContent('Ingeniería y Ciencias, Biblioteca Nicanor Parra y 1 más'),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Todo el campus' }))
    await waitFor(() => expect(scopeBtn).toHaveTextContent('Todo el campus'))

    // Al apagar App en Eventos verificados, se oculta el selector; al volver a encenderlo, recuerda el alcance.
    const appSwitch = screen.getByRole('switch', { name: /Eventos verificados en la aplicación/i })
    fireEvent.click(appSwitch)
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /Elegir facultades para eventos verificados/i }),
      ).not.toBeInTheDocument(),
    )

    fireEvent.click(appSwitch)
    const reopened = await screen.findByRole('button', {
      name: /Elegir facultades para eventos verificados/i,
    })
    expect(reopened).toHaveTextContent('Todo el campus')
  })
})

describe('PushCard editorial', () => {
  it('pinta esqueleto en unknown sin interruptor que parpadee', () => {
    pushHookState.state = 'unknown'
    render(<PushCard />)
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('usa interruptor nativo para activar y desactivar push', () => {
    pushHookState.state = 'idle'
    const { rerender } = render(<PushCard />)
    const toggle = screen.getByRole('switch', { name: /Activar/i })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(toggle)
    expect(subscribeMock).toHaveBeenCalledTimes(1)

    pushHookState.state = 'subscribed'
    pushHookState.serverSync = 'ok'
    rerender(<PushCard />)
    const activeToggle = screen.getByRole('switch', { name: /Desactivar/i })
    expect(activeToggle).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText(/Activadas en este dispositivo/i)).toBeInTheDocument()
    fireEvent.click(activeToggle)
    expect(unsubscribeMock).toHaveBeenCalledTimes(1)
  })

  it('muestra Reintentar solo cuando falló la sincronización con el servidor y no en no-session', async () => {
    pushHookState.state = 'subscribed'
    pushHookState.serverSync = 'no-session'
    const { rerender } = render(<PushCard />)
    expect(screen.getByText(/Inicia sesión para que el servidor conozca/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reintentar/i })).not.toBeInTheDocument()

    pushHookState.serverSync = 'failed'
    rerender(<PushCard />)
    const retryBtn = screen.getByRole('button', { name: /Reintentar/i })
    fireEvent.click(retryBtn)
    await waitFor(() => expect(retrySyncMock).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(retryBtn).not.toBeDisabled())
  })

  it('resuelve los estados bloqueado, iOS sin instalar y error', () => {
    pushHookState.state = 'denied'
    const { rerender } = render(<PushCard />)
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(screen.getByText(/candado de la barra de direcciones/i)).toBeInTheDocument()

    const openTutorial = vi.fn()
    useUIStore.setState({ openTutorial })
    pushHookState.state = 'ios-not-installed'
    rerender(<PushCard />)
    fireEvent.click(screen.getByRole('button', { name: /Cómo instalar/i }))
    expect(openTutorial).toHaveBeenCalledTimes(1)

    pushHookState.state = 'error'
    pushHookState.error = 'No se pudo conectar.'
    rerender(<PushCard />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar.')
    fireEvent.click(screen.getByRole('button', { name: /Reintentar/i }))
    expect(retryMock).toHaveBeenCalledTimes(1)
  })
})
