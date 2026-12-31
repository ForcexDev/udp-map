import type { Face } from './streetFacades'

// ─────────────────────────────────────────────────────────────────────────────
// Facultad de Psicología UDP (Vergara 275 · Edificio Norte V249).
//
// Cada frontis sigue lo contado en Google Street View (jun 2024 / ago 2025) y
// fotos oficiales de `psicologia.udp.cl` (`psicologia-aerea.jpg`,
// `psicologia-patio.jpg` y `psicologia-patio-pergola.jpg`):
//   - Casona Vergara 275: ladrillo visto café oscuro, zócalo/tableros/cornisa
//     blancos, pórtico central retraído «275» con portón de madera de 3 hojas,
//     portón vehicular metálico en arco por Grajales y mansarda verde salvia.
//   - Edificio Norte (V249): barra moderna de hormigón visto y vidrio con
//     paneles rojo/azul/violeta en planta baja, aletas inclinadas y visera
//     translúcida en piso 3 hacia el patio, pantalla negra de clima en azotea.
//   - Anexo Poniente: pabellón bajo acristalado de 1 piso con alero oscuro.
// ─────────────────────────────────────────────────────────────────────────────

const BRICK = '#6B4E42'
const BRICK_DARK = '#553D33'
const WHITE = '#F3F0E9'
const STONE = '#E4DFD5'
const WOOD = '#6B442B'
const IRON = '#2A2F36'
const CONCRETE = '#C9C4BA'
const CONCRETE_DARK = '#9C988F'
const DARK_GLASS = '#5D768B'
const ROOF_SCREEN = '#2C3138'
const UDP_RED = '#B82332'

function udpPlaque(f: Face, center: number, z0: number, z1: number, out: number, width = 0.8) {
  f.box(...f.clampSpan(center, width), z0, z1, out, '#22252A')
  f.box(...f.clampSpan(center, width * 0.62), z0 + 0.18, z0 + 0.3, out + 0.03, '#D0D3D7')
  f.box(...f.clampSpan(center - 0.003, width * 0.24), z0 + 0.38, z0 + 0.5, out + 0.03, UDP_RED)
}

/**
 * Hilera de vanos patrimoniales en pisos 1 y 2 para Vergara 275 y Grajales:
 * vidrio corrido por detrás recortado por antepechos, tableros blancos en
 * relieve y barrotes verticales en planta baja (bajo presupuesto de prismas).
 */
function heritageBayRun(f: Face, s0: number, s1: number, bays: number) {
  const { eave } = f
  // Vidrio continuo por delante del plano base (0.12) y detrás de machones/antepechos (0.24+).
  f.glass(s0, s1, 1.35, 3.25, 0.17, '#6A8396')
  f.glass(s0, s1, 4.45, 6.45, 0.17, '#7D9AB0')
  // Antepechos horizontales y banda entre pisos.
  f.box(s0, s1, 0.9, 1.35, 0.24, BRICK)
  f.box(s0, s1, 3.25, 4.45, 0.24, BRICK)
  f.box(s0, s1, 6.45, eave - 0.42, 0.24, BRICK)

  // Machones de ladrillo entre vanos y tableros blancos bajo piso 2.
  for (let i = 0; i <= bays; i++) {
    const s = s0 + ((s1 - s0) * i) / bays
    f.box(...f.clampSpan(s, 0.85), 0.9, eave - 0.42, 0.28, BRICK)
  }
  for (let i = 0; i < bays; i++) {
    const c = s0 + ((s1 - s0) * (i + 0.5)) / bays
    // Reja en piso 1 (por delante del vidrio 0.17) y tablero blanco de antepecho en piso 2.
    f.box(...f.span(c, 1.45), 1.35, 1.46, 0.28, WHITE)
    f.box(...f.span(c, 1.35), 2.15, 2.22, 0.21, IRON)
    f.box(...f.span(c, 1.35), 2.75, 2.82, 0.21, IRON)
    f.box(...f.span(c, 1.45), 3.72, 4.35, 0.3, STONE)
    f.box(...f.span(c, 1.45), 4.38, 4.5, 0.31, WHITE)
  }
}

