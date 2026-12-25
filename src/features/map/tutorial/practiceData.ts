import type { Pin } from '@/shared/types/database'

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
      lat: -33.45252,
      lng: -70.66094,
      votes_up: 5,
    }),
    pin('practica-comida', {
      title: 'Café y sándwiches',
      description: 'Carrito frente a la entrada de Ejército 441. Aceptan tarjeta.',
      category_id: 'comida',
      lat: -33.45302,
      lng: -70.66128,
      votes_up: 3,
    }),
    pin('practica-perdido', {
      title: 'Cargador USB-C olvidado',
      description: 'Quedó en la mesa del fondo del primer piso.',
      category_id: 'objeto-perdido',
      lat: -33.45229,
      lng: -70.66148,
      votes_up: 1,
    }),
  ]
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
