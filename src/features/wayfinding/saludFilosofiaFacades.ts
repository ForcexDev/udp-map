import type { Face } from './streetFacades'

// ─────────────────────────────────────────────────────────────────────────────
// Manzana Salud y Odontología (Av. Manuel Rodríguez Sur 253 · Grajales 1727 ·
// Av. Ejército Libertador 278) + Instituto de Filosofía / Casona de Posgrado
// (Av. Ejército Libertador 260).
//
// Cada frontis sigue lo contado en Street View (ago 2025), vista aérea 360° y
// fotos del patio interior (pilares blancos, damero M253, celosías metálicas y
// casona neoclásica blanca).
// ─────────────────────────────────────────────────────────────────────────────

const WHITE = '#F4F1EA'
const STONE = '#E6E1D7'
const WOOD = '#9B5F32'
const IRON = '#2B3038'
const LOUVRE = '#474E52'
const LOUVRE_DARK = '#373D41'
const LOUVRE_LIGHT = '#5A6266'
const STEEL = '#2F353C'
const UDP_RED = '#B82332'

/** Baranda simple de fierro forjado con barrotes cada ~30 cm. */
function railing(f: Face, s0: number, s1: number, z0: number, z1: number, out: number, color = IRON) {
  f.slab(s0, s1, z0, z0 + 0.05, out - 0.05, out, color)
  f.slab(s0, s1, z1 - 0.05, z1, out - 0.05, out, color)
  const bars = Math.max(3, Math.round(((s1 - s0) * f.length) / 0.3))
  for (let i = 0; i <= bars; i++) {
    const c = s0 + ((s1 - s0) * i) / bars
    f.slab(...f.clampSpan(c, 0.04), z0, z1, out - 0.04, out, color)
  }
}

/** Cartel negro vertical institucional «UNIVERSIDAD DIEGO PORTALES». */
function udpBanner(f: Face, center: number, z0: number, z1: number, out: number, width = 0.72) {
  f.box(...f.clampSpan(center, width), z0, z1, out, '#1E2126')
  f.box(...f.clampSpan(center - 0.004, width * 0.22), z0 + 0.25, z1 - 0.55, out + 0.03, '#D5D8DC')
  f.box(...f.clampSpan(center + 0.005, width * 0.24), z1 - 0.38, z1 - 0.16, out + 0.03, '#E8ECEF')
}

/**
 * Pantalla de celosía vertical metálica oscura con cercha diagonal traslúcida
 * en la coronación superior (Bloque Sur G1727 y Bloque Norte M253).
 */
function metalLouvreScreen(f: Face, s0: number, s1: number, zBase: number, zTop: number, ribs: number) {
  const trussZ = zTop - 2.6
  // Fondo traslúcido superior y muro oscuro detrás de la celosía.
  f.box(s0, s1, zBase, trussZ, 0.14, LOUVRE_DARK)
  f.glass(s0, s1, trussZ, zTop - 0.15, 0.12, '#6A7B84')
  // Cercha diagonal superior en X (rasgo visible en Street View).
  const trussBays = Math.max(4, Math.round(((s1 - s0) * f.length) / 3.2))
  for (let i = 0; i < trussBays; i++) {
    const a = s0 + ((s1 - s0) * i) / trussBays
    const b = s0 + ((s1 - s0) * (i + 1)) / trussBays
    const mid = (a + b) / 2
    f.box(...f.clampSpan(a, 0.14), trussZ, zTop, 0.22, STEEL)
    f.box(a, mid, trussZ + 0.2, trussZ + 1.3, 0.19, '#3D444A')
    f.box(mid, b, trussZ + 1.2, zTop - 0.2, 0.19, '#3D444A')
  }
  f.box(s0, s1, trussZ, trussZ + 0.18, 0.26, STEEL)
  f.box(s0, s1, zTop - 0.2, zTop, 0.28, STEEL)
  // Costillas verticales de celosía y juntas horizontales entre niveles.
  for (let i = 0; i <= ribs; i++) {
    const c = s0 + ((s1 - s0) * i) / ribs
    f.box(...f.clampSpan(c, 0.12), zBase, zTop, 0.28, i % 2 === 0 ? LOUVRE : LOUVRE_LIGHT)
  }
  for (let z = zBase + 5.2; z < trussZ - 0.6; z += 5.2) {
    f.box(s0, s1, z, z + 0.1, 0.31, '#2B3034')
  }
}

