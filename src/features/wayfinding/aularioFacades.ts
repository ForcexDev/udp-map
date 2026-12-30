import type { Face } from './streetFacades'

// ─────────────────────────────────────────────────────────────────────────────
// Manzana Aulario 1 y 2 · Calle Grajales · DTI · Centro de Deportes
// + Clínica Psicológica UDP (Grajales 1775).
//
// Cada frontis sigue lo contado en Street View (ago 2025) y las correcciones de
// terreno: Aulario 2 (ex Escuela de Comercio) está pintado negro igual que
// Aulario 1 y sin los letreros antiguos.
// ─────────────────────────────────────────────────────────────────────────────

const CHARCOAL = '#2E3239'
const CHARCOAL_DARK = '#24282E'
const CHARCOAL_LIGHT = '#3C414B'
const STEEL = '#33383F'
const IRON = '#2A2F36'

/** Baranda simple de hierro con barrotes cada ~30 cm. */
function railing(f: Face, s0: number, s1: number, z0: number, z1: number, out: number, color = IRON) {
  f.slab(s0, s1, z0, z0 + 0.05, out - 0.06, out, color)
  f.slab(s0, s1, z1 - 0.05, z1, out - 0.06, out, color)
  const bars = Math.max(3, Math.round(((s1 - s0) * f.length) / 0.3))
  for (let i = 0; i <= bars; i++) {
    const c = s0 + ((s1 - s0) * i) / bars
    f.slab(...f.clampSpan(c, 0.04), z0, z1, out - 0.05, out, color)
  }
}

/** Placa negra institucional UDP con pequeño acento rojo. */
function udpPlaque(f: Face, center: number, z0: number, z1: number, out: number, width = 0.85) {
  f.box(...f.clampSpan(center, width), z0, z1, out, '#22252A')
  f.box(...f.clampSpan(center, width * 0.62), z0 + 0.25, z0 + 0.33, out + 0.02, '#C9CCD0')
  f.box(...f.clampSpan(center + 0.005, width * 0.26), z1 - 0.26, z1 - 0.16, out + 0.02, '#C22B38')
}

// ── Aulario 2 UDP (Av. Ejército Libertador 306 / Grajales 1760) ──────────────

/**
 * Frontis Ejército de Aulario 2: casona neoclásica de 2 pisos pintada negra
 * sin logos (izquierda/norte) + cuerpo moderno acristalado de 2 pisos pegado a
 * Aulario 1 (derecha/sur), más la cubierta abovedada del patio central.
 */
