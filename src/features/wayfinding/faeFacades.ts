import type { Face } from './streetFacades'

// ─────────────────────────────────────────────────────────────────────────────
// Facultad de Administración y Economía (FAE) — Campus Huechuraba
// Av. Santa Clara 797 / La Rinconada 4750 (Duque Motta, Hevia & Manzi).
//
// Modelado desde Street View (sep 2025) y mosaico satelital 20z:
//  - Edificio Aulas (Barra): hormigón visto con grilla de quiebrasoles y
//    jardineras verdes en la cara oeste (plaza), revestimiento modular gris con
//    dos cajas corten sobresalientes hacia La Rinconada, escaleras abiertas en
//    los testeros y azotea técnica oscura.
//  - Edificio Cubo: hormigón visto con matriz irregular de ventanas cuadradas,
//    viseras en cara oeste, balcones metálicos al este y techo verde con patio
//    central hundido.
//  - Zócalo / Auditorio: hormigón pizarra con 6 lucarnas en el puente al Cubo y
//    rampa peatonal diagonal subiendo junto a la Barra.
// ─────────────────────────────────────────────────────────────────────────────

const CONCRETE = '#ABA69C'
const CONCRETE_LIGHT = '#BDB8AE'
const CONCRETE_DARK = '#7E7A72'
const PANEL_GRAY = '#9BA0A4'
const PANEL_LINE = '#6F757A'
const CORTEN = '#4E372F'
const CORTEN_DARK = '#3A2822'
const WOOD_SOFFIT = '#B88B58'
const DARK_ROOF = '#31353B'
const GLASS_COOL = '#6E889C'
const GLASS_DARK = '#4A5F72'
const FOL_A = '#4F743A'
const FOL_B = '#628846'
const IRON = '#353A42'

// ── 1. EDIFICIO AULAS (BARRA FAE, 68.7 × 11.0 m, 26.5 m) ─────────────────────

/**
 * Cara Oeste de la Barra (mira a la Plaza Elevada y Av. Santa Clara, bearing 293°):
 * - Planta abierta a nivel plaza con cielorraso de madera cálida y columnata.
 * - 6 pisos de quiebrasoles verticales de hormigón con jardineras verdes
 *   alternadas sobresaliendo a lo largo de la fachada.
 * - Testero sur liso (derecha, s = 0.88..1.0) con acento del rótulo "udp".
 * - Azotea completa: cámara técnica oscura y cubierta clara con equipos HVAC.
 */