// ── Instituto de Filosofía / Casona de Posgrado (Av. Ejército Libertador 260) ─

/**
 * Casona neoclásica blanca de 2 pisos: balaustrada corrida en planta baja, seis
 * ventanales altos de madera miel + puerta sur, balcones laterales sobre grandes
 * ménsulas esculpidas en el segundo piso y lucarna central en la cubierta roja.
 */
export function filosofiaEjercito(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, WHITE)
  // Zócalo, balaustrada corrida y friso intermedio.
  f.box(0, 1, 0, 0.72, 0.24, STONE)
  f.box(0, 0.87, 0.72, 1.48, 0.32, WHITE)
  f.box(0, 0.87, 1.45, 1.62, 0.38, WHITE)
  f.box(0, 1, 4.75, 5.15, 0.32, WHITE)
  f.box(0, 1, eave - 0.65, eave, 0.45, WHITE)
  f.box(0, 1, eave - 0.22, eave + 0.12, 0.58, WHITE)

  // Planta baja: 6 ventanales altos de madera miel en arco rebajado + puerta sur.
  const groundCenters = [0.09, 0.24, 0.37, 0.49, 0.61, 0.74]
  for (const c of groundCenters) {
    const [a, b] = f.span(c, 1.65)
    f.box(a, b, 1.55, 4.35, 0.16, STONE)
    f.box(...f.span(c, 1.35), 1.62, 4.2, 0.21, WOOD)
    f.glass(...f.span(c, 0.95), 2.1, 3.95, 0.24, '#6B7E8C')
    f.box(...f.span(c, 1.1), 2.95, 3.04, 0.27, WOOD)
  }
  // Puerta principal al extremo derecho (sur, junto al cartel UDP y E278).
  f.box(...f.span(0.92, 1.7), 0.1, 4.35, 0.18, STONE)
  f.box(...f.span(0.92, 1.35), 0.1, 4.1, 0.23, WOOD)
  udpBanner(f, 0.985, 2.2, 4.15, 0.48, 0.58)

  // Segundo piso: balcones extremos con ménsulas esculpidas + 5 vanos centrales.
  for (const [s0, s1] of [
    [0.01, 0.18],
    [0.83, 0.99],
  ]) {
    const mid = (s0 + s1) / 2
    f.box(s0, s1, 4.85, eave - 0.65, 0.42, WHITE)
    f.box(...f.span(s0 + 0.025, 0.55), 3.9, 4.9, 0.52, WHITE)
    f.box(...f.span(s1 - 0.025, 0.55), 3.9, 4.9, 0.52, WHITE)
    f.box(...f.span(mid, 1.6), 5.2, 8.15, 0.22, STONE)
    f.box(...f.span(mid, 1.25), 5.3, 8.0, 0.28, WOOD)
    railing(f, s0 + 0.02, s1 - 0.02, 5.25, 6.05, 0.56, IRON)
  }
  for (const [idx, c] of [0.27, 0.41, 0.52, 0.63, 0.74].entries()) {
    f.box(...f.span(c, 1.45), 5.25, 8.1, 0.18, STONE)
    f.box(...f.span(c, 1.15), 5.35, 7.95, 0.23, WOOD)
    f.glass(...f.span(c, 0.85), 5.6, 7.7, 0.26, '#718596')
    if (idx >= 1 && idx <= 3) {
      const [l, r] = f.span(c, 1.4)
      railing(f, l, r, 5.25, 5.95, 0.38, IRON)
    } else {
      f.box(...f.span(c, 1.45), 5.25, 5.85, 0.32, WHITE)
    }
  }

  // Detalle de cubierta: lucarna central y dos baterías de clima sobre el techo rojo a cuatro aguas.
  const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, color: string) =>
    f.slab(s0, s1, eave + z0, eave + z1, -d1, -d0, color)
  put(0.32, 0.66, 12.5, 20.5, 2.15, 2.8, '#8FA8B8')
  put(0.36, 0.62, 5.5, 8.0, 1.85, 2.55, '#4A4E54')
  put(0.38, 0.62, 23.0, 25.8, 1.85, 2.55, '#4A4E54')
}

