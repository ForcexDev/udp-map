import { describe, expect, it } from 'vitest'
import { AREA_STYLES, areaColor, buildingHeightM, getAreaStyle } from './areaStyles'

describe('getAreaStyle y areaColor', () => {
  it('devuelve el estilo propio para cada tipo conocido, incluidos los núcleos', () => {
    expect(getAreaStyle('hall')).toBe(AREA_STYLES.hall)
    expect(getAreaStyle('stairs')).toBe(AREA_STYLES.stairs)
    expect(getAreaStyle('elevator')).toBe(AREA_STYLES.elevator)
    expect(areaColor('stairs', null)).toBe(AREA_STYLES.stairs.color)
    expect(areaColor('stairs', '#112233')).toBe('#112233')
  })

  it('cae a AREA_STYLES.other si la base envía un kind desconocido o vacío', () => {
    // Regresión: un enum nuevo en Supabase contra un bundle en caché no puede
    // devolver undefined y romper al leer `.color`.
    expect(getAreaStyle('escalator')).toBe(AREA_STYLES.other)
    expect(getAreaStyle('')).toBe(AREA_STYLES.other)
    expect(getAreaStyle(null)).toBe(AREA_STYLES.other)
    expect(getAreaStyle(undefined)).toBe(AREA_STYLES.other)
    expect(areaColor('escalator', null)).toBe(AREA_STYLES.other.color)
    expect(areaColor('escalator', '#abcdef')).toBe('#abcdef')
  })

  it('ignora claves del prototipo de Object', () => {
    expect(getAreaStyle('toString')).toBe(AREA_STYLES.other)
    expect(getAreaStyle('constructor')).toBe(AREA_STYLES.other)
  })
})

describe('buildingHeightM', () => {
  it('devuelve siempre un número finito >= 0 aunque height_m sea null o inválido', () => {
    expect(buildingHeightM({ height_m: null })).toBe(0)
    expect(buildingHeightM({ height_m: 0 })).toBe(0)
    expect(buildingHeightM({ height_m: -4 })).toBe(0)
    expect(buildingHeightM({ height_m: Number.NaN })).toBe(0)
    expect(buildingHeightM({ height_m: 14.6 })).toBe(14.6)
  })
})