export function aulario2Ejercito(f: Face) {
  const { eave } = f
  const split = 0.64

  // Tramo neoclásico pintado negro carbón.
  f.box(0, split, 0, eave, 0.12, CHARCOAL)
  f.box(0, split, 0, 1.25, 0.22, CHARCOAL_DARK)
  f.box(0, split, 4.45, 4.65, 0.24, CHARCOAL_LIGHT)
  f.box(0, split, eave - 0.55, eave, 0.42, CHARCOAL_LIGHT)
  f.box(0, split, eave - 0.18, eave + 0.1, 0.55, CHARCOAL_LIGHT)

  // Pilastras y tres vanos de esquina (2 ventanas + puerta abajo; 3 arriba).
  for (const s of [0.02, 0.22, 0.42, 0.62]) {
    f.box(...f.clampSpan(s, 0.48), 1.25, eave - 0.55, 0.26, CHARCOAL_LIGHT)
  }
  for (const c of [0.12, 0.32]) {
    f.box(...f.span(c, 1.9), 1.25, 3.85, 0.18, CHARCOAL_LIGHT)
    f.glass(...f.span(c, 1.45), 1.35, 3.7, 0.22, '#6A7B8B')
    f.box(...f.span(c, 1.45), 2.5, 2.58, 0.26, IRON)
  }
  // Puerta peatonal derecha del tramo neoclásico.
  f.box(...f.span(0.52, 1.75), 0.15, 3.85, 0.18, CHARCOAL_LIGHT)
  f.box(...f.span(0.52, 1.35), 0.15, 3.65, 0.22, '#1C2026')

  // Tres ventanas altas del segundo piso con antepecho moldurado y barandilla.
  for (const c of [0.12, 0.32, 0.52]) {
    f.box(...f.span(c, 1.7), 4.75, 5.25, 0.24, CHARCOAL_LIGHT)
    f.box(...f.span(c, 1.85), 5.35, 8.2, 0.2, CHARCOAL_LIGHT)
    f.glass(...f.span(c, 1.4), 5.45, 8.05, 0.24, '#778B9C')
    const [l, r] = f.span(c, 1.55)
    railing(f, l, r, 5.45, 6.0, 0.35, '#1D2127')
  }

  // Anexo sur (puente de hormigón/acero junto a Aulario 1, sin cartel azul).
  f.box(split, 1, 0, eave, 0.1, CHARCOAL_DARK)
  f.box(split, 1, 4.4, 4.95, 0.28, CHARCOAL_LIGHT)
  f.box(split, 1, eave - 0.35, eave, 0.32, CHARCOAL_LIGHT)
  // Acceso oscuro a la izquierda y dos paños con cortina metálica a la derecha.
  f.box(split + 0.02, split + 0.16, 0, 4.35, 0.14, '#181B20')
  f.box(split + 0.18, 0.98, 0, 4.35, 0.18, '#4E535A')
  for (let i = 0; i < 4; i++) {
    const a = split + (i * (1 - split)) / 4
    const b = split + ((i + 1) * (1 - split)) / 4
    f.glass(a + 0.01, b - 0.01, 5.05, eave - 0.45, 0.18, '#7A96AE')
    f.box(a + 0.01, b - 0.01, 6.9, 6.98, 0.22, STEEL)
    f.box(...f.clampSpan(a, 0.28), 0, eave, 0.3, CHARCOAL_LIGHT)
  }
  f.box(...f.clampSpan(1, 0.28), 0, eave, 0.3, CHARCOAL_LIGHT)

  // Azotea de Aulario 2: cubierta metálica clara y nave central abovedada oscura.
  const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, color: string) =>
    f.slab(s0, s1, eave + z0, eave + z1, -d1, -d0, color)
  put(0.03, 0.97, 1.5, 44.5, 0.04, 0.16, '#C8CDD2')
  // Lucernario alargado al norte de la nave central.
  put(0.2, 0.32, 11, 25, 0.16, 0.75, '#7894A8')
  // Nave central abovedada en 4 escalones.
  const vaultSteps: [number, number, number, string][] = [
    [0, 0.65, 0.6, '#5D6163'],
    [0.04, 0.61, 1.25, '#686B6C'],
    [0.09, 0.56, 1.8, '#737675'],
    [0.15, 0.5, 2.2, '#7D807E'],
  ]
  for (const [m0, m1, h, col] of vaultSteps) {
    put(0.24 + m0, 0.24 + m1, 5.5, 31, h - 0.55, h, col)
  }
}

/**
 * Frontis Grajales de Aulario 2: ala oriente de servicio (1760) a la izquierda
 * y los nueve ejes neoclásicos pintados negro hacia Ejército a la derecha.
 */
export function aulario2Grajales(f: Face) {
  const { eave } = f
  const wing = 0.18

  f.box(0, 1, 0, eave, 0.12, CHARCOAL)
  // Ala oriente (1760): portón vehicular, dos ventanas apiladas y portón doble.
  f.box(0.012, 0.075, 0, 3.5, 0.16, '#1B1E24')
  f.glass(0.022, 0.068, 4.1, 6.2, 0.18, '#6B7E8F')
  f.glass(0.022, 0.068, 6.6, 8.4, 0.18, '#6B7E8F')
  f.box(0.095, 0.15, 0, 3.6, 0.18, '#23272E')
  f.glass(0.105, 0.142, 5.4, 8.0, 0.2, '#758A9B')

  // Cuerpo neoclásico: 9 vanos parejos en dos pisos, sin letras en el friso.
  f.box(wing, 1, 0, 1.2, 0.22, CHARCOAL_DARK)
  f.box(wing, 1, 4.45, 4.65, 0.24, CHARCOAL_LIGHT)
  f.box(wing, 1, eave - 0.55, eave, 0.42, CHARCOAL_LIGHT)
  f.box(wing, 1, eave - 0.18, eave + 0.1, 0.55, CHARCOAL_LIGHT)

  const bays = 9
  for (let i = 0; i <= bays; i++) {
    const s = wing + ((1 - wing) * i) / bays
    f.box(...f.clampSpan(s, 0.44), 1.2, eave - 0.55, 0.26, CHARCOAL_LIGHT)
  }
  for (let i = 0; i < bays; i++) {
    const c = wing + ((1 - wing) * (i + 0.5)) / bays
    f.box(...f.span(c, 1.7), 1.25, 3.85, 0.18, CHARCOAL_LIGHT)
    f.glass(...f.span(c, 1.3), 1.35, 3.7, 0.22, '#6A7B8B')
    f.box(...f.span(c, 1.5), 4.75, 5.2, 0.24, CHARCOAL_LIGHT)
    f.box(...f.span(c, 1.7), 5.35, 8.15, 0.2, CHARCOAL_LIGHT)
    f.glass(...f.span(c, 1.3), 5.45, 8.0, 0.24, '#778B9C')
  }
}

