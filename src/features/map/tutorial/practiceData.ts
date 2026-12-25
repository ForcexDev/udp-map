import type { Faculty, Pin } from '@/shared/types/database'
import { isPointInPolygon } from '@/shared/utils/geo'
import { openRing, polygonCentroid } from '@/shared/utils/geometry'

// ─────────────────────────────────────────────────────────────────────────────
// Datos de mentira para la práctica del tutorial.
//
// No pasan por `pins/demoStore`: ese almacén es el modo sin backend de la app
// y lo que se escriba ahí aparece después en el mapa demo. Estos pines viven
// en el estado local de la práctica y mueren con ella.
// ─────────────────────────────────────────────────────────────────────────────

/** Facultad que se busca en la primera etapa. */
export const FACULTAD_PRACTICA = 'ingenieria'

/** Categoría destacada por defecto en la práctica (coincide con el pin protagónico). */
export const CATEGORIA_PRACTICA = 'sala-libre'

/** Categorías que ofrece el formulario de práctica. */
export const CATEGORIAS_FORMULARIO = ['comida', 'sala-libre', 'objeto-perdido'] as const

export const PIN_EJEMPLO_ID = 'practica-sala-libre'
export const PIN_NUEVO_ID = 'practica-nuevo'

const HORA = 60 * 60 * 1000

function foto(pinId: string, url: string) {
  return [
    {
      id: `${pinId}-foto`,
      pin_id: pinId,
      url,
      width: null,
      height: null,
      created_at: new Date().toISOString(),
    },
  ]
}

function pin(
  id: string,
  campos: Pick<Pin, 'title' | 'description' | 'category_id' | 'lat' | 'lng'> & Partial<Pin>,
): Pin {
  const ahora = Date.now()
  return {
    id,
    type: 'report',
    faculty_id: FACULTAD_PRACTICA,
    floor: null,
    building_id: null,
    area_id: null,
    room_code: null,
    building: null,
    creator_id: null,
    creator_name: 'Comunidad UDP',
    votes_up: 4,
    votes_down: 0,
    reports: 0,
    is_permanent: false,
    expires_at: new Date(ahora + 3 * HORA).toISOString(),
    starts_at: null,
    ends_at: null,
    is_official: false,
    created_at: new Date(ahora - 20 * 60 * 1000).toISOString(),
    pin_photos: [],
    ...campos,
  }
}

export function pinesPractica(): Pin[] {
  return [
    pin(PIN_EJEMPLO_ID, {
      title: 'Sala libre · Piso 2',
      description:
        'Desocupada hasta las 16:00, con enchufes cerca de la ventana. Ideal para estudiar en grupo.',
      category_id: 'sala-libre',
      floor: 2,
      lat: -33.45265,
      lng: -70.6611,
      votes_up: 5,
      pin_photos: foto(PIN_EJEMPLO_ID, '/portada-biblioteca.jpg'),
    }),
    pin('practica-comida', {
      title: 'Café y sándwiches',
      description: 'Carrito frente a la entrada de Ejército 441. Aceptan tarjeta.',
      category_id: 'comida',
      lat: -33.45282,
      lng: -70.66126,
      votes_up: 3,
      pin_photos: foto('practica-comida', '/demo/casino-fic.jpg'),
    }),
    pin('practica-perdido', {
      title: 'Cargador USB-C olvidado',
      description: 'Quedó en la mesa del fondo del primer piso.',
      category_id: 'objeto-perdido',
      lat: -33.45258,
      lng: -70.66128,
      votes_up: 1,
    }),
  ]
}

/**
 * Ubica los pines de práctica dentro del perímetro real de una facultad.
 *
 * Usar desplazamientos fijos desde `faculty.lat/lng` dejaba pines en la calle
 * cuando la facultad tiene una forma angosta o su chincheta está cerca de la
 * entrada. Si hay polígono, anclamos en su centroide (verificado dentro) y
 * repartimos los pines secundarios interpolando hacia sus vértices.
 */
export function pinesEnFacultad(pines: Pin[], faculty: Faculty): Pin[] {
  const fallback = { lat: faculty.lat, lng: faculty.lng }
  const poly = faculty.polygon
  if (!poly) {
    const offsets: Array<[number, number]> = [
      [0, 0],
      [-0.00009, 0.00009],
      [0.00009, -0.00008],
    ]
    return pines.map((p, idx) => {
      const [dLat, dLng] = offsets[idx % offsets.length]
      return { ...p, faculty_id: faculty.id, lat: fallback.lat + dLat, lng: fallback.lng + dLng }
    })
  }

  const [cLng, cLat] = polygonCentroid(poly)
  const centroid = { lat: cLat, lng: cLng }
  const ring = openRing(poly.coordinates[0] ?? [])

  // En polígonos en L o cóncavos el centroide puede caer fuera: si ocurre,
  // probamos la chincheta de la facultad y luego un punto hacia un vértice.
  let anchor = isPointInPolygon(centroid, poly)
    ? centroid
    : isPointInPolygon(fallback, poly)
      ? fallback
      : centroid

  if (!isPointInPolygon(anchor, poly) && ring.length >= 2) {
    const mid = {
      lat: (ring[0][1] + ring[Math.floor(ring.length / 2)][1]) / 2,
      lng: (ring[0][0] + ring[Math.floor(ring.length / 2)][0]) / 2,
    }
    anchor = isPointInPolygon(mid, poly) ? mid : fallback
  }

  const interiorCandidates = [
    anchor,
    ...ring.map(([vLng, vLat]) => ({
      lat: anchor.lat + (vLat - anchor.lat) * 0.42,
      lng: anchor.lng + (vLng - anchor.lng) * 0.42,
    })),
  ].filter((pt) => isPointInPolygon(pt, poly))

  const pickSpot = (idx: number) => {
    if (idx === 0) return anchor
    const target = interiorCandidates[Math.min(idx + (idx % 2 === 1 ? 1 : 2), interiorCandidates.length - 1)]
    return target ?? anchor
  }

  // Elegimos puntos bien separados entre sí dentro del polígono para que los
  // marcadores secundarios no se encimen con el protagónico.
  const chosen: Array<{ lat: number; lng: number }> = [anchor]
  for (let i = 1; i < pines.length; i += 1) {
    const candidate =
      interiorCandidates.find((pt) =>
        chosen.every((prev) => Math.hypot(pt.lat - prev.lat, pt.lng - prev.lng) > 0.00014),
      ) ?? pickSpot(i)
    chosen.push(candidate)
  }

  return pines.map((p, idx) => ({
    ...p,
    faculty_id: faculty.id,
    lat: chosen[idx].lat,
    lng: chosen[idx].lng,
  }))
}

/** El pin que publica la persona en la práctica, donde apuntó la marca. */
export function pinNuevo(
  lat: number,
  lng: number,
  categoria: string,
  titulo: string,
  tipo: 'place' | 'event' | 'report' = 'report',
): Pin {
  return pin(PIN_NUEVO_ID, {
    type: tipo,
    title: titulo,
    description: null,
    category_id: categoria,
    lat,
    lng,
    votes_up: 0,
    creator_name: null,
    created_at: new Date().toISOString(),
  })
}
