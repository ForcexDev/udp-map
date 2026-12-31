import { add, dist, ringArea, scale, sub, unit } from '@/shared/utils/indoor/projection'
import type { Vec2 } from '@/shared/utils/indoor/types'
import {
  auditoriaGrajales,
  auditoriaPlaza,
  aulario1Ejercito,
  aulario2Ejercito,
  aulario2Grajales,
  aularioInteriorEast,
  cdcGrajales,
  clinicaPsicologicaGrajales,
  deportesManuelRodriguez,
  dtiManuelRodriguez,
} from './aularioFacades'
import {
  faeBarraEnd,
  faeBarraPlaza,
  faeBarraRinconada,
  faeCuboEast,
  faeCuboNorth,
  faeCuboSouth,
  faeCuboWest,
  faeModuloServiciosSouth,
  faeZocaloNorth,
  faeZocaloPlaza,
} from './faeFacades'
import { bibliotecaVergara, ejercito333 } from './libraryFacades'
import {
  clinicaOdontologicaEjercito,
  casonaE233Ejercito,
  comunicacionPatio,
  comunicacionVergara,
  edificioE233East,
  educacionSazie,
  educacionVergara,
  medicina141Ejercito,
} from './oesteMedicinaFacades'
import {
  decanatoEsquina,
  decanatoGrajales,
  decanatoVergara,
  psicologiaAnexoPatio,
  psicologiaGrajales,
  psicologiaNorteExterior,
  psicologiaNortePatio,
  psicologiaNorteVergara,
  psicologiaVergara,
} from './psicologiaFacades'
import {
  filosofiaEjercito,
  saludAccesoE278West,
  saludAnexoRojoRoof,
  saludBloqueNorteEast,
  saludCuerpoGrisPatio,
  saludFederacionEast,
  saludFederacionPatio,
  saludG1727East,
  saludG1727South,
  saludM253East,
  saludM253Patio,
} from './saludFilosofiaFacades'
import { mix, type Prism } from './shapes'

// ─────────────────────────────────────────────────────────────────────────────
// Frontis modelados a mano, contando vanos y pisos desde fotos de la calle.
//
// Vive en el código y no en la base porque es un modelo, como un icono: nadie
// lo edita desde `/admin/mapeo`. No guarda coordenadas: busca el lado del
// edificio que mira hacia un rumbo, así que sobrevive a que se retrace la
// huella. Un edificio sin ficha aquí usa la fachada genérica.
//
// Cada pieza se mide en el plano del frontis: `s` a lo largo, de 0 a 1 y de
// izquierda a derecha visto desde la calle; `z` en metros; `out`, cuánto sale.
// ─────────────────────────────────────────────────────────────────────────────

export interface FaceSpec {
  /** Hacia dónde mira, en grados desde el norte. */
  bearing: number
  /** Tramo que le toca de un frontis compartido con el edificio vecino. */
  part?: [number, number]
  /** Centro de cada buhardilla. */
  dormers?: number[]
  /** Largo mínimo de arista para buscar el lado (por defecto 5 m; útil en chaflanes). */
  minEdge?: number
  draw: (f: Face) => void
}

export interface StreetFacade {
  faces: FaceSpec[]
  /** Color real del muro, para los otros lados del edificio. */
  wall: string
  /** Color real de la cubierta (mansarda, techo a cuatro aguas o azotea plana). */
  roof?: string
  /** Color del remate superior plano de una mansarda si difiere del faldón. */
  roofCap?: string
  /** Medianeras: los lados sin frontis van ciegos, sin ventanas. */
  blind?: boolean
  /**
   * Escalones de altura hacia el interior desde la calle que mira a `bearing`:
   * hasta qué fondo (m) llega cada uno. Lo que queda detrás va a altura completa.
   */
  tiers?: { bearing: number; steps: { depth: number; height: number }[] }
  /** La mansarda va encima de la última planta en vez de ocuparla. */
  atticAbove?: boolean
}

export interface FaceColors {
  dark: boolean
  /** Acerca un color al estado del edificio: elegido, atenuado o de noche. */
  tone: (color: string) => string
}

/** Un lápiz sobre el plano del frontis. */
export class Face {
  readonly prisms: Prism[] = []
  private panes = 0

