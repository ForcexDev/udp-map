import { describe, expect, it } from 'vitest'
import type { Pin } from '@/shared/types/database'
import {
  initialPinLodState,
  nextPinLodState,
  PIN_LOD_HYSTERESIS,
  PIN_LOD_ZOOM,
  pinShownAtDetail,
  type PinDetailContext,
  type PinLodTier,
} from './pinDetail'

const multiFloor = new Set(['ingenieria', 'salud'])
const traced = new Set(['ingenieria', 'salud', 'biblioteca', 'clinica-psicologica'])

const ctxAt = (
  tier: PinLodTier,
  over: Partial<PinDetailContext> = {},
): PinDetailContext => ({
  lodState: { tier, street: true },
  activeFacultyId: null,
  activeFloor: null,
  selectedPinId: null,
  multiFloorFaculties: multiFloor,
  tracedFaculties: traced,
  showAll: false,
  ...over,
})

type PinInput = Pick<Pin, 'id' | 'type' | 'category_id' | 'faculty_id' | 'floor' | 'floor_to'>

const pin = (category_id: string | null, over: Partial<PinInput> = {}): PinInput => ({
  id: category_id ?? 'legacy-anchor',
  type: 'place',
  category_id,
  faculty_id: 'ingenieria',
  floor: 1,
  floor_to: null,
  ...over,
})

describe('nextPinLodState / initialPinLodState', () => {
  it('calcula el nivel inicial para cada banda de zoom', () => {
    expect(initialPinLodState(14.5)).toEqual({ tier: 0, street: true })
    expect(initialPinLodState(15.2)).toEqual({ tier: 1, street: true })
    expect(initialPinLodState(16.3)).toEqual({ tier: 1, street: true })
    expect(initialPinLodState(17.0)).toEqual({ tier: 2, street: true })
    expect(initialPinLodState(17.5)).toEqual({ tier: 3, street: true })
    expect(initialPinLodState(18.0)).toEqual({ tier: 4, street: true })
  })

  it('aplica histéresis al bajar y conserva referencia cuando nada cambia', () => {
    const t2 = initialPinLodState(PIN_LOD_ZOOM.faculty)
    expect(t2.tier).toBe(2)

    // Dentro de la banda de histéresis no baja de nivel ni crea un objeto nuevo.
    const stay = nextPinLodState(PIN_LOD_ZOOM.faculty - PIN_LOD_HYSTERESIS + 0.05, t2)
    expect(stay).toBe(t2)

    // Al cruzar debajo de `umbral - histéresis` sí retrocede al nivel anterior.
    const down = nextPinLodState(PIN_LOD_ZOOM.faculty - PIN_LOD_HYSTERESIS - 0.05, t2)
    expect(down.tier).toBe(1)

    // Al volver dentro de la banda sigue en tier 1 hasta alcanzar `faculty`.
    expect(nextPinLodState(PIN_LOD_ZOOM.faculty - 0.05, down).tier).toBe(1)
    expect(nextPinLodState(PIN_LOD_ZOOM.faculty, down).tier).toBe(2)
  })

  it('soporta saltos grandes de zoom en un solo paso (flyTo)', () => {
    const far = initialPinLodState(14)
    expect(nextPinLodState(19, far).tier).toBe(4)
    expect(nextPinLodState(14, { tier: 4, street: true }).tier).toBe(0)
  })
})