// ── Aulario 1 UDP (Av. Ejército Libertador 326) ──────────────────────────────

/**
 * Aulario 1: cortinas metálicas en doble altura con ingreso por la izquierda y
 * tres pisos de celosía metálica con aletas diagonales, más terraza verde y
 * lucernario celeste en la azotea.
 */
export function aulario1Ejercito(f: Face) {
  const { eave } = f
  const ground = 5.2

  // Marco perimetral hormigón/grafito.
  f.box(0, 1, 0, eave, 0.12, '#2B3038')
  f.box(0, 0.055, 0, eave, 0.42, '#C8C5BE')
  f.box(0.945, 1, 0, eave, 0.42, '#4A5058')
  f.box(0, 1, ground - 0.25, ground + 0.15, 0.45, '#52575F')
  f.box(0, 1, eave - 0.35, eave + 0.1, 0.45, '#3A4048')

  // Planta baja: portón izquierdo abierto (ingreso), pilar central con franja
  // vertical clara ("UNIVERSIDAD DIEGO PORTALES") y cortina derecha cerrada.
  f.box(0.055, 0.48, 0, 2.9, 0.14, '#14171C')
  f.box(0.055, 0.48, 2.9, ground - 0.25, 0.3, '#6F6A62')
  f.box(0.48, 0.525, 0, ground - 0.2, 0.36, '#3D424A')
  f.box(0.494, 0.512, 0.3, ground - 0.4, 0.4, '#D6D9DC')
  f.box(0.525, 0.945, 0, ground - 0.25, 0.3, '#6D6860')
  for (let z = 0.6; z < ground - 0.3; z += 0.65) {
    f.box(0.53, 0.94, z, z + 0.05, 0.33, '#524E48')
  }
  // Letrero bandera perpendicular a la derecha ("Edificio de AULAS udp").
  f.slab(0.955, 0.98, 2.9, 4.9, 0.42, 1.35, '#2E2B29')
  f.slab(0.955, 0.98, 3.6, 3.9, 0.8, 1.25, '#C22B38')

  // Tres niveles de vidrio corrido tras la celosía de 9 módulos con aletas
  // diagonales inclinadas (el rasgo reconocible de Aulario 1).
  const bays = 9
  const left = 0.06
  const span = 0.88
  const rise = (eave - 0.35 - (ground + 0.15)) / 3
  for (let k = 0; k < 3; k++) {
    const z0 = ground + 0.15 + k * rise
    const z1 = z0 + rise
    for (let i = 0; i < bays; i++) {
      const a = left + (span * i) / bays
      const b = left + (span * (i + 1)) / bays
      f.glass(a, b, z0 + 0.12, z1 - 0.12, 0.18, '#6B889E')
      // Aleta diagonal en 4 tramos de abajo-izquierda hacia arriba-derecha.
      const steps = 4
      for (let t = 0; t < steps; t++) {
        const sA = a + ((b - a) * t) / steps
        const sB = a + ((b - a) * (t + 1)) / steps
        const hA = z0 + ((z1 - z0) * t) / steps
        const hB = z0 + ((z1 - z0) * (t + 1)) / steps
        f.slab(sA, sB, hA, hB, 0.28, 0.72, '#242930')
      }
    }
    f.box(left, left + span, z1 - 0.14, z1 + 0.04, 0.72, '#2E343C')
  }
  for (let i = 0; i <= bays; i++) {
    const s = left + (span * i) / bays
    f.slab(...f.clampSpan(s, 0.08), ground + 0.15, eave - 0.35, 0.24, 0.72, '#2B3038')
  }

  // Azotea verde con gran lucernario celeste central y dos casetas técnicas.
  const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, color: string) =>
    f.slab(s0, s1, eave + z0, eave + z1, -d1, -d0, color)
  // Jardín de azotea en los extremos oeste y este.
  put(0.06, 0.94, 1.2, 9.5, 0.04, 0.28, '#6F9250')
  put(0.06, 0.94, 30, 43, 0.04, 0.28, '#6F9250')
  // Gran lucernario acristalado celeste con marcos estructurales claros.
  put(0.08, 0.92, 10, 29.5, 0.04, 0.85, '#8CB7BE')
  for (const d of [10.4, 13.4, 26.2, 29.1]) {
    put(0.06, 0.94, d, d + 0.8, 0.04, 1.15, '#D4D6D4')
  }
  // Dos casetas/equipos visibles en el borde sur de la azotea.
  put(0.66, 0.9, 2.5, 8.5, 0.2, 1.8, '#B8BCB8')
  put(0.62, 0.88, 35, 41.5, 0.2, 2.0, '#A8ADB2')
}