  constructor(
    private readonly origin: Vec2,
    private readonly right: Vec2,
    private readonly normal: Vec2,
    readonly length: number,
    /** Alto de planta y altura del alero. */
    readonly step: number,
    readonly eave: number,
    private readonly colors: FaceColors,
    private readonly props: Record<string, string | number>,
    private readonly part: [number, number] = [0, 1],
  ) {}

  private put(a: number, b: number, z0: number, z1: number, from: number, to: number, c: string) {
    const s0 = Math.max(a, this.part[0])
    const s1 = Math.min(b, this.part[1])
    if (s1 - s0 < 1e-4 || z1 <= z0) return
    const at = (s: number, o: number) =>
      add(this.origin, add(scale(this.right, s * this.length), scale(this.normal, o)))
    this.prisms.push({
      rings: [[at(s0, from), at(s1, from), at(s1, to), at(s0, to)]],
      base: z0,
      height: z1,
      color: c,
      props: this.props,
    })
  }

  box(s0: number, s1: number, z0: number, z1: number, out: number, color: string) {
    this.put(s0, s1, z0, z1, -0.2, out, this.colors.tone(color))
  }

  /** Como `box`, pero eligiendo también dónde empieza: para piezas exentas. */
  slab(s0: number, s1: number, z0: number, z1: number, from: number, to: number, color: string) {
    this.put(s0, s1, z0, z1, from, to, this.colors.tone(color))
  }

  /** Vidrio. Cada paño varía un poco, y de noche solo algunos tienen luz. */
  glass(s0: number, s1: number, z0: number, z1: number, out: number, color: string) {
    this.pane(s0, s1, z0, z1, -0.2, out, color)
  }

  pane(s0: number, s1: number, z0: number, z1: number, from: number, to: number, color: string) {
    const n = this.panes++
    const seed = (n * 0.618034) % 1
    const c = this.colors.dark
      ? seed < 0.55
        ? '#D9B777'
        : '#3B475A'
      : mix(color, seed < 0.5 ? '#FFFFFF' : '#2F4258', Math.abs(seed - 0.5) * 0.28)
    this.put(s0, s1, z0, z1, from, to, c)
  }

  /** Centro ± mitad del ancho en metros, como tramo de `s`. */
  span(center: number, widthM: number): [number, number] {
    const half = widthM / 2 / this.length
    return [center - half, center + half]
  }

  /** Igual que `span`, sin pasarse de los extremos del frontis. */
  clampSpan(center: number, widthM: number): [number, number] {
    const [a, b] = this.span(center, widthM)
    return [Math.max(0, a), Math.min(1, b)]
  }

  /** Buhardilla de techo curvo, metida en la mansarda. */
  dormer(center: number, z0: number, height: number) {
    const [a, b] = this.span(center, 1.7)
    const [c, d] = this.span(center, 1.15)
    const slate = this.colors.tone('#4A5361')
    this.put(a, b, z0, z0 + height * 0.78, -1.5, -0.1, slate)
    for (const [k, w] of [
      [0.78, 1.5],
      [0.88, 1.05],
    ]) {
      const [l, r] = this.span(center, w)
      this.put(l, r, z0 + height * k, z0 + height * (k + 0.1), -1.5, -0.1, slate)
    }
    const [e, f] = this.span(center, 1.4)
    this.put(e, f, z0 + 0.12, z0 + height * 0.8, -0.3, -0.04, this.colors.tone('#EEEAE2'))
    this.put(c, d, z0 + 0.25, z0 + height * 0.72, -0.3, 0, this.colors.dark ? '#D9B777' : '#86A9C8')
  }
}

