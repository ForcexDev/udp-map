import { haversineMeters } from '@/shared/utils/geo'
import { METRO_STATIONS, type ExternalHandoff, type MetroStation } from './types'

// ─────────────────────────────────────────────────────────────────────────────
// Enlaces externos $0 (Google Maps + Apple Maps) y Metro cercano.
//
// Cuando la persona parte fuera de la cobertura local o viaja entre Santiago
// Centro y Huechuraba (~7,8 km), en vez de consumir una API externa de ruteo o
// bloquear el botón, entregamos enlace directo a la ENTRADA óptima del edificio
// destino (con transporte público si supera 2,5 km) más la guía interior lista.
// ─────────────────────────────────────────────────────────────────────────────

/** Umbral a partir del cual sugerimos transporte público (Metro/Red) en vez de caminar. */
export const TRANSIT_THRESHOLD_M = 2500

/** Radio máximo para sugerir una estación de Metro cercana a la entrada destino. */
const NEAREST_METRO_MAX_M = 2000

export interface ExternalLinkParams {
  lat: number
  lng: number
  originLat?: number
  originLng?: number
  distanceMeters?: number
}

export function externalTravelMode(distanceMeters?: number): 'walking' | 'transit' {
  return distanceMeters !== undefined && distanceMeters > TRANSIT_THRESHOLD_M
    ? 'transit'
    : 'walking'
}

export function buildGoogleMapsUrl(params: ExternalLinkParams): string {
  const mode = externalTravelMode(params.distanceMeters)
  const dest = `${params.lat.toFixed(6)},${params.lng.toFixed(6)}`
  const search = new URLSearchParams({
    api: '1',
    destination: dest,
    travelmode: mode,
  })
  if (params.originLat !== undefined && params.originLng !== undefined) {
    search.set('origin', `${params.originLat.toFixed(6)},${params.originLng.toFixed(6)}`)
  }
  return `https://www.google.com/maps/dir/?${search.toString()}`
}

export function buildAppleMapsUrl(params: ExternalLinkParams): string {
  const mode = externalTravelMode(params.distanceMeters)
  const dest = `${params.lat.toFixed(6)},${params.lng.toFixed(6)}`
  const dirflg = mode === 'transit' ? 'r' : 'w'
  const search = new URLSearchParams({
    daddr: dest,
    dirflg,
  })
  if (params.originLat !== undefined && params.originLng !== undefined) {
    search.set('saddr', `${params.originLat.toFixed(6)},${params.originLng.toFixed(6)}`)
  }
  return `https://maps.apple.com/?${search.toString()}`
}

/** Estación de Metro más cercana a un punto, o null si no hay ninguna dentro del radio. */
export function findNearestMetro(
  lat: number,
  lng: number,
  maxDistanceM = NEAREST_METRO_MAX_M,
): { station: MetroStation; distanceMeters: number } | null {
  let best: { station: MetroStation; distanceMeters: number } | null = null
  for (const station of METRO_STATIONS) {
    const distanceMeters = haversineMeters({ lat, lng }, { lat: station.lat, lng: station.lng })
    if (distanceMeters <= maxDistanceM && (!best || distanceMeters < best.distanceMeters)) {
      best = { station, distanceMeters: Math.round(distanceMeters) }
    }
  }
  return best
}

export function buildExternalHandoff(input: {
  reason: 'out-of-coverage' | 'cross-campus'
  originLat?: number
  originLng?: number
  entranceTitle: string
  entranceAddress: string | null
  entranceLngLat: [number, number]
  entranceHasRamp: boolean
}): ExternalHandoff {
  const [eLng, eLat] = input.entranceLngLat
  const straightLineMeters =
    input.originLat !== undefined && input.originLng !== undefined
      ? Math.round(
          haversineMeters({ lat: input.originLat, lng: input.originLng }, { lat: eLat, lng: eLng }),
        )
      : TRANSIT_THRESHOLD_M + 1
  const travelMode = externalTravelMode(straightLineMeters)

  return {
    reason: input.reason,
    entranceTitle: input.entranceTitle,
    entranceAddress: input.entranceAddress,
    entranceLngLat: input.entranceLngLat,
    entranceHasRamp: input.entranceHasRamp,
    straightLineMeters,
    travelMode,
    googleMapsUrl: buildGoogleMapsUrl({
      lat: eLat,
      lng: eLng,
      originLat: input.originLat,
      originLng: input.originLng,
      distanceMeters: straightLineMeters,
    }),
    appleMapsUrl: buildAppleMapsUrl({
      lat: eLat,
      lng: eLng,
      originLat: input.originLat,
      originLng: input.originLng,
      distanceMeters: straightLineMeters,
    }),
    nearestMetro: findNearestMetro(eLat, eLng),
  }
}