// ── Casona Vergara 275 (U con mansarda verde salvia) ─────────────────────────

/**
 * Frontis Vergara 275 (mirando al este, 82°): ladrillo visto marrón oscuro,
 * 5 ejes de ventanas al sur y 5 al norte del pórtico central blanco «275»
 * (5 peldaños, portón de madera de 3 hojas y friso oscuro UDP), más la junta
 * vertical vidriada con acento rojo en el extremo norte junto a V249.
 */
export function psicologiaVergara(f: Face) {
  const { eave } = f
  f.box(0, 0.955, 0, eave, 0.12, BRICK)
  f.box(0, 0.955, 0, 0.92, 0.28, WHITE)
  f.box(0, 0.955, 3.55, 3.72, 0.31, WHITE)
  f.box(0, 0.955, eave - 0.44, eave + 0.04, 0.44, WHITE)

  // Tramos de 5 ventanas a cada lado del pórtico central.
  heritageBayRun(f, 0.03, 0.42, 5)
  heritageBayRun(f, 0.56, 0.945, 5)

  // Pórtico central blanco «275» con portón de madera de 3 hojas y 5 peldaños.
  f.box(0.43, 0.55, 0, eave - 0.44, 0.22, WHITE)
  f.box(0.452, 0.528, 0.85, 3.15, 0.26, '#231D1A')
  // Peldaños oscuros al pie del acceso.
  for (let k = 0; k < 4; k++) {
    f.slab(0.45, 0.53, k * 0.2, (k + 1) * 0.2, 0.22, 0.78 - k * 0.12, '#3C4047')
  }
  // Portón de madera de 3 hojas + dintel institucional oscuro + ventanal piso 2.
  f.box(0.458, 0.522, 0.8, 3.05, 0.3, WOOD)
  for (const s of [0.479, 0.501]) {
    f.box(...f.span(s, 0.08), 0.8, 3.05, 0.33, BRICK_DARK)
  }
  f.box(0.445, 0.535, 3.15, 3.72, 0.36, '#252930')
  f.box(0.458, 0.522, 3.38, 3.5, 0.39, '#E6E2D8')
  f.box(0.445, 0.535, 3.72, 4.18, 0.42, WHITE)
  // Ventanal triple del 2° piso sobre el acceso (por delante del marco 0.22).
  f.glass(0.456, 0.524, 4.55, 6.5, 0.27, '#7A97AD')
  f.box(...f.span(0.49, 0.12), 4.55, 6.5, 0.31, WHITE)
  // Dos faroles negros flanqueando las pilastras del pórtico.
  for (const s of [0.438, 0.542]) {
    f.slab(...f.span(s, 0.24), 2.55, 3.1, 0.26, 0.56, IRON)
  }

  // Junta vertical vidriada gris carbón y acento rojo con Edificio Norte (s → 1).
  f.box(0.96, 1.0, 0, eave, 0.22, '#2F343B')
  f.glass(0.968, 0.992, 0.8, eave - 0.5, 0.26, DARK_GLASS)
  f.box(0.955, 0.964, 0, eave, 0.29, UDP_RED)
}

/**
 * Frontis Grajales (mirando al sur, 166°): misma fábrica de ladrillo marrón
 * oscuro con zócalo y cornisa blancos, 9 ejes de ventanas hacia Vergara y el
 * gran portón metálico negro en arco en el extremo poniente (Estacionamiento Psi).
 */
