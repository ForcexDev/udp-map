import { describe, expect, it } from 'vitest'
import {
  METRO_STATIONS,
  buildAppleMapsUrl,
  buildExternalHandoff,
  buildGoogleMapsUrl,
  findNearestMetro,
} from './index'

describe('googleMapsLink — handoff externo $0 y Metro cercano', () => {
  it('contiene exactamente las 9 estaciones verificadas de Santiago Centro', () => {
    expect(METRO_STATIONS).toHaveLength(9)
    const ids = new Set(METRO_STATIONS.map((m) => m.id))
    expect(ids.has('los-heroes')).toBe(true)
    expect(ids.has('toesca')).toBe(true)
    expect(ids.has('republica')).toBe(true)
    expect(ids.has('santa-lucia')).toBe(true)
  })

  it('elige walking <= 2.5 km y transit > 2.5 km en Google Maps y Apple Maps', () => {
    const walkG = buildGoogleMapsUrl({ lat: -33.45276, lng: -70.66105, distanceMeters: 1800 })
    const transitG = buildGoogleMapsUrl({ lat: -33.45276, lng: -70.66105, distanceMeters: 4200 })
    expect(walkG).toContain('travelmode=walking')
    expect(transitG).toContain('travelmode=transit')
    expect(walkG).toContain('destination=-33.452760%2C-70.661050')

    const walkA = buildAppleMapsUrl({ lat: -33.45276, lng: -70.66105, distanceMeters: 1200 })
    const transitA = buildAppleMapsUrl({ lat: -33.45276, lng: -70.66105, distanceMeters: 7800 })
    expect(walkA).toContain('dirflg=w')
    expect(transitA).toContain('dirflg=r')
  })

  it('sugiere la estación de Metro correcta en Centro y null en Huechuraba', () => {
    // FIC E441 está al lado de Metro Toesca (~230 m)
    const nearFic = findNearestMetro(-33.45276, -70.66105)
    expect(nearFic?.station.id).toBe('toesca')
    expect(nearFic!.distanceMeters).toBeLessThan(350)

    // Derecho (República 105) está cerca de Metro República
    const nearDer = findNearestMetro(-33.45022, -70.66818)
    expect(nearDer?.station.id).toBe('republica')

    // Economía (Ciudad Empresarial Huechuraba) no tiene Metro dentro de 2 km
    expect(findNearestMetro(-33.39337, -70.61283)).toBeNull()
  })

  it('construye ExternalHandoff completo apuntando a la entrada óptima', () => {
    const handoff = buildExternalHandoff({
      reason: 'out-of-coverage',
      originLat: -33.425,
      originLng: -70.61,
      entranceTitle: 'Entrada Ej. Libertador 441',
      entranceAddress: 'Av. Ejército Libertador 441',
      entranceLngLat: [-70.6606, -33.4528],
      entranceHasRamp: true,
    })

    expect(handoff.travelMode).toBe('transit')
    expect(handoff.straightLineMeters).toBeGreaterThan(4000)
    expect(handoff.entranceHasRamp).toBe(true)
    expect(handoff.googleMapsUrl).toContain('travelmode=transit')
    expect(handoff.appleMapsUrl).toContain('dirflg=r')
    expect(handoff.nearestMetro?.station.id).toBe('toesca')
  })
})
