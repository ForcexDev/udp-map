import type { Face } from './streetFacades'

// ─────────────────────────────────────────────────────────────────────────────
// Biblioteca Nicanor Parra: hormigón y vidrio hacia Vergara 324, y hacia
// Ejército 333 una casona blanca cuyo frontis comparte con Ciencias Sociales.
// ─────────────────────────────────────────────────────────────────────────────

const CONCRETE = '#BDB6AA'
const CONCRETE_LIGHT = '#CCC6BB'
const CONCRETE_DARK = '#A49C8F'
const STEEL = '#33383F'

/** Segmentos encendidos de cada cifra: arriba, medio, abajo, y los cuatro lados. */
const DIGITS: Record<string, string> = { '3': 'tmbRr', '2': 'tmbRl', '4': 'mLRr' }

/** Una cifra de números rectos, como los pintados en el hormigón. */
function digit(f: Face, char: string, left: number, z: number, out: number, color: string) {
  const w = 0.62
  const h = 1.05
  const t = 0.12
  const s = (m: number) => (left + m) / f.length
  const bar = (x0: number, x1: number, z0: number, z1: number) =>
    f.box(s(x0), s(x1), z + z0, z + z1, out, color)
  for (const seg of DIGITS[char] ?? '') {
    if (seg === 't') bar(0, w, h - t, h)
    if (seg === 'm') bar(0, w, h / 2 - t / 2, h / 2 + t / 2)
    if (seg === 'b') bar(0, w, 0, t)
    if (seg === 'L') bar(0, t, h / 2, h)
    if (seg === 'R') bar(w - t, w, h / 2, h)
    if (seg === 'l') bar(0, t, 0, h / 2)
    if (seg === 'r') bar(w - t, w, 0, h / 2)
  }
}

export function bibliotecaVergara(f: Face) {
  const m = (meters: number) => meters / f.length

  // ── Planta baja, a la sombra del voladizo ──
  f.box(0, 1, 0, 4.5, 0.08, CONCRETE_DARK)
  f.box(0.2, 0.32, 1.9, 4, 0.12, '#262A30')
  for (let i = 0; i < 5; i++) {
    f.glass(0.32 + i * 0.037, 0.355 + i * 0.037, 1.9, 4, 0.16, '#7D97AB')
  }
  for (const [i, char] of ['3', '2', '4'].entries()) {
    digit(f, char, 0.525 * f.length + i * 0.85, 2.7, 0.12, '#5A544B')
  }
  f.box(0.615, 0.795, 1.55, 3.75, 0.14, STEEL)
  f.glass(0.62, 0.695, 1.65, 3.65, 0.18, '#8398A8')
  f.box(0.7, 0.745, 1.65, 2.55, 0.18, '#E6D04B')
  f.box(0.7, 0.745, 2.55, 3.65, 0.18, '#2B2E33')
  f.box(0.748, 0.79, 1.65, 3.65, 0.18, '#C9CCD0')

  // El acceso de autos, rojo: es lo que se reconoce desde la calle.
  f.box(0.825, 0.99, 0, 4.4, 0.35, '#B4232F')
  f.box(0.845, 0.975, 0, 3.7, 0.4, '#3B171B')

  // La rampa sube de derecha a izquierda, tras un antepecho de hormigón.
  const slices = 16
  for (let i = 0; i < slices; i++) {
    const a = (0.8 * i) / slices
    const b = (0.8 * (i + 1)) / slices
    const floor = 1.55 - (1.5 * (i + 0.5)) / slices
    f.box(a, b, 0, Math.max(0.08, floor), 1.75, '#D3CEC4')
    f.slab(a, b, 0, floor + 0.95, 1.75, 1.95, CONCRETE)
  }
  f.slab(0.01, 0.25, 2.45, 3.15, 1.6, 1.95, CONCRETE_LIGHT)
  for (let i = 0; i < 9; i++) {
    f.slab(0.012 + i * 0.05, 0.057 + i * 0.05, 0.25, 0.95 - i * 0.05, 1.9, 2, '#4A5663')
  }

  // ── Cuatro plantas de vidrio entre jardineras de hormigón ──
  const first = 4.5
  const rise = 3.75
  for (let k = 0; k < 4; k++) {
    const z = first + k * rise
    const top = z + rise
    const panes = 20
    for (let i = 0; i < panes; i++) {
      f.glass(i / panes, (i + 1) / panes, z + 0.5, top, 0.55, '#9CC4E2')
    }
    for (let i = 0; i <= panes; i++) {
      f.box(...f.clampSpan(i / panes, 0.07), z + 0.5, top, 0.6, '#56636F')
    }
    f.box(0, 1, top - 0.75, top, 0.95, STEEL)
    f.box(0, 1, z - 0.2, z + 0.4, 1.35, CONCRETE_DARK)

    // Bloques desparejos: los angostos bajan y salen más, y no se alinean
    // entre plantas. Es el rasgo de esta fachada.
    let at = 0
    for (let i = 0; at < f.length - 0.2; i++) {
      const narrow = (i * 5 + k * 3) % 7 < 2
      const width = Math.min(narrow ? 1.15 : 2.2, f.length - at)
      const out = narrow ? 1.95 : 1.65
      f.box(m(at), m(at + width - 0.08), z - (narrow ? 0.35 : 0.1), z + 0.8, out, CONCRETE_LIGHT)
      if ((i + k) % 3 === 0) {
        f.slab(m(at + 0.3), m(at + width - 0.4), z + 0.8, z + 1.05, 1.1, out - 0.15, '#7E9A5B')
      }
      at += width
    }
  }
  f.box(0.02, 0.98, 19.5, 20.35, 1.75, CONCRETE)

  roofGarden(f)
}