export function psicologiaGrajales(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, BRICK)
  f.box(0.16, 1, 0, 0.92, 0.28, WHITE)
  f.box(0, 1, 3.55, 3.72, 0.31, WHITE)
  f.box(0, 1, eave - 0.44, eave + 0.04, 0.44, WHITE)

  // Portón vehicular metálico negro en arco en el extremo poniente (s = 0.04..0.15).
  // Marco blanco detrás (0.20), vano oscuro en arco delante (0.25) y barrotes al frente (0.30).
  f.box(0.035, 0.155, 0, 3.75, 0.2, WHITE)
  f.box(0.048, 0.142, 0, 3.15, 0.25, '#1D2127')
  f.box(0.056, 0.134, 3.15, 3.45, 0.25, '#1D2127')
  f.box(0.068, 0.122, 3.45, 3.62, 0.25, '#1D2127')
  for (let i = 0; i <= 8; i++) {
    const c = 0.052 + (0.086 * i) / 8
    f.box(...f.span(c, 0.06), 0.1, 3.2, 0.3, IRON)
  }
  f.box(0.048, 0.142, 1.55, 1.66, 0.31, IRON)
  // Ventana del 2° piso sobre el zaguán vehicular.
  f.glass(0.072, 0.118, 4.45, 6.45, 0.18, '#7D9AB0')

  // 9 ejes de ventanas a la derecha hasta la esquina con Calle Vergara.
  heritageBayRun(f, 0.19, 0.96, 9)
}

// ── Edificio Norte · Aulario (Vergara 249) ───────────────────────────────────

/**
 * Cara sur hacia el Patio Central (mirando al sur, 172°, foto `psicologia-patio.jpg`):
 * 3 pisos de hormigón visto y vidrio oscuro con paneles rojo (oeste) y azul/
 * violeta (centro-este) en planta baja, columnata rítmica en pisos 1–2 y aletas
 * inclinadas con visera translúcida en el 3er nivel.
 */
export function psicologiaNortePatio(f: Face) {
  const { eave } = f
  // Vidrio oscuro continuo detrás de toda la trama de hormigón.
  f.box(0, 1, 0, eave, 0.08, '#28303B')
  f.glass(0.01, 0.99, 0.2, eave - 0.3, 0.14, DARK_GLASS)

  // Paneles de color reales en planta baja: rojo al oeste, celeste/violeta al centro-este.
  f.box(0.05, 0.23, 0.25, 3.65, 0.18, '#B82924')
  f.box(0.49, 0.62, 0.25, 2.3, 0.18, '#7BA3D1')
  f.box(0.65, 0.78, 0.25, 2.3, 0.18, '#7E72A8')

  // Losas horizontales de hormigón visto entre pisos y remate superior.
  f.box(0, 1, 3.85, 4.2, 0.34, CONCRETE)
  f.box(0, 1, 7.85, 8.2, 0.38, CONCRETE)
  f.box(0, 1, eave - 0.45, eave, 0.42, CONCRETE)
  // Visera translúcida superior sobre las aletas inclinadas del 3er piso (s = 0.02..0.77).
  f.slab(0.02, 0.77, eave - 0.18, eave + 0.06, 0.1, 1.05, '#E9ECEA')

  // 20 pilares verticales en pisos 1–2 + aletas inclinadas en piso 3.
  const bays = 20
  for (let i = 0; i <= bays; i++) {
    const s = 0.02 + (0.96 * i) / bays
    f.box(...f.clampSpan(s, 0.34), 0, 8.2, 0.38, CONCRETE)
    if (s <= 0.78) {
      // Aleta inclinada hacia el poniente (3 tramos escalonados ligeros).
      for (let k = 0; k < 3; k++) {
        const z0 = 8.2 + k * ((eave - 8.4) / 3)
        const z1 = 8.2 + (k + 1) * ((eave - 8.4) / 3)
        const shift = -k * 0.008
        f.slab(...f.clampSpan(s + shift, 0.28), z0, z1, 0.14, 0.92, CONCRETE)
      }
    } else {
      // Extremo oriente (junto a la casona): columnas verticales hasta la cubierta.
      f.box(...f.clampSpan(s, 0.34), 8.2, eave, 0.38, CONCRETE)
    }
  }
}

/**
 * Cara norte (mirando al norte, 352°, foto `psicologia-aerea.jpg`):
 * larga columnata de hormigón visto de 20 tramos sobre vidrio oscuro, testero
 * de hormigón + franja roja en el extremo oriente, lucarnas en el borde norte
 * de la cubierta y la gran pantalla negra de celosía para equipos de clima.
 */