export function faeBarraPlaza(f: Face) {
  const { eave } = f
  // Base y zócalo abierto en sombra (hasta ~6.0 m sobre la cota de calle).
  const podiumTop = 6.0
  const roofTop = eave

  // Fondo del volumen de aulas y zócalo oscuro bajo el voladizo.
  f.box(0, 0.88, 0, podiumTop, 0.08, '#2C3036')
  f.box(0, 0.88, podiumTop, roofTop, 0.12, '#353B42')
  // Vidrio corrido tras la galería de quiebrasoles.
  f.glass(0.015, 0.865, podiumTop + 0.35, roofTop - 0.55, 0.16, GLASS_COOL)

  // Cielorraso cálido de madera bajo el voladizo del primer piso (s = 0..0.88).
  f.slab(0.01, 0.875, podiumTop - 0.45, podiumTop + 0.08, -0.1, 1.45, WOOD_SOFFIT)
  // Pilares de la columnata abierta a nivel plaza.
  for (let i = 0; i <= 8; i++) {
    const s = 0.03 + (0.82 * i) / 8
    f.slab(...f.clampSpan(s, 0.55), 0, podiumTop - 0.42, 0.3, 0.95, CONCRETE_DARK)
  }

  // 6 pisos superiores: losas horizontales + 20 módulos de quiebrasoles + jardineras.
  const levels = 6
  const bandH = (roofTop - 0.45 - podiumTop) / levels
  for (let k = 0; k <= levels; k++) {
    const z = podiumTop + k * bandH
    f.box(0, 0.885, z - 0.18, z + 0.18, 0.85, CONCRETE_LIGHT)
  }

  const bays = 20
  for (let i = 0; i <= bays; i++) {
    const s = 0.01 + (0.87 * i) / bays
    f.box(...f.clampSpan(s, 0.24), podiumTop, roofTop, 0.92, CONCRETE)
    // Jardineras con arbustos verdes alternadas en los 6 pisos (patrón determinista).
    if (i < bays) {
      const s0 = s + 0.005
      const s1 = 0.01 + (0.87 * (i + 1)) / bays - 0.005
      for (let k = 0; k < levels; k++) {
        const z = podiumTop + k * bandH
        // Cada módulo lleva su antepecho jardinera; ~70% tienen arbusto frondoso visible.
        f.slab(s0, s1, z + 0.18, z + 0.58, 0.42, 0.92, CONCRETE_DARK)
        if ((i * 5 + k * 3) % 7 !== 0) {
          const lush = (i + k) % 2 === 0 ? FOL_A : FOL_B
          const h = (i * 3 + k) % 3 === 0 ? 1.15 : 0.92
          f.slab(s0 + 0.003, s1 - 0.003, z + 0.54, z + h, 0.52, 1.18, lush)
        }
      }
    }
  }

  // Bloque sur liso de hormigón visto (s = 0.88..1.0) donde va el rótulo "udp".
  f.box(0.88, 1, 0, roofTop, 0.32, CONCRETE_LIGHT)
  // Sugerencia sobria de las letras "udp" en lo alto (3 bloques geométricos limpios).
  const lz0 = roofTop - 2.6
  const lz1 = roofTop - 1.1
  f.box(0.905, 0.925, lz0, lz1, 0.42, '#EAECEB')
  f.box(0.935, 0.955, lz0, lz1, 0.42, '#EAECEB')
  f.box(0.965, 0.985, lz0, lz1, 0.42, '#EAECEB')

  // Azotea de la Barra (medida sobre satélite 20z: cubierta clara + parapeto + nave HVAC oscura).
  const roof = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, col: string) =>
    f.slab(s0, s1, roofTop + z0, roofTop + z1, -d1, -d0, col)
  roof(0.01, 0.99, 0.4, 10.6, 0.02, 0.14, '#D6D2C9')
  // Parapeto perimetral claro.
  roof(0.0, 1.0, 0.0, 0.45, 0.0, 0.75, CONCRETE_LIGHT)
  roof(0.0, 1.0, 10.55, 11.0, 0.0, 0.75, CONCRETE_LIGHT)
  // Recinto técnico oscuro en la mitad norte-este de la azotea (visto en step_34 y satélite 20z).
  roof(0.07, 0.62, 5.2, 10.2, 0.14, 1.65, DARK_ROOF)
  // Unidades HVAC en fila dentro del recinto técnico.
  for (let i = 0; i < 6; i++) {
    const a = 0.1 + i * 0.082
    roof(a, a + 0.06, 6.0, 9.2, 0.4, 1.85, '#B6BCC2')
  }
  // Pequeña lucarna rectangular al norte del techo.
  roof(0.03, 0.085, 2.2, 6.2, 0.14, 0.45, '#597184')
}

/**
 * Cara Este de la Barra (mira a La Rinconada, bearing 113°):
 * - Revestimiento modular gris cuadriculado con ventanas rectangulares oscuras.
 * - Dos icónicas cajas/balcones sobresalientes de 2 pisos en acero corten oscuro.
 * - Aberturas de escaleras exteriores en ambos extremos (sur a la izq, norte a la der).
 */