/** Pabellón interior trasero de Aulario 1: fachada oscura + 4 equipos HVAC. */
export function aularioInteriorEast(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, '#343A42')
  for (let i = 0; i < 10; i++) {
    const s = 0.05 + (i * 0.9) / 9
    f.box(...f.clampSpan(s, 0.12), 0.3, eave - 0.3, 0.18, '#282D34')
  }
  // Los cuatro condensadores metálicos visibles en la satelital.
  const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, color: string) =>
    f.slab(s0, s1, eave + z0, eave + z1, -d1, -d0, color)
  put(0.08, 0.92, 1.2, 13.5, 0.04, 0.25, '#8D939B')
  for (const [s0, s1] of [
    [0.16, 0.44],
    [0.54, 0.82],
  ]) {
    for (const [d0, d1] of [
      [2.5, 6.2],
      [7.8, 11.5],
    ]) {
      put(s0, s1, d0, d1, 0.25, 1.45, '#CFD4D8')
      put(s0 + 0.04, s1 - 0.04, d0 + 0.5, d1 - 0.5, 1.45, 1.62, '#5E666E')
    }
  }
}

// ── Centro de Desarrollo Cognitivo (Grajales 1746) ───────────────────────────

/**
 * Grajales 1746: 3 pisos blancos racionalistas; piso 1 con dos ventanas
 * enrejadas, placa UDP y portón 1746; piso 2 en voladizo a la derecha; piso 3
 * con ventanal corrido de 11 paños y parapetos laterales triangulares.
 */
export function cdcGrajales(f: Face) {
  const { eave } = f
  const stucco = '#ECE8DF'
  const trim = '#DDD8CD'

  f.box(0, 1, 0, eave - 0.5, 0.12, stucco)
  // Piso 1: 2 ventanas enrejadas (izq/centro), placa UDP y portón metálico 1746.
  for (const [a, b] of [
    [0.08, 0.28],
    [0.39, 0.54],
  ]) {
    f.box(a - 0.008, b + 0.008, 1.2, 2.75, 0.16, STEEL)
    f.glass(a, b, 1.3, 2.65, 0.2, '#6A7A86')
  }
  udpPlaque(f, 0.675, 1.35, 2.65, 0.2, 0.9)
  // Portón de acceso 1746 a la derecha (oeste).
  f.box(0.75, 0.94, 0, 3.1, 0.16, '#23272D')
  for (let i = 0; i <= 7; i++) {
    const s = 0.76 + (0.17 * i) / 7
    f.box(...f.clampSpan(s, 0.045), 0.05, 3.05, 0.2, '#4A515B')
  }

  // Piso 2: volumen levemente en voladizo sobre centro-derecha y ventanas corridas.
  f.box(0.34, 0.98, 3.55, 7.1, 0.34, stucco)
  f.box(0.34, 0.98, 3.55, 3.72, 0.38, trim)
  // Ventana izquierda (retranqueada) + ventana central 5 paños + derecha 3 paños.
  f.glass(0.12, 0.29, 4.9, 6.25, 0.18, '#778D9E')
  for (let i = 0; i < 5; i++) {
    const a = 0.37 + (0.31 * i) / 5
    f.glass(a + 0.005, a + 0.057, 4.9, 6.3, 0.38, '#778D9E')
  }
  for (let i = 0; i < 3; i++) {
    const a = 0.75 + (0.18 * i) / 3
    f.glass(a + 0.005, a + 0.055, 4.9, 6.3, 0.38, '#778D9E')
  }

  // Piso 3: ventanal corrido de 11 paños y parapeto alto con remates laterales.
  const panes = 11
  for (let i = 0; i < panes; i++) {
    const a = 0.11 + (0.81 * i) / panes
    const b = 0.11 + (0.81 * (i + 1)) / panes
    f.glass(a + 0.004, b - 0.004, 7.65, 9.35, 0.22, '#869CAC')
  }
  f.box(0.1, 0.93, 9.35, 9.5, 0.32, trim)
  f.box(0.08, 0.95, 9.5, eave - 0.25, 0.22, stucco)
  // Remates de medianera visibles en los dos extremos superiores.
  f.box(0.08, 0.12, eave - 0.25, eave + 0.55, 0.22, trim)
  f.box(0.91, 0.95, eave - 0.25, eave + 0.55, 0.22, trim)
}