/** Ejército 441: zócalo blanco, tres pisos de muro cortina y mansarda. */
function ejercito441(f: Face) {
  const white = '#F4F1EA'
  const { step, eave } = f
  const top = eave - 0.55
  f.box(0, 1, 0, step, 0.12, white)
  f.box(0, 1, 0, 0.45, 0.2, '#DEDAD1')

  // Portón de estacionamiento, ventanas cuadradas y acceso con el 441.
  f.box(0.012, 0.1, 0, 3.1, 0.16, '#4B5058')
  for (const [a, b] of [
    [0.158, 0.206],
    [0.236, 0.28],
    [0.31, 0.352],
    [0.384, 0.424],
    [0.606, 0.646],
    [0.676, 0.716],
    [0.742, 0.782],
    [0.812, 0.852],
    [0.882, 0.922],
    [0.946, 0.986],
  ]) {
    f.box(a - 0.004, b + 0.004, 1.3, 3.15, 0.17, '#3F4650')
    f.glass(a, b, 1.42, 3.03, 0.2, '#7F9BB5')
  }
  f.box(0.452, 0.548, 0, 3.75, 0.3, white)
  f.box(0.462, 0.538, 0, 3.2, 0.34, '#353B44')
  f.glass(0.47, 0.497, 0.1, 2.5, 0.37, '#7F9BB5')
  f.glass(0.503, 0.53, 0.1, 2.5, 0.37, '#7F9BB5')
  f.glass(0.47, 0.53, 2.65, 3.1, 0.37, '#7F9BB5')
  f.box(0.556, 0.578, 1.5, 2.6, 0.18, '#2C3340')
  f.box(0, 1, step - 0.25, step + 0.2, 0.5, white)

  // Muro cortina: seis paños por lado y uno central entre pilastras dobles.
  const bays: [number, number][] = []
  for (let i = 0; i < 6; i++) {
    bays.push([(0.434 * i) / 6, (0.434 * (i + 1)) / 6])
    bays.push([1 - (0.434 * (i + 1)) / 6, 1 - (0.434 * i) / 6])
  }
  bays.push([0.456, 0.544])
  const floors = Math.round((eave - step) / step)
  for (let k = 1; k <= floors; k++) {
    const z0 = k * step + (k === 1 ? 0.2 : 0)
    const z1 = k === floors ? top : (k + 1) * step
    for (const [a, b] of bays) f.glass(a, b, z0, z1, 0.14, '#7FAAD0')
    f.box(0, 1, z1 - 0.14, z1, 0.18, '#46586C')
    // La junta fina a media altura da la retícula sin llenar de líneas.
    for (const t of [0.33, 0.66]) {
      const z = z0 + (z1 - z0) * t
      f.box(0, 1, z, z + 0.05, 0.16, '#64829E')
    }
  }
  for (const [a, b] of bays) {
    for (const t of [1 / 3, 2 / 3]) {
      const [l, r] = f.span(a + (b - a) * t, 0.06)
      f.box(l, r, step + 0.2, top, 0.16, '#64829E')
    }
  }
  for (const s of bays.flat()) {
    const [l, r] = f.span(Math.min(0.995, Math.max(0.005, s)), 0.42)
    f.box(l, r, step + 0.2, top, 0.36, white)
  }
  for (const s of [0.445, 0.555]) {
    const [l, r] = f.span(s, 0.3)
    f.box(l, r, step + 0.2, top, 0.36, white)
  }

  f.box(0, 1, top, eave, 0.45, white)
  f.box(0, 1, eave - 0.18, eave + 0.12, 0.7, white)
  f.box(0.43, 0.57, top, eave + 0.16, 0.85, white)
}