export function psicologiaNorteExterior(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.1, '#272E38')
  f.glass(0.06, 0.97, 0.4, eave - 0.5, 0.16, DARK_GLASS)

  // Testero sólido de hormigón y acento rojo en el extremo oriente (s = 0..0.06).
  f.box(0, 0.06, 0, eave, 0.36, CONCRETE)
  f.box(0, 0.015, 0.8, eave - 0.4, 0.42, UDP_RED)
  f.box(0.97, 1.0, 0, eave, 0.36, CONCRETE)

  // Losas horizontales y 20 pilares altos de hormigón visto.
  f.box(0, 1, 0, 0.5, 0.38, CONCRETE)
  f.box(0, 1, 4.1, 4.45, 0.34, CONCRETE)
  f.box(0, 1, 8.1, 8.45, 0.34, CONCRETE)
  f.box(0, 1, eave - 0.55, eave, 0.4, CONCRETE)
  const bays = 20
  for (let i = 0; i <= bays; i++) {
    const s = 0.06 + (0.91 * i) / bays
    f.box(...f.clampSpan(s, 0.36), 0.4, eave - 0.4, 0.42, CONCRETE)
  }

  // Azotea (medida en satelital y foto aérea): lucarnas claras al norte + pantalla negra de clima.
  f.slab(0.03, 0.97, eave + 0.04, eave + 0.12, -14.8, -0.5, '#7F888C')
  // Fila de lucarnas claras en la franja norte (-1.0..-2.8 m desde la cara norte).
  for (let i = 0; i < 14; i++) {
    const c = 0.08 + (0.84 * i) / 13
    f.slab(...f.span(c, 1.65), eave + 0.12, eave + 0.65, -2.6, -1.0, '#D4D6D2')
  }
  // Gran pantalla negra con celosía para equipos de clima (-4.4..-8.4 m, s = 0.24..0.76).
  f.slab(0.24, 0.76, eave + 0.12, eave + 2.0, -8.3, -4.5, ROOF_SCREEN)
  f.slab(0.25, 0.75, eave + 1.85, eave + 2.05, -8.1, -4.7, '#454C55')
}

/**
 * Frontis oriente por Calle Vergara 249 (mirando al este, 82°): paneles claros
 * de hormigón, reja/celosía oscura de planta baja, ventanales corridos en
 * pisos 2–3 y placa institucional UDP.
 */
export function psicologiaNorteVergara(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, '#D6D2CA')
  // Junta vertical oscura/roja al sur (s = 0..0.09) junto a Casona V275.
  f.box(0, 0.09, 0, eave, 0.2, '#2F343B')
  f.box(0.085, 0.1, 0, eave, 0.24, UDP_RED)

  // Planta baja: acceso retraído con celosía vertical oscura.
  f.box(0.11, 0.96, 0, 3.6, 0.18, '#262B32')
  for (let i = 0; i <= 14; i++) {
    const c = 0.13 + (0.81 * i) / 14
    f.box(...f.span(c, 0.1), 0.1, 3.5, 0.26, '#434A53')
  }
  udpPlaque(f, 0.18, 1.8, 2.65, 0.3, 0.78)

  // Pisos 2 y 3: ventanales corridos con parasoles/juntas de hormigón.
  for (const [z0, z1] of [
    [4.65, 6.85],
    [8.65, 10.85],
  ]) {
    f.box(0.11, 0.96, z0 - 0.12, z1 + 0.12, 0.22, CONCRETE_DARK)
    f.glass(0.12, 0.95, z0, z1, 0.26, DARK_GLASS)
    for (const s of [0.32, 0.53, 0.74]) {
      f.box(...f.span(s, 0.28), z0, z1, 0.3, '#D6D2CA')
    }
  }
  f.box(0, 1, eave - 0.4, eave + 0.06, 0.34, CONCRETE)
}

// ── Anexo Poniente (cafetería / pabellón de 1 piso) ──────────────────────────