export function faeBarraRinconada(f: Face) {
  const { eave } = f
  // Base de acceso/zócalo oscuro a nivel del talud.
  f.box(0, 1, 0, 3.2, 0.14, '#363A40')
  // Cuerpo principal revestido en paneles grises modulares.
  f.box(0, 1, 3.2, eave, 0.18, PANEL_GRAY)

  // Abertura de escalera exterior izquierda (extremo sur, s = 0.0..0.09).
  f.box(0.008, 0.085, 3.4, 8.8, 0.22, '#22262B')
  for (let s = 0; s < 5; s++) {
    f.slab(0.015 + s * 0.012, 0.025 + s * 0.012, 3.8 + s * 0.9, 4.0 + s * 0.9, 0.12, 0.35, CONCRETE_LIGHT)
  }

  // Grilla de 6 niveles de ventanas rectangulares enrasadas en el paño modular.
  const levels = 6
  const bandH = (eave - 0.6 - 3.4) / levels
  for (let k = 0; k < levels; k++) {
    const z0 = 3.4 + k * bandH
    const z1 = z0 + bandH
    // Junta horizontal entre módulos.
    f.box(0.09, 0.94, z0 - 0.04, z0 + 0.04, 0.22, PANEL_LINE)
    for (let i = 0; i < 16; i++) {
      const a = 0.095 + (0.835 * i) / 16
      const b = 0.095 + (0.835 * (i + 1)) / 16
      // Ventanas agrupadas en ritmo modular irregular (evitando la zona de las 2 cajas corten).
      if ((i * 3 + k * 2) % 5 !== 0) {
        f.glass(a + 0.004, b - 0.004, z0 + 0.45, z1 - 0.45, 0.21, GLASS_DARK)
      }
      f.box(...f.clampSpan(a, 0.1), z0, z1, 0.22, PANEL_LINE)
    }
  }

  // Caja corten 1 (izquierda-centro, alta: pisos 4-5, vista en step_34).
  const putCortenBox = (s0: number, s1: number, z0: number, z1: number) => {
    f.slab(s0, s1, z0, z1, 0.15, 1.35, CORTEN)
    // Interior oscuro hundido + baranda vidriada inferior.
    f.slab(s0 + 0.006, s1 - 0.006, z0 + 0.22, z1 - 0.22, 0.35, 1.15, CORTEN_DARK)
    f.pane(s0 + 0.006, s1 - 0.006, z0 + 0.15, z0 + 1.15, 1.28, 1.38, '#7A96AD')
  }
  putCortenBox(0.32, 0.46, 15.8, 21.6)
  // Caja corten 2 (derecha, media: pisos 2-3, vista en step_34 y step_72).
  putCortenBox(0.71, 0.80, 9.2, 14.8)

  // Remate superior de muro/parapeto oscuro de azotea técnica.
  f.box(0.06, 0.86, eave, eave + 1.5, 0.28, DARK_ROOF)
}

/** Testeros Norte (23°) y Sur (203°) de la Barra: hormigón con escaleras abiertas. */
export function faeBarraEnd(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.16, CONCRETE_LIGHT)
  // Franja vertical oscura de la escalera exterior abierta en un costado del testero.
  f.box(0.12, 0.42, 3.0, eave - 0.8, 0.22, '#282C32')
  for (let k = 0; k < 6; k++) {
    const z = 4.2 + k * 3.3
    f.slab(0.13, 0.41, z, z + 0.22, 0.15, 0.42, CONCRETE)
  }
  f.box(0, 1, eave, eave + 0.7, 0.22, CONCRETE_LIGHT)
}

// ── 2. EDIFICIO CUBO FAE (25.6 × 25.0 m, 24.5 m) ─────────────────────────────

/**
 * Fachada genérica de hormigón visto del Edificio Cubo con matriz irregular
 * (pixelada) de ventanas cuadradas oscuras, más opcionales viseras/balcones y
 * el techo verde con patio interior hundido (dibujado desde la cara sur).
 */