/** Azotea medida sobre la satelital: metros desde Vergara y desde el norte. */
function roofGarden(f: Face) {
  const roof = 20
  const put = (
    s0: number,
    s1: number,
    d0: number,
    d1: number,
    z0: number,
    z1: number,
    color: string,
  ) => f.slab(s0 / f.length, s1 / f.length, roof + z0, roof + z1, -d1, -d0, color)

  put(0.6, 32, 0.8, 44, 0.05, 0.16, '#B3BC84')
  put(19.6, 27.3, 3.5, 32, 0.16, 0.2, '#C2B48C')

  // Techo claro sobre pilares, volumen central y lucernario.
  for (const s of [0.8, 7.2]) {
    for (const d of [4.6, 11.5, 18.4, 25]) put(s, s + 0.2, d, d + 0.2, 0.1, 3, STEEL)
  }
  put(0.4, 7.7, 4.2, 25.6, 3, 3.18, '#EDF0F2')
  put(8.2, 19.4, 5.3, 19.2, 0.1, 3, '#B9AFA3')
  put(8.6, 19, 5.7, 18.8, 3, 3.12, '#9C9187')
  put(8.2, 18.6, 20.3, 41.5, 0.1, 0.9, '#D5D9DC')
  put(8.5, 18.3, 20.6, 41.2, 0.9, 1.02, '#8FB2CC')
  for (let i = 1; i < 10; i++) put(8.5, 18.3, 20.6 + i * 2.06, 20.68 + i * 2.06, 1, 1.07, '#D5D9DC')
  for (let i = 1; i < 5; i++) put(8.5 + i * 1.96, 8.58 + i * 1.96, 20.6, 41.2, 1, 1.07, '#D5D9DC')

  // Máquinas y caseta, agrupadas como en la foto.
  put(23.6, 31.8, 33, 43.8, 0.1, 1.9, '#B5B0A7')
  for (const [s, d] of [
    [24.4, 34.5],
    [24.4, 38.5],
    [28, 34.5],
    [28, 38.8],
  ]) {
    put(s, s + 2.4, d, d + 2.6, 1.9, 2.7, '#E4E6E8')
  }
  put(27.6, 32, 3.2, 11.2, 0.1, 2.5, '#E8EAEC')
  put(1, 3.8, 28, 32.5, 0.1, 1.7, '#DADDE0')
  put(4.2, 6.8, 34, 41, 0.1, 1.4, '#C3C8CC')

  const shrubs = [
    [2.2, 1.9, 0.7],
    [9, 2.2, 0.8],
    [14.5, 2, 0.6],
    [20.8, 2.4, 0.9],
    [24.6, 4.6, 1],
    [22, 9.4, 0.7],
    [25.2, 12.8, 0.8],
    [21.2, 16.4, 0.6],
    [24.4, 19.6, 0.9],
    [21.8, 23.6, 0.7],
    [24.7, 27.6, 1.6],
    [21.4, 30.6, 0.8],
  ]
  for (const [i, [s, d, r]] of shrubs.entries()) {
    const tone = i % 3 === 0 ? '#A98F57' : i % 3 === 1 ? '#7F9556' : '#94A266'
    put(s - r, s + r, d - r * 0.7, d + r * 0.7, 0.16, r * 0.8, tone)
    put(s - r * 0.6, s + r * 0.6, d - r, d + r, 0.16, r * 1.1, tone)
  }
}