/** Vergara 432: piedra, ocho ventanas reticuladas por piso y acceso enrejado. */
function vergara432(f: Face) {
  const stone = '#DAD5CB'
  const light = '#E6E2D9'
  const iron = '#3A4048'
  const { step, eave } = f
  f.box(0, 1, 0, step, 0.14, stone)
  for (const z of [0.75, 1.75, 2.75]) f.box(0, 1, z, z + 0.05, 0.155, '#BFB9AD')

  for (const [a, b] of [
    [0.05, 0.12],
    [0.17, 0.24],
    [0.53, 0.605],
    [0.65, 0.725],
    [0.77, 0.845],
    [0.89, 0.965],
  ]) {
    f.box(a - 0.006, b + 0.006, 1.15, 2.95, 0.18, iron)
    f.glass(a, b, 1.25, 2.85, 0.21, '#7E95A3')
  }

  // Portón de reja: el letrero encima es lo que marca la entrada.
  f.box(0.275, 0.475, 0, 2.95, 0.18, '#2D3238')
  for (let i = 0; i <= 14; i++) {
    const [l, r] = f.span(0.282 + (0.186 * i) / 14, 0.07)
    f.box(l, r, 0.05, 2.9, 0.23, '#5A626C')
  }
  for (const z of [0.7, 1.4, 2.1, 2.8]) f.box(0.28, 0.47, z, z + 0.07, 0.24, '#5A626C')
  f.box(0.27, 0.48, 2.95, 3.85, 0.26, '#F0EDE6')
  for (const [z, w] of [
    [3.55, 3.4],
    [3.32, 2.9],
    [3.09, 1.4],
  ]) {
    const [l, r] = f.span(0.375, w)
    f.box(l, r, z, z + 0.09, 0.28, '#8D877B')
  }
  f.box(0, 1, step - 0.12, step + 0.22, 0.42, light)

  const floors = Math.round((eave - step) / step)
  for (let k = 1; k <= floors; k++) {
    const z = k * step
    const sill = z + 1.2
    const head = z + 3.5
    // Vidrio corrido detrás; muro y machones por delante lo recortan en vanos.
    for (let i = 0; i < 8; i++) f.glass(i / 8, (i + 1) / 8, sill, head, 0.1, '#8CA0AE')
    for (const t of [1 / 3, 2 / 3]) {
      const y = sill + (head - sill) * t
      f.box(0, 1, y - 0.03, y + 0.03, 0.13, iron)
    }
    f.box(0, 1, z, sill, 0.26, stone)
    f.box(0, 1, head, z + step, 0.26, stone)
    for (let i = 0; i < 8; i++) {
      const c = (i + 0.5) / 8
      for (const t of [-0.5, 0, 0.5]) {
        const [l, r] = f.span(c + (t * 1.05) / f.length, 0.06)
        f.box(l, r, sill, head, 0.13, iron)
      }
      const [l, r] = f.span(c, 1.9)
      if (k > 1) f.box(l, r, z + 0.2, sill - 0.2, 0.29, '#C9C2B5')
    }
    for (let i = 0; i <= 8; i++) {
      const [l, r] = f.span(Math.min(0.988, Math.max(0.012, i / 8)), 0.5)
      f.box(l, r, sill, head, 0.32, light)
    }
  }
  f.box(0, 1, eave - 0.3, eave + 0.1, 0.55, light)
}