function cuboPixelWall(
  f: Face,
  opts: { seedOffset: number; visors?: boolean; balconies?: boolean; drawRoof?: boolean },
) {
  const { eave } = f
  // Muro de hormigón visto monolítico.
  f.box(0, 1, 0, eave, 0.18, CONCRETE)

  // Juntas horizontales sutiles de encofrado cada ~3.4 m.
  const rows = 7
  const stepZ = (eave - 1.2) / rows
  for (let r = 1; r < rows; r++) {
    const z = 0.8 + r * stepZ
    f.box(0, 1, z - 0.03, z + 0.03, 0.2, CONCRETE_DARK)
  }

  // Matriz pixelada de ventanas cuadradas (10 columnas × 7 filas, patrón fijo determinista).
  const cols = 10
  for (let r = 0; r < rows; r++) {
    const zBase = 1.2 + r * stepZ
    for (let c = 0; c < cols; c++) {
      const h = (c * 7 + r * 11 + opts.seedOffset) % 13
      // ~55% de las celdas llevan ventana cuadrada con desplazamiento vertical escalonado.
      if (h > 6) continue
      const cx = 0.07 + (0.86 * c) / (cols - 1)
      const zShift = ((c * 3 + r * 5) % 3 - 1) * 0.42
      const z0 = Math.max(0.9, zBase + zShift)
      const z1 = Math.min(eave - 0.9, z0 + 1.35)
      const [s0, s1] = f.span(cx, 1.35)
      f.glass(s0, s1, z0, z1, 0.23, GLASS_DARK)
      // Viseras/cajas de hormigón sobresalientes en cara oeste/SW (vistas en step_59).
      if (opts.visors && h <= 2 && r >= 2) {
        f.slab(s0 - 0.005, s1 + 0.005, z0 - 0.1, z0 + 0.06, 0.18, 0.72, CONCRETE_LIGHT)
        f.slab(s0 - 0.005, s0 + 0.004, z0 - 0.1, z1 + 0.06, 0.18, 0.72, CONCRETE_LIGHT)
      }
    }
  }

  // Balcones metálicos apilados en el costado este (vistos en step_51 y step_72).
  if (opts.balconies) {
    for (let k = 0; k < 4; k++) {
      const z = 11.5 + k * 3.1
      f.slab(0.05, 0.22, z, z + 0.18, 0.18, 1.35, '#4A5058')
      f.slab(0.05, 0.22, z + 0.95, z + 1.05, 1.25, 1.35, IRON)
      f.slab(0.05, 0.06, z + 0.18, z + 1.05, 1.25, 1.35, IRON)
      f.slab(0.21, 0.22, z + 0.18, z + 1.05, 1.25, 1.35, IRON)
    }
  }

  // Techo verde con PATIO CENTRAL ABIERTO (dibujado una sola vez desde la cara Sur).
  if (opts.drawRoof) {
    const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, col: string) =>
      f.slab(s0, s1, eave + z0, eave + z1, -d1, -d0, col)
    const depth = 25.0
    // Cuatro franjas perimetrales de parapeto y jardín verde rodeando el patio central (s=0.28..0.72, d=7..18 m).
    put(0.0, 1.0, 0.0, 0.55, 0.0, 0.75, CONCRETE_LIGHT)
    put(0.0, 1.0, depth - 0.55, depth, 0.0, 0.75, CONCRETE_LIGHT)
    put(0.0, 0.025, 0.55, depth - 0.55, 0.0, 0.75, CONCRETE_LIGHT)
    put(0.975, 1.0, 0.55, depth - 0.55, 0.0, 0.75, CONCRETE_LIGHT)

    // Franjas de jardín/techo verde (sur, norte, oeste, este) alrededor del claustro central.
    put(0.04, 0.96, 1.0, 6.4, 0.05, 0.45, FOL_B)
    put(0.04, 0.96, 18.6, depth - 1.0, 0.05, 0.45, FOL_A)
    put(0.04, 0.26, 6.4, 18.6, 0.05, 0.45, FOL_A)
    put(0.74, 0.96, 6.4, 18.6, 0.05, 0.45, FOL_B)

    // Volumen de arbustos/árboles bajos en el techo verde (visibles en step_72 y satélite 20z).
    put(0.08, 0.34, 2.0, 5.2, 0.45, 1.85, FOL_A)
    put(0.62, 0.88, 2.2, 5.4, 0.45, 1.65, FOL_B)
    put(0.10, 0.42, 19.6, 23.2, 0.45, 2.05, FOL_A)
    put(0.58, 0.86, 19.8, 23.0, 0.45, 1.75, FOL_B)

    // Borde del claustro central + vacío oscuro simulando profundidad del patio interior.
    put(0.27, 0.73, 6.5, 7.1, 0.05, 0.65, CONCRETE_LIGHT)
    put(0.27, 0.73, 17.9, 18.5, 0.05, 0.65, CONCRETE_LIGHT)
    put(0.27, 0.295, 7.1, 17.9, 0.05, 0.65, CONCRETE_LIGHT)
    put(0.705, 0.73, 7.1, 17.9, 0.05, 0.65, CONCRETE_LIGHT)
    put(0.295, 0.705, 7.1, 17.9, 0.02, 0.08, '#1E2329')
  }
}