// ── Salud y Odontología · Cuerpo Central (Av. Manuel Rodríguez Sur 253) ──────

/**
 * Frente calle Manuel Rodríguez Sur 253: planta baja retranqueada blanca con
 * ventana corrida, bolardos esféricos y acceso 253 a la izquierda; tres pisos
 * vidriados en voladizo con paños alternados claros/translúcidos y cartel UDP.
 */
export function saludM253East(f: Face) {
  const { eave } = f
  // Planta baja retranqueada blanca + acceso izquierdo con reja oscura.
  f.box(0, 1, 0, 3.6, 0.12, '#ECEAE4')
  f.box(0.02, 0.14, 0, 3.35, 0.16, '#23272C')
  f.box(0.14, 0.24, 0, 3.35, 0.14, '#1B1F24')
  f.glass(0.27, 0.88, 2.2, 3.3, 0.18, '#5E7280')
  // Bolardos de piedra/hormigón frente al zócalo blanco (Foto 4 tanda 1).
  for (let i = 0; i < 16; i++) {
    const c = 0.28 + i * 0.039
    f.slab(...f.clampSpan(c, 0.42), 0, 0.58, 0.85, 1.25, '#9A948A')
  }

  // Tres niveles de muro cortina vidriado en voladizo sobre losa oscura.
  f.box(0, 1, 3.55, 3.85, 0.92, STEEL)
  const panes = 34
  for (let k = 0; k < 3; k++) {
    const z0 = 3.85 + k * 3.6
    const z1 = Math.min(eave - 0.35, z0 + 3.42)
    f.box(0, 1, z1, z1 + 0.18, 0.88, STEEL)
    for (let i = 0; i < panes; i++) {
      const a = i / panes
      const b = (i + 1) / panes
      const frosted = (i * 5 + k * 3) % 7 < 3
      f.glass(a + 0.002, b - 0.002, z0 + 0.06, z1, 0.8, frosted ? '#C6D4D8' : '#85A7BA')
    }
    for (let i = 0; i <= panes; i++) {
      f.box(...f.clampSpan(i / panes, 0.06), z0, z1, 0.85, '#3E4750')
    }
  }
  f.box(0, 1, eave - 0.35, eave, 0.92, STEEL)
  udpBanner(f, 0.055, 3.9, 7.6, 0.96, 1.15)

  // Caseta de clima al extremo norte (derecha) + fila de equipos en la azotea gris.
  f.slab(0.84, 0.93, eave + 0.08, eave + 1.55, -8.2, -3.5, '#CFD4D8')
  for (let i = 0; i < 8; i++) {
    const s = 0.08 + i * 0.092
    f.slab(s, s + 0.045, eave + 0.06, eave + 0.95, -7.2, -4.5, '#C8CDD0')
  }
}

/**
 * Cara interior al Patio Central: fachada modular en damero blanco, gris claro,
 * carbón y vidrio (3 niveles), balcones abiertos al extremo norte (izquierda) y
 * planta baja con acentos rojo UDP y lucarnas blancas inclinadas (Fotos 1, 3, 4).
 */