/** Astronomía: casona blanca con arcos ojivales, balcón y zócalo rústico. */
function astronomia(f: Face) {
  const white = '#F3F0E9'
  const rough = '#DAD3C6'
  const { step, eave } = f
  f.box(0, 1, 0, eave, 0.14, white)
  f.box(0, 1, 0.45, 2.2, 0.2, rough)
  for (const z of [0.98, 1.56]) f.box(0, 1, z, z + 0.05, 0.21, '#C4BCAE')
  f.box(0, 1, 0, 0.45, 0.26, '#E7E2D8')

  /** Ojiva: un rectángulo y escalones que se cierran hacia la punta. */
  const arch = (c: number, w: number, z0: number, spring: number, top: number) => {
    const layers: [number, number, (l: number, r: number, a: number, b: number) => void][] = [
      [w + 0.8, 0.4, (l, r, a, b) => f.box(l, r, a, b, 0.25, '#CEC6B8')],
      [w, 0, (l, r, a, b) => f.box(l, r, a, b, 0.29, '#4A525C')],
    ]
    for (const [width, grow, paint] of layers) {
      paint(...f.span(c, width), z0, spring)
      const steps = 6
      const rise = top + grow - spring
      for (let i = 0; i < steps; i++) {
        const shrink = Math.sqrt(1 - ((i + 0.5) / steps) ** 1.6)
        paint(
          ...f.span(c, width * shrink),
          spring + (rise * i) / steps,
          spring + (rise * (i + 1)) / steps,
        )
      }
    }
    for (let i = 1; i < 4; i++) {
      const [l, r] = f.span(c + ((i / 4 - 0.5) * w) / f.length, 0.05)
      f.box(l, r, z0, spring + 0.2, 0.32, '#8E98A3')
    }
    const [l, r] = f.span(c, w + 0.7)
    f.box(l, r, z0 - 0.18, z0, 0.4, white)
  }
  for (const c of [0.055, 0.18, 0.522, 0.725]) arch(c, 1.35, 1, 2.35, 3.35)
  arch(0.878, 2.9, 1, 2.05, 3.3)

  // Puerta de dos hojas bajo el balcón.
  const [dl, dr] = f.span(0.345, 1.9)
  f.box(dl, dr, 0, 3.4, 0.27, '#CEC6B8')
  const [pl, pr] = f.span(0.345, 1.3)
  f.box(pl, pr, 0.15, 2.5, 0.31, '#E9E5DB')
  f.glass(pl, pr, 2.55, 3.1, 0.31, '#5F6C78')
  const [ml, mr] = f.span(0.345, 0.06)
  f.box(ml, mr, 0.15, 2.5, 0.33, '#A8A092')

  f.box(0, 1, step - 0.1, step + 0.06, 0.24, '#E2DDD2')
  for (const c of [0.055, 0.18, 0.345, 0.522, 0.7, 0.87]) {
    const [fl, fr] = f.span(c, 1.4)
    f.box(fl, fr, step + 0.85, step + 2.95, 0.2, '#E2DDD2')
    const [gl, gr] = f.span(c, 1.1)
    f.glass(gl, gr, step + 0.95, step + 2.85, 0.24, '#8FA0AC')
    const [vl, vr] = f.span(c, 0.08)
    f.box(vl, vr, step + 0.95, step + 2.85, 0.27, white)
    f.box(gl, gr, step + 2.25, step + 2.32, 0.27, white)
    f.box(fl, fr, step + 0.68, step + 0.85, 0.42, white)
  }

  // Balcón con ménsulas y su alero; a la derecha, el balcón chico.
  f.box(0.245, 0.445, step - 0.1, step + 0.12, 1.3, white)
  f.box(0.245, 0.445, step + 0.12, step + 0.95, 1.3, '#EAE6DD')
  for (const s of [0.262, 0.428]) {
    const [l, r] = f.span(s, 0.4)
    f.box(l, r, step - 0.55, step - 0.1, 0.95, white)
    f.box(l, r, step - 1, step - 0.55, 0.55, white)
  }
  f.box(0.24, 0.45, step + 3.2, step + 3.45, 1.1, white)
  f.box(0.8, 0.94, step + 0.35, step + 0.85, 0.7, white)
  f.box(0.825, 0.915, step + 0.1, step + 0.35, 0.45, '#E2DDD2')
  f.box(0, 1, eave - 0.25, eave + 0.45, 0.3, white)
}

/** La casona: terraza de tres metros, cuerpo de tres pisos y el alto detrás. */
const EJERCITO_333 = [
  { depth: 3, height: 8 },
  { depth: 19.5, height: 11.4 },
]

