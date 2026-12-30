import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/shared/lib/i18n'
import { useUIStore } from '@/shared/stores/uiStore'
import { ReleaseNotesModal } from './ReleaseNotesModal'
import { UpdatePrompt } from './UpdatePrompt'

describe('UpdatePrompt y ReleaseNotesModal', () => {
  beforeEach(() => {
    localStorage.clear()
    useUIStore.getState().closeReleaseNotes()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('muestra la tarjeta minimalista centrada y abre Notas de versión con las novedades entrantes', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        buildId: 'new-server-build-999',
        version: '1.0.0-alpha.3+abc1234',
        improvements: ['Rutas peatonales más limpias en FIC.'],
      }),
    } as Response)

    render(
      <>
        <UpdatePrompt />
        <ReleaseNotesModal />
      </>,
    )

    await waitFor(() => {
      expect(screen.getByText('Actualización disponible')).toBeInTheDocument()
    })

    // Muestra versión corta sin el hash +abc1234 y NO vuelca toda la lista dentro de la tarjeta
    expect(screen.getByText('v1.0.0-alpha.3')).toBeInTheDocument()
    expect(screen.queryByText('Rutas peatonales más limpias en FIC.')).not.toBeInTheDocument()

    // Abrir Notas de versión desde el enlace
    fireEvent.click(screen.getByRole('button', { name: /Ver notas de versión/i }))
    expect(await screen.findByText('Notas de versión')).toBeInTheDocument()
    expect(screen.getByText('Rutas peatonales más limpias en FIC.')).toBeInTheDocument()
  })
})
