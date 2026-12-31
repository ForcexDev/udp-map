import { describe, expect, it } from 'vitest'
import { ringArea } from '@/shared/utils/indoor/projection'
import type { SceneBuilding } from './explodedView'
import { buildFacadePrisms, insetRing } from './facade'
import { buildingVolumes, STREET_FACADES } from './streetFacades'

const square = [
  { x: 0, y: 0 },
  { x: 20, y: 0 },
  { x: 20, y: 10 },
  { x: 0, y: 10 },
]
const building: SceneBuilding = {
  id: 'b',
  footprint: square,
  levels: [-1, 1, 2, 3, 4, 5],
  heightM: 20,
}
const top = (roof: 'flat' | 'mansard' | 'hip') =>
  Math.max(...buildFacadePrisms(building, { dark: false, roof }).map((p) => p.height))

describe('insetRing', () => {
  it('encoge igual en los dos sentidos del anillo', () => {
    for (const ring of [square, [...square].reverse()]) {
      expect(Math.abs(ringArea(insetRing(ring, 1)!))).toBeCloseTo(18 * 8)
    }
  })

  it('no se da la vuelta si el edificio es más angosto que el retranqueo', () => {
    expect(insetRing(square, 6)).toBeNull()
  })

  it('respeta los rincones de una planta en L', () => {
    const l = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 20 },
      { x: 0, y: 20 },
    ]
    expect(insetRing(l, 1)![3]).toEqual({ x: 9, y: 9 })
  })
})

describe('buildFacadePrisms', () => {
  it('la mansarda es la última planta: no hace más alto el edificio', () => {
    expect(top('mansard')).toBeLessThan(20.5)
    expect(top('flat')).toBeLessThan(20.5)
    expect(top('hip')).toBeGreaterThan(20.5)
  })

  it('no dibuja subterráneos ni edificios que solo tienen subterráneo', () => {
    const prisms = buildFacadePrisms(building, { dark: false })
    expect(Math.min(...prisms.map((p) => p.base))).toBe(0)
    expect(buildFacadePrisms({ ...building, levels: [-1] }, { dark: false })).toEqual([])
  })

  it('el frontis modelado se pega al lado que mira a la calle', () => {
    for (const footprint of [square, [...square].reverse()]) {
      const e441 = { ...building, id: 'ingenieria-e441-original', footprint }
      const xs = buildFacadePrisms(e441, { dark: false, roof: 'mansard' }).flatMap((p) =>
        p.rings.flat().map((v) => v.x),
      )
      // Ejército queda al este: las cornisas salen por ahí y no por el oeste.
      expect(Math.max(...xs)).toBeGreaterThan(20.6)
      expect(Math.min(...xs)).toBeGreaterThan(-0.3)
    }
  })

  it('cada pieza lleva su edificio, que es lo que abre la ficha al tocarla', () => {
    const prisms = buildFacadePrisms(building, { dark: true, roof: 'mansard' })
    expect(prisms.every((p) => p.props?.buildingId === 'b')).toBe(true)
  })
})

describe('Biblioteca Nicanor Parra', () => {
  // Planta en L como la real: bloque a Vergara (oeste) y brazo a Ejército (este).
  const l = [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 10 },
    { x: 85, y: 10 },
    { x: 85, y: 22 },
    { x: 50, y: 22 },
    { x: 50, y: 32 },
    { x: 0, y: 32 },
  ]
  const id = 'biblioteca-biblioteca-nicanor-parra'

  it('baja hacia Ejército y conserva toda la superficie', () => {
    const volumes = buildingVolumes(id, l, 20)
    expect(volumes.map((v) => v.height)).toEqual([8, 11.4, 20])
    const total = volumes.reduce((sum, v) => sum + Math.abs(ringArea(v.ring)), 0)
    expect(total).toBeCloseTo(Math.abs(ringArea(l)))
  })

  it('el frontis compartido no se sale del tramo de cada edificio', () => {
    const library = { ...building, id, footprint: l, levels: [1, 2, 3, 4, 5, 6] }
    const front = buildFacadePrisms(library, { dark: false })
      .flatMap((p) => p.rings.flat())
      .filter((v) => v.x > 85.1)
    expect(front.length).toBeGreaterThan(0)
    expect(Math.min(...front.map((v) => v.y))).toBeGreaterThanOrEqual(10 - 1e-6)
    expect(Math.max(...front.map((v) => v.y))).toBeLessThanOrEqual(22 + 1e-6)
  })

  it('un edificio sin escalones es un solo volumen', () => {
    expect(buildingVolumes('otro', l, 20)).toEqual([{ ring: l, height: 20 }])
  })
})