export const STREET_FACADES: Record<string, StreetFacade> = {
  'ingenieria-e441-original': {
    wall: '#EFEBE2',
    faces: [
      {
        bearing: 100,
        dormers: [0.13, 0.205, 0.28, 0.355, 0.42, 0.58, 0.645, 0.72, 0.795, 0.87],
        draw: ejercito441,
      },
    ],
  },
  'ingenieria-v432': {
    wall: '#DFDAD0',
    atticAbove: true,
    faces: [
      {
        bearing: 262,
        dormers: [0.0625, 0.1875, 0.3125, 0.4375, 0.5625, 0.6875, 0.8125, 0.9375],
        draw: vergara432,
      },
    ],
  },
  'ingenieria-nucleo-de-astronomia-y-caea': {
    wall: '#F1EEE7',
    faces: [{ bearing: 262, draw: astronomia }],
  },
  'biblioteca-biblioteca-nicanor-parra': {
    wall: '#C3BCB0',
    blind: true,
    tiers: { bearing: 99, steps: EJERCITO_333 },
    faces: [
      { bearing: 262, draw: bibliotecaVergara },
      { bearing: 99, part: [0, 0.525], draw: ejercito333 },
    ],
  },
  'ciencias-sociales-ciencias-sociales-e-historia': {
    wall: '#D5D1C9',
    blind: true,
    tiers: { bearing: 99, steps: EJERCITO_333 },
    faces: [{ bearing: 99, part: [0.525, 1], draw: ejercito333 }],
  },
  'comercio-aulario-2': {
    wall: '#2E3239',
    blind: true,
    faces: [
      { bearing: 260, draw: aulario2Ejercito },
      { bearing: 346, draw: aulario2Grajales },
    ],
  },
  'aulario-aulario-1': {
    wall: '#2B3038',
    blind: true,
    faces: [{ bearing: 260, draw: aulario1Ejercito }],
  },
  'aulario-pabellon-interior': {
    wall: '#343A42',
    blind: true,
    faces: [{ bearing: 77, draw: aularioInteriorEast }],
  },
  'cdc-grajales-1746': {
    wall: '#ECE8DF',
    blind: true,
    faces: [{ bearing: 346, draw: cdcGrajales }],
  },
  'auditoria-grajales-1736': {
    wall: '#E8E4DC',
    blind: true,
    faces: [
      { bearing: 346, draw: auditoriaGrajales },
      { bearing: 77, draw: auditoriaPlaza },
    ],
  },
  'dti-m333': {
    wall: '#32363B',
    blind: true,
    faces: [{ bearing: 77, draw: dtiManuelRodriguez }],
  },
  'deportes-centro-deportes': {
    wall: '#DCD8D0',
    blind: true,
    faces: [{ bearing: 77, draw: deportesManuelRodriguez }],
  },
  'clinica-psicologica-g1775': {
    wall: '#F3F1EC',
    blind: true,
    faces: [{ bearing: 166, draw: clinicaPsicologicaGrajales }],
  },
  // ── FAE Huechuraba (Av. Santa Clara 797 · La Rinconada 4750) ──
  'economia-barra': {
    wall: '#ABA69C',
    blind: true,
    faces: [
      { bearing: 293, draw: faeBarraPlaza },
      { bearing: 113, draw: faeBarraRinconada },
      { bearing: 23, draw: faeBarraEnd },
      { bearing: 203, draw: faeBarraEnd },
    ],
  },
  'economia-cubo': {
    wall: '#ABA69C',
    blind: true,
    faces: [
      { bearing: 187, draw: faeCuboSouth },
      { bearing: 278, draw: faeCuboWest },
      { bearing: 97, draw: faeCuboEast },
      { bearing: 8, draw: faeCuboNorth },
    ],
  },
  'economia-zocalo': {
    wall: '#6E7276',
    blind: true,
    faces: [
      { bearing: 287, draw: faeZocaloPlaza },
      { bearing: 17, draw: faeZocaloNorth },
    ],
  },
  'economia-modulo-servicios': {
    wall: '#8D9094',
    blind: true,
    faces: [{ bearing: 195, draw: faeModuloServiciosSouth }],
  },
  'economia-porteria-rinconada': {
    wall: '#3A322D',
    blind: true,
    faces: [],
  },
  'economia-porteria-santaclara': {
    wall: '#3E434B',
    blind: true,
    faces: [],
  },
  // ── Manzana Salud y Odontología + Instituto de Filosofía ──
  'filosofia-casona-posgrado': {
    wall: '#F2EFE8',
    roof: '#BC5A43',
    blind: true,
    faces: [{ bearing: 259, draw: filosofiaEjercito }],
  },
  'salud-m253-central': {
    wall: '#D4DCE0',
    roof: '#BCC1C4',
    blind: true,
    faces: [
      { bearing: 77, draw: saludM253East },
      { bearing: 257, draw: saludM253Patio },
    ],
  },
  'salud-g1727-sur': {
    wall: '#444A4D',
    roof: '#AEB3B7',
    blind: true,
    faces: [
      { bearing: 167, draw: saludG1727South },
      { bearing: 77, draw: saludG1727East },
    ],
  },
  'salud-bloque-norte': {
    wall: '#464C50',
    roof: '#B5B9BC',
    blind: true,
    faces: [{ bearing: 77, draw: saludBloqueNorteEast }],
  },
  'salud-federacion': {
    wall: '#E8E6E0',
    roof: '#5A6067',
    blind: true,
    faces: [
      { bearing: 167, draw: saludFederacionPatio },
      { bearing: 77, draw: saludFederacionEast },
    ],
  },
  'salud-cuerpo-gris': {
    wall: '#C4BDB2',
    roof: '#ABA59D',
    blind: true,
    faces: [{ bearing: 77, draw: saludCuerpoGrisPatio }],
  },
  'salud-anexo-rojo': {
    wall: '#D7CEC2',
    roof: '#BC5A43',
    blind: true,
    faces: [{ bearing: 167, draw: saludAnexoRojoRoof }],
  },
  'salud-acceso-e278': {
    wall: '#EFEFED',
    roof: '#ECEBE4',
    blind: true,
    faces: [{ bearing: 259, draw: saludAccesoE278West }],
  },
  // ── Manzana Oeste: Educación, Comunicación y Letras, Medicina y Salud E233/E219 ──
  'educacion-v210': {
    wall: '#574841',
    roof: '#4B5056',
    roofCap: '#A59E92',
    blind: true,
    faces: [
      { bearing: 262, dormers: [0.15, 0.32, 0.68, 0.85], draw: educacionVergara },
      {
        bearing: 348,
        dormers: [0.11, 0.21, 0.33, 0.43, 0.56, 0.66, 0.79, 0.89],
        draw: educacionSazie,
      },
    ],
  },
  'comunicacion-comunicacion-y-letras': {
    wall: '#B56B4B',
    roof: '#7EA886',
    blind: true,
    faces: [
      { bearing: 263, draw: comunicacionVergara },
      { bearing: 83, draw: comunicacionPatio },
    ],
  },
  'comunicacion-ala-norte': {
    wall: '#B86E50',
    roof: '#BC5A43',
    blind: true,
    faces: [],
  },
  'comunicacion-ala-sur': {
    wall: '#A6664B',
    roof: '#9AA38C',
    blind: true,
    faces: [],
  },
  'medicina-salud-clinica-odontologica': {
    wall: '#F1EFEA',
    roof: '#A9AEB2',
    blind: true,
    faces: [{ bearing: 80, draw: clinicaOdontologicaEjercito }],
  },
  'medicina-salud-casona-e233': {
    wall: '#F2EFE9',
    roof: '#ACA89F',
    blind: true,
    faces: [{ bearing: 81, draw: casonaE233Ejercito }],
  },
  'medicina-salud-edificio-e233': {
    wall: '#D7D3CB',
    roof: '#B5B7B8',
    blind: true,
    tiers: { bearing: 81, steps: [{ depth: 18.0, height: 12.2 }] },
    faces: [{ bearing: 81, draw: edificioE233East }],
  },
  // ── Facultad de Medicina · Ejército 141 ──
  'medicina-e141': {
    wall: '#9D6852',
    roof: '#765F50',
    roofCap: '#C05543',
    blind: true,
    faces: [{ bearing: 80, draw: medicina141Ejercito }],
  },
  // ── Facultad de Psicología (Vergara 275 · Edificio Norte V249) ──
  'psicologia-casona-v275': {
    wall: '#6B4E42',
    roof: '#6E9374',
    roofCap: '#A4A097',
    faces: [
      {
        bearing: 82,
        dormers: [0.08, 0.16, 0.24, 0.32, 0.4, 0.6, 0.68, 0.76, 0.84, 0.92],
        draw: psicologiaVergara,
      },
      {
        bearing: 166,
        dormers: [0.1, 0.23, 0.32, 0.41, 0.5, 0.59, 0.68, 0.77, 0.86, 0.93],
        draw: psicologiaGrajales,
      },
    ],
  },
  'psicologia-edificio-norte': {
    wall: '#C9C4BA',
    roof: '#7F888C',
    blind: true,
    faces: [
      { bearing: 172, draw: psicologiaNortePatio },
      { bearing: 352, draw: psicologiaNorteExterior },
      { bearing: 82, draw: psicologiaNorteVergara },
    ],
  },
  'psicologia-anexo-poniente': {
    wall: '#E8DFC8',
    roof: '#8FAD90',
    blind: true,
    faces: [{ bearing: 82, draw: psicologiaAnexoPatio }],
  },
  // ── Decanato y Posgrado Psicología · Grajales 1898 (esquina SE Vergara/Grajales) ──
  'decanato-psicologia-g1898': {
    wall: '#F6F4EE',
    roof: '#464D57',
    roofCap: '#A5A199',
    blind: true,
    faces: [
      {
        bearing: 348,
        dormers: [0.14, 0.34, 0.54, 0.74],
        draw: decanatoGrajales,
      },
      {
        bearing: 262,
        dormers: [0.28, 0.72],
        draw: decanatoVergara,
      },
      {
        bearing: 305,
        minEdge: 3,
        draw: decanatoEsquina,
      },
    ],
  },
}