export function saludM253Patio(f: Face) {
  const { eave } = f
  // Planta baja abierta con franja vidriada y pilares/acentos rojo UDP.
  f.box(0, 1, 0, 3.6, 0.12, '#2B2F35')
  f.glass(0.18, 0.96, 1.25, 3.15, 0.18, '#7A93A5')
  for (const s of [0.24, 0.44, 0.64, 0.84]) {
    f.box(...f.clampSpan(s, 0.95), 0.1, 3.35, 0.24, UDP_RED)
  }
  // Cajas blancas de lucarnas de subterráneo pegadas al patio.
  for (const s of [0.3, 0.46, 0.62, 0.78]) {
    f.slab(...f.clampSpan(s, 2.8), 0, 1.15, 0.25, 1.45, '#ECEAE4')
    f.slab(...f.clampSpan(s, 2.6), 1.15, 1.28, 0.3, 1.4, '#8BA9BC')
  }

  // Extremo norte (izquierda): 3 pisos de corredores abiertos con barandas de vidrio.
  f.box(0, 0.17, 3.55, eave, 0.16, '#8A8C8E')
  for (let k = 0; k < 3; k++) {
    const z = 3.6 + k * 3.6
    f.box(0, 0.17, z, z + 0.22, 0.48, STEEL)
    f.glass(0.01, 0.16, z + 0.22, z + 1.25, 0.46, '#7C9AB0')
  }

  // Cuerpo principal: damero irregular determinista blanco / gris / negro / vidrio.
  const cols = 22
  const palette = ['#EEECE6', '#C8C5BD', '#2A2E34', '#E6E4DD', '#2E3339']
  for (let k = 0; k < 3; k++) {
    const z0 = 3.65 + k * 3.55
    const z1 = Math.min(eave - 0.55, z0 + 3.45)
    f.box(0.17, 1, z0 - 0.08, z0, 0.34, STEEL)
    for (let i = 0; i < cols; i++) {
      const a = 0.17 + (0.83 * i) / cols
      const b = 0.17 + (0.83 * (i + 1)) / cols
      const h = (i * 7 + k * 11) % 9
      if (h === 2 || h === 6) {
        f.glass(a + 0.002, b - 0.002, z0, z1, 0.22, '#7395AE')
      } else {
        f.box(a + 0.002, b - 0.002, z0, z1, 0.3, palette[h % palette.length])
      }
    }
  }
  // Alero oscuro corrido arriba.
  f.box(0, 1, eave - 0.55, eave, 0.72, STEEL)
}

// ── Bloque Sur · Grajales 1727 (cubo alto de celosía metálica oscura) ────────

export function saludG1727South(f: Face) {
  const { eave } = f
  // Zócalo blanco de hormigón + portón 1727 al extremo izquierdo (oeste).
  f.box(0, 1, 0, 2.0, 0.24, '#E7E4DC')
  f.box(0.02, 0.22, 0, 3.6, 0.28, '#DEDBD3')
  f.box(0.035, 0.205, 0, 3.1, 0.32, '#2B3036')
  metalLouvreScreen(f, 0, 1, 2.0, eave, 30)
  // Foso técnico en la azotea.
  f.slab(0.16, 0.84, eave + 0.05, eave + 1.35, -18.5, -5.5, '#C4C8CA')
}

export function saludG1727East(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, 2.0, 0.24, '#E7E4DC')
  metalLouvreScreen(f, 0, 1, 2.0, eave, 28)
}

// ── Bloque Norte · Salud (celosía metálica oscura junto a torre vecina) ──────

export function saludBloqueNorteEast(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, 1.0, 0.2, '#E5E2DA')
  metalLouvreScreen(f, 0, 1, 1.0, eave, 18)
  f.slab(0.15, 0.85, eave + 0.05, eave + 1.2, -16.0, -4.5, '#C9CDCF')
}

// ── Sala Federación de Estudiantes (volumen acristalado de 1 piso + columnas) ─

export function saludFederacionPatio(f: Face) {
  const { eave } = f
  // Dos pilares blancos de hormigón en extremos + paño acristalado celeste con palillaje.
  f.box(0, 1, 0, eave - 0.5, 0.12, '#DDE3E6')
  f.box(0.11, 0.89, 0, 0.12, 0.2, '#333940')
  f.glass(0.11, 0.89, 0.12, eave - 0.54, 0.18, '#95CEDD')
  for (const c of [0.37, 0.63]) {
    f.box(...f.clampSpan(c, 0.08), 0.12, eave - 0.54, 0.21, '#333940')
  }
  f.box(0.11, 0.89, 2.25, 2.33, 0.21, '#333940')
  f.box(0, 0.13, 0, eave - 0.5, 0.3, '#F2F1ED')
  f.box(0.87, 1, 0, eave - 0.5, 0.3, '#F2F1ED')
  // Alero / friso oscuro superior a ras del pretil (se enlaza con el pórtico vecino).
  f.box(0, 1, eave - 0.5, eave + 0.24, 0.36, '#333940')
}