describe('Manzana Aulario 1 y 2 · Grajales · DTI · Deportes · Clínica Psicológica', () => {
  // Rectángulo orientado con el eje de la manzana (~13°): norte = Grajales,
  // oeste = Ejército, este = Manuel Rodríguez, sur = fachada Clínica.
  const block = [
    { x: 0, y: 0 },
    { x: 40, y: -9 },
    { x: 45, y: 16 },
    { x: 5, y: 25 },
  ]

  it.each([
    ['comercio-aulario-2', [1, 2], 9.5, 'west-north'],
    ['aulario-aulario-1', [1, 2, 3, 4], 16, 'west'],
    ['aulario-pabellon-interior', [1, 2, 3], 11, 'east'],
    ['cdc-grajales-1746', [1, 2, 3], 11, 'north'],
    ['auditoria-grajales-1736', [1, 2], 8.5, 'north-east'],
    ['dti-m333', [1, 2], 8.5, 'east'],
    ['deportes-centro-deportes', [1, 2, 3, 4], 15, 'east'],
    ['clinica-psicologica-g1775', [1, 2, 3], 10.5, 'south'],
  ] as const)('%s proyecta su frontis hacia la calle correcta en ambos sentidos del anillo', (id, levels, heightM, side) => {
    for (const footprint of [block, [...block].reverse()]) {
      const prisms = buildFacadePrisms(
        { id, footprint, levels: [...levels], heightM },
        { dark: false },
      )
      expect(prisms.length).toBeGreaterThan(20)
      expect(prisms.length).toBeLessThan(800)
      expect(prisms.every((p) => p.props?.buildingId === id)).toBe(true)
      const verts = prisms.flatMap((p) => p.rings.flat())
      if (side.includes('west')) expect(Math.min(...verts.map((v) => v.x))).toBeLessThan(-0.1)
      if (side.includes('east')) expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(45.1)
      if (side.includes('north')) expect(Math.min(...verts.map((v) => v.y))).toBeLessThan(-9.1)
      if (side.includes('south')) expect(Math.max(...verts.map((v) => v.y))).toBeGreaterThan(25.1)
    }
  })
})