/**
 * El lado que da a la calle de ese rumbo (±35°), o -1. Es el de más afuera y no
 * el más largo: en una planta en L, un muro interior puede medir lo mismo.
 */
export function streetEdge(ring: Vec2[], bearing: number, outward: 1 | -1, minLen = 5): number {
  const rad = (bearing * Math.PI) / 180
  const want = { x: Math.sin(rad), y: -Math.cos(rad) }
  let best = -1
  let bestOut = -Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const n = edgeNormal(a, b, outward)
    const out = ((a.x + b.x) * want.x + (a.y + b.y) * want.y) / 2
    if (dist(a, b) > minLen && n.x * want.x + n.y * want.y > 0.82 && out > bestOut) {
      best = i
      bestOut = out
    }
  })
  return best
}

export function edgeNormal(a: Vec2, b: Vec2, outward: 1 | -1): Vec2 {
  const u = unit(sub(b, a))
  return { x: u.y * outward, y: -u.x * outward }
}

export function faceOf(
  a: Vec2,
  b: Vec2,
  normal: Vec2,
  size: { step: number; eave: number },
  colors: FaceColors,
  props: Record<string, string | number>,
  part: [number, number] = [0, 1],
): Face {
  // Derecha de quien mira el frontis desde la calle, con y hacia el sur.
  const right = { x: normal.y, y: -normal.x }
  const d = sub(b, a)
  const left = d.x * right.x + d.y * right.y > 0 ? a : b
  // Con un tramo, el frontis entero mide más y empieza antes que este lado.
  const length = dist(a, b) / (part[1] - part[0])
  const origin = sub(left, scale(right, part[0] * length))
  return new Face(origin, right, normal, length, size.step, size.eave, colors, props, part)
}