export function saludFederacionEast(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave - 0.5, 0.12, '#DDE3E6')
  f.box(0.08, 0.92, 0, 0.12, 0.2, '#333940')
  f.glass(0.08, 0.92, 0.12, eave - 0.54, 0.18, '#95CEDD')
  for (const c of [0.28, 0.5, 0.72]) {
    f.box(...f.clampSpan(c, 0.08), 0.12, eave - 0.54, 0.21, '#333940')
  }
  f.box(0.08, 0.92, 2.25, 2.33, 0.21, '#333940')
  f.box(0, 0.09, 0, eave - 0.5, 0.28, '#F2F1ED')
  f.box(0.91, 1, 0, eave - 0.5, 0.28, '#F2F1ED')
  f.box(0, 1, eave - 0.5, eave + 0.24, 0.34, '#333940')
}

// ── Acceso Ejército 278 (Estudios Generales / Cenfoto / CIEE) ────────────────

export function saludAccesoE278West(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, '#F2F2EF')
  // Plancha acanalada vertical blanca continua desde Casona 260 hasta Colegio Sazié.
  const ribs = 36
  for (let i = 0; i <= ribs; i++) {
    f.box(...f.clampSpan(i / ribs, 0.12), 0.1, eave - 0.12, 0.22, i % 2 === 0 ? '#EAEAE6' : '#F8F8F5')
  }
  f.box(0, 1, eave - 0.15, eave, 0.28, '#D6D8DA')
  // Portón de acceso al extremo izquierdo (norte, pegado a Casona 260).
  f.box(0.05, 0.28, 0, 3.25, 0.16, '#212428')
  railing(f, 0.05, 0.12, 0, 3.2, 0.28, '#EFEFED')
  railing(f, 0.21, 0.28, 0, 3.2, 0.28, '#EFEFED')
  // Placa número 278 y cartel vertical negro UDP en el encuentro con Casona 260.
  f.box(...f.span(0.305, 0.55), 2.55, 2.95, 0.26, '#E4E2DC')
  udpBanner(f, 0.025, 2.0, 4.15, 0.42, 0.58)
  // Cubierta de dos tonos verificada en Google Maps 3D: tramo norte oscuro (acceso)
  // y tramo sur blanco (CIEE).
  f.slab(0.02, 0.36, eave + 0.04, eave + 0.12, -16.5, -0.4, '#4C5854')
  f.slab(0.37, 0.98, eave + 0.04, eave + 0.12, -12.5, -0.4, '#ECEBE4')
}

// ── Anexo Interior E278B (3 pisos hacia Patio Central + techo dos tonos) ─────

export function saludCuerpoGrisPatio(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, '#CFCBC3')
  const cols = 6
  for (let floor = 0; floor < 3; floor++) {
    const z0 = floor * 3.6 + 1.1
    const z1 = Math.min(eave - 0.5, z0 + 1.75)
    for (let i = 0; i < cols; i++) {
      const c = 0.1 + (0.8 * i) / (cols - 1)
      f.box(...f.span(c, 1.9), z0 - 0.06, z1 + 0.06, 0.16, '#464C52')
      f.glass(...f.span(c, 1.7), z0, z1, 0.2, '#7D96A8')
    }
  }
  // Techo de dos tonos visto en Google Maps 3D y 360°: hormigón gris al sur
  // y franja metálica ocre/oxidada al norte (derecha desde el patio).
  f.slab(0.03, 0.46, eave + 0.05, eave + 0.14, -10.5, -0.4, '#A9A59D')
  f.slab(0.46, 0.97, eave + 0.05, eave + 0.14, -10.5, -0.4, '#BA8E70')
}

// ── Casona Roja interior (E278A): equipos de clima sobre cubierta roja ───────

export function saludAnexoRojoRoof(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, '#D7CEC2')
  for (let i = 0; i < 4; i++) {
    const s = 0.24 + i * 0.13
    f.slab(s, s + 0.08, eave + 1.85, eave + 2.5, -8.8, -6.2, '#E2E4E6')
  }
}