describe('FAE Huechuraba (Av. Santa Clara 797 · La Rinconada 4750)', () => {
  // Barra orientada paralela a La Rinconada (~23°): caras W=293°, E=113°, N=23°, S=203°.
  const barra = [
    { x: 26, y: 0 },
    { x: 36, y: 4 },
    { x: 10, y: 67 },
    { x: 0, y: 63 },
  ]
  // Cubo orientado levemente girado (~8°): caras S=187°, W=278°, E=97°, N=8°.
  const cubo = [
    { x: 3, y: 0 },
    { x: 28, y: 3 },
    { x: 25, y: 28 },
    { x: 0, y: 25 },
  ]

  it('economia-barra proyecta quiebrasoles hacia plaza y cajas corten hacia La Rinconada', () => {
    for (const footprint of [barra, [...barra].reverse()]) {
      const prisms = buildFacadePrisms(
        { id: 'economia-barra', footprint, levels: [-1, 1, 2, 3, 4, 5, 6, 7], heightM: 26.5 },
        { dark: false },
      )
      expect(prisms.length).toBeGreaterThan(100)
      expect(prisms.length).toBeLessThan(850)
      const verts = prisms.flatMap((p) => p.rings.flat())
      expect(Math.min(...verts.map((v) => v.x))).toBeLessThan(-0.25)
      expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(36.1)
      // Recinto técnico sobresale sobre la altura de alero.
      expect(Math.max(...prisms.map((p) => p.height))).toBeGreaterThan(27)
    }
  })

  it('economia-cubo proyecta sus 4 caras pixeladas y techo verde en ambos sentidos del anillo', () => {
    for (const footprint of [cubo, [...cubo].reverse()]) {
      const prisms = buildFacadePrisms(
        { id: 'economia-cubo', footprint, levels: [-1, 1, 2, 3, 4, 5, 6, 7], heightM: 24.5 },
        { dark: false },
      )
      expect(prisms.length).toBeGreaterThan(150)
      expect(prisms.length).toBeLessThan(850)
      const verts = prisms.flatMap((p) => p.rings.flat())
      expect(Math.min(...verts.map((v) => v.x))).toBeLessThan(-0.15)
      expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(28.15)
      expect(Math.max(...prisms.map((p) => p.height))).toBeGreaterThan(25.5)
    }
  })

  it('economia-zocalo y economia-modulo-servicios proyectan sus frontis y lucarnas', () => {
    const zocalo = buildFacadePrisms(
      { id: 'economia-zocalo', footprint: barra, levels: [-1, 1], heightM: 5.5 },
      { dark: false },
    )
    expect(zocalo.length).toBeGreaterThan(10)
    const serv = buildFacadePrisms(
      { id: 'economia-modulo-servicios', footprint: cubo, levels: [1], heightM: 3.0 },
      { dark: false },
    )
    expect(serv.length).toBeGreaterThan(5)
  })
})