// ── Escuela de Auditoría · Sede Centro FAE (Grajales 1736) ───────────────────

/**
 * Grajales 1736: casona blanca de 2 pisos con tres ejes de ventanas de madera a
 * la izquierda y portal 1736-1738 flanqueado por dos puertas en arco de madera
 * bajo un mirador saliente con placa UDP a la derecha.
 */
export function auditoriaGrajales(f: Face) {
  const { eave } = f
  const white = '#F4F1EA'
  const trim = '#E5E0D6'
  const wood = '#7C4B2A'

  f.box(0, 1, 0, eave, 0.12, white)
  f.box(0, 1, 4.15, 4.32, 0.24, trim)
  f.box(0, 1, eave - 0.38, eave + 0.08, 0.42, white)

  // Tres grupos de ventanas verticales (izquierda/oriente).
  for (const [c, w1, w2] of [
    [0.11, 2.0, 1.5],
    [0.29, 2.35, 1.5],
    [0.48, 1.55, 1.5],
  ]) {
    f.box(...f.span(c, w1 + 0.28), 1.05, 3.35, 0.18, trim)
    f.glass(...f.span(c, w1), 1.15, 3.25, 0.22, '#7D909C')
    f.box(...f.span(c, 0.07), 1.15, 3.25, 0.25, wood)
    f.box(...f.span(c, w2 + 0.28), 4.85, 7.25, 0.18, trim)
    f.glass(...f.span(c, w2), 4.95, 7.15, 0.22, '#7D909C')
    f.box(...f.span(c, 0.07), 4.95, 7.15, 0.25, wood)
  }

  // Portal central 1736-1738 y las dos puertas de madera en arco.
  f.box(0.71, 0.87, 0, 3.45, 0.16, '#262A30')
  f.glass(0.73, 0.85, 0.1, 2.95, 0.2, '#6A7C88')
  for (const c of [0.64, 0.94]) {
    f.box(...f.span(c, 1.05), 0.1, 2.95, 0.2, wood)
    f.box(...f.span(c, 0.85), 2.95, 3.25, 0.2, wood)
    f.box(...f.span(c, 0.55), 3.25, 3.42, 0.2, wood)
  }

  // Mirador (bow-window) saliente en piso 2 + placa negra Escuela de Auditoría.
  f.box(0.67, 0.91, 4.1, 8.25, 0.88, white)
  f.box(0.66, 0.92, 4.05, 4.35, 0.96, trim)
  f.box(0.69, 0.89, 8.25, 8.75, 0.82, white)
  for (const c of [0.72, 0.79, 0.86]) {
    f.glass(...f.span(c, 0.92), 5.3, 7.65, 0.92, '#5F717D')
    f.box(...f.span(c, 0.07), 5.3, 7.65, 0.95, wood)
  }
  udpPlaque(f, 0.79, 4.3, 5.2, 0.94, 0.95)
}

/** Medianera oriente de Auditoría hacia Plaza Memorial: muro salmón ciego. */
export function auditoriaPlaza(f: Face) {
  const { eave } = f
  f.box(0, 1, 0, eave, 0.12, '#DC8F86')
  f.box(0, 1, 0, 1.6, 0.16, '#CE8178')
  f.box(0, 1, eave - 0.35, eave, 0.2, '#E59F96')
}

// ── Oficina DTI y Admisión (Av. Manuel Rodríguez Sur 333) ────────────────────

