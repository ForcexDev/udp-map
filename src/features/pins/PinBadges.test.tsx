import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '@/shared/lib/i18n'
import type { Pin } from '@/shared/types/database'
import { PinBadges } from './PinBadges'

const base: Pin = {
  id: 'p1',
  type: 'report',
  title: 'Camión de Monster',
  description: null,
  category_id: 'food-truck',
  faculty_id: null,
  lat: -33.45,
  lng: -70.65,
  floor: null,
  building_id: null,
  area_id: null,
  room_code: null,
  building: null,
  creator_id: 'u1',
  votes_up: 0,
  votes_down: 0,
  reports: 0,
  is_permanent: false,
  expires_at: new Date(Date.now() + 5 * 3600_000).toISOString(),
  starts_at: null,
  ends_at: null,
  is_official: false,
  created_at: new Date().toISOString(),
}

describe('PinBadges', () => {
  it('muestra tipo, categoría y expiración para un report efímero', () => {
    render(
      <MemoryRouter>
        <PinBadges pin={base} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Reporte')).toBeInTheDocument()
    expect(screen.getByText(/Expira/)).toBeInTheDocument()
    expect(screen.queryByText('Permanente')).not.toBeInTheDocument()
  })

  it('muestra badge limpio de verificado sin inventar entidad si no hay verificador', () => {
    render(
      <MemoryRouter>
        <PinBadges
          pin={{ ...base, type: 'place', category_id: null, is_permanent: true, expires_at: null }}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Lugar')).toBeInTheDocument()
    expect(screen.getByText('Verificado')).toBeInTheDocument()
    expect(screen.queryByText(/Centro de Alumnos/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Expira/)).not.toBeInTheDocument()
  })

  it('conserva el crédito del autor y muestra Verificado por cuando hay verificador', () => {
    render(
      <MemoryRouter>
        <PinBadges
          pin={{
            ...base,
            type: 'place',
            creator_name: 'Gabriel González',
            verifier_entity_name: 'Administración UDP',
            is_permanent: true,
            expires_at: null,
          }}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Gabriel González')).toBeInTheDocument()
    expect(screen.getByText(/Verificado por/)).toBeInTheDocument()
    expect(screen.getByText('Administración UDP')).toBeInTheDocument()
  })

  it('muestra Pendiente de revisión para un lugar sugerido todavía temporal', () => {
    render(
      <MemoryRouter>
        <PinBadges pin={{ ...base, type: 'place', is_permanent: false }} />
      </MemoryRouter>,
    )
    expect(screen.getByText('Pendiente de revisión')).toBeInTheDocument()
    expect(screen.getByText(/Expira/)).toBeInTheDocument()
  })
})