export interface Volume {
  ring: Vec2[]
  height: number
}

/** Recorta un anillo a la franja `from`..`to` de fondo desde una línea. */
function slice(ring: Vec2[], origin: Vec2, inward: Vec2, from: number, to: number): Vec2[] {
  const cut = (points: Vec2[], inside: (depth: number) => number): Vec2[] =>
    points.flatMap((p, i) => {
      const q = points[(i + 1) % points.length]
      const depth = (v: Vec2) => (v.x - origin.x) * inward.x + (v.y - origin.y) * inward.y
      const dp = inside(depth(p))
      const dq = inside(depth(q))
      const out = dp >= 0 ? [p] : []
      if (dp >= 0 !== dq >= 0) out.push(add(p, scale(sub(q, p), dp / (dp - dq))))
      return out
    })
  return cut(
    cut(ring, (d) => d - from),
    (d) => to - d,
  )
}

/**
 * Los cuerpos de un edificio con su altura. Casi todos son uno solo; la
 * Biblioteca baja hacia Ejército. Lo usan la fachada y la sombra: si cada una
 * lo dedujera por su lado, la casona daría sombra de edificio de seis pisos.
 */
export function buildingVolumes(id: string, ring: Vec2[], height: number): Volume[] {
  const tiers = STREET_FACADES[id]?.tiers
  if (!tiers) return [{ ring, height }]
  const outward = ringArea(ring) > 0 ? 1 : -1
  const i = streetEdge(ring, tiers.bearing, outward)
  if (i < 0) return [{ ring, height }]
  const a = ring[i]
  const inward = scale(edgeNormal(a, ring[(i + 1) % ring.length], outward), -1)
  let from = -1
  return [...tiers.steps, { depth: Infinity, height }]
    .map((step) => {
      const part = slice(ring, a, inward, from, Math.min(step.depth, 1e4))
      from = step.depth
      return { ring: part, height: Math.min(step.height, height) }
    })
    .filter((v) => v.ring.length >= 3 && Math.abs(ringArea(v.ring)) > 1)
}