describe('pinShownAtDetail', () => {
  it('Tier 0 (ciudad): muestra eventos a cualquier zoom y oculta hitos/reportes de facultad', () => {
    const city = ctxAt(0)
    expect(pinShownAtDetail(pin('charla', { type: 'event' }), city)).toBe(true)
    expect(pinShownAtDetail(pin('feria', { type: 'event', floor: 2 }), city)).toBe(true)
    expect(pinShownAtDetail(pin('entrada'), city)).toBe(false)
    expect(pinShownAtDetail(pin('casino', { floor: 2 }), city)).toBe(false)
    expect(pinShownAtDetail(pin('food-truck', { type: 'report' }), city)).toBe(false)
  })

  it('Tier 1 (campus / default 16.3): muestra hitos clave sin depender de activeFacultyId', () => {
    const campus = ctxAt(1) // activeFacultyId = null (centro en la calle)
    for (const id of ['entrada', 'casino', 'biblioteca', 'deporte']) {
      expect(pinShownAtDetail(pin(id), campus), id).toBe(true)
    }
    // Casino en piso 2 o subterráneo (-2..-1) sigue siendo descubrible en vista general.
    expect(pinShownAtDetail(pin('casino', { floor: 2 }), campus)).toBe(true)
    expect(pinShownAtDetail(pin('casino', { floor: -2, floor_to: -1 }), campus)).toBe(true)

    // Reportes y servicios secundarios dentro de facultad no ensucian la vista campus.
    for (const id of ['comida', 'bicicletero', 'ping-pong', 'easter-egg', 'rampa', 'sala', 'bano']) {
      expect(pinShownAtDetail(pin(id), campus), id).toBe(false)
    }
    for (const id of ['food-truck', 'incidencia', 'sala-libre', 'estudio', 'ayudantia', 'objeto-perdido']) {
      expect(pinShownAtDetail(pin(id, { type: 'report' }), campus), id).toBe(false)
    }
  })

  it('no apaga facultades vecinas ni depende de dónde cae el centro del mapa', () => {
    const centeredInFic = ctxAt(2, { activeFacultyId: 'ingenieria', activeFloor: null })
    expect(pinShownAtDetail(pin('entrada', { faculty_id: 'biblioteca' }), centeredInFic)).toBe(true)
    expect(pinShownAtDetail(pin('comida', { faculty_id: 'salud' }), centeredInFic)).toBe(true)
    expect(pinShownAtDetail(pin('comida', { faculty_id: 'ingenieria' }), ctxAt(2))).toBe(true)
  })

  it('pines en la calle (faculty_id === null, no interiores) son siempre visibles con street=0', () => {
    const city = ctxAt(0)
    for (const [id, type] of [
      ['food-truck', 'report'],
      ['easter-egg', 'place'],
      ['comida', 'place'],
      ['entrada', 'place'],
      ['incidencia', 'report'],
      ['bicicletero', 'place'],
      ['otro', 'place'],
    ] as const) {
      expect(
        pinShownAtDetail(pin(id, { type, faculty_id: null, floor: null }), city),
        `${type}:${id}`,
      ).toBe(true)
    }

    // Categorías estrictamente interiores con faculty_id null (p. ej. facultad sin polígono)
    // NO se filtran a vista ciudad: conservan su tier interior.
    for (const [id, type] of [
      ['sala', 'place'],
      ['bano', 'place'],
      ['enchufe', 'place'],
      ['sala-libre', 'report'],
      ['estudio', 'report'],
      ['objeto-perdido', 'report'],
      ['ascensor', 'place'],
    ] as const) {
      expect(
        pinShownAtDetail(pin(id, { type, faculty_id: null, floor: null }), city),
        `interior ${type}:${id}`,
      ).toBe(false)
    }
  })

  it('Tier 2 (manzana/facultad): agrega servicios de facultad, food-truck e incidencias', () => {
    const faculty = ctxAt(2)
    for (const id of ['comida', 'bicicletero', 'ping-pong', 'easter-egg', 'otro']) {
      expect(pinShownAtDetail(pin(id, { type: 'place' }), faculty), id).toBe(true)
    }
    expect(pinShownAtDetail(pin('food-truck', { type: 'report' }), faculty)).toBe(true)
    expect(pinShownAtDetail(pin('incidencia', { type: 'report' }), faculty)).toBe(true)

    // Circulación, utilidades y reportes cotidianos esperan a Tier 3.
    for (const id of ['rampa', 'escalera', 'ascensor', 'microondas', 'agua', 'impresora', 'enchufe', 'computacion']) {
      expect(pinShownAtDetail(pin(id), faculty), id).toBe(false)
    }
    for (const id of ['sala-libre', 'ayudantia', 'estudio', 'objeto-perdido', 'objeto-encontrado', 'otro', 'silencio']) {
      expect(pinShownAtDetail(pin(id, { type: 'report' }), faculty), `report:${id}`).toBe(false)
    }
  })

  it('Tier 3 (edificio): muestra circulación que cubre planta baja/exterior incluso en «Todo»', () => {
    const building = ctxAt(3)
    // Rampas exteriores o piso 1, y ascensores/escaleras multipiso que pasan por piso 1.
    expect(pinShownAtDetail(pin('rampa', { floor: null }), building)).toBe(true)
    expect(pinShownAtDetail(pin('rampa', { floor: 1 }), building)).toBe(true)
    expect(pinShownAtDetail(pin('escalera', { floor: -3, floor_to: 5 }), building)).toBe(true)
    expect(pinShownAtDetail(pin('ascensor', { floor: -1, floor_to: 4 }), building)).toBe(true)

    // Rampa o escalera exclusiva de subterráneo o piso alto espera a elegir planta.
    expect(pinShownAtDetail(pin('rampa', { floor: -1 }), building)).toBe(false)
    expect(pinShownAtDetail(pin('escalera', { floor: 3 }), building)).toBe(false)

    // Utilidades finas, reportes locales y baño exterior entran en Tier 3.
    for (const id of ['computacion', 'microondas', 'agua', 'impresora', 'enchufe']) {
      expect(pinShownAtDetail(pin(id), building), id).toBe(true)
    }
    for (const id of ['sala-libre', 'ayudantia', 'estudio', 'objeto-perdido', 'objeto-encontrado', 'otro', 'silencio']) {
      expect(pinShownAtDetail(pin(id, { type: 'report' }), building), `report:${id}`).toBe(true)
    }
    expect(pinShownAtDetail(pin('bano', { floor: null }), building)).toBe(true)

    // Salas y baños interiores en facultad multipiso siguen ocultos en «Todo».
    expect(pinShownAtDetail(pin('sala', { floor: 1 }), building)).toBe(false)
    expect(pinShownAtDetail(pin('bano', { floor: 1 }), building)).toBe(false)
  })

  it('Tier 4 / planta activa: desbloquea salas y baños al elegir piso o en recintos < 2 pisos', () => {
    // En facultad multipiso, ni siquiera en Tier 4 se apilan salas/baños en «Todo».
    const detailAll = ctxAt(4, { activeFacultyId: 'ingenieria', activeFloor: null })
    expect(pinShownAtDetail(pin('sala', { floor: 2 }), detailAll)).toBe(false)
    expect(pinShownAtDetail(pin('bano', { floor: 2 }), detailAll)).toBe(false)

    // Al elegir planta activa, se desbloquean de inmediato (incluso desde Tier 1 a zoom 16.7).
    const onFloor = ctxAt(1, { activeFacultyId: 'ingenieria', activeFloor: 1 })
    for (const id of ['sala', 'bano', 'rampa', 'escalera', 'ascensor', 'microondas']) {
      expect(pinShownAtDetail(pin(id, { floor: 1 }), onFloor), id).toBe(true)
    }
    expect(pinShownAtDetail(pin('rampa', { floor: -1 }), onFloor)).toBe(true)

    // En facultad de 1 solo piso o sin mapear (sin FloorSelector), entran automáticamente en Tier 4.
    for (const faculty_id of ['clinica-psicologica', 'derecho', null]) {
      expect(pinShownAtDetail(pin('sala', { faculty_id, floor: 1 }), ctxAt(3))).toBe(false)
      expect(pinShownAtDetail(pin('sala', { faculty_id, floor: 1 }), ctxAt(4))).toBe(true)
      expect(pinShownAtDetail(pin('bano', { faculty_id, floor: 1 }), ctxAt(4))).toBe(true)
    }
  })

  it('respeta la categoría incluso en filas demo/legacy con type=report', () => {
    const campus = ctxAt(1)
    expect(pinShownAtDetail(pin('sala', { type: 'report', floor: 1 }), campus)).toBe(false)
    expect(pinShownAtDetail(pin('bano', { type: 'report', floor: 1 }), campus)).toBe(false)
    expect(pinShownAtDetail(pin('enchufe', { type: 'report', floor: 1 }), campus)).toBe(false)
    expect(pinShownAtDetail(pin('casino', { type: 'report', floor: -3 }), campus)).toBe(true)
  })

  it('oculta pines ancla legacy (place sin categoría) en facultades ya trazadas, pero los conserva si no hay perímetro', () => {
    expect(pinShownAtDetail(pin(null, { faculty_id: 'ingenieria', floor: null }), ctxAt(2))).toBe(false)
    expect(
      pinShownAtDetail(
        pin(null, { faculty_id: 'ingenieria', floor: null }),
        ctxAt(2, { activeFacultyId: 'ingenieria', activeFloor: 1 }),
      ),
    ).toBe(false)
    expect(pinShownAtDetail(pin(null, { faculty_id: 'derecho', floor: null }), ctxAt(1))).toBe(false)
    expect(pinShownAtDetail(pin(null, { faculty_id: 'derecho', floor: null }), ctxAt(2))).toBe(true)
  })

  it('lo seleccionado o con filtro/colocación/planificación se ve siempre', () => {
    const city = ctxAt(0)
    expect(pinShownAtDetail(pin('sala', { id: 'p-sala' }), { ...city, selectedPinId: 'p-sala' })).toBe(true)
    expect(pinShownAtDetail(pin('bano'), { ...city, showAll: true })).toBe(true)
    expect(pinShownAtDetail(pin(null, { faculty_id: 'ingenieria' }), { ...city, showAll: true })).toBe(true)
  })
})