/** Cara oriente hacia el Patio Central (mirando al este, 82°). */
export function psicologiaAnexoPatio(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, '#E8DFC8')
  f.box(0.08, 0.92, 0.1, eave - 0.55, 0.18, IRON)
  f.glass(0.12, 0.88, 0.25, eave - 0.65, 0.22, '#6E8899')
  f.slab(0.02, 0.98, eave - 0.5, eave - 0.3, 0.15, 0.95, '#4A3F38')
}

// ── Decanato de Psicología · Grajales 1898 (casona blanca con cúpula) ────────

const MANSION_WHITE = '#F6F4EE'
const MANSION_TRIM = '#E7E3DA'
const CUPOLA_DARK = '#3B414A'
const CUPOLA_LIGHT = '#4D5560'

function frenchBay(f: Face, center: number, width: number, isDoor = false) {
  const { eave } = f
  // Planta baja: ventana alta con balaustrada o puerta principal en arco «1898».
  if (isDoor) {
    f.box(...f.span(center, width + 0.35), 0, 3.35, 0.22, MANSION_TRIM)
    f.box(...f.span(center, width), 0.08, 3.15, 0.18, '#EAE6DC')
    f.glass(...f.span(center, width * 0.72), 0.55, 2.95, 0.24, '#6A8396')
  } else {
    f.box(...f.span(center, width + 0.18), 0.45, 0.98, 0.28, MANSION_TRIM)
    f.box(...f.span(center, width + 0.26), 1.12, 3.25, 0.22, MANSION_TRIM)
    f.glass(...f.span(center, width), 1.22, 3.1, 0.25, '#6C8496')
  }
  // Segundo piso: ventanal francés con balconcillo blanco de fierro forjado.
  f.box(...f.span(center, width + 0.32), 4.25, 6.75, 0.22, MANSION_TRIM)
  f.glass(...f.span(center, width), 4.35, 6.6, 0.25, '#809BB0')
  f.slab(...f.span(center, width + 0.45), 4.18, 4.34, 0.16, 0.56, MANSION_WHITE)
  f.slab(...f.span(center, width + 0.38), 4.34, 5.05, 0.48, 0.56, '#DCE0E3')
  // Ménsulas sutiles bajo el balcón y friso superior.
  f.box(...f.span(center, width + 0.4), eave - 0.5, eave - 0.32, 0.34, MANSION_WHITE)
}

/**
 * Frente norte por Calle Grajales 1898 (mirando al norte, 348°; s=0 este, s=1
 * esquina Vergara/Grajales): casona francesa blanca neoclásica, acceso en arco
 * «1898», balconcillos en piso 2, mansarda gris pizarra y la icónica cúpula
 * negra escalonada sobre la esquina NO con Vergara.
 */
export function decanatoGrajales(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, MANSION_WHITE)
  f.box(0, 1, 0, 1.05, 0.24, MANSION_TRIM)
  f.box(0, 1, 3.72, 4.02, 0.32, MANSION_WHITE)
  f.box(0, 1, eave - 0.44, eave + 0.08, 0.46, MANSION_WHITE)

  // 5 ejes neoclásicos de este (s=0) a oeste (s=1), con acceso «1898» en el eje 3.
  frenchBay(f, 0.12, 1.25)
  frenchBay(f, 0.32, 1.25)
  frenchBay(f, 0.52, 1.35, true)
  udpPlaque(f, 0.43, 1.75, 2.55, 0.3, 0.72)
  frenchBay(f, 0.73, 1.25)
  frenchBay(f, 0.91, 1.25)
}

/**
 * Frente poniente por Calle Vergara (mirando al oeste, 258°; s=0 esquina NO,
 * s=1 sur hacia Biblioteca Nicanor Parra): casona blanca neoclásica con 2 ejes
 * altos de ventanas, balconcillos en piso 2 y cornisa bajo mansarda pizarra.
 */