export const faeCuboSouth = (f: Face) => cuboPixelWall(f, { seedOffset: 1, drawRoof: true })
export const faeCuboWest = (f: Face) => cuboPixelWall(f, { seedOffset: 4, visors: true })
export const faeCuboEast = (f: Face) => cuboPixelWall(f, { seedOffset: 7, balconies: true })
export const faeCuboNorth = (f: Face) => cuboPixelWall(f, { seedOffset: 10 })

// ── 3. ZÓCALO Y AUDITORIO FAE (5.5 m) ────────────────────────────────────────

/**
 * Cara Oeste del Zócalo (frente a la Plaza Elevada, bearing 287°):
 * Zócalo de hormigón oscuro, ventanal horizontal hacia la plaza y rampa clara
 * subiendo en diagonal junto a la Barra.
 */
export function faeZocaloPlaza(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.16, '#6E7276')
  // Franja vidriada del hall / auditorio a nivel de la plaza (z = 2.4..4.8 m).
  f.glass(0.08, 0.92, 2.4, eave - 0.65, 0.2, GLASS_COOL)
  f.box(0, 1, eave - 0.55, eave + 0.12, 0.32, '#8F9396')
  // Rampa/escalera clara visible en cubierta (lado derecho hacia el sur de la Barra).
  f.slab(0.18, 0.88, eave + 0.04, eave + 0.22, -7.8, -1.2, '#D5CFC3')
}

/**
 * Cara Norte del puente del Zócalo (bearing 17°):
 * Remate de hormigón y las 6 lucarnas cuadradas vidriadas visibles en el satélite 20z.
 */
export function faeZocaloNorth(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.16, '#6E7276')
  f.glass(0.12, 0.88, 1.8, eave - 0.8, 0.2, GLASS_DARK)
  // 6 lucarnas cuadradas en la losa del puente entre Cubo y Barra.
  for (let i = 0; i < 6; i++) {
    const s = 0.18 + i * 0.12
    const [a, b] = f.span(s, 1.25)
    f.slab(a, b, eave + 0.05, eave + 0.55, -5.8, -3.2, '#9BA4AD')
    f.slab(a + 0.005, b - 0.005, eave + 0.55, eave + 0.62, -5.6, -3.4, GLASS_COOL)
  }
}

// ── 4. MÓDULO DE SERVICIOS (3.0 m) ───────────────────────────────────────────

/** Frente Sur del Módulo de Servicios mirando hacia las carpas blancas. */
export function faeModuloServiciosSouth(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, '#8D9094')
  f.glass(0.08, 0.92, 0.5, eave - 0.45, 0.16, GLASS_COOL)
  f.slab(0, 1, eave - 0.18, eave + 0.08, -0.1, 0.85, '#4A4F57')
}
