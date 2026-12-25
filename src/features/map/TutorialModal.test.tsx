import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '@/shared/lib/i18n'
import { TUTORIAL_SEEN_KEY, useUIStore } from '@/shared/stores/uiStore'
import { useAuthStore } from '@/features/auth/authStore'
import { TutorialModal } from './TutorialModal'

function mount() {
  render(
    <MemoryRouter initialEntries={['/mapa']}>
      <Routes>
        <Route path="/mapa" element={<TutorialModal />} />
        <Route path="/mapa/tutorial" element={<h1>Práctica</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))
const heading = () => screen.getByRole('heading').textContent

describe('Bienvenida del mapa', () => {
  beforeEach(() => {
    localStorage.clear()
    useAuthStore.setState({ loading: false, user: null, role: 'guest' })
    useUIStore.getState().openTutorial()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    delete window.__deferredPwaPrompt
  })

  it('espera la sesión y el perfil antes de presentar la primera lámina', () => {
    useAuthStore.setState({ loading: true })
    mount()
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => useAuthStore.getState().signInDemo('student'))
    const user = useAuthStore.getState().user!
    act(() => useAuthStore.setState({ loading: false, user: { ...user, faculty_id: null } }))
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => useAuthStore.setState({ user: { ...user, faculty_id: 'ingenieria' } }))
    expect(heading()).toBe('Bienvenido a UDP Map')
  })

  it('avanza y retrocede con botones, puntos, teclado y deslizamiento', () => {
    mount()
    expect(screen.getByText('Paso 1 de 6')).toBeInTheDocument()
    click('Siguiente')
    expect(heading()).toBe('¿Dónde queda mi sala?')
    button('Volver').focus()
    click('Volver')
    expect(screen.getByRole('dialog')).toHaveFocus()
    expect(heading()).toBe('Bienvenido a UDP Map')
    click('¿Qué está pasando?')
    expect(button('¿Qué está pasando?')).toHaveAttribute('aria-current', 'step')
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'ArrowLeft' })
    expect(heading()).toBe('Muévete por la UDP')
    const swipe = (dx: number, dy = 0) => {
      const target = screen.getByRole('heading')
      const touches = [{ clientX: 150, clientY: 120 }]
      fireEvent.touchStart(target, { touches, changedTouches: touches })
      fireEvent.touchEnd(target, { changedTouches: [{ clientX: 150 + dx, clientY: 120 + dy }] })
    }
    swipe(85, 160)
    expect(heading()).toBe('Muévete por la UDP')
    swipe(85)
    expect(heading()).toBe('¿Dónde queda mi sala?')
    swipe(-85)
    expect(heading()).toBe('Muévete por la UDP')
  })

  it('omite y permite repetir desde el principio sin ofrecer una segunda ventana', () => {
    mount()
    click('Siguiente')
    click('Omitir')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem(TUTORIAL_SEEN_KEY)).toBe('true')
    act(() => useUIStore.getState().openTutorial())
    expect(heading()).toBe('Bienvenido a UDP Map')
    click('Siempre a mano')
    click('Explorar mapa')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(useUIStore.getState().tutorialOpen).toBe(false)
  })

  it('en modo instalado mantiene la sexta lámina y muestra que ya está instalada', () => {
    const original = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
      ...original(query),
      matches: query === '(display-mode: standalone)',
    }))
    mount()
    click('Siempre a mano')
    expect(screen.getByText('Paso 6 de 6')).toBeInTheDocument()
    expect(heading()).toBe('Siempre a mano')
    expect(screen.getByRole('status')).toHaveTextContent('Ya tienes instalada UDP Map')
    expect(screen.queryByRole('button', { name: 'Instalar UDP Map' })).toBeNull()
    click('Aprender a usarlo')
    expect(heading()).toBe('Práctica')
    expect(localStorage.getItem(TUTORIAL_SEEN_KEY)).toBe('true')
  })

  it('en iPhone muestra instrucciones sin impedir la entrada al mapa', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone')
    mount()
    click('Siempre a mano')
    click('Cómo instalar en iPhone')
    expect(screen.getByRole('status')).toHaveTextContent('Agregar a inicio')
    click('Explorar mapa')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('si hay beforeinstallprompt usa el botón nativo aunque el UA diga iPhone', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone')
    window.__deferredPwaPrompt = Object.assign(new Event('beforeinstallprompt'), {
      prompt: vi.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'dismissed' as const }),
    })
    mount()
    click('Siempre a mano')
    expect(button('Instalar UDP Map')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cómo instalar en iPhone' })).toBeNull()
  })

  it('la instalación es opcional y no se ofrece dos veces al volver', async () => {
    const prompt = vi.fn().mockResolvedValue(undefined)
    window.__deferredPwaPrompt = Object.assign(new Event('beforeinstallprompt'), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    })
    mount()
    click('Siempre a mano')
    expect(prompt).not.toHaveBeenCalled()
    click('Instalar UDP Map')
    expect(await screen.findByRole('status')).toHaveTextContent('instalada')
    expect(prompt).toHaveBeenCalledTimes(1)
    click('Volver')
    click('Siguiente')
    expect(screen.getByRole('status')).toHaveTextContent('instalada')
    click('Aprender a usarlo')
    expect(heading()).toBe('Práctica')
  })
})