/**
 * Manuel Rodríguez 333: planta baja retranqueada de ladrillo oscuro con
 * ventanales horizontales, puerta de vidrio, dígitos verticales 333 y placa
 * UDP; segundo piso en gran volumen volado de listones verticales oscuros.
 */
export function dtiManuelRodriguez(f: Face) {
  const { eave } = f
  const split = 4.65

  // Planta baja oscura retranqueada.
  f.box(0, 1, 0, split, 0.12, '#2B2F34')
  // Ventanales horizontales en el lado sur/centro (izquierda mirando desde la calle).
  f.glass(0.06, 0.56, 1.35, 2.8, 0.18, '#7A909E')
  for (let i = 0; i <= 6; i++) {
    const s = 0.06 + (0.5 * i) / 6
    f.box(...f.clampSpan(s, 0.12), 1.3, 2.85, 0.22, '#2B2F34')
  }
  // Banda vidriada superior sobre el sector central.
  f.glass(0.32, 0.56, 3.1, 4.25, 0.18, '#87A0B0')
  // Acceso vidriado a la derecha, columna con "333" vertical y placa negra UDP.
  f.box(0.62, 0.74, 0, 3.35, 0.16, '#1B1E22')
  f.glass(0.635, 0.725, 0.1, 3.15, 0.2, '#6A7D8A')
  f.box(0.755, 0.775, 1.45, 3.25, 0.22, '#CFD4DA')
  udpPlaque(f, 0.82, 2.05, 3.1, 0.22, 0.95)

  // Volumen superior volado en listones verticales de madera oscura.
  f.box(0, 1, split, eave, 1.05, '#33363A')
  f.box(0, 1, split - 0.14, split + 0.06, 1.1, '#23262A')
  const slats = 28
  for (let i = 0; i < slats; i++) {
    const s = (i + 0.5) / slats
    f.slab(...f.clampSpan(s, 0.26), split + 0.05, eave, 1.05, 1.12, i % 2 === 0 ? '#3C4045' : '#2A2D31')
  }
}

// ── Centro de Deportes UDP (Av. Manuel Rodríguez Sur 361) ────────────────────

/**
 * Centro de Deportes: 3 pisos de paños alternados madera café-rojiza y vidrio
 * verde-agua, parapeto gris con letras en relieve, terraza retranqueada en piso
 * 4 y torre norte de 4 pisos con celosías horizontales metálicas.
 */
export function deportesManuelRodriguez(f: Face) {
  const { eave } = f
  const tower = 0.79
  const white = '#EAE8E3'
  const wood = '#8E4B2E'
  const tealGlass = '#9BC1B7'

  f.box(0, 1, 0, eave, 0.1, '#D8D5CE')

  // Planta baja abierta bajo los tres niveles de aulas/gimnasio.
  f.box(0, tower, 0, 3.55, 0.14, '#2A2E34')
  f.glass(0.08, tower - 0.02, 0.15, 3.25, 0.2, '#6A838C')
  // Pórtico en doble altura en el extremo sur (izquierda).
  f.box(0, 0.055, 0, 6.6, 0.22, '#22262C')

  // Tres niveles alternando madera vertical y vidrio esmerilado verde-agua.
  const bays = 15
  const left = 0.055
  const span = tower - left
  const levels = [
    [3.65, 6.45],
    [6.65, 9.45],
    [9.65, 12.45],
  ] as const
  for (const [k, [z0, z1]] of levels.entries()) {
    f.box(0, tower, z0 - 0.2, z0, 0.42, white)
    for (let i = 0; i < bays; i++) {
      const a = left + (span * i) / bays
      const b = left + (span * (i + 1)) / bays
      const isWood = (i + k) % 2 === 0
      if (isWood) {
        f.box(a + 0.003, b - 0.003, z0, z1, 0.34, i % 3 === 0 ? '#7D4025' : wood)
      } else {
        f.glass(a + 0.003, b - 0.003, z0, z1, 0.26, tealGlass)
      }
    }
  }
  f.box(0, tower, 12.45, 12.75, 0.44, white)

  // Cuarto nivel: parapeto gris liso con franja de letras a la izquierda y
  // terraza acristalada retranqueada a la derecha.
  f.box(0, 0.47, 12.75, eave - 0.2, 0.32, '#9A9EA4')
  f.box(0.05, 0.36, 13.5, 14.05, 0.38, '#5C6168')
  f.glass(0.47, tower - 0.02, 12.8, eave - 0.35, 0.16, '#84A6B8')
  f.box(0.46, tower, eave - 0.35, eave + 0.08, 0.48, white)

  // Torre norte de escaleras/servicios (derecha): marco blanco y celosías.
  f.box(tower, 1, 0, eave, 0.16, '#2D3238')
  f.glass(tower + 0.02, 0.98, 0.15, 3.4, 0.22, '#69808C')
  for (const s of [tower, tower + 0.1, 0.992]) {
    f.box(...f.clampSpan(s, 0.32), 0, eave + 0.08, 0.46, white)
  }
  for (const z of [3.5, 6.55, 9.55, 12.55, eave - 0.15]) {
    f.box(tower, 1, z, z + 0.25, 0.46, white)
  }
  for (let z = 3.95; z < eave - 0.35; z += 0.48) {
    f.box(tower + 0.015, 0.985, z, z + 0.16, 0.36, '#A9B0B8')
  }

  // Azotea del gimnasio: dos naves paralelas al sur y patio de luz al norte.
  const put = (s0: number, s1: number, d0: number, d1: number, z0: number, z1: number, color: string) =>
    f.slab(s0, s1, eave + z0, eave + z1, -d1, -d0, color)
  // Dos techos livianos de gimnasio (mitad sur).
  put(0.04, 0.56, 3.5, 19.5, 0.05, 0.65, '#D7D5CE')
  put(0.04, 0.56, 22, 38.5, 0.05, 0.65, '#D7D5CE')
  put(0.04, 0.56, 19.5, 22, 0.05, 0.2, '#4A515A')
  // Patio interior / pozo de luz oscuro (mitad norte) + equipos de clima.
  put(0.66, 0.88, 7.5, 31.5, 0.04, 0.12, '#343D39')
  put(0.58, 0.65, 9, 34, 0.1, 1.35, '#C4C8CC')
  put(0.9, 0.97, 5, 36, 0.1, 1.15, '#B2B7BD')
}