describe('Manzanas Salud/Filosofía, Educación, Comunicación y Medicina (E233/E219/E141)', () => {
  const block = [
    { x: 0, y: 0 },
    { x: 35, y: -6 },
    { x: 40, y: 24 },
    { x: 5, y: 30 },
  ]

  it.each([
    ['filosofia-casona-posgrado', [1, 2], 9.5, 'hip', 'west'],
    ['salud-m253-central', [-1, 1, 2, 3, 4], 15, 'flat', 'east-west'],
    ['salud-g1727-sur', [-1, 1, 2, 3, 4, 5, 6], 21.5, 'flat', 'south-east'],
    ['salud-bloque-norte', [-1, 1, 2, 3, 4], 15, 'flat', 'east'],
    ['salud-federacion', [1], 4.2, 'flat', 'south-east'],
    ['salud-acceso-e278', [1], 4.8, 'flat', 'west'],
    ['educacion-v210', [1, 2, 3], 11.5, 'mansard', 'west-north'],
    ['comunicacion-comunicacion-y-letras', [-2, -1, 1, 2, 3, 4, 5], 19, 'flat', 'west-east'],
    ['medicina-salud-clinica-odontologica', [1, 2, 3], 13, 'flat', 'east'],
    ['medicina-salud-casona-e233', [1, 2, 3], 11.8, 'flat', 'east'],
    ['medicina-salud-edificio-e233', [1, 2, 3, 4, 5, 6], 16.0, 'flat', 'east'],
    ['medicina-e141', [1, 2, 3], 11.4, 'mansard', 'east'],
  ] as const)(
    '%s proyecta sus frontis al lado correcto con presupuesto sano de prismas',
    (id, levels, heightM, roof, side) => {
      for (const footprint of [block, [...block].reverse()]) {
        const prisms = buildFacadePrisms(
          { id, footprint, levels: [...levels], heightM },
          { dark: false, roof },
        )
        expect(prisms.length).toBeGreaterThan(20)
        expect(prisms.length).toBeLessThan(800)
        expect(prisms.every((p) => p.props?.buildingId === id)).toBe(true)
        const verts = prisms.flatMap((p) => p.rings.flat())
        if (side.includes('west')) expect(Math.min(...verts.map((v) => v.x))).toBeLessThan(-0.1)
        if (side.includes('east')) expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(39.5)
        if (side.includes('north')) expect(Math.min(...verts.map((v) => v.y))).toBeLessThan(-6.1)
        if (side.includes('south')) expect(Math.max(...verts.map((v) => v.y))).toBeGreaterThan(30.1)
      }
    },
  )

  it('las medianeras ciegas con mansarda o techo a cuatro aguas construyen la cubierta sin dejarla flotando', () => {
    const med = buildFacadePrisms(
      { id: 'medicina-e141', footprint: block, levels: [1, 2, 3], heightM: 11.4 },
      { dark: false, roof: 'mansard' },
    )
    // Eave = 7.6 m; debe existir masa de mansarda cubriendo desde ~7.6 m hasta 11.4 m.
    const mansardBody = med.filter((p) => p.base >= 7.5 && p.height <= 11.6 && p.color === '#765F50')
    expect(mansardBody.length).toBe(6)
    expect(med.some((p) => p.base >= 11.3 && p.color === '#C05543')).toBe(true)

    const filo = buildFacadePrisms(
      { id: 'filosofia-casona-posgrado', footprint: block, levels: [1, 2], heightM: 9.5 },
      { dark: false, roof: 'hip' },
    )
    const hipSlices = filo.filter((p) => p.base >= 9.49 && p.height <= 12.0)
    expect(hipSlices.length).toBeGreaterThan(8)
  })

  it('Edificio E233 se escalona a 12.2 m en la plataforma de rejilla y 16 m atrás', () => {
    const volumes = buildingVolumes('medicina-salud-edificio-e233', block, 16)
    expect(volumes.map((v) => v.height)).toEqual([12.2, 16])
  })

  it('todas las fichas de STREET_FACADES declaran rumbos válidos y respetan el presupuesto de prismas', () => {
    for (const [id, spec] of Object.entries(STREET_FACADES)) {
      expect(spec.wall, `${id} wall`).toMatch(/^#[0-9a-f]{6}$/i)
      for (const face of spec.faces) {
        expect(face.bearing, `${id} bearing`).toBeGreaterThanOrEqual(0)
        expect(face.bearing, `${id} bearing`).toBeLessThan(360)
      }
      const prisms = buildFacadePrisms(
        { id, footprint: block, levels: [1, 2, 3, 4], heightM: 15 },
        { dark: false, roof: 'flat' },
      )
      expect(prisms.length, `${id} non-empty`).toBeGreaterThan(0)
      expect(prisms.length, `${id} prism budget`).toBeLessThan(850)
    }
  })
})

describe('Facultad de Psicología (Vergara 275 · Edificio Norte V249)', () => {
  // Eje real de la manzana (~8° respecto a N-S, con y hacia el sur):
  // Vergara al este (82°), Grajales al sur (166°), cara norte al norte (352°).
  const norte = [
    { x: 0, y: 7 },
    { x: 51, y: 0 },
    { x: 53, y: 15.5 },
    { x: 2, y: 22.5 },
  ]
  const casonaU = [
    { x: 42, y: 17 },
    { x: 53, y: 15.5 },
    { x: 59.5, y: 61.5 },
    { x: 9, y: 74 },
    { x: 7.7, y: 64.7 },
    { x: 18, y: 62.2 },
    { x: 16.2, y: 49 },
    { x: 24.6, y: 47.8 },
    { x: 26.3, y: 60.2 },
    { x: 47.6, y: 55 },
  ]
  const anexo = [
    { x: 14, y: 40 },
    { x: 19.2, y: 39.3 },
    { x: 20.5, y: 48.2 },
    { x: 15.3, y: 48.9 },
  ]

  it('Casona Vergara 275 levanta frontis en Vergara y Grajales + mansarda verde bajo presupuesto', () => {
    for (const footprint of [casonaU, [...casonaU].reverse()]) {
      const prisms = buildFacadePrisms(
        { id: 'psicologia-casona-v275', footprint, levels: [1, 2, 3], heightM: 11.2 },
        { dark: false, roof: 'mansard' },
      )
      expect(prisms.length).toBeGreaterThan(80)
      expect(prisms.length).toBeLessThan(500)
      expect(prisms.every((p) => p.props?.buildingId === 'psicologia-casona-v275')).toBe(true)
      // Mansarda verde (#6E9374) desde el alero (~7.47 m) hasta 11.2 m + remate plano (#A4A097).
      const mansardSlopes = prisms.filter((p) => p.base >= 7.4 && p.color === '#6E9374')
      expect(mansardSlopes.length).toBe(6)
      expect(prisms.some((p) => p.base >= 11.1 && p.color === '#A4A097')).toBe(true)
      const verts = prisms.flatMap((p) => p.rings.flat())
      // Frontis Vergara (este) y Grajales (sur) sobresalen ligeramente de la huella.
      expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(59.6)
      expect(Math.max(...verts.map((v) => v.y))).toBeGreaterThan(74.1)
    }
  })

  it('Edificio Norte V249 modela patio sur, fachada norte con equipos de clima y frente Vergara', () => {
    for (const footprint of [norte, [...norte].reverse()]) {
      const prisms = buildFacadePrisms(
        { id: 'psicologia-edificio-norte', footprint, levels: [1, 2, 3], heightM: 12.4 },
        { dark: false, roof: 'flat' },
      )
      expect(prisms.length).toBeGreaterThan(100)
      expect(prisms.length).toBeLessThan(500)
      expect(prisms.every((p) => p.props?.buildingId === 'psicologia-edificio-norte')).toBe(true)
      // Pantalla negra de clima en azotea sube sobre 12.4 m (~14.4 m).
      expect(Math.max(...prisms.map((p) => p.height))).toBeGreaterThan(14.0)
      const verts = prisms.flatMap((p) => p.rings.flat())
      expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(53.1)
      expect(Math.min(...verts.map((v) => v.y))).toBeLessThan(-0.1)
      expect(Math.max(...verts.map((v) => v.y))).toBeGreaterThan(22.6)
    }
  })

  it('Anexo Poniente proyecta su frente hacia el Patio Central (este)', () => {
    const prisms = buildFacadePrisms(
      { id: 'psicologia-anexo-poniente', footprint: anexo, levels: [1], heightM: 3.8 },
      { dark: false, roof: 'flat' },
    )
    expect(prisms.length).toBeGreaterThan(5)
    expect(prisms.length).toBeLessThan(80)
    const verts = prisms.flatMap((p) => p.rings.flat())
    expect(Math.max(...verts.map((v) => v.x))).toBeGreaterThan(20.6)
  })

  it('Decanato de Psicología (Grajales 1898) levanta fachadas blancas, mansarda pizarra y cúpula de esquina', () => {
    const g1898 = [
      { x: 2.9, y: 0.6 },
      { x: 19.3, y: -3.0 },
      { x: 21.6, y: 7.2 },
      { x: 2.3, y: 11.4 },
      { x: 0.6, y: 4.1 },
    ]
    for (const footprint of [g1898, [...g1898].reverse()]) {
      const prisms = buildFacadePrisms(
        { id: 'decanato-psicologia-g1898', footprint, levels: [1, 2, 3], heightM: 11.4 },
        { dark: false, roof: 'mansard' },
      )
      expect(prisms.length).toBeGreaterThan(40)
      expect(prisms.length).toBeLessThan(300)
      expect(prisms.every((p) => p.props?.buildingId === 'decanato-psicologia-g1898')).toBe(true)
      // Mansarda gris pizarra (#464D57) + cúpula negra que sube sobre ~14 m.
      expect(prisms.filter((p) => p.color === '#464D57').length).toBe(6)
      expect(Math.max(...prisms.map((p) => p.height))).toBeGreaterThan(14.0)
    }
  })
})