/** Frontis completo de Ejército 333; cada edificio dibuja solo su tramo. */
export function ejercito333(f: Face) {
  const white = '#FFFFFF'
  const trim = '#F1EFEA'
  const grille = '#4A4F56'
  const street = 8
  const third = 11.4

  f.box(0, 1, 0, street, 0.12, white)
  f.box(0, 1, 0, 0.75, 0.2, trim)

  // Puerta de la Biblioteca, con sus gradas.
  for (let i = 0; i < 3; i++) f.slab(0.085, 0.215, 0, 0.6 - i * 0.2, 0.2, 0.5 + i * 0.32, '#D8D4CC')
  f.box(0.08, 0.22, 0.6, 4, 0.24, trim)
  f.box(0.095, 0.205, 0.6, 3.6, 0.28, '#2A2D32')
  f.glass(0.16, 0.2, 0.65, 3, 0.31, '#7F95A5')

  // Puerta de Ciencias Sociales, de dintel curvo.
  f.box(0.852, 0.988, 0, 3.4, 0.24, trim)
  f.box(0.866, 0.974, 3.4, 3.65, 0.24, trim)
  f.box(0.89, 0.95, 3.65, 3.8, 0.24, trim)
  f.box(0.87, 0.97, 0, 3.05, 0.28, '#2A2D32')
  f.box(0.89, 0.95, 3.05, 3.3, 0.28, '#2A2D32')

  // Las placas negras junto a cada puerta son las que dicen qué es qué.
  for (const s of [0.24, 0.832]) {
    f.box(...f.span(s, 0.85), 2.35, 3.3, 0.24, '#23262B')
    f.box(...f.span(s, 0.5), 2.62, 2.7, 0.26, '#C9CCD0')
    f.box(...f.span(s - 0.005, 0.25), 2.78, 2.87, 0.26, '#C22B38')
  }

  const window = (s: number, w: number, z0: number, z1: number) => {
    f.box(...f.span(s, w + 0.35), z0 - 0.12, z1 + 0.15, 0.2, trim)
    f.glass(...f.span(s, w), z0, z1, 0.23, '#94A7B3')
    f.box(...f.span(s, 0.08), z0, z1, 0.26, white)
    f.box(...f.span(s, w), z1 - 0.65, z1 - 0.58, 0.26, white)
  }
  for (const s of [0.31, 0.435, 0.56, 0.677, 0.78]) window(s, 1.35, 1.05, 3.45)
  for (const [s, w] of [
    [0.16, 2.3],
    [0.31, 1.25],
    [0.435, 1.25],
    [0.56, 1.25],
    [0.677, 1.25],
    [0.78, 1.25],
    [0.905, 2.1],
  ]) {
    window(s, w, 4.75, 7)
    f.box(...f.span(s, w + 0.1), 5.2, 5.27, 0.4, grille)
    f.box(...f.span(s, w + 0.1), 4.75, 4.82, 0.4, grille)
    for (let i = 0; i <= 8; i++) {
      f.slab(...f.span(s + ((i / 8 - 0.5) * w) / f.length, 0.04), 4.8, 5.22, 0.34, 0.4, grille)
    }
  }
  f.box(0, 1, 4.1, 4.25, 0.26, trim)
  for (const s of [0.25, 0.83]) f.box(...f.span(s, 0.45), 0.75, street - 0.5, 0.22, trim)
  f.box(0, 1, street - 0.45, street + 0.05, 0.55, white)

  // Terraza del tercer piso: balaustrada adelante, muro tres metros atrás.
  f.slab(0, 1, street + 0.05, street + 0.2, 0.05, 0.35, trim)
  f.slab(0, 1, street + 0.85, street + 1, 0.02, 0.38, white)
  for (const s of [0.03, 0.25, 0.4, 0.6, 0.75, 0.97]) {
    f.slab(...f.span(s, 0.5), street, street + 1, 0, 0.4, white)
  }
  const balusters = Math.round(f.length / 0.42)
  for (let i = 0; i < balusters; i++) {
    f.slab(...f.span((i + 0.5) / balusters, 0.13), street + 0.2, street + 0.85, 0.12, 0.28, white)
  }
  for (const s of [0.012, 0.988]) f.slab(...f.span(s, 0.45), street, third, -3, 0, white)
  for (const s of [0.16, 0.31, 0.435, 0.56, 0.677, 0.8]) {
    f.pane(...f.span(s, 1.6), street + 0.3, third - 0.7, -3, -2.9, '#94A7B3')
  }

  // Entramado metálico que vuela sobre la terraza.
  const frame = third + 0.7
  for (const s of [0.06, 0.32, 0.58, 0.86]) {
    f.slab(...f.span(s, 0.16), third, frame, -3.4, -3.2, STEEL)
    f.slab(...f.span(s, 0.12), frame, frame + 0.2, -4, 1, STEEL)
  }
  for (const [a, b] of [
    [-4, -3.85],
    [0.85, 1],
  ]) {
    f.slab(0.04, 0.88, frame, frame + 0.22, a, b, STEEL)
  }
  for (let i = 1; i < 12; i++) {
    f.slab(0.04, 0.88, frame + 0.12, frame + 0.16, -4 + i * 0.41, -3.95 + i * 0.41, '#6D757E')
  }

  // Techo claro del cuerpo bajo y equipos de clima sobre el alto.
  f.slab(0.03, 0.97, third + 0.05, third + 0.3, -19, -6, '#EDF0F2')
  f.slab(0.03, 0.97, third + 0.3, third + 0.34, -12.6, -12.4, '#C6CBD0')
  for (let i = 0; i < 6; i++) {
    for (const d of [27, 29.2]) {
      const [a, b] = f.span(0.2 + i * 0.12, 1.3)
      f.slab(a, b, 20.05, 21, -d - 1.1, -d, '#E1E4E6')
    }
  }
}
