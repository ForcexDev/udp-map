import { describe, expect, it } from 'vitest'
import { uniqueBuildingId } from './buildingId'

describe('uniqueBuildingId', () => {
  it('usa el nombre cuando está libre', () => {
    expect(uniqueBuildingId('ingenieria', 'Cofradía y IEEE', [])).toBe('ingenieria-cofradia-y-ieee')
  })

  it('no reutiliza el id de un edificio que ya existe', () => {
    // Reutilizarlo hacía que el alta sobrescribiera al edificio existente.
    const existing = [{ id: 'ingenieria-edificio' }, { id: 'ingenieria-edificio-2' }]
    expect(uniqueBuildingId('ingenieria', 'Edificio', existing)).toBe('ingenieria-edificio-3')
  })
})