// ── Clínica Psicológica UDP (Grajales 1775) ──────────────────────────────────

/**
 * Grajales 1775: 3 pisos blancos con placa UDP, puerta oscura a la izquierda,
 * dos ventanas enrejadas en planta baja y dos balcones centrales salientes con
 * baranda de hierro en pisos 2 y 3.
 */
export function clinicaPsicologicaGrajales(f: Face) {
  const { eave } = f
  const white = '#F3F1EC'
  const trim = '#E2DFD8'

  f.box(0, 1, 0, eave, 0.12, white)
  f.box(0, 1, 3.35, 3.52, 0.22, trim)
  f.box(0, 1, eave - 0.24, eave + 0.06, 0.26, trim)

  // Planta baja: placa UDP, puerta gris oscura (1775) y dos ventanas con reja.
  udpPlaque(f, 0.145, 1.4, 2.35, 0.2, 0.78)
  f.box(0.215, 0.305, 0, 2.75, 0.18, '#383D44')
  for (const [a, b] of [
    [0.41, 0.63],
    [0.71, 0.86],
  ]) {
    f.box(a - 0.008, b + 0.008, 1.3, 2.65, 0.17, STEEL)
    f.glass(a, b, 1.38, 2.57, 0.21, '#6F8290')
  }

  // Pisos 2 y 3: ventanas laterales + balcón central saliente con baranda.
  for (const [z0, z1] of [
    [3.52, 6.95],
    [6.95, 10.25],
  ]) {
    for (const [a, b] of [
      [0.14, 0.3],
      [0.71, 0.86],
    ]) {
      f.box(a - 0.008, b + 0.008, z0 + 1.15, z0 + 2.45, 0.17, STEEL)
      f.glass(a, b, z0 + 1.23, z0 + 2.37, 0.21, '#7C93A6')
    }
    // Ventanal central y losa + baranda del balcón.
    f.box(0.39, 0.64, z0 + 0.05, z0 + 2.55, 0.16, STEEL)
    f.glass(0.41, 0.62, z0 + 0.12, z0 + 2.45, 0.2, '#7892A8')
    f.box(0.35, 0.68, z0 - 0.04, z0 + 0.18, 0.95, trim)
    railing(f, 0.36, 0.67, z0 + 0.18, z0 + 1.15, 0.95, '#2E333B')
    // Murete superior de remate entre piso 2 y 3.
    f.box(0, 1, z1 - 0.08, z1, 0.16, trim)
  }
}