export function decanatoVergara(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.14, MANSION_WHITE)
  f.box(0, 1, 0, 1.05, 0.24, MANSION_TRIM)
  f.box(0, 1, 3.72, 4.02, 0.32, MANSION_WHITE)
  f.box(0, 1, eave - 0.44, eave + 0.08, 0.46, MANSION_WHITE)

  frenchBay(f, 0.28, 1.25)
  frenchBay(f, 0.72, 1.25)
}

/**
 * Rotonda de esquina ochavada NO (Vergara con Grajales, mirando a 303°):
 * tambor blanco neoclásico que sube recto por los 3 niveles (ventanal ancho
 * en arco en piso 1, balcón francés en piso 2, lucarna/ventana en arco en
 * piso 3) y remata directamente con la icónica cúpula negra escalonada y su
 * pináculo, totalmente apoyada sobre la rotonda sin voladizos.
 */
export function decanatoEsquina(f: Face) {
  const { eave } = f
  const drumTop = eave + 3.75 // ~11,35 m: a ras con la cumbrera de la mansarda

  // Tambor macizo blanco de esquina (sube desde 0 hasta 11,35 m metido -2,6 m en el techo).
  f.slab(0.0, 1.0, 0, drumTop, -2.6, 0.18, MANSION_WHITE)
  f.box(0, 1, 0, 1.05, 0.26, MANSION_TRIM)
  f.box(0, 1, 3.72, 4.02, 0.34, MANSION_WHITE)
  f.box(0, 1, eave - 0.44, eave + 0.1, 0.48, MANSION_WHITE)
  // Cornisa superior del tambor bajo el arranque de la cúpula.
  f.slab(0.02, 0.98, drumTop - 0.32, drumTop + 0.14, -2.7, 0.32, MANSION_WHITE)

  // Piso 1: balaustrada y ventanal ancho en arco de medio punto.
  f.box(0.24, 0.76, 0.42, 0.98, 0.3, MANSION_TRIM)
  f.box(0.2, 0.8, 1.1, 2.9, 0.24, MANSION_TRIM)
  f.glass(0.26, 0.74, 1.2, 2.75, 0.28, '#6C8496')
  f.glass(0.32, 0.68, 2.75, 3.1, 0.28, '#6C8496')
  f.glass(0.39, 0.61, 3.1, 3.3, 0.28, '#6C8496')

  // Piso 2: ventanal francés alto con balconcillo blanco.
  f.box(0.28, 0.72, 4.25, 6.75, 0.24, MANSION_TRIM)
  f.glass(0.34, 0.66, 4.35, 6.6, 0.28, '#809BB0')
  f.slab(0.22, 0.78, 4.18, 4.34, 0.18, 0.58, MANSION_WHITE)
  f.slab(0.25, 0.75, 4.34, 5.05, 0.5, 0.58, '#DCE0E3')

  // Piso 3 (en el tambor blanco): balaustrada y ventana en arco bajo frontón curvo.
  f.box(0.3, 0.7, eave + 0.35, eave + 0.95, 0.3, MANSION_TRIM)
  f.box(0.3, 0.7, eave + 1.05, drumTop - 0.55, 0.26, MANSION_TRIM)
  f.glass(0.36, 0.64, eave + 1.15, drumTop - 0.75, 0.3, '#809BB0')
  f.box(0.26, 0.74, drumTop - 0.58, drumTop - 0.28, 0.38, MANSION_WHITE)

  // Cúpula negra escalonada apoyada 100 % sobre el tambor blanco de la esquina.
  f.slab(0.06, 0.94, drumTop + 0.14, drumTop + 0.95, -2.55, 0.12, CUPOLA_DARK)
  f.slab(0.14, 0.86, drumTop + 0.95, drumTop + 1.65, -2.25, -0.18, CUPOLA_LIGHT)
  f.slab(0.24, 0.76, drumTop + 1.65, drumTop + 2.22, -1.9, -0.52, CUPOLA_DARK)
  f.slab(0.34, 0.66, drumTop + 2.22, drumTop + 2.7, -1.55, -0.88, '#2B3038')
  f.slab(0.44, 0.56, drumTop + 2.7, drumTop + 3.25, -1.32, -1.1, '#23272E')
}
